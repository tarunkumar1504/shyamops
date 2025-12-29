module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/tests'],
  testMatch: [
    '**/__tests__/**/*.js',
    '**/?(*.)+(spec|test).js'
  ],
  collectCoverageFrom: [
    'src/**/*.js',
    '!src/server.js',
    '!src/config/**',
  ],
  coverageDirectory: 'coverage',
  coverageReporters: ['text', 'lcov', 'html'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  testTimeout: 10000,
  maxWorkers: 1, // Ensure tests run sequentially for database operations
  forceExit: true, // Force Jest to exit after tests complete
  detectOpenHandles: true, // Help identify what's keeping Jest open
  clearMocks: true,
  resetMocks: true,
  restoreMocks: true,
};