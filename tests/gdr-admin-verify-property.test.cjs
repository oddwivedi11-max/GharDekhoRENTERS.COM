const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("admin/control.html", "utf8");

function sourceBetween(startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  assert.notEqual(start, -1, "Missing source marker: " + startMarker);
  const end = html.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, "Missing end marker: " + endMarker);
  return html.slice(start, end);
}

test("Admin actions use one document-level capture delegate for dynamically rendered property rows", () => {
  const binding = sourceBetween("function bindAdminControls()", "async function refreshAdminData()");
  assert.match(binding, /gdrAdminActionDelegationV2/);
  assert.match(binding, /document\.addEventListener\("click", async function gdrAdminActionDelegationV2\(event\)/);
  assert.match(binding, /target\?\.closest\("#adminDashboard \[data-admin-action\], #adminOwnerDetailsModal \[data-admin-action\]"\)/);
  assert.match(binding, /event\.stopImmediatePropagation\(\)/);
  assert.match(binding, /action === "verify-property"/);
  assert.match(binding, /case "edit-property"/);
  assert.match(binding, /case "edit-owner"/);
  assert.match(binding, /case "verify-owner"/);
  assert.match(binding, /case "reject-owner"/);
  assert.match(binding, /case "revoke-owner"/);
  assert.match(binding, /case "release-occupancy"/);
  assert.match(binding, /case "delete-property"/);
  assert.doesNotMatch(html, /adminDashboard"\)\?\.addEventListener\("click",function\(e\)/);
});

test("Verify Property shows a loading state and displays database errors in the Admin dashboard", () => {
  assert.match(html, /button\.textContent = "Verifying\.\.\."/);
  const verify = sourceBetween("async function verifyAdminProperty(propertyId)", "async function deleteAdminProperty(id)");
  assert.match(verify, /supabaseClient\.rpc\("admin_set_property_verification"/);
  assert.match(verify, /p_status: "verified"/);
  assert.match(verify, /data\.success !== true/);
  assert.match(verify, /Property verified successfully/);
  assert.match(verify, /adminDataMessage/);
  assert.match(verify, /return true/);
  assert.match(verify, /return false/);
});
