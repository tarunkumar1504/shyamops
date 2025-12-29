const request = require('supertest');
const app = require('../../src/app');
const { JWTUtils } = require('../../src/utils/jwt');

/**
 * Test utilities for common testing operations
 */

class TestUtils {
  /**
   * Create a test JWT token
   * @param {Object} payload - JWT payload
   * @returns {string} JWT token
   */
  static createTestToken(payload) {
    return JWTUtils.generateAccessToken(payload);
  }

  /**
   * Create an authenticated request with JWT token
   * @param {Object} payload - JWT payload
   * @returns {Object} Supertest request with authorization header
   */
  static authenticatedRequest(payload) {
    const token = this.createTestToken(payload);
    return request(app).set('Authorization', `Bearer ${token}`);
  }

  /**
   * Create a request without authentication
   * @returns {Object} Supertest request
   */
  static unauthenticatedRequest() {
    return request(app);
  }

  /**
   * Create test user payload
   * @param {Object} overrides - Properties to override
   * @returns {Object} User payload
   */
  static createTestUserPayload(overrides = {}) {
    return {
      userId: '507f1f77bcf86cd799439011',
      email: 'test@example.com',
      role: 'employee',
      ...overrides,
    };
  }

  /**
   * Create admin user payload
   * @returns {Object} Admin user payload
   */
  static createAdminPayload() {
    return this.createTestUserPayload({ role: 'admin' });
  }

  /**
   * Create manager user payload
   * @returns {Object} Manager user payload
   */
  static createManagerPayload() {
    return this.createTestUserPayload({ role: 'manager' });
  }

  /**
   * Wait for a specified amount of time (for testing timeouts)
   * @param {number} ms - Milliseconds to wait
   * @returns {Promise} Promise that resolves after the specified time
   */
  static async wait(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Generate a random string for testing
   * @param {number} length - Length of the string
   * @returns {string} Random string
   */
  static randomString(length = 10) {
    return Math.random().toString(36).substring(2, 2 + length);
  }

  /**
   * Generate a random email for testing
   * @returns {string} Random email address
   */
  static randomEmail() {
    return `test-${this.randomString()}@example.com`;
  }
}

module.exports = { TestUtils };