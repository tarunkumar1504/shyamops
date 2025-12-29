const mongoose = require('mongoose');
const Request = require('../models/Request');
const User = require('../models/User');
const Workflow = require('../models/Workflow');
const AnalyticsService = require('./analyticsService');

/**
 * Reporting Service
 * Provides comprehensive reporting functionality including bottleneck detection,
 * user activity reports, and data export capabilities
 */
class ReportingService {

  /**
   * Detect workflow bottlenecks
   * @param {Object} options - Bottleneck detection options
   * @param {Date} options.startDate - Start date for analysis
   * @param {Date} options.endDate - End date for analysis
   * @param {Number} options.thresholdHours - Threshold in hours for bottleneck detection
   * @returns {Promise<Object>} Bottleneck analysis report
   */
  static async detectBottlenecks(options = {}) {
    try {
      const { startDate, endDate, thresholdHours = 48 } = options;
      const thresholdMs = thresholdHours * 60 * 60 * 1000;
      
      const matchCriteria = {};
      if (startDate || endDate) {
        matchCriteria.createdAt = {};
        if (startDate) matchCriteria.createdAt.$gte = new Date(startDate);
        if (endDate) matchCriteria.createdAt.$lte = new Date(endDate);
      }

      // Analyze approval step bottlenecks
      const stepBottlenecks = await this.analyzeApprovalStepBottlenecks(matchCriteria, thresholdMs);
      
      // Analyze workflow bottlenecks
      const workflowBottlenecks = await this.analyzeWorkflowBottlenecks(matchCriteria, thresholdMs);
      
      // Analyze user bottlenecks (slow approvers)
      const userBottlenecks = await this.analyzeUserBottlenecks(matchCriteria, thresholdMs);
      
      // Analyze department bottlenecks
      const departmentBottlenecks = await this.analyzeDepartmentBottlenecks(matchCriteria, thresholdMs);

      return {
        analysisDate: new Date(),
        dateRange: { startDate, endDate },
        thresholdHours,
        stepBottlenecks,
        workflowBottlenecks,
        userBottlenecks,
        departmentBottlenecks,
        summary: {
          totalBottlenecks: stepBottlenecks.length + workflowBottlenecks.length + userBottlenecks.length,
          criticalBottlenecks: [
            ...stepBottlenecks.filter(b => b.severity === 'critical'),
            ...workflowBottlenecks.filter(b => b.severity === 'critical'),
            ...userBottlenecks.filter(b => b.severity === 'critical')
          ].length
        }
      };
    } catch (error) {
      console.error('Error detecting bottlenecks:', error);
      throw error;
    }
  }

  /**
   * Analyze approval step bottlenecks
   * @param {Object} matchCriteria - Base match criteria
   * @param {Number} thresholdMs - Threshold in milliseconds
   * @returns {Promise<Array>} Step bottlenecks
   */
  static async analyzeApprovalStepBottlenecks(matchCriteria, thresholdMs) {
    try {
      const pipeline = [
        { $match: matchCriteria },
        { $unwind: '$approvalHistory' },
        {
          $match: {
            'approvalHistory.status': { $in: ['approved', 'rejected'] }
          }
        },
        {
          $addFields: {
            approvalTime: {
              $subtract: ['$approvalHistory.timestamp', '$createdAt']
            }
          }
        },
        {
          $group: {
            _id: '$approvalHistory.stepId',
            avgApprovalTime: { $avg: '$approvalTime' },
            maxApprovalTime: { $max: '$approvalTime' },
            minApprovalTime: { $min: '$approvalTime' },
            totalApprovals: { $sum: 1 },
            slowApprovals: {
              $sum: {
                $cond: [{ $gt: ['$approvalTime', thresholdMs] }, 1, 0]
              }
            }
          }
        },
        {
          $match: {
            $or: [
              { avgApprovalTime: { $gt: thresholdMs } },
              { slowApprovals: { $gt: 0 } }
            ]
          }
        },
        {
          $addFields: {
            severity: {
              $cond: [
                { $gt: ['$avgApprovalTime', thresholdMs * 2] },
                'critical',
                { $cond: [
                  { $gt: ['$avgApprovalTime', thresholdMs] },
                  'high',
                  'medium'
                ]}
              ]
            },
            bottleneckPercentage: {
              $multiply: [
                { $divide: ['$slowApprovals', '$totalApprovals'] },
                100
              ]
            }
          }
        },
        { $sort: { avgApprovalTime: -1 } }
      ];

      const bottlenecks = await Request.aggregate(pipeline);
      
      // Enrich with workflow step information
      for (const bottleneck of bottlenecks) {
        try {
          const workflow = await Workflow.findOne({
            'steps._id': bottleneck._id
          }).select('name steps');
          
          if (workflow) {
            const step = workflow.steps.find(s => s._id.toString() === bottleneck._id.toString());
            bottleneck.workflowName = workflow.name;
            bottleneck.stepName = step?.name || 'Unknown Step';
            bottleneck.stepDescription = step?.description || '';
          }
        } catch (err) {
          console.warn('Could not enrich bottleneck with workflow info:', err.message);
        }
      }

      return bottlenecks;
    } catch (error) {
      console.error('Error analyzing approval step bottlenecks:', error);
      throw error;
    }
  }

