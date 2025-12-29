const express = require('express');
const { Request, User } = require('../models');
const { authenticate, authorize } = require('../middleware/auth');
const workflowEngine = require('../services/workflowEngine');
const notificationService = require('../services/notificationService');
const websocketService = require('../services/websocketService');

const router = express.Router();

// Apply authentication to all approval routes
router.use(authenticate);

/**
 * GET /api/approvals/pending
 * Get requests pending approval for the current user
 */
router.get('/pending', authorize(['manager', 'admin']), async (req, res) => {
  try {
    const { page = 1, limit = 10, requestType, priority, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const pendingApprovals = await workflowEngine.getPendingApprovals(req.user.id, {
      limit: parseInt(limit),
      skip,
      requestType,
      priority
    });

    // Sort results if needed
    if (sortBy && pendingApprovals.requests) {
      const sortDirection = sortOrder === 'desc' ? -1 : 1;
      pendingApprovals.requests.sort((a, b) => {
        if (sortBy === 'createdAt') {
          return (new Date(a.createdAt) - new Date(b.createdAt)) * sortDirection;
        }
        if (sortBy === 'priority') {
          const priorityOrder = { urgent: 4, high: 3, medium: 2, low: 1 };
          return (priorityOrder[a.priority] - priorityOrder[b.priority]) * sortDirection;
        }
        return 0;
      });
    }

    res.json({
      success: true,
      data: {
        requests: pendingApprovals.requests,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: pendingApprovals.total,
          pages: Math.ceil(pendingApprovals.total / parseInt(limit)),
          hasMore: pendingApprovals.hasMore
        }
      }
    });
  } catch (error) {
    console.error('Error fetching pending approvals:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch pending approvals',
      error: error.message
    });
  }
});

/**
 * POST /api/approvals/:requestId/approve
 * Approve a specific request
 */
