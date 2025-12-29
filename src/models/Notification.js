const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Recipient is required']
  },
  type: {
    type: String,
    required: [true, 'Notification type is required'],
    enum: {
      values: ['request_created', 'approval_required', 'status_changed', 'comment_added'],
      message: 'Type must be one of: request_created, approval_required, status_changed, comment_added'
    }
  },
  title: {
    type: String,
    required: [true, 'Notification title is required'],
    trim: true,
    maxlength: [200, 'Title cannot exceed 200 characters']
  },
  message: {
    type: String,
    required: [true, 'Notification message is required'],
    trim: true,
    maxlength: [1000, 'Message cannot exceed 1000 characters']
  },
  relatedEntityType: {
    type: String,
    required: [true, 'Related entity type is required'],
    enum: {
      values: ['request', 'workflow'],
      message: 'Related entity type must be either request or workflow'
    }
  },
  relatedEntityId: {
    type: mongoose.Schema.Types.ObjectId,
    required: [true, 'Related entity ID is required']
  },
  isRead: {
    type: Boolean,
    default: false
  },
  readAt: {
    type: Date,
    default: null
  },
  channels: [{
    type: String,
    enum: {
      values: ['email', 'in_app', 'sms'],
      message: 'Channel must be one of: email, in_app, sms'
    }
  }],
  deliveryStatus: {
    email: {
      sent: { type: Boolean, default: false },
      sentAt: { type: Date, default: null },
      error: { type: String, default: null }
    },
    in_app: {
      sent: { type: Boolean, default: false },
      sentAt: { type: Date, default: null },
      error: { type: String, default: null }
    },
    sms: {
      sent: { type: Boolean, default: false },
      sentAt: { type: Date, default: null },
      error: { type: String, default: null }
    }
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  }
}, {
  timestamps: true, // Adds createdAt and updatedAt
  toJSON: {
    transform: function(doc, ret) {
      delete ret.__v;
      return ret;
    }
  }
});

// Indexes for performance
notificationSchema.index({ recipientId: 1 });
notificationSchema.index({ type: 1 });
notificationSchema.index({ isRead: 1 });
notificationSchema.index({ createdAt: -1 });
notificationSchema.index({ relatedEntityType: 1, relatedEntityId: 1 });

// Compound indexes for common queries
notificationSchema.index({ recipientId: 1, isRead: 1 });
notificationSchema.index({ recipientId: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, type: 1 });

// Pre-save middleware to set readAt when isRead changes to true
notificationSchema.pre('save', function(next) {
  if (this.isModified('isRead') && this.isRead && !this.readAt) {
    this.readAt = new Date();
  } else if (this.isModified('isRead') && !this.isRead) {
    this.readAt = null;
  }
  next();
});

// Instance method to mark as read
notificationSchema.methods.markAsRead = function() {
  this.isRead = true;
  this.readAt = new Date();
  return this.save();
};

// Instance method to mark as unread
notificationSchema.methods.markAsUnread = function() {
  this.isRead = false;
  this.readAt = null;
  return this.save();
};

// Instance method to update delivery status for a channel
notificationSchema.methods.updateDeliveryStatus = function(channel, sent, error = null) {
  if (!this.deliveryStatus[channel]) {
    this.deliveryStatus[channel] = {};
  }
  
  this.deliveryStatus[channel].sent = sent;
  this.deliveryStatus[channel].sentAt = sent ? new Date() : null;
  this.deliveryStatus[channel].error = error;
  
  return this.save();
};

// Instance method to check if notification should be sent via channel
notificationSchema.methods.shouldSendViaChannel = function(channel) {
  return this.channels.includes(channel) && 
         (!this.deliveryStatus[channel] || !this.deliveryStatus[channel].sent);
};

// Static method to find notifications for user
notificationSchema.statics.findForUser = function(userId, options = {}) {
  const query = { recipientId: userId };
  
  if (options.isRead !== undefined) {
    query.isRead = options.isRead;
  }
  
  if (options.type) {
    query.type = options.type;
  }
  
  if (options.limit) {
    return this.find(query)
      .populate('recipientId', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .limit(options.limit);
  }
  
  return this.find(query)
    .populate('recipientId', 'firstName lastName email')
    .sort({ createdAt: -1 });
};

// Static method to find unread notifications for user
notificationSchema.statics.findUnreadForUser = function(userId) {
  return this.find({ recipientId: userId, isRead: false })
    .populate('recipientId', 'firstName lastName email')
    .sort({ createdAt: -1 });
};

// Static method to count unread notifications for user
notificationSchema.statics.countUnreadForUser = function(userId) {
  return this.countDocuments({ recipientId: userId, isRead: false });
};

// Static method to mark all notifications as read for user
notificationSchema.statics.markAllAsReadForUser = function(userId) {
  return this.updateMany(
    { recipientId: userId, isRead: false },
    { 
      isRead: true, 
      readAt: new Date() 
    }
  );
};

// Static method to find notifications by related entity
notificationSchema.statics.findByRelatedEntity = function(entityType, entityId) {
  return this.find({ 
    relatedEntityType: entityType, 
    relatedEntityId: entityId 
  })
    .populate('recipientId', 'firstName lastName email')
    .sort({ createdAt: -1 });
};

// Static method to find pending deliveries for a channel
notificationSchema.statics.findPendingDeliveries = function(channel) {
  const query = {
    channels: channel,
    $or: [
      { [`deliveryStatus.${channel}.sent`]: false },
      { [`deliveryStatus.${channel}`]: { $exists: false } }
    ]
  };
  
  return this.find(query)
    .populate('recipientId', 'firstName lastName email notificationPreferences')
    .sort({ createdAt: 1 }); // Oldest first for delivery
};

// Static method for cleanup - remove old read notifications
notificationSchema.statics.cleanupOldNotifications = function(daysOld = 30) {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - daysOld);
  
  return this.deleteMany({
    isRead: true,
    readAt: { $lt: cutoffDate }
  });
};

// Virtual for notification age in hours
notificationSchema.virtual('ageInHours').get(function() {
  return Math.floor((new Date() - this.createdAt) / (1000 * 60 * 60));
});

// Virtual for delivery summary
notificationSchema.virtual('deliverySummary').get(function() {
  const summary = {};
  this.channels.forEach(channel => {
    const status = this.deliveryStatus[channel];
    summary[channel] = {
      sent: status ? status.sent : false,
      sentAt: status ? status.sentAt : null,
      error: status ? status.error : null
    };
  });
  return summary;
});

// Ensure virtuals are included in JSON output
notificationSchema.set('toJSON', { virtuals: true });
notificationSchema.set('toObject', { virtuals: true });

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = Notification;