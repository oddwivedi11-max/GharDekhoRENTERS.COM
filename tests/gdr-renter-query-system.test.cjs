const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const read = (path) => fs.readFileSync(path, "utf8");
const app = read("assets/gdr-renter-query-system-v2.js");
const css = read("assets/gdr-renter-query-system-v2.css");
const index = read("index.html");
const account = read("assets/gdr-renter-account.js");
const migration = read("supabase/migrations/20261222164555_gdr_renter_query_system.sql");
const deploy = read(".github/workflows/deploy-cloudflare.yml");

test("renter support is mounted inside My Home and removed from the main dashboard", () => {
  assert.match(app, /function mountRenterHomeQueryLauncher/);
  assert.match(app, /el\("gdrRenterHomeContent"\)/);
  assert.match(app, /gdrRenterHomeQueryLauncher/);
  assert.match(app, /gdrRenterHomeQueryView/);
  assert.match(app, /function openRenterDashboardQueries/);
  assert.match(app, /accountAction\.hidden = !allowed/);
  assert.doesNotMatch(app, /insertAdjacentElement\("afterend", launch\)/);
  assert.doesNotMatch(app, /REPORT AN ISSUE WITH YOUR RENTED PROPERTY/);
  assert.match(app, /function mountPropertyDetailsAction/);
  assert.match(index, /gdr-renter-query-system-v2\.js\?v=20261222-query-system2/);
  assert.match(index, /gdr-renter-query-system-v2\.css\?v=20261222-query-system2/);
});

test("renter property selection is restricted to active property occupancies", () => {
  assert.match(app, /from\("property_occupancies"\)/);
  assert.match(app, /\.eq\("renter_id", current\.id\)/);
  assert.match(app, /\.is\("released_at", null\)/);
  assert.match(app, /from\("properties"\)/);
  assert.match(app, /renter_create_property_query/);
  assert.match(migration, /po\.renter_id=v_user_id and po\.released_at is null/i);
  assert.match(migration, /An active GharDekho rental is required/i);
});

test("renter and owner query controls require a real active owner-renter link", () => {
  assert.match(app, /function refreshRenterLinkEligibility/);
  assert.match(app, /function refreshOwnerLinkEligibility/);
  assert.match(app, /\.not\("renter_id", "is", null\)/);
  assert.match(app, /\.eq\("owner_id", ownerId\)/);
  assert.match(app, /map\[r\.property_id\]\.owner_id === r\.owner_id/);
  assert.match(app, /state\.ownerHasLinkedRenters/);
  assert.match(migration, /p\.owner_id=po\.owner_id/i);
  assert.match(migration, /po\.renter_id=v_user_id and po\.released_at is null/i);
});

test("mobile camera, gallery, image count, type and upload limits are enforced", () => {
  assert.match(app, /capture="environment"/);
  assert.match(app, /multiple hidden/);
  assert.match(app, /state\.files\.length >= 5/);
  assert.match(app, /image\/jpeg/);
  assert.match(app, /image\/png/);
  assert.match(app, /image\/webp/);
  assert.match(app, /20 \* 1024 \* 1024/);
  assert.match(app, /8 \* 1024 \* 1024/);
  assert.match(app, /compressImage/);
  assert.match(app, /createSignedUrl/);
  assert.match(migration, /8388608/);
  assert.match(migration, /public = false|public=false/);
});

test("query submission generates a ticket, uploads optional photos, then notifies its owner", () => {
  const create = app.indexOf('rpc("renter_create_property_query"');
  const upload = app.indexOf('storage.from(BUCKET).upload');
  const finalize = app.indexOf('rpc("renter_finalize_property_query"');
  assert.ok(create >= 0 && upload > create && finalize > upload, "owner notification runs after the query and optional photo uploads");
  assert.match(app, /ticket_code/);
  assert.match(app, /Your query has been submitted successfully/);
  assert.match(app, /owner has been notified/);
  assert.match(migration, /GDRQ-/);
  assert.match(migration, /NEW RENTER QUERY!/);
  assert.match(migration, /gdr_user_notifications_unique_source/);
});

