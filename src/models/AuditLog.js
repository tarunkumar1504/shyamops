const mongoose = require('mongoose');

// Main AuditLog schema
const auditLogSchema = new mongoose.Schema({
  entityType: {
    type: String,
    required: [true, 'Entity type is required'],
    enum: {
      values: ['request', 'user', 'workflow', 'notification', 'comment'],
      message: 'Entity type must be one of: request, user, workflow, notification, comment'
    },
    index: true
  },
  entityId: {
    type: mongoose.Schema.Types.ObjectId,
    required: [true, 'Entity ID is required'],
    index: true
  },
  action: {
    type: String,
    required: [true, 'Action is required'],
    trim: true,
    maxlength: [100, 'Action cannot exceed 100 characters'],
    index: true
  },
  performedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Performer is required'],
    index: true
  },
  timestamp: {
    type: Date,
    default: Date.now,
    required: true,
    index: true,
    immutable: true // Prevent modification after creation
  },
  changes: [{
    field: {
      type: String,
      required: true,
      trim: true
    },
    oldValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    },
    newValue: {
      type: mongoose.Schema.Types.Mixed,
      default: null
    }
  }],
  ipAddress: {
    type: String,
    trim: true,
    validate: {
      validator: function(value) {
        if (!value) return true; // Allow null/undefined
        // Basic IP validation (IPv4 and IPv6)
        const ipv4Regex = /^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/;
        const ipv6Regex = /^(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^::1$|^::$/;
        return ipv4Regex.test(value) || ipv6Regex.test(value);
      },
      message: 'Invalid IP address format'
    }
  },
  userAgent: {
    type: String,
    trim: true,
    maxlength: [1000, 'User agent cannot exceed 1000 characters']
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  }
}, {
  // Disable versioning for audit logs (immutable)
  versionKey: false,
  // Ensure immutability
  strict: true,
  toJSON: {
    transform: function(doc, ret) {
      return ret;
    }
  }
});

// Compound indexes for common queries
auditLogSchema.index({ entityType: 1, entityId: 1 });
auditLogSchema.index({ performedBy: 1, timestamp: -1 });
auditLogSchema.index({ entityType: 1, action: 1 });
auditLogSchema.index({ timestamp: -1 }); // For retention queries
auditLogSchema.index({ entityType: 1, timestamp: -1 });

// TTL index for automatic cleanup based on retention period
// This will be set dynamically based on configuration
auditLogSchema.index({ timestamp: 1 }, { expireAfterSeconds: 0 });

// Prevent updates and deletes to ensure immutability
auditLogSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate'], function() {
  throw new Error('Audit logs are immutable and cannot be updated');
});

auditLogSchema.pre(['deleteOne', 'deleteMany', 'findOneAndDelete'], function() {
  throw new Error('Audit logs are immutable and cannot be deleted manually');
});

// Static method to create audit log entry
auditLogSchema.statics.createEntry = async function(data) {
  try {
    const auditEntry = new this({
      entityType: data.entityType,
      entityId: data.entityId,
      action: data.action,
      performedBy: data.performedBy,
      changes: data.changes || [],
      ipAddress: data.ipAddress,
      userAgent: data.userAgent,
      metadata: data.metadata || {}
    });
    
    return await auditEntry.save();
  } catch (error) {
    // Log error but don't throw to prevent disrupting main operations
    console.error('Failed to create audit log entry:', error);
    return null;
  }
};

// Static method to find logs by entity
auditLogSchema.statics.findByEntity = function(entityType, entityId, options = {}) {
  const query = { entityType, entityId };
  
  // Add date range filter if provided
  if (options.startDate || options.endDate) {
    query.timestamp = {};
    if (options.startDate) query.timestamp.$gte = options.startDate;
    if (options.endDate) query.timestamp.$lte = options.endDate;
  }
  
  // Add action filter if provided
  if (options.action) {
    query.action = options.action;
  }
  
  // Add performer filter if provided
  if (options.performedBy) {
    query.performedBy = options.performedBy;
  }
  
  return this.find(query)
    .populate('performedBy', 'firstName lastName email')
    .sort({ timestamp: -1 })
    .limit(options.limit || 100);
};

// Static method to find logs by performer
auditLogSchema.statics.findByPerformer = function(performerId, options = {}) {
  const query = { performedBy: performerId };
  
  // Add date range filter if provided
  if (options.startDate || options.endDate) {
    query.timestamp = {};
    if (options.startDate) query.timestamp.$gte = options.startDate;
    if (options.endDate) query.timestamp.$lte = options.endDate;
  }
  
  // Add entity type filter if provided
  if (options.entityType) {
    query.entityType = options.entityType;
  }
  
  return this.find(query)
    .populate('performedBy', 'firstName lastName email')
    .sort({ timestamp: -1 })
    .limit(options.limit || 100);
};

