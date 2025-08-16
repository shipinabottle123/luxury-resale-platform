# Phase 1 Completion Plan: Critical Implementation Actions

## Overview
This document provides a detailed, day-by-day implementation plan to complete the critical Phase 1 requirements. Each section includes specific tasks, code examples, and validation criteria.

---

# 🚀 ACTION 1: API Gateway Routing (Days 1-3)

## Day 1: Core Gateway Setup

### Morning (4 hours)
**Task: Implement service registry and discovery**

```typescript
// backend/api-gateway/src/services/serviceRegistry.ts
interface ServiceEndpoint {
  name: string;
  url: string;
  healthCheck: string;
  timeout: number;
  retries: number;
}

const services: Record<string, ServiceEndpoint> = {
  auth: {
    name: 'auth-service',
    url: process.env.AUTH_SERVICE_URL || 'http://localhost:3001',
    healthCheck: '/health',
    timeout: 5000,
    retries: 3
  },
  search: {
    name: 'search-service',
    url: process.env.SEARCH_SERVICE_URL || 'http://localhost:3002',
    healthCheck: '/health',
    timeout: 10000,
    retries: 2
  },
  payment: {
    name: 'payment-service',
    url: process.env.PAYMENT_SERVICE_URL || 'http://localhost:3004',
    healthCheck: '/health',
    timeout: 30000,
    retries: 1
  },
  notification: {
    name: 'notification-service',
    url: process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3005',
    healthCheck: '/health',
    timeout: 5000,
    retries: 3
  }
};
```

### Afternoon (4 hours)
**Task: Create proxy middleware with circuit breaker**

```typescript
// backend/api-gateway/src/middleware/proxy.ts
import { createProxyMiddleware } from 'http-proxy-middleware';
import CircuitBreaker from 'opossum';

const createServiceProxy = (service: ServiceEndpoint) => {
  const breaker = new CircuitBreaker(
    async (req, res) => {
      return createProxyMiddleware({
        target: service.url,
        changeOrigin: true,
        timeout: service.timeout,
        proxyTimeout: service.timeout,
        onError: (err, req, res) => {
          logger.error(`Proxy error for ${service.name}:`, err);
          res.status(503).json({ error: 'Service temporarily unavailable' });
        }
      })(req, res);
    },
    {
      timeout: service.timeout,
      errorThresholdPercentage: 50,
      resetTimeout: 30000
    }
  );
  
  return breaker;
};
```

**Validation Criteria:**
- [ ] Service registry loads all service configurations
- [ ] Health checks run every 30 seconds
- [ ] Circuit breaker opens after 50% failure rate

## Day 2: Route Configuration

### Morning (4 hours)
**Task: Implement route mapping and request transformation**

```typescript
// backend/api-gateway/src/routes/routeConfig.ts
const routeConfig = [
  // Auth Service Routes
  { path: '/api/auth/*', service: 'auth', auth: false },
  { path: '/api/users/*', service: 'auth', auth: true },
  
  // Search Service Routes
  { path: '/api/search/*', service: 'search', auth: false },
  { path: '/api/listings/*', service: 'search', auth: false },
  
  // Payment Service Routes
  { path: '/api/payments/*', service: 'payment', auth: true },
  { path: '/api/webhooks/stripe', service: 'payment', auth: false },
  
  // Notification Service Routes
  { path: '/api/notifications/*', service: 'notification', auth: true },
];

// Request transformation middleware
const transformRequest = (req, res, next) => {
  // Add correlation ID
  req.headers['x-correlation-id'] = req.headers['x-correlation-id'] || uuidv4();
  
  // Add user context from JWT
  if (req.user) {
    req.headers['x-user-id'] = req.user.id;
    req.headers['x-user-role'] = req.user.role;
  }
  
  next();
};
```

### Afternoon (4 hours)
**Task: Add response aggregation for composite endpoints**

```typescript
// backend/api-gateway/src/services/aggregator.ts
class ResponseAggregator {
  async getListingDetails(listingId: string, userId?: string) {
    const [listing, recommendations, userFavorite] = await Promise.all([
      this.fetchFromService('search', `/listings/${listingId}`),
      this.fetchFromService('search', `/recommendations/${listingId}`),
      userId ? this.fetchFromService('auth', `/users/${userId}/favorites/${listingId}`) : null
    ]);
    
    return {
      ...listing,
      recommendations,
      isFavorited: userFavorite?.isFavorited || false
    };
  }
}
```

**Validation Criteria:**
- [ ] All service routes properly mapped
- [ ] Request transformation adds required headers
- [ ] Composite endpoints aggregate data correctly

## Day 3: Load Balancing & Monitoring

### Morning (4 hours)
**Task: Implement load balancing for multiple service instances**

```typescript
// backend/api-gateway/src/services/loadBalancer.ts
class LoadBalancer {
  private instances: Map<string, ServiceInstance[]> = new Map();
  private currentIndex: Map<string, number> = new Map();
  
  // Round-robin load balancing
  getNextInstance(serviceName: string): ServiceInstance {
    const instances = this.instances.get(serviceName) || [];
    if (instances.length === 0) throw new Error(`No instances for ${serviceName}`);
    
    const index = (this.currentIndex.get(serviceName) || 0) % instances.length;
    this.currentIndex.set(serviceName, index + 1);
    
    return instances[index];
  }
  
  // Health check monitoring
  async healthCheck() {
    for (const [service, instances] of this.instances) {
      for (const instance of instances) {
        try {
          const response = await axios.get(`${instance.url}${instance.healthCheck}`);
          instance.healthy = response.status === 200;
        } catch (error) {
          instance.healthy = false;
        }
      }
    }
  }
}
```

### Afternoon (4 hours)
**Task: Add metrics collection and rate limiting**

```typescript
// backend/api-gateway/src/middleware/metrics.ts
import prometheus from 'prom-client';

const httpRequestDuration = new prometheus.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status', 'service']
});

const requestCounter = new prometheus.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status', 'service']
});

// Enhanced rate limiter with user tiers
const createRateLimiter = (userTier: string) => {
  const limits = {
    free: { windowMs: 900000, max: 100 },
    premium: { windowMs: 900000, max: 1000 },
    admin: { windowMs: 900000, max: 10000 }
  };
  
  return rateLimit(limits[userTier] || limits.free);
};
```

**Validation Criteria:**
- [ ] Load balancer distributes requests evenly
- [ ] Unhealthy instances are removed from rotation
- [ ] Metrics exposed at /metrics endpoint
- [ ] Rate limiting enforced per user tier

---

# ⚙️ ACTION 2: Worker Infrastructure (Days 4-6)

## Day 4: Queue Setup & Job Framework

### Morning (4 hours)
**Task: Implement RabbitMQ connection and queue management**

