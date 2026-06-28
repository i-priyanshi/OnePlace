import { query, pool } from '../db';
import { s3Client, bucketName, uploadFileToR2 } from '../services/s3';
import { redis } from '../services/redis';
import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegPath from 'ffmpeg-static';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';

if (ffmpegPath) {
  ffmpeg.setFfmpegPath(ffmpegPath);
}

const TEMP_DIR = path.join(__dirname, '../../temp/batch_thumbs');
if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

// Download a stream from S3/R2 and save it locally
const downloadS3File = async (key: string, localPath: string): Promise<boolean> => {
  try {
    const command = new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
    });
    const response = await s3Client.send(command);
    const stream = response.Body as Readable;
    if (!stream) return false;

    return new Promise((resolve, reject) => {
      const fileStream = fs.createWriteStream(localPath);
      stream.pipe(fileStream)
        .on('finish', () => resolve(true))
        .on('error', (err) => reject(err));
    });
  } catch (err) {
    console.error(`Error downloading S3 key ${key}:`, err);
    return false;
  }
};

// Check if file exists in S3/R2
const s3FileExists = async (key: string): Promise<boolean> => {
  try {
    const command = new HeadObjectCommand({
      Bucket: bucketName,
      Key: key,
    });
    await s3Client.send(command);
    return true;
  } catch {
    return false;
  }
};

import { execSync } from 'child_process';

const extractFrame = (inputPath: string, outputPath: string): Promise<void> => {
  return new Promise((resolve, reject) => {
    try {
      if (!ffmpegPath) {
        return reject(new Error('ffmpegPath is not defined'));
      }
      
      const cmd = `"${ffmpegPath}" -y -i "${inputPath}" -ss 0.1 -vframes 1 -s 640x360 "${outputPath}"`;
      console.log(`Running FFmpeg command: ${cmd}`);
      const output = execSync(cmd, { stdio: 'pipe' });
      console.log(`FFmpeg stdout: ${output.toString()}`);
      
      if (fs.existsSync(outputPath)) {
        resolve();
      } else {
        reject(new Error(`Output file was not created at ${outputPath}`));
      }
    } catch (err: any) {
      const stderr = err.stderr?.toString() || '';
      const stdout = err.stdout?.toString() || '';
      console.error(`FFmpeg command failed. Stdout: ${stdout}. Stderr: ${stderr}`);
      reject(new Error(`FFmpeg error: ${err.message}. Stderr: ${stderr}`));
    }
  });
};

async function main() {
  console.log('Fetching episodes from database...');
  const res = await query('SELECT * FROM episodes ORDER BY episode_number ASC');
  const episodes = res.rows;
  console.log(`Found ${episodes.length} episodes.`);

  for (const ep of episodes) {
    const epNum = ep.episode_number;
    console.log(`\n--- Processing Episode ${epNum} ---`);

    const r2Key10 = `episodes/ep_${epNum}/episode_${epNum}_010.ts`;
    const r2Key00 = `episodes/ep_${epNum}/episode_${epNum}_000.ts`;
    
    let targetKey = '';
    
    if (await s3FileExists(r2Key10)) {
      targetKey = r2Key10;
      console.log(`Using segment 10 for Episode ${epNum} (1:02 timestamp)`);
    } else if (await s3FileExists(r2Key00)) {
      targetKey = r2Key00;
      console.log(`Segment 10 not found. Falling back to segment 000 for Episode ${epNum}`);
    } else {
      console.log(`No HLS segment files found in R2 for Episode ${epNum}. Skipping.`);
      continue;
    }

    const localSegPath = path.join(TEMP_DIR, `segment_${epNum}.ts`);
    const localThumbPath = path.join(TEMP_DIR, `thumbnail_${epNum}.jpg`);
    const r2ThumbKey = `episodes/ep_${epNum}/thumbnail.jpg`;

    try {
      console.log(`Downloading ${targetKey} from R2...`);
      const success = await downloadS3File(targetKey, localSegPath);
      if (!success) {
        console.error(`Failed to download segment for Episode ${epNum}`);
        continue;
      }

      console.log(`Extracting frame...`);
      await extractFrame(localSegPath, localThumbPath);
      console.log(`Frame extracted successfully.`);

      console.log(`Uploading thumbnail to R2...`);
      await uploadFileToR2(localThumbPath, r2ThumbKey, 'image/jpeg');
      console.log(`Thumbnail uploaded successfully.`);

      console.log(`Updating database...`);
      await query(
        'UPDATE episodes SET thumbnail_url = $1 WHERE id = $2',
        [r2ThumbKey, ep.id]
      );
      console.log(`Database updated successfully.`);

    } catch (err) {
      console.error(`Error processing Episode ${epNum}:`, err);
    } finally {
      // Clean up local temp files
      if (fs.existsSync(localSegPath)) fs.unlinkSync(localSegPath);
      if (fs.existsSync(localThumbPath)) fs.unlinkSync(localThumbPath);
    }
  }

  // Clear Redis Cache
  console.log('\nClearing Redis cache keys for episodes...');
  try {
    const listKeys = await redis.keys('episodes:list:*');
    if (listKeys && listKeys.length > 0) {
      await redis.del(...listKeys);
      console.log(`Cleared ${listKeys.length} episodes list cache keys.`);
    }
    const cwKeys = await redis.keys('continue:watching:*');
    if (cwKeys && cwKeys.length > 0) {
      await redis.del(...cwKeys);
      console.log(`Cleared ${cwKeys.length} continue watching cache keys.`);
    }
    const detailKeys = await redis.keys('episode:detail:*');
    if (detailKeys && detailKeys.length > 0) {
      await redis.del(...detailKeys);
      console.log(`Cleared ${detailKeys.length} episode detail cache keys.`);
    }
  } catch (cacheErr) {
    console.warn('Could not clear redis cache keys:', cacheErr);
  }

  console.log('\nBatch thumbnail processing completed successfully.');
  await pool.end();
}

main().catch(err => {
  console.error('Fatal batch processing error:', err);
  pool.end();
});
