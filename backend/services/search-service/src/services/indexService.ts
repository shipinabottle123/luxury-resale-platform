import { Client } from '@elastic/elasticsearch';
import {
  listingMapping,
  productMapping,
  brandMapping,
  sellerMapping,
  searchHistoryMapping,
  userPreferencesMapping,
  aggregationsMapping
} from '../elasticsearch/mappings';
import { logger } from '../utils/logger';

interface IndexConfig {
  name: string;
  mapping: any;
  alias?: string;
}

interface ReindexStatus {
  taskId: string;
  completed: boolean;
  total: number;
  created: number;
  updated: number;
  deleted: number;
  failures: any[];
}

export class IndexService {
  private client: Client;
  private indexPrefix: string;

  constructor(client: Client, indexPrefix: string = '') {
    this.client = client;
    this.indexPrefix = indexPrefix;
  }

  /**
   * Initialize all indices with mappings
   */
  async initializeIndices(): Promise<void> {
    const indices: IndexConfig[] = [
      { name: 'listings', mapping: listingMapping },
      { name: 'products', mapping: productMapping },
      { name: 'brands', mapping: brandMapping },
      { name: 'sellers', mapping: sellerMapping },
      { name: 'search_history', mapping: searchHistoryMapping },
      { name: 'user_preferences', mapping: userPreferencesMapping },
      { name: 'aggregations', mapping: aggregationsMapping }
    ];

    logger.info('Initializing Elasticsearch indices...');

    for (const index of indices) {
      try {
        await this.createIndexIfNotExists(index.name, index.mapping);
        await this.updateAliases(index.name);
        logger.info(`Index ${index.name} initialized successfully`);
      } catch (error) {
        logger.error(`Failed to initialize index ${index.name}:`, error);
        throw error;
      }
    }

    logger.info('All indices initialized successfully');
  }

  /**
   * Create index with versioning if it doesn't exist
   */
  private async createIndexIfNotExists(indexName: string, mapping: any): Promise<void> {
    const fullIndexName = this.getFullIndexName(indexName);
    
    try {
      const exists = await this.client.indices.exists({ 
        index: fullIndexName 
      });

      if (!exists) {
        // Create versioned index
        const versionedName = `${fullIndexName}_v1`;
        
        await this.client.indices.create({
          index: versionedName,
          body: mapping
        });

        logger.info(`Created index: ${versionedName}`);

        // Create alias pointing to versioned index
        await this.client.indices.putAlias({
          index: versionedName,
          name: fullIndexName
        });

        logger.info(`Created alias: ${fullIndexName} -> ${versionedName}`);
      } else {
        logger.info(`Index ${fullIndexName} already exists`);
      }
    } catch (error) {
      logger.error(`Error creating index ${fullIndexName}:`, error);
      throw error;
    }
  }

  /**
   * Update index aliases for zero-downtime reindexing
   */
  private async updateAliases(indexName: string): Promise<void> {
    const fullIndexName = this.getFullIndexName(indexName);
    
    try {
      // Get current alias information
      const aliasInfo = await this.client.indices.getAlias({
        name: fullIndexName
      }).catch(() => null);

      if (!aliasInfo) {
        logger.info(`No alias updates needed for ${fullIndexName}`);
        return;
      }

      // Update read and write aliases
      const writeAlias = `${fullIndexName}_write`;
      const readAlias = `${fullIndexName}_read`;

      const actions = [];

      // Check if aliases need to be created
      const currentIndices = Object.keys(aliasInfo || {});
      if (currentIndices.length > 0) {
        const currentIndex = currentIndices[0];

        // Add write alias if not exists
        const hasWriteAlias = await this.client.indices.existsAlias({
          name: writeAlias
        });

        if (!hasWriteAlias) {
          actions.push({
            add: { index: currentIndex, alias: writeAlias }
          });
        }

        // Add read alias if not exists
        const hasReadAlias = await this.client.indices.existsAlias({
          name: readAlias
        });

        if (!hasReadAlias) {
          actions.push({
            add: { index: currentIndex, alias: readAlias }
          });
        }

        if (actions.length > 0) {
          await this.client.indices.updateAliases({
            body: { actions }
          });
          logger.info(`Updated aliases for ${fullIndexName}`);
        }
      }
    } catch (error) {
      logger.warn(`Could not update aliases for ${indexName}:`, error);
    }
  }

