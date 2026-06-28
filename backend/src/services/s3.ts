import { S3Client, PutObjectCommand, DeleteObjectCommand, ListObjectsV2Command, DeleteObjectsCommand, ListObjectsV2CommandOutput } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

const accountId = process.env.R2_ACCOUNT_ID;
const accessKeyId = process.env.R2_ACCESS_KEY_ID;
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
export const bucketName = process.env.R2_BUCKET_NAME || 'oneplace-videos';
export const publicUrl = process.env.R2_PUBLIC_URL || ''; // custom domain or pub.r2.dev

const endpoint = accountId ? `https://${accountId}.r2.cloudflarestorage.com` : undefined;

export const s3Client = new S3Client({
  region: 'auto',
  endpoint,
  credentials: {
    accessKeyId: accessKeyId || '',
    secretAccessKey: secretAccessKey || '',
  },
});

/**
 * Upload a local file to Cloudflare R2
 */
export const uploadFileToR2 = async (localFilePath: string, r2Key: string, contentType: string): Promise<string> => {
  const fileBuffer = fs.readFileSync(localFilePath);
  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: r2Key,
    Body: fileBuffer,
    ContentType: contentType,
  });

  await s3Client.send(command);

  // Return the public URL or bucket URL
  if (publicUrl) {
    return `${publicUrl.replace(/\/$/, '')}/${r2Key}`;
  }
  return `${endpoint}/${bucketName}/${r2Key}`;
};

/**
 * Delete a file from Cloudflare R2
 */
export const deleteFileFromR2 = async (r2Key: string): Promise<void> => {
  const command = new DeleteObjectCommand({
    Bucket: bucketName,
    Key: r2Key,
  });
  await s3Client.send(command);
};

/**
 * Delete all files inside a prefix (folder) from Cloudflare R2
 */
export const deleteFolderFromR2 = async (prefix: string): Promise<void> => {
  let truncated = true;
  let continuationToken: string | undefined = undefined;

  while (truncated) {
    const listCommand = new ListObjectsV2Command({
      Bucket: bucketName,
      Prefix: prefix,
      ContinuationToken: continuationToken,
    });
    
    const listedObjects: ListObjectsV2CommandOutput = await s3Client.send(listCommand);
    
    if (!listedObjects.Contents || listedObjects.Contents.length === 0) {
      break;
    }

    const deleteParams = {
      Bucket: bucketName,
      Delete: {
        Objects: listedObjects.Contents.map((obj) => ({ Key: obj.Key! })),
      },
    };

    const deleteCommand = new DeleteObjectsCommand(deleteParams);
    await s3Client.send(deleteCommand);

    truncated = listedObjects.IsTruncated || false;
    continuationToken = listedObjects.NextContinuationToken;
  }
};
