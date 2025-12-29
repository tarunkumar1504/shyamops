const { Request } = require('../models');
const notificationService = require('./notificationService');
const websocketService = require('./websocketService');

/**
 * Service for managing request status changes and history tracking
 */
class RequestStatusService {
  
  /**
   * Update request status with comprehensive history tracking
   * @param {string} requestId - Request ID
   * @param {string} newStatus - New status to set
   * @param {string} userId - User making the change
   * @param {Object} options - Additional options
   * @param {string} options.comments - Comments for the status change
   * @param {string} options.reason - Reason for status change
   * @param {Object} options.metadata - Additional metadata
   * @returns {Promise<Object>} Updated request with history
   */
  static async updateRequestStatus(requestId, newStatus, userId, options = {}) {
    const { comments, reason, metadata = {} } = options;
    
    try {
      const request = await Request.findById(requestId);
      if (!request) {
        throw new Error('Request not found');
      }

      const oldStatus = request.status;
      
      // Validate status transition
      const isValidTransition = this.isValidStatusTransition(oldStatus, newStatus);
      if (!isValidTransition) {
        throw new Error(`Invalid status transition from ${oldStatus} to ${newStatus}`);
      }

      // Create status history entry
      const statusHistoryEntry = {
        fromStatus: oldStatus,
        toStatus: newStatus,
        changedBy: userId,
        changedAt: new Date(),
        comments,
        reason,
        metadata
      };

      // Initialize statusHistory array if it doesn't exist
      if (!request.statusHistory) {
        request.statusHistory = [];
      }

      // Add to status history
      request.statusHistory.push(statusHistoryEntry);

      // Update the status
      request.status = newStatus;

      // Handle status-specific logic
      await this.handleStatusSpecificLogic(request, newStatus, userId, options);

      // Save the request
      await request.save();

      // Send notifications for status change
      try {
        await notificationService.notifyRequestStatusChange(
          request,
          userId,
          oldStatus,
          newStatus
        );

        // Send real-time update
        const affectedUsers = [request.requesterId.toString()];
        websocketService.sendRequestStatusUpdate(
          requestId,
          newStatus,
          affectedUsers
        );
      } catch (notificationError) {
        console.error('Error sending status change notification:', notificationError);
        // Don't fail the status update if notification fails
      }

      return {
        success: true,
        request,
        statusChange: statusHistoryEntry
      };

    } catch (error) {
      console.error('Error updating request status:', error);
      throw error;
    }
  }

  /**
   * Get complete status history for a request
   * @param {string} requestId - Request ID
   * @returns {Promise<Array>} Status history timeline
   */
  static async getRequestStatusHistory(requestId) {
    try {
      const request = await Request.findById(requestId)
        .populate('statusHistory.changedBy', 'firstName lastName email')
        .populate('approvalHistory.approverId', 'firstName lastName email');

      if (!request) {
        throw new Error('Request not found');
      }

      // Combine status history and approval history into a unified timeline
      const timeline = [];

      // Add status changes
      if (request.statusHistory) {
        request.statusHistory.forEach(entry => {
          timeline.push({
            type: 'status_change',
            timestamp: entry.changedAt,
            fromStatus: entry.fromStatus,
            toStatus: entry.toStatus,
            user: entry.changedBy,
            comments: entry.comments,
            reason: entry.reason,
            metadata: entry.metadata
          });
        });
      }

      // Add approval history
      if (request.approvalHistory) {
        request.approvalHistory.forEach(entry => {
          timeline.push({
            type: 'approval_action',
            timestamp: entry.timestamp,
            action: entry.status,
            user: entry.approverId,
            comments: entry.comments,
            stepId: entry.stepId,
            isRequired: entry.isRequired
          });
        });
      }

      // Add creation event
      timeline.push({
        type: 'created',
        timestamp: request.createdAt,
        user: request.requesterId,
        status: 'pending'
      });

      // Sort by timestamp
      timeline.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

      return timeline;

    } catch (error) {
      console.error('Error getting request status history:', error);
      throw error;
    }
  }

