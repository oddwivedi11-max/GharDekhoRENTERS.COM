const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const js = fs.readFileSync('assets/gdr-renter-experience.js', 'utf8');
const core = fs.readFileSync('assets/gdr-main-core.js', 'utf8');
const map = fs.readFileSync('assets/gdr-map-experience.js', 'utf8');
const mapCss = fs.readFileSync('assets/gdr-map-experience.css', 'utf8');
const mapVoice = fs.readFileSync('assets/gdr-map-voice.js', 'utf8');
const index = fs.readFileSync('index.html', 'utf8');
const mapMigration = fs.readFileSync('supabase/migrations/20261107120000_available_map_search.sql', 'utf8');
const assistantSearchMigration = fs.readFileSync('supabase/migrations/20261107150000_gdr_assistant_server_search.sql', 'utf8');
const cityLocalitySearchMigration = fs.readFileSync('supabase/migrations/20261107162245_expand_assistant_city_locality_search.sql', 'utf8');
const bhopalLocalityAreaSearchMigration = fs.readFileSync('supabase/migrations/20261211193710_bhopal_locality_area_search.sql', 'utf8');
const pendingUnverifiedListingsMigration = fs.readFileSync('supabase/migrations/20261214140000_show_pending_unverified_listings_with_availability_warning.sql', 'utf8');
const rentalSuite = fs.readFileSync('assets/gdr-rental-suite-v2.js', 'utf8');
const css = fs.readFileSync('assets/gdr-renter-experience.css', 'utf8');
const workflow = fs.readFileSync('.github/workflows/deploy-cloudflare.yml', 'utf8');
const normalizeStart = js.indexOf('function normalizeSearchText(value){');
const start = js.indexOf('function parseRequest(raw){');
const end = js.indexOf('\nfunction setValue', start);
assert.ok(normalizeStart >= 0 && start > normalizeStart && end > start, 'local parser and normalizer are present');
const parseRequest = vm.runInNewContext(js.slice(normalizeStart, start) + js.slice(start, end) + '; parseRequest');


test('Hindi locality searches transliterate into Latin inventory text instead of becoming an empty match', () => {
  const start = js.indexOf('function normalizeSearchText(value){');
  const end = js.indexOf('function parseRequest(raw){', start);
  assert.ok(start >= 0 && end > start, 'Hindi-aware search normalizer is present');
  const normalize = vm.runInNewContext(js.slice(start, end) + '; normalizeSearchText');
  assert.equal(normalize('अजय पटेल नगर'), 'ajay patel nagar');
  assert.equal(normalize('सिंगरौली'), 'singrauli');
  assert.equal(normalize('भोपाल'), 'bhopal');
  assert.equal(normalize('इंदौर'), 'indore');
  const inventory = normalize('Ajay Patel Nagar, Singrauli, Madhya Pradesh');
  assert.ok(normalize('अजय पटेल नगर').split(' ').every(term => inventory.includes(term)));
});

test('renter location autocomplete normalizes India suffixes and uses the shared India geocoder', () => {
  const match = index.match(/<script id="gdr-renter-location-autocomplete-v3">([\s\S]*?)<\/script>/);
  assert.ok(match, 'versioned renter location autocomplete script is present');
  const script = match[1];
  const helperStart = script.indexOf('function normalizeRenterLocationQuery(value){');
  const helperEnd = script.indexOf('async function photonLocationFallback', helperStart);
  assert.ok(helperStart >= 0 && helperEnd > helperStart, 'location query and suggestion helpers are present');
  const helpers = vm.runInNewContext(
    script.slice(helperStart, helperEnd) + '; ({normalizeRenterLocationQuery,buildRenterLocationSuggestion})'
  );
  assert.equal(helpers.normalizeRenterLocationQuery('Bhopal Madhya Pradesh, India'), 'Bhopal Madhya Pradesh');
  assert.equal(helpers.normalizeRenterLocationQuery('Patel Nagar, Bhopal, Madhya Pradesh, India'), 'Patel Nagar Bhopal Madhya Pradesh');
  assert.equal(helpers.normalizeRenterLocationQuery('India Colony, Bhopal, Madhya Pradesh, India'), 'India Colony Bhopal Madhya Pradesh');
  const bhopal = helpers.buildRenterLocationSuggestion({
    type:'Feature',
    geometry:{type:'Point',coordinates:[77.4126,23.2599]},
    properties:{name:'Bhopal',city:'Bhopal',district:'Bhopal',state:'Madhya Pradesh',formatted:'Bhopal, Bhopal, Madhya Pradesh, India',country:'India',countrycode:'in'}
  });
  assert.equal(bhopal.title, 'Bhopal');
  assert.equal(bhopal.value, 'Bhopal, Madhya Pradesh, India');
  assert.equal(bhopal.meta.lat, 23.2599);
  assert.equal(bhopal.meta.lng, 77.4126);
  assert.match(script, /mapExperience\.searchPlaceSuggestions\(query,"renter",8,signal\)/);
  assert.match(script, /photon\.komoot\.io\/api/);
  assert.doesNotMatch(script, /nominatim\.openstreetmap\.org/);
});

test('renter location autocomplete rejects out-of-India geocoder features', () => {
  const match = index.match(/<script id="gdr-renter-location-autocomplete-v3">([\s\S]*?)<\/script>/);
  assert.ok(match, 'versioned renter location autocomplete script is present');
  const script = match[1];
  const helperStart = script.indexOf('function normalizeRenterLocationQuery(value){');
  const helperEnd = script.indexOf('async function photonLocationFallback', helperStart);
  const helpers = vm.runInNewContext(
    script.slice(helperStart, helperEnd) + '; ({buildRenterLocationSuggestion})'
  );
  assert.equal(helpers.buildRenterLocationSuggestion({
    geometry:{coordinates:[-74.006,40.7128]},
    properties:{name:'New York',city:'New York',country:'United States',countrycode:'us'}
  }), null);
  assert.equal(helpers.buildRenterLocationSuggestion({
    geometry:{coordinates:[77.4126,23.2599]},
    properties:{name:'Wrong country result',country:'United States',countrycode:'us'}
  }), null);
});

test('Hindi generic house requests search available homes', () => {
  const p = parseRequest('अजय पटेल नगर में जितने भी घर है दिखाओ');
  assert.equal(p.location, 'अजय पटेल नगर');
  assert.equal(p.stayType, 'home');
});

test('Hinglish assistant extracts locality, budget, BHK and furnishing', () => {
  const p = parseRequest('Mujhe Patel Nagar Bhopal mein 2 BHK furnished flat chahiye. Budget 8000 rupees hai aur college paas hona chahiye.');
  assert.equal(p.location, 'Patel Nagar Bhopal'); assert.equal(p.maxBudget, '8000'); assert.equal(p.bhk, '2');
  assert.equal(p.furnishing, 'Furnished'); assert.equal(p.stayType, 'home'); assert.equal(p.nearby, 'college');
});

test('Madhya Pradesh state-plus-city voice request resolves to the requested city and executes search', () => {
  const p = parseRequest('मध्य प्रदेश के इंदौर में जितने भी rental houses available हैं दिखाओ');
  assert.equal(p.location, 'Indore');
  assert.equal(p.stayType, 'home');
});
test('state normalization preserves a locality when a city and state are spoken together', () => {
  const p = parseRequest('Patel Nagar Bhopal Madhya Pradesh mein rental houses dikhao');
  assert.equal(p.location, 'Patel Nagar Bhopal');
});
test('GDR assistant uses automatic, deduplicated server-side infinite pagination with a manual fallback', () => {
  assert.match(js, /search_public_properties_for_assistant/);
  assert.match(js, /p_limit:pageSize/);
  assert.match(js, /p_offset:offset/);
  assert.match(js, /total_count/);
  assert.match(js, /assistantAbortController/);
  assert.match(js, /AbortController/);
  assert.match(js, /function loadMore\(button\)/);
  assert.match(js, /new window\.IntersectionObserver/);
  assert.match(js, /rootMargin:"0px 0px 480px 0px"/);
  assert.match(js, /assistantPaginationObserver/);
  assert.match(js, /state\.assistantPaginationObserver\.disconnect\(\)/);
  assert.match(js, /gdrx-assistant-pagination-sentinel/);
  assert.match(js, /loadMore\(\)/);
  assert.match(js, /gdrx-assistant-load-more/);
  assert.match(js, /loadedRows\.length>0/);
  assert.match(js, /loadedRows\.length===previousCount/);
  assert.match(js, /No additional matching properties were returned/);
  assert.doesNotMatch(js, /get_public_properties|warmPublicInventory/);
  assert.match(assistantSearchMigration, /CREATE INDEX IF NOT EXISTS properties_assistant_search_tsv_idx/i);
  assert.match(assistantSearchMigration, /search_public_properties_for_assistant/);
  assert.match(assistantSearchMigration, /REVOKE ALL ON FUNCTION/i);
  assert.match(assistantSearchMigration, /GRANT EXECUTE ON FUNCTION/i);
});