test("owner receives a realtime bell notification and a visible new-query popup", () => {
  assert.match(app, /gdrOwnerQueryBell/);
  assert.match(app, /data-gdr-owner-query-bell/);
  assert.match(app, /postgres_changes/);
  assert.match(app, /table: "gdr_user_notifications"/);
  assert.match(app, /filter: "recipient_id=eq\." \+ current\.id/);
  assert.match(app, /function showNewQueryPopup/);
  assert.match(app, /NEW RENTER QUERY!/);
  assert.match(app, /VIEW QUERY/);
  assert.match(app, /RESPOND NOW/);
  assert.match(app, /loadNotifications\(true\)/);
  assert.match(css, /gdr-owner-query-popup/);
  assert.match(css, /gdr-owner-query-bell/);
});

test("owner query entry is placed in the visible Owner Control Centre card grid", () => {
  assert.match(app, /function mountOwnerCommandEntry/);
  assert.match(app, /\.gdr-occ-grid/);
  assert.match(app, /gdrOwnerQueryCommandEntry/);
  assert.match(app, /data-gdr-owner-query-open/);
  assert.match(css, /#gdrOwnerQueryCommandEntry/);
});

test("owner can view, reply, update status and resolve; renter sees the same thread", () => {
  assert.match(app, /Renter Queries/);
  assert.match(app, /owner_update_property_query/);
  assert.match(app, /gdr_renter_query_messages/);
  assert.match(app, /function sendMessage/);
  assert.match(app, /function saveOwnerStatus/);
  assert.match(app, /acknowledged/);
  assert.match(app, /in_progress/);
  assert.match(app, /resolved/);
  assert.match(app, /closed/);
  assert.match(app, /function renderMyQueries/);
  assert.match(app, /Activity timeline/);
  assert.match(migration, /gdr_renter_query_status_changed/);
  assert.match(migration, /YOUR QUERY STATUS UPDATED/);
});

test("My Account has a dedicated My Queries view", () => {
  assert.match(account, /data-gdr-account-view="queries"/);
  assert.match(account, /view === "queries"/);
  assert.match(account, /gdrRenterAccountQueryMount/);
  assert.match(account, /GDRRenterQuerySystem\.renderMyQueries/);
});

test("all query, message, event and notification tables use participant / recipient RLS", () => {
  for (const table of [
    "gdr_renter_queries", "gdr_renter_query_attachments",
    "gdr_renter_query_messages", "gdr_renter_query_events", "gdr_user_notifications"
  ]) {
    assert.match(migration, new RegExp("alter table public\\." + table + " enable row level security", "i"));
  }
  assert.match(migration, /renter_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration, /o\.user_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration, /recipient_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration, /revoke all on public\.gdr_renter_queries from public, anon, authenticated/i);
  assert.match(migration, /grant select on public\.gdr_renter_queries to authenticated/i);
  assert.match(migration, /revoke all on function public\.renter_create_property_query\(uuid,text,text,text\) from public,anon/i);
  assert.match(migration, /grant execute on function public\.renter_create_property_query\(uuid,text,text,text\) to authenticated/i);
});

test("query images use a private bucket with participant-only object access", () => {
  assert.match(migration, /gdr-renter-query-attachments/);
  assert.match(migration, /public=false/);
  assert.match(migration, /storage\.foldername\(name\)/);
  assert.match(migration, /q\.id::text=\(storage\.foldername\(name\)\)\[2\]/);
  assert.match(migration, /q\.renter_id=\(select auth\.uid\(\)\)/i);
  assert.match(migration, /o\.user_id=\(select auth\.uid\(\)\)/i);
  assert.match(app, /createSignedUrl\(.*3600/s);
  assert.doesNotMatch(app, /getPublicUrl/);
});

test("notifications and UI include responsive mobile layout and are wired into Cloudflare", () => {
  assert.match(migration, /alter publication supabase_realtime add table public\.gdr_user_notifications/);
  assert.match(css, /@media\(max-width:700px\)/);
  assert.match(css, /@media\(max-width:380px\)/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(deploy, /gdr-renter-query-system-v2\.js/);
  assert.match(deploy, /gdr-renter-query-system-v2\.css/);
});
