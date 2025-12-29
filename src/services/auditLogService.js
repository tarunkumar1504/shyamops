const AuditLog = require('../models/AuditLog');
const cron = require('node-cron');

class AuditLogService {
  constructor() {
    this.retentionJob = null;
    this.defaultRetentionDays = 365; // 1 year default
  }

  /**
   * Initialize the audit log service
   * Sets up automatic cleanup job
   */
  async initialize() {
    try {
      // Set up daily cleanup job at 2 AM
      this.retentionJob = cron.schedule('0 2 * * *', async () => {
        await this.performAutomaticCleanup();
      }, {
        scheduled: false // Don't start immediately
      });

      console.log('Audit log service initialized');
    } catch (error) {
      console.error('Failed to initialize audit log service:', error);
    }
  }

  /**
   * Start the automatic cleanup job
   */
  startAutomaticCleanup() {
    if (this.retentionJob) {
      this.retentionJob.start();
      console.log('Audit log automatic cleanup started');
    }
  }

  /**
   * Stop the automatic cleanup job
   */
  stopAutomaticCleanup() {
    if (this.retentionJob) {
      this.retentionJob.stop();
      console.log('Audit log automatic cleanup stopped');
    }
  }

  /**
   * Perform automatic cleanup based on current TTL configuration
   */
  async performAutomaticCleanup() {
    try {
      const retentionConfig = await this.getRetentionConfiguration();
      
      if (retentionConfig && retentionConfig.retentionDays) {
        const result = await AuditLog.cleanupOldLogs(retentionConfig.retentionDays);
        
        if (result.deletedCount > 0) {
          console.log(`Automatic audit log cleanup: ${result.deletedCount} logs removed`);
        }
        
        return result;
      }
    } catch (error) {
      console.error('Automatic audit log cleanup failed:', error);
    }
  }

  /**
   * Get current retention configuration from database indexes
   */
  async getRetentionConfiguration() {
    try {
      const collection = AuditLog.collection;
      const indexes = await collection.indexes();
      
      const ttlIndex = indexes.find(index => 
        index.key && index.key.timestamp === 1 && index.expireAfterSeconds !== undefined
      );
      
      if (ttlIndex) {
        return {
          retentionDays: Math.floor(ttlIndex.expireAfterSeconds / (24 * 60 * 60)),
          expireAfterSeconds: ttlIndex.expireAfterSeconds,
          isActive: true
        };
      }
      
      return null;
    } catch (error) {
      console.error('Failed to get retention configuration:', error);
      return null;
    }
  }

  /**
   * Configure audit log retention period
   * @param {number} retentionDays - Number of days to retain logs
   */
  async configureRetention(retentionDays) {
    try {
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

      console.log(`Audit log retention configured to ${retentionDays} days`);
      
      return {
        retentionDays,
        expireAfterSeconds,
        configuredAt: new Date()
      };
    } catch (error) {
      console.error('Failed to configure audit log retention:', error);
      throw error;
    }
  }

  /**
   * Get audit log statistics for monitoring
   */
  async getAuditStatistics(dateRange = {}) {
    try {
      const [
        generalStats,
        entityTypeCounts,
        actionCounts,
        retentionConfig
      ] = await Promise.all([
        AuditLog.getStatistics(dateRange),
        AuditLog.getCountsByEntityType(dateRange),
        AuditLog.getCountsByAction(dateRange),
        this.getRetentionConfiguration()
      ]);

      return {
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
        retentionConfig,
        dateRange
      };
    } catch (error) {
      console.error('Failed to get audit statistics:', error);
      throw error;
    }
  }

  /**
   * Search audit logs with advanced filtering
   * @param {Object} filters - Search filters
   */
  async searchAuditLogs(filters) {
    try {
      return await AuditLog.searchLogs(filters);
    } catch (error) {
      console.error('Failed to search audit logs:', error);
      throw error;
    }
  }

  /**
   * Get audit logs for a specific entity
   * @param {string} entityType - Type of entity
   * @param {string} entityId - ID of entity
   * @param {Object} options - Query options
   */
  async getEntityAuditLogs(entityType, entityId, options = {}) {
    try {
      return await AuditLog.findByEntity(entityType, entityId, options);
    } catch (error) {
      console.error('Failed to get entity audit logs:', error);
      throw error;
    }
  }

