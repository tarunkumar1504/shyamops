const express = require('express');
const monitoringService = require('../services/monitoringService');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Public health check endpoint
router.get('/', async (req, res) => {
  try {
    const health = await monitoringService.getHealthStatus();
    
    const statusCode = health.status === 'healthy' ? 200 : 
                      health.status === 'degraded' ? 200 : 503;
    
    res.status(statusCode).json({
      success: true,
      data: health
    });
  } catch (error) {
    res.status(503).json({
      success: false,
      error: 'Health check failed',
      timestamp: new Date().toISOString()
    });
  }
});

// Detailed metrics endpoint (admin only)
router.get('/metrics', authenticate, authorize(['admin']), async (req, res) => {
  try {
    const metrics = monitoringService.getDetailedMetrics();
    const health = await monitoringService.getHealthStatus();
    
    res.json({
      success: true,
      data: {
        health,
        metrics,
        timestamp: new Date().toISOString()
      }
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to retrieve metrics'
    });
  }
});

// System info endpoint (admin only)
router.get('/system', authenticate, authorize(['admin']), (req, res) => {
  const systemInfo = {
    node: {
      version: process.version,
      platform: process.platform,
      arch: process.arch,
      pid: process.pid,
      uptime: process.uptime()
    },
    memory: process.memoryUsage(),
    environment: process.env.NODE_ENV,
    timestamp: new Date().toISOString()
  };
  
  res.json({
    success: true,
    data: systemInfo
  });
});

module.exports = router;