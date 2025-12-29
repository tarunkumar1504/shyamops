const loggingService = require('../services/loggingService');
const monitoringService = require('../services/monitoringService');

// Request logging and monitoring middleware
const requestMonitoring = (req, res, next) => {
  const startTime = Date.now();
  
  // Log request start
  loggingService.debug(`Request started: ${req.method} ${req.originalUrl}`, {
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userAgent: req.get('User-Agent')
  });
  
  // Override res.end to capture response time and status
  const originalEnd = res.end;
  res.end = function(...args) {
    const responseTime = Date.now() - startTime;
    
    // Record metrics
    monitoringService.recordRequest(responseTime, res.statusCode);
    
    // Log request completion
    loggingService.logRequest(req, res, responseTime);
    
    // Call original end method
    originalEnd.apply(this, args);
  };
  
  next();
};

// Error monitoring middleware
const errorMonitoring = (err, req, res, next) => {
  // Log the error with context
  loggingService.error('Request error occurred', err, {
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userId: req.user?.id,
    body: req.body,
    params: req.params,
    query: req.query
  });
  
  // Record error metrics
  monitoringService.recordRequest(0, 500);
  
  next(err);
};

// Database operation monitoring
const databaseMonitoring = {
  recordQuery: (success = true) => {
    monitoringService.recordDatabaseQuery(success);
  },
  
  wrapQuery: (queryFunction) => {
    return async (...args) => {
      const startTime = Date.now();
      try {
        const result = await queryFunction(...args);
        const duration = Date.now() - startTime;
        
        monitoringService.recordDatabaseQuery(true);
        loggingService.logPerformance('Database Query', duration);
        
        return result;
      } catch (error) {
        const duration = Date.now() - startTime;
        
        monitoringService.recordDatabaseQuery(false);
        loggingService.error('Database query failed', error, {
          duration: `${duration}ms`,
          operation: queryFunction.name
        });
        
        throw error;
      }
    };
  }
};

module.exports = {
  requestMonitoring,
  errorMonitoring,
  databaseMonitoring
};