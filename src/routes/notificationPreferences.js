const express = require('express');
const { body, validationResult } = require('express-validator');
const { authenticate } = require('../middleware/auth');
const User = require('../models/User');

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

// GET /api/notification-preferences - Get user's notification preferences
router.get('/',
  authenticate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const user = await User.findById(userId).select('notificationPreferences');

      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found'
        });
      }

      res.json({
        success: true,
        data: { preferences: user.notificationPreferences }
      });
    } catch (error) {
      console.error('Error fetching notification preferences:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to fetch notification preferences'
      });
    }
  }
);

// PUT /api/notification-preferences - Update user's notification preferences
router.put('/',
  authenticate,
  [
    body('email')
      .optional()
      .isBoolean()
      .withMessage('Email preference must be a boolean'),
    body('inApp')
      .optional()
      .isBoolean()
      .withMessage('In-app preference must be a boolean'),
    body('sms')
      .optional()
      .isBoolean()
      .withMessage('SMS preference must be a boolean')
  ],
  handleValidationErrors,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const { email, inApp, sms } = req.body;

      // Build update object
      const updateData = {};
      if (email !== undefined) updateData['notificationPreferences.email'] = email;
      if (inApp !== undefined) updateData['notificationPreferences.inApp'] = inApp;
      if (sms !== undefined) updateData['notificationPreferences.sms'] = sms;

      const user = await User.findByIdAndUpdate(
        userId,
        { $set: updateData },
        { new: true, runValidators: true }
      ).select('notificationPreferences');

      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found'
        });
      }

      res.json({
        success: true,
        data: { preferences: user.notificationPreferences },
        message: 'Notification preferences updated successfully'
      });
    } catch (error) {
      console.error('Error updating notification preferences:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to update notification preferences'
      });
    }
  }
);

// POST /api/notification-preferences/reset - Reset to default preferences
router.post('/reset',
  authenticate,
  async (req, res) => {
    try {
      const userId = req.user.id;

      const defaultPreferences = {
        email: true,
        inApp: true,
        sms: false
      };

      const user = await User.findByIdAndUpdate(
        userId,
        { $set: { notificationPreferences: defaultPreferences } },
        { new: true, runValidators: true }
      ).select('notificationPreferences');

      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'User not found'
        });
      }

      res.json({
        success: true,
        data: { preferences: user.notificationPreferences },
        message: 'Notification preferences reset to defaults'
      });
    } catch (error) {
      console.error('Error resetting notification preferences:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to reset notification preferences'
      });
    }
  }
);

module.exports = router;