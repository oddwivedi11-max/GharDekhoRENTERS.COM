const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('Admin login remains reachable but excluded from Google search results', () => {
  const redirects = read('_redirects');
  const sitemap = read('sitemap.xml');
  const robots = read('robots.txt');
  const login = read('admin/index.html');
  const homepage = read('index.html');
  const headers = read('_headers');

  for (const route of [
    '/admin /admin/ 301',
    '/admin-login /admin/ 301',
    '/admin-login/ /admin/ 301',
    '/admin-login.html /admin/ 301',
    '/admin/login /admin/ 301',
    '/admin/login/ /admin/ 301',
    '/admin/index.html /admin/ 301'
  ]) assert.ok(redirects.split('\n').includes(route), 'Missing redirect: ' + route);

  assert.ok(!redirects.split('\n').includes('/admin/ /admin/index.html 200'), 'The canonical /admin/ path must use native static index resolution, not an internal rewrite.');
  assert.ok(!redirects.split('\n').some(line => /^\/admin\/control\/?\s/.test(line)), 'Do not redirect /admin/control back to .html: Workers auto-trailing-slash already redirects .html to the clean path.');
  assert.ok(robots.includes('Allow: /admin/'), 'robots.txt must allow the admin sign-in entry page');
  assert.ok(!sitemap.includes('<loc>https://ghardekhorenters.com/admin/</loc>'), 'Admin sign-in must not be listed in the public sitemap.');
  assert.ok(sitemap.includes('<lastmod>2026-12-22</lastmod>'), 'Homepage sitemap date must reflect the SEO update.');
  assert.ok(!homepage.includes('href="/admin/"'), 'Public pages must not expose an Admin Login link.');
  assert.ok(!homepage.includes('id="adminNavLink"'), 'Public navigation must not expose an Admin entry.');
  assert.match(homepage, /<section id="loginSection"[^>]*data-nosnippet/);
  assert.match(homepage, /<section id="dashboardSection"[^>]*data-nosnippet/);
  assert.match(homepage, /<section id="passwordResetSection"[^>]*data-nosnippet/);
  assert.match(homepage, /<section id="propertyDetails"[^>]*data-nosnippet/);
  assert.ok(headers.includes('/admin/*') && headers.includes('Cache-Control: no-store'));
  assert.ok(headers.includes('/index.html') && headers.includes('/sitemap.xml'), 'homepage and sitemap cache rules must be explicit');
  assert.ok(headers.includes('/robots.txt') && headers.includes('no-store, max-age=0, must-revalidate'));
  assert.ok(headers.includes('X-Robots-Tag: noindex, nofollow, noarchive, nosnippet'), 'Admin URLs must send a strict noindex response header.');
  assert.ok(login.includes('<link rel="canonical" href="https://ghardekhorenters.com/admin/">'));
  assert.ok(login.includes('<meta name="robots" content="noindex,nofollow,noarchive,nosnippet">'));
  assert.ok(login.includes('<meta name="googlebot" content="noindex,nofollow,noarchive,nosnippet">'))
  assert.ok(!login.includes('application/ld+json'), 'Restricted sign-in page must not publish structured SEO data.');
  assert.ok(!login.includes('GharDekho Renters Admin Login | Official Admin Portal'));
  assert.ok(login.includes('storageKey:"sb-gktmaiwqvtusnegevdle-auth-token"'));
  assert.ok(login.includes('<title>Restricted Access | GharDekho Renters</title>'));
  assert.ok(login.includes('<h1>GharDekho Renters<br><em>Admin Login</em></h1>'));
  assert.ok(login.includes('<h2>Admin Login</h2>'));
  const control = read('admin/control.html');
  assert.ok(control.includes('<meta name="robots" content="noindex, nofollow, noarchive, nosnippet">'));
  assert.ok(control.includes('<meta name="googlebot" content="noindex, nofollow, noarchive, nosnippet">'));
  assert.ok(control.includes('<link rel="canonical" href="https://ghardekhorenters.com/admin/control">'));
  assert.ok(login.includes('signInWithPassword'));
  assert.ok(!login.includes('ensureSupabaseClient().catch(()=>{})'), 'Admin login must not preload a third-party SDK before first paint.');
  assert.ok(login.includes('window.location.replace("/admin/control?auth=1&admin_session=1")'));
});
