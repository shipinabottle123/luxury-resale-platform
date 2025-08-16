import { Client } from '@elastic/elasticsearch';
import { BaseWorker } from './baseWorker';
import { Job } from '../queue/queueManager';
import { config } from '../config';
import { logger } from '../utils/logger';

interface IndexJob {
  action: 'index' | 'update' | 'delete' | 'bulk';
  index: string;
  id?: string;
  document?: any;
  documents?: any[];
  script?: any;
  query?: any;
}

export class SearchIndexWorker extends BaseWorker {
  private elasticClient: Client;
  private bulkBuffer: any[] = [];
  private bulkFlushInterval: NodeJS.Timer | null = null;
  private bulkFlushSize = 100;
  private bulkFlushTime = 5000; // 5 seconds

  constructor() {
    super({
      queueName: 'search.index',
      concurrency: 10,
      maxRetries: 3,
      timeout: 30000,
    });

    this.elasticClient = new Client({
      node: config.ELASTICSEARCH_URL,
      auth: {
        username: config.ELASTICSEARCH_USERNAME,
        password: config.ELASTICSEARCH_PASSWORD,
      },
    });
  }

  async start(): Promise<void> {
    // Verify Elasticsearch connection
    try {
      const health = await this.elasticClient.cluster.health();
      logger.info('Elasticsearch cluster health:', health);
    } catch (error) {
      logger.error('Failed to connect to Elasticsearch:', error);
      throw error;
    }

    // Start bulk flush interval
    this.startBulkFlush();

    await super.start();
  }

  async stop(): Promise<void> {
    // Flush any remaining bulk operations
    await this.flushBulk();
    
    // Stop bulk flush interval
    if (this.bulkFlushInterval) {
      clearInterval(this.bulkFlushInterval);
      this.bulkFlushInterval = null;
    }

    await super.stop();
  }

  async process(job: Job): Promise<void> {
    const indexJob = job.data as IndexJob;

    switch (indexJob.action) {
      case 'index':
        await this.indexDocument(indexJob);
        break;
      
      case 'update':
        await this.updateDocument(indexJob);
        break;
      
      case 'delete':
        await this.deleteDocument(indexJob);
        break;
      
      case 'bulk':
        await this.bulkOperation(indexJob);
        break;
      
      default:
        throw new Error(`Unknown action: ${indexJob.action}`);
    }
  }

  private async indexDocument(job: IndexJob): Promise<void> {
    if (!job.document || !job.index) {
      throw new Error('Missing document or index for indexing');
    }

    // Add to bulk buffer for efficiency
    this.bulkBuffer.push(
      { index: { _index: job.index, _id: job.id } },
      job.document
    );

    // Flush if buffer is full
    if (this.bulkBuffer.length >= this.bulkFlushSize * 2) {
      await this.flushBulk();
    }

    this.log('debug', 'Document queued for indexing', {
      index: job.index,
      id: job.id,
    });
  }

  private async updateDocument(job: IndexJob): Promise<void> {
    if (!job.id || !job.index) {
      throw new Error('Missing id or index for update');
    }

    if (job.script) {
      // Script-based update
      await this.elasticClient.update({
        index: job.index,
        id: job.id,
        script: job.script,
        retry_on_conflict: 3,
      });
    } else if (job.document) {
      // Partial document update
      await this.elasticClient.update({
        index: job.index,
        id: job.id,
        doc: job.document,
        doc_as_upsert: true,
        retry_on_conflict: 3,
      });
    } else {
      throw new Error('No update data provided');
    }

    this.log('debug', 'Document updated', {
      index: job.index,
      id: job.id,
    });
  }

  private async deleteDocument(job: IndexJob): Promise<void> {
    if (!job.id || !job.index) {
      throw new Error('Missing id or index for deletion');
    }

    await this.elasticClient.delete({
      index: job.index,
      id: job.id,
      refresh: false,
    });

    this.log('debug', 'Document deleted', {
      index: job.index,
      id: job.id,
    });
  }

