const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const core = fs.readFileSync('assets/gdr-main-core.js', 'utf8');

function sourceBetween(startMarker, endMarker) {
  const start = html.indexOf(startMarker);
  assert.notEqual(start, -1, `Missing source marker: ${startMarker}`);
  const end = html.indexOf(endMarker, start);
  assert.notEqual(end, -1, `Missing end marker: ${endMarker}`);
  return html.slice(start, end);
}

test('saved-property writes go through the guarded toggle RPC and handle its response', () => {
  const source = sourceBetween('async function saveProperty(propertyId)', '/* =========================================================');
  assert.match(source, /rpc\(["']toggle_saved_property["']/);
  assert.match(source, /if\s*\(toggleError\)/);
  assert.match(source, /rawSaved/);
  assert.match(source, /isSavedNow/);
});

test('owner edits use the validated database RPC and surface re-verification state', () => {
  const source = sourceBetween('async function savePropertyEdit(e)', '\nasync function');
  assert.match(source, /rpc\(["']owner_update_property["']/);
  assert.match(source, /requires_reverification/);
  assert.doesNotMatch(source, /\.from\(["']properties["']\)\.update\(/);
});

test('renter can contact the actual owner directly on vacant listings without a visit request', () => {
  assert.match(core, /rpc\(\s*["']get_available_owner_contact_for_property["']/);
  assert.doesNotMatch(core, /approvedVisitError/);
  assert.doesNotMatch(core, /get_verified_owner_contact/);
  assert.match(core, /Call Owner/);
  assert.match(core, /WhatsApp Owner/);
  assert.match(core, /href="tel:/);
  assert.match(core, /https:\/\/wa\.me\//);
});

test('public property discovery uses the approved-inventory RPCs, not an unrestricted table read', () => {
  assert.match(html, /rpc\(["']get_public_properties["']/);
  assert.match(html, /rpc\(["']get_nearby_properties["']/);
  assert.doesNotMatch(html, /from\(["']properties["']\)\s*\.select\(["']\*["']\)/);
});

test('admin route isolation remains present in the public app', () => {
  assert.match(html, /id=["']gdr-admin-route-hard-isolation["']/);
  assert.match(html, /window\.__gdAdminHardRoute=true/);
});

test('saved property cards retain their own details and unsave click handlers', () => {
  assert.match(html, /class="saved-details-btn" data-id=/);
  assert.match(html, /class="saved-unsave-btn" data-id=/);
  assert.match(html, /container\.querySelectorAll\(["']\.saved-details-btn["']\)/);
  assert.match(html, /container\.querySelectorAll\(["']\.saved-unsave-btn["']\)/);
  assert.match(html, /btn\.addEventListener\(["']click["']/);
  assert.match(html, /await openPropertyDetails\(propertyId\)/);
  assert.match(html, /toggle_saved_property/);
  assert.doesNotMatch(html, /gdPropertyActionsBound/);
});

test('property details from Nearby and map results resolve through the public inventory RPC', () => {
  const source = sourceBetween('async function openPropertyDetails(propertyId)', '            currentProperty = property;');
  assert.match(source, /rpc\(["']get_public_properties["']\)/);
  assert.match(source, /String\(item\.id\) === propertyId/);
  assert.match(source, /Owner-only\/private rows are resolved from ownerPropertiesCache/);
  assert.doesNotMatch(source, /\.from\(["']properties["']\)/);
});


test('the retired visit-request workflow is absent from renter and owner screens', () => {
  assert.doesNotMatch(html, /<section[^>]+id=["']visitSection["']/);
  assert.doesNotMatch(html, /id=["']bookVisitBtn["']/);
  assert.doesNotMatch(html, /<[^>]*owner-visits-card[^>]*>|<[^>]*id=["']ownerVisitsContainer["'][^>]*>/);
  assert.doesNotMatch(core, /function openVisitForm/);
  assert.doesNotMatch(core, /async function bookVisit\(/);
  assert.doesNotMatch(core, /detailsVisitBtn/);
});
