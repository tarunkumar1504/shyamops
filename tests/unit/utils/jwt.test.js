const { JWTUtils } = require('../../../src/utils/jwt');

describe('JWTUtils', () => {
  const testPayload = {
    userId: '507f1f77bcf86cd799439011',
    email: 'test@example.com',
    role: 'employee',
  };

  describe('generateAccessToken', () => {
    it('should generate a valid access token', () => {
      const token = JWTUtils.generateAccessToken(testPayload);
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3); // JWT has 3 parts
    });
  });

  describe('generateRefreshToken', () => {
    it('should generate a valid refresh token', () => {
      const token = JWTUtils.generateRefreshToken(testPayload);
      expect(typeof token).toBe('string');
      expect(token.split('.')).toHaveLength(3);
    });
  });

  describe('verifyToken', () => {
    it('should verify a valid token', () => {
      const token = JWTUtils.generateAccessToken(testPayload);
      const decoded = JWTUtils.verifyToken(token);
      
      expect(decoded.userId).toBe(testPayload.userId);
      expect(decoded.email).toBe(testPayload.email);
      expect(decoded.role).toBe(testPayload.role);
    });

    it('should throw error for invalid token', () => {
      expect(() => {
        JWTUtils.verifyToken('invalid-token');
      }).toThrow('Invalid token');
    });

    it('should throw error for malformed token', () => {
      expect(() => {
        JWTUtils.verifyToken('not.a.jwt');
      }).toThrow('Invalid token');
    });
  });

  describe('extractTokenFromHeader', () => {
    it('should extract token from valid Bearer header', () => {
      const token = 'test-token';
      const header = `Bearer ${token}`;
      const extracted = JWTUtils.extractTokenFromHeader(header);
      expect(extracted).toBe(token);
    });

    it('should return null for invalid header format', () => {
      expect(JWTUtils.extractTokenFromHeader('InvalidFormat token')).toBeNull();
      expect(JWTUtils.extractTokenFromHeader('Bearer')).toBeNull();
      expect(JWTUtils.extractTokenFromHeader('')).toBeNull();
      expect(JWTUtils.extractTokenFromHeader(undefined)).toBeNull();
    });
  });

  describe('isTokenExpired', () => {
    it('should return false for valid token', () => {
      const token = JWTUtils.generateAccessToken(testPayload);
      expect(JWTUtils.isTokenExpired(token)).toBe(false);
    });

    it('should return true for invalid token', () => {
      expect(JWTUtils.isTokenExpired('invalid-token')).toBe(true);
    });
  });
});