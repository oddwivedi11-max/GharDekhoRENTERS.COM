const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"..");
const read=p=>fs.readFileSync(path.join(root,p),"utf8");
const indexHtml=read("index.html");
const newWorkflowSource=read(".github/workflows/deploy-cloudflare.yml");
const payments=read("assets/gdr-owner-payments.js");
const paymentsCss=read("assets/gdr-owner-payments.css");
const renter=read("assets/gdr-owner-renter-page.js");
const renters=read("assets/gdr-owner-current-renters-dashboard.js");
const controller=read("assets/gdr-owner-command-center-hotfix.js");
const ownerCss=read("assets/gdr-owner-command-center.css");
const rental=read("assets/gdr-rental-suite.js");
const patch=read("scripts/patch-owner-dashboard-refresh.py");
const core=read("assets/gdr-main-core.js");
const studio=read("assets/gdr-property-studio.js");
const studioCss=read("assets/gdr-property-studio.css");
const chargeMigration=read("supabase/migrations/20261105170651_add_occupancy_charge_description.sql");

test("My Payments loads owner-scoped active charges and links them to active renter/property records",()=>{
 assert.match(payments,/from\("occupancy_charges"\)/);
 assert.match(payments,/\.eq\("owner_id",owner\.id\)/);
 assert.match(payments,/occupancy_id/);
 assert.match(payments,/Applicable renter \/ property/);
 assert.match(payments,/saveCharge/);
});

test("Additional charges have name, description, amount, frequency, due day, and owner association",()=>{
 for(const token of ['name="title"','name="description"','name="amount"','name="frequency"','name="occupancy_id"','owner_id:owner.id'])assert.ok(payments.includes(token),token);
 assert.match(payments,/Total monthly payable/);
 assert.match(payments,/Base monthly rent/);
 assert.match(payments,/Additional monthly charges/);
 assert.match(payments,/payments\.filter\(p=>p\.status==="paid"\)/);
});

test("Renter profile never leaves move-out or additional-charge data in permanent Loading state",()=>{
 assert.match(renter,/async function loadMoveOut\(row\)[\s\S]*?catch\(error\)[\s\S]*?value\.textContent="Unavailable"/);
 assert.match(renter,/async function loadCharges\(row\)[\s\S]*?catch\(error\)[\s\S]*?Additional charges could not be loaded/);
 assert.match(renter,/description:description\|\|null/);
 assert.match(renter,/chargeSaving/);
});

