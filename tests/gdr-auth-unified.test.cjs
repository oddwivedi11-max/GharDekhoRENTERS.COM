const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

const html = fs.readFileSync("index.html", "utf8");
const auth = fs.readFileSync("assets/gdr-auth-unified.js", "utf8");

test("unified auth overlay loads immediately after the Supabase core bundle", () => {
  const coreTag = html.indexOf("const SUPABASE_URL");
  const authTag = html.indexOf('/assets/gdr-auth-unified.js');
  assert.ok(coreTag >= 0, "main Supabase app bundle is included or rehydrated inline");
  assert.ok(authTag > coreTag, "auth overlay loads after the core bundle");
  const coreEnd = html.indexOf("</script>", coreTag);
  assert.ok(coreEnd >= coreTag && authTag > coreEnd, "auth overlay runs only after core functions exist");
  assert.match(html.slice(authTag - 60, authTag + 150), /gdr-auth-unified\\.js\\?v=20261217-google-account-ui1/);
});

test("global password visibility handler owns click events before legacy auth guards", () => {
  const html = fs.readFileSync("index.html", "utf8");
  assert.match(html, /window\.togglePasswordVisibility = function togglePasswordVisibility\(button\)/);
  assert.match(html, /window\.__gdrPasswordToggleCaptureV2=true/);
  assert.match(html, /event\.stopImmediatePropagation\(\);\s*window\.togglePasswordVisibility\(button\)/);
  assert.match(html, /input\.type=visible \? "password" : "text"/);
  assert.match(html, /button\.setAttribute\("aria-pressed"/);
});

test("email signup requires a confirmed password before the original signup request", () => {
  assert.match(auth, /id="userPasswordConfirm"/);
  assert.match(auth, /field\.style\.display = isLoginMode \? "none" : "grid"/);
  assert.match(auth, /input\.required = !isLoginMode/);
  assert.match(auth, /if \(password !== confirm\)/);
  assert.match(auth, /Passwords do not match/);
  assert.match(auth, /return originalSignupUser\.apply\(this, arguments\)/);
  const signupGuard = auth.slice(auth.indexOf("window.signupUser = async function"), auth.indexOf("function showGoogleSignupSetupPanel"));
  assert.doesNotMatch(signupGuard, /sessionStorage\.setItem\([^\n]*(password|confirm)/i);
});

test("new Google OAuth signups collect phone, password, confirmation and terms after Google verification", () => {
  assert.match(auth, /gd_pending_oauth_started_at/);
  assert.match(auth, /function showGoogleSignupSetupPanel\(\)/);
  assert.match(auth, /id="gdGoogleSignupPhone"/);
  assert.match(auth, /id="gdGoogleSignupPassword"/);
  assert.match(auth, /id="gdGoogleSignupConfirm"/);
  assert.match(auth, /id="gdGoogleSignupTerms"/);
  assert.match(auth, /if \(password !== confirmPassword\)/);
  assert.match(auth, /auth\.updateUser\(\{\s*password,/);
  assert.match(auth, /saveActiveAccountRole\(selectedRole\)/);
  assert.match(auth, /if \(completed\) await updateAuthUI\(\)/);
});


test("Google account completion overlay is responsive and uses accessible icon-only password toggles", () => {
  const start = auth.indexOf("function showGoogleSignupSetupPanel()");
  const end = auth.indexOf("async function completePendingOAuthSignup(submitForm)", start);
  assert.ok(start >= 0 && end > start);
  const setup = auth.slice(start, end);
  assert.match(setup, /class="gd-google-password-toggle"/);
  assert.match(setup, /data-gd-toggle-password="gdGoogleSignupPassword"/);
  assert.match(setup, /data-gd-toggle-password="gdGoogleSignupConfirm"/);
  assert.match(setup, /toggle\.setAttribute\("aria-pressed", String\(visible\)\)/);
  assert.match(setup, /grid-template-columns:64px minmax\(0,1fr\)/);
  assert.match(setup, /max-height:min\(820px,calc\(100dvh - 32px\)\)/);
  assert.match(setup, /@media\(max-width:360px\)/);
});

test("existing Google users are not forced through first-time signup setup", () => {
  const start = auth.indexOf("async function completePendingOAuthSignup(submitForm)");
  const end = auth.indexOf("async function loginWithGoogle()", start);
  assert.ok(start >= 0 && end > start);
  const fn = auth.slice(start, end);
  assert.match(fn, /currentUser\?\.created_at/);
  assert.match(fn, /googleOnlyAccount/);
  assert.match(fn, /hasValidSavedPhone/);
  assert.match(fn, /gdr_password_setup_complete === true/);
  assert.match(fn, /createdDuringAttempt/);
  assert.match(fn, /if \(!requiresSetup\)/);
  assert.match(fn, /clearPending\(\);\s*return true/);
});

test("Google password setup is separate from password-recovery state", () => {
  const start = auth.indexOf("async function completePendingOAuthSignup(submitForm)");
  const end = auth.indexOf("async function loginWithGoogle()", start);
  const fn = auth.slice(start, end);
  assert.match(fn, /supabaseClient\.auth\.updateUser\(/);
  assert.doesNotMatch(fn, /__gdPasswordRecovery\s*=\s*true/);
  const googleLoginStart = auth.indexOf("async function loginWithGoogle()");
  const googleLoginEnd = auth.indexOf("async function forgotPassword()", googleLoginStart);
  const googleLogin = auth.slice(googleLoginStart, googleLoginEnd);
  assert.match(googleLogin, /provider:\s*"google"/);
  assert.match(googleLogin, /sessionStorage\.setItem\("gd_pending_oauth_signup", "true"\)/);
  assert.match(googleLogin, /gd_pending_oauth_started_at/);
  assert.match(googleLogin, /New or unfinished accounts will complete phone and password setup/);
  assert.doesNotMatch(googleLogin, /password\s*:\s*password/);
  assert.match(fn, /gdr_password_setup_complete: true/);
});

test("Forgot Password updates the password and restores the authenticated dashboard without signing out", () => {
  const start = auth.indexOf("async function updatePassword()");
  const end = auth.indexOf("window.updatePassword = updatePassword;", start);
  assert.ok(start >= 0 && end > start);
  const fn = auth.slice(start, end);
  assert.match(fn, /auth\.updateUser\(\{ password: newPassword \}\)/);
  assert.match(fn, /auth\.getSession\(\)/);
  assert.match(fn, /loadOwnProfileWithRetry\(\)/);
  assert.match(fn, /window\.__gdPasswordRecovery = false/);
  assert.match(fn, /await withAuthTimeout\(updateAuthUI\(\)/);
  assert.match(fn, /scrollToSection\("dashboardSection"\)/);
  assert.doesNotMatch(fn, /auth\.signOut\(/);
});

test("password recovery event does not reopen the reset form after a successful password update", () => {
  const start = auth.indexOf("async function updatePassword()");
  const end = auth.indexOf("window.updatePassword = updatePassword;", start);
  const fn = auth.slice(start, end);
  const flag = fn.indexOf("window.__gdPasswordRecovery = false");
  const session = fn.indexOf("auth.getSession()");
  assert.ok(flag >= 0 && session > flag);
});
