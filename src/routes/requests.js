const express = require('express');
const { Request, User, Workflow } = require('../models');
const { authenticate, authorize } = require('../middleware/auth');
const workflowEngine = require('../services/workflowEngine');
const mongoose = require('mongoose');

const router = express.Router();

// Apply authentication to all request routes
router.use(authenticate);

/**
 * GET /api/requests/request-types
 * Get available request types from workflows
 */
router.get('/request-types', async (req, res) => {
  try {
    // Get distinct request types from active workflows
    const workflows = await Workflow.find({ isActive: true }).distinct('requestType');
    
    // Fallback to default types if no workflows found
    const defaultTypes = ['leave', 'it_access', 'reimbursement', 'asset_allocation', 'other'];
    const availableTypes = workflows.length > 0 ? workflows : defaultTypes;

    res.json({
      success: true,
      data: {
        types: availableTypes,
        source: workflows.length > 0 ? 'workflows' : 'default'
      }
    });
  } catch (error) {
    console.error('Error fetching request types:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch request types',
      error: error.message
    });
  }
});

/**
 * GET /api/requests
 * Get requests with filtering and pagination
 */
router.get('/', async (req, res) => {
  try {
    const {
      status,
      type,
      page = 1,
      limit = 10,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    // Build query based on user role
    const query = {};
    
    if (req.user.role === 'employee') {
      query.requesterId = req.user.id;
    }
    // Managers and admins can see all requests for now
    
    if (status) query.status = status;
    if (type) query.type = type;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortDirection = sortOrder === 'desc' ? -1 : 1;

    const requests = await Request.find(query)
      .populate('requesterId', 'firstName lastName email')
      .populate('workflowId', 'name description')
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Request.countDocuments(query);

    res.json({
      success: true,
      data: {
        requests,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Error fetching requests:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch requests',
      error: error.message
    });
  }
});

/**
 * POST /api/requests
 * Create a new request with workflow assignment
 */
router.post('/', async (req, res) => {
  try {
    const requestData = {
      ...req.body,
      requesterId: req.user.id
    };

    // Generate request number if not provided
    if (!requestData.requestNumber) {
      const year = new Date().getFullYear();
      const count = await Request.countDocuments({
        createdAt: {
          $gte: new Date(year, 0, 1),
          $lt: new Date(year + 1, 0, 1)
        }
      });
      
      const sequence = (count + 1).toString().padStart(6, '0');
      requestData.requestNumber = `REQ-${year}-${sequence}`;
    }

    // Initialize workflow for the request
    let workflowAssignment;
    try {
      workflowAssignment = await workflowEngine.initializeRequestWorkflow(requestData);
    } catch (workflowError) {
      console.warn('Workflow initialization failed, creating request without workflow:', workflowError.message);
      // Continue without workflow if workflow engine fails
      workflowAssignment = {
        workflowId: null,
        currentStepId: null,
        step: null,
        approvers: []
      };
    }

    // Create the request with workflow assignment
    const request = new Request({
      ...requestData,
      workflowId: workflowAssignment.workflowId,
      currentStepId: workflowAssignment.currentStepId,
      status: 'pending'
    });

    await request.save();

    res.status(201).json({
      success: true,
      message: 'Request created successfully',
      data: {
        request,
        workflowAssignment: {
          step: workflowAssignment.step,
          approvers: workflowAssignment.approvers
        }
      }
    });
  } catch (error) {
    console.error('Error creating request:', error);
    
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        success: false,
        message: 'Validation error',
        errors: Object.values(error.errors).map(err => err.message)
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to create request',
      error: error.message
    });
  }
});

/**
 * POST /api/requests/:id/approve
 * Approve a request step
 */
