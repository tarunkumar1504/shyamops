const mongoose = require('mongoose');
const { Workflow } = require('../src/models');
const { config } = require('../src/config');

async function seedWorkflows() {
  try {
    console.log('Connecting to database...');
    await mongoose.connect(config.mongodbUri);
    console.log('Connected to database');

    // Check if workflows already exist
    const existingWorkflows = await Workflow.find({});
    if (existingWorkflows.length > 0) {
      console.log('Workflows already exist. Skipping seed.');
      await mongoose.disconnect();
      return;
    }

    console.log('Creating basic workflows...');

    // IT Access Request Workflow
    const itAccessWorkflow = new Workflow({
      name: 'IT Access Request',
      description: 'Standard workflow for IT access requests including system access, software licenses, and hardware requests',
      requestType: 'it_access',
      isActive: true,
      steps: [
        {
          name: 'Manager Approval',
          description: 'Direct manager must approve the IT access request',
          type: 'approval',
          order: 1,
          approverType: 'manager',
          isRequired: true,
          timeoutHours: 48,
          escalationHours: 72
        },
        {
          name: 'IT Department Review',
          description: 'IT department reviews technical requirements and security implications',
          type: 'approval',
          order: 2,
          approverType: 'department',
          approverDepartment: 'IT',
          isRequired: true,
          timeoutHours: 72,
          escalationHours: 96
        },
        {
          name: 'Implementation',
          description: 'IT team implements the requested access',
          type: 'task',
          order: 3,
          assignedDepartment: 'IT',
          isRequired: true,
          timeoutHours: 120
        }
      ]
    });

    await itAccessWorkflow.save();
    console.log('✅ IT Access workflow created');

    // Leave Request Workflow
    const leaveRequestWorkflow = new Workflow({
      name: 'Leave Request',
      description: 'Standard workflow for vacation, sick leave, and personal time off requests',
      requestType: 'leave_request',
      isActive: true,
      steps: [
        {
          name: 'Manager Approval',
          description: 'Direct manager must approve the leave request',
          type: 'approval',
          order: 1,
          approverType: 'manager',
          isRequired: true,
          timeoutHours: 24,
          escalationHours: 48
        },
        {
          name: 'HR Notification',
          description: 'HR is notified of approved leave for record keeping',
          type: 'notification',
          order: 2,
          assignedDepartment: 'HR',
          isRequired: false
        }
      ]
    });

    await leaveRequestWorkflow.save();
    console.log('✅ Leave Request workflow created');

    // Equipment Request Workflow
    const equipmentRequestWorkflow = new Workflow({
      name: 'Equipment Request',
      description: 'Workflow for requesting office equipment, laptops, phones, and other hardware',
      requestType: 'equipment_request',
      isActive: true,
      steps: [
        {
          name: 'Manager Approval',
          description: 'Direct manager must approve the equipment request',
          type: 'approval',
          order: 1,
          approverType: 'manager',
          isRequired: true,
          timeoutHours: 48,
          escalationHours: 72
        },
        {
          name: 'Budget Approval',
          description: 'Finance department approves budget allocation for equipment',
          type: 'approval',
          order: 2,
          approverType: 'department',
          approverDepartment: 'Finance',
          isRequired: true,
          timeoutHours: 72,
          escalationHours: 96
        },
        {
          name: 'Procurement',
          description: 'Procurement team orders the requested equipment',
          type: 'task',
          order: 3,
          assignedDepartment: 'Procurement',
          isRequired: true,
          timeoutHours: 168 // 1 week
        }
      ]
    });

    await equipmentRequestWorkflow.save();
    console.log('✅ Equipment Request workflow created');

    // Training Request Workflow
    const trainingRequestWorkflow = new Workflow({
      name: 'Training Request',
      description: 'Workflow for requesting professional development and training opportunities',
      requestType: 'training_request',
      isActive: true,
      steps: [
        {
          name: 'Manager Approval',
          description: 'Direct manager must approve the training request',
          type: 'approval',
          order: 1,
          approverType: 'manager',
          isRequired: true,
          timeoutHours: 48,
          escalationHours: 72
        },
        {
          name: 'HR Review',
          description: 'HR reviews training budget and scheduling',
          type: 'approval',
          order: 2,
          approverType: 'department',
          approverDepartment: 'HR',
          isRequired: true,
          timeoutHours: 72,
          escalationHours: 96
        },
        {
          name: 'Training Coordination',
          description: 'HR coordinates training enrollment and scheduling',
          type: 'task',
          order: 3,
          assignedDepartment: 'HR',
          isRequired: true,
          timeoutHours: 120
        }
      ]
    });

    await trainingRequestWorkflow.save();
    console.log('✅ Training Request workflow created');

    // General Request Workflow (fallback)
    const generalRequestWorkflow = new Workflow({
      name: 'General Request',
      description: 'Default workflow for miscellaneous requests that don\'t fit other categories',
      requestType: 'general',
      isActive: true,
      steps: [
        {
          name: 'Manager Review',
          description: 'Direct manager reviews the general request',
          type: 'approval',
          order: 1,
          approverType: 'manager',
          isRequired: true,
          timeoutHours: 72,
          escalationHours: 96
        },
        {
          name: 'Admin Review',
          description: 'Admin team reviews and processes the request',
          type: 'approval',
          order: 2,
          approverType: 'role',
          approverRole: 'admin',
          isRequired: true,
          timeoutHours: 120,
          escalationHours: 144
        }
      ]
    });

    await generalRequestWorkflow.save();
    console.log('✅ General Request workflow created');

    console.log('🎉 Basic workflows seeded successfully!');
    console.log('Available request types:');
    console.log('- it_access (IT Access Request)');
    console.log('- leave_request (Leave Request)');
    console.log('- equipment_request (Equipment Request)');
    console.log('- training_request (Training Request)');
    console.log('- general (General Request)');

  } catch (error) {
    console.error('❌ Error seeding workflows:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Database connection closed');
  }
}

seedWorkflows();