const Notification = require('../models/Notification');
const User = require('../models/User');

class NotificationService {
  constructor() {
    this.emailService = null; // Will be set up later for email delivery
    this.smsService = null;   // Will be set up later for SMS delivery
    this.socketIO = null;     // Will be set by the WebSocket setup
  }

  // Set the Socket.IO instance for real-time notifications
  setSocketIO(io) {
    this.socketIO = io;
  }

  // Create a new notification
  async createNotification({
    recipientId,
    type,
    title,
    message,
    relatedEntityType,
    relatedEntityId,
    channels = ['in_app'],
    metadata = {}
  }) {
    try {
      // Get recipient to check notification preferences
      const recipient = await User.findById(recipientId);
      if (!recipient) {
        throw new Error('Recipient not found');
      }

      // Filter channels based on user preferences
      const enabledChannels = this.filterChannelsByPreferences(channels, recipient.notificationPreferences);

      // Create notification
      const notification = new Notification({
        recipientId,
        type,
        title,
        message,
        relatedEntityType,
        relatedEntityId,
        channels: enabledChannels,
        metadata
      });

      await notification.save();

      // Deliver notification through enabled channels
      await this.deliverNotification(notification);

      return notification;
    } catch (error) {
      console.error('Error creating notification:', error);
      throw error;
    }
  }

  // Filter channels based on user preferences
  filterChannelsByPreferences(requestedChannels, userPreferences) {
    const enabledChannels = [];

    requestedChannels.forEach(channel => {
      switch (channel) {
        case 'email':
          if (userPreferences.email) {
            enabledChannels.push(channel);
          }
          break;
        case 'in_app':
          if (userPreferences.inApp) {
            enabledChannels.push(channel);
          }
          break;
        case 'sms':
          if (userPreferences.sms) {
            enabledChannels.push(channel);
          }
          break;
        default:
          // Unknown channel, skip
          break;
      }
    });

    return enabledChannels;
  }

  // Deliver notification through all enabled channels
  async deliverNotification(notification) {
    const deliveryPromises = [];

    notification.channels.forEach(channel => {
      switch (channel) {
        case 'in_app':
          deliveryPromises.push(this.deliverInAppNotification(notification));
          break;
        case 'email':
          deliveryPromises.push(this.deliverEmailNotification(notification));
          break;
        case 'sms':
          deliveryPromises.push(this.deliverSMSNotification(notification));
          break;
      }
    });

    // Wait for all deliveries to complete (don't fail if one fails)
    await Promise.allSettled(deliveryPromises);
  }

  // Deliver in-app notification via WebSocket
  async deliverInAppNotification(notification) {
    try {
      if (this.socketIO) {
        // Emit to specific user room
        this.socketIO.to(`user_${notification.recipientId}`).emit('notification', {
          id: notification._id,
          type: notification.type,
          title: notification.title,
          message: notification.message,
          relatedEntityType: notification.relatedEntityType,
          relatedEntityId: notification.relatedEntityId,
          createdAt: notification.createdAt,
          metadata: notification.metadata
        });
      }

      // Mark as delivered
      await notification.updateDeliveryStatus('in_app', true);
    } catch (error) {
      console.error('Error delivering in-app notification:', error);
      await notification.updateDeliveryStatus('in_app', false, error.message);
    }
  }

  // Deliver email notification (placeholder for now)
  async deliverEmailNotification(notification) {
    try {
      // TODO: Implement email delivery service
      // For now, just mark as delivered
      console.log(`Email notification would be sent to user ${notification.recipientId}: ${notification.title}`);
      
      await notification.updateDeliveryStatus('email', true);
    } catch (error) {
      console.error('Error delivering email notification:', error);
      await notification.updateDeliveryStatus('email', false, error.message);
    }
  }

