# Design Document: ShyamOps Internal Operations Platform

## Overview

ShyamOps is a centralized internal operations platform built using the MERN stack (MongoDB, Express.js, React.js, Node.js) that transforms unstructured internal requests into standardized workflows. The system provides role-based dashboards, configurable approval processes, real-time notifications, and comprehensive audit trails for startup and mid-sized organizations.

The platform addresses the core problem of scattered operational requests across chat apps and emails by providing a unified interface with proper accountability, tracking, and management capabilities.

## Architecture

### High-Level Architecture

```mermaid
graph TB
    subgraph "Client Layer"
        A[React Frontend]
        B[Role-based Dashboards]
        C[Real-time Updates]
    end
    
    subgraph "API Layer"
        D[Express.js REST API]
        E[Authentication Middleware]
        F[Authorization Middleware]
        G[WebSocket Server]
    end
    
    subgraph "Business Logic Layer"
        H[Request Management Service]
        I[Workflow Engine]
        J[Notification Service]
        K[Analytics Service]
        L[Audit Service]
    end
    
    subgraph "Data Layer"
        M[MongoDB Database]
        N[File Storage]
    end
    
    A --> D
    B --> D
    C --> G
    D --> E
    E --> F
    F --> H
    F --> I
    F --> J
    F --> K
    F --> L
    H --> M
    I --> M
    J --> M
    K --> M
    L --> M
    H --> N
```

### Technology Stack

- **Frontend**: React.js with TypeScript for type safety
- **Backend**: Node.js with Express.js framework
- **Database**: MongoDB for flexible document storage
- **Authentication**: JWT (JSON Web Tokens) with role-based access control
- **Real-time Communication**: Socket.io for live updates
- **File Storage**: GridFS or cloud storage for attachments
- **State Management**: React Context API or Redux Toolkit

## Components and Interfaces

### Core Components

#### 1. Authentication System
- **JWT-based authentication** with secure token management
- **Role-based access control** (RBAC) with three primary roles
- **Session management** with configurable timeout
- **Password hashing** using bcrypt for security

#### 2. Request Management System
- **Request creation** with dynamic form generation based on request type
- **Status tracking** with real-time updates
- **Attachment handling** for supporting documents
- **Request routing** based on configured workflows

#### 3. Workflow Engine
- **Configurable approval flows** with multi-level support
- **Conditional routing** based on request attributes
- **Parallel and sequential approval patterns**
- **Escalation mechanisms** for delayed approvals

#### 4. Notification System
- **Real-time notifications** using WebSocket connections
- **Email notifications** for critical updates
- **In-app notification center** with read/unread status
- **Configurable notification preferences**

#### 5. Dashboard System
- **Role-specific layouts** with customizable widgets
- **Real-time data updates** for live metrics
- **Quick action buttons** for common tasks
- **Responsive design** for mobile and desktop

### API Interfaces

#### Authentication Endpoints
```typescript
POST /api/auth/login
POST /api/auth/logout
POST /api/auth/refresh
GET /api/auth/profile
```

#### Request Management Endpoints
```typescript
GET /api/requests
POST /api/requests
GET /api/requests/:id
PUT /api/requests/:id
DELETE /api/requests/:id
POST /api/requests/:id/approve
POST /api/requests/:id/reject
POST /api/requests/:id/comments
```

#### Workflow Configuration Endpoints
```typescript
GET /api/workflows
POST /api/workflows
PUT /api/workflows/:id
DELETE /api/workflows/:id
GET /api/workflows/:id/steps
```

#### User Management Endpoints
```typescript
GET /api/users
POST /api/users
PUT /api/users/:id
DELETE /api/users/:id
PUT /api/users/:id/role
```

#### Analytics Endpoints
```typescript
GET /api/analytics/dashboard
GET /api/analytics/requests
GET /api/analytics/users
GET /api/analytics/workflows
```

## Data Models

### User Model
```typescript
interface User {
  _id: ObjectId;
  email: string;
  password: string; // hashed
  firstName: string;
  lastName: string;
  role: 'employee' | 'manager' | 'admin';
  department: string;
  managerId?: ObjectId;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  lastLogin?: Date;
  notificationPreferences: {
    email: boolean;
    inApp: boolean;
    sms?: boolean;
  };
}
```

