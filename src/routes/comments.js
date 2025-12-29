const express = require('express');
const { Request, User } = require('../models');
const { authenticate, authorize } = require('../middleware/auth');
const notificationService = require('../services/notificationService');
const websocketService = require('../services/websocketService');

const router = express.Router();

// Apply authentication to all comment routes
router.use(authenticate);

/**
 * GET /api/comments/request/:requestId
 * Get all comments for a specific request
 */
router.get('/request/:requestId', async (req, res) => {
  try {
    const { requestId } = req.params;
    const { includeInternal = false } = req.query;

    const request = await Request.findById(requestId)
      .populate('comments.authorId', 'firstName lastName email role')
      .populate('requesterId', 'firstName lastName email');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    // Check if user can view this request
    if (!request.canUserView(req.user.id, req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to view comments for this request'
      });
    }

    // Filter comments based on user role and includeInternal parameter
    let comments = request.comments;
    
    // Non-admin users can only see internal comments if they are managers/admins
    if (req.user.role === 'employee' || includeInternal === 'false') {
      comments = comments.filter(comment => !comment.isInternal);
    }

    // Format comments for response
    const formattedComments = comments.map(comment => ({
      id: comment._id,
      content: comment.content,
      author: {
        id: comment.authorId._id,
        name: comment.authorId.firstName + ' ' + comment.authorId.lastName,
        email: comment.authorId.email,
        role: comment.authorId.role
      },
      createdAt: comment.createdAt,
      isInternal: comment.isInternal,
      canEdit: comment.authorId._id.toString() === req.user.id.toString() || req.user.role === 'admin'
    })).sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

    res.json({
      success: true,
      data: {
        requestId,
        requestNumber: request.requestNumber,
        comments: formattedComments,
        totalComments: formattedComments.length,
        internalComments: formattedComments.filter(c => c.isInternal).length,
        publicComments: formattedComments.filter(c => !c.isInternal).length
      }
    });
  } catch (error) {
    console.error('Error fetching comments:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch comments',
      error: error.message
    });
  }
});

/**
 * POST /api/comments/request/:requestId
 * Add a new comment to a request
 */
router.post('/request/:requestId', async (req, res) => {
  try {
    const { requestId } = req.params;
    const { content, isInternal = false } = req.body;

    // Validate comment content
    if (!content || content.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Comment content is required'
      });
    }

    if (content.length > 2000) {
      return res.status(400).json({
        success: false,
        message: 'Comment cannot exceed 2000 characters'
      });
    }

    const request = await Request.findById(requestId)
      .populate('requesterId', 'firstName lastName email');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    // Check if user can comment on this request (Requirement 9.4)
    const canComment = request.canUserView(req.user.id, req.user.role);
    
    if (!canComment) {
      return res.status(403).json({
        success: false,
        message: 'You do not have permission to comment on this request'
      });
    }

    // Only managers and admins can create internal comments
    const finalIsInternal = (req.user.role === 'manager' || req.user.role === 'admin') ? isInternal : false;

    // Add comment to request
    const newComment = {
      authorId: req.user.id,
      content: content.trim(),
      isInternal: finalIsInternal,
      createdAt: new Date()
    };

    request.comments.push(newComment);
    await request.save();

    // Get the newly created comment with populated author
    const updatedRequest = await Request.findById(requestId)
      .populate('comments.authorId', 'firstName lastName email role');

    const addedComment = updatedRequest.comments[updatedRequest.comments.length - 1];

    // Send notification about new comment (if not internal and not from requester)
    try {
      if (!finalIsInternal && req.user.id.toString() !== request.requesterId._id.toString()) {
        const commentAuthor = await User.findById(req.user.id);
        await notificationService.notifyCommentAdded(request, addedComment, commentAuthor);

        // Send real-time update
        const affectedUsers = [request.requesterId.toString()];
        websocketService.sendCommentUpdate(
          requestId,
          {
            id: addedComment._id,
            content: addedComment.content,
            author: {
              id: req.user.id,
              name: `${req.user.firstName} ${req.user.lastName}`
            },
            createdAt: addedComment.createdAt,
            isInternal: addedComment.isInternal
          },
          affectedUsers
        );
      }
    } catch (notificationError) {
      console.error('Error sending comment notification:', notificationError);
      // Don't fail the comment creation if notification fails
    }

    res.status(201).json({
      success: true,
      message: 'Comment added successfully',
      data: {
        comment: {
          id: addedComment._id,
          content: addedComment.content,
          author: {
            id: addedComment.authorId._id,
            name: addedComment.authorId.firstName + ' ' + addedComment.authorId.lastName,
            email: addedComment.authorId.email,
            role: addedComment.authorId.role
          },
          createdAt: addedComment.createdAt,
          isInternal: addedComment.isInternal
        },
        requestId,
        totalComments: updatedRequest.comments.length
      }
    });
  } catch (error) {
    console.error('Error adding comment:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to add comment',
      error: error.message
    });
  }
});

/**
 * PUT /api/comments/:commentId
 * Update an existing comment
 */
