const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const page=fs.readFileSync(path.join(__dirname,"..","assets","gdr-owner-renter-page.js"),"utf8");
const migration=fs.readFileSync(path.join(__dirname,"..","supabase","migrations","20261104190000_owner_renter_charges_and_expected_moveout.sql"),"utf8");
const chargeDescriptionMigration=fs.readFileSync(path.join(__dirname,"..","supabase","migrations","20261105170651_add_occupancy_charge_description.sql"),"utf8");
const manualRenterMigration=fs.readFileSync(path.join(__dirname,"..","supabase","migrations","20261220152437_owner_manual_external_renter_management.sql"),"utf8");
const bedOrderMigration=fs.readFileSync(path.join(__dirname,"..","supabase","migrations","20261220152743_fix_manual_renter_bed_status_order.sql"),"utf8");
const currentRenters=fs.readFileSync(path.join(__dirname,"..","assets","gdr-owner-current-renters-dashboard.js"),"utf8");
test("owner renter profile is a dedicated responsive page with rental timeline and charges",()=>{
 assert.match(page,/gdrOwnerRenterPage/);assert.match(page,/Move-in date/);assert.match(page,/Expected move-out/);assert.match(page,/Monthly charges/);assert.match(page,/ownerRenter/);assert.match(page,/name="description"/);assert.match(page,/async function loadMoveOut\(row\)[\s\S]*?catch\(error\)/);assert.match(page,/async function loadCharges\(row\)[\s\S]*?catch\(error\)/);assert.match(page,/gdrPrimaryActionsBound/);assert.match(page,/gdrRpEditDates/);assert.match(page,/gdrRpEditContact/);assert.match(page,/gdrRpAddCharge/);
});
test("renter charge writes are backed by owner-scoped RLS and occupancy ownership",()=>{
 assert.match(migration,/enable row level security/i);assert.match(migration,/occupancy_charges_owner_insert/);assert.match(migration,/auth\.uid\(\)/);assert.match(migration,/po\.owner_id = occupancy_charges\.owner_id/);assert.match(migration,/expected_move_out_at/);assert.match(chargeDescriptionMigration,/add column if not exists description text/i);
});
test("Nearby workflow is not referenced or replaced by the renter profile",()=>{assert.doesNotMatch(page,/get_nearby_properties|loadRenterNearbyHomes/);});


test("Owner can add an external renter without creating a GDR user or visit request",()=>{
 assert.match(manualRenterMigration,/alter column renter_id drop not null/i);
 assert.match(manualRenterMigration,/alter column visit_id drop not null/i);
 assert.match(manualRenterMigration,/renter_id,\s*visit_id,\s*renter_name,\s*renter_phone/i);
 assert.match(manualRenterMigration,/v_owner_id/);
 assert.match(manualRenterMigration,/grant execute on function public\.owner_add_manual_renter[\s\S]*?to authenticated/i);
 assert.match(currentRenters,/id="gdrOcrAddRenter"/);
 assert.match(currentRenters,/do not need a GDR account or login/i);
 assert.match(currentRenters,/rpc\("owner_create_renter_tenancy"/);
 assert.match(currentRenters,/p_renter_phone: phone \|\| null/);
 assert.match(page,/EXTERNAL RENTER/);
});

test("PG bed status is updated before the occupancy insert lifecycle trigger runs",()=>{
 const insertAt=bedOrderMigration.indexOf("insert into public.property_occupancies");
 const decrementAt=bedOrderMigration.indexOf("set available_beds = greatest");
 assert.ok(decrementAt>=0&&insertAt>decrementAt);
 assert.match(manualRenterMigration,/owner_release_current_renter/);
});

test("Releasing a PG renter targets only the selected occupancy and restores one bed",()=>{
 assert.match(manualRenterMigration,/public\.owner_release_current_renter\(\s*p_occupancy_id uuid\s*\)/);
 assert.match(manualRenterMigration,/where po\.id = p_occupancy_id[\s\S]*?po\.released_at is null/);
 assert.match(manualRenterMigration,/available_beds = least\([\s\S]*?\+ 1/);
 assert.match(page,/rpc\("owner_release_current_renter",\{p_occupancy_id:row\.id\}\)/);
 assert.doesNotMatch(page,/rpc\("release_property_occupancy"/);
});
