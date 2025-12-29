const { Workflow, Request, User } = require('../models');
const mongoose = require('mongoose');

/**
 * Workflow Engine Service
 * Handles automatic request routing, approval processing, and workflow execution
 */
class WorkflowEngine {
  
  /**
   * Initialize a request with appropriate workflow
   * @param {Object} requestData - Request data including type and requester info
   * @returns {Object} Workflow assignment result
   */
  async initializeRequestWorkflow(requestData) {
    try {
      const { type: requestType, requesterId } = requestData;
      
      // Find appropriate workflow for request type
      const workflow = await Workflow.getDefaultForRequestType(requestType);
      
      if (!workflow) {
        throw new Error(`No active workflow found for request type: ${requestType}`);
      }

      // Evaluate conditions to determine starting step
      const conditionalStepId = workflow.evaluateConditions(requestData);
      const startingStep = conditionalStepId 
        ? workflow.getStepById(conditionalStepId)
        : workflow.getFirstStep();

      if (!startingStep) {
        throw new Error('No valid starting step found in workflow');
      }

      // Get approvers for the starting step
      const approvers = await workflow.getStepApprovers(startingStep._id, requestData);

      return {
        workflowId: workflow._id,
        currentStepId: startingStep._id,
        approvers: approvers.map(approver => ({
          id: approver._id,
          name: approver.getFullName(),
          email: approver.email,
          role: approver.role
        })),
        step: startingStep,
        workflow: workflow
      };
    } catch (error) {
      console.error('Error initializing request workflow:', error);
      throw error;
    }
  }

  /**
   * Process approval for a request step
   * @param {String} requestId - Request ID
   * @param {String} approverId - Approver user ID
   * @param {String} action - 'approve' or 'reject'
   * @param {String} comments - Optional comments
   * @returns {Object} Approval processing result
   */
  async processApproval(requestId, approverId, action, comments = null) {
    try {
      const request = await Request.findById(requestId)
        .populate('workflowId');

      if (!request) {
        throw new Error('Request not found');
      }

      if (!request.workflowId) {
        throw new Error('Request has no associated workflow');
      }

      const workflow = request.workflowId;
      const currentStep = workflow.getStepById(request.currentStepId);

      if (!currentStep) {
        throw new Error('Current workflow step not found');
      }

      // Verify approver is authorized for this step
      const stepApprovers = await workflow.getStepApprovers(currentStep._id, {
        requesterId: request.requesterId,
        type: request.type,
        metadata: request.metadata
      });

      const isAuthorized = stepApprovers.some(approver => 
        approver._id.toString() === approverId.toString()
      );

      if (!isAuthorized) {
        throw new Error('User is not authorized to approve this step');
      }

      // Check if this step has already been processed by this approver
      const existingApproval = request.approvalHistory.find(approval => 
        approval.stepId.toString() === currentStep._id.toString() &&
        approval.approverId.toString() === approverId.toString()
      );

      if (existingApproval && existingApproval.status !== 'pending') {
        throw new Error('This step has already been processed by this approver');
      }

      // Process the approval
      const approvalResult = await this.recordApproval(
        request, 
        currentStep, 
        approverId, 
        action, 
        comments
      );

      // Determine next action based on approval result
      let nextAction = null;
      if (action === 'approve') {
        nextAction = await this.handleApprovalSuccess(request, workflow, currentStep);
      } else {
        nextAction = await this.handleApprovalRejection(request, workflow, currentStep);
      }

      return {
        success: true,
        action,
        step: currentStep,
        approval: approvalResult,
        nextAction,
        request: await Request.findById(requestId) // Return updated request
      };
    } catch (error) {
      console.error('Error processing approval:', error);
      throw error;
    }
  }

