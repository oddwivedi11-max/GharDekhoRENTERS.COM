const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const core = read("assets/gdr-main-core.js");
const patcher = read("scripts/patch-auth-login-flow.py");
const html = read("index.html");
const edge = read("supabase/functions/phone-password-login/index.ts");
const migration = read("supabase/migrations/20261220120000_allow_owner_renter_shared_phone.sql");
const functionConfig = read("supabase/config.toml");
const studio = read("assets/gdr-property-studio.js");

test("Login accepts a registered email or Indian phone number and restores the normal Supabase session", () => {
  assert.match(html, /id="userEmail" name="gd_login_identifier"/);
  assert.match(html, /Email address or phone number/);
  assert.match(core, /normalizePhone\(loginIdentifier\)/);
  assert.match(core, /isPhoneIdentifier/);
  assert.match(core, /functions\.invoke\("phone-password-login"/);
  assert.match(core, /auth\.setSession\(\{/);
  assert.match(core, /auth\.signInWithPassword\(\{ email, password \}\)/);
  assert.match(core, /window\.__gdAdminLoginRequested && isPhoneLogin/);
  assert.match(patcher, /phone\/email identifier parsing/);
  assert.match(patcher, /functions\.invoke\("phone-password-login"/);
  assert.match(patcher, /auth\.setSession\(\{/);
});

test("Phone-login endpoint resolves the selected account type and never reveals the matched email", () => {
  assert.match(edge, /payload\.role === "owner"/);
  assert.match(edge, /\.eq\("phone", phone\)[\s\S]*?\.eq\("role", selectedRole\)[\s\S]*?\.limit\(2\)/);
  assert.match(edge, /\.contains\("roles", \[selectedRole\]\)/);
  assert.match(edge, /primaryMatches\.length === 1/);
  assert.match(edge, /roleMatches\.length === 1/);
  assert.match(edge, /phone-login-unavailable@ghardekho\.invalid/);
  assert.match(edge, /Incorrect phone number or password/);
  assert.match(edge, /authClient\.auth\.signInWithPassword\(\{ email, password \}\)/);
  assert.match(edge, /access_token: data\.session\.access_token/);
  assert.match(edge, /refresh_token: data\.session\.refresh_token/);
  assert.doesNotMatch(edge, /JSON\.stringify\(\{\s*email[,}]/);
  assert.match(edge, /Do not return the matched email or user phone/);
  assert.doesNotMatch(edge, /console\.(?:log|error)\([^\n]*\$\{(?:phone|email)/i);
});

test("Phone login Edge Function is configured for public login requests and verifies credentials inside the function", () => {
  assert.match(functionConfig, /\[functions\.phone-password-login\]/);
  assert.match(functionConfig, /verify_jwt = false/);
  assert.match(edge, /SUPABASE_SERVICE_ROLE_KEY/);
});

test("Phone-login endpoint normalizes Indian numbers and limits browser origins", () => {
  assert.match(edge, /function canonicalIndianPhone/);
  assert.match(edge, /\^\[6-9\]\\d\{9\}\$/);
  assert.match(edge, /https:\/\/ghardekhorenters\.com/);
  assert.match(edge, /https:\/\/www\.ghardekhorenters\.com/);
  assert.match(edge, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(edge, /SUPABASE_ANON_KEY/);
});

test("The same phone can be shared across one Renter and one Owner profile, but not duplicated within one type", () => {
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\(v_phone, 0\)\)/);
  assert.match(migration, /u\.phone = v_phone/);
  assert.match(migration, /u\.id <> new\.id/);
  assert.match(migration, /lower\(coalesce\(u\.role::text, ''\)\) = v_primary_role/);
  assert.match(migration, /The same phone may be used once for an Owner account and once for a Renter account/);
  assert.doesNotMatch(migration, /create unique index[^;]*users_phone/i);
  assert.doesNotMatch(migration, /delete from public\.users|delete from auth\.users|truncate/i);
});

test("Each owner can register another listing under the same account with a fresh submission id", () => {
  assert.match(studio, /id="gdrStudioAddAnotherProperty"/);
  assert.match(studio, /Register Another Property/);
  assert.match(studio, /await returnToOwnerDashboard\(false\);\s*await open\(\)/);
  assert.match(studio, /function resetNewListing\(preserveDraft\)/);
  assert.match(studio, /state.submissionId=uuid()/);
  assert.match(studio, /owner_publish_property_studio/);
});

test("Signup clearly explains that one phone can be used for both account types", () => {
  assert.match(core, /One Owner and one Renter account can share a number/);
  assert.match(core, /same mobile number can also be used for one Renter account/);
  assert.match(core, /same mobile number can also be used for one Owner account/);
});

test("Phone-login CORS preflight returns a bodyless 204 response", () => {
  const preflightStart = edge.indexOf('if (req.method === "OPTIONS")');
  const preflightEnd = edge.indexOf('if (req.method !== "POST")', preflightStart);
  assert.ok(preflightStart >= 0 && preflightEnd > preflightStart, "OPTIONS handler exists before the POST handler");
  const preflight = edge.slice(preflightStart, preflightEnd);
  assert.ok(preflight.includes('return new Response(null, { status: 204, headers: responseHeaders(origin) });'));
  assert.ok(!preflight.includes('return new Response("ok", { status: 204'), "204 responses must not contain a body");
});
