module.exports = {
  ...require('./jest.config.js'),
  collectCoverage: true,
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html', 'json-summary'],
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    'services/*/src/**/*.{ts,tsx}',
    'workers/src/**/*.{ts,tsx}',
    'api-gateway/src/**/*.{ts,tsx}',
    '!**/node_modules/**',
    '!**/*.test.{ts,tsx}',
    '!**/*.spec.{ts,tsx}',
    '!**/tests/**',
    '!**/__tests__/**',
    '!**/dist/**',
    '!**/build/**',
    '!**/coverage/**',
    '!**/migrations/**',
    '!**/*.d.ts',
    '!**/index.ts' // Exclude barrel exports
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 75,
      lines: 80,
      statements: 80
    },
    './services/auth-service/src/**/*.ts': {
      branches: 80,
      functions: 85,
      lines: 90,
      statements: 90
    },
    './services/search-service/src/**/*.ts': {
      branches: 75,
      functions: 80,
      lines: 85,
      statements: 85
    },
    './workers/src/**/*.ts': {
      branches: 70,
      functions: 75,
      lines: 80,
      statements: 80
    }
  },
  coveragePathIgnorePatterns: [
    '/node_modules/',
    '/dist/',
    '/build/',
    '/coverage/',
    '\\.test\\.ts$',
    '\\.spec\\.ts$',
    '/migrations/',
    '/seeders/',
    '/fixtures/',
    '/mocks/'
  ]
};