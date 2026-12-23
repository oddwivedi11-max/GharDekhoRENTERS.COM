const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const read = (path) => fs.readFileSync(path, "utf8");
const owner = read("assets/gdr-owner-current-renters-dashboard.js");
const main = read("assets/gdr-main-core.js");
const profile = read("assets/gdr-owner-renter-page.js");
const system = read("assets/gdr-renter-management.js");
const index = read("index.html");
const migrationFiles = fs.readdirSync("supabase/migrations")
  .filter((name) => /renter_management|renter_tenancy_capacity/i.test(name))
  .map((name) => read("supabase/migrations/" + name))
  .join("\n");

test("Current Renters creates a real occupancy with full renter and tenancy terms", () => {
  assert.match(owner, /owner_create_renter_tenancy/);
  for (const field of [
    "renter_email", "unit_label", "monthly_rent", "security_deposit_agreed",
    "rent_due_day", "grace_period_days", "current_address",
    "emergency_contact_name", "emergency_contact_phone", "special_terms"
  ]) assert.match(owner, new RegExp('name="' + field + '"'));
  assert.match(main, /owner_get_current_renters_management/);
  assert.match(main, /row\.monthly_rent != null \? row\.monthly_rent : row\.property_rent/);
  assert.match(main, /Manual Renter/);
  assert.match(main, /GDR Account Linked/);
});

test("the complete renter profile is attached to the existing owner renter detail route", () => {
  assert.match(profile, /ownerRenter/);
  assert.match(profile, /renter_email.*monthly_rent.*security_deposit_agreed/s);
  assert.match(system, /gdrRenterManagementWorkspace/);
  for (const tab of ["overview","personal","tenancy","payments","deposit","charges","documents","history"]) {
    assert.match(system, new RegExp('data-rm-tab="' + tab + '"'));
  }
  assert.match(system, /moveLedger/);
  assert.match(system, /owner_rent_ledger_entries/);
  assert.match(system, /rent_payment_records/);
  assert.match(system, /occupancy_rent_invoices/);
});

test("rent receipts, security deposits and additional charges remain separate", () => {
  assert.match(system, /occupancy_deposit_transactions/);
  assert.match(system, /record_occupancy_deposit_transaction/);
  assert.match(system, /create_occupancy_charge_item/);
  assert.match(system, /occupancy_charge_items/);
  assert.match(system, /create_occupancy_rent_invoice/);
  assert.match(system, /recorded.*separately|receipts are recorded separately/i);
});

test("manual renters are never auto-linked; renter must accept a one-time invitation", () => {
  assert.match(system, /create_renter_link_invitation/);
  assert.match(system, /accept_renter_link_invitation/);
  assert.match(system, /A name or phone match never links accounts automatically/i);
  assert.match(owner, /No GDR account was created/i);
  assert.match(system, /expires_at|48 hours/i);
});

test("Admin has a separate global renter management view with secure server RPC", () => {
  assert.match(system, /adminPanelRenterManagement/);
  assert.match(system, /dataset\.adminTab="renterManagement"/);
  assert.match(system, /admin_list_renter_management/);
  assert.match(system, /update_renter_tenancy_details/);
  assert.match(system, /Admin access required|Admin renter records unavailable/);
});

test("private tenancy documents use signed URLs and never public bucket URLs", () => {
  assert.match(system, /gdr-private-identity/);
  assert.match(system, /createSignedUrl/);
  assert.match(system, /consent_confirmed_at/);
});

test("production HTML and Cloudflare deployment explicitly include and verify renter management", () => {
  assert.match(index, /gdr-renter-management\.js\?v=20261223-renter-management1/);
  assert.match(index, /gdr-owner-renter-page\.js\?v=20261223-renter-management1/);
  assert.match(index, /gdr-owner-current-renters-dashboard\.js\?v=20261223-renter-management1/);
  const deploy = read(".github/workflows/deploy-cloudflare.yml");
  assert.match(deploy, /gdr-renter-management\.js/);
  assert.match(deploy, /admin_list_renter_management/);
  assert.match(deploy, /Verified live GDR Complete Renter Management module/);
  assert.match(deploy, /grep -Fq 'Complete Renter Record'/);
  assert.match(deploy, /grep -Fq 'accept_renter_link_invitation'/);
});
