const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const ui = fs.readFileSync(path.join(root, "assets", "gdr-my-info.js"), "utf8");
const migration = fs.readFileSync(path.join(root, "supabase", "migrations", "20261220180000_gdr_optional_private_identity_documents.sql"), "utf8");
const securityFix = fs.readFileSync(path.join(root, "supabase", "migrations", "20261220181500_gdr_lock_document_review_to_admin.sql"), "utf8");
const pathConsentFix = fs.readFileSync(path.join(root, "supabase", "migrations", "20261220182000_gdr_harden_document_paths_and_external_consent.sql"), "utf8");
const index = fs.readFileSync(path.join(root, "index.html"), "utf8");
const ownerRenter = fs.readFileSync(path.join(root, "assets", "gdr-owner-renter-page.js"), "utf8");

test("My Info entry points are integrated into both existing account dashboards", () => {
  assert.match(ui, /ownerEntry\(\)/);
  assert.match(ui, /renterEntry\(\)/);
  assert.match(ui, /button\.dataset\.gdrMyInfoOpen="owner"/);
  assert.match(ui, /data-gdr-my-info-open="renter"/);
  assert.match(index, /gdr-my-info\.js/);
});

test("all new document types remain optional and can be skipped", () => {
  for (const type of ["profile_photo", "masked_aadhaar", "police_verification", "supporting_document"]) {
    assert.ok(ui.includes(type));
  }
  assert.match(ui, /All uploads are optional/);
  assert.match(ui, /Not uploaded · You can leave this blank/);
  assert.match(ui, /Skip for now/);
  assert.doesNotMatch(ui, /getPublicUrl\(/);
});

test("identity files use a private bucket, file limits and expiring signed previews", () => {
  assert.match(migration, /'gdr-private-identity','gdr-private-identity',false,8388608/);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /gdr_private_documents_select_authorized/);
  assert.match(migration, /gdr_private_identity_read_owner_or_authorized/);
  assert.match(ui, /createSignedUrl\(path,90\)/);
  assert.match(ui, /upsert:false/);
  assert.match(ui, /8 MB or smaller/);
});

test("Renter document sharing requires explicit consent and an active linked tenancy", () => {
  assert.match(migration, /share_with_owner/);
  assert.match(migration, /po\.renter_id=.*released_at is null/i);
  assert.match(ui, /I voluntarily allow my current Owner/);
  assert.match(ui, /turn this off later/);
  assert.match(ui, /setShare\(input\)/);
  assert.match(ui, /renter_set_document_owner_sharing/);
});

test("external/manual renter documents require Owner-confirmed renter consent and an occupancy link", () => {
  assert.match(migration, /account_role='external_renter'/);
  assert.match(migration, /po\.renter_id is null and po\.released_at is null/i);
  assert.match(ui, /explicitly consented/);
  assert.match(ui, /subject_display_name/);
  assert.match(ownerRenter, /attachOwnerRenter\(row,page\)/);
});

test("Admin review is limited to existing Owners and Renters panels", () => {
  assert.match(ui, /#adminPanelOwners/);
  assert.match(ui, /#adminPanelRenters/);
  assert.match(ui, /from\("admin_users"\)/);
  assert.match(ui, /data-mi-admin-save/);
  assert.match(migration, /public\.is_ghardekho_admin\(\)/);
  assert.match(migration, /grant update \(review_status, reviewed_by, reviewed_at, review_note\)/i);
  assert.match(pathConsentFix, /split_part\(storage_path, '\/', 1\)/);
  assert.match(pathConsentFix, /gdr_private_documents_external_consent_required/);
  assert.match(pathConsentFix, /new.account_role = 'external_renter'/);

  assert.match(securityFix, /create policy gdr_private_documents_update_admin_only/i);
  assert.match(securityFix, /public\.is_ghardekho_admin\(\)/);
  assert.match(securityFix, /revoke update \(share_with_owner\)/i);
  assert.match(securityFix, /renter_set_document_owner_sharing/);
});
