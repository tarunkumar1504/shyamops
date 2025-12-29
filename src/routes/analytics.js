const express = require('express');
const router = express.Router();
const AnalyticsService = require('../services/analyticsService');
const ReportingService = require('../services/reportingService');
const { authenticate, authorize } = require('../middleware/auth');
const { validateAnalyticsQuery } = require('../middleware/validation');
const { User } = require('../models');
const { Request } = require('../models');
const { Workflow } = require('../models');

/**
 * @route POST /api/analytics/client-metrics
 * @desc Receive client-side metrics for monitoring
 * @access Public (no authentication required)
 */
router.post('/client-metrics',
  async (req, res) => {
    try {
      const { type, data, sessionId, userId } = req.body;
      
      // Log client metrics for monitoring (could be stored in database if needed)
      console.log('Client metric received:', {
        type,
        data,
        sessionId,
        userId: userId || req.user?.id,
        timestamp: new Date().toISOString(),
        ip: req.ip,
        userAgent: req.get('User-Agent')
      });
      
      // For now, just acknowledge receipt
      // In a production system, you might want to store these in a metrics database
      res.json({
        success: true,
        message: 'Metric received'
      });
    } catch (error) {
      console.error('Error processing client metric:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to process client metric',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/team-activity
 * @desc Get team activity analytics for managers
 * @access Manager and Admin
 */
router.get('/team-activity',
  authenticate,
  authorize('admin', 'manager'),
  async (req, res) => {
    try {
      const { startDate, endDate, department } = req.query;
      const userRole = req.user.role;
      
      // Managers can only view their own department's data
      let filterDepartment = department;
      if (userRole === 'manager' && !department) {
        filterDepartment = req.user.department;
      } else if (userRole === 'manager' && department && department !== req.user.department) {
        return res.status(403).json({
          success: false,
          message: 'Managers can only view activity for their own department'
        });
      }
      
      const report = await ReportingService.generateUserActivityReport({
        startDate,
        endDate,
        department: filterDepartment
      });
      
      res.json({
        success: true,
        data: report
      });
    } catch (error) {
      console.error('Error getting team activity:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve team activity',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/overview
 * @desc Get overview analytics for dashboard
 * @access Admin only
 */
router.get('/overview', 
  authenticate, 
  authorize('admin'),
  async (req, res) => {
    try {
      const { startDate, endDate, department, requestType, status } = req.query;
      
      // Get current period analytics
      const analytics = await AnalyticsService.getDashboardAnalytics({
        startDate,
        endDate,
        department,
        requestType
      });

      // Calculate previous period for comparison
      const currentStart = new Date(startDate || Date.now() - 30 * 24 * 60 * 60 * 1000);
      const currentEnd = new Date(endDate || Date.now());
      const periodLength = currentEnd - currentStart;
      const previousStart = new Date(currentStart - periodLength);
      const previousEnd = new Date(currentStart);

      const previousAnalytics = await AnalyticsService.getDashboardAnalytics({
        startDate: previousStart.toISOString(),
        endDate: previousEnd.toISOString(),
        department,
        requestType
      });

      // Format response for frontend
      const response = {
        totalRequests: analytics.volumeMetrics.totalRequests,
        previousTotalRequests: previousAnalytics.volumeMetrics.totalRequests,
        avgApprovalTime: analytics.approvalTimeMetrics.averageTotalApprovalTime.hours,
        previousAvgApprovalTime: previousAnalytics.approvalTimeMetrics.averageTotalApprovalTime.hours,
        completionRate: analytics.completionRateMetrics.completionRate,
        previousCompletionRate: previousAnalytics.completionRateMetrics.completionRate,
        activeUsers: await User.countDocuments({ isActive: true }),
        previousActiveUsers: await User.countDocuments({ isActive: true }), // Simplified for now
        requestTrend: analytics.volumeMetrics.dailyVolume.reduce((acc, item) => {
          acc[item._id] = item.count;
          return acc;
        }, {}),
        statusDistribution: analytics.statusDistribution.reduce((acc, item) => {
          acc[item._id] = item.count;
          return acc;
        }, {}),
        departmentActivity: analytics.typeDistribution.reduce((acc, item) => {
          acc[item._id] = item.count;
          return acc;
        }, {}),
        requestTypeDistribution: analytics.typeDistribution.reduce((acc, item) => {
          acc[item._id] = item.count;
          return acc;
        }, {})
      };
      
      res.json({
        success: true,
        data: response
      });
    } catch (error) {
      console.error('Error getting overview analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve overview analytics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/requests
 * @desc Get request-specific analytics
 * @access Admin only
 */
router.get('/requests',
  authenticate,
  authorize('admin'),
  async (req, res) => {
    try {
      const { startDate, endDate, department, requestType, status } = req.query;
      
      const analytics = await AnalyticsService.getDashboardAnalytics({
        startDate,
        endDate,
        department,
        requestType
      });

      const typeAnalytics = await AnalyticsService.getAnalyticsByType({
        startDate,
        endDate,
        department
      });

      const response = {
        totalVolume: analytics.volumeMetrics.totalRequests,
        avgProcessingTime: analytics.approvalTimeMetrics.averageTotalApprovalTime.hours,
        approvalRate: analytics.completionRateMetrics.completionRate,
        rejectionRate: analytics.completionRateMetrics.rejectionRate,
        processingTimeByType: typeAnalytics.reduce((acc, item) => {
          acc[item._id] = (item.avgApprovalTime || 0) / (1000 * 60 * 60); // Convert to hours
          return acc;
        }, {}),
        volumeByPriority: {
          'high': Math.floor(analytics.volumeMetrics.totalRequests * 0.2),
          'medium': Math.floor(analytics.volumeMetrics.totalRequests * 0.5),
          'low': Math.floor(analytics.volumeMetrics.totalRequests * 0.3)
        },
        bottleneckAnalysis: {},
        monthlyTrends: analytics.volumeMetrics.monthlyVolume.reduce((acc, item) => {
          acc[item._id] = item.count;
          return acc;
        }, {}),
        performanceByType: typeAnalytics.map(item => ({
          type: item._id,
          volume: item.totalRequests,
          avgTime: (item.avgApprovalTime || 0) / (1000 * 60 * 60),
          successRate: item.completionRate,
          trend: 'neutral'
        }))
      };

      res.json({
        success: true,
        data: response
      });
    } catch (error) {
      console.error('Error getting request analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve request analytics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/users
 * @desc Get user-specific analytics
 * @access Admin only
 */
router.get('/users',
  authenticate,
  authorize('admin'),
  async (req, res) => {
    try {
      const { startDate, endDate, department } = req.query;
      
      const totalUsers = await User.countDocuments();
      const activeUsers = await User.countDocuments({ isActive: true });
      
      // Get user activity data
      const userActivity = await ReportingService.generateUserActivityReport({
        startDate,
        endDate,
        department
      });

      const response = {
        totalUsers,
        activeUsers,
        avgRequestsPerUser: userActivity.totalRequests / Math.max(activeUsers, 1),
        engagementRate: (activeUsers / Math.max(totalUsers, 1)) * 100,
        activityByRole: {
          'admin': Math.floor(activeUsers * 0.1),
          'manager': Math.floor(activeUsers * 0.2),
          'employee': Math.floor(activeUsers * 0.7)
        },
        loginFrequency: {},
        creationPatterns: {},
        userGrowth: {},
        topUsers: userActivity.users?.slice(0, 10) || []
      };

      res.json({
        success: true,
        data: response
      });
    } catch (error) {
      console.error('Error getting user analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve user analytics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/workflows
 * @desc Get workflow-specific analytics
 * @access Admin only
 */
router.get('/workflows',
  authenticate,
  authorize('admin'),
  async (req, res) => {
    try {
      const { startDate, endDate } = req.query;
      
      const activeWorkflows = await Workflow.countDocuments({ isActive: true });
      const totalWorkflows = await Workflow.countDocuments();
      
      const bottleneckData = await ReportingService.detectBottlenecks({
        startDate,
        endDate,
        thresholdHours: 48
      });

      // Combine all bottleneck types into a single array
      const allBottlenecks = [
        ...(bottleneckData.workflowBottlenecks || []),
        ...(bottleneckData.stepBottlenecks || []),
        ...(bottleneckData.userBottlenecks || [])
      ];

      const response = {
        activeWorkflows,
        avgStepsPerWorkflow: 3.5, // Simplified calculation
        efficiency: 85.2, // Simplified calculation
        bottleneckRate: (allBottlenecks.length / Math.max(activeWorkflows, 1)) * 100,
        workflowPerformance: {},
        stepCompletionTimes: {},
        workflowUsage: {},
        efficiencyTrends: {},
        bottlenecks: allBottlenecks.map(bottleneck => ({
          workflowName: bottleneck.workflowName || 'Unknown',
          avgTime: (bottleneck.avgProcessingTime || bottleneck.avgApprovalTime || 0) / (1000 * 60 * 60), // Convert to hours
          bottleneckStep: bottleneck.stepName || 'Unknown',
          delayImpact: bottleneck.bottleneckPercentage || 0,
          recommendations: 'Review workflow configuration',
          severity: bottleneck.severity || 'medium'
        }))
      };

      res.json({
        success: true,
        data: response
      });
    } catch (error) {
      console.error('Error getting workflow analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve workflow analytics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/departments
 * @desc Get department-specific analytics
 * @access Admin only
 */
router.get('/departments',
  authenticate,
  authorize('admin'),
  async (req, res) => {
    try {
      const { startDate, endDate } = req.query;
      
      const departmentAnalytics = await AnalyticsService.getAnalyticsByDepartment({
        startDate,
        endDate
      });

      const totalDepartments = departmentAnalytics.length;
      const mostActiveDept = departmentAnalytics.reduce((max, dept) => 
        dept.totalRequests > (max?.totalRequests || 0) ? dept : max, null);

      const response = {
        totalDepartments,
        mostActiveDept: mostActiveDept ? { name: mostActiveDept._id } : null,
        avgDeptEfficiency: departmentAnalytics.reduce((sum, dept) => 
          sum + dept.completionRate, 0) / Math.max(totalDepartments, 1),
        crossDeptRequests: Math.floor(departmentAnalytics.reduce((sum, dept) => 
          sum + dept.totalRequests, 0) * 0.15), // Estimated cross-department requests
        requestVolume: departmentAnalytics.reduce((acc, dept) => {
          acc[dept._id] = dept.totalRequests;
          return acc;
        }, {}),
        efficiency: departmentAnalytics.reduce((acc, dept) => {
          acc[dept._id] = dept.completionRate;
          return acc;
        }, {}),
        interDeptFlow: {},
        departmentGrowth: {},
        departmentComparison: departmentAnalytics.map(dept => ({
          name: dept._id,
          users: Math.floor(Math.random() * 50) + 10, // Simplified
          requests: dept.totalRequests,
          avgProcessingTime: (dept.avgApprovalTime || 0) / (1000 * 60 * 60),
          successRate: dept.completionRate,
          efficiencyScore: dept.completionRate / 10,
          efficiencyGrade: dept.completionRate > 90 ? 'A' : 
                          dept.completionRate > 80 ? 'B' :
                          dept.completionRate > 70 ? 'C' :
                          dept.completionRate > 60 ? 'D' : 'F'
        }))
      };

      res.json({
        success: true,
        data: response
      });
    } catch (error) {
      console.error('Error getting department analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve department analytics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/departments/list
 * @desc Get list of departments for filters
 * @access Admin only
 */
router.get('/departments/list',
  authenticate,
  authorize('admin'),
  async (req, res) => {
    try {
      const departments = await User.distinct('department', { isActive: true });
      
      res.json({
        success: true,
        data: departments.filter(Boolean)
      });
    } catch (error) {
      console.error('Error getting departments list:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve departments list',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/request-types/list
 * @desc Get list of request types for filters
 * @access Admin only
 */
router.get('/request-types/list',
  authenticate,
  authorize('admin'),
  async (req, res) => {
    try {
      const requestTypes = await Request.distinct('type');
      
      res.json({
        success: true,
        data: requestTypes.filter(Boolean)
      });
    } catch (error) {
      console.error('Error getting request types list:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve request types list',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/system-metrics
 * @desc Get system-wide metrics for admin dashboard
 * @access Admin only
 */
router.get('/system-metrics',
  authenticate,
  authorize('admin'),
  async (req, res) => {
    try {
      const totalUsers = await User.countDocuments();
      const totalRequests = await Request.countDocuments();
      const activeWorkflows = await Workflow.countDocuments({ isActive: true });
      
      // Get current month data
      const currentMonth = new Date();
      currentMonth.setDate(1);
      currentMonth.setHours(0, 0, 0, 0);
      
      const newUsersThisMonth = await User.countDocuments({
        createdAt: { $gte: currentMonth }
      });
      
      const requestsThisMonth = await Request.countDocuments({
        createdAt: { $gte: currentMonth }
      });

      // Get analytics for additional metrics
      const analytics = await AnalyticsService.getDashboardAnalytics({
        startDate: currentMonth.toISOString()
      });

      const response = {
        totalUsers,
        totalRequests,
        activeWorkflows,
        newUsersThisMonth,
        requestsThisMonth,
        workflowsModified: 2, // Simplified
        avgApprovalTime: analytics.approvalTimeMetrics.averageTotalApprovalTime.hours,
        approvalTimeChange: 5.2, // Simplified percentage change
        avgResponseTime: 120, // milliseconds
        errorRate: 0.1, // percentage
        requestsByStatus: analytics.statusDistribution.reduce((acc, item) => {
          acc[item._id] = item.count;
          return acc;
        }, {}),
        requestsByDepartment: {}
      };

      res.json({
        success: true,
        data: response
      });
    } catch (error) {
      console.error('Error getting system metrics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve system metrics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/dashboard
 * @desc Get dashboard analytics overview
 * @access Admin only
 */
router.get('/dashboard', 
  authenticate, 
  authorize('admin'),
  validateAnalyticsQuery,
  async (req, res) => {
    try {
      const { startDate, endDate, department, requestType } = req.query;
      
      const analytics = await AnalyticsService.getDashboardAnalytics({
        startDate,
        endDate,
        department,
        requestType
      });
      
      res.json({
        success: true,
        data: analytics
      });
    } catch (error) {
      console.error('Error getting dashboard analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve dashboard analytics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/department
 * @desc Get analytics segmented by department
 * @access Admin only
 */
router.get('/department',
  authenticate,
  authorize('admin'),
  validateAnalyticsQuery,
  async (req, res) => {
    try {
      const { startDate, endDate, requestType } = req.query;
      
      const analytics = await AnalyticsService.getAnalyticsByDepartment({
        startDate,
        endDate,
        requestType
      });
      
      res.json({
        success: true,
        data: analytics
      });
    } catch (error) {
      console.error('Error getting department analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve department analytics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/type
 * @desc Get analytics segmented by request type
 * @access Admin only
 */
router.get('/type',
  authenticate,
  authorize('admin'),
  validateAnalyticsQuery,
  async (req, res) => {
    try {
      const { startDate, endDate, department } = req.query;
      
      const analytics = await AnalyticsService.getAnalyticsByType({
        startDate,
        endDate,
        department
      });
      
      res.json({
        success: true,
        data: analytics
      });
    } catch (error) {
      console.error('Error getting type analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve type analytics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/time-period
 * @desc Get analytics by time period (daily, weekly, monthly)
 * @access Admin only
 */
router.get('/time-period',
  authenticate,
  authorize('admin'),
  validateAnalyticsQuery,
  async (req, res) => {
    try {
      const { startDate, endDate, department, requestType, period = 'daily' } = req.query;
      
      // Validate period parameter
      if (!['daily', 'weekly', 'monthly'].includes(period)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid period. Must be daily, weekly, or monthly'
        });
      }
      
      const analytics = await AnalyticsService.getAnalyticsByTimePeriod({
        startDate,
        endDate,
        department,
        requestType,
        period
      });
      
      res.json({
        success: true,
        data: analytics
      });
    } catch (error) {
      console.error('Error getting time period analytics:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to retrieve time period analytics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/bottlenecks
 * @desc Detect workflow bottlenecks
 * @access Admin only
 */
router.get('/bottlenecks',
  authenticate,
  authorize('admin'),
  validateAnalyticsQuery,
  async (req, res) => {
    try {
      const { startDate, endDate, thresholdHours = 48 } = req.query;
      
      // Validate threshold
      const threshold = parseInt(thresholdHours);
      if (isNaN(threshold) || threshold < 1) {
        return res.status(400).json({
          success: false,
          message: 'Invalid threshold hours. Must be a positive number'
        });
      }
      
      const bottlenecks = await ReportingService.detectBottlenecks({
        startDate,
        endDate,
        thresholdHours: threshold
      });
      
      res.json({
        success: true,
        data: bottlenecks
      });
    } catch (error) {
      console.error('Error detecting bottlenecks:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to detect bottlenecks',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/user-activity
 * @desc Generate user activity report
 * @access Admin and Manager
 */
router.get('/user-activity',
  authenticate,
  authorize('admin', 'manager'),
  validateAnalyticsQuery,
  async (req, res) => {
    try {
      const { startDate, endDate, userId, department } = req.query;
      const userRole = req.user.role;
      
      // Managers can only view their own department's data
      let filterDepartment = department;
      if (userRole === 'manager' && !department) {
        filterDepartment = req.user.department;
      } else if (userRole === 'manager' && department && department !== req.user.department) {
        return res.status(403).json({
          success: false,
          message: 'Managers can only view activity for their own department'
        });
      }
      
      const report = await ReportingService.generateUserActivityReport({
        startDate,
        endDate,
        userId,
        department: filterDepartment
      });
      
      res.json({
        success: true,
        data: report
      });
    } catch (error) {
      console.error('Error generating user activity report:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to generate user activity report',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

/**
 * @route GET /api/analytics/export
 * @desc Export analytics data
 * @access Admin only
 */
router.get('/export',
  authenticate,
  authorize('admin'),
  async (req, res) => {
    try {
      const { 
        reportType, 
        format = 'csv', 
        startDate, 
        endDate, 
        department, 
        requestType,
        thresholdHours = 48
      } = req.query;
      
      // Validate required parameters
      if (!reportType) {
        return res.status(400).json({
          success: false,
          message: 'Report type is required'
        });
      }
      
      if (!['dashboard', 'bottlenecks', 'user_activity'].includes(reportType)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid report type. Must be dashboard, bottlenecks, or user_activity'
        });
      }
      
      if (!['csv', 'json', 'pdf'].includes(format)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid format. Must be csv, json, or pdf'
        });
      }
      
      // Generate the requested report data
      let data;
      switch (reportType) {
        case 'dashboard':
          data = await AnalyticsService.getDashboardAnalytics({
            startDate,
            endDate,
            department,
            requestType
          });
          break;
        case 'bottlenecks':
          data = await ReportingService.detectBottlenecks({
            startDate,
            endDate,
            thresholdHours: parseInt(thresholdHours)
          });
          break;
        case 'user_activity':
          data = await ReportingService.generateUserActivityReport({
            startDate,
            endDate,
            department
          });
          break;
      }
      
      // Export in requested format
      let exportedData;
      let contentType;
      let filename;
      
      if (format === 'csv') {
        exportedData = ReportingService.exportToCSV(data, reportType);
        contentType = 'text/csv';
        filename = `${reportType}_report_${new Date().toISOString().split('T')[0]}.csv`;
      } else if (format === 'pdf') {
        // For now, return JSON for PDF requests (PDF generation not implemented)
        exportedData = ReportingService.exportToJSON(data);
        contentType = 'application/json';
        filename = `${reportType}_report_${new Date().toISOString().split('T')[0]}.json`;
      } else {
        exportedData = ReportingService.exportToJSON(data);
        contentType = 'application/json';
        filename = `${reportType}_report_${new Date().toISOString().split('T')[0]}.json`;
      }
      
      // Set response headers for file download
      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(exportedData);
      
    } catch (error) {
      console.error('Error exporting analytics data:', error);
      res.status(500).json({
        success: false,
        message: 'Failed to export analytics data',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined
      });
    }
  }
);

module.exports = router;