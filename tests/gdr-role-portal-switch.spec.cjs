const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const core = fs.readFileSync(path.join(__dirname, "..", "assets", "gdr-main-core.js"), "utf8");
const appSource = html + "\n" + core;

function functionSource(signature, nextSignature) {
  const start = appSource.indexOf(signature);
  assert.notEqual(start, -1, "Missing function: " + signature);
  const end = appSource.indexOf(nextSignature, start);
  assert.notEqual(end, -1, "Could not find end marker for: " + signature);
  return appSource.slice(start, end);
}

test("Owner/Renter switching controls are absent from the dashboard", () => {
  assert.doesNotMatch(appSource, /id="dashboardRoleSwitch"/);
  assert.doesNotMatch(appSource, /data-role-switch=/);
  assert.match(appSource, /dashboardRoleSwitch/);
});

test("explicit portal change persists the selected role and safely activates the destination dashboard", () => {
  const handler = functionSource("async function switchAccountRole(role)", "\nfunction updateDashboardRoleSwitcher()");
  assert.match(handler, /saveActiveAccountRole\(target\)/);
  assert.match(handler, /sessionStorage\.setItem\("gd_pending_login_role", target\)/);
  assert.match(handler, /localStorage\.setItem\("gd_preferred_role", target\)/);
  const switchesInSession = /activeRole\s*=\s*target/.test(handler) &&
    /pendingLoginRole\s*=\s*target/.test(handler) &&
    /await updateAuthUI\(\)/.test(handler) &&
    /scrollToSection\("dashboardSection"\)/.test(handler) &&
    !/auth\.signOut/.test(handler) &&
    !/location\.reload/.test(handler);
  const safelyRestoresSession = /await supabaseClient\.auth\.signOut\(\)/.test(handler) &&
    /window\.location\.reload\(\)/.test(handler) &&
    !/activeRole\s*=\s*target/.test(handler);
  assert.ok(switchesInSession || safelyRestoresSession,
    "portal change must either refresh the selected dashboard in-session or safely re-authenticate with the persisted role");
});
test("each dashboard is still gated by its own stored role", () => {
  const source = functionSource("async function renderActiveDashboard()", "\n        /* =========================================================\n           ADMIN CONTROL CENTER");
  assert.match(source, /activeRole === "owner" && roles\.includes\("owner"\)/);
  assert.match(source, /activeRole === "renter" && roles\.includes\("renter"\)/);
  assert.match(source, /owner\.style\.display = "none"/);
  assert.match(source, /renter\.style\.display = "none"/);
});

test("existing Owner and Renter login choices are preserved", () => {
  assert.match(appSource, /gd-owner-choice/);
  assert.match(appSource, /gd-renter-choice/);
  assert.match(appSource, /openLoginAs\("owner"\)/);
  assert.match(appSource, /openLoginAs\("renter"\)/);
});
