const { test, expect } = require('@playwright/test');

test.describe('Dedicated Admin Login entry route', () => {
  test('shows the login form even when both external Supabase CDNs are unavailable', async ({ page }) => {
    await page.route('https://cdn.jsdelivr.net/**', route => route.abort());
    await page.route('https://unpkg.com/**', route => route.abort());

    await page.goto('/admin/', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('main.shell')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Admin Login' })).toBeVisible();
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();

    await page.locator('#email').fill('dwivedijiod@gmail.com');
    await page.locator('#password').fill('synthetic-test-password');
    await page.locator('#btn').click();

    await expect(page.locator('#msg')).toContainText(
      'Secure admin sign-in could not load. Check your connection and try again.',
      { timeout: 15000 }
    );
    await expect(page.locator('#btn')).toBeEnabled();
    await expect(page.locator('main.shell')).toBeVisible();
  });
});
