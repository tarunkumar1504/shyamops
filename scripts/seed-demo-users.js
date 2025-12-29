const mongoose = require('mongoose');
const { User } = require('../src/models');
const { config } = require('../src/config');

async function seedDemoUsers() {
  try {
    console.log('Connecting to database...');
    await mongoose.connect(config.mongodbUri);
    console.log('Connected to database');

    // Check if demo users already exist
    const existingUsers = await User.find({
      email: { $in: ['employee@shyamops.com', 'manager@shyamops.com', 'admin@shyamops.com'] }
    });

    if (existingUsers.length > 0) {
      console.log('Demo users already exist. Skipping seed.');
      await mongoose.disconnect();
      return;
    }

    console.log('Creating demo users...');

    // Create admin user
    const adminUser = new User({
      email: 'admin@shyamops.com',
      password: 'password',
      firstName: 'Admin',
      lastName: 'User',
      role: 'admin',
      department: 'IT'
    });
    await adminUser.save();
    console.log('✅ Admin user created');

    // Create manager user
    const managerUser = new User({
      email: 'manager@shyamops.com',
      password: 'password',
      firstName: 'Manager',
      lastName: 'User',
      role: 'manager',
      department: 'Operations',
      managerId: adminUser._id
    });
    await managerUser.save();
    console.log('✅ Manager user created');

    // Create employee user
    const employeeUser = new User({
      email: 'employee@shyamops.com',
      password: 'password',
      firstName: 'Employee',
      lastName: 'User',
      role: 'employee',
      department: 'Operations',
      managerId: managerUser._id
    });
    await employeeUser.save();
    console.log('✅ Employee user created');

    console.log('🎉 Demo users seeded successfully!');
    console.log('You can now login with:');
    console.log('- employee@shyamops.com / password');
    console.log('- manager@shyamops.com / password');
    console.log('- admin@shyamops.com / password');

  } catch (error) {
    console.error('❌ Error seeding demo users:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Database connection closed');
  }
}

seedDemoUsers();