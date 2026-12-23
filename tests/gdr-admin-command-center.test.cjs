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
    assert.match(html, /gdr-admin-command-center\.js\?v=[^"\s>]+/, file + ': command center script loaded with a cache-busting version');
    assert.match(html, /gdr-admin-command-center\.css\?v=[^"\s>]+/, file + ': command center styles loaded with a cache-busting version');
    assert.match(html, /(?:async )?function loginUser\(\)/, file + ': existing login handler remains');
  }
});


test('command center reuses the authenticated Supabase client created by the Admin control page', () => {
  const html = read('admin/control.html');
  const source = read('assets/gdr-admin-command-center.js');
  assert.ok(html.includes('const supabaseClient ='), 'the Admin control page creates the shared Supabase client');
  assert.ok(source.includes('typeof supabaseClient !== "undefined"'), 'the command center can resolve the existing global lexical binding');
  assert.ok(source.includes('window.__gdrSupabaseClient = supabaseClient'), 'the resolved client is cached for subsequent command center calls');
});

test('deployment cache-busts Admin Command Center bundles in the dedicated control route', () => {
  const workflow = read('.github/workflows/deploy-cloudflare.yml');
  assert.ok(workflow.includes('admin_control_path = Path("admin/control.html")'));
  assert.match(workflow, /20261223-admin-client-bridge1/);
});

test('command center keeps support RPCs but never injects dashboard-level report launchers', () => {
  const source = read('assets/gdr-admin-command-center.js');
  for (const rpc of [
    'admin_get_command_center_stats','admin_health_check','admin_global_search',
    'admin_list_support_tickets','admin_update_support_ticket','admin_get_support_ticket_events',
    'admin_get_audit_logs','admin_get_client_errors','create_support_ticket',
    'my_support_tickets','my_support_ticket_events','report_client_error'
  ]) assert.ok(source.includes(rpc), 'missing RPC integration: ' + rpc);
  const launcherStart = source.indexOf('function removeDashboardSupportLaunchers()');
  const launcherEnd = source.indexOf('function sanitizeError', launcherStart);
  assert.ok(launcherStart >= 0 && launcherEnd > launcherStart, 'dashboard launcher cleanup exists');
  const launcher = source.slice(launcherStart, launcherEnd);
  assert.match(launcher, /\["#ownerDashboard",\s*"#renterDashboard"\]/);
  assert.match(launcher, /querySelectorAll\(launcherSelector\)\.forEach\(launcher => launcher\.remove\(\)\)/);
  assert.doesNotMatch(launcher, /createElement\("button"\)|insertAdjacentElement|\.prepend\(/);
  assert.doesNotMatch(launcher, /Report a problem/);
  assert.match(source, /removeDashboardSupportLaunchers\(\);/);
  assert.match(source, /ownerDashboard/);
  assert.match(source, /renterDashboard/);
  assert.match(source, /createSignedUrl/);
  assert.match(source, /Support & Resolution Center/);
  assert.match(source, /Audit Trail/);
  assert.match(source, /System Health/);
});

test('admin command center includes a protected property location review queue', () => {
  const source = read('assets/gdr-admin-command-center.js');
  assert.match(source, /data-admin-tab="locations"/);
  assert.match(source, /adminPanelLocations/);
  assert.match(source, /admin_get_property_location_review/);
  assert.match(source, /row\.latitude !== null && row\.latitude !== undefined/);
  assert.match(source, /No property verification status has been changed/);
  const sql = read('supabase/migrations/20261211165000_admin_property_location_review_queue.sql');
  assert.match(sql, /public\.is_ghardekho_admin\(\)/i);
  assert.match(sql, /Missing GPS coordinates/);
  assert.match(sql, /Bhopal address \/ GPS mismatch/);
  assert.match(sql, /revoke all on function public\.admin_get_property_location_review/i);
  assert.match(sql, /grant execute on function public\.admin_get_property_location_review\(\) to authenticated/i);
});

test('admin location-review RPC is not executable by anonymous users', () => {
  const sql = read('supabase/migrations/20261213170529_lock_admin_location_review_rpc_to_authenticated.sql');
  assert.match(sql, /revoke all on function public\.admin_get_property_location_review\(\) from public/i);
  assert.match(sql, /revoke all on function public\.admin_get_property_location_review\(\) from anon/i);
  assert.match(sql, /grant execute on function public\.admin_get_property_location_review\(\) to authenticated/i);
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



test('admin command center provides a searchable IST login activity timeline', () => {
  const source = read('assets/gdr-admin-command-center.js');
  assert.match(source, /data-admin-tab="logins"/);
  assert.match(source, /adminPanelLogins/);
  assert.match(source, /admin_get_login_activity/);
  assert.match(source, /gdrCcLoginSearch/);
  assert.match(source, /gdrCcLoginRole/);
  assert.match(source, /loadLoginActivity\(true\)/);
  assert.match(source, /timeZone: "Asia\/Kolkata"/);
  assert.match(source, /Last known sign-in/);
  assert.match(source, /Full older sign-in history was not available/);

  const sql = read('supabase/migrations/20261222132629_admin_login_activity.sql');
  assert.match(sql, /create table if not exists private\.gdr_login_activity/i);
  assert.match(sql, /alter table private\.gdr_login_activity enable row level security/i);
  assert.match(sql, /after update of last_sign_in_at on auth\.users/i);
  assert.match(sql, /capture_type.*initial_snapshot/is);
  assert.match(sql, /public\.is_ghardekho_admin\(\)/i);
  assert.match(sql, /revoke all on table private\.gdr_login_activity from authenticated/i);
  assert.match(sql, /revoke all on function public\.admin_get_login_activity\(integer, integer, text, text\) from public/i);
  assert.match(sql, /revoke all on function public\.admin_get_login_activity\(integer, integer, text, text\) from anon/i);
  assert.match(sql, /grant execute on function public\.admin_get_login_activity\(integer, integer, text, text\) to authenticated/i);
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
  assert.match(html, /window\.location\.replace\("\/admin\/control\?auth=1&admin_session=1"\)/);
});

test('Workers static assets resolve the Admin folder index explicitly', () => {
  const config = read('wrangler.jsonc');
  const redirects = read('_redirects');
  const adminLogin = read('admin/index.html');
  assert.match(config, /"html_handling":\s*"auto-trailing-slash"/);
  assert.ok(redirects.split('\n').includes('/admin /admin/ 301'), 'the no-slash admin URL has a canonical destination');
  assert.ok(!redirects.split('\n').some(line => /^\/admin\/control\/?\s/.test(line)), 'legacy Admin control paths must not redirect back to .html and recreate the Workers redirect loop');
  assert.ok(adminLogin.includes('/admin/control?auth=1&admin_session=1'), 'the dedicated Admin login hands off to the canonical clean route');
});



test('Admin Owners tab opens a complete owner profile, property galleries and rental records securely', () => {
  const html = read('admin/control.html');
  assert.match(html, /data-admin-action="view-owner"/);
  assert.match(html, /id="adminOwnerDetailsModal"/);
  assert.match(html, /async function openAdminOwnerDetails\(ownerId\)/);
  assert.match(html, /admin_get_owner_detail/);
  assert.match(html, /property\.photo_urls/);
  assert.match(html, /property\.image_url/);
  assert.match(html, /createSignedUrl\(path, 300\)/);
  assert.match(html, /close-owner-details/);
  assert.match(html, /Visits & renter enquiries/);
  assert.match(html, /Current & previous renters/);
  assert.match(html, /Owner payment setup/);
  assert.match(html, /Rent payment history & proofs/);
  assert.match(html, /Owner rent collection ledger/);
  assert.match(html, /Additional charges & late fees/);

  const sql = read('supabase/migrations/20261219154500_admin_owner_details_view.sql');
  assert.match(sql, /create or replace function public\.admin_get_owner_detail/i);
  assert.match(sql, /public\.admin_users/i);
  assert.match(sql, /revoke all on function public\.admin_get_owner_detail\(uuid\) from public/i);
  assert.match(sql, /grant execute on function public\.admin_get_owner_detail\(uuid\) to authenticated/i);
  assert.match(sql, /owner_docs_admin_read/i);
  assert.match(sql, /public\.is_ghardekho_admin\(\)/i);

  const financialSql = read('supabase/migrations/20261219154501_admin_owner_financial_detail.sql');
  assert.match(financialSql, /'rent_payments'/i);
  assert.match(financialSql, /'ledger_entries'/i);
  assert.match(financialSql, /'charges'/i);
  assert.match(financialSql, /rent_payment_proofs_admin_read/i);
});
