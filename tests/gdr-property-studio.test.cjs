const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const html = read("index.html");
const studio = read("assets/gdr-property-studio.js");
const mapExperience = read("assets/gdr-map-experience.js");
const studioMarkup = read("assets/gdr-property-studio.txt");
const studioCss = read("assets/gdr-property-studio.css");
const migration = read("supabase/migrations/20261106195955_owner_property_studio.sql");
const identityMigration = read("supabase/migrations/20261116144249_require_property_identity_name.sql");
const patcher = read("scripts/patch-property-studio.py");

test("List Your Property is the first major owner dashboard action before statistics", () => {
  const hero = html.indexOf('id="gdrListPropertyHero"');
  const firstStat = html.indexOf('class="dashboard-stat-card owner-stat-card');
  assert.notEqual(hero, -1);
  assert.notEqual(firstStat, -1);
  assert.ok(hero < firstStat);
  assert.match(html, /id="gdrListPropertyStart"/);
  const heroEnd = html.indexOf("</section>", hero);
  const heroMarkup = html.slice(hero, heroEnd);
  assert.doesNotMatch(heroMarkup, /id="gdrListPropertySpeak"/);
  assert.doesNotMatch(studioMarkup,/gdr-studio-voice|gdrStudioVoice|gdrStudioLive|gdrStudioNext|Start speaking|voice assistant/i);
  assert.match(studioMarkup,/class="gdr-studio-form-navigation"/);
  assert.match(studioMarkup,/id="gdrStudioFormNext"/);
});

test("dashboard role switch is removed while role choice remains at login", () => {
  assert.doesNotMatch(html, /id="dashboardRoleSwitch"/);
  assert.doesNotMatch(html, /data-role-switch=/);
  assert.doesNotMatch(html, /ghardekho-final-role-switch-v11/);
  assert.match(html, /gd-owner-choice/);
  assert.match(html, /gd-renter-choice/);
  assert.match(html, /openLoginAs\("owner"\)/);
  assert.match(html, /openLoginAs\("renter"\)/);
});

