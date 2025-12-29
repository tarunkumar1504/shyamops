const request = require('supertest');
const express = require('express');
const usersRouter = require('../../../src/routes/users');
const { authenticate } = require('../../../src/middleware/auth');

// Mock the authentication middleware
jest.mock('../../../src/middleware/auth', () => ({
  authenticate: (req, res, next) => {
    req.user = { id: 'test-user-id', role: 'employee' };
    next();
  },
  authorize: () => (req, res, next) => next()
}));

// Mock the User model
jest.mock('../../../src/models/User', () => ({
  findById: jest.fn(),
  findOne: jest.fn(),
  find: jest.fn(),
  countDocuments: jest.fn(),
  findByIdAndDelete: jest.fn()
}));

const User = require('../../../src/models/User');

describe('Notification Preferences API', () => {
  let app;

  beforeEach(() => {
    app = express();
    app.use(express.json());
    app.use('/api/users', usersRouter);
    jest.clearAllMocks();
  });

  describe('GET /api/users/notification-preferences', () => {
    it('should return user notification preferences', async () => {
      const mockUser = {
        _id: 'test-user-id',
        notificationPreferences: {
          global: { email: true, inApp: true, sms: false },
          types: {
            request_created: { email: true, inApp: true, sms: false },
            approval_required: { email: true, inApp: true, sms: false }
          }
        }
      };

      User.findById.mockResolvedValue(mockUser);

      const response = await request(app)
        .get('/api/users/notification-preferences')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.preferences).toEqual(mockUser.notificationPreferences);
    });

    it('should return default preferences if user has none', async () => {
      const mockUser = {
        _id: 'test-user-id',
        notificationPreferences: null
      };

      User.findById.mockResolvedValue(mockUser);

      const response = await request(app)
        .get('/api/users/notification-preferences')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.preferences.global).toEqual({
        email: true,
        inApp: true,
        sms: false
      });
      expect(response.body.data.preferences.types).toBeDefined();
    });

    it('should return 404 if user not found', async () => {
      User.findById.mockResolvedValue(null);

      const response = await request(app)
        .get('/api/users/notification-preferences')
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('User not found');
    });
  });

  describe('PUT /api/users/notification-preferences', () => {
    it('should update user notification preferences', async () => {
      const mockUser = {
        _id: 'test-user-id',
        notificationPreferences: {
          global: { email: true, inApp: true, sms: false },
          types: {}
        },
        markModified: jest.fn(),
        save: jest.fn().mockResolvedValue(true)
      };

      User.findById.mockResolvedValue(mockUser);

      const updateData = {
        global: { email: false, inApp: true, sms: false },
        types: {
          request_created: { email: false, inApp: true, sms: false }
        }
      };

      const response = await request(app)
        .put('/api/users/notification-preferences')
        .send(updateData)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('Notification preferences updated successfully');
      expect(mockUser.markModified).toHaveBeenCalledWith('notificationPreferences');
      expect(mockUser.save).toHaveBeenCalled();
    });

    it('should return 400 if no preferences provided', async () => {
      const response = await request(app)
        .put('/api/users/notification-preferences')
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Either global or types preferences must be provided');
    });

    it('should return 404 if user not found', async () => {
      User.findById.mockResolvedValue(null);

      const response = await request(app)
        .put('/api/users/notification-preferences')
        .send({ global: { email: false } })
        .expect(404);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('User not found');
    });
  });
});