```typescript
// backend/workers/src/queue/queueManager.ts
import amqp from 'amqplib';

class QueueManager {
  private connection: amqp.Connection;
  private channels: Map<string, amqp.Channel> = new Map();
  
  async connect() {
    this.connection = await amqp.connect(process.env.RABBITMQ_URL);
    
    // Set up error handling
    this.connection.on('error', (err) => {
      logger.error('RabbitMQ connection error:', err);
      this.reconnect();
    });
    
    await this.setupQueues();
  }
  
  private async setupQueues() {
    const queues = [
      { name: 'email.send', durable: true, maxRetries: 3 },
      { name: 'scraper.process', durable: true, maxRetries: 5 },
      { name: 'payment.process', durable: true, maxRetries: 2 },
      { name: 'search.index', durable: true, maxRetries: 3 },
      { name: 'notification.push', durable: true, maxRetries: 3 }
    ];
    
    for (const queue of queues) {
      const channel = await this.connection.createChannel();
      await channel.assertQueue(queue.name, { durable: queue.durable });
      
      // Set up dead letter exchange for failed messages
      await channel.assertExchange('dlx', 'direct', { durable: true });
      await channel.assertQueue(`${queue.name}.dead`, { durable: true });
      await channel.bindQueue(`${queue.name}.dead`, 'dlx', queue.name);
      
      this.channels.set(queue.name, channel);
    }
  }
}
```

### Afternoon (4 hours)
**Task: Create base worker class with retry logic**

```typescript
// backend/workers/src/workers/baseWorker.ts
abstract class BaseWorker {
  protected queueName: string;
  protected concurrency: number = 1;
  protected maxRetries: number = 3;
  
  abstract process(job: Job): Promise<void>;
  
  async start() {
    const channel = await this.getChannel();
    
    channel.prefetch(this.concurrency);
    
    channel.consume(this.queueName, async (msg) => {
      if (!msg) return;
      
      const job = JSON.parse(msg.content.toString());
      const startTime = Date.now();
      
      try {
        await this.process(job);
        channel.ack(msg);
        
        metrics.jobCompleted(this.queueName, Date.now() - startTime);
      } catch (error) {
        await this.handleError(msg, error, channel);
      }
    });
  }
  
  private async handleError(msg: amqp.Message, error: Error, channel: amqp.Channel) {
    const retryCount = (msg.properties.headers['x-retry-count'] || 0) + 1;
    
    if (retryCount <= this.maxRetries) {
      // Exponential backoff
      const delay = Math.pow(2, retryCount) * 1000;
      
      setTimeout(() => {
        channel.sendToQueue(this.queueName, msg.content, {
          headers: { 'x-retry-count': retryCount }
        });
      }, delay);
      
      channel.ack(msg);
    } else {
      // Send to dead letter queue
      channel.nack(msg, false, false);
      logger.error(`Job failed after ${this.maxRetries} retries:`, error);
    }
  }
}
```

**Validation Criteria:**
- [ ] RabbitMQ connection established with reconnection logic
- [ ] All queues created with dead letter exchanges
- [ ] Base worker class handles retries with exponential backoff

## Day 5: Implement Specific Workers

### Morning (4 hours)
**Task: Create email and notification workers**

```typescript
// backend/workers/src/workers/emailWorker.ts
class EmailWorker extends BaseWorker {
  queueName = 'email.send';
  concurrency = 5;
  
  async process(job: EmailJob) {
    const { to, subject, template, data } = job;
    
    // Render template
    const html = await this.renderTemplate(template, data);
    
    // Send email
    await emailService.send({
      to,
      subject,
      html
    });
    
    // Log success
    await this.logEmailSent(job);
  }
  
  private async renderTemplate(template: string, data: any): Promise<string> {
    // Use handlebars or similar
    const compiled = handlebars.compile(templates[template]);
    return compiled(data);
  }
}

// backend/workers/src/workers/searchIndexWorker.ts
class SearchIndexWorker extends BaseWorker {
  queueName = 'search.index';
  concurrency = 10;
  
  async process(job: IndexJob) {
    const { action, documentType, document } = job;
    
    switch (action) {
      case 'index':
        await elasticsearch.index({
          index: documentType,
          id: document.id,
          body: document
        });
        break;
        
      case 'update':
        await elasticsearch.update({
          index: documentType,
          id: document.id,
          body: { doc: document }
        });
        break;
        
      case 'delete':
        await elasticsearch.delete({
          index: documentType,
          id: document.id
        });
        break;
    }
  }
}
```

### Afternoon (4 hours)
**Task: Create scraper orchestration worker**

```typescript
// backend/workers/src/workers/scraperWorker.ts
class ScraperWorker extends BaseWorker {
  queueName = 'scraper.process';
  concurrency = 3;
  maxRetries = 5;
  
  async process(job: ScraperJob) {
    const { platform, searchQuery, filters } = job;
    
    // Check compliance
    const canScrape = await this.checkCompliance(platform);
    if (!canScrape) {
      throw new Error(`Scraping not allowed for ${platform}`);
    }
    
    // Get rate limit
    const rateLimit = await this.getRateLimit(platform);
    await this.enforceRateLimit(platform, rateLimit);
    
    // Perform scraping
    const scraper = this.getScraperForPlatform(platform);
    const results = await scraper.search(searchQuery, filters);
    
    // Process results
    for (const listing of results) {
      // Queue for indexing
      await queueManager.publish('search.index', {
        action: 'index',
        documentType: 'listings',
        document: this.transformListing(listing)
      });
    }
    
    // Update scraping log
    await this.logScrapingActivity(platform, results.length);
  }
  
  private async checkCompliance(platform: string): Promise<boolean> {
    const rules = await db.platformRules.findOne({ domain: platform });
    return rules?.canScrape || false;
  }
  
  private async enforceRateLimit(platform: string, limit: number) {
    const key = `rate-limit:${platform}`;
    const current = await redis.incr(key);
    
    if (current === 1) {
      await redis.expire(key, 60); // 1 minute window
    }
    
    if (current > limit) {
      throw new Error(`Rate limit exceeded for ${platform}`);
    }
  }
}
```

**Validation Criteria:**
- [ ] Email worker processes templates and sends emails
- [ ] Search index worker updates Elasticsearch
- [ ] Scraper worker respects rate limits and compliance rules

## Day 6: Worker Monitoring & Management

### Morning (4 hours)
**Task: Create worker manager and health monitoring**

