const express = require('express');
const { Workflow, User } = require('../models');
const { authenticate, authorize } = require('../middleware/auth');
const { validateWorkflow, validateWorkflowUpdate } = require('../middleware/validation');

const router = express.Router();

// Apply authentication to all workflow routes
router.use(authenticate);

/**
 * GET /api/workflows
 * Get all workflows with optional filtering
 */
router.get('/', async (req, res) => {
  try {
    const {
      requestType,
      isActive,
      isTemplate,
      createdBy,
      page = 1,
      limit = 10,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    // Build query
    const query = {};
    if (requestType) query.requestType = requestType;
    if (isActive !== undefined) query.isActive = isActive === 'true';
    if (isTemplate !== undefined) query.isTemplate = isTemplate === 'true';
    if (createdBy) query.createdBy = createdBy;

    // Calculate pagination
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortDirection = sortOrder === 'desc' ? -1 : 1;

    // Execute query
    const workflows = await Workflow.find(query)
      .populate('createdBy', 'firstName lastName email')
      .populate('steps.approverIds', 'firstName lastName email role')
      .populate('steps.escalationUserId', 'firstName lastName email')
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Workflow.countDocuments(query);

    res.json({
      success: true,
      data: {
        workflows,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Error fetching workflows:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch workflows',
      error: error.message
    });
  }
});

/**
 * GET /api/workflows/request-types
 * Get all available request types
 */
router.get('/request-types', async (req, res) => {
  try {
    // Get distinct request types from workflows
    const requestTypes = await Workflow.distinct('requestType', { isActive: true });
    
    // Default request types if no workflows exist
    const defaultTypes = ['leave', 'it_access', 'reimbursement', 'asset_allocation', 'other'];
    
    const availableTypes = requestTypes.length > 0 ? requestTypes : defaultTypes;
    
    res.json({
      success: true,
      data: {
        types: availableTypes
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
 * GET /api/workflows/templates
 * Get all template workflows
 */
router.get('/templates', async (req, res) => {
  try {
    const templates = await Workflow.findTemplates();
    
    res.json({
      success: true,
      data: templates
    });
  } catch (error) {
    console.error('Error fetching workflow templates:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch workflow templates',
      error: error.message
    });
  }
});

/**
 * GET /api/workflows/request-types/:type
 * Get workflows for a specific request type
 */
router.get('/request-types/:type', async (req, res) => {
  try {
    const { type } = req.params;
    const { activeOnly = 'true' } = req.query;
    
    const workflows = await Workflow.findByRequestType(type, activeOnly === 'true');
    
    res.json({
      success: true,
      data: workflows
    });
  } catch (error) {
    console.error('Error fetching workflows by request type:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch workflows for request type',
      error: error.message
    });
  }
});

/**
 * GET /api/workflows/:id
 * Get a specific workflow by ID
 */
router.get('/:id', async (req, res) => {
  try {
    const workflow = await Workflow.findById(req.params.id)
      .populate('createdBy', 'firstName lastName email')
      .populate('steps.approverIds', 'firstName lastName email role department')
      .populate('steps.escalationUserId', 'firstName lastName email');

    if (!workflow) {
      return res.status(404).json({
        success: false,
        message: 'Workflow not found'
      });
    }

    res.json({
      success: true,
      data: workflow
    });
  } catch (error) {
    console.error('Error fetching workflow:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch workflow',
      error: error.message
    });
  }
});

/**
 * POST /api/workflows
 * Create a new workflow (admin only)
 */
router.post('/', authorize('admin'), validateWorkflow, async (req, res) => {
  try {
    const workflowData = {
      ...req.body,
      createdBy: req.user.id
    };

    const workflow = new Workflow(workflowData);
    await workflow.save();

    // Populate the created workflow
    await workflow.populate('createdBy', 'firstName lastName email');
    await workflow.populate('steps.approverIds', 'firstName lastName email role');
    await workflow.populate('steps.escalationUserId', 'firstName lastName email');

    res.status(201).json({
      success: true,
      message: 'Workflow created successfully',
      data: workflow
    });
  } catch (error) {
    console.error('Error creating workflow:', error);
    
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        success: false,
        message: 'Validation error',
        errors: Object.values(error.errors).map(err => err.message)
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to create workflow',
      error: error.message
    });
  }
});

/**
 * PUT /api/workflows/:id
 * Update a workflow (admin only)
 */
router.put('/:id', authorize('admin'), validateWorkflowUpdate, async (req, res) => {
  try {
    const workflow = await Workflow.findById(req.params.id);

    if (!workflow) {
      return res.status(404).json({
        success: false,
        message: 'Workflow not found'
      });
    }

    // Update workflow fields
    Object.assign(workflow, req.body);
    await workflow.save();

    // Populate the updated workflow
    await workflow.populate('createdBy', 'firstName lastName email');
    await workflow.populate('steps.approverIds', 'firstName lastName email role');
    await workflow.populate('steps.escalationUserId', 'firstName lastName email');

    res.json({
      success: true,
      message: 'Workflow updated successfully',
      data: workflow
    });
  } catch (error) {
    console.error('Error updating workflow:', error);
    
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        success: false,
        message: 'Validation error',
        errors: Object.values(error.errors).map(err => err.message)
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to update workflow',
      error: error.message
    });
  }
});

/**
 * DELETE /api/workflows/:id
 * Delete a workflow (admin only)
 */
router.delete('/:id', authorize('admin'), async (req, res) => {
  try {
    const workflow = await Workflow.findById(req.params.id);

    if (!workflow) {
      return res.status(404).json({
        success: false,
        message: 'Workflow not found'
      });
    }

    // Check if workflow is being used by any requests
    const Request = require('../models/Request');
    const requestCount = await Request.countDocuments({ workflowId: workflow._id });

    if (requestCount > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete workflow. It is currently used by ${requestCount} request(s). Consider deactivating instead.`
      });
    }

    await Workflow.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'Workflow deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting workflow:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete workflow',
      error: error.message
    });
  }
});

/**
 * PATCH /api/workflows/:id/activate
 * Activate a workflow (admin only)
 */
router.patch('/:id/activate', authorize('admin'), async (req, res) => {
  try {
    const workflow = await Workflow.findById(req.params.id);

    if (!workflow) {
      return res.status(404).json({
        success: false,
        message: 'Workflow not found'
      });
    }

    workflow.isActive = true;
    await workflow.save();

    res.json({
      success: true,
      message: 'Workflow activated successfully',
      data: workflow
    });
  } catch (error) {
    console.error('Error activating workflow:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to activate workflow',
      error: error.message
    });
  }
});

/**
 * PATCH /api/workflows/:id/deactivate
 * Deactivate a workflow (admin only)
 */
router.patch('/:id/deactivate', authorize('admin'), async (req, res) => {
  try {
    const workflow = await Workflow.findById(req.params.id);

    if (!workflow) {
      return res.status(404).json({
        success: false,
        message: 'Workflow not found'
      });
    }

    workflow.isActive = false;
    await workflow.save();

    res.json({
      success: true,
      message: 'Workflow deactivated successfully',
      data: workflow
    });
  } catch (error) {
    console.error('Error deactivating workflow:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to deactivate workflow',
      error: error.message
    });
  }
});

/**
 * POST /api/workflows/:id/clone
 * Clone a workflow (admin only)
 */
router.post('/:id/clone', authorize('admin'), async (req, res) => {
  try {
    const originalWorkflow = await Workflow.findById(req.params.id);

    if (!originalWorkflow) {
      return res.status(404).json({
        success: false,
        message: 'Workflow not found'
      });
    }

    const { name } = req.body;
    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'New workflow name is required'
      });
    }

    const clonedWorkflow = originalWorkflow.clone(name);
    clonedWorkflow.createdBy = req.user.id;
    await clonedWorkflow.save();

    // Populate the cloned workflow
    await clonedWorkflow.populate('createdBy', 'firstName lastName email');
    await clonedWorkflow.populate('steps.approverIds', 'firstName lastName email role');
    await clonedWorkflow.populate('steps.escalationUserId', 'firstName lastName email');

    res.status(201).json({
      success: true,
      message: 'Workflow cloned successfully',
      data: clonedWorkflow
    });
  } catch (error) {
    console.error('Error cloning workflow:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to clone workflow',
      error: error.message
    });
  }
});

/**
 * GET /api/workflows/:id/steps
 * Get workflow steps with approver details
 */
router.get('/:id/steps', async (req, res) => {
  try {
    const workflow = await Workflow.findById(req.params.id)
      .populate('steps.approverIds', 'firstName lastName email role department')
      .populate('steps.escalationUserId', 'firstName lastName email');

    if (!workflow) {
      return res.status(404).json({
        success: false,
        message: 'Workflow not found'
      });
    }

    res.json({
      success: true,
      data: {
        workflowId: workflow._id,
        workflowName: workflow.name,
        steps: workflow.steps
      }
    });
  } catch (error) {
    console.error('Error fetching workflow steps:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch workflow steps',
      error: error.message
    });
  }
});

/**
 * POST /api/workflows/:id/test
 * Test workflow with sample request data (admin only)
 */
router.post('/:id/test', authorize('admin'), async (req, res) => {
  try {
    const workflow = await Workflow.findById(req.params.id);

    if (!workflow) {
      return res.status(404).json({
        success: false,
        message: 'Workflow not found'
      });
    }

    const { requestData } = req.body;
    if (!requestData) {
      return res.status(400).json({
        success: false,
        message: 'Request data is required for testing'
      });
    }

    // Test workflow routing
    const firstStep = workflow.getFirstStep();
    const conditionalStepId = workflow.evaluateConditions(requestData);
    const targetStep = conditionalStepId ? workflow.getStepById(conditionalStepId) : firstStep;

    // Get approvers for the target step
    const approvers = await workflow.getStepApprovers(targetStep._id, requestData);

    res.json({
      success: true,
      data: {
        workflowId: workflow._id,
        workflowName: workflow.name,
        firstStep,
        conditionalRouting: !!conditionalStepId,
        targetStep,
        approvers: approvers.map(approver => ({
          id: approver._id,
          name: approver.getFullName(),
          email: approver.email,
          role: approver.role,
          department: approver.department
        }))
      }
    });
  } catch (error) {
    console.error('Error testing workflow:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to test workflow',
      error: error.message
    });
  }
});

module.exports = router;