const mongoose = require('mongoose');
const { User } = require('../../../src/models');

describe('User Model', () => {

  describe('User Creation', () => {
    it('should create a user with valid data', async () => {
      const userData = {
        email: 'test@example.com',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        role: 'employee',
        department: 'Engineering'
      };

      const user = new User(userData);
      const savedUser = await user.save();

      expect(savedUser._id).toBeDefined();
      expect(savedUser.email).toBe(userData.email);
      expect(savedUser.firstName).toBe(userData.firstName);
      expect(savedUser.lastName).toBe(userData.lastName);
      expect(savedUser.role).toBe(userData.role);
      expect(savedUser.department).toBe(userData.department);
      expect(savedUser.isActive).toBe(true);
      expect(savedUser.password).not.toBe(userData.password); // Should be hashed
    });

    it('should require email, password, firstName, lastName, and department', async () => {
      const user = new User({});
      
      await expect(user.save()).rejects.toThrow();
    });

    it('should validate email format', async () => {
      const userData = {
        email: 'invalid-email',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        department: 'Engineering'
      };

      const user = new User(userData);
      await expect(user.save()).rejects.toThrow();
    });

    it('should validate role enum', async () => {
      const userData = {
        email: 'test@example.com',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        role: 'invalid-role',
        department: 'Engineering'
      };

      const user = new User(userData);
      await expect(user.save()).rejects.toThrow();
    });

    it('should default role to employee', async () => {
      const userData = {
        email: 'test@example.com',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        department: 'Engineering'
      };

      const user = new User(userData);
      const savedUser = await user.save();

      expect(savedUser.role).toBe('employee');
    });
  });

  describe('Password Hashing', () => {
    it('should hash password before saving', async () => {
      const userData = {
        email: 'test@example.com',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        department: 'Engineering'
      };

      const user = new User(userData);
      const savedUser = await user.save();

      // Get user with password field
      const userWithPassword = await User.findById(savedUser._id).select('+password');
      expect(userWithPassword.password).not.toBe(userData.password);
      expect(userWithPassword.password).toMatch(/^\$2[aby]\$\d+\$/); // bcrypt hash pattern
    });

    it('should compare password correctly', async () => {
      const userData = {
        email: 'test@example.com',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        department: 'Engineering'
      };

      const user = new User(userData);
      const savedUser = await user.save();

      const isValid = await savedUser.comparePassword('password123');
      const isInvalid = await savedUser.comparePassword('wrongpassword');

      expect(isValid).toBe(true);
      expect(isInvalid).toBe(false);
    });
  });

  describe('Instance Methods', () => {
    let user;

    beforeEach(async () => {
      const userData = {
        email: 'test@example.com',
        password: 'password123',
        firstName: 'John',
        lastName: 'Doe',
        role: 'manager',
        department: 'Engineering'
      };

      user = new User(userData);
      await user.save();
    });

    it('should return full name', () => {
      expect(user.getFullName()).toBe('John Doe');
    });

    it('should check if user has role', () => {
      expect(user.hasRole('manager')).toBe(true);
      expect(user.hasRole('admin')).toBe(false);
    });

    it('should check if user has any of specified roles', () => {
      expect(user.hasAnyRole(['employee', 'manager'])).toBe(true);
      expect(user.hasAnyRole(['admin'])).toBe(false);
    });

    it('should update last login', async () => {
      const beforeLogin = user.lastLogin;
      await user.updateLastLogin();
      
      expect(user.lastLogin).not.toBe(beforeLogin);
      expect(user.lastLogin).toBeInstanceOf(Date);
    });
  });

  describe('Static Methods', () => {
    beforeEach(async () => {
      // Create test users
      const users = [
        {
          email: 'active@example.com',
          password: 'password123',
          firstName: 'Active',
          lastName: 'User',
          role: 'employee',
          department: 'Engineering',
          isActive: true
        },
        {
          email: 'inactive@example.com',
          password: 'password123',
          firstName: 'Inactive',
          lastName: 'User',
          role: 'manager',
          department: 'Marketing',
          isActive: false
        },
        {
          email: 'admin@example.com',
          password: 'password123',
          firstName: 'Admin',
          lastName: 'User',
          role: 'admin',
          department: 'IT',
          isActive: true
        }
      ];

      await User.insertMany(users);
    });

    it('should find active users only', async () => {
      const activeUsers = await User.findActive();
      expect(activeUsers).toHaveLength(2);
      expect(activeUsers.every(user => user.isActive)).toBe(true);
    });

    it('should find users by role', async () => {
      const employees = await User.findByRole('employee');
      const admins = await User.findByRole('admin');
      
      expect(employees).toHaveLength(1);
      expect(employees[0].role).toBe('employee');
      expect(admins).toHaveLength(1);
      expect(admins[0].role).toBe('admin');
    });

    it('should find users by department', async () => {
      const engineeringUsers = await User.findByDepartment('Engineering');
      expect(engineeringUsers).toHaveLength(1);
      expect(engineeringUsers[0].department).toBe('Engineering');
    });
  });
});