### Request Model
```typescript
interface Request {
  _id: ObjectId;
  requestNumber: string; // auto-generated unique identifier
  type: string; // leave, IT access, reimbursement, etc.
  title: string;
  description: string;
  requesterId: ObjectId;
  status: 'pending' | 'approved' | 'rejected' | 'in_progress' | 'completed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  workflowId: ObjectId;
  currentStepId?: ObjectId;
  approvalHistory: ApprovalStep[];
  attachments: Attachment[];
  comments: Comment[];
  metadata: Record<string, any>; // flexible data for different request types
  createdAt: Date;
  updatedAt: Date;
  dueDate?: Date;
  completedAt?: Date;
}

interface ApprovalStep {
  stepId: ObjectId;
  approverId: ObjectId;
  status: 'pending' | 'approved' | 'rejected';
  comments?: string;
  timestamp: Date;
  isRequired: boolean;
}

interface Attachment {
  _id: ObjectId;
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  uploadedBy: ObjectId;
  uploadedAt: Date;
}

interface Comment {
  _id: ObjectId;
  authorId: ObjectId;
  content: string;
  createdAt: Date;
  isInternal: boolean; // internal comments vs user-visible
}
```

### Workflow Model
```typescript
interface Workflow {
  _id: ObjectId;
  name: string;
  description: string;
  requestType: string;
  isActive: boolean;
  steps: WorkflowStep[];
  conditions: WorkflowCondition[];
  createdBy: ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

interface WorkflowStep {
  _id: ObjectId;
  name: string;
  description: string;
  order: number;
  approverType: 'specific_user' | 'role' | 'manager' | 'department_head';
  approverIds?: ObjectId[];
  approverRole?: string;
  isRequired: boolean;
  timeoutHours?: number;
  escalationUserId?: ObjectId;
}

interface WorkflowCondition {
  field: string;
  operator: 'equals' | 'greater_than' | 'less_than' | 'contains';
  value: any;
  targetStepId: ObjectId;
}
```

### Audit Log Model
```typescript
interface AuditLog {
  _id: ObjectId;
  entityType: 'request' | 'user' | 'workflow';
  entityId: ObjectId;
  action: string;
  performedBy: ObjectId;
  timestamp: Date;
  changes: {
    field: string;
    oldValue: any;
    newValue: any;
  }[];
  ipAddress: string;
  userAgent: string;
  metadata?: Record<string, any>;
}
```

### Notification Model
```typescript
interface Notification {
  _id: ObjectId;
  recipientId: ObjectId;
  type: 'request_created' | 'approval_required' | 'status_changed' | 'comment_added';
  title: string;
  message: string;
  relatedEntityType: 'request' | 'workflow';
  relatedEntityId: ObjectId;
  isRead: boolean;
  createdAt: Date;
  readAt?: Date;
  channels: ('email' | 'in_app' | 'sms')[];
}
```
## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Authentication and Authorization Properties

**Property 1: Valid credential authentication**
*For any* user with valid credentials, authentication should succeed and grant access to role-appropriate features
**Validates: Requirements 1.1**

**Property 2: Invalid credential rejection**
*For any* invalid credential combination, authentication should fail and return an appropriate error message
**Validates: Requirements 1.2**

**Property 3: Role-based dashboard routing**
*For any* authenticated user, login should redirect them to their role-specific dashboard
**Validates: Requirements 1.4**

**Property 4: Session timeout enforcement**
*For any* user session, inactivity beyond the configured timeout should result in automatic logout
**Validates: Requirements 1.5**

### Request Management Properties

**Property 5: Request creation completeness**
*For any* valid request submission, all required information (type, description, attachments) should be captured and stored
**Validates: Requirements 2.1**

**Property 6: Request initialization consistency**
*For any* submitted request, the system should assign a unique identifier and set initial status to "Pending"
**Validates: Requirements 2.2**

**Property 7: Workflow-based routing**
*For any* created request, it should be automatically routed to the appropriate approver based on its configured workflow
**Validates: Requirements 2.4**

