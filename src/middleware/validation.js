const { body, param, query, validationResult } = require('express-validator');
const rateLimit = require('express-rate-limit');
const slowDown = require('express-slow-down');
const loggingService = require('../services/loggingService');

// Enhanced validation error handler
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  
  if (!errors.isEmpty()) {
    const errorDetails = errors.array().map(error => ({
      field: error.path,
      message: error.msg,
      value: error.value
    }));
    
    loggingService.warn('Validation failed', {
      url: req.originalUrl,
      method: req.method,
      errors: errorDetails,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    });
    
    return res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: errorDetails
    });
  }
  
  next();
};

// Sanitization helpers
const sanitizeString = (value) => {
  if (typeof value !== 'string') return value;
  
  // Remove potential XSS patterns
  return value
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .trim();
};

const sanitizeObject = (obj) => {
  if (typeof obj !== 'object' || obj === null) return obj;
  
  const sanitized = {};
  for (const [key, value] of Object.entries(obj)) {
    if (typeof value === 'string') {
      sanitized[key] = sanitizeString(value);
    } else if (typeof value === 'object') {
      sanitized[key] = sanitizeObject(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
};

// Input sanitization middleware
const sanitizeInput = (req, res, next) => {
  if (req.body) {
    req.body = sanitizeObject(req.body);
  }
  
  if (req.query) {
    req.query = sanitizeObject(req.query);
  }
  
  if (req.params) {
    req.params = sanitizeObject(req.params);
  }
  
  next();
};

// Common validation rules
const commonValidations = {
  // User validations
  email: () => body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Valid email is required'),
    
  password: () => body('password')
    .isLength({ min: 8, max: 128 })
    .withMessage('Password must be 8-128 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
    .withMessage('Password must contain at least one lowercase, uppercase, and number'),
    
  name: (field = 'name') => body(field)
    .isLength({ min: 1, max: 100 })
    .withMessage(`${field} must be 1-100 characters`)
    .matches(/^[a-zA-Z\s\-'\.]+$/)
    .withMessage(`${field} contains invalid characters`),
    
  // Request validations
  requestTitle: () => body('title')
    .isLength({ min: 1, max: 200 })
    .withMessage('Title must be 1-200 characters'),
    
  requestDescription: () => body('description')
    .isLength({ min: 1, max: 5000 })
    .withMessage('Description must be 1-5000 characters'),
    
  requestType: () => body('type')
    .isIn(['leave', 'it_access', 'reimbursement', 'asset_allocation', 'other'])
    .withMessage('Invalid request type'),
    
  priority: () => body('priority')
    .optional()
    .isIn(['low', 'medium', 'high', 'urgent'])
    .withMessage('Invalid priority level'),
    
  // ID validations
  mongoId: (field = 'id') => param(field)
    .isMongoId()
    .withMessage(`Invalid ${field} format`),
    
  // Pagination validations
  page: () => query('page')
    .optional()
    .isInt({ min: 1, max: 1000 })
    .withMessage('Page must be between 1 and 1000'),
    
  limit: () => query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100'),
    
  // Date validations
  dateRange: () => [
    query('startDate')
      .optional()
      .isISO8601()
      .withMessage('Invalid start date format'),
    query('endDate')
      .optional()
      .isISO8601()
      .withMessage('Invalid end date format')
  ],
  
  // Workflow validations
  workflowName: () => body('name')
    .isLength({ min: 1, max: 200 })
    .withMessage('Workflow name must be 1-200 characters'),
    
  workflowDescription: () => body('description')
    .optional()
    .isLength({ max: 1000 })
    .withMessage('Description must be less than 1000 characters'),
    
  requestType: () => body('requestType')
    .isIn(['leave', 'it_access', 'reimbursement', 'asset_allocation', 'other'])
    .withMessage('Invalid request type'),
    
  workflowSteps: () => body('steps')
    .isArray({ min: 1 })
    .withMessage('At least one workflow step is required'),
    
  // Comment validations
  commentText: () => body('text')
    .isLength({ min: 1, max: 2000 })
    .withMessage('Comment must be 1-2000 characters'),
    
  // File validations
  fileUpload: () => body('filename')
    .optional()
    .isLength({ min: 1, max: 255 })
    .withMessage('Filename must be 1-255 characters')
    .matches(/^[a-zA-Z0-9\-_\.\s]+$/)
    .withMessage('Filename contains invalid characters')
};

// Rate limiting configurations
const createRateLimit = (windowMs, max, message, skipSuccessfulRequests = false) => {
  return rateLimit({
    windowMs,
    max,
    message: {
      success: false,
      error: message
    },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    // Configure key generator to handle trust proxy properly
    keyGenerator: (req) => {
      // Use forwarded IP if available, otherwise use connection IP
      return req.ip || req.connection.remoteAddress || 'unknown';
    },
    // Skip rate limiting for health checks
    skip: (req) => {
      return req.path === '/health' || req.path === '/api/health';
    },
    handler: (req, res) => {
      loggingService.warn('Rate limit exceeded', {
        ip: req.ip,
        url: req.originalUrl,
        method: req.method,
        userAgent: req.get('User-Agent')
      });
      
      res.status(429).json({
        success: false,
        error: message,
        retryAfter: Math.round(windowMs / 1000)
      });
    }
  });
};

// Specific rate limiters
const rateLimiters = {
  // Authentication endpoints - stricter limits
  auth: createRateLimit(
    15 * 60 * 1000, // 15 minutes
    5, // 5 attempts
    'Too many authentication attempts, please try again later',
    true
  ),
  
  // Password reset - very strict
  passwordReset: createRateLimit(
    60 * 60 * 1000, // 1 hour
    3, // 3 attempts
    'Too many password reset attempts, please try again later'
  ),
  
  // File uploads - moderate limits
  upload: createRateLimit(
    60 * 1000, // 1 minute
    10, // 10 uploads
    'Too many file uploads, please try again later'
  ),
  
  // API calls - generous limits
  api: createRateLimit(
    15 * 60 * 1000, // 15 minutes
    1000, // 1000 requests
    'API rate limit exceeded, please try again later'
  ),
  
  // Search endpoints - moderate limits
  search: createRateLimit(
    60 * 1000, // 1 minute
    30, // 30 searches
    'Too many search requests, please try again later'
  )
};

// Slow down middleware for progressive delays
const createSlowDown = (windowMs, delayAfter, delayMs, maxDelayMs) => {
  return slowDown({
    windowMs,
    delayAfter,
    delayMs,
    maxDelayMs,
    skipFailedRequests: false,
    skipSuccessfulRequests: false
  });
};

const slowDownMiddleware = {
  auth: createSlowDown(
    15 * 60 * 1000, // 15 minutes
    2, // Start slowing down after 2 requests
    500, // Delay by 500ms
    10000 // Max delay of 10 seconds
  )
};

// Request size limits
const requestSizeLimits = {
  json: { limit: '1mb' },
  urlencoded: { limit: '1mb', extended: true },
  raw: { limit: '10mb' }, // For file uploads
  text: { limit: '100kb' }
};

// Security headers middleware
const securityHeaders = (req, res, next) => {
  // Prevent clickjacking
  res.setHeader('X-Frame-Options', 'DENY');
  
  // Prevent MIME type sniffing
  res.setHeader('X-Content-Type-Options', 'nosniff');
  
  // Enable XSS protection
  res.setHeader('X-XSS-Protection', '1; mode=block');
  
  // Referrer policy
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  
  // Permissions policy
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  
  next();
};

// Request logging for security monitoring
const securityLogging = (req, res, next) => {
  // Log suspicious patterns
  const suspiciousPatterns = [
    /\.\.\//g, // Directory traversal
    /<script/gi, // XSS attempts
    /union.*select/gi, // SQL injection
    /javascript:/gi, // JavaScript injection
    /eval\(/gi, // Code injection
    /exec\(/gi // Command injection
  ];
  
  const requestData = JSON.stringify({
    body: req.body,
    query: req.query,
    params: req.params
  });
  
  const suspiciousActivity = suspiciousPatterns.some(pattern => 
    pattern.test(requestData) || pattern.test(req.originalUrl)
  );
  
  if (suspiciousActivity) {
    loggingService.warn('Suspicious request detected', {
      ip: req.ip,
      url: req.originalUrl,
      method: req.method,
      userAgent: req.get('User-Agent'),
      body: req.body,
      query: req.query,
      params: req.params
    });
  }
  
  next();
};

// Validation middleware functions
const validateWorkflow = [
  commonValidations.workflowName(),
  commonValidations.workflowDescription(),
  commonValidations.requestType(),
  commonValidations.workflowSteps(),
  handleValidationErrors
];

const validateWorkflowUpdate = [
  commonValidations.workflowName(),
  commonValidations.workflowDescription(),
  commonValidations.requestType(),
  handleValidationErrors
];

const validateRequest = [
  commonValidations.requestTitle(),
  commonValidations.requestDescription(),
  commonValidations.requestType(),
  commonValidations.priority(),
  handleValidationErrors
];

const validateComment = [
  commonValidations.commentText(),
  handleValidationErrors
];

const validateAnalyticsQuery = [
  commonValidations.dateRange(),
  query('department').optional().isString().withMessage('Department must be a string'),
  query('requestType').optional().isString().withMessage('Request type must be a string'),
  query('period').optional().isIn(['daily', 'weekly', 'monthly']).withMessage('Period must be daily, weekly, or monthly'),
  handleValidationErrors
];

module.exports = {
  handleValidationErrors,
  sanitizeInput,
  commonValidations,
  rateLimiters,
  slowDownMiddleware,
  requestSizeLimits,
  securityHeaders,
  securityLogging,
  sanitizeString,
  sanitizeObject,
  validateWorkflow,
  validateWorkflowUpdate,
  validateRequest,
  validateComment,
  validateAnalyticsQuery
};