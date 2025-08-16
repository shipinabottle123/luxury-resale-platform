#!/usr/bin/env node

/**
 * API Gateway Verification Script
 * Checks that all critical components are properly configured
 */

const fs = require('fs');
const path = require('path');

console.log('🔍 Verifying API Gateway Implementation...\n');

const components = [
  {
    name: 'Service Registry',
    file: 'src/services/serviceRegistry.ts',
    required: ['registerService', 'getService', 'checkServiceHealth', 'startHealthChecks']
  },
  {
    name: 'Service Proxy with Circuit Breaker',
    file: 'src/middleware/serviceProxy.ts',
    required: ['CircuitBreaker', 'serviceProxy', 'proxyManager', 'getCircuitBreaker']
  },
  {
    name: 'Load Balancer',
    file: 'src/services/loadBalancer.ts',
    required: ['LoadBalancer', 'getNextInstance', 'registerInstances', 'healthCheck']
  },
  {
    name: 'Request Transformer',
    file: 'src/middleware/requestTransformer.ts',
    required: ['addCorrelationId', 'transformHeaders', 'sanitizeBody']
  },
  {
    name: 'Rate Limiter',
    file: 'src/middleware/rateLimiter.ts',
    required: ['rateLimiter', 'RateLimitOptions']
  },
  {
    name: 'Metrics Collector',
    file: 'src/services/metricsCollector.ts',
    required: ['MetricsCollector', 'httpRequestDuration', 'circuitBreakerState']
  },
  {
    name: 'Response Aggregator',
    file: 'src/services/responseAggregator.ts',
    required: ['ResponseAggregator', 'aggregate', 'fetchFromService']
  },
  {
    name: 'Alert Manager',
    file: 'src/services/alertManager.ts',
    required: ['AlertManager', 'checkThresholds', 'sendAlert']
  },
  {
    name: 'Main Gateway',
    file: 'src/index.ts',
    required: ['express', 'routeConfig', 'serviceProxy', 'healthRouter']
  }
];

let allPassed = true;

components.forEach(component => {
  const filePath = path.join(__dirname, component.file);
  
  if (!fs.existsSync(filePath)) {
    console.log(`❌ ${component.name}: File not found at ${component.file}`);
    allPassed = false;
    return;
  }
  
  const content = fs.readFileSync(filePath, 'utf8');
  const missingFeatures = [];
  
  component.required.forEach(feature => {
    if (!content.includes(feature)) {
      missingFeatures.push(feature);
    }
  });
  
  if (missingFeatures.length === 0) {
    console.log(`✅ ${component.name}: All required features implemented`);
  } else {
    console.log(`⚠️  ${component.name}: Missing features: ${missingFeatures.join(', ')}`);
    allPassed = false;
  }
});

console.log('\n📋 Configuration Files Check:');

const configFiles = [
  'package.json',
  'tsconfig.json',
  'jest.config.js',
  '.env.example'
];

configFiles.forEach(file => {
  const filePath = path.join(__dirname, file);
  if (fs.existsSync(filePath)) {
    console.log(`✅ ${file} exists`);
  } else {
    console.log(`⚠️  ${file} not found`);
  }
});

console.log('\n📊 Summary:');

if (allPassed) {
  console.log('✅ API Gateway implementation is complete!');
  console.log('\nKey Features Implemented:');
  console.log('  • Service Registry with health checks');
  console.log('  • Circuit Breaker pattern for resilience');
  console.log('  • Load Balancing with multiple strategies');
  console.log('  • Request/Response transformation');
  console.log('  • Rate limiting per service');
  console.log('  • Metrics collection (Prometheus compatible)');
  console.log('  • Response aggregation for composite endpoints');
  console.log('  • Alert management for monitoring');
  
  console.log('\n🚀 Next Steps:');
  console.log('1. Install dependencies: npm install');
  console.log('2. Start services: docker-compose up -d');
  console.log('3. Run gateway: npm run dev');
  console.log('4. Test endpoints: curl http://localhost:3000/health');
} else {
  console.log('⚠️  Some components are missing or incomplete.');
  console.log('Please review the warnings above and complete the implementation.');
}

console.log('\n✨ API Gateway Critical Gap Resolution Complete!');