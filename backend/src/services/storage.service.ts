import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { env } from '../config/env';
import { AppError } from '../lib/errors';
import { detectImageType } from '../lib/image';
import { logger } from '../lib/logger';

export const UPLOAD_ROOT = resolve(env.UPLOAD_DIR ?? join(process.cwd(), 'uploads'));

type UploadInput = { buffer: Buffer; folder: string };

/**
 * Stores a validated image and returns a public URL.
 * Driver "local" keeps files on disk (served at /uploads).
 * Driver "minio" uploads to an S3-compatible MinIO bucket.
 * Driver "supabase" uploads to a public Supabase Storage bucket (free tier),
 * so uploads survive restarts and redeploys on hosts with no disk.
 */
export async function storeImage({ buffer, folder }: UploadInput): Promise<{ url: string; key: string }> {
  const type = detectImageType(buffer);
  const safeFolder = folder.replace(/[^a-z0-9-]/gi, '');
  const key = `${safeFolder}/${randomUUID()}.${type.ext}`;

  if (env.STORAGE_DRIVER === 'minio') {
    const url = await uploadToMinio(key, buffer, type.mime);
    return { url, key };
  }

  if (env.STORAGE_DRIVER === 'supabase') {
    const url = await uploadToSupabase(key, buffer, type.mime);
    return { url, key };
  }

  const absolutePath = join(UPLOAD_ROOT, key);
  await mkdir(join(UPLOAD_ROOT, safeFolder), { recursive: true });
  await writeFile(absolutePath, buffer);
  return { url: `/uploads/${key}`, key };
}

// One bucket check per process. Cleared on failure so the next upload retries.
let supabaseBucketReady: Promise<void> | null = null;

function supabaseConfig() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new AppError(500, 'STORAGE_MISCONFIGURED', 'File storage credentials are not configured');
  }
  return {
    baseUrl: env.SUPABASE_URL.replace(/\/$/, ''),
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
    bucket: env.SUPABASE_STORAGE_BUCKET,
  };
}

/** Creates the public bucket on first use. An existing bucket is fine. */
async function ensureSupabaseBucket(baseUrl: string, bucket: string, serviceKey: string) {
  const response = await fetch(`${baseUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ id: bucket, name: bucket, public: true }),
  });
  if (response.ok) return;

  const details = await response.text().catch(() => '');
  if (response.status === 409 || /already exists|duplicate/i.test(details)) return;
  throw new Error(`Supabase bucket check failed (${response.status}): ${details.slice(0, 200)}`);
}

async function uploadToSupabase(key: string, buffer: Buffer, mime: string): Promise<string> {
  const { baseUrl, serviceKey, bucket } = supabaseConfig();

  if (!supabaseBucketReady) {
    supabaseBucketReady = ensureSupabaseBucket(baseUrl, bucket, serviceKey).catch((error) => {
      supabaseBucketReady = null;
      throw error;
    });
  }

  const encodedBucket = encodeURIComponent(bucket);
  const encodedKey = key.split('/').map(encodeURIComponent).join('/');

  try {
    await supabaseBucketReady;
    const response = await fetch(`${baseUrl}/storage/v1/object/${encodedBucket}/${encodedKey}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        'Content-Type': mime,
        'Cache-Control': 'max-age=31536000',
      },
      body: new Uint8Array(buffer),
    });
    if (!response.ok) {
      const details = await response.text().catch(() => '');
      throw new Error(`Supabase upload failed (${response.status}): ${details.slice(0, 200)}`);
    }
  } catch (error) {
    logger.error('Supabase upload failed', { message: error instanceof Error ? error.message : String(error) });
    throw new AppError(502, 'STORAGE_UNAVAILABLE', 'The image could not be stored. Please try again.');
  }

  // Public object URL. The bucket is created as public above.
  return `${baseUrl}/storage/v1/object/public/${encodedBucket}/${encodedKey}`;
}

async function uploadToMinio(key: string, buffer: Buffer, mime: string): Promise<string> {
  if (!env.MINIO_ROOT_USER || !env.MINIO_ROOT_PASSWORD) {
    throw new AppError(500, 'STORAGE_MISCONFIGURED', 'File storage credentials are not configured');
  }

  // Loaded only when the MinIO driver is active.
  const { Client } = await import('minio');
  const client = new Client({
    endPoint: env.MINIO_ENDPOINT,
    port: env.MINIO_PORT,
    useSSL: env.MINIO_USE_SSL ?? false,
    accessKey: env.MINIO_ROOT_USER,
    secretKey: env.MINIO_ROOT_PASSWORD,
  });

  try {
    const exists = await client.bucketExists(env.MINIO_BUCKET);
    if (!exists) {
      await client.makeBucket(env.MINIO_BUCKET);
      await client.setBucketPolicy(
        env.MINIO_BUCKET,
        JSON.stringify({
          Version: '2012-10-17',
          Statement: [
            {
              Effect: 'Allow',
              Principal: { AWS: ['*'] },
              Action: ['s3:GetObject'],
              Resource: [`arn:aws:s3:::${env.MINIO_BUCKET}/*`],
            },
          ],
        }),
      );
    }
    await client.putObject(env.MINIO_BUCKET, key, buffer, buffer.length, { 'Content-Type': mime });
  } catch (error) {
    logger.error('MinIO upload failed', { message: error instanceof Error ? error.message : String(error) });
    throw new AppError(502, 'STORAGE_UNAVAILABLE', 'The image could not be stored. Please try again.');
  }

  const base = env.MINIO_PUBLIC_URL ?? `${env.MINIO_USE_SSL ? 'https' : 'http'}://${env.MINIO_ENDPOINT}:${env.MINIO_PORT}`;
  return `${base.replace(/\/$/, '')}/${env.MINIO_BUCKET}/${key}`;
}
