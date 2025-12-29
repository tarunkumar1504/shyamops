const express = require('express');
const { User } = require('../models');
const { authenticate, authorize } = require('../middleware/auth');
const bcrypt = require('bcryptjs');

const router = express.Router();

// Apply authentication to all user routes
router.use(authenticate);

/**
 * GET /api/users
 * Get all users (admin only)
 */
router.get('/', authorize('admin'), async (req, res) => {
  try {
    const {
      role,
      department,
      isActive,
      page = 1,
      limit = 50,
      sortBy = 'createdAt',
      sortOrder = 'desc'
    } = req.query;

    // Build query
    const query = {};
    if (role) query.role = role;
    if (department) query.department = department;
    if (isActive !== undefined) query.isActive = isActive === 'true';

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const sortDirection = sortOrder === 'desc' ? -1 : 1;

    const users = await User.find(query)
      .select('-password') // Exclude password field
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await User.countDocuments(query);

    res.json({
      success: true,
      data: {
        users,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          totalPages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch users',
      error: error.message
    });
  }
});

/**
 * GET /api/users/notification-preferences
 * Get current user's notification preferences
 */
router.get('/notification-preferences', async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('notificationPreferences');
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Ensure default structure if preferences don't exist
    const defaultPreferences = {
      global: {
        email: true,
        inApp: true,
        sms: false
      },
      types: {
        request_created: { email: true, inApp: true, sms: false },
        approval_required: { email: true, inApp: true, sms: false },
        status_changed: { email: true, inApp: true, sms: false },
        comment_added: { email: false, inApp: true, sms: false },
        request_approved: { email: true, inApp: true, sms: false },
        request_rejected: { email: true, inApp: true, sms: false }
      }
    };

    const preferences = user.notificationPreferences || defaultPreferences;

    res.json({
      success: true,
      data: { preferences }
    });
  } catch (error) {
    console.error('Error fetching notification preferences:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch notification preferences',
      error: error.message
    });
  }
});

/**
 * PUT /api/users/notification-preferences
 * Update current user's notification preferences
 */
router.put('/notification-preferences', async (req, res) => {
  try {
    const { global, types } = req.body;

    if (!global && !types) {
      return res.status(400).json({
        success: false,
        message: 'Either global or types preferences must be provided'
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Initialize notification preferences if they don't exist
    if (!user.notificationPreferences) {
      user.notificationPreferences = {
        global: { email: true, inApp: true, sms: false },
        types: {}
      };
    }

    // Update global preferences
    if (global) {
      user.notificationPreferences.global = {
        email: global.email !== undefined ? global.email : user.notificationPreferences.global?.email || true,
        inApp: global.inApp !== undefined ? global.inApp : user.notificationPreferences.global?.inApp || true,
        sms: global.sms !== undefined ? global.sms : user.notificationPreferences.global?.sms || false
      };
    }

    // Update type-specific preferences
    if (types) {
      if (!user.notificationPreferences.types) {
        user.notificationPreferences.types = {};
      }

      Object.keys(types).forEach(type => {
        if (!user.notificationPreferences.types[type]) {
          user.notificationPreferences.types[type] = {};
        }
        
        user.notificationPreferences.types[type] = {
          email: types[type].email !== undefined ? types[type].email : user.notificationPreferences.types[type].email || false,
          inApp: types[type].inApp !== undefined ? types[type].inApp : user.notificationPreferences.types[type].inApp || true,
          sms: types[type].sms !== undefined ? types[type].sms : user.notificationPreferences.types[type].sms || false
        };
      });
    }

    // Mark the nested object as modified for Mongoose
    user.markModified('notificationPreferences');
    await user.save();

    res.json({
      success: true,
      message: 'Notification preferences updated successfully',
      data: { preferences: user.notificationPreferences }
    });
  } catch (error) {
    console.error('Error updating notification preferences:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update notification preferences',
      error: error.message
    });
  }
});

/**
 * GET /api/users/dashboard-layout
 * Get current user's dashboard layout preferences
 */
router.get('/dashboard-layout', async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('dashboardLayout');
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      data: { layout: user.dashboardLayout || null }
    });
  } catch (error) {
    console.error('Error fetching dashboard layout:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard layout',
      error: error.message
    });
  }
});

