const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const { authenticate, authorize } = require('../middleware/auth');
const notificationService = require('../services/notificationService');
const Notification = require('../models/Notification');

const router = express.Router();

// Validation middleware
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array()
    });
  }
  next();
};

// GET /api/notifications - Get user's notifications
router.get('/', 
  authenticate,
  [
    query('page')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Page must be a positive integer'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100'),
    query('isRead')
      .optional()
      .isBoolean()
      .withMessage('isRead must be a boolean'),
    query('type')
      .optional()
      .isIn(['request_created', 'approval_required', 'status_changed', 'comment_added'])
      .withMessage('Invalid notification type')
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const { page = 1, limit = 20, isRead, type } = req.query;
      const userId = req.user.id;

      const options = {
        limit: parseInt(limit)
      };

      if (isRead !== undefined) {
        options.isRead = isRead === 'true';
      }

      if (type) {
        options.type = type;
      }

      // Calculate skip for pagination
      const skip = (parseInt(page) - 1) * parseInt(limit);

      const notifications = await Notification.findForUser(userId, options)
        .skip(skip);

      // Get total count for pagination
      const totalQuery = { recipientId: userId };
      if (options.isRead !== undefined) totalQuery.isRead = options.isRead;
      if (options.type) totalQuery.type = options.type;
      
      const total = await Notification.countDocuments(totalQuery);

      res.json({
        success: true,
        data: {
          notifications,
          pagination: {
            page: parseInt(page),
            limit: parseInt(limit),
            total,
            pages: Math.ceil(total / parseInt(limit))
          }
        }
      });
    } catch (error) {
      console.error('Error fetching notifications:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch notifications'
      });
    }
  }
);

// GET /api/notifications/unread-count - Get unread notification count
router.get('/unread-count',
  authenticate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const count = await notificationService.getUnreadCount(userId);

      res.json({
        success: true,
        data: { count }
      });
    } catch (error) {
      console.error('Error fetching unread count:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch unread count'
      });
    }
  }
);

// GET /api/notifications/unread - Get unread notifications
router.get('/unread',
  authenticate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const notifications = await Notification.findUnreadForUser(userId);

      res.json({
        success: true,
        data: { notifications }
      });
    } catch (error) {
      console.error('Error fetching unread notifications:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch unread notifications'
      });
    }
  }
);

// PUT /api/notifications/:id/read - Mark notification as read
router.put('/:id/read',
  authenticate,
  [
    param('id')
      .isMongoId()
      .withMessage('Invalid notification ID')
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.user.id;

      const notification = await notificationService.markAsRead(id, userId);

      res.json({
        success: true,
        data: { notification },
        message: 'Notification marked as read'
      });
    } catch (error) {
      console.error('Error marking notification as read:', error);
      
      if (error.message === 'Notification not found') {
        return res.status(404).json({
          success: false,
          message: 'Notification not found'
        });
      }

      res.status(500).json({
        success: false,
        message: 'Failed to mark notification as read'
      });
    }
  }
);

// PUT /api/notifications/mark-all-read - Mark all notifications as read
router.put('/mark-all-read',
  authenticate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const result = await notificationService.markAllAsRead(userId);

      res.json({
        success: true,
        data: { modifiedCount: result.modifiedCount },
        message: 'All notifications marked as read'
      });
    } catch (error) {
      console.error('Error marking all notifications as read:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to mark all notifications as read'
      });
    }
  }
);

// GET /api/notifications/:id - Get specific notification
router.get('/:id',
  authenticate,
  [
    param('id')
      .isMongoId()
      .withMessage('Invalid notification ID')
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.user.id;

      const notification = await Notification.findOne({
        _id: id,
        recipientId: userId
      }).populate('recipientId', 'firstName lastName email');

      if (!notification) {
        return res.status(404).json({
          success: false,
          message: 'Notification not found'
        });
      }

      res.json({
        success: true,
        data: { notification }
      });
    } catch (error) {
      console.error('Error fetching notification:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch notification'
      });
    }
  }
);

// DELETE /api/notifications/:id - Delete notification (admin only)
router.delete('/:id',
  authenticate,
  [
    param('id')
      .isMongoId()
      .withMessage('Invalid notification ID')
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      // Only admins can delete notifications
      if (req.user.role !== 'admin') {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Admin role required.'
        });
      }

      const { id } = req.params;
      const notification = await Notification.findByIdAndDelete(id);

      if (!notification) {
        return res.status(404).json({
          success: false,
          message: 'Notification not found'
        });
      }

      res.json({
        success: true,
        message: 'Notification deleted successfully'
      });
    } catch (error) {
      console.error('Error deleting notification:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to delete notification'
      });
    }
  }
);

// POST /api/notifications/cleanup - Cleanup old notifications (admin only)
router.post('/cleanup',
  authenticate,
  [
    body('daysOld')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Days old must be a positive integer')
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      // Only admins can cleanup notifications
      if (req.user.role !== 'admin') {
        return res.status(403).json({
          success: false,
          message: 'Access denied. Admin role required.'
        });
      }

      const { daysOld = 30 } = req.body;
      const result = await notificationService.cleanupOldNotifications(daysOld);

      res.json({
        success: true,
        data: { deletedCount: result.deletedCount },
        message: `Cleaned up notifications older than ${daysOld} days`
      });
    } catch (error) {
      console.error('Error cleaning up notifications:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to cleanup notifications'
      });
    }
  }
);

module.exports = router;