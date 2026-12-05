import { test, expect, Page } from '@playwright/test';

/**
 * Defects & Releases UI tests (frontend/src/App.tsx)
 *
 * The app keeps the current page in React state (not in the URL), so after a
 * reload the tests navigate back through the sidebar.
 *
 * Data safety: beforeAll creates ONE uniquely named project through the API and
 * every defect/release is created inside it via the UI. afterAll deletes that
 * project; the database cascade removes its defects, releases and evaluations.
 * Seeded demo data is never touched.
 */

// One worker for this file so beforeAll creates exactly one project.
test.describe.configure({ mode: 'default' });

const API = process.env.API_BASE_URL ?? 'http://127.0.0.1:8000/api';

let projectId: number;
let projectName: string;

function stamp(): string {
  return `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
}

async function openPage(page: Page, navLabel: string, heading: string) {
  await page.goto('/');
  await page.getByRole('button', { name: navLabel }).click();
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
}

test.beforeAll(async ({ request }) => {
  projectName = `PW-UI project ${stamp()}`;
  const response = await request.post(`${API}/projects`, {
    data: { name: projectName, description: 'Temporary project created by defects-releases-ui.spec.ts' },
  });
  expect(response.status(), await response.text()).toBe(201);
  projectId = (await response.json()).id;
});

test.afterAll(async ({ request }) => {
  if (projectId) {
    // Cascade delete removes this project's defects, releases and release evaluations.
    await request.delete(`${API}/projects/${projectId}`);
  }
});

// ============================================================
// DEFECTS
// ============================================================

test.describe('Defects UI', () => {
  test('create a defect through the form and see it in the list', async ({ page }) => {
    const title = `PW-UI defect ${stamp()}`;
    await openPage(page, 'Defects & risks', 'Defects & risks');

    await page.getByRole('button', { name: 'Report defect' }).click();
    const form = page.locator('form.project-form');
    await expect(form.getByRole('heading', { name: 'Create Defect' })).toBeVisible();

    await form.getByLabel('Project').selectOption(String(projectId));
    await form.getByLabel('Title').fill(title);
    await form.getByLabel('Description').fill('Created by Playwright UI test');
    await form.getByLabel('Severity').selectOption('high');
    await form.getByLabel('Priority').selectOption('low');
    await form.getByRole('button', { name: 'Save' }).click();

    await expect(form).toBeHidden();
    await expect(page.getByText('Saved successfully')).toBeVisible();

    const row = page.getByRole('row').filter({ hasText: title });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(projectName);
    await expect(row).toContainText('high');
    await expect(row).toContainText('low');
    await expect(row).toContainText(/DEF-\d{4}/);
    await expect(row.getByRole('combobox')).toHaveValue('open');
  });

  test('change a defect status and the change persists after reload', async ({ page, request }) => {
    // Arrange: create the defect in our own project through the API
    const title = `PW-UI defect ${stamp()}`;
    const created = await request.post(`${API}/defects`, {
      data: { project_id: projectId, title, severity: 'medium', priority: 'medium' },
    });
    expect(created.status(), await created.text()).toBe(201);
    const defectId = (await created.json()).id;

    await openPage(page, 'Defects & risks', 'Defects & risks');
    const row = page.getByRole('row').filter({ hasText: title });
    await expect(row.getByRole('combobox')).toHaveValue('open');

    // Act: change status in the table; wait for the PATCH to be saved
    const patch = page.waitForResponse(
      (r) => r.url().endsWith(`/api/defects/${defectId}/status`) && r.request().method() === 'PATCH'
    );
    await row.getByRole('combobox').selectOption('resolved');
    expect((await patch).status()).toBe(200);

    // Assert: still 'resolved' after a full page reload
    await page.reload();
    await page.getByRole('button', { name: 'Defects & risks' }).click();
    await expect(
      page.getByRole('row').filter({ hasText: title }).getByRole('combobox')
    ).toHaveValue('resolved');
  });

  test('NEGATIVE: an empty title is blocked and no defect is created', async ({ page }) => {
    await openPage(page, 'Defects & risks', 'Defects & risks');

    let defectPosts = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/api/defects')) defectPosts++;
    });

    await page.getByRole('button', { name: 'Report defect' }).click();
    const form = page.locator('form.project-form');
    await form.getByLabel('Project').selectOption(String(projectId));
    await form.getByRole('button', { name: 'Save' }).click();

    // Browser 'required' validation keeps the form open
    await expect(form.getByRole('heading', { name: 'Create Defect' })).toBeVisible();
    expect(await form.getByLabel('Title').evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
    expect(defectPosts).toBe(0);
  });
});

// ============================================================
// RELEASES
// ============================================================

test.describe('Releases UI', () => {
  test('create a release, see it in the list, and evaluate it', async ({ page }) => {
    const name = `PW-UI release ${stamp()}`;
    const version = `0.0.${Date.now()}`;
    await openPage(page, 'Release readiness', 'Release readiness');

    await page.getByRole('button', { name: 'Create release' }).click();
    const form = page.locator('form.project-form');
    await expect(form.getByRole('heading', { name: 'Create Release' })).toBeVisible();

    await form.getByLabel('Project').selectOption(String(projectId));
    await form.getByLabel('Release name').fill(name);
    await form.getByLabel('Version').fill(version);
    await form.getByLabel('Coverage %').fill('80');
    await form.getByLabel('Mandatory regression completed').check();
    await form.getByRole('button', { name: 'Save' }).click();

    await expect(form).toBeHidden();
    await expect(page.getByText('Saved successfully')).toBeVisible();

    const row = page.getByRole('row').filter({ hasText: name });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(version);
    await expect(row).toContainText(projectName);
    await expect(row).toContainText('80%');
    await expect(row).toContainText('Complete');

    // Evaluate. Our fresh project has no test runs, so the result is deterministic:
    // score = 80 coverage * 0.3 + 20 (regression) + 10 (no critical defects) = 54, decision BLOCKED.
    await row.getByRole('button', { name: 'Evaluate' }).click();
    const result = page.locator('.modal-backdrop');
    await expect(result.getByRole('heading', { name: 'Release evaluation' })).toBeVisible();
    await expect(result.getByRole('heading', { level: 1 })).toHaveText('BLOCKED');
    await expect(result.getByText('Quality score: 54%')).toBeVisible();
    await expect(result.getByRole('listitem')).toHaveText(['No test execution evidence']);
    await expect(result.getByText('Decision support only')).toBeVisible();

    await result.getByRole('button', { name: 'Close' }).click();
    await expect(result).toBeHidden();
  });

  test('NEGATIVE: coverage above 100% is blocked and no release is created', async ({ page, request }) => {
    const version = `0.0.${Date.now()}`;
    await openPage(page, 'Release readiness', 'Release readiness');

    let releasePosts = 0;
    page.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/api/releases')) releasePosts++;
    });

    await page.getByRole('button', { name: 'Create release' }).click();
    const form = page.locator('form.project-form');
    await form.getByLabel('Project').selectOption(String(projectId));
    await form.getByLabel('Release name').fill(`PW-UI invalid release ${stamp()}`);
    await form.getByLabel('Version').fill(version);
    await form.getByLabel('Coverage %').fill('150');
    await form.getByRole('button', { name: 'Save' }).click();

    // Browser 'max=100' validation keeps the form open
    await expect(form.getByRole('heading', { name: 'Create Release' })).toBeVisible();
    expect(await form.getByLabel('Coverage %').evaluate((el: HTMLInputElement) => el.validity.rangeOverflow)).toBe(true);
    expect(releasePosts).toBe(0);

    const releases = await (await request.get(`${API}/releases`)).json();
    expect(releases.filter((r: { version: string }) => r.version === version)).toHaveLength(0);
  });
});
