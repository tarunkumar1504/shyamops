#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

console.log('🔍 Verifying ShyamOps Runtime Fixes...\n');

let allTestsPassed = true;

// Test 1: Verify package.json client script fix
console.log('📋 Test 1: Checking package.json client script...');
try {
  const packageJson = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  const clientDevScript = packageJson.scripts['client:dev'];
  
  if (clientDevScript === 'cd client && npm run start') {
    console.log('✅ Client script correctly references "start" instead of "dev"');
  } else {
    console.log(`❌ Client script is incorrect: ${clientDevScript}`);
    allTestsPassed = false;
  }
} catch (error) {
  console.log(`❌ Failed to read package.json: ${error.message}`);
  allTestsPassed = false;
}

// Test 2: Verify client package.json has start script
console.log('\n📋 Test 2: Checking client package.json scripts...');
try {
  const clientPackageJson = JSON.parse(fs.readFileSync('client/package.json', 'utf8'));
  
  if (clientPackageJson.scripts.start) {
    console.log('✅ Client package.json has "start" script');
  } else {
    console.log('❌ Client package.json missing "start" script');
    allTestsPassed = false;
  }
  
  if (!clientPackageJson.scripts.dev) {
    console.log('✅ Client package.json correctly does not have "dev" script');
  } else {
    console.log('⚠️  Client package.json has "dev" script (not needed but not harmful)');
  }
} catch (error) {
  console.log(`❌ Failed to read client/package.json: ${error.message}`);
  allTestsPassed = false;
}

// Test 3: Verify database optimization fix
console.log('\n📋 Test 3: Checking database optimization fix...');
try {
  const dbOptimizationContent = fs.readFileSync('src/config/database-optimization.js', 'utf8');
  
  if (dbOptimizationContent.includes('mongoose.connection.db.readPreference = ')) {
    console.log('❌ Database optimization still contains problematic readPreference assignment');
    allTestsPassed = false;
  } else {
    console.log('✅ Database optimization no longer contains problematic readPreference assignment');
  }
  
  if (dbOptimizationContent.includes('read preference configured for individual queries')) {
    console.log('✅ Database optimization contains updated comment about read preference');
  } else {
    console.log('⚠️  Database optimization missing updated comment (minor issue)');
  }
} catch (error) {
  console.log(`❌ Failed to read database-optimization.js: ${error.message}`);
  allTestsPassed = false;
}

// Test 4: Verify environment configuration
console.log('\n📋 Test 4: Checking environment configuration...');
try {
  // Check if .env file exists
  if (fs.existsSync('.env')) {
    console.log('✅ Root .env file exists');
  } else {
    console.log('⚠️  Root .env file not found (may use defaults)');
  }
  
  // Check if client .env file exists
  if (fs.existsSync('client/.env')) {
    console.log('✅ Client .env file exists');
  } else {
    console.log('⚠️  Client .env file not found (may use defaults)');
  }
} catch (error) {
  console.log(`❌ Failed to check environment files: ${error.message}`);
}

// Test 5: Verify key files exist
console.log('\n📋 Test 5: Checking key application files...');
const keyFiles = [
  'src/server.js',
  'src/app.js',
  'src/config/database.js',
  'client/src/App.js',
  'client/package.json',
  'package.json'
];

keyFiles.forEach(file => {
  if (fs.existsSync(file)) {
    console.log(`✅ ${file} exists`);
  } else {
    console.log(`❌ ${file} missing`);
    allTestsPassed = false;
  }
});

// Summary
console.log('\n' + '='.repeat(50));
if (allTestsPassed) {
  console.log('🎉 All runtime fixes verified successfully!');
  console.log('\n✨ The following issues have been resolved:');
  console.log('   • Fixed client script to use "start" instead of "dev"');
  console.log('   • Fixed database readPreference assignment issue');
  console.log('   • Verified all key files are present');
  console.log('\n🚀 You can now run "npm run dev" to start both servers');
  process.exit(0);
} else {
  console.log('❌ Some tests failed. Please review the issues above.');
  process.exit(1);
}