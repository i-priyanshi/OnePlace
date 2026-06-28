import ffmpeg from 'fluent-ffmpeg';
import ffmpegPath from 'ffmpeg-static';
import fs from 'fs';
import path from 'path';

if (ffmpegPath) {
  ffmpeg.setFfmpegPath(ffmpegPath);
}

/**
 * Transcode an MP4 file into HLS (.m3u8 and .ts segments)
 * @param inputPath Absolute path to local input MP4 file
 * @param outputDir Absolute path to directory where HLS files should be written
 * @param episodeNumber Episode number to name the output files
 * @returns Path to the output index.m3u8 file
 */
export const transcodeToHLS = (
  inputPath: string,
  outputDir: string,
  episodeNumber: number
): Promise<string> => {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const playlistName = `episode_${episodeNumber}.m3u8`;
    const outputPath = path.join(outputDir, playlistName);

    ffmpeg(inputPath)
      .outputOptions([
        '-profile:v baseline', // compatible profile
        '-level 3.0',
        '-pix_fmt yuv420p', // downsample 10-bit to 8-bit for baseline compatibility
        '-start_number 0',
        '-hls_time 6', // 6-second segments
        '-hls_list_size 0', // keep all segments in playlist
        '-f hls', // output format
        `-hls_segment_filename ${path.join(outputDir, `episode_${episodeNumber}_%03d.ts`)}`
      ])
      .output(outputPath)
      .on('start', (commandLine) => {
        console.log('Spawned FFmpeg with command: ' + commandLine);
      })
      .on('progress', (progress) => {
        console.log(`Processing: ${progress.percent}% done`);
      })
      .on('end', () => {
        console.log('Transcoding finished successfully.');
        resolve(outputPath);
      })
      .on('error', (err) => {
        console.error('Error occurred during transcoding: ' + err.message);
        reject(err);
      })
      .run();
  });
};

/**
 * Extract a single thumbnail frame from an MP4 file
 * @param inputPath Absolute path to local input MP4 file
 * @param outputDir Absolute path to directory where the thumbnail should be written
 * @param episodeNumber Episode number to name the output files
 * @returns Path to the output thumbnail file
 */
export const generateThumbnail = (
  inputPath: string,
  outputDir: string,
  episodeNumber: number
): Promise<string> => {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const filename = 'thumbnail.jpg';
    const outputPath = path.join(outputDir, filename);

    ffmpeg(inputPath)
      .screenshots({
        timestamps: [62], // extract at 62 seconds (1:02)
        filename: filename,
        folder: outputDir,
        size: '640x360'
      })
      .on('end', () => {
        console.log('Thumbnail extraction completed successfully.');
        resolve(outputPath);
      })
      .on('error', (err) => {
        console.error('Error occurred during thumbnail extraction: ' + err.message);
        reject(err);
      });
  });
};

