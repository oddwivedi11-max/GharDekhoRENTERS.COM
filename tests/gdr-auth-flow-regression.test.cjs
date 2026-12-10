const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");

function functionSource(signature, nextSignature) {
  const start = html.indexOf(signature);
  assert.notEqual(start, -1, "Missing function: " + signature);
  const end = html.indexOf(nextSignature, start + signature.length);
  assert.notEqual(end, -1, "Could not find end marker for: " + signature);
  return html.slice(start, end);
}

test("login and signup modes show the correct fields and required phone state", () => {
  const source = functionSource("function setAuthLoginMode(isLoginMode)", "function showSignInPage()");
  assert.match(source, /window\.__gdAuthMode = mode/);
  assert.match(source, /phoneField\.style\.display = isLoginMode \? "none" : "grid"/);
  assert.match(source, /phoneInput\.required = !isLoginMode/);
  assert.match(source, /signupButton\.style\.display = isLoginMode \? "none" : ""/);
  assert.match(source, /loginButton\.style\.display = isLoginMode \? "" : "none"/);
});

test("changing Owner/Renter while signing up does not force the Login tab", () => {
  const source = functionSource("function applyLoginRolePresentation(role)", "function bindLoginRoleControls()");
  assert.match(source, /const signupMode = window\.__gdAuthMode === "signup"/);
  assert.match(source, /setAuthLoginMode\(!signupMode\)/);
  assert.match(source, /Create your Owner account/);
  assert.match(source, /Create your Renter account/);

  const roleBinder = functionSource("function forceSelectedRole(role)", "function bind()");
  assert.match(roleBinder, /applyLoginRolePresentation\(selected\)/);
  assert.doesNotMatch(roleBinder, /setAuthLoginMode\(true\)/);
  assert.doesNotMatch(roleBinder, /role cards are LOGIN selectors, never Sign Up selectors/i);
});

