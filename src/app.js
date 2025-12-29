const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { config, fullConfig } = require('./config');
const { auditLogger, auditAuth } = require('./middleware');
const { requestMonitoring, errorMonitoring } = require('./middleware/monitoring');
const { securityHeaders, securityLogging, sanitizeInput, rateLimiters } = require('./middleware/validation');
const loggingService = require('./services/loggingService');

const app = express();

// Security middleware
app.use(helmet(fullConfig.security.helmet));
app.use(securityHeaders);

// CORS configuration
app.use(cors(fullConfig.cors));

// Rate limiting - apply different limits to different routes
app.use('/api/auth', rateLimiters.auth);
app.use('/api/uploads', rateLimiters.upload);
app.use('/api/search', rateLimiters.search);
app.use('/api/', rateLimiters.api);

// Body parsing middleware with size limits
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Trust proxy for accurate IP addresses in audit logs
app.set('trust proxy', true);

// Security middleware
app.use(securityLogging);
app.use(sanitizeInput);

// Request monitoring middleware (before routes)
app.use(requestMonitoring);

// Audit logging middleware (before routes)
app.use('/api', auditLogger({
  excludePaths: ['/health', '/metrics'],
  excludeMethods: ['GET'], // Only log state-changing operations by default
  includeRequestBody: false, // Set to true for debugging if needed
  includeResponseBody: false
}));

// Authentication audit logging
app.use('/api/auth', auditAuth());

// Root endpoint
app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'ShyamOps API Server',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv,
    endpoints: {
      health: '/health',
      api: '/api',
      documentation: 'https://github.com/your-repo/shyamops'
    }
  });
});

// Favicon handler
app.get('/favicon.ico', (req, res) => {
  res.status(204).end();
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'ShyamOps API is running',
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv,
  });
});

// API routes
const { authRoutes, requestRoutes, workflowRoutes, approvalRoutes, commentRoutes, auditLogRoutes, uploadRoutes, userRoutes } = require('./routes');
const notificationRoutes = require('./routes/notifications');
const notificationPreferencesRoutes = require('./routes/notificationPreferences');
const analyticsRoutes = require('./routes/analytics');
const healthRoutes = require('./routes/health');

app.use('/api/auth', authRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/workflows', workflowRoutes);
app.use('/api/approvals', approvalRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/notification-preferences', notificationPreferencesRoutes);
app.use('/api/audit-logs', auditLogRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/users', userRoutes);
app.use('/health', healthRoutes);

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    error: 'Route not found',
  });
});

// Global error handler
app.use(errorMonitoring);
app.use((err, req, res, next) => {
  loggingService.error('Global error handler triggered', err, {
    method: req.method,
    url: req.originalUrl,
    ip: req.ip,
    userId: req.user?.id
  });
  
  res.status(err.status || 500).json({
    success: false,
    error: config.nodeEnv === 'production' 
      ? 'Internal server error' 
      : err.message,
    ...(config.nodeEnv !== 'production' && { stack: err.stack }),
  });
});

module.exports = app;