  // Deliver SMS notification (placeholder for now)
  async deliverSMSNotification(notification) {
    try {
      // TODO: Implement SMS delivery service
      // For now, just mark as delivered
      console.log(`SMS notification would be sent to user ${notification.recipientId}: ${notification.title}`);
      
      await notification.updateDeliveryStatus('sms', true);
    } catch (error) {
      console.error('Error delivering SMS notification:', error);
      await notification.updateDeliveryStatus('sms', false, error.message);
    }
  }

  // Create notification for request status change
  async notifyRequestStatusChange(request, changedBy, oldStatus, newStatus) {
    const title = `Request ${request.requestNumber} ${newStatus}`;
    let message = `Your request "${request.title}" has been ${newStatus}`;
    
    if (changedBy) {
      const changer = await User.findById(changedBy);
      if (changer) {
        message += ` by ${changer.getFullName()}`;
      }
    }

    return this.createNotification({
      recipientId: request.requesterId,
      type: 'status_changed',
      title,
      message,
      relatedEntityType: 'request',
      relatedEntityId: request._id,
      channels: ['email', 'in_app'],
      metadata: {
        requestNumber: request.requestNumber,
        oldStatus,
        newStatus,
        changedBy
      }
    });
  }

  // Create notification for new approval required
  async notifyApprovalRequired(request, approverId) {
    const title = `Approval Required: ${request.requestNumber}`;
    const message = `Request "${request.title}" requires your approval`;

    return this.createNotification({
      recipientId: approverId,
      type: 'approval_required',
      title,
      message,
      relatedEntityType: 'request',
      relatedEntityId: request._id,
      channels: ['email', 'in_app'],
      metadata: {
        requestNumber: request.requestNumber,
        requestType: request.type,
        priority: request.priority,
        requesterId: request.requesterId
      }
    });
  }

  // Create notification for new comment
  async notifyCommentAdded(request, comment, commentAuthor) {
    // Don't notify the comment author
    if (request.requesterId.toString() === commentAuthor._id.toString()) {
      return null;
    }

    const title = `New Comment on ${request.requestNumber}`;
    const message = `${commentAuthor.getFullName()} added a comment to your request "${request.title}"`;

    return this.createNotification({
      recipientId: request.requesterId,
      type: 'comment_added',
      title,
      message,
      relatedEntityType: 'request',
      relatedEntityId: request._id,
      channels: ['email', 'in_app'],
      metadata: {
        requestNumber: request.requestNumber,
        commentAuthor: commentAuthor._id,
        commentId: comment._id
      }
    });
  }

  // Create notification for new request created
  async notifyRequestCreated(request, approverIds = []) {
    const notifications = [];

    // Notify each approver
    for (const approverId of approverIds) {
      const notification = await this.notifyApprovalRequired(request, approverId);
      notifications.push(notification);
    }

    return notifications;
  }

  // Get notifications for a user
  async getUserNotifications(userId, options = {}) {
    return Notification.findForUser(userId, options);
  }

  // Get unread notification count for a user
  async getUnreadCount(userId) {
    return Notification.countUnreadForUser(userId);
  }

  // Mark notification as read
  async markAsRead(notificationId, userId) {
    const notification = await Notification.findOne({
      _id: notificationId,
      recipientId: userId
    });

    if (!notification) {
      throw new Error('Notification not found');
    }

    return notification.markAsRead();
  }

  // Mark all notifications as read for a user
  async markAllAsRead(userId) {
    return Notification.markAllAsReadForUser(userId);
  }

  // Retry failed deliveries
  async retryFailedDeliveries(channel) {
    const pendingNotifications = await Notification.findPendingDeliveries(channel);
    
    for (const notification of pendingNotifications) {
      await this.deliverNotification(notification);
    }

    return pendingNotifications.length;
  }

  // Cleanup old notifications
  async cleanupOldNotifications(daysOld = 30) {
    return Notification.cleanupOldNotifications(daysOld);
  }
}

// Export singleton instance
module.exports = new NotificationService();