```typescript
// backend/workers/src/workerManager.ts
class WorkerManager {
  private workers: Map<string, BaseWorker> = new Map();
  private healthChecks: Map<string, NodeJS.Timer> = new Map();
  
  async startAll() {
    const workerClasses = [
      EmailWorker,
      SearchIndexWorker,
      ScraperWorker,
      PaymentWorker,
      NotificationWorker
    ];
    
    for (const WorkerClass of workerClasses) {
      const worker = new WorkerClass();
      await worker.start();
      
      this.workers.set(worker.queueName, worker);
      this.startHealthCheck(worker);
    }
  }
  
  private startHealthCheck(worker: BaseWorker) {
    const interval = setInterval(async () => {
      try {
        const health = await worker.getHealth();
        
        if (!health.healthy) {
          logger.warn(`Worker ${worker.queueName} unhealthy:`, health);
          await this.restartWorker(worker);
        }
        
        // Report metrics
        metrics.workerHealth(worker.queueName, health);
      } catch (error) {
        logger.error(`Health check failed for ${worker.queueName}:`, error);
      }
    }, 30000); // Check every 30 seconds
    
    this.healthChecks.set(worker.queueName, interval);
  }
  
  async gracefulShutdown() {
    logger.info('Starting graceful shutdown...');
    
    // Stop accepting new jobs
    for (const worker of this.workers.values()) {
      await worker.pause();
    }
    
    // Wait for current jobs to complete (max 30 seconds)
    const timeout = setTimeout(() => {
      logger.warn('Forcing shutdown after timeout');
      process.exit(1);
    }, 30000);
    
    // Wait for workers to finish
    await Promise.all(
      Array.from(this.workers.values()).map(w => w.waitForCompletion())
    );
    
    clearTimeout(timeout);
    process.exit(0);
  }
}
```

### Afternoon (4 hours)
**Task: Add job scheduling and cron workers**

```typescript
// backend/workers/src/scheduler/cronScheduler.ts
import cron from 'node-cron';

class CronScheduler {
  private jobs: Map<string, cron.ScheduledTask> = new Map();
  
  initialize() {
    // Daily tasks
    this.schedule('daily-cleanup', '0 0 * * *', async () => {
      await this.cleanupOldJobs();
      await this.cleanupExpiredSessions();
    });
    
    // Hourly tasks
    this.schedule('hourly-sync', '0 * * * *', async () => {
      await this.syncPlatformRules();
      await this.updateExchangeRates();
    });
    
    // Every 5 minutes
    this.schedule('frequent-checks', '*/5 * * * *', async () => {
      await this.checkPriceAlerts();
      await this.processScheduledSearches();
    });
  }
  
  private schedule(name: string, pattern: string, task: () => Promise<void>) {
    const job = cron.schedule(pattern, async () => {
      try {
        logger.info(`Running scheduled job: ${name}`);
        await task();
        metrics.cronJobCompleted(name);
      } catch (error) {
        logger.error(`Scheduled job failed: ${name}`, error);
        metrics.cronJobFailed(name);
      }
    });
    
    this.jobs.set(name, job);
    job.start();
  }
}
```

**Validation Criteria:**
- [ ] Worker manager starts all workers with health monitoring
- [ ] Graceful shutdown completes jobs before exit
- [ ] Cron jobs run on schedule
- [ ] Metrics collected for all worker activities

---

# 🔍 ACTION 3: Search Service Elasticsearch (Days 7-10)

## Day 7: Elasticsearch Schema & Mappings

### Morning (4 hours)
**Task: Define index mappings for listings**

```typescript
// backend/services/search-service/src/elasticsearch/mappings.ts
const listingMapping = {
  settings: {
    number_of_shards: 3,
    number_of_replicas: 1,
    analysis: {
      analyzer: {
        autocomplete: {
          tokenizer: 'autocomplete',
          filter: ['lowercase']
        },
        autocomplete_search: {
          tokenizer: 'lowercase'
        }
      },
      tokenizer: {
        autocomplete: {
          type: 'edge_ngram',
          min_gram: 2,
          max_gram: 10,
          token_chars: ['letter', 'digit']
        }
      }
    }
  },
  mappings: {
    properties: {
      id: { type: 'keyword' },
      title: {
        type: 'text',
        fields: {
          keyword: { type: 'keyword' },
          autocomplete: { type: 'text', analyzer: 'autocomplete' }
        }
      },
      description: { type: 'text' },
      brand: {
        type: 'keyword',
        fields: {
          text: { type: 'text' },
          autocomplete: { type: 'text', analyzer: 'autocomplete' }
        }
      },
      category: { type: 'keyword' },
      subcategory: { type: 'keyword' },
      price: {
        type: 'object',
        properties: {
          amount: { type: 'float' },
          currency: { type: 'keyword' },
          original: { type: 'float' },
          discount_percentage: { type: 'float' }
        }
      },
      condition: { type: 'keyword' },
      size: { type: 'keyword' },
      color: { type: 'keyword' },
      materials: { type: 'keyword' },
      measurements: {
        type: 'object',
        properties: {
          length: { type: 'float' },
          width: { type: 'float' },
          height: { type: 'float' },
          weight: { type: 'float' }
        }
      },
      images: {
        type: 'nested',
        properties: {
          url: { type: 'keyword' },
          thumbnail: { type: 'keyword' },
          is_primary: { type: 'boolean' }
        }
      },
      seller: {
        type: 'object',
        properties: {
          id: { type: 'keyword' },
          name: { type: 'text' },
          rating: { type: 'float' },
          reviews_count: { type: 'integer' },
          location: {
            type: 'geo_point'
          }
        }
      },
      platform: {
        type: 'object',
        properties: {
          name: { type: 'keyword' },
          listing_id: { type: 'keyword' },
          url: { type: 'keyword' }
        }
      },
      authenticity: {
        type: 'object',
        properties: {
          verified: { type: 'boolean' },
          certificate: { type: 'keyword' },
          verified_by: { type: 'keyword' }
        }
      },
      shipping: {
        type: 'object',
        properties: {
          available: { type: 'boolean' },
          cost: { type: 'float' },
          estimated_days: { type: 'integer' },
          international: { type: 'boolean' }
        }
      },
      created_at: { type: 'date' },
      updated_at: { type: 'date' },
      scraped_at: { type: 'date' },
      
      // ML/AI fields
      embedding: {
        type: 'dense_vector',
        dims: 768,
        index: true,
        similarity: 'cosine'
      },
      quality_score: { type: 'float' },
      deal_score: { type: 'float' },
      
      // Search optimization fields
      search_tags: { type: 'keyword' },
      boost_factor: { type: 'float' }
    }
  }
};
```

### Afternoon (4 hours)
**Task: Create index management service**

