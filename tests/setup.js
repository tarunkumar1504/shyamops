// Test setup without database connection
// Set test environment
process.env.NODE_ENV = 'test';

// Mock mongoose to prevent hanging
jest.mock('mongoose', () => ({
  Schema: class MockSchema {
    constructor(definition) {
      this.definition = definition;
    }
    
    // Mock schema methods
    index() { return this; }
    pre() { return this; }
    post() { return this; }
    virtual() { 
      return {
        get: () => this,
        set: () => this
      };
    }
    set() { return this; }
    methods = {}
    statics = {}
    
    static Types = {
      ObjectId: 'ObjectId' // Mock ObjectId type
    }
  },
  model: jest.fn().mockReturnValue(class MockModel {
    constructor(data) {
      Object.assign(this, data);
    }
    save() { return Promise.resolve(this); }
    static find() { return Promise.resolve([]); }
    static findOne() { return Promise.resolve(null); }
    static findById() { return Promise.resolve(null); }
    static create() { return Promise.resolve({}); }
    static updateOne() { return Promise.resolve({}); }
    static deleteOne() { return Promise.resolve({}); }
  }),
  connect: jest.fn().mockResolvedValue(true),
  connection: {
    close: jest.fn().mockResolvedValue(true),
    collections: {},
    on: jest.fn(),
    host: 'localhost',
    port: 27017,
    name: 'test_db'
  }
}));

// Mock bcryptjs to prevent any potential issues
jest.mock('bcryptjs', () => ({
  hash: jest.fn().mockResolvedValue('hashed_password'),
  compare: jest.fn().mockResolvedValue(true),
  genSalt: jest.fn().mockResolvedValue('salt')
}));

console.log('Test setup loaded with mocked dependencies');

// Increase timeout for operations
jest.setTimeout(30000);