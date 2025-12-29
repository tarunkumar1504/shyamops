const mongoose = require('mongoose');
const Request = require('../models/Request');
const User = require('../models/User');
const Workflow = require('../models/Workflow');

/**
 * Analytics Service
 * Provides comprehensive analytics and reporting functionality for the ShyamOps platform
 */
class AnalyticsService {
  
  /**
   * Get dashboard analytics overview
   * @param {Object} options - Analytics options
   * @param {Date} options.startDate - Start date for analytics
   * @param {Date} options.endDate - End date for analytics
   * @param {String} options.department - Filter by department
   * @param {String} options.requestType - Filter by request type
   * @returns {Promise<Object>} Dashboard analytics data
   */
  static async getDashboardAnalytics(options = {}) {
    try {
      const { startDate, endDate, department, requestType } = options;
      
      // Build base match criteria
      const matchCriteria = {};
      if (startDate || endDate) {
        matchCriteria.createdAt = {};
        if (startDate) matchCriteria.createdAt.$gte = new Date(startDate);
        if (endDate) matchCriteria.createdAt.$lte = new Date(endDate);
      }
      if (requestType) matchCriteria.type = requestType;

      // If department filter is specified, we need to join with users
      let pipeline = [];
      if (department) {
        pipeline = [
          {
            $lookup: {
              from: 'users',
              localField: 'requesterId',
              foreignField: '_id',
              as: 'requester'
            }
          },
          { $unwind: '$requester' },
          { $match: { ...matchCriteria, 'requester.department': department } }
        ];
      } else {
        pipeline = [{ $match: matchCriteria }];
      }

      // Get request volume metrics
      const volumeMetrics = await this.getRequestVolumeMetrics(pipeline);
      
      // Get approval time metrics
      const approvalTimeMetrics = await this.getApprovalTimeMetrics(pipeline);
      
      // Get completion rate metrics
      const completionRateMetrics = await this.getCompletionRateMetrics(pipeline);
      
      // Get status distribution
      const statusDistribution = await this.getStatusDistribution(pipeline);
      
      // Get type distribution
      const typeDistribution = await this.getTypeDistribution(pipeline);

      return {
        dateRange: { startDate, endDate },
        filters: { department, requestType },
        volumeMetrics,
        approvalTimeMetrics,
        completionRateMetrics,
        statusDistribution,
        typeDistribution,
        generatedAt: new Date()
      };
    } catch (error) {
      console.error('Error getting dashboard analytics:', error);
      throw error;
    }
  }

  /**
   * Get request volume metrics
   * @param {Array} basePipeline - Base aggregation pipeline
   * @returns {Promise<Object>} Volume metrics
   */
  static async getRequestVolumeMetrics(basePipeline) {
    try {
      // Total requests
      const totalPipeline = [
        ...basePipeline,
        { $count: 'total' }
      ];
      const totalResult = await Request.aggregate(totalPipeline);
      const totalRequests = totalResult[0]?.total || 0;

      // Requests by day (last 30 days)
      const dailyPipeline = [
        ...basePipeline,
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$createdAt' }
            },
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id': 1 } }
      ];
      const dailyVolume = await Request.aggregate(dailyPipeline);

      // Requests by month (last 12 months)
      const monthlyPipeline = [
        ...basePipeline,
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m', date: '$createdAt' }
            },
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id': 1 } }
      ];
      const monthlyVolume = await Request.aggregate(monthlyPipeline);

