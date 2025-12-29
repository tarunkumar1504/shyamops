const AnalyticsService = require('../../../src/services/analyticsService');
const ReportingService = require('../../../src/services/reportingService');

// Mock mongoose and models
jest.mock('mongoose');
jest.mock('../../../src/models/Request');
jest.mock('../../../src/models/User');
jest.mock('../../../src/models/Workflow');

describe('AnalyticsService', () => {
  describe('Service Loading', () => {
    test('should load AnalyticsService without errors', () => {
      expect(AnalyticsService).toBeDefined();
      expect(typeof AnalyticsService.getDashboardAnalytics).toBe('function');
      expect(typeof AnalyticsService.getAnalyticsByDepartment).toBe('function');
      expect(typeof AnalyticsService.getAnalyticsByType).toBe('function');
      expect(typeof AnalyticsService.getAnalyticsByTimePeriod).toBe('function');
    });

    test('should have all required methods', () => {
      const expectedMethods = [
        'getDashboardAnalytics',
        'getRequestVolumeMetrics',
        'getApprovalTimeMetrics',
        'getCompletionRateMetrics',
        'getStatusDistribution',
        'getTypeDistribution',
        'getAnalyticsByDepartment',
        'getAnalyticsByType',
        'getAnalyticsByTimePeriod'
      ];

      expectedMethods.forEach(method => {
        expect(typeof AnalyticsService[method]).toBe('function');
      });
    });
  });
});

describe('ReportingService', () => {
  describe('Service Loading', () => {
    test('should load ReportingService without errors', () => {
      expect(ReportingService).toBeDefined();
      expect(typeof ReportingService.detectBottlenecks).toBe('function');
      expect(typeof ReportingService.generateUserActivityReport).toBe('function');
      expect(typeof ReportingService.exportToCSV).toBe('function');
      expect(typeof ReportingService.exportToJSON).toBe('function');
    });

    test('should have all required methods', () => {
      const expectedMethods = [
        'detectBottlenecks',
        'analyzeApprovalStepBottlenecks',
        'analyzeWorkflowBottlenecks',
        'analyzeUserBottlenecks',
        'analyzeDepartmentBottlenecks',
        'generateUserActivityReport',
        'getUserRequestActivity',
        'getUserApprovalActivity',
        'getUserCommentActivity',
        'exportToCSV',
        'exportToJSON',
        'exportDashboardToCSV',
        'exportBottlenecksToCSV',
        'exportUserActivityToCSV'
      ];

      expectedMethods.forEach(method => {
        expect(typeof ReportingService[method]).toBe('function');
      });
    });
  });

  describe('Export Functionality', () => {
    test('should export simple data to JSON', () => {
      const testData = { test: 'data', number: 123 };
      const result = ReportingService.exportToJSON(testData);
      
      expect(result).toBe(JSON.stringify(testData, null, 2));
    });

    test('should handle CSV export for different report types', () => {
      const dashboardData = {
        generatedAt: new Date('2023-01-01'),
        dateRange: { startDate: '2023-01-01', endDate: '2023-01-31' },
        volumeMetrics: { totalRequests: 100 },
        completionRateMetrics: {
          completedRequests: 80,
          pendingRequests: 15,
          rejectedRequests: 5,
          completionRate: 80,
          pendingRate: 15,
          rejectionRate: 5
        },
        statusDistribution: [
          { _id: 'completed', count: 80 },
          { _id: 'pending', count: 15 },
          { _id: 'rejected', count: 5 }
        ]
      };

      const result = ReportingService.exportToCSV(dashboardData, 'dashboard');
      
      expect(result).toContain('Report Type,Dashboard Analytics');
      expect(result).toContain('Total Requests,100');
      expect(result).toContain('Completed,80,80.00%');
    });
  });
});