  /**
   * Record approval decision in request history
   * @param {Object} request - Request document
   * @param {Object} step - Current workflow step
   * @param {String} approverId - Approver user ID
   * @param {String} action - 'approve' or 'reject'
   * @param {String} comments - Optional comments
   * @returns {Object} Approval record
   */
  async recordApproval(request, step, approverId, action, comments) {
    const approvalStatus = action === 'approve' ? 'approved' : 'rejected';
    
    // Find existing approval record or create new one
    let approvalRecord = request.approvalHistory.find(approval => 
      approval.stepId.toString() === step._id.toString() &&
      approval.approverId.toString() === approverId.toString()
    );

    if (approvalRecord) {
      // Update existing record
      approvalRecord.status = approvalStatus;
      approvalRecord.comments = comments;
      approvalRecord.timestamp = new Date();
    } else {
      // Create new approval record
      approvalRecord = {
        stepId: step._id,
        approverId: approverId,
        status: approvalStatus,
        comments: comments,
        timestamp: new Date(),
        isRequired: step.isRequired
      };
      request.approvalHistory.push(approvalRecord);
    }

    await request.save();
    return approvalRecord;
  }

  /**
   * Handle successful approval - move to next step or complete
   * @param {Object} request - Request document
   * @param {Object} workflow - Workflow document
   * @param {Object} currentStep - Current workflow step
   * @returns {Object} Next action details
   */
  async handleApprovalSuccess(request, workflow, currentStep) {
    try {
      // Check if this step supports parallel approvals
      const stepApprovers = await workflow.getStepApprovers(currentStep._id, {
        requesterId: request.requesterId,
        type: request.type,
        metadata: request.metadata
      });

      // For parallel approvals, check if all required approvers have approved
      if (stepApprovers.length > 1) {
        const stepApprovals = request.approvalHistory.filter(approval => 
          approval.stepId.toString() === currentStep._id.toString()
        );

        const approvedCount = stepApprovals.filter(approval => 
          approval.status === 'approved'
        ).length;

        // If not all approvers have approved yet, wait for more approvals
        if (approvedCount < stepApprovers.length) {
          return {
            type: 'waiting_for_parallel_approvals',
            remainingApprovers: stepApprovers.length - approvedCount,
            message: `Waiting for ${stepApprovers.length - approvedCount} more approval(s)`
          };
        }
      }

      // All required approvals received, move to next step
      const nextStep = workflow.getNextStep(currentStep._id);
      
      if (!nextStep) {
        // No more steps, complete the request
        request.status = 'approved';
        request.currentStepId = null;
        await request.save();

        return {
          type: 'request_completed',
          status: 'approved',
          message: 'Request has been fully approved and completed'
        };
      }

      // Move to next step
      request.currentStepId = nextStep._id;
      request.status = 'in_progress';
      await request.save();

      // Get approvers for next step
      const nextStepApprovers = await workflow.getStepApprovers(nextStep._id, {
        requesterId: request.requesterId,
        type: request.type,
        metadata: request.metadata
      });

      return {
        type: 'moved_to_next_step',
        nextStep: nextStep,
        approvers: nextStepApprovers.map(approver => ({
          id: approver._id,
          name: approver.getFullName(),
          email: approver.email,
          role: approver.role
        })),
        message: `Request moved to step: ${nextStep.name}`
      };
    } catch (error) {
      console.error('Error handling approval success:', error);
      throw error;
    }
  }

  /**
   * Handle approval rejection
   * @param {Object} request - Request document
   * @param {Object} workflow - Workflow document
   * @param {Object} currentStep - Current workflow step
   * @returns {Object} Rejection handling result
   */
  async handleApprovalRejection(request, workflow, currentStep) {
    try {
      // Mark request as rejected
      request.status = 'rejected';
      request.currentStepId = null;
      await request.save();

      return {
        type: 'request_rejected',
        status: 'rejected',
        step: currentStep,
        message: 'Request has been rejected'
      };
    } catch (error) {
      console.error('Error handling approval rejection:', error);
      throw error;
    }
  }

