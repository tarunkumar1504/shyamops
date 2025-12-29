const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const { config, environmentConfig } = require('../src/config');
const loggingService = require('../src/services/loggingService');
const monitoringService = require('../src/services/monitoringService');
const fs = require('fs');
const path = require('path');

class StartupValidator {
  constructor() {
    this.checks = [];
    this.results = {
      passed: 0,
      failed: 0,
      warnings: 0,
      details: []
    };
  }

  addCheck(name, checkFunction, critical = true) {
    this.checks.push({ name, checkFunction, critical });
  }

  async runCheck(check) {
    try {
      loggingService.info(`Running check: ${check.name}`);
      const result = await check.checkFunction();
      
      if (result.success) {
        this.results.passed++;
        this.results.details.push({
          name: check.name,
          status: 'PASS',
          message: result.message,
          critical: check.critical
        });
        loggingService.info(`✓ ${check.name}: ${result.message}`);
      } else {
        if (check.critical) {
          this.results.failed++;
          this.results.details.push({
            name: check.name,
            status: 'FAIL',
            message: result.message,
            error: result.error,
            critical: check.critical
          });
          loggingService.error(`✗ ${check.name}: ${result.message}`, result.error);
        } else {
          this.results.warnings++;
          this.results.details.push({
            name: check.name,
            status: 'WARN',
            message: result.message,
            critical: check.critical
          });
          loggingService.warn(`⚠ ${check.name}: ${result.message}`);
        }
      }
    } catch (error) {
      this.results.failed++;
      this.results.details.push({
        name: check.name,
        status: 'ERROR',
        message: 'Check execution failed',
        error: error.message,
        critical: check.critical
      });
      loggingService.error(`✗ ${check.name}: Check execution failed`, error);
    }
  }

  async runAllChecks() {
    loggingService.info('Starting system validation checks...');
    
    for (const check of this.checks) {
      await this.runCheck(check);
    }
    
    return this.results;
  }

