// Basic test to verify setup works
describe('ShyamOps Platform - Basic Tests', () => {
  it('should have test environment configured', () => {
    expect(process.env.NODE_ENV).toBe('test');
  });
  
  it('should be able to run basic tests', () => {
    expect(1 + 1).toBe(2);
  });
});