import { test, expect } from '@playwright/test'

test('backend health endpoint responds successfully', async ({ request }) => {
  const response = await request.get('http://127.0.0.1:8000/api/health')
  expect(response.ok()).toBeTruthy()
  expect(await response.json()).toMatchObject({ status: 'ok', service: 'ReleaseRadar API' })
})
