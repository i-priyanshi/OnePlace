import { Request, Response } from 'express';
import { query } from '../db';
import { AuthenticatedRequest } from '../middleware/auth';
import { transcodeToHLS, generateThumbnail } from '../services/transcoder';
import { uploadFileToR2, deleteFileFromR2, deleteFolderFromR2, s3Client, bucketName } from '../services/s3';
import { redis } from '../services/redis';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { Readable } from 'stream';
import fs from 'fs';
import path from 'path';

// Upload configuration: temporary local processing paths
const TEMP_UPLOAD_DIR = path.join(__dirname, '../../temp');
const TEMP_HLS_DIR = path.join(__dirname, '../../temp/hls');

// Ensure temp directories exist
if (!fs.existsSync(TEMP_UPLOAD_DIR)) fs.mkdirSync(TEMP_UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(TEMP_HLS_DIR)) fs.mkdirSync(TEMP_HLS_DIR, { recursive: true });

export const uploadEpisode = async (req: AuthenticatedRequest, res: Response) => {
  const { episode_number, title, description } = req.body;
  const videoFile = req.file;

  if (!episode_number || !title || !videoFile) {
    return res.status(400).json({ error: 'Episode number, title, and video file are required.' });
  }

  const epNum = parseInt(episode_number);
  if (isNaN(epNum) || epNum < 500 || epNum > 1000) {
    return res.status(400).json({ error: 'Episode number must be between 500 and 1000.' });
  }

  const inputPath = videoFile.path;
  const outputDir = path.join(TEMP_HLS_DIR, `episode_${epNum}`);

  try {
    // Check if episode number already exists
    const existingEp = await query('SELECT id FROM episodes WHERE episode_number = $1', [epNum]);
    if (existingEp.rows.length > 0) {
      return res.status(400).json({ error: `Episode ${epNum} already exists.` });
    }

    console.log(`Transcoding MP4 video for Episode ${epNum} to HLS...`);
    const manifestPath = await transcodeToHLS(inputPath, outputDir, epNum);
    console.log(`Transcoding completed successfully. Playlist saved at: ${manifestPath}`);

    console.log(`Extracting thumbnail for Episode ${epNum}...`);
    try {
      await generateThumbnail(inputPath, outputDir, epNum);
      console.log(`Thumbnail extracted successfully.`);
    } catch (thumbErr) {
      console.error(`Warning: Failed to generate thumbnail:`, thumbErr);
    }

    // Upload all files in the transcoded HLS directory to R2 in parallel batches
    const hlsFiles = fs.readdirSync(outputDir);
    let playlistR2Url = '';

    console.log(`Uploading ${hlsFiles.length} HLS files to Cloudflare R2 concurrently...`);
    const BATCH_SIZE = 30;
    for (let j = 0; j < hlsFiles.length; j += BATCH_SIZE) {
      const batch = hlsFiles.slice(j, j + BATCH_SIZE);
      await Promise.all(batch.map(async (file) => {
        const filePath = path.join(outputDir, file);
        const r2Key = `episodes/ep_${epNum}/${file}`;

        let contentType = 'application/octet-stream';
        if (file.endsWith('.m3u8')) {
          contentType = 'application/x-mpegURL';
        } else if (file.endsWith('.ts')) {
          contentType = 'video/mp2t';
        } else if (file.endsWith('.jpg') || file.endsWith('.jpeg')) {
          contentType = 'image/jpeg';
        }

        const fileUrl = await uploadFileToR2(filePath, r2Key, contentType);
        
        if (file === `episode_${epNum}.m3u8`) {
          playlistR2Url = fileUrl;
        }
      }));
    }
    console.log(`All HLS files uploaded successfully. Manifest R2 URL: ${playlistR2Url}`);

    const hasThumbnail = fs.existsSync(path.join(outputDir, 'thumbnail.jpg'));
    const thumbnailR2Path = hasThumbnail ? `episodes/ep_${epNum}/thumbnail.jpg` : null;

    // 3. Save episode metadata to Postgres (store the R2 manifest path as the video_url)
    const newEp = await query(
      `INSERT INTO episodes (episode_number, title, description, video_url, thumbnail_url) 
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [epNum, title, description || '', `episodes/ep_${epNum}/episode_${epNum}.m3u8`, thumbnailR2Path]
    );

    // 4. Cleanup local files and directories
    if (fs.existsSync(inputPath)) {
      fs.unlinkSync(inputPath); // remove input MP4
    }
    // Remove the transcoded files and the temp folder
    for (const file of hlsFiles) {
      const filePath = path.join(outputDir, file);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
    if (fs.existsSync(outputDir)) {
      fs.rmdirSync(outputDir);
    }
    // Invalidate episodes list caches
    try {
      const listKeys = await redis.keys('episodes:list:*');
      if (listKeys && listKeys.length > 0) {
        await redis.del(...listKeys);
      }
    } catch (cacheErr) {
      console.warn('Warning: Could not clear episodes list cache:', cacheErr);
    }

    return res.status(201).json({
      message: 'Episode uploaded and processed successfully.',
      episode: newEp.rows[0],
    });
  } catch (error: any) {
    console.error('Upload episode error:', error);
    // Cleanup on error
    if (videoFile && fs.existsSync(videoFile.path)) {
      fs.unlinkSync(videoFile.path);
    }
    if (fs.existsSync(outputDir)) {
      const hlsFiles = fs.existsSync(outputDir) ? fs.readdirSync(outputDir) : [];
      for (const file of hlsFiles) {
        const filePath = path.join(outputDir, file);
        if (fs.existsSync(filePath)) {
          fs.unlinkSync(filePath);
        }
      }
      fs.rmdirSync(outputDir);
    }
    return res.status(500).json({ error: 'Internal server error during video upload.' });
  }
};

export const listEpisodes = async (req: AuthenticatedRequest, res: Response) => {
  const search = req.query.search as string;
  const userId = req.user?.id;

  try {
    const cacheKey = `episodes:list:${userId || 'public'}:${search || 'all'}`;
    const cachedData = await redis.get(cacheKey);
    if (cachedData) {
      return res.json(typeof cachedData === 'string' ? JSON.parse(cachedData) : cachedData);
    }

    let result;
    if (search) {
      const searchNum = parseInt(search);
      if (!isNaN(searchNum)) {
        result = await query(
          `SELECT e.*, wp.progress_seconds 
           FROM episodes e 
           LEFT JOIN watch_progress wp ON e.id = wp.episode_id AND wp.user_id = $1 
           WHERE e.episode_number = $2 
           ORDER BY e.episode_number ASC`,
          [userId, searchNum]
        );
      } else {
        result = await query(
          `SELECT e.*, wp.progress_seconds 
           FROM episodes e 
           LEFT JOIN watch_progress wp ON e.id = wp.episode_id AND wp.user_id = $1 
           WHERE e.title ILIKE $2 OR e.description ILIKE $2 
           ORDER BY e.episode_number ASC`,
          [userId, `%${search}%`]
        );
      }
    } else {
      result = await query(
        `SELECT e.*, wp.progress_seconds 
         FROM episodes e 
         LEFT JOIN watch_progress wp ON e.id = wp.episode_id AND wp.user_id = $1 
         ORDER BY e.episode_number ASC`,
        [userId]
      );
    }

    const episodes = result.rows.map(ep => ({
      ...ep,
      video_url: `http://localhost:4000/api/episodes/${ep.id}/stream/episode_${ep.episode_number}.m3u8`,
      thumbnail_url: ep.thumbnail_url ? `http://localhost:4000/api/episodes/${ep.id}/stream/thumbnail.jpg` : null
    }));

    await redis.set(cacheKey, JSON.stringify(episodes), { ex: 86400 });
    return res.json(episodes);
  } catch (error: any) {
    console.error('List episodes error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

export const getEpisodeDetail = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  try {
    const result = await query('SELECT * FROM episodes WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Episode not found.' });
    }
    const episode = result.rows[0];
    episode.video_url = `http://localhost:4000/api/episodes/${episode.id}/stream/episode_${episode.episode_number}.m3u8`;
    episode.thumbnail_url = episode.thumbnail_url ? `http://localhost:4000/api/episodes/${episode.id}/stream/thumbnail.jpg` : null;

    return res.json(episode);
  } catch (error: any) {
    console.error('Get episode detail error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

export const deleteEpisode = async (req: AuthenticatedRequest, res: Response) => {
  const { id } = req.params;

  try {
    const epResult = await query('SELECT * FROM episodes WHERE id = $1', [id]);
    if (epResult.rows.length === 0) {
      return res.status(404).json({ error: 'Episode not found.' });
    }
    const episode = epResult.rows[0];

    // Try deleting files from Cloudflare R2
    try {
      const epNum = episode.episode_number;
      await deleteFolderFromR2(`episodes/ep_${epNum}/`);
    } catch (r2Err) {
      console.warn('Warning: Could not completely delete R2 assets:', r2Err);
    }

    await query('DELETE FROM episodes WHERE id = $1', [id]);

    // Invalidate caches
    try {
      const listKeys = await redis.keys('episodes:list:*');
      if (listKeys && listKeys.length > 0) {
        await redis.del(...listKeys);
      }
    } catch (cacheErr) {
      console.warn('Warning: Could not invalidate Redis caches:', cacheErr);
    }

    return res.json({ message: 'Episode deleted successfully.' });
  } catch (error: any) {
    console.error('Delete episode error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

// Progress management
export const updateProgress = async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id;
  const { episodeId, progressSeconds } = req.body;

  if (!userId || !episodeId || progressSeconds === undefined) {
    return res.status(400).json({ error: 'Episode ID and progress seconds are required.' });
  }

  const seconds = parseInt(progressSeconds);
  if (isNaN(seconds)) {
    return res.status(400).json({ error: 'Invalid progress value.' });
  }

  try {
    // Sync directly to Postgres
    await query(
      `INSERT INTO watch_progress (user_id, episode_id, progress_seconds, updated_at)
       VALUES ($1, $2, $3, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, episode_id)
       DO UPDATE SET progress_seconds = EXCLUDED.progress_seconds, updated_at = CURRENT_TIMESTAMP`,
      [userId, episodeId, seconds]
    );

    // Invalidate user's episodes list cache
    try {
      const listKeys = await redis.keys(`episodes:list:${userId}:*`);
      if (listKeys && listKeys.length > 0) {
        await redis.del(...listKeys);
      }
    } catch (cacheErr) {
      console.warn('Warning: Could not clear user list cache:', cacheErr);
    }

    return res.json({ success: true, progressSeconds: seconds });
  } catch (error: any) {
    console.error('Update progress error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

export const getProgress = async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id;
  const { episodeId } = req.params;

  if (!userId || !episodeId) {
    return res.status(400).json({ error: 'Episode ID is required.' });
  }

  try {
    // Retrieve progress directly from Postgres (no caching of active watch progress)
    const dbResult = await query(
      'SELECT progress_seconds FROM watch_progress WHERE user_id = $1 AND episode_id = $2',
      [userId, episodeId]
    );

    const progress = dbResult.rows[0]?.progress_seconds || 0;
    return res.json({ progressSeconds: progress });
  } catch (error: any) {
    console.error('Get progress error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

export const getContinueWatching = async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user?.id;

  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized.' });
  }

  try {
    // Fetch latest watch progress records from Postgres
    const result = await query(
      `SELECT wp.episode_id, wp.progress_seconds, wp.updated_at,
              e.episode_number, e.title, e.description, e.video_url, e.duration_seconds, e.thumbnail_url
       FROM watch_progress wp
       JOIN episodes e ON wp.episode_id = e.id
       WHERE wp.user_id = $1 AND wp.progress_seconds > 5 AND wp.progress_seconds < (e.duration_seconds - 15)
       ORDER BY wp.updated_at DESC
       LIMIT 1`,
      [userId]
    );

    const episodes = result.rows.map(ep => ({
      ...ep,
      video_url: `http://localhost:4000/api/episodes/${ep.episode_id}/stream/episode_${ep.episode_number}.m3u8`,
      thumbnail_url: ep.thumbnail_url ? `http://localhost:4000/api/episodes/${ep.episode_id}/stream/thumbnail.jpg` : null
    }));

    return res.json(episodes);
  } catch (error: any) {
    console.error('Get continue watching error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  }
};

export const streamEpisode = async (req: Request, res: Response) => {
  const { id } = req.params;

  try {
    const result = await query('SELECT * FROM episodes WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Episode not found.' });
    }
    const episode = result.rows[0];
    const r2Key = `episodes/ep_${episode.episode_number}/video.mp4`;

    const range = req.headers.range;
    
    let commandInput: any = {
      Bucket: bucketName,
      Key: r2Key,
    };

    if (range) {
      commandInput.Range = range;
    }

    const command = new GetObjectCommand(commandInput);
    const s3Response = await s3Client.send(command);

    if (range && s3Response.ContentRange) {
      res.status(206);
      res.setHeader('Content-Range', s3Response.ContentRange);
    } else {
      res.status(200);
    }

    res.setHeader('Content-Type', s3Response.ContentType || 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    if (s3Response.ContentLength) {
      res.setHeader('Content-Length', s3Response.ContentLength.toString());
    }

    const stream = s3Response.Body as Readable;
    if (stream) {
      stream.pipe(res);
    } else {
      res.status(404).end();
    }
  } catch (error: any) {
    console.error('Error streaming video from R2:', error);
    return res.status(500).json({ error: 'Error streaming video.' });
  }
};

export const streamEpisodeFile = async (req: Request, res: Response) => {
  const { id, filename } = req.params;

  try {
    const result = await query('SELECT * FROM episodes WHERE id = $1', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Episode not found.' });
    }
    const episode = result.rows[0];
    const r2Key = `episodes/ep_${episode.episode_number}/${filename}`;

    const range = req.headers.range;
    
    let commandInput: any = {
      Bucket: bucketName,
      Key: r2Key,
    };

    if (range) {
      commandInput.Range = range;
    }

    const command = new GetObjectCommand(commandInput);
    const s3Response = await s3Client.send(command);

    if (range && s3Response.ContentRange) {
      res.status(206);
      res.setHeader('Content-Range', s3Response.ContentRange);
    } else {
      res.status(200);
    }

    let contentType = s3Response.ContentType || 'application/octet-stream';
    if (filename.endsWith('.m3u8')) {
      contentType = 'application/x-mpegURL';
    } else if (filename.endsWith('.ts')) {
      contentType = 'video/mp2t';
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    if (s3Response.ContentLength) {
      res.setHeader('Content-Length', s3Response.ContentLength.toString());
    }

    const stream = s3Response.Body as Readable;
    if (stream) {
      stream.pipe(res);
    } else {
      res.status(404).end();
    }
  } catch (error: any) {
    console.error(`Error streaming HLS file ${filename} from R2:`, error);
    return res.status(500).json({ error: 'Error streaming video file.' });
  }
};