router.post('/:id/approve', authorize('manager', 'admin'), async (req, res) => {
  try {
    const { comments } = req.body;
    
    const result = await workflowEngine.processApproval(
      req.params.id,
      req.user.id,
      'approve',
      comments
    );

    res.json({
      success: true,
      message: 'Request approved successfully',
      data: result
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
 * POST /api/requests/:id/reject
 * Reject a request step
 */
router.post('/:id/reject', authorize('manager', 'admin'), async (req, res) => {
  try {
    const { comments } = req.body;
    
    if (!comments || comments.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Comments are required when rejecting a request'
      });
    }

    const result = await workflowEngine.processApproval(
      req.params.id,
      req.user.id,
      'reject',
      comments
    );

    res.json({
      success: true,
      message: 'Request rejected successfully',
      data: result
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
 * GET /api/requests/approval-queue
 * Get requests pending approval for the current user (alias for pending-approvals)
 */
router.get('/approval-queue', authorize('manager', 'admin'), async (req, res) => {
  try {
    const { page = 1, limit = 10, requestType } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const pendingApprovals = await workflowEngine.getPendingApprovals(req.user.id, {
      limit: parseInt(limit),
      skip,
      requestType
    });

    res.json({
      success: true,
      data: {
        requests: pendingApprovals.requests,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: pendingApprovals.total,
          hasMore: pendingApprovals.hasMore
        }
      }
    });
  } catch (error) {
    console.error('Error fetching approval queue:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch approval queue',
      error: error.message
    });
  }
});

/**
 * GET /api/requests/pending-approvals
 * Get requests pending approval for the current user
 */
router.get('/pending-approvals', authorize('manager', 'admin'), async (req, res) => {
  try {
    const { page = 1, limit = 10, requestType } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    const pendingApprovals = await workflowEngine.getPendingApprovals(req.user.id, {
      limit: parseInt(limit),
      skip,
      requestType
    });

    res.json({
      success: true,
      data: {
        requests: pendingApprovals.requests,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: pendingApprovals.total,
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
 * GET /api/requests/pending-actions
 * Get requests requiring action from the current user
 */
router.get('/pending-actions', authenticate, async (req, res) => {
  try {
    const userId = req.user.userId;
    const userRole = req.user.role;
    
    let matchCriteria = {
      status: 'pending'
    };

    // For employees, only show their own requests
    if (userRole === 'employee') {
      matchCriteria.requesterId = new mongoose.Types.ObjectId(userId);
    }
    // For managers and admins, show requests they need to approve
    else {
      // Find requests where the current step requires approval from this user
      // This is a simplified version - in a real system you'd check workflow steps
      matchCriteria = {
        $or: [
          { requesterId: new mongoose.Types.ObjectId(userId), status: 'pending' },
          { status: 'pending' } // Simplified - should check workflow approval requirements
        ]
      };
    }

    const requests = await Request.find(matchCriteria)
      .sort({ createdAt: -1 })
      .limit(20);

    res.json({
      success: true,
      data: {
        requests,
        total: requests.length
      }
    });
  } catch (error) {
    console.error('Error fetching pending actions:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch pending actions',
      error: error.message
    });
  }
});

/**
 * GET /api/requests/:id
 * Get a specific request by ID
 */
router.get('/:id', async (req, res) => {
  try {
    const request = await Request.findById(req.params.id)
      .populate('requesterId', 'firstName lastName email')
      .populate('workflowId', 'name description')
      .populate('approvalHistory.approverId', 'firstName lastName email');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    // Check if user has permission to view this request
    if (req.user.role === 'employee' && request.requesterId._id.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    res.json({
      success: true,
      request: {
        ...request.toObject(),
        requester: request.requesterId
      }
    });
  } catch (error) {
    console.error('Error fetching request:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch request',
      error: error.message
    });
  }
});

/**
 * PUT /api/requests/:id
 * Update a request (only if pending and owned by user)
 */
router.put('/:id', async (req, res) => {
  try {
    const request = await Request.findById(req.params.id);

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    // Check if user owns this request
    if (request.requesterId.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    // Check if request can be edited
    if (request.status !== 'pending') {
      return res.status(400).json({
        success: false,
        message: 'Only pending requests can be edited'
      });
    }

    // Update request
    const updatedRequest = await Request.findByIdAndUpdate(
      req.params.id,
      { ...req.body, updatedAt: new Date() },
      { new: true, runValidators: true }
    ).populate('requesterId', 'firstName lastName email')
     .populate('workflowId', 'name description');

    res.json({
      success: true,
      message: 'Request updated successfully',
      request: updatedRequest
    });
  } catch (error) {
    console.error('Error updating request:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update request',
      error: error.message
    });
  }
});

/**
 * GET /api/requests/approval-history
 * Get approval history for the current user
 */
router.get('/approval-history', authorize('manager', 'admin'), async (req, res) => {
  try {
    const {
      action,
      dateRange = '30',
      requestType,
      page = 1,
      limit = 20
    } = req.query;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    
    // Build date filter
    let dateFilter = {};
    if (dateRange !== 'all') {
      const daysAgo = parseInt(dateRange);
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - daysAgo);
      dateFilter = { createdAt: { $gte: startDate } };
    }

    // Build aggregation pipeline
    const pipeline = [
      {
        $match: {
          ...dateFilter,
          ...(requestType && requestType !== 'all' ? { type: requestType } : {}),
          'approvalHistory': {
            $elemMatch: {
              approverId: new mongoose.Types.ObjectId(req.user.id),
              ...(action && action !== 'all' ? { status: action } : {})
            }
          }
        }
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
      },
      {
        $unwind: '$approvalHistory'
      },
      {
        $match: {
          'approvalHistory.approverId': new mongoose.Types.ObjectId(req.user.id),
          ...(action && action !== 'all' ? { 'approvalHistory.status': action } : {})
        }
      },
      {
        $project: {
          requestId: '$_id',
          requestTitle: '$title',
          requestNumber: '$requestNumber',
          requestType: '$type',
          requesterName: {
            $concat: ['$requester.firstName', ' ', '$requester.lastName']
          },
          action: '$approvalHistory.status',
          comment: '$approvalHistory.comments',
          timestamp: '$approvalHistory.timestamp',
          currentStatus: '$status',
          finalOutcome: {
            $cond: {
              if: { $in: ['$status', ['completed', 'approved', 'rejected']] },
              then: '$status',
              else: null
            }
          }
        }
      },
      {
        $sort: { timestamp: -1 }
      }
    ];

    // Get total count
    const countPipeline = [...pipeline, { $count: 'total' }];
    const countResult = await Request.aggregate(countPipeline);
    const total = countResult.length > 0 ? countResult[0].total : 0;

    // Get paginated results
    const historyPipeline = [
      ...pipeline,
      { $skip: skip },
      { $limit: parseInt(limit) }
    ];
    
    const history = await Request.aggregate(historyPipeline);

    res.json({
      success: true,
      data: {
        history,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          totalPages: Math.ceil(total / parseInt(limit))
        }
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
 * POST /api/requests/bulk-approve
 * Bulk approve multiple requests
 */
router.post('/bulk-approve', authorize('manager', 'admin'), async (req, res) => {
  try {
    const { requestIds, comment = 'Bulk approval' } = req.body;
    
    if (!requestIds || !Array.isArray(requestIds) || requestIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Request IDs array is required'
      });
    }

    const results = [];
    const errors = [];

    for (const requestId of requestIds) {
      try {
        const result = await workflowEngine.processApproval(
          requestId,
          req.user.id,
          'approve',
          comment
        );
        results.push({ requestId, success: true, result });
      } catch (error) {
        errors.push({ requestId, error: error.message });
      }
    }

    res.json({
      success: true,
      message: `Processed ${results.length} approvals, ${errors.length} errors`,
      data: {
        successful: results,
        failed: errors,
        summary: {
          total: requestIds.length,
          successful: results.length,
          failed: errors.length
        }
      }
    });
  } catch (error) {
    console.error('Error in bulk approval:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to process bulk approval',
      error: error.message
    });
  }
});

/**
 * POST /api/requests/bulk-reject
 * Bulk reject multiple requests
 */
router.post('/bulk-reject', authorize('manager', 'admin'), async (req, res) => {
  try {
    const { requestIds, comment } = req.body;
    
    if (!requestIds || !Array.isArray(requestIds) || requestIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Request IDs array is required'
      });
    }

    if (!comment || comment.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Comment is required for bulk rejection'
      });
    }

    const results = [];
    const errors = [];

    for (const requestId of requestIds) {
      try {
        const result = await workflowEngine.processApproval(
          requestId,
          req.user.id,
          'reject',
          comment
        );
        results.push({ requestId, success: true, result });
      } catch (error) {
        errors.push({ requestId, error: error.message });
      }
    }

    res.json({
      success: true,
      message: `Processed ${results.length} rejections, ${errors.length} errors`,
      data: {
        successful: results,
        failed: errors,
        summary: {
          total: requestIds.length,
          successful: results.length,
          failed: errors.length
        }
      }
    });
  } catch (error) {
    console.error('Error in bulk rejection:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to process bulk rejection',
      error: error.message
    });
  }
});

module.exports = router;