```typescript
// backend/services/search-service/src/services/indexService.ts
class IndexService {
  private client: Client;
  
  async initializeIndices() {
    const indices = [
      { name: 'listings', mapping: listingMapping },
      { name: 'brands', mapping: brandMapping },
      { name: 'sellers', mapping: sellerMapping },
      { name: 'search_history', mapping: searchHistoryMapping }
    ];
    
    for (const index of indices) {
      await this.createIndexIfNotExists(index.name, index.mapping);
      await this.updateAliases(index.name);
    }
  }
  
  private async createIndexIfNotExists(indexName: string, mapping: any) {
    const exists = await this.client.indices.exists({ index: indexName });
    
    if (!exists) {
      // Create versioned index
      const versionedName = `${indexName}_v1`;
      
      await this.client.indices.create({
        index: versionedName,
        body: mapping
      });
      
      // Create alias pointing to versioned index
      await this.client.indices.putAlias({
        index: versionedName,
        name: indexName
      });
    }
  }
  
  async reindex(sourceIndex: string, targetIndex: string) {
    await this.client.reindex({
      body: {
        source: { index: sourceIndex },
        dest: { index: targetIndex }
      },
      wait_for_completion: false
    });
    
    // Monitor reindex task
    return this.monitorReindexTask(taskId);
  }
}
```

**Validation Criteria:**
- [ ] All index mappings defined with proper analyzers
- [ ] Indices created with versioning support
- [ ] Reindexing capability for zero-downtime updates

## Day 8: Search Implementation

### Morning (4 hours)
**Task: Implement core search functionality**

```typescript
// backend/services/search-service/src/services/searchService.ts
class SearchService {
  async search(query: SearchQuery): Promise<SearchResult> {
    const searchBody = this.buildSearchQuery(query);
    
    const response = await this.client.search({
      index: 'listings',
      body: searchBody,
      size: query.size || 20,
      from: query.from || 0
    });
    
    return this.transformResponse(response);
  }
  
  private buildSearchQuery(query: SearchQuery) {
    const must: any[] = [];
    const filter: any[] = [];
    const should: any[] = [];
    
    // Text search
    if (query.text) {
      must.push({
        multi_match: {
          query: query.text,
          fields: [
            'title^3',
            'description^1',
            'brand.text^2',
            'category^1.5',
            'search_tags^2'
          ],
          type: 'best_fields',
          fuzziness: 'AUTO'
        }
      });
    }
    
    // Filters
    if (query.filters) {
      if (query.filters.brand) {
        filter.push({ terms: { brand: query.filters.brand } });
      }
      
      if (query.filters.priceRange) {
        filter.push({
          range: {
            'price.amount': {
              gte: query.filters.priceRange.min,
              lte: query.filters.priceRange.max
            }
          }
        });
      }
      
      if (query.filters.condition) {
        filter.push({ terms: { condition: query.filters.condition } });
      }
      
      if (query.filters.size) {
        filter.push({ terms: { size: query.filters.size } });
      }
      
      if (query.filters.authenticated) {
        filter.push({ term: { 'authenticity.verified': true } });
      }
    }
    
    // Boost recent listings
    should.push({
      range: {
        created_at: {
          gte: 'now-7d',
          boost: 1.5
        }
      }
    });
    
    // Boost high-quality listings
    should.push({
      range: {
        quality_score: {
          gte: 0.8,
          boost: 2
        }
      }
    });
    
    return {
      query: {
        bool: {
          must,
          filter,
          should,
          minimum_should_match: 0
        }
      },
      // Aggregations for facets
      aggs: {
        brands: {
          terms: { field: 'brand', size: 20 }
        },
        price_ranges: {
          range: {
            field: 'price.amount',
            ranges: [
              { to: 100 },
              { from: 100, to: 500 },
              { from: 500, to: 1000 },
              { from: 1000, to: 5000 },
              { from: 5000 }
            ]
          }
        },
        conditions: {
          terms: { field: 'condition' }
        },
        platforms: {
          terms: { field: 'platform.name' }
        }
      },
      // Sorting
      sort: this.buildSort(query.sort),
      
      // Highlighting
      highlight: {
        fields: {
          title: {},
          description: { fragment_size: 150 }
        }
      }
    };
  }
  
  private buildSort(sort?: string) {
    const sortOptions: Record<string, any> = {
      relevance: ['_score'],
      price_asc: [{ 'price.amount': 'asc' }],
      price_desc: [{ 'price.amount': 'desc' }],
      newest: [{ created_at: 'desc' }],
      deal_score: [{ deal_score: 'desc' }]
    };
    
    return sortOptions[sort || 'relevance'];
  }
}
```

### Afternoon (4 hours)
**Task: Implement autocomplete and suggestions**

```typescript
// backend/services/search-service/src/services/suggestionService.ts
class SuggestionService {
  async autocomplete(prefix: string, field: string = 'title'): Promise<string[]> {
    const response = await this.client.search({
      index: 'listings',
      body: {
        suggest: {
          autocomplete: {
            prefix,
            completion: {
              field: `${field}.autocomplete`,
              size: 10,
              fuzzy: {
                fuzziness: 'AUTO'
              }
            }
          }
        }
      }
    });
    
    return response.suggest.autocomplete[0].options.map(opt => opt.text);
  }
  
  async getSearchSuggestions(query: string): Promise<SearchSuggestions> {
    const [brands, categories, popular] = await Promise.all([
      this.suggestBrands(query),
      this.suggestCategories(query),
      this.getPopularSearches(query)
    ]);
    
    return {
      brands,
      categories,
      popular,
      recommended: await this.getRecommendedSearches(query)
    };
  }
  
  async spellCheck(query: string): Promise<string> {
    const response = await this.client.search({
      index: 'listings',
      body: {
        suggest: {
          spell_suggestion: {
            text: query,
            phrase: {
              field: 'title',
              max_errors: 2,
              confidence: 0.7,
              direct_generator: [{
                field: 'title',
                suggest_mode: 'popular'
              }]
            }
          }
        }
      }
    });
    
    const suggestions = response.suggest.spell_suggestion[0].options;
    return suggestions.length > 0 ? suggestions[0].text : query;
  }
}
```

**Validation Criteria:**
- [ ] Full-text search with fuzzy matching
- [ ] Faceted search with aggregations
- [ ] Autocomplete with fuzzy matching
- [ ] Spell correction for queries

## Day 9: Advanced Search Features

### Morning (4 hours)
**Task: Implement image similarity search**