  /**
   * Reindex data from source to target index
   */
  async reindex(sourceIndex: string, targetIndex: string, script?: string): Promise<string> {
    const source = this.getFullIndexName(sourceIndex);
    const target = this.getFullIndexName(targetIndex);

    logger.info(`Starting reindex from ${source} to ${target}`);

    const response = await this.client.reindex({
      body: {
        source: { 
          index: source,
          size: 1000 // Batch size
        },
        dest: { 
          index: target,
          op_type: 'create' // Prevent overwriting
        },
        script: script ? { source: script } : undefined
      },
      wait_for_completion: false,
      requests_per_second: 500,
      slices: 'auto'
    });

    const taskId = response.task;
    logger.info(`Reindex task started with ID: ${taskId}`);

    return taskId;
  }

  /**
   * Monitor reindex task progress
   */
  async monitorReindexTask(taskId: string): Promise<ReindexStatus> {
    const response = await this.client.tasks.get({
      task_id: taskId
    });

    const task = response.task;
    const status = task.status;

    return {
      taskId,
      completed: response.completed,
      total: status.total,
      created: status.created,
      updated: status.updated,
      deleted: status.deleted,
      failures: task.failures || []
    };
  }

  /**
   * Switch alias atomically from old to new index
   */
  async switchAlias(aliasName: string, oldIndex: string, newIndex: string): Promise<void> {
    const alias = this.getFullIndexName(aliasName);
    const oldIndexName = this.getFullIndexName(oldIndex);
    const newIndexName = this.getFullIndexName(newIndex);

    logger.info(`Switching alias ${alias} from ${oldIndexName} to ${newIndexName}`);

    await this.client.indices.updateAliases({
      body: {
        actions: [
          { remove: { index: oldIndexName, alias } },
          { add: { index: newIndexName, alias } }
        ]
      }
    });

    logger.info(`Alias switch completed successfully`);
  }

  /**
   * Delete index
   */
  async deleteIndex(indexName: string): Promise<void> {
    const fullIndexName = this.getFullIndexName(indexName);
    
    logger.warn(`Deleting index: ${fullIndexName}`);
    
    await this.client.indices.delete({
      index: fullIndexName
    });

    logger.info(`Index ${fullIndexName} deleted successfully`);
  }

  /**
   * Refresh index to make documents searchable
   */
  async refreshIndex(indexName: string): Promise<void> {
    const fullIndexName = this.getFullIndexName(indexName);
    
    await this.client.indices.refresh({
      index: fullIndexName
    });
  }

  /**
   * Get index statistics
   */
  async getIndexStats(indexName: string): Promise<any> {
    const fullIndexName = this.getFullIndexName(indexName);
    
    const stats = await this.client.indices.stats({
      index: fullIndexName
    });

    return stats.indices[fullIndexName];
  }

  /**
   * Get index mapping
   */
  async getIndexMapping(indexName: string): Promise<any> {
    const fullIndexName = this.getFullIndexName(indexName);
    
    const mapping = await this.client.indices.getMapping({
      index: fullIndexName
    });

    return mapping[fullIndexName];
  }

  /**
   * Update index settings
   */
  async updateIndexSettings(indexName: string, settings: any): Promise<void> {
    const fullIndexName = this.getFullIndexName(indexName);
    
    await this.client.indices.putSettings({
      index: fullIndexName,
      body: settings
    });

    logger.info(`Updated settings for index ${fullIndexName}`);
  }

  /**
   * Create index template
   */
  async createIndexTemplate(templateName: string, pattern: string, mapping: any): Promise<void> {
    await this.client.indices.putTemplate({
      name: templateName,
      body: {
        index_patterns: [pattern],
        ...mapping
      }
    });

    logger.info(`Created index template: ${templateName}`);
  }