  private async bulkOperation(job: IndexJob): Promise<void> {
    if (!job.documents || !Array.isArray(job.documents)) {
      throw new Error('Missing documents array for bulk operation');
    }

    const operations: any[] = [];
    
    for (const doc of job.documents) {
      if (doc.action === 'index') {
        operations.push(
          { index: { _index: doc.index || job.index, _id: doc.id } },
          doc.document
        );
      } else if (doc.action === 'update') {
        operations.push(
          { update: { _index: doc.index || job.index, _id: doc.id } },
          { doc: doc.document, doc_as_upsert: true }
        );
      } else if (doc.action === 'delete') {
        operations.push(
          { delete: { _index: doc.index || job.index, _id: doc.id } }
        );
      }
    }

    const response = await this.elasticClient.bulk({
      operations,
      refresh: false,
    });

    if (response.errors) {
      const errors = response.items
        .filter((item: any) => item.index?.error || item.update?.error || item.delete?.error)
        .map((item: any) => item.index?.error || item.update?.error || item.delete?.error);
      
      this.log('error', 'Bulk operation had errors', { errors });
      throw new Error(`Bulk operation failed with ${errors.length} errors`);
    }

    this.log('info', 'Bulk operation completed', {
      total: job.documents.length,
      took: response.took,
    });
  }

  private startBulkFlush(): void {
    this.bulkFlushInterval = setInterval(async () => {
      if (this.bulkBuffer.length > 0) {
        await this.flushBulk();
      }
    }, this.bulkFlushTime);
  }

  private async flushBulk(): Promise<void> {
    if (this.bulkBuffer.length === 0) return;

    const operations = [...this.bulkBuffer];
    this.bulkBuffer = [];

    try {
      const response = await this.elasticClient.bulk({
        operations,
        refresh: false,
      });

      if (response.errors) {
        const errors = response.items
          .filter((item: any) => item.index?.error)
          .map((item: any) => item.index.error);
        
        this.log('error', 'Bulk flush had errors', { 
          errors: errors.slice(0, 5), // Log first 5 errors
          totalErrors: errors.length,
        });
      }

      this.log('info', 'Bulk flush completed', {
        documents: operations.length / 2,
        took: response.took,
      });
    } catch (error) {
      this.log('error', 'Bulk flush failed', error);
      // Re-add to buffer for retry
      this.bulkBuffer.unshift(...operations);
      throw error;
    }
  }
}

export class SearchUpdateWorker extends BaseWorker {
  private elasticClient: Client;

  constructor() {
    super({
      queueName: 'search.update',
      concurrency: 5,
      maxRetries: 3,
      timeout: 30000,
    });

    this.elasticClient = new Client({
      node: config.ELASTICSEARCH_URL,
      auth: {
        username: config.ELASTICSEARCH_USERNAME,
        password: config.ELASTICSEARCH_PASSWORD,
      },
    });
  }

  async process(job: Job): Promise<void> {
    const { index, query, script } = job.data;

    if (!index || !query || !script) {
      throw new Error('Missing required fields for update by query');
    }

    const response = await this.elasticClient.updateByQuery({
      index,
      query,
      script,
      conflicts: 'proceed',
      refresh: false,
      slices: 'auto',
    });

    this.log('info', 'Update by query completed', {
      index,
      updated: response.updated,
      total: response.total,
      took: response.took,
    });
  }
}

export class SearchDeleteWorker extends BaseWorker {
  private elasticClient: Client;

  constructor() {
    super({
      queueName: 'search.delete',
      concurrency: 3,
      maxRetries: 3,
      timeout: 60000,
    });

    this.elasticClient = new Client({
      node: config.ELASTICSEARCH_URL,
      auth: {
        username: config.ELASTICSEARCH_USERNAME,
        password: config.ELASTICSEARCH_PASSWORD,
      },
    });
  }

  async process(job: Job): Promise<void> {
    const { index, query } = job.data;

    if (!index || !query) {
      throw new Error('Missing required fields for delete by query');
    }

    const response = await this.elasticClient.deleteByQuery({
      index,
      query,
      conflicts: 'proceed',
      refresh: false,
      slices: 'auto',
    });

    this.log('info', 'Delete by query completed', {
      index,
      deleted: response.deleted,
      total: response.total,
      took: response.took,
    });
  }
}