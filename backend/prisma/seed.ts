
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting ReleaseRadar demo data seeding...');

  // 1. Create or reuse the demo project
  const project = await prisma.project.upsert({
    where: { id: 1 },
    update: {},
    create: {
      name: 'ReleaseRadar Demo Project',
      description: 'Demo workspace for imported Playwright test evidence.',
    },
  });

  const projectId = project.id;

  console.log(`Project: ${project.name} (${projectId})`);

  // 2. Requirements
  const requirements = [
    ['REQ-001', 'User Login', 'Users can sign in securely.', 'high'],
    ['REQ-002', 'User Registration', 'New users can register.', 'high'],
    ['REQ-003', 'Product Search', 'Users can search for products.', 'medium'],
    ['REQ-004', 'Product Details', 'Users can view product information.', 'medium'],
    ['REQ-005', 'Shopping Cart', 'Users can add and remove cart items.', 'high'],
    ['REQ-006', 'Checkout', 'Users can complete checkout.', 'high'],
    ['REQ-007', 'Payment', 'Users can submit payment securely.', 'high'],
    ['REQ-008', 'Order History', 'Users can view previous orders.', 'medium'],
    ['REQ-009', 'User Profile', 'Users can update profile information.', 'medium'],
    ['REQ-010', 'Logout', 'Users can securely log out.', 'low'],
  ];

  const requirementIds: Record<string, number> = {};

  for (const [key, title, description, priority] of requirements) {
    const requirement = await prisma.requirement.upsert({
      where: {
        projectId_key: { projectId, key },
      },
      update: {
        title,
        description,
        priority,
        status: 'approved',
      },
      create: {
        projectId,
        key,
        title,
        description,
        priority,
        status: 'approved',
      },
    });

    requirementIds[key] = requirement.id;
  }

  console.log('10 requirements ready.');

  // 3. Test cases
  const testCases = [
    ['TC-001', 'Valid user login', 'REQ-001', 'Verify login with valid credentials.', 'high'],
    ['TC-002', 'Invalid password login', 'REQ-001', 'Verify invalid passwords are rejected.', 'high'],
    ['TC-003', 'Empty login fields', 'REQ-001', 'Verify mandatory field validation.', 'medium'],
    ['TC-004', 'User registration', 'REQ-002', 'Verify registration with valid details.', 'high'],
    ['TC-005', 'Duplicate email registration', 'REQ-002', 'Verify duplicate email rejection.', 'medium'],
    ['TC-006', 'Search existing product', 'REQ-003', 'Search using an existing product name.', 'medium'],
    ['TC-007', 'Search unavailable product', 'REQ-003', 'Verify empty search results.', 'low'],
    ['TC-008', 'View product details', 'REQ-004', 'Verify product information is displayed.', 'medium'],
    ['TC-009', 'Add product to cart', 'REQ-005', 'Verify product can be added to cart.', 'high'],
    ['TC-010', 'Remove product from cart', 'REQ-005', 'Verify cart item removal.', 'medium'],
    ['TC-011', 'Update cart quantity', 'REQ-005', 'Verify cart quantity changes.', 'medium'],
    ['TC-012', 'Checkout with valid address', 'REQ-006', 'Verify checkout with valid address.', 'high'],
    ['TC-013', 'Checkout with missing address', 'REQ-006', 'Verify address validation.', 'high'],
    ['TC-014', 'Checkout with empty cart', 'REQ-006', 'Verify checkout cannot proceed with an empty cart.', 'medium'],
    ['TC-015', 'Successful payment', 'REQ-007', 'Verify successful payment response.', 'high'],
    ['TC-016', 'Declined payment', 'REQ-007', 'Verify declined payment is handled.', 'high'],
    ['TC-017', 'Payment timeout', 'REQ-007', 'Verify payment timeout handling.', 'medium'],
    ['TC-018', 'View order history', 'REQ-008', 'Verify previous orders are displayed.', 'medium'],
    ['TC-019', 'View order details', 'REQ-008', 'Verify order details are correct.', 'low'],
    ['TC-020', 'Update profile', 'REQ-009', 'Verify profile information can be updated.', 'medium'],
    ['TC-021', 'Invalid profile email', 'REQ-009', 'Verify invalid email validation.', 'medium'],
    ['TC-022', 'Logout successfully', 'REQ-010', 'Verify successful logout.', 'medium'],
    ['TC-023', 'Access protected page after logout', 'REQ-010', 'Verify protected pages require authentication.', 'high'],
    ['TC-024', 'Session expiration', 'REQ-010', 'Verify expired sessions are handled.', 'medium'],
    ['TC-025', 'Login after logout', 'REQ-001', 'Verify users can sign in again after logout.', 'medium'],
  ];

  for (const [key, title, requirementKey, description, priority] of testCases) {
    await prisma.testCase.upsert({
      where: {
        projectId_key: { projectId, key },
      },
      update: {
        title,
        requirementId: requirementIds[requirementKey],
        description,
        priority,
        type: 'functional',
      },
      create: {
        projectId,
        key,
        title,
        requirementId: requirementIds[requirementKey],
        description,
        priority,
        type: 'functional',
      },
    });
  }

  console.log('25 test cases ready.');

  // 4. Test execution runs
  const runDefinitions = [
    {
      name: 'Release 1.0 - Smoke Testing',
      environment: 'QA',
      passed: 18,
      failed: 2,
    },
    {
      name: 'Release 1.0 - Regression Testing',
      environment: 'QA',
      passed: 17,
      failed: 3,
    },
    {
      name: 'Release 1.1 - API Testing',
      environment: 'Staging',
      passed: 19,
      failed: 1,
    },
    {
      name: 'Release 1.1 - UI Testing',
      environment: 'Staging',
      passed: 16,
      failed: 3,
    },
    {
      name: 'Release 1.2 - Full Regression',
      environment: 'QA',
      passed: 18,
      failed: 1,
    },
  ];

  // Remove only these named demo runs so rerunning the seed
  // does not duplicate their test results.
  const runNames = runDefinitions.map((run) => run.name);

  await prisma.testRun.deleteMany({
    where: {
      projectId,
      name: { in: runNames },
    },
  });

  const testNames = testCases.map((test) => test[1]);

  const failureMessages = [
    {
      message: 'Expected validation message was not displayed.',
      category: 'application-defect',
    },
    {
      message: 'Element was not available within the expected time.',
      category: 'synchronization-issue',
    },
    {
      message: 'API returned an unexpected server error.',
      category: 'api-failure',
    },
    {
      message: 'Test data was unavailable for this execution.',
      category: 'test-data-issue',
    },
    {
      message: 'Element locator did not match the expected element.',
      category: 'locator-issue',
    },
  ];

  for (const [index, run] of runDefinitions.entries()) {
    const total = 20;
    const skipped = total - run.passed - run.failed;

    const createdRun = await prisma.testRun.create({
      data: {
        projectId,
        name: run.name,
        source: 'playwright',
        environment: run.environment,
        status: 'completed',
        total,
        passed: run.passed,
        failed: run.failed,
        skipped,
      },
    });

    const results = [];

    for (let i = 0; i < total; i++) {
      let status = 'passed';
      let errorMessage = '';
      let failureCategory = 'not-applicable';

      if (i >= run.passed && i < run.passed + run.failed) {
        status = 'failed';

        const failure = failureMessages[(i + index) % failureMessages.length];

        errorMessage = failure.message;
        failureCategory = failure.category;
      } else if (i >= run.passed + run.failed) {
        status = 'skipped';
      }

      results.push({
        testRunId: createdRun.id,
        testName: testNames[i],
        status,
        durationMs: 350 + (i * 85) + (index * 20),
        errorMessage,
        failureCategory,
      });
    }

    await prisma.testResult.createMany({
      data: results,
    });
  }

  console.log('5 execution runs and 100 test results created.');

  // 5. Defects
  const defects = [
    ['DEF-001', 'Login validation message missing', 'Login form does not display the expected validation message.', 'high', 'high', 'open'],
    ['DEF-002', 'Checkout page timeout', 'Checkout page occasionally takes too long to load.', 'high', 'high', 'open'],
    ['DEF-003', 'Product search incorrect results', 'Search results sometimes contain unrelated products.', 'medium', 'medium', 'in-progress'],
    ['DEF-004', 'Cart quantity not updated', 'Cart quantity does not refresh immediately.', 'medium', 'medium', 'open'],
    ['DEF-005', 'Payment decline message incorrect', 'Declined payment displays an unclear error message.', 'high', 'high', 'in-progress'],
    ['DEF-006', 'Profile email validation issue', 'Invalid email addresses are not consistently rejected.', 'medium', 'medium', 'open'],
    ['DEF-007', 'Order history loading delay', 'Order history takes longer than expected to load.', 'low', 'low', 'resolved'],
    ['DEF-008', 'Logout session handling issue', 'The application does not consistently redirect after logout.', 'high', 'high', 'open'],
  ];

  for (const [key, title, description, severity, priority, status] of defects) {
    await prisma.defect.upsert({
      where: {
        projectId_key: { projectId, key },
      },
      update: {
        title,
        description,
        severity,
        priority,
        status,
      },
      create: {
        projectId,
        key,
        title,
        description,
        severity,
        priority,
        status,
      },
    });
  }

  console.log('8 defects ready.');

  // 6. Releases
  const releaseDefinitions = [
    {
      name: 'Release 1.0',
      version: '1.0.0',
      status: 'completed',
      coverage: 85,
      regressionDone: true,
      score: 85,
      decision: 'approved',
      blockers: 'No unresolved critical blockers.',
    },
    {
      name: 'Release 1.1',
      version: '1.1.0',
      status: 'in-review',
      coverage: 75,
      regressionDone: true,
      score: 72,
      decision: 'conditional',
      blockers: 'High-priority defects require review.',
    },
    {
      name: 'Release 1.2',
      version: '1.2.0',
      status: 'planned',
      coverage: 45,
      regressionDone: false,
      score: 48,
      decision: 'blocked',
      blockers: 'Regression testing is incomplete.',
    },
  ];

  for (const releaseData of releaseDefinitions) {
    const {
      score,
      decision,
      blockers,
      ...releaseFields
    } = releaseData;

    const existingRelease = await prisma.release.findFirst({
      where: {
        projectId,
        version: releaseFields.version,
      },
    });

    const release = existingRelease
      ? await prisma.release.update({
          where: { id: existingRelease.id },
          data: releaseFields,
        })
      : await prisma.release.create({
          data: {
            projectId,
            ...releaseFields,
          },
        });

    const existingEvaluation = await prisma.releaseEvaluation.findFirst({
      where: { releaseId: release.id },
    });

    if (existingEvaluation) {
      await prisma.releaseEvaluation.update({
        where: { id: existingEvaluation.id },
        data: { score, decision, blockers },
      });
    } else {
      await prisma.releaseEvaluation.create({
        data: {
          releaseId: release.id,
          score,
          decision,
          blockers,
        },
      });
    }
  }

  console.log('3 releases and 3 release evaluations ready.');

  console.log('-----------------------------------');
  console.log('ReleaseRadar demo seeding completed!');
  console.log('Requirements: 10');
  console.log('Test cases: 25');
  console.log('Execution runs: 5');
  console.log('Test results: 100');
  console.log('Defects: 8');
  console.log('Releases: 3');
  console.log('Release evaluations: 3');
  console.log('-----------------------------------');
}

main()
  .catch((error) => {
    console.error('Seeding failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