**Property 8: Attachment handling**
*For any* request with attachments, all supporting documents should be properly stored and retrievable
**Validates: Requirements 2.5**

**Property 9: Request status visibility**
*For any* employee viewing their requests, the display should show current status and complete approval timeline
**Validates: Requirements 2.6**

### Approval Workflow Properties

**Property 10: Approval information completeness**
*For any* request requiring approval, managers should see all relevant request details and supporting documentation
**Validates: Requirements 3.1**

**Property 11: Approval status update and notification**
*For any* approved request, the system should update status and notify the requester immediately
**Validates: Requirements 3.2**

**Property 12: Rejection comment requirement**
*For any* request rejection attempt, the system should require a comment and prevent rejection without one
**Validates: Requirements 3.3**

**Property 13: Sequential approval routing**
*For any* multi-level approval workflow, requests should route to the next approver only after current approval completion
**Validates: Requirements 3.5**

### Workflow Configuration Properties

**Property 14: Request type configuration flexibility**
*For any* new request type created by an admin, the system should allow configuration of required fields, approval levels, and routing rules
**Validates: Requirements 4.1**

**Property 15: Workflow modification isolation**
*For any* workflow modification, changes should apply to new requests while preserving existing request processing
**Validates: Requirements 4.3**

**Property 16: Conditional routing accuracy**
*For any* request with specific attributes, routing should follow the configured conditional rules based on those attributes
**Validates: Requirements 4.5**

### User Management Properties

**Property 17: User creation validation**
*For any* user account creation attempt, the system should require appropriate role and organizational details
**Validates: Requirements 5.1**

**Property 18: Role change permission update**
*For any* user role modification, access permissions should be updated immediately to reflect the new role
**Validates: Requirements 5.3**

**Property 19: Hierarchical routing support**
*For any* request routing decision, the organizational hierarchy should correctly influence the routing logic
**Validates: Requirements 5.4**

### Notification Properties

**Property 20: Status change notification completeness**
*For any* request status change, all relevant parties should receive immediate notifications
**Validates: Requirements 6.1**

**Property 21: Multi-channel notification delivery**
*For any* notification, it should be delivered through all configured channels (email, in-app) based on user preferences
**Validates: Requirements 6.2**

**Property 22: Pending action visibility**
*For any* user with pending actions, their dashboard should display all items requiring their attention
**Validates: Requirements 6.3**

**Property 23: Real-time status updates**
*For any* request status change, detail pages should immediately reflect the updated status
**Validates: Requirements 6.4**

### Audit and Compliance Properties

**Property 24: Comprehensive audit logging**
*For any* action performed on a request, an immutable audit log entry should be created
**Validates: Requirements 7.1**

**Property 25: Audit log completeness**
*For any* audit log entry, it should capture user identity, timestamp, action performed, and relevant data changes
**Validates: Requirements 7.2**

**Property 26: Request history preservation**
*For any* request, complete history should be maintained from creation to completion
**Validates: Requirements 7.3**

**Property 27: Audit log retention compliance**
*For any* audit log, it should be retained for the configured period and cleaned up appropriately afterward
**Validates: Requirements 7.5**

### Analytics Properties

**Property 28: Analytics calculation accuracy**
*For any* analytics query, calculations for request volumes, approval times, and completion rates should be mathematically correct
**Validates: Requirements 8.1**

**Property 29: Analytics segmentation functionality**
*For any* analytics view, data should be correctly segmented by request type, department, and time period as requested
**Validates: Requirements 8.2**

**Property 30: Report generation accuracy**
*For any* generated report, approval times and workflow bottlenecks should be calculated correctly based on actual data
**Validates: Requirements 8.3**

### Request Detail Properties

**Property 31: Detail page information completeness**
*For any* request detail page view, all request information, attachments, and comments should be displayed
**Validates: Requirements 9.1**

**Property 32: Timeline visualization accuracy**
*For any* request timeline, it should accurately show all approval stages and current progress
**Validates: Requirements 9.2**

**Property 33: History display completeness**
*For any* request history view, all status changes should be displayed with accurate timestamps and responsible users
**Validates: Requirements 9.3**

