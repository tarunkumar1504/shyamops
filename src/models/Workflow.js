const mongoose = require('mongoose');

// Sub-schema for workflow steps
const workflowStepSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Step name is required'],
    trim: true,
    maxlength: [100, 'Step name cannot exceed 100 characters']
  },
  description: {
    type: String,
    trim: true,
    maxlength: [500, 'Step description cannot exceed 500 characters']
  },
  order: {
    type: Number,
    required: [true, 'Step order is required'],
    min: [1, 'Step order must be at least 1']
  },
  approverType: {
    type: String,
    required: [true, 'Approver type is required'],
    enum: {
      values: ['specific_user', 'role', 'manager', 'department_head'],
      message: 'Approver type must be one of: specific_user, role, manager, department_head'
    }
  },
  approverIds: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }],
  approverRole: {
    type: String,
    enum: ['employee', 'manager', 'admin'],
    validate: {
      validator: function(value) {
        // approverRole is required when approverType is 'role'
        return this.approverType !== 'role' || (value && value.length > 0);
      },
      message: 'Approver role is required when approver type is "role"'
    }
  },
  isRequired: {
    type: Boolean,
    default: true
  },
  timeoutHours: {
    type: Number,
    min: [1, 'Timeout must be at least 1 hour'],
    max: [8760, 'Timeout cannot exceed 1 year (8760 hours)'], // 1 year max
    default: null
  },
  escalationUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  }
}, { _id: true });

// Sub-schema for workflow conditions
const workflowConditionSchema = new mongoose.Schema({
  field: {
    type: String,
    required: [true, 'Condition field is required'],
    trim: true
  },
  operator: {
    type: String,
    required: [true, 'Condition operator is required'],
    enum: {
      values: ['equals', 'greater_than', 'less_than', 'contains', 'not_equals', 'in', 'not_in'],
      message: 'Operator must be one of: equals, greater_than, less_than, contains, not_equals, in, not_in'
    }
  },
  value: {
    type: mongoose.Schema.Types.Mixed,
    required: [true, 'Condition value is required']
  },
  targetStepId: {
    type: mongoose.Schema.Types.ObjectId,
    required: [true, 'Target step ID is required']
  }
}, { _id: true });

