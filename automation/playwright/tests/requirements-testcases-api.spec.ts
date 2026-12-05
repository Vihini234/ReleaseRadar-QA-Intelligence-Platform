import { test, expect, APIRequestContext } from '@playwright/test';

/**
 * Requirements & Test Cases API tests
 * Endpoints (backend/src/routes.ts):
 *   GET/POST        /api/requirements      PUT/DELETE /api/requirements/:id
 *   GET/POST        /api/test-cases        PUT/DELETE /api/test-cases/:id
 *
 * Responses are raw Prisma objects (camelCase: projectId, requirementId, createdAt).
 *
 * Data safety: beforeAll creates ONE uniquely named project; every requirement and
 * test case is created inside it. afterAll deletes that project, and the database
 * cascade removes its requirements and test cases. Seeded demo data is never touched.
 */

// Run this file's tests in order in a single worker so beforeAll creates exactly one project.
// ('default' mode, unlike 'serial', does not skip the remaining tests after a failure.)
test.describe.configure({ mode: 'default' });

const API = process.env.API_BASE_URL ?? 'http://127.0.0.1:8000/api';
const MISSING_ID = 999999999;

let projectId: number;

function uniqueKey(prefix: 'REQ' | 'TC'): string {
  return `${prefix}-PW-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

async function createProject(request: APIRequestContext, label: string): Promise<number> {
  const response = await request.post(`${API}/projects`, {
    data: {
      name: `PW-API ${label} ${Date.now()}-${Math.floor(Math.random() * 100000)}`,
      description: 'Temporary project created by requirements-testcases-api.spec.ts',
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()).id;
}

async function createRequirement(
  request: APIRequestContext,
  overrides: Record<string, unknown> = {}
) {
  const response = await request.post(`${API}/requirements`, {
    data: {
      project_id: projectId,
      key: uniqueKey('REQ'),
      title: 'Playwright requirement',
      description: 'Created by Playwright API test',
      priority: 'high',
      status: 'draft',
      ...overrides,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

async function createTestCase(
  request: APIRequestContext,
  overrides: Record<string, unknown> = {}
) {
  const response = await request.post(`${API}/test-cases`, {
    data: {
      project_id: projectId,
      key: uniqueKey('TC'),
      title: 'Playwright test case',
      description: 'Created by Playwright API test',
      type: 'api',
      priority: 'medium',
      ...overrides,
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return response.json();
}

async function listRequirements(request: APIRequestContext) {
  const response = await request.get(`${API}/requirements`);
  expect(response.status()).toBe(200);
  return (await response.json()) as Array<Record<string, any>>;
}

async function listTestCases(request: APIRequestContext) {
  const response = await request.get(`${API}/test-cases`);
  expect(response.status()).toBe(200);
  return (await response.json()) as Array<Record<string, any>>;
}

test.beforeAll(async ({ request }) => {
  projectId = await createProject(request, 'req-tc');
});

test.afterAll(async ({ request }) => {
  if (projectId) {
    // Cascade delete removes this project's requirements and test cases.
    await request.delete(`${API}/projects/${projectId}`);
  }
});

// ============================================================
// REQUIREMENTS
// ============================================================

test.describe('Requirements API - happy path', () => {
  test('POST /requirements creates a requirement and returns 201', async ({ request }) => {
    const key = uniqueKey('REQ');
    const requirement = await createRequirement(request, { key, title: 'Login must lock after 5 attempts' });

    expect(requirement).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        projectId,
        key,
        title: 'Login must lock after 5 attempts',
        description: 'Created by Playwright API test',
        priority: 'high',
        status: 'draft',
        createdAt: expect.any(String),
      })
    );
  });

  test('created requirement appears in GET /requirements', async ({ request }) => {
    const requirement = await createRequirement(request);

    const found = (await listRequirements(request)).find((r) => r.id === requirement.id);
    expect(found).toEqual(
      expect.objectContaining({
        id: requirement.id,
        projectId,
        key: requirement.key,
        _count: { testCases: 0 },
      })
    );
  });

  test('PUT /requirements/:id updates title and status and the change persists', async ({ request }) => {
    const requirement = await createRequirement(request);

    const update = await request.put(`${API}/requirements/${requirement.id}`, {
      data: {
        project_id: projectId,
        key: requirement.key,
        title: 'Updated requirement title',
        priority: 'high',
        status: 'approved',
      },
    });
    expect(update.status()).toBe(200);
    expect(await update.json()).toEqual(
      expect.objectContaining({ id: requirement.id, title: 'Updated requirement title', status: 'approved' })
    );

    // Re-read to prove the update was saved to the database
    const found = (await listRequirements(request)).find((r) => r.id === requirement.id);
    expect(found).toEqual(
      expect.objectContaining({ title: 'Updated requirement title', status: 'approved' })
    );
  });

  test('DELETE /requirements/:id returns 200 and the requirement is gone from the list', async ({ request }) => {
    const requirement = await createRequirement(request);

    const del = await request.delete(`${API}/requirements/${requirement.id}`);
    expect(del.status()).toBe(200);
    expect(await del.json()).toEqual(expect.objectContaining({ id: requirement.id }));

    const ids = (await listRequirements(request)).map((r) => r.id);
    expect(ids).not.toContain(requirement.id);
  });
});

test.describe('Requirements API - validation and negative cases', () => {
  const invalidPayloads: Array<{ title: string; data: () => Record<string, unknown> }> = [
    { title: 'missing key', data: () => ({ project_id: projectId, title: 'Valid title' }) },
    { title: 'key of 1 character', data: () => ({ project_id: projectId, key: 'R', title: 'Valid title' }) },
    { title: 'title of 2 characters', data: () => ({ project_id: projectId, key: uniqueKey('REQ'), title: 'Ab' }) },
    {
      title: 'invalid priority',
      data: () => ({ project_id: projectId, key: uniqueKey('REQ'), title: 'Valid title', priority: 'urgent' }),
    },
    {
      title: 'invalid status',
      data: () => ({ project_id: projectId, key: uniqueKey('REQ'), title: 'Valid title', status: 'done' }),
    },
    { title: 'project_id missing', data: () => ({ key: uniqueKey('REQ'), title: 'Valid title' }) },
  ];

  for (const { title, data } of invalidPayloads) {
    test(`POST /requirements rejects ${title} with 400`, async ({ request }) => {
      const response = await request.post(`${API}/requirements`, { data: data() });
      expect(response.status()).toBe(400);
      expect(await response.json()).toHaveProperty('detail');
    });
  }

  test('POST /requirements with a non-existent project_id returns 404', async ({ request }) => {
    const response = await request.post(`${API}/requirements`, {
      data: { project_id: MISSING_ID, key: uniqueKey('REQ'), title: 'Orphan requirement' },
    });
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ detail: 'Project not found' });
  });

  test('PUT /requirements/:id on a non-existent requirement returns 404', async ({ request }) => {
    const response = await request.put(`${API}/requirements/${MISSING_ID}`, {
      data: { project_id: projectId, key: uniqueKey('REQ'), title: 'Does not exist' },
    });
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ detail: 'Requirement not found' });
  });

  test('DELETE /requirements/:id on a non-existent requirement returns 404', async ({ request }) => {
    const response = await request.delete(`${API}/requirements/${MISSING_ID}`);
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ detail: 'Requirement not found' });
  });

  test('POST /requirements rejects a duplicate key in the same project and creates no second row', async ({ request }) => {
    const key = uniqueKey('REQ');
    await createRequirement(request, { key });

    const duplicate = await request.post(`${API}/requirements`, {
      data: { project_id: projectId, key, title: 'Duplicate key attempt' },
    });
    test.info().annotations.push({ type: 'duplicate-key status', description: String(duplicate.status()) });
    expect(duplicate.status()).not.toBe(201);

    const sameKey = (await listRequirements(request)).filter(
      (r) => r.projectId === projectId && r.key === key
    );
    expect(sameKey).toHaveLength(1);
  });
});

// ============================================================
// TEST CASES
// ============================================================

test.describe('Test Cases API - happy path', () => {
  test('POST /test-cases linked to a requirement returns 201 with matching requirementId', async ({ request }) => {
    const requirement = await createRequirement(request);
    const key = uniqueKey('TC');
    const testCase = await createTestCase(request, { key, requirement_id: requirement.id });

    expect(testCase).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        projectId,
        requirementId: requirement.id,
        key,
        title: 'Playwright test case',
        type: 'api',
        priority: 'medium',
        createdAt: expect.any(String),
      })
    );
  });

  test('GET /test-cases shows the linked requirement key', async ({ request }) => {
    const requirement = await createRequirement(request);
    const testCase = await createTestCase(request, { requirement_id: requirement.id });

    const found = (await listTestCases(request)).find((tc) => tc.id === testCase.id);
    expect(found).toEqual(
      expect.objectContaining({
        id: testCase.id,
        requirementId: requirement.id,
        requirement: { key: requirement.key, title: requirement.title },
      })
    );
  });

  test('POST /test-cases without requirement_id returns 201 with requirementId null', async ({ request }) => {
    const testCase = await createTestCase(request);
    expect(testCase.requirementId).toBeNull();
  });

  test('PUT /test-cases/:id updates the test case and the change persists', async ({ request }) => {
    const requirement = await createRequirement(request);
    const testCase = await createTestCase(request);

    const update = await request.put(`${API}/test-cases/${testCase.id}`, {
      data: {
        project_id: projectId,
        requirement_id: requirement.id,
        key: testCase.key,
        title: 'Updated test case title',
        type: 'regression',
        priority: 'high',
      },
    });
    expect(update.status()).toBe(200);
    expect(await update.json()).toEqual(
      expect.objectContaining({
        id: testCase.id,
        requirementId: requirement.id,
        title: 'Updated test case title',
        type: 'regression',
        priority: 'high',
      })
    );

    // Re-read to prove the update was saved to the database
    const found = (await listTestCases(request)).find((tc) => tc.id === testCase.id);
    expect(found).toEqual(
      expect.objectContaining({
        requirementId: requirement.id,
        title: 'Updated test case title',
        type: 'regression',
        priority: 'high',
      })
    );
  });

  test('DELETE /test-cases/:id returns 200 and the test case is gone from the list', async ({ request }) => {
    const testCase = await createTestCase(request);

    const del = await request.delete(`${API}/test-cases/${testCase.id}`);
    expect(del.status()).toBe(200);
    expect(await del.json()).toEqual(expect.objectContaining({ id: testCase.id }));

    const ids = (await listTestCases(request)).map((tc) => tc.id);
    expect(ids).not.toContain(testCase.id);
  });

  test('deleting a requirement keeps its test case and sets requirementId to null', async ({ request }) => {
    const requirement = await createRequirement(request);
    const testCase = await createTestCase(request, { requirement_id: requirement.id });

    const del = await request.delete(`${API}/requirements/${requirement.id}`);
    expect(del.status()).toBe(200);

    const found = (await listTestCases(request)).find((tc) => tc.id === testCase.id);
    expect(found).toBeDefined();
    expect(found!.requirementId).toBeNull();
    expect(found!.requirement).toBeNull();
  });
});

test.describe('Test Cases API - validation and negative cases', () => {
  const invalidPayloads: Array<{ title: string; data: () => Record<string, unknown> }> = [
    {
      title: 'invalid type',
      data: () => ({ project_id: projectId, key: uniqueKey('TC'), title: 'Valid title', type: 'performance' }),
    },
    {
      title: 'invalid priority',
      data: () => ({ project_id: projectId, key: uniqueKey('TC'), title: 'Valid title', priority: 'urgent' }),
    },
    { title: 'title too short', data: () => ({ project_id: projectId, key: uniqueKey('TC'), title: 'Ab' }) },
  ];

  for (const { title, data } of invalidPayloads) {
    test(`POST /test-cases rejects ${title} with 400`, async ({ request }) => {
      const response = await request.post(`${API}/test-cases`, { data: data() });
      expect(response.status()).toBe(400);
      expect(await response.json()).toHaveProperty('detail');
    });
  }

  test('POST /test-cases with a non-existent requirement_id returns 400', async ({ request }) => {
    const response = await request.post(`${API}/test-cases`, {
      data: { project_id: projectId, requirement_id: MISSING_ID, key: uniqueKey('TC'), title: 'Bad link' },
    });
    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ detail: 'Requirement not found in the selected project' });
  });

  test('POST /test-cases with a requirement from another project returns 400', async ({ request }) => {
    // A second temporary project, deleted in finally (cascade removes its requirement).
    const otherProjectId = await createProject(request, 'req-tc-other');
    try {
      const otherRequirement = await createRequirement(request, { project_id: otherProjectId });

      const response = await request.post(`${API}/test-cases`, {
        data: {
          project_id: projectId,
          requirement_id: otherRequirement.id,
          key: uniqueKey('TC'),
          title: 'Cross-project link',
        },
      });
      expect(response.status()).toBe(400);
      expect(await response.json()).toEqual({ detail: 'Requirement not found in the selected project' });
    } finally {
      await request.delete(`${API}/projects/${otherProjectId}`);
    }
  });
});

/**
 * Known defects found while writing these tests.
 * test.fail() marks them as EXPECTED to fail today. When the backend is fixed,
 * Playwright will report them as "unexpectedly passed" - then remove test.fail().
 */
test.describe('Requirements API - known defects', () => {
  test('DEFECT: duplicate requirement key in the same project should return 409, but returns 500', async ({ request }) => {
    test.fail(true, 'prisma.requirement.create() throws P2002 (unique constraint), which is not mapped to 409');
    const key = uniqueKey('REQ');
    await createRequirement(request, { key });

    const duplicate = await request.post(`${API}/requirements`, {
      data: { project_id: projectId, key, title: 'Duplicate key attempt' },
    });
    expect(duplicate.status()).toBe(409);
  });
});