  /**
   * Analyze workflow bottlenecks
   * @param {Object} matchCriteria - Base match criteria
   * @param {Number} thresholdMs - Threshold in milliseconds
   * @returns {Promise<Array>} Workflow bottlenecks
   */
  static async analyzeWorkflowBottlenecks(matchCriteria, thresholdMs) {
    try {
      const pipeline = [
        { $match: { ...matchCriteria, workflowId: { $ne: null } } },
        {
          $addFields: {
            totalProcessingTime: {
              $cond: [
                { $ne: ['$completedAt', null] },
                { $subtract: ['$completedAt', '$createdAt'] },
                { $subtract: [new Date(), '$createdAt'] }
              ]
            }
          }
        },
        {
          $group: {
            _id: '$workflowId',
            avgProcessingTime: { $avg: '$totalProcessingTime' },
            maxProcessingTime: { $max: '$totalProcessingTime' },
            minProcessingTime: { $min: '$totalProcessingTime' },
            totalRequests: { $sum: 1 },
            slowRequests: {
              $sum: {
                $cond: [{ $gt: ['$totalProcessingTime', thresholdMs] }, 1, 0]
              }
            },
            pendingRequests: {
              $sum: {
                $cond: [{ $eq: ['$status', 'pending'] }, 1, 0]
              }
            }
          }
        },
        {
          $match: {
            $or: [
              { avgProcessingTime: { $gt: thresholdMs } },
              { slowRequests: { $gt: 0 } }
            ]
          }
        },
        {
          $addFields: {
            severity: {
              $cond: [
                { $gt: ['$avgProcessingTime', thresholdMs * 3] },
                'critical',
                { $cond: [
                  { $gt: ['$avgProcessingTime', thresholdMs * 1.5] },
                  'high',
                  'medium'
                ]}
              ]
            },
            bottleneckPercentage: {
              $multiply: [
                { $divide: ['$slowRequests', '$totalRequests'] },
                100
              ]
            }
          }
        },
        { $sort: { avgProcessingTime: -1 } }
      ];

      const bottlenecks = await Request.aggregate(pipeline);
      
      // Enrich with workflow information
      for (const bottleneck of bottlenecks) {
        try {
          const workflow = await Workflow.findById(bottleneck._id).select('name description');
          if (workflow) {
            bottleneck.workflowName = workflow.name;
            bottleneck.workflowDescription = workflow.description;
          }
        } catch (err) {
          console.warn('Could not enrich workflow bottleneck:', err.message);
        }
      }

      return bottlenecks;
    } catch (error) {
      console.error('Error analyzing workflow bottlenecks:', error);
      throw error;
    }
  }

