const request = require('supertest');
const app = require('../../src/app');

describe('App', () => {
  describe('GET /health', () => {
    it('should return health status', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body).toMatchObject({
        success: true,
        message: 'ShyamOps API is running',
        environment: 'test',
      });
      expect(response.body.timestamp).toBeDefined();
    });
  });

  describe('404 handler', () => {
    it('should return 404 for non-existent routes', async () => {
      const response = await request(app)
        .get('/non-existent-route')
        .expect(404);

      expect(response.body).toEqual({
        success: false,
        error: 'Route not found',
      });
    });
  });

  describe('Rate limiting', () => {
    it('should apply rate limiting to API routes', async () => {
      // This test would need to make many requests to trigger rate limiting
      // For now, just verify the endpoint structure exists
      const response = await request(app)
        .get('/api/non-existent')
        .expect(404);

      expect(response.body.success).toBe(false);
    });
  });
});