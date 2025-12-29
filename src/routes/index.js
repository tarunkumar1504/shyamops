const authRoutes = require('./auth');
const requestRoutes = require('./requests');
const workflowRoutes = require('./workflows');
const approvalRoutes = require('./approvals');
const commentRoutes = require('./comments');
const auditLogRoutes = require('./auditLogs');
const uploadRoutes = require('./uploads');
const userRoutes = require('./users');

module.exports = {
  authRoutes,
  requestRoutes,
  workflowRoutes,
  approvalRoutes,
  commentRoutes,
  auditLogRoutes,
  uploadRoutes,
  userRoutes
};