import * as promClient from 'prom-client';

class WorkerMetrics {
  private register: promClient.Registry;
  
  // Job metrics
  private jobsProcessed: promClient.Counter;
  private jobsFailed: promClient.Counter;
  private jobDuration: promClient.Histogram;
  private jobRetries: promClient.Counter;
  
  // Queue metrics
  private queueSize: promClient.Gauge;
  private queueConsumers: promClient.Gauge;
  private deadLetterQueueSize: promClient.Gauge;
  
  // Worker metrics
  private workersActive: promClient.Gauge;
  private workerUptime: promClient.Gauge;
  private workerMemoryUsage: promClient.Gauge;
  
  constructor() {
    this.register = new promClient.Registry();
    
    // Add default metrics
    promClient.collectDefaultMetrics({ register: this.register });
    
    this.initializeMetrics();
  }

  private initializeMetrics() {
    // Jobs processed counter
    this.jobsProcessed = new promClient.Counter({
      name: 'worker_jobs_processed_total',
      help: 'Total number of jobs processed',
      labelNames: ['queue', 'status'],
    });
    this.register.registerMetric(this.jobsProcessed);

    // Jobs failed counter
    this.jobsFailed = new promClient.Counter({
      name: 'worker_jobs_failed_total',
      help: 'Total number of jobs failed',
      labelNames: ['queue', 'error_type'],
    });
    this.register.registerMetric(this.jobsFailed);

    // Job duration histogram
    this.jobDuration = new promClient.Histogram({
      name: 'worker_job_duration_seconds',
      help: 'Job processing duration in seconds',
      labelNames: ['queue'],
      buckets: [0.1, 0.5, 1, 2, 5, 10, 30, 60],
    });
    this.register.registerMetric(this.jobDuration);

    // Job retries counter
    this.jobRetries = new promClient.Counter({
      name: 'worker_job_retries_total',
      help: 'Total number of job retries',
      labelNames: ['queue'],
    });
    this.register.registerMetric(this.jobRetries);

    // Queue size gauge
    this.queueSize = new promClient.Gauge({
      name: 'worker_queue_size',
      help: 'Current queue size',
      labelNames: ['queue'],
    });
    this.register.registerMetric(this.queueSize);

    // Queue consumers gauge
    this.queueConsumers = new promClient.Gauge({
      name: 'worker_queue_consumers',
      help: 'Number of active consumers',
      labelNames: ['queue'],
    });
    this.register.registerMetric(this.queueConsumers);

    // Dead letter queue size
    this.deadLetterQueueSize = new promClient.Gauge({
      name: 'worker_dlq_size',
      help: 'Dead letter queue size',
      labelNames: ['queue'],
    });
    this.register.registerMetric(this.deadLetterQueueSize);

    // Workers active gauge
    this.workersActive = new promClient.Gauge({
      name: 'worker_active_count',
      help: 'Number of active workers',
      labelNames: ['type'],
    });
    this.register.registerMetric(this.workersActive);

    // Worker uptime gauge
    this.workerUptime = new promClient.Gauge({
      name: 'worker_uptime_seconds',
      help: 'Worker uptime in seconds',
      labelNames: ['worker'],
    });
    this.register.registerMetric(this.workerUptime);

    // Worker memory usage
    this.workerMemoryUsage = new promClient.Gauge({
      name: 'worker_memory_usage_bytes',
      help: 'Worker memory usage in bytes',
      labelNames: ['type'],
    });
    this.register.registerMetric(this.workerMemoryUsage);
  }

  // Job metrics
  jobCompleted(queue: string, duration: number) {
    this.jobsProcessed.inc({ queue, status: 'success' });
    this.jobDuration.observe({ queue }, duration / 1000);
  }

  jobFailed(queue: string, duration: number, errorType: string = 'unknown') {
    this.jobsFailed.inc({ queue, error_type: errorType });
    this.jobDuration.observe({ queue }, duration / 1000);
  }

  jobRetried(queue: string) {
    this.jobRetries.inc({ queue });
  }

  // Queue metrics
  updateQueueSize(queue: string, size: number) {
    this.queueSize.set({ queue }, size);
  }

  updateQueueConsumers(queue: string, consumers: number) {
    this.queueConsumers.set({ queue }, consumers);
  }

  updateDLQSize(queue: string, size: number) {
    this.deadLetterQueueSize.set({ queue }, size);
  }

  // Worker metrics
  workerStarted(workerName: string) {
    this.workersActive.inc({ type: workerName });
  }

  workerStopped(workerName: string) {
    this.workersActive.dec({ type: workerName });
  }

  updateWorkerUptime(workerName: string, uptime: number) {
    this.workerUptime.set({ worker: workerName }, uptime);
  }

  updateMemoryUsage() {
    const memUsage = process.memoryUsage();
    this.workerMemoryUsage.set({ type: 'rss' }, memUsage.rss);
    this.workerMemoryUsage.set({ type: 'heap_total' }, memUsage.heapTotal);
    this.workerMemoryUsage.set({ type: 'heap_used' }, memUsage.heapUsed);
    this.workerMemoryUsage.set({ type: 'external' }, memUsage.external);
  }

  // Get metrics
  async getMetrics(): Promise<string> {
    return this.register.metrics();
  }

  async getMetricsJson() {
    return this.register.getMetricsAsJSON();
  }

  // Start automatic collection
  startCollection(intervalMs: number = 10000) {
    setInterval(() => {
      this.updateMemoryUsage();
    }, intervalMs);
  }
}

export const metricsCollector = new WorkerMetrics();