```typescript
// backend/services/search-service/src/services/imageSearchService.ts
class ImageSearchService {
  private embeddingModel: any; // TensorFlow or ONNX model
  
  async searchByImage(imageUrl: string, limit: number = 20): Promise<SearchResult> {
    // Generate embedding for input image
    const embedding = await this.generateEmbedding(imageUrl);
    
    // Search using vector similarity
    const response = await this.client.search({
      index: 'listings',
      body: {
        knn: {
          field: 'embedding',
          query_vector: embedding,
          k: limit,
          num_candidates: 100
        },
        // Combine with filters
        filter: {
          bool: {
            must: [
              { exists: { field: 'embedding' } }
            ]
          }
        }
      }
    });
    
    return this.transformResponse(response);
  }
  
  private async generateEmbedding(imageUrl: string): Promise<number[]> {
    // Download image
    const imageBuffer = await this.downloadImage(imageUrl);
    
    // Preprocess image
    const preprocessed = await this.preprocessImage(imageBuffer);
    
    // Generate embedding using model
    const embedding = await this.embeddingModel.predict(preprocessed);
    
    return Array.from(embedding);
  }
  
  async findSimilarItems(listingId: string): Promise<SearchResult> {
    // Get original listing
    const listing = await this.client.get({
      index: 'listings',
      id: listingId
    });
    
    if (!listing._source.embedding) {
      // Fallback to text-based similarity
      return this.findSimilarByText(listing._source);
    }
    
    // Use more_like_this query combined with vector similarity
    const response = await this.client.search({
      index: 'listings',
      body: {
        query: {
          bool: {
            should: [
              {
                more_like_this: {
                  fields: ['title', 'description', 'brand'],
                  like: [{
                    _index: 'listings',
                    _id: listingId
                  }],
                  min_term_freq: 1,
                  max_query_terms: 12
                }
              }
            ],
            must_not: [
              { term: { id: listingId } }
            ]
          }
        },
        knn: {
          field: 'embedding',
          query_vector: listing._source.embedding,
          k: 10,
          num_candidates: 50
        }
      }
    });
    
    return this.transformResponse(response);
  }
}
```

### Afternoon (4 hours)
**Task: Implement saved searches and alerts**

```typescript
// backend/services/search-service/src/services/alertService.ts
class AlertService {
  async createAlert(userId: string, alert: SearchAlert): Promise<void> {
    // Save alert configuration
    await this.db.alerts.create({
      userId,
      name: alert.name,
      query: alert.query,
      frequency: alert.frequency,
      isActive: true
    });
    
    // Schedule alert checking
    await this.scheduleAlert(alertId);
  }
  
  async checkAlerts(): Promise<void> {
    const activeAlerts = await this.db.alerts.findAll({
      where: { isActive: true }
    });
    
    for (const alert of activeAlerts) {
      await this.processAlert(alert);
    }
  }
  
  private async processAlert(alert: Alert): Promise<void> {
    // Get last check timestamp
    const lastCheck = alert.lastChecked || new Date(Date.now() - 86400000);
    
    // Search for new matches
    const searchQuery = {
      ...alert.query,
      filters: {
        ...alert.query.filters,
        created_after: lastCheck
      }
    };
    
    const results = await this.searchService.search(searchQuery);
    
    if (results.total > 0) {
      // Queue notification
      await this.queueManager.publish('notification.push', {
        userId: alert.userId,
        type: 'search_alert',
        title: `New matches for "${alert.name}"`,
        data: {
          alertId: alert.id,
          count: results.total,
          listings: results.items.slice(0, 5)
        }
      });
    }
    
    // Update last checked timestamp
    await this.db.alerts.update(alert.id, {
      lastChecked: new Date()
    });
  }
}
```

**Validation Criteria:**
- [ ] Image similarity search using embeddings
- [ ] Similar items recommendations
- [ ] Saved search functionality
- [ ] Alert system for new matches

## Day 10: Caching & Performance

### Morning (4 hours)
**Task: Implement Redis caching layer**

```typescript
// backend/services/search-service/src/services/cacheService.ts
class CacheService {
  private redis: Redis;
  private ttl = {
    search: 300,        // 5 minutes
    listing: 3600,      // 1 hour
    aggregations: 1800, // 30 minutes
    suggestions: 600    // 10 minutes
  };
  
  async cacheSearch(query: SearchQuery, results: SearchResult): Promise<void> {
    const key = this.generateSearchKey(query);
    await this.redis.setex(
      key,
      this.ttl.search,
      JSON.stringify(results)
    );
    
    // Track popular searches
    await this.trackPopularSearch(query);
  }
  
  async getCachedSearch(query: SearchQuery): Promise<SearchResult | null> {
    const key = this.generateSearchKey(query);
    const cached = await this.redis.get(key);
    
    if (cached) {
      metrics.cacheHit('search');
      return JSON.parse(cached);
    }
    
    metrics.cacheMiss('search');
    return null;
  }
  
  private generateSearchKey(query: SearchQuery): string {
    const normalized = {
      text: query.text?.toLowerCase().trim(),
      filters: query.filters ? this.sortObject(query.filters) : {},
      sort: query.sort || 'relevance',
      size: query.size || 20,
      from: query.from || 0
    };
    
    const hash = crypto
      .createHash('sha256')
      .update(JSON.stringify(normalized))
      .digest('hex');
    
    return `search:${hash}`;
  }
  
  async warmCache(): Promise<void> {
    // Pre-cache popular searches
    const popularSearches = await this.getPopularSearches();
    
    for (const search of popularSearches) {
      const results = await this.searchService.search(search.query);
      await this.cacheSearch(search.query, results);
    }
    
    // Pre-cache brand aggregations
    const brands = await this.searchService.getBrandAggregations();
    await this.redis.setex('agg:brands', this.ttl.aggregations, JSON.stringify(brands));
  }
}
```

### Afternoon (4 hours)
**Task: Performance optimization and monitoring**

```typescript
// backend/services/search-service/src/services/performanceService.ts
class PerformanceService {
  async optimizeQuery(query: SearchQuery): Promise<SearchQuery> {
    // Analyze query complexity
    const complexity = this.calculateQueryComplexity(query);
    
    if (complexity > 100) {
      // Simplify query for better performance
      return this.simplifyQuery(query);
    }
    
    // Add query optimizations
    if (query.filters?.brand && query.filters.brand.length > 10) {
      // Use terms lookup for large brand lists
      query.optimizations = {
        termsLookup: {
          index: 'brands',
          field: 'name'
        }
      };
    }
    
    return query;
  }
  
  async analyzeSlowQueries(): Promise<SlowQueryReport> {
    const slowLog = await this.client.indices.getSettings({
      index: 'listings',
      name: 'index.search.slowlog*'
    });
    
    const slowQueries = this.parseSlowLog(slowLog);
    
    return {
      count: slowQueries.length,
      averageTime: this.calculateAverage(slowQueries.map(q => q.took)),
      patterns: this.identifyPatterns(slowQueries),
      recommendations: this.generateRecommendations(slowQueries)
    };
  }
  
  async createSearchProfile(query: SearchQuery): Promise<SearchProfile> {
    const response = await this.client.search({
      index: 'listings',
      body: {
        ...this.buildSearchQuery(query),
        profile: true
      }
    });
    
    return {
      took: response.took,
      shards: response.profile.shards,
      breakdown: this.analyzeProfile(response.profile),
      suggestions: this.generateOptimizationSuggestions(response.profile)
    };
  }
}

// Add search monitoring
class SearchMonitor {
  async trackSearch(query: SearchQuery, results: SearchResult, took: number) {
    // Track metrics
    metrics.searchLatency(took);
    metrics.searchResults(results.total);
    
    // Log slow queries
    if (took > 1000) {
      logger.warn('Slow search query', {
        query,
        took,
        results: results.total
      });
    }
    
    // Track user search patterns
    await this.trackUserPattern(query);
    
    // Update search analytics
    await this.updateAnalytics({
      timestamp: new Date(),
      query: query.text,
      filters: query.filters,
      resultsCount: results.total,
      responseTime: took,
      clicked: []
    });
  }
}
```