  /**
   * Get pending approvals for a user
   * @param {String} userId - User ID
   * @param {Object} options - Query options (limit, skip, etc.)
   * @returns {Array} Pending approval requests
   */
  async getPendingApprovals(userId, options = {}) {
    try {
      const { limit = 10, skip = 0, requestType = null } = options;

      // Build aggregation pipeline to find requests requiring this user's approval
      const pipeline = [
        {
          $match: {
            status: { $in: ['pending', 'in_progress'] },
            workflowId: { $ne: null },
            ...(requestType && { type: requestType })
          }
        },
        {
          $lookup: {
            from: 'workflows',
            localField: 'workflowId',
            foreignField: '_id',
            as: 'workflow'
          }
        },
        {
          $unwind: '$workflow'
        },
        {
          $lookup: {
            from: 'users',
            localField: 'requesterId',
            foreignField: '_id',
            as: 'requester'
          }
        },
        {
          $unwind: '$requester'
        }
      ];

      const requests = await Request.aggregate(pipeline);

      // Filter requests that need this user's approval
      const pendingApprovals = [];
      
      for (const request of requests) {
        const workflow = new Workflow(request.workflow);
        const currentStep = workflow.getStepById(request.currentStepId);
        
        if (!currentStep) continue;

        // Check if user is an approver for current step
        const stepApprovers = await workflow.getStepApprovers(currentStep._id, {
          requesterId: request.requesterId,
          type: request.type,
          metadata: request.metadata
        });

        const isApprover = stepApprovers.some(approver => 
          approver._id.toString() === userId.toString()
        );

        if (!isApprover) continue;

        // Check if user has already processed this step
        const existingApproval = request.approvalHistory.find(approval => 
          approval.stepId.toString() === currentStep._id.toString() &&
          approval.approverId.toString() === userId.toString() &&
          approval.status !== 'pending'
        );

        if (existingApproval) continue;

        pendingApprovals.push({
          ...request,
          currentStep,
          workflow: request.workflow,
          requester: request.requester
        });
      }

      // Apply pagination
      const paginatedResults = pendingApprovals
        .slice(skip, skip + limit);

      return {
        requests: paginatedResults,
        total: pendingApprovals.length,
        hasMore: skip + limit < pendingApprovals.length
      };
    } catch (error) {
      console.error('Error getting pending approvals:', error);
      throw error;
    }
  }

  /**
   * Check for and handle workflow timeouts
   * @param {Object} options - Options for timeout checking
   * @returns {Array} Timeout handling results
   */
  async handleWorkflowTimeouts(options = {}) {
    try {
      const { batchSize = 100 } = options;
      
      // Find requests that might have timed out
      const requests = await Request.find({
        status: { $in: ['pending', 'in_progress'] },
        workflowId: { $ne: null },
        currentStepId: { $ne: null }
      })
      .populate('workflowId')
      .limit(batchSize);

      const timeoutResults = [];

      for (const request of requests) {
        const workflow = request.workflowId;
        const currentStep = workflow.getStepById(request.currentStepId);

        if (!currentStep || !currentStep.timeoutHours) {
          continue; // No timeout configured for this step
        }

        // Find when this step started (last approval or request creation)
        const stepStartTime = this.getStepStartTime(request, currentStep);
        const timeoutThreshold = new Date(stepStartTime.getTime() + (currentStep.timeoutHours * 60 * 60 * 1000));

        if (new Date() > timeoutThreshold) {
          // Step has timed out
          const timeoutResult = await this.handleStepTimeout(request, workflow, currentStep);
          timeoutResults.push(timeoutResult);
        }
      }

      return timeoutResults;
    } catch (error) {
      console.error('Error handling workflow timeouts:', error);
      throw error;
    }
  }

  /**
   * Get the start time for a workflow step
   * @param {Object} request - Request document
   * @param {Object} step - Workflow step
   * @returns {Date} Step start time
   */
  getStepStartTime(request, step) {
    // Find the most recent approval before this step
    const previousApprovals = request.approvalHistory
      .filter(approval => approval.timestamp)
      .sort((a, b) => b.timestamp - a.timestamp);

    if (previousApprovals.length > 0) {
      return previousApprovals[0].timestamp;
    }

    // If no previous approvals, use request creation time
    return request.createdAt;
  }