  /**
   * Analyze user bottlenecks (slow approvers)
   * @param {Object} matchCriteria - Base match criteria
   * @param {Number} thresholdMs - Threshold in milliseconds
   * @returns {Promise<Array>} User bottlenecks
   */
  static async analyzeUserBottlenecks(matchCriteria, thresholdMs) {
    try {
      const pipeline = [
        { $match: matchCriteria },
        { $unwind: '$approvalHistory' },
        {
          $match: {
            'approvalHistory.status': { $in: ['approved', 'rejected'] }
          }
        },
        {
          $addFields: {
            approvalTime: {
              $subtract: ['$approvalHistory.timestamp', '$createdAt']
            }
          }
        },
        {
          $group: {
            _id: '$approvalHistory.approverId',
            avgApprovalTime: { $avg: '$approvalTime' },
            maxApprovalTime: { $max: '$approvalTime' },
            totalApprovals: { $sum: 1 },
            slowApprovals: {
              $sum: {
                $cond: [{ $gt: ['$approvalTime', thresholdMs] }, 1, 0]
              }
            }
          }
        },
        {
          $match: {
            $or: [
              { avgApprovalTime: { $gt: thresholdMs } },
              { slowApprovals: { $gte: 3 } } // At least 3 slow approvals
            ]
          }
        },
        {
          $addFields: {
            severity: {
              $cond: [
                { $gt: ['$avgApprovalTime', thresholdMs * 2] },
                'critical',
                { $cond: [
                  { $gt: ['$avgApprovalTime', thresholdMs] },
                  'high',
                  'medium'
                ]}
              ]
            },
            bottleneckPercentage: {
              $multiply: [
                { $divide: ['$slowApprovals', '$totalApprovals'] },
                100
              ]
            }
          }
        },
        { $sort: { avgApprovalTime: -1 } }
      ];

      const bottlenecks = await Request.aggregate(pipeline);
      
      // Enrich with user information
      for (const bottleneck of bottlenecks) {
        try {
          const user = await User.findById(bottleneck._id).select('firstName lastName email department role');
          if (user) {
            bottleneck.userName = user.getFullName();
            bottleneck.userEmail = user.email;
            bottleneck.userDepartment = user.department;
            bottleneck.userRole = user.role;
          }
        } catch (err) {
          console.warn('Could not enrich user bottleneck:', err.message);
        }
      }

      return bottlenecks;
    } catch (error) {
      console.error('Error analyzing user bottlenecks:', error);
      throw error;
    }
  }

  /**
   * Analyze department bottlenecks
   * @param {Object} matchCriteria - Base match criteria
   * @param {Number} thresholdMs - Threshold in milliseconds
   * @returns {Promise<Array>} Department bottlenecks
   */
  static async analyzeDepartmentBottlenecks(matchCriteria, thresholdMs) {
    try {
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
          $addFields: {
            totalProcessingTime: {
              $cond: [
                { $ne: ['$completedAt', null] },
                { $subtract: ['$completedAt', '$createdAt'] },
                { $subtract: [new Date(), '$createdAt'] }
              ]
            }
          }
        },
        {
          $group: {
            _id: '$requester.department',
            avgProcessingTime: { $avg: '$totalProcessingTime' },
            totalRequests: { $sum: 1 },
            slowRequests: {
              $sum: {
                $cond: [{ $gt: ['$totalProcessingTime', thresholdMs] }, 1, 0]
              }
            },
            pendingRequests: {
              $sum: {
                $cond: [{ $eq: ['$status', 'pending'] }, 1, 0]
              }
            }
          }
        },
        {
          $match: {
            $or: [
              { avgProcessingTime: { $gt: thresholdMs } },
              { slowRequests: { $gte: 5 } } // At least 5 slow requests
            ]
          }
        },
        {
          $addFields: {
            severity: {
              $cond: [
                { $gt: ['$avgProcessingTime', thresholdMs * 2] },
                'critical',
                { $cond: [
                  { $gt: ['$avgProcessingTime', thresholdMs] },
                  'high',
                  'medium'
                ]}
              ]
            },
            bottleneckPercentage: {
              $multiply: [
                { $divide: ['$slowRequests', '$totalRequests'] },
                100
              ]
            }
          }
        },
        { $sort: { avgProcessingTime: -1 } }
      ];