// Static method to search logs with filters
auditLogSchema.statics.searchLogs = function(filters = {}) {
  const query = {};
  
  // Entity type filter
  if (filters.entityType) {
    query.entityType = filters.entityType;
  }
  
  // Entity ID filter
  if (filters.entityId) {
    query.entityId = filters.entityId;
  }
  
  // Action filter (supports regex for partial matching)
  if (filters.action) {
    query.action = new RegExp(filters.action, 'i');
  }
  
  // Performer filter
  if (filters.performedBy) {
    query.performedBy = filters.performedBy;
  }
  
  // Date range filter
  if (filters.startDate || filters.endDate) {
    query.timestamp = {};
    if (filters.startDate) query.timestamp.$gte = filters.startDate;
    if (filters.endDate) query.timestamp.$lte = filters.endDate;
  }
  
  // IP address filter
  if (filters.ipAddress) {
    query.ipAddress = filters.ipAddress;
  }
  
  return this.find(query)
    .populate('performedBy', 'firstName lastName email')
    .sort({ timestamp: -1 })
    .limit(filters.limit || 100)
    .skip(filters.skip || 0);
};

// Static method to get audit statistics
auditLogSchema.statics.getStatistics = function(dateRange = {}) {
  const matchStage = {};
  
  if (dateRange.startDate || dateRange.endDate) {
    matchStage.timestamp = {};
    if (dateRange.startDate) matchStage.timestamp.$gte = dateRange.startDate;
    if (dateRange.endDate) matchStage.timestamp.$lte = dateRange.endDate;
  }
  
  return this.aggregate([
    { $match: matchStage },
    {
      $group: {
        _id: null,
        totalLogs: { $sum: 1 },
        uniqueUsers: { $addToSet: '$performedBy' },
        entityTypes: { $addToSet: '$entityType' },
        actions: { $addToSet: '$action' },
        oldestLog: { $min: '$timestamp' },
        newestLog: { $max: '$timestamp' }
      }
    },
    {
      $project: {
        _id: 0,
        totalLogs: 1,
        uniqueUserCount: { $size: '$uniqueUsers' },
        entityTypeCount: { $size: '$entityTypes' },
        actionCount: { $size: '$actions' },
        oldestLog: 1,
        newestLog: 1
      }
    }
  ]);
};

// Static method to clean up old logs based on retention period
auditLogSchema.statics.cleanupOldLogs = function(retentionDays) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - retentionDays);
  
  return this.deleteMany({
    timestamp: { $lt: cutoffDate }
  });
};

// Static method to get logs count by entity type
auditLogSchema.statics.getCountsByEntityType = function(dateRange = {}) {
  const matchStage = {};
  
  if (dateRange.startDate || dateRange.endDate) {
    matchStage.timestamp = {};
    if (dateRange.startDate) matchStage.timestamp.$gte = dateRange.startDate;
    if (dateRange.endDate) matchStage.timestamp.$lte = dateRange.endDate;
  }
  
  return this.aggregate([
    { $match: matchStage },
    { $group: { _id: '$entityType', count: { $sum: 1 } } },
    { $sort: { count: -1 } }
  ]);
};

// Static method to get logs count by action
auditLogSchema.statics.getCountsByAction = function(dateRange = {}) {
  const matchStage = {};
  
  if (dateRange.startDate || dateRange.endDate) {
    matchStage.timestamp = {};
    if (dateRange.startDate) matchStage.timestamp.$gte = dateRange.startDate;
    if (dateRange.endDate) matchStage.timestamp.$lte = dateRange.endDate;
  }
  
  return this.aggregate([
    { $match: matchStage },
    { $group: { _id: '$action', count: { $sum: 1 } } },
    { $sort: { count: -1 } }
  ]);
};

// Virtual for formatted timestamp
auditLogSchema.virtual('formattedTimestamp').get(function() {
  return this.timestamp.toISOString();
});

// Virtual for change summary
auditLogSchema.virtual('changeSummary').get(function() {
  if (!this.changes || this.changes.length === 0) {
    return 'No field changes recorded';
  }
  
  return this.changes.map(change => 
    `${change.field}: ${change.oldValue} → ${change.newValue}`
  ).join(', ');
});

// Ensure virtuals are included in JSON output
auditLogSchema.set('toJSON', { virtuals: true });
auditLogSchema.set('toObject', { virtuals: true });

const AuditLog = mongoose.model('AuditLog', auditLogSchema);

module.exports = AuditLog;