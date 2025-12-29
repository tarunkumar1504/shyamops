const AuditLog = require('../models/AuditLog');

/**
 * Extract client IP address from request
 * @param {Object} req - Express request object
 * @returns {string} IP address
 */
const getClientIP = (req) => {
  return req.ip || 
         req.connection?.remoteAddress || 
         req.socket?.remoteAddress || 
         req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
         req.headers['x-real-ip'] ||
         'unknown';
};

/**
 * Extract user agent from request
 * @param {Object} req - Express request object
 * @returns {string} User agent string
 */
const getUserAgent = (req) => {
  return req.headers['user-agent'] || 'unknown';
};

/**
 * Determine entity type from request path
 * @param {string} path - Request path
 * @returns {string} Entity type
 */
const getEntityTypeFromPath = (path) => {
  if (path.includes('/requests')) return 'request';
  if (path.includes('/users')) return 'user';
  if (path.includes('/workflows')) return 'workflow';
  if (path.includes('/notifications')) return 'notification';
  if (path.includes('/comments')) return 'comment';
  return 'unknown';
};

/**
 * Determine action from HTTP method and path
 * @param {string} method - HTTP method
 * @param {string} path - Request path
 * @returns {string} Action description
 */
const getActionFromRequest = (method, path) => {
  const entityType = getEntityTypeFromPath(path);
  
  switch (method) {
    case 'POST':
      if (path.includes('/approve')) return 'approve';
      if (path.includes('/reject')) return 'reject';
      if (path.includes('/comments')) return 'add_comment';
      if (path.includes('/login')) return 'login';
      if (path.includes('/logout')) return 'logout';
      return `create_${entityType}`;
    
    case 'PUT':
    case 'PATCH':
      if (path.includes('/role')) return 'change_role';
      if (path.includes('/status')) return 'change_status';
      return `update_${entityType}`;
    
    case 'DELETE':
      return `delete_${entityType}`;
    
    case 'GET':
      return `view_${entityType}`;
    
    default:
      return `${method.toLowerCase()}_${entityType}`;
  }
};

/**
 * Compare objects to find changes
 * @param {Object} oldObj - Original object
 * @param {Object} newObj - Updated object
 * @param {Array} excludeFields - Fields to exclude from comparison
 * @returns {Array} Array of changes
 */
const compareObjects = (oldObj, newObj, excludeFields = ['updatedAt', '__v', '_id']) => {
  const changes = [];
  
  if (!oldObj || !newObj) {
    return changes;
  }
  
  // Convert to plain objects if they're Mongoose documents
  const oldPlain = oldObj.toObject ? oldObj.toObject() : oldObj;
  const newPlain = newObj.toObject ? newObj.toObject() : newObj;
  
  // Get all unique keys from both objects
  const allKeys = new Set([...Object.keys(oldPlain), ...Object.keys(newPlain)]);
  
  for (const key of allKeys) {
    if (excludeFields.includes(key)) continue;
    
    const oldValue = oldPlain[key];
    const newValue = newPlain[key];
    
    // Handle different types of comparisons
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
      changes.push({
        field: key,
        oldValue: oldValue,
        newValue: newValue
      });
    }
  }
  
  return changes;
};

/**
 * Middleware to automatically log audit entries for request actions
 * @param {Object} options - Configuration options
 * @returns {Function} Express middleware function
 */
const auditLogger = (options = {}) => {
  const {
    excludePaths = ['/health', '/metrics'],
    excludeMethods = ['GET'],
    includeRequestBody = false,
    includeResponseBody = false
  } = options;
  
  return async (req, res, next) => {
    // Skip audit logging for excluded paths
    if (excludePaths.some(path => req.path.includes(path))) {
      return next();
    }
    
    // Skip audit logging for excluded methods (unless overridden)
    if (excludeMethods.includes(req.method) && !req.forceAudit) {
      return next();
    }
    
    // Skip if no authenticated user (unless it's a login attempt)
    if (!req.user && !req.path.includes('/login')) {
      return next();
    }
    
    // Store original response methods to capture response data
    const originalSend = res.send;
    const originalJson = res.json;
    let responseData = null;
    
    // Override response methods to capture data
    res.send = function(data) {
      responseData = data;
      return originalSend.call(this, data);
    };
    
    res.json = function(data) {
      responseData = data;
      return originalJson.call(this, data);
    };
    
    // Store request data for audit
    const auditData = {
      method: req.method,
      path: req.path,
      entityType: getEntityTypeFromPath(req.path),
      action: getActionFromRequest(req.method, req.path),
      performedBy: req.user?.userId || req.user?.id,
      ipAddress: getClientIP(req),
      userAgent: getUserAgent(req),
      requestBody: includeRequestBody ? req.body : undefined,
      timestamp: new Date()
    };
    
    // Continue with the request
    res.on('finish', async () => {
      try {
        // Only log successful operations (2xx status codes)
        if (res.statusCode >= 200 && res.statusCode < 300) {
          // Extract entity ID from response or request
          let entityId = null;
          
          // Try to get entity ID from response
          if (responseData) {
            try {
              const parsedResponse = typeof responseData === 'string' 
                ? JSON.parse(responseData) 
                : responseData;
              
              entityId = parsedResponse.data?._id || 
                        parsedResponse.data?.id ||
                        parsedResponse._id ||
                        parsedResponse.id;
            } catch (e) {
              // Ignore parsing errors
            }
          }
          
          // Try to get entity ID from request params
          if (!entityId) {
            entityId = req.params.id || req.params.requestId || req.params.userId;
          }
          
          // Create audit log entry
          if (auditData.performedBy && entityId) {
            const logEntry = {
              entityType: auditData.entityType,
              entityId: entityId,
              action: auditData.action,
              performedBy: auditData.performedBy,
              ipAddress: auditData.ipAddress,
              userAgent: auditData.userAgent,
              metadata: {
                method: auditData.method,
                path: auditData.path,
                statusCode: res.statusCode,
                requestBody: auditData.requestBody,
                responseBody: includeResponseBody ? responseData : undefined
              }
            };
            
            await AuditLog.createEntry(logEntry);
          }
        }
      } catch (error) {
        // Log error but don't disrupt the response
        console.error('Audit logging failed:', error);
      }
    });
    
    next();
  };
};