  /**
   * Get audit logs for actions performed by a user
   * @param {string} userId - User ID
   * @param {Object} options - Query options
   */
  async getUserAuditLogs(userId, options = {}) {
    try {
      return await AuditLog.findByPerformer(userId, options);
    } catch (error) {
      console.error('Failed to get user audit logs:', error);
      throw error;
    }
  }

  /**
   * Create an audit log entry
   * @param {Object} auditData - Audit log data
   */
  async createAuditEntry(auditData) {
    try {
      return await AuditLog.createEntry(auditData);
    } catch (error) {
      console.error('Failed to create audit entry:', error);
      // Don't throw error to prevent disrupting main operations
      return null;
    }
  }

  /**
   * Export audit logs to CSV format
   * @param {Object} filters - Export filters
   */
  async exportAuditLogs(filters = {}) {
    try {
      const auditLogs = await AuditLog.searchLogs({
        ...filters,
        limit: filters.limit || 10000 // Default export limit
      });
      
      // Convert to CSV format
      const csvHeaders = [
        'Timestamp',
        'Entity Type',
        'Entity ID',
        'Action',
        'Performed By ID',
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
        log.performedBy._id || log.performedBy,
        log.performedBy.firstName && log.performedBy.lastName 
          ? `${log.performedBy.firstName} ${log.performedBy.lastName}` 
          : 'Unknown',
        log.ipAddress || '',
        log.userAgent || '',
        log.changeSummary || '',
        JSON.stringify(log.metadata || {})
      ]);
      
      const csvContent = [csvHeaders, ...csvRows]
        .map(row => row.map(field => `"${String(field).replace(/"/g, '""')}"`).join(','))
        .join('\n');
      
      return csvContent;
    } catch (error) {
      console.error('Failed to export audit logs:', error);
      throw error;
    }
  }

  /**
   * Validate audit log integrity
   * Checks for any inconsistencies or missing logs
   */
  async validateAuditIntegrity(options = {}) {
    try {
      const {
        startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
        endDate = new Date()
      } = options;

      // Check for gaps in audit logs
      const logs = await AuditLog.find({
        timestamp: { $gte: startDate, $lte: endDate }
      }).sort({ timestamp: 1 }).select('timestamp entityType action');

      const issues = [];
      
      // Check for suspicious patterns
      const actionCounts = {};
      const entityTypeCounts = {};
      
      logs.forEach(log => {
        actionCounts[log.action] = (actionCounts[log.action] || 0) + 1;
        entityTypeCounts[log.entityType] = (entityTypeCounts[log.entityType] || 0) + 1;
      });

      // Look for unusual patterns (this is a basic implementation)
      const totalLogs = logs.length;
      
      Object.entries(actionCounts).forEach(([action, count]) => {
        const percentage = (count / totalLogs) * 100;
        if (percentage > 80) { // More than 80% of logs are the same action
          issues.push({
            type: 'suspicious_action_frequency',
            action,
            count,
            percentage: percentage.toFixed(2)
          });
        }
      });

      return {
        totalLogs,
        dateRange: { startDate, endDate },
        actionCounts,
        entityTypeCounts,
        issues,
        isValid: issues.length === 0
      };
    } catch (error) {
      console.error('Failed to validate audit integrity:', error);
      throw error;
    }
  }

  /**
   * Get audit log health metrics
   */
  async getHealthMetrics() {
    try {
      const now = new Date();
      const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      const [
        totalLogs,
        logsLast24h,
        logsLastWeek,
        retentionConfig
      ] = await Promise.all([
        AuditLog.countDocuments(),
        AuditLog.countDocuments({ timestamp: { $gte: oneDayAgo } }),
        AuditLog.countDocuments({ timestamp: { $gte: oneWeekAgo } }),
        this.getRetentionConfiguration()
      ]);

      return {
        totalLogs,
        logsLast24h,
        logsLastWeek,
        averageLogsPerDay: Math.round(logsLastWeek / 7),
        retentionConfig,
        healthStatus: logsLast24h > 0 ? 'healthy' : 'warning',
        lastCheck: now
      };
    } catch (error) {
      console.error('Failed to get audit log health metrics:', error);
      throw error;
    }
  }
}

// Create singleton instance
const auditLogService = new AuditLogService();

module.exports = auditLogService;