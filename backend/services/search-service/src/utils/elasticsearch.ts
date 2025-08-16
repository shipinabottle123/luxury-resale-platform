import { Client } from '@elastic/elasticsearch';
import { config } from '../config';
import { logger } from './logger';

export const initializeElasticsearch = async (client: Client): Promise<void> => {
  try {
    // Check if cluster is healthy
    const health = await client.cluster.health();
    logger.info(`Elasticsearch cluster health: ${health.status}`);
    
    // Create listings index if it doesn't exist
    const listingsIndexExists = await client.indices.exists({
      index: config.LISTINGS_INDEX,
    });
    
    if (!listingsIndexExists) {
      await createListingsIndex(client);
      logger.info(`Created index: ${config.LISTINGS_INDEX}`);
    }
    
    // Create price history index if it doesn't exist
    const priceHistoryIndexExists = await client.indices.exists({
      index: config.PRICE_HISTORY_INDEX,
    });
    
    if (!priceHistoryIndexExists) {
      await createPriceHistoryIndex(client);
      logger.info(`Created index: ${config.PRICE_HISTORY_INDEX}`);
    }
    
  } catch (error) {
    logger.error('Failed to initialize Elasticsearch:', error);
    throw error;
  }
};

const createListingsIndex = async (client: Client): Promise<void> => {
  await client.indices.create({
    index: config.LISTINGS_INDEX,
    body: {
      settings: {
        number_of_shards: 2,
        number_of_replicas: 1,
        analysis: {
          analyzer: {
            luxury_analyzer: {
              type: 'custom',
              tokenizer: 'standard',
              filter: ['lowercase', 'asciifolding', 'luxury_synonyms', 'stop'],
            },
          },
          filter: {
            luxury_synonyms: {
              type: 'synonym',
              synonyms: [
                'bag,handbag,purse',
                'watch,timepiece',
                'shoe,footwear,sneaker',
                'dress,gown',
                'jacket,coat,blazer',
                'jewelry,jewellery',
                'scarf,shawl',
                'wallet,purse',
                'belt,strap',
                'sunglasses,shades',
              ],
            },
          },
        },
      },
      mappings: {
        properties: {
          id: { type: 'keyword' },
          title: {
            type: 'text',
            analyzer: 'luxury_analyzer',
            fields: {
              keyword: { type: 'keyword' },
              suggest: { type: 'completion' },
            },
          },
          description: {
            type: 'text',
            analyzer: 'luxury_analyzer',
          },
          brand: {
            type: 'keyword',
            fields: {
              text: { type: 'text' },
            },
          },
          category: {
            type: 'keyword',
            fields: {
              text: { type: 'text' },
            },
          },
          subcategory: { type: 'keyword' },
          price: { type: 'float' },
          originalPrice: { type: 'float' },
          discountPercentage: { type: 'float' },
          currency: { type: 'keyword' },
          condition: { type: 'keyword' },
          size: { type: 'keyword' },
          color: {
            type: 'keyword',
            fields: {
              text: { type: 'text' },
            },
          },
          materials: { type: 'keyword' },
          imageUrls: { type: 'keyword' },
          thumbnailUrl: { type: 'keyword' },
          platform: { type: 'keyword' },
          platformListingId: { type: 'keyword' },
          url: { type: 'keyword' },
          sellerName: { type: 'keyword' },
          sellerRating: { type: 'float' },
          sellerLocation: {
            type: 'geo_point',
          },
          shippingPrice: { type: 'float' },
          isAuthenticated: { type: 'boolean' },
          hasOriginalReceipt: { type: 'boolean' },
          yearManufactured: { type: 'integer' },
          viewCount: { type: 'integer' },
          favoriteCount: { type: 'integer' },
          dealScore: { type: 'float' }, // 0-100 score based on price vs market value
          createdAt: { type: 'date' },
          updatedAt: { type: 'date' },
          lastScrapedAt: { type: 'date' },
          soldAt: { type: 'date' },
          isSold: { type: 'boolean' },
          // Vector embedding for image similarity search
          imageEmbedding: {
            type: 'dense_vector',
            dims: 512,
            index: true,
            similarity: 'cosine',
          },
        },
      },
    },
  });
};

const createPriceHistoryIndex = async (client: Client): Promise<void> => {
  await client.indices.create({
    index: config.PRICE_HISTORY_INDEX,
    body: {
      settings: {
        number_of_shards: 1,
        number_of_replicas: 1,
      },
      mappings: {
        properties: {
          listingId: { type: 'keyword' },
          platform: { type: 'keyword' },
          price: { type: 'float' },
          currency: { type: 'keyword' },
          timestamp: { type: 'date' },
          changeAmount: { type: 'float' },
          changePercentage: { type: 'float' },
        },
      },
    },
  });
};

export const bulkIndexListings = async (
  client: Client,
  listings: any[]
): Promise<void> => {
  if (listings.length === 0) return;
  
  const body = listings.flatMap((doc) => [
    { index: { _index: config.LISTINGS_INDEX, _id: doc.id } },
    doc,
  ]);
  
  const result = await client.bulk({ body, refresh: true });
  
  if (result.errors) {
    const erroredDocuments = result.items.filter((item: any) => item.index?.error);
    logger.error('Failed to index some listings:', erroredDocuments);
  } else {
    logger.info(`Successfully indexed ${listings.length} listings`);
  }
};

export const deleteListingById = async (
  client: Client,
  listingId: string
): Promise<void> => {
  await client.delete({
    index: config.LISTINGS_INDEX,
    id: listingId,
    refresh: true,
  });
  logger.info(`Deleted listing: ${listingId}`);
};