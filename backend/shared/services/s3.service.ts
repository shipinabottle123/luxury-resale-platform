import { 
  PutObjectCommand, 
  GetObjectCommand, 
  DeleteObjectCommand,
  ListObjectsV2Command,
  HeadObjectCommand,
  CopyObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { s3Client, AWS_BUCKETS, getS3Url, isLocalStack } from '../utils/aws-client';
import { Readable } from 'stream';
import { v4 as uuidv4 } from 'uuid';

export class S3Service {
  private defaultBucket: string;

  constructor(defaultBucket: keyof typeof AWS_BUCKETS = 'IMAGES') {
    this.defaultBucket = AWS_BUCKETS[defaultBucket];
  }

  /**
   * Upload a file to S3
   */
  async uploadFile(
    file: Buffer | Readable | string,
    key: string,
    options?: {
      bucket?: string;
      contentType?: string;
      metadata?: Record<string, string>;
      acl?: 'private' | 'public-read';
    }
  ): Promise<{ url: string; key: string; bucket: string }> {
    const bucket = options?.bucket || this.defaultBucket;
    
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: file,
      ContentType: options?.contentType,
      Metadata: options?.metadata,
      ...(options?.acl && { ACL: options.acl }),
    });

    try {
      await s3Client.send(command);
      
      const url = getS3Url(bucket, key);
      
      return {
        url,
        key,
        bucket,
      };
    } catch (error) {
      console.error('S3 upload failed:', error);
      throw new Error(`Failed to upload file to S3: ${error}`);
    }
  }

  /**
   * Upload an image with automatic key generation
   */
  async uploadImage(
    image: Buffer,
    options?: {
      prefix?: string;
      contentType?: string;
      metadata?: Record<string, string>;
    }
  ): Promise<{ url: string; key: string }> {
    const extension = this.getExtensionFromContentType(options?.contentType || 'image/jpeg');
    const prefix = options?.prefix || 'uploads';
    const key = `${prefix}/${uuidv4()}${extension}`;

    const result = await this.uploadFile(image, key, {
      bucket: AWS_BUCKETS.IMAGES,
      contentType: options?.contentType || 'image/jpeg',
      metadata: options?.metadata,
      acl: 'public-read', // Images are typically public
    });

    return {
      url: result.url,
      key: result.key,
    };
  }

  /**
   * Download a file from S3
   */
  async downloadFile(
    key: string,
    bucket?: string
  ): Promise<Buffer> {
    const command = new GetObjectCommand({
      Bucket: bucket || this.defaultBucket,
      Key: key,
    });

    try {
      const response = await s3Client.send(command);
      
      if (!response.Body) {
        throw new Error('No body in S3 response');
      }

      // Convert stream to buffer
      const stream = response.Body as Readable;
      const chunks: Buffer[] = [];
      
      return new Promise((resolve, reject) => {
        stream.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        stream.on('error', reject);
        stream.on('end', () => resolve(Buffer.concat(chunks)));
      });
    } catch (error) {
      console.error('S3 download failed:', error);
      throw new Error(`Failed to download file from S3: ${error}`);
    }
  }

  /**
   * Get a presigned URL for temporary access
   */
  async getPresignedUrl(
    key: string,
    operation: 'get' | 'put' = 'get',
    options?: {
      bucket?: string;
      expiresIn?: number; // seconds
      contentType?: string;
    }
  ): Promise<string> {
    const bucket = options?.bucket || this.defaultBucket;
    
    const command = operation === 'get'
      ? new GetObjectCommand({ Bucket: bucket, Key: key })
      : new PutObjectCommand({ 
          Bucket: bucket, 
          Key: key,
          ...(options?.contentType && { ContentType: options.contentType }),
        });

    try {
      const url = await getSignedUrl(s3Client, command, {
        expiresIn: options?.expiresIn || 3600, // 1 hour default
      });

      // Fix LocalStack URL if needed
      if (isLocalStack) {
        return url.replace('localstack', 'localhost');
      }

      return url;
    } catch (error) {
      console.error('Failed to generate presigned URL:', error);
      throw new Error(`Failed to generate presigned URL: ${error}`);
    }
  }

  /**
   * Delete a file from S3
   */
  async deleteFile(
    key: string,
    bucket?: string
  ): Promise<void> {
    const command = new DeleteObjectCommand({
      Bucket: bucket || this.defaultBucket,
      Key: key,
    });

    try {
      await s3Client.send(command);
    } catch (error) {
      console.error('S3 delete failed:', error);
      throw new Error(`Failed to delete file from S3: ${error}`);
    }
  }

  /**
   * List files in a bucket
   */
  async listFiles(
    options?: {
      bucket?: string;
      prefix?: string;
      maxKeys?: number;
      continuationToken?: string;
    }
  ): Promise<{
    files: Array<{ key: string; size: number; lastModified: Date }>;
    nextToken?: string;
  }> {
    const command = new ListObjectsV2Command({
      Bucket: options?.bucket || this.defaultBucket,
      Prefix: options?.prefix,
      MaxKeys: options?.maxKeys || 1000,
      ContinuationToken: options?.continuationToken,
    });

    try {
      const response = await s3Client.send(command);
      
      const files = (response.Contents || []).map(item => ({
        key: item.Key!,
        size: item.Size || 0,
        lastModified: item.LastModified || new Date(),
      }));

      return {
        files,
        nextToken: response.NextContinuationToken,
      };
    } catch (error) {
      console.error('S3 list failed:', error);
      throw new Error(`Failed to list files from S3: ${error}`);
    }
  }

  /**
   * Check if a file exists
   */
  async fileExists(
    key: string,
    bucket?: string
  ): Promise<boolean> {
    const command = new HeadObjectCommand({
      Bucket: bucket || this.defaultBucket,
      Key: key,
    });

    try {
      await s3Client.send(command);
      return true;
    } catch (error: any) {
      if (error.name === 'NotFound' || error.$metadata?.httpStatusCode === 404) {
        return false;
      }
      throw error;
    }
  }

  /**
   * Copy a file within S3
   */
  async copyFile(
    sourceKey: string,
    destinationKey: string,
    options?: {
      sourceBucket?: string;
      destinationBucket?: string;
      metadata?: Record<string, string>;
    }
  ): Promise<void> {
    const sourceBucket = options?.sourceBucket || this.defaultBucket;
    const destinationBucket = options?.destinationBucket || this.defaultBucket;

    const command = new CopyObjectCommand({
      Bucket: destinationBucket,
      Key: destinationKey,
      CopySource: `${sourceBucket}/${sourceKey}`,
      Metadata: options?.metadata,
    });

    try {
      await s3Client.send(command);
    } catch (error) {
      console.error('S3 copy failed:', error);
      throw new Error(`Failed to copy file in S3: ${error}`);
    }
  }

  /**
   * Move a file within S3 (copy then delete)
   */
  async moveFile(
    sourceKey: string,
    destinationKey: string,
    options?: {
      sourceBucket?: string;
      destinationBucket?: string;
    }
  ): Promise<void> {
    await this.copyFile(sourceKey, destinationKey, options);
    await this.deleteFile(sourceKey, options?.sourceBucket);
  }

  /**
   * Helper to get file extension from content type
   */
  private getExtensionFromContentType(contentType: string): string {
    const mimeToExt: Record<string, string> = {
      'image/jpeg': '.jpg',
      'image/jpg': '.jpg',
      'image/png': '.png',
      'image/gif': '.gif',
      'image/webp': '.webp',
      'image/svg+xml': '.svg',
      'application/pdf': '.pdf',
      'application/json': '.json',
      'text/plain': '.txt',
      'text/csv': '.csv',
    };

    return mimeToExt[contentType] || '.bin';
  }

  /**
   * Generate a unique S3 key with proper structure
   */
  generateKey(
    type: 'image' | 'document' | 'export' | 'backup',
    extension: string,
    prefix?: string
  ): string {
    const date = new Date();
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    
    const basePath = prefix 
      ? `${type}/${prefix}/${year}/${month}/${day}`
      : `${type}/${year}/${month}/${day}`;
    
    return `${basePath}/${uuidv4()}${extension}`;
  }
}

// Export singleton instance for common use
export const s3Service = new S3Service();

export default S3Service;