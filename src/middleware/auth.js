const { JWTUtils } = require('../utils/jwt');

/**
 * Authentication middleware - verifies JWT token
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next function
 */
const authenticate = (req, res, next) => {
  try {
    const token = JWTUtils.extractTokenFromHeader(req.headers.authorization);
    
    if (!token) {
      return res.status(401).json({
        success: false,
        error: 'Access token required',
      });
    }

    const payload = JWTUtils.verifyToken(token);
    
    // Normalize the user object to ensure consistent access patterns
    req.user = {
      ...payload,
      id: payload.userId || payload.id, // Support both userId and id
      userId: payload.userId || payload.id // Ensure userId is always available
    };
    
    next();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Authentication failed';
    res.status(401).json({
      success: false,
      error: message,
    });
  }
};

/**
 * Authorization middleware - checks user role
 * @param {...string} roles - Allowed roles
 * @returns {Function} Express middleware function
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: 'Insufficient permissions',
        required: roles,
        current: req.user.role,
      });
    }

    next();
  };
};

/**
 * Optional authentication middleware - doesn't fail if no token
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next function
 */
const optionalAuth = (req, res, next) => {
  try {
    const token = JWTUtils.extractTokenFromHeader(req.headers.authorization);
    
    if (token) {
      const payload = JWTUtils.verifyToken(token);
      req.user = payload;
    }
    
    next();
  } catch (error) {
    // Continue without authentication for optional auth
    next();
  }
};

/**
 * Session timeout middleware - checks if user session is still valid
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @param {Function} next - Express next function
 */
const checkSessionTimeout = (req, res, next) => {
  if (!req.user) {
    next();
    return;
  }

  try {
    const token = JWTUtils.extractTokenFromHeader(req.headers.authorization);
    
    if (!token || JWTUtils.isTokenExpired(token)) {
      return res.status(401).json({
        success: false,
        error: 'Session expired',
        code: 'SESSION_EXPIRED',
      });
    }

    next();
  } catch (error) {
    res.status(401).json({
      success: false,
      error: 'Session validation failed',
    });
  }
};

module.exports = {
  authenticate,
  authorize,
  optionalAuth,
  checkSessionTimeout
};