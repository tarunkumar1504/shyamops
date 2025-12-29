const fc = require('fast-check');
const { ObjectId } = require('mongoose');

/**
 * Fast-check generators for testing
 */

// Basic generators
const objectIdArb = fc.string({ minLength: 24, maxLength: 24 }).map(() => new ObjectId());

const emailArb = fc.emailAddress();

const passwordArb = fc.string({ minLength: 8, maxLength: 50 });

const nameArb = fc.string({ minLength: 2, maxLength: 50 }).filter(s => s.trim().length > 0);

const roleArb = fc.constantFrom('employee', 'manager', 'admin');

const departmentArb = fc.constantFrom('IT', 'HR', 'Finance', 'Operations', 'Marketing', 'Sales');

// User generator
const userArb = fc.record({
  _id: objectIdArb,
  email: emailArb,
  password: passwordArb,
  firstName: nameArb,
  lastName: nameArb,
  role: roleArb,
  department: departmentArb,
  managerId: fc.option(objectIdArb, { nil: undefined }),
  isActive: fc.boolean(),
  createdAt: fc.date(),
  updatedAt: fc.date(),
  lastLogin: fc.option(fc.date(), { nil: undefined }),
  notificationPreferences: fc.record({
    email: fc.boolean(),
    inApp: fc.boolean(),
    sms: fc.option(fc.boolean(), { nil: undefined }),
  }),
});

// JWT payload generator
const jwtPayloadArb = fc.record({
  userId: fc.string(),
  email: emailArb,
  role: roleArb,
});

// Request status generator
const requestStatusArb = fc.constantFrom('pending', 'approved', 'rejected', 'in_progress', 'completed');

// Request priority generator
const requestPriorityArb = fc.constantFrom('low', 'medium', 'high', 'urgent');

// Request type generator
const requestTypeArb = fc.constantFrom('leave', 'it_access', 'reimbursement', 'asset_allocation', 'training');

// Credentials generator for authentication tests
const credentialsArb = fc.record({
  email: emailArb,
  password: passwordArb,
});

// Invalid credentials generator
const invalidCredentialsArb = fc.oneof(
  fc.record({
    email: fc.string().filter(s => !s.includes('@')), // Invalid email
    password: passwordArb,
  }),
  fc.record({
    email: emailArb,
    password: fc.string({ maxLength: 3 }), // Too short password
  }),
  fc.record({
    email: fc.constant(''),
    password: passwordArb,
  }),
  fc.record({
    email: emailArb,
    password: fc.constant(''),
  })
);

// Helper function to generate valid test data
const generateTestUser = () => fc.sample(userArb, 1)[0];
const generateTestCredentials = () => fc.sample(credentialsArb, 1)[0];
const generateInvalidCredentials = () => fc.sample(invalidCredentialsArb, 1)[0];

module.exports = {
  objectIdArb,
  emailArb,
  passwordArb,
  nameArb,
  roleArb,
  departmentArb,
  userArb,
  jwtPayloadArb,
  requestStatusArb,
  requestPriorityArb,
  requestTypeArb,
  credentialsArb,
  invalidCredentialsArb,
  generateTestUser,
  generateTestCredentials,
  generateInvalidCredentials
};