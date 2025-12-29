const path = require('path');
const fs = require('fs');

class EnvironmentConfig {
  constructor() {
    this.loadEnvironmentFiles();
    this.validateRequiredVariables();
  }

  loadEnvironmentFiles() {
    const envFiles = [
      '.env.local',
      `.env.${process.env.NODE_ENV}`,
      '.env'
    ];

    envFiles.forEach(file => {
      const filePath = path.join(process.cwd(), file);
      if (fs.existsSync(filePath)) {
        require('dotenv').config({ path: filePath });
      }
    });
  }

  validateRequiredVariables() {
    const required = [
      'JWT_SECRET',
      'MONGODB_URI'
    ];

    const missing = required.filter(key => !process.env[key]);
    
    if (missing.length > 0) {
      throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
    }

    // Validate JWT secret strength in production
    if (process.env.NODE_ENV === 'production' && 
        process.env.JWT_SECRET.length < 32) {
      throw new Error('JWT_SECRET must be at least 32 characters in production');
    }
  }

  get(key, defaultValue = null) {
    return process.env[key] || defaultValue;
  }

  getInt(key, defaultValue = 0) {
    const value = process.env[key];
    return value ? parseInt(value, 10) : defaultValue;
  }

  getBool(key, defaultValue = false) {
    const value = process.env[key];
    if (!value) return defaultValue;
    return value.toLowerCase() === 'true' || value === '1';
  }

  getArray(key, separator = ',', defaultValue = []) {
    const value = process.env[key];
    return value ? value.split(separator).map(item => item.trim()) : defaultValue;
  }

  // Get database configuration
  getDatabaseConfig() {
    return {
      uri: this.get('MONGODB_URI'),
      testUri: this.get('MONGODB_TEST_URI'),
      options: {
        maxPoolSize: this.getInt('DB_MAX_POOL_SIZE', 10),
        serverSelectionTimeoutMS: this.getInt('DB_SERVER_SELECTION_TIMEOUT', 5000),
        socketTimeoutMS: this.getInt('DB_SOCKET_TIMEOUT', 45000),
        bufferMaxEntries: 0,
        bufferCommands: false
      }
    };
  }

  // Get JWT configuration
  getJWTConfig() {
    return {
      secret: this.get('JWT_SECRET'),
      expiresIn: this.get('JWT_EXPIRES_IN', '24h'),
      refreshExpiresIn: this.get('JWT_REFRESH_EXPIRES_IN', '7d'),
      issuer: this.get('JWT_ISSUER', 'shyamops'),
      audience: this.get('JWT_AUDIENCE', 'shyamops-users')
    };
  }

  // Get CORS configuration
  getCORSConfig() {
    const allowedOrigins = this.getArray('CORS_ALLOWED_ORIGINS', ',', [
      'http://localhost:3000',
      'http://localhost:5173'
    ]);

    return {
      origin: process.env.NODE_ENV === 'production' 
        ? allowedOrigins
        : true,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
    };
  }

  // Get rate limiting configuration
  getRateLimitConfig() {
    return {
      windowMs: this.getInt('RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000), // 15 minutes
      max: this.getInt('RATE_LIMIT_MAX_REQUESTS', 100),
      message: {
        success: false,
        error: 'Too many requests from this IP, please try again later.'
      },
      standardHeaders: true,
      legacyHeaders: false,
      skip: (req) => {
        // Skip rate limiting for health checks
        return req.path === '/health' || req.path.startsWith('/health/');
      }
    };
  }

  // Get file upload configuration
  getUploadConfig() {
    return {
      maxFileSize: this.getInt('MAX_FILE_SIZE', 10 * 1024 * 1024), // 10MB
      allowedMimeTypes: this.getArray('ALLOWED_MIME_TYPES', ',', [
        'image/jpeg',
        'image/png',
        'image/gif',
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'text/plain'
      ]),
      uploadPath: this.get('UPLOAD_PATH', 'uploads/'),
      tempPath: this.get('TEMP_UPLOAD_PATH', 'temp/')
    };
  }

  // Get email configuration
  getEmailConfig() {
    return {
      smtp: {
        host: this.get('SMTP_HOST'),
        port: this.getInt('SMTP_PORT', 587),
        secure: this.getBool('SMTP_SECURE', false),
        auth: {
          user: this.get('SMTP_USER'),
          pass: this.get('SMTP_PASS')
        }
      },
      from: this.get('EMAIL_FROM', 'noreply@shyamops.com'),
      templates: {
        path: this.get('EMAIL_TEMPLATES_PATH', 'templates/email/')
      }
    };
  }

  // Get logging configuration
  getLoggingConfig() {
    return {
      level: this.get('LOG_LEVEL', 'info'),
      file: this.getBool('LOG_TO_FILE', process.env.NODE_ENV === 'production'),
      console: this.getBool('LOG_TO_CONSOLE', true),
      path: this.get('LOG_PATH', 'logs/'),
      maxFiles: this.getInt('LOG_MAX_FILES', 5),
      maxSize: this.get('LOG_MAX_SIZE', '10m')
    };
  }

  // Get security configuration
  getSecurityConfig() {
    return {
      helmet: {
        contentSecurityPolicy: {
          directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            scriptSrc: ["'self'"],
            imgSrc: ["'self'", "data:", "https:"],
            connectSrc: ["'self'"],
            fontSrc: ["'self'"],
            objectSrc: ["'none'"],
            mediaSrc: ["'self'"],
            frameSrc: ["'none'"]
          }
        },
        crossOriginEmbedderPolicy: false
      },
      session: {
        timeoutMinutes: this.getInt('SESSION_TIMEOUT_MINUTES', 30),
        maxConcurrentSessions: this.getInt('MAX_CONCURRENT_SESSIONS', 5)
      },
      password: {
        minLength: this.getInt('PASSWORD_MIN_LENGTH', 8),
        requireUppercase: this.getBool('PASSWORD_REQUIRE_UPPERCASE', true),
        requireLowercase: this.getBool('PASSWORD_REQUIRE_LOWERCASE', true),
        requireNumbers: this.getBool('PASSWORD_REQUIRE_NUMBERS', true),
        requireSymbols: this.getBool('PASSWORD_REQUIRE_SYMBOLS', false)
      }
    };
  }

  // Get all configuration
  getAllConfig() {
    return {
      server: {
        port: this.getInt('PORT', 5000),
        nodeEnv: this.get('NODE_ENV', 'development'),
        trustProxy: this.getBool('TRUST_PROXY', true)
      },
      database: this.getDatabaseConfig(),
      jwt: this.getJWTConfig(),
      cors: this.getCORSConfig(),
      rateLimit: this.getRateLimitConfig(),
      upload: this.getUploadConfig(),
      email: this.getEmailConfig(),
      logging: this.getLoggingConfig(),
      security: this.getSecurityConfig()
    };
  }
}

module.exports = new EnvironmentConfig();