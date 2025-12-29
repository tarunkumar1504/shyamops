const crypto = require('crypto');
const { config } = require('./index');
const loggingService = require('../services/loggingService');

class SecurityConfig {
  constructor() {
    this.setupSecurityPolicies();
  }

  setupSecurityPolicies() {
    // Content Security Policy
    this.csp = {
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        scriptSrc: ["'self'"],
        imgSrc: ["'self'", "data:", "https:"],
        connectSrc: ["'self'", "ws:", "wss:"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
        childSrc: ["'none'"],
        workerSrc: ["'self'"],
        manifestSrc: ["'self'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        upgradeInsecureRequests: config.nodeEnv === 'production' ? [] : null
      }
    };

    // Helmet configuration
    this.helmetConfig = {
      contentSecurityPolicy: this.csp,
      crossOriginEmbedderPolicy: false,
      crossOriginOpenerPolicy: { policy: 'same-origin' },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      dnsPrefetchControl: { allow: false },
      frameguard: { action: 'deny' },
      hidePoweredBy: true,
      hsts: {
        maxAge: 31536000, // 1 year
        includeSubDomains: true,
        preload: true
      },
      ieNoOpen: true,
      noSniff: true,
      originAgentCluster: true,
      permittedCrossDomainPolicies: false,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      xssFilter: true
    };

    // Password policy
    this.passwordPolicy = {
      minLength: 8,
      maxLength: 128,
      requireUppercase: true,
      requireLowercase: true,
      requireNumbers: true,
      requireSymbols: false,
      preventCommonPasswords: true,
      preventUserInfo: true,
      maxAttempts: 5,
      lockoutDuration: 15 * 60 * 1000 // 15 minutes
    };

    // Session configuration
    this.sessionConfig = {
      timeoutMinutes: 30,
      maxConcurrentSessions: 5,
      requireReauth: ['password_change', 'email_change', 'role_change'],
      extendOnActivity: true
    };

    // File upload security
    this.fileUploadConfig = {
      maxFileSize: 10 * 1024 * 1024, // 10MB
      allowedMimeTypes: [
        'image/jpeg',
        'image/png',
        'image/gif',
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'text/plain'
      ],
      scanForMalware: config.nodeEnv === 'production',
      quarantinePath: 'quarantine/',
      virusScanTimeout: 30000 // 30 seconds
    };
  }

  // Generate secure random tokens
  generateSecureToken(length = 32) {
    return crypto.randomBytes(length).toString('hex');
  }

  // Generate CSRF token
  generateCSRFToken() {
    return this.generateSecureToken(16);
  }

  // Validate password against policy
  validatePassword(password, userInfo = {}) {
    const errors = [];
    
    if (password.length < this.passwordPolicy.minLength) {
      errors.push(`Password must be at least ${this.passwordPolicy.minLength} characters`);
    }
    
    if (password.length > this.passwordPolicy.maxLength) {
      errors.push(`Password must be no more than ${this.passwordPolicy.maxLength} characters`);
    }
    
    if (this.passwordPolicy.requireUppercase && !/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }
    
    if (this.passwordPolicy.requireLowercase && !/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }
    
    if (this.passwordPolicy.requireNumbers && !/\d/.test(password)) {
      errors.push('Password must contain at least one number');
    }
    
    if (this.passwordPolicy.requireSymbols && !/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
      errors.push('Password must contain at least one symbol');
    }
    
    // Check against user information
    if (this.passwordPolicy.preventUserInfo && userInfo) {
      const userFields = [
        userInfo.email?.split('@')[0],
        userInfo.firstName,
        userInfo.lastName,
        userInfo.username
      ].filter(Boolean);
      
      for (const field of userFields) {
        if (field && password.toLowerCase().includes(field.toLowerCase())) {
          errors.push('Password cannot contain personal information');
          break;
        }
      }
    }
    
    // Check against common passwords
    if (this.passwordPolicy.preventCommonPasswords) {
      const commonPasswords = [
        'password', '123456', '123456789', 'qwerty', 'abc123',
        'password123', 'admin', 'letmein', 'welcome', 'monkey'
      ];
      
      if (commonPasswords.includes(password.toLowerCase())) {
        errors.push('Password is too common');
      }
    }
    
    return {
      isValid: errors.length === 0,
      errors
    };
  }

  // Validate file upload
  validateFileUpload(file) {
    const errors = [];
    
    if (file.size > this.fileUploadConfig.maxFileSize) {
      errors.push(`File size exceeds maximum allowed size of ${this.fileUploadConfig.maxFileSize / 1024 / 1024}MB`);
    }
    
    if (!this.fileUploadConfig.allowedMimeTypes.includes(file.mimetype)) {
      errors.push(`File type ${file.mimetype} is not allowed`);
    }
    
    // Check file extension matches MIME type
    const extension = file.originalname.split('.').pop()?.toLowerCase();
    const mimeTypeExtensions = {
      'image/jpeg': ['jpg', 'jpeg'],
      'image/png': ['png'],
      'image/gif': ['gif'],
      'application/pdf': ['pdf'],
      'application/msword': ['doc'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
      'text/plain': ['txt']
    };
    
    const expectedExtensions = mimeTypeExtensions[file.mimetype];
    if (expectedExtensions && !expectedExtensions.includes(extension)) {
      errors.push('File extension does not match file type');
    }
    
    return {
      isValid: errors.length === 0,
      errors
    };
  }

  // Generate secure headers
  getSecurityHeaders() {
    return {
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'X-XSS-Protection': '1; mode=block',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'geolocation=(), microphone=(), camera=()',
      'Strict-Transport-Security': config.nodeEnv === 'production' 
        ? 'max-age=31536000; includeSubDomains; preload' 
        : undefined
    };
  }

  // Rate limiting configurations
  getRateLimitConfigs() {
    return {
      // Authentication endpoints
      auth: {
        windowMs: 15 * 60 * 1000, // 15 minutes
        max: 5, // 5 attempts
        skipSuccessfulRequests: true,
        message: 'Too many authentication attempts'
      },
      
      // Password reset
      passwordReset: {
        windowMs: 60 * 60 * 1000, // 1 hour
        max: 3, // 3 attempts
        message: 'Too many password reset attempts'
      },
      
      // File uploads
      upload: {
        windowMs: 60 * 1000, // 1 minute
        max: 10, // 10 uploads
        message: 'Too many file uploads'
      },
      
      // General API
      api: {
        windowMs: 15 * 60 * 1000, // 15 minutes
        max: 1000, // 1000 requests
        message: 'API rate limit exceeded'
      },
      
      // Search endpoints
      search: {
        windowMs: 60 * 1000, // 1 minute
        max: 30, // 30 searches
        message: 'Too many search requests'
      }
    };
  }

  // Security event logging
  logSecurityEvent(event, details = {}) {
    loggingService.warn(`Security Event: ${event}`, {
      event,
      timestamp: new Date().toISOString(),
      ...details
    });
  }

  // Check for suspicious activity patterns
  detectSuspiciousActivity(req) {
    const suspiciousPatterns = [
      // Directory traversal
      /\.\.\//g,
      // XSS attempts
      /<script/gi,
      // SQL injection
      /union.*select/gi,
      // Command injection
      /;.*rm\s/gi,
      /;.*cat\s/gi,
      // NoSQL injection
      /\$where/gi,
      /\$ne/gi
    ];
    
    const requestData = JSON.stringify({
      url: req.originalUrl,
      body: req.body,
      query: req.query,
      params: req.params
    });
    
    const detectedPatterns = suspiciousPatterns.filter(pattern => 
      pattern.test(requestData)
    );
    
    if (detectedPatterns.length > 0) {
      this.logSecurityEvent('Suspicious Request Pattern', {
        ip: req.ip,
        userAgent: req.get('User-Agent'),
        url: req.originalUrl,
        method: req.method,
        patterns: detectedPatterns.map(p => p.toString())
      });
      
      return true;
    }
    
    return false;
  }

  // Generate security report
  generateSecurityReport() {
    return {
      timestamp: new Date().toISOString(),
      environment: config.nodeEnv,
      policies: {
        password: this.passwordPolicy,
        session: this.sessionConfig,
        fileUpload: this.fileUploadConfig
      },
      headers: this.getSecurityHeaders(),
      rateLimits: this.getRateLimitConfigs(),
      csp: this.csp
    };
  }
}

module.exports = new SecurityConfig();