test("password login authenticates with email and password and retries profile loading", () => {
  const source = functionSource("async function loginUser()", "// Keep auth actions available");
  assert.match(source, /signInWithPassword\(\{ email, password \}\)/);
  assert.equal((source.match(/loadOwnProfileWithRetry\(\)/g) || []).length, 2);
  assert.match(source, /This email already has a Renter account/);
  assert.match(source, /window\.confirm\(/);
  assert.match(source, /saveActiveAccountRole\("owner"\)/);
  assert.doesNotMatch(source, /gharDekhoPhoneError\(/);
});

test("the auth profile recovery helper returns role memberships", () => {
  const source = functionSource("async function loadOwnProfileWithRetry()", "async function ensureOwnerAccess()");
  assert.match(source, /\.select\("id,name,email,phone,role,roles"\)/);
  assert.match(source, /roles: normalizedRoles/);
});

test("an existing Renter email is guided to enable Owner access without a duplicate signup", () => {
  const loginSource = functionSource("async function loginUser()", "// Keep auth actions available");
  assert.match(loginSource, /List a Property.*Enable Owner access/);
  assert.match(loginSource, /You do not need a second account/);
  assert.match(loginSource, /window\.confirm\(/);
  assert.match(loginSource, /ownerRoleEnabledFromConsent/);

  const signupSource = functionSource("async function signupUser()", "/* =========================================================\n   GDR AUTH ROUTE");
  assert.match(signupSource, /This email already has an account/);
  assert.match(signupSource, /Forgot password/);
});

test("Google passwordless login does not require a phone, while Google signup preserves its explicit role", () => {
  const source = functionSource("async function loginWithGoogle()", "async function forgotPassword()");
  assert.match(source, /const isSignupMode = window\.__gdAuthMode === "signup"/);
  assert.match(source, /if \(isSignupMode\)/);
  assert.match(source, /gd_pending_oauth_signup_role/);
  assert.match(source, /signInWithOAuth/);
  assert.match(html, /async function completePendingOAuthSignup\(\)/);
});

test("the auth phone field is mode-aware rather than forcibly visible for every login", () => {
  assert.match(html, /id="gdr-login-phone-mode-v2"/);
  assert.match(html, /data-gd-auth-mode="signin"/);
  assert.match(html, /data-gd-auth-mode="signup"/);
  assert.doesNotMatch(html, /id="gdr-login-phone-force-v1"/);
});

test("Admin authentication route and account allow-list remain unchanged", () => {
  assert.match(html, /const ADMIN_EMAILS = new Set\(\["dwivedijiod@gmail\.com"\]\)/);
  assert.match(html, /if \(window\.__gdAdminLoginRequested\)/);
  assert.match(html, /Only the authorized admin account can enter the Admin Control Center/);
});


test("failed role persistence never grants dashboard access through an in-memory role mutation", () => {
  const source = functionSource("async function loginUser()", "// Keep auth actions available");
  assert.match(source, /Renter role persistence failed; refusing client-only role access/);
  assert.match(source, /Owner role persistence failed; refusing client-only role access/);
  assert.match(source, /await supabaseClient\.auth\.signOut\(\)/);
  assert.doesNotMatch(source, /currentProfile\.roles\s*=\s*\[\.\.\.new Set/);
  assert.doesNotMatch(source, /currentProfile\.role\s*=\s*"(?:tenant|owner)"/);
});

test("Google Owner portal selection explicitly offers same-account Owner activation", () => {
  const source = functionSource("async function updateAuthUI()", "async function signupUser()");
  assert.match(source, /This Google account already has a Renter profile/);
  assert.match(source, /window\.confirm\(/);
  assert.match(source, /saveActiveAccountRole\("owner"\)/);
  assert.match(source, /getAccountRoles\(currentProfile\)\.includes\("owner"\)/);
  assert.match(source, /Owner access could not be enabled/);
});

test("Admin session handoff query opens the protected Admin route and keeps the Command Center observer available", () => {
  for (const file of ["index.html", "admin/control.html"]) {
    const page = fs.readFileSync(file, "utf8");
    assert.match(page, /var adminSessionRoute=query\.get\("auth"\)==="1" && query\.get\("admin_session"\)==="1"/, file + ": early route recognizes the auth handoff");
    assert.match(page, /class GDRAdminScopedMutationObserver extends NativeMutationObserver/, file + ": scoped observer guard is installed");
    assert.match(page, /target===adminDashboard/, file + ": only the admin dashboard observer is allowed");
    const routeLock = page.slice(page.lastIndexOf("<!-- GDR FINAL ADMIN ROUTE LOCK V2 -->"));
    assert.match(routeLock, /const adminSessionRoute=query\.get\("auth"\)==="1" && query\.get\("admin_session"\)==="1"/, file + ": final route lock recognizes the auth handoff");
    assert.match(routeLock, /window\.__gdAdminLoginRequested=true/, file + ": login remains in admin mode while restoring the session");
  }
});


test("Google signup requires name, valid mobile and Terms acceptance before OAuth redirect", () => {
  const source = functionSource("async function loginWithGoogle()", "async function forgotPassword()");
  const signupPath = source.slice(source.indexOf("if (isSignupMode)"), source.indexOf("pendingLoginRole = selectedGoogleRole"));
  assert.match(signupPath, /googleName\.length < 2/);
  assert.match(signupPath, /gharDekhoPhoneError\(googlePhone\)/);
  assert.match(signupPath, /signupTermsAccepted/);
  assert.match(signupPath, /gd_pending_oauth_name/);
  assert.match(signupPath, /gd_pending_oauth_phone/);
  assert.match(source, /signInWithOAuth/);
});

test("Google callback saves the submitted name and phone through server-side profile RPCs", () => {
  const source = functionSource("async function completePendingOAuthSignup()", "async function switchAccountRole(");
  assert.match(source, /rpc\("update_my_renter_profile"/);
  assert.match(source, /rpc\("update_my_owner_profile"/);
  assert.match(source, /p_name: name/);
  assert.match(source, /p_phone: phone/);
  assert.match(source, /phone_is_owner_contact_only === true/);
  assert.match(source, /if \(result.error \|\| !result.data \|\| result.data.success !== true\)/);
});

test("any non-admin account with missing name or phone is blocked until profile details are saved", () => {
  const gate = functionSource("async function requireMandatoryPhoneProfile()", "async function updateAuthUI()");
  assert.match(gate, /if \(!currentUser \|\| isAdminAccount\(\)\) return false/);
  assert.match(gate, /profileWasNotSaved/);
  assert.match(gate, /nameIsValid/);
  assert.match(gate, /phoneIsValid/);
  assert.match(gate, /Your account is missing /);
  assert.match(gate, /Kindly fill out these details to continue/);
  assert.match(gate, /window\.__gdrShowLoginErrorPopup/);
  assert.match(gate, /"Fill in details"/);
  assert.match(gate, /true\s*\)/);
  assert.doesNotMatch(gate, /isGoogleAccount/);
  assert.match(gate, /gd-profile-editor-lock/);
  assert.match(gate, /openOwnerProfileEditor\(\)/);
  assert.match(gate, /openRenterProfileEditor\(\)/);
  assert.doesNotMatch(gate, /return false;\s*}\s*$/);
});

test("failed Google profile completion returns before dashboard rendering", () => {
  const source = functionSource("async function updateAuthUI()", "async function signupUser()");
  assert.match(source, /const oauthProfileReady = await completePendingOAuthSignup\(\)/);
  assert.match(source, /if \(!oauthProfileReady\) \{[\s\S]*?return;[\s\S]*?\}/);
  assert.match(source, /const fallbackOAuthReady = await completePendingOAuthSignup\(\)/);
});


test("profile writes are read back from public.users before treating name and phone as saved", () => {
  const oauth = functionSource("async function completePendingOAuthSignup()", "async function switchAccountRole(");
  const renter = functionSource("async function saveRenterProfile(e)", "function updateOwnerProfileUI(");
  const owner = functionSource("async function saveOwnerProfile(e)", "async function loadCurrentRental()");
  for (const source of [oauth, renter, owner]) {
    assert.match(source, /\.from\("users"\)/);
    assert.match(source, /\.select\("id,name,email,phone,role,roles"\)/);
    assert.match(source, /normalizePhone\(savedProfile\.phone\s*\|\|\s*""\)/);
  }
});


test("the login popup explains the reason and supports a mandatory action button", () => {
  const popup = functionSource("function showLoginErrorPopup(title, body, actionLabel, onAction, eyebrow, mandatory)", "window.__gdrForceLoginRoute=forceLoginRoute;");
  assert.match(popup, /mandatory===true/);
  assert.match(popup, /mandatory==="1"/);
  assert.match(popup, /__gdrOnAction/);
  assert.match(popup, /textContent=actionLabel/);
  assert.match(popup, /textContent=eyebrow/);
  assert.match(popup, /callback/);
});

test("login validation shows separate email, password, credential, verification and connection reasons", () => {
  const login = functionSource("async function loginUser()", "// Keep auth actions available");
  assert.match(login, /Email address missing/);
  assert.match(login, /Invalid email address/);
  assert.match(login, /Password missing/);
  assert.match(login, /Incorrect login details/);
  assert.match(login, /Email verification required/);
  assert.match(login, /Too many login attempts/);
  assert.match(login, /Connection problem/);
  assert.match(login, /catch/);
  assert.match(login, /loginException/);
  assert.match(login, /gdrShowLoginErrorPopup/);
});

test("Google and password signup show visible missing-name and missing-mobile dialogs", () => {
  const google = functionSource("async function loginWithGoogle()", "async function forgotPassword()");
  const signup = functionSource("async function signupUser()", "/* =========================================================\n   GDR AUTH ROUTE");
  for (const source of [google, signup]) {
    assert.match(source, /Full name required/);
    assert.match(source, /Mobile number required/);
    assert.match(source, /gdrShowLoginErrorPopup/);
  }
});

test("Renter and Owner profile save failures explain missing or duplicate phone numbers", () => {
  const renter = functionSource("async function saveRenterProfile(e)", "function updateOwnerProfileUI(");
  const owner = functionSource("async function saveOwnerProfile(e)", "async function loadCurrentRental()");
  for (const source of [renter, owner]) {
    assert.match(source, /Profile details missing/);
    assert.match(source, /Mobile number required/);
    assert.match(source, /gdrShowLoginErrorPopup/);
  }
});


test("Owner/Renter access denial and Google provider failures display reason-specific popups", () => {
  const login = functionSource("async function loginUser()", "// Keep auth actions available");
  const google = functionSource("async function loginWithGoogle()", "async function forgotPassword()");
  const signup = functionSource("async function signupUser()", "/* =========================================================\n   GDR AUTH ROUTE");
  assert.match(login, /Admin access not authorized/);
  assert.match(login, /Renter access could not be verified/);
  assert.match(login, /Owner access not available/);
  assert.match(login, /Owner access could not be verified/);
  assert.match(google, /Google sign-in failed/);
  assert.match(google, /Google sign-in unavailable/);
  assert.match(signup, /Account already exists/);
  assert.match(signup, /Email verification required/);
});
