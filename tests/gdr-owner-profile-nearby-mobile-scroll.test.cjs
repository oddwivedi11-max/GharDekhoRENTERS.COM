const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const rental=read("assets/gdr-rental-suite-v2.js");
const css=read("assets/gdr-property-studio.css");
const ownerCss=read("assets/gdr-owner-command-center.css");
const renterExperience=read("assets/gdr-renter-experience.js");
const currentRenters=read("assets/gdr-owner-current-renters-dashboard.js");
const html=read("index.html");
const workflow=read(".github/workflows/deploy-cloudflare.yml");

test("Nearby Properties is a separate dashboard action; Edit Profile stays in its original profile card",()=>{
 const start=rental.indexOf("function addOwnerNearbyAction(){");
 const end=rental.indexOf("\nfunction removeDuplicateReportButtons(){",start);
 assert.ok(start>=0&&end>start);
 const fn=rental.slice(start,end);
 assert.match(fn,/\.owner-dashboard-quick-grid/);
 assert.match(fn,/gdr-owner-nearby-entry/);
 assert.match(fn,/grid\.appendChild\(card\)/);
 assert.match(fn,/button\.parentElement!==card\)card\.appendChild\(button\)/);
 assert.match(fn,/openOwnerNearbyMap/);
 assert.match(fn,/button\.dataset\.gdrNearbyBound/);
 assert.doesNotMatch(fn,/owner-profile-card|gdr-owner-profile-actions|ownerEditProfileBtn|gdrOwnerReportProblem/);
 assert.doesNotMatch(fn,/insertBefore\(card/);
});

test("Retired Report a Problem tile is removed only inside Owner Dashboard",()=>{
 assert.match(rental,/function removeDuplicateReportButtons\(\)/);
 assert.match(rental,/var scope=\$\("#ownerDashboard"\)/);
 assert.match(rental,/var selector="#gdrxSupport,#gdrOwnerReportProblem,\[data-owner-report-problem\]"/);
 assert.match(rental,/scope\.querySelectorAll\(selector\)/);
 assert.doesNotMatch(rental,/querySelectorAll\("\*"\)/);
 const start=rental.indexOf("function removeDuplicateReportButtons()");
 const end=rental.indexOf("function boot()",start);
 const removal=rental.slice(start,end);
 assert.doesNotMatch(removal,/\.innerText/);
 assert.match(rental,/parent\.textContent/);
 assert.match(rental,/target\.remove\(\)/);
 assert.match(renterExperience,/function addSupport\(\)/);
 assert.match(renterExperience,/b\.id="gdrxSupport"/);
 assert.match(html,/Need help/);
 assert.match(html,/or want to get/);
 assert.doesNotMatch(rental,/selector==="#renterDashboard"/);
});

test("Owner Profile Edit Profile is not moved, removed, or expanded by the Nearby controller",()=>{
 assert.match(html,/id="ownerEditProfileBtn"/);
 assert.doesNotMatch(rental,/actions\.appendChild\(edit\)/);
 assert.doesNotMatch(rental,/ownerEditProfileBtn/);
 assert.doesNotMatch(css,/gdr-owner-profile-actions|gdrOwnerReportProblem/);
});

