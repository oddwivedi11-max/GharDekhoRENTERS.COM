const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const account = fs.readFileSync('assets/gdr-renter-account.js', 'utf8');
const css = fs.readFileSync('assets/gdr-renter-account.css', 'utf8');
const index = fs.readFileSync('index.html', 'utf8');
const workflow = fs.readFileSync('.github/workflows/deploy-cloudflare.yml', 'utf8');
const rentalSuite = fs.readFileSync('assets/gdr-rental-suite-v2.js', 'utf8');
const core = fs.readFileSync('assets/gdr-main-core.js', 'utf8');

test('mobile Account tab opens a dedicated renter-only account screen', () => {
  assert.match(account, /destination === "account" && renterUser\(\)/);
  assert.ok(account.includes("#gdMobileBottomNav [data-mobile-nav]"));
  assert.match(account, /function renterUser\(\)/);
  assert.match(account, /function openAccount\(\)/);
  assert.match(account, /root\.classList\.add\("gdr-account-open"\)/);
  assert.match(account, /data-gdr-account-exit/);
  assert.match(css, /#renterDashboard\.gdr-account-open > :not\(#gdRenterAccountPage\)/);
  assert.match(index, /gdr-renter-account\.css\?v=20261219-account-mobile1/);
  assert.match(index, /gdr-renter-account\.js\?v=20261219-account-mobile1/);
});

test('Account contact details use the existing secure renter profile editor', () => {
  assert.match(account, /openRenterProfileEditor/);
  assert.match(account, /data-gdr-account-edit/);
  assert.match(account, /data-gdr-account-security/);
  assert.match(core, /rpc\("update_my_renter_profile"/);
  assert.match(index, /id="renterProfileForm"/);
});

test('Account property, payments and saved homes reuse the current renter features', () => {
  assert.match(account, /get_my_current_rental_details/);
  assert.match(account, /from\("saved_properties"\)/);
  assert.match(account, /from\("rent_payment_records"\)/);
  assert.match(account, /gdrRenterHomePanel/);
  assert.match(account, /gdrRenterPaymentsPanel/);
  assert.match(account, /renterSavedPropertiesSection/);
  assert.match(rentalSuite, /get_my_current_rental_details/);
  assert.match(rentalSuite, /create_rent_payment_submission/);
});

test('Account sections restore their original dashboard position when navigating back', () => {
  assert.match(account, /function rememberAndMove/);
  assert.match(account, /function restoreMovedNodes/);
  assert.match(account, /function restoreDashboardPanels\(\)/);
  assert.match(account, /if \(saved\) saved\.hidden = false/);
  assert.match(account, /function returnToOverview/);
  assert.match(account, /function exitAccount/);
  assert.match(account, /event\.stopImmediatePropagation\(\)/);
});

test('account UI remains responsive on narrow phones and respects reduced motion', () => {
  assert.match(css, /@media \(max-width: 680px\)/);
  assert.match(css, /@media \(max-width: 370px\)/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /overflow-wrap: anywhere/);
});

test('Cloudflare deployment syntax-checks and runs the renter Account regression test', () => {
  assert.match(workflow, /node --check assets\/gdr-renter-account\.js/);
  assert.match(workflow, /node --test tests\/gdr-renter-account\.test\.cjs/);
});