test("Current Renters always releases its busy guard and restores previous page overflow",()=>{
 assert.match(renters,/finally\s*\{\s*busy = false;/);
 assert.match(renters,/previousBodyOverflow/);
 assert.match(renters,/page\.scrollTop = 0/);
 assert.match(renters,/\.gdr-ocr-shell[\s\S]*?min-height/);
});

test("Owner Nearby Properties has one dashboard entry point and is hidden inside Properties and Visits modules",()=>{
 assert.doesNotMatch(controller,/data-gdr-module="nearby"/);
 assert.match(rental,/function addOwnerNearbyAction\(\)/);
 assert.match(ownerCss,/gdr-owner-mode-properties>#gdrOwnerNearbyCard/);
 assert.match(ownerCss,/gdr-owner-mode-visits>#gdrOwnerNearbyCard/);
});

test("Property card action patch prevents file picker label activation and event bubbling",()=>{
 assert.match(patch,/prevent property action clicks from bubbling into image\/file controls/);
 assert.match(patch,/e\.preventDefault\(\); e\.stopPropagation\(\); e\.stopImmediatePropagation\(\)/);
});

test("Owner property images are constrained and My Properties remains naturally scrollable",()=>{
 assert.ok(ownerCss.includes("#ownerDashboard{height:auto!important;min-height:0!important;max-height:none!important;overflow:visible!important;"));
 assert.match(ownerCss,/owner-property-photo img\{display:block;width:100%;height:100%;min-height:0;max-height:260px;object-fit:cover\}/);
 assert.match(ownerCss,/@media\(max-width:680px\)/);
});

test("Charge description schema change is additive and bounded",()=>{
 assert.match(chargeMigration,/add column if not exists description text/i);
 assert.match(chargeMigration,/length\(description\) <= 500/);
 assert.doesNotMatch(chargeMigration,/drop column|delete from|truncate/i);
});


test("Owner Analytics paginates owner-scoped data and includes active recurring tenancy charges",()=>{
 assert.match(controller,/async function readAllInsightRows\(queryFactory,label\)/);
 assert.match(controller,/\.range\(offset,offset\+INSIGHT_PAGE_SIZE-1\)/);
 assert.match(controller,/loadInsightRows\(\(\)=>client\.from\("occupancy_charges"\)/);
 assert.match(controller,/monthlyCharges/);
 assert.doesNotMatch(controller,/\.limit\((?:200|300)\)/);
});


test("My Payments pages all owner data, renders small batches and signs only visible proof links",()=>{
 assert.match(payments,/async function fetchAllPaymentRows\(queryFactory,label\)/);
 assert.match(payments,/\.range\(offset,offset\+PAYMENT_PAGE_SIZE-1\)/);
 assert.doesNotMatch(payments,/\.limit\(250\)/);
 assert.match(payments,/recordsDisplayLimit=50/);
 assert.match(payments,/data-load-more/);
 assert.match(payments,/root\.querySelector\("\[data-load-more\]"\)/);
 assert.match(payments,/async function loadVisibleProofs\(\)/);
});

test("Owner Payments returns to the dashboard and uses the blue 3D return control",()=>{
 assert.match(payments,/function close\(\)[\s\S]*?dash\.scrollIntoView\(\{behavior:"smooth",block:"start"\}\)/);
 assert.match(payments,/gdrPayClose/);
 assert.match(paymentsCss,/#gdrPaymentsPage \.gdr-pay-header--minimal \.gdr-pay-close\{[\s\S]*?background:linear-gradient/);
 assert.match(paymentsCss,/gdr-pay-header--minimal \.gdr-pay-close:active/);
});


test("Mobile owner payment header keeps Back to Dashboard clear of the payment tabs",()=>{
 const mobileHeaderPatch=paymentsCss.slice(paymentsCss.lastIndexOf("/* Mobile payment header layout fix: keep Back to Dashboard in normal flow. */"));
 assert.ok(mobileHeaderPatch.length>0,"mobile header override must exist");
 for(const token of [
  "flex-direction:column!important;",
  "min-height:0!important;",
  "height:auto!important;",
  "position:static!important;",
  "max-width:100%!important;",
  "display:inline!important;",
  "#gdrPaymentsPage .gdr-pay-tabs{",
  "position:relative!important;"
 ])assert.ok(mobileHeaderPatch.includes(token),token);
});


test("Saving UPI settings exits the form and shows a submitted state on the overview",()=>{
 const start=payments.indexOf("async function saveSettings(e){");
 const end=payments.indexOf("async function verify(id,decision){",start);
 const save=payments.slice(start,end);
 assert.ok(start>=0&&end>start,"saveSettings must be present");
 assert.match(save,/valid UPI ID or upload a working UPI QR code/);
 assert.match(save,/tab="overview"/);
 assert.match(save,/await load\(\)/);
 assert.match(save,/Payment details submitted successfully/);
 assert.match(save,/settings=\[\.\.\.settings\.filter/);
});

test("Mobile payment workspace keeps header, property cards, tabs and Add Charge in separate visible rows",()=>{
 const responsive=paymentsCss.slice(paymentsCss.lastIndexOf("/* Responsive payment workspace redesign:"));
 assert.ok(responsive.length>0,"responsive payment workspace overrides must exist");
 for(const token of [
  "flex-direction:column!important;",
  "position:static!important;",
  "grid-template-columns:repeat(3,minmax(0,1fr))!important;",
  "#gdrPaymentsPage #gdrPayAddCharge{",
  "width:100%!important;",
  "#gdrPaymentsPage .gdr-pay-property{",
  "grid-template-columns:40px minmax(0,1fr)!important;",
  "#gdrPaymentsPage .gdr-pay-charge-actions{"
 ])assert.ok(responsive.includes(token),token);
 assert.doesNotMatch(payments,/id="gdrPayAddCharge"[^>]*disabled/);
});


test("Mobile Edit Property keeps the form scrollable and actions after the photo fields",()=>{
 const marker='<style id="gdr-property-editor-mobile-flow-v1">';
 const markerAt=indexHtml.lastIndexOf(marker);
 assert.ok(markerAt>=0,"latest mobile editor override must be present");
 assert.ok(markerAt>indexHtml.lastIndexOf("ghardekho-property-editor-interaction-fix-v23"),"the final mobile flow override must win over older sticky rules");
 const mobileFlow=indexHtml.slice(markerAt);
 for(const token of [
  "#propertyEditor.active .gd-property-editor-card{",
  "display:flex!important;",
  "flex-direction:column!important;",
  "#propertyEditor.active #propertyEditorForm{",
  "overflow-y:auto!important;",
  "#propertyEditor.active .gd-editor-actions{",
  "position:static!important;",
  "#propertyEditor.active .gd-editor-actions button{",
  "#propertyEditor.active #editPropertyImageName{"
 ])assert.ok(mobileFlow.includes(token),token);
 const actionsAt=mobileFlow.indexOf("#propertyEditor.active .gd-editor-actions{");
 const actionsEnd=mobileFlow.indexOf("}",actionsAt);
 const actionsBlock=mobileFlow.slice(actionsAt,actionsEnd);
 assert.match(actionsBlock,/position:static!important;/);
 assert.doesNotMatch(actionsBlock,/position:sticky!important/);
 assert.match(mobileFlow,/overscroll-behavior:contain!important;/);
});


test("Cloudflare production verifier accepts the versioned main bundle from root, index or login HTML",()=>{
 const ref='grep -Fq "gdr-main-core.js?v=$MAIN_CORE_VERSION" /tmp/gdr-live-root.html';
 const updatedCheck='if ! grep -Fq "gdr-main-core.js?v=$MAIN_CORE_VERSION" /tmp/gdr-live-root.html && ! grep -Fq "gdr-main-core.js?v=$MAIN_CORE_VERSION" /tmp/gdr-live-index.html; then';
 assert.ok(newWorkflowSource.includes(updatedCheck));
});


test("My Properties inventory is paginated, owner-scoped, ordered consistently and excludes archived listings",()=>{
 assert.match(core,/async function readOwnerInventoryPages\(queryFactory,\s*label\)/);
 assert.match(core,/\.range\(offset, offset \+ OWNER_INVENTORY_PAGE_SIZE - 1\)/);
 assert.match(core,/\.eq\("owner_id", ownerId\)/);
 assert.match(core,/\.is\("deleted_at", null\)/);
 assert.match(core,/\.order\("created_at", \{ ascending: false \}\)\s*\.order\("id", \{ ascending: false \}\)/);
 assert.match(core,/supabaseClient\.rpc\("get_my_owner_properties"\)/);
 assert.match(core,/Direct owner inventory query failed|secure owner inventory RPC/i);
});

test("Owner portfolio metrics and verification labels are derived from saved property fields",()=>{
 assert.match(core,/rows.filter\(property => String\(property\.verification_status \|\| ""\)\.toLowerCase\(\) === "pending"\)/);
 assert.match(core,/rows.filter\(property => String\(property\.verification_status \|\| ""\)\.toLowerCase\(\) === "verified"\)/);
 assert.match(core,/property\.verification_status/);
 assert.match(core,/Verified by GDR/);
 assert.match(core,/Pending GDR verification/);
 assert.match(core,/Verification status unavailable/);
 assert.match(core,/id="gdrOwnerInventorySummary"/);
 assert.match(core,/gdr-owner-inventory-heading/);
 assert.match(core,/data-gdr-owner-add-property/);
 assert.match(core,/bindOwnerInventoryAddProperty\(container\)/);
});

test("Property management detail controls are limited to the authenticated owner of the selected property",()=>{
 assert.match(core,/const isManagingOwnProperty = activeRole === "owner"[\s\S]*?String\(property\.owner_id\) === String\(currentOwnerProfile\.id\)/);
 assert.match(core,/gdrOwnerDetailEditProperty/);
 assert.match(core,/openPropertyEditor\(property\.id\)/);
 assert.match(core,/gdrOwnerDetailDeleteProperty/);
 assert.match(core,/deleteOwnerProperty\(property\.id\)/);
 assert.match(core,/ownerManagementHtml/);
 assert.match(core,/Full address/);
});

test("Property Studio confirms success only after the publish RPC returns a saved row and shows its details",()=>{
 const publishStart=studio.indexOf("async function publish()");
 const successStart=studio.indexOf("function showSuccess(property){");
 const publish=studio.slice(publishStart,successStart);
 assert.match(publish,/c\.rpc\("owner_publish_property_studio",params\)/);
 assert.match(publish,/if\(error\|\|!data\)throw/);
 assert.match(publish,/showSuccess\(data\)/);
 assert.match(studio,/Your Property Has Been Listed Successfully!/);
 assert.match(studio,/property\.title\|\|property\.name/);
 assert.match(studio,/property\.address\|\|property\.location/);
 assert.match(studio,/property\.rent/);
 assert.match(studio,/gdrStudioViewInventory/);
 assert.match(studioCss,/gdr-studio-success-property/);
});

test("Owner inventory loading, empty and error states are implemented with responsive portfolio styling",()=>{
 assert.match(core,/gdr-owner-inventory-loading/);
 assert.match(core,/gdr-owner-inventory-empty/);
 assert.match(core,/gdr-owner-inventory-error/);
 assert.match(core,/data-gdr-owner-inventory-retry/);
 assert.match(ownerCss,/gdr-owner-inventory-summary/);
 assert.match(ownerCss,/gdr-owner-inventory-skeleton/);
 assert.match(ownerCss,/gdr-owner-property-management/);
 assert.match(ownerCss,/@media\(max-width:620px\)/);
 assert.match(ownerCss,/@media\(max-width:360px\)/);
 assert.match(ownerCss,/flex-wrap:wrap!important;overflow:visible!important/);
});

test("Owner dashboard stylesheet cache version is synchronized with the Cloudflare deployment verifier",()=>{
 assert.match(controller,/gdr-owner-command-center\.css\?v=20261220-owner-button-polish1/);
 assert.match(newWorkflowSource,/gdr-owner-command-center-hotfix/);
 assert.match(newWorkflowSource,/gdr-owner-command-center-hotfix\.js\?v=20261220-owner-button-polish1/);
 assert.match(newWorkflowSource,/gdr-owner-command-center\.css\?v=20261220-owner-button-polish1/);
});

test("Owner property filter does not leave a blank dashed placeholder in the normal inventory view",()=>{
 assert.match(controller,/const shouldShowEmpty=selected!==\"all\"&&visible===0/);
 assert.match(controller,/if\(!shouldShowEmpty\)\{[\s\S]*?if\(empty\)empty\.remove\(\);[\s\S]*?return;/);
 assert.match(ownerCss,/gdr-owner-filter-empty\[hidden\]\{display:none!important\}/);
});
test("Vacancy status is compact and owner rent does not duplicate the monthly suffix",()=>{
 assert.match(ownerCss,/owner-occupancy-inline \.gd-live-occupancy-btn\{/);
 assert.match(ownerCss,/min-height:27px!important/);
 assert.match(ownerCss,/owner-occupancy-inline \.gd-live-occupancy-label\{/);
 assert.match(core,/formatRent\(property\.rent\) \+ '<\/strong>'/);
 assert.doesNotMatch(core,/formatRent\(property\.rent\) \+ '<small>\/month<\/small>'/);
});


test("Owner payment workspace blocks overlapping opens and does not repaint after close",()=>{
 const start=payments.indexOf("async function open(){");
 const end=payments.indexOf("\\nfunction close(){",start);
 assert.ok(start>=0&&end>start,"payment open handler must exist");
 const open=payments.slice(start,end);
 assert.ok(open.includes("if(opening)return"));
 assert.ok(open.includes("opening=true"));
 assert.ok(open.includes('root.setAttribute("aria-busy","true")'));
 assert.ok(open.includes('if(root?.classList.contains("open"))render()'));
 assert.ok(open.includes('if(!root?.classList.contains("open"))return'));
 assert.ok(open.includes("opening=false;"));
 assert.ok(open.includes('root?.removeAttribute("aria-busy")'));
});
test("Owner workspace buttons retain their layouts while gaining touch and keyboard feedback",()=>{
 for(const selector of ["#ownerDashboard","#gdrOwnerCurrentRentersPage","#gdrOwnerRenterPage","#gdrPaymentsPage","#gdrPropertyStudioMount"]){
  assert.ok(ownerCss.includes(selector),selector);
 }
 assert.match(ownerCss,/touch-action:manipulation/);
 assert.match(ownerCss,/focus-visible/);
 assert.match(ownerCss,/aria-disabled="true"/);
 assert.match(ownerCss,/prefers-reduced-motion:reduce/);
});