// Main Workflow schema
const workflowSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Workflow name is required'],
    trim: true,
    maxlength: [100, 'Workflow name cannot exceed 100 characters']
  },
  description: {
    type: String,
    trim: true,
    maxlength: [1000, 'Workflow description cannot exceed 1000 characters']
  },
  requestType: {
    type: String,
    required: [true, 'Request type is required'],
    trim: true,
    enum: {
      values: ['leave', 'it_access', 'reimbursement', 'asset_allocation', 'other'],
      message: 'Request type must be one of: leave, it_access, reimbursement, asset_allocation, other'
    }
  },
  isActive: {
    type: Boolean,
    default: true
  },
  steps: {
    type: [workflowStepSchema],
    validate: {
      validator: function(steps) {
        // Must have at least one step
        if (!steps || steps.length === 0) {
          return false;
        }
        
        // Check for unique step orders
        const orders = steps.map(step => step.order);
        const uniqueOrders = [...new Set(orders)];
        return orders.length === uniqueOrders.length;
      },
      message: 'Workflow must have at least one step with unique order numbers'
    }
  },
  conditions: [workflowConditionSchema],
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Creator is required']
  },
  version: {
    type: Number,
    default: 1,
    min: 1
  },
  isTemplate: {
    type: Boolean,
    default: false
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
workflowSchema.index({ requestType: 1 });
workflowSchema.index({ isActive: 1 });
workflowSchema.index({ createdBy: 1 });
workflowSchema.index({ name: 1 });
workflowSchema.index({ isTemplate: 1 });

// Compound indexes for common queries
workflowSchema.index({ requestType: 1, isActive: 1 });
workflowSchema.index({ isActive: 1, createdAt: -1 });

// Pre-save middleware to sort steps by order
workflowSchema.pre('save', function(next) {
  if (this.isModified('steps')) {
    this.steps.sort((a, b) => a.order - b.order);
  }
  next();
});

// Pre-save middleware to validate conditions reference valid steps
workflowSchema.pre('save', function(next) {
  if (this.isModified('conditions') || this.isModified('steps')) {
    const stepIds = this.steps.map(step => step._id.toString());
    
    for (const condition of this.conditions) {
      if (!stepIds.includes(condition.targetStepId.toString())) {
        return next(new Error(`Condition references invalid step ID: ${condition.targetStepId}`));
      }
    }
  }
  next();
});

// Instance method to get first step
workflowSchema.methods.getFirstStep = function() {
  if (!this.steps || this.steps.length === 0) {
    return null;
  }
  return this.steps.find(step => step.order === 1) || this.steps[0];
};

// Instance method to get next step
workflowSchema.methods.getNextStep = function(currentStepId) {
  if (!this.steps || this.steps.length === 0) {
    return null;
  }
  
  const currentStep = this.steps.find(step => step._id.toString() === currentStepId.toString());
  if (!currentStep) {
    return null;
  }
  
  // Find next step by order
  const nextOrder = currentStep.order + 1;
  return this.steps.find(step => step.order === nextOrder) || null;
};

// Instance method to get step by ID
workflowSchema.methods.getStepById = function(stepId) {
  if (!this.steps || this.steps.length === 0) {
    return null;
  }
  return this.steps.find(step => step._id.toString() === stepId.toString()) || null;
};

// Instance method to evaluate conditions for routing
workflowSchema.methods.evaluateConditions = function(requestData) {
  if (!this.conditions || this.conditions.length === 0) {
    return null; // No conditional routing
  }
  
  for (const condition of this.conditions) {
    if (this.evaluateCondition(condition, requestData)) {
      return condition.targetStepId;
    }
  }
  
  return null; // No conditions matched
};

// Instance method to evaluate a single condition
workflowSchema.methods.evaluateCondition = function(condition, requestData) {
  const fieldValue = this.getFieldValue(condition.field, requestData);
  const conditionValue = condition.value;
  
  switch (condition.operator) {
    case 'equals':
      return fieldValue === conditionValue;
    case 'not_equals':
      return fieldValue !== conditionValue;
    case 'greater_than':
      return Number(fieldValue) > Number(conditionValue);
    case 'less_than':
      return Number(fieldValue) < Number(conditionValue);
    case 'contains':
      return String(fieldValue).toLowerCase().includes(String(conditionValue).toLowerCase());
    case 'in':
      return Array.isArray(conditionValue) && conditionValue.includes(fieldValue);
    case 'not_in':
      return Array.isArray(conditionValue) && !conditionValue.includes(fieldValue);
    default:
      return false;
  }
};

// Helper method to get field value from request data
workflowSchema.methods.getFieldValue = function(fieldPath, requestData) {
  const keys = fieldPath.split('.');
  let value = requestData;
  
  for (const key of keys) {
    if (value && typeof value === 'object' && key in value) {
      value = value[key];
    } else {
      return undefined;
    }
  }
  
  return value;
};

// Instance method to get approvers for a step
workflowSchema.methods.getStepApprovers = async function(stepId, requestData = {}) {
  const step = this.getStepById(stepId);
  if (!step) {
    return [];
  }
  
  const User = mongoose.model('User');
  let approvers = [];
  
  switch (step.approverType) {
    case 'specific_user':
      if (step.approverIds && step.approverIds.length > 0) {
        approvers = await User.find({
          _id: { $in: step.approverIds },
          isActive: true
        });
      }
      break;
      
    case 'role':
      if (step.approverRole) {
        approvers = await User.find({
          role: step.approverRole,
          isActive: true
        });
      }
      break;
      
    case 'manager':
      if (requestData.requesterId) {
        const requester = await User.findById(requestData.requesterId);
        if (requester && requester.managerId) {
          const manager = await User.findById(requester.managerId);
          if (manager && manager.isActive) {
            approvers = [manager];
          }
        }
      }
      break;
      
    case 'department_head':
      if (requestData.requesterId) {
        const requester = await User.findById(requestData.requesterId);
        if (requester && requester.department) {
          // Find department head (manager role in same department)
          approvers = await User.find({
            role: 'manager',
            department: requester.department,
            isActive: true
          });
        }
      }
      break;
  }
  
  return approvers;
};

// Instance method to clone workflow (for versioning)
workflowSchema.methods.clone = function(newName = null) {
  const clonedData = this.toObject();
  delete clonedData._id;
  delete clonedData.createdAt;
  delete clonedData.updatedAt;
  
  if (newName) {
    clonedData.name = newName;
  }
  
  clonedData.version = this.version + 1;
  
  // Remove IDs from steps and conditions to generate new ones
  clonedData.steps = clonedData.steps.map(step => {
    const stepCopy = { ...step };
    delete stepCopy._id;
    return stepCopy;
  });
  
  clonedData.conditions = clonedData.conditions.map(condition => {
    const conditionCopy = { ...condition };
    delete conditionCopy._id;
    return conditionCopy;
  });
  
  return new this.constructor(clonedData);
};

// Static method to find workflows by request type
workflowSchema.statics.findByRequestType = function(requestType, activeOnly = true) {
  const query = { requestType };
  if (activeOnly) {
    query.isActive = true;
  }
  
  return this.find(query)
    .populate('createdBy', 'firstName lastName email')
    .sort({ createdAt: -1 });
};

// Static method to find active workflows
workflowSchema.statics.findActive = function() {
  return this.find({ isActive: true })
    .populate('createdBy', 'firstName lastName email')
    .sort({ name: 1 });
};

// Static method to find workflows by creator
workflowSchema.statics.findByCreator = function(creatorId) {
  return this.find({ createdBy: creatorId })
    .populate('createdBy', 'firstName lastName email')
    .sort({ createdAt: -1 });
};

// Static method to find template workflows
workflowSchema.statics.findTemplates = function() {
  return this.find({ isTemplate: true, isActive: true })
    .populate('createdBy', 'firstName lastName email')
    .sort({ name: 1 });
};

// Static method to get default workflow for request type
workflowSchema.statics.getDefaultForRequestType = function(requestType) {
  return this.findOne({
    requestType,
    isActive: true,
    isTemplate: false
  }).populate('createdBy', 'firstName lastName email');
};

// Virtual for step count
workflowSchema.virtual('stepCount').get(function() {
  return this.steps ? this.steps.length : 0;
});

// Virtual for condition count
workflowSchema.virtual('conditionCount').get(function() {
  return this.conditions ? this.conditions.length : 0;
});

// Virtual for complexity score (simple heuristic)
workflowSchema.virtual('complexityScore').get(function() {
  const stepScore = this.stepCount * 2;
  const conditionScore = this.conditionCount * 3;
  const approverTypeScore = this.steps.reduce((score, step) => {
    switch (step.approverType) {
      case 'specific_user': return score + 1;
      case 'role': return score + 2;
      case 'manager': return score + 3;
      case 'department_head': return score + 4;
      default: return score;
    }
  }, 0);
  
  return stepScore + conditionScore + approverTypeScore;
});

// Ensure virtuals are included in JSON output
workflowSchema.set('toJSON', { virtuals: true });
workflowSchema.set('toObject', { virtuals: true });

const Workflow = mongoose.model('Workflow', workflowSchema);

module.exports = Workflow;