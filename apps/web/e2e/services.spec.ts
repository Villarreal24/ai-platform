import { expect, test } from '@playwright/test';

test.describe('Service Catalog Route Smoke', () => {
  test('navigates to /dashboard/services and renders catalog or auth redirect', async ({
    page,
  }) => {
    await page.goto('/dashboard/services', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/(dashboard\/services|login)/);
    await expect(page).toHaveTitle(/NexusAI/i);
  });
});