test('typed map searches fit every returned property marker into the map viewport', () => {
  const start = map.indexOf('async function searchTypedMapLocation(){');
  const end = map.indexOf('async function searchRenterArea(', start);
  assert.ok(start >= 0 && end > start, 'typed map search implementation is present');
  const search = map.slice(start, end);
  assert.match(search, /const mapped=\(Array\.isArray\(results\)\?results:\[\]\)\.filter/);
  assert.match(search, /state\.renterMap\.fitBounds\(mapped,\{padding:\[56,56\],maxZoom:13,animate:false\}\)/);
  assert.match(search, /state\.renterMap\.setView\(mapped\[0\]/);
});

test('typed GDR assistant searches immediately and automatically reveals the property results', () => {
  assert.ok(js.includes('review($("gdrxPrompt").value,{autoSearch:true})'), 'the main assistant action starts a real search without a second confirmation click');
  assert.ok(js.includes('Find matching homes →'), 'the primary action clearly communicates that it searches');
  assert.ok(js.includes('Searching matching homes now… Results will open automatically below.'), 'the review state explains that results are loading automatically');
  assert.ok(js.includes('section.scrollIntoView({behavior:window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"})'), 'the actual Available Rental Properties section is brought into view after results render');
});

test('spoken renter search is one-shot, stop-safe and uses the direct database search', () => {
  assert.ok(js.includes('r.continuous=false'));
  assert.ok(js.includes('state.voiceDraft=finalTranscript'));
  assert.ok(js.includes('const transcript=finalTranscript.trim()'));
  assert.ok(js.includes('state.voiceSession'));
  assert.ok(js.includes('function stopRenterVoice'));
  assert.ok(js.includes('r.abort?r.abort():r.stop()'));
  assert.ok(js.includes('review(finalText,{autoSearch:true})'));
  assert.ok(js.includes('speakAssistantReply(spokenReply,replyLanguage)'));
  assert.ok(js.includes('searchAssistantListings(p,raw)'));
  assert.doesNotMatch(js, /form\\.requestSubmit\\(\\);searchAssistantListings/);
  assert.ok(js.includes('Chrome speech recognition could not reach its speech service'));
});

test('voice parser distinguishes Room from Apartment for renter searches', () => {
  const room = parseRequest('Patel Nagar Bhopal mein single room rent par dikhao');
  assert.equal(room.stayType, 'home');
  assert.equal(room.propertyType, 'room');
  const apartment = parseRequest('Show me an apartment in Indore');
  assert.equal(apartment.propertyType, 'apartment');
});
test('spoken follow-up filters preserve the previously selected city and stay type', () => {
  assert.ok(js.includes('const autoSearch=!!(options&&options.autoSearch)'));
  assert.ok(js.includes('previous=autoSearch?{}:(state.parsed||{})'));
  assert.ok(js.includes('const resetKeys=(broadAllListings||broadHomes||resetLocationFilters)?'));
  assert.ok(js.includes('if(!extracted[key]&&!resetKeys.includes(key))p[key]=previous[key]||""'));
  assert.ok(js.includes('if(resetListingType){p.stayType=broadAllListings?"":"home";p.propertyType="";}'));
});
test('renter search applies an exact property type filter to real inventory', () => {
  assert.ok(index.includes('id="renterSearchPropertyType"'));
  assert.ok(index.includes('propertyType:$("renterSearchPropertyType")'));
  assert.ok(index.includes('const propertyTypeMatch = !renterPropertyType'));
  assert.ok(index.includes('locationMatch && listingTypeMatch && propertyTypeMatch'));
});

test('Hindi locality search requires all meaningful locality words, not a generic shared token', () => {
  assert.match(index, /const typedLocationMatch = typedTerms\.every\(term =>/);
});

test('English assistant extracts location, budget, BHK and furnishing', () => {
  const p = parseRequest('Show me a 1 BHK apartment near Vijay Nagar Indore under 12000, semi furnished');
  assert.equal(p.location, 'Vijay Nagar Indore'); assert.equal(p.maxBudget, '12000'); assert.equal(p.bhk, '1'); assert.equal(p.furnishing, 'Semi-Furnished');
});
test('PG search is parsed without inventing property records', () => {
  const p = parseRequest('PG in Patel Nagar Bhopal budget 7000');
  assert.equal(p.location, 'Patel Nagar Bhopal'); assert.equal(p.stayType, 'pg'); assert.equal(p.maxBudget, '7000');
});
test('map exposes real inventory preference ranking and comparison actions', () => {
  assert.match(map, /function applyRenterFilters\(prefs\)/); assert.match(map, /gdrMatchScore/); assert.match(map, /toggleCompare\(p\)/);
});
test('index loads renter experience assets', () => {
  assert.match(index, /gdr-renter-experience\.js(?:\?v=[^"']+)?/); assert.match(index, /gdr-renter-experience\.css(?:\?v=[^"']+)?/);
});

test('map API exports a real radius setter so initialization cannot fail', () => {
  assert.match(map, /function setRenterRadius\(value,skipSearch\)/);
  assert.match(map, /loadRenterInventory:fetchInventory/);
  assert.match(map, /getRenterRadius:\(\)=>state\.radiusKm/);
  assert.match(map, /getRenterVisibleProperties:\(\)=>state\.visible\.slice\(\)/);
});
test('map has one dedicated voice assistant microphone and status surface', () => {
  assert.match(mapVoice, /id="gdrMapVoiceMic"/);
  assert.match(mapVoice, /id="gdrMapVoiceStatus"/);
  assert.match(map, /GDRMapVoiceAssistant\.mount\(panel\)/);
  assert.doesNotMatch(js, /toolbar\.appendChild\(w\)/);
  assert.doesNotMatch(js, /function runMapSearch\(rawOverride\)/);
});
test('Hindi all-property command resolves Singrauli and clears restrictive listing filters', () => {
  const p = parseRequest('मुझे सिंगरौली मध्य प्रदेश में जितने भी प्रॉपर्टीज है दिखाओ');
  assert.equal(p.location, 'Singrauli');
  assert.equal(p.stayType, '');
  assert.equal(p.bhk, '');
  assert.equal(p.furnishing, '');
});
test('Locality-only Hindi/Hinglish all-property commands retain the requested locality', () => {
  assert.equal(parseRequest('मुझे पटेल नगर की सारी प्रॉपर्टी दिखाओ').location, 'पटेल नगर');
  assert.equal(parseRequest('Patel Nagar Bhopal ki saari properties').location, 'Patel Nagar Bhopal');
  assert.equal(parseRequest('Mujhe Patel Nagar Bhopal ki saari properties dikhao').location, 'Patel Nagar Bhopal');
});

test('a new location-only Find Home request clears filters carried over from the previous city', () => {
  assert.match(js, /const locationChanged=!!\(extracted\.location&&normalizeSearchText\(extracted\.location\)!==normalizeSearchText\(previous\.location\|\|""\)\)/);
  assert.match(js, /locationOnlyRequest=!!extracted\.location/);
  assert.match(js, /resetLocationFilters=locationChanged\|\|locationOnlyRequest/);
  assert.match(js, /resetKeys=\(broadAllListings\|\|broadHomes\|\|resetLocationFilters\)\?\["minBudget","maxBudget","stayType","bhk","furnishing","nearby","propertyType"\]/);
  assert.match(js, /setValue\("renterSearchBhk",p\.bhk,true\)/);
  assert.match(js, /setValue\("renterSearchFurnishing",p\.furnishing,true\)/);
  assert.match(js, /function bindLocationOnlySearchReset\(\)/);
  assert.match(js, /location\.addEventListener\("input",resetIfLocationChanged\)/);
  assert.match(js, /function clearRenterSearchFilters\(\)/);
  assert.match(js, /\["renterMinBudgetPreset","No minimum"\]/);
  assert.match(js, /\["renterStayType","All property types"\]/);
});

test('Find Home review clears previous filters for Hindi jitne bhi property requests', () => {
  assert.ok(js.includes('जितने\\s+भी') && js.includes('jitne\\s+bhi'));
  assert.ok(js.includes('const resetKeys=(broadAllListings||broadHomes||resetLocationFilters)?'));
  assert.ok(js.includes('setValue("renterMinBudget",p.minBudget||"",true)'));
});
test('assistant city-level search expands Singrauli and Bhopal locality aliases without relaxing listing eligibility', () => {
  assert.ok(cityLocalitySearchMigration.includes('waidhan|vindhyanagar'));
  assert.ok(cityLocalitySearchMigration.includes('dav[[:space:]]+road'));
  assert.ok(cityLocalitySearchMigration.includes('patel[[:space:]]+nagar'));
  assert.ok(cityLocalitySearchMigration.includes('not exists('));
  assert.ok(cityLocalitySearchMigration.includes("p.status='verified'"));
});

test('Bhopal area-only search matches only locality-labelled listings inside Bhopal while retaining verified-only visibility', () => {
  assert.ok(bhopalLocalityAreaSearchMigration.includes('v_has_bhopal'));
  assert.ok(bhopalLocalityAreaSearchMigration.includes('v_bhopal_locality'));
  assert.equal((bhopalLocalityAreaSearchMigration.match(/v_has_bhopal and v_bhopal_locality <> ''/g)||[]).length,2);
  assert.ok(bhopalLocalityAreaSearchMigration.includes('coalesce(p.area'));
  assert.ok(bhopalLocalityAreaSearchMigration.includes("coalesce(p.pincode,'') ~ '^462"));
  assert.ok(bhopalLocalityAreaSearchMigration.includes('p.latitude between 22.7 and 23.8'));
  assert.ok(bhopalLocalityAreaSearchMigration.includes('p.longitude between 76.8 and 78.2'));
  assert.equal((bhopalLocalityAreaSearchMigration.match(/p.status = 'verified'/g)||[]).length,2);
  assert.equal((bhopalLocalityAreaSearchMigration.match(/p.verification_status = 'verified'/g)||[]).length,2);
  assert.equal((bhopalLocalityAreaSearchMigration.match(/o.verification_status = 'verified'/g)||[]).length,2);
  assert.equal((bhopalLocalityAreaSearchMigration.match(/po.released_at is null/g)||[]).length,2);
});

test('Bhopal map locality resolution anchors Patel Nagar and Indrapuri to Bhopal', () => {
  const start = map.indexOf('function normalizedText(value){');
  const end = map.indexOf('function isIndiaPhotonFeature(', start);
  assert.ok(start >= 0 && end > start, 'map location normalizer and Bhopal locality resolver are present');
  const resolve = vm.runInNewContext(map.slice(start, end) + '; resolveBhopalAreaQuery', {
    OFFLINE_INDIA_CITY_CENTRES: [{ name: 'Bhopal' }, { name: 'Indore' }]
  });
  const patel = resolve('Patel Nagar');
  assert.equal(patel.area, 'patel nagar');
  assert.equal(patel.searchText, 'patel nagar Bhopal');
  assert.equal(patel.geocodeQuery, 'Patel Nagar, Bhopal, Madhya Pradesh, India');
  const fullPatel = resolve('Patel Nagar, Bhopal, Madhya Pradesh');
  assert.equal(fullPatel.area, 'patel nagar');
  const indrapuri = resolve('Indripuri');
  assert.equal(indrapuri.area, 'indrapuri');
  assert.equal(indrapuri.searchText, 'indrapuri Bhopal');
  assert.equal(resolve('इंद्रपुरी').area, 'indrapuri');
  assert.equal(resolve('इन्द्रपुरी').area, 'indrapuri');
  assert.equal(resolve('पटेल नगर भोपाल').area, 'patel nagar');
  assert.equal(resolve('Ayodhya Bypass, Bhopal').area, 'ayodhya bypass');
  assert.equal(resolve('Bhopal'), null);
  assert.equal(resolve('Bhopal, Madhya Pradesh, 462001, India'), null);
});

test('Bhopal map locality search uses a 10 km radius while city searches stay city-wide', () => {
  assert.match(map, /const bhopalArea=resolveBhopalAreaQuery\(q\)/);
  assert.match(map, /features=await photonGeocode\(bhopalArea\.geocodeQuery\)/);
  assert.match(map, /const bhopalArea=resolveBhopalAreaQuery\(query\|\|point\.label\)/);
  assert.match(map, /const searchCityWide=cityLike&&!bhopalArea/);
  assert.match(map, /if\(bhopalArea&&!state\.radiusManuallySet\)/);
  assert.match(map, /radiusManuallySet=true/);
  assert.match(map, /p_search_text:citySearchText\.slice\(0,200\)/);
  assert.match(map, /function buildPlaceSearchQueries\(query,kind,context\)/);
  assert.match(map, /const bhopalArea=resolveBhopalAreaQuery\(q\)/);
  assert.match(map, /async function searchPlaceSuggestions\(query,kind,limit,signal\)/);
  assert.match(map, /searchPlaceSuggestions\(q,kind,8,controller\.signal\)/);
  assert.match(map, /searchResolvedMapLocation\(r,r\.searchQuery\|\|r\.label\|\|"Selected location",locationSearchId\)/);
});

test('Smart Finder qualifies known Bhopal localities and includes the listing area field in local filtering', () => {
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  assert.ok(normalizerStart >= 0 && filterStart > normalizerStart);
  const helpers = vm.runInNewContext(js.slice(normalizerStart, filterStart) + '; ({normalizeSearchText,ensureBhopalLocalityContext})');
  assert.equal(helpers.normalizeSearchText('इंद्रपुरी'), 'indrapuri');
  assert.equal(helpers.normalizeSearchText('इन्द्रपुरी'), 'indrapuri');
  assert.equal(helpers.normalizeSearchText('Indripuri'), 'indrapuri');
  assert.equal(helpers.ensureBhopalLocalityContext('Patel Nagar'), 'Patel Nagar, Bhopal');
  assert.equal(helpers.ensureBhopalLocalityContext('Indripuri'), 'Indripuri, Bhopal');
  assert.equal(helpers.ensureBhopalLocalityContext('इंद्रपुरी'), 'इंद्रपुरी, Bhopal');
  assert.equal(helpers.ensureBhopalLocalityContext('Bhopal'), 'Bhopal');
  assert.match(js, /const hay=normalizeSearchText\(\[row\.area,row\.location,row\.address,postalCode\]/);
  assert.match(js, /location=ensureBhopalLocalityContext\(String\(prefs&&prefs\.location\|\|""\)\.trim\(\)\)/);
  assert.match(js, /p_search_text:normalizeSearchText\(location\)/);
});

test('voice auto-search safely runs even when review mode omits the manual action buttons', () => {
  const start = js.indexOf('function review(raw,options){');
  const end = js.indexOf('function setRenterMicState', start);
  assert.ok(start >= 0 && end > start, 'assistant review handler is present');
  const review = js.slice(start, end);
  assert.match(review, /const editButton=\$\("gdrxEdit"\);\s*if\(editButton\)/);
  assert.match(review, /const findButton=\$\("gdrxFind"\);\s*if\(findButton\)/);
  assert.match(review, /if\(options&&options\.autoSearch\)void searchAssistantListings\(p,raw\)/);
  assert.doesNotMatch(review, /\$\("gdrxEdit"\)\.onclick/);
  assert.doesNotMatch(review, /\$\("gdrxFind"\)\.onclick/);
});

test('assistant search keeps property cards visible if optional map rendering fails', () => {
  const start = js.indexOf('const renderLoadedRows=()=>{');
  const end = js.indexOf('const describeCount=', start);
  assert.ok(start >= 0 && end > start);
  const render = js.slice(start, end);
  assert.ok(render.indexOf('window.renderVoicePropertyResults(loadedRows)') < render.indexOf('try{mapApi.showVoiceSearchResults'));
  assert.match(render, /catch\(error\)\{console\.warn\("GDR assistant list results are ready; map rendering was skipped:"/);
});


test('assistant RPC response normalization preserves all valid records and tolerates JSON wrapper shapes', () => {
  assert.match(js, /function normalizeAssistantSearchPayload\(value\)/);
  assert.match(js, /function normalizeAssistantPropertyRows\(value\)/);
  assert.match(js, /payload\.data\?\?payload\.payload\?\?payload\.result/);
  assert.match(js, /row\.property_id\?\?row\.propertyId/);
  assert.match(js, /loadedRows=normalizeAssistantPropertyRows\(page\.rows\)/);
  assert.match(js, /normalizeAssistantPropertyRows\(page\.rows\)\.forEach/);
});

test('Cloudflare deploy versions the Bhopal map and Smart Finder locality search fixes', () => {
  assert.match(workflow, /gdr-map-experience\.js", "20261219-location-resilience1"/);
  assert.match(workflow, /source, count = re\.subn\(pattern, lambda match: match\.group\(1\) \+ "\?v=" \+ version/);
  assert.match(workflow, /function buildPlaceSearchQueries\(query,kind,context\)/);
  assert.match(workflow, /async function searchPlaceSuggestions\(query,kind,limit,signal\)/);
  assert.match(workflow, /gdr-renter-experience\.js", "20261219-compare-clearall1"/);
  assert.match(workflow, /gdr-renter-experience\.js\?v=20261219-compare-clearall1/);
  assert.match(workflow, /gdr-renter-experience\.css", "20261219-compare-clearall-mobile1"/);
});

test('assistant result analytics use actual loaded listing and verification fields', () => {
  assert.match(js, /const setAssistantAnalytics=\(rows,count\)=>/);
  assert.match(js, /Total matching/);
  assert.match(js, /Property verification:/);
  assert.match(js, /Listed rent range:/);
  assert.match(js, /Map-ready/);
  assert.match(js, /Owner verified:/);
  assert.match(css, /gdrx-assistant-analytics/);
  assert.match(css, /@media\(max-width:760px\)[\s\S]*?gdrx-analytics-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});


test('city-wide microphone searches discard stale form filters and the previous assistant request', () => {
  assert.match(js, /const autoSearch=!!\(options&&options\.autoSearch\)/);
  assert.match(js, /previous=autoSearch\?\{\}:\(state\.parsed\|\|\{\}\)/);
  assert.match(js, /if\(!mapMode\)\{\s*state\.parsed=null;/);
  assert.match(js, /resetKeys=\(broadAllListings\|\|broadHomes\|\|resetLocationFilters\)\?/);
  assert.match(js, /setValue\("renterMinBudgetPreset","",true\)/);
  assert.match(js, /setValue\("renterMaxBudgetPreset","",true\)/);
});

test('starting a new renter voice search clears the visible previous city and every old form filter', () => {
  const start = js.indexOf('function startVoice(target,lang){');
  const end = js.indexOf('function hideUpperAvailableRentalPanel', start);
  const voice = js.slice(start, end);
  assert.match(voice, /clearRenterSearchFilters\(\)/);
  assert.match(voice, /const locationField=\$\("renterSearchLocation"\)/);
  assert.match(voice, /locationField\.value=""/);
  assert.match(voice, /state\.parsed=null/);
  assert.match(js, /function clearRenterSearchFilters\(\)/);
});

test('all-property Hinglish requests tolerate common phrasing and clean the Ajay speech prefix before Singrauli', () => {
  const cases = [
    'Singrauli mein jitni bhi properties hain dikhao',
    'Singrauli me saari property mere ko show karo',
    'Singrauli me sari properties dikhao',
    'Singrauli all properties',
    'मुझे सिंगरौली मध्य प्रदेश में जितने भी प्रॉपर्टीज है दिखाओ',
    'ajay, Singrauli mein saari properties dikhao'
  ];
  for (const input of cases) {
    const parsed = parseRequest(input);
    assert.equal(parsed.location, 'Singrauli', input);
    assert.equal(parsed.stayType, '', input);
    assert.equal(parsed.bhk, '', input);
    assert.equal(parsed.furnishing, '', input);
  }
});

test('speech recognition replaces final segments by index instead of appending duplicate result events', () => {
  assert.match(js, /const finalSegments=\[\]/);
  assert.match(js, /for\(let i=0;i<e\.results\.length;i\+\+\)/);
  assert.match(js, /finalSegments\[i\]=value/);
  assert.match(js, /finalTranscript=finalSegments\.filter\(Boolean\)\.join\(" "\)/);
  assert.match(js, /transcriptField\.value=""/);
});

test('voice assistant replies in the language used by the speaker', () => {
  const start = js.indexOf('function detectReplyLanguage(raw){');
  const end = js.indexOf('function setValue', start);
  assert.ok(start >= 0 && end > start, 'voice response helpers are present');
  const helpers = vm.runInNewContext(js.slice(start, end) + '; ({detectReplyLanguage, assistantReply})');
  assert.equal(helpers.detectReplyLanguage('मुझे भोपाल में घर दिखाओ'), 'hi');
  assert.equal(helpers.detectReplyLanguage('Show available homes in Bhopal'), 'en');
  assert.match(helpers.assistantReply('hi', 3, 'सिंगरौली'), /मुझे 3 उपलब्ध/);
  assert.match(helpers.assistantReply('en', 2, 'Bhopal'), /I found 2 available/);
});
test('voice map search renders markers only once after its location is resolved', () => {
  const start = js.indexOf('const renderLoadedRows=()=>{');
  const end = js.indexOf('const describeCount=', start);
  assert.ok(start >= 0 && end > start);
  const render = js.slice(start, end);
  assert.ok(render.includes('if(!target){') && render.includes('showVoiceSearchResults'));
  assert.ok(mapVoice.includes('api.showVoiceSearchResults(rows,point,location)'));
});

test('GPS voice searches apply the requested radius and active assistant filters before querying', () => {
  const start = mapVoice.indexOf('if(intent.nearMe){');
  const end = mapVoice.indexOf('const position=await new Promise', start);
  assert.ok(start >= 0 && end > start);
  const nearby = mapVoice.slice(start, end);
  assert.ok(nearby.includes('setRenterSearchPreferences(state.prefs)'));
  assert.ok(nearby.includes('setRenterRadius(intent.radiusKm,true)'));
});

test('voice follow-up commands can explicitly clear active budget, BHK and furnishing filters', () => {
  assert.ok(mapVoice.includes('budget|rent') && mapVoice.includes('hatao'));
  assert.ok(mapVoice.includes('bhk|bedrooms?'));
  assert.ok(mapVoice.includes('furnishing'));
});

test('map assistant speaks responses and retains search context for follow-up filters', () => {
  assert.match(mapVoice, /speechSynthesis\.speak/);
  assert.match(mapVoice, /prefs=\{\.\.\.state\.prefs\}/);
  assert.match(mapVoice, /const intent=extractIntent\(raw\),location=intent\.location\|\|state\.city/);
  assert.match(mapVoice, /assistant\.searchAssistantListings\(\{\.\.\.state\.prefs,location\},raw,target\)/);
  assert.match(map, /GDRMapVoiceAssistant\.mount\(panel\)/);
});
test('map voice supports an explicit spoken search radius', () => {
  const p = parseRequest('2 BHK under 8000 near Patel Nagar within 3 km');
  assert.equal(p.radiusKm, 3);
});

test('production headers allow same-origin microphone permission for browser speech search', () => {
  const headers = fs.readFileSync('_headers', 'utf8');
  assert.match(headers, /microphone=\(self\)/);
  assert.doesNotMatch(headers, /microphone=\(\)/);
});


test('nearby comparison uses real coordinates, verified availability and the selected radius', () => {
  const start = js.indexOf('function compareCoordinates(property){');
  const end = js.indexOf('\nfunction getCompareRadiusKm(', start);
  assert.ok(start >= 0 && end > start, 'coordinate-based comparison helpers are present');
  const helpers = vm.runInNewContext(js.slice(start, end) + '; ({compareCoordinates,compareDistanceKm,compareListingAvailable,listNearbyCompareProperties})');
  const primary = {id:'primary',latitude:23.2599,longitude:77.4126,status:'available',verification_status:'verified',owner_verified:true};
  const near = {id:'near',latitude:23.2609,longitude:77.4126,status:'available',verification_status:'verified',owner_verified:true};
  const next = {id:'next',latitude:23.2700,longitude:77.4126,status:'available',verification_status:'verified',owner_verified:true};
  const alreadySelected = {id:'selected',latitude:23.2610,longitude:77.4126,status:'available',verification_status:'verified',owner_verified:true};
  const far = {id:'far',latitude:23.40,longitude:77.4126,status:'available',verification_status:'verified',owner_verified:true};
  const occupied = {id:'occupied',latitude:23.2610,longitude:77.4126,status:'occupied',verification_status:'verified',owner_verified:true};
  const pending = {id:'pending',latitude:23.2610,longitude:77.4126,status:'pending',verification_status:'pending',owner_verified:false};
  const unverifiedOwner = {id:'unverified-owner',latitude:23.2610,longitude:77.4126,status:'available',verification_status:'verified',owner_verified:false};
  const noBeds = {id:'no-beds',latitude:23.2610,longitude:77.4126,status:'available',verification_status:'verified',owner_verified:true,listing_type:'pg',available_beds:0};
  const noCoordinates = {id:'no-coordinates',status:'available',verification_status:'verified',owner_verified:true};
  const rows = [primary,near,Object.assign({},near,{title:'duplicate'}),next,alreadySelected,far,occupied,pending,unverifiedOwner,noBeds,noCoordinates];
  const result = helpers.listNearbyCompareProperties(rows,primary,['selected'],5);
  assert.deepEqual(Array.from(result,p=>p.id),['near','next']);
  assert.ok(result[0].gdrDistanceKm < result[1].gdrDistanceKm, 'nearest property is first');
  assert.equal(helpers.compareCoordinates(noCoordinates),null);
  assert.equal(helpers.compareDistanceKm(primary,noCoordinates),null);
  assert.deepEqual(Array.from(helpers.listNearbyCompareProperties(rows,noCoordinates,[],5)),[]);
  assert.equal(helpers.compareListingAvailable(occupied),false);
  assert.equal(helpers.compareListingAvailable(pending),false);
  assert.equal(helpers.compareListingAvailable(noBeds),false);
});
test('comparison adds the selected home first, one-tap alternatives next, and never exceeds three', () => {
  assert.match(js, /function buildCompareSelection\(primary\)/);
  assert.match(js, /function addCompareProperty\(p\)/);
  assert.match(js, /function toggleCompare\(p\)/);
  assert.match(js, /loadComparePickerInventory\(\)/);
  assert.match(js, /state\.compare\.some\(x=>String\(x\.id\)===String\(p\.id\)\)/);
  assert.match(js, /if\(state\.compare\.length>=3\)/);
  assert.match(js, /\$\("gdrxCompareNow"\)\.disabled=count<2/);
});
test('comparison persists for the current browser session using automatic nearby mode', () => {
  assert.match(js, /sessionStorage\.setItem\("gdrxCompareHomes"/);
  assert.match(js, /sessionStorage\.getItem\("gdrxCompareHomes"/);
  assert.match(js, /GDR_COMPARE_AUTO_NEARBY_V1/);
  assert.doesNotMatch(js, /GDR_COMPARE_MANUAL_SELECTION_V3/);
});

test('known monthly expense includes recurring charges only and excludes the one-time deposit', () => {
  const start = js.indexOf('function numericCompare(value){');
  const end = js.indexOf('\nfunction getCompareAvailability(', start);
  const helpers = vm.runInNewContext(js.slice(start, end) + '; getCompareMonthlyTotal');
  assert.equal(helpers({rent:8000,monthly_maintenance:500,security_deposit:25000}), 8500);
  assert.equal(helpers({rent:8000}), null);
  assert.equal(helpers({rent:8000,monthly_maintenance:500,other_monthly_charges:200}), 8700);
  assert.equal(helpers({rent:8000,monthly_maintenance:500,other_monthly_charges:null}), null);
  assert.equal(helpers({rent:8000,monthly_maintenance:500,other_monthly_charges:""}), null);
});


test('Property Details is hidden by default and restores the exact originating screen', () => {
  assert.match(index, /<section id="propertyDetails" style="display:none;"/);
  assert.match(core, /captureGdrPropertyDetailsOrigin/);
  assert.match(core, /openGdrPropertyDetailsNavigation/);
  assert.match(core, /restoreGdrPropertyDetailsOrigin/);
  assert.match(core, /history\.pushState/);
  assert.match(core, /window\.history\.back\(\)/);
  assert.match(core, /addEventListener\("popstate"/);
  assert.match(core, /detailsOpen \? "block" : "none"/);
  for (const id of ["dashboardSection","renterDashboard","ownerDashboard","adminDashboard"]) assert.ok(core.includes('"'+id+'"'), 'captures '+id);
});

test('map search calls the live Supabase viewport RPC and enforces map bounds and radius', () => {
  assert.match(map, /get_available_map_properties_in_bounds/);
  assert.match(map, /p_south:/); assert.match(map, /p_north:/);
  assert.match(map, /p_radius_km:Number\(state\.radiusKm\)/);
  assert.match(map, /distanceKm\(center/);
  assert.match(map, /bounds\.contains/);
  assert.match(map, /Search this area/);
});
test('map results exclude occupied inventory and deduplicate property ids', () => {
  assert.match(map, /verification==="pending"&&status!=="pending"/);
  assert.match(map, /unique\.has\(String\(p\.id\)\)/);
  assert.match(mapMigration, /released_at is null/);
});
test('map GPS action centers the map before searching the selected viewport', () => {
  assert.match(map, /async function searchAtCoordinates\(lat,lng,label\)/);
  assert.match(map, /searchAtCoordinates,showVoiceSearchResults,usePreciseOwnerLocation/);
});

test('renter dashboard keeps Explore Map and Explore Nearby as separate actions', () => {
  assert.match(index, /id="renterExploreMapBtn"/);
  assert.match(index, /id="renterLiveNearbyBtn"/);
  assert.match(index, /<strong>Explore Nearby<\/strong>/);
  assert.match(map, /gdrMapActionsDelegated[\s\S]*?document\.addEventListener\("click",event=>\{[\s\S]*?closest\("#renterExploreMapBtn"\)/);
  assert.match(index, /gdrLiveNearbyActionsDelegated[\s\S]*?document\.addEventListener\("click",event=>\{[\s\S]*?closest\("#renterLiveNearbyBtn"\)/);
  assert.match(index, /closest\("#renterLiveNearbyStartBtn"\)/);
  assert.match(index, /function showPanel\(\)/);
  assert.doesNotMatch(map, /renterExploreMapBtn.*addEventListener\("click",openRenterMap\)/);
  assert.doesNotMatch(index, /action\.addEventListener\("click",event=>\{/);
});
test('renter dashboard keeps the Find a Home shortcut and working payment destination', () => {
  assert.match(index, /id="renterFindHomeBtn"/);
  assert.match(js, /fbtn\.addEventListener\("click",openFind\)/);
  assert.match(rentalSuite, /id="gdrRenterPaymentsAction"/);
  assert.match(rentalSuite, /openRenter\("payments"\)/);
});
test('renter dashboard final visual overrides provide readable hero and premium pastel actions', () => {
  assert.match(index, /gdr-renter-dashboard-visual-fix-v4/);
  assert.match(index, /renter-welcome-copy h3\{[\s\S]*?color:#fff!important/);
  assert.match(index, /#gdrRenterPaymentsAction\{[\s\S]*?background:linear-gradient\(135deg,#e5f5ff/);
  assert.match(index, /#gdrxSupport\{[\s\S]*?background:linear-gradient\(145deg,#f2fbf6/);
  assert.match(js, /We’re here to help with your rental journey/);
});


test('GDR Smart Finder greets renters as their personal assistant and searches the live public inventory', () => {
  assert.match(js, /Hello! मैं GDR Assistant हूँ — GharDekho का आपका personal assistant/);
  assert.match(js, /client\.rpc\("search_public_properties_for_assistant"/);
  assert.match(js, /searchAssistantListings\(p,raw\)/);
  assert.ok(js.includes('window.renderVoicePropertyResults(loadedRows)'));
  assert.doesNotMatch(js, /gdrx-assistant-property-card/);
  assert.match(js, /filterAssistantListings/);
});

test('database-backed assistant results include the area field while excluding occupied and unrelated-city listings', () => {
  const start = js.indexOf('function filterAssistantListings(rows,prefs){');
  const end = js.indexOf('\nasync function searchAssistantListings', start);
  assert.ok(start >= 0 && end > start, 'assistant listing filter is present');
  const helpers = vm.runInNewContext(js.slice(normalizeStart, start) + js.slice(start, end) + '; ({normalizeSearchText,filterAssistantListings})');
  const fixtures = [
    {id:'bhopal-1',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:6000},
    {id:'area-only-patel',area:'Patel Nagar',location:'Bhopal',address:'',pincode:'462022',latitude:23.2557,longitude:77.5021,status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:6500},
    {id:'area-only-indrapuri',area:'Indrapuri',location:'Bhopal',address:'',pincode:'462021',latitude:23.2518,longitude:77.4626,status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:7000},
    {id:'wrong-city',area:'Patel Nagar',location:'Bhopal',address:'Karol Bagh, Delhi',pincode:'110005',latitude:28.6450127,longitude:77.1692817,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000},
    {id:'occupied',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',status:'occupied',verification_status:'verified',owner_verified:true,listing_type:'home',rent:5000},
    {id:'singrauli',location:'Waidhan, Singrauli, Madhya Pradesh',address:'Waidhan, Singrauli',status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:5000}
  ];
  const bhopal = helpers.filterAssistantListings(fixtures,{location:'Patel Nagar Bhopal',stayType:'home'});
  assert.deepEqual(Array.from(bhopal,row=>row.id),['bhopal-1','area-only-patel']);
  const indrapuri = helpers.filterAssistantListings(fixtures,{location:'Indripuri Bhopal',stayType:'home'});
  assert.deepEqual(Array.from(indrapuri,row=>row.id),['area-only-indrapuri']);
  const singrauli = helpers.filterAssistantListings(fixtures,{location:'Singrauli',stayType:'home'});
  assert.deepEqual(Array.from(singrauli,row=>row.id),['singrauli']);
});

test('assistant district results can show a genuine listing without map coordinates', () => {
  const start = js.indexOf('function filterAssistantListings(rows,prefs){');
  const end = js.indexOf('\nasync function searchAssistantListings', start);
  const helpers = vm.runInNewContext(js.slice(normalizeStart, start) + js.slice(start, end) + '; filterAssistantListings');
  const rows = helpers([{id:'no-pin',location:'Vindhyanagar, Singrauli, Madhya Pradesh',address:'Vindhyanagar, Singrauli',status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',latitude:null,longitude:null}],{location:'Singrauli',stayType:'home'});
  assert.equal(rows.length,1);
});


test('dashboard initialization does not rescan the entire document for every DOM mutation', () => {
  assert.equal(js.includes('new MutationObserver(bind).observe(document.body'), false);
  assert.doesNotMatch(js, /__gdrAvailableRentalPanelObserver/);
  assert.ok(js.includes('scoreFrame=requestAnimationFrame(()=>{scoreFrame=0;applyManualScores();})'));
  assert.ok(js.includes('document.addEventListener("DOMContentLoaded",bind)'));
});

test('mobile Smart Finder property cards use a vertical layout with a readable three-action row', () => {
  assert.match(css, /#gdrxAssistantResults \.gdrx-assistant-property-card\{[\s\S]*?flex-direction:column!important/);
  assert.match(css, /grid-template-columns:repeat\(3,minmax\(0,1fr\)\)!important/);
  assert.match(css, /writing-mode:horizontal-tb!important/);
  assert.match(css, /overflow-wrap:normal!important/);
});


test('Renter Edit Profile is a single action below the main renter dashboard content', () => {
  const welcomeStart = index.indexOf('<div class="renter-welcome-card">');
  const actionsStart = index.indexOf('<div class="renter-dashboard-actions">', welcomeStart);
  const welcomeMarkup = index.slice(welcomeStart, actionsStart);
  const savedStart = index.indexOf('id="renterSavedPropertiesSection"');
  const editButton = index.indexOf('id="renterEditProfileBtn"');
  assert.ok(welcomeStart >= 0 && actionsStart > welcomeStart, 'renter welcome card is present');
  assert.doesNotMatch(welcomeMarkup, /renterEditProfileBtn/, 'Edit Profile is not inside the welcome card');
  assert.ok(savedStart >= 0 && editButton > savedStart, 'Edit Profile is positioned after the renter dashboard content');
  assert.equal((index.match(/id="renterEditProfileBtn"/g) || []).length, 1, 'only one Edit Profile button exists');
  assert.match(index, /getElementById\("renterEditProfileBtn"\)\?\.addEventListener\("click", openRenterProfileEditor\)/);
  assert.match(index, /getElementById\("renterProfileForm"\)\?\.addEventListener\("submit", saveRenterProfile\)/);
});

test('Renter dashboard action colors match the approved beige Map and forest-green Nearby palette', () => {
  assert.match(index, /#renterDashboard #renterExploreMapBtn[\s\S]*?background:#E8D8C3!important;border:1px solid #D5C1A8!important;color:#493A2B!important/);
  assert.match(index, /#renterDashboard #renterLiveNearbyBtn,[\s\S]*?background:#174B35!important;border:1px solid #103B2A!important;color:#fff!important/);
  assert.match(index, /#renterDashboard #renterLiveNearbyBtn:hover[\s\S]*?background:#103B2A!important/);
});

test('Renter welcome and account-edit cards remain responsive without replacing the existing profile editor', () => {
  assert.match(index, /Find a Home That Fits for You/);
  assert.match(index, /class="renter-account-edit-card"/);
  assert.match(index, /@media\(max-width:760px\)[\s\S]*?renter-account-edit-card\{align-items:stretch!important;flex-direction:column!important/);
  assert.match(index, /id="renterProfileEditor"/);
});


test('voice intent understands numeric, word-based and Hindi BHK requests', () => {
  const twoBhk = parseRequest('Mujhe Patel Nagar mein 2 BHK houses dikhao');
  assert.equal(twoBhk.bhk, '2');
  assert.equal(twoBhk.stayType, 'home');
  assert.equal(twoBhk.location, 'Patel Nagar');
  const twoBedroom = parseRequest('मुझे सिंगरौली में 2 बेडरूम घर दिखाओ');
  assert.equal(twoBedroom.bhk, '2');
  assert.equal(twoBedroom.stayType, 'home');
  const wordBhk = parseRequest('Show me two bedroom homes in Singrauli');
  assert.equal(wordBhk.bhk, '2');
  assert.equal(wordBhk.stayType, 'home');
});

test('location filters include Waidhan, Vindhyanagar and Singrauli spelling variants while rejecting distant false pins', () => {
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const parserStart = js.indexOf('function parseRequest(raw){', normalizerStart);
  assert.ok(normalizerStart >= 0 && parserStart > normalizerStart && filterEnd > filterStart);
  const helpers = vm.runInNewContext(js.slice(normalizerStart, parserStart) + js.slice(filterStart, filterEnd) + '; ({normalizeSearchText,filterAssistantListings})');
  const fixtures = [
    {id:'singrauli-core',location:'Rajmata Chun Kumari Stadium, Waidhan, Singrauli, Madhya Pradesh',latitude:24.0688,longitude:82.6255,bhk:2,status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:2588},
    {id:'vindhyanagar',location:'DAV Road, Vindhyanagar, Singrauli, Madhya Pradesh',latitude:null,longitude:null,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:6000},
    {id:'saved-spelling',location:'DAV Road Singruali',latitude:null,longitude:null,bhk:2,status:'pending',verification_status:'pending',owner_verified:false,listing_type:'home',rent:2626},
    {id:'waidhan-only',location:'Waidhan, Madhya Pradesh',latitude:24.0794,longitude:82.5731,bhk:3,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:2700},
    {id:'wrong-city',location:'Singrauli, Madhya Pradesh',latitude:28.6450,longitude:77.1692,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000},
    {id:'occupied',location:'Singrauli, Madhya Pradesh',latitude:24.07,longitude:82.62,bhk:2,status:'occupied',verification_status:'verified',owner_verified:true,listing_type:'home',rent:5000}
  ];
  const results = helpers.filterAssistantListings(fixtures,{location:'Singrauli',stayType:'home',bhk:'2'});
  assert.deepEqual(Array.from(results,row=>row.id),['singrauli-core','saved-spelling','vindhyanagar']);
});

test('Patel Nagar Bhopal returns available 2 BHK homes and excludes occupied homes and a Delhi pin', () => {
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const parserStart = js.indexOf('function parseRequest(raw){', normalizerStart);
  const helpers = vm.runInNewContext(js.slice(normalizerStart, parserStart) + js.slice(filterStart, filterEnd) + '; filterAssistantListings');
  const fixtures = [
    {id:'patel-pending',location:'Patel Nagar, Bhopal, Madhya Pradesh',latitude:23.2557,longitude:77.5021,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:6000},
    {id:'patel-verified',location:'Patel Nagar, Bhopal, Madhya Pradesh',latitude:23.2557,longitude:77.5021,bhk:2,status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:7777},
    {id:'patel-delhi-pin',location:'Patel Nagar, Bhopal, Madhya Pradesh',latitude:28.6450,longitude:77.1692,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000},
    {id:'patel-occupied',location:'Patel Nagar, Bhopal, Madhya Pradesh',latitude:23.2557,longitude:77.5021,bhk:2,status:'occupied',verification_status:'verified',owner_verified:true,listing_type:'home',rent:5000},
    {id:'patel-hostel',location:'Patel Nagar, Bhopal, Madhya Pradesh',latitude:23.2557,longitude:77.5021,bhk:null,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'hostel',available_beds:10,rent:8000}
  ];
  const results = helpers(fixtures,{location:'Patel Nagar Bhopal',stayType:'home',bhk:'2'});
  assert.deepEqual(Array.from(results,row=>row.id),['patel-pending','patel-verified']);
});

test('voice results reuse the Available Rental Properties renderer instead of duplicate assistant cards', () => {
  const start=js.indexOf('async function searchAssistantListings(prefs,raw,target){');
  const end=js.indexOf('function parseRequest(raw){',start);
  const search=js.slice(start,end);
  assert.ok(start>=0&&end>start);
  assert.match(search,/window\.renderVoicePropertyResults\(loadedRows\)/);
  assert.match(search,/propertiesSection/);
  assert.match(search,/propertiesContainer/);
  assert.match(search,/gdrVoiceInventorySummary/);
  assert.match(search,/section\.scrollIntoView\(\{behavior:window\.matchMedia&&window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\?"auto":"smooth",block:"start"\}\)/);
  assert.doesNotMatch(search,/gdrx-assistant-property-card/);
});

test('map voice responses identify the actual Available Rental Properties section', () => {
  assert.match(mapVoice,/Available Rental Properties below/);
  assert.match(mapVoice,/assistant\.searchAssistantListings\(\{\.\.\.state\.prefs,location\},raw,target\)/);
});


test('configuration-based BHK matching is exact and does not classify 1 RK as 1 BHK', () => {
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  assert.ok(normalizerStart >= 0 && filterStart > normalizerStart && filterEnd > filterStart);
  const helpers = vm.runInNewContext(js.slice(normalizerStart, filterStart) + js.slice(filterStart, filterEnd) + '; filterAssistantListings');
  const fixtures = [
    {id:'configured-2bhk',location:'Patel Nagar, Bhopal',configuration:'2 BHK',bhk:null,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000},
    {id:'one-rk',location:'Patel Nagar, Bhopal',configuration:'1 RK',bhk:1,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:4000},
    {id:'missing-configuration',location:'Patel Nagar, Bhopal',configuration:null,bhk:null,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:5000}
  ];
  const twoBhk = helpers(fixtures,{location:'Patel Nagar',stayType:'home',bhk:'2'});
  assert.deepEqual(Array.from(twoBhk,row=>row.id),['configured-2bhk']);
  const oneBhk = helpers(fixtures,{location:'Patel Nagar',stayType:'home',bhk:'1'});
  assert.deepEqual(Array.from(oneBhk,row=>row.id),[]);
});

test('Singrauli city search uses the structured 486xxx PIN when a valid locality has no city text or nearby coordinates', () => {
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  const helpers = vm.runInNewContext(js.slice(normalizerStart, filterStart) + js.slice(filterStart, filterEnd) + '; filterAssistantListings');
  const fixtures = [
    {id:'remote-singrauli-pin',location:'Shakti Nagar',address:'Shakti Nagar',pincode:'486885',latitude:24.95,longitude:82.62,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:6500},
    {id:'wrong-delhi-pin',location:'Singrauli, Madhya Pradesh',pincode:'110005',latitude:28.645,longitude:77.169,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000}
  ];
  const results = helpers(fixtures,{location:'Singrauli',stayType:'home',bhk:'2'});
  assert.deepEqual(Array.from(results,row=>row.id),['remote-singrauli-pin']);
});

// CI executes these live-search regression cases before production deployment.


test('Singrauli city-wide search includes the wider district area while excluding occupied homes', () => {
  assert.match(js, /singrauli:\{center:\[24\.0724946,82\.6246537\],radiusKm:120/);
  assert.match(js, /const unavailable=\["occupied","rejected","removed","deleted","unavailable","released"\]/);
  assert.match(js, /verification==="verified"&&row\.owner_verified===true/);
});


test('Hindi city-first all-property request in Singrauli resolves the city and clears accidental filters', () => {
  const examples = [
    ['सिंगरौली में जितनी भी प्रॉपर्टीज है मुझे', ''],
    ['सिंगरौली में जितनी भी प्रॉपर्टीज हैं मुझे दिखाओ', ''],
    ['मुझे सिंगरौली में सभी प्रॉपर्टीज दिखाओ', ''],
    ['सिंगरौली में जितने भी घर हैं दिखाओ', 'home']
  ];
  for (const [phrase, expectedStayType] of examples) {
    const parsed = parseRequest(phrase);
    assert.equal(parsed.location, 'Singrauli', phrase);
    assert.equal(parsed.stayType, expectedStayType, phrase);
    assert.equal(parsed.bhk, '', phrase);
    assert.equal(parsed.maxBudget, '', phrase);
    assert.equal(parsed.propertyType, '', phrase);
  }
});

test('Hindi city-first locality searches retain the locality while stripping all-property wording', () => {
  const parsed = parseRequest('भोपाल में पटेल नगर की जितनी भी प्रॉपर्टीज हैं मुझे दिखाओ');
  assert.equal(parsed.location, 'पटेल नगर, भोपाल');
  assert.equal(parsed.stayType, '');
});


test('Hindi request "भोपाल पटेल नगर में जितनी प्रॉपर्टीज है दिखाओ" resolves to Patel Nagar, Bhopal', () => {
  const p = parseRequest('भोपाल पटेल नगर में जितनी प्रॉपर्टीज है दिखाओ');
  assert.equal(p.location, 'patel nagar, Bhopal');
  assert.equal(p.stayType, '');
});

test('Patel Nagar Bhopal assistant search keeps pending unverified leads visible with unknown bed availability', () => {
  const filterStart = js.indexOf('function normalizedPropertyBhk(row){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  assert.ok(filterStart >= 0 && filterEnd > filterStart, 'shared inventory filter is present');
  const helpers = vm.runInNewContext(
    js.slice(normalizeStart, start) +
    js.slice(start, end) +
    js.slice(filterStart, filterEnd) +
    '; ({parseRequest,filterAssistantListings})'
  );
  const intent = helpers.parseRequest('भोपाल पटेल नगर में जितनी प्रॉपर्टीज है दिखाओ');
  const inventory = [
    {id:'patel-pending-home',title:'liitle one house',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',latitude:23.2557212,longitude:77.5021024,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000},
    {id:'patel-pending-hostel',title:'dwivedi house ji',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',latitude:23.2557212,longitude:77.5021024,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'hostel',available_beds:24,rent:8000},
    {id:'patel-pending-pg-unknown-beds',title:'pending PG lead',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',latitude:23.2557212,longitude:77.5021024,status:'pending',verification_status:'pending',owner_verified:false,listing_type:'pg',available_beds:0,rent:6500},
    {id:'patel-verified-home',title:'om house',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',latitude:23.2557212,longitude:77.5021024,status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:9000},
    {id:'wrong-delhi-coordinate',title:'Lalu bhai home',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',latitude:28.6450127,longitude:77.1692817,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'hostel',available_beds:7,rent:7000},
    {id:'occupied-patel-home',title:'occupied home',location:'Patel Nagar, Bhopal',latitude:23.2557212,longitude:77.5021024,status:'occupied',verification_status:'verified',owner_verified:true,listing_type:'home',rent:7000}
  ];
  const rows = helpers.filterAssistantListings(inventory,{location:intent.location});
  assert.deepEqual(Array.from(rows,row=>row.id),['patel-pending-pg-unknown-beds','patel-pending-home','patel-pending-hostel','patel-verified-home']);
});


test('premium compare studio exposes add, replace, nearby discovery and comparison actions', () => {
  assert.match(js, /function getNearbyCompareProperties\(exceptIndex\)/);
  assert.match(js, /function addCompareProperty\(p\)/);
  assert.match(js, /function openCompareStudio\(\)/);
  assert.match(js, /function showReplaceOptions\(index,options\)/);
  assert.match(js, /gdrxCompareNow/);
  assert.match(js, /gdrxCompareNearby/);
  assert.match(js, /gdrxCompareStudio/);
  assert.match(js, /sessionStorage\.setItem\("gdrxCompareHomes"/);
});
test('map compare action has a dedicated premium button class', () => {
  assert.match(map, /gdr-map-compare-btn/);
});

test('missing coordinates are not misreported as zero-valued map coordinates', () => {
  const start = js.indexOf('function numericCompare(value){');
  const end = js.indexOf('\nfunction renderCompare(){', start);
  const helpers = vm.runInNewContext(js.slice(start, end) + '; compareFields');
  const mapField = helpers().find(field => field.label === 'Map location');
  assert.equal(mapField.get({latitude:null,longitude:null,address:'Patel Nagar, Bhopal'}), 'Address provided');
  assert.equal(mapField.get({latitude:'',longitude:'',location:'Patel Nagar'}), 'Address provided');
  assert.equal(mapField.get({latitude:23.2,longitude:77.4}), 'Exact coordinates provided');
});

test('comparison insights use measurable fields and never invent an overall winner', () => {
  assert.match(js, /GharDekho Comparison Insights/);
  assert.match(js, /Lowest monthly rent/);
  assert.match(js, /Lowest known monthly expense/);
  assert.match(js, /Most listed amenities/);
  assert.match(js, /Best furnishing match/);
  assert.doesNotMatch(js, /Best overall value|equal-weight ranking/);
  assert.match(js, /Security deposits are one-time charges and are excluded from monthly expenses/);
});

test('comparison automatically recommends nearby homes without manual renter filters', () => {
  assert.match(js, /GDR_COMPARE_AUTO_NEARBY_V1/);
  assert.match(js, /Nearby Properties to Compare/);
  assert.match(js, /id="gdrxCompareNearby"/);
  assert.match(js, /loadRenterInventory/);
  assert.match(js, /getRenterRadius/);
  assert.match(js, /function listNearbyCompareProperties\(/);
  assert.match(js, /gdrx-nearby-compare-add/);
  for (const id of ["gdrxCompareAddMore","gdrxCompareSearch","gdrxCompareBhk","gdrxCompareFurnishing","gdrxCompareType","gdrxCompareClearFilters"]) {
    assert.doesNotMatch(js, new RegExp('id="' + id + '"'));
  }
  assert.match(js, /if\(state\.compare\.length>=3\)/);
  assert.match(js, /\$\("gdrxCompareNow"\)\.disabled=count<2/);
});

test('Live and legacy Explore Nearby exclude occupied homes from available-home counts', () => {
  const liveStart = index.indexOf('async function performRefresh(');
  const liveEnd = index.indexOf('async function refreshAtLocation', liveStart);
  assert.ok(liveStart >= 0 && liveEnd > liveStart, 'Live Nearby refresh is present');
  const live = index.slice(liveStart, liveEnd);
  assert.match(live, /!\["occupied","rejected","removed","deleted","unavailable"\]\.includes\(String\(row\.status\|\|""\)\.trim\(\)\.toLowerCase\(\)\)/);

  const legacyStart = core.indexOf('async function loadRenterNearbyHomes()');
  const legacyEnd = core.indexOf('function bindRenterSavedPropertiesShortcut', legacyStart);
  assert.ok(legacyStart >= 0 && legacyEnd > legacyStart, 'legacy Explore Nearby loader is present');
  const legacy = core.slice(legacyStart, legacyEnd);
  assert.match(legacy, /const status = String\(property\.status \|\| ""\)\.trim\(\)\.toLowerCase\(\)/);
  assert.match(legacy, /\["occupied", "rejected", "removed", "deleted", "unavailable"\]\.includes\(status\)/);
});

test('city-wide map search shows pending leads with a clear GDR verification warning', () => {
  assert.match(map, /rental listing found in/);
  assert.match(map, /New\/pending listings are visible but are not verified by GDR/);
  assert.match(map, /Occupied listings are excluded/);
  assert.match(map, /pendingLead=status==="pending"&&verification==="pending"/);
  assert.match(map, /safeForDirectContact=String\(p\.status\|\|""\)\.toLowerCase\(\)==="verified"/);
});

test('Bhopal area-only search matches only locality-labelled listings inside Bhopal while retaining verified-only visibility', () => {
  assert.ok(bhopalLocalityAreaSearchMigration.includes('v_has_bhopal'));
  assert.ok(bhopalLocalityAreaSearchMigration.includes('v_bhopal_locality'));
  assert.equal((bhopalLocalityAreaSearchMigration.match(/v_has_bhopal and v_bhopal_locality <> ''/g)||[]).length,2);
  assert.ok(bhopalLocalityAreaSearchMigration.includes('coalesce(p.area'));
  assert.ok(bhopalLocalityAreaSearchMigration.includes("coalesce(p.pincode,'') ~ '^462"));
  assert.ok(bhopalLocalityAreaSearchMigration.includes('p.latitude between 22.7 and 23.8'));
  assert.ok(bhopalLocalityAreaSearchMigration.includes('p.longitude between 76.8 and 78.2'));
  assert.equal((bhopalLocalityAreaSearchMigration.match(/p.status = 'verified'/g)||[]).length,2);
  assert.equal((bhopalLocalityAreaSearchMigration.match(/p.verification_status = 'verified'/g)||[]).length,2);
  assert.equal((bhopalLocalityAreaSearchMigration.match(/o.verification_status = 'verified'/g)||[]).length,2);
  assert.equal((bhopalLocalityAreaSearchMigration.match(/po.released_at is null/g)||[]).length,2);
});

test('Bhopal map locality resolution anchors Patel Nagar and Indrapuri to Bhopal', () => {
  const start = map.indexOf('function normalizedText(value){');
  const end = map.indexOf('function isIndiaPhotonFeature(', start);
  assert.ok(start >= 0 && end > start, 'map location normalizer and Bhopal locality resolver are present');
  const resolve = vm.runInNewContext(map.slice(start, end) + '; resolveBhopalAreaQuery', {
    OFFLINE_INDIA_CITY_CENTRES: [{ name: 'Bhopal' }, { name: 'Indore' }]
  });
  const patel = resolve('Patel Nagar');
  assert.equal(patel.area, 'patel nagar');
  assert.equal(patel.searchText, 'patel nagar Bhopal');
  assert.equal(patel.geocodeQuery, 'Patel Nagar, Bhopal, Madhya Pradesh, India');
  const fullPatel = resolve('Patel Nagar, Bhopal, Madhya Pradesh');
  assert.equal(fullPatel.area, 'patel nagar');
  const indrapuri = resolve('Indripuri');
  assert.equal(indrapuri.area, 'indrapuri');
  assert.equal(indrapuri.searchText, 'indrapuri Bhopal');
  assert.equal(resolve('इंद्रपुरी').area, 'indrapuri');
  assert.equal(resolve('इन्द्रपुरी').area, 'indrapuri');
  assert.equal(resolve('पटेल नगर भोपाल').area, 'patel nagar');
  assert.equal(resolve('Ayodhya Bypass, Bhopal').area, 'ayodhya bypass');
  assert.equal(resolve('Bhopal'), null);
});

test('Bhopal map locality search uses a 10 km radius while city searches stay city-wide', () => {
  assert.match(map, /const bhopalArea=resolveBhopalAreaQuery\(q\)/);
  assert.match(map, /features=await photonGeocode\(bhopalArea\.geocodeQuery\)/);
  assert.match(map, /const bhopalArea=resolveBhopalAreaQuery\(query\|\|point\.label\)/);
  assert.match(map, /const searchCityWide=cityLike&&!bhopalArea/);
  assert.match(map, /if\(bhopalArea&&!state\.radiusManuallySet\)/);
  assert.match(map, /radiusManuallySet=true/);
  assert.match(map, /p_search_text:citySearchText\.slice\(0,200\)/);
  assert.match(map, /function buildPlaceSearchQueries\(query,kind,context\)/);
  assert.match(map, /const bhopalArea=resolveBhopalAreaQuery\(q\)/);
  assert.match(map, /async function searchPlaceSuggestions\(query,kind,limit,signal\)/);
  assert.match(map, /searchPlaceSuggestions\(q,kind,8,controller\.signal\)/);
  assert.match(map, /searchResolvedMapLocation\(r,r\.searchQuery\|\|r\.label\|\|"Selected location",locationSearchId\)/);
});

test('Smart Finder qualifies known Bhopal localities and includes the listing area field in local filtering', () => {
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  assert.ok(normalizerStart >= 0 && filterStart > normalizerStart);
  const helpers = vm.runInNewContext(js.slice(normalizerStart, filterStart) + '; ({normalizeSearchText,ensureBhopalLocalityContext})');
  assert.equal(helpers.normalizeSearchText('इंद्रपुरी'), 'indrapuri');
  assert.equal(helpers.normalizeSearchText('इन्द्रपुरी'), 'indrapuri');
  assert.equal(helpers.normalizeSearchText('Indripuri'), 'indrapuri');
  assert.equal(helpers.ensureBhopalLocalityContext('Patel Nagar'), 'Patel Nagar, Bhopal');
  assert.equal(helpers.ensureBhopalLocalityContext('Indripuri'), 'Indripuri, Bhopal');
  assert.equal(helpers.ensureBhopalLocalityContext('इंद्रपुरी'), 'इंद्रपुरी, Bhopal');
  assert.equal(helpers.ensureBhopalLocalityContext('Bhopal'), 'Bhopal');
  assert.match(js, /const hay=normalizeSearchText\(\[row\.area,row\.location,row\.address,postalCode\]/);
  assert.match(js, /location=ensureBhopalLocalityContext\(String\(prefs&&prefs\.location\|\|""\)\.trim\(\)\)/);
  assert.match(js, /p_search_text:normalizeSearchText\(location\)/);
});

test('voice auto-search safely runs even when review mode omits the manual action buttons', () => {
  const start = js.indexOf('function review(raw,options){');
  const end = js.indexOf('function setRenterMicState', start);
  assert.ok(start >= 0 && end > start, 'assistant review handler is present');
  const review = js.slice(start, end);
  assert.match(review, /const editButton=\$\("gdrxEdit"\);\s*if\(editButton\)/);
  assert.match(review, /const findButton=\$\("gdrxFind"\);\s*if\(findButton\)/);
  assert.match(review, /if\(options&&options\.autoSearch\)void searchAssistantListings\(p,raw\)/);
  assert.doesNotMatch(review, /\$\("gdrxEdit"\)\.onclick/);
  assert.doesNotMatch(review, /\$\("gdrxFind"\)\.onclick/);
});

test('assistant search keeps property cards visible if optional map rendering fails', () => {
  const start = js.indexOf('const renderLoadedRows=()=>{');
  const end = js.indexOf('const describeCount=', start);
  assert.ok(start >= 0 && end > start);
  const render = js.slice(start, end);
  assert.ok(render.indexOf('window.renderVoicePropertyResults(loadedRows)') < render.indexOf('try{mapApi.showVoiceSearchResults'));
  assert.match(render, /catch\(error\)\{console\.warn\("GDR assistant list results are ready; map rendering was skipped:"/);
});


test('assistant RPC response normalization preserves all valid records and tolerates JSON wrapper shapes', () => {
  assert.match(js, /function normalizeAssistantSearchPayload\(value\)/);
  assert.match(js, /function normalizeAssistantPropertyRows\(value\)/);
  assert.match(js, /payload\.data\?\?payload\.payload\?\?payload\.result/);
  assert.match(js, /row\.property_id\?\?row\.propertyId/);
  assert.match(js, /loadedRows=normalizeAssistantPropertyRows\(page\.rows\)/);
  assert.match(js, /normalizeAssistantPropertyRows\(page\.rows\)\.forEach/);
});

test('Cloudflare deploy versions the Bhopal map and Smart Finder locality search fixes', () => {
  assert.match(workflow, /gdr-map-experience\.js", "20261219-location-resilience1"/);
  assert.match(workflow, /source, count = re\.subn\(pattern, lambda match: match\.group\(1\) \+ "\?v=" \+ version/);
  assert.match(workflow, /gdr-renter-experience\.js", "20261219-compare-clearall1"/);
  assert.match(workflow, /gdr-renter-experience\.js\?v=20261219-compare-clearall1/);
  assert.match(workflow, /gdr-renter-experience\.css", "20261219-compare-clearall-mobile1"/);
});

test('assistant result analytics use actual loaded listing and verification fields', () => {
  assert.match(js, /const setAssistantAnalytics=\(rows,count\)=>/);
  assert.match(js, /Total matching/);
  assert.match(js, /Property verification:/);
  assert.match(js, /Listed rent range:/);
  assert.match(js, /Map-ready/);
  assert.match(js, /Owner verified:/);
  assert.match(css, /gdrx-assistant-analytics/);
  assert.match(css, /@media\(max-width:760px\)[\s\S]*?gdrx-analytics-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});


test('city-wide microphone searches discard stale form filters and the previous assistant request', () => {
  assert.match(js, /const autoSearch=!!\(options&&options\.autoSearch\)/);
  assert.match(js, /previous=autoSearch\?\{\}:\(state\.parsed\|\|\{\}\)/);
  assert.match(js, /if\(!mapMode\)\{\s*state\.parsed=null;/);
  assert.match(js, /resetKeys=\(broadAllListings\|\|broadHomes\|\|resetLocationFilters\)\?/);
  assert.match(js, /setValue\("renterMinBudgetPreset","",true\)/);
  assert.match(js, /setValue\("renterMaxBudgetPreset","",true\)/);
});

test('starting a new renter voice search clears the visible previous city and every old form filter', () => {
  const start = js.indexOf('function startVoice(target,lang){');
  const end = js.indexOf('function hideUpperAvailableRentalPanel', start);
  const voice = js.slice(start, end);
  assert.match(voice, /clearRenterSearchFilters\(\)/);
  assert.match(voice, /const locationField=\$\("renterSearchLocation"\)/);
  assert.match(voice, /locationField\.value=""/);
  assert.match(voice, /state\.parsed=null/);
  assert.match(js, /function clearRenterSearchFilters\(\)/);
});

test('all-property Hinglish requests tolerate common phrasing and clean the Ajay speech prefix before Singrauli', () => {
  const cases = [
    'Singrauli mein jitni bhi properties hain dikhao',
    'Singrauli me saari property mere ko show karo',
    'Singrauli me sari properties dikhao',
    'Singrauli all properties',
    'मुझे सिंगरौली मध्य प्रदेश में जितने भी प्रॉपर्टीज है दिखाओ',
    'ajay, Singrauli mein saari properties dikhao'
  ];
  for (const input of cases) {
    const parsed = parseRequest(input);
    assert.equal(parsed.location, 'Singrauli', input);
    assert.equal(parsed.stayType, '', input);
    assert.equal(parsed.bhk, '', input);
    assert.equal(parsed.furnishing, '', input);
  }
});

test('speech recognition replaces final segments by index instead of appending duplicate result events', () => {
  assert.match(js, /const finalSegments=\[\]/);
  assert.match(js, /for\(let i=0;i<e\.results\.length;i\+\+\)/);
  assert.match(js, /finalSegments\[i\]=value/);
  assert.match(js, /finalTranscript=finalSegments\.filter\(Boolean\)\.join\(" "\)/);
  assert.match(js, /transcriptField\.value=""/);
});

test('voice assistant replies in the language used by the speaker', () => {
  const start = js.indexOf('function detectReplyLanguage(raw){');
  const end = js.indexOf('function setValue', start);
  assert.ok(start >= 0 && end > start, 'voice response helpers are present');
  const helpers = vm.runInNewContext(js.slice(start, end) + '; ({detectReplyLanguage, assistantReply})');
  assert.equal(helpers.detectReplyLanguage('मुझे भोपाल में घर दिखाओ'), 'hi');
  assert.equal(helpers.detectReplyLanguage('Show available homes in Bhopal'), 'en');
  assert.match(helpers.assistantReply('hi', 3, 'सिंगरौली'), /मुझे 3 उपलब्ध/);
  assert.match(helpers.assistantReply('en', 2, 'Bhopal'), /I found 2 available/);
});
test('voice map search renders markers only once after its location is resolved', () => {
  const start = js.indexOf('const renderLoadedRows=()=>{');
  const end = js.indexOf('const describeCount=', start);
  assert.ok(start >= 0 && end > start);
  const render = js.slice(start, end);
  assert.ok(render.includes('if(!target){') && render.includes('showVoiceSearchResults'));
  assert.ok(mapVoice.includes('api.showVoiceSearchResults(rows,point,location)'));
});

test('GPS voice searches apply the requested radius and active assistant filters before querying', () => {
  const start = mapVoice.indexOf('if(intent.nearMe){');
  const end = mapVoice.indexOf('const position=await new Promise', start);
  assert.ok(start >= 0 && end > start);
  const nearby = mapVoice.slice(start, end);
  assert.ok(nearby.includes('setRenterSearchPreferences(state.prefs)'));
  assert.ok(nearby.includes('setRenterRadius(intent.radiusKm,true)'));
});

test('voice follow-up commands can explicitly clear active budget, BHK and furnishing filters', () => {
  assert.ok(mapVoice.includes('budget|rent') && mapVoice.includes('hatao'));
  assert.ok(mapVoice.includes('bhk|bedrooms?'));
  assert.ok(mapVoice.includes('furnishing'));
});

test('map assistant speaks responses and retains search context for follow-up filters', () => {
  assert.match(mapVoice, /speechSynthesis\.speak/);
  assert.match(mapVoice, /prefs=\{\.\.\.state\.prefs\}/);
  assert.match(mapVoice, /const intent=extractIntent\(raw\),location=intent\.location\|\|state\.city/);
  assert.match(mapVoice, /assistant\.searchAssistantListings\(\{\.\.\.state\.prefs,location\},raw,target\)/);
  assert.match(map, /GDRMapVoiceAssistant\.mount\(panel\)/);
});
test('map voice supports an explicit spoken search radius', () => {
  const p = parseRequest('2 BHK under 8000 near Patel Nagar within 3 km');
  assert.equal(p.radiusKm, 3);
});

test('production headers allow same-origin microphone permission for browser speech search', () => {
  const headers = fs.readFileSync('_headers', 'utf8');
  assert.match(headers, /microphone=\(self\)/);
  assert.doesNotMatch(headers, /microphone=\(\)/);
});


test('known monthly expense includes recurring charges only and excludes the one-time deposit', () => {
  const start = js.indexOf('function numericCompare(value){');
  const end = js.indexOf('\nfunction getCompareAvailability(', start);
  const helpers = vm.runInNewContext(js.slice(start, end) + '; getCompareMonthlyTotal');
  assert.equal(helpers({rent:8000,monthly_maintenance:500,security_deposit:25000}), 8500);
  assert.equal(helpers({rent:8000}), null);
  assert.equal(helpers({rent:8000,monthly_maintenance:500,other_monthly_charges:200}), 8700);
  assert.equal(helpers({rent:8000,monthly_maintenance:500,other_monthly_charges:null}), null);
  assert.equal(helpers({rent:8000,monthly_maintenance:500,other_monthly_charges:""}), null);
});

test('map search calls the live Supabase viewport RPC and enforces map bounds and radius', () => {
  assert.match(map, /get_available_map_properties_in_bounds/);
  assert.match(map, /p_south:/); assert.match(map, /p_north:/);
  assert.match(map, /p_radius_km:Number\(state\.radiusKm\)/);
  assert.match(map, /distanceKm\(center/);
  assert.match(map, /bounds\.contains/);
  assert.match(map, /Search this area/);
});
test('map results exclude occupied inventory and deduplicate property ids', () => {
  assert.match(map, /verification==="pending"&&status!=="pending"/);
  assert.match(map, /unique\.has\(String\(p\.id\)\)/);
  assert.match(mapMigration, /released_at is null/);
});
test('map GPS action centers the map before searching the selected viewport', () => {
  assert.match(map, /async function searchAtCoordinates\(lat,lng,label\)/);
  assert.match(map, /searchAtCoordinates,showVoiceSearchResults,usePreciseOwnerLocation/);
});

test('renter dashboard keeps Explore Map and Explore Nearby as separate actions', () => {
  assert.match(index, /id="renterExploreMapBtn"/);
  assert.match(index, /id="renterLiveNearbyBtn"/);
  assert.match(index, /<strong>Explore Nearby<\/strong>/);
  assert.match(map, /gdrMapActionsDelegated[\s\S]*?document\.addEventListener\("click",event=>\{[\s\S]*?closest\("#renterExploreMapBtn"\)/);
  assert.match(index, /gdrLiveNearbyActionsDelegated[\s\S]*?document\.addEventListener\("click",event=>\{[\s\S]*?closest\("#renterLiveNearbyBtn"\)/);
  assert.match(index, /closest\("#renterLiveNearbyStartBtn"\)/);
  assert.match(index, /function showPanel\(\)/);
  assert.doesNotMatch(map, /renterExploreMapBtn.*addEventListener\("click",openRenterMap\)/);
  assert.doesNotMatch(index, /action\.addEventListener\("click",event=>\{/);
});
test('renter dashboard keeps the Find a Home shortcut and working payment destination', () => {
  assert.match(index, /id="renterFindHomeBtn"/);
  assert.match(js, /fbtn\.addEventListener\("click",openFind\)/);
  assert.match(rentalSuite, /id="gdrRenterPaymentsAction"/);
  assert.match(rentalSuite, /openRenter\("payments"\)/);
});
test('renter dashboard final visual overrides provide readable hero and premium pastel actions', () => {
  assert.match(index, /gdr-renter-dashboard-visual-fix-v4/);
  assert.match(index, /renter-welcome-copy h3\{[\s\S]*?color:#fff!important/);
  assert.match(index, /#gdrRenterPaymentsAction\{[\s\S]*?background:linear-gradient\(135deg,#e5f5ff/);
  assert.match(index, /#gdrxSupport\{[\s\S]*?background:linear-gradient\(145deg,#f2fbf6/);
  assert.match(js, /We’re here to help with your rental journey/);
});


test('GDR Smart Finder greets renters as their personal assistant and searches the live public inventory', () => {
  assert.match(js, /Hello! मैं GDR Assistant हूँ — GharDekho का आपका personal assistant/);
  assert.match(js, /client\.rpc\("search_public_properties_for_assistant"/);
  assert.match(js, /searchAssistantListings\(p,raw\)/);
  assert.ok(js.includes('window.renderVoicePropertyResults(loadedRows)'));
  assert.doesNotMatch(js, /gdrx-assistant-property-card/);
  assert.match(js, /filterAssistantListings/);
});

test('database-backed assistant results include the area field while excluding occupied and unrelated-city listings', () => {
  const start = js.indexOf('function filterAssistantListings(rows,prefs){');
  const end = js.indexOf('\nasync function searchAssistantListings', start);
  assert.ok(start >= 0 && end > start, 'assistant listing filter is present');
  const helpers = vm.runInNewContext(js.slice(normalizeStart, start) + js.slice(start, end) + '; ({normalizeSearchText,filterAssistantListings})');
  const fixtures = [
    {id:'bhopal-1',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:6000},
    {id:'area-only-patel',area:'Patel Nagar',location:'Bhopal',address:'',pincode:'462022',latitude:23.2557,longitude:77.5021,status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:6500},
    {id:'area-only-indrapuri',area:'Indrapuri',location:'Bhopal',address:'',pincode:'462021',latitude:23.2518,longitude:77.4626,status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:7000},
    {id:'wrong-city',area:'Patel Nagar',location:'Bhopal',address:'Karol Bagh, Delhi',pincode:'110005',latitude:28.6450127,longitude:77.1692817,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000},
    {id:'occupied',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',status:'occupied',verification_status:'verified',owner_verified:true,listing_type:'home',rent:5000},
    {id:'singrauli',location:'Waidhan, Singrauli, Madhya Pradesh',address:'Waidhan, Singrauli',status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:5000}
  ];
  const bhopal = helpers.filterAssistantListings(fixtures,{location:'Patel Nagar Bhopal',stayType:'home'});
  assert.deepEqual(Array.from(bhopal,row=>row.id),['bhopal-1','area-only-patel']);
  const indrapuri = helpers.filterAssistantListings(fixtures,{location:'Indripuri Bhopal',stayType:'home'});
  assert.deepEqual(Array.from(indrapuri,row=>row.id),['area-only-indrapuri']);
  const singrauli = helpers.filterAssistantListings(fixtures,{location:'Singrauli',stayType:'home'});
  assert.deepEqual(Array.from(singrauli,row=>row.id),['singrauli']);
});

test('assistant district results can show a genuine listing without map coordinates', () => {
  const start = js.indexOf('function filterAssistantListings(rows,prefs){');
  const end = js.indexOf('\nasync function searchAssistantListings', start);
  const helpers = vm.runInNewContext(js.slice(normalizeStart, start) + js.slice(start, end) + '; filterAssistantListings');
  const rows = helpers([{id:'no-pin',location:'Vindhyanagar, Singrauli, Madhya Pradesh',address:'Vindhyanagar, Singrauli',status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',latitude:null,longitude:null}],{location:'Singrauli',stayType:'home'});
  assert.equal(rows.length,1);
});


test('dashboard initialization does not rescan the entire document for every DOM mutation', () => {
  assert.equal(js.includes('new MutationObserver(bind).observe(document.body'), false);
  assert.doesNotMatch(js, /__gdrAvailableRentalPanelObserver/);
  assert.ok(js.includes('scoreFrame=requestAnimationFrame(()=>{scoreFrame=0;applyManualScores();})'));
  assert.ok(js.includes('document.addEventListener("DOMContentLoaded",bind)'));
});

test('mobile Smart Finder property cards use a vertical layout with a readable three-action row', () => {
  assert.match(css, /#gdrxAssistantResults \.gdrx-assistant-property-card\{[\s\S]*?flex-direction:column!important/);
  assert.match(css, /grid-template-columns:repeat\(3,minmax\(0,1fr\)\)!important/);
  assert.match(css, /writing-mode:horizontal-tb!important/);
  assert.match(css, /overflow-wrap:normal!important/);
});


test('Renter Edit Profile is a single action below the main renter dashboard content', () => {
  const welcomeStart = index.indexOf('<div class="renter-welcome-card">');
  const actionsStart = index.indexOf('<div class="renter-dashboard-actions">', welcomeStart);
  const welcomeMarkup = index.slice(welcomeStart, actionsStart);
  const savedStart = index.indexOf('id="renterSavedPropertiesSection"');
  const editButton = index.indexOf('id="renterEditProfileBtn"');
  assert.ok(welcomeStart >= 0 && actionsStart > welcomeStart, 'renter welcome card is present');
  assert.doesNotMatch(welcomeMarkup, /renterEditProfileBtn/, 'Edit Profile is not inside the welcome card');
  assert.ok(savedStart >= 0 && editButton > savedStart, 'Edit Profile is positioned after the renter dashboard content');
  assert.equal((index.match(/id="renterEditProfileBtn"/g) || []).length, 1, 'only one Edit Profile button exists');
  assert.match(index, /getElementById\("renterEditProfileBtn"\)\?\.addEventListener\("click", openRenterProfileEditor\)/);
  assert.match(index, /getElementById\("renterProfileForm"\)\?\.addEventListener\("submit", saveRenterProfile\)/);
});

test('Renter dashboard action colors match the approved beige Map and forest-green Nearby palette', () => {
  assert.match(index, /#renterDashboard #renterExploreMapBtn[\s\S]*?background:#E8D8C3!important;border:1px solid #D5C1A8!important;color:#493A2B!important/);
  assert.match(index, /#renterDashboard #renterLiveNearbyBtn,[\s\S]*?background:#174B35!important;border:1px solid #103B2A!important;color:#fff!important/);
  assert.match(index, /#renterDashboard #renterLiveNearbyBtn:hover[\s\S]*?background:#103B2A!important/);
});

test('Renter welcome and account-edit cards remain responsive without replacing the existing profile editor', () => {
  assert.match(index, /Find a Home That Fits for You/);
  assert.match(index, /class="renter-account-edit-card"/);
  assert.match(index, /@media\(max-width:760px\)[\s\S]*?renter-account-edit-card\{align-items:stretch!important;flex-direction:column!important/);
  assert.match(index, /id="renterProfileEditor"/);
});


test('voice intent understands numeric, word-based and Hindi BHK requests', () => {
  const twoBhk = parseRequest('Mujhe Patel Nagar mein 2 BHK houses dikhao');
  assert.equal(twoBhk.bhk, '2');
  assert.equal(twoBhk.stayType, 'home');
  assert.equal(twoBhk.location, 'Patel Nagar');
  const twoBedroom = parseRequest('मुझे सिंगरौली में 2 बेडरूम घर दिखाओ');
  assert.equal(twoBedroom.bhk, '2');
  assert.equal(twoBedroom.stayType, 'home');
  const wordBhk = parseRequest('Show me two bedroom homes in Singrauli');
  assert.equal(wordBhk.bhk, '2');
  assert.equal(wordBhk.stayType, 'home');
});

test('location filters include Waidhan, Vindhyanagar and Singrauli spelling variants while rejecting distant false pins', () => {
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const parserStart = js.indexOf('function parseRequest(raw){', normalizerStart);
  assert.ok(normalizerStart >= 0 && parserStart > normalizerStart && filterEnd > filterStart);
  const helpers = vm.runInNewContext(js.slice(normalizerStart, parserStart) + js.slice(filterStart, filterEnd) + '; ({normalizeSearchText,filterAssistantListings})');
  const fixtures = [
    {id:'singrauli-core',location:'Rajmata Chun Kumari Stadium, Waidhan, Singrauli, Madhya Pradesh',latitude:24.0688,longitude:82.6255,bhk:2,status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:2588},
    {id:'vindhyanagar',location:'DAV Road, Vindhyanagar, Singrauli, Madhya Pradesh',latitude:null,longitude:null,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:6000},
    {id:'saved-spelling',location:'DAV Road Singruali',latitude:null,longitude:null,bhk:2,status:'pending',verification_status:'pending',owner_verified:false,listing_type:'home',rent:2626},
    {id:'waidhan-only',location:'Waidhan, Madhya Pradesh',latitude:24.0794,longitude:82.5731,bhk:3,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:2700},
    {id:'wrong-city',location:'Singrauli, Madhya Pradesh',latitude:28.6450,longitude:77.1692,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000},
    {id:'occupied',location:'Singrauli, Madhya Pradesh',latitude:24.07,longitude:82.62,bhk:2,status:'occupied',verification_status:'verified',owner_verified:true,listing_type:'home',rent:5000}
  ];
  const results = helpers.filterAssistantListings(fixtures,{location:'Singrauli',stayType:'home',bhk:'2'});
  assert.deepEqual(Array.from(results,row=>row.id),['singrauli-core','saved-spelling','vindhyanagar']);
});

test('Patel Nagar Bhopal returns available 2 BHK homes and excludes occupied homes and a Delhi pin', () => {
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const parserStart = js.indexOf('function parseRequest(raw){', normalizerStart);
  const helpers = vm.runInNewContext(js.slice(normalizerStart, parserStart) + js.slice(filterStart, filterEnd) + '; filterAssistantListings');
  const fixtures = [
    {id:'patel-pending',location:'Patel Nagar, Bhopal, Madhya Pradesh',latitude:23.2557,longitude:77.5021,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:6000},
    {id:'patel-verified',location:'Patel Nagar, Bhopal, Madhya Pradesh',latitude:23.2557,longitude:77.5021,bhk:2,status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:7777},
    {id:'patel-delhi-pin',location:'Patel Nagar, Bhopal, Madhya Pradesh',latitude:28.6450,longitude:77.1692,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000},
    {id:'patel-occupied',location:'Patel Nagar, Bhopal, Madhya Pradesh',latitude:23.2557,longitude:77.5021,bhk:2,status:'occupied',verification_status:'verified',owner_verified:true,listing_type:'home',rent:5000},
    {id:'patel-hostel',location:'Patel Nagar, Bhopal, Madhya Pradesh',latitude:23.2557,longitude:77.5021,bhk:null,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'hostel',available_beds:10,rent:8000}
  ];
  const results = helpers(fixtures,{location:'Patel Nagar Bhopal',stayType:'home',bhk:'2'});
  assert.deepEqual(Array.from(results,row=>row.id),['patel-pending','patel-verified']);
});

test('voice results reuse the Available Rental Properties renderer instead of duplicate assistant cards', () => {
  const start=js.indexOf('async function searchAssistantListings(prefs,raw,target){');
  const end=js.indexOf('function parseRequest(raw){',start);
  const search=js.slice(start,end);
  assert.ok(start>=0&&end>start);
  assert.match(search,/window\.renderVoicePropertyResults\(loadedRows\)/);
  assert.match(search,/propertiesSection/);
  assert.match(search,/propertiesContainer/);
  assert.match(search,/gdrVoiceInventorySummary/);
  assert.match(search,/section\.scrollIntoView\(\{behavior:window\.matchMedia&&window\.matchMedia\("\(prefers-reduced-motion: reduce\)"\)\.matches\?"auto":"smooth",block:"start"\}\)/);
  assert.doesNotMatch(search,/gdrx-assistant-property-card/);
});

test('map voice responses identify the actual Available Rental Properties section', () => {
  assert.match(mapVoice,/Available Rental Properties below/);
  assert.match(mapVoice,/assistant\.searchAssistantListings\(\{\.\.\.state\.prefs,location\},raw,target\)/);
});


test('configuration-based BHK matching is exact and does not classify 1 RK as 1 BHK', () => {
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  assert.ok(normalizerStart >= 0 && filterStart > normalizerStart && filterEnd > filterStart);
  const helpers = vm.runInNewContext(js.slice(normalizerStart, filterStart) + js.slice(filterStart, filterEnd) + '; filterAssistantListings');
  const fixtures = [
    {id:'configured-2bhk',location:'Patel Nagar, Bhopal',configuration:'2 BHK',bhk:null,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000},
    {id:'one-rk',location:'Patel Nagar, Bhopal',configuration:'1 RK',bhk:1,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:4000},
    {id:'missing-configuration',location:'Patel Nagar, Bhopal',configuration:null,bhk:null,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:5000}
  ];
  const twoBhk = helpers(fixtures,{location:'Patel Nagar',stayType:'home',bhk:'2'});
  assert.deepEqual(Array.from(twoBhk,row=>row.id),['configured-2bhk']);
  const oneBhk = helpers(fixtures,{location:'Patel Nagar',stayType:'home',bhk:'1'});
  assert.deepEqual(Array.from(oneBhk,row=>row.id),[]);
});

test('Singrauli city search uses the structured 486xxx PIN when a valid locality has no city text or nearby coordinates', () => {
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  const helpers = vm.runInNewContext(js.slice(normalizerStart, filterStart) + js.slice(filterStart, filterEnd) + '; filterAssistantListings');
  const fixtures = [
    {id:'remote-singrauli-pin',location:'Shakti Nagar',address:'Shakti Nagar',pincode:'486885',latitude:24.95,longitude:82.62,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:6500},
    {id:'wrong-delhi-pin',location:'Singrauli, Madhya Pradesh',pincode:'110005',latitude:28.645,longitude:77.169,bhk:2,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000}
  ];
  const results = helpers(fixtures,{location:'Singrauli',stayType:'home',bhk:'2'});
  assert.deepEqual(Array.from(results,row=>row.id),['remote-singrauli-pin']);
});

// CI executes these live-search regression cases before production deployment.


test('Singrauli city-wide search includes the wider district area while excluding occupied homes', () => {
  assert.match(js, /singrauli:\{center:\[24\.0724946,82\.6246537\],radiusKm:120/);
  assert.match(js, /const unavailable=\["occupied","rejected","removed","deleted","unavailable","released"\]/);
  assert.match(js, /verification==="verified"&&row\.owner_verified===true/);
});


test('Hindi city-first all-property request in Singrauli resolves the city and clears accidental filters', () => {
  const examples = [
    ['सिंगरौली में जितनी भी प्रॉपर्टीज है मुझे', ''],
    ['सिंगरौली में जितनी भी प्रॉपर्टीज हैं मुझे दिखाओ', ''],
    ['मुझे सिंगरौली में सभी प्रॉपर्टीज दिखाओ', ''],
    ['सिंगरौली में जितने भी घर हैं दिखाओ', 'home']
  ];
  for (const [phrase, expectedStayType] of examples) {
    const parsed = parseRequest(phrase);
    assert.equal(parsed.location, 'Singrauli', phrase);
    assert.equal(parsed.stayType, expectedStayType, phrase);
    assert.equal(parsed.bhk, '', phrase);
    assert.equal(parsed.maxBudget, '', phrase);
    assert.equal(parsed.propertyType, '', phrase);
  }
});

test('Hindi city-first locality searches retain the locality while stripping all-property wording', () => {
  const parsed = parseRequest('भोपाल में पटेल नगर की जितनी भी प्रॉपर्टीज हैं मुझे दिखाओ');
  assert.equal(parsed.location, 'पटेल नगर, भोपाल');
  assert.equal(parsed.stayType, '');
});


test('Hindi request "भोपाल पटेल नगर में जितनी प्रॉपर्टीज है दिखाओ" resolves to Patel Nagar, Bhopal', () => {
  const p = parseRequest('भोपाल पटेल नगर में जितनी प्रॉपर्टीज है दिखाओ');
  assert.equal(p.location, 'patel nagar, Bhopal');
  assert.equal(p.stayType, '');
});

test('Patel Nagar Bhopal assistant search returns only real available records with accurate coordinates', () => {
  const filterStart = js.indexOf('function normalizedPropertyBhk(row){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  assert.ok(filterStart >= 0 && filterEnd > filterStart, 'shared inventory filter is present');
  const helpers = vm.runInNewContext(
    js.slice(normalizeStart, start) +
    js.slice(start, end) +
    js.slice(filterStart, filterEnd) +
    '; ({parseRequest,filterAssistantListings})'
  );
  const intent = helpers.parseRequest('भोपाल पटेल नगर में जितनी प्रॉपर्टीज है दिखाओ');
  const inventory = [
    {id:'patel-pending-home',title:'liitle one house',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',latitude:23.2557212,longitude:77.5021024,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'home',rent:7000},
    {id:'patel-pending-hostel',title:'dwivedi house ji',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',latitude:23.2557212,longitude:77.5021024,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'hostel',available_beds:24,rent:8000},
    {id:'patel-verified-home',title:'om house',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',latitude:23.2557212,longitude:77.5021024,status:'verified',verification_status:'verified',owner_verified:true,listing_type:'home',rent:9000},
    {id:'wrong-delhi-coordinate',title:'Lalu bhai home',location:'Patel Nagar, Bhopal, Madhya Pradesh',address:'Patel Nagar, Bhopal',latitude:28.6450127,longitude:77.1692817,status:'pending',verification_status:'pending',owner_verified:true,listing_type:'hostel',available_beds:7,rent:7000},
    {id:'occupied-patel-home',title:'occupied home',location:'Patel Nagar, Bhopal',latitude:23.2557212,longitude:77.5021024,status:'occupied',verification_status:'verified',owner_verified:true,listing_type:'home',rent:7000}
  ];
  const rows = helpers.filterAssistantListings(inventory,{location:intent.location});
  assert.deepEqual(Array.from(rows,row=>row.id),['patel-pending-home','patel-pending-hostel','patel-verified-home']);
});


test('premium compare studio exposes add, replace, nearby discovery and comparison actions', () => {
  assert.match(js, /function getNearbyCompareProperties\(exceptIndex\)/);
  assert.match(js, /function addCompareProperty\(p\)/);
  assert.match(js, /function openCompareStudio\(\)/);
  assert.match(js, /function showReplaceOptions\(index,options\)/);
  assert.match(js, /gdrxCompareNow/);
  assert.match(js, /gdrxCompareNearby/);
  assert.match(js, /gdrxCompareStudio/);
  assert.match(js, /sessionStorage\.setItem\("gdrxCompareHomes"/);
});
test('map compare action has a dedicated premium button class', () => {
  assert.match(map, /gdr-map-compare-btn/);
});

test('comparison insights use measurable fields and never invent an overall winner', () => {
  assert.match(js, /GharDekho Comparison Insights/);
  assert.match(js, /Lowest monthly rent/);
  assert.match(js, /Lowest known monthly expense/);
  assert.match(js, /Most listed amenities/);
  assert.match(js, /Best furnishing match/);
  assert.doesNotMatch(js, /Best overall value|equal-weight ranking/);
  assert.match(js, /Security deposits are one-time charges and are excluded from monthly expenses/);
});

test('Live and legacy Explore Nearby exclude occupied homes from available-home counts', () => {
  const liveStart = index.indexOf('async function performRefresh(');
  const liveEnd = index.indexOf('async function refreshAtLocation', liveStart);
  assert.ok(liveStart >= 0 && liveEnd > liveStart, 'Live Nearby refresh is present');
  const live = index.slice(liveStart, liveEnd);
  assert.match(live, /!\["occupied","rejected","removed","deleted","unavailable"\]\.includes\(String\(row\.status\|\|""\)\.trim\(\)\.toLowerCase\(\)\)/);

  const legacyStart = core.indexOf('async function loadRenterNearbyHomes()');
  const legacyEnd = core.indexOf('function bindRenterSavedPropertiesShortcut', legacyStart);
  assert.ok(legacyStart >= 0 && legacyEnd > legacyStart, 'legacy Explore Nearby loader is present');
  const legacy = core.slice(legacyStart, legacyEnd);
  assert.match(legacy, /const status = String\(property\.status \|\| ""\)\.trim\(\)\.toLowerCase\(\)/);
  assert.match(legacy, /\["occupied", "rejected", "removed", "deleted", "unavailable"\]\.includes\(status\)/);
});

test('city-wide map search displays pending listings with an explicit verification caveat', () => {
  assert.match(map, /rental listing found in/);
  assert.match(map, /New\/pending listings are visible but are not verified by GDR/);
  assert.match(map, /Occupied listings are excluded/);
});

test('all three homepage search buttons use a typed city before falling back to GPS', () => {
  assert.match(core, /async function resolveTypedSearchLocation\(query\)/);

  const nearStart = core.indexOf('async function findPropertiesNearMe()');
  const nearEnd = core.indexOf('function calculateDistanceKm', nearStart);
  assert.ok(nearStart >= 0 && nearEnd > nearStart, 'Find Near Me search flow is present');
  const near = core.slice(nearStart, nearEnd);
  assert.match(near, /const typedLocation = String\(document\.getElementById\("locationInput"\)/);
  assert.match(near, /resolveTypedSearchLocation\(typedLocation\)/);
  assert.match(near, /searchNearbyAt\(point\.latitude, point\.longitude, point\.label\)/);
  assert.match(near, /getCurrentPosition/);

  const liveStart = core.indexOf('function startLiveNearby()');
  const liveEnd = core.indexOf('function showNoNearbyPropertiesPopup', liveStart);
  assert.ok(liveStart >= 0 && liveEnd > liveStart, 'Live Nearby search flow is present');
  const live = core.slice(liveStart, liveEnd);
  assert.match(live, /liveNearbySearchMode/);
  assert.match(live, /resolveTypedSearchLocation\(typedLocation\)/);
  assert.match(live, /Number\(document\.getElementById\("radiusSelect"\)\?\.value \|\| 5\)/);
  assert.match(core, /radiusOverride = null/);
});

test('unverified pending PG leads with zero or unknown beds remain visible, but verified empty PGs stay hidden', () => {
  const normalizerStart = js.indexOf('function normalizeSearchText(value){');
  const filterStart = js.indexOf('function filterAssistantListings(rows,prefs){');
  const filterEnd = js.indexOf('async function searchAssistantListings', filterStart);
  assert.ok(normalizerStart >= 0 && filterStart > normalizerStart && filterEnd > filterStart);
  const helper = vm.runInNewContext(js.slice(normalizerStart, filterStart) + js.slice(filterStart, filterEnd) + '; filterAssistantListings');
  const rows = helper([
    {id:'pending-zero-bed-pg',location:'Indore, Madhya Pradesh',status:'pending',verification_status:'pending',owner_verified:false,listing_type:'pg',available_beds:0,rent:5000},
    {id:'pending-unknown-bed-hostel',location:'Indore, Madhya Pradesh',status:'pending',verification_status:'pending',owner_verified:false,listing_type:'hostel',available_beds:null,rent:6000},
    {id:'verified-zero-bed-pg',location:'Indore, Madhya Pradesh',status:'verified',verification_status:'verified',owner_verified:true,listing_type:'pg',available_beds:0,rent:7000},
    {id:'occupied-pg',location:'Indore, Madhya Pradesh',status:'occupied',verification_status:'verified',owner_verified:true,listing_type:'pg',available_beds:5,rent:7000}
  ],{location:'Indore'});
  assert.deepEqual(Array.from(rows,row=>row.id),['pending-zero-bed-pg','pending-unknown-bed-hostel']);
  assert.match(core,/Not verified by GDR/);
  assert.match(core,/Availability not confirmed/);
  assert.match(core,/get_available_owner_contact_for_property/);
  assert.match(map,/Availability unconfirmed/);
  assert.match(map,/safeForDirectContact/);
  assert.match(pendingUnverifiedListingsMigration,/p\.status = ''pending'' and p\.verification_status = ''pending''/);
  assert.match(pendingUnverifiedListingsMigration,/search_public_properties_for_assistant/);
  assert.match(pendingUnverifiedListingsMigration,/get_available_map_properties_in_bounds/);
});


test('renter map has no automatic non-property nearby POI layer or loading overlay', () => {
  const start = map.indexOf('function initRenterMap(){');
  const end = map.indexOf('\n  function ensureMapVoiceAssistant', start);
  assert.ok(start >= 0 && end > start, 'renter map initializer is present');
  assert.doesNotMatch(map.slice(start,end), /addAutomaticNearbyPlaces/);
  assert.match(map, /loadRenterInventory:fetchInventory/);
  assert.match(map, /getRenterRadius:\(\)=>state\.radiusKm/);
});
test('mobile map property preview has an accessible 44px close icon and three action buttons', () => {
  assert.match(map, /gdr-map-preview-titlebar/);
  assert.match(map, /aria-label","Close property preview"/);
  assert.match(mapCss, /\.gdr-map-dismiss-btn\{[^}]*min-height:44px/s);
  assert.match(mapCss, /\.gdr-map-preview-actions\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)/s);
});


test('mobile comparison Clear All remains one-line, compact and secondary to Compare now', () => {
  assert.match(js, /id="gdrxCompareClear"[^>]*aria-label="Clear all selected properties"/);
  assert.match(js, /class="gdrx-clear-all-icon"/);
  assert.match(css, /GDR_COMPARE_CLEAR_ALL_MOBILE_V1/);
  assert.match(css, /\.gdrx-compare-tray \.gdrx-tray-actions\{[^}]*flex:0 0 auto!important/s);
  assert.match(css, /\.gdrx-compare-tray #gdrxCompareClear\{[^}]*min-width:94px!important/s);
  assert.match(css, /\.gdrx-compare-tray #gdrxCompareClear\{[^}]*white-space:nowrap!important/s);
  assert.match(css, /\.gdrx-compare-tray #gdrxCompareClear\{\s*min-width:92px!important;/);
  assert.match(css, /\.gdrx-compare-tray #gdrxCompareClear\{\s*min-width:88px!important;/);
  assert.match(css, /\.gdrx-compare-tray #gdrxCompareClear\{[^}]*white-space:nowrap!important/s);
});