**Property 34: Commenting authorization**
*For any* authorized user, they should be able to add comments to requests at any stage of the workflow
**Validates: Requirements 9.4**

### Dashboard Properties

**Property 35: Employee dashboard content accuracy**
*For any* employee dashboard access, it should display their active requests, recent submissions, and pending actions
**Validates: Requirements 10.1**

**Property 36: Manager dashboard prioritization**
*For any* manager dashboard access, it should prioritize requests awaiting their approval and display team activity summaries
**Validates: Requirements 10.2**

**Property 37: Admin dashboard system metrics**
*For any* admin dashboard access, it should display system-wide metrics, configuration alerts, and user management tools
**Validates: Requirements 10.3**

**Property 38: Dashboard customization persistence**
*For any* user dashboard customization, widget and layout preferences should be saved and restored correctly
**Validates: Requirements 10.4**

## Error Handling

### Authentication Errors
- **Invalid credentials**: Return 401 Unauthorized with clear error message
- **Expired tokens**: Return 401 Unauthorized and trigger re-authentication
- **Insufficient permissions**: Return 403 Forbidden with specific permission requirements
- **Account deactivated**: Return 403 Forbidden with account status information

### Request Processing Errors
- **Invalid request data**: Return 400 Bad Request with field-specific validation errors
- **Missing required fields**: Return 400 Bad Request with list of missing fields
- **File upload failures**: Return 413 Payload Too Large or 415 Unsupported Media Type
- **Workflow configuration errors**: Return 422 Unprocessable Entity with configuration details

### System Errors
- **Database connection failures**: Return 503 Service Unavailable with retry information
- **External service failures**: Return 502 Bad Gateway with fallback options
- **Rate limiting**: Return 429 Too Many Requests with retry-after header
- **Server overload**: Return 503 Service Unavailable with estimated recovery time

### Data Integrity Errors
- **Concurrent modification**: Return 409 Conflict with current state information
- **Referential integrity violations**: Return 422 Unprocessable Entity with relationship details
- **Audit log corruption**: Trigger system alerts and maintain backup logs
- **File corruption**: Return 422 Unprocessable Entity and attempt recovery

## Testing Strategy

### Dual Testing Approach

The ShyamOps platform will employ both unit testing and property-based testing to ensure comprehensive coverage and correctness:

**Unit Tests**: Verify specific examples, edge cases, and error conditions
- Authentication flows with specific credential combinations
- Request creation with various data types
- Approval workflow edge cases
- Error handling scenarios
- Integration points between components

**Property Tests**: Verify universal properties across all inputs
- Authentication behavior for all valid/invalid credential combinations
- Request routing correctness across all workflow configurations
- Notification delivery across all user preference combinations
- Audit logging completeness for all system actions
- Dashboard content accuracy for all user roles and states

### Property-Based Testing Configuration

**Testing Framework**: Use **fast-check** for JavaScript/TypeScript property-based testing
- Minimum **100 iterations** per property test for thorough coverage
- Each property test tagged with: **Feature: internal-ops-platform, Property {number}: {property_text}**
- Custom generators for domain objects (Users, Requests, Workflows)
- Shrinking enabled to find minimal failing examples

### Test Organization

**Unit Test Structure**:
```
tests/
├── unit/
│   ├── auth/
│   ├── requests/
│   ├── workflows/
│   ├── notifications/
│   └── analytics/
├── integration/
│   ├── api/
│   ├── database/
│   └── workflows/
└── properties/
    ├── auth.properties.test.js
    ├── requests.properties.test.js
    ├── workflows.properties.test.js
    └── analytics.properties.test.js
```

**Test Data Management**:
- Factory functions for generating test data
- Database seeding for integration tests
- Mock external services (email, file storage)
- Test database isolation between test runs

### Performance Testing

**Load Testing**: Verify system performance under expected load
- Concurrent user authentication
- Simultaneous request submissions
- Real-time notification delivery
- Database query performance

**Stress Testing**: Identify system breaking points
- Maximum concurrent users
- Large file upload handling
- Complex workflow processing
- Analytics query performance with large datasets