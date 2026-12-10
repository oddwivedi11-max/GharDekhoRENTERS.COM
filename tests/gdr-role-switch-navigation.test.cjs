const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const html = fs.readFileSync("index.html", "utf8");
const core = fs.readFileSync(path.join(__dirname, "..", "assets", "gdr-main-core.js"), "utf8");
const appSource = html + "\n" + core;

test("dashboard does not expose an Owner/Renter switcher", () => {
  assert.doesNotMatch(appSource, /id="dashboardRoleSwitch"/);
  assert.doesNotMatch(appSource, /data-role-switch=/);
  assert.match(appSource, /function updateDashboardRoleSwitcher/);
});

test("the explicit List a Property role-enablement action reauthenticates instead of switching in-session", () => {
  assert.match(appSource, /renterBecomeOwnerBtn/);
  assert.match(appSource, /await switchAccountRole\("owner"\)/);
  const start = appSource.indexOf("async function switchAccountRole(role)");
  const end = appSource.indexOf("\nfunction updateDashboardRoleSwitcher()", start);
  const fn = html.slice(start, end);
  assert.match(fn, /await supabaseClient\.auth\.signOut\(\)/);
  assert.match(fn, /window\.location\.reload\(\)/);
  assert.doesNotMatch(fn, /setRoleSpecificUI\(target\)/);
});

test("owner Nearby navigation remains independent of portal selection", () => {
  assert.match(appSource, /renterExploreNearbyBtn/);
  assert.match(appSource, /loadRenterNearbyHomes/);
});
