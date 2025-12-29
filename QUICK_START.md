# 🚀 ShyamOps Quick Start Guide

## Step-by-Step Instructions to Run the Project

### 1. Prerequisites Check ✅
Make sure you have:
- **Node.js** (v16+) - Check with: `node --version`
- **npm** - Check with: `npm --version`
- **MongoDB** (Optional) - The system works without it in development

### 2. Installation 📦

```bash
# Step 1: Navigate to project directory
cd shyamops-platform

# Step 2: Install backend dependencies
npm install

# Step 3: Install frontend dependencies
cd client
npm install
cd ..
```

### 3. Running the Project 🏃‍♂️

#### Option A: Run Everything Together (Easiest)
```bash
npm run dev
```
**Result:**
- Backend API: http://localhost:5001
- Frontend App: http://localhost:3000
- Both will start automatically!

#### Option B: Run Backend Only
```bash
npm run server:dev
```
**Result:**
- Backend API: http://localhost:5001
- Health Check: http://localhost:5001/health

#### Option C: Run Frontend Only
```bash
cd client
npm start
```
**Result:**
- Frontend App: http://localhost:3000

### 4. Verify Everything Works 🧪

#### Test the Backend:
1. Open browser: http://localhost:5001/health
2. Should see: `{"success":true,"message":"ShyamOps API is running"}`

#### Test the Frontend:
1. Open browser: http://localhost:3000
2. Should see the ShyamOps login page

#### Test API Integration:
1. Open `test-api.html` in your browser
2. Click "Test Health Endpoint"
3. Should show successful API response

### 5. Common Issues & Solutions 🚨

#### Issue: "Port 5001 already in use"
```bash
# Solution: Kill the process
npx kill-port 5001
# Then try again
npm run dev
```

#### Issue: "MongoDB connection failed"
**Don't worry!** The system works without MongoDB in development.
- You'll see a warning, but the server will still start
- All features work except data persistence

#### Issue: Frontend won't start
```bash
# Solution: Clean install
cd client
rm -rf node_modules package-lock.json
npm install
npm start
```

#### Issue: Backend errors
```bash
# Solution: Clean install
rm -rf node_modules package-lock.json
npm install
npm run server:dev
```

### 6. What You Can Do Now 🎯

Once running, you can:

1. **Access the Application:**
   - Frontend: http://localhost:3000
   - Backend API: http://localhost:5000

2. **Test API Endpoints:**
   - Health: http://localhost:5000/health
   - API Test Page: Open `test-api.html`

3. **View Logs:**
   ```bash
   npm run logs        # Application logs
   npm run logs:error  # Error logs only
   ```

4. **Run Tests:**
   ```bash
   npm test           # All tests
   npm run validate   # System validation
   ```

### 7. Development Workflow 🛠️

```bash
# Start development
npm run dev

# Make changes to code
# Files auto-reload on save

# Run tests
npm test

# Build for production
npm run build:full
npm start
```

### 8. Project Structure 📁

```
shyamops-platform/
├── client/          # React Frontend (Port 3000)
├── src/             # Backend API (Port 5000)
├── tests/           # Test files
├── .env             # Backend config
├── client/.env      # Frontend config
└── package.json     # Scripts & dependencies
```

### 9. Available Scripts 📜

```bash
# Development
npm run dev              # Both frontend & backend
npm run server:dev       # Backend only
npm run client:dev       # Frontend only

# Building
npm run build           # Build frontend
npm run build:full      # Full build with deps

# Testing
npm test               # Run all tests
npm run validate       # System validation

# Utilities
npm run logs          # View logs
```

### 10. Next Steps 🎉

Once everything is running:

1. **Explore the API:** Use `test-api.html` or Postman
2. **Check the Frontend:** Navigate through the React app
3. **Read the Code:** Start with `src/server.js` and `client/src/App.js`
4. **Run Tests:** `npm test` to see the test suite
5. **Make Changes:** Code auto-reloads on save

---

## 🆘 Need Help?

1. **Check System Status:** `npm run validate`
2. **View Logs:** `npm run logs`
3. **Test API:** Open `test-api.html`
4. **Health Check:** http://localhost:5000/health

**Everything working?** You're ready to develop! 🎉