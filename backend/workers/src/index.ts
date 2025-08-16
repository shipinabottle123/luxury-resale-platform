import express from 'express';
import { workerManager } from './managers/workerManager';
import { cronScheduler } from './scheduler/cronScheduler';
import { queueManager } from './queue/queueManager';
import { logger } from './utils/logger';
import { metricsCollector } from './utils/metrics';
import { config } from './config';

const app = express();
app.use(express.json());

// Health check endpoint
app.get('/health', async (req, res) => {
  try {
    const health = await workerManager.getHealthStatus();
    const stats = await workerManager.getStatistics();
    const queueHealth = await queueManager.getHealth();
    
    const overallHealth = {
      status: 'healthy',
      timestamp: new Date(),
      workers: Object.fromEntries(health),
      statistics: stats,
      queues: queueHealth,
      uptime: process.uptime(),
      memory: process.memoryUsage(),
    };

    res.json(overallHealth);
  } catch (error) {
    res.status(500).json({
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date(),
    });
  }
});

// Worker statistics endpoint
app.get('/stats', async (req, res) => {
  try {
    const stats = await workerManager.getStatistics();
    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Worker control endpoints
app.post('/workers/:queueName/pause', async (req, res) => {
  try {
    await workerManager.pauseWorker(req.params.queueName);
    res.json({ message: `Worker ${req.params.queueName} paused` });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/workers/:queueName/resume', async (req, res) => {
  try {
    await workerManager.resumeWorker(req.params.queueName);
    res.json({ message: `Worker ${req.params.queueName} resumed` });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/workers/:queueName/reset-stats', async (req, res) => {
  try {
    workerManager.resetWorkerStats(req.params.queueName);
    res.json({ message: `Worker ${req.params.queueName} stats reset` });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Scheduler endpoints
app.get('/scheduler/jobs', (req, res) => {
  const jobs = cronScheduler.getAllJobStatuses();
  res.json(jobs);
});

app.post('/scheduler/jobs/:jobName/trigger', async (req, res) => {
  try {
    await cronScheduler.triggerJob(req.params.jobName);
    res.json({ message: `Job ${req.params.jobName} triggered` });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/scheduler/jobs/:jobName/enable', (req, res) => {
  try {
    cronScheduler.enableJob(req.params.jobName);
    res.json({ message: `Job ${req.params.jobName} enabled` });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/scheduler/jobs/:jobName/disable', (req, res) => {
  try {
    cronScheduler.disableJob(req.params.jobName);
    res.json({ message: `Job ${req.params.jobName} disabled` });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Queue management endpoints
app.get('/queues', async (req, res) => {
  try {
    const queues = await queueManager.listQueues();
    res.json(queues);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/queues/:queueName/stats', async (req, res) => {
  try {
    const stats = await queueManager.getQueueStats(req.params.queueName);
    res.json(stats);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/queues/:queueName/purge', async (req, res) => {
  try {
    await queueManager.purgeQueue(req.params.queueName);
    res.json({ message: `Queue ${req.params.queueName} purged` });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

// Metrics endpoint (Prometheus format)
app.get('/metrics', async (req, res) => {
  try {
    const metrics = await metricsCollector.getMetrics();
    res.set('Content-Type', 'text/plain');
    res.send(metrics);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Manual job submission endpoint
app.post('/jobs', async (req, res) => {
  try {
    const { queue, data, priority = 'normal', delay = 0 } = req.body;
    
    if (!queue || !data) {
      return res.status(400).json({ error: 'Queue and data are required' });
    }

    const jobId = await queueManager.publish(queue, data, { priority, delay });
    res.json({ jobId, message: 'Job queued successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Dashboard endpoint (HTML view)
app.get('/dashboard', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Worker Dashboard</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 20px; background: #f5f5f5; }
        h1 { color: #333; }
        .container { max-width: 1200px; margin: 0 auto; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px; }
        .card { background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1); }
        .status { display: inline-block; padding: 4px 8px; border-radius: 4px; font-size: 12px; font-weight: bold; }
        .status.healthy { background: #4caf50; color: white; }
        .status.unhealthy { background: #f44336; color: white; }
        .metric { margin: 10px 0; }
        .metric-label { font-weight: bold; color: #666; }
        .metric-value { font-size: 24px; color: #333; }
        button { background: #2196f3; color: white; border: none; padding: 8px 16px; border-radius: 4px; cursor: pointer; }
        button:hover { background: #1976d2; }
        .refresh { float: right; }
      </style>
    </head>
    <body>
      <div class="container">
        <h1>Worker Service Dashboard <button class="refresh" onclick="location.reload()">Refresh</button></h1>
        <div id="dashboard"></div>
      </div>
      <script>
        async function loadDashboard() {
          try {
            const [health, jobs, queues] = await Promise.all([
              fetch('/health').then(r => r.json()),
              fetch('/scheduler/jobs').then(r => r.json()),
              fetch('/queues').then(r => r.json())
            ]);

            const dashboard = document.getElementById('dashboard');
            
            // Overall health
            dashboard.innerHTML = \`
              <div class="card">
                <h2>System Health</h2>
                <div class="status \${health.status === 'healthy' ? 'healthy' : 'unhealthy'}">\${health.status.toUpperCase()}</div>
                <div class="metric">
                  <div class="metric-label">Uptime</div>
                  <div class="metric-value">\${Math.floor(health.uptime / 60)} minutes</div>
                </div>
                <div class="metric">
                  <div class="metric-label">Memory Usage</div>
                  <div class="metric-value">\${Math.round(health.memory.heapUsed / 1024 / 1024)} MB</div>
                </div>
              </div>
              
              <div class="card">
                <h2>Worker Statistics</h2>
                <div class="metric">
                  <div class="metric-label">Total Workers</div>
                  <div class="metric-value">\${health.statistics.totalWorkers}</div>
                </div>
                <div class="metric">
                  <div class="metric-label">Active Workers</div>
                  <div class="metric-value">\${health.statistics.activeWorkers}</div>
                </div>
                <div class="metric">
                  <div class="metric-label">Jobs Processed</div>
                  <div class="metric-value">\${health.statistics.totalProcessed}</div>
                </div>
                <div class="metric">
                  <div class="metric-label">Success Rate</div>
                  <div class="metric-value">\${health.statistics.overallSuccessRate || '0%'}</div>
                </div>
              </div>
              
              <div class="card">
                <h2>Scheduled Jobs</h2>
                \${jobs.map(job => \`
                  <div class="metric">
                    <div class="metric-label">\${job.name}</div>
                    <div>Status: \${job.enabled ? 'Enabled' : 'Disabled'}</div>
                    <div>Schedule: \${job.schedule}</div>
                    <div>Last Run: \${job.lastRun ? new Date(job.lastRun).toLocaleString() : 'Never'}</div>
                  </div>
                \`).join('')}
              </div>
              
              <div class="card">
                <h2>Message Queues</h2>
                \${queues.map(queue => \`
                  <div class="metric">
                    <div class="metric-label">\${queue}</div>
                    <button onclick="getQueueStats('\${queue}')">View Stats</button>
                  </div>
                \`).join('')}
              </div>
            \`;
            
            // Individual worker cards
            const workerCards = health.statistics.workers.map(worker => \`
              <div class="card">
                <h3>\${worker.queue}</h3>
                <div class="metric">
                  <div class="metric-label">Processed</div>
                  <div class="metric-value">\${worker.processedJobs}</div>
                </div>
                <div class="metric">
                  <div class="metric-label">Failed</div>
                  <div class="metric-value">\${worker.failedJobs}</div>
                </div>
                <div class="metric">
                  <div class="metric-label">Success Rate</div>
                  <div class="metric-value">\${worker.successRate}</div>
                </div>
                <button onclick="pauseWorker('\${worker.queue}')">Pause</button>
                <button onclick="resumeWorker('\${worker.queue}')">Resume</button>
              </div>
            \`).join('');
            
            dashboard.innerHTML += '<h2>Workers</h2><div class="grid">' + workerCards + '</div>';
            
          } catch (error) {
            document.getElementById('dashboard').innerHTML = '<div class="card">Error loading dashboard: ' + error.message + '</div>';
          }
        }

        async function getQueueStats(queue) {
          const stats = await fetch('/queues/' + queue + '/stats').then(r => r.json());
          alert(JSON.stringify(stats, null, 2));
        }

        async function pauseWorker(queue) {
          await fetch('/workers/' + queue + '/pause', { method: 'POST' });
          location.reload();
        }

        async function resumeWorker(queue) {
          await fetch('/workers/' + queue + '/resume', { method: 'POST' });
          location.reload();
        }

        // Load dashboard on page load
        loadDashboard();
        
        // Auto-refresh every 10 seconds
        setInterval(loadDashboard, 10000);
      </script>
    </body>
    </html>
  `);
});

// Main startup function
async function start() {
  try {
    logger.info('Starting Worker Service...');

    // Connect to message queue
    await queueManager.connect();
    logger.info('Connected to message queue');

    // Start worker manager
    await workerManager.startAll();
    logger.info('Worker manager started');

    // Start cron scheduler
    await cronScheduler.start();
    logger.info('Cron scheduler started');

    // Setup signal handlers for graceful shutdown
    workerManager.setupSignalHandlers();

    // Start HTTP server for monitoring
    const port = config.PORT || 3005;
    app.listen(port, () => {
      logger.info(`Worker service listening on port ${port}`);
      logger.info(`Dashboard available at http://localhost:${port}/dashboard`);
    });

    // Start metrics collection
    setInterval(() => {
      metricsCollector.updateMemoryUsage();
    }, 30000);

  } catch (error) {
    logger.error('Failed to start worker service:', error);
    process.exit(1);
  }
}

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  logger.error('Uncaught exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled rejection at:', promise, 'reason:', reason);
});

// Start the service
if (require.main === module) {
  start();
}

export { app, workerManager, cronScheduler };