router.post('/:requestId/approve', authorize(['manager', 'admin']), async (req, res) => {
  try {
    const { requestId } = req.params;
    const { comments } = req.body;
    
    // Validate request exists and user can approve it
    const request = await Request.findById(requestId)
      .populate('requesterId', 'firstName lastName email')
      .populate('workflowId');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    // Process the approval
    const result = await workflowEngine.processApproval(
      requestId,
      req.user.id,
      'approve',
      comments
    );

    // Send notification about approval
    try {
      await notificationService.notifyRequestStatusChange(
        result.request,
        req.user.id,
        request.status,
        result.request.status
      );

      // Send real-time update
      const affectedUsers = [result.request.requesterId.toString()];
      websocketService.sendRequestStatusUpdate(
        requestId,
        result.request.status,
        affectedUsers
      );
    } catch (notificationError) {
      console.error('Error sending approval notification:', notificationError);
      // Don't fail the approval if notification fails
    }

    res.json({
      success: true,
      message: 'Request approved successfully',
      data: {
        requestId,
        action: 'approved',
        comments,
        approvedBy: {
          id: req.user.id,
          name: req.user.firstName + ' ' + req.user.lastName,
          email: req.user.email
        },
        timestamp: new Date(),
        nextAction: result.nextAction,
        request: {
          id: result.request._id,
          status: result.request.status,
          currentStepId: result.request.currentStepId
        }
      }
    });
  } catch (error) {
    console.error('Error approving request:', error);
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * POST /api/approvals/:requestId/reject
 * Reject a specific request
 */
router.post('/:requestId/reject', authorize(['manager', 'admin']), async (req, res) => {
  try {
    const { requestId } = req.params;
    const { comments } = req.body;
    
    // Validate comments are provided for rejection (Requirement 3.3)
    if (!comments || comments.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Comments are required when rejecting a request',
        error: 'REJECTION_COMMENT_REQUIRED'
      });
    }

    // Validate request exists
    const request = await Request.findById(requestId)
      .populate('requesterId', 'firstName lastName email')
      .populate('workflowId');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    // Process the rejection
    const result = await workflowEngine.processApproval(
      requestId,
      req.user.id,
      'reject',
      comments
    );

    // Send notification about rejection
    try {
      await notificationService.notifyRequestStatusChange(
        result.request,
        req.user.id,
        request.status,
        result.request.status
      );

      // Send real-time update
      const affectedUsers = [result.request.requesterId.toString()];
      websocketService.sendRequestStatusUpdate(
        requestId,
        result.request.status,
        affectedUsers
      );
    } catch (notificationError) {
      console.error('Error sending rejection notification:', notificationError);
      // Don't fail the rejection if notification fails
    }

    res.json({
      success: true,
      message: 'Request rejected successfully',
      data: {
        requestId,
        action: 'rejected',
        comments,
        rejectedBy: {
          id: req.user.id,
          name: req.user.firstName + ' ' + req.user.lastName,
          email: req.user.email
        },
        timestamp: new Date(),
        nextAction: result.nextAction,
        request: {
          id: result.request._id,
          status: result.request.status,
          currentStepId: result.request.currentStepId
        }
      }
    });
  } catch (error) {
    console.error('Error rejecting request:', error);
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

/**
 * GET /api/approvals/:requestId/history
 * Get approval history for a specific request
 */
router.get('/:requestId/history', async (req, res) => {
  try {
    const { requestId } = req.params;
    
    const request = await Request.findById(requestId)
      .populate('approvalHistory.approverId', 'firstName lastName email role')
      .populate('requesterId', 'firstName lastName email');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    // Check if user can view this request
    if (!request.canUserView(req.user.id, req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to view this request'
      });
    }

    // Format approval history with additional details
    const approvalHistory = request.approvalHistory.map(approval => ({
      id: approval._id,
      stepId: approval.stepId,
      approver: {
        id: approval.approverId._id,
        name: approval.approverId.firstName + ' ' + approval.approverId.lastName,
        email: approval.approverId.email,
        role: approval.approverId.role
      },
      status: approval.status,
      comments: approval.comments,
      timestamp: approval.timestamp,
      isRequired: approval.isRequired
    })).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    res.json({
      success: true,
      data: {
        requestId,
        requestNumber: request.requestNumber,
        requester: {
          id: request.requesterId._id,
          name: request.requesterId.firstName + ' ' + request.requesterId.lastName,
          email: request.requesterId.email
        },
        currentStatus: request.status,
        approvalHistory,
        totalApprovals: approvalHistory.length,
        pendingApprovals: approvalHistory.filter(a => a.status === 'pending').length,
        completedApprovals: approvalHistory.filter(a => a.status !== 'pending').length
      }
    });
  } catch (error) {
    console.error('Error fetching approval history:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch approval history',
      error: error.message
    });
  }
});

/**
 * GET /api/approvals/history
 * Get approval history for the current user (requests they have approved/rejected)
 */
router.get('/history', authorize(['manager', 'admin']), async (req, res) => {
  try {
    const { page = 1, limit = 10, status, requestType, dateFrom, dateTo } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    // Build aggregation pipeline to find requests where user has approval history
    const matchStage = {
      'approvalHistory.approverId': req.user.id
    };

    if (status) {
      matchStage['approvalHistory.status'] = status;
    }

    if (requestType) {
      matchStage.type = requestType;
    }

    if (dateFrom || dateTo) {
      matchStage.createdAt = {};
      if (dateFrom) matchStage.createdAt.$gte = new Date(dateFrom);
      if (dateTo) matchStage.createdAt.$lte = new Date(dateTo);
    }

    const requests = await Request.find(matchStage)
      .populate('requesterId', 'firstName lastName email')
      .populate('approvalHistory.approverId', 'firstName lastName email role')
      .sort({ 'approvalHistory.timestamp': -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Request.countDocuments(matchStage);

    // Filter and format the approval history for this user
    const userApprovalHistory = requests.map(request => {
      const userApprovals = request.approvalHistory.filter(
        approval => approval.approverId._id.toString() === req.user.id.toString()
      );

      return {
        requestId: request._id,
        requestNumber: request.requestNumber,
        requestTitle: request.title,
        requestType: request.type,
        requestStatus: request.status,
        requester: {
          id: request.requesterId._id,
          name: request.requesterId.firstName + ' ' + request.requesterId.lastName,
          email: request.requesterId.email
        },
        myApprovals: userApprovals.map(approval => ({
          id: approval._id,
          stepId: approval.stepId,
          status: approval.status,
          comments: approval.comments,
          timestamp: approval.timestamp,
          isRequired: approval.isRequired
        }))
      };
    });

    res.json({
      success: true,
      data: {
        approvalHistory: userApprovalHistory,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Error fetching user approval history:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch approval history',
      error: error.message
    });
  }
});

/**
 * POST /api/approvals/:requestId/bulk-approve
 * Bulk approve multiple steps for a request (if user has permission)
 */
router.post('/:requestId/bulk-approve', authorize(['admin']), async (req, res) => {
  try {
    const { requestId } = req.params;
    const { comments, stepIds } = req.body;

    if (!stepIds || !Array.isArray(stepIds) || stepIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Step IDs array is required for bulk approval'
      });
    }

    const request = await Request.findById(requestId)
      .populate('workflowId');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    const results = [];
    let hasErrors = false;

    // Process each step approval
    for (const stepId of stepIds) {
      try {
        // Temporarily set current step for approval processing
        const originalStepId = request.currentStepId;
        request.currentStepId = stepId;
        
        const result = await workflowEngine.processApproval(
          requestId,
          req.user.id,
          'approve',
          comments
        );

        results.push({
          stepId,
          success: true,
          result
        });
      } catch (error) {
        hasErrors = true;
        results.push({
          stepId,
          success: false,
          error: error.message
        });
      }
    }

    res.json({
      success: !hasErrors,
      message: hasErrors ? 'Bulk approval completed with some errors' : 'Bulk approval completed successfully',
      data: {
        requestId,
        results,
        totalSteps: stepIds.length,
        successfulSteps: results.filter(r => r.success).length,
        failedSteps: results.filter(r => !r.success).length
      }
    });
  } catch (error) {
    console.error('Error processing bulk approval:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to process bulk approval',
      error: error.message
    });
  }
});

module.exports = router;