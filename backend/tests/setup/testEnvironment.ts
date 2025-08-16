import { exec } from 'child_process';
import { promisify } from 'util';
import path from 'path';
import { Client } from '@elastic/elasticsearch';
import Redis from 'ioredis';
import amqp from 'amqplib';
import { MongoClient } from 'mongodb';
import { PrismaClient } from '@prisma/client';

const execAsync = promisify(exec);

export interface TestServices {
  postgres: string;
  mongodb: string;
  redis: Redis;
  elasticsearch: Client;
  rabbitmq: amqp.Connection;
}

export class TestEnvironment {
  private services: Partial<TestServices> = {};
  private prismaClients: Map<string, PrismaClient> = new Map();
  private mongoClient?: MongoClient;
  private isSetup = false;

  /**
   * Setup test environment with all required services
   */
  async setup(): Promise<void> {
    if (this.isSetup) {
      console.log('Test environment already setup');
      return;
    }

    console.log('Setting up test environment...');

    try {
      // Check if Docker services are running
      await this.verifyDockerServices();

      // Connect to services
      await this.connectToServices();

      // Run database migrations
      await this.runMigrations();

      // Seed test data
      await this.seedTestData();

      this.isSetup = true;
      console.log('Test environment setup complete');
    } catch (error) {
      console.error('Failed to setup test environment:', error);
      throw error;
    }
  }

  /**
   * Teardown test environment
   */
  async teardown(): Promise<void> {
    console.log('Tearing down test environment...');

    // Close all connections
    for (const [, client] of this.prismaClients) {
      await client.$disconnect();
    }

    if (this.mongoClient) {
      await this.mongoClient.close();
    }

    if (this.services.redis) {
      await this.services.redis.quit();
    }

    if (this.services.elasticsearch) {
      await this.services.elasticsearch.close();
    }

    if (this.services.rabbitmq) {
      await this.services.rabbitmq.close();
    }

    this.isSetup = false;
    console.log('Test environment teardown complete');
  }

  /**
   * Verify Docker services are running
   */
  private async verifyDockerServices(): Promise<void> {
    const services = [
      'postgres',
      'mongodb',
      'redis',
      'elasticsearch',
      'rabbitmq'
    ];

    for (const service of services) {
      try {
        const { stdout } = await execAsync(`docker ps --filter "name=${service}" --format "{{.Names}}"`);
        if (!stdout.trim()) {
          throw new Error(`Docker service ${service} is not running`);
        }
      } catch (error) {
        console.warn(`Warning: Could not verify ${service} is running. Tests may fail.`);
      }
    }
  }

  /**
   * Connect to all test services
   */
  private async connectToServices(): Promise<void> {
    // PostgreSQL connection string
    this.services.postgres = process.env.TEST_DATABASE_URL || 
      'postgresql://test:test@localhost:5433/test_db';

    // MongoDB
    const mongoUrl = process.env.TEST_MONGODB_URL || 
      'mongodb://admin:admin_pass@localhost:27018/test_luxury_resale?authSource=admin';
    this.mongoClient = new MongoClient(mongoUrl);
    await this.mongoClient.connect();
    this.services.mongodb = mongoUrl;

    // Redis
    this.services.redis = new Redis({
      host: process.env.TEST_REDIS_HOST || 'localhost',
      port: parseInt(process.env.TEST_REDIS_PORT || '6380'),
      db: 0
    });

    // Elasticsearch
    this.services.elasticsearch = new Client({
      node: process.env.TEST_ELASTICSEARCH_URL || 'http://localhost:9201',
      auth: {
        username: 'elastic',
        password: 'elastic_pass'
      }
    });

    // RabbitMQ
    const amqpUrl = process.env.TEST_RABBITMQ_URL || 
      'amqp://admin:admin_pass@localhost:5673';
    this.services.rabbitmq = await amqp.connect(amqpUrl);
  }

