const request = require('supertest');
const app = require('../../src/app');

describe('Server Integration', () => {
  describe('Basic server functionality', () => {
    it('should start and respond to health checks', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.message).toBe('ShyamOps API is running');
    });

    it('should handle CORS properly', async () => {
      const response = await request(app)
        .options('/health')
        .expect(204);

      expect(response.headers['access-control-allow-origin']).toBeDefined();
    });

    it('should apply security headers', async () => {
      const response = await request(app)
        .get('/health')
        .expect(200);

      // Helmet should add security headers
      expect(response.headers['x-content-type-options']).toBe('nosniff');
    });
  });
});