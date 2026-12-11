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

test("explicit portal change persists role access and reuses the authenticated session", () => {
  const handler = functionSource("async function switchAccountRole(role)", "\nfunction updateDashboardRoleSwitcher()");
  assert.match(handler, /saveActiveAccountRole\(target\)/);
  assert.match(handler, /sessionStorage\.setItem\("gd_pending_login_role", target\)/);
  assert.match(handler, /activeRole\s*=\s*target/);
  assert.match(handler, /pendingLoginRole\s*=\s*target/);
  assert.match(handler, /await updateAuthUI\(\)/);
  assert.match(handler, /scrollToSection\("dashboardSection"\)/);
  assert.doesNotMatch(handler, /auth\.signOut/);
  assert.doesNotMatch(handler, /location\.reload/);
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