  /**
   * Run database migrations for all services
   */
  private async runMigrations(): Promise<void> {
    const services = ['auth-service', 'payment-service', 'notification-service'];

    for (const service of services) {
      const servicePath = path.join(process.cwd(), 'services', service);
      
      try {
        // Set test database URL for Prisma
        process.env.DATABASE_URL = this.services.postgres;
        
        // Run Prisma migrations
        await execAsync(`cd ${servicePath} && npx prisma migrate deploy`, {
          env: {
            ...process.env,
            DATABASE_URL: this.services.postgres
          }
        });

        console.log(`✓ Migrations completed for ${service}`);
      } catch (error) {
        console.warn(`Warning: Could not run migrations for ${service}:`, error);
      }
    }

    // Create Elasticsearch indices
    await this.createElasticsearchIndices();
  }

  /**
   * Create Elasticsearch test indices
   */
  private async createElasticsearchIndices(): Promise<void> {
    const indices = [
      'test_listings',
      'test_products',
      'test_brands',
      'test_search_history'
    ];

    for (const index of indices) {
      try {
        const exists = await this.services.elasticsearch!.indices.exists({ index });
        
        if (!exists) {
          await this.services.elasticsearch!.indices.create({
            index,
            body: {
              settings: {
                number_of_shards: 1,
                number_of_replicas: 0
              }
            }
          });
        }
      } catch (error) {
        console.warn(`Warning: Could not create index ${index}:`, error);
      }
    }
  }

  /**
   * Seed test data
   */
  private async seedTestData(): Promise<void> {
    await this.createTestUsers();
    await this.createTestListings();
    await this.createPlatformRules();
  }

  /**
   * Create test users
   */
  private async createTestUsers(): Promise<void> {
    const authPrisma = this.getPrismaClient('auth-service');

    const testUsers = [
      {
        email: 'admin@test.com',
        passwordHash: '$2b$10$K7L1OJ0TfgH5VH7zFbNqPOA0dXIi7mUvPOK0dXIi7mUvP', // password123
        role: 'ADMIN',
        isVerified: true
      },
      {
        email: 'user@test.com',
        passwordHash: '$2b$10$K7L1OJ0TfgH5VH7zFbNqPOA0dXIi7mUvPOK0dXIi7mUvP', // password123
        role: 'USER',
        isVerified: true
      },
      {
        email: 'unverified@test.com',
        passwordHash: '$2b$10$K7L1OJ0TfgH5VH7zFbNqPOA0dXIi7mUvPOK0dXIi7mUvP', // password123
        role: 'USER',
        isVerified: false
      }
    ];

    for (const userData of testUsers) {
      try {
        await authPrisma.user.upsert({
          where: { email: userData.email },
          update: {},
          create: userData
        });
      } catch (error) {
        console.warn(`Warning: Could not create test user ${userData.email}:`, error);
      }
    }
  }