test("cross-role access stays in the authenticated session and remains role-guarded", () => {
  const start = html.indexOf("async function switchAccountRole(role)");
  const end = html.indexOf("\nfunction updateDashboardRoleSwitcher()", start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const fn = html.slice(start, end);
  assert.match(fn, /await saveActiveAccountRole\(target\)/);
  assert.match(fn, /activeRole\s*=\s*target/);
  assert.match(fn, /pendingLoginRole\s*=\s*target/);
  assert.match(fn, /await updateAuthUI\(\)/);
  assert.doesNotMatch(fn, /auth\.signOut/);
  assert.doesNotMatch(fn, /location\.reload/);
  assert.match(html, /activeRole === "owner" && roles\.includes\("owner"\)/);
  assert.match(html, /activeRole === "renter" && roles\.includes\("renter"\)/);
});

test("Property Studio is a separate guided page with the required simple listing fields", () => {
  assert.match(html, /gdrPropertyStudioMount/);
  for (const token of [
    "gdrStudioStepTitle", "gdrStudioRent",
    "gdrStudioDeposit", "gdrStudioFurnishing", "gdrStudioLocation", "gdrStudioUseGps",
    "gdrStudioOpenMap", "gdrStudioPhotoFiles", "gdrStudioCameraFiles",
    "gdrStudioPublish"
  ]) assert.ok(studioMarkup.includes(token), token);
  for (const type of ["apartment", "room", "independent_house", "villa", "pg", "hostel", "other"]) {
    assert.ok(studioMarkup.includes('data-gdr-property-type="' + type + '"'), type);
  }
  for (const configuration of ["1 RK", "1 BHK", "2 BHK", "3 BHK", "4 BHK", "5+ BHK"]) {
    assert.ok(studioMarkup.includes('data-gdr-configuration="' + configuration + '"'), configuration);
  }
});

test("Room is a distinct supported property type without changing the existing listing workflow", () => {
  const roomMigration = read("supabase/migrations/20261107130000_add_room_property_type.sql");
  assert.match(roomMigration, /properties_property_type_check/);
  assert.match(roomMigration, /'room'/);
  assert.match(roomMigration, /owner_publish_property_studio/);
  assert.match(studio, /propertyType==="room"\?null/);
});

test("Property Studio starts each new listing blank and uses the secure publish RPC", () => {
  assert.ok(studio.includes("function resetNewListing(preserveDraft)"));
  assert.ok(studio.includes("function clearLegacyDraft()"));
  assert.ok(studio.includes("function restoreDraft()"));
  assert.ok(studio.includes("localStorage.setItem(draftKey(),JSON.stringify(payload))"));
  assert.ok(studio.includes("payload.ownerId!==state.user.id"));
  assert.ok(studio.includes("state.locationConfirmed=false"));
  assert.ok(studio.includes('storage.from("property-images").upload'));
  assert.ok(studio.includes("owner_publish_property_studio"));
  assert.ok(studio.includes("p_submission_id"));
  assert.ok(studio.includes("p_photo_urls"));
  assert.ok(studio.includes("p_furnishing:state.furnishing||null"));
  assert.doesNotMatch(studio,/SpeechRecognition|webkitSpeechRecognition|SpeechSynthesisUtterance|speechSynthesis|processVoiceTurn|state\\.voice|gdrStudioVoice|gdrStudioNext/);
  assert.ok(studio.includes("GDRMapExperience.openOwnerMapPicker"));
  assert.ok(studio.includes("overpass-api.de/api/interpreter"));
  assert.ok(studio.includes("distanceMeters(lat,lng,placeLat,placeLng)"));
  assert.ok(studio.includes("Please review and correct every field before continuing"));
});

test("Property Studio blocks a confirmed map pin that conflicts with its verified PIN locality", () => {
  assert.match(studio, /pinCenterSource:null/);
  assert.match(studio, /state\.pinCenterSource=coordinateSource/);
  assert.match(studio, /distance>25&&state\.pinCenterSource!==\"district-centre\"/);
  assert.match(studio, /This is too far to publish against the current PIN/);
  assert.match(studio, /outsidePinArea[\s\S]*?return false/);
  assert.doesNotMatch(studio, /Continue with these coordinates anyway/);
});

test("Property Studio drafts never persist address, PIN or precise coordinates",()=>{
  const saveStart=studio.indexOf("function saveDraft(){");
  const restoreStart=studio.indexOf("function restoreDraft(){",saveStart);
  const dismissStart=studio.indexOf("function dismissDraftRecovery(){",restoreStart);
  assert.ok(saveStart>=0&&restoreStart>saveStart&&dismissStart>restoreStart);
  const save=studio.slice(saveStart,restoreStart);
  const restore=studio.slice(restoreStart,dismissStart);
  assert.match(save,/version:3/);
  assert.doesNotMatch(save,/address:state\.address|pincode:state\.pincode|lat:state\.lat|lng:state\.lng/);
  assert.match(restore,/payload\.version!==3/);
  assert.match(restore,/clearLegacyDraft\(\);dismissDraftRecovery\(\);return false/);
  assert.match(restore,/state\.address="";state\.pincode="";state\.lat=null;state\.lng=null;state\.locationConfirmed=false/);
  assert.match(restore,/savedStep>=2\?2:savedStep/);
});
 
test("Studio layout is loaded from a separately deployed text fragment asset", () => {
  assert.match(studio, /gdr-property-studio\.txt\?v=\"\+VERSION/);
  assert.match(studio, /const VERSION="20261213-owner-phone-multi-listing1"/);
  assert.ok(read("assets/gdr-property-studio.txt").includes('<section class="gdr-studio-panel" data-gdr-studio-panel="4" hidden>'));
  assert.doesNotMatch(read("assets/gdr-property-studio.txt"), /^\s*data-gdr-studio-panel="4" hidden>/m);
  assert.match(read("assets/gdr-property-studio.txt"), /gdrStudioPhotoFiles/);
  assert.match(read("assets/gdr-property-studio.txt"), /gdrStudioFurnishing/);
  assert.match(studioMarkup, /For the highest accuracy, allow GPS while standing at the property. Manual map tapping and pin confirmation are optional./);
  assert.match(studioCss, /\.gdr-studio-location-guidance/);
});

test("PG and Hostel bed counts are normalized and invalid counts identify the exact field",()=>{
  const helperStart=studio.indexOf("function normalizeStayBedCounts(");
  const helperEnd=studio.indexOf("\nfunction validateStep",helperStart);
  assert.ok(helperStart>=0&&helperEnd>helperStart);
  const normalize=vm.runInNewContext(studio.slice(helperStart,helperEnd)+"\nnormalizeStayBedCounts");
  assert.equal(JSON.stringify(normalize("2","3")),JSON.stringify({valid:true,total:3,available:3,adjusted:true}));
  assert.equal(JSON.stringify(normalize("4","2")),JSON.stringify({valid:true,total:4,available:2,adjusted:false}));
  assert.equal(normalize("","2").field,"total");
  assert.equal(normalize("2","").field,"available");
  assert.equal(normalize("1001","1").field,"total");
  assert.equal(normalize("2","1001").field,"available");
  assert.match(studio,/Choose a room type before continuing/);
  assert.match(studio,/Choose who can stay before continuing/);
  assert.match(studio,/state\.totalBeds=String\(bedCounts\.total\)/);
  assert.match(studio,/if\(bedCounts\.adjusted\)/);
  assert.match(studioMarkup,/Available beds cannot exceed total beds; total beds will adjust automatically when needed\./);
});

test("renter preview shows actual nearby place names, categories and distances", () => {
  assert.match(studio, /state\.selectedNearbyPlaces\.slice\(0,5\)/);
  assert.match(studio, /escapeHtml\(place\.name/);
  assert.match(studio, /distanceLabel\(place\.distance_m\)/);
  assert.ok(studio.includes("showSuggestions(india,query);"));
});

test("Owner Nearby shows only the five nearest places within two kilometres and supports one-place confirmation", () => {
  assert.match(studio,/const radius=2000/);
  assert.match(studio,/sort\(\(a,b\)=>a\.distance_m-b\.distance_m\)\.slice\(0,5\)/);
  assert.match(studio,/Confirm nearby/);
  assert.match(studio,/Confirmed ✓/);
  assert.match(studio,/p_nearby_places:state\.selectedNearbyPlaces/);
  assert.match(studio,/No nearby places have been confirmed by the owner/);
});

test("address and GPS location results are pinned automatically without opening the map", () => {
  assert.match(studio,/setLocation\(label,lat,lng,p\.postcode\|\|\"\",true\)/);
  assert.match(studio,/setLocation\(found\.address,lat,lng,found\.pincode\|\|"",true,pos\.coords\.accuracy\)/);
  assert.match(studio,/Automatic map pin/);
});

test("Property Studio uses only free Photon, Leaflet and OpenStreetMap nearby discovery", () => {
  assert.match(studio, /photon\.komoot\.io/);
  assert.match(studio, /GDRMapExperience\.openOwnerMapPicker/);
  assert.doesNotMatch(mapExperience, /addAutomaticNearbyPlaces\(state\.ownerMap\)/);
  assert.doesNotMatch(mapExperience, /addAutomaticNearbyPlaces\(state\.renterMap\)/);
  assert.match(studio, /overpass-api\.de\/api\/interpreter/);
  assert.match(studio, /out center tags/);
  assert.match(studio, /gdr_osm_nearby_v2/);
  assert.match(studio, /86400000/);
  assert.match(studio, /nearbyController\.abort\(\)/);
  assert.match(studio, /const endpointController=new AbortController\(\)/);
  assert.match(studio, /setTimeout\(\(\)=>endpointController\.abort\(\),7000\)/);
  assert.match(studio, /controller\.signal\.addEventListener\("abort",abortWithParent,\{once:true\}\)/);
  assert.match(studio,/normalizePlaces\(cached\.places\)/);
  assert.match(studio, /distance_m:Math\.round\(distanceMeters/);
  assert.match(studioMarkup, /© OpenStreetMap contributors/);
  assert.match(read("assets/gdr-property-studio.txt"), /© OpenStreetMap contributors/);
  assert.match(studio, /distanceMeters\(lat,lng,placeLat,placeLng\)/);
  assert.doesNotMatch(studio, /google\.maps|PlacesService|GDR_GOOGLE_MAPS_API_KEY|gdr-google-maps-api-key/i);
  assert.match(studioMarkup, /gdrStudioNearbyStatus/);
});

test("production migration adds only listing metadata and an authenticated owner-scoped publish RPC", () => {
  for (const column of ["property_type", "configuration", "security_deposit", "pincode", "photo_urls", "nearby_places", "studio_submission_id"]) {
    assert.match(migration, new RegExp("add column if not exists " + column));
  }
  assert.match(migration, /auth\.uid\(\)/);
  assert.match(migration, /public\.owner_add_property/);
  assert.match(migration, /grant execute[\s\S]*to authenticated/i);
  assert.match(migration, /from public, anon/i);
  assert.doesNotMatch(migration, /drop table|truncate|delete from public\.properties/i);
});

test("local property placeholder and responsive Studio styles are present", () => {
  assert.match(html, /gdr-property-placeholder\.svg/);
  assert.match(html, /property\.property_type === "apartment"/);
  assert.match(studioCss, /@media\(max-width:760px\)/);
  assert.match(studioCss, /gdr-studio-photo-remove/);
  assert.match(studioCss, /gdr-property-nearby-public/);
  assert.match(studioCss, /gdr-moveout-notice/);
  assert.match(patcher, /gdrListPropertyHero/);
});

test("Owner profile editing is available from the Owner Dashboard and uses the existing secure save flow", () => {
  assert.match(html, /id="ownerEditProfileBtn">✏️ Edit Profile<\/button>/);
  assert.match(html, /id="ownerProfileEditor"/);
  assert.match(html, /id="ownerProfileForm"/);
  assert.match(html, /rpc\("update_my_owner_profile"/);
  assert.match(html, /addEventListener\("submit", saveOwnerProfile\)/);
  assert.match(html, /addEventListener\("click", openOwnerProfileEditor\)/);
  assert.match(read("assets/gdr-property-studio.css"), /#ownerDashboard \.owner-profile-card #ownerEditProfileBtn/);
});

test("Manual form Next and final Submit remain the only listing navigation",()=>{
  const markup=read("assets/gdr-property-studio.txt");
  assert.match(markup,/id="gdrStudioFormNext"/);
  assert.match(markup,/id="gdrStudioPublish"/);
  assert.doesNotMatch(markup,/gdrStudioNext|gdr-studio-voice|gdrStudioVoice|voice assistant/i);
  assert.match(studio,/gdrStudioFormNext/);
  assert.doesNotMatch(studio,/assistantNext|gdrStudioNext/);
  assert.match(studio,/owner_publish_property_studio/);
});

test("New listing fields are blanked and browser autocomplete is disabled",()=>{
  assert.ok(studio.includes('setAttribute("autocomplete","off")'));
  assert.ok(studio.includes('state.rent="";state.deposit=""'));
  assert.ok(studio.includes('state.address="";state.pincode=""'));
  assert.ok(read("assets/gdr-property-studio.txt").includes('id="gdrStudioRent" type="number" autocomplete="off"'));
  assert.ok(read("assets/gdr-property-studio.txt").includes('id="gdrStudioPincode" type="text" autocomplete="off"'));
  for (const id of ["gdrStudioRent","gdrStudioDeposit","gdrStudioLocation","gdrStudioPincode"]) {
    const input = read("assets/gdr-property-studio.txt").match(new RegExp('id="'+id+'"[^>]*'));
    assert.ok(input, id + " input exists");
    assert.equal((input[0].match(/autocomplete="off"/g)||[]).length, 1, id + " has one autocomplete policy");
  }
});
test("Returning from a successful listing refreshes Owner Dashboard without reload or sign-out",()=>{
  assert.ok(studio.includes("async function returnToOwnerDashboard(scrollToProperties)"));
  assert.ok(studio.includes("window.renderActiveDashboard()"));
  assert.ok(studio.includes("returnToOwnerDashboard(true)"));
  assert.ok(studio.includes("returnToOwnerDashboard(false)"));
  assert.ok(!studio.includes("window.location.reload()"));
  assert.ok(!studio.includes("auth.signOut"));
});

test("owner photo gallery offers Exterior, Interior and Other categories",()=>{
 for(const category of ["exterior","interior"])assert.ok(studioMarkup.includes('data-gdr-studio-photo-upload="'+category+'"'),category);
 assert.match(studioMarkup,/Both categories are optional/);
 assert.match(studioMarkup,/No category has a minimum requirement/);
 assert.ok(studio.includes('file.gdrCategory=["exterior","interior","other"].includes(state.photoCategory)?state.photoCategory:"exterior"'));
 assert.ok(studio.includes('state.user.id+"/"+category+"/"+uuid()'));
});
test("owner photo uploads use bounded parallel batches and preserve cover-first ordering",()=>{
 assert.ok(studio.includes("for(let start=0;start<pending.length;start+=3)"));
 assert.ok(studio.includes("await Promise.allSettled(batch.map"));
 assert.ok(studio.includes("const combined=existing.concat(newUploads)"));
 assert.ok(studio.includes("state.uploadedPaths=ordered.map(photo=>photo.path)"));
 assert.ok(studio.includes('c.storage.from("property-images").remove(newPaths)'));
 assert.ok(studio.includes("current+incoming.length>8"));
});

test("Owner Property Studio assets are loaded once and deployment patcher keeps the same cache versions",()=>{
 assert.equal(html.split("gdr-property-studio.js").length-1,1);
 assert.ok(html.includes("gdr-property-studio.css") || patcher.includes("css_ref_v6"));
 assert.match(patcher,/if css_ref_v6 not in source:/);
 assert.match(patcher,/Normalized Property Studio controller include to exactly one script tag/);
 assert.match(patcher,/gdr-property-studio\.js\?v=20261211-hostel-beds-auto-normalize1/);
 assert.match(patcher,/gdr-property-studio\.css\?v=20261211-owner-stepper-tabs1/);
 assert.match(patcher,/20261109-start-listing-resetfix2/);
 assert.match(patcher,/20261109-start-listing-clickfix1/);
 assert.match(patcher,/20261109-gallery-batch1/);
 assert.match(patcher,/20261109-gallery-categories1/);
});

test("Start Listing opens only from a visible Owner Dashboard and verifies the authenticated owner", () => {
  assert.match(studio, /const dashboardVisible=!!dash&&!dash\.hidden&&!!dashStyle&&dashStyle\.display!=="none"&&dashStyle\.visibility!=="hidden"&&!!dashRect&&dashRect\.width>0&&dashRect\.height>0/);
  assert.doesNotMatch(studio, /getAttribute\("aria-hidden"\)!=="true"/);
  assert.match(studio, /function showLauncherFeedback\(text,tone\)/);
  assert.match(studio, /state\.opening=false/);
  assert.match(studio, /const account=await getOwner\(\);state\.user=account\.user;state\.owner=account\.owner/);
  assert.match(studio, /__gdrListPropertyLauncherBound/);
  assert.match(studio, /window\.addEventListener\("click",function\(event\)\{/);
  assert.match(studio, /closest\(selector\)/);
  assert.match(studio, /stopImmediatePropagation\(\)/);
  assert.match(studio, /Opening Property Studio…/);
  assert.match(studio, /setAttribute\("aria-busy","true"\)/);
  assert.match(studio, /if\(state\.publishing\|\|state\.opening\)return false/);
  assert.doesNotMatch(studio, /(?<!\$)\$\([^)]*\)\.forEach/);
  assert.match(studio, /\$\$\("\[data-gdr-photo-category\]"\)\.forEach/);
  assert.match(html, /id="gdrListPropertyStart"/);
});

test("Recovered draft is owner-scoped and restored coordinates require a new exact pin",()=>{
  assert.match(studio,/payload\.ownerId!==state\.user\.id/);
  assert.match(studio,/Date\.now\(\)-savedAt>14\*86400000/);
  assert.match(studio,/state\.locationConfirmed=false/);
  assert.match(studio,/photo\.path\.startsWith\(state\.user\.id\+"\/"\)/);
  assert.match(studio,/photo\.url\.startsWith\(publicPrefix\)/);
  assert.match(studio,/gdrStudioDraftRecovery/);
  assert.match(studio,/dismissDraftRecovery/);
  assert.match(studio,/resetNewListing\(true\)/);
});
test("Interior and Exterior photo groups are optional and share the eight-photo cap",()=>{
  assert.match(studioMarkup,/Exterior Photos/);
  assert.match(studioMarkup,/Interior Photos/);
  assert.match(studioMarkup,/data-gdr-studio-photo-upload="exterior"/);
  assert.match(studioMarkup,/data-gdr-studio-photo-upload="interior"/);
  assert.match(studio,/function photoEntries\(\)/);
  assert.match(studio,/function movePhotoWithinCategory\(/);
  assert.match(studio,/Choose up to 8 photos across both categories/);
  assert.match(studio,/file\.gdrCategory/);
});
test("Adding new images preserves previously uploaded property photos",()=>{
  assert.match(studio,/const existing=state\.uploadedPhotos\.slice\(\)/);
  assert.match(studio,/const combined=existing\.concat\(newUploads\)/);
  assert.match(studio,/state\.uploadedPhotos=existing;state\.uploadedPaths=existing\.map\(photo=>photo\.path\)/);
});

test("Owner Analytics uses scoped property, tenancy and payment tables without visit requests",()=>{
  const ownerWorkspace=read("assets/gdr-owner-command-center-hotfix.js");
  assert.ok(ownerWorkspace.includes('async function fetchOwnerInsights(force)'));
  assert.equal(ownerWorkspace.split('.eq("owner_id",insightOwnerId)').length-1,5);
  assert.ok(ownerWorkspace.includes('from("properties")'));
  assert.ok(ownerWorkspace.includes('from("property_occupancies")'));
  assert.ok(!ownerWorkspace.includes('from("visit_requests")'));
  assert.ok(ownerWorkspace.includes('from("rent_payment_records")'));
  assert.ok(ownerWorkspace.includes('from("owner_payment_settings")'));
  assert.ok(ownerWorkspace.includes('from("occupancy_charges")'));
  assert.ok(!ownerWorkspace.includes('.select("id,occupancy_id,property_id,billing_period,total_amount,renter_name'));
  assert.ok(ownerWorkspace.includes('const renterForPayment=payment=>data.occupancies.find'));
  assert.ok(ownerWorkspace.includes('data.notifications=buildOwnerNotifications(data)'));
  assert.ok(ownerWorkspace.includes('function notificationsMarkup(data)'));
  assert.ok(ownerWorkspace.includes('data-insight-read'));
  assert.ok(ownerWorkspace.includes('data-insight-dismiss'));
  assert.ok(ownerWorkspace.includes('gdr_owner_notice_state_v1:'));
});

test("Remote Property Studio address search ranks locality matches and keeps the address editable above the map",()=>{
  assert.match(studio,/function normalizeAddressSearch\(value\)/);
  assert.match(studio,/function showSuggestions\(items,query\)/);
  assert.match(studio,/tokenHits\*8/);
  assert.match(studio,/centerOwnerMapPicker\(lat,lng,label\)/);
  assert.match(studio,/state\.address=e\.target\.value/);
  for (const source of [studioMarkup,read("assets/gdr-property-studio.html")]) {
    assert.match(source,/e\.g\. Devi Road, Prayagraj or a landmark/);
    assert.match(source,/aria-autocomplete="list"/);
    assert.match(source,/aria-controls="gdrStudioLocationSuggestions"/);
    assert.match(source,/You can change this address even after the map opens/);
  }
});


test("Property Studio requires a named identity and uses existing home, PG and hostel listing types",()=>{
  for(const category of ["home","pg","hostel"])assert.ok(studioMarkup.includes('data-gdr-property-category="'+category+'"'),category);
  for(const type of ["apartment","room","independent_house","villa","other","pg","hostel"])assert.ok(studioMarkup.includes('data-gdr-property-type="'+type+'"'),type);
  assert.match(studioMarkup,/id="gdrStudioPropertyName"[^>]*minlength="3" maxlength="50" required/);
  assert.match(studioMarkup,/id="gdrStudioNameCount"/);
  assert.match(studioMarkup,/id="gdrStudioIdentityPreview"/);
  assert.match(studioMarkup,/Every great place deserves a name/);
  assert.match(studio,/Urban Nest PG/);
  assert.match(studio,/function normalizePropertyName\(/);
  assert.match(studio,/function renderPropertyIdentityPreview\(/);
  assert.match(studio,/state\.propertyName\.length<3\|\|state\.propertyName\.length>50/);
  assert.match(studio,/p_name:normalizePropertyName\(state\.propertyName\)/);
  assert.match(studio,/p_title:normalizePropertyName\(state\.propertyName\)/);
  assert.match(studio,/propertyType==="pg"\?"pg":propertyType==="hostel"\?"hostel":"home"/);
  assert.match(studio,/fields:fields/);
  assert.match(identityMigration,/v_property_name/);
  assert.match(identityMigration,/char_length\(v_property_name\) < 3/);
  assert.match(identityMigration,/grant execute[\s\S]*to authenticated/i);
  assert.match(identityMigration,/from public, anon/i);
  assert.doesNotMatch(identityMigration,/alter table|drop policy|create policy|delete from public\.properties/i);
});

test("The live identity preview refreshes from category, location, price, room details and photos",()=>{
  assert.match(studio,/renderPropertyIdentityPreview\(\)/);
  assert.match(studio,/photoEntries\(\)/);
  assert.match(studio,/gdrStudioPropertyName/);
  assert.match(studioCss,/gdr-studio-identity-card/);
  assert.match(studioCss,/gdr-studio-category-grid/);
  assert.match(studioCss,/@media\(max-width:760px\)/);
  assert.match(studio,/Your Property Is Ready to Meet Its Next Resident/);
});

test("Location can advance to Photos before exact pin confirmation, but publishing keeps strict location checks", () => {
  const validationStart = studio.indexOf("function validateStep(step,options){");
  const navigationStart = studio.indexOf("function goToStep(", validationStart);
  const publishStart = studio.indexOf("async function publish()", navigationStart);
  assert.ok(validationStart >= 0 && navigationStart > validationStart && publishStart > navigationStart);
  const validation = studio.slice(validationStart, navigationStart);
  const navigation = studio.slice(navigationStart, publishStart);
  const publish = studio.slice(publishStart);
  assert.ok(validation.includes("const strictLocation=!!(options&&options.strictLocation===true)"));
  assert.ok(validation.includes("if(!strictLocation)return true"));
  assert.match(validation,/if\(!\/\^\\d\{6\}\$\/\.test\(state\.pincode\)\)/);
  assert.doesNotMatch(validation,/state\.resolvedPincode!==state\.pincode/);
  assert.doesNotMatch(validation,/if\(!state\.locationConfirmed\)/);
  assert.match(validation,/Automatic map pin/);
  assert.match(navigation,/target>fromStep&&source!=="stepper"&&!validateStep\(fromStep\)/);
  assert.match(navigation,/source!=="stepper"&&!validateStep\(fromStep\)/);
  assert.ok(publish.includes("validateStep(i,{strictLocation:true})"));
  assert.ok(publish.includes('if(i!==state.step)goToStep(i,"validation",0,true)'));
  assert.ok(publish.includes('message(failureMessage,"error")'));
  assert.ok(navigation.includes('if(!preserveMessage)message("")'));
});


test("Property Studio's five green progress steps are real buttons linked to their matching panels",()=>{
  const start=studioMarkup.indexOf('<div class="gdr-studio-stepper"');
  const end=studioMarkup.indexOf('<div class="gdr-studio-progress-track"',start);
  assert.ok(start>=0&&end>start);
  const stepper=studioMarkup.slice(start,end);
  const buttons=Array.from(stepper.matchAll(/<button\b[^>]*data-gdr-studio-goto="([0-4])"[^>]*>/g));
  assert.deepEqual(buttons.map(match=>match[1]),["0","1","2","3","4"]);
  for(const [index,label] of ["Identity","Pricing","Location","Photos","Preview"].entries()){
    assert.match(buttons[index][0],/type="button"/);
    assert.match(buttons[index][0],/data-gdr-studio-step-indicator="/);
    assert.match(buttons[index][0],/aria-controls="gdrStudioPanelStage"/);
    assert.match(stepper, new RegExp("<span>"+label+"</span>"));
  }
  assert.match(studio,/root\.querySelectorAll\("\[data-gdr-studio-goto\]"\)\.forEach\(button=>/);
});

test("Top step tabs open the exact selected page while Next and Publish retain validation",()=>{
  const start=studio.indexOf("function goToStep(");
  const end=studio.indexOf("\nfunction initStepSwipe",start);
  assert.ok(start>=0&&end>start);
  const navigation=studio.slice(start,end);
  assert.match(navigation,/target>fromStep&&source!=="stepper"&&!validateStep\(fromStep\)/);
  assert.match(studio,/goToStep\(Number\(button\.getAttribute\("data-gdr-studio-goto"\)\),"stepper"\)/);
  assert.match(studio,/\$\("#gdrStudioFormNext"\)\?\.addEventListener\("click",\(\)=>goToStep\(state\.step\+1\)\)/);
  const publishStart=studio.indexOf("async function publish()");
  const publishEnd=studio.indexOf("function showSuccess(",publishStart);
  const publish=studio.slice(publishStart,publishEnd);
  assert.match(publish,/for\(let i=0;i<4;i\+\+\)/);
  assert.match(publish,/validateStep\(i,\{strictLocation:true\}\)/);
  assert.match(studioCss,/\.gdr-studio-step:focus-visible/);
});

test("Successful listing offers a same-account Register Another Property action",()=>{
 assert.match(studio,/id="gdrStudioAddAnotherProperty"/);
 assert.match(studio,/Register Another Property/);
 assert.match(studio,/await returnToOwnerDashboard\(false\);\s*await open\(\)/);
 assert.match(studio,/function resetNewListing\(preserveDraft\)/);
 assert.match(studio,/state.submissionId=uuid()/);
 assert.match(studio,/owner_publish_property_studio/);
});
