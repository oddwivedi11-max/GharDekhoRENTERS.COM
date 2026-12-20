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

test("new-user Owner/Renter entry opens Sign Up directly while existing-user Login stays on Sign In", () => {
  const entry = functionSource("async function openLoginAs(role, requestedMode)", "function openPrivateAdminAccess()");
  assert.match(entry, /const selectedAuthMode = requestedMode === "signup" \? "signup" : "signin"/);
  assert.match(entry, /if \(selectedAuthMode === "signup"\) \{\s*showSignUpPage\(\)/);
  assert.match(entry, /else \{\s*showSignInPage\(\)/);
  assert.match(entry, /async function openSignupAs\(role\)/);
  assert.match(entry, /return openLoginAs\(role, "signup"\)/);
  assert.match(entry, /window\.openSignupAs = openSignupAs/);

  assert.match(html, /id="loginBtn" type="button" onclick="openLoginAs\('renter'\)"/);
  assert.match(html, /class="gdr-v2-cta gdr-v2-cta-owner" onclick="openSignupAs\('owner'\)"/);
  assert.match(html, /<button(?=[^>]*class="[^"]*gd-auth-continue-renter")(?=[^>]*onclick="openSignupAs\('renter'\)")/);
  assert.match(html, /<button(?=[^>]*class="[^"]*gd-auth-continue-owner")(?=[^>]*onclick="openSignupAs\('owner'\)")/);
  assert.match(html, /if \(typeof openSignupAs === "function"\) openSignupAs\(role\)/);
  assert.match(html, /window\.openSignupAs\("renter"\)/);
  assert.match(html, /openLoginAs\("renter"\)/, "mobile Account and returning-user login still use Sign In");
  const legacyRoleCards = functionSource("function openRoleDirect(role)", "window.__gdOpenRole=openRoleDirect;");
  assert.match(legacyRoleCards, /window\.openSignupAs\(selectedRole\)/);
  assert.match(legacyRoleCards, /window\.openLoginAs\(selectedRole, "signup"\)/);
  assert.doesNotMatch(legacyRoleCards, /setAuthLoginMode\(true\)/);
  const wrapper = functionSource("window.openLoginAs = function(role, requestedMode)", "/*\n   * All public Explore Homes CTAs");
  assert.match(wrapper, /const requestedSignup = requestedMode === "signup"/);
  assert.match(wrapper, /originalOpenLoginAs\(selectedRole, requestedSignup \? "signup" : undefined\)/);
  assert.match(wrapper, /if\(signupWasActive && typeof window\.showSignUpPage/);
  assert.match(wrapper, /window\.showSignInPage\(\)/);
  const routeGuard = functionSource("function forceLoginRoute()", "window.gdrForceLoginRoute=forceLoginRoute;");
  assert.match(routeGuard, /const signupWasActive =/);
  assert.match(routeGuard, /window\.__gdAuthMode === "signup"/);
  assert.match(routeGuard, /if\s*\(signupWasActive\)\s*\{\s*if\s*\(typeof showSignUpPage/);
  assert.match(routeGuard, /else\{\s*if\(typeof showSignInPage/);
  assert.match(routeGuard, /signupWasActive \? "userName" : "userEmail"/);
});

test("phone is required during account creation, never during sign-in", () => {
  const source = functionSource("function setAuthLoginMode(isLoginMode)", "function showSignInPage()");
  assert.match(source, /window\.__gdAuthMode = mode/);
  assert.match(source, /const phoneVisible = !isLoginMode/);
  assert.match(source, /phoneField\.style\.display = phoneVisible \? "grid" : "none"/);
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
  assert.match(source, /functions\.invoke\("phone-password-login"/);
  assert.match(source, /body:\s*\{\s*phone:\s*loginPhone,\s*password,\s*role:\s*selectedLoginRole\s*\}/);
  assert.match(source, /auth\.setSession\(\{/);
  assert.match(source, /const isPhoneLogin/);
  assert.equal((source.match(/loadOwnProfileWithRetry\(\)/g) || []).length, 2);
  assert.match(source, /This email already has a Renter account/);
  assert.match(source, /window\.confirm\(/);
  assert.match(source, /saveActiveAccountRole\("owner"\)/);
  assert.doesNotMatch(source, /gharDekhoPhoneError\(/);
});

test("a restored Google session routes an existing Owner directly to the Owner dashboard", () => {
  const source = functionSource("async function updateAuthUI()", "async function signupUser()");
  assert.match(source, /const requestedRole = pendingLoginRole === "owner" \? "owner" : "renter"/);
  assert.match(source, /if \(requestedRole === "owner"\)/);
  assert.match(source, /if \(!roles\.includes\("owner"\)\)/);
  assert.match(source, /activeRole = "owner"/);
  assert.match(source, /setRoleSpecificUI\(activeRole\)/);
  const restore = functionSource("async function loadCurrentUser()", "async function loadOwnProfileWithRetry()");
  assert.match(restore, /supabaseClient\.auth\.getSession\(\)/);
  assert.match(restore, /await updateAuthUI\(\)/);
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

test("Google Owner sign-in skips repeat phone and account-selection prompts; new Google signups still require phone", () => {
  const source = functionSource("async function loginWithGoogle()", "async function forgotPassword()");
  assert.match(source, /const isSignupMode = window\.__gdAuthMode === "signup"/);
  assert.match(source, /const mustCollectPhone = isSignupMode/);
  assert.doesNotMatch(source, /prompt:\s*"select_account"/);
  assert.doesNotMatch(source, /signInWithPassword/);
  assert.match(source, /if \(mustCollectPhone\)/);
  assert.match(source, /sessionStorage\.removeItem\("gd_pending_google_owner_phone"\)/);
  assert.match(source, /gd_pending_oauth_signup_role/);
  assert.match(source, /signInWithOAuth/);
  assert.match(html, /async function completePendingOAuthSignup\(\)/);
  assert.match(html, /async function completePendingGoogleOwnerPhone\(\)/);
  const helper = functionSource("async function completePendingGoogleOwnerPhone()", "async function switchAccountRole(role)");
  assert.match(helper, /\.update\(\{ phone \}\)/);
  assert.match(helper, /\.eq\("id", currentUser\.id\)/);
  assert.match(helper, /maybeSingle\(\)/);
});

test("the auth phone field is shown only on Sign Up, not Owner or Renter sign-in", () => {
  assert.match(html, /id="gdr-login-phone-mode-v2"/);
  assert.match(html, /data-gd-auth-mode="signin"/);
  assert.doesNotMatch(html, /data-gd-auth-mode="owner-signin"/);
  assert.match(html, /data-gd-auth-mode="signup"/);
  assert.match(html, /const visible=signup;/);
  assert.doesNotMatch(html, /id="gdr-login-phone-force-v1"/);
  const gate = functionSource("async function requireMandatoryPhoneProfile()", "async function updateAuthUI()");
  assert.match(gate, /return false/);
  assert.doesNotMatch(gate, /openOwnerProfileEditor/);
  const authRestore = functionSource("async function updateAuthUI()", "async function signupUser()");
  assert.match(authRestore, /requireMandatoryPhoneProfile/);
  assert.doesNotMatch(authRestore, /openOwnerProfileEditor/);
  const editor = functionSource("function openOwnerProfileEditor()", "async function saveOwnerProfile(e)");
  assert.match(editor, /ownerDashboard\.classList\.contains\("active"\)/);
  assert.match(editor, /dashboard\.getAttribute\("aria-hidden"\)==="true"/);
  assert.match(editor, /editor\.setAttribute\("aria-hidden","false"\)/);
  assert.match(editor, /gd-profile-editor-lock/);
  const close = functionSource("function closeOwnerProfileEditor()", "async function saveOwnerProfile(e)");
  assert.doesNotMatch(close, /logoutUser/);
  assert.match(close, /setAttribute\("aria-hidden","true"\)/);
});
test("database signup failures explain that the mobile number may already be linked", () => {
  const source = functionSource("function getFriendlyAuthError(error)", "async function loadCurrentUser()");
  assert.match(source, /database error saving new user/);
  assert.match(source, /mobile number may already be linked to an existing GharDekho profile/i);
  assert.match(source, /Login or Forgot Password/);
  assert.match(source, /ghardekhorenters@gmail\.com/);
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

test("Owner password signup has a timeout, preserves the selected role and releases the form after failure", () => {
  const signupSource = functionSource("async function signupUser()", "async function loginUser()");
  assert.ok(signupSource.includes("withAuthTimeout("));
  assert.ok(signupSource.includes("supabaseClient.auth.signUp("));
  assert.ok(signupSource.includes('"Account creation"'));
  assert.ok(signupSource.includes("15000"));
  assert.ok(signupSource.includes('role: selectedRole === "owner" ? "owner" : "tenant"'));
  assert.ok(signupSource.includes('"Account profile setup"'));
  assert.ok(signupSource.includes("catch (signupFailure)"));
  assert.ok(signupSource.includes("Account creation timed out"));
  assert.ok(signupSource.includes("isAuthenticating = false"));
});
