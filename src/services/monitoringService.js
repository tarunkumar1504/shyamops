const mongoose = require('mongoose');
const { config } = require('../config');
const loggingService = require('./loggingService');

class MonitoringService {
  constructor() {
    this.metrics = {
      requests: {
        total: 0,
        success: 0,
        errors: 0,
        averageResponseTime: 0
      },
      database: {
        connections: 0,
        queries: 0,
        errors: 0
      },
      memory: {
        used: 0,
        free: 0,
        total: 0
      },
      uptime: 0
    };
    
    this.startTime = Date.now();
    this.responseTimes = [];
    
    // Start periodic health checks
    if (config.nodeEnv === 'production') {
      this.startHealthChecks();
    }
  }

  // Record API request metrics
  recordRequest(responseTime, statusCode) {
    this.metrics.requests.total++;
    
    if (statusCode >= 200 && statusCode < 400) {
      this.metrics.requests.success++;
    } else {
      this.metrics.requests.errors++;
    }
    
    // Track response times (keep last 100)
    this.responseTimes.push(responseTime);
    if (this.responseTimes.length > 100) {
      this.responseTimes.shift();
    }
    
    // Calculate average response time
    this.metrics.requests.averageResponseTime = 
      this.responseTimes.reduce((sum, time) => sum + time, 0) / this.responseTimes.length;
  }

  // Record database metrics
  recordDatabaseQuery(success = true) {
    this.metrics.database.queries++;
    if (!success) {
      this.metrics.database.errors++;
    }
  }

  // Get current system metrics
  getSystemMetrics() {
    const memUsage = process.memoryUsage();
    
    this.metrics.memory = {
      used: Math.round(memUsage.heapUsed / 1024 / 1024), // MB
      free: Math.round((memUsage.heapTotal - memUsage.heapUsed) / 1024 / 1024), // MB
      total: Math.round(memUsage.heapTotal / 1024 / 1024) // MB
    };
    
    this.metrics.uptime = Math.round((Date.now() - this.startTime) / 1000); // seconds
    
    return this.metrics;
  }

  // Check database health
  async checkDatabaseHealth() {
    try {
      const dbState = mongoose.connection.readyState;
      const states = {
        0: 'disconnected',
        1: 'connected',
        2: 'connecting',
        3: 'disconnecting'
      };
      
      this.metrics.database.connections = dbState;
      
      return {
        status: dbState === 1 ? 'healthy' : 'unhealthy',
        state: states[dbState],
        host: mongoose.connection.host,
        name: mongoose.connection.name
      };
    } catch (error) {
      loggingService.error('Database health check failed', error);
      return {
        status: 'unhealthy',
        error: error.message
      };
    }
  }

  // Comprehensive health check
  async getHealthStatus() {
    const dbHealth = await this.checkDatabaseHealth();
    const systemMetrics = this.getSystemMetrics();
    
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: systemMetrics.uptime,
      environment: config.nodeEnv,
      version: process.env.npm_package_version || '1.0.0',
      database: dbHealth,
      memory: systemMetrics.memory,
      requests: {
        total: systemMetrics.requests.total,
        successRate: systemMetrics.requests.total > 0 
          ? Math.round((systemMetrics.requests.success / systemMetrics.requests.total) * 100)
          : 100,
        averageResponseTime: Math.round(systemMetrics.requests.averageResponseTime)
      }
    };
    
    // Determine overall health status
    if (dbHealth.status === 'unhealthy' || 
        systemMetrics.memory.used > 500 || // More than 500MB
        (systemMetrics.requests.total > 0 && 
         (systemMetrics.requests.success / systemMetrics.requests.total) < 0.95)) {
      health.status = 'degraded';
    }
    
    return health;
  }

  // Start periodic health monitoring
  startHealthChecks() {
    // Log health status every 5 minutes
    setInterval(async () => {
      try {
        const health = await this.getHealthStatus();
        loggingService.info('Health Check', health);
        
        // Alert on degraded health
        if (health.status === 'degraded') {
          loggingService.warn('System health degraded', health);
        }
      } catch (error) {
        loggingService.error('Health check failed', error);
      }
    }, 5 * 60 * 1000); // 5 minutes
  }

  // Get detailed metrics for admin dashboard
  getDetailedMetrics() {
    return {
      ...this.getSystemMetrics(),
      process: {
        pid: process.pid,
        nodeVersion: process.version,
        platform: process.platform,
        arch: process.arch
      },
      responseTimes: this.responseTimes.slice(-20) // Last 20 response times
    };
  }
}

module.exports = new MonitoringService();