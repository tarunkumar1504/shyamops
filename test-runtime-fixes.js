const axios = require('axios');

// Test configuration
const API_BASE = 'http://localhost:5001/api';
let authToken = null;

// Test user credentials (from seed data)
const testUser = {
  email: 'admin@shyamops.com',
  password: 'admin123'
};

async function login() {
  try {
    console.log('🔐 Testing login...');
    const response = await axios.post(`${API_BASE}/auth/login`, testUser);
    authToken = response.data.token;
    console.log('✅ Login successful');
    return true;
  } catch (error) {
    console.error('❌ Login failed:', error.response?.data?.message || error.message);
    return false;
  }
}

async function testDashboardLayout() {
  try {
    console.log('📊 Testing dashboard layout access...');
    const response = await axios.get(`${API_BASE}/users/dashboard-layout`, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    console.log('✅ Dashboard layout access successful');
    return true;
  } catch (error) {
    console.error('❌ Dashboard layout access failed:', error.response?.data?.message || error.message);
    return false;
  }
}

async function testRequestTypes() {
  try {
    console.log('📝 Testing request types endpoint...');
    const response = await axios.get(`${API_BASE}/requests/request-types`, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    console.log('✅ Request types endpoint successful:', response.data.data.types);
    return true;
  } catch (error) {
    console.error('❌ Request types endpoint failed:', error.response?.data?.message || error.message);
    return false;
  }
}

async function testRequestCreation() {
  try {
    console.log('📋 Testing request creation...');
    const requestData = {
      type: 'leave',
      title: 'Test Leave Request',
      description: 'Testing request creation functionality',
      priority: 'medium',
      metadata: {
        startDate: '2025-01-15',
        endDate: '2025-01-17',
        leaveType: 'Annual Leave'
      }
    };

    const response = await axios.post(`${API_BASE}/requests`, requestData, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    console.log('✅ Request creation successful:', response.data.data.request.requestNumber);
    return true;
  } catch (error) {
    console.error('❌ Request creation failed:', error.response?.data?.message || error.message);
    if (error.response?.data?.errors) {
      console.error('Validation errors:', error.response.data.errors);
    }
    return false;
  }
}

async function testPendingActions() {
  try {
    console.log('⏳ Testing pending actions endpoint...');
    const response = await axios.get(`${API_BASE}/requests/pending-actions`, {
      headers: { Authorization: `Bearer ${authToken}` }
    });
    console.log('✅ Pending actions endpoint successful:', response.data.data.requests.length, 'requests');
    return true;
  } catch (error) {
    console.error('❌ Pending actions endpoint failed:', error.response?.data?.message || error.message);
    return false;
  }
}

async function runTests() {
  console.log('🚀 Starting runtime fixes verification...\n');
  
  const results = {
    login: false,
    dashboardLayout: false,
    requestTypes: false,
    requestCreation: false,
    pendingActions: false
  };

  // Run tests
  results.login = await login();
  if (!results.login) {
    console.log('\n❌ Cannot proceed without authentication');
    return;
  }

  console.log('');
  results.dashboardLayout = await testDashboardLayout();
  console.log('');
  results.requestTypes = await testRequestTypes();
  console.log('');
  results.requestCreation = await testRequestCreation();
  console.log('');
  results.pendingActions = await testPendingActions();

  // Summary
  console.log('\n📊 Test Results Summary:');
  console.log('========================');
  Object.entries(results).forEach(([test, passed]) => {
    console.log(`${passed ? '✅' : '❌'} ${test}: ${passed ? 'PASSED' : 'FAILED'}`);
  });

  const passedCount = Object.values(results).filter(Boolean).length;
  const totalCount = Object.keys(results).length;
  
  console.log(`\n🎯 Overall: ${passedCount}/${totalCount} tests passed`);
  
  if (passedCount === totalCount) {
    console.log('🎉 All runtime fixes verified successfully!');
  } else {
    console.log('⚠️  Some issues remain - check the failed tests above');
  }
}

// Run the tests
runTests().catch(console.error);