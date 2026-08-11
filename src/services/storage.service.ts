import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { config } from '../config/env.js';

export class StorageService {
  private s3Client: S3Client | null = null;
  private bucketName: string;

  constructor() {
    this.bucketName = process.env.S3_BUCKET_NAME || 'documents-storage';
    this.initS3Client();
  }

  private initS3Client() {
    const endpoint = process.env.S3_ENDPOINT || 'https://s3.us-east-1.wasabisys.com';
    const accessKeyId = process.env.S3_ACCESS_KEY || '';
    const secretAccessKey = process.env.S3_SECRET_KEY || '';
    const region = process.env.S3_REGION || 'us-east-1';

    if (accessKeyId && secretAccessKey) {
      this.s3Client = new S3Client({
        endpoint,
        region,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
        forcePathStyle: true,
      });
      console.log(`[StorageService] S3 Storage Client initialized for endpoint: ${endpoint}`);
    } else {
      console.warn('[StorageService] Warning: S3 credentials missing. Local fallback enabled.');
    }
  }

  /**
   * Upload a file buffer to S3 storage.
   */
  public async uploadFile(fileBuffer: Buffer, key: string, mimeType: string): Promise<string> {
    if (!this.s3Client) {
      return key; // Fallback key
    }

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      Body: fileBuffer,
      ContentType: mimeType,
    });

    await this.s3Client.send(command);
    console.log(`[StorageService] Uploaded file to S3: ${key}`);
    return key;
  }

  /**
   * Generate a signed temporary download URL.
   */
  public async getSignedDownloadUrl(key: string, expiresIn = 3600): Promise<string> {
    if (!this.s3Client) return key;

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    return await getSignedUrl(this.s3Client, command, { expiresIn });
  }

  /**
   * Delete a file from S3 storage.
   */
  public async deleteFile(key: string): Promise<void> {
    if (!this.s3Client) return;

    try {
      const command = new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });
      await this.s3Client.send(command);
      console.log(`[StorageService] Deleted file from S3: ${key}`);
    } catch (err) {
      console.warn('[StorageService] Failed to delete S3 file:', err);
    }
  }
}

export const storageService = new StorageService();
