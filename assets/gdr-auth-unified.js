/* GharDekho unified authentication layer.
   Loaded after the core bundle so the deploy-time legacy patcher cannot
   overwrite first-time Google signup and password-recovery behavior. */
(function () {
    "use strict";

    function ensureSignupConfirmPasswordField() {
        const passwordInput = document.getElementById("userPassword");
        if (!passwordInput) return null;
        let field = document.getElementById("gdSignupConfirmPasswordField");
        if (field) return field;

        const passwordField = passwordInput.closest(".gd-v4-field") || passwordInput.parentElement;
        if (!passwordField?.parentNode) return null;
        field = document.createElement("label");
        field.id = "gdSignupConfirmPasswordField";
        field.className = "gd-v4-field gd-v4-full";
        field.innerHTML = '<span>Confirm password</span><div class="gd-password-wrap"><input type="password" id="userPasswordConfirm" name="gd_signup_password_confirm" placeholder="Re-enter your password" autocomplete="new-password" data-form-type="other" data-lpignore="true" data-1p-ignore="true"><button type="button" class="gd-password-toggle" id="gdSignupPasswordConfirmToggle" aria-label="Show confirmation password">Show</button></div>';
        passwordField.insertAdjacentElement("afterend", field);

        const input = field.querySelector("#userPasswordConfirm");
        const toggle = field.querySelector("#gdSignupPasswordConfirmToggle");
        toggle?.addEventListener("click", () => {
            if (!input) return;
            const visible = input.type === "password";
            input.type = visible ? "text" : "password";
            toggle.textContent = visible ? "Hide" : "Show";
            toggle.setAttribute("aria-label", visible ? "Hide confirmation password" : "Show confirmation password");
        });
        return field;
    }

    const originalSetAuthLoginMode = window.setAuthLoginMode;
    if (typeof originalSetAuthLoginMode === "function") {
        window.setAuthLoginMode = function (isLoginMode) {
            const result = originalSetAuthLoginMode.apply(this, arguments);
            const field = ensureSignupConfirmPasswordField();
            const input = document.getElementById("userPasswordConfirm");
            if (field) field.style.display = isLoginMode ? "none" : "grid";
            if (input) input.required = !isLoginMode;
            return result;
        };
    }

    const originalSignupUser = window.signupUser;
    if (typeof originalSignupUser === "function") {
        window.signupUser = async function () {
            const field = ensureSignupConfirmPasswordField();
            const password = document.getElementById("userPassword")?.value || "";
            const confirm = document.getElementById("userPasswordConfirm")?.value || "";
            const message = document.getElementById("authMessage");
            if (field) field.style.display = "grid";
            if (!password || password.length < 8) {
                if (message) message.textContent = "Password must be at least 8 characters.";
                document.getElementById("userPassword")?.focus();
                return false;
            }
            if (password !== confirm) {
                if (message) message.textContent = "Passwords do not match.";
                document.getElementById("userPasswordConfirm")?.focus();
                return false;
            }
            return originalSignupUser.apply(this, arguments);
        };
    }

    function showGoogleSignupSetupPanel() {
    let panel = document.getElementById("gdGoogleSignupSetup");
    if (panel) return panel;
    const metadata = currentUser?.user_metadata || {};
    const suggestedName = String(metadata.full_name || metadata.name || (currentProfile?.name !== "User" ? currentProfile?.name : "") || "").trim();
    panel = document.createElement("section");
    panel.id = "gdGoogleSignupSetup";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "gdGoogleSignupTitle");
    const eyeIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
    const eyeOffIcon = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.1A11 11 0 0 1 12 4.9c5 0 8.3 3.1 10 7.1a13.2 13.2 0 0 1-4.1 4.9"/><path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3.3 7.1 10 7.1c1.2 0 2.3-.2 3.4-.6"/></svg>';
    panel.innerHTML = `
      <div class="gd-google-setup-card">
        <div class="gd-google-setup-head">
          <div class="gd-google-setup-brand">GHARDEKHO</div>
          <span class="gd-google-setup-step"><i aria-hidden="true"></i> SECURE ACCOUNT SETUP</span>
        </div>
        <div class="gd-google-setup-intro">
          <span class="gd-google-setup-eyebrow">ONE LAST STEP</span>
          <h2 id="gdGoogleSignupTitle">Complete your account</h2>
          <p>Confirm your details and set a password to access your GharDekho dashboard.</p>
        </div>
        <form id="gdGoogleSignupSetupForm" novalidate>
          <label class="gd-google-field">
            <span>Full name</span>
            <input id="gdGoogleSignupName" type="text" maxlength="80" autocomplete="name" placeholder="Enter your full name" required>
          </label>
          <label class="gd-google-field">
            <span>Email address</span>
            <input id="gdGoogleSignupEmail" type="email" autocomplete="email" readonly>
          </label>
          <label class="gd-google-field">
            <span>Mobile number</span>
            <div class="gd-google-phone">
              <span class="gd-google-phone-prefix">+91</span>
              <input id="gdGoogleSignupPhone" type="tel" inputmode="numeric" maxlength="10" pattern="[6-9][0-9]{9}" placeholder="10-digit mobile number" autocomplete="tel-national" required>
            </div>
          </label>
          <label class="gd-google-field">
            <span>Create password</span>
            <div class="gd-google-password">
              <input id="gdGoogleSignupPassword" type="password" minlength="8" autocomplete="new-password" placeholder="At least 8 characters" required>
              <button class="gd-google-password-toggle" type="button" data-gd-toggle-password="gdGoogleSignupPassword" aria-label="Show password" aria-pressed="false" title="Show password">${eyeIcon}</button>
            </div>
          </label>
          <label class="gd-google-field">
            <span>Confirm password</span>
            <div class="gd-google-password">
              <input id="gdGoogleSignupConfirm" type="password" minlength="8" autocomplete="new-password" placeholder="Re-enter your password" required>
              <button class="gd-google-password-toggle" type="button" data-gd-toggle-password="gdGoogleSignupConfirm" aria-label="Show password" aria-pressed="false" title="Show password">${eyeIcon}</button>
            </div>
          </label>
          <label class="gd-google-terms">
            <input id="gdGoogleSignupTerms" type="checkbox" required>
            <span>I agree to the <a href="/terms" target="_blank" rel="noopener">Terms of Use</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span>
          </label>
          <p id="gdGoogleSignupMessage" class="gd-google-setup-message" role="status" aria-live="polite"></p>
          <button id="gdGoogleSignupSubmit" type="submit">Complete signup</button>
        </form>
      </div>`;

    const style = document.createElement("style");
    style.id = "gdGoogleSignupSetupStyles";
    style.textContent = `
      #gdGoogleSignupSetup{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px 12px;background:rgba(5,20,18,.80);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);overflow-x:hidden;overflow-y:auto;box-sizing:border-box}
      #gdGoogleSignupSetup *{box-sizing:border-box}
      #gdGoogleSignupSetup .gd-google-setup-card{width:min(100%,500px);max-height:min(820px,calc(100dvh - 32px));overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;background:#fff;border:1px solid #dce8e3;border-radius:26px;padding:clamp(22px,5vw,32px);box-shadow:0 26px 80px rgba(0,0,0,.30);color:#173a36;font-family:inherit}
      #gdGoogleSignupSetup .gd-google-setup-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:25px}
      #gdGoogleSignupSetup .gd-google-setup-brand{font-size:12px;letter-spacing:.22em;font-weight:900;color:#0b766d;white-space:nowrap}
      #gdGoogleSignupSetup .gd-google-setup-step{display:inline-flex;align-items:center;gap:7px;padding:7px 10px;border:1px solid #dfeae5;border-radius:999px;background:#f6faf8;color:#5d716a;font-size:9px;font-weight:850;letter-spacing:.11em;white-space:nowrap}
      #gdGoogleSignupSetup .gd-google-setup-step i{width:7px;height:7px;border-radius:50%;background:#1b927d;box-shadow:0 0 0 3px rgba(27,146,125,.12)}
      #gdGoogleSignupSetup .gd-google-setup-eyebrow{display:block;margin-bottom:8px;color:#0b766d;font-size:10px;font-weight:900;letter-spacing:.18em}
      #gdGoogleSignupSetup h2{margin:0;color:#102e2a;font-size:clamp(26px,5.5vw,33px);font-weight:800;line-height:1.12;letter-spacing:-.045em}
      #gdGoogleSignupSetup .gd-google-setup-intro>p{max-width:390px;margin:10px 0 0;color:#62726c;font-size:14px;line-height:1.55}
      #gdGoogleSignupSetup form{display:grid;gap:15px;margin-top:24px}
      #gdGoogleSignupSetup .gd-google-field{display:grid;gap:7px;min-width:0;color:#233c36;font-size:13px;font-weight:750;line-height:1.35}
      #gdGoogleSignupSetup .gd-google-field>span:first-child{display:block}
      #gdGoogleSignupSetup input:not([type=checkbox]){display:block;box-sizing:border-box;width:100%;min-width:0;height:53px;margin:0;padding:0 15px;border:1px solid #d2ded8;border-radius:14px;background:#fbfdfc;color:#142d28;font-family:inherit;font-size:16px;font-weight:500;line-height:1.2;outline:none;transition:border-color .18s ease,box-shadow .18s ease,background .18s ease}
      #gdGoogleSignupSetup input:not([type=checkbox])::placeholder{color:#85938d;opacity:1}
      #gdGoogleSignupSetup input:not([type=checkbox]):focus{border-color:#168477;background:#fff;box-shadow:0 0 0 4px rgba(22,132,119,.12)}
      #gdGoogleSignupSetup input[readonly]{background:#f0f4f2;color:#64736d;border-color:#e0e7e3;cursor:default}
      #gdGoogleSignupSetup .gd-google-phone{display:grid;grid-template-columns:64px minmax(0,1fr);gap:10px;min-width:0}
      #gdGoogleSignupSetup .gd-google-phone-prefix{display:grid;place-items:center;height:53px;border:1px solid #d2ded8;border-radius:14px;background:#f0f5f2;color:#254a42;font-size:15px;font-weight:850}
      #gdGoogleSignupSetup .gd-google-password{position:relative;width:100%;min-width:0}
      #gdGoogleSignupSetup .gd-google-password input{padding-right:58px}
      #gdGoogleSignupSetup .gd-google-password-toggle{position:absolute;top:50%;right:6px;display:grid;place-items:center;width:42px;height:42px;min-width:42px;margin:0;padding:0;border:0;border-radius:11px;background:transparent;color:#0b766d;cursor:pointer;transform:translateY(-50%);touch-action:manipulation}
      #gdGoogleSignupSetup .gd-google-password-toggle:hover{background:#edf6f3}
      #gdGoogleSignupSetup .gd-google-password-toggle:focus-visible{outline:3px solid rgba(22,132,119,.28);outline-offset:1px}
      #gdGoogleSignupSetup .gd-google-password-toggle svg{display:block;width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
      #gdGoogleSignupSetup .gd-google-terms{display:flex!important;align-items:flex-start;gap:11px;min-width:0;margin-top:2px;color:#53645e;font-size:12px;font-weight:500!important;line-height:1.6}
      #gdGoogleSignupSetup .gd-google-terms input[type=checkbox]{flex:0 0 20px;width:20px;height:20px;min-height:20px;margin:1px 0 0;accent-color:#0b766d;cursor:pointer}
      #gdGoogleSignupSetup .gd-google-terms span{display:block;min-width:0}
      #gdGoogleSignupSetup .gd-google-terms a{color:#08776d;font-weight:750;text-decoration:underline;text-underline-offset:2px}
      #gdGoogleSignupSetup .gd-google-terms a:focus-visible{outline:2px solid #168477;outline-offset:2px;border-radius:2px}
      #gdGoogleSignupMessage{min-height:18px;margin:0;color:#a12f2f!important;font-size:13px!important;line-height:1.45}
      #gdGoogleSignupSubmit{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:54px;margin:0;padding:0 18px;border:0;border-radius:15px;background:#0b3430;color:#fff;font-family:inherit;font-size:15px;font-weight:850;letter-spacing:.01em;cursor:pointer;box-shadow:0 8px 18px rgba(11,52,48,.16);transition:background .18s ease,transform .18s ease,box-shadow .18s ease;touch-action:manipulation}
      #gdGoogleSignupSubmit::after{content:"→";font-size:19px;font-weight:500;line-height:1}
      #gdGoogleSignupSubmit:hover:not(:disabled){background:#10463f;box-shadow:0 10px 22px rgba(11,52,48,.22);transform:translateY(-1px)}
      #gdGoogleSignupSubmit:focus-visible{outline:3px solid rgba(22,132,119,.3);outline-offset:3px}
      #gdGoogleSignupSubmit:disabled{opacity:.62;cursor:wait;box-shadow:none;transform:none}
      #gdGoogleSignupSubmit:disabled::after{content:""}
      @media(max-width:420px){#gdGoogleSignupSetup{align-items:center;padding:10px}#gdGoogleSignupSetup .gd-google-setup-card{max-height:calc(100dvh - 20px);padding:22px 17px 18px;border-radius:22px}#gdGoogleSignupSetup .gd-google-setup-head{margin-bottom:21px}#gdGoogleSignupSetup form{gap:13px;margin-top:20px}}
      @media(max-width:360px){#gdGoogleSignupSetup .gd-google-setup-card{padding:20px 15px 16px;border-radius:20px}#gdGoogleSignupSetup .gd-google-setup-step{padding:6px 8px;font-size:8px}#gdGoogleSignupSetup h2{font-size:26px}#gdGoogleSignupSetup .gd-google-setup-intro>p{font-size:13px}}
      @media(max-height:700px){#gdGoogleSignupSetup{align-items:flex-start;padding-block:10px}#gdGoogleSignupSetup .gd-google-setup-card{max-height:calc(100dvh - 20px)}}
      @media(prefers-reduced-motion:reduce){#gdGoogleSignupSetup *{transition:none!important}}
    `;
;
    document.head.appendChild(style);
    document.body.appendChild(panel);
    const nameInput = panel.querySelector("#gdGoogleSignupName");
    const emailInput = panel.querySelector("#gdGoogleSignupEmail");
    const phoneInput = panel.querySelector("#gdGoogleSignupPhone");
    if (nameInput) nameInput.value = suggestedName;
    if (emailInput) emailInput.value = currentUser?.email || "";
    if (phoneInput) phoneInput.value = String(currentProfile?.phone || metadata.phone || "").replace(/^\+91/, "").replace(/\D/g, "").slice(0, 10);
    panel.querySelectorAll("[data-gd-toggle-password]").forEach(toggle => {
        toggle.addEventListener("click", () => {
            const input = panel.querySelector("#" + toggle.dataset.gdTogglePassword);
            if (!input) return;
            const visible = input.type === "password";
            input.type = visible ? "text" : "password";
            toggle.innerHTML = visible ? eyeOffIcon : eyeIcon;
            toggle.setAttribute("aria-label", visible ? "Hide password" : "Show password");
            toggle.setAttribute("title", visible ? "Hide password" : "Show password");
            toggle.setAttribute("aria-pressed", String(visible));
        });
    });
    panel.querySelector("#gdGoogleSignupSetupForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        const completed = await completePendingOAuthSignup(true);
        if (completed) await updateAuthUI();
    });
    panel.querySelector("#gdGoogleSignupName")?.focus();
    return panel;
}

    async function completePendingOAuthSignup(submitForm) {
    if (sessionStorage.getItem("gd_pending_oauth_signup") !== "true") return true;
    const selectedRole = sessionStorage.getItem("gd_pending_oauth_signup_role") === "owner" ? "owner" : "renter";
    const startedAt = Number(sessionStorage.getItem("gd_pending_oauth_started_at") || 0);
    const createdAt = Date.parse(currentUser?.created_at || "");
    const clearPending = () => {
        ["gd_pending_oauth_signup","gd_pending_oauth_signup_role","gd_pending_oauth_started_at","gd_pending_oauth_password_set"].forEach(key => sessionStorage.removeItem(key));
    };

    if (!currentUser || !currentProfile) {
        showMessage("backendMessage", "Google sign-in is complete, but your account profile is still loading. Please retry in a moment.", "error");
        return false;
    }

    // Detect unfinished Google accounts using durable profile/auth metadata,
    // not only the current OAuth attempt timestamp. This also catches a user
    // who started Google signup earlier, closed the tab, and returned later.
    const authProviders = Array.isArray(currentUser.app_metadata?.providers)
        ? currentUser.app_metadata.providers.map(value => String(value || "").toLowerCase())
        : [String(currentUser.app_metadata?.provider || "").toLowerCase()].filter(Boolean);
    const googleOnlyAccount = authProviders.includes("google") && !authProviders.includes("email");
    const savedPhoneDigits = String(currentProfile.phone || "").replace(/\D/g, "").slice(-10);
    const hasValidSavedPhone = /^[6-9]\d{9}$/.test(savedPhoneDigits);
    const passwordSetupComplete = currentUser.user_metadata?.gdr_password_setup_complete === true;
    const createdDuringAttempt = startedAt > 0 && Number.isFinite(createdAt) && createdAt >= startedAt - 120000;
    const requiresSetup = createdDuringAttempt || !hasValidSavedPhone || (googleOnlyAccount && !passwordSetupComplete);

    if (!requiresSetup) {
        clearPending();
        return true;
    }

    if (!submitForm) {
        showGoogleSignupSetupPanel();
        return false;
    }

    const panel = document.getElementById("gdGoogleSignupSetup");
    const name = String(panel?.querySelector("#gdGoogleSignupName")?.value || "").trim();
    const digits = String(panel?.querySelector("#gdGoogleSignupPhone")?.value || "").replace(/\D/g, "");
    const phone = "+91" + digits;
    const password = String(panel?.querySelector("#gdGoogleSignupPassword")?.value || "");
    const confirmPassword = String(panel?.querySelector("#gdGoogleSignupConfirm")?.value || "");
    const termsAccepted = panel?.querySelector("#gdGoogleSignupTerms")?.checked === true;
    const message = panel?.querySelector("#gdGoogleSignupMessage");
    const button = panel?.querySelector("#gdGoogleSignupSubmit");
    const showError = value => { if (message) message.textContent = value; };

    if (name.length < 2 || name.length > 80) { showError("Enter your full name (2–80 characters)."); panel?.querySelector("#gdGoogleSignupName")?.focus(); return false; }
    if (!/^[6-9]\d{9}$/.test(digits) || /^([0-9])\1{9}$/.test(digits)) { showError("Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9."); panel?.querySelector("#gdGoogleSignupPhone")?.focus(); return false; }
    const phoneError = gharDekhoPhoneError(phone);
    if (phoneError) { showError(phoneError); panel?.querySelector("#gdGoogleSignupPhone")?.focus(); return false; }
    if (password.length < 8) { showError("Password must be at least 8 characters."); panel?.querySelector("#gdGoogleSignupPassword")?.focus(); return false; }
    if (password !== confirmPassword) { showError("Passwords do not match."); panel?.querySelector("#gdGoogleSignupConfirm")?.focus(); return false; }
    if (!termsAccepted) { showError("Please accept the Terms of Use and Privacy Policy."); return false; }

    if (window.__gdGoogleSignupSubmitting) return false;
    window.__gdGoogleSignupSubmitting = true;
    if (button) { button.disabled = true; button.textContent = "Saving account..."; }
    showError("Saving your details securely...");

    try {
        const { data: updatedProfile, error: profileError } = await withAuthTimeout(
            supabaseClient.from("users").update({ name, phone }).eq("id", currentUser.id).select("id,name,email,phone,role,roles").maybeSingle(),
            "Google signup profile",
            12000
        );
        if (profileError || !updatedProfile) {
            showError(profileError?.message || "Your phone number could not be saved. Please check it and retry.");
            return false;
        }
        currentProfile = updatedProfile;

        if (sessionStorage.getItem("gd_pending_oauth_password_set") !== "true") {
            const { data: updatedAuth, error: passwordError } = await withAuthTimeout(
                supabaseClient.auth.updateUser({
                    password,
                    data: {
                        name,
                        phone,
                        role: selectedRole === "owner" ? "owner" : "tenant",
                        roles: selectedRole === "owner" ? ["owner","tenant"] : ["tenant"],
                        gdr_password_setup_complete: true
                    }
                }),
                "Google account password setup",
                12000
            );
            if (passwordError || !updatedAuth?.user) {
                showError(passwordError ? getFriendlyAuthError(passwordError) : "Password setup could not be confirmed. Please retry.");
                return false;
            }
            currentUser = updatedAuth.user;
            sessionStorage.setItem("gd_pending_oauth_password_set", "true");
        }

        const roleReady = await withAuthTimeout(
            saveActiveAccountRole(selectedRole),
            "Google account role setup",
            12000
        ).catch(error => {
            console.warn("Google signup role setup failed:", error);
            return false;
        });
        if (!roleReady || !getAccountRoles(currentProfile).includes(selectedRole)) {
            showError("Your details are saved, but " + (selectedRole === "owner" ? "Owner" : "Renter") + " access could not be verified yet. Your session is safe; retry this step.");
            return false;
        }

        clearPending();
        activeRole = selectedRole;
        pendingLoginRole = selectedRole;
        sessionStorage.setItem("gd_active_role", selectedRole);
        sessionStorage.setItem("gd_pending_login_role", selectedRole);
        sessionStorage.setItem("gd_login_destination", selectedRole);
        panel?.remove();
        document.getElementById("gdGoogleSignupSetupStyles")?.remove();
        return true;
    } catch (error) {
        console.error("Google signup completion failed:", error);
        showError(getFriendlyAuthError(error));
        return false;
    } finally {
        window.__gdGoogleSignupSubmitting = false;
        if (button?.isConnected) { button.disabled = false; button.textContent = "Complete signup"; }
    }
}

    async function loginWithGoogle() {
    const button = document.getElementById("googleLoginBtn");
    const authMessage = document.getElementById("authMessage");
    const isSignupMode = window.__gdAuthMode === "signup";
    const selectedGoogleRole = document.querySelector('input[name="accountRole"]:checked')?.value === "owner" ? "owner" : "renter";

    // Mark every Google attempt. After OAuth, existing complete accounts are
    // recognized from their saved phone/provider/password-setup metadata and go
    // straight to the selected dashboard. New or unfinished accounts must
    // complete phone + password setup before dashboard access.
    sessionStorage.setItem("gd_pending_oauth_signup", "true");
    sessionStorage.setItem("gd_pending_oauth_signup_role", selectedGoogleRole);
    sessionStorage.setItem("gd_pending_oauth_started_at", String(Date.now()));
    sessionStorage.removeItem("gd_pending_oauth_password_set");
    sessionStorage.removeItem("gd_pending_oauth_phone");
    sessionStorage.removeItem("gd_pending_google_owner_phone");
    pendingLoginRole = selectedGoogleRole;
    sessionStorage.setItem("gd_pending_login_role", selectedGoogleRole);
    sessionStorage.setItem("gd_login_destination", selectedGoogleRole);

    if (button) {
        button.disabled = true;
        button.innerHTML = '<span class="google-g-icon" aria-hidden="true">G</span><span>Opening Google...</span>';
    }
    if (authMessage) authMessage.textContent = isSignupMode
        ? "Continue with Google. We will collect your phone and password securely after verification."
        : "Redirecting to Google. New or unfinished accounts will complete phone and password setup after verification.";

    try {
        const redirectTo = window.location.origin + window.location.pathname;
        const { error } = await supabaseClient.auth.signInWithOAuth({
            provider: "google",
            options: { redirectTo }
        });
        if (error) {
            console.error("Google login error:", error);
            if (authMessage) authMessage.textContent = getFriendlyAuthError(error);
            ["gd_pending_oauth_signup","gd_pending_oauth_signup_role","gd_pending_oauth_started_at","gd_pending_oauth_password_set"].forEach(key => sessionStorage.removeItem(key));
        }
    } catch (error) {
        console.error("Google login error:", error);
        if (authMessage) authMessage.textContent = "Google sign-in could not be started. Please try again.";
        ["gd_pending_oauth_signup","gd_pending_oauth_signup_role","gd_pending_oauth_started_at","gd_pending_oauth_password_set"].forEach(key => sessionStorage.removeItem(key));
    } finally {
        if (button) {
            button.disabled = false;
            button.innerHTML = '<span class="google-g-icon" aria-hidden="true">G</span><span>Continue with Google</span>';
        }
    }
}

    async function updatePassword() {
    const newPassword = document.getElementById("newPassword")?.value || "";
    const confirmPassword = document.getElementById("confirmNewPassword")?.value || "";
    const message = document.getElementById("passwordResetMessage");
    const button = document.getElementById("updatePasswordBtn");

    if (newPassword.length < 8) {
        if (message) message.textContent = "New password must be at least 8 characters.";
        return;
    }
    if (newPassword !== confirmPassword) {
        if (message) message.textContent = "Passwords do not match.";
        return;
    }
    if (window.__gdPasswordUpdateSubmitting) return;
    window.__gdPasswordUpdateSubmitting = true;
    if (button) { button.disabled = true; button.textContent = "Updating password..."; }
    if (message) message.textContent = "Updating password securely...";

    try {
        const { data: updatedUser, error } = await withAuthTimeout(
            supabaseClient.auth.updateUser({ password: newPassword }),
            "Password reset update",
            15000
        );
        if (error) {
            console.error("Password reset update error:", error);
            if (message) message.textContent = getFriendlyAuthError(error);
            return;
        }
        if (!updatedUser?.user) {
            if (message) message.textContent = "Password update could not be confirmed. Your session is unchanged; please retry.";
            return;
        }

        // Supabase updateUser keeps the authenticated recovery session alive.
        // First-time password creation is handled in the Google signup flow and
        // never sets the PASSWORD_RECOVERY flag.
        currentUser = updatedUser.user;
        // Allow Supabase's USER_UPDATED event to restore the dashboard instead
        // of reopening the one-time reset screen.
        window.__gdPasswordRecovery = false;
        document.body.classList.remove("gd-password-recovery", "gd-auth-page");
        const sessionResult = await supabaseClient.auth.getSession();
        if (sessionResult.error || !sessionResult.data?.session) {
            if (message) message.textContent = "Your password was updated, but the recovery session could not be restored. Please sign in with your new password.";
            return;
        }
        currentUser = sessionResult.data.session.user;

        const previousDestination = sessionStorage.getItem("gd_login_destination") ||
            sessionStorage.getItem("gd_pending_login_role") ||
            sessionStorage.getItem("gd_active_role");
        const { profile, error: profileError } = await loadOwnProfileWithRetry();
        currentProfile = profile || null;
        if (!currentProfile && profileError) {
            console.warn("Profile could not be restored immediately after password reset:", profileError);
        }

        const availableRoles = currentProfile ? getAccountRoles(currentProfile) : [];
        let destination = previousDestination === "owner" || previousDestination === "renter"
            ? previousDestination
            : "";
        if (!destination) {
            destination = currentProfile?.role === "owner" || (availableRoles.includes("owner") && !availableRoles.includes("renter"))
                ? "owner"
                : "renter";
        }
        if (destination === "owner" && availableRoles.length && !availableRoles.includes("owner")) {
            destination = availableRoles.includes("renter") ? "renter" : "owner";
        }
        activeRole = destination;
        pendingLoginRole = destination;
        sessionStorage.setItem("gd_active_role", destination);
        sessionStorage.setItem("gd_pending_login_role", destination);
        sessionStorage.setItem("gd_login_destination", destination);

        passwordResetVerified = false;
        window.__gdPasswordRecovery = false;
        document.body.classList.remove("gd-password-recovery", "gd-auth-page");
        document.getElementById("passwordResetSection")?.style.setProperty("display", "none", "important");
        document.getElementById("loginSection")?.style.setProperty("display", "none", "important");
        document.getElementById("newPassword").value = "";
        document.getElementById("confirmNewPassword").value = "";
        try {
            window.history.replaceState({}, document.title, window.location.origin + window.location.pathname);
        } catch (historyError) {
            console.warn("Could not clean password reset URL:", historyError);
        }

        await withAuthTimeout(updateAuthUI(), "Restore dashboard after password update", 15000);
        if (message) message.textContent = "Password updated successfully. Your session is active and your dashboard is ready.";
        showMessage("backendMessage", "Password updated successfully. Your session is active. ✓", "success");
        scrollToSection("dashboardSection");
    } catch (error) {
        console.error("Password reset update exception:", error);
        if (message) message.textContent = "Password update could not be completed. Your session has been kept; please retry.";
    } finally {
        window.__gdPasswordUpdateSubmitting = false;
        if (button) { button.disabled = false; button.textContent = "Set New Password"; }
    }
}

    window.ensureSignupConfirmPasswordField = ensureSignupConfirmPasswordField;
    window.showGoogleSignupSetupPanel = showGoogleSignupSetupPanel;
    window.completePendingOAuthSignup = completePendingOAuthSignup;
    window.loginWithGoogle = loginWithGoogle;
    window.updatePassword = updatePassword;
    window.__gdrAuthUnifiedReady = true;
})();