test("Owner property gallery and dashboard use native touch scrolling",()=>{
 assert.match(css,/\.gdr-property-detail-thumbs\{[^}]*overflow-x:auto/);
 assert.match(css,/\.gdr-property-detail-thumbs\{[^}]*touch-action:pan-x pan-y/);
 assert.match(css,/#gdrPropertyStudio \.gdr-studio-photo-grid\{[\s\S]*?overflow-x:auto!important/);
 assert.match(css,/#ownerDashboard #ownerPropertiesContainer\.owner-properties-grid\{[\s\S]*?overflow-x:auto!important/);
 assert.match(css,/scroll-snap-type:x mandatory/);
 assert.match(css,/touch-action:pan-x pan-y!important/);
 assert.match(css,/-webkit-overflow-scrolling:touch!important/);
});

test("Nearby Properties has a premium standalone dashboard action style",()=>{
 assert.match(ownerCss,/gdr-owner-nearby-entry/);
 assert.match(ownerCss,/gdr-owner-nearby-entry #gdrOwnerNearbyOpen/);
 assert.doesNotMatch(ownerCss,/gdr-owner-profile-actions/);
});

test("Deployment versions corrected owner/map/gallery assets and runs regression coverage",()=>{
 assert.match(workflow,/gdr-rental-suite-v2\.js", "20261210-report-action-regex-fix1"/);
 assert.ok(workflow.includes('("gdr-map-experience.js", "20261211-citywide-search-status-nearby-accuracy1")'));
 assert.ok(workflow.includes('("gdr-property-studio.js", "20261211-hostel-beds-auto-normalize1")'));
 assert.ok(workflow.includes('("gdr-property-studio.css", "20261211-owner-stepper-tabs1")'));
 assert.match(workflow,/gdr-owner-property-filters\.test\.cjs/);
 assert.match(workflow,/gdr-owner-profile-nearby-mobile-scroll\.test\.cjs/);
});

test("Owner home restores only the dedicated Nearby Properties action and keeps profile details collapsed until Edit Profile",()=>{
 assert.ok(ownerCss.includes("#ownerDashboard.gdr-owner-mode-home>.owner-dashboard-quick-grid{"));
 assert.ok(ownerCss.includes("display:grid!important;grid-template-columns:minmax(0,1fr)!important"));
 assert.ok(ownerCss.includes("#ownerDashboard.gdr-owner-mode-home>.owner-dashboard-quick-grid>:not(.gdr-owner-nearby-entry)"));
 assert.ok(ownerCss.includes("#ownerDashboard.gdr-owner-mode-home>.owner-profile-card>.renter-profile-grid"));
 assert.ok(ownerCss.includes("display:none!important"));
 assert.match(html,/id="ownerEditProfileBtn"/);
 assert.match(html,/id="ownerProfileEditor"/);
});
test("Retired Owner Report a Problem cleanup uses targeted selectors without a full DOM scan",()=>{
 assert.ok(rental.includes('var scope=$("#ownerDashboard")'));
 assert.ok(rental.includes('var selector="#gdrxSupport,#gdrOwnerReportProblem,[data-owner-report-problem]"'));
 assert.ok(rental.includes("scope.querySelectorAll(selector)"));
 assert.ok(!rental.includes('querySelectorAll("*")'));
 const start=rental.indexOf("function removeDuplicateReportButtons()");
 const end=rental.indexOf("function boot()",start);
 const removal=rental.slice(start,end);
 assert.ok(!removal.includes(".innerText"));
 assert.ok(rental.includes("if(!node.isConnected)return;"));
 assert.ok(rental.includes("target.remove()"));
});

test("Current Renters workspace has a premium tenancy snapshot, structured quick guide and responsive empty state",()=>{
 assert.match(currentRenters,/gdr-ocr-brandtag/);
 assert.match(currentRenters,/LIVE ACCOUNT SUMMARY/);
 assert.match(currentRenters,/gdr-ocr-stat-top/);
 assert.match(currentRenters,/gdr-ocr-side-metrics/);
 assert.match(currentRenters,/gdrOcrSideRenters/);
 assert.match(currentRenters,/gdrOcrSideExpected/);
 assert.match(currentRenters,/Manage every tenancy with confidence/);
 assert.match(currentRenters,/Review renter details/);
 assert.match(currentRenters,/Record rent received/);
 assert.match(currentRenters,/Manage charges and due dates/);
 assert.match(currentRenters,/#gdrOwnerCurrentRentersPage \.gdr-ocr-list \.gd-renter-empty/);
 assert.match(currentRenters,/@media\(max-width:700px\)/);
 assert.match(currentRenters,/Only properties with an active rental record are counted as occupied/);
});