      return await Request.aggregate(pipeline);
    } catch (error) {
      console.error('Error analyzing department bottlenecks:', error);
      throw error;
    }
  }

  /**
   * Generate user activity report
   * @param {Object} options - Report options
   * @param {Date} options.startDate - Start date for report
   * @param {Date} options.endDate - End date for report
   * @param {String} options.userId - Specific user ID (optional)
   * @param {String} options.department - Department filter (optional)
   * @returns {Promise<Object>} User activity report
   */
  static async generateUserActivityReport(options = {}) {
    try {
      const { startDate, endDate, userId, department } = options;
      
      const matchCriteria = {};
      if (startDate || endDate) {
        matchCriteria.createdAt = {};
        if (startDate) matchCriteria.createdAt.$gte = new Date(startDate);
        if (endDate) matchCriteria.createdAt.$lte = new Date(endDate);
      }

      // Get request creation activity
      const requestActivity = await this.getUserRequestActivity(matchCriteria, userId, department);
      
      // Get approval activity
      const approvalActivity = await this.getUserApprovalActivity(matchCriteria, userId, department);
      
      // Get comment activity
      const commentActivity = await this.getUserCommentActivity(matchCriteria, userId, department);

      return {
        reportDate: new Date(),
        dateRange: { startDate, endDate },
        filters: { userId, department },
        requestActivity,
        approvalActivity,
        commentActivity,
        summary: {
          totalUsers: new Set([
            ...requestActivity.map(u => u._id),
            ...approvalActivity.map(u => u._id),
            ...commentActivity.map(u => u._id)
          ]).size,
          mostActiveRequesters: requestActivity.slice(0, 10),
          mostActiveApprovers: approvalActivity.slice(0, 10),
          mostActiveCommenters: commentActivity.slice(0, 10)
        }
      };
    } catch (error) {
      console.error('Error generating user activity report:', error);
      throw error;
    }
  }

  /**
   * Get user request creation activity
   * @param {Object} matchCriteria - Base match criteria
   * @param {String} userId - Specific user ID (optional)
   * @param {String} department - Department filter (optional)
   * @returns {Promise<Array>} Request activity data
   */
  static async getUserRequestActivity(matchCriteria, userId, department) {
    try {
      let pipeline = [];
      
      if (userId) {
        matchCriteria.requesterId = new mongoose.Types.ObjectId(userId);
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
            _id: '$requesterId',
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
            requestTypes: { $addToSet: '$type' },
            avgRequestsPerDay: {
              $avg: {
                $dayOfYear: '$createdAt'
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
        { $sort: { totalRequests: -1 } }
      );

      const activity = await Request.aggregate(pipeline);
      
      // Enrich with user information
      for (const item of activity) {
        try {
          const user = await User.findById(item._id).select('firstName lastName email department role');
          if (user) {
            item.userName = user.getFullName();
            item.userEmail = user.email;
            item.userDepartment = user.department;
            item.userRole = user.role;
          }
        } catch (err) {
          console.warn('Could not enrich user activity:', err.message);
        }
      }

      return activity;
    } catch (error) {
      console.error('Error getting user request activity:', error);
      throw error;
    }
  }

  /**
   * Get user approval activity
   * @param {Object} matchCriteria - Base match criteria
   * @param {String} userId - Specific user ID (optional)
   * @param {String} department - Department filter (optional)
   * @returns {Promise<Array>} Approval activity data
   */
  static async getUserApprovalActivity(matchCriteria, userId, department) {
    try {
      let pipeline = [{ $match: matchCriteria }];
      
      pipeline.push(
        { $unwind: '$approvalHistory' },
        {
          $match: {
            'approvalHistory.status': { $in: ['approved', 'rejected'] }
          }
        }
      );

      if (userId) {
        pipeline.push({
          $match: {
            'approvalHistory.approverId': new mongoose.Types.ObjectId(userId)
          }
        });
      }

      pipeline.push(
        {
          $group: {
            _id: '$approvalHistory.approverId',
            totalApprovals: { $sum: 1 },
            approvedCount: {
              $sum: {
                $cond: [{ $eq: ['$approvalHistory.status', 'approved'] }, 1, 0]
              }
            },
            rejectedCount: {
              $sum: {
                $cond: [{ $eq: ['$approvalHistory.status', 'rejected'] }, 1, 0]
              }
            },
            avgApprovalTime: {
              $avg: {
                $subtract: ['$approvalHistory.timestamp', '$createdAt']
              }
            }
          }
        },
        {
          $addFields: {
            approvalRate: {
              $cond: [
                { $gt: ['$totalApprovals', 0] },
                { $multiply: [{ $divide: ['$approvedCount', '$totalApprovals'] }, 100] },
                0
              ]
            }
          }
        },
        { $sort: { totalApprovals: -1 } }
      );

      const activity = await Request.aggregate(pipeline);
      
      // Filter by department if specified
      if (department) {
        const filteredActivity = [];
        for (const item of activity) {
          try {
            const user = await User.findById(item._id).select('department');
            if (user && user.department === department) {
              filteredActivity.push(item);
            }
          } catch (err) {
            console.warn('Could not check user department:', err.message);
          }
        }
        return filteredActivity;
      }

      // Enrich with user information
      for (const item of activity) {
        try {
          const user = await User.findById(item._id).select('firstName lastName email department role');
          if (user) {
            item.userName = user.getFullName();
            item.userEmail = user.email;
            item.userDepartment = user.department;
            item.userRole = user.role;
          }
        } catch (err) {
          console.warn('Could not enrich approval activity:', err.message);
        }
      }

      return activity;
    } catch (error) {
      console.error('Error getting user approval activity:', error);
      throw error;
    }
  }

  /**
   * Get user comment activity
   * @param {Object} matchCriteria - Base match criteria
   * @param {String} userId - Specific user ID (optional)
   * @param {String} department - Department filter (optional)
   * @returns {Promise<Array>} Comment activity data
   */
  static async getUserCommentActivity(matchCriteria, userId, department) {
    try {
      let pipeline = [{ $match: matchCriteria }];
      
      pipeline.push(
        { $unwind: '$comments' }
      );

      if (userId) {
        pipeline.push({
          $match: {
            'comments.authorId': new mongoose.Types.ObjectId(userId)
          }
        });
      }

      pipeline.push(
        {
          $group: {
            _id: '$comments.authorId',
            totalComments: { $sum: 1 },
            internalComments: {
              $sum: {
                $cond: [{ $eq: ['$comments.isInternal', true] }, 1, 0]
              }
            },
            publicComments: {
              $sum: {
                $cond: [{ $eq: ['$comments.isInternal', false] }, 1, 0]
              }
            },
            avgCommentLength: {
              $avg: { $strLenCP: '$comments.content' }
            }
          }
        },
        { $sort: { totalComments: -1 } }
      );

      const activity = await Request.aggregate(pipeline);
      
      // Filter by department if specified
      if (department) {
        const filteredActivity = [];
        for (const item of activity) {
          try {
            const user = await User.findById(item._id).select('department');
            if (user && user.department === department) {
              filteredActivity.push(item);
            }
          } catch (err) {
            console.warn('Could not check user department:', err.message);
          }
        }
        return filteredActivity;
      }

      // Enrich with user information
      for (const item of activity) {
        try {
          const user = await User.findById(item._id).select('firstName lastName email department role');
          if (user) {
            item.userName = user.getFullName();
            item.userEmail = user.email;
            item.userDepartment = user.department;
            item.userRole = user.role;
          }
        } catch (err) {
          console.warn('Could not enrich comment activity:', err.message);
        }
      }

      return activity;
    } catch (error) {
      console.error('Error getting user comment activity:', error);
      throw error;
    }
  }

  /**
   * Export analytics data to CSV format
   * @param {Object} data - Data to export
   * @param {String} reportType - Type of report ('dashboard', 'bottlenecks', 'user_activity')
   * @returns {String} CSV formatted string
   */
  static exportToCSV(data, reportType) {
    try {
      let csvContent = '';
      
      switch (reportType) {
        case 'dashboard':
          csvContent = this.exportDashboardToCSV(data);
          break;
        case 'bottlenecks':
          csvContent = this.exportBottlenecksToCSV(data);
          break;
        case 'user_activity':
          csvContent = this.exportUserActivityToCSV(data);
          break;
        default:
          throw new Error(`Unsupported report type: ${reportType}`);
      }
      
      return csvContent;
    } catch (error) {
      console.error('Error exporting to CSV:', error);
      throw error;
    }
  }

  /**
   * Export dashboard analytics to CSV
   * @param {Object} data - Dashboard analytics data
   * @returns {String} CSV formatted string
   */
  static exportDashboardToCSV(data) {
    let csv = 'Report Type,Dashboard Analytics\n';
    csv += `Generated At,${data.generatedAt}\n`;
    csv += `Date Range,${data.dateRange.startDate || 'N/A'} to ${data.dateRange.endDate || 'N/A'}\n\n`;
    
    // Volume metrics
    csv += 'Volume Metrics\n';
    csv += 'Metric,Value\n';
    csv += `Total Requests,${data.volumeMetrics.totalRequests}\n\n`;
    
    // Completion rates
    csv += 'Completion Metrics\n';
    csv += 'Metric,Count,Percentage\n';
    csv += `Completed,${data.completionRateMetrics.completedRequests},${data.completionRateMetrics.completionRate.toFixed(2)}%\n`;
    csv += `Pending,${data.completionRateMetrics.pendingRequests},${data.completionRateMetrics.pendingRate.toFixed(2)}%\n`;
    csv += `Rejected,${data.completionRateMetrics.rejectedRequests},${data.completionRateMetrics.rejectionRate.toFixed(2)}%\n\n`;
    
    // Status distribution
    csv += 'Status Distribution\n';
    csv += 'Status,Count\n';
    data.statusDistribution.forEach(item => {
      csv += `${item._id},${item.count}\n`;
    });
    
    return csv;
  }

  /**
   * Export bottlenecks report to CSV
   * @param {Object} data - Bottlenecks data
   * @returns {String} CSV formatted string
   */
  static exportBottlenecksToCSV(data) {
    let csv = 'Report Type,Bottleneck Analysis\n';
    csv += `Generated At,${data.analysisDate}\n`;
    csv += `Threshold Hours,${data.thresholdHours}\n\n`;
    
    // Workflow bottlenecks
    csv += 'Workflow Bottlenecks\n';
    csv += 'Workflow Name,Severity,Avg Processing Time (hours),Bottleneck Percentage,Total Requests\n';
    data.workflowBottlenecks.forEach(item => {
      const avgHours = (item.avgProcessingTime / (1000 * 60 * 60)).toFixed(2);
      csv += `${item.workflowName || 'Unknown'},${item.severity},${avgHours},${item.bottleneckPercentage.toFixed(2)}%,${item.totalRequests}\n`;
    });
    csv += '\n';
    
    // User bottlenecks
    csv += 'User Bottlenecks\n';
    csv += 'User Name,Department,Severity,Avg Approval Time (hours),Bottleneck Percentage,Total Approvals\n';
    data.userBottlenecks.forEach(item => {
      const avgHours = (item.avgApprovalTime / (1000 * 60 * 60)).toFixed(2);
      csv += `${item.userName || 'Unknown'},${item.userDepartment || 'Unknown'},${item.severity},${avgHours},${item.bottleneckPercentage.toFixed(2)}%,${item.totalApprovals}\n`;
    });
    
    return csv;
  }

  /**
   * Export user activity report to CSV
   * @param {Object} data - User activity data
   * @returns {String} CSV formatted string
   */
  static exportUserActivityToCSV(data) {
    let csv = 'Report Type,User Activity Report\n';
    csv += `Generated At,${data.reportDate}\n\n`;
    
    // Request activity
    csv += 'Request Creation Activity\n';
    csv += 'User Name,Department,Total Requests,Completed,Pending,Rejected,Completion Rate\n';
    data.requestActivity.forEach(item => {
      csv += `${item.userName || 'Unknown'},${item.userDepartment || 'Unknown'},${item.totalRequests},${item.completedRequests},${item.pendingRequests},${item.rejectedRequests},${item.completionRate.toFixed(2)}%\n`;
    });
    csv += '\n';
    
    // Approval activity
    csv += 'Approval Activity\n';
    csv += 'User Name,Department,Total Approvals,Approved,Rejected,Approval Rate,Avg Approval Time (hours)\n';
    data.approvalActivity.forEach(item => {
      const avgHours = (item.avgApprovalTime / (1000 * 60 * 60)).toFixed(2);
      csv += `${item.userName || 'Unknown'},${item.userDepartment || 'Unknown'},${item.totalApprovals},${item.approvedCount},${item.rejectedCount},${item.approvalRate.toFixed(2)}%,${avgHours}\n`;
    });
    
    return csv;
  }

  /**
   * Export analytics data to JSON format
   * @param {Object} data - Data to export
   * @returns {String} JSON formatted string
   */
  static exportToJSON(data) {
    try {
      return JSON.stringify(data, null, 2);
    } catch (error) {
      console.error('Error exporting to JSON:', error);
      throw error;
    }
  }
}

module.exports = ReportingService;