  setupChecks() {
    // Environment Configuration Check
    this.addCheck('Environment Configuration', async () => {
      try {
        const config = environmentConfig.getAllConfig();
        return {
          success: true,
          message: `Configuration loaded successfully for ${config.server.nodeEnv} environment`
        };
      } catch (error) {
        return {
          success: false,
          message: 'Failed to load environment configuration',
          error: error.message
        };
      }
    });

    // Database Connection Check
    this.addCheck('Database Connection', async () => {
      try {
        await connectDatabase();
        await disconnectDatabase();
        return {
          success: true,
          message: 'Database connection successful'
        };
      } catch (error) {
        return {
          success: false,
          message: 'Database connection failed',
          error: error.message
        };
      }
    }, config.nodeEnv === 'production'); // Only critical in production

    // Required Directories Check
    this.addCheck('Required Directories', async () => {
      const requiredDirs = [
        config.uploadPath,
        'logs',
        'temp'
      ];
      
      const missing = [];
      
      for (const dir of requiredDirs) {
        if (!fs.existsSync(dir)) {
          try {
            fs.mkdirSync(dir, { recursive: true });
          } catch (error) {
            missing.push(dir);
          }
        }
      }
      
      if (missing.length > 0) {
        return {
          success: false,
          message: `Failed to create directories: ${missing.join(', ')}`
        };
      }
      
      return {
        success: true,
        message: 'All required directories exist or were created'
      };
    });

    // JWT Secret Validation
    this.addCheck('JWT Secret Security', async () => {
      const jwtSecret = config.jwtSecret;
      
      if (jwtSecret === 'your-super-secret-jwt-key-change-this-in-production') {
        return {
          success: false,
          message: 'JWT secret is using default value - security risk!'
        };
      }
      
      if (jwtSecret.length < 32) {
        return {
          success: false,
          message: 'JWT secret is too short (minimum 32 characters recommended)'
        };
      }
      
      return {
        success: true,
        message: 'JWT secret meets security requirements'
      };
    });

    // File Permissions Check
    this.addCheck('File Permissions', async () => {
      const testFile = path.join(config.uploadPath, 'test-write.tmp');
      
      try {
        fs.writeFileSync(testFile, 'test');
        fs.unlinkSync(testFile);
        return {
          success: true,
          message: 'File system permissions are correct'
        };
      } catch (error) {
        return {
          success: false,
          message: 'File system permission error',
          error: error.message
        };
      }
    });

    // Memory Check
    this.addCheck('Memory Usage', async () => {
      const memUsage = process.memoryUsage();
      const heapUsedMB = Math.round(memUsage.heapUsed / 1024 / 1024);
      
      if (heapUsedMB > 100) {
        return {
          success: false,
          message: `High memory usage at startup: ${heapUsedMB}MB`,
          critical: false
        };
      }
      
      return {
        success: true,
        message: `Memory usage normal: ${heapUsedMB}MB`
      };
    }, false);

    // Port Availability Check
    this.addCheck('Port Availability', async () => {
      const net = require('net');
      
      return new Promise((resolve) => {
        const server = net.createServer();
        
        server.listen(config.port, () => {
          server.close(() => {
            resolve({
              success: true,
              message: `Port ${config.port} is available`
            });
          });
        });
        
        server.on('error', (error) => {
          resolve({
            success: false,
            message: `Port ${config.port} is not available`,
            error: error.message
          });
        });
      });
    });

    // Client Build Check (if exists)
    this.addCheck('Client Build', async () => {
      const clientBuildPath = path.join(process.cwd(), 'client', 'build');
      
      if (fs.existsSync(clientBuildPath)) {
        const indexPath = path.join(clientBuildPath, 'index.html');
        if (fs.existsSync(indexPath)) {
          return {
            success: true,
            message: 'Client build files found'
          };
        }
      }
      
      return {
        success: false,
        message: 'Client build files not found - run npm run build in client directory',
        critical: false
      };
    }, false);

    // Environment Variables Check
    this.addCheck('Environment Variables', async () => {
      const warnings = [];
      
      if (!process.env.SMTP_HOST) {
        warnings.push('SMTP_HOST not configured - email notifications disabled');
      }
      
      if (!process.env.SMTP_USER) {
        warnings.push('SMTP_USER not configured - email notifications disabled');
      }
      
      if (warnings.length > 0) {
        return {
          success: false,
          message: warnings.join('; '),
          critical: false
        };
      }
      
      return {
        success: true,
        message: 'All optional environment variables configured'
      };
    }, false);
  }

  generateReport() {
    const report = {
      timestamp: new Date().toISOString(),
      environment: config.nodeEnv,
      summary: {
        total: this.checks.length,
        passed: this.results.passed,
        failed: this.results.failed,
        warnings: this.results.warnings
      },
      status: this.results.failed === 0 ? 'READY' : 'FAILED',
      details: this.results.details
    };
    
    return report;
  }
}

async function validateStartup() {
  const validator = new StartupValidator();
  validator.setupChecks();
  
  const results = await validator.runAllChecks();
  const report = validator.generateReport();
  
  // Write report to file
  const reportPath = path.join(process.cwd(), 'logs', 'startup-validation.json');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  
  // Log summary
  loggingService.info('Startup validation completed', {
    status: report.status,
    passed: report.summary.passed,
    failed: report.summary.failed,
    warnings: report.summary.warnings
  });
  
  if (report.status === 'FAILED') {
    loggingService.error('System validation failed - check startup-validation.json for details');
    process.exit(1);
  } else if (report.summary.warnings > 0) {
    loggingService.warn(`System ready with ${report.summary.warnings} warnings`);
  } else {
    loggingService.info('System validation passed - ready to start');
  }
  
  return report;
}

// Run validation if called directly
if (require.main === module) {
  validateStartup().catch((error) => {
    console.error('Startup validation failed:', error);
    process.exit(1);
  });
}

module.exports = { validateStartup, StartupValidator };