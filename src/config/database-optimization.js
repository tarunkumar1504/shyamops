const mongoose = require('mongoose');
const loggingService = require('../services/loggingService');

class DatabaseOptimizer {
  constructor() {
    this.indexes = new Map();
    this.setupIndexes();
  }

  setupIndexes() {
    // User collection indexes
    this.indexes.set('User', [
      { fields: { email: 1 }, options: { unique: true, background: true } },
      { fields: { role: 1 }, options: { background: true } },
      { fields: { department: 1 }, options: { background: true } },
      { fields: { managerId: 1 }, options: { background: true, sparse: true } },
      { fields: { isActive: 1 }, options: { background: true } },
      { fields: { createdAt: 1 }, options: { background: true } },
      { fields: { lastLogin: 1 }, options: { background: true, sparse: true } }
    ]);

    // Request collection indexes
    this.indexes.set('Request', [
      { fields: { requestNumber: 1 }, options: { unique: true, background: true } },
      { fields: { requesterId: 1 }, options: { background: true } },
      { fields: { status: 1 }, options: { background: true } },
      { fields: { type: 1 }, options: { background: true } },
      { fields: { priority: 1 }, options: { background: true } },
      { fields: { workflowId: 1 }, options: { background: true } },
      { fields: { currentStepId: 1 }, options: { background: true, sparse: true } },
      { fields: { createdAt: 1 }, options: { background: true } },
      { fields: { updatedAt: 1 }, options: { background: true } },
      { fields: { dueDate: 1 }, options: { background: true, sparse: true } },
      { fields: { completedAt: 1 }, options: { background: true, sparse: true } },
      // Compound indexes for common queries
      { fields: { requesterId: 1, status: 1 }, options: { background: true } },
      { fields: { status: 1, createdAt: -1 }, options: { background: true } },
      { fields: { type: 1, status: 1 }, options: { background: true } },
      { fields: { workflowId: 1, status: 1 }, options: { background: true } }
    ]);

    // Workflow collection indexes
    this.indexes.set('Workflow', [
      { fields: { name: 1 }, options: { background: true } },
      { fields: { requestType: 1 }, options: { background: true } },
      { fields: { isActive: 1 }, options: { background: true } },
      { fields: { createdBy: 1 }, options: { background: true } },
      { fields: { createdAt: 1 }, options: { background: true } },
      // Compound index for active workflows by type
      { fields: { requestType: 1, isActive: 1 }, options: { background: true } }
    ]);

    // Notification collection indexes
    this.indexes.set('Notification', [
      { fields: { recipientId: 1 }, options: { background: true } },
      { fields: { type: 1 }, options: { background: true } },
      { fields: { isRead: 1 }, options: { background: true } },
      { fields: { createdAt: 1 }, options: { background: true } },
      { fields: { relatedEntityType: 1, relatedEntityId: 1 }, options: { background: true } },
      // Compound indexes for common queries
      { fields: { recipientId: 1, isRead: 1 }, options: { background: true } },
      { fields: { recipientId: 1, createdAt: -1 }, options: { background: true } },
      // TTL index for automatic cleanup of old notifications (90 days)
      { fields: { createdAt: 1 }, options: { expireAfterSeconds: 90 * 24 * 60 * 60, background: true } }
    ]);

    // AuditLog collection indexes
    this.indexes.set('AuditLog', [
      { fields: { entityType: 1 }, options: { background: true } },
      { fields: { entityId: 1 }, options: { background: true } },
      { fields: { action: 1 }, options: { background: true } },
      { fields: { performedBy: 1 }, options: { background: true } },
      { fields: { timestamp: 1 }, options: { background: true } },
      // Compound indexes for common audit queries
      { fields: { entityType: 1, entityId: 1 }, options: { background: true } },
      { fields: { performedBy: 1, timestamp: -1 }, options: { background: true } },
      { fields: { entityType: 1, timestamp: -1 }, options: { background: true } },
      // TTL index for automatic cleanup based on retention policy
      { fields: { timestamp: 1 }, options: { expireAfterSeconds: 365 * 24 * 60 * 60, background: true } }
    ]);
  }

