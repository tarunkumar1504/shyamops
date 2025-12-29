const express = require('express');
const { authenticate, authorize, handleValidationErrors } = require('../middleware');
const { body, query, param } = require('express-validator');
const AuditLog = require('../models/AuditLog');
const mongoose = require('mongoose');

const router = express.Router();

// Validation middleware for audit log queries
const validateAuditQuery = [
  query('entityType')
    .optional()
    .isIn(['request', 'user', 'workflow', 'notification', 'comment'])
    .withMessage('Invalid entity type'),
  query('action')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 1, max: 100 })
    .withMessage('Action must be a string between 1 and 100 characters'),
  query('performedBy')
    .optional()
    .isMongoId()
    .withMessage('Performed by must be a valid MongoDB ObjectId'),
  query('entityId')
    .optional()
    .isMongoId()
    .withMessage('Entity ID must be a valid MongoDB ObjectId'),
  query('startDate')
    .optional()
    .isISO8601()
    .withMessage('Start date must be a valid ISO 8601 date'),
  query('endDate')
    .optional()
    .isISO8601()
    .withMessage('End date must be a valid ISO 8601 date'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 1000 })
    .withMessage('Limit must be between 1 and 1000'),
  query('skip')
    .optional()
    .isInt({ min: 0 })
    .withMessage('Skip must be a non-negative integer'),
  query('ipAddress')
    .optional()
    .isIP()
    .withMessage('IP address must be valid'),
  handleValidationErrors
];

const validateEntityParams = [
  param('entityType')
    .isIn(['request', 'user', 'workflow', 'notification', 'comment'])
    .withMessage('Invalid entity type'),
  param('entityId')
    .isMongoId()
    .withMessage('Entity ID must be a valid MongoDB ObjectId'),
  handleValidationErrors
];

const validateRetentionConfig = [
  body('retentionDays')
    .isInt({ min: 1, max: 3650 }) // 1 day to 10 years
    .withMessage('Retention days must be between 1 and 3650 days'),
  handleValidationErrors
];

/**
 * GET /api/audit-logs
 * Search and filter audit logs
 * Access: Admin only
 */
router.get('/', 
  authenticate, 
  authorize('admin'), 
  validateAuditQuery,
  async (req, res) => {
    try {
      const {
        entityType,
        entityId,
        action,
        performedBy,
        startDate,
        endDate,
        limit = 100,
        skip = 0,
        ipAddress
      } = req.query;

      // Build filter object
      const filters = {
        limit: parseInt(limit),
        skip: parseInt(skip)
      };

      if (entityType) filters.entityType = entityType;
      if (entityId) filters.entityId = entityId;
      if (action) filters.action = action;
      if (performedBy) filters.performedBy = performedBy;
      if (ipAddress) filters.ipAddress = ipAddress;
      if (startDate) filters.startDate = new Date(startDate);
      if (endDate) filters.endDate = new Date(endDate);

      // Validate date range
      if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
        return res.status(400).json({
          success: false,
          error: 'Start date cannot be after end date'
        });
      }

      const auditLogs = await AuditLog.searchLogs(filters);
      
      // Get total count for pagination
      const countFilters = { ...filters };
      delete countFilters.limit;
      delete countFilters.skip;
      
      const totalCount = await AuditLog.countDocuments(countFilters);

      res.json({
        success: true,
        data: auditLogs,
        pagination: {
          total: totalCount,
          limit: parseInt(limit),
          skip: parseInt(skip),
          hasMore: (parseInt(skip) + auditLogs.length) < totalCount
        }
      });
    } catch (error) {
      console.error('Error fetching audit logs:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to fetch audit logs'
      });
    }
  }
);

/**
 * GET /api/audit-logs/entity/:entityType/:entityId
 * Get audit logs for a specific entity
 * Access: Admin or entity owner (for own entities)
 */