/**
 * PUT /api/users/dashboard-layout
 * Update current user's dashboard layout preferences
 */
router.put('/dashboard-layout', async (req, res) => {
  try {
    const { layout } = req.body;

    if (!Array.isArray(layout)) {
      return res.status(400).json({
        success: false,
        message: 'Layout must be an array of widget configurations'
      });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Validate layout structure
    const validLayout = layout.every(widget => 
      widget.id && 
      widget.type && 
      widget.title && 
      typeof widget.order === 'number' &&
      widget.config && 
      typeof widget.config === 'object'
    );

    if (!validLayout) {
      return res.status(400).json({
        success: false,
        message: 'Invalid layout structure. Each widget must have id, type, title, order, and config properties'
      });
    }

    user.dashboardLayout = layout;
    user.markModified('dashboardLayout');
    await user.save();

    res.json({
      success: true,
      message: 'Dashboard layout updated successfully',
      data: { layout: user.dashboardLayout }
    });
  } catch (error) {
    console.error('Error updating dashboard layout:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update dashboard layout',
      error: error.message
    });
  }
});

/**
 * GET /api/users/managers
 * Get all managers and admins (for workflow configuration)
 */
router.get('/managers', authorize('admin', 'manager'), async (req, res) => {
  try {
    const managers = await User.find({
      role: { $in: ['manager', 'admin'] },
      isActive: true
    }).select('firstName lastName email role department');

    res.json({
      success: true,
      data: { managers }
    });
  } catch (error) {
    console.error('Error fetching managers:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch managers',
      error: error.message
    });
  }
});

/**
 * GET /api/users/:id
 * Get a specific user by ID
 */
router.get('/:id', authorize('admin', 'manager'), async (req, res) => {
  try {
    const user = await User.findById(req.params.id).select('-password');

    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Managers can only view users in their department or their direct reports
    if (req.user.role === 'manager') {
      if (user.department !== req.user.department && user.managerId?.toString() !== req.user.id) {
        return res.status(403).json({
          success: false,
          message: 'Access denied'
        });
      }
    }

    res.json({
      success: true,
      data: { user }
    });
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch user',
      error: error.message
    });
  }
});

/**
 * POST /api/users
 * Create a new user (admin only)
 */
router.post('/', authorize('admin'), async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      email,
      password = 'defaultPassword123',
      role = 'employee',
      department,
      managerId,
      isActive = true
    } = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User with this email already exists'
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const user = new User({
      firstName,
      lastName,
      email,
      password: hashedPassword,
      role,
      department,
      managerId,
      isActive
    });

    await user.save();

    // Return user without password
    const userResponse = user.toObject();
    delete userResponse.password;

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: { user: userResponse }
    });
  } catch (error) {
    console.error('Error creating user:', error);
    
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        success: false,
        message: 'Validation error',
        errors: Object.values(error.errors).map(err => err.message)
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to create user',
      error: error.message
    });
  }
});

/**
 * PUT /api/users/:id
 * Update a user (admin only)
 */