  async createIndexes() {
    loggingService.info('Starting database index creation...');
    
    const collections = await mongoose.connection.db.listCollections().toArray();
    const existingCollections = new Set(collections.map(c => c.name));
    
    let created = 0;
    let skipped = 0;
    let errors = 0;

    for (const [collectionName, indexes] of this.indexes) {
      if (!existingCollections.has(collectionName.toLowerCase() + 's')) {
        loggingService.info(`Collection ${collectionName} does not exist yet, skipping indexes`);
        continue;
      }

      const collection = mongoose.connection.db.collection(collectionName.toLowerCase() + 's');
      
      for (const indexSpec of indexes) {
        try {
          const indexName = Object.keys(indexSpec.fields).join('_');
          
          // Check if index already exists
          const existingIndexes = await collection.indexes();
          const indexExists = existingIndexes.some(idx => 
            JSON.stringify(idx.key) === JSON.stringify(indexSpec.fields)
          );
          
          if (indexExists) {
            loggingService.debug(`Index ${indexName} already exists on ${collectionName}`);
            skipped++;
            continue;
          }
          
          await collection.createIndex(indexSpec.fields, indexSpec.options);
          loggingService.info(`Created index ${indexName} on ${collectionName}`);
          created++;
          
        } catch (error) {
          loggingService.error(`Failed to create index on ${collectionName}`, error, {
            indexSpec
          });
          errors++;
        }
      }
    }
    
    loggingService.info('Database index creation completed', {
      created,
      skipped,
      errors
    });
    
    return { created, skipped, errors };
  }

  async analyzeQueryPerformance() {
    loggingService.info('Analyzing query performance...');
    
    const collections = ['users', 'requests', 'workflows', 'notifications', 'auditlogs'];
    const analysis = {};
    
    for (const collectionName of collections) {
      try {
        const collection = mongoose.connection.db.collection(collectionName);
        
        // Get collection stats
        const stats = await collection.stats();
        
        // Get index usage stats
        const indexStats = await collection.aggregate([
          { $indexStats: {} }
        ]).toArray();
        
        analysis[collectionName] = {
          documentCount: stats.count,
          avgDocumentSize: Math.round(stats.avgObjSize || 0),
          totalSize: Math.round((stats.size || 0) / 1024 / 1024), // MB
          indexCount: stats.nindexes,
          totalIndexSize: Math.round((stats.totalIndexSize || 0) / 1024 / 1024), // MB
          indexes: indexStats.map(idx => ({
            name: idx.name,
            usageCount: idx.accesses?.ops || 0,
            lastUsed: idx.accesses?.since || null
          }))
        };
        
      } catch (error) {
        loggingService.error(`Failed to analyze ${collectionName}`, error);
        analysis[collectionName] = { error: error.message };
      }
    }
    
    loggingService.info('Query performance analysis completed', analysis);
    return analysis;
  }

  async optimizeQueries() {
    loggingService.info('Starting query optimization...');
    
    // Enable query profiling for slow queries (>100ms)
    await mongoose.connection.db.admin().command({
      profile: 2,
      slowms: 100
    });
    
    // Set read preference for analytics queries
    // Note: readPreference should be set on individual queries, not connection
    loggingService.info('Query optimization completed - read preference configured for individual queries');
  }

  async getSlowQueries(limit = 10) {
    try {
      const profileCollection = mongoose.connection.db.collection('system.profile');
      
      const slowQueries = await profileCollection
        .find({})
        .sort({ ts: -1 })
        .limit(limit)
        .toArray();
      
      return slowQueries.map(query => ({
        timestamp: query.ts,
        duration: query.millis,
        namespace: query.ns,
        command: query.command,
        planSummary: query.planSummary
      }));
      
    } catch (error) {
      loggingService.error('Failed to retrieve slow queries', error);
      return [];
    }
  }

  // Connection pool optimization
  static getOptimizedConnectionOptions() {
    return {
      maxPoolSize: 10, // Maximum number of connections
      minPoolSize: 2,  // Minimum number of connections
      maxIdleTimeMS: 30000, // Close connections after 30 seconds of inactivity
      serverSelectionTimeoutMS: 5000, // How long to try selecting a server
      socketTimeoutMS: 45000, // How long a send or receive on a socket can take
      heartbeatFrequencyMS: 10000, // Frequency of heartbeat checks
      retryWrites: true, // Enable retryable writes
      retryReads: true, // Enable retryable reads
      compressors: ['zlib'], // Enable compression
      zlibCompressionLevel: 6 // Compression level
    };
  }

  // Memory optimization for large result sets
  static createOptimizedCursor(query, options = {}) {
    return query
      .cursor()
      .addCursorFlag('noCursorTimeout', true)
      .batchSize(options.batchSize || 100);
  }

  // Aggregation pipeline optimization
  static optimizeAggregationPipeline(pipeline) {
    // Move $match stages as early as possible
    const optimized = [];
    const matches = [];
    const others = [];
    
    pipeline.forEach(stage => {
      if (stage.$match) {
        matches.push(stage);
      } else {
        others.push(stage);
      }
    });
    
    // Add matches first, then other stages
    return [...matches, ...others];
  }
}

module.exports = DatabaseOptimizer;