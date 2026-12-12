const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const core = read("assets/gdr-main-core.js");
const html = read("index.html");
const map = read("assets/gdr-map-experience.js");
const css = read("assets/gdr-map-experience.css");
const migration = read("supabase/migrations/20261212143000_owner_edit_property_exact_location.sql");

test("Owner editor exposes editable address, PIN and exact coordinates with a shared map picker", () => {
  for (const id of ["editPropertyLocation", "editPropertyPincode", "editPropertyLatitude", "editPropertyLongitude", "editPropertySelectMapBtn", "editPropertyLocationStatus"]) {
    assert.ok(html.includes('id="' + id + '"'), id + " is present");
  }
  assert.ok(html.includes("Owner-entered address is saved exactly as written"));
});

test("Owner editor loads the saved point and writes selected map coordinates into the form", () => {
  assert.ok(core.includes('set("editPropertyLatitude",p.latitude??"")'));
  assert.ok(core.includes('set("editPropertyLongitude",p.longitude??"")'));
  assert.ok(core.includes("window.__gdrApplyOwnerPropertyLocation=function(point)"));
  assert.ok(core.includes("context.confirmed=true"));
  assert.ok(core.includes("p_address:location!==originalLocation.location?location:"));
  assert.ok(core.includes("p_latitude:validExactPoint?latitude:null"));
  assert.ok(core.includes("p_longitude:validExactPoint?longitude:null"));
});

test("Changing a location requires explicit map selection or valid manually entered coordinates", () => {
  assert.ok(core.includes("locationChanged&&(!validExactPoint||!locationContext?.confirmed)"));
  assert.ok(core.includes("latitude>=6&&latitude<=38.5&&longitude>=68&&longitude<=98.5"));
  assert.ok(map.includes("const address=editContext?(typed||reverseAddress||state.ownerSelection.label)"));
  assert.ok(map.includes("window.__gdrApplyOwnerPropertyLocation({address,lat:selected.lat,lng:selected.lng,pincode:enteredPin||reversePin})"));
});

test("Owner edit map picker appears above the editor and returns to its original container", () => {
  assert.ok(map.includes("ownerMapPickerOriginalParent"));
  assert.ok(map.includes("document.body.appendChild(panel)"));
  assert.ok(map.includes('panel.classList.remove("gdr-owner-map-picker--edit-modal")'));
  assert.ok(css.includes("#gdrOwnerMapPicker.gdr-owner-map-picker--edit-modal{"));
  assert.ok(css.includes("position:fixed!important"));
});

test("Renter Google Maps action opens directions to saved coordinates before using address text", () => {
  assert.ok(core.includes("const hasExactPropertyPoint = Number.isFinite(propertyLatitude)"));
  assert.ok(core.includes("const mapDestination = hasExactPropertyPoint"));
  assert.ok(core.includes("https://www.google.com/maps/dir/?api=1&destination="));
  assert.ok(core.includes("travelmode=driving"));
});

test("Database migration saves address, PIN and coordinates only for the authenticated owner", () => {
  for (const fragment of ["where p.id = p_property_id", "and p.owner_id = v_owner_id", "where id = p_property_id", "and owner_id = v_owner_id", "auth.uid()", "p_address text default null", "p_pincode text default null", "p_latitude double precision default null", "p_longitude double precision default null", "latitude = v_new_latitude", "longitude = v_new_longitude", "to authenticated", "from public, anon", "security definer", "set search_path = ''"]) {
    assert.ok(migration.includes(fragment), "migration includes: " + fragment);
  }
});
