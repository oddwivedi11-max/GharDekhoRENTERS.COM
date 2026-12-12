const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const core = read("assets/gdr-main-core.js");
const html = read("index.html");
const map = read("assets/gdr-map-experience.js");
const migration = read("supabase/migrations/20261212143000_owner_edit_property_exact_location.sql");

test("Owner editor exposes editable address, PIN and exact coordinates with a shared map picker", () => {
  for (const id of [
    "editPropertyLocation",
    "editPropertyPincode",
    "editPropertyLatitude",
    "editPropertyLongitude",
    "editPropertySelectMapBtn",
    "editPropertyLocationStatus"
  ]) assert.ok(html.includes('id="' + id + '"'), id + " is present");
  assert.match(html, /Owner-entered address is saved exactly as written/);
});

test("Owner editor loads the saved map point and writes manual map selections into the edit form", () => {
  assert.match(core, /set\\("editPropertyLatitude",p\\.latitude\\?\\?""\\)/);
  assert.match(core, /set\\("editPropertyLongitude",p\\.longitude\\?\\?""\\)/);
  assert.match(core, /window\\.__gdrApplyOwnerPropertyLocation=function\\(point\\)/);
  assert.match(core, /context\\.confirmed=true/);
  assert.match(core, /p_address:location!==originalLocation\\.location\\?location:/);
  assert.match(core, /p_latitude:validExactPoint\\?latitude:null/);
  assert.match(core, /p_longitude:validExactPoint\\?longitude:null/);
});

test("Changing an address requires a confirmed map point or manually entered valid coordinates", () => {
  assert.match(core, /locationChanged&&\\(!validExactPoint\\|\\|!locationContext\\?\\.confirmed\\)/);
  assert.match(core, /latitude>=6&&latitude<=38\\.5&&longitude>=68&&longitude<=98\\.5/);
  assert.match(map, /editContext\\?\\(typed\\|\\|reverseAddress\\|\\|state\\.ownerSelection\\.label\\)/);
  assert.match(map, /window\\.__gdrApplyOwnerPropertyLocation\\(/);
});

test("Owner edit map picker is promoted above the editor and restored to its original form container", () => {
  assert.match(map, /ownerMapPickerOriginalParent/);
  assert.match(map, /document\\.body\\.appendChild\\(panel\\)/);
  assert.match(map, /panel\\.classList\\.remove\\("gdr-owner-map-picker--edit-modal"\\)/);
  assert.match(read("assets/gdr-map-experience.css"), /#gdrOwnerMapPicker\\.gdr-owner-map-picker--edit-modal\\{[\\s\\S]*?position:fixed/);
});

test("Renter Google Maps action opens directions to the saved exact coordinates first", () => {
  assert.match(core, /const hasExactPropertyPoint = Number\\.isFinite\\(propertyLatitude\\)[\\s\\S]*?propertyLongitude <= 98\\.5/);
  assert.match(core, /const mapDestination = hasExactPropertyPoint[\\s\\S]*?propertyLatitude \+ "," \+ propertyLongitude/);
  assert.match(core, /https:\\/\\/www\\.google\\.com\\/maps\\/dir\\/\\?api=1&destination=/);
  assert.match(core, /travelmode=driving/);
});

test("Database migration updates address, PIN and coordinates only for the authenticated owner", () => {
  assert.match(migration, /where p\\.id = p_property_id\\s+and p\\.owner_id = v_owner_id/);
  assert.match(migration, /where id = p_property_id\\s+and owner_id = v_owner_id/);
  assert.match(migration, /auth\\.uid\\(\\)/);
  assert.match(migration, /p_address text default null/);
  assert.match(migration, /p_pincode text default null/);
  assert.match(migration, /p_latitude double precision default null/);
  assert.match(migration, /p_longitude double precision default null/);
  assert.match(migration, /latitude = v_new_latitude/);
  assert.match(migration, /longitude = v_new_longitude/);
  assert.match(migration, /grant execute[\\s\\S]*to authenticated/);
  assert.match(migration, /revoke all[\\s\\S]*from public, anon/);
  assert.match(migration, /security definer\\s+set search_path = ''/);
});