**Validation Criteria:**
- [ ] Redis caching reduces response time by 50%+
- [ ] Cache warming for popular searches
- [ ] Query optimization for complex searches
- [ ] Performance monitoring and alerting

---

# 🧪 ACTION 4: Integration Testing (Days 11-13)

## Day 11: Test Infrastructure Setup

### Morning (4 hours)
**Task: Set up integration test environment**

```typescript
// backend/tests/setup/testEnvironment.ts
import { DockerComposeEnvironment, Wait } from 'testcontainers';

class TestEnvironment {
  private environment: DockerComposeEnvironment;
  private services: Map<string, string> = new Map();
  
  async setup() {
    // Start test containers
    this.environment = await new DockerComposeEnvironment(
      process.cwd(),
      'docker-compose.test.yml'
    )
      .withWaitStrategy('postgres', Wait.forHealthCheck())
      .withWaitStrategy('redis', Wait.forHealthCheck())
      .withWaitStrategy('elasticsearch', Wait.forHealthCheck())
      .withWaitStrategy('rabbitmq', Wait.forHealthCheck())
      .up();
    
    // Get service URLs
    this.services.set('postgres', await this.environment.getServiceUrl('postgres', 5432));
    this.services.set('redis', await this.environment.getServiceUrl('redis', 6379));
    this.services.set('elasticsearch', await this.environment.getServiceUrl('elasticsearch', 9200));
    this.services.set('rabbitmq', await this.environment.getServiceUrl('rabbitmq', 5672));
    
    // Run migrations
    await this.runMigrations();
    
    // Seed test data
    await this.seedTestData();
  }
  
  async teardown() {
    await this.environment.down();
  }
  
  private async runMigrations() {
    // Run Prisma migrations for all services
    for (const service of ['auth', 'payment', 'notification']) {
      await exec(`cd services/${service}-service && npx prisma migrate deploy`);
    }
  }
  
  private async seedTestData() {
    // Create test users
    await this.createTestUsers();
    
    // Create test listings
    await this.createTestListings();
    
    // Create test platform rules
    await this.createPlatformRules();
  }
}

// Jest global setup
export default async function globalSetup() {
  const testEnv = new TestEnvironment();
  await testEnv.setup();
  
  // Store environment for tests
  global.__TEST_ENV__ = testEnv;
}
```

### Afternoon (4 hours)
**Task: Create test utilities and helpers**

```typescript
// backend/tests/utils/testHelpers.ts
export class TestHelpers {
  static async createAuthenticatedUser(role: UserRole = 'USER') {
    const user = await prisma.user.create({
      data: {
        email: `test-${Date.now()}@test.com`,
        passwordHash: await bcrypt.hash('password123', 10),
        role,
        isVerified: true,
        profile: { create: {} }
      }
    });
    
    const tokens = await generateTokens(user.id);
    
    return { user, ...tokens };
  }
  
  static async makeRequest(
    method: string,
    url: string,
    options: RequestOptions = {}
  ) {
    const { token, body, headers = {} } = options;
    
    const request = supertest(app)[method.toLowerCase()](url);
    
    if (token) {
      request.set('Authorization', `Bearer ${token}`);
    }
    
    if (body) {
      request.send(body);
    }
    
    Object.entries(headers).forEach(([key, value]) => {
      request.set(key, value);
    });
    
    return request;
  }
  
  static async waitForJob(queueName: string, timeout = 5000): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Job ${queueName} timeout`));
      }, timeout);
      
      queueManager.on(`job.completed.${queueName}`, (result) => {
        clearTimeout(timer);
        resolve(result);
      });
    });
  }
  
  static async cleanupDatabase() {
    // Clear all tables in correct order
    await prisma.$transaction([
      prisma.session.deleteMany(),
      prisma.refreshToken.deleteMany(),
      prisma.favorite.deleteMany(),
      prisma.alert.deleteMany(),
      prisma.profile.deleteMany(),
      prisma.user.deleteMany()
    ]);
  }
}