  /**
   * Get status statistics for a request
   * @param {string} requestId - Request ID
   * @returns {Promise<Object>} Status statistics
   */
  static async getRequestStatusStats(requestId) {
    try {
      const request = await Request.findById(requestId);
      if (!request) {
        throw new Error('Request not found');
      }

      const timeline = await this.getRequestStatusHistory(requestId);
      
      // Calculate time spent in each status
      const statusDurations = {};
      let currentStatus = null;
      let statusStartTime = null;

      timeline.forEach((entry, index) => {
        if (entry.type === 'status_change' || entry.type === 'created') {
          // End previous status duration
          if (currentStatus && statusStartTime) {
            const duration = new Date(entry.timestamp) - new Date(statusStartTime);
            if (!statusDurations[currentStatus]) {
              statusDurations[currentStatus] = 0;
            }
            statusDurations[currentStatus] += duration;
          }

          // Start new status
          currentStatus = entry.toStatus || entry.status;
          statusStartTime = entry.timestamp;
        }
      });

      // Handle current status duration
      if (currentStatus && statusStartTime) {
        const duration = new Date() - new Date(statusStartTime);
        if (!statusDurations[currentStatus]) {
          statusDurations[currentStatus] = 0;
        }
        statusDurations[currentStatus] += duration;
      }

      // Convert durations to readable format
      const formattedDurations = {};
      Object.keys(statusDurations).forEach(status => {
        const durationMs = statusDurations[status];
        const days = Math.floor(durationMs / (1000 * 60 * 60 * 24));
        const hours = Math.floor((durationMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((durationMs % (1000 * 60 * 60)) / (1000 * 60));
        
        formattedDurations[status] = {
          milliseconds: durationMs,
          days,
          hours,
          minutes,
          formatted: `${days}d ${hours}h ${minutes}m`
        };
      });

      return {
        totalAge: request.ageInDays,
        currentStatus: request.status,
        statusDurations: formattedDurations,
        totalStatusChanges: timeline.filter(e => e.type === 'status_change').length,
        totalApprovalActions: timeline.filter(e => e.type === 'approval_action').length
      };

    } catch (error) {
      console.error('Error getting request status stats:', error);
      throw error;
    }
  }

  /**
   * Validate if a status transition is allowed
   * @param {string} fromStatus - Current status
   * @param {string} toStatus - Target status
   * @returns {boolean} Whether transition is valid
   */
  static isValidStatusTransition(fromStatus, toStatus) {
    const validTransitions = {
      'pending': ['in_progress', 'approved', 'rejected'],
      'in_progress': ['approved', 'rejected', 'pending'],
      'approved': ['completed', 'in_progress'],
      'rejected': ['pending'], // Allow resubmission
      'completed': [] // Final state
    };

    return validTransitions[fromStatus]?.includes(toStatus) || false;
  }

  /**
   * Handle status-specific logic when status changes
   * @param {Object} request - Request document
   * @param {string} newStatus - New status
   * @param {string} userId - User making the change
   * @param {Object} options - Additional options
   */
  static async handleStatusSpecificLogic(request, newStatus, userId, options = {}) {
    switch (newStatus) {
      case 'approved':
        // Add approval history entry
        request.approvalHistory.push({
          stepId: request.currentStepId || new Date().getTime(),
          approverId: userId,
          status: 'approved',
          comments: options.comments,
          timestamp: new Date(),
          isRequired: true
        });
        break;

      case 'rejected':
        // Add rejection to approval history
        request.approvalHistory.push({
          stepId: request.currentStepId || new Date().getTime(),
          approverId: userId,
          status: 'rejected',
          comments: options.comments || 'Request rejected',
          timestamp: new Date(),
          isRequired: true
        });
        break;

      case 'completed':
        // Set completion date
        request.completedAt = new Date();
        break;

      case 'pending':
        // Reset completion date if going back to pending
        request.completedAt = null;
        break;

      default:
        // No specific logic needed
        break;
    }
  }

  /**
   * Get requests by status with history information
   * @param {string} status - Status to filter by
   * @param {Object} options - Query options
   * @returns {Promise<Array>} Requests with status information
   */
  static async getRequestsByStatus(status, options = {}) {
    try {
      const { limit = 20, skip = 0, includeHistory = false } = options;

      let query = Request.find({ status })
        .populate('requesterId', 'firstName lastName email department')
        .sort({ updatedAt: -1 })
        .limit(limit)
        .skip(skip);

      if (includeHistory) {
        query = query.populate('statusHistory.changedBy', 'firstName lastName email')
                    .populate('approvalHistory.approverId', 'firstName lastName email');
      }

      const requests = await query;

      // Add status statistics if requested
      if (includeHistory) {
        for (let request of requests) {
          request.statusStats = await this.getRequestStatusStats(request._id);
        }
      }

      return requests;

    } catch (error) {
      console.error('Error getting requests by status:', error);
      throw error;
    }
  }

  /**
   * Get status change analytics
   * @param {Object} dateRange - Date range for analytics
   * @returns {Promise<Object>} Status change analytics
   */
  static async getStatusChangeAnalytics(dateRange = {}) {
    try {
      const { start, end } = dateRange;
      
      // Build match criteria
      const matchCriteria = {};
      if (start || end) {
        matchCriteria.createdAt = {};
        if (start) matchCriteria.createdAt.$gte = new Date(start);
        if (end) matchCriteria.createdAt.$lte = new Date(end);
      }

      // Aggregate status changes over time
      const pipeline = [
        { $match: matchCriteria },
        { $unwind: { path: '$statusHistory', preserveNullAndEmptyArrays: true } },
        {
          $group: {
            _id: {
              date: { $dateToString: { format: '%Y-%m-%d', date: '$statusHistory.changedAt' } },
              status: '$statusHistory.toStatus'
            },
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id.date': 1 } }
      ];

      const statusChanges = await Request.aggregate(pipeline);

      // Get current status distribution
      const statusDistribution = await Request.aggregate([
        { $match: matchCriteria },
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $sort: { _id: 1 } }
      ]);

      return {
        statusChangesOverTime: statusChanges,
        currentStatusDistribution: statusDistribution
      };

    } catch (error) {
      console.error('Error getting status change analytics:', error);
      throw error;
    }
  }
}

module.exports = RequestStatusService;