  /**
   * Create test listings in MongoDB and Elasticsearch
   */
  private async createTestListings(): Promise<void> {
    if (!this.mongoClient) return;

    const db = this.mongoClient.db('test_luxury_resale');
    const listingsCollection = db.collection('listings');

    const testListings = [
      {
        id: 'test-listing-1',
        title: 'Gucci Marmont Bag',
        description: 'Authentic Gucci Marmont shoulder bag in excellent condition',
        brand: 'gucci',
        category: 'bags',
        subcategory: 'shoulder-bags',
        price: {
          amount: 1500,
          currency: 'USD',
          original: 2400
        },
        condition: 'excellent',
        size: 'medium',
        color: 'black',
        platform: {
          name: 'vestiaire',
          listing_id: 'vc-123456'
        },
        seller: {
          id: 'seller-1',
          name: 'Luxury Boutique',
          rating: 4.8,
          reviews_count: 245
        },
        authenticity: {
          verified: true,
          certificate: 'GUCCI-AUTH-123'
        },
        created_at: new Date(),
        updated_at: new Date()
      },
      {
        id: 'test-listing-2',
        title: 'Louis Vuitton Speedy 30',
        description: 'Classic LV Speedy 30 in monogram canvas',
        brand: 'louis vuitton',
        category: 'bags',
        subcategory: 'handbags',
        price: {
          amount: 950,
          currency: 'USD',
          original: 1450
        },
        condition: 'good',
        size: '30',
        color: 'monogram',
        platform: {
          name: 'therealreal',
          listing_id: 'trr-789012'
        },
        seller: {
          id: 'seller-2',
          name: 'Vintage Finds',
          rating: 4.6,
          reviews_count: 189
        },
        authenticity: {
          verified: true,
          certificate: 'LV-AUTH-456'
        },
        created_at: new Date(),
        updated_at: new Date()
      }
    ];

    // Insert into MongoDB
    await listingsCollection.insertMany(testListings);

    // Index in Elasticsearch
    for (const listing of testListings) {
      await this.services.elasticsearch!.index({
        index: 'test_listings',
        id: listing.id,
        body: listing
      });
    }

    // Refresh Elasticsearch index
    await this.services.elasticsearch!.indices.refresh({ index: 'test_listings' });
  }

  /**
   * Create platform scraping rules
   */
  private async createPlatformRules(): Promise<void> {
    if (!this.mongoClient) return;

    const db = this.mongoClient.db('test_luxury_resale');
    const rulesCollection = db.collection('platform_rules');

    const rules = [
      {
        domain: 'vestiaire-collective.com',
        canScrape: true,
        rateLimit: 10,
        userAgent: 'TestBot/1.0',
        requiresAuth: false
      },
      {
        domain: 'therealreal.com',
        canScrape: true,
        rateLimit: 5,
        userAgent: 'TestBot/1.0',
        requiresAuth: false
      },
      {
        domain: 'blocked-site.com',
        canScrape: false,
        rateLimit: 0,
        userAgent: 'TestBot/1.0',
        requiresAuth: false
      }
    ];

    await rulesCollection.insertMany(rules);
  }

  /**
   * Get Prisma client for a specific service
   */
  private getPrismaClient(service: string): PrismaClient {
    if (!this.prismaClients.has(service)) {
      const client = new PrismaClient({
        datasources: {
          db: {
            url: this.services.postgres
          }
        }
      });
      this.prismaClients.set(service, client);
    }
    return this.prismaClients.get(service)!;
  }

  /**
   * Clean all test data
   */
  async cleanupTestData(): Promise<void> {
    // Clear PostgreSQL
    for (const [service, client] of this.prismaClients) {
      try {
        if (service === 'auth-service') {
          await client.$executeRaw`TRUNCATE TABLE "User", "Session", "RefreshToken" CASCADE`;
        }
        // Add other service-specific cleanup
      } catch (error) {
        console.warn(`Warning: Could not cleanup ${service}:`, error);
      }
    }

    // Clear MongoDB
    if (this.mongoClient) {
      const db = this.mongoClient.db('test_luxury_resale');
      await db.collection('listings').deleteMany({});
      await db.collection('platform_rules').deleteMany({});
    }

    // Clear Redis
    if (this.services.redis) {
      await this.services.redis.flushdb();
    }

    // Clear Elasticsearch
    if (this.services.elasticsearch) {
      try {
        await this.services.elasticsearch.deleteByQuery({
          index: 'test_*',
          body: {
            query: { match_all: {} }
          }
        });
      } catch (error) {
        console.warn('Warning: Could not clear Elasticsearch:', error);
      }
    }
  }

  /**
   * Get service connections for tests
   */
  getServices(): TestServices {
    if (!this.isSetup) {
      throw new Error('Test environment not setup. Call setup() first.');
    }
    return this.services as TestServices;
  }
}

// Singleton instance
export const testEnvironment = new TestEnvironment();