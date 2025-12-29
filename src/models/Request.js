const mongoose = require('mongoose');

// Sub-schemas for embedded documents
const approvalStepSchema = new mongoose.Schema({
  stepId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  approverId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected'],
    default: 'pending'
  },
  comments: {
    type: String,
    trim: true
  },
  timestamp: {
    type: Date,
    default: Date.now
  },
  isRequired: {
    type: Boolean,
    default: true
  }
}, { _id: true });

const statusHistorySchema = new mongoose.Schema({
  fromStatus: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'in_progress', 'completed'],
    required: true
  },
  toStatus: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'in_progress', 'completed'],
    required: true
  },
  changedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  changedAt: {
    type: Date,
    default: Date.now
  },
  comments: {
    type: String,
    trim: true
  },
  reason: {
    type: String,
    trim: true
  },
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  }
}, { _id: true });

const attachmentSchema = new mongoose.Schema({
  filename: {
    type: String,
    required: true,
    trim: true
  },
  originalName: {
    type: String,
    required: true,
    trim: true
  },
  mimeType: {
    type: String,
    required: true
  },
  size: {
    type: Number,
    required: true,
    min: 0
  },
  uploadedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  uploadedAt: {
    type: Date,
    default: Date.now
  }
}, { _id: true });

const commentSchema = new mongoose.Schema({
  authorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  content: {
    type: String,
    required: true,
    trim: true,
    maxlength: [2000, 'Comment cannot exceed 2000 characters']
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  isInternal: {
    type: Boolean,
    default: false
  }
}, { _id: true });

// Main Request schema
const requestSchema = new mongoose.Schema({
  requestNumber: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  type: {
    type: String,
    required: [true, 'Request type is required'],
    trim: true,
    enum: {
      values: ['leave', 'it_access', 'reimbursement', 'asset_allocation', 'other'],
      message: 'Request type must be one of: leave, it_access, reimbursement, asset_allocation, other'
    }
  },
  title: {
    type: String,
    required: [true, 'Request title is required'],
    trim: true,
    maxlength: [200, 'Title cannot exceed 200 characters']
  },
  description: {
    type: String,
    required: [true, 'Request description is required'],
    trim: true,
    maxlength: [5000, 'Description cannot exceed 5000 characters']
  },
  requesterId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Requester is required']
  },
  status: {
    type: String,
    enum: {
      values: ['pending', 'approved', 'rejected', 'in_progress', 'completed'],
      message: 'Status must be one of: pending, approved, rejected, in_progress, completed'
    },
    default: 'pending'
  },
  priority: {
    type: String,
    enum: {
      values: ['low', 'medium', 'high', 'urgent'],
      message: 'Priority must be one of: low, medium, high, urgent'
    },
    default: 'medium'
  },
  workflowId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Workflow',
    default: null
  },
  currentStepId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null
  },
  approvalHistory: [approvalStepSchema],
  statusHistory: [statusHistorySchema],
  attachments: [attachmentSchema],
  comments: [commentSchema],
  metadata: {
    type: mongoose.Schema.Types.Mixed,
    default: {}
  },
  dueDate: {
    type: Date,
    default: null
  },
  completedAt: {
    type: Date,
    default: null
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
requestSchema.index({ requestNumber: 1 });
requestSchema.index({ requesterId: 1 });
requestSchema.index({ status: 1 });
requestSchema.index({ type: 1 });
requestSchema.index({ priority: 1 });
requestSchema.index({ workflowId: 1 });
requestSchema.index({ createdAt: -1 });
requestSchema.index({ dueDate: 1 });
requestSchema.index({ 'approvalHistory.approverId': 1 });

// Compound indexes for common queries
requestSchema.index({ requesterId: 1, status: 1 });
requestSchema.index({ status: 1, createdAt: -1 });
requestSchema.index({ type: 1, status: 1 });

// Pre-save middleware to generate request number
requestSchema.pre('save', async function(next) {
  if (this.isNew && !this.requestNumber) {
    try {
      // Generate request number in format: REQ-YYYY-NNNNNN
      const year = new Date().getFullYear();
      const count = await this.constructor.countDocuments({
        createdAt: {
          $gte: new Date(year, 0, 1),
          $lt: new Date(year + 1, 0, 1)
        }
      });
      
      const sequence = (count + 1).toString().padStart(6, '0');
      this.requestNumber = `REQ-${year}-${sequence}`;
    } catch (error) {
      return next(error);
    }
  }
  next();
});

// Pre-save middleware to update completedAt when status changes to completed
requestSchema.pre('save', function(next) {
  if (this.isModified('status')) {
    if (this.status === 'completed' && !this.completedAt) {
      this.completedAt = new Date();
    } else if (this.status !== 'completed') {
      this.completedAt = null;
    }
  }
  next();
});

// Instance method to add comment
requestSchema.methods.addComment = function(authorId, content, isInternal = false) {
  this.comments.push({
    authorId,
    content,
    isInternal,
    createdAt: new Date()
  });
  return this.save();
};

// Instance method to add attachment
requestSchema.methods.addAttachment = function(attachmentData) {
  this.attachments.push({
    ...attachmentData,
    uploadedAt: new Date()
  });
  return this.save();
};

// Instance method to update status with history tracking
requestSchema.methods.updateStatus = function(newStatus, userId, comments = null) {
  const oldStatus = this.status;
  this.status = newStatus;
  
  // Add to approval history if it's an approval-related status change
  if (['approved', 'rejected'].includes(newStatus)) {
    this.approvalHistory.push({
      stepId: this.currentStepId || new mongoose.Types.ObjectId(),
      approverId: userId,
      status: newStatus,
      comments,
      timestamp: new Date(),
      isRequired: true
    });
  }
  
  return this.save();
};

// Instance method to check if user can view request
requestSchema.methods.canUserView = function(userId, userRole) {
  // Requester can always view their own requests
  if (this.requesterId.toString() === userId.toString()) {
    return true;
  }
  
  // Admins can view all requests
  if (userRole === 'admin') {
    return true;
  }
  
  // Managers can view requests in their approval history
  if (userRole === 'manager') {
    return this.approvalHistory.some(step => 
      step.approverId.toString() === userId.toString()
    );
  }
  
  return false;
};

// Instance method to check if user can edit request
requestSchema.methods.canUserEdit = function(userId, userRole) {
  // Only requester can edit their own pending requests
  if (this.requesterId.toString() === userId.toString() && this.status === 'pending') {
    return true;
  }
  
  // Admins can edit any request
  if (userRole === 'admin') {
    return true;
  }
  
  return false;
};

// Static method to find requests by requester
requestSchema.statics.findByRequester = function(requesterId, options = {}) {
  const query = { requesterId };
  if (options.status) query.status = options.status;
  if (options.type) query.type = options.type;
  
  return this.find(query)
    .populate('requesterId', 'firstName lastName email')
    .sort({ createdAt: -1 });
};

// Static method to find requests requiring approval from user
requestSchema.statics.findPendingApprovals = function(userId) {
  return this.find({
    'approvalHistory.approverId': userId,
    'approvalHistory.status': 'pending',
    status: { $in: ['pending', 'in_progress'] }
  })
    .populate('requesterId', 'firstName lastName email')
    .sort({ createdAt: -1 });
};

// Static method to find requests by status
requestSchema.statics.findByStatus = function(status) {
  return this.find({ status })
    .populate('requesterId', 'firstName lastName email')
    .sort({ createdAt: -1 });
};

// Static method to find requests by type
requestSchema.statics.findByType = function(type) {
  return this.find({ type })
    .populate('requesterId', 'firstName lastName email')
    .sort({ createdAt: -1 });
};

// Static method for analytics - count by status
requestSchema.statics.getStatusCounts = function(dateRange = {}) {
  const matchStage = {};
  if (dateRange.start || dateRange.end) {
    matchStage.createdAt = {};
    if (dateRange.start) matchStage.createdAt.$gte = dateRange.start;
    if (dateRange.end) matchStage.createdAt.$lte = dateRange.end;
  }
  
  return this.aggregate([
    { $match: matchStage },
    { $group: { _id: '$status', count: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]);
};

// Static method for analytics - count by type
requestSchema.statics.getTypeCounts = function(dateRange = {}) {
  const matchStage = {};
  if (dateRange.start || dateRange.end) {
    matchStage.createdAt = {};
    if (dateRange.start) matchStage.createdAt.$gte = dateRange.start;
    if (dateRange.end) matchStage.createdAt.$lte = dateRange.end;
  }
  
  return this.aggregate([
    { $match: matchStage },
    { $group: { _id: '$type', count: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]);
};

// Virtual for request age in days
requestSchema.virtual('ageInDays').get(function() {
  return Math.floor((new Date() - this.createdAt) / (1000 * 60 * 60 * 24));
});

// Virtual for approval timeline
requestSchema.virtual('approvalTimeline').get(function() {
  return this.approvalHistory.map(step => ({
    stepId: step.stepId,
    approverId: step.approverId,
    status: step.status,
    comments: step.comments,
    timestamp: step.timestamp,
    isRequired: step.isRequired
  })).sort((a, b) => a.timestamp - b.timestamp);
});

// Ensure virtuals are included in JSON output
requestSchema.set('toJSON', { virtuals: true });
requestSchema.set('toObject', { virtuals: true });

const Request = mongoose.model('Request', requestSchema);

module.exports = Request;