// Test data builders
export class TestDataBuilder {
  static listing(overrides = {}) {
    return {
      id: faker.datatype.uuid(),
      title: faker.commerce.productName(),
      description: faker.commerce.productDescription(),
      brand: faker.company.name(),
      category: 'bags',
      price: {
        amount: faker.datatype.number({ min: 100, max: 5000 }),
        currency: 'USD'
      },
      condition: faker.helpers.arrayElement(['new', 'excellent', 'good', 'fair']),
      platform: {
        name: faker.helpers.arrayElement(['vestiaire', 'therealreal', 'fashionphile']),
        listing_id: faker.datatype.uuid()
      },
      ...overrides
    };
  }
}
```

**Validation Criteria:**
- [ ] Test containers start reliably
- [ ] Test database is isolated from development
- [ ] Test data seeding works correctly
- [ ] Helper utilities simplify test writing

## Day 12: Service Integration Tests

### Morning (4 hours)
**Task: Write API Gateway integration tests**

```typescript
// backend/api-gateway/tests/integration/gateway.test.ts
describe('API Gateway Integration', () => {
  let authToken: string;
  
  beforeAll(async () => {
    const { accessToken } = await TestHelpers.createAuthenticatedUser();
    authToken = accessToken;
  });
  
  describe('Service Routing', () => {
    it('should route auth requests to auth service', async () => {
      const response = await TestHelpers.makeRequest('POST', '/api/auth/login', {
        body: {
          email: 'test@test.com',
          password: 'password123'
        }
      });
      
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('accessToken');
    });
    
    it('should route search requests to search service', async () => {
      const response = await TestHelpers.makeRequest('GET', '/api/search', {
        query: { q: 'gucci bag' }
      });
      
      expect(response.status).toBe(200);
      expect(response.body).toHaveProperty('results');
      expect(response.body).toHaveProperty('total');
    });
    
    it('should handle service unavailable gracefully', async () => {
      // Stop search service
      await dockerCompose.stop('search-service');
      
      const response = await TestHelpers.makeRequest('GET', '/api/search');
      
      expect(response.status).toBe(503);
      expect(response.body.error).toContain('temporarily unavailable');
      
      // Restart service
      await dockerCompose.start('search-service');
    });
  });
  
  describe('Rate Limiting', () => {
    it('should enforce rate limits per user', async () => {
      const requests = Array(101).fill(null).map(() =>
        TestHelpers.makeRequest('GET', '/api/search', { token: authToken })
      );
      
      const responses = await Promise.all(requests);
      const rateLimited = responses.filter(r => r.status === 429);
      
      expect(rateLimited.length).toBeGreaterThan(0);
    });
  });
  
  describe('Circuit Breaker', () => {
    it('should open circuit after failures', async () => {
      // Simulate service failures
      for (let i = 0; i < 10; i++) {
        await TestHelpers.makeRequest('GET', '/api/failing-endpoint');
      }
      
      // Circuit should be open
      const response = await TestHelpers.makeRequest('GET', '/api/failing-endpoint');
      expect(response.status).toBe(503);
      expect(response.body.error).toContain('Circuit breaker is open');
    });
  });
});
```

### Afternoon (4 hours)
**Task: Write worker integration tests**

```typescript
// backend/workers/tests/integration/workers.test.ts
describe('Worker Integration', () => {
  let queueManager: QueueManager;
  let workerManager: WorkerManager;
  
  beforeAll(async () => {
    queueManager = new QueueManager();
    await queueManager.connect();
    
    workerManager = new WorkerManager();
    await workerManager.startAll();
  });
  
  afterAll(async () => {
    await workerManager.shutdown();
    await queueManager.disconnect();
  });
  
  describe('Email Worker', () => {
    it('should process email jobs', async () => {
      const job = {
        to: 'test@example.com',
        subject: 'Test Email',
        template: 'welcome',
        data: { name: 'Test User' }
      };
      
      await queueManager.publish('email.send', job);
      
      const result = await TestHelpers.waitForJob('email.send');
      
      expect(result.status).toBe('completed');
      expect(mockEmailService.send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: job.to,
          subject: job.subject
        })
      );
    });
    
    it('should retry failed jobs', async () => {
      mockEmailService.send.mockRejectedValueOnce(new Error('Network error'));
      
      const job = { to: 'test@example.com', subject: 'Test' };
      await queueManager.publish('email.send', job);
      
      // Wait for retry
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      expect(mockEmailService.send).toHaveBeenCalledTimes(2);
    });
  });
  
  describe('Search Index Worker', () => {
    it('should index listings in Elasticsearch', async () => {
      const listing = TestDataBuilder.listing();
      
      await queueManager.publish('search.index', {
        action: 'index',
        documentType: 'listings',
        document: listing
      });
      
      await TestHelpers.waitForJob('search.index');
      
      // Verify indexed in Elasticsearch
      const doc = await elasticsearch.get({
        index: 'listings',
        id: listing.id
      });
      
      expect(doc._source).toMatchObject(listing);
    });
  });
  
  describe('Scraper Worker', () => {
    it('should respect rate limits', async () => {
      const jobs = Array(10).fill(null).map(() => ({
        platform: 'test-platform',
        searchQuery: 'test query'
      }));
      
      const startTime = Date.now();
      
      for (const job of jobs) {
        await queueManager.publish('scraper.process', job);
      }
      
      await TestHelpers.waitForAllJobs('scraper.process', 10);
      
      const duration = Date.now() - startTime;
      
      // Should take at least 9 seconds for 10 jobs with 1/sec rate limit
      expect(duration).toBeGreaterThan(9000);
    });
  });
});
```

**Validation Criteria:**
- [ ] Gateway routing tests pass
- [ ] Rate limiting is enforced
- [ ] Circuit breaker functions correctly
- [ ] Worker retry logic works
- [ ] Jobs are processed successfully

## Day 13: End-to-End Tests

### Morning (4 hours)
**Task: Write end-to-end user journey tests**

```typescript
// backend/tests/e2e/userJourney.test.ts
describe('E2E User Journey', () => {
  let browser: Browser;
  let page: Page;
  
  beforeAll(async () => {
    browser = await puppeteer.launch({ headless: true });
  });
  
  afterAll(async () => {
    await browser.close();
  });
  
  describe('Complete User Flow', () => {
    it('should complete signup to purchase flow', async () => {
      page = await browser.newPage();
      
      // 1. Sign up
      await page.goto('http://localhost:3000/signup');
      await page.type('#email', 'newuser@test.com');
      await page.type('#password', 'SecurePass123!');
      await page.click('#signup-button');
      
      // Wait for redirect
      await page.waitForNavigation();
      
      // 2. Verify email (simulate)
      const user = await prisma.user.findUnique({
        where: { email: 'newuser@test.com' }
      });
      
      const verifyToken = jwt.sign(
        { userId: user.id, type: 'email-verification' },
        process.env.JWT_SECRET
      );
      
      await page.goto(`http://localhost:3000/verify-email?token=${verifyToken}`);
      await page.waitForSelector('.verification-success');
      
      // 3. Search for items
      await page.goto('http://localhost:3000/search');
      await page.type('#search-input', 'louis vuitton bag');
      await page.click('#search-button');
      
      await page.waitForSelector('.search-results');
      
      const results = await page.$$('.listing-card');
      expect(results.length).toBeGreaterThan(0);
      
      // 4. View listing details
      await page.click('.listing-card:first-child');
      await page.waitForSelector('.listing-details');
      
      // 5. Add to favorites
      await page.click('#favorite-button');
      
      // Verify favorite was saved
      const favorite = await prisma.favorite.findFirst({
        where: { userId: user.id }
      });
      expect(favorite).toBeDefined();
      
      // 6. Initiate purchase
      await page.click('#buy-button');
      await page.waitForSelector('.payment-form');
      
      // Fill payment details
      await page.type('#card-number', '4242424242424242');
      await page.type('#card-expiry', '12/25');
      await page.type('#card-cvc', '123');
      
      await page.click('#complete-purchase');
      
      // Wait for confirmation
      await page.waitForSelector('.purchase-confirmation');
      
      // Verify order was created
      const order = await prisma.order.findFirst({
        where: { userId: user.id }
      });
      expect(order).toBeDefined();
      expect(order.status).toBe('pending');
    });
  });
  
  describe('API E2E Flow', () => {
    it('should handle complete API workflow', async () => {
      // 1. Register user
      const registerResponse = await request(app)
        .post('/api/auth/register')
        .send({
          email: 'apitest@test.com',
          password: 'TestPass123!',
          firstName: 'API',
          lastName: 'Test'
        });
      
      expect(registerResponse.status).toBe(201);
      const { accessToken, refreshToken } = registerResponse.body;
      
      // 2. Search listings
      const searchResponse = await request(app)
        .get('/api/search')
        .query({
          q: 'chanel',
          filters: {
            priceRange: { min: 100, max: 1000 },
            condition: ['excellent', 'good']
          }
        })
        .set('Authorization', `Bearer ${accessToken}`);
      
      expect(searchResponse.status).toBe(200);
      expect(searchResponse.body.results).toBeInstanceOf(Array);
      
      const listingId = searchResponse.body.results[0]?.id;
      
      // 3. Add to favorites
      const favoriteResponse = await request(app)
        .post('/api/users/favorites')
        .send({ listingId })
        .set('Authorization', `Bearer ${accessToken}`);
      
      expect(favoriteResponse.status).toBe(201);
      
      // 4. Create search alert
      const alertResponse = await request(app)
        .post('/api/users/alerts')
        .send({
          name: 'Chanel under $1000',
          query: {
            text: 'chanel',
            filters: {
              priceRange: { max: 1000 }
            }
          },
          frequency: 'daily'
        })
        .set('Authorization', `Bearer ${accessToken}`);
      
      expect(alertResponse.status).toBe(201);
      
      // 5. Refresh token
      const refreshResponse = await request(app)
        .post('/api/auth/refresh')
        .send({ refreshToken });
      
      expect(refreshResponse.status).toBe(200);
      expect(refreshResponse.body).toHaveProperty('accessToken');
    });
  });
});
```

### Afternoon (4 hours)
**Task: Performance and load testing**

```typescript
// backend/tests/performance/load.test.ts
import autocannon from 'autocannon';

