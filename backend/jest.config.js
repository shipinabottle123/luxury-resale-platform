module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>'],
  testMatch: [
    '**/__tests__/**/*.+(ts|tsx|js)',
    '**/?(*.)+(spec|test).+(ts|tsx|js)',
  ],
  transform: {
    '^.+\\.(ts|tsx)$': ['ts-jest', {
      tsconfig: {
        esModuleInterop: true,
        allowSyntheticDefaultImports: true,
      },
    }],
  },
  collectCoverageFrom: [
    'services/*/src/**/*.{ts,tsx}',
    'api-gateway/src/**/*.{ts,tsx}',
    'shared/**/*.{ts,tsx}',
    '!**/*.d.ts',
    '!**/node_modules/**',
    '!**/__tests__/**',
    '!**/dist/**',
    '!**/coverage/**',
    '!**/index.ts',
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 75,
      lines: 80,
      statements: 80,
    },
  },
  coverageReporters: ['text', 'lcov', 'html'],
  moduleNameMapper: {
    '^@shared/(.*)$': '<rootDir>/shared/$1',
    '^@/(.*)$': '<rootDir>/$1',
  },
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  testTimeout: 10000,
  verbose: true,
  projects: [
    {
      displayName: 'Payment Service',
      testMatch: ['<rootDir>/services/payment-service/**/*.test.ts'],
      setupFilesAfterEnv: ['<rootDir>/services/payment-service/jest.setup.js'],
    },
    {
      displayName: 'Notification Service',
      testMatch: ['<rootDir>/services/notification-service/**/*.test.ts'],
      setupFilesAfterEnv: ['<rootDir>/services/notification-service/jest.setup.js'],
    },
    {
      displayName: 'Auth Service',
      testMatch: ['<rootDir>/services/auth-service/**/*.test.ts'],
      setupFilesAfterEnv: ['<rootDir>/services/auth-service/jest.setup.js'],
    },
    {
      displayName: 'API Gateway',
      testMatch: ['<rootDir>/api-gateway/**/*.test.ts'],
      setupFilesAfterEnv: ['<rootDir>/api-gateway/jest.setup.js'],
    },
    {
      displayName: 'Shared',
      testMatch: ['<rootDir>/shared/**/*.test.ts'],
    },
  ],
};