router.put('/:id', authorize('admin'), async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      email,
      role,
      department,
      managerId,
      isActive
    } = req.body;

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Check if email is being changed and if it's already taken
    if (email && email !== user.email) {
      const existingUser = await User.findOne({ email });
      if (existingUser) {
        return res.status(400).json({
          success: false,
          message: 'Email already in use by another user'
        });
      }
    }

    // Update user fields
    if (firstName !== undefined) user.firstName = firstName;
    if (lastName !== undefined) user.lastName = lastName;
    if (email !== undefined) user.email = email;
    if (role !== undefined) user.role = role;
    if (department !== undefined) user.department = department;
    if (managerId !== undefined) user.managerId = managerId;
    if (isActive !== undefined) user.isActive = isActive;

    await user.save();

    // Return user without password
    const userResponse = user.toObject();
    delete userResponse.password;

    res.json({
      success: true,
      message: 'User updated successfully',
      data: { user: userResponse }
    });
  } catch (error) {
    console.error('Error updating user:', error);
    
    if (error.name === 'ValidationError') {
      return res.status(400).json({
        success: false,
        message: 'Validation error',
        errors: Object.values(error.errors).map(err => err.message)
      });
    }

    res.status(500).json({
      success: false,
      message: 'Failed to update user',
      error: error.message
    });
  }
});

/**
 * PUT /api/users/:id/role
 * Update user role (admin only)
 */
router.put('/:id/role', authorize('admin'), async (req, res) => {
  try {
    const { role } = req.body;

    if (!['employee', 'manager', 'admin'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role specified'
      });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    user.role = role;
    await user.save();

    // Return user without password
    const userResponse = user.toObject();
    delete userResponse.password;

    res.json({
      success: true,
      message: 'User role updated successfully',
      data: { user: userResponse }
    });
  } catch (error) {
    console.error('Error updating user role:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update user role',
      error: error.message
    });
  }
});

/**
 * DELETE /api/users/:id
 * Delete a user (admin only)
 */
router.delete('/:id', authorize('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Check if user has any pending requests
    const Request = require('../models/Request');
    const pendingRequests = await Request.countDocuments({
      requesterId: user._id,
      status: { $in: ['pending', 'in_progress'] }
    });

    if (pendingRequests > 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot delete user. They have ${pendingRequests} pending request(s). Consider deactivating instead.`
      });
    }

    await User.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: 'User deleted successfully'
    });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete user',
      error: error.message
    });
  }
});

/**
 * POST /api/users/bulk-import
 * Bulk import users from CSV data (admin only)
 */
router.post('/bulk-import', authorize('admin'), async (req, res) => {
  try {
    const { users } = req.body;

    if (!Array.isArray(users) || users.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Users array is required and cannot be empty'
      });
    }

    const results = {
      successful: [],
      failed: []
    };

    // Process each user
    for (let i = 0; i < users.length; i++) {
      const userData = users[i];
      
      try {
        // Validate required fields
        if (!userData.firstName || !userData.lastName || !userData.email || !userData.role || !userData.department) {
          results.failed.push({
            index: i,
            data: userData,
            error: 'Missing required fields: firstName, lastName, email, role, department'
          });
          continue;
        }

        // Check if user already exists
        const existingUser = await User.findOne({ email: userData.email });
        if (existingUser) {
          results.failed.push({
            index: i,
            data: userData,
            error: `User with email ${userData.email} already exists`
          });
          continue;
        }

        // Hash password
        const password = userData.password || 'defaultPassword123';
        const hashedPassword = await bcrypt.hash(password, 10);

        // Create user
        const user = new User({
          firstName: userData.firstName,
          lastName: userData.lastName,
          email: userData.email,
          password: hashedPassword,
          role: userData.role,
          department: userData.department,
          managerId: userData.managerId || null,
          isActive: userData.isActive !== false
        });

        await user.save();

        // Return user without password
        const userResponse = user.toObject();
        delete userResponse.password;

        results.successful.push({
          index: i,
          user: userResponse
        });

      } catch (error) {
        results.failed.push({
          index: i,
          data: userData,
          error: error.message
        });
      }
    }

    res.status(201).json({
      success: true,
      message: `Bulk import completed: ${results.successful.length} successful, ${results.failed.length} failed`,
      data: {
        summary: {
          total: users.length,
          successful: results.successful.length,
          failed: results.failed.length
        },
        results
      }
    });

  } catch (error) {
    console.error('Error in bulk import:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to process bulk import',
      error: error.message
    });
  }
});

module.exports = router;