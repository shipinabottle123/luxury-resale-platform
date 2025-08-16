#!/usr/bin/env node

/**
 * Environment Configuration Validator
 * Validates that all required environment variables are set
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Load environment variables
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
}

// Define required variables by environment
const requiredVars = {
  common: [
    'NODE_ENV',
    'PORT',
    'DATABASE_URL',
    'JWT_SECRET',
    'SESSION_SECRET',
  ],
  development: [
    'REDIS_URL',
    'MONGODB_URI',
  ],
  production: [
    'REDIS_URL',
    'MONGODB_URI',
    'ELASTICSEARCH_NODE',
    'SMTP_HOST',
    'SMTP_PORT',
    'SMTP_USER',
    'SMTP_PASS',
    'EMAIL_FROM',
    'FRONTEND_URL',
    'SENTRY_DSN',
    'STRIPE_SECRET_KEY',
    'STRIPE_PUBLISHABLE_KEY',
  ],
  test: [
    'DATABASE_URL',
    'JWT_SECRET',
  ],
};

// Define optional but recommended variables
const recommendedVars = [
  'LOG_LEVEL',
  'BCRYPT_ROUNDS',
  'RATE_LIMIT_WINDOW_MS',
  'RATE_LIMIT_MAX_REQUESTS',
  'ENABLE_MFA',
  'ENABLE_EMAIL_VERIFICATION',
];

// Define sensitive variables that should not have default values
const sensitiveVars = [
  'JWT_SECRET',
  'SESSION_SECRET',
  'DATABASE_URL',
  'STRIPE_SECRET_KEY',
  'AWS_SECRET_ACCESS_KEY',
  'SMTP_PASS',
];

function validateEnvironment() {
  const env = process.env.NODE_ENV || 'development';
  const errors = [];
  const warnings = [];
  
  console.log(`\n🔍 Validating environment configuration for: ${env}\n`);

  // Check common required variables
  const required = [...requiredVars.common, ...(requiredVars[env] || [])];
  
  for (const varName of required) {
    if (!process.env[varName]) {
      errors.push(`❌ Missing required variable: ${varName}`);
    } else {
      console.log(`✅ ${varName} is set`);
    }
  }

  // Check recommended variables
  for (const varName of recommendedVars) {
    if (!process.env[varName]) {
      warnings.push(`⚠️  Missing recommended variable: ${varName}`);
    }
  }

  // Check for insecure default values in production
  if (env === 'production') {
    for (const varName of sensitiveVars) {
      const value = process.env[varName];
      if (value && (
        value.includes('change-this') ||
        value.includes('dev-') ||
        value.includes('test') ||
        value === 'secret'
      )) {
        errors.push(`❌ Insecure value for ${varName} in production`);
      }
    }

    // Check for debug mode
    if (process.env.DEBUG === 'true') {
      warnings.push(`⚠️  DEBUG mode is enabled in production`);
    }

    // Check SSL/TLS in database URLs
    if (process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('sslmode=')) {
      warnings.push(`⚠️  DATABASE_URL should include SSL mode in production`);
    }
  }

  // Validate specific configurations
  validateDatabaseUrl();
  validatePorts();
  validateEmails();
  
  // Print results
  console.log('\n' + '='.repeat(50));
  
  if (errors.length > 0) {
    console.log('\n❌ ERRORS:');
    errors.forEach(error => console.log(`   ${error}`));
  }
  
  if (warnings.length > 0) {
    console.log('\n⚠️  WARNINGS:');
    warnings.forEach(warning => console.log(`   ${warning}`));
  }
  
  if (errors.length === 0 && warnings.length === 0) {
    console.log('\n✨ Environment configuration is valid!');
  }
  
  console.log('\n' + '='.repeat(50) + '\n');
  
  // Exit with error code if there are errors
  if (errors.length > 0) {
    process.exit(1);
  }
}

function validateDatabaseUrl() {
  const dbUrl = process.env.DATABASE_URL;
  if (dbUrl) {
    try {
      const url = new URL(dbUrl);
      if (!url.hostname || !url.pathname) {
        errors.push('❌ Invalid DATABASE_URL format');
      }
    } catch (e) {
      errors.push('❌ DATABASE_URL is not a valid URL');
    }
  }
}

function validatePorts() {
  const ports = [
    'PORT',
    'AUTH_SERVICE_PORT',
    'SEARCH_SERVICE_PORT',
    'SCRAPER_SERVICE_PORT',
    'PAYMENT_SERVICE_PORT',
    'NOTIFICATION_SERVICE_PORT',
  ];
  
  const usedPorts = new Set();
  for (const portVar of ports) {
    const port = process.env[portVar];
    if (port) {
      const portNum = parseInt(port, 10);
      if (isNaN(portNum) || portNum < 1 || portNum > 65535) {
        errors.push(`❌ Invalid port number for ${portVar}: ${port}`);
      }
      if (usedPorts.has(portNum)) {
        errors.push(`❌ Port ${portNum} is used by multiple services`);
      }
      usedPorts.add(portNum);
    }
  }
}

function validateEmails() {
  const emailVar = process.env.EMAIL_FROM;
  if (emailVar && !emailVar.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
    warnings.push(`⚠️  EMAIL_FROM doesn't appear to be a valid email address`);
  }
}

// Run validation
validateEnvironment();