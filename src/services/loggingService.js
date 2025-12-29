const fs = require('fs');
const path = require('path');
const { config } = require('../config');

class LoggingService {
  constructor() {
    this.logDir = path.join(process.cwd(), 'logs');
    this.ensureLogDirectory();
  }

  ensureLogDirectory() {
    if (!fs.existsSync(this.logDir)) {
      fs.mkdirSync(this.logDir, { recursive: true });
    }
  }

  formatLogEntry(level, message, metadata = {}) {
    return JSON.stringify({
      timestamp: new Date().toISOString(),
      level,
      message,
      environment: config.nodeEnv,
      pid: process.pid,
      ...metadata
    }) + '\n';
  }

  writeToFile(filename, entry) {
    const filePath = path.join(this.logDir, filename);
    fs.appendFileSync(filePath, entry);
  }

  info(message, metadata = {}) {
    const entry = this.formatLogEntry('INFO', message, metadata);
    console.log(entry.trim());
    
    if (config.nodeEnv === 'production') {
      this.writeToFile('app.log', entry);
    }
  }

  error(message, error = null, metadata = {}) {
    const errorMetadata = {
      ...metadata,
      ...(error && {
        error: {
          message: error.message,
          stack: error.stack,
          name: error.name
        }
      })
    };
    
    const entry = this.formatLogEntry('ERROR', message, errorMetadata);
    console.error(entry.trim());
    
    if (config.nodeEnv === 'production') {
      this.writeToFile('error.log', entry);
    }
  }

  warn(message, metadata = {}) {
    const entry = this.formatLogEntry('WARN', message, metadata);
    console.warn(entry.trim());
    
    if (config.nodeEnv === 'production') {
      this.writeToFile('app.log', entry);
    }
  }

  debug(message, metadata = {}) {
    if (config.nodeEnv === 'development') {
      const entry = this.formatLogEntry('DEBUG', message, metadata);
      console.debug(entry.trim());
    }
  }

  // Log API requests
  logRequest(req, res, responseTime) {
    const metadata = {
      method: req.method,
      url: req.originalUrl,
      statusCode: res.statusCode,
      responseTime: `${responseTime}ms`,
      userAgent: req.get('User-Agent'),
      ip: req.ip,
      userId: req.user?.id
    };

    if (res.statusCode >= 400) {
      this.error(`API Request Failed: ${req.method} ${req.originalUrl}`, null, metadata);
    } else {
      this.info(`API Request: ${req.method} ${req.originalUrl}`, metadata);
    }
  }

  // Log authentication events
  logAuth(event, userId, metadata = {}) {
    this.info(`Auth Event: ${event}`, {
      userId,
      event,
      ...metadata
    });
  }

  // Log business events
  logBusiness(event, metadata = {}) {
    this.info(`Business Event: ${event}`, {
      event,
      ...metadata
    });
  }

  // Log performance metrics
  logPerformance(operation, duration, metadata = {}) {
    this.info(`Performance: ${operation}`, {
      operation,
      duration: `${duration}ms`,
      ...metadata
    });
  }
}

module.exports = new LoggingService();