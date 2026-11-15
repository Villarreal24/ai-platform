import { test, expect } from '@playwright/test';

test.describe('Platform Smoke & Navigation Suite', () => {
  test('redirects from root to dashboard and renders title', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/.*dashboard/);
    await expect(page).toHaveTitle(/NexusAI/i);
  });

  test('dashboard page renders key navigation elements', async ({ page }) => {
    await page.goto('/dashboard', { waitUntil: 'domcontentloaded' });
    const nav = page.locator('nav');
    await expect(nav).toBeVisible();
    await expect(page.getByText('NexusAI', { exact: false }).first()).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Services' })).toBeVisible();
  });
});
