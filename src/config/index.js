const environmentConfig = require('./environment');

// Export the comprehensive configuration
const config = environmentConfig.getAllConfig();

// Backward compatibility - flatten some commonly used configs
const flatConfig = {
  ...config.server,
  mongodbUri: config.database.uri,
  mongodbTestUri: config.database.testUri,
  jwtSecret: config.jwt.secret,
  jwtExpiresIn: config.jwt.expiresIn,
  jwtRefreshExpiresIn: config.jwt.refreshExpiresIn,
  sessionTimeoutMinutes: config.security.session.timeoutMinutes,
  maxFileSize: config.upload.maxFileSize,
  uploadPath: config.upload.uploadPath,
  rateLimitWindowMs: config.rateLimit.windowMs,
  rateLimitMaxRequests: config.rateLimit.max,
  smtp: config.email.smtp
};

module.exports = { 
  config: flatConfig,
  fullConfig: config,
  environmentConfig
};