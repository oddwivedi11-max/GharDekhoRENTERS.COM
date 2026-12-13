const { test, expect } = require('@playwright/test');

test.describe('Dedicated Admin Login entry route', () => {
  test('shows the login form even when both external Supabase CDNs are unavailable', async ({ page }) => {
    let authSdkRequests = 0;
    page.on('request', request => {
      const url = request.url();
      if (url.includes("cdn.jsdelivr.net/npm/@supabase") || url.includes("unpkg.com/@supabase")) authSdkRequests += 1;
    });
    await page.route('https://cdn.jsdelivr.net/**', route => route.abort());
    await page.route('https://unpkg.com/**', route => route.abort());

    await page.goto('/admin/', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('main.shell')).toBeVisible();
    expect(authSdkRequests).toBe(0);
    await expect(page.getByRole('heading', { name: 'Admin Login', exact: true })).toBeVisible();
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();

    await page.locator('#email').fill('dwivedijiod@gmail.com');
    await page.locator('#password').fill('synthetic-test-password');
    await page.locator('#btn').click();

    await expect.poll(() => authSdkRequests).toBeGreaterThan(0);

    await expect(page.locator('#msg')).toContainText(
      'Secure admin sign-in could not load. Check your connection and try again.',
      { timeout: 15000 }
    );
    await expect(page.locator('#btn')).toBeEnabled();
    await expect(page.locator('main.shell')).toBeVisible();
  });

  test('successful authorized sign-in persists the shared session and opens the protected Control Center route', async ({ page }) => {
    await page.route('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2', route => route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: `
        window.supabase = {
          createClient: function () {
            return {
              auth: {
                signInWithPassword: async function ({ email }) {
                  const user = { id: 'synthetic-admin-user', email: email };
                  const session = {
                    user: user,
                    access_token: 'synthetic-access-token',
                    refresh_token: 'synthetic-refresh-token',
                    token_type: 'bearer',
                    expires_in: 3600
                  };
                  localStorage.setItem('sb-gktmaiwqvtusnegevdle-auth-token', JSON.stringify(session));
                  return { data: { user: user, session: session }, error: null };
                }
              }
            };
          }
        };
      `
    }));

    await page.route(
      url => url.pathname === '/admin/control.html' && url.searchParams.get('auth') === '1',
      route => route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><html><body><main>synthetic-admin-control-center</main></body></html>'
      })
    );

    await page.goto('/admin/', { waitUntil: 'domcontentloaded' });
    await page.locator('#email').fill('dwivedijiod@gmail.com');
    await page.locator('#password').fill('synthetic-test-password');
    await page.locator('#btn').click();

    await expect(page.getByRole('button', { name: 'Opening Admin Control Center…' })).toBeVisible();
    await expect.poll(() => page.url()).toContain('/admin/control.html?auth=1&admin_session=1');
    await expect(page.getByText('synthetic-admin-control-center')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('gd_login_destination'))).toBe('admin');
    expect(await page.evaluate(() => sessionStorage.getItem('gd_active_role'))).toBe('admin');
  });

});