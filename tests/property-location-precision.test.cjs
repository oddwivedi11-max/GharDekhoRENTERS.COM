const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const studio = fs.readFileSync(path.join(root, "assets/gdr-property-studio.js"), "utf8");
const map = fs.readFileSync(path.join(root, "assets/gdr-map-experience.js"), "utf8");

test("Property Studio PIN resolution verifies India Post and sequences requests", () => {
  assert.match(studio, /api\.postalpincode\.in\/pincode\//);
  assert.match(studio, /pinResolveSequence/);
  assert.match(studio, /const isCurrent=\(\)=>run===pinResolveSequence/);
});

test("PIN locality auto-places a usable pin while explaining postal-centre precision", () => {
  assert.match(studio, /state\.resolvedPincode=pin;setLocation\(label,lat,lng,pin,true\)/);
  assert.match(studio, /state\.locationConfirmed=valid/);
  assert.doesNotMatch(studio, /if\(!state\.locationConfirmed\)/);
});

test("address suggestions automatically set a matched map pin without forcing map confirmation", () => {
  assert.match(studio, /setLocation\(label,lat,lng,p\.postcode\|\|"",true\)/);
  assert.match(studio, /centerOwnerMapPicker\(lat,lng,label\)/);
  assert.match(studio, /addressSearchSequence/);
  assert.match(studio, /requestId===addressSearchSequence/);
});

test("PIN and map distance integrity checks remain in place without a manual confirmation gate", () => {
  assert.match(studio, /distance>25&&state\.pinCenterSource!==\"district-centre\"/);
  assert.doesNotMatch(studio, /if\(!state\.locationConfirmed\)/);
});

test("owner map search ignores stale PIN and Photon responses", () => {
  assert.match(map, /searchId!==state\.ownerLocationSearchId/);
  assert.match(map, /input\.value\.trim\(\)!==q/);
});

test("optional map save reverse-geocodes and warns on PIN mismatch", () => {
  assert.match(map, /async function confirmOwnerMapLocation/);
  assert.match(map, /photon\.komoot\.io\/reverse/);
  assert.match(map, /enteredPin&&reversePin&&enteredPin!==reversePin/);
  assert.match(map, /window\.__gdrSetPropertyLocation\(address,selected\.lat,selected\.lng\)/);
});
