const request = require('supertest');
const app = require('../../src/app');
const { connectDB, disconnectDB } = require('../../src/config/database');
const { User, Request } = require('../../src/models');
const jwt = require('../../src/utils/jwt');

describe('Comments API', () => {
  let adminToken, managerToken, employeeToken;
  let adminUser, managerUser, employeeUser;
  let testRequest;

  beforeAll(async () => {
    await connectDB();
    
    // Create test users
    adminUser = await User.create({
      email: 'admin@test.com',
      password: 'password123',
      firstName: 'Admin',
      lastName: 'User',
      role: 'admin',
      department: 'IT'
    });

    managerUser = await User.create({
      email: 'manager@test.com',
      password: 'password123',
      firstName: 'Manager',
      lastName: 'User',
      role: 'manager',
      department: 'HR'
    });

    employeeUser = await User.create({
      email: 'employee@test.com',
      password: 'password123',
      firstName: 'Employee',
      lastName: 'User',
      role: 'employee',
      department: 'Engineering'
    });

    // Generate tokens
    adminToken = jwt.generateToken({ id: adminUser._id, role: adminUser.role });
    managerToken = jwt.generateToken({ id: managerUser._id, role: managerUser.role });
    employeeToken = jwt.generateToken({ id: employeeUser._id, role: employeeUser.role });

    // Create test request
    testRequest = await Request.create({
      type: 'leave',
      title: 'Test Leave Request',
      description: 'Test leave request for comment testing',
      requesterId: employeeUser._id,
      status: 'pending'
    });
  });

  afterAll(async () => {
    await User.deleteMany({});
    await Request.deleteMany({});
    await disconnectDB();
  });

  describe('POST /api/comments/request/:requestId', () => {
    it('should add a public comment to a request', async () => {
      const response = await request(app)
        .post(`/api/comments/request/${testRequest._id}`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({
          content: 'This is a test comment',
          isInternal: false
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.comment.content).toBe('This is a test comment');
      expect(response.body.data.comment.isInternal).toBe(false);
    });

    it('should add an internal comment by manager', async () => {
      const response = await request(app)
        .post(`/api/comments/request/${testRequest._id}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          content: 'This is an internal comment',
          isInternal: true
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.comment.content).toBe('This is an internal comment');
      expect(response.body.data.comment.isInternal).toBe(true);
    });

    it('should prevent employees from creating internal comments', async () => {
      const response = await request(app)
        .post(`/api/comments/request/${testRequest._id}`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({
          content: 'Trying to create internal comment',
          isInternal: true
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.comment.isInternal).toBe(false); // Should be forced to false
    });

    it('should require comment content', async () => {
      await request(app)
        .post(`/api/comments/request/${testRequest._id}`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({})
        .expect(400);
    });

    it('should reject comments exceeding character limit', async () => {
      const longComment = 'a'.repeat(2001);
      
      await request(app)
        .post(`/api/comments/request/${testRequest._id}`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .send({
          content: longComment
        })
        .expect(400);
    });
  });

  describe('GET /api/comments/request/:requestId', () => {
    it('should return all comments for request owner', async () => {
      const response = await request(app)
        .get(`/api/comments/request/${testRequest._id}`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('comments');
      expect(Array.isArray(response.body.data.comments)).toBe(true);
    });

    it('should return internal comments for managers', async () => {
      const response = await request(app)
        .get(`/api/comments/request/${testRequest._id}?includeInternal=true`)
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('comments');
      expect(response.body.data).toHaveProperty('internalComments');
    });

    it('should deny access to unauthorized users', async () => {
      // Create another user who shouldn't have access
      const otherUser = await User.create({
        email: 'other@test.com',
        password: 'password123',
        firstName: 'Other',
        lastName: 'User',
        role: 'employee',
        department: 'Marketing'
      });

      const otherToken = jwt.generateToken({ id: otherUser._id, role: otherUser.role });

      await request(app)
        .get(`/api/comments/request/${testRequest._id}`)
        .set('Authorization', `Bearer ${otherToken}`)
        .expect(403);

      await User.findByIdAndDelete(otherUser._id);
    });
  });

  describe('GET /api/comments/internal/request/:requestId', () => {
    it('should return only internal comments for managers', async () => {
      const response = await request(app)
        .get(`/api/comments/internal/request/${testRequest._id}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('internalComments');
    });

    it('should deny access to employees', async () => {
      await request(app)
        .get(`/api/comments/internal/request/${testRequest._id}`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .expect(403);
    });
  });
});