  /**
   * Force merge index segments
   */
  async forceMerge(indexName: string, maxSegments: number = 1): Promise<void> {
    const fullIndexName = this.getFullIndexName(indexName);
    
    logger.info(`Starting force merge for ${fullIndexName}`);
    
    await this.client.indices.forcemerge({
      index: fullIndexName,
      max_num_segments: maxSegments,
      flush: true
    });

    logger.info(`Force merge completed for ${fullIndexName}`);
  }

  /**
   * Clone index
   */
  async cloneIndex(sourceIndex: string, targetIndex: string): Promise<void> {
    const source = this.getFullIndexName(sourceIndex);
    const target = this.getFullIndexName(targetIndex);

    // Put source index in read-only mode
    await this.client.indices.putSettings({
      index: source,
      body: {
        settings: {
          'index.blocks.write': true
        }
      }
    });

    try {
      // Clone the index
      await this.client.indices.clone({
        index: source,
        target: target,
        body: {
          settings: {
            'index.number_of_replicas': 0,
            'index.blocks.write': null
          }
        }
      });

      logger.info(`Successfully cloned ${source} to ${target}`);
    } finally {
      // Remove read-only mode from source
      await this.client.indices.putSettings({
        index: source,
        body: {
          settings: {
            'index.blocks.write': null
          }
        }
      });
    }
  }

  /**
   * Optimize index for search performance
   */
  async optimizeForSearch(indexName: string): Promise<void> {
    const fullIndexName = this.getFullIndexName(indexName);

    await this.client.indices.putSettings({
      index: fullIndexName,
      body: {
        'index.refresh_interval': '30s',
        'index.number_of_replicas': 2,
        'index.search.slowlog.threshold.query.warn': '10s',
        'index.search.slowlog.threshold.fetch.warn': '1s',
        'index.indexing.slowlog.threshold.index.warn': '10s'
      }
    });

    await this.forceMerge(indexName, 5);

    logger.info(`Optimized ${fullIndexName} for search performance`);
  }

  /**
   * Get full index name with prefix
   */
  private getFullIndexName(indexName: string): string {
    return this.indexPrefix ? `${this.indexPrefix}_${indexName}` : indexName;
  }

  /**
   * Validate index health
   */
  async validateIndexHealth(indexName: string): Promise<boolean> {
    const fullIndexName = this.getFullIndexName(indexName);
    
    const health = await this.client.cluster.health({
      index: fullIndexName
    });

    const isHealthy = health.status === 'green' || health.status === 'yellow';
    
    if (!isHealthy) {
      logger.error(`Index ${fullIndexName} is unhealthy: ${health.status}`);
    }

    return isHealthy;
  }

  /**
   * Backup index snapshot
   */
  async createSnapshot(repositoryName: string, snapshotName: string, indices: string[]): Promise<void> {
    const fullIndices = indices.map(idx => this.getFullIndexName(idx));
    
    await this.client.snapshot.create({
      repository: repositoryName,
      snapshot: snapshotName,
      body: {
        indices: fullIndices.join(','),
        include_global_state: false,
        metadata: {
          taken_by: 'index_service',
          taken_at: new Date().toISOString()
        }
      }
    });

    logger.info(`Created snapshot ${snapshotName} in repository ${repositoryName}`);
  }

  /**
   * Restore index from snapshot
   */
  async restoreSnapshot(
    repositoryName: string, 
    snapshotName: string, 
    indices?: string[]
  ): Promise<void> {
    const body: any = {
      include_global_state: false
    };

    if (indices) {
      body.indices = indices.map(idx => this.getFullIndexName(idx)).join(',');
    }

    await this.client.snapshot.restore({
      repository: repositoryName,
      snapshot: snapshotName,
      body
    });

    logger.info(`Restored snapshot ${snapshotName} from repository ${repositoryName}`);
  }
}