describe('Load Testing', () => {
  describe('API Gateway Load Test', () => {
    it('should handle 1000 req/sec', async () => {
      const result = await autocannon({
        url: 'http://localhost:3000',
        connections: 100,
        duration: 30,
        requests: [
          {
            method: 'GET',
            path: '/api/search?q=test'
          },
          {
            method: 'GET',
            path: '/api/listings/popular'
          }
        ]
      });
      
      expect(result.errors).toBe(0);
      expect(result.timeouts).toBe(0);
      expect(result.requests.average).toBeGreaterThan(1000);
      expect(result.latency.p99).toBeLessThan(1000); // 99th percentile < 1s
    });
  });
  
  describe('Search Service Performance', () => {
    it('should maintain sub-500ms response time', async () => {
      const queries = [
        'gucci bag',
        'louis vuitton wallet',
        'chanel perfume',
        'hermès scarf'
      ];
      
      const results = [];
      
      for (const query of queries) {
        const start = Date.now();
        
        const response = await request(app)
          .get('/api/search')
          .query({ q: query });
        
        const duration = Date.now() - start;
        results.push(duration);
        
        expect(response.status).toBe(200);
        expect(duration).toBeLessThan(500);
      }
      
      const average = results.reduce((a, b) => a + b, 0) / results.length;
      expect(average).toBeLessThan(300);
    });
  });
  
  describe('Database Performance', () => {
    it('should handle concurrent transactions', async () => {
      const operations = Array(100).fill(null).map(async (_, i) => {
        const user = await prisma.user.create({
          data: {
            email: `perf-test-${i}@test.com`,
            passwordHash: 'hash',
            profile: { create: {} }
          }
        });
        
        await prisma.session.create({
          data: {
            userId: user.id,
            token: `token-${i}`,
            expiresAt: new Date(Date.now() + 86400000)
          }
        });
        
        return user;
      });
      
      const start = Date.now();
      const users = await Promise.all(operations);
      const duration = Date.now() - start;
      
      expect(users).toHaveLength(100);
      expect(duration).toBeLessThan(5000); // Should complete in < 5 seconds
    });
  });
});

// Stress testing
describe('Stress Testing', () => {
  it('should recover from service failures', async () => {
    // Start monitoring
    const metrics = [];
    const monitor = setInterval(async () => {
      const health = await request(app).get('/health');
      metrics.push({
        time: Date.now(),
        status: health.status,
        services: health.body
      });
    }, 1000);
    
    // Simulate failures
    await dockerCompose.stop('redis');
    await new Promise(resolve => setTimeout(resolve, 5000));
    await dockerCompose.start('redis');
    
    await dockerCompose.stop('postgres');
    await new Promise(resolve => setTimeout(resolve, 5000));
    await dockerCompose.start('postgres');
    
    clearInterval(monitor);
    
    // Verify recovery
    const failures = metrics.filter(m => m.status !== 200);
    const recovered = metrics[metrics.length - 1].status === 200;
    
    expect(failures.length).toBeGreaterThan(0);
    expect(recovered).toBe(true);
  });
});
```

**Validation Criteria:**
- [ ] E2E user flow completes successfully
- [ ] API workflow handles all operations
- [ ] System handles 1000+ req/sec
- [ ] Response times meet SLA requirements
- [ ] System recovers from failures

---

# 📊 Implementation Timeline Summary

## Week 1 (Days 1-7)
- **Days 1-3**: API Gateway routing and load balancing
- **Days 4-6**: Worker infrastructure and job processing
- **Day 7**: Elasticsearch schema and mappings

## Week 2 (Days 8-13)
- **Days 8-10**: Search service implementation and optimization
- **Days 11-13**: Comprehensive integration testing

## Daily Checklist Template

### Start of Day
- [ ] Review previous day's work
- [ ] Check CI/CD pipeline status
- [ ] Pull latest changes from develop
- [ ] Create feature branch

### During Development
- [ ] Write tests first (TDD)
- [ ] Implement feature
- [ ] Run tests locally
- [ ] Update documentation
- [ ] Check code coverage

### End of Day
- [ ] Commit changes with descriptive message
- [ ] Push to feature branch
- [ ] Create/update pull request
- [ ] Update progress in project tracker
- [ ] Document any blockers

## Success Metrics

### Must Have (Day 13)
- ✅ All services communicating through API Gateway
- ✅ Workers processing jobs successfully
- ✅ Search returning relevant results
- ✅ 80%+ test coverage
- ✅ All integration tests passing

### Should Have
- ✅ Performance meeting SLA (<500ms p95)
- ✅ Monitoring and alerting configured
- ✅ Documentation complete
- ✅ Zero critical security issues

### Nice to Have
- ✅ Infrastructure as Code ready
- ✅ CI/CD pipeline automated
- ✅ Load testing automated
- ✅ Deployment scripts ready

---

*This plan provides a structured, day-by-day approach to completing Phase 1. Each section includes specific code examples and validation criteria to ensure successful implementation.*