  /**
   * Handle a timed-out workflow step
   * @param {Object} request - Request document
   * @param {Object} workflow - Workflow document
   * @param {Object} step - Timed-out step
   * @returns {Object} Timeout handling result
   */
  async handleStepTimeout(request, workflow, step) {
    try {
      if (step.escalationUserId) {
        // Escalate to specified user
        const escalationUser = await User.findById(step.escalationUserId);
        
        if (escalationUser && escalationUser.isActive) {
          // Add escalation approval record
          request.approvalHistory.push({
            stepId: step._id,
            approverId: step.escalationUserId,
            status: 'pending',
            comments: `Escalated due to timeout after ${step.timeoutHours} hours`,
            timestamp: new Date(),
            isRequired: true
          });

          await request.save();

          return {
            type: 'escalated',
            requestId: request._id,
            stepId: step._id,
            escalatedTo: {
              id: escalationUser._id,
              name: escalationUser.getFullName(),
              email: escalationUser.email
            },
            message: `Request escalated to ${escalationUser.getFullName()} due to timeout`
          };
        }
      }

      // No escalation user or user not available - auto-approve if configured
      // For now, we'll just log the timeout
      console.warn(`Workflow step timed out for request ${request._id}, step ${step._id}`);

      return {
        type: 'timeout_logged',
        requestId: request._id,
        stepId: step._id,
        message: 'Step timeout logged - no escalation configured'
      };
    } catch (error) {
      console.error('Error handling step timeout:', error);
      throw error;
    }
  }

  /**
   * Get workflow analytics for a specific workflow
   * @param {String} workflowId - Workflow ID
   * @param {Object} dateRange - Date range for analytics
   * @returns {Object} Workflow analytics
   */
  async getWorkflowAnalytics(workflowId, dateRange = {}) {
    try {
      const matchStage = {
        workflowId: new mongoose.Types.ObjectId(workflowId)
      };

      if (dateRange.start || dateRange.end) {
        matchStage.createdAt = {};
        if (dateRange.start) matchStage.createdAt.$gte = dateRange.start;
        if (dateRange.end) matchStage.createdAt.$lte = dateRange.end;
      }

      const analytics = await Request.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            avgProcessingTime: {
              $avg: {
                $cond: [
                  { $ne: ['$completedAt', null] },
                  { $subtract: ['$completedAt', '$createdAt'] },
                  null
                ]
              }
            }
          }
        }
      ]);

      // Calculate step-level analytics
      const stepAnalytics = await this.getStepAnalytics(workflowId, dateRange);

      return {
        workflowId,
        dateRange,
        statusBreakdown: analytics,
        stepAnalytics,
        totalRequests: analytics.reduce((sum, item) => sum + item.count, 0)
      };
    } catch (error) {
      console.error('Error getting workflow analytics:', error);
      throw error;
    }
  }

  /**
   * Get step-level analytics for a workflow
   * @param {String} workflowId - Workflow ID
   * @param {Object} dateRange - Date range for analytics
   * @returns {Array} Step analytics
   */
  async getStepAnalytics(workflowId, dateRange = {}) {
    try {
      const matchStage = {
        workflowId: new mongoose.Types.ObjectId(workflowId),
        'approvalHistory.0': { $exists: true }
      };

      if (dateRange.start || dateRange.end) {
        matchStage.createdAt = {};
        if (dateRange.start) matchStage.createdAt.$gte = dateRange.start;
        if (dateRange.end) matchStage.createdAt.$lte = dateRange.end;
      }

      const stepAnalytics = await Request.aggregate([
        { $match: matchStage },
        { $unwind: '$approvalHistory' },
        {
          $group: {
            _id: {
              stepId: '$approvalHistory.stepId',
              status: '$approvalHistory.status'
            },
            count: { $sum: 1 },
            avgApprovalTime: {
              $avg: {
                $subtract: ['$approvalHistory.timestamp', '$createdAt']
              }
            }
          }
        },
        {
          $group: {
            _id: '$_id.stepId',
            statusBreakdown: {
              $push: {
                status: '$_id.status',
                count: '$count',
                avgApprovalTime: '$avgApprovalTime'
              }
            },
            totalProcessed: { $sum: '$count' }
          }
        }
      ]);

      return stepAnalytics;
    } catch (error) {
      console.error('Error getting step analytics:', error);
      throw error;
    }
  }
}

module.exports = new WorkflowEngine();