      return {
        totalRequests,
        dailyVolume,
        monthlyVolume
      };
    } catch (error) {
      console.error('Error getting volume metrics:', error);
      throw error;
    }
  }

  /**
   * Get approval time metrics
   * @param {Array} basePipeline - Base aggregation pipeline
   * @returns {Promise<Object>} Approval time metrics
   */
  static async getApprovalTimeMetrics(basePipeline) {
    try {
      const pipeline = [
        ...basePipeline,
        {
          $match: {
            status: { $in: ['approved', 'completed'] },
            'approvalHistory.0': { $exists: true }
          }
        },
        {
          $addFields: {
            firstApproval: { $arrayElemAt: ['$approvalHistory', 0] },
            lastApproval: { $arrayElemAt: ['$approvalHistory', -1] }
          }
        },
        {
          $addFields: {
            timeToFirstApproval: {
              $subtract: ['$firstApproval.timestamp', '$createdAt']
            },
            totalApprovalTime: {
              $subtract: ['$lastApproval.timestamp', '$createdAt']
            }
          }
        },
        {
          $group: {
            _id: null,
            avgTimeToFirstApproval: { $avg: '$timeToFirstApproval' },
            avgTotalApprovalTime: { $avg: '$totalApprovalTime' },
            minTimeToFirstApproval: { $min: '$timeToFirstApproval' },
            maxTimeToFirstApproval: { $max: '$timeToFirstApproval' },
            minTotalApprovalTime: { $min: '$totalApprovalTime' },
            maxTotalApprovalTime: { $max: '$totalApprovalTime' },
            count: { $sum: 1 }
          }
        }
      ];

      const result = await Request.aggregate(pipeline);
      const metrics = result[0] || {};

      // Convert milliseconds to hours for better readability
      return {
        averageTimeToFirstApproval: {
          milliseconds: metrics.avgTimeToFirstApproval || 0,
          hours: (metrics.avgTimeToFirstApproval || 0) / (1000 * 60 * 60),
          days: (metrics.avgTimeToFirstApproval || 0) / (1000 * 60 * 60 * 24)
        },
        averageTotalApprovalTime: {
          milliseconds: metrics.avgTotalApprovalTime || 0,
          hours: (metrics.avgTotalApprovalTime || 0) / (1000 * 60 * 60),
          days: (metrics.avgTotalApprovalTime || 0) / (1000 * 60 * 60 * 24)
        },
        minimumTimeToFirstApproval: {
          milliseconds: metrics.minTimeToFirstApproval || 0,
          hours: (metrics.minTimeToFirstApproval || 0) / (1000 * 60 * 60)
        },
        maximumTimeToFirstApproval: {
          milliseconds: metrics.maxTimeToFirstApproval || 0,
          hours: (metrics.maxTimeToFirstApproval || 0) / (1000 * 60 * 60)
        },
        minimumTotalApprovalTime: {
          milliseconds: metrics.minTotalApprovalTime || 0,
          hours: (metrics.minTotalApprovalTime || 0) / (1000 * 60 * 60)
        },
        maximumTotalApprovalTime: {
          milliseconds: metrics.maxTotalApprovalTime || 0,
          hours: (metrics.maxTotalApprovalTime || 0) / (1000 * 60 * 60)
        },
        sampleSize: metrics.count || 0
      };
    } catch (error) {
      console.error('Error getting approval time metrics:', error);
      throw error;
    }
  }

  /**
   * Get completion rate metrics
   * @param {Array} basePipeline - Base aggregation pipeline
   * @returns {Promise<Object>} Completion rate metrics
   */
  static async getCompletionRateMetrics(basePipeline) {
    try {
      const pipeline = [
        ...basePipeline,
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 }
          }
        }
      ];

      const statusCounts = await Request.aggregate(pipeline);
      const statusMap = statusCounts.reduce((acc, item) => {
        acc[item._id] = item.count;
        return acc;
      }, {});

      const totalRequests = statusCounts.reduce((sum, item) => sum + item.count, 0);
      const completedRequests = (statusMap.completed || 0) + (statusMap.approved || 0);
      const pendingRequests = statusMap.pending || 0;
      const rejectedRequests = statusMap.rejected || 0;
      const inProgressRequests = statusMap.in_progress || 0;

      return {
        totalRequests,
        completedRequests,
        pendingRequests,
        rejectedRequests,
        inProgressRequests,
        completionRate: totalRequests > 0 ? (completedRequests / totalRequests) * 100 : 0,
        rejectionRate: totalRequests > 0 ? (rejectedRequests / totalRequests) * 100 : 0,
        pendingRate: totalRequests > 0 ? (pendingRequests / totalRequests) * 100 : 0
      };
    } catch (error) {
      console.error('Error getting completion rate metrics:', error);
      throw error;
    }
  }

  /**
   * Get status distribution
   * @param {Array} basePipeline - Base aggregation pipeline
   * @returns {Promise<Array>} Status distribution
   */
  static async getStatusDistribution(basePipeline) {
    try {
      const pipeline = [
        ...basePipeline,
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id': 1 } }
      ];

      return await Request.aggregate(pipeline);
    } catch (error) {
      console.error('Error getting status distribution:', error);
      throw error;
    }
  }

  /**
   * Get type distribution
   * @param {Array} basePipeline - Base aggregation pipeline
   * @returns {Promise<Array>} Type distribution
   */
  static async getTypeDistribution(basePipeline) {
    try {
      const pipeline = [
        ...basePipeline,
        {
          $group: {
            _id: '$type',
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id': 1 } }
      ];

      return await Request.aggregate(pipeline);
    } catch (error) {
      console.error('Error getting type distribution:', error);
      throw error;
    }
  }

  /**
   * Get segmented analytics by department
   * @param {Object} options - Analytics options
   * @returns {Promise<Array>} Department-segmented analytics
   */
  static async getAnalyticsByDepartment(options = {}) {
    try {
      const { startDate, endDate, requestType } = options;
      
      const matchCriteria = {};
      if (startDate || endDate) {
        matchCriteria.createdAt = {};
        if (startDate) matchCriteria.createdAt.$gte = new Date(startDate);
        if (endDate) matchCriteria.createdAt.$lte = new Date(endDate);
      }
      if (requestType) matchCriteria.type = requestType;

      const pipeline = [
        { $match: matchCriteria },
        {
          $lookup: {
            from: 'users',
            localField: 'requesterId',
            foreignField: '_id',
            as: 'requester'
          }
        },
        { $unwind: '$requester' },
        {
          $group: {
            _id: '$requester.department',
            totalRequests: { $sum: 1 },
            completedRequests: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['completed', 'approved']] },
                  1,
                  0
                ]
              }
            },
            pendingRequests: {
              $sum: {
                $cond: [{ $eq: ['$status', 'pending'] }, 1, 0]
              }
            },
            rejectedRequests: {
              $sum: {
                $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0]
              }
            },
            avgApprovalTime: {
              $avg: {
                $cond: [
                  { $and: [
                    { $ne: ['$completedAt', null] },
                    { $in: ['$status', ['completed', 'approved']] }
                  ]},
                  { $subtract: ['$completedAt', '$createdAt'] },
                  null
                ]
              }
            }
          }
        },
        {
          $addFields: {
            completionRate: {
              $cond: [
                { $gt: ['$totalRequests', 0] },
                { $multiply: [{ $divide: ['$completedRequests', '$totalRequests'] }, 100] },
                0
              ]
            }
          }
        },
        { $sort: { '_id': 1 } }
      ];

      return await Request.aggregate(pipeline);
    } catch (error) {
      console.error('Error getting analytics by department:', error);
      throw error;
    }
  }

  /**
   * Get segmented analytics by request type
   * @param {Object} options - Analytics options
   * @returns {Promise<Array>} Type-segmented analytics
   */
  static async getAnalyticsByType(options = {}) {
    try {
      const { startDate, endDate, department } = options;
      
      let pipeline = [];
      const matchCriteria = {};
      
      if (startDate || endDate) {
        matchCriteria.createdAt = {};
        if (startDate) matchCriteria.createdAt.$gte = new Date(startDate);
        if (endDate) matchCriteria.createdAt.$lte = new Date(endDate);
      }

      if (department) {
        pipeline = [
          {
            $lookup: {
              from: 'users',
              localField: 'requesterId',
              foreignField: '_id',
              as: 'requester'
            }
          },
          { $unwind: '$requester' },
          { $match: { ...matchCriteria, 'requester.department': department } }
        ];
      } else {
        pipeline = [{ $match: matchCriteria }];
      }

      pipeline.push(
        {
          $group: {
            _id: '$type',
            totalRequests: { $sum: 1 },
            completedRequests: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['completed', 'approved']] },
                  1,
                  0
                ]
              }
            },
            pendingRequests: {
              $sum: {
                $cond: [{ $eq: ['$status', 'pending'] }, 1, 0]
              }
            },
            rejectedRequests: {
              $sum: {
                $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0]
              }
            },
            avgApprovalTime: {
              $avg: {
                $cond: [
                  { $and: [
                    { $ne: ['$completedAt', null] },
                    { $in: ['$status', ['completed', 'approved']] }
                  ]},
                  { $subtract: ['$completedAt', '$createdAt'] },
                  null
                ]
              }
            }
          }
        },
        {
          $addFields: {
            completionRate: {
              $cond: [
                { $gt: ['$totalRequests', 0] },
                { $multiply: [{ $divide: ['$completedRequests', '$totalRequests'] }, 100] },
                0
              ]
            }
          }
        },
        { $sort: { '_id': 1 } }
      );

      return await Request.aggregate(pipeline);
    } catch (error) {
      console.error('Error getting analytics by type:', error);
      throw error;
    }
  }

  /**
   * Get time-based analytics (daily, weekly, monthly trends)
   * @param {Object} options - Analytics options
   * @param {String} options.period - Time period: 'daily', 'weekly', 'monthly'
   * @returns {Promise<Array>} Time-based analytics
   */
  static async getAnalyticsByTimePeriod(options = {}) {
    try {
      const { startDate, endDate, department, requestType, period = 'daily' } = options;
      
      let pipeline = [];
      const matchCriteria = {};
      
      if (startDate || endDate) {
        matchCriteria.createdAt = {};
        if (startDate) matchCriteria.createdAt.$gte = new Date(startDate);
        if (endDate) matchCriteria.createdAt.$lte = new Date(endDate);
      }
      if (requestType) matchCriteria.type = requestType;

      if (department) {
        pipeline = [
          {
            $lookup: {
              from: 'users',
              localField: 'requesterId',
              foreignField: '_id',
              as: 'requester'
            }
          },
          { $unwind: '$requester' },
          { $match: { ...matchCriteria, 'requester.department': department } }
        ];
      } else {
        pipeline = [{ $match: matchCriteria }];
      }

      // Define date format based on period
      let dateFormat;
      switch (period) {
        case 'weekly':
          dateFormat = '%Y-W%U'; // Year-Week
          break;
        case 'monthly':
          dateFormat = '%Y-%m'; // Year-Month
          break;
        case 'daily':
        default:
          dateFormat = '%Y-%m-%d'; // Year-Month-Day
          break;
      }

      pipeline.push(
        {
          $group: {
            _id: {
              $dateToString: { format: dateFormat, date: '$createdAt' }
            },
            totalRequests: { $sum: 1 },
            completedRequests: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['completed', 'approved']] },
                  1,
                  0
                ]
              }
            },
            pendingRequests: {
              $sum: {
                $cond: [{ $eq: ['$status', 'pending'] }, 1, 0]
              }
            },
            rejectedRequests: {
              $sum: {
                $cond: [{ $eq: ['$status', 'rejected'] }, 1, 0]
              }
            }
          }
        },
        {
          $addFields: {
            completionRate: {
              $cond: [
                { $gt: ['$totalRequests', 0] },
                { $multiply: [{ $divide: ['$completedRequests', '$totalRequests'] }, 100] },
                0
              ]
            }
          }
        },
        { $sort: { '_id': 1 } }
      );

      return await Request.aggregate(pipeline);
    } catch (error) {
      console.error('Error getting analytics by time period:', error);
      throw error;
    }
  }
}

module.exports = AnalyticsService;