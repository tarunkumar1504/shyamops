#!/usr/bin/env node

const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

console.log('🚀 Starting ShyamOps Integration Test...\n');

// Test configuration
const BACKEND_PORT = 5000;
const FRONTEND_PORT = 3000;
const TEST_TIMEOUT = 30000; // 30 seconds

let backendProcess = null;
let frontendProcess = null;

// Utility function to make HTTP requests
function makeRequest(url) {
  return new Promise((resolve, reject) => {
    const request = http.get(url, (response) => {
      let data = '';
      response.on('data', (chunk) => {
        data += chunk;
      });
      response.on('end', () => {
        resolve({
          statusCode: response.statusCode,
          headers: response.headers,
          body: data
        });
      });
    });
    
    request.on('error', (error) => {
      reject(error);
    });
    
    request.setTimeout(5000, () => {
      request.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

// Wait for service to be ready
function waitForService(url, serviceName, maxAttempts = 30) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    
    const checkService = async () => {
      attempts++;
      try {
        const response = await makeRequest(url);
        if (response.statusCode === 200) {
          console.log(`✅ ${serviceName} is ready (${url})`);
          resolve();
        } else {
          throw new Error(`Status code: ${response.statusCode}`);
        }
      } catch (error) {
        if (attempts >= maxAttempts) {
          reject(new Error(`${serviceName} failed to start after ${maxAttempts} attempts: ${error.message}`));
        } else {
          console.log(`⏳ Waiting for ${serviceName}... (attempt ${attempts}/${maxAttempts})`);
          setTimeout(checkService, 1000);
        }
      }
    };
    
    checkService();
  });
}

// Start backend server
function startBackend() {
  return new Promise((resolve, reject) => {
    console.log('🔧 Starting backend server...');
    
    backendProcess = spawn('npm', ['run', 'server:dev'], {
      cwd: process.cwd(),
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: true
    });
    
    let output = '';
    
    backendProcess.stdout.on('data', (data) => {
      output += data.toString();
      if (output.includes('ShyamOps server started successfully')) {
        resolve();
      }
    });
    
    backendProcess.stderr.on('data', (data) => {
      const errorOutput = data.toString();
      if (errorOutput.includes('EADDRINUSE')) {
        reject(new Error(`Backend port ${BACKEND_PORT} is already in use`));
      }
    });
    
    backendProcess.on('error', (error) => {
      reject(new Error(`Failed to start backend: ${error.message}`));
    });
    
    // Timeout after 15 seconds
    setTimeout(() => {
      if (backendProcess && !backendProcess.killed) {
        reject(new Error('Backend startup timeout'));
      }
    }, 15000);
  });
}

// Start frontend server
function startFrontend() {
  return new Promise((resolve, reject) => {
    console.log('🔧 Starting frontend server...');
    
    frontendProcess = spawn('npm', ['run', 'start'], {
      cwd: path.join(process.cwd(), 'client'),
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: true
    });
    
    let output = '';
    
    frontendProcess.stdout.on('data', (data) => {
      output += data.toString();
      if (output.includes('webpack compiled successfully')) {
        resolve();
      }
    });
    
    frontendProcess.stderr.on('data', (data) => {
      const errorOutput = data.toString();
      if (errorOutput.includes('Something is already running on port')) {
        reject(new Error(`Frontend port ${FRONTEND_PORT} is already in use`));
      }
    });
    
    frontendProcess.on('error', (error) => {
      reject(new Error(`Failed to start frontend: ${error.message}`));
    });
    
    // Timeout after 15 seconds
    setTimeout(() => {
      if (frontendProcess && !frontendProcess.killed) {
        reject(new Error('Frontend startup timeout'));
      }
    }, 15000);
  });
}

// Test backend endpoints
async function testBackendEndpoints() {
  console.log('\n🧪 Testing backend endpoints...');
  
  // Test health endpoint
  try {
    const healthResponse = await makeRequest(`http://localhost:${BACKEND_PORT}/health`);
    if (healthResponse.statusCode === 200) {
      const healthData = JSON.parse(healthResponse.body);
      if (healthData.success) {
        console.log('✅ Health endpoint working');
      } else {
        throw new Error('Health endpoint returned success: false');
      }
    } else {
      throw new Error(`Health endpoint returned status: ${healthResponse.statusCode}`);
    }
  } catch (error) {
    throw new Error(`Health endpoint test failed: ${error.message}`);
  }
  
  // Test API base endpoint
  try {
    const apiResponse = await makeRequest(`http://localhost:${BACKEND_PORT}/api`);
    if (apiResponse.statusCode === 200) {
      console.log('✅ API base endpoint working');
    } else {
      console.log(`⚠️  API base endpoint returned status: ${apiResponse.statusCode} (this might be expected)`);
    }
  } catch (error) {
    console.log(`⚠️  API base endpoint test: ${error.message} (this might be expected)`);
  }
}

// Test frontend
async function testFrontend() {
  console.log('\n🧪 Testing frontend...');
  
  try {
    const frontendResponse = await makeRequest(`http://localhost:${FRONTEND_PORT}`);
    if (frontendResponse.statusCode === 200 && frontendResponse.body.includes('<!DOCTYPE html>')) {
      console.log('✅ Frontend serving HTML content');
    } else {
      throw new Error(`Frontend test failed: status ${frontendResponse.statusCode}`);
    }
  } catch (error) {
    throw new Error(`Frontend test failed: ${error.message}`);
  }
}

// Cleanup function
function cleanup() {
  console.log('\n🧹 Cleaning up processes...');
  
  if (backendProcess && !backendProcess.killed) {
    backendProcess.kill('SIGTERM');
    console.log('✅ Backend process terminated');
  }
  
  if (frontendProcess && !frontendProcess.killed) {
    frontendProcess.kill('SIGTERM');
    console.log('✅ Frontend process terminated');
  }
}

// Main test function
async function runIntegrationTest() {
  try {
    // Start services
    await startBackend();
    await waitForService(`http://localhost:${BACKEND_PORT}/health`, 'Backend');
    
    await startFrontend();
    await waitForService(`http://localhost:${FRONTEND_PORT}`, 'Frontend');
    
    // Run tests
    await testBackendEndpoints();
    await testFrontend();
    
    console.log('\n🎉 All integration tests passed!');
    console.log('\n📋 Test Summary:');
    console.log(`   • Backend server: http://localhost:${BACKEND_PORT}`);
    console.log(`   • Frontend server: http://localhost:${FRONTEND_PORT}`);
    console.log(`   • Health endpoint: http://localhost:${BACKEND_PORT}/health`);
    console.log('\n✨ ShyamOps platform is ready for development!');
    
  } catch (error) {
    console.error(`\n❌ Integration test failed: ${error.message}`);
    process.exit(1);
  } finally {
    cleanup();
  }
}

// Handle process termination
process.on('SIGINT', () => {
  console.log('\n⚠️  Test interrupted by user');
  cleanup();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n⚠️  Test terminated');
  cleanup();
  process.exit(0);
});

// Set overall timeout
setTimeout(() => {
  console.error('\n⏰ Integration test timeout');
  cleanup();
  process.exit(1);
}, TEST_TIMEOUT);

// Run the test
runIntegrationTest();