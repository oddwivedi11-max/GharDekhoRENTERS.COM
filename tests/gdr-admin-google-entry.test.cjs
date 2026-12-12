const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('Google-discoverable admin login remains reachable through stable URLs', () => {
  const redirects = read('_redirects');
  const sitemap = read('sitemap.xml');
  const robots = read('robots.txt');
  const login = read('admin/index.html');

  for (const route of [
    '/admin-login /admin/ 301',
    '/admin-login/ /admin/ 301',
    '/admin-login.html /admin/ 301',
    '/admin/login /admin/ 301',
    '/admin/login/ /admin/ 301',
    '/admin/index.html /admin/ 301'
  ]) assert.ok(redirects.split(/\\r?\\n/).includes(route), 'Missing redirect: ' + route);

  assert.match(robots, /^Allow: \/admin\/$/m, 'robots.txt must allow the public admin sign-in entry page');
  assert.match(sitemap, /<loc>https:\/\/ghardekhorenters\\.com\/admin\/<\/loc>/);
  assert.match(sitemap, /<url><loc>https:\/\/ghardekhorenters\\.com\/admin\/<\/loc><lastmod>2026-12-12<\/lastmod>/);
  assert.match(login, /<link rel="canonical" href="https:\/\/ghardekhorenters\\.com\/admin\/">/);
  assert.match(login, /<meta name="robots" content="index,follow/);
  assert.match(login, /<h2>Admin Login<\/h2>/);
  assert.match(login, /signInWithPassword/);
  assert.match(login, /window\.location\.replace\("\/admin\/control\.html\?auth=1&admin_session=1"\)/);
});
