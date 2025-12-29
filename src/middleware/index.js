const { authenticate, authorize, optionalAuth, checkSessionTimeout } = require('./auth');
const { handleValidationErrors, validate } = require('./validation');
const { auditLogger, auditEntityChanges, logAuditEntry, auditAuth } = require('./auditLog');

module.exports = {
  authenticate,
  authorize,
  optionalAuth,
  checkSessionTimeout,
  handleValidationErrors,
  validate,
  auditLogger,
  auditEntityChanges,
  logAuditEntry,
  auditAuth
};