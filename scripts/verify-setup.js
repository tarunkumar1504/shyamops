#!/usr/bin/env node

/**
 * Script to verify the project setup is working correctly
 */

const fs = require('fs');
const path = require('path');

console.log('🔍 Verifying ShyamOps project setup...\n');

// Check required files
const requiredFiles = [
  'package.json',
  'jest.config.js',
  '.env.example',
  '.gitignore',
  'src/app.js',
  'src/server.js',
  'src/config/database.js',
  'src/config/index.js',
  'src/utils/jwt.js',
  'src/middleware/auth.js',
  'tests/setup.js',
  'tests/helpers/generators.js',
  'tests/helpers/testUtils.js',
];

let allFilesExist = true;

requiredFiles.forEach(file => {
  if (fs.existsSync(path.join(__dirname, '..', file))) {
    console.log(`✅ ${file}`);
  } else {
    console.log(`❌ ${file} - MISSING`);
    allFilesExist = false;
  }
});

console.log('\n📦 Checking package.json dependencies...');

try {
  const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  
  const requiredDeps = [
    'express',
    'mongoose',
    'jsonwebtoken',
    'bcryptjs',
    'cors',
    'helmet',
    'dotenv'
  ];

  const requiredDevDeps = [
    'jest',
    'fast-check',
    'nodemon'
  ];

  requiredDeps.forEach(dep => {
    if (packageJson.dependencies && packageJson.dependencies[dep]) {
      console.log(`✅ ${dep}`);
    } else {
      console.log(`❌ ${dep} - MISSING from dependencies`);
      allFilesExist = false;
    }
  });

  requiredDevDeps.forEach(dep => {
    if (packageJson.devDependencies && packageJson.devDependencies[dep]) {
      console.log(`✅ ${dep} (dev)`);
    } else {
      console.log(`❌ ${dep} - MISSING from devDependencies`);
      allFilesExist = false;
    }
  });

} catch (error) {
  console.log('❌ Error reading package.json:', error.message);
  allFilesExist = false;
}

console.log('\n🧪 Checking Jest configuration...');

try {
  const jestConfig = require(path.join(__dirname, '..', 'jest.config.js'));
  
  if (jestConfig.testEnvironment === 'node') {
    console.log('✅ Jest configured for Node.js');
  } else {
    console.log('❌ Jest Node.js configuration missing');
    allFilesExist = false;
  }
} catch (error) {
  console.log('❌ Error reading jest.config.js:', error.message);
  allFilesExist = false;
}

console.log('\n' + '='.repeat(50));

if (allFilesExist) {
  console.log('🎉 Project setup verification PASSED!');
  console.log('\nNext steps:');
  console.log('1. Run "npm install" to install dependencies');
  console.log('2. Copy .env.example to .env and configure');
  console.log('3. Start MongoDB service');
  console.log('4. Run "npm run dev" to start development server');
  console.log('5. Run "npm test" to execute tests');
} else {
  console.log('❌ Project setup verification FAILED!');
  console.log('Please check the missing files and configurations above.');
  process.exit(1);
}

console.log('='.repeat(50));