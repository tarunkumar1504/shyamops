const app = require('./app');
const { connectDatabase, disconnectDatabase } = require('./config/database');
const { config } = require('./config');
const websocketService = require('./services/websocketService');
const auditLogService = require('./services/auditLogService');
const loggingService = require('./services/loggingService');
const monitoringService = require('./services/monitoringService');

const startServer = async () => {
  try {
    loggingService.info('Starting ShyamOps server...', {
      environment: config.nodeEnv,
      port: config.port
    });
    
    // Try to connect to MongoDB, but don't fail if it's not available in development
    try {
      // Add timeout for database connection in development
      const dbConnectionPromise = connectDatabase();
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Database connection timeout')), 5000);
      });
      
      if (config.nodeEnv === 'development') {
        await Promise.race([dbConnectionPromise, timeoutPromise]);
      } else {
        await dbConnectionPromise;
      }
      
      loggingService.info('Database connected successfully');
      
      // Initialize audit log service
      await auditLogService.initialize();
      loggingService.info('Audit log service initialized');
    } catch (dbError) {
      if (config.nodeEnv === 'production') {
        loggingService.error('Database connection failed in production', dbError);
        throw dbError;
      } else {
        loggingService.warn('Database connection failed in development - continuing without database', {
          error: dbError.message
        });
      }
    }
    
    // Start the server
    const server = app.listen(config.port, () => {
      loggingService.info('ShyamOps server started successfully', {
        port: config.port,
        environment: config.nodeEnv,
        healthCheck: `http://localhost:${config.port}/health`
      });
      
      // Start audit log automatic cleanup in production
      if (config.nodeEnv === 'production') {
        auditLogService.startAutomaticCleanup();
        loggingService.info('Audit log automatic cleanup enabled');
      }
    });

    // Initialize WebSocket service
    websocketService.initialize(server);
    loggingService.info('WebSocket service initialized');

    // Graceful shutdown
    const gracefulShutdown = (signal) => {
      loggingService.info(`Graceful shutdown initiated`, { signal });
      
      // Stop audit log service
      auditLogService.stopAutomaticCleanup();
      
      server.close(async () => {
        loggingService.info('HTTP server closed');
        
        try {
          await disconnectDatabase();
          loggingService.info('Database connection closed');
          process.exit(0);
        } catch (error) {
          loggingService.error('Error during graceful shutdown', error);
          process.exit(1);
        }
      });
    };

    // Handle shutdown signals
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    
    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      loggingService.error('Uncaught exception', error);
      process.exit(1);
    });
    
    process.on('unhandledRejection', (reason, promise) => {
      loggingService.error('Unhandled rejection', reason, { promise });
      process.exit(1);
    });
    
    return server;
  } catch (error) {
    loggingService.error('Failed to start server', error);
    process.exit(1);
  }
};

// Start the server only if this file is run directly
if (require.main === module) {
  startServer();
}

module.exports = { startServer };