const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");
const core = fs.readFileSync("assets/gdr-main-core.js", "utf8");
const patch = fs.readFileSync("scripts/patch-auth-login-flow.py", "utf8");
const appSource = html + "\n" + core;

function functionSource(signature, nextSignature) {
  const start = appSource.indexOf(signature);
  assert.notEqual(start, -1, "Missing function: " + signature);
  const end = appSource.indexOf(nextSignature, start + signature.length);
  assert.notEqual(end, -1, "Could not find end marker for: " + signature);
  return appSource.slice(start, end);
}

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

test("Google signup collects phone and password only after OAuth; later Google logins remain one-click", () => {
  const source = functionSource("async function loginWithGoogle()", "async function forgotPassword()");
  assert.match(source, /const isSignupMode = window\.__gdAuthMode === "signup"/);
  assert.doesNotMatch(source, /gharDekhoPhoneError|mustCollectPhone|prompt:\s*"select_account"/);
  assert.doesNotMatch(source, /signInWithPassword/);
  assert.match(source, /gd_pending_oauth_signup_role/);
  assert.match(source, /signupTermsAccepted/);
  assert.match(source, /phoneField\.style\.display = "none"/);
  assert.match(source, /sessionStorage\.removeItem\("gd_pending_oauth_phone"\)/);
  assert.match(source, /signInWithOAuth/);

  const setup = functionSource("function collectGoogleSignupDetails()", "function completePendingOAuthSignup()");
  assert.match(setup, /gdGoogleSignupPhone/);
  assert.match(setup, /gdGoogleSignupPassword/);
  assert.match(setup, /gdGoogleSignupConfirmPassword/);
  assert.match(setup, /password.length < 8/);
  assert.match(setup, /supabaseClient\.auth\.updateUser\(\{/);
  assert.match(setup, /gdr_google_password_setup_complete: true/);
  assert.doesNotMatch(setup, /localStorage\.setItem\([^\n]*password|sessionStorage\.setItem\([^\n]*password/i);

  const completion = functionSource("async function completePendingOAuthSignupInternal()", "async function completePendingGoogleOwnerPhone()");
  assert.match(completion, /await collectGoogleSignupDetails\(\)/);
  assert.match(completion, /await saveActiveAccountRole\(roleToActivate\)/);
  assert.match(completion, /gd_pending_oauth_setup_complete/);
  assert.match(completion, /Your Renter access will remain available/);
});

test("legacy QA patch preserves the post-OAuth one-time Google signup flow", () => {
  const googlePatch = patch.slice(
    patch.indexOf('replace_function(\n    "async function loginWithGoogle()"'),
    patch.indexOf("# Complete an explicit Google signup")
  );
  assert.match(googlePatch, /gd_pending_oauth_signup_started_at/);
  assert.match(googlePatch, /Google confirms/);
  assert.doesNotMatch(googlePatch, /mustCollectPhone|gharDekhoPhoneError/);
  assert.match(patch, /if "function completePendingOAuthSignup\(\)" not in source/);
});

test("Google OAuth access tokens and authorization codes are not mistaken for password recovery", () => {
  assert.match(appSource, /recoveryHashParams\.get\("type"\) === "recovery"/);
  assert.match(appSource, /recoveryType === "recovery"/);
  assert.doesNotMatch(appSource, /hashParams\.has\("access_token"\)/);
  assert.doesNotMatch(appSource, /search\.has\("code"\)/);
  assert.doesNotMatch(appSource, /recoverySearchParams\.has\("code"\)/);
});

test("successful password reset preserves the session and restores the intended dashboard", () => {
  const reset = functionSource("async function updatePassword()", "async function logoutUser()");
  assert.match(reset, /auth\.updateUser\(\{ password: newPassword \}\)/);
  assert.match(reset, /loadOwnProfileWithRetry/);
  assert.match(reset, /getAccountRoles\(currentProfile\)/);
  assert.match(reset, /updateAuthUI\(\)/);
  assert.match(reset, /gd_password_reset_role/);
  assert.match(reset, /gd_login_destination/);
  assert.doesNotMatch(reset, /auth\.signOut|signOut\(/);
  const forgot = functionSource("async function forgotPassword()", "function preparePasswordResetForm()");
  assert.match(forgot, /gd_password_reset_role/);
});

test("password recovery mode does not reopen for ordinary USER_UPDATED events", () => {
  assert.match(appSource, /if \(event === "PASSWORD_RECOVERY"\)/);
  assert.match(appSource, /window\.__gdPasswordRecovery === true && event !== "SIGNED_OUT"/);
});

test("the phone field is required only during account creation, never during Owner or Renter sign-in", () => {
  const mode = functionSource("function setAuthLoginMode(isLoginMode)", "function showSignInPage()");
  assert.match(mode, /const phoneVisible = !isLoginMode/);
  assert.match(mode, /phoneInput\.required = !isLoginMode/);
  assert.doesNotMatch(mode, /ownerLoginNeedsPhone|owner-signin/);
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
test("Admin authentication route and account allow-list remain unchanged", () => {
  assert.match(appSource, /const ADMIN_EMAILS = new Set\(\["dwivedijiod@gmail\.com"\]\)/);
  assert.match(appSource, /if \(window\.__gdAdminLoginRequested\)/);
  assert.match(appSource, /Only the authorized admin account can enter the Admin Control Center/);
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