router.get('/entity/:entityType/:entityId',
  authenticate,
  validateEntityParams,
  async (req, res) => {
    try {
      const { entityType, entityId } = req.params;
      const { startDate, endDate, action, limit = 100 } = req.query;

      // Check permissions
      if (req.user.role !== 'admin') {
        // For non-admins, only allow viewing logs for their own entities
        if (entityType === 'user' && entityId !== req.user.userId) {
          return res.status(403).json({
            success: false,
            error: 'Insufficient permissions to view these audit logs'
          });
        }
        
        // For requests, check if user is the requester or has approval rights
        if (entityType === 'request') {
          const Request = require('../models/Request');
          const request = await Request.findById(entityId);
          
          if (!request) {
            return res.status(404).json({
              success: false,
              error: 'Request not found'
            });
          }
          
          if (!request.canUserView(req.user.userId, req.user.role)) {
            return res.status(403).json({
              success: false,
              error: 'Insufficient permissions to view these audit logs'
            });
          }
        }
      }

      const options = {
        limit: parseInt(limit)
      };

      if (startDate) options.startDate = new Date(startDate);
      if (endDate) options.endDate = new Date(endDate);
      if (action) options.action = action;

      const auditLogs = await AuditLog.findByEntity(entityType, entityId, options);

      res.json({
        success: true,
        data: auditLogs,
        entityType,
        entityId
      });
    } catch (error) {
      console.error('Error fetching entity audit logs:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to fetch entity audit logs'
      });
    }
  }
);

/**
 * GET /api/audit-logs/user/:userId
 * Get audit logs for actions performed by a specific user
 * Access: Admin or the user themselves
 */
router.get('/user/:userId',
  authenticate,
  param('userId').isMongoId().withMessage('User ID must be a valid MongoDB ObjectId'),
  handleValidationErrors,
  async (req, res) => {
    try {
      const { userId } = req.params;
      const { startDate, endDate, entityType, limit = 100 } = req.query;

      // Check permissions
      if (req.user.role !== 'admin' && req.user.userId !== userId) {
        return res.status(403).json({
          success: false,
          error: 'Insufficient permissions to view these audit logs'
        });
      }

      const options = {
        limit: parseInt(limit)
      };

      if (startDate) options.startDate = new Date(startDate);
      if (endDate) options.endDate = new Date(endDate);
      if (entityType) options.entityType = entityType;

      const auditLogs = await AuditLog.findByPerformer(userId, options);

      res.json({
        success: true,
        data: auditLogs,
        performerId: userId
      });
    } catch (error) {
      console.error('Error fetching user audit logs:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to fetch user audit logs'
      });
    }
  }
);

/**
 * GET /api/audit-logs/statistics
 * Get audit log statistics
 * Access: Admin only
 */
router.get('/statistics',
  authenticate,
  authorize('admin'),
  query('startDate').optional().isISO8601().withMessage('Start date must be a valid ISO 8601 date'),
  query('endDate').optional().isISO8601().withMessage('End date must be a valid ISO 8601 date'),
  handleValidationErrors,
  async (req, res) => {
    try {
      const { startDate, endDate } = req.query;
      
      const dateRange = {};
      if (startDate) dateRange.startDate = new Date(startDate);
      if (endDate) dateRange.endDate = new Date(endDate);

      const [
        generalStats,
        entityTypeCounts,
        actionCounts
      ] = await Promise.all([
        AuditLog.getStatistics(dateRange),
        AuditLog.getCountsByEntityType(dateRange),
        AuditLog.getCountsByAction(dateRange)
      ]);

      res.json({
        success: true,
        data: {
          general: generalStats[0] || {
            totalLogs: 0,
            uniqueUserCount: 0,
            entityTypeCount: 0,
            actionCount: 0,
            oldestLog: null,
            newestLog: null
          },
          entityTypeCounts,
          actionCounts,
          dateRange
        }
      });
    } catch (error) {
      console.error('Error fetching audit statistics:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to fetch audit statistics'
      });
    }
  }
);

/**
 * POST /api/audit-logs/retention/configure
 * Configure audit log retention period
 * Access: Admin only
 */
router.post('/retention/configure',
  authenticate,
  authorize('admin'),
  validateRetentionConfig,
  async (req, res) => {
    try {
      const { retentionDays } = req.body;
      
      // Update the TTL index on the AuditLog collection
      const collection = AuditLog.collection;
      
      // Drop existing TTL index if it exists
      try {
        await collection.dropIndex('timestamp_1');
      } catch (error) {
        // Index might not exist, ignore error
      }
      
      // Create new TTL index with the specified retention period
      const expireAfterSeconds = retentionDays * 24 * 60 * 60; // Convert days to seconds
      await collection.createIndex(
        { timestamp: 1 }, 
        { expireAfterSeconds }
      );

      // Store the configuration (you might want to store this in a config collection)
      const config = {
        retentionDays,
        configuredAt: new Date(),
        configuredBy: req.user.userId
      };

      res.json({
        success: true,
        message: `Audit log retention configured to ${retentionDays} days`,
        data: config
      });
    } catch (error) {
      console.error('Error configuring audit log retention:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to configure audit log retention'
      });
    }
  }
);

