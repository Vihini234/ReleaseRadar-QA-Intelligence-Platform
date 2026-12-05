import { test, expect, APIRequestContext } from '@playwright/test';

/**
 * Projects API tests
 * Endpoints (backend/src/routes.ts):
 *   GET    /api/projects
 *   POST   /api/projects
 *   GET    /api/projects/:id
 *   PUT    /api/projects/:id
 *   DELETE /api/projects/:id
 *
 * Data safety: every test creates its own uniquely named project and
 * deletes only the projects it created. Seeded demo data is never touched.
 */

const API = process.env.API_BASE_URL ?? 'http://127.0.0.1:8000/api';

// IDs created in this worker, removed in afterAll if a test did not delete them.
const createdIds = new Set<number>();

function uniqueName(label: string): string {
  return `PW-API ${label} ${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

async function createProject(
  request: APIRequestContext,
  data: { name: string; description?: string }
) {
  const response = await request.post(`${API}/projects`, { data });
  expect(response.status(), await response.text()).toBe(201);
  const body = await response.json();
  createdIds.add(body.id);
  return body;
}

test.afterAll(async ({ request }) => {
  for (const id of createdIds) {
    await request.delete(`${API}/projects/${id}`);
  }
  createdIds.clear();
});

test.describe('Projects API - happy path', () => {
  test('GET /projects returns a list of projects with the expected shape', async ({ request }) => {
    const response = await request.get(`${API}/projects`);
    expect(response.status()).toBe(200);

    const projects = await response.json();
    expect(Array.isArray(projects)).toBeTruthy();

    if (projects.length > 0) {
      expect(projects[0]).toEqual(
        expect.objectContaining({
          id: expect.any(Number),
          name: expect.any(String),
          description: expect.any(String),
          created_at: expect.any(String),
          test_run_count: expect.any(Number),
        })
      );
    }
  });

  test('POST /projects creates a project and returns 201', async ({ request }) => {
    const name = uniqueName('create');
    const project = await createProject(request, {
      name,
      description: 'Created by Playwright API test',
    });

    expect(project).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        name,
        description: 'Created by Playwright API test',
        test_run_count: 0,
      })
    );
  });

  test('POST /projects without description defaults it to an empty string', async ({ request }) => {
    const project = await createProject(request, { name: uniqueName('no-desc') });
    expect(project.description).toBe('');
  });

  test('POST /projects trims whitespace around the name', async ({ request }) => {
    const name = uniqueName('trim');
    const project = await createProject(request, { name: `   ${name}   ` });
    expect(project.name).toBe(name);
  });

  test('created project persists and appears in GET /projects', async ({ request }) => {
    const project = await createProject(request, { name: uniqueName('persist-list') });

    const response = await request.get(`${API}/projects`);
    expect(response.status()).toBe(200);
    const ids = (await response.json()).map((p: { id: number }) => p.id);
    expect(ids).toContain(project.id);
  });

  test('GET /projects/:id returns the project with its test runs', async ({ request }) => {
    const name = uniqueName('get-by-id');
    const project = await createProject(request, { name, description: 'lookup' });

    const response = await request.get(`${API}/projects/${project.id}`);
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body).toEqual(
      expect.objectContaining({ id: project.id, name, description: 'lookup', test_runs: [] })
    );
  });

  test('PUT /projects/:id updates the project and the change persists', async ({ request }) => {
    const project = await createProject(request, { name: uniqueName('before-update') });
    const newName = uniqueName('after-update');

    const update = await request.put(`${API}/projects/${project.id}`, {
      data: { name: newName, description: 'Updated by Playwright' },
    });
    expect(update.status()).toBe(200);
    expect(await update.json()).toEqual(
      expect.objectContaining({ id: project.id, name: newName, description: 'Updated by Playwright' })
    );

    // Re-read to prove the update was saved to the database
    const reread = await request.get(`${API}/projects/${project.id}`);
    expect(reread.status()).toBe(200);
    expect(await reread.json()).toEqual(
      expect.objectContaining({ name: newName, description: 'Updated by Playwright' })
    );
  });

  test('DELETE /projects/:id removes the project and it is no longer retrievable', async ({ request }) => {
    const project = await createProject(request, { name: uniqueName('delete') });

    const del = await request.delete(`${API}/projects/${project.id}`);
    expect(del.status()).toBe(200);
    expect(await del.json()).toEqual(expect.objectContaining({ id: project.id }));
    createdIds.delete(project.id);

    const after = await request.get(`${API}/projects/${project.id}`);
    expect(after.status()).toBe(404);
    expect(await after.json()).toEqual({ detail: 'Project not found' });

    const list = await request.get(`${API}/projects`);
    const ids = (await list.json()).map((p: { id: number }) => p.id);
    expect(ids).not.toContain(project.id);
  });
});

test.describe('Projects API - validation and negative cases', () => {
  const invalidPayloads: Array<{ title: string; data: Record<string, unknown> }> = [
    { title: 'empty body', data: {} },
    { title: 'name missing', data: { description: 'no name' } },
    { title: 'name is 1 character', data: { name: 'A' } },
    { title: 'name is only spaces', data: { name: '      ' } },
    { title: 'name longer than 120 characters', data: { name: 'N'.repeat(121) } },
    { title: 'name is a number', data: { name: 12345 } },
    { title: 'description longer than 2000 characters', data: { name: 'Valid name', description: 'd'.repeat(2001) } },
  ];

  for (const { title, data } of invalidPayloads) {
    test(`POST /projects rejects ${title} with 400`, async ({ request }) => {
      const response = await request.post(`${API}/projects`, { data });
      expect(response.status()).toBe(400);
      expect(await response.json()).toHaveProperty('detail');
    });
  }

  test('POST /projects accepts boundary values (2 and 120 character names)', async ({ request }) => {
    const short = await createProject(request, { name: 'AB' });
    expect(short.name).toBe('AB');

    const longName = `PW${Date.now()}`.padEnd(120, 'x');
    const long = await createProject(request, { name: longName });
    expect(long.name).toHaveLength(120);
  });

  test('PUT /projects/:id rejects an invalid name with 400 and leaves data unchanged', async ({ request }) => {
    const name = uniqueName('invalid-update');
    const project = await createProject(request, { name });

    const update = await request.put(`${API}/projects/${project.id}`, { data: { name: 'X' } });
    expect(update.status()).toBe(400);

    const reread = await request.get(`${API}/projects/${project.id}`);
    expect((await reread.json()).name).toBe(name);
  });

  test('GET /projects/:id returns 404 for a project that does not exist', async ({ request }) => {
    const response = await request.get(`${API}/projects/999999999`);
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ detail: 'Project not found' });
  });
});

/**
 * Known defects found while writing these tests.
 * test.fail() marks them as EXPECTED to fail today. When the backend is fixed,
 * Playwright will report them as "unexpectedly passed" - then remove test.fail().
 */
test.describe('Projects API - known defects', () => {
  test('DEFECT: non-numeric id should return 400, but returns 500', async ({ request }) => {
    test.fail(true, 'idSchema.parse() throws a ZodError that the error handler turns into 500');
    const response = await request.get(`${API}/projects/abc`);
    expect(response.status()).toBe(400);
  });

  test('DEFECT: PUT on a missing project should return 404, but returns 500', async ({ request }) => {
    test.fail(true, 'prisma.project.update() throws P2025, which is not mapped to 404');
    const response = await request.put(`${API}/projects/999999999`, {
      data: { name: 'Does not exist' },
    });
    expect(response.status()).toBe(404);
  });

  test('DEFECT: DELETE on a missing project should return 404, but returns 500', async ({ request }) => {
    test.fail(true, 'prisma.project.delete() throws P2025, which is not mapped to 404');
    const response = await request.delete(`${API}/projects/999999999`);
    expect(response.status()).toBe(404);
  });
});
