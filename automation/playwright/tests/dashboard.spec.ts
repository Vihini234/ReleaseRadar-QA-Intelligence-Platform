
import { test, expect } from '@playwright/test';

test('dashboard renders its main sections', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', { name: 'QA Command Centre' })
  ).toBeVisible();

  await expect(
    page.getByRole('heading', { name: 'Test quality trend' })
  ).toBeVisible();
});

test('projects navigation control is available', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('button', { name: 'Projects' })
  ).toBeVisible();
});