/**
 * POST /api/audit-logs/retention/cleanup
 * Manually trigger cleanup of old audit logs
 * Access: Admin only
 */
router.post('/retention/cleanup',
  authenticate,
  authorize('admin'),
  body('retentionDays')
    .isInt({ min: 1, max: 3650 })
    .withMessage('Retention days must be between 1 and 3650 days'),
  handleValidationErrors,
  async (req, res) => {
    try {
      const { retentionDays } = req.body;
      
      const result = await AuditLog.cleanupOldLogs(retentionDays);
      
      res.json({
        success: true,
        message: `Cleanup completed. ${result.deletedCount} old audit logs removed.`,
        data: {
          deletedCount: result.deletedCount,
          retentionDays,
          cleanupDate: new Date()
        }
      });
    } catch (error) {
      console.error('Error during audit log cleanup:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to cleanup old audit logs'
      });
    }
  }
);

/**
 * GET /api/audit-logs/retention/status
 * Get current retention configuration status
 * Access: Admin only
 */
router.get('/retention/status',
  authenticate,
  authorize('admin'),
  async (req, res) => {
    try {
      const collection = AuditLog.collection;
      
      // Get index information to find TTL configuration
      const indexes = await collection.indexes();
      const ttlIndex = indexes.find(index => 
        index.key && index.key.timestamp === 1 && index.expireAfterSeconds !== undefined
      );
      
      let retentionConfig = null;
      if (ttlIndex) {
        const retentionDays = Math.floor(ttlIndex.expireAfterSeconds / (24 * 60 * 60));
        retentionConfig = {
          retentionDays,
          expireAfterSeconds: ttlIndex.expireAfterSeconds,
          isActive: true
        };
      }
      
      // Get some basic statistics
      const totalLogs = await AuditLog.countDocuments();
      const oldestLog = await AuditLog.findOne().sort({ timestamp: 1 }).select('timestamp');
      const newestLog = await AuditLog.findOne().sort({ timestamp: -1 }).select('timestamp');
      
      res.json({
        success: true,
        data: {
          retentionConfig,
          statistics: {
            totalLogs,
            oldestLogDate: oldestLog?.timestamp || null,
            newestLogDate: newestLog?.timestamp || null
          }
        }
      });
    } catch (error) {
      console.error('Error fetching retention status:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to fetch retention status'
      });
    }
  }
);

/**
 * GET /api/audit-logs/export
 * Export audit logs as CSV
 * Access: Admin only
 */
router.get('/export',
  authenticate,
  authorize('admin'),
  validateAuditQuery,
  async (req, res) => {
    try {
      const {
        entityType,
        entityId,
        action,
        performedBy,
        startDate,
        endDate,
        limit = 10000 // Higher limit for exports
      } = req.query;

      // Build filter object
      const filters = {
        limit: parseInt(limit)
      };

      if (entityType) filters.entityType = entityType;
      if (entityId) filters.entityId = entityId;
      if (action) filters.action = action;
      if (performedBy) filters.performedBy = performedBy;
      if (startDate) filters.startDate = new Date(startDate);
      if (endDate) filters.endDate = new Date(endDate);

      const auditLogs = await AuditLog.searchLogs(filters);
      
      // Convert to CSV format
      const csvHeaders = [
        'Timestamp',
        'Entity Type',
        'Entity ID',
        'Action',
        'Performed By',
        'Performer Name',
        'IP Address',
        'User Agent',
        'Changes',
        'Metadata'
      ];
      
      const csvRows = auditLogs.map(log => [
        log.timestamp.toISOString(),
        log.entityType,
        log.entityId,
        log.action,
        log.performedBy,
        log.performedBy ? `${log.performedBy.firstName} ${log.performedBy.lastName}` : 'Unknown',
        log.ipAddress || '',
        log.userAgent || '',
        log.changeSummary || '',
        JSON.stringify(log.metadata || {})
      ]);
      
      const csvContent = [csvHeaders, ...csvRows]
        .map(row => row.map(field => `"${String(field).replace(/"/g, '""')}"`).join(','))
        .join('\n');
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${new Date().toISOString().split('T')[0]}.csv"`);
      res.send(csvContent);
    } catch (error) {
      console.error('Error exporting audit logs:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to export audit logs'
      });
    }
  }
);

module.exports = router;