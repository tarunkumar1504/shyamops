const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { config } = require('../config');
const User = require('../models/User');
const notificationService = require('./notificationService');

class WebSocketService {
  constructor() {
    this.io = null;
    this.connectedUsers = new Map(); // userId -> socketId mapping
  }

  // Initialize Socket.io server
  initialize(httpServer) {
    this.io = new Server(httpServer, {
      cors: {
        origin: process.env.NODE_ENV === 'production' 
          ? ['https://your-frontend-domain.com'] 
          : ['http://localhost:3000', 'http://localhost:5173'],
        credentials: true,
      },
      transports: ['websocket', 'polling']
    });

    // Set up authentication middleware
    this.io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
        
        if (!token) {
          return next(new Error('Authentication token required'));
        }

        // Verify JWT token
        const decoded = jwt.verify(token, config.jwtSecret);
        
        // Get user from database
        const user = await User.findById(decoded.id);
        if (!user || !user.isActive) {
          return next(new Error('Invalid or inactive user'));
        }

        // Attach user to socket
        socket.userId = user._id.toString();
        socket.user = user;
        
        next();
      } catch (error) {
        console.error('WebSocket authentication error:', error);
        next(new Error('Authentication failed'));
      }
    });

    // Handle connections
    this.io.on('connection', (socket) => {
      this.handleConnection(socket);
    });

    // Set the Socket.io instance in notification service
    notificationService.setSocketIO(this.io);

    console.log('🔌 WebSocket service initialized');
    return this.io;
  }

  // Handle new socket connection
  handleConnection(socket) {
    const userId = socket.userId;
    const user = socket.user;

    console.log(`👤 User ${user.getFullName()} connected (${userId})`);

    // Join user-specific room
    socket.join(`user_${userId}`);

    // Store connection
    this.connectedUsers.set(userId, socket.id);

    // Send initial data
    this.sendInitialData(socket, userId);

    // Handle events
    this.setupEventHandlers(socket, userId);

    // Handle disconnection
    socket.on('disconnect', (reason) => {
      console.log(`👤 User ${user.getFullName()} disconnected: ${reason}`);
      this.connectedUsers.delete(userId);
    });
  }

  // Send initial data to newly connected user
  async sendInitialData(socket, userId) {
    try {
      // Send unread notification count
      const unreadCount = await notificationService.getUnreadCount(userId);
      socket.emit('unread_count', { count: unreadCount });

      // Send recent unread notifications
      const recentNotifications = await notificationService.getUserNotifications(userId, {
        isRead: false,
        limit: 10
      });
      
      socket.emit('recent_notifications', { notifications: recentNotifications });
    } catch (error) {
      console.error('Error sending initial data:', error);
    }
  }

  // Set up event handlers for socket
  setupEventHandlers(socket, userId) {
    // Handle notification mark as read
    socket.on('mark_notification_read', async (data) => {
      try {
        const { notificationId } = data;
        await notificationService.markAsRead(notificationId, userId);
        
        // Send updated unread count
        const unreadCount = await notificationService.getUnreadCount(userId);
        socket.emit('unread_count', { count: unreadCount });
        
        socket.emit('notification_marked_read', { notificationId });
      } catch (error) {
        console.error('Error marking notification as read:', error);
        socket.emit('error', { message: 'Failed to mark notification as read' });
      }
    });

    // Handle mark all notifications as read
    socket.on('mark_all_notifications_read', async () => {
      try {
        await notificationService.markAllAsRead(userId);
        
        // Send updated unread count (should be 0)
        socket.emit('unread_count', { count: 0 });
        socket.emit('all_notifications_marked_read');
      } catch (error) {
        console.error('Error marking all notifications as read:', error);
        socket.emit('error', { message: 'Failed to mark all notifications as read' });
      }
    });

    // Handle request for notification history
    socket.on('get_notifications', async (data) => {
      try {
        const { page = 1, limit = 20, isRead, type } = data;
        
        const options = { limit };
        if (isRead !== undefined) options.isRead = isRead;
        if (type) options.type = type;

        const notifications = await notificationService.getUserNotifications(userId, options);
        
        socket.emit('notifications_list', { 
          notifications,
          page,
          limit
        });
      } catch (error) {
        console.error('Error fetching notifications:', error);
        socket.emit('error', { message: 'Failed to fetch notifications' });
      }
    });

    // Handle ping/pong for connection health
    socket.on('ping', () => {
      socket.emit('pong');
    });

    // Handle user status updates (optional)
    socket.on('update_status', (data) => {
      const { status } = data;
      // Broadcast status to relevant users (managers, team members, etc.)
      this.broadcastUserStatus(userId, status);
    });
  }

  // Broadcast user status to relevant users
  broadcastUserStatus(userId, status) {
    // This could be expanded to notify managers, team members, etc.
    // For now, just log the status change
    console.log(`User ${userId} status updated to: ${status}`);
  }

  // Send notification to specific user
  sendNotificationToUser(userId, notification) {
    if (this.io) {
      this.io.to(`user_${userId}`).emit('notification', notification);
    }
  }

  // Send notification to multiple users
  sendNotificationToUsers(userIds, notification) {
    if (this.io) {
      userIds.forEach(userId => {
        this.io.to(`user_${userId}`).emit('notification', notification);
      });
    }
  }

  // Broadcast system-wide notification (admin only)
  broadcastSystemNotification(notification) {
    if (this.io) {
      this.io.emit('system_notification', notification);
    }
  }

  // Send real-time request status update
  sendRequestStatusUpdate(requestId, status, affectedUserIds) {
    if (this.io) {
      const update = {
        requestId,
        status,
        timestamp: new Date()
      };

      affectedUserIds.forEach(userId => {
        this.io.to(`user_${userId}`).emit('request_status_update', update);
      });
    }
  }

  // Send real-time approval update
  sendApprovalUpdate(requestId, approvalData, affectedUserIds) {
    if (this.io) {
      const update = {
        requestId,
        approval: approvalData,
        timestamp: new Date()
      };

      affectedUserIds.forEach(userId => {
        this.io.to(`user_${userId}`).emit('approval_update', update);
      });
    }
  }

  // Send real-time comment update
  sendCommentUpdate(requestId, comment, affectedUserIds) {
    if (this.io) {
      const update = {
        requestId,
        comment,
        timestamp: new Date()
      };

      affectedUserIds.forEach(userId => {
        this.io.to(`user_${userId}`).emit('comment_update', update);
      });
    }
  }

  // Get connected users count
  getConnectedUsersCount() {
    return this.connectedUsers.size;
  }

  // Check if user is connected
  isUserConnected(userId) {
    return this.connectedUsers.has(userId);
  }

  // Get all connected user IDs
  getConnectedUserIds() {
    return Array.from(this.connectedUsers.keys());
  }

  // Disconnect user (admin function)
  disconnectUser(userId, reason = 'Disconnected by admin') {
    const socketId = this.connectedUsers.get(userId);
    if (socketId && this.io) {
      const socket = this.io.sockets.sockets.get(socketId);
      if (socket) {
        socket.emit('force_disconnect', { reason });
        socket.disconnect(true);
      }
    }
  }

  // Get Socket.io instance
  getIO() {
    return this.io;
  }
}

// Export singleton instance
module.exports = new WebSocketService();