const mongoose = require('mongoose');
const { config } = require('./index');
const loggingService = require('../services/loggingService');
const DatabaseOptimizer = require('./database-optimization');

let isConnected = false;
const dbOptimizer = new DatabaseOptimizer();

const connectDatabase = async () => {
  if (isConnected) {
    loggingService.info('Database already connected');
    return;
  }

  try {
    const connectionOptions = {
      ...DatabaseOptimizer.getOptimizedConnectionOptions(),
      dbName: config.nodeEnv === 'test' ? 'shyamops_test' : 'shyamops'
    };

    const uri = config.nodeEnv === 'test' ? config.mongodbTestUri : config.mongodbUri;
    
    loggingService.info('Connecting to database...', {
      uri: uri.replace(/\/\/.*@/, '//***:***@'), // Hide credentials in logs
      environment: config.nodeEnv
    });

    await mongoose.connect(uri, connectionOptions);
    
    isConnected = true;
    
    // Set up connection event listeners
    mongoose.connection.on('connected', () => {
      loggingService.info('Database connected successfully');
    });

    mongoose.connection.on('error', (error) => {
      loggingService.error('Database connection error', error);
    });

    mongoose.connection.on('disconnected', () => {
      loggingService.warn('Database disconnected');
      isConnected = false;
    });

    mongoose.connection.on('reconnected', () => {
      loggingService.info('Database reconnected');
      isConnected = true;
    });

    // Create indexes for performance optimization
    if (config.nodeEnv !== 'test') {
      setTimeout(async () => {
        try {
          await dbOptimizer.createIndexes();
          await dbOptimizer.optimizeQueries();
        } catch (error) {
          loggingService.error('Database optimization failed', error);
        }
      }, 5000); // Wait 5 seconds after connection
    }

    loggingService.info('Database connection established', {
      host: mongoose.connection.host,
      port: mongoose.connection.port,
      name: mongoose.connection.name
    });

  } catch (error) {
    loggingService.error('Database connection failed', error);
    
    // In test environment, use in-memory database if MongoDB is not available
    if (config.nodeEnv === 'test') {
      loggingService.info('Falling back to in-memory database for tests');
      const { MongoMemoryServer } = require('mongodb-memory-server');
      const mongod = new MongoMemoryServer();
      await mongod.start();
      const uri = mongod.getUri();
      await mongoose.connect(uri, connectionOptions);
      loggingService.info('Connected to in-memory MongoDB for testing');
      isConnected = true;
      return;
    }
    
    throw error;
  }
};

const disconnectDatabase = async () => {
  if (!isConnected) {
    return;
  }

  try {
    await mongoose.connection.close();
    isConnected = false;
    loggingService.info('Database disconnected successfully');
  } catch (error) {
    loggingService.error('Database disconnection failed', error);
    throw error;
  }
};

const clearDatabase = async () => {
  if (config.nodeEnv !== 'test') {
    throw new Error('Database clearing is only allowed in test environment');
  }
  
  try {
    const collections = mongoose.connection.collections;
    for (const key in collections) {
      await collections[key]?.deleteMany({});
    }
    loggingService.info('Test database cleared successfully');
  } catch (error) {
    loggingService.error('Database clearing error', error);
    throw error;
  }
};

// Health check function
const checkDatabaseHealth = async () => {
  try {
    if (!isConnected) {
      return { status: 'disconnected' };
    }

    // Ping the database
    await mongoose.connection.db.admin().ping();
    
    const stats = await mongoose.connection.db.stats();
    
    return {
      status: 'connected',
      readyState: mongoose.connection.readyState,
      host: mongoose.connection.host,
      port: mongoose.connection.port,
      name: mongoose.connection.name,
      collections: stats.collections,
      dataSize: Math.round(stats.dataSize / 1024 / 1024), // MB
      indexSize: Math.round(stats.indexSize / 1024 / 1024) // MB
    };
  } catch (error) {
    loggingService.error('Database health check failed', error);
    return {
      status: 'error',
      error: error.message
    };
  }
};

// Performance monitoring
const getPerformanceMetrics = async () => {
  try {
    return await dbOptimizer.analyzeQueryPerformance();
  } catch (error) {
    loggingService.error('Failed to get performance metrics', error);
    return null;
  }
};

const getSlowQueries = async (limit = 10) => {
  try {
    return await dbOptimizer.getSlowQueries(limit);
  } catch (error) {
    loggingService.error('Failed to get slow queries', error);
    return [];
  }
};

module.exports = {
  connectDatabase,
  disconnectDatabase,
  clearDatabase,
  checkDatabaseHealth,
  getPerformanceMetrics,
  getSlowQueries,
  dbOptimizer
};