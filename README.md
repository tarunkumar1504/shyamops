## Important  Links :
 **LinkedIn Post**
: [View Post ](https://www.linkedin.com/posts/tarunkumar152006_buildwithkiroathackxios2k25-shyamops-hackxios2k25-activity-7411801579684716545-8aqs?utm_source=share&utm_medium=member_desktop&rcm=ACoAAEl5MVUBwYFMhiDhjUCyzi1OlXtIYGxB13Q)

**Documentation** : [View Documentation](https://drive.google.com/file/d/1Mphjwb5204iYCKGkUWbVw1B_D2qYpzMo/view?usp=drive_link)

-------------
# ShyamOps Internal Operations Platform

A centralized internal operations platform designed to standardize and streamline internal operational requests in startups and mid-sized organizations.

## 🚀 Quick Start

### Prerequisites
- **Node.js** (v16 or higher) - [Download here](https://nodejs.org/)
- **MongoDB** (v4.4 or higher) - [Download here](https://www.mongodb.com/try/download/community) *(Optional for development)*
- **npm** (comes with Node.js)

### 📦 Installation

1. **Clone and navigate to the project:**
```bash
git clone <repository-url>
cd shyamops-platform
```

2. **Install all dependencies:**
```bash
# Install backend dependencies
npm install

# Install frontend dependencies
cd client
npm install
cd ..
```

## 🏃‍♂️ Running the Project

### Option 1: Run Both Frontend & Backend Together (Recommended)
```bash
npm run dev
```
- **Backend**: http://localhost:5000
- **Frontend**: http://localhost:3000
- **Health Check**: http://localhost:5000/health

### Option 2: Run Backend Only
```bash
npm run server:dev
```
- **Backend API**: http://localhost:5000
- **Health Check**: http://localhost:5000/health
- **API Documentation**: http://localhost:5000/api

### Option 3: Run Frontend Only
```bash
cd client
npm start
```
- **Frontend**: http://localhost:3000

### Option 4: Production Build
```bash
# Build everything
npm run build:full

# Start production server
npm start
```

## 🔧 Configuration

### Environment Variables

The project works out of the box, but you can customize settings:

**Backend Configuration (`.env`):**
```env
# Server
PORT=5000
NODE_ENV=development

# Database (Optional - works without MongoDB in development)
MONGODB_URI=mongodb://localhost:27017/shyamops

# Security
JWT_SECRET=your-super-secret-jwt-key-change-this-in-production

# Email (Optional)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASS=your-app-password
```

**Frontend Configuration (`client/.env`):**
```env
REACT_APP_API_URL=http://localhost:5000/api
REACT_APP_WS_URL=http://localhost:5000
```

## 🧪 Testing & Validation

### System Validation
```bash
npm run validate
```

### Run Tests
```bash
# All tests
npm test

# Watch mode
npm run test:watch

# With coverage
npm run test:coverage
```

### API Testing
Open `test-api.html` in your browser to test API endpoints.

## 📁 Project Structure

```
shyamops-platform/
├── 📁 client/                    # React Frontend
│   ├── 📁 src/
│   │   ├── 📁 components/        # React components
│   │   │   ├── 📁 dashboards/    # Role-based dashboards
│   │   │   └── 📁 widgets/       # Dashboard widgets
│   │   ├── 📁 contexts/          # React contexts (Auth, WebSocket)
│   │   ├── 📁 services/          # API services & utilities
│   │   └── 📁 styles/            # CSS styles
│   └── 📁 public/                # Static files
├── 📁 src/                       # Backend API
│   ├── 📁 config/                # Configuration & database
│   ├── 📁 middleware/            # Express middleware
│   ├── 📁 models/                # MongoDB models
│   ├── 📁 routes/                # API endpoints
│   └── 📁 services/              # Business logic
├── 📁 tests/                     # Test files
├── 📁 scripts/                   # Utility scripts
└── 📄 package.json               # Dependencies & scripts
```

## 🌐 Available Endpoints

### Public Endpoints
- `GET /health` - System health check
- `POST /api/auth/login` - User authentication

### Protected Endpoints (Require Authentication)
- `GET /api/requests` - Get user requests
- `POST /api/requests` - Create new request
- `GET /api/workflows` - Get workflows
- `GET /api/users` - Get users (Admin only)
- `GET /api/analytics` - Get analytics (Admin/Manager)

## 🎯 Features

- ✅ **Role-based Access Control** (Employee, Manager, Admin)
- ✅ **Request Management** with status tracking
- ✅ **Workflow Engine** with configurable approvals
- ✅ **Real-time Notifications** via WebSocket
- ✅ **Analytics & Reporting** with interactive charts
- ✅ **Audit Logging** for compliance
- ✅ **Responsive Design** with accessibility features
- ✅ **Security Hardening** with rate limiting & validation
- ✅ **Performance Monitoring** with comprehensive logging

## 🛠️ Development Commands

```bash
# Development
npm run dev              # Run both frontend & backend
npm run server:dev       # Backend only
npm run client:dev       # Frontend only

# Building
npm run build           # Build frontend
npm run build:full      # Install deps & build everything

# Testing
npm test               # Run tests
npm run test:watch     # Watch mode
npm run test:coverage  # With coverage

# Utilities
npm run validate       # System validation
npm run logs          # View application logs
npm run logs:error    # View error logs
```

## 🚨 Troubleshooting

### Common Issues

**1. Port 5000 already in use:**
```bash
# Kill process using port 5000
npx kill-port 5000
# Or change PORT in .env file
```

**2. MongoDB connection failed:**
- The system works without MongoDB in development
- Install MongoDB locally or use MongoDB Atlas
- Update MONGODB_URI in .env file

**3. Frontend build errors:**
```bash
cd client
rm -rf node_modules package-lock.json
npm install
npm start
```

**4. Backend API errors:**
```bash
rm -rf node_modules package-lock.json
npm install
npm run server:dev
```

### Getting Help

1. Check the logs: `npm run logs`
2. Validate system: `npm run validate`
3. Test API: Open `test-api.html` in browser
4. Check health: http://localhost:5000/health

## 📊 System Status

- ✅ **Backend API**: Fully functional with all endpoints
- ✅ **Frontend**: React app builds and runs successfully
- ✅ **Database**: Works with or without MongoDB
- ✅ **Authentication**: JWT-based auth system
- ✅ **Real-time**: WebSocket notifications
- ✅ **Security**: Rate limiting, validation, monitoring
- ✅ **Testing**: Unit tests and property-based tests

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes
4. Run tests: `npm test`
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License.
