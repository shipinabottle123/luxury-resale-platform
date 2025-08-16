import { S3Service } from './s3.service';
import { 
  S3Client, 
  PutObjectCommand, 
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  HeadObjectCommand,
  CopyObjectCommand 
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'stream';

// Mock AWS SDK
jest.mock('@aws-sdk/client-s3');
jest.mock('@aws-sdk/s3-request-presigner');
jest.mock('../utils/aws-client', () => ({
  s3Client: {},
  AWS_BUCKETS: {
    IMAGES: 'test-images-bucket',
    SCRAPED_DATA: 'test-scraped-bucket',
    BACKUPS: 'test-backups-bucket',
    EXPORTS: 'test-exports-bucket',
  },
  getS3Url: jest.fn((bucket, key) => `https://${bucket}.s3.us-east-1.amazonaws.com/${key}`),
  isLocalStack: false,
}));

describe('S3Service', () => {
  let s3Service: S3Service;
  let mockS3Client: jest.Mocked<S3Client>;

  beforeEach(() => {
    s3Service = new S3Service('IMAGES');
    mockS3Client = S3Client as any;
    mockS3Client.send = jest.fn();
    jest.clearAllMocks();
  });

  describe('uploadFile', () => {
    it('should upload a file successfully', async () => {
      const mockBuffer = Buffer.from('test file content');
      const key = 'test/file.txt';
      
      mockS3Client.send.mockResolvedValueOnce({});

      const result = await s3Service.uploadFile(mockBuffer, key, {
        contentType: 'text/plain',
        metadata: { uploadedBy: 'user-123' },
      });

      expect(result).toEqual({
        url: 'https://test-images-bucket.s3.us-east-1.amazonaws.com/test/file.txt',
        key,
        bucket: 'test-images-bucket',
      });

      expect(mockS3Client.send).toHaveBeenCalledWith(
        expect.any(PutObjectCommand)
      );

      const command = (mockS3Client.send as jest.Mock).mock.calls[0][0];
      expect(command.input).toEqual({
        Bucket: 'test-images-bucket',
        Key: key,
        Body: mockBuffer,
        ContentType: 'text/plain',
        Metadata: { uploadedBy: 'user-123' },
      });
    });

    it('should handle upload errors', async () => {
      const error = new Error('S3 upload failed');
      mockS3Client.send.mockRejectedValueOnce(error);

      await expect(
        s3Service.uploadFile(Buffer.from('test'), 'test.txt')
      ).rejects.toThrow('Failed to upload file to S3');
    });
  });

  describe('uploadImage', () => {
    it('should upload an image with auto-generated key', async () => {
      const imageBuffer = Buffer.from('image data');
      mockS3Client.send.mockResolvedValueOnce({});

      const result = await s3Service.uploadImage(imageBuffer, {
        contentType: 'image/jpeg',
        prefix: 'products',
      });

      expect(result.key).toMatch(/^products\/[a-f0-9-]+\.jpg$/);
      expect(result.url).toContain('test-images-bucket');

      const command = (mockS3Client.send as jest.Mock).mock.calls[0][0];
      expect(command.input.ContentType).toBe('image/jpeg');
      expect(command.input.ACL).toBe('public-read');
    });
  });

  describe('downloadFile', () => {
    it('should download a file successfully', async () => {
      const mockData = 'downloaded content';
      const mockStream = new Readable();
      mockStream.push(mockData);
      mockStream.push(null);

      mockS3Client.send.mockResolvedValueOnce({
        Body: mockStream,
      });

      const result = await s3Service.downloadFile('test/file.txt');

      expect(result.toString()).toBe(mockData);
      expect(mockS3Client.send).toHaveBeenCalledWith(
        expect.any(GetObjectCommand)
      );
    });

    it('should handle download errors', async () => {
      mockS3Client.send.mockResolvedValueOnce({
        Body: null,
      });

      await expect(
        s3Service.downloadFile('test/file.txt')
      ).rejects.toThrow('No body in S3 response');
    });
  });

  describe('getPresignedUrl', () => {
    it('should generate a presigned GET URL', async () => {
      const mockUrl = 'https://test-bucket.s3.amazonaws.com/test.txt?signature=xxx';
      (getSignedUrl as jest.Mock).mockResolvedValueOnce(mockUrl);

      const result = await s3Service.getPresignedUrl('test.txt', 'get', {
        expiresIn: 7200,
      });

      expect(result).toBe(mockUrl);
      expect(getSignedUrl).toHaveBeenCalledWith(
        expect.anything(),
        expect.any(GetObjectCommand),
        { expiresIn: 7200 }
      );
    });

    it('should generate a presigned PUT URL', async () => {
      const mockUrl = 'https://test-bucket.s3.amazonaws.com/upload.txt?signature=xxx';
      (getSignedUrl as jest.Mock).mockResolvedValueOnce(mockUrl);

      const result = await s3Service.getPresignedUrl('upload.txt', 'put', {
        contentType: 'text/plain',
      });

      expect(result).toBe(mockUrl);
      expect(getSignedUrl).toHaveBeenCalledWith(
        expect.anything(),
        expect.any(PutObjectCommand),
        expect.any(Object)
      );
    });
  });

  describe('deleteFile', () => {
    it('should delete a file successfully', async () => {
      mockS3Client.send.mockResolvedValueOnce({});

      await s3Service.deleteFile('test/file.txt');

      expect(mockS3Client.send).toHaveBeenCalledWith(
        expect.any(DeleteObjectCommand)
      );

      const command = (mockS3Client.send as jest.Mock).mock.calls[0][0];
      expect(command.input).toEqual({
        Bucket: 'test-images-bucket',
        Key: 'test/file.txt',
      });
    });
  });

  describe('listFiles', () => {
    it('should list files in a bucket', async () => {
      const mockFiles = [
        { Key: 'file1.jpg', Size: 1024, LastModified: new Date() },
        { Key: 'file2.jpg', Size: 2048, LastModified: new Date() },
      ];

      mockS3Client.send.mockResolvedValueOnce({
        Contents: mockFiles,
        NextContinuationToken: 'next-token',
      });

      const result = await s3Service.listFiles({
        prefix: 'images/',
        maxKeys: 10,
      });

      expect(result.files).toHaveLength(2);
      expect(result.files[0].key).toBe('file1.jpg');
      expect(result.nextToken).toBe('next-token');

      expect(mockS3Client.send).toHaveBeenCalledWith(
        expect.any(ListObjectsV2Command)
      );
    });

    it('should handle empty bucket', async () => {
      mockS3Client.send.mockResolvedValueOnce({
        Contents: [],
      });

      const result = await s3Service.listFiles();

      expect(result.files).toHaveLength(0);
      expect(result.nextToken).toBeUndefined();
    });
  });

  describe('fileExists', () => {
    it('should return true if file exists', async () => {
      mockS3Client.send.mockResolvedValueOnce({
        ContentLength: 1024,
      });

      const exists = await s3Service.fileExists('test/file.txt');

      expect(exists).toBe(true);
      expect(mockS3Client.send).toHaveBeenCalledWith(
        expect.any(HeadObjectCommand)
      );
    });

    it('should return false if file does not exist', async () => {
      const error: any = new Error('Not Found');
      error.name = 'NotFound';
      error.$metadata = { httpStatusCode: 404 };
      
      mockS3Client.send.mockRejectedValueOnce(error);

      const exists = await s3Service.fileExists('nonexistent.txt');

      expect(exists).toBe(false);
    });

    it('should throw error for other failures', async () => {
      const error = new Error('Access Denied');
      mockS3Client.send.mockRejectedValueOnce(error);

      await expect(
        s3Service.fileExists('forbidden.txt')
      ).rejects.toThrow('Access Denied');
    });
  });

  describe('copyFile', () => {
    it('should copy a file successfully', async () => {
      mockS3Client.send.mockResolvedValueOnce({});

      await s3Service.copyFile('source.txt', 'destination.txt', {
        metadata: { copiedAt: new Date().toISOString() },
      });

      expect(mockS3Client.send).toHaveBeenCalledWith(
        expect.any(CopyObjectCommand)
      );

      const command = (mockS3Client.send as jest.Mock).mock.calls[0][0];
      expect(command.input).toEqual({
        Bucket: 'test-images-bucket',
        Key: 'destination.txt',
        CopySource: 'test-images-bucket/source.txt',
        Metadata: { copiedAt: expect.any(String) },
      });
    });
  });

  describe('moveFile', () => {
    it('should move a file (copy then delete)', async () => {
      mockS3Client.send
        .mockResolvedValueOnce({}) // Copy
        .mockResolvedValueOnce({}); // Delete

      await s3Service.moveFile('old-location.txt', 'new-location.txt');

      expect(mockS3Client.send).toHaveBeenCalledTimes(2);
      
      // First call should be copy
      expect(mockS3Client.send).toHaveBeenNthCalledWith(1,
        expect.any(CopyObjectCommand)
      );
      
      // Second call should be delete
      expect(mockS3Client.send).toHaveBeenNthCalledWith(2,
        expect.any(DeleteObjectCommand)
      );
    });
  });

  describe('generateKey', () => {
    it('should generate a properly structured S3 key', () => {
      const key = s3Service.generateKey('image', '.jpg', 'products');
      
      const date = new Date();
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      
      expect(key).toMatch(
        new RegExp(`^image/products/${year}/${month}/${day}/[a-f0-9-]+\\.jpg$`)
      );
    });

    it('should generate key without prefix', () => {
      const key = s3Service.generateKey('document', '.pdf');
      
      const date = new Date();
      const year = date.getFullYear();
      
      expect(key).toMatch(
        new RegExp(`^document/${year}/\\d{2}/\\d{2}/[a-f0-9-]+\\.pdf$`)
      );
    });
  });
});