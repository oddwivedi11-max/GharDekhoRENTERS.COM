const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

test('existing Admin Login and dashboard are preserved on both page entry files', () => {
  for (const file of ['index.html', 'admin/control.html']) {
    const html = read(file);
    assert.match(html, /id="adminDashboard"/, file + ': existing admin dashboard remains');
    assert.match(html, /function openAdminArea\(\)/, file + ': existing admin entry remains');
    assert.match(html, /SUPABASE_PUBLISHABLE_KEY/, file + ': current Supabase client wiring remains');
    const expectedCommandCenterVersion = file === 'index.html'
      ? '20261113-owner-report-launcher-remove1'
      : '20261110-commandcenter1';
    assert.match(html, new RegExp('gdr-admin-command-center\\.js\\?v=' + expectedCommandCenterVersion), file + ': command center script loaded');
    assert.match(html, /gdr-admin-command-center\.css\?v=20261110-commandcenter1/, file + ': command center styles loaded');
    assert.match(html, /(?:async )?function loginUser\(\)/, file + ': existing login handler remains');
  }
});

test('command center calls real admin-guarded RPCs and adds support entry points', () => {
  const source = read('assets/gdr-admin-command-center.js');
  for (const rpc of [
    'admin_get_command_center_stats','admin_health_check','admin_global_search',
    'admin_list_support_tickets','admin_update_support_ticket','admin_get_support_ticket_events',
    'admin_get_audit_logs','admin_get_client_errors','create_support_ticket',
    'my_support_tickets','my_support_ticket_events','report_client_error'
  ]) assert.ok(source.includes(rpc), 'missing RPC integration: ' + rpc);
  const launcherStart = source.indexOf('function addSupportLaunchers()');
  const launcherEnd = source.indexOf('function sanitizeError', launcherStart);
  assert.ok(launcherStart >= 0 && launcherEnd > launcherStart, 'support launcher function exists');
  const launcher = source.slice(launcherStart, launcherEnd);
  assert.match(launcher, /const ownerDashboard = \$\("#ownerDashboard"\)/);
  assert.match(launcher, /querySelectorAll\("\[data-gdr-user-support-launch\],\.gdr-cc-support-launch"\)/);
  assert.match(launcher, /const dash = \$\("#renterDashboard"\)/);
  assert.doesNotMatch(launcher, /\["ownerDashboard",\s*"renterDashboard"\]/);
  assert.match(launcher, /Report a problem/, 'renter support action remains available');
  assert.match(source, /ownerDashboard/);
  assert.match(source, /renterDashboard/);
  assert.match(source, /createSignedUrl/);
  assert.match(source, /Support & Resolution Center/);
  assert.match(source, /Audit Trail/);
  assert.match(source, /System Health/);
});

test('support and audit migration applies RLS and server-side admin guards', () => {
  const sql = read('supabase/migrations/20261110050503_admin_support_audit_command_center.sql');
  assert.match(sql, /alter table public\.support_tickets enable row level security/i);
  assert.match(sql, /public\.is_ghardekho_admin\(\)/i);
  assert.match(sql, /support-attachments/);
  assert.match(sql, /create trigger gdr_audit_properties/i);
  assert.match(sql, /create or replace function public\.admin_update_support_ticket/i);
  assert.match(sql, /create or replace function public\.admin_get_command_center_stats/i);
  assert.match(sql, /revoke all on function public\.admin_list_support_tickets/i);
});

test('global search correction scopes renter results by both role and query', () => {
  const sql = read('supabase/migrations/20261110050602_admin_global_search_scope_fix.sql');
  assert.match(sql, /where \(lower\(coalesce\(u\.role,''\)\) in \('tenant','renter'\) or coalesce\(u\.roles/i);
  assert.match(sql, /array_to_string\(u\.roles,' '\)\) ilike/i);
});


test('dedicated /admin/ login route renders without a render-blocking Supabase CDN script', () => {
  const html = read('admin/index.html');
  const head = html.slice(0, html.indexOf('</head>'));
  assert.match(html, /<h2>Admin Login<\/h2>/);
  assert.match(html, /id="form"/);
  assert.match(html, /function ensureSupabaseClient\(\)/);
  assert.match(html, /script\.async=true/);
  assert.match(html, /cdn\.jsdelivr\.net/);
  assert.match(html, /unpkg\.com/);
  assert.doesNotMatch(head, /<script[^>]+src=["']https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2/);
  assert.match(html, /Secure admin sign-in could not load/);
  assert.match(html, /window\.location\.replace\("\/admin\/control\.html\?auth=1&admin_session=1"\)/);
});

test('Workers static assets resolve the Admin folder index explicitly', () => {
  const config = read('wrangler.jsonc');
  const redirects = read('_redirects');
  assert.match(config, /"html_handling":\s*"auto-trailing-slash"/);
  assert.doesNotMatch(redirects, /^\/admin\/? +\S+ +(?:200|302|301)$/m);
});

