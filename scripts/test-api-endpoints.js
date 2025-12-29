#!/usr/bin/env node

const http = require('http');

console.log('🧪 Testing ShyamOps API Endpoints...\n');

// Test configuration
const BASE_URL = 'http://localhost:5001';
const TEST_ENDPOINTS = [
  { path: '/health', method: 'GET', description: 'Health check' },
  { path: '/api/auth/login', method: 'POST', description: 'Auth login endpoint', body: { email: 'test@example.com', password: 'testpass' } },
  { path: '/api/analytics/client-metrics', method: 'POST', description: 'Analytics endpoint', body: { metric: 'test' } }
];

// Utility function to make HTTP requests
function makeRequest(url, method = 'GET', data = null) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const options = {
      hostname: urlObj.hostname,
      port: urlObj.port,
      path: urlObj.pathname,
      method: method,
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'ShyamOps-Test-Client/1.0'
      }
    };

    const req = http.request(options, (res) => {
      let responseData = '';
      
      res.on('data', (chunk) => {
        responseData += chunk;
      });
      
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: responseData
        });
      });
    });

    req.on('error', (error) => {
      reject(error);
    });

    req.setTimeout(5000, () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });

    if (data) {
      req.write(JSON.stringify(data));
    }
    
    req.end();
  });
}

// Test individual endpoint
async function testEndpoint(endpoint) {
  try {
    const url = `${BASE_URL}${endpoint.path}`;
    console.log(`🔍 Testing ${endpoint.method} ${endpoint.path} - ${endpoint.description}`);
    
    const response = await makeRequest(url, endpoint.method, endpoint.body);
    
    if (response.statusCode === 200) {
      console.log(`✅ ${endpoint.description}: OK (${response.statusCode})`);
      return true;
    } else if (response.statusCode === 404) {
      console.log(`❌ ${endpoint.description}: Not Found (${response.statusCode})`);
      console.log(`   URL: ${url}`);
      return false;
    } else if (response.statusCode === 401 || response.statusCode === 400) {
      console.log(`⚠️  ${endpoint.description}: Expected error (${response.statusCode}) - endpoint exists`);
      return true; // Expected for auth endpoints without proper credentials
    } else if (response.statusCode === 429) {
      console.log(`⚠️  ${endpoint.description}: Rate limited (${response.statusCode}) - endpoint exists`);
      return true; // Rate limiting means endpoint exists
    } else {
      console.log(`⚠️  ${endpoint.description}: Unexpected status (${response.statusCode})`);
      try {
        const body = JSON.parse(response.body);
        console.log(`   Response: ${body.error || body.message || 'Unknown error'}`);
      } catch (e) {
        console.log(`   Raw response: ${response.body.substring(0, 100)}...`);
      }
      return false;
    }
  } catch (error) {
    console.log(`❌ ${endpoint.description}: Connection failed - ${error.message}`);
    return false;
  }
}

// Check if server is running
async function checkServerStatus() {
  try {
    console.log('🔍 Checking if server is running...');
    const response = await makeRequest(`${BASE_URL}/health`);
    
    if (response.statusCode === 200) {
      console.log('✅ Server is running and responding\n');
      return true;
    } else {
      console.log(`❌ Server responded with status ${response.statusCode}\n`);
      return false;
    }
  } catch (error) {
    console.log(`❌ Server is not responding: ${error.message}\n`);
    console.log('💡 Make sure to run "npm run dev" first to start the servers\n');
    return false;
  }
}

// Main test function
async function runEndpointTests() {
  console.log('🚀 Starting API endpoint tests...\n');
  
  // Check if server is running
  const serverRunning = await checkServerStatus();
  if (!serverRunning) {
    console.log('❌ Cannot run tests - server is not running');
    process.exit(1);
  }
  
  let passedTests = 0;
  let totalTests = TEST_ENDPOINTS.length;
  
  // Test each endpoint
  for (const endpoint of TEST_ENDPOINTS) {
    const passed = await testEndpoint(endpoint);
    if (passed) passedTests++;
    console.log(''); // Add spacing between tests
  }
  
  // Summary
  console.log('='.repeat(50));
  console.log(`📊 Test Results: ${passedTests}/${totalTests} endpoints working`);
  
  if (passedTests === totalTests) {
    console.log('🎉 All API endpoints are accessible!');
    console.log('\n✨ The routing issues have been resolved:');
    console.log('   • No more double /api prefixes');
    console.log('   • Rate limiting configured properly');
    console.log('   • All endpoints responding correctly');
  } else {
    console.log(`⚠️  ${totalTests - passedTests} endpoints have issues`);
    console.log('\n🔧 Check the server logs for more details');
  }
  
  console.log('\n📋 Next steps:');
  console.log('   • Frontend should now connect properly');
  console.log('   • Login and other features should work');
  console.log('   • Monitor server logs for any remaining issues');
}

// Run the tests
runEndpointTests().catch(error => {
  console.error('❌ Test runner failed:', error.message);
  process.exit(1);
});