/**
 * Middleware to log specific entity changes with before/after comparison
 * @param {string} entityType - Type of entity being modified
 * @param {string} action - Action being performed
 * @returns {Function} Express middleware function
 */
const auditEntityChanges = (entityType, action) => {
  return async (req, res, next) => {
    // Skip if no authenticated user
    if (!req.user) {
      return next();
    }
    
    let originalEntity = null;
    
    // For updates, fetch the original entity
    if (['PUT', 'PATCH'].includes(req.method) && req.params.id) {
      try {
        // Dynamically require the appropriate model
        let Model;
        switch (entityType) {
          case 'request':
            Model = require('../models/Request');
            break;
          case 'user':
            Model = require('../models/User');
            break;
          case 'workflow':
            Model = require('../models/Workflow');
            break;
          case 'notification':
            Model = require('../models/Notification');
            break;
          default:
            return next();
        }
        
        originalEntity = await Model.findById(req.params.id);
      } catch (error) {
        console.error('Failed to fetch original entity for audit:', error);
      }
    }
    
    // Store original response methods
    const originalJson = res.json;
    
    // Override response method to capture updated entity
    res.json = function(data) {
      // Create audit log entry after successful update
      if (res.statusCode >= 200 && res.statusCode < 300 && originalEntity) {
        setImmediate(async () => {
          try {
            const updatedEntity = data.data || data;
            const changes = compareObjects(originalEntity, updatedEntity);
            
            if (changes.length > 0) {
              await AuditLog.createEntry({
                entityType,
                entityId: req.params.id,
                action,
                performedBy: req.user.userId || req.user.id,
                changes,
                ipAddress: getClientIP(req),
                userAgent: getUserAgent(req),
                metadata: {
                  method: req.method,
                  path: req.path
                }
              });
            }
          } catch (error) {
            console.error('Failed to create audit log for entity changes:', error);
          }
        });
      }
      
      return originalJson.call(this, data);
    };
    
    next();
  };
};

/**
 * Manual audit logging function for custom actions
 * @param {Object} data - Audit log data
 * @returns {Promise} Promise resolving to audit log entry
 */
const logAuditEntry = async (data) => {
  try {
    return await AuditLog.createEntry(data);
  } catch (error) {
    console.error('Manual audit logging failed:', error);
    return null;
  }
};

/**
 * Middleware to log authentication events
 * @returns {Function} Express middleware function
 */
const auditAuth = () => {
  return async (req, res, next) => {
    const originalJson = res.json;
    
    res.json = function(data) {
      // Log successful authentication
      if (res.statusCode === 200 && req.path.includes('/login') && data.success) {
        setImmediate(async () => {
          try {
            const userId = data.data?.user?.id || data.data?.user?._id;
            if (userId) {
              await AuditLog.createEntry({
                entityType: 'user',
                entityId: userId,
                action: 'login',
                performedBy: userId,
                ipAddress: getClientIP(req),
                userAgent: getUserAgent(req),
                metadata: {
                  loginTime: new Date(),
                  method: 'jwt'
                }
              });
            }
          } catch (error) {
            console.error('Failed to log authentication audit:', error);
          }
        });
      }
      
      return originalJson.call(this, data);
    };
    
    next();
  };
};

module.exports = {
  auditLogger,
  auditEntityChanges,
  logAuditEntry,
  auditAuth,
  getClientIP,
  getUserAgent,
  compareObjects
};