const request = require('supertest');
const app = require('../../src/app');
const { connectDB, disconnectDB } = require('../../src/config/database');
const { User, Request, Workflow } = require('../../src/models');
const jwt = require('../../src/utils/jwt');

describe('Approval Management API', () => {
  let adminToken, managerToken, employeeToken;
  let adminUser, managerUser, employeeUser;
  let testRequest, testWorkflow;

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

    // Create test workflow
    testWorkflow = await Workflow.create({
      name: 'Test Approval Workflow',
      description: 'Test workflow for approvals',
      requestType: 'leave',
      isActive: true,
      steps: [{
        name: 'Manager Approval',
        description: 'Manager must approve',
        order: 1,
        approverType: 'specific_user',
        approverIds: [managerUser._id],
        isRequired: true
      }],
      conditions: [],
      createdBy: adminUser._id
    });

    // Create test request
    testRequest = await Request.create({
      type: 'leave',
      title: 'Test Leave Request',
      description: 'Test leave request for approval testing',
      requesterId: employeeUser._id,
      workflowId: testWorkflow._id,
      currentStepId: testWorkflow.steps[0]._id,
      status: 'pending'
    });
  });

  afterAll(async () => {
    await User.deleteMany({});
    await Request.deleteMany({});
    await Workflow.deleteMany({});
    await disconnectDB();
  });

  describe('GET /api/approvals/pending', () => {
    it('should return pending approvals for manager', async () => {
      const response = await request(app)
        .get('/api/approvals/pending')
        .set('Authorization', `Bearer ${managerToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('requests');
      expect(response.body.data).toHaveProperty('pagination');
    });

    it('should deny access to employees', async () => {
      await request(app)
        .get('/api/approvals/pending')
        .set('Authorization', `Bearer ${employeeToken}`)
        .expect(403);
    });
  });

  describe('POST /api/approvals/:requestId/approve', () => {
    it('should approve a request with comments', async () => {
      const response = await request(app)
        .post(`/api/approvals/${testRequest._id}/approve`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          comments: 'Approved - looks good'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.action).toBe('approved');
      expect(response.body.data.comments).toBe('Approved - looks good');
    });
  });

  describe('POST /api/approvals/:requestId/reject', () => {
    it('should require comments for rejection', async () => {
      const response = await request(app)
        .post(`/api/approvals/${testRequest._id}/reject`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({})
        .expect(400);

      expect(response.body.success).toBe(false);
      expect(response.body.message).toContain('Comments are required');
    });

    it('should reject a request with comments', async () => {
      // Create another test request for rejection
      const rejectRequest = await Request.create({
        type: 'leave',
        title: 'Test Reject Request',
        description: 'Test request for rejection',
        requesterId: employeeUser._id,
        workflowId: testWorkflow._id,
        currentStepId: testWorkflow.steps[0]._id,
        status: 'pending'
      });

      const response = await request(app)
        .post(`/api/approvals/${rejectRequest._id}/reject`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          comments: 'Rejected - insufficient information'
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.action).toBe('rejected');
      expect(response.body.data.comments).toBe('Rejected - insufficient information');
    });
  });

  describe('GET /api/approvals/:requestId/history', () => {
    it('should return approval history for a request', async () => {
      const response = await request(app)
        .get(`/api/approvals/${testRequest._id}/history`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('approvalHistory');
      expect(response.body.data).toHaveProperty('requestId');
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
        .get(`/api/approvals/${testRequest._id}/history`)
        .set('Authorization', `Bearer ${otherToken}`)
        .expect(403);

      await User.findByIdAndDelete(otherUser._id);
    });
  });
});