router.put('/:commentId', async (req, res) => {
  try {
    const { commentId } = req.params;
    const { content } = req.body;

    // Validate comment content
    if (!content || content.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Comment content is required'
      });
    }

    if (content.length > 2000) {
      return res.status(400).json({
        success: false,
        message: 'Comment cannot exceed 2000 characters'
      });
    }

    // Find request containing the comment
    const request = await Request.findOne({ 'comments._id': commentId })
      .populate('comments.authorId', 'firstName lastName email role');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Comment not found'
      });
    }

    const comment = request.comments.id(commentId);
    
    // Check if user can edit this comment (author or admin)
    if (comment.authorId._id.toString() !== req.user.id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'You can only edit your own comments'
      });
    }

    // Update comment content
    comment.content = content.trim();
    await request.save();

    res.json({
      success: true,
      message: 'Comment updated successfully',
      data: {
        comment: {
          id: comment._id,
          content: comment.content,
          author: {
            id: comment.authorId._id,
            name: comment.authorId.firstName + ' ' + comment.authorId.lastName,
            email: comment.authorId.email,
            role: comment.authorId.role
          },
          createdAt: comment.createdAt,
          isInternal: comment.isInternal
        }
      }
    });
  } catch (error) {
    console.error('Error updating comment:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update comment',
      error: error.message
    });
  }
});

/**
 * DELETE /api/comments/:commentId
 * Delete a comment (admin only or comment author within time limit)
 */
router.delete('/:commentId', async (req, res) => {
  try {
    const { commentId } = req.params;

    // Find request containing the comment
    const request = await Request.findOne({ 'comments._id': commentId })
      .populate('comments.authorId', 'firstName lastName email role');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Comment not found'
      });
    }

    const comment = request.comments.id(commentId);
    
    // Check permissions for deletion
    const isAuthor = comment.authorId._id.toString() === req.user.id.toString();
    const isAdmin = req.user.role === 'admin';
    
    // Authors can delete within 15 minutes, admins can delete anytime
    const timeLimitMs = 15 * 60 * 1000; // 15 minutes
    const canDeleteByTime = isAuthor && (new Date() - comment.createdAt) < timeLimitMs;
    
    if (!isAdmin && !canDeleteByTime) {
      return res.status(403).json({
        success: false,
        message: isAuthor 
          ? 'Comments can only be deleted within 15 minutes of creation'
          : 'You can only delete your own comments'
      });
    }

    // Remove comment
    comment.deleteOne();
    await request.save();

    res.json({
      success: true,
      message: 'Comment deleted successfully',
      data: {
        deletedCommentId: commentId,
        requestId: request._id,
        remainingComments: request.comments.length
      }
    });
  } catch (error) {
    console.error('Error deleting comment:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete comment',
      error: error.message
    });
  }
});

/**
 * GET /api/comments/user/:userId
 * Get all comments by a specific user (admin only)
 */
router.get('/user/:userId', authorize(['admin']), async (req, res) => {
  try {
    const { userId } = req.params;
    const { page = 1, limit = 10, requestType, dateFrom, dateTo } = req.query;
    const skip = (parseInt(page) - 1) * parseInt(limit);

    // Verify user exists
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Build query
    const matchStage = {
      'comments.authorId': userId
    };

    if (requestType) {
      matchStage.type = requestType;
    }

    if (dateFrom || dateTo) {
      matchStage.createdAt = {};
      if (dateFrom) matchStage.createdAt.$gte = new Date(dateFrom);
      if (dateTo) matchStage.createdAt.$lte = new Date(dateTo);
    }

    const requests = await Request.find(matchStage)
      .populate('comments.authorId', 'firstName lastName email role')
      .populate('requesterId', 'firstName lastName email')
      .sort({ 'comments.createdAt': -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Request.countDocuments(matchStage);

    // Extract and format user's comments
    const userComments = [];
    requests.forEach(request => {
      const requestComments = request.comments.filter(
        comment => comment.authorId._id.toString() === userId.toString()
      );

      requestComments.forEach(comment => {
        userComments.push({
          commentId: comment._id,
          content: comment.content,
          createdAt: comment.createdAt,
          isInternal: comment.isInternal,
          request: {
            id: request._id,
            number: request.requestNumber,
            title: request.title,
            type: request.type,
            status: request.status,
            requester: {
              id: request.requesterId._id,
              name: request.requesterId.firstName + ' ' + request.requesterId.lastName,
              email: request.requesterId.email
            }
          }
        });
      });
    });

    // Sort by creation date
    userComments.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json({
      success: true,
      data: {
        user: {
          id: user._id,
          name: user.firstName + ' ' + user.lastName,
          email: user.email,
          role: user.role
        },
        comments: userComments,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      }
    });
  } catch (error) {
    console.error('Error fetching user comments:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch user comments',
      error: error.message
    });
  }
});

/**
 * GET /api/comments/internal/request/:requestId
 * Get only internal comments for a request (managers and admins only)
 */
router.get('/internal/request/:requestId', authorize(['manager', 'admin']), async (req, res) => {
  try {
    const { requestId } = req.params;

    const request = await Request.findById(requestId)
      .populate('comments.authorId', 'firstName lastName email role');

    if (!request) {
      return res.status(404).json({
        success: false,
        message: 'Request not found'
      });
    }

    // Filter only internal comments
    const internalComments = request.comments
      .filter(comment => comment.isInternal)
      .map(comment => ({
        id: comment._id,
        content: comment.content,
        author: {
          id: comment.authorId._id,
          name: comment.authorId.firstName + ' ' + comment.authorId.lastName,
          email: comment.authorId.email,
          role: comment.authorId.role
        },
        createdAt: comment.createdAt,
        isInternal: comment.isInternal
      }))
      .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

    res.json({
      success: true,
      data: {
        requestId,
        requestNumber: request.requestNumber,
        internalComments,
        totalInternalComments: internalComments.length
      }
    });
  } catch (error) {
    console.error('Error fetching internal comments:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch internal comments',
      error: error.message
    });
  }
});

module.exports = router;