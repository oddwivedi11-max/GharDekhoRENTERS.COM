


































/* =========================================================
           GHARDEKHO - SUPABASE FRONTEND
           Cleaned and repaired version
           ========================================================= */

        const SUPABASE_URL =
            "https://gktmaiwqvtusnegevdle.supabase.co";

        const SUPABASE_PUBLISHABLE_KEY =
            "sb_publishable_b1ExSH1OMLq9HiVQZ-8ewg_4wjK8AED";

        const supabaseClient =
            window.supabase.createClient(
                SUPABASE_URL,
                SUPABASE_PUBLISHABLE_KEY,
                {
                    auth: {
                        // GharDekho is a static browser app. Use Supabase's
                        // implicit browser flow for password recovery so the
                        // recovery session arrives directly in the URL hash.
                        // detectSessionInUrl consumes the recovery token once
                        // and emits PASSWORD_RECOVERY for the reset screen.
                        flowType: "implicit",
                        detectSessionInUrl: true,
                        persistSession: true,
                        autoRefreshToken: true
                    }
                }
            );
        window.__gdrSupabaseClient = supabaseClient;

        /* =========================================================
           GLOBAL STATE
           ========================================================= */

        let currentUser = null;
        let currentProfile = null;
        let currentProperty = null;
        let allProperties = [];

        let userLatitude = null;
        let userLongitude = null;

        let verifiedPropertyLocation = null;
        window.__gdrSetPropertyLocation = function(address, latitude, longitude) {
            const input = document.getElementById("propertyLocation");
            const safeAddress = String(address || input?.value || "").trim();
            const lat = Number(latitude), lng = Number(longitude);
            if (!safeAddress || !Number.isFinite(lat) || !Number.isFinite(lng)) return false;
            if (input) {
                input.value = safeAddress;
                input.dispatchEvent(new Event("input", { bubbles: true }));
                input.dataset.gdSelectedLat = String(lat);
                input.dataset.gdSelectedLng = String(lng);
                input.dataset.gdSelectedDisplayName = safeAddress;
                input.dataset.gdLocationSelected = "1";
            }
            verifiedPropertyLocation = { address: safeAddress, latitude: lat, longitude: lng };
            const status = document.getElementById("verificationMessage");
            if (status) status.textContent = "✓ Map location confirmed. Coordinates will be saved with this property.";
            const verify = document.getElementById("verifyLocationBtn");
            if (verify) verify.textContent = "✓ Location Selected";
            return true;
        };
        let isSubmittingProperty = false;
        let selectedPropertyImageFile = null;
        let isSubmittingVisit = false;
        let isAuthenticating = false;
        let currentOwnerProfile = null;
        let ownerPropertiesCache = [];
        let gdOwnerProfileRequest = null;

        // Coalesce simultaneous dashboard requests into one owner-profile RPC.
        // The promise is cleared after completion so later explicit refreshes stay fresh.
        function getMyOwnerProfileShared() {
            if (!gdOwnerProfileRequest) {
                gdOwnerProfileRequest = Promise.resolve(supabaseClient.rpc("get_my_owner_profile"))
                    .finally(() => { gdOwnerProfileRequest = null; });
            }
            return gdOwnerProfileRequest;
        }

        const APP_LIMITS = Object.freeze({
            maxPropertyLoad: 100,
            maxTitleLength: 120,
            maxLocationLength: 300,
            maxDescriptionLength: 3000,
            maxRent: 10000000,
            maxBhk: 20
        });

        function getSafeErrorMessage(error, fallback = "Something went wrong. Please try again.") {
            const code = String(error?.code || "");
            const message = String(error?.message || "").toLowerCase();

            if (code === "23505") return "This record already exists.";
            if (code === "23503") return "This request refers to a record that no longer exists.";
            if (code === "42501" || message.includes("row-level security")) {
                return "You do not have permission to perform this action.";
            }
            if (code === "P0001" || code === "23514" || code === "23502" || code === "22P02") {
                const raw = String(error?.message || "").trim();
                if (raw) return raw.replace(/^ERROR:\s*/i, "");
            }
            if (message.includes("network") || message.includes("fetch")) {
                return "Network error. Please check your connection and try again.";
            }
            return fallback;
        }

        /*
         * AUTH FLOW SAFETY:
         * Never leave the Login/Create Account button stuck forever if a
         * Supabase Auth/RLS request becomes slow or never resolves.
         * The underlying request is not cancelled; the UI simply regains
         * control after the timeout and shows a useful error.
         */
        function withAuthTimeout(promise, label = "Authentication request", timeoutMs = 12000) {
            let timer;
            const timeout = new Promise((_, reject) => {
                timer = setTimeout(() => reject(new Error(
                    label + " timed out. Please check your internet connection and try again."
                )), timeoutMs);
            });
            return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
        }

        /* =========================================================
           COMMON HELPERS
           ========================================================= */

        function showMessage(elementId, message, type = "success") {
            const element = document.getElementById(elementId);

            if (!element) {
                console.warn("Message element not found:", elementId);
                return;
            }

            element.textContent = message;
            if (elementId === "backendMessage") {
                element.className = "backend-message " + type;

                // Keep the submission result visible next to the mobile
                // Submit button, where it cannot be missed after validation.
                const mobileStatus = document.getElementById("mobilePropertySubmitStatus");
                if (mobileStatus) {
                    mobileStatus.textContent = message;
                    mobileStatus.className = "mobile-property-submit-status " + type;
                }
            } else {
                element.className = "small-text " + type;
            }
        }

        function scrollToSection(sectionId) {
            const section = document.getElementById(sectionId);
            if (!section) return;
            requestAnimationFrame(function(){
                section.scrollIntoView({behavior: "auto", block:"start"});
            });
        }

        
function setAuthLoginMode(isLoginMode){
    const mode = isLoginMode ? "signin" : "signup";
    const selectedRole = document.querySelector('input[name="accountRole"]:checked')?.value === "owner" ? "owner" : "renter";
    const phoneVisible = !isLoginMode;
    window.__gdAuthMode = mode;
    const confirmField = ensureSignupConfirmPasswordField();
    const confirmInput = document.getElementById("userPasswordConfirm");
    if (confirmField) confirmField.style.display = isLoginMode ? "none" : "grid";
    if (confirmInput) confirmInput.required = !isLoginMode;
    const phoneField = document.getElementById("userPhone")?.closest(".gd-v4-field");
    const phoneInput = document.getElementById("userPhone");
    const nameField = document.getElementById("userName")?.closest(".gd-v4-field");
    const termsField = document.getElementById("signupTermsField");
    const title = document.getElementById("premiumAuthTitle");
    const intro = document.getElementById("premiumAuthIntro");
    const signupButton = document.getElementById("signupBtn");
    const loginButton = document.getElementById("loginSubmitBtn");
    const signInTab = document.getElementById("authSignInTab");
    const signUpTab = document.getElementById("authSignUpTab");

    if (phoneField) {
        phoneField.dataset.gdAuthMode = mode;
        phoneField.style.display = phoneVisible ? "grid" : "none";
    }
    if (phoneInput) {
        phoneInput.required = !isLoginMode;
        phoneInput.setAttribute("aria-required", isLoginMode ? "false" : "true");
    }
    if (nameField) nameField.style.display = isLoginMode ? "none" : "";
    if (termsField) termsField.style.display = isLoginMode ? "none" : "grid";
    if (signupButton) signupButton.style.display = isLoginMode ? "none" : "";
    if (loginButton) loginButton.style.display = isLoginMode ? "" : "none";
    if (signInTab) {
        signInTab.style.background = isLoginMode ? "#0b3430" : "transparent";
        signInTab.style.color = isLoginMode ? "#fff" : "#0b3430";
    }
    if (signUpTab) {
        signUpTab.style.background = isLoginMode ? "transparent" : "#0b3430";
        signUpTab.style.color = isLoginMode ? "#0b3430" : "#fff";
    }
    if (title) title.textContent = isLoginMode
        ? (selectedRole === "owner" ? "Welcome back, Owner" : "Welcome back, Renter")
        : (selectedRole === "owner" ? "Create your Owner account" : "Create your Renter account");
    if (intro) intro.textContent = isLoginMode
        ? (selectedRole === "owner"
            ? "Sign in to manage properties and respond to direct renter enquiries."
            : "Sign in to discover homes, save properties and contact owners directly.")
        : (selectedRole === "owner"
            ? "Create your Owner profile, then list your property after signing in."
            : "Create your Renter profile to discover homes, save favourites and contact owners directly.");

    if (typeof window.__gdSyncAuthPhoneMode === "function") {
        window.__gdSyncAuthPhoneMode();
    }
}

function showSignInPage(){
    setAuthLoginMode(true);
    document.getElementById("authMessage").textContent = "";
    try { history.replaceState({gdAuth:true, mode:"signin"},"","#login"); } catch(e) {}
}

function showSignUpPage(){
    setAuthLoginMode(false);
    document.getElementById("authMessage").textContent = "";
    try { history.replaceState({gdAuth:true, mode:"signup"},"","#signup"); } catch(e) {}
    document.getElementById("userName")?.focus();
}

function prepareSignupForm(){
    showSignUpPage();
}

function applyLoginRolePresentation(role){
    const selectedRole = role === "owner" ? "owner" : "renter";
    const signupMode = window.__gdAuthMode === "signup";
    setAuthLoginMode(!signupMode);

    const title = document.getElementById("premiumAuthTitle");
    const intro = document.getElementById("premiumAuthIntro");
    const brand = document.getElementById("gdAuthBrandText");
    const hint = document.getElementById("loginRoleHint");
    const benefit = document.getElementById("gdAuthBenefit3");

    if (signupMode) {
        if (title) title.textContent = selectedRole === "owner" ? "Create your Owner account" : "Create your Renter account";
        if (intro) intro.textContent = selectedRole === "owner"
            ? "Create your Owner profile, then list your property after signing in."
            : "Create your Renter profile to discover homes, save favourites and contact owners directly.";
        if (hint) hint.textContent = selectedRole === "owner"
            ? "Owner selected. Enter your details. The same mobile number can also be used for one Renter account."
            : "Renter selected. Enter your details. The same mobile number can also be used for one Owner account.";
    } else {
        if (title) title.textContent = selectedRole === "owner" ? "Welcome back, Owner" : "Welcome back, Renter";
        if (intro) intro.textContent = selectedRole === "owner"
            ? "Sign in to manage properties and respond to direct renter enquiries."
            : "Sign in to discover homes, save properties and contact owners directly.";
        if (hint) hint.textContent = selectedRole === "owner"
            ? "Owner sign-in: enter your mobile number before continuing with Google. Password sign-in uses your registered credentials; missing numbers are collected before Owner access."
            : "Sign in with your registered email and password. No phone number is needed for Renter sign-in.";
    }

    if (brand) brand.textContent = selectedRole === "owner"
        ? "A dedicated workspace for owners to list, edit and manage rental properties."
        : "A simple rental experience for discovering homes and contacting owners directly.";
    if (benefit) benefit.textContent = selectedRole === "owner"
        ? "Manage your listings with ease"
        : "Find homes that fit your needs";
}

function bindLoginRoleControls(){
    const renter=document.getElementById("roleRenter");
    const owner=document.getElementById("roleOwner");
    [renter,owner].forEach(function(control){
        if(!control || control.dataset.gdRoleBound==="1") return;
        control.dataset.gdRoleBound="1";
        control.addEventListener("change",function(){
            if(!control.checked) return;
            const role=control.value === "owner" ? "owner" : "renter";
            pendingLoginRole=role;
            activeRole=role;
            sessionStorage.setItem("gd_pending_login_role",role);
            sessionStorage.setItem("gd_active_role",role);
            localStorage.setItem("gd_preferred_role",role);
            applyLoginRolePresentation(role);
        });
    });
}

function clearAuthFormFields(){
    const ids=["userName","userEmail","userPhone","userPassword","newPassword","confirmNewPassword"];
    ids.forEach(id=>{const el=document.getElementById(id);if(el){el.value="";el.setAttribute("autocomplete",id==="userPassword"?"new-password":"off");}});

    /*
     * ADMIN LOGIN MUST NOT be overwritten by the normal Renter/Owner
     * presentation. openAdminLogin() calls openLoginSection("renter") to
     * open the auth shell, and that function schedules clearAuthFormFields()
     * more than once. Previously those delayed calls changed the Admin screen
     * back to "Welcome back, Renter". Keep Admin presentation authoritative
     * until the admin login attempt finishes.
     */
    const adminRoute =
        window.location.pathname.replace(/\/+$/, "") === "/admin" ||
        window.location.pathname.replace(/\/+$/, "") === "/admin/control" || window.location.pathname.replace(/\/+$/, "") === "/admin/control.html" ||
        new URLSearchParams(window.location.search).get("admin") === "1";
    const adminMode =
        adminRoute &&
        (window.__gdAdminLoginRequested === true ||
         sessionStorage.getItem("gd_login_destination") === "admin");

    if (adminMode) {
        const title=document.getElementById("premiumAuthTitle");
        const intro=document.getElementById("premiumAuthIntro");
        const brand=document.getElementById("gdAuthBrandText");
        const hint=document.getElementById("loginRoleHint");
        const signup=document.getElementById("signupBtn");
        const google=document.getElementById("googleLoginBtn");
        const roleSwitch=document.querySelector(".role-switch");
        const adminBtn=document.getElementById("adminLoginModeBtn");

        if(title) title.textContent="Admin Login";
        if(intro) intro.textContent="Secure administrator access. Email and password only.";
        if(brand) brand.textContent="Restricted GharDekho administration workspace.";
        if(hint) hint.textContent="Only the authorized admin account can enter the Admin Control Center.";
        if(signup) signup.style.display="none";
        if(google) google.style.display="none";
        if(roleSwitch) roleSwitch.style.display="none";
        if(adminBtn) adminBtn.style.display="none";
    } else {
        const renter=document.getElementById("roleRenter"),owner=document.getElementById("roleOwner");
        const roleToRestore = pendingLoginRole === "owner" ? "owner" : "renter";
        if(renter) renter.checked = roleToRestore === "renter";
        if(owner) owner.checked = roleToRestore === "owner";
        bindLoginRoleControls();
        applyLoginRolePresentation(roleToRestore);
    }

    const msg=document.getElementById("authMessage");
    if(msg)msg.textContent="";
}

function openLoginSection(role){
    const e=document.getElementById("loginSection");if(!e)return false;
    window.__gdRoleAccessDenied = false;
    // A plain Login button always starts in Renter mode. Owner mode is entered
    // only when the user explicitly clicks "Login as Owner" / selects Owner.
    const requestedRole = role === "owner" ? "owner" : "renter";
    pendingLoginRole = requestedRole;
    activeRole = requestedRole;
    sessionStorage.setItem("gd_pending_login_role", requestedRole);
    sessionStorage.setItem("gd_active_role", requestedRole);
    window.__gdAuthRequested=true;
    document.body.classList.add("gd-auth-page");
    const home=document.getElementById("homeSection"),props=document.getElementById("propertiesSection"),landing=document.getElementById("loggedOutLanding"),reset=document.getElementById("passwordResetSection");
    if(home)home.style.display="none";
    if(props)props.style.display="none";
    if(landing)landing.style.display="none";
    if(reset)reset.style.display="none";
    e.style.display="block";
    const gateway=document.getElementById("gdAuthGateway"),form=document.getElementById("gdAuthFormShell");
    if(gateway)gateway.style.display="none";
    if(form)form.style.display="grid";
    try{history.pushState({gdAuth:true},"","#login");}catch(err){}
    clearAuthFormFields();
    // Clear only before the form becomes interactive. Delayed clears can erase
    // a name, phone or password the user has already started entering.
    requestAnimationFrame(()=>e.scrollIntoView({behavior:"smooth",block:"start"}));
    return false;
}
async function openLoginAs(role, requestedMode){
    const selectedRole = role === "owner" ? "owner" : "renter";
    const selectedAuthMode = requestedMode === "signup" ? "signup" : "signin";

    // Public Renter/Owner entry ALWAYS exits Admin mode.
    window.__gdAdminLoginRequested = false;
    sessionStorage.removeItem("gd_login_destination");
    sessionStorage.removeItem("gd_pending_login_role");
    sessionStorage.removeItem("gd_active_role");

    // If a user is already authenticated in the other role, start a clean
    // login flow instead of allowing the old dashboard/session to repaint.
    // This is important when switching Renter <-> Owner from the homepage.
    if (currentUser && activeRole !== selectedRole) {
        try {
            await supabaseClient.auth.signOut();
        } catch (err) {
            console.warn("Role switch sign-out failed:", err);
        }
        currentUser = null;
        currentProfile = null;
        activeRole = selectedRole;
        pendingLoginRole = selectedRole;
        resetRoleSpecificUI();
    }

    // Admin routes are handled by the dedicated admin flow above.
    // Never convert /admin or ?admin=1 into the public #login route.
    pendingLoginRole = selectedRole;
    activeRole = selectedRole;
    sessionStorage.setItem("gd_pending_login_role", selectedRole);
    localStorage.setItem("gd_preferred_role", selectedRole);
    sessionStorage.setItem("gd_active_role", selectedRole);
    localStorage.setItem("gd_preferred_role", selectedRole);

    const o=document.getElementById("roleOwner");
    const r=document.getElementById("roleRenter");
    const gateway=document.getElementById("gdAuthGateway");
    const form=document.getElementById("gdAuthFormShell");

    openLoginSection(selectedRole);

    if(gateway) gateway.style.display="none";
    if(form) form.style.display="grid";
    if(o) o.checked = selectedRole === "owner";
    if(r) r.checked = selectedRole === "renter";

    bindLoginRoleControls();

    // New-user role CTAs explicitly request Sign Up. The regular Login button,
    // mobile Account entry, logout recovery and protected dashboard actions
    // continue to call openLoginAs(role) and therefore remain on Login.
    if (selectedAuthMode === "signup") {
        showSignUpPage();
    } else {
        showSignInPage();
    }
    applyLoginRolePresentation(selectedRole);
}

async function openSignupAs(role){
    return openLoginAs(role, "signup");
}
window.openSignupAs = openSignupAs;

function openPrivateAdminAccess(){
    // Admin access is intentionally not exposed on the public login screen.
    // The URL is only an entry point; Supabase admin authorization remains required.
    const params = new URLSearchParams(window.location.search);
    const adminQuery = params.get("admin") === "1";
    // Keep the admin route authoritative for the entire page lifecycle.
    // Do NOT strip ?admin=1: other route guards use this flag to prevent
    // the public homepage from repainting after the admin login redirect.
    const normalizedPath = window.location.pathname.replace(/\/+$/, "") || "/";
    if (normalizedPath !== "/admin" && !adminQuery && window.__gdAdminHardRoute !== true) return;
    window.__gdAdminHardRoute = true;
    document.documentElement.classList.add("gd-admin-hard-route");
    try {
        const cleanUrl = normalizedPath === "/admin/control"
            ? window.location.origin + "/admin/control.html"
            : window.location.origin + "/admin/control.html";
        window.history.replaceState({gdAdmin:true}, document.title, cleanUrl);
    } catch (err) {}
    openAdminLogin();
}

function openAdminLogin(){
    document.documentElement.classList.add('gd-admin-route');
    document.body.classList.add('gd-auth-page');
    document.body.classList.remove('gd-owner-mode','gd-renter-mode');
    /*
     * Admin is a separate destination. Never fall back to the Renter
     * dashboard or the Renter login presentation when Admin is selected.
     */
    if (currentUser && isAdminAccount()) {
        window.__gdAdminLoginRequested = false;
        activeRole = "admin";
        pendingLoginRole = "admin";
        sessionStorage.setItem("gd_active_role", "admin");
        sessionStorage.setItem("gd_pending_login_role", "admin");
        sessionStorage.setItem("gd_login_destination", "admin");
        setRoleSpecificUI("admin");
        const loginSection = document.getElementById("loginSection");
        if (loginSection) loginSection.style.display = "none";
        const dashboard = document.getElementById("dashboardSection");
        if (dashboard) dashboard.style.display = "block";
        renderActiveDashboard();
        openAdminArea();
        return;
    }

    window.__gdAdminLoginRequested = true;

    // IMPORTANT: Admin login must never pass through the public renter
    // login helper. That helper intentionally restores the public #login
    // route and can allow the landing page to repaint. Build the admin
    // presentation directly instead.
    const adminLoginSection = document.getElementById("loginSection");
    const adminAuthForm = document.getElementById("gdAuthFormShell");
    const adminGateway = document.getElementById("gdAuthGateway");
    const adminHome = document.getElementById("homeSection");
    const adminLanding = document.getElementById("loggedOutLanding");
    const adminProps = document.getElementById("propertiesSection");
    const adminVisit = document.getElementById("visitSection");
    const adminDetails = document.getElementById("propertyDetails");
    const adminDashboard = document.getElementById("dashboardSection");
    if(adminHome) adminHome.style.setProperty("display","none","important");
    if(adminLanding) adminLanding.style.setProperty("display","none","important");
    if(adminProps) adminProps.style.setProperty("display","none","important");
    if(adminVisit) adminVisit.style.setProperty("display","none","important");
    if(adminDetails) adminDetails.style.setProperty("display","none","important");
    if(adminGateway) adminGateway.style.setProperty("display","none","important");
    if(adminDashboard) adminDashboard.style.setProperty("display","none","important");
    if(adminLoginSection) adminLoginSection.style.setProperty("display","grid","important");
    if(adminAuthForm) adminAuthForm.style.setProperty("display","grid","important");

    // Keep the Admin destination authoritative after the direct presentation
    // changes the temporary auth hash to #login.
    activeRole = "admin";
    pendingLoginRole = "admin";
    sessionStorage.setItem("gd_active_role", "admin");
    sessionStorage.setItem("gd_pending_login_role", "admin");
    sessionStorage.setItem("gd_login_destination", "admin");
    try {
        window.history.replaceState({gdAdmin:true}, document.title, window.location.origin + "/admin/control.html");
    } catch (err) {}

    const gateway=document.getElementById("gdAuthGateway");
    const form=document.getElementById("gdAuthFormShell");
    if(gateway) gateway.style.display="none";
    if(form) form.style.display="grid";

    const title=document.getElementById("premiumAuthTitle");
    const intro=document.getElementById("premiumAuthIntro");
    const brand=document.getElementById("gdAuthBrandText");
    const hint=document.getElementById("loginRoleHint");
    const signup=document.getElementById("signupBtn");
    const google=document.getElementById("googleLoginBtn");
    const roleSwitch=document.querySelector(".role-switch");
    const adminBtn=document.getElementById("adminLoginModeBtn");

    if(title) title.textContent="Admin Login";
    if(intro) intro.textContent="Secure administrator access. Email and password only.";
    if(brand) brand.textContent="Restricted GharDekho administration workspace.";
    if(hint) hint.textContent="Only the authorized admin account can enter the Admin Control Center.";
    if(signup) signup.style.display="none";
    if(google) google.style.display="none";
    if(roleSwitch) roleSwitch.style.display="none";
    if(adminBtn) adminBtn.style.display="none";
}

        async function openOwnerArea() {
            if (!currentUser) {
                openLoginSection("owner");
                return;
            }
            if (!accountHasRole("owner")) {
                showMessage("backendMessage", "This account is not registered as an owner.", "error");
                return;
            }

            // Returning to "For Owners" must ALWAYS leave owner-explore/search
            // mode. Previously the dashboard nav only scrolled to the dashboard,
            // so the renter search surface could remain visible underneath the
            // owner dashboard after "Explore Near Property by me" was used.
            ownerExploreMode = false;
            setRoleSpecificUI("owner");
            updateDashboardRoleSwitcher();
            await renderActiveDashboard();

            const backendMessage = document.getElementById("backendMessage");
            if (backendMessage) {
                backendMessage.textContent = "";
                backendMessage.className = "backend-message";
            }

            scrollToSection("dashboardSection");
        }

        function formatRent(rent) {
            return "₹" +
                Number(rent || 0).toLocaleString("en-IN") +
                "/month";
        }

        function escapeHtml(value) {
            if (value === null || value === undefined) {
                return "";
            }

            return String(value)
                .replaceAll("&", "&amp;")
                .replaceAll("<", "&lt;")
                .replaceAll(">", "&gt;")
                .replaceAll('"', "&quot;")
                .replaceAll("'", "&#039;");
        }

        function getDefaultPropertyImage() {
            return "/assets/gdr-property-placeholder.svg";
        }

        /* =========================================================
           AUTH - EMAIL + PASSWORD
           ========================================================= */

        const storedPreferredRole =
            sessionStorage.getItem("gd_active_role") ||
            localStorage.getItem("gd_preferred_role") ||
            "renter";
        let activeRole = storedPreferredRole === "owner" ? "owner" : "renter";
        let pendingLoginRole =
            (sessionStorage.getItem("gd_pending_login_role") ||
             localStorage.getItem("gd_preferred_role") ||
             "renter") === "owner" ? "owner" : "renter";
        let ownerExploreMode = false;
        let passwordResetEmail = "";
        let passwordResetVerified = false;

        /* Property Details navigation is explicit and independent of dashboard rendering. */
        const GDR_PROPERTY_DETAILS_SCREEN_IDS = [
            "loggedOutLanding","homeSection","propertiesSection","dashboardSection",
            "renterDashboard","ownerDashboard","adminDashboard","renterFindHomeSection",
            "ownerNearbyMapSection","ownerNearbyHomesSection","ownerMapSection",
            "visitSection","loginSection","passwordResetSection","gdAuthGateway",
            "propertyDetails","gdMobileBottomNav","gdrxCompare","gdrxCompareStudio"
        ];
        function captureGdrPropertyDetailsOrigin() {
            const screens = GDR_PROPERTY_DETAILS_SCREEN_IDS.map(id => {
                const el = document.getElementById(id);
                if (!el) return null;
                return {
                    id,
                    display: el.style.getPropertyValue("display"),
                    displayPriority: el.style.getPropertyPriority("display"),
                    hidden: el.hasAttribute("hidden"),
                    ariaHiddenPresent: el.hasAttribute("aria-hidden"),
                    ariaHidden: el.getAttribute("aria-hidden"),
                    scrollTop: el.scrollTop,
                    scrollLeft: el.scrollLeft
                };
            }).filter(Boolean);
            const routeClasses = ["gd-owner-mode","gd-owner-explore-mode","gd-renter-mode","gd-renter-explore-mode","gd-authenticated","gdrx-studio-open"];
            const classes = {};
            routeClasses.forEach(name => { classes[name] = document.body.classList.contains(name); });
            return {open:false,historyPushed:false,propertyId:null,screens,classes,ownerExploreMode,scrollX:window.scrollX||0,scrollY:window.scrollY||0};
        }
        function openGdrPropertyDetailsNavigation(propertyId, origin, fromHistory) {
            let nav = window.__gdrPropertyDetailsNavigation;
            if (nav && nav.open) {
                nav.propertyId = String(propertyId);
                try {
                    history.replaceState(Object.assign({},history.state||{},{gdrPropertyDetails:{propertyId:String(propertyId)}}),document.title,window.location.href);
                } catch (_) {}
                return nav;
            }
            nav = origin || captureGdrPropertyDetailsOrigin();
            nav.open = true;
            nav.propertyId = String(propertyId);
            window.__gdrPropertyDetailsNavigation = nav;
            if (fromHistory) {
                nav.historyPushed = true;
            } else {
                try {
                    history.pushState(Object.assign({},history.state||{},{gdrPropertyDetails:{propertyId:String(propertyId)}}),document.title,window.location.href);
                    nav.historyPushed = true;
                } catch (error) { console.warn("GDR Property Details history state could not be saved:",error); }
            }
            return nav;
        }
        function restoreGdrPropertyDetailsOrigin() {
            const nav = window.__gdrPropertyDetailsNavigation;
            if (!nav || !nav.open) return false;
            window.__gdrPropertyDetailsNavigation = null;
            ownerExploreMode = Boolean(nav.ownerExploreMode);
            Object.entries(nav.classes||{}).forEach(([name,present])=>document.body.classList.toggle(name,Boolean(present)));
            (nav.screens||[]).forEach(snapshot=>{
                const el=document.getElementById(snapshot.id);if(!el)return;
                if(snapshot.display)el.style.setProperty("display",snapshot.display,snapshot.displayPriority||"");
                else el.style.removeProperty("display");
                if(snapshot.hidden)el.setAttribute("hidden","");else el.removeAttribute("hidden");
                if(snapshot.ariaHiddenPresent)el.setAttribute("aria-hidden",snapshot.ariaHidden==null?"":snapshot.ariaHidden);
                else el.removeAttribute("aria-hidden");
                el.scrollTop=snapshot.scrollTop||0;el.scrollLeft=snapshot.scrollLeft||0;
            });
            const restoreScroll=()=>{
                window.scrollTo(nav.scrollX||0,nav.scrollY||0);
                const map=window.GDRMapExperience;
                if(map&&typeof map.invalidateVisibleMaps==="function")map.invalidateVisibleMaps();
            };
            if(typeof window.requestAnimationFrame==="function")window.requestAnimationFrame(restoreScroll);else setTimeout(restoreScroll,0);
            return true;
        }
        if (!window.__gdrPropertyDetailsPopstateBound) {
            window.__gdrPropertyDetailsPopstateBound = true;
            window.addEventListener("popstate",event=>{
                const nav=window.__gdrPropertyDetailsNavigation;
                if(nav&&nav.open){restoreGdrPropertyDetailsOrigin();return;}
                const route=event&&event.state&&event.state.gdrPropertyDetails;
                if(route&&route.propertyId&&typeof window.openPropertyDetails==="function")window.openPropertyDetails(route.propertyId,{fromHistory:true});
            });
        }


        function isValidGharDekhoPhone(phone) {
    const normalized = normalizePhone(phone);
    const digits = normalized.replace(/^\+91/, "");
    return /^\+91[6-9]\d{9}$/.test(normalized) && !/^([0-9])\1{9}$/.test(digits);
}
function gharDekhoPhoneError(phone) {
    const normalized = normalizePhone(phone);
    const digits = normalized.replace(/^\+91/, "");
    if (!/^\+91[6-9]\d{9}$/.test(normalized)) return "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.";
    if (/^([0-9])\1{9}$/.test(digits)) return "Repeated or dummy phone numbers are not allowed.";
    return "";
}
function normalizePhone(value) {
            let digits = String(value || "").replace(/\D/g, "");
            // GharDekho uses Indian mobile numbers everywhere: the UI owns +91
            // and the user supplies exactly 10 local digits.
            if (digits.startsWith("91") && digits.length >= 12) digits = digits.slice(2);
            if (digits.startsWith("0") && digits.length >= 11) digits = digits.replace(/^0+/, "");
            digits = digits.slice(0, 10);
            return /^\d{10}$/.test(digits) ? "+91" + digits : "";
        }

        // ADMIN ACCESS: only this configured Google account can open the admin console.
        const ADMIN_EMAILS = new Set(["dwivedijiod@gmail.com"]);

        function isAdminAccount(profile = currentProfile) {
            const email = String(currentUser?.email || profile?.email || "").trim().toLowerCase();
            return email && ADMIN_EMAILS.has(email);
        }

        function getAccountRoles(profile) {
            if (isAdminAccount(profile)) return ["admin"];
            const storedRoles = Array.isArray(profile?.roles) ? profile.roles : [];
            const roles = storedRoles
                .map(role => String(role || "").toLowerCase().trim())
                .map(role => role === "tenant" ? "renter" : role)
                .filter(role => role === "renter" || role === "owner");
            const fallbackRole = String(profile?.role || "").toLowerCase().trim();
            if (!roles.length) {
                if (fallbackRole === "owner") roles.push("owner");
                else if (fallbackRole === "tenant" || fallbackRole === "renter") roles.push("renter");
            } else if (fallbackRole === "owner" && !roles.includes("owner")) {
                roles.push("owner");
            } else if ((fallbackRole === "tenant" || fallbackRole === "renter") && !roles.includes("renter")) {
                roles.push("renter");
            }
            return [...new Set(roles)];
        }

        function accountHasRole(role) {
            return getAccountRoles(currentProfile).includes(role);
        }

        function getFriendlyAuthError(error) {
            const message = String(error?.message || "").toLowerCase();

            if (message.includes("invalid login credentials")) {
                return "Incorrect email or password.";
            }
            if (message.includes("phone number is already registered")) {
                return "This mobile number already has an account of the selected type. One Owner and one Renter account can share a number, but a second account of the same type cannot. Select the other account type or log in to the existing account.";
            }
            if (message.includes("user already registered") || message.includes("email address already exists") || message.includes("email_exists") || message.includes("already registered with another ghardekho account")) {
                return "This email already has an account. Choose Login or Forgot password, or use a different email for the other account type.";
            }
            if (message.includes("signup_disabled")) {
                return "New account creation is currently disabled in Supabase Authentication. Please enable Allow new users to sign up.";
            }
            if (message.includes("email") && message.includes("not confirmed")) {
                return "Incorrect email or password.";
            }
            if (message.includes("password") && message.includes("6")) {
                return "Password must be at least 8 characters.";
            }
            if (message.includes("database error saving new user") || message.includes("error saving new user")) {
                return "We couldn't create this account. Your mobile number may already be linked to an existing GharDekho profile. Try Login or Forgot Password with the email on that account. If this is your number and you don't recognize the account, contact ghardekhorenters@gmail.com for a duplicate-phone review.";
            }
            return error?.message || "Something went wrong. Please try again.";
        }

        async function loadCurrentUser() {
            const { data: sessionData, error: sessionError } =
                await supabaseClient.auth.getSession();

            if (sessionError) {
                console.error("Session error:", sessionError);
                currentUser = null;
                await updateAuthUI();
                return;
            }

            if (!sessionData.session) {
                currentUser = null;
                await updateAuthUI();
                return;
            }

            const { data: userData, error: userError } =
                await supabaseClient.auth.getUser();

            if (userError || !userData.user) {
                console.error("Authenticated user lookup error:", userError);
                currentUser = sessionData.session.user;
            } else {
                currentUser = userData.user;
            }

            await updateAuthUI();
        }

async function loadOwnProfileWithRetry() {
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const { data: profile, error } = await supabaseClient
            .from("users")
            .select("id,name,email,phone,role,roles")
            .eq("id", currentUser.id)
            .maybeSingle();

        if (!error && profile) {
            return { profile, error: null };
        }

        if (attempt < maxAttempts) {
            await new Promise(resolve => setTimeout(resolve, 250 * attempt));
        }
    }

    /*
     * If the users row is not available yet, derive the role ONLY from
     * Supabase Auth metadata created during signup. Never infer "owner"
     * from an owner-specific RPC; that could expose the wrong dashboard.
     */
    const metadata = currentUser.user_metadata || {};
    const metadataRoles = Array.isArray(metadata.roles)
        ? metadata.roles.map(role => String(role || "").toLowerCase().trim()).filter(role => role === "owner" || role === "renter" || role === "tenant")
        : [];
    const metadataRole = String(metadata.role || "").toLowerCase().trim();
    const normalizedRoles = [...new Set([
        ...metadataRoles.map(role => role === "tenant" ? "renter" : role),
        metadataRole === "owner" ? "owner" : (metadataRole === "tenant" || metadataRole === "renter" ? "renter" : "")
    ].filter(Boolean))];
    const role = normalizedRoles[0] || null;

    if (!role) {
        return {
            profile: null,
            error: new Error("Account role is missing. Please create or repair the user profile.")
        };
    }

    const name =
        String(metadata.name || metadata.full_name || "User")
            .trim()
            .slice(0, 80) || "User";
    const phone =
        String(metadata.phone || "")
            .trim()
            .slice(0, 30) || null;

    const { data: createdProfile, error: createError } =
        await supabaseClient
            .from("users")
            .upsert({
                id: currentUser.id,
                name,
                email: currentUser.email || null,
                phone,
                role,
                roles: normalizedRoles.length ? normalizedRoles.map(value => value === "renter" ? "tenant" : value) : [role === "owner" ? "owner" : "tenant"]
            }, { onConflict: "id" })
            .select("id,name,email,phone,role,roles")
            .maybeSingle();

    if (!createError && createdProfile) {
        return { profile: createdProfile, error: null };
    }

    return {
        profile: null,
        error: createError || new Error("Profile could not be loaded.")
    };
}

async function ensureOwnerAccess() {
    if (!currentUser) return false;
    const name = String(currentProfile?.name || currentUser.user_metadata?.name || "User").trim().slice(0, 80) || "User";
    const phone = String(currentProfile?.phone || currentUser.user_metadata?.phone || "").trim().slice(0, 30) || null;

    const { data: ownerRows, error: ownerReadError } = await supabaseClient
        .from("owners")
        .select("id,user_id")
        .eq("user_id", currentUser.id)
        .limit(1);

    if (ownerReadError) {
        console.error("Owner profile lookup failed:", ownerReadError);
        return false;
    }

    if (!ownerRows?.length) {
        const { error: ownerInsertError } = await supabaseClient
            .from("owners")
            .insert({
                user_id: currentUser.id,
                name,
                phone,
                verification_status: "pending"
            });

        if (ownerInsertError && !String(ownerInsertError.message || "").toLowerCase().includes("duplicate")) {
            console.error("Owner profile creation failed:", ownerInsertError);
            return false;
        }
    }
    return true;
}

async function saveActiveAccountRole(role) {
    const normalized = role === "owner" ? "owner" : "tenant";
    if (!currentUser) return false;

    // GharDekho deliberately prevents a client from changing users.role
    // directly (trigger: prevent_self_role_change). The account can still
    // operate in BOTH modes through the roles[] array. Therefore this
    // function must never update users.role from the browser.
    if (!currentProfile) {
        const { data: profile, error: profileError } = await supabaseClient
            .from("users")
            .select("id,name,email,phone,role,roles")
            .eq("id", currentUser.id)
            .maybeSingle();
        if (profileError || !profile) {
            console.error("Could not load account profile before role update:", profileError);
            return false;
        }
        currentProfile = profile;
    }

    if (normalized === "owner") {
        const ownerReady = await ensureOwnerAccess();
        if (!ownerReady) return false;
    }

    const existingRoles = getAccountRoles(currentProfile);
    const roleValues = [...new Set([
        ...existingRoles.map(value => value === "renter" ? "tenant" : value),
        normalized
    ])];

    // Only roles[] is changed. Updating users.role here would trigger
    // prevent_self_role_change and is exactly why Owner access previously
    // failed with "Owner access could not be enabled".
    const { data, error } = await supabaseClient
        .from("users")
        .update({ roles: roleValues })
        .eq("id", currentUser.id)
        .select("id,name,email,phone,role,roles")
        .maybeSingle();

    if (error || !data) {
        console.error("Account role update failed:", error);
        return false;
    }

    currentProfile = data;
    activeRole = normalized === "tenant" ? "renter" : "owner";
    sessionStorage.setItem("gd_active_role", activeRole);
    sessionStorage.setItem("gd_pending_login_role", activeRole);
    return true;
}

// gd-google-oauth-password-setup-v1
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
    panel.innerHTML = '<div class="gd-google-setup-card"><div class="gd-google-setup-brand">GHARDEKHO</div><h2 id="gdGoogleSignupTitle">Complete your account</h2><p>Confirm your details and create a password before opening your dashboard.</p><form id="gdGoogleSignupSetupForm" novalidate><label>Full name<input id="gdGoogleSignupName" type="text" maxlength="80" autocomplete="name" required></label><label>Email address<input id="gdGoogleSignupEmail" type="email" autocomplete="email" readonly></label><label>Mobile number<div class="gd-google-phone"><span>+91</span><input id="gdGoogleSignupPhone" type="tel" inputmode="numeric" maxlength="10" pattern="[6-9][0-9]{9}" placeholder="10-digit mobile number" autocomplete="tel-national" required></div></label><label>Create password<div class="gd-google-password"><input id="gdGoogleSignupPassword" type="password" minlength="8" autocomplete="new-password" required><button type="button" data-gd-toggle-password="gdGoogleSignupPassword">Show</button></div></label><label>Confirm password<div class="gd-google-password"><input id="gdGoogleSignupConfirm" type="password" minlength="8" autocomplete="new-password" required><button type="button" data-gd-toggle-password="gdGoogleSignupConfirm">Show</button></div></label><label class="gd-google-terms"><input id="gdGoogleSignupTerms" type="checkbox" required><span>I agree to the <a href="/terms" target="_blank" rel="noopener">Terms of Use</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span></label><p id="gdGoogleSignupMessage" role="status" aria-live="polite"></p><button id="gdGoogleSignupSubmit" type="submit">Complete signup</button></form></div>';
    const style = document.createElement("style");
    style.id = "gdGoogleSignupSetupStyles";
    style.textContent = '#gdGoogleSignupSetup{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:18px;background:rgba(5,20,18,.78);backdrop-filter:blur(8px);overflow:auto}#gdGoogleSignupSetup .gd-google-setup-card{width:min(100%,480px);max-height:calc(100dvh - 36px);overflow:auto;background:#fff;border:1px solid #dce7e3;border-radius:24px;padding:clamp(20px,5vw,32px);box-shadow:0 24px 80px rgba(0,0,0,.28);color:#173a36;font-family:inherit}#gdGoogleSignupSetup .gd-google-setup-brand{font-size:11px;letter-spacing:.2em;font-weight:900;color:#0b766d}#gdGoogleSignupSetup h2{font-size:clamp(24px,5vw,30px);margin:10px 0 6px;color:#102e2a}#gdGoogleSignupSetup p{font-size:14px;line-height:1.5;color:#596a65}#gdGoogleSignupSetup form{display:grid;gap:12px;margin-top:18px}#gdGoogleSignupSetup form>label{display:grid;gap:6px;font-size:13px;font-weight:700;color:#243d38}#gdGoogleSignupSetup input:not([type=checkbox]){box-sizing:border-box;width:100%;min-width:0;height:48px;padding:0 13px;border:1px solid #cbd8d3;border-radius:12px;background:#fbfdfc;color:#142d28;font:inherit;font-size:16px}#gdGoogleSignupSetup input[readonly]{background:#f0f4f2;color:#63736e}#gdGoogleSignupSetup .gd-google-phone,#gdGoogleSignupSetup .gd-google-password{display:flex;align-items:center;gap:8px}#gdGoogleSignupSetup .gd-google-phone>span{height:48px;display:grid;place-items:center;padding:0 12px;border:1px solid #cbd8d3;border-radius:12px;background:#f0f4f2;font-weight:800}#gdGoogleSignupSetup .gd-google-password button{height:44px;border:0;background:transparent;color:#0b766d;font-weight:800;cursor:pointer}#gdGoogleSignupSetup .gd-google-terms{display:flex;align-items:flex-start;gap:9px;font-weight:500!important;line-height:1.5}#gdGoogleSignupSetup .gd-google-terms input{margin-top:3px;accent-color:#0b766d}#gdGoogleSignupSetup .gd-google-terms a{color:#0b766d;text-decoration:underline}#gdGoogleSignupMessage{min-height:18px;margin:0;color:#a12f2f!important;font-size:13px!important}#gdGoogleSignupSubmit{height:50px;border:0;border-radius:14px;background:#0b3430;color:#fff;font:inherit;font-weight:800;cursor:pointer}#gdGoogleSignupSubmit:disabled{opacity:.6;cursor:wait}@media(max-width:420px){#gdGoogleSignupSetup{padding:10px}#gdGoogleSignupSetup .gd-google-setup-card{max-height:calc(100dvh - 20px);border-radius:18px}}';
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
            toggle.textContent = visible ? "Hide" : "Show";
        });
    });
    panel.querySelector("#gdGoogleSignupSetupForm")?.addEventListener("submit", async event => {
        event.preventDefault();
        await completePendingOAuthSignup(true);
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

    // OAuth sign-in can return an existing Google identity from the Sign Up tab.
    // Only a user created during this OAuth attempt should be routed through
    // first-time phone/password setup. Existing users continue directly.
    if (startedAt && Number.isFinite(createdAt) && createdAt < startedAt - 120000) {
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
                        roles: selectedRole === "owner" ? ["owner","tenant"] : ["tenant"]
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

async function completePendingGoogleOwnerPhone() {
    if (sessionStorage.getItem("gd_pending_google_owner_phone") !== "true") return true;

    const phone = normalizePhone(sessionStorage.getItem("gd_pending_oauth_phone") || "");
    const clearPending = () => {
        sessionStorage.removeItem("gd_pending_google_owner_phone");
        sessionStorage.removeItem("gd_pending_oauth_phone");
    };

    if (!currentUser || !currentProfile || gharDekhoPhoneError(phone)) {
        showMessage("backendMessage", "Google sign-in completed, but the Owner mobile number could not be validated. Please return to Owner login and try again.", "error");
        return false;
    }

    // Save the number submitted before every Google Owner sign-in, including
    // when the account already has a number on file.
    const { data: updatedProfile, error } = await supabaseClient
        .from("users")
        .update({ phone })
        .eq("id", currentUser.id)
        .select("id,name,email,phone,role,roles")
        .maybeSingle();

    if (error || !updatedProfile) {
        console.error("Google Owner phone save failed:", error);
        showMessage("backendMessage", error?.message || "Your mobile number could not be saved. Please try another valid number or contact support.", "error");
        return false;
    }

    currentProfile = updatedProfile;
    if (currentOwnerProfile) currentOwnerProfile = { ...currentOwnerProfile, ...updatedProfile };
    clearPending();
    return true;
}

async function switchAccountRole(role) {
    const target = role === "owner" ? "owner" : "renter";
    if (!currentUser || !currentProfile) {
        showMessage("backendMessage", "Please sign in before choosing a portal.", "error");
        return false;
    }

    const availableRoles = getAccountRoles(currentProfile);
    const explicitOwnerRequest =
        target === "owner" &&
        activeRole === "renter" &&
        !!document.getElementById("renterBecomeOwnerBtn");

    if (!availableRoles.includes(target) && !explicitOwnerRequest) {
        showMessage("backendMessage", "This account is not enabled for that portal.", "error");
        return false;
    }

    if (!availableRoles.includes(target)) {
        const saved = await saveActiveAccountRole(target);
        if (!saved) {
            showMessage("backendMessage", "Owner access could not be enabled. Your Renter account is unchanged.", "error");
            return false;
        }
    }

    // The Supabase session is already authenticated (including Google OAuth).
    // Keep that session and change only the selected, persisted portal.
    activeRole = target;
    pendingLoginRole = target;
    sessionStorage.setItem("gd_active_role", target);
    sessionStorage.setItem("gd_pending_login_role", target);
    localStorage.setItem("gd_preferred_role", target);

    try {
        await updateAuthUI();
        scrollToSection("dashboardSection");
        return true;
    } catch (error) {
        console.error("Portal switch failed:", error);
        showMessage("backendMessage", "Your account is still signed in, but the dashboard could not refresh. Please try refreshing the page.", "error");
        return false;
    }
}
function updateDashboardRoleSwitcher() {
    const switcher = document.getElementById("dashboardRoleSwitch");
    if (switcher) {
        switcher.hidden = true;
        switcher.style.display = "none";
        switcher.querySelectorAll("[data-role-switch]").forEach(button => {
            button.disabled = true;
            button.hidden = true;
        });
    }
}
function setRoleSpecificUI(role) {
    const landing = document.getElementById("loggedOutLanding");
    const homeSection = document.getElementById("homeSection");
    const propertiesSection = document.getElementById("propertiesSection");
    const propertyDetails = document.getElementById("propertyDetails");
    const visitSection = document.getElementById("visitSection");
    const loginSection = document.getElementById("loginSection");
    const passwordResetSection = document.getElementById("passwordResetSection");
    const homeNavLink = document.getElementById("homeNavLink");
    const propertiesNavLink = document.getElementById("propertiesNavLink");
    const ownerNavLink = document.getElementById("ownerNavLink");
    const adminNavLink = document.getElementById("adminNavLink");
    const adminDashboard = document.getElementById("adminDashboard");
    const seoRentalGuide = document.getElementById("seoRentalGuide");

    const isOwner = role === "owner";
    const isRenter = role === "renter";
    const isAdmin = role === "admin";
    const dashboardSection = document.getElementById("dashboardSection");
    if (isAdmin && dashboardSection) {
        dashboardSection.style.display = "none";
        dashboardSection.setAttribute("aria-hidden", "true");
    }
    const canExploreHomes = isOwner && ownerExploreMode;

    document.body.classList.add("gd-authenticated");
    document.body.classList.toggle("gd-owner-mode", isOwner);
    document.body.classList.toggle("gd-owner-explore-mode", isOwner && ownerExploreMode);
    document.body.classList.toggle("gd-renter-mode", isRenter);

    if (landing) landing.style.display = "none";
    if (seoRentalGuide) seoRentalGuide.style.display = "none";
    if (loginSection) loginSection.style.display = "none";
    if (passwordResetSection) passwordResetSection.style.display = "none";

    // Renter-only public/search surface.
    if (homeSection) homeSection.style.display = canExploreHomes ? "block" : "none";
    if (propertiesSection) propertiesSection.style.display = canExploreHomes ? "block" : "none";
    if (propertyDetails) {
        const detailsOpen = Boolean(window.__gdrPropertyDetailsNavigation && window.__gdrPropertyDetailsNavigation.open);
        propertyDetails.style.display = detailsOpen ? "block" : "none";
        propertyDetails.setAttribute("aria-hidden", detailsOpen ? "false" : "true");
    }
    if (visitSection) visitSection.style.display = canExploreHomes ? visitSection.style.display : "none";

    if (homeNavLink) homeNavLink.style.display = canExploreHomes ? "inline-block" : "none";
    if (propertiesNavLink) propertiesNavLink.style.display = canExploreHomes ? "inline-block" : "none";
    if (ownerNavLink) ownerNavLink.style.display = isOwner ? "inline-block" : "none";
    // Admin is a private URL entry point, never a normal navigation item.
    if (adminNavLink) adminNavLink.style.display = "none";
    if (adminDashboard) {
        adminDashboard.classList.toggle("active", isAdmin);
        adminDashboard.style.display = isAdmin ? "block" : "none";
        adminDashboard.setAttribute("aria-hidden", isAdmin ? "false" : "true");
    }
}

async function openOwnerNearbyHomes() {
    if (!currentUser || !accountHasRole("owner")) { openLoginAs("owner"); return; }

    // All owner Nearby Properties entry points must open the dedicated owner
    // map. Never route owners through the renter Find Homes / Near Me form.
    ownerExploreMode = false;
    setRoleSpecificUI("owner");

    if (window.GDRMapExperience &&
        typeof window.GDRMapExperience.openOwnerNearbyMap === "function") {
        await window.GDRMapExperience.openOwnerNearbyMap();
        return;
    }

    showMessage("backendMessage",
        "Owner Nearby map is loading. Please refresh once and try again.",
        "error");
}
function exitOwnerExploreMode() {
    ownerExploreMode = false;
    setRoleSpecificUI("owner");
    scrollToSection("dashboardSection");
}
function resetRoleSpecificUI() {
    window.__gdrPropertyDetailsNavigation = null;
    try {
        if (history.state && history.state.gdrPropertyDetails) {
            const nextState = Object.assign({},history.state);
            delete nextState.gdrPropertyDetails;
            history.replaceState(nextState,document.title,window.location.href);
        }
    } catch (_) {}
    ownerExploreMode = false;
    const landing = document.getElementById("loggedOutLanding");
    const homeSection = document.getElementById("homeSection");
    const propertiesSection = document.getElementById("propertiesSection");
    const propertyDetails = document.getElementById("propertyDetails");
    const visitSection = document.getElementById("visitSection");
    const loginSection = document.getElementById("loginSection");
    const passwordResetSection = document.getElementById("passwordResetSection");
    const homeNavLink = document.getElementById("homeNavLink");
    const propertiesNavLink = document.getElementById("propertiesNavLink");
    const ownerNavLink = document.getElementById("ownerNavLink");
    const adminNavLink = document.getElementById("adminNavLink");
    const adminDashboard = document.getElementById("adminDashboard");
    const backendMessage = document.getElementById("backendMessage");

    document.body.classList.remove("gd-owner-mode", "gd-renter-mode");
    document.body.classList.remove("gd-authenticated");

    // Logged-out visitors see the premium role-selection homepage first.
    // The renter discovery/search surface appears after authentication.
    if (landing) landing.style.display = "block";
    if (homeSection) homeSection.style.display = "none";
    if (propertiesSection) propertiesSection.style.display = "none";
    if (propertyDetails) propertyDetails.style.display = "none";
    if (visitSection) visitSection.style.display = "none";
    if (loginSection) loginSection.style.display = "none";
    if (passwordResetSection) passwordResetSection.style.display = "none";

    if (homeNavLink) homeNavLink.style.display = "inline-block";
    if (propertiesNavLink) propertiesNavLink.style.display = "inline-block";
    if (ownerNavLink) ownerNavLink.style.display = "none";
    if (adminNavLink) adminNavLink.style.display = "none";
    if (adminDashboard) {
        adminDashboard.classList.remove("active");
        adminDashboard.style.display = "none";
        adminDashboard.setAttribute("aria-hidden", "true");
    }

    if (backendMessage) {
        backendMessage.textContent = "";
        backendMessage.className = "backend-message";
    }

    // Clear old renter search values so a fresh logout never shows the
    // previous user's search/filter state.
    ["locationInput","listingTypeSelect","bhkSelect","furnishedSelect"].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = "";
    });
}

// Legacy Owner accounts without a phone can enter their dashboard. The phone is
// collected through the explicit Edit Profile action instead of auto-opening a
// profile modal over the public landing page during authentication.
async function requireMandatoryPhoneProfile(){
    // Owner signup already collects a phone before account creation. Legacy
    // accounts can update a missing phone from the Owner Dashboard profile editor.
    // Do not open a modal automatically over the public homepage during login.
    return false;
}

async function updateAuthUI() {
    if (window.__gdPasswordRecovery === true) {
        const landing = document.getElementById("loggedOutLanding");
        const loginSection = document.getElementById("loginSection");
        const resetSection = document.getElementById("passwordResetSection");
        if (landing) landing.style.display = "none";
        if (loginSection) loginSection.style.display = "none";
        if (resetSection) resetSection.style.display = "block";
        document.body.classList.add("gd-auth-page");
        return;
    }
    document.body.classList.remove("gd-auth-page");
    const loginSectionAtStart = document.getElementById("loginSection");
    if (loginSectionAtStart) loginSectionAtStart.style.display = "none";
    const authStatus = document.getElementById("authStatus");
    const loginBtn = document.getElementById("loginBtn");
    const logoutBtn = document.getElementById("logoutBtn");
    const dashboard = document.getElementById("dashboardSection");
    const dashboardIdentity = document.getElementById("dashboardIdentity");
    const authMessage = document.getElementById("authMessage");
    const ownerNavLink = document.getElementById("ownerNavLink");

    if (!authStatus || !loginBtn || !logoutBtn || !dashboard) return;

    const loginSection = document.getElementById("loginSection");

    if (!currentUser) {
        /* Failed login / mandatory-profile modal must remain authoritative.
           Supabase may emit SIGNED_OUT during a failed password attempt; do
           not let that event repaint the public homepage or gateway. */
        const activeProfileEditor =
            document.getElementById("renterProfileEditor")?.classList.contains("active") ||
            document.getElementById("ownerProfileEditor")?.classList.contains("active");

        if (activeProfileEditor) {
            document.body.classList.add("gd-auth-page","gd-profile-editor-lock");
            if (loginSectionAtStart) loginSectionAtStart.style.display = "none";
            document.getElementById("loggedOutLanding")?.style.setProperty("display","none","important");
            document.getElementById("homeSection")?.style.setProperty("display","none","important");
            document.getElementById("propertiesSection")?.style.setProperty("display","none","important");
            document.getElementById("dashboardSection")?.style.setProperty("display","none","important");
            return;
        }

        if (window.__gdLoginAttemptActive === true) {
            document.body.classList.add("gd-auth-page");
            document.documentElement.classList.add("gd-login-route");
            if (window.location.hash.toLowerCase() !== "#login") {
                try { history.replaceState({gdAuth:true},"","#login"); } catch(e) {}
            }
            if (loginSectionAtStart) loginSectionAtStart.style.setProperty("display","grid","important");
            document.getElementById("gdAuthGateway")?.style.setProperty("display","none","important");
            document.getElementById("gdAuthFormShell")?.style.setProperty("display","grid","important");
            document.getElementById("loggedOutLanding")?.style.setProperty("display","none","important");
            document.getElementById("homeSection")?.style.setProperty("display","none","important");
            document.getElementById("propertiesSection")?.style.setProperty("display","none","important");
            return;
        }

        if (window.__gdRoleAccessDenied === true && loginSectionAtStart) {
            currentProfile = null;
            activeRole = pendingLoginRole === "owner" ? "owner" : "renter";
            loginBtn.style.display = "none";
            logoutBtn.style.display = "none";
            dashboard.style.display = "none";
            dashboard.setAttribute("aria-hidden", "true");
            loginSectionAtStart.style.display = "grid";
            document.body.classList.add("gd-auth-page");
            applyLoginRolePresentation(activeRole);
            return;
        }
        currentProfile = null;
        activeRole = "renter";
        authStatus.textContent = "Not logged in";
        loginBtn.style.display = "inline-block";
        logoutBtn.style.display = "none";
        resetRoleSpecificUI();
        dashboard.style.display = "none";
        dashboard.setAttribute("aria-hidden", "true");
        const loginRouteActive = window.__gdAuthRequested === true && window.location.hash.toLowerCase() === "#login";
        if (loginSection) {
            loginSection.style.display = loginRouteActive ? "grid" : "none";
            document.body.classList.toggle("gd-auth-page", loginRouteActive);
        }
        const renterDashboard = document.getElementById("renterDashboard");
        const ownerDashboard = document.getElementById("ownerDashboard");
        if (renterDashboard) { renterDashboard.classList.remove("active"); renterDashboard.style.display = "none"; }
        if (ownerDashboard) { ownerDashboard.classList.remove("active"); ownerDashboard.style.display = "none"; }
        return;
    }

    loginBtn.style.display = "none";
    logoutBtn.style.display = "inline-block";
    if (loginSection) loginSection.style.display = "none";

    const { profile, error } = await loadOwnProfileWithRetry();

    if (error || !profile) {
        /*
         * IMPORTANT FALLBACK:
         * Supabase Auth can be fully signed in while the users-row query is
         * temporarily unavailable (RLS/network/startup race). Previously we
         * showed Logout but then called resetRoleSpecificUI(), which painted
         * the logged-out landing page over an authenticated session.
         *
         * The login selection is already stored in sessionStorage, so build a
         * temporary UI profile from Auth metadata and honor that selected role.
         * This keeps the user inside the correct authenticated experience while
         * the users row is repaired/loaded on a later request.
         */
        console.warn("Profile unavailable during auth restore; using authenticated fallback.", error);
        const requestedRole = pendingLoginRole === "owner" ? "owner" : "renter";
        const metadata = currentUser?.user_metadata || {};
        const metadataRoles = Array.isArray(metadata.roles)
            ? metadata.roles.map(value => String(value || "").toLowerCase().trim())
            : [];
        const fallbackRoles = [...new Set([
            ...metadataRoles.map(value => value === "tenant" ? "renter" : value),
            String(metadata.role || "").toLowerCase().trim(),
            requestedRole
        ].filter(value => value === "owner" || value === "renter"))];

        currentProfile = {
            id: currentUser.id,
            name: String(metadata.name || metadata.full_name || currentUser.email || "User").trim(),
            email: currentUser.email || "",
            phone: metadata.phone || null,
            role: requestedRole === "owner" ? "owner" : "tenant",
            roles: fallbackRoles.map(value => value === "renter" ? "tenant" : value)
        };

        activeRole = requestedRole;
        pendingLoginRole = requestedRole;
        sessionStorage.setItem("gd_active_role", requestedRole);
        sessionStorage.setItem("gd_pending_login_role", requestedRole);

        const signupPhoneReady = await completePendingOAuthSignup();
        if (!signupPhoneReady) return;
        const googlePhoneReady = await completePendingGoogleOwnerPhone();
        if (!googlePhoneReady) return;
        setRoleSpecificUI(requestedRole);
        updateDashboardProfile();
        updateDashboardRoleSwitcher();
        if (authStatus) authStatus.textContent = "Logged in as " + (currentProfile.name || currentUser.email || "User");
        if (dashboardIdentity) {
            dashboardIdentity.textContent = (currentProfile.name || "User") + " • " + (requestedRole === "renter" ? "Renter" : "Owner");
        }
        dashboard.style.display = "block";
        dashboard.setAttribute("aria-hidden", "false");
        await renderActiveDashboard();
        return;
    }

    currentProfile = profile;
    updateDashboardProfile();

    const signupPhoneReady = await completePendingOAuthSignup();
    if (!signupPhoneReady) return;
    const googlePhoneReady = await completePendingGoogleOwnerPhone();
    if (!googlePhoneReady) return;

    if(await requireMandatoryPhoneProfile())return;

    const emailInput = document.getElementById("userEmail");
    const nameInput = document.getElementById("userName");
    const phoneInput = document.getElementById("userPhone");

    if (emailInput && currentUser.email && !emailInput.value) {
        emailInput.value = currentUser.email;
    }
    if (nameInput && profile.name && !nameInput.value) {
        nameInput.value = profile.name;
    }
    if (phoneInput && profile.phone && !phoneInput.value) {
        phoneInput.value = profile.phone;
    }

    const roles = getAccountRoles(profile);
    if (!roles.length) {
        currentProfile = null;
        activeRole = "renter";
        resetRoleSpecificUI();
        dashboard.style.display = "none";
        dashboard.setAttribute("aria-hidden", "true");
        showMessage("backendMessage", "Your account role is not configured correctly. Please log in again.", "error");
        return;
    }

    /*
     * ADMIN DESTINATION:
     * If the user explicitly entered Admin mode, or an existing admin session
     * was restored after a refresh, keep the admin destination authoritative.
     */
    const adminRoute =
        window.location.pathname.replace(/\/+$/, "") === "/admin" ||
        window.location.pathname.replace(/\/+$/, "") === "/admin/control" || window.location.pathname.replace(/\/+$/, "") === "/admin/control.html" ||
        new URLSearchParams(window.location.search).get("admin") === "1";
    const adminDestination =
        isAdminAccount() &&
        adminRoute &&
        (window.__gdAdminLoginRequested === true ||
         sessionStorage.getItem("gd_login_destination") === "admin" ||
         activeRole === "admin");

    if (adminDestination) {
        window.__gdAdminLoginRequested = false;
        activeRole = "admin";
        pendingLoginRole = "admin";
        sessionStorage.setItem("gd_active_role", "admin");
        sessionStorage.setItem("gd_pending_login_role", "admin");
        sessionStorage.setItem("gd_login_destination", "admin");

        setRoleSpecificUI("admin");
        if (authStatus) authStatus.textContent = "Logged in as Admin";
        if (dashboardIdentity) {
            dashboardIdentity.textContent = (currentProfile?.name || currentUser.email || "Admin") + " • Admin";
        }
        dashboard.style.display = "block";
        dashboard.setAttribute("aria-hidden", "false");
        await renderActiveDashboard();
        return;
    }

    /*
     * IMPORTANT: a single GharDekho account may be used in both modes.
     * The role selected on THIS login is a UI/session choice. Do not rewrite
     * users.role on every login and do not let roles[0] decide the destination.
     *
     * Renter mode is always allowed for an authenticated account because the
     * renter experience is the default discovery experience. Owner mode is
     * allowed only when the account already has owner access or the owner
     * profile can be provisioned successfully.
     */
    const requestedRole = pendingLoginRole === "owner" ? "owner" : "renter";

    if (requestedRole === "owner") {
        // Never create Owner access during an ordinary login. Only accounts
        // already registered as Owners (including dual renter+owner accounts)
        // may enter/switch to the Owner dashboard.
        if (!roles.includes("owner")) {
            const hasRenterAccess = roles.includes("renter");
            const consent = hasRenterAccess && window.confirm(
                "This Google account already has a Renter profile. Enable Owner access for this same account too? Your Renter access will remain available."
            );
            const ownerEnabled = consent
                ? await saveActiveAccountRole("owner").catch(error => {
                    console.warn("Google Owner role activation failed:", error);
                    return false;
                })
                : false;

            if (!ownerEnabled || !getAccountRoles(currentProfile).includes("owner")) {
                activeRole = "renter";
                pendingLoginRole = "renter";
                sessionStorage.setItem("gd_active_role", "renter");
                sessionStorage.setItem("gd_pending_login_role", "renter");
                localStorage.setItem("gd_preferred_role", "renter");
                const backendMessage = document.getElementById("backendMessage");
                if (backendMessage) {
                    backendMessage.textContent = hasRenterAccess
                        ? (consent
                            ? "Owner access could not be enabled. Your Renter account is unchanged. Please try again from List a Property → Enable Owner access."
                            : "This Google account has Renter access. To use the Owner portal too, choose Owner again and approve enabling Owner access for this same account.")
                        : "This Google account does not have Owner access. Please create or activate an Owner profile first.";
                    backendMessage.className = "backend-message error";
                }
                setRoleSpecificUI("renter");
                await renderActiveDashboard();
                return;
            }
        }
        activeRole = "owner";
    } else {
        // Never inherit Owner from users.role / roles when Renter was selected.
        activeRole = "renter";
    }

    pendingLoginRole = activeRole;
    sessionStorage.setItem("gd_pending_login_role", activeRole);
    sessionStorage.setItem("gd_active_role", activeRole);
    localStorage.setItem("gd_preferred_role", activeRole);

    // Apply the role to the whole page, not only the dashboard.
    // This prevents owner accounts from seeing renter search/listing UI,
    // and prevents renter accounts from seeing owner navigation.
    setRoleSpecificUI(activeRole);
    updateDashboardRoleSwitcher();

    authStatus.textContent = "Logged in as " + (currentProfile?.name || currentUser.email || "User");
    if (dashboardIdentity) {
        dashboardIdentity.textContent = (profile.name || "User") + " • " + (activeRole === "renter" ? "Renter" : "Owner");
    }

    dashboard.style.display = "block";

    // Final authenticated renter route: do not allow the public landing page
    // to remain visible after a successful login/profile restore.
    if (activeRole === "renter") {
        const landing = document.getElementById("loggedOutLanding");
        const home = document.getElementById("homeSection");
        const properties = document.getElementById("propertiesSection");
        if (landing) landing.style.display = "none";
        const seoRentalGuide = document.getElementById("seoRentalGuide");
        if (seoRentalGuide) seoRentalGuide.style.display = "none";
        if (home) home.style.display = "none";
        if (properties) properties.style.display = "none";
        document.body.classList.add("gd-authenticated", "gd-renter-mode");
        document.body.classList.remove("gd-renter-explore-mode");
    }

    await renderActiveDashboard();
}

// gd-signup-confirm-password-v1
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
    field.style.display = window.__gdAuthMode === "signup" ? "grid" : "none";
    field.innerHTML = '<span>Confirm password</span><div class="gd-password-wrap"><input type="password" id="userPasswordConfirm" name="gd_signup_password_confirm" placeholder="Re-enter your password" autocomplete="new-password" data-form-type="other" data-lpignore="true" data-1p-ignore="true"><button type="button" class="gd-password-toggle" id="gdSignupPasswordConfirmToggle" aria-label="Show confirmation password">Show</button></div>';
    passwordField.insertAdjacentElement("afterend", field);

    const input = field.querySelector("#userPasswordConfirm");
    const toggle = field.querySelector("#gdSignupPasswordConfirmToggle");
    if (input) input.required = window.__gdAuthMode === "signup";
    toggle?.addEventListener("click", () => {
        if (!input) return;
        const visible = input.type === "password";
        input.type = visible ? "text" : "password";
        toggle.textContent = visible ? "Hide" : "Show";
        toggle.setAttribute("aria-label", visible ? "Hide confirmation password" : "Show confirmation password");
    });
    return field;
}

async function signupUser() {
    if (isAuthenticating) return;
    isAuthenticating = true;

    const name = document.getElementById("userName").value.trim();
    const email = document.getElementById("userEmail").value.trim().toLowerCase();
    const phone = normalizePhone(document.getElementById("userPhone").value);
    ensureSignupConfirmPasswordField();
    const password = document.getElementById("userPassword").value;
    const confirmPassword = document.getElementById("userPasswordConfirm")?.value || "";
    const authMessage = document.getElementById("authMessage");
    const signupButton = document.getElementById("signupBtn");
    const loginButton = document.getElementById("loginSubmitBtn");
    const selectedRole = document.querySelector('input[name="accountRole"]:checked')?.value || "renter";
    pendingLoginRole = selectedRole;
    sessionStorage.setItem("gd_pending_login_role", pendingLoginRole);

    try {
        if (!name || name.length < 2 || name.length > 80) {
            authMessage.textContent = "Enter a valid name (2–80 characters).";
            return;
        }
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            authMessage.textContent = "Enter a valid email address.";
            return;
        }
        /*
         * Indian mobile validation:
         * exactly +91 followed by 10 digits, starting with 6-9.
         * Also reject obvious dummy/test numbers such as 1111111111.
         */
        const mobileDigits = phone.replace(/^\+91/, "");
        const validIndianMobile =
            /^\+91[6-9]\d{9}$/.test(phone) &&
            !/^([0-9])\1{9}$/.test(mobileDigits);

        if (!validIndianMobile) {
            authMessage.textContent = "Invalid phone number. Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.";
            document.getElementById("userPhone")?.focus();
            return;
        }
        if (!password || password.length < 8) {
            authMessage.textContent = "Password must be at least 8 characters.";
            document.getElementById("userPassword")?.focus();
            return;
        }
        if (password !== confirmPassword) {
            authMessage.textContent = "Passwords do not match.";
            document.getElementById("userPasswordConfirm")?.focus();
            return;
        }
        if (!document.getElementById("signupTermsAccepted")?.checked) {
            authMessage.textContent = "Please accept the Terms of Use and Privacy Policy to create an account.";
            document.getElementById("signupTermsAccepted")?.focus();
            return;
        }

        if (signupButton) { signupButton.disabled = true; signupButton.textContent = "Creating account..."; }
        if (loginButton) loginButton.disabled = true;
        authMessage.textContent = "Creating account...";
        pendingLoginRole = selectedRole;
        sessionStorage.setItem("gd_pending_login_role", pendingLoginRole);

        const { data, error } = await withAuthTimeout(
            supabaseClient.auth.signUp({
                email,
                password,
                options: { data: { name, phone, role: selectedRole === "owner" ? "owner" : "tenant", roles: [selectedRole === "owner" ? "owner" : "tenant"] } }
            }),
            "Account creation",
            15000
        );

        if (error) {
            console.error("Signup error:", error);
            const signupErrorText = String(error?.message || "").toLowerCase();
            if (signupErrorText.includes("phone number is already registered")) {
                authMessage.textContent = "This mobile number already has an account of the selected type. You can use the same number once for the other account type (Owner or Renter), but not for a second account of the same type.";
                return;
            }
            if (signupErrorText.includes("already registered with another ghardekho account") || signupErrorText.includes("already registered") || signupErrorText.includes("email address already exists") || signupErrorText.includes("email_exists")) {
                authMessage.textContent = selectedRole === "owner"
                    ? "This email already has an account. Choose Login, or use a different email to create a separate Owner account with your existing Renter mobile number."
                    : "This email already has an account. Choose Login or Forgot password to access it.";
                return;
            }
            authMessage.textContent = getFriendlyAuthError(error);
            return;
        }

        /*
         * Supabase can intentionally return an obfuscated user for an email
         * that already exists (depending on email/phone confirmation settings).
         * Never tell the user that a new account was created in that case.
         */
        if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
            authMessage.textContent = selectedRole === "owner"
                ? "This email already has an account. Choose Login. If it is your Renter account, sign in and use List a Property → Enable Owner access. You do not need a second account."
                : "This email is already registered. Choose Login or Forgot password to access your existing account.";
            return;
        }

        /*
         * If Supabase returns an authenticated session immediately, finish
         * signup as a real login and open the selected dashboard directly.
         * Do NOT show the old "Account created" message or send the user back
         * to the login screen.
         *
         * If email confirmation is enabled, Supabase will not return a session.
         * In that case a direct dashboard is impossible until the email is
         * confirmed, so show one short, clear instruction instead.
         */
        if (data.session) {
            currentUser = data.session.user;
            currentProfile = null;
            sessionStorage.removeItem("gd_login_destination");
            sessionStorage.setItem("gd_pending_login_role", selectedRole);
            sessionStorage.setItem("gd_active_role", selectedRole);
            const passwordField = document.getElementById("userPassword");
            if (passwordField) passwordField.value = "";
            try {
                await withAuthTimeout(updateAuthUI(), "Account profile setup", 15000);
            } catch (setupError) {
                console.error("Account created but dashboard preparation failed:", setupError);
                authMessage.textContent = selectedRole === "owner"
                    ? "Your Owner account was created, but the dashboard is taking longer to prepare. Sign in with the same email and password to continue."
                    : "Your account was created, but the dashboard is taking longer to prepare. Sign in with the same email and password to continue.";
            }
            return;
        }

        currentUser = null;
        currentProfile = null;
        sessionStorage.removeItem("gd_login_destination");
        sessionStorage.setItem("gd_pending_login_role", selectedRole);
        sessionStorage.setItem("gd_active_role", selectedRole);

        authMessage.textContent =
            "Confirm your email first, then log in with your registered email address and password.";
        const passwordField = document.getElementById("userPassword");
        if (passwordField) passwordField.value = "";
        return;
    } catch (signupFailure) {
        console.error("GharDekho account creation failed:", signupFailure);
        const failureText = String(signupFailure?.message || "");
        authMessage.textContent = /timed out/i.test(failureText)
            ? "Account creation timed out. Check your internet connection and try again. If an account may already have been created, use Login or Forgot password instead of creating another account."
            : getFriendlyAuthError(signupFailure);
    } finally {
        isAuthenticating = false;
        if (signupButton) { signupButton.disabled = false; signupButton.textContent = "Create Account"; }
        if (loginButton) loginButton.disabled = false;
    }
}


/* =========================================================
   GDR AUTH ROUTE + MOBILE PROFILE GUARD V13
   Fixes:
   1) Wrong password must stay on Login and show a direct popup.
   2) Auth SIGNED_OUT events during a failed login must not repaint
      the logged-out Create Account/home screen.
   3) Mandatory phone profile editor must be a true mobile modal and
      must never render the login form underneath it.
   ========================================================= */
(function(){
  function forceLoginRoute(message){
    try{
      window.__gdAuthRequested = true;
      window.__gdLoginAttemptActive = true;
      document.documentElement.classList.add("gd-login-route");
      document.body.classList.add("gd-auth-page");
      if(window.location.hash.toLowerCase() !== "#login"){
        history.replaceState({gdAuth:true},"","#login");
      }
      const ids = ["loggedOutLanding","homeSection","propertiesSection","propertyDetails","visitSection","passwordResetSection","dashboardSection","gdAuthGateway"];
      ids.forEach(function(id){
        const el=document.getElementById(id);
        if(el) el.style.setProperty("display","none","important");
      });
      const login=document.getElementById("loginSection");
      const form=document.getElementById("gdAuthFormShell");
      if(login) login.style.setProperty("display","grid","important");
      if(form) form.style.setProperty("display","grid","important");
      const profileEditor=document.getElementById("renterProfileEditor");
      const ownerEditor=document.getElementById("ownerProfileEditor");
      if(profileEditor && !profileEditor.classList.contains("active")) profileEditor.style.setProperty("display","none","important");
      if(ownerEditor && !ownerEditor.classList.contains("active")) ownerEditor.style.setProperty("display","none","important");
      const msg=document.getElementById("authMessage");
      if(msg && message) msg.textContent=message;
    }catch(e){
      console.error("GDR forceLoginRoute error:",e);
    }
  }

  function showLoginErrorPopup(title, body){
    let modal=document.getElementById("gdrLoginErrorPopup");
    if(!modal){
      modal=document.createElement("div");
      modal.id="gdrLoginErrorPopup";
      modal.innerHTML='<div class="gdr-login-error-backdrop"></div><div class="gdr-login-error-card" role="alertdialog" aria-modal="true"><div class="gdr-login-error-icon">!</div><div class="gdr-login-error-copy"><span>LOGIN FAILED</span><h3></h3><p></p></div><button type="button" class="gdr-login-error-close">Try again</button></div>';
      document.body.appendChild(modal);
      modal.querySelector(".gdr-login-error-close").addEventListener("click",function(){
        modal.classList.remove("active");
        document.getElementById("userPassword")?.focus();
      });
      modal.querySelector(".gdr-login-error-backdrop").addEventListener("click",function(){
        modal.classList.remove("active");
      });
    }
    modal.querySelector("h3").textContent=title||"Password Wrong";
    modal.querySelector("p").textContent=body||"The password you entered is incorrect. Please try again.";
    modal.classList.add("active");
  }

  window.__gdrForceLoginRoute=forceLoginRoute;
  window.__gdrShowLoginErrorPopup=showLoginErrorPopup;

  const originalUpdateAuthUI=window.updateAuthUI;
  /* updateAuthUI is declared later; this guard is also installed through
     the injected branch below, so this reference is intentionally unused. */
})();

async function loginUser() {
    if (isAuthenticating) return;
    isAuthenticating = true;

    const loginIdentifier = String(document.getElementById("userEmail")?.value || "").trim();
    const email = loginIdentifier.toLowerCase();
    const isEmailLogin = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const loginPhone = normalizePhone(loginIdentifier);
    const phoneDigits = loginPhone.replace(/^\+91/, "");
    const isPhoneIdentifier = !/[A-Za-z@]/.test(loginIdentifier);
    const isPhoneLogin = !isEmailLogin && isPhoneIdentifier
        && /^\+91[6-9]\d{9}$/.test(loginPhone)
        && !/^([0-9])\1{9}$/.test(phoneDigits);
    const password = document.getElementById("userPassword").value;
    // Always honor the role explicitly selected on the login form.
    // This prevents a previous Owner selection in sessionStorage from
    // sending a dual-role account to the Owner dashboard when Renter is selected.
    const selectedLoginRole = document.querySelector('input[name="accountRole"]:checked')?.value === "owner" ? "owner" : "renter";
    pendingLoginRole = selectedLoginRole;
    sessionStorage.setItem("gd_pending_login_role", pendingLoginRole);
    const authMessage = document.getElementById("authMessage");
    const signupButton = document.getElementById("signupBtn");
    const loginButton = document.getElementById("loginSubmitBtn");

    try {
        if (!isEmailLogin && !isPhoneLogin) {
            authMessage.textContent = "Enter your registered email or a valid 10-digit Indian mobile number.";
            document.getElementById("userEmail")?.focus();
            return;
        }
        if (window.__gdAdminLoginRequested && isPhoneLogin) {
            authMessage.textContent = "Admin login must use the registered admin email address.";
            document.getElementById("userEmail")?.focus();
            return;
        }
        if (!password) {
            authMessage.textContent = "Enter your password.";
            return;
        }

        if (loginButton) { loginButton.disabled = true; loginButton.textContent = "Logging in..."; }
        if (signupButton) signupButton.disabled = true;
        authMessage.textContent = "Logging in...";

        window.__gdLoginAttemptActive = true;
        window.__gdAuthRequested = true;
        let data = null;
        let error = null;
        if (isPhoneLogin) {
            const phoneResult = await withAuthTimeout(
                supabaseClient.functions.invoke("phone-password-login", {
                    body: { phone: loginPhone, password, role: selectedLoginRole }
                }),
                "Phone login request",
                15000
            );
            if (phoneResult.error) {
                error = phoneResult.error;
            } else {
                const tokens = phoneResult.data?.session;
                if (!tokens?.access_token || !tokens?.refresh_token) {
                    error = new Error("Invalid login credentials");
                } else {
                    const sessionResult = await withAuthTimeout(
                        supabaseClient.auth.setSession({
                            access_token: tokens.access_token,
                            refresh_token: tokens.refresh_token
                        }),
                        "Phone login session",
                        12000
                    );
                    data = sessionResult.data;
                    error = sessionResult.error;
                }
            }
        } else {
            const emailResult = await withAuthTimeout(
                supabaseClient.auth.signInWithPassword({ email, password }),
                "Login request",
                12000
            );
            data = emailResult.data;
            error = emailResult.error;
        }
        if (error) {
            console.error("Login error:", error);
            const friendlyError = isPhoneLogin
                ? "Incorrect phone number or password."
                : getFriendlyAuthError(error);
            if (authMessage) authMessage.textContent = friendlyError;
            window.__gdLoginAttemptActive = false;
            window.__gdAuthRequested = true;
            if (window.__gdrForceLoginRoute) window.__gdrForceLoginRoute(friendlyError);

            const rawLoginError = String(error?.message || "").toLowerCase();
            if (isPhoneLogin || rawLoginError.includes("invalid login credentials") ||
                rawLoginError.includes("invalid email or password") ||
                rawLoginError.includes("invalid credentials")) {
                if (window.__gdrShowLoginErrorPopup) {
                    window.__gdrShowLoginErrorPopup(
                        "Login failed",
                        isPhoneLogin ? "Incorrect phone number or password." : "Incorrect email or password."
                    );
                }
            }
            return;
        }

        currentUser = data.user;

        // Email and phone sign-in both create the same Supabase Auth session.
        // Phone identity is resolved server-side; dashboard role checks below
        // remain authoritative for both authentication methods.

        /*
         * ADMIN LOGIN MODE:
         * openAdminLogin() marks the login attempt explicitly. The admin
         * account must go directly to the Admin Control Center and must
         * never be routed through the normal Renter/Owner role flow.
         */
        if (window.__gdAdminLoginRequested) {
            if (!isAdminAccount()) {
                await supabaseClient.auth.signOut();
                currentUser = null;
                authMessage.textContent = "This account is not authorized for Admin access.";
                return;
            }

            window.__gdAdminLoginRequested = false;
            currentProfile = null;
            const { data: adminProfile } = await supabaseClient
                .from("users")
                .select("id,name,email,phone,role,roles")
                .eq("id", currentUser.id)
                .maybeSingle();

            currentProfile = adminProfile || {
                id: currentUser.id,
                name: currentUser.email || "Admin",
                email: currentUser.email || "",
                phone: null,
                role: "admin",
                roles: ["admin"]
            };

            activeRole = "admin";
            pendingLoginRole = "admin";
            sessionStorage.setItem("gd_active_role", "admin");
            sessionStorage.setItem("gd_pending_login_role", "admin");
            sessionStorage.setItem("gd_login_destination", "admin");

            authMessage.textContent = "Admin login successful.";
            await updateAuthUI();
            setRoleSpecificUI("admin");

            const dashboard = document.getElementById("dashboardSection");
            const loginSection = document.getElementById("loginSection");
            if (loginSection) loginSection.style.display = "none";
            if (dashboard) dashboard.style.display = "block";

            await renderActiveDashboard();
            scrollToSection("adminDashboard");
            return;
        }

        // IMPORTANT: the same Gmail account can be used as both Owner and Renter.
        // If Renter was selected on this login, make sure renter access is also
        // present in the account's persistent roles. This does NOT remove Owner.
        if (selectedLoginRole === "renter") {
            const { profile: profileBeforeRoleSync, error: profileLoadError } = await withAuthTimeout(
                loadOwnProfileWithRetry(),
                "Profile loading",
                10000
            ).catch(error => ({ profile: null, error }));

            currentProfile = profileBeforeRoleSync || currentProfile;
            if (profileLoadError || !currentProfile) {
                authMessage.textContent = "Your password was accepted, but your account profile is still syncing. Please try logging in again in a moment.";
                return;
            }
            if (currentProfile) {
                const renterRoleReady = await withAuthTimeout(
                    saveActiveAccountRole("renter"),
                    "Renter access sync",
                    10000
                ).catch(error => {
                    console.warn("Renter access sync timed out:", error);
                    return false;
                });
                if (!renterRoleReady) {
                    console.error("Renter role persistence failed; refusing client-only role access.");
                    authMessage.textContent = "Your password was accepted, but Renter access could not be verified or saved. Please try again. No role changes were made.";
                    await supabaseClient.auth.signOut().catch(error => console.warn("Sign-out after Renter role failure:", error));
                    currentUser = null;
                    currentProfile = null;
                    window.__gdRoleAccessDenied = true;
                    window.__gdLoginAttemptActive = false;
                    activeRole = "renter";
                    pendingLoginRole = "renter";
                    sessionStorage.setItem("gd_pending_login_role", "renter");
                    sessionStorage.setItem("gd_active_role", "renter");
                    await updateAuthUI();
                    authMessage.textContent = "Your password was accepted, but Renter access could not be verified or saved. Please try again. No role changes were made.";
                    return;
                }
            }
        }

        // Lock the destination to the role selected on this login.
        // Do not let an older session/dashboard state decide where the user lands.
        activeRole = selectedLoginRole;
        pendingLoginRole = selectedLoginRole;
        sessionStorage.setItem("gd_active_role", selectedLoginRole);
        sessionStorage.setItem("gd_pending_login_role", selectedLoginRole);

        authMessage.textContent = "Login successful.";

        // Persist the exact dashboard selected on THIS login. This marker is
        // also used by the final navigation guard below to prevent an older
        // Owner session from repainting the page after Supabase auth events.
        sessionStorage.setItem("gd_login_destination", selectedLoginRole);
        await withAuthTimeout(updateAuthUI(), "Dashboard preparation", 12000);

        if (selectedLoginRole === "renter") {
            activeRole = "renter";
            pendingLoginRole = "renter";
            sessionStorage.setItem("gd_active_role", "renter");
            sessionStorage.setItem("gd_pending_login_role", "renter");

            // Hard-apply renter UI after login so the logged-out landing page
            // can never remain visible because of an auth-state race.
            setRoleSpecificUI("renter");
            const landing = document.getElementById("loggedOutLanding");
            const loginSection = document.getElementById("loginSection");
            const homeSection = document.getElementById("homeSection");
            const propertiesSection = document.getElementById("propertiesSection");
            const dashboardSection = document.getElementById("dashboardSection");
            if (landing) landing.style.display = "none";
            if (loginSection) loginSection.style.display = "none";
            // After Renter login, show ONLY the renter dashboard first.
            // Discovery/search opens only when the renter taps Find a Home or Explore Nearby.
            if (homeSection) homeSection.style.display = "none";
            if (propertiesSection) propertiesSection.style.display = "none";
            if (dashboardSection) dashboardSection.style.display = "block";
            document.body.classList.remove("gd-renter-explore-mode");

            await withAuthTimeout(renderActiveDashboard(), "Renter dashboard loading", 12000).catch(error => {
                console.warn("Renter dashboard loading timed out:", error);
            });
            scrollToSection("dashboardSection");
        } else {
            // Owner login must persist Owner access before updateAuthUI/rendering.
            // Otherwise an account whose users.roles still contains only renter
            // can authenticate successfully but renderActiveDashboard() will
            // reject the Owner destination because roles.includes("owner") is false.
            const { profile: profileBeforeOwnerSync, error: ownerProfileLoadError } = await withAuthTimeout(
                loadOwnProfileWithRetry(),
                "Owner profile loading",
                10000
            ).catch(error => ({ profile: null, error }));

            currentProfile = profileBeforeOwnerSync || currentProfile;
            if (ownerProfileLoadError || !currentProfile) {
                authMessage.textContent = "Your password was accepted, but your Owner profile is still syncing. Please try logging in again in a moment.";
                return;
            }
            if (!currentProfile) {
                authMessage.textContent = "Login succeeded, but your account profile could not be loaded. Please try again.";
                return;
            }

            let ownerRoleEnabledFromConsent = false;
            if (!getAccountRoles(currentProfile).includes("owner")) {
                const availableRoles = getAccountRoles(currentProfile);
                if (availableRoles.includes("renter")) {
                    // Selecting Owner on the login form is an explicit request.
                    // Ask once before enabling the second role on the same Auth user.
                    const consentToEnableOwner = window.confirm(
                        "This email already has a Renter account. Enable Owner access for this same account too? Your Renter access will remain available."
                    );
                    if (consentToEnableOwner) {
                        ownerRoleEnabledFromConsent = await withAuthTimeout(
                            saveActiveAccountRole("owner"),
                            "Owner access activation",
                            10000
                        ).catch(error => {
                            console.warn("Owner access activation failed:", error);
                            return false;
                        });
                    }

                    if (!ownerRoleEnabledFromConsent) {
                        activeRole = "renter";
                        pendingLoginRole = "renter";
                        sessionStorage.setItem("gd_active_role", "renter");
                        sessionStorage.setItem("gd_pending_login_role", "renter");
                        sessionStorage.setItem("gd_login_destination", "renter");
                        authMessage.textContent = consentToEnableOwner
                            ? "Owner access could not be enabled yet. Your Renter account is unchanged. Use List a Property → Enable Owner access from your Renter dashboard to try again."
                            : "This email already has a Renter account. You do not need a second account; use List a Property → Enable Owner access from your Renter dashboard.";
                        await withAuthTimeout(updateAuthUI(), "Renter dashboard preparation", 12000);
                        setRoleSpecificUI("renter");
                        const landing = document.getElementById("loggedOutLanding");
                        const loginSection = document.getElementById("loginSection");
                        const homeSection = document.getElementById("homeSection");
                        const propertiesSection = document.getElementById("propertiesSection");
                        const dashboard = document.getElementById("dashboardSection");
                        if (landing) landing.style.display = "none";
                        if (loginSection) loginSection.style.display = "none";
                        if (homeSection) homeSection.style.display = "none";
                        if (propertiesSection) propertiesSection.style.display = "none";
                        if (dashboard) dashboard.style.display = "block";
                        document.body.classList.remove("gd-auth-page", "gd-renter-explore-mode");
                        await withAuthTimeout(renderActiveDashboard(), "Renter dashboard loading", 12000).catch(error => {
                            console.warn("Renter dashboard loading timed out:", error);
                        });
                        scrollToSection("dashboardSection");
                        return;
                    }
                } else {
                    // Never grant Owner access to an account with no existing
                    // Renter/Owner membership just because Owner was selected.
                    window.__gdRoleAccessDenied = true;
                    activeRole = "owner";
                    pendingLoginRole = "owner";
                    sessionStorage.setItem("gd_pending_login_role", "owner");
                    sessionStorage.setItem("gd_active_role", "owner");
                    sessionStorage.removeItem("gd_login_destination");
                    authMessage.textContent = "This account does not have Owner access. Please create an Owner account or use the correct login option.";
                    try {
                        await supabaseClient.auth.signOut();
                    } catch (signOutError) {
                        console.warn("Owner access sign-out failed:", signOutError);
                    }
                    currentUser = null;
                    currentProfile = null;
                    setRoleSpecificUI("owner");
                    const ownerLoginSection = document.getElementById("loginSection");
                    const ownerDashboard = document.getElementById("dashboardSection");
                    const ownerLanding = document.getElementById("loggedOutLanding");
                    if (ownerLanding) ownerLanding.style.display = "none";
                    if (ownerDashboard) ownerDashboard.style.display = "none";
                    if (ownerLoginSection) ownerLoginSection.style.display = "grid";
                    document.body.classList.add("gd-auth-page");
                    applyLoginRolePresentation("owner");
                    return;
                }
            }

            const ownerRoleReady = ownerRoleEnabledFromConsent || await withAuthTimeout(
                saveActiveAccountRole("owner"),
                "Owner access sync",
                10000
            ).catch(error => {
                console.warn("Owner access sync timed out:", error);
                return false;
            });
            if (!ownerRoleReady) {
                console.error("Owner role persistence failed; refusing client-only role access.");
                authMessage.textContent = "Your password was accepted, but Owner access could not be verified or saved. Your existing account and roles are unchanged. Please try again.";
                await supabaseClient.auth.signOut().catch(error => console.warn("Sign-out after Owner role failure:", error));
                currentUser = null;
                currentProfile = null;
                window.__gdRoleAccessDenied = true;
                window.__gdLoginAttemptActive = false;
                activeRole = "owner";
                pendingLoginRole = "owner";
                sessionStorage.setItem("gd_pending_login_role", "owner");
                sessionStorage.setItem("gd_active_role", "owner");
                await updateAuthUI();
                authMessage.textContent = "Your password was accepted, but Owner access could not be verified or saved. Your existing account and roles are unchanged. Please try again.";
                return;
            }

            sessionStorage.setItem("gd_login_destination", "owner");
            activeRole = "owner";
            pendingLoginRole = "owner";
            sessionStorage.setItem("gd_active_role", "owner");
            sessionStorage.setItem("gd_pending_login_role", "owner");

            // Re-render from the now-updated profile so the Owner dashboard
            // passes the canonical role check.
            await withAuthTimeout(updateAuthUI(), "Owner dashboard preparation", 12000).catch(error => {
                console.warn("Owner dashboard preparation timed out:", error);
            });
            setRoleSpecificUI("owner");
            await withAuthTimeout(renderActiveDashboard(), "Owner dashboard loading", 12000).catch(error => {
                console.warn("Owner dashboard loading timed out:", error);
            });
            scrollToSection("dashboardSection");
        }
    } finally {
        window.__gdLoginAttemptActive = false;
        isAuthenticating = false;
        if (loginButton) { loginButton.disabled = false; loginButton.textContent = "Login"; }
        if (signupButton) signupButton.disabled = false;
    }
}

// Keep auth actions available even when the login form is dynamically rendered.
window.loginUser = loginUser;
async function loginWithGoogle() {
    const button = document.getElementById("googleLoginBtn");
    const authMessage = document.getElementById("authMessage");
    const isSignupMode = window.__gdAuthMode === "signup";
    const selectedGoogleRole = document.querySelector('input[name="accountRole"]:checked')?.value === "owner" ? "owner" : "renter";

    if (isSignupMode) {
        // Keep only flow metadata across the OAuth redirect. Phone and password
        // are collected after Google returns; credentials never enter storage.
        sessionStorage.setItem("gd_pending_oauth_signup", "true");
        sessionStorage.setItem("gd_pending_oauth_signup_role", selectedGoogleRole);
        sessionStorage.setItem("gd_pending_oauth_started_at", String(Date.now()));
        sessionStorage.removeItem("gd_pending_oauth_password_set");
    } else {
        ["gd_pending_oauth_signup","gd_pending_oauth_signup_role","gd_pending_oauth_started_at","gd_pending_oauth_password_set"].forEach(key => sessionStorage.removeItem(key));
    }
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
        : "Redirecting to Google securely...";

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

async function forgotPassword() {
            const emailInput = document.getElementById("userEmail");
            const authMessage = document.getElementById("authMessage");
            const email = String(emailInput?.value || "").trim().toLowerCase();
            const button = document.getElementById("forgotPasswordBtn");

            if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                if (authMessage) authMessage.textContent = "Enter your email address first, then click Forgot password.";
                emailInput?.focus();
                return;
            }

            if (button) {
                button.disabled = true;
                button.textContent = "Sending reset email...";
            }
            if (authMessage) authMessage.textContent = "Sending password reset email...";

            try {
                // This exact URL is already allowed in Supabase Auth > URL Configuration.
                // Keep the redirect URL fragment-free. Supabase appends the recovery
                // session data to the URL hash/query; adding our own #reset fragment
                // can produce a malformed double-fragment recovery URL.
                const redirectTo = window.location.origin + window.location.pathname + "?reset=1";
                const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
                    redirectTo
                });
                if (error) {
                    console.error("Password reset email request error:", error);
                    if (authMessage) authMessage.textContent = getFriendlyAuthError(error);
                    return;
                }

                passwordResetEmail = email;
                passwordResetVerified = false;
                // Supabase can consume/clean the recovery URL before this page
                // finishes initializing. Keep a short-lived local marker so
                // startup can still recognize the password-reset navigation.
                // Do not mark the normal homepage as a recovery page.
                // The reset form must appear only after a real Supabase recovery link/session.
                if (authMessage) authMessage.textContent = "Reset email sent. Open the secure link in your email to create a new password.";
            } finally {
                if (button) {
                    button.disabled = false;
                    button.textContent = "Forgot password?";
                }
            }
        }

        function preparePasswordResetForm() {
            const newPassword = document.getElementById("newPassword");
            const confirmPassword = document.getElementById("confirmNewPassword");
            const updateButton = document.getElementById("updatePasswordBtn");
            const message = document.getElementById("passwordResetMessage");

            if (newPassword) { newPassword.value = ""; newPassword.disabled = false; }
            if (confirmPassword) { confirmPassword.value = ""; confirmPassword.disabled = false; }
            if (updateButton) { updateButton.disabled = false; updateButton.textContent = "Set New Password"; }
            if (message) message.textContent = "Secure reset link verified. Create your new password below.";
        }

        async function verifyPasswordOtp() {
            const otpInput = document.getElementById("passwordResetOtp");
            const verifyButton = document.getElementById("verifyPasswordOtpBtn");
            const message = document.getElementById("passwordResetMessage");
            const otp = String(otpInput?.value || "").trim();

            if (!passwordResetEmail) {
                if (message) message.textContent = "Please request a new OTP first.";
                return;
            }

            if (!/^\d{6}$/.test(otp)) {
                if (message) message.textContent = "Enter the 6-digit OTP from your email.";
                otpInput?.focus();
                return;
            }

            if (verifyButton) {
                verifyButton.disabled = true;
                verifyButton.textContent = "Verifying...";
            }
            if (message) message.textContent = "Verifying OTP...";

            try {
                const { data, error } = await supabaseClient.auth.verifyOtp({
                    email: passwordResetEmail,
                    token: otp,
                    type: "recovery"
                });

                if (error || !data?.session) {
                    console.error("Password reset OTP verification error:", error);
                    passwordResetVerified = false;
                    if (message) message.textContent = "Invalid or expired OTP. Please request a new OTP and try again.";
                    return;
                }

                passwordResetVerified = true;
                const newPassword = document.getElementById("newPassword");
                const confirmPassword = document.getElementById("confirmNewPassword");
                const updateButton = document.getElementById("updatePasswordBtn");
                if (newPassword) newPassword.disabled = false;
                if (confirmPassword) confirmPassword.disabled = false;
                if (updateButton) updateButton.disabled = false;
                if (message) message.textContent = "OTP verified. Create your new password below.";
                newPassword?.focus();
            } finally {
                if (verifyButton) {
                    verifyButton.disabled = passwordResetVerified;
                    verifyButton.textContent = passwordResetVerified ? "OTP Verified ✓" : "Verify OTP";
                }
            }
        }

        async function resendPasswordOtp() {
            if (!passwordResetEmail) {
                showPasswordResetForm();
                return;
            }

            const button = document.getElementById("resendPasswordOtpBtn");
            const message = document.getElementById("passwordResetMessage");
            if (button) { button.disabled = true; button.textContent = "Sending..."; }
            if (message) message.textContent = "Sending a new OTP...";

            try {
                const { error } = await supabaseClient.auth.resetPasswordForEmail(passwordResetEmail);
                if (error) {
                    console.error("Password reset OTP resend error:", error);
                    if (message) message.textContent = getFriendlyAuthError(error);
                    return;
                }

                passwordResetVerified = false;
                const newPassword = document.getElementById("newPassword");
                const confirmPassword = document.getElementById("confirmNewPassword");
                const updateButton = document.getElementById("updatePasswordBtn");
                const verifyButton = document.getElementById("verifyPasswordOtpBtn");
                const otpInput = document.getElementById("passwordResetOtp");
                if (otpInput) otpInput.value = "";
                if (newPassword) { newPassword.value = ""; newPassword.disabled = true; }
                if (confirmPassword) { confirmPassword.value = ""; confirmPassword.disabled = true; }
                if (updateButton) updateButton.disabled = true;
                if (verifyButton) { verifyButton.disabled = false; verifyButton.textContent = "Verify OTP"; }
                if (message) message.textContent = "A new OTP has been sent. Check your email.";
            } finally {
                if (button) { button.disabled = false; button.textContent = "Resend OTP"; }
            }
        }

        function showPasswordResetForm() {
    const landing = document.getElementById("loggedOutLanding");
    const loginSection = document.getElementById("loginSection");
    const resetSection = document.getElementById("passwordResetSection");

    // Recovery can arrive after Supabase has already cleaned the URL.
    // Always make the reset screen authoritative over the normal landing UI.
    if (landing) landing.style.display = "none";
    if (loginSection) loginSection.style.display = "none";
    if (resetSection) resetSection.style.display = "block";

    window.__gdPasswordRecovery = true;
    document.body.classList.add("gd-password-recovery");
    passwordResetVerified = true;
    document.body.classList.add("gd-auth-page");
    preparePasswordResetForm();
    scrollToSection("passwordResetSection");
}

function cancelPasswordReset() {
    const loginSection = document.getElementById("loginSection");
    const resetSection = document.getElementById("passwordResetSection");
    window.__gdPasswordRecovery = false;
    document.body.classList.remove("gd-password-recovery");
    passwordResetEmail = "";
    passwordResetVerified = false;
    if (resetSection) resetSection.style.display = "none";
    if (loginSection) loginSection.style.display = "block";
    scrollToSection("loginSection");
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

async function logoutUser() {
    sessionStorage.removeItem("gd_pending_login_role");
    sessionStorage.removeItem("gd_active_role");
    sessionStorage.removeItem("gd_login_destination");
    window.__gdAdminLoginRequested = false;
    const logoutBtn = document.getElementById("logoutBtn");
    if (logoutBtn) { logoutBtn.disabled = true; logoutBtn.textContent = "Logging out..."; }

    try {
        const { error } = await supabaseClient.auth.signOut();
        if (error) {
            console.error("Logout error:", error);
            showMessage("backendMessage", getSafeErrorMessage(error, "Logout failed. Please try again."), "error");
            return;
        }

        currentUser = null;
        currentProfile = null;
        currentProperty = null;
        activeRole = "renter";

        // Never carry credentials or the previous login mode into a new session.
        clearAuthFormFields();
        try {
            localStorage.removeItem("gd_last_login_email");
            localStorage.removeItem("gd_last_login_name");
            localStorage.removeItem("gd_last_login_phone");
        } catch (e) {}

        await updateAuthUI();

        // After logout, always open a completely clean renter login screen.
        // This prevents the previous admin/owner/renter form from remaining visible.
        await openLoginAs("renter");
        clearAuthFormFields();
    } finally {
        if (logoutBtn) { logoutBtn.disabled = false; logoutBtn.textContent = "Logout"; }
    }
}

function resetDashboardStats() {
    const values = [
        ["renterVisitCount", "0"],
        ["renterApprovedCount", "0"],
        ["renterSavedCount", "0"],
        ["ownerPropertyCount", "0"],
        ["ownerAvailableCount", "0"],
        ["ownerOccupiedCount", "0"],
        ["ownerPendingVisitCount", "0"]
    ];
    values.forEach(([id, value]) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    });
}

function updateDashboardProfile() {
    const profile = currentProfile || {};
    const fields = {
        renterProfileName: profile.name || currentUser?.email || "—",
        renterProfileEmail: profile.email || currentUser?.email || "—",
        renterProfilePhone: profile.phone || "Not added"
    };
    Object.entries(fields).forEach(([id, value]) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    });
}


function toggleChangePassword(role){
    const panel=document.getElementById(role==="owner"?"ownerChangePasswordPanel":"renterChangePasswordPanel");
    if(!panel)return;
    const opening=panel.hidden;
    panel.hidden=!opening;
    if(opening){
        const first=document.getElementById(role==="owner"?"ownerNewPassword":"renterNewPassword");
        first?.focus();
    }
}

async function setAuthenticatedPassword(role){
    if(!currentUser){
        showMessage("backendMessage","Your session has expired. Please log in again.","error");
        return;
    }
    const prefix=role==="owner"?"owner":"renter";
    const newPassword=document.getElementById(prefix+"NewPassword")?.value||"";
    const confirmPassword=document.getElementById(prefix+"ConfirmNewPassword")?.value||"";
    const button=document.getElementById(prefix+"SetNewPasswordBtn");
    const message=document.getElementById(prefix+"ChangePasswordMessage");

    if(newPassword.length<8){
        if(message)message.textContent="New password must be at least 8 characters.";
        document.getElementById(prefix+"NewPassword")?.focus();
        return;
    }
    if(newPassword!==confirmPassword){
        if(message)message.textContent="Passwords do not match.";
        document.getElementById(prefix+"ConfirmNewPassword")?.focus();
        return;
    }

    if(button){button.disabled=true;button.textContent="Updating password...";}
    if(message)message.textContent="Updating password...";

    try{
        /*
         * User is already authenticated. Supabase updateUser changes the
         * password for the current session and does NOT require the old
         * password. No sign-out is performed, so the user stays logged in.
         */
        const {error}=await withAuthTimeout(
            supabaseClient.auth.updateUser({password:newPassword}),
            "Password update",
            12000
        );
        if(error){
            console.error("Authenticated password update failed:",error);
            if(message)message.textContent=getFriendlyAuthError(error);
            return;
        }

        document.getElementById(prefix+"NewPassword").value="";
        document.getElementById(prefix+"ConfirmNewPassword").value="";
        if(message)message.textContent="Password changed successfully. ✓";
        showMessage("backendMessage","Password changed successfully. ✓","success");

        setTimeout(()=>{
            const panel=document.getElementById(prefix+"ChangePasswordPanel");
            if(panel)panel.hidden=true;
        },900);
    }catch(error){
        console.error("Authenticated password update exception:",error);
        if(message)message.textContent="Could not change password. Please try again.";
    }finally{
        if(button){button.disabled=false;button.textContent="Set New Password";}
    }
}

function openRenterProfileEditor(){
    if(!currentUser||!["renter","tenant"].includes(String(activeRole||"").toLowerCase())) return;
    const p=currentProfile||{};
    document.getElementById("renterProfileEditName").value=p.name||currentUser?.email||"";
    document.getElementById("renterProfileEditEmail").value=p.email||currentUser?.email||"";
    document.getElementById("renterProfileEditPhone").value=(normalizePhone(p.phone||currentUser?.user_metadata?.phone||sessionStorage.getItem("gd_pending_oauth_phone")||"").replace(/^\+91/,""));
    document.getElementById("renterProfileMessage").textContent="";
    const editor=document.getElementById("renterProfileEditor");
    const cancel=editor?.querySelector(".gd-editor-actions button.secondary-button");
    if(cancel)cancel.textContent=editor?.dataset.requiredPhone==="1"?"Logout":"Cancel";
    if(editor)editor.classList.add("active");
    try{if(window.location.search)history.replaceState({},document.title,window.location.pathname+window.location.hash);}catch(e){}
}
function closeRenterProfileEditor(){
    const e=document.getElementById("renterProfileEditor");
    if(e?.dataset.requiredPhone==="1"){ logoutUser(); return; }
    e?.classList.remove("active");
    if(e)e.dataset.requiredPhone="0";
    document.body.classList.remove("gd-profile-editor-lock");
}
async function saveRenterProfile(e){
    e.preventDefault();
    if(!currentUser||!["renter","tenant"].includes(String(activeRole||"").toLowerCase())) return;
    const name=document.getElementById("renterProfileEditName")?.value.trim()||"";
    const email=document.getElementById("renterProfileEditEmail")?.value.trim().toLowerCase()||"";
    const phone=normalizePhone(document.getElementById("renterProfileEditPhone")?.value||"");
    const form=document.getElementById("renterProfileForm");
    const saveButton=form?.querySelector("button[type='submit']");
    const inlineMessage=document.getElementById("renterProfileMessage");
    const setInlineMessage=(message,type)=>{
        if(inlineMessage){inlineMessage.hidden=false;inlineMessage.textContent=message;inlineMessage.style.color=type==="error"?"#b42318":type==="success"?"#087443":"#526b65";}
    };
    if(!name||!email){setInlineMessage("Please enter your name and contact email.","error");return;}
    const phoneError=gharDekhoPhoneError(phone);
    if(phoneError){setInlineMessage(phoneError,"error");document.getElementById("renterProfileEditPhone")?.focus();return;}
    if(saveButton){saveButton.disabled=true;saveButton.textContent="Saving...";}
    setInlineMessage("Saving your renter details…","info");
    try{
        // The SECURITY DEFINER RPC updates public.users atomically. Avoid a
        // second browser-side table update that can be rejected by renter RLS.
        const {data,error}=await supabaseClient.rpc("update_my_renter_profile",{p_name:name,p_email:email,p_phone:phone});
        if(error) throw error;
        if(!data||data.success!==true) throw new Error("The profile update was not confirmed by the server.");
        currentProfile={...(currentProfile||{}),...data,id:currentUser.id,user_id:currentUser.id,name,email,phone};
        updateDashboardProfile();
        try{sessionStorage.removeItem("gd_pending_oauth_phone");}catch(e){}
        const renterEditor=document.getElementById("renterProfileEditor");
        if(renterEditor)renterEditor.dataset.requiredPhone="0";
        setInlineMessage("Renter details saved successfully. ✓","success");
        showMessage("backendMessage","Renter details saved successfully. ✓","success");
        window.__gdAuthRequested=false;
        const renterLoginSection=document.getElementById("loginSection");
        const renterLanding=document.getElementById("loggedOutLanding");
        if(renterLoginSection)renterLoginSection.style.display="none";
        if(renterLanding)renterLanding.style.display="none";
        closeRenterProfileEditor();
        await updateAuthUI();
    }catch(error){
        console.error("Renter profile update failed:",error);
        const raw=String(error?.message||"").trim();
        const message=/already registered|already used|valid 10-digit|repeated|dummy|valid email|name is required|authentication required|renter profile required/i.test(raw)?raw:"Could not save renter details. Please try again.";
        setInlineMessage(message,"error");
        showMessage("backendMessage",message,"error");
    }finally{if(saveButton){saveButton.disabled=false;saveButton.textContent="Save details";}}
}

function updateOwnerProfileUI(ownerRecord) {
    const p=ownerRecord||currentOwnerProfile||{};
    const fields={
        ownerProfileName:p.name||currentProfile?.name||"—",
        ownerProfileEmail:p.email||currentProfile?.email||currentUser?.email||"—",
        ownerProfilePhone:p.phone||currentProfile?.phone||"Not added"
    };
    Object.entries(fields).forEach(([id,value])=>{
        const el=document.getElementById(id);
        if(el) el.textContent=value;
    });
}
function openOwnerProfileEditor(){
    const dashboard=document.getElementById("dashboardSection");
    const ownerDashboard=document.getElementById("ownerDashboard");
    // This editor is a child action of the visible Owner Dashboard only.
    // Never open it automatically during auth restoration or over the homepage.
    if(!currentUser||activeRole!=="owner"||!dashboard||dashboard.style.display==="none"||
       dashboard.getAttribute("aria-hidden")==="true"||!ownerDashboard||
       !ownerDashboard.classList.contains("active")||ownerDashboard.style.display==="none") return;

    const p=currentOwnerProfile||currentProfile||{};
    document.getElementById("ownerProfileEditName").value=p.name||currentProfile?.name||"";
    document.getElementById("ownerProfileEditEmail").value=p.email||currentProfile?.email||currentUser?.email||"";
    document.getElementById("ownerProfileEditPhone").value=(normalizePhone(p.phone||currentProfile?.phone||currentUser?.user_metadata?.phone||sessionStorage.getItem("gd_pending_oauth_phone")||"").replace(/^\+91/,""));
    document.getElementById("ownerProfileMessage").textContent="";
    const editor=document.getElementById("ownerProfileEditor");
    if(!editor)return;
    editor.dataset.requiredPhone="0";
    editor.setAttribute("aria-hidden","false");
    editor.classList.add("active");
    document.body.classList.add("gd-profile-editor-lock");
    try{if(window.location.search)history.replaceState({},document.title,window.location.pathname+window.location.hash);}catch(e){}
}
function closeOwnerProfileEditor(){
    const editor=document.getElementById("ownerProfileEditor");
    editor?.classList.remove("active");
    if(editor){
        editor.dataset.requiredPhone="0";
        editor.setAttribute("aria-hidden","true");
    }
    document.body.classList.remove("gd-profile-editor-lock");
}

async function saveOwnerProfile(e){
    e.preventDefault();
    if(!currentUser||activeRole!=="owner") return;

    const name=document.getElementById("ownerProfileEditName").value.trim();
    const email=document.getElementById("ownerProfileEditEmail").value.trim().toLowerCase();
    const phone=normalizePhone(document.getElementById("ownerProfileEditPhone").value);
    const saveButton=document.querySelector("#ownerProfileForm button[type='submit']");
    const requiredPhoneEditor=document.getElementById("ownerProfileEditor");

    if(requiredPhoneEditor?.dataset.requiredPhone==="1"){
        const phoneError=gharDekhoPhoneError(phone);
        if(phoneError){
            showMessage("backendMessage",phoneError,"error");
            document.getElementById("ownerProfileEditPhone")?.focus();
            return;
        }
        if(saveButton){saveButton.disabled=true;saveButton.textContent="Saving phone...";}
        try{
            const {data,error}=await supabaseClient
                .from("users")
                .update({phone})
                .eq("id",currentUser.id)
                .select("id,name,email,phone,role,roles")
                .maybeSingle();
            if(error||!data){
                console.error("Mandatory Owner phone save failed:",error);
                showMessage("backendMessage",error?.message||"Your mobile number could not be saved. Please try again.", "error");
                return;
            }
            currentProfile={...(currentProfile||{}),...data,phone};
            currentOwnerProfile={...(currentOwnerProfile||{}),...data,phone};
            requiredPhoneEditor.dataset.requiredPhone="0";
            sessionStorage.removeItem("gd_pending_google_owner_phone");
            sessionStorage.removeItem("gd_pending_oauth_phone");
            const phoneMessage=document.getElementById("ownerProfileMessage");
            if(phoneMessage){phoneMessage.hidden=false;phoneMessage.textContent="Mobile number saved successfully.";}
            showMessage("backendMessage","Mobile number saved successfully. ✓","success");
            closeOwnerProfileEditor();
            window.__gdAuthRequested=false;
            await updateAuthUI();
        }catch(error){
            console.error("Mandatory Owner phone save exception:",error);
            showMessage("backendMessage","Could not save your mobile number. Please try again.", "error");
        }finally{
            if(saveButton){saveButton.disabled=false;saveButton.textContent="Save details";}
        }
        return;
    }

    if(!name||!email){showMessage("backendMessage","Please enter your name and contact email.","error");return;}
    const phoneError=gharDekhoPhoneError(phone);
    if(phoneError){showMessage("backendMessage",phoneError,"error");document.getElementById("ownerProfileEditPhone")?.focus();return;}

    if(saveButton){saveButton.disabled=true;saveButton.textContent="Saving...";}
    try{
        const {data,error}=await supabaseClient.rpc("update_my_owner_profile",{p_name:name,p_email:email,p_phone:phone});
        if(error){
            console.error("Owner profile update failed:",error);
            const raw=String(error?.message||"").toLowerCase();
            let message="Unable to save owner details. Please try again.";
            if(raw.includes("phone number is already registered")||raw.includes("already registered with another ghardekho account")||raw.includes("already used")) message="Unable to save owner details with the supplied information. Please check the details and try again.";
            else if(raw.includes("owner profile not found")) message="Owner profile is not linked to this account yet.";
            else if(raw.includes("authentication")) message="Your session has expired. Please log in again.";
            showMessage("backendMessage",message,"error");
            return;
        }
        currentOwnerProfile={...(currentOwnerProfile||{}),...(data||{}),name,email,phone};
        currentProfile={...(currentProfile||{}),...(data||{}),name,email,phone};
        updateOwnerProfileUI(currentOwnerProfile);
        updateDashboardProfile();
        try{sessionStorage.removeItem("gd_pending_oauth_phone");}catch(e){}
        const ownerEditor=document.getElementById("ownerProfileEditor");
        if(ownerEditor)ownerEditor.dataset.requiredPhone="0";
        showMessage("backendMessage","Owner details saved successfully. ✓","success");
        closeOwnerProfileEditor();
        window.__gdAuthRequested=false;
        const ownerLoginSection=document.getElementById("loginSection");
        const ownerLanding=document.getElementById("loggedOutLanding");
        if(ownerLoginSection)ownerLoginSection.style.display="none";
        if(ownerLanding)ownerLanding.style.display="none";
        await updateAuthUI();
    }catch(error){
        console.error("Owner profile update exception:",error);
        showMessage("backendMessage","Could not save owner details. Please try again.","error");
    }finally{
        if(saveButton){saveButton.disabled=false;saveButton.textContent="Save details";}
    }
}

async function loadCurrentRental() {
    const container = document.getElementById("renterCurrentRentalContainer");
    if (!container || !currentUser || activeRole !== "renter") return;

    const { data, error } = await supabaseClient.rpc("get_my_current_rental");

    if (error) {
        console.error("Current rental load error:", error);
        container.innerHTML = '<p class="dashboard-empty">Current rental information is unavailable right now.</p>';
        return;
    }

    const rental = Array.isArray(data) ? data[0] : data;
    if (!rental) {
        container.innerHTML = '<p class="dashboard-empty">No confirmed rental yet.</p>';
        return;
    }

    const stayType = rental.listing_type === "pg"
        ? "PG"
        : rental.listing_type === "hostel"
            ? "Hostel"
            : "Home";

    container.innerHTML = `
        <div class="renter-current-rental">
            <strong>${escapeHtml(rental.title || "Current rental")}</strong>
            <div>📍 ${escapeHtml(rental.location || rental.address || "Location not available")}</div>
            <div>🏠 ${escapeHtml(stayType)}${rental.room_type ? " · " + escapeHtml(rental.room_type) : ""}</div>
            <div>💰 ${formatRent(rental.rent)}</div>
            <div>🗓️ Active since ${escapeHtml(String(rental.occupied_at || "").slice(0,10) || "recently")}</div>
        </div>
    `;
}

async function renderActiveDashboard() {
    const renter = document.getElementById("renterDashboard");
    const owner = document.getElementById("ownerDashboard");
    const dashboard = document.getElementById("dashboardSection");
    const title = document.getElementById("dashboardTitle");
    const subtitle = document.getElementById("dashboardSubtitle");
    const roleBadge = document.getElementById("dashboardRoleBadge");
    const dashboardIdentity = document.getElementById("dashboardIdentity");
    const dashboardLogoutBtn = document.getElementById("dashboardLogoutBtn");

    if (!renter || !owner || !dashboard) return;

    // Authenticated Renter/Owner dashboards must always expose logout.
    if (dashboardLogoutBtn) {
        dashboardLogoutBtn.style.display = "inline-flex";
        dashboardLogoutBtn.disabled = false;
    }

    resetDashboardStats();

    // Canonical role: only one role can be active for an account.
    const roles = getAccountRoles(currentProfile);
    const isOwner = activeRole === "owner" && roles.includes("owner");
    const isRenter = activeRole === "renter" && roles.includes("renter");

    // Hard visibility lock: never leave both dashboards rendered.
    renter.classList.remove("active");
    owner.classList.remove("active");
    renter.style.display = "none";
    owner.style.display = "none";

    dashboard.setAttribute("aria-hidden", "false");
    dashboard.style.display = "block";

    if (isRenter) {
        /*
         * FINAL RENTER LANDING GUARD:
         * Once a renter is authenticated, the public landing page must never
         * be visible as the first screen. The dashboard is the authenticated
         * home screen. Search/property pages are opened only by renter actions.
         */
        document.body.classList.add("gd-authenticated", "gd-renter-mode");
        document.body.classList.remove("gd-renter-explore-mode", "gd-renter-find-page-open");

        const publicLanding = document.getElementById("loggedOutLanding");
        const loginPage = document.getElementById("loginSection");
        const publicHome = document.getElementById("homeSection");
        const publicProperties = document.getElementById("propertiesSection");
        const renterFindPage = document.getElementById("renterFindHomeSection");

        if (publicLanding) publicLanding.style.display = "none";
        if (loginPage) loginPage.style.display = "none";
        if (publicHome) publicHome.style.display = "none";
        if (publicProperties) publicProperties.style.display = "none";
        if (renterFindPage) {
            renterFindPage.hidden = true;
            renterFindPage.classList.remove("gd-force-visible");
        }

        renter.classList.add("active");
        renter.style.display = "block";
        if (title) title.textContent = "Renter Dashboard";
        if (subtitle) subtitle.textContent = "Search, save and manage your rental visits from one place.";
        if (roleBadge) roleBadge.textContent = "RENTER";
        if (dashboardIdentity) dashboardIdentity.textContent =
            (currentProfile?.name || "User") + " • Renter";
        updateDashboardProfile();
        await Promise.allSettled([loadTenantVisits(), loadSavedProperties(), loadCurrentRental()]);
        return;
    }

    if (isOwner) {
        owner.classList.add("active");
        owner.style.display = "block";
        if (title) title.textContent = "Owner Dashboard";
        if (subtitle) subtitle.textContent = "Manage your properties, occupancy and renter visit requests.";
        if (roleBadge) roleBadge.textContent = "OWNER";
        if (dashboardIdentity) dashboardIdentity.textContent =
            (currentProfile?.name || currentUser?.email || "User") + " • Owner";

        // Paint the saved account profile immediately; do not wait for the
        // owner-verification RPC or a property-list query to finish.
        updateOwnerProfileUI(currentOwnerProfile || currentProfile || {});
        await Promise.allSettled([loadOwnerVerificationStatus(), loadOwnerProperties(), loadSavedProperties()]);
        return;
    }

    if (roles.length === 1 && roles[0] === "admin") {
        // Admin uses its dedicated dashboard; never show the shared renter/owner shell.
        dashboard.style.display = "none";
        dashboard.setAttribute("aria-hidden", "true");
        if (dashboardLogoutBtn) dashboardLogoutBtn.style.display = "none";
        if (title) title.textContent = "Admin Control Center";
        if (subtitle) subtitle.textContent = "Manage all properties and owner information.";
        if (roleBadge) roleBadge.textContent = "ADMIN";
        if (dashboardIdentity) dashboardIdentity.textContent = (currentProfile?.name || currentUser?.email || "Admin") + " • Admin";
        const adminDashboard = document.getElementById("adminDashboard");
        if (adminDashboard) {
            adminDashboard.style.display = "block";
            adminDashboard.classList.add("active");
            adminDashboard.setAttribute("aria-hidden", "false");
        }
        await loadAdminDashboard();
        return;
    }

    // Unknown/missing role: do not expose either dashboard or role-specific UI.
    renter.classList.remove("active");
    owner.classList.remove("active");
    renter.style.display = "none";
    owner.style.display = "none";
    resetRoleSpecificUI();
    dashboard.style.display = "none";
    dashboard.setAttribute("aria-hidden", "true");
}

        /* =========================================================
           ADMIN CONTROL CENTER
           ========================================================= */
        function showAdminDenied() {
            const modal=document.getElementById("adminAccessDenied");
            if(modal){modal.classList.add("active");modal.setAttribute("aria-hidden","false");}
        }
        function closeAdminDenied() {
            const modal=document.getElementById("adminAccessDenied");
            if(modal){modal.classList.remove("active");modal.setAttribute("aria-hidden","true");}
            if(isAdminAccount()) openAdminArea(); else resetRoleSpecificUI();
        }
        function openAdminArea() {
            if(!currentUser || !isAdminAccount()) return showAdminDenied();

            window.__gdAdminLoginRequested = false;
            activeRole = "admin";
            pendingLoginRole = "admin";
            sessionStorage.setItem("gd_active_role", "admin");
            sessionStorage.setItem("gd_pending_login_role", "admin");
            sessionStorage.setItem("gd_login_destination", "admin");

            setRoleSpecificUI("admin");

            const loginSection=document.getElementById("loginSection");
            if(loginSection) loginSection.style.display="none";

            const dashboard=document.getElementById("dashboardSection");
            if(dashboard) {
                dashboard.style.display="none";
                dashboard.setAttribute("aria-hidden","true");
            }

            const admin=document.getElementById("adminDashboard");
            if(admin){
                admin.style.display="block";
                admin.classList.add("active");
                admin.setAttribute("aria-hidden","false");
                bindAdminControls();
                admin.scrollIntoView({behavior:"smooth",block:"start"});
            }
            loadAdminDashboard();
        }
        function gdrAdminOwnerPhoneActions(phone) {
            const raw = String(phone || "").trim();
            const digits = raw.replace(/\D/g, "");
            if (!digits) return '<span class="small-text">Phone unavailable</span>';
            const dial = digits.length === 10
                ? "+91" + digits
                : digits.length === 12 && digits.startsWith("91")
                    ? "+" + digits
                    : "";
            const whatsapp = digits.length === 10
                ? "91" + digits
                : digits.length === 12 && digits.startsWith("91")
                    ? digits
                    : "";
            const phoneText = '<strong>' + escapeHtml(raw) + '</strong>';
            const callLink = dial
                ? '<a href="tel:' + escapeHtml(dial) + '">Call owner</a>'
                : "";
            const whatsappLink = whatsapp
                ? '<a target="_blank" rel="noopener noreferrer" href="https://wa.me/' + escapeHtml(whatsapp) + '">WhatsApp</a>'
                : "";
            return phoneText + (callLink || whatsappLink
                ? '<br><span class="gdr-admin-direct-contact">' + [callLink, whatsappLink].filter(Boolean).join(' · ') + '</span>'
                : '');
        }

        async function loadAdminDashboard() {
            if(!currentUser || !isAdminAccount()) return showAdminDenied();
            const body=document.getElementById("adminPropertiesBody"), count=document.getElementById("adminPropertyCount"), msg=document.getElementById("adminDataMessage");
            bindAdminControls();
            if(!body)return;
            body.innerHTML='<tr><td colspan="5">Loading properties and owner details...</td></tr>';
            if(msg)msg.textContent="";

            const result=await supabaseClient.rpc("admin_get_all_properties");
            if(result.error){
                body.innerHTML='<tr><td colspan="5">Unable to load properties and owner details.</td></tr>';
                if(msg)msg.textContent=getSafeErrorMessage(result.error,"Admin property query failed.");
                if(count)count.textContent="0 properties";
                return;
            }

            const rows=Array.isArray(result.data)?result.data:[];
            const statusResult=await supabaseClient.rpc("admin_get_property_statuses");
            const liveStatuses=new Map((statusResult.error ? [] : (statusResult.data||[])).map(s=>[String(s.property_id),s]));
            if(count)count.textContent=rows.length+(rows.length===1?" property":" properties");

            const ownerMap=new Map();
            rows.forEach(p=>{
                if(p.owner_id) ownerMap.set(String(p.owner_id),{
                    id:p.owner_id,
                    user_id:p.owner_user_id||null,
                    name:p.owner_name||"Owner",
                    phone:p.owner_phone||"",
                    email:p.owner_email||"",
                    verification_status:p.owner_verification_status||"pending"
                });
            });
            window.__ghAdminProperties=rows;
            window.__ghAdminOwners=ownerMap;

            if(!rows.length){
                body.innerHTML='<tr><td colspan="5">No properties are currently listed.</td></tr>';
                await loadAdminPeopleAndConnections();
                return;
            }

            body.innerHTML=rows.map(function(p){
                const o=ownerMap.get(String(p.owner_id))||{
                    name:p.owner_name||"Owner unavailable",
                    email:p.owner_email||"Email unavailable",
                    phone:p.owner_phone||"Phone unavailable",
                    verification_status:p.owner_verification_status||"pending"
                };
                const pid=String(p.id), oid=String(p.owner_id||"");
                const live=liveStatuses.get(pid)||{};
                const propertyStatus=live.effective_status||(
                    p.verification_status==="verified"
                        ? (p.status==="soon_available"?"soon_available":"verified")
                        : (p.status||"pending")
                );
                const ownerStatus=o.verification_status==="verified"
                    ? '<span class="owner-badge">✓ Verified</span>'
                    : '<span class="pending-badge">Pending</span>';
                const propertyStatusLabel=propertyStatus==="occupied"
                    ? '<span class="status-chip occupied">● Occupied</span>'
                    : propertyStatus==="partially_occupied"
                        ? '<span class="status-chip soon">● Partially occupied</span>'
                        : propertyStatus==="soon_available"
                            ? '<span class="status-chip soon">● Vacating Soon</span>'
                            : propertyStatus==="verified"
                                ? '<span class="status-chip available">✓ Available</span>'
                                : '<span class="status-chip pending">'+escapeHtml(propertyStatus||"Pending")+'</span>';
                const renterInfo=live.renter_names
                    ? '<br><span class="small-text">Renter: '+escapeHtml(live.renter_names)+'</span>'
                    : '';
                const verifyPropertyButton=p.verification_status==="verified"
                    ? '<button type="button" class="dashboard-secondary-action" disabled title="Property is already verified">✓ Property Verified</button>'
                    : '<button type="button" class="dashboard-primary-action" data-admin-action="verify-property" data-id="'+escapeHtml(pid)+'">✓ Verify Property</button>';
                const verifyOwnerButton=oid
                    ? (o.verification_status==="verified"
                        ? '<button type="button" class="dashboard-secondary-action" disabled title="Owner is already verified">✓ Owner Verified</button>'
                        : '<button type="button" class="dashboard-secondary-action" data-admin-action="verify-owner" data-id="'+escapeHtml(oid)+'">✓ Verify Owner</button>')
                    : '';
                const occupancyButton=(propertyStatus==="occupied"||propertyStatus==="partially_occupied")
                    ? '<button type="button" class="secondary-button gd-admin-release" data-admin-action="release-occupancy" data-id="'+escapeHtml(pid)+'">↩ Release renter</button>'
                    : '';
                return '<tr><td><strong>'+escapeHtml(p.title||p.name||"Untitled property")+'</strong><br><span class="small-text">'+escapeHtml(p.listing_type||"home")+' • '+escapeHtml(p.bhk?p.bhk+" BHK":"—")+'</span></td>' +
                    '<td class="gd-admin-owner"><strong>'+escapeHtml(o.name)+'</strong> '+ownerStatus+'<br>'+escapeHtml(o.email||"Email unavailable")+'<br>'+gdrAdminOwnerPhoneActions(o.phone)+'</td>' +
                    '<td>₹'+Number(p.rent||0).toLocaleString("en-IN")+'<br>'+propertyStatusLabel+renterInfo+'</td>' +
                    '<td>'+escapeHtml(p.address||p.location||"—")+'</td>' +
                    '<td><div class="gd-admin-actions">' +
                    '<button type="button" class="secondary-button" data-admin-action="edit-property" data-id="'+escapeHtml(pid)+'">✏️ Edit</button>' +
                    (oid ? '<button type="button" class="secondary-button gd-admin-edit-owner" data-admin-action="edit-owner" data-id="'+escapeHtml(oid)+'">👤 Owner</button>' : '') +
                    verifyPropertyButton +
                    verifyOwnerButton +
                    occupancyButton +
                    '<button type="button" class="secondary-button gd-admin-danger" data-admin-action="delete-property" data-id="'+escapeHtml(pid)+'">🗑️ Delete</button>' +
                    '</div></td></tr>';
            }).join("");

            await loadAdminPeopleAndConnections();
        }

        async function loadAdminPeopleAndConnections() {
            if(!currentUser || !isAdminAccount()) return;

            const ownersBody=document.getElementById("adminOwnersBody");
            const rentersBody=document.getElementById("adminRentersBody");
            const visitsBody=document.getElementById("adminVisitsBody");
            const connectionsBody=document.getElementById("adminConnectionsBody");
            const activityBody=document.getElementById("adminActivityBody");

            const ownersResult=await supabaseClient.rpc("admin_get_all_owners");
            const rentersResult=await supabaseClient.rpc("admin_get_all_renters");
            const ownerProfiles=ownersResult.error ? [] : (ownersResult.data||[]);
            const renters=rentersResult.error ? [] : (rentersResult.data||[]);
            const owners=ownerProfiles.map(o=>({
                ...o,
                id:o.id,
                user_id:o.user_id,
                owner_profile_id:o.id,
                property_count:Number(o.property_count||0)
            }));

            const ownerCount=document.getElementById("adminOwnerCount");
            const renterCount=document.getElementById("adminRenterCount");
            const visitCount=document.getElementById("adminVisitCount");
            if(ownerCount) ownerCount.textContent=owners.length;
            if(renterCount) renterCount.textContent=renters.length;
            window.__ghAdminOwnerUsers=new Map();
            owners.forEach(o=>{
                window.__ghAdminOwnerUsers.set(String(o.id),o);
                if(o.user_id) window.__ghAdminOwnerUsers.set(String(o.user_id),o);
            });
            const userMap=new Map();
            owners.forEach(u=>{
                userMap.set(String(u.id),u);
                if(u.user_id) userMap.set(String(u.user_id),u);
            });
            renters.forEach(u=>userMap.set(String(u.id),u));
            (window.__ghAdminProperties||[]).forEach(p=>{
                if(p.owner_id && p.owner_email && !userMap.has(String(p.owner_id))){
                    userMap.set(String(p.owner_id),{id:p.owner_id,name:p.owner_name,email:p.owner_email,phone:p.owner_phone,role:"owner"});
                }
            });

            const visitsResult=await supabaseClient.from("visit_requests").select("id,property_id,owner_id,tenant_id,name,phone,visit_date,visit_time,status,created_at").order("created_at",{ascending:false});
            const visits=visitsResult.error ? [] : (visitsResult.data||[]);
            if(visitCount) visitCount.textContent=visits.length;
            const savedResult=await supabaseClient.from("saved_properties").select("user_id,property_id,created_at").order("created_at",{ascending:false});
            const saved=savedResult.error ? [] : (savedResult.data||[]);
            const propertyMap=new Map((window.__ghAdminProperties||[]).map(p=>[String(p.id),p]));

            const q=(document.getElementById("adminOwnerSearch")?.value||"").toLowerCase().trim();
            const rq=(document.getElementById("adminRenterSearch")?.value||"").toLowerCase().trim();
            const vq=(document.getElementById("adminVisitSearch")?.value||"").toLowerCase().trim();
            const cq=(document.getElementById("adminConnectionSearch")?.value||"").toLowerCase().trim();
            const matches=(u,s)=>!s||[u?.name,u?.email,u?.phone].filter(Boolean).join(" ").toLowerCase().includes(s);

            if(ownersBody){
                ownersBody.innerHTML=owners.filter(u=>matches(u,q)).map(u=>{
                    const count=(window.__ghAdminProperties||[]).filter(p=>String(p.owner_id)===String(u.owner_profile_id||u.id)).length;
                    const ownerStatus=String(u.verification_status||"pending").toLowerCase();
                    const verifyOwnerAction=ownerStatus==="verified"
                        ? '<button type="button" class="dashboard-secondary-action" data-admin-action="revoke-owner" data-id="'+escapeHtml(u.id)+'">↩ Revoke</button>'
                        : ownerStatus==="rejected"
                            ? '<button type="button" class="dashboard-secondary-action" data-admin-action="verify-owner" data-id="'+escapeHtml(u.id)+'">✓ Verify</button>'
                            : '<button type="button" class="dashboard-primary-action" data-admin-action="verify-owner" data-id="'+escapeHtml(u.id)+'">✓ Approve & Verify</button><button type="button" class="secondary-button gd-admin-danger" data-admin-action="reject-owner" data-id="'+escapeHtml(u.id)+'">✕ Reject</button>';
                    return '<tr><td><strong>'+escapeHtml(u.name||"—")+'</strong> '+(String(u.verification_status||"pending").toLowerCase()==="verified"?'<span class="owner-badge">✓ Verified</span>':String(u.verification_status||"pending").toLowerCase()==="rejected"?'<span class="pending-badge">✕ Rejected</span>':'<span class="pending-badge">Pending</span>')+'</td><td>'+escapeHtml(u.email||"—")+'</td><td>'+gdrAdminOwnerPhoneActions(u.phone)+'</td><td>'+count+'</td><td><div class="gd-admin-actions"><button type="button" class="secondary-button" data-admin-action="edit-owner" data-id="'+escapeHtml(u.id)+'">Edit</button>'+verifyOwnerAction+'</div></td></tr>';
                }).join("")||'<tr><td colspan="5">No owners found.</td></tr>';
            }

            if(rentersBody){
                rentersBody.innerHTML=renters.filter(u=>matches(u,rq)).map(u=>{
                    const myVisits=visits.filter(v=>String(v.tenant_id)===String(u.id)).length;
                    const mySaved=saved.filter(s=>String(s.user_id)===String(u.id)).length;
                    return '<tr><td><strong>👤 '+escapeHtml(u.name||"—")+'</strong>'+(String(u.role||"").toLowerCase().includes("owner+renter")?'<br><span class="owner-badge">Owner + Renter</span>': '<br><span class="owner-badge">Renter</span>')+'</td><td>✉️ '+escapeHtml(u.email||"—")+'</td><td>📞 '+escapeHtml(u.phone||"—")+'</td><td>🏠 '+myVisits+'</td><td>♡ '+mySaved+'</td><td><span class="small-text">ID: '+escapeHtml(u.id||"—")+'</span></td></tr>';
                }).join("")||'<tr><td colspan="6">No renters found.</td></tr>';
            }

            const connectionRows=[];
            visits.forEach(v=>{
                const renter=userMap.get(String(v.tenant_id))||{name:v.name,email:"",phone:v.phone};
                const owner=userMap.get(String(v.owner_id))||window.__ghAdminOwners?.get(v.owner_id)||{};
                const property=propertyMap.get(String(v.property_id))||{};
                connectionRows.push({kind:"Visit request",renter,owner,property,status:v.status||"pending",date:(v.visit_date||"—")+" "+(v.visit_time||""),created:v.created_at});
            });
            saved.forEach(s=>{
                const renter=userMap.get(String(s.user_id))||{};
                const property=propertyMap.get(String(s.property_id))||{};
                const owner=userMap.get(String(property.owner_id))||window.__ghAdminOwners?.get(property.owner_id)||{};
                connectionRows.push({kind:"Saved property",renter,owner,property,status:"saved",date:"—",created:s.created_at});
            });
            connectionRows.sort((a,b)=>String(b.created||"").localeCompare(String(a.created||"")));

            if(visitsBody){
                visitsBody.innerHTML=visits.filter(v=>{
                    const renter=userMap.get(String(v.tenant_id))||{name:v.name,email:"",phone:v.phone};
                    const owner=userMap.get(String(v.owner_id))||window.__ghAdminOwners?.get(v.owner_id)||{};
                    const property=propertyMap.get(String(v.property_id))||{};
                    return !vq||[renter.name,renter.email,renter.phone,owner.name,owner.email,owner.phone,property.title,property.location,v.status].filter(Boolean).join(" ").toLowerCase().includes(vq);
                }).map(v=>{
                    const renter=userMap.get(String(v.tenant_id))||{name:v.name,email:"",phone:v.phone};
                    const owner=userMap.get(String(v.owner_id))||window.__ghAdminOwners?.get(v.owner_id)||{};
                    const property=propertyMap.get(String(v.property_id))||{};
                    return '<tr><td><strong>'+escapeHtml(renter.name||"—")+'</strong><br>'+escapeHtml(renter.email||"—")+'<br>'+escapeHtml(renter.phone||"—")+'</td><td><strong>'+escapeHtml(owner.name||"—")+'</strong><br>'+escapeHtml(owner.email||"—")+'<br>'+escapeHtml(owner.phone||"—")+'</td><td>'+escapeHtml(property.title||"Property")+'<br>'+escapeHtml(property.location||property.address||"—")+'</td><td>'+escapeHtml(v.name||renter.name||"—")+'<br>'+escapeHtml(v.phone||renter.phone||"—")+'<br>Visit: '+escapeHtml(v.visit_date||"—")+' '+escapeHtml(v.visit_time||"")+'</td><td><strong>'+escapeHtml(v.status||"pending")+'</strong></td><td>'+escapeHtml(v.created_at||"—")+'</td></tr>';
                }).join("")||'<tr><td colspan="6">No visit connections found.</td></tr>';
            }

            const cqMatch=row=>{
                const hay=[row.kind,row.status,row.renter?.name,row.renter?.email,row.renter?.phone,row.owner?.name,row.owner?.email,row.owner?.phone,row.property?.title,row.property?.location].filter(Boolean).join(" ").toLowerCase();
                return !cq||hay.includes(cq);
            };
            if(connectionsBody){
                connectionsBody.innerHTML=connectionRows.filter(cqMatch).map(row=>{
                    return '<tr><td><strong>'+escapeHtml(row.renter?.name||"—")+'</strong><br>'+escapeHtml(row.renter?.email||"—")+'<br>'+escapeHtml(row.renter?.phone||"—")+'</td><td><strong>'+escapeHtml(row.owner?.name||"—")+'</strong><br>'+escapeHtml(row.owner?.email||"—")+'<br>'+escapeHtml(row.owner?.phone||"—")+'</td><td>'+escapeHtml(row.property?.title||"Property")+'<br>'+escapeHtml(row.property?.location||row.property?.address||"—")+'</td><td>'+escapeHtml(row.kind)+'</td><td><strong>'+escapeHtml(row.status)+'</strong></td><td>'+escapeHtml(row.date||row.created||"—")+'</td></tr>';
                }).join("")||'<tr><td colspan="6">No renter-owner connections found.</td></tr>';
            }

            if(activityBody){
                activityBody.innerHTML=connectionRows.slice(0,100).map(row=>'<div class="owner-property-row"><strong>'+escapeHtml(row.kind)+'</strong> — '+escapeHtml(row.renter?.name||"Renter")+' ↔ '+escapeHtml(row.owner?.name||"Owner")+'<br>'+escapeHtml(row.property?.title||"Property")+' · '+escapeHtml(row.status)+'<br><span class="small-text">'+escapeHtml(row.created||"—")+'</span></div>').join("")||'<p>No activity found.</p>';
            }

            const ownerCount2=document.getElementById("adminOwnerCount"), renterCount2=document.getElementById("adminRenterCount"), visitCount2=document.getElementById("adminVisitCount");
            if(ownerCount2)ownerCount2.textContent=String(owners.length);
            if(renterCount2)renterCount2.textContent=String(renters.length);
            if(visitCount2)visitCount2.textContent=String(visits.length);
        }

        function openAdminPropertyEditor(id) {
            if(!isAdminAccount())return showAdminDenied();
            const p=(window.__ghAdminProperties||[]).find(function(x){return String(x.id)===String(id);}); if(!p)return;
            const set=function(n,v){const e=document.getElementById(n);if(e)e.value=v==null?"":v;};
            set("editPropertyId",p.id);set("editPropertyTitle",p.title||p.name||"");set("editPropertyRent",p.rent||"");set("editPropertyLocation",p.location||p.address||"");set("editPropertyBhk",p.bhk||"");set("editPropertyFurnishing",p.furnishing||"");set("editPropertyDescription",p.description||"");set("editPropertyImageUrl",p.image_url||"");const imageFile=document.getElementById("editPropertyImageFile");if(imageFile)imageFile.value="";const imageName=document.getElementById("editPropertyImageName");if(imageName)imageName.textContent=p.image_url?"Current photo is saved. Choose a new photo to replace it.":"No photo saved. Choose a JPG, PNG or WebP photo.";
            const m=document.getElementById("propertyEditorMessage");if(m)m.textContent="Admin edit mode";document.getElementById("propertyEditor")?.classList.add("active");
        }
        async function setAdminOwnerVerification(ownerId, status) {
            if(!isAdminAccount()) return showAdminDenied();
            if(!ownerId) return showMessage("backendMessage","Owner profile ID is missing.","error");

            const ownerUser=window.__ghAdminOwnerUsers?.get(String(ownerId));
            const ownerProfileId=ownerUser?.owner_profile_id || String(ownerId);
            const label=status==="verified" ? "verified" : status==="rejected" ? "rejected" : "reset to pending";

            if (status !== "verified" && !confirm("Set this owner's verification to " + label + "?")) return;

            try {
                const { error } = await supabaseClient.rpc("admin_set_owner_verification", {
                    p_owner_id: ownerProfileId,
                    p_status: status
                });
                if(error) throw error;

                showMessage(
                    "backendMessage",
                    status==="verified"
                        ? "Owner verified successfully. ✓"
                        : status==="rejected"
                            ? "Owner verification rejected."
                            : "Owner verification moved back to pending.",
                    status==="verified" ? "success" : "info"
                );
                await loadAdminDashboard();
            } catch(error) {
                console.error("Owner verification error:", error);
                showMessage("backendMessage",getSafeErrorMessage(error,"Owner verification failed. Please check the admin database function/RLS configuration."),"error");
            }
        }

        async function verifyAdminOwner(ownerId) {
            return setAdminOwnerVerification(ownerId, "verified");
        }

        async function rejectAdminOwner(ownerId) {
            return setAdminOwnerVerification(ownerId, "rejected");
        }

        async function revokeAdminOwner(ownerId) {
            return setAdminOwnerVerification(ownerId, "pending");
        }

        async function releaseAdminOccupancy(propertyId) {
            if(!isAdminAccount()) return showAdminDenied();
            if(!propertyId) return showMessage("backendMessage","Property ID is missing.","error");
            if(!confirm("Release the current renter from this property and make it available again?")) return;
            try {
                const { error } = await supabaseClient.rpc("admin_release_property_occupancy", { p_property_id: propertyId });
                if(error) throw error;
                showMessage("backendMessage","Renter released. Property is now available. ✓","success");
                await Promise.allSettled([loadAdminDashboard(),loadProperties()]);
            } catch(error) {
                console.error("Admin occupancy release error:", error);
                showMessage("backendMessage",getSafeErrorMessage(error,"Unable to release the current renter."),"error");
            }
        }

        async function verifyAdminProperty(propertyId) {
            if(!isAdminAccount()) return showAdminDenied();
            if(!propertyId) return showMessage("backendMessage","Property ID is missing.","error");
            try {
                const { error } = await supabaseClient.rpc("admin_set_property_verification", { p_property_id: propertyId, p_status: "verified" });
                if(error) throw error;
                showMessage("backendMessage","Property verified successfully. ✓","success");
                await Promise.allSettled([loadAdminDashboard(),loadProperties()]);
            } catch(error) {
                console.error("Property verification error:", error);
                showMessage("backendMessage",getSafeErrorMessage(error,"Property verification failed. Admin RLS/RPC may need to allow verification updates."),"error");
            }
        }

        async function deleteAdminProperty(id) {
            if(!isAdminAccount())return showAdminDenied(); if(!confirm("Delete this property permanently? This cannot be undone."))return;
            const r=await supabaseClient.from("properties").delete().eq("id",id);
            if(r.error){showMessage("backendMessage",getSafeErrorMessage(r.error,"Unable to delete property. Admin database policy may need to be enabled."),"error");return;}
            showMessage("backendMessage","Property deleted successfully.","success"); await Promise.allSettled([loadAdminDashboard(),loadProperties()]);
        }
        function openAdminOwnerEditor(ownerId) {
            if(!isAdminAccount())return showAdminDenied(); if(!ownerId)return showMessage("backendMessage","No owner profile is linked to this property.","error");
            const o=(window.__ghAdminOwners&&window.__ghAdminOwners.get(ownerId))||window.__ghAdminOwnerUsers?.get(String(ownerId))||{};
            const actualOwnerId=o.owner_profile_id||o.id||ownerId;
            document.getElementById("adminOwnerId").value=actualOwnerId;
            document.getElementById("adminOwnerName").value=o.name||"";
            document.getElementById("adminOwnerEmail").value=o.email||"";
            document.getElementById("adminOwnerPhone").value=o.phone||"";
            document.getElementById("adminOwnerMessage").textContent="";
            document.getElementById("adminOwnerEditor").classList.add("active");
        }
        function closeAdminOwnerEditor(){document.getElementById("adminOwnerEditor")?.classList.remove("active");}
        async function saveAdminOwner(e) {
            e.preventDefault();
            if(!isAdminAccount())return showAdminDenied();
            const id=document.getElementById("adminOwnerId").value;
            const name=document.getElementById("adminOwnerName").value.trim();
            const email=document.getElementById("adminOwnerEmail").value.trim().toLowerCase();
            const phone=document.getElementById("adminOwnerPhone").value.trim();
            const msg=document.getElementById("adminOwnerMessage");
            if(!id||!name||!email){msg.textContent="Name and email are required.";return;}
            msg.textContent="Saving owner...";
            const r=await supabaseClient.rpc("admin_update_owner",{
                p_owner_id:id,p_name:name,p_email:email,p_phone:phone||null
            });
            if(r.error){
                console.error("Admin owner update error:",r.error);
                msg.textContent=getSafeErrorMessage(r.error,"Owner update failed.");
                return;
            }
            msg.textContent="Owner updated successfully.";
            showMessage("backendMessage","Owner details updated successfully. ✓","success");
            await loadAdminDashboard();
            setTimeout(closeAdminOwnerEditor,500);
        }

        /* =========================================================
           PROPERTY LISTINGS
           ========================================================= */

        let currentPropertyPage = 1;
        const PROPERTIES_PER_PAGE = 10;

        async function loadProperties(renderResults = true) {
            const container = document.getElementById("propertiesContainer");
            const pagination = document.getElementById("propertyPagination");
            if (!container) return;

            container.innerHTML = '<div class="loading-text">Loading properties...</div>';
            if (pagination) pagination.innerHTML = "";

            try {
                // IMPORTANT: use only columns that exist in the core GharDekho
                // properties schema. Optional PG/Hostel columns are not queried here.
                // Public inventory is served through a SECURITY DEFINER RPC.
                // Verified listings are public; pending listings are visible with
                // an explicit pending-verification label. Rejected listings stay hidden.
                const propertyQuery = supabaseClient.rpc("get_public_properties");

                // Prevent the UI from being stuck on "Loading properties..." forever.
                const timeout = new Promise((_, reject) =>
                    setTimeout(() => reject(new Error("Property request timed out. Please check the Supabase connection or RLS policy.")), 10000)
                );

                const result = await Promise.race([propertyQuery, timeout]);

                if (result.error) throw result.error;

                const rows = Array.isArray(result.data) ? result.data : [];
                allProperties = rows.map(row => ({
                    ...row,
                    listing_type: row.listing_type || "home",
                    room_type: row.room_type || null,
                    gender_preference: row.gender_preference || null,
                    food_included: row.food_included ?? null,
                    total_beds: row.total_beds ?? null,
                    available_beds: row.available_beds ?? null
                }));

                currentPropertyPage = 1;
                if (renderResults) renderProperties(allProperties);
            } catch (error) {
                console.error("Property loading error:", error);
                const message = getSafeErrorMessage(error, "We could not load properties right now.");
                container.innerHTML = `
                    <div class="empty-state">
                        <h3>Unable to load properties</h3>
                        <p>${escapeHtml(message)}</p>
                        <button type="button" class="secondary-button" id="retryPropertiesBtn">Try Again</button>
                    </div>`;
                if (pagination) pagination.innerHTML = "";
                document.getElementById("retryPropertiesBtn")?.addEventListener("click", loadProperties);
            }
        }

        function formatPropertyLocation(value) {
            const seen = new Set();
            return String(value || "").split(",").map(part => part.trim()).filter(part => {
                const normalized = part.toLowerCase().replace(/\\s+/g, " ").trim();
                if (!normalized || seen.has(normalized)) return false;
                seen.add(normalized);
                return true;
            }).join(", ");
        }


        function showGdrVerifiedInventoryComingSoon(areaLabel) {
            const existing = document.getElementById("gdrVerifiedInventoryComingSoon");
            if (existing) return;
            const styleId = "gdrVerifiedInventoryComingSoonStyles";
            if (!document.getElementById(styleId)) {
                const style = document.createElement("style");
                style.id = styleId;
                style.textContent =
                    ".gdr-verified-inventory-overlay{position:fixed;inset:0;z-index:100500;background:rgba(12,25,21,.58);display:grid;place-items:center;padding:18px;backdrop-filter:blur(5px)}" +
                    ".gdr-verified-inventory-dialog{width:min(460px,100%);background:#fffdf8;border:1px solid #dce8e1;border-radius:22px;padding:28px 24px 22px;box-shadow:0 24px 80px rgba(7,25,18,.28);text-align:center;color:#183b31}" +
                    ".gdr-verified-inventory-mark{width:54px;height:54px;margin:0 auto 14px;border-radius:17px;display:grid;place-items:center;background:#e7f2ec;color:#17634b;font-size:26px}" +
                    ".gdr-verified-inventory-dialog h3{margin:0 0 10px;font-size:21px;line-height:1.25;font-weight:800}" +
                    ".gdr-verified-inventory-dialog p{margin:0;color:#63756e;font-size:14px;line-height:1.65}" +
                    ".gdr-verified-inventory-dialog button{margin-top:20px;min-height:44px;min-width:120px;padding:0 22px;border:0;border-radius:12px;background:#17634b;color:#fff;font-weight:750;cursor:pointer}" +
                    ".gdr-verified-inventory-dialog button:focus-visible{outline:3px solid #93c8ad;outline-offset:3px}" +
                    "@media(max-width:480px){.gdr-verified-inventory-dialog{padding:24px 18px 18px;border-radius:18px}.gdr-verified-inventory-dialog h3{font-size:19px}}";
                document.head.appendChild(style);
            }
            const overlay = document.createElement("div");
            overlay.id = "gdrVerifiedInventoryComingSoon";
            overlay.className = "gdr-verified-inventory-overlay";
            overlay.setAttribute("role", "presentation");
            const dialog = document.createElement("section");
            dialog.className = "gdr-verified-inventory-dialog";
            dialog.setAttribute("role", "dialog");
            dialog.setAttribute("aria-modal", "true");
            dialog.setAttribute("aria-labelledby", "gdrVerifiedInventoryTitle");
            const mark = document.createElement("div");
            mark.className = "gdr-verified-inventory-mark";
            mark.setAttribute("aria-hidden", "true");
            mark.textContent = "⌂";
            const heading = document.createElement("h3");
            heading.id = "gdrVerifiedInventoryTitle";
            heading.textContent = "Verified homes are coming soon";
            const paragraph = document.createElement("p");
            const area = String(areaLabel || "").trim();
            paragraph.textContent = (area ? "There are no verified homes or PGs listed in " + area + " yet. " : "There are no verified homes or PGs listed in this area yet. ") + "The GDR team is working on it. Very soon, you will have all verified homes and PGs here.";
            const close = document.createElement("button");
            close.type = "button";
            close.textContent = "Got it";
            close.addEventListener("click", () => overlay.remove(), { once: true });
            overlay.addEventListener("click", event => { if (event.target === overlay) overlay.remove(); });
            dialog.append(mark, heading, paragraph, close);
            overlay.appendChild(dialog);
            document.body.appendChild(overlay);
            close.focus();
        }
        window.showGdrVerifiedInventoryComingSoon = showGdrVerifiedInventoryComingSoon;

        function renderProperties(properties, targetContainerId = "propertiesContainer", targetPaginationId = "propertyPagination", showPagination = true) {
            const container = document.getElementById(targetContainerId);
            const pagination = document.getElementById(targetPaginationId);
            if (!container) return;

            if (!properties || !properties.length) {
                container.innerHTML = '<div class="empty-state"><h3>No matching rental properties found</h3><p>Try a nearby locality, increase the search radius, or remove one of the filters and search again.</p></div>';
                if (pagination) pagination.innerHTML = "";
                return;
            }

            const totalPages = showPagination ? Math.ceil(properties.length / PROPERTIES_PER_PAGE) : 1;
            if (showPagination && currentPropertyPage > totalPages) currentPropertyPage = totalPages;
            const start = showPagination ? (currentPropertyPage - 1) * PROPERTIES_PER_PAGE : 0;
            const visible = showPagination ? properties.slice(start, start + PROPERTIES_PER_PAGE) : properties;

            container.innerHTML = visible.map(function(property) {
                const image = property.image_url || getDefaultPropertyImage();
                const pendingGdrReview = String(property.status || "").toLowerCase() === "pending" ||
                    String(property.verification_status || "").toLowerCase() === "pending";
                const isSharedStay = property.listing_type === "pg" || property.listing_type === "hostel";
                const bedCount = property.available_beds === null || property.available_beds === undefined || String(property.available_beds).trim() === ""
                    ? null : Number(property.available_beds);
                const availabilityUnconfirmed = pendingGdrReview && isSharedStay && (bedCount === null || bedCount <= 0);
                const configuration = property.listing_type === "home" || !property.listing_type
                    ? (String(property.bhk || "-") + " BHK")
                    : (String(property.room_type || "Shared stay") +
                        (availabilityUnconfirmed
                            ? " · Availability unconfirmed"
                            : bedCount !== null ? " · " + String(bedCount) + " beds available" : ""));
                return `
                    <article class="property-card" data-property-id="${escapeHtml(property.id)}">
                        <img src="${escapeHtml(image)}" alt="${escapeHtml(property.title || "Rental property")}" class="property-card-image" onerror="this.src='${getDefaultPropertyImage()}'">
                        <div class="property-card-body">
                            <h3>${escapeHtml(property.title || "Rental Property")}</h3>
                            <p>${property.listing_type === "pg" ? "🛏️ PG" : property.listing_type === "hostel" ? "🏫 Hostel" : "🏠 Home"}${property.room_type ? " · " + escapeHtml(property.room_type) : ""}</p>
                            <p>📍 ${escapeHtml(formatPropertyLocation(property.location || property.address || "Location not specified"))}</p>
                            ${Number.isFinite(Number(property.distanceKm)) ? `<p>📏 ${Number(property.distanceKm).toFixed(1)} km away</p>` : ""}
                            <p>🏠 ${escapeHtml(configuration)} · ${escapeHtml(property.furnishing || "Not specified")}</p>
                            <p class="property-rent">${formatRent(property.rent)}</p>
                            <div class="property-status-wrap" aria-label="Property availability status">
                                ${property.status === "pending" || property.verification_status === "pending"
                                ? '<button type="button" class="property-status-button pending" disabled aria-label="Pending verification">● Pending GDR verification</button>'
                                : property.status === "occupied"
                                ? '<button type="button" class="property-status-button occupied" disabled aria-label="Property occupied">● Occupied</button>'
                                : property.status === "soon_available"
                                ? '<button type="button" class="property-status-button soon" disabled aria-label="Property will be available soon">● Vacating Soon</button>'
                                : '<button type="button" class="property-status-button available" disabled aria-label="Property vacant">✓ Vacant</button>'}
                                ${property.verification_status === "verified"
                                ? '<span class="owner-badge">✓ Verified by GDR</span>'
                                : '<span class="pending-badge">Not verified by GDR · Property verification pending</span>'}
                                ${property.owner_verified
                                    ? '<span class="owner-badge">✓ Verified Owner</span>'
                                    : '<span class="pending-badge">Owner not verified · Owner verification pending</span>'}
                                ${availabilityUnconfirmed
                                    ? '<span class="pending-badge">Availability not confirmed</span>'
                                    : ''}
                            </div>
                            <div class="property-actions">
                                <button type="button" class="view-property-btn" data-id="${escapeHtml(property.id)}">View Details</button>
                                <button type="button" class="favorite-property-btn" data-id="${escapeHtml(property.id)}">♡ Save</button>
                            </div>
                        </div>
                    </article>`;
            }).join("");

            container.querySelectorAll(".view-property-btn").forEach(btn => btn.addEventListener("click", () => openPropertyDetails(btn.dataset.id)));
            container.querySelectorAll(".favorite-property-btn").forEach(btn => btn.addEventListener("click", () => saveProperty(btn.dataset.id)));

            if (!showPagination || totalPages <= 1) {
                if (pagination) pagination.innerHTML = "";
                return;
            }
            if (!pagination) return;
            pagination.innerHTML = `
                <button type="button" id="prevPropertyPage" ${currentPropertyPage === 1 ? "disabled" : ""}>Previous</button>
                <span>Page ${currentPropertyPage} of ${totalPages}</span>
                <button type="button" id="nextPropertyPage" ${currentPropertyPage === totalPages ? "disabled" : ""}>Next</button>`;
            document.getElementById("prevPropertyPage").onclick = () => { currentPropertyPage--; renderProperties(properties); scrollToSection("propertiesSection"); };
            document.getElementById("nextPropertyPage").onclick = () => { currentPropertyPage++; renderProperties(properties); scrollToSection("propertiesSection"); };
        }

        // Voice/text assistant reuses the existing property cards and pagination.
        window.renderVoicePropertyResults = function(properties, errorMessage) {
            currentPropertyPage = 1;
            if (errorMessage) {
                const container = document.getElementById("propertiesContainer");
                const pagination = document.getElementById("propertyPagination");
                if (!container) return;
                const state = document.createElement("div");
                state.className = "empty-state";
                const heading = document.createElement("h3");
                heading.textContent = "Search could not be completed";
                const detail = document.createElement("p");
                detail.textContent = String(errorMessage);
                state.append(heading, detail);
                container.replaceChildren(state);
                if (pagination) pagination.replaceChildren();
                return;
            }
            renderProperties(Array.isArray(properties) ? properties : []);
        };

        let liveNearbyWatchId = null;
        let liveNearbySearchMode = false;
        let liveNearbyLastLatitude = null;
        let liveNearbyLastLongitude = null;
        let liveNearbyRefreshInProgress = false;
        const LIVE_NEARBY_MOVE_THRESHOLD_KM = 0.5;
        // Live Nearby must start with the same radius selected in the homepage search.
        // The nearby RPC supports up to 10 km; do not silently default GPS searches to 1 km.
        const LIVE_NEARBY_START_RADIUS_KM = 5;
        const LIVE_NEARBY_MAX_RADIUS_KM = 10;
        const LIVE_NEARBY_MIN_RESULTS = 1;

        function setLiveNearbyButton(active) {
            const button = document.getElementById("liveNearbyBtn");
            if (!button) return;
            button.classList.toggle("live-active", active);
            button.textContent = active ? "⏹ Stop Live Nearby" : "🛰️ Live Nearby";
            button.setAttribute("aria-pressed", active ? "true" : "false");
        }

        function updateLiveNearbyPanel(message) {
            let panel = document.getElementById("liveNearbyPanel");
            const section = document.getElementById("propertiesSection");
            if (!section) return;
            if (!panel) {
                panel = document.createElement("div");
                panel.id = "liveNearbyPanel";
                panel.className = "live-nearby-panel";
                section.insertBefore(panel, section.querySelector("#propertiesContainer"));
            }
            panel.innerHTML = `<span class="live-nearby-dot" aria-hidden="true"></span><strong>Live Nearby</strong><span class="live-nearby-summary">${escapeHtml(message)}</span>`;

            // Keep location-based results separate from the public inventory.
            // Otherwise a zero-result nearby search replaces the homepage listings.
            let results = document.getElementById("liveNearbyResults");
            if (!results) {
                results = document.createElement("div");
                results.id = "liveNearbyResults";
                results.className = "property-grid live-nearby-results";
                panel.insertAdjacentElement("afterend", results);
            }
        }

        function stopLiveNearby() {
            if (liveNearbyWatchId !== null && navigator.geolocation?.clearWatch) {
                navigator.geolocation.clearWatch(liveNearbyWatchId);
            }
            liveNearbyWatchId = null;
            liveNearbySearchMode = false;
            liveNearbyLastLatitude = null;
            liveNearbyLastLongitude = null;
            liveNearbyRefreshInProgress = false;
            setLiveNearbyButton(false);
            const panel = document.getElementById("liveNearbyPanel");
            if (panel) panel.remove();
            document.getElementById("liveNearbyResults")?.remove();
            const status = document.getElementById("locationStatus");
            if (status) status.textContent = "Live nearby tracking stopped.";
        }

        async function fetchNearbyPropertiesFromBackend(latitude, longitude, startRadiusKm = 1) {
            /*
             * Use the renter-selected radius (1–10 km). The search center
             * updates after 500 m movement; radius changes only when selected
             * by the user and never expands silently to fill results.
             */
            const requestedRadius = Number(startRadiusKm);
            const radiusKm = Number.isFinite(requestedRadius)
                ? Math.min(LIVE_NEARBY_MAX_RADIUS_KM, Math.max(1, requestedRadius))
                : LIVE_NEARBY_START_RADIUS_KM;
            const { data, error } = await supabaseClient.rpc("get_nearby_properties", {
                p_lat: latitude,
                p_lng: longitude,
                p_radius_km: radiusKm,
                p_limit: 100
            });

            if (error) throw new Error("Nearby homes are temporarily unavailable. Please check location permission and try again.");

            const rows = Array.isArray(data) ? data : [];
            return { rows, radiusKm };
        }

        async function refreshLiveNearby(latitude, longitude, force = false, contextLabel = "your current location", radiusOverride = null) {
            if (liveNearbyRefreshInProgress) return;
            if (!force && liveNearbyLastLatitude !== null && liveNearbyLastLongitude !== null) {
                const movedKm = calculateDistanceKm(liveNearbyLastLatitude, liveNearbyLastLongitude, latitude, longitude);
                if (movedKm < LIVE_NEARBY_MOVE_THRESHOLD_KM) return;
            }

            liveNearbyRefreshInProgress = true;
            liveNearbyLastLatitude = latitude;
            liveNearbyLastLongitude = longitude;
            userLatitude = latitude;
            userLongitude = longitude;

            const status = document.getElementById("locationStatus");
            try {
                updateLiveNearbyPanel("Updating real property conditions around " + contextLabel + "...");
                const liveRadiusSelect = document.getElementById("renterLiveNearbyRadius");
                const homepageRadiusSelect = document.getElementById("radiusSelect");
                const selectedLiveRadiusKm = radiusOverride !== null && radiusOverride !== undefined
                    ? Number(radiusOverride)
                    : Number(liveRadiusSelect?.value || homepageRadiusSelect?.value || LIVE_NEARBY_START_RADIUS_KM);
                const result = await fetchNearbyPropertiesFromBackend(latitude, longitude, selectedLiveRadiusKm);
                // Enforce the selected radius in the browser too. Never render rows outside it,
                // even if a backend response unexpectedly includes extra properties.
                const nearby = result.rows.map(row => ({
                    ...row,
                    listing_type: row.listing_type || "home",
                    distanceKm: Number(row.distance_km)
                })).filter(row => Number.isFinite(row.distanceKm) && row.distanceKm >= 0 && row.distanceKm <= Number(result.radiusKm));

                // Do not replace allProperties or the homepage's Available Rental
                // Properties list with a location-specific result (especially an empty one).
                const nearbyResults = document.getElementById("liveNearbyResults");
                if (nearbyResults) {
                    renderProperties(nearby, "liveNearbyResults", "", false);
                }

                if (!nearby.length && nearbyResults) {
                    nearbyResults.innerHTML = '<div class="empty-state"><h3>No property found within ' + Number(result.radiusKm).toString() + ' km</h3><p>Your public property inventory is still available below. Increase the radius to include properties farther away.</p></div>';
                }

                const typeLabel = "registered properties";
                const radiusText = Number(result.radiusKm).toFixed(1).replace(/\.0$/, "");
                const updateMode = radiusOverride !== null && radiusOverride !== undefined
                    ? " • fixed search location"
                    : " • refreshes after 500 m movement";
                updateLiveNearbyPanel(nearby.length
                    ? `${nearby.length} ${typeLabel} • within ${radiusText} km of ${contextLabel}${updateMode}`
                    : `No property found within ${radiusText} km of ${contextLabel}${updateMode}`);
                if (status) status.textContent = `${nearby.length} properties shown within ${radiusText} km of ${contextLabel}.`;
                scrollToSection("propertiesSection");
            } catch (error) {
                console.error("Live nearby backend error:", error);
                if (status) status.textContent = getSafeErrorMessage(error, "Live nearby properties could not be loaded.");
                updateLiveNearbyPanel("Unable to update nearby properties. Please try again.");
            } finally {
                liveNearbyRefreshInProgress = false;
            }
        }

        function startLiveNearby() {
            if (liveNearbyWatchId !== null || liveNearbySearchMode) {
                stopLiveNearby();
                return;
            }

            const typedLocation = String(document.getElementById("locationInput")?.value || "").trim();
            if (typedLocation) {
                const status = document.getElementById("locationStatus");
                setLiveNearbyButton(true);
                liveNearbySearchMode = true;
                updateLiveNearbyPanel("Finding properties around " + typedLocation + "…");
                if (status) status.textContent = "Resolving " + typedLocation + " for Live Nearby…";

                (async () => {
                    try {
                        const point = await resolveTypedSearchLocation(typedLocation);
                        if (!liveNearbySearchMode) return;
                        const selectedRadius = Number(document.getElementById("radiusSelect")?.value || 5);
                        await refreshLiveNearby(point.latitude, point.longitude, true, point.label, selectedRadius);
                    } catch (error) {
                        console.error("Live nearby typed-location search failed:", error);
                        if (!liveNearbySearchMode) return;
                        liveNearbySearchMode = false;
                        setLiveNearbyButton(false);
                        if (status) status.textContent = getSafeErrorMessage(error, "Live Nearby could not resolve that location.");
                        updateLiveNearbyPanel("Could not search around " + typedLocation + ". Check the city/locality and try again.");
                    }
                })();
                return;
            }

            if (!navigator.geolocation) {
                const status = document.getElementById("locationStatus");
                if (status) status.textContent = "Live location is not supported by this browser.";
                return;
            }

            setLiveNearbyButton(true);
            updateLiveNearbyPanel("Getting your current location…");
            const status = document.getElementById("locationStatus");
            if (status) status.textContent = "Requesting device location…";
            let fallbackAttempted = false;

            liveNearbyWatchId = navigator.geolocation.watchPosition(
                position => {
                    const latitude = Number(position.coords.latitude);
                    const longitude = Number(position.coords.longitude);
                    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
                    refreshLiveNearby(latitude, longitude, liveNearbyLastLatitude === null);
                },
                error => {
                    console.warn("Live geolocation error:", error);
                    if (Number(error && error.code) === 1) {
                        stopLiveNearby();
                        if (status) status.textContent = window.GDRGeolocation.getErrorMessage(error);
                        return;
                    }
                    if (liveNearbyLastLatitude === null && !fallbackAttempted) {
                        fallbackAttempted = true;
                        if (status) status.textContent = "GPS is taking longer than expected. Trying the device network location…";
                        window.GDRGeolocation.getCurrentPosition(position => {
                            if (liveNearbyLastLatitude !== null) return;
                            const latitude = Number(position.coords.latitude);
                            const longitude = Number(position.coords.longitude);
                            if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
                                refreshLiveNearby(latitude, longitude, true);
                            }
                        }, fallbackError => {
                            if (liveNearbyLastLatitude !== null) return;
                            stopLiveNearby();
                            if (status) status.textContent = window.GDRGeolocation.getErrorMessage(fallbackError);
                        }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 180000 });
                        return;
                    }
                    if (liveNearbyLastLatitude !== null) {
                        if (status) status.textContent = "Your location signal is temporarily interrupted. Keeping the last successful location while the device reconnects…";
                        return;
                    }
                    if (!fallbackAttempted) {
                        fallbackAttempted = true;
                        window.GDRGeolocation.getCurrentPosition(position => {
                            if (liveNearbyLastLatitude !== null) return;
                            refreshLiveNearby(Number(position.coords.latitude), Number(position.coords.longitude), true);
                        }, fallbackError => {
                            stopLiveNearby();
                            if (status) status.textContent = window.GDRGeolocation.getErrorMessage(fallbackError);
                        }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 180000 });
                    } else {
                        stopLiveNearby();
                        if (status) status.textContent = window.GDRGeolocation.getErrorMessage(error);
                    }
                },
                { enableHighAccuracy: false, timeout: 30000, maximumAge: 120000 }
            );
        }
        function showNoNearbyPropertiesPopup(radiusKm, contextLabel="your area"){
    let modal=document.getElementById("gdNoNearbyPopup");
    if(!modal){
        modal=document.createElement("div");
        modal.id="gdNoNearbyPopup";
        modal.innerHTML=`
          <div class="gd-no-nearby-backdrop"></div>
          <div class="gd-no-nearby-card" role="dialog" aria-modal="true" aria-labelledby="gdNoNearbyTitle">
            <div class="gd-no-nearby-icon">⌖</div>
            <span class="gd-no-nearby-kicker">NEARBY DISCOVERY</span>
            <h3 id="gdNoNearbyTitle">No property available near you</h3>
            <p id="gdNoNearbyText"></p>
            <div class="gd-no-nearby-actions">
              <button type="button" class="secondary-button" id="gdNoNearbyExpandBtn">Expand radius</button>
              <button type="button" class="dashboard-primary-action" id="gdNoNearbyCloseBtn">Got it</button>
            </div>
          </div>`;
        document.body.appendChild(modal);
        const close=()=>modal.classList.remove("active");
        modal.querySelector(".gd-no-nearby-backdrop").addEventListener("click",close);
        modal.querySelector("#gdNoNearbyCloseBtn").addEventListener("click",close);
        modal.querySelector("#gdNoNearbyExpandBtn").addEventListener("click",function(){
            const select=document.getElementById("radiusSelect");
            if(!select){
                close();
                return;
            }
            const values=[...select.options]
                .map(o=>Number(o.value))
                .filter(v=>Number.isFinite(v) && v>0)
                .sort((a,b)=>a-b);
            const current=Number(select.value||3);
            const next=values.find(v=>v>current);
            if(next===undefined){
                const message=document.getElementById("gdNoNearbyText");
                const expandButton=document.getElementById("gdNoNearbyExpandBtn");
                if(message) message.textContent="You're already searching at the maximum available radius ("+current+" km). Try searching by city, area or PIN code instead.";
                if(expandButton){
                    expandButton.disabled=true;
                    expandButton.textContent="Maximum radius reached";
                }
                return;
            }
            select.value=String(next);
            close();
            document.getElementById("nearMeBtn")?.click();
        });
    }
    const text=document.getElementById("gdNoNearbyText");
    if(text) text.textContent=`We couldn't find any rental property within ${Number(radiusKm||5)} km of ${contextLabel}. Try expanding the search radius.`;
    modal.classList.add("active");
}

        async function resolveTypedSearchLocation(query) {
            const value = String(query || "").trim();
            if (!value) throw new Error("Enter a city, locality or PIN code first.");
            const mapExperience = window.GDRMapExperience;
            if (!mapExperience || typeof mapExperience.resolveMapQuery !== "function") {
                throw new Error("Location search is not ready. Please refresh the page and try again.");
            }
            const point = await mapExperience.resolveMapQuery(value);
            const latitude = Number(point && point.lat);
            const longitude = Number(point && point.lng);
            if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
                latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
                throw new Error("We could not resolve that city or locality to a valid map point.");
            }
            return { latitude, longitude, label: String(point.label || value) };
        }

        async function findPropertiesNearMe() {
            const status = document.getElementById("locationStatus");
            const radiusKm = Number(document.getElementById("radiusSelect")?.value || 5);
            const listingType = document.getElementById("listingTypeSelect")?.value || "";
            const typedLocation = String(document.getElementById("locationInput")?.value || "").trim();

            const searchNearbyAt = async (latitude, longitude, contextLabel) => {
                userLatitude = latitude;
                userLongitude = longitude;
                const { data, error } = await supabaseClient.rpc("get_nearby_properties", {
                    p_lat: latitude,
                    p_lng: longitude,
                    p_radius_km: radiusKm,
                    p_limit: 100
                });
                if (error) throw new Error("Nearby homes are temporarily unavailable. Please try again.");

                const nearby = (Array.isArray(data) ? data : [])
                    .map(property => ({
                        ...property,
                        listing_type: property.listing_type || "home",
                        distanceKm: Number(property.distance_km)
                    }))
                    .filter(property =>
                        Number.isFinite(property.distanceKm) &&
                        property.distanceKm >= 0 &&
                        property.distanceKm <= radiusKm &&
                        (!listingType || property.listing_type === listingType)
                    )
                    .sort((a, b) => a.distanceKm - b.distanceKm);

                currentPropertyPage = 1;
                renderProperties(nearby);
                if (!nearby.length) showNoNearbyPropertiesPopup(radiusKm, contextLabel);

                const shownCount = Math.min(nearby.length, PROPERTIES_PER_PAGE);
                const typeLabel = listingType === "pg" ? " PGs" :
                    listingType === "hostel" ? " hostels" :
                    listingType === "home" ? " homes" : " properties";
                if (status) {
                    status.textContent = nearby.length
                        ? nearby.length + typeLabel + " found within " + radiusKm + " km of " + contextLabel + ". Showing the nearest " + shownCount + "."
                        : "No" + typeLabel + " found within " + radiusKm + " km of " + contextLabel + ".";
                }
                scrollToSection("propertiesSection");
            };

            // A manually entered place remains the source of truth when supplied.
            if (typedLocation) {
                if (status) status.textContent = "Finding nearby homes around " + typedLocation + "…";
                try {
                    const point = await resolveTypedSearchLocation(typedLocation);
                    await searchNearbyAt(point.latitude, point.longitude, point.label);
                } catch (error) {
                    console.error("Typed nearby location search failed:", error);
                    if (status) status.textContent = getSafeErrorMessage(error, "Nearby properties could not be loaded for that location.");
                }
                return;
            }

            if (!navigator.geolocation) {
                if (status) status.textContent = "Location is not supported by this browser. Search for a city or locality instead.";
                return;
            }
            if (status) status.textContent = "Getting your current location…";
            try {
                const position = await window.GDRGeolocation.getCurrentPosition({
                    enableHighAccuracy: false,
                    timeout: 15000,
                    maximumAge: 180000
                });
                const latitude = Number(position.coords.latitude);
                const longitude = Number(position.coords.longitude);
                if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
                    throw new Error("Your device returned invalid location coordinates.");
                }
                await searchNearbyAt(latitude, longitude, "your current location");
            } catch (error) {
                console.error("Nearby location search failed:", error);
                const message = error && error.code
                    ? window.GDRGeolocation.getErrorMessage(error)
                    : getSafeErrorMessage(error, "Nearby properties could not be loaded.");
                if (status) status.textContent = message;
            }
        }
        function calculateDistanceKm(lat1, lon1, lat2, lon2) {
            const toRad = value => value * Math.PI / 180;
            const earthRadiusKm = 6371;

            const dLat = toRad(lat2 - lat1);
            const dLon = toRad(lon2 - lon1);

            const a =
                Math.sin(dLat / 2) ** 2 +
                Math.cos(toRad(lat1)) *
                Math.cos(toRad(lat2)) *
                Math.sin(dLon / 2) ** 2;

            return 2 * earthRadiusKm * Math.asin(Math.sqrt(a));
        }

        /* =========================================================
           SEARCH / FILTER
           ========================================================= */

        function gdExploreHomes(event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }

            const searchSection = document.querySelector(".gd-home-v6-search") || document.getElementById("propertiesSection");
            const input = document.getElementById("locationInput");

            // Logged-out visitors can explore the public rental search immediately.
            // Login remains required only for protected actions such as Save and Visit.
            if (!currentUser) {
                document.body.classList.add("gd-public-explore-mode");
                document.body.classList.remove("gd-auth-page");
                const landing = document.getElementById("loggedOutLanding");
                const home = document.getElementById("homeSection");
                const properties = document.getElementById("propertiesSection");
                const login = document.getElementById("loginSection");
                if (landing) landing.style.display = "none";
                if (home) home.style.display = "block";
                if (properties) properties.style.display = "block";
                if (login) login.style.display = "none";

                // Public Explore opens the search surface only.
                // Properties appear only after the renter explicitly searches.
                const container = document.getElementById("propertiesContainer");
                const pagination = document.getElementById("propertyPagination");
                if (container) container.innerHTML = '<div class="search-first-state"><strong>Search to see available properties</strong><span>Enter a location, budget or any filter, then tap Find homes.</span></div>';
                if (pagination) pagination.innerHTML = "";
                if (searchSection) {
                    searchSection.scrollIntoView({ behavior: "auto", block: "center" });
                }

                if (input) {
                    input.focus({ preventScroll: true });
                }
                return false;
            }

            // Renter/owner exploration stays on the existing search surface.
            if (searchSection) {
                searchSection.scrollIntoView({ behavior: "auto", block: "center" });
            }
            if (input) {
                input.focus({ preventScroll: true });
                input.select?.();
            }
            return false;
        }

        async function searchNearbyBhopalLocalityProperties(locationQuery, filters) {
            const normalize = value => {
                const fn = window.GDRRenterExperience?.normalizeSearchText;
                return typeof fn === "function"
                    ? fn(value)
                    : String(value || "").toLowerCase().normalize("NFKC").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
            };
            const query = normalize(locationQuery);
            const bhopalLocalities = [
                "patel nagar", "patel naga", "pate nagar", "pate ngar", "indrapuri", "indripuri",
                "chhatrasal nagar", "minal residency", "minal", "huzur tahsil",
                "huzur tehsil", "manak vihar", "gopal nagar", "sonagiri", "mp nagar",
                "arera colony", "shivaji nagar", "tt nagar", "kolar road",
                "jamunia kalan", "bairagarh", "ayodhya bypass", "ayodhya nagar",
                "hoshangabad road", "shahpura", "saket nagar", "gulmohar colony",
                "bawadia kalan", "nehru nagar", "chuna bhatti", "ashoka garden",
                "karond", "kotra sultanabad"
            ];
            const otherCities = ["indore", "jabalpur", "gwalior", "ujjain", "singrauli", "rewa", "satna", "dewas", "sidhi"];
            const hasOtherCity = otherCities.some(city => (" " + query + " ").includes(" " + city + " "));
            const isBhopalLocality = !hasOtherCity &&
                bhopalLocalities.some(area => (" " + query + " ").includes(" " + area + " "));
            if (!isBhopalLocality) return { rows: [], radiusKm: 10 };

            const f = filters || {};
            // This RPC does not return renter gender/food preferences. Never relax
            // either explicit preference during the automatic location fallback.
            if ((f.genderPreference && String(f.genderPreference).toLowerCase() !== "any") || f.foodPreference) {
                return { rows: [], radiusKm: 10 };
            }
            const mapApi = window.GDRMapExperience;
            if (!mapApi || typeof mapApi.resolveMapQuery !== "function" || !supabaseClient?.rpc) {
                return { rows: [], radiusKm: 10 };
            }
            const point = await mapApi.resolveMapQuery(String(locationQuery || "").trim());
            const lat = Number(point && point.lat), lng = Number(point && point.lng);
            if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
                return { rows: [], radiusKm: 10 };
            }

            // Exact locality matches always win. Only when they are empty do we
            // expand to a transparent 10 km radius around the geocoded locality.
            const radiusKm = 10;
            const latDelta = radiusKm / 111.32;
            const lngDelta = radiusKm / (111.32 * Math.max(0.15, Math.cos(lat * Math.PI / 180)));
            const hasMinRent = f.minBudget !== null && f.minBudget !== undefined && Number.isFinite(Number(f.minBudget));
            const minRent = hasMinRent ? Number(f.minBudget) : null;
            const maxCandidates = [f.quickBudget, f.maxBudget]
                .filter(value => value !== null && value !== undefined && String(value).trim() !== "")
                .map(Number).filter(Number.isFinite);
            const maxRent = maxCandidates.length ? Math.min(...maxCandidates) : null;
            const selectedBhk = String(f.bhk || "");
            const pBhk = selectedBhk && Number(selectedBhk) < 5 ? Number(selectedBhk) : null;
            const response = await supabaseClient.rpc("get_available_map_properties_in_bounds", {
                p_south: Math.max(-90, lat - latDelta),
                p_west: Math.max(-180, lng - lngDelta),
                p_north: Math.min(90, lat + latDelta),
                p_east: Math.min(180, lng + lngDelta),
                p_center_lat: lat,
                p_center_lng: lng,
                p_radius_km: radiusKm,
                p_min_rent: minRent,
                p_max_rent: maxRent,
                p_bhk: pBhk,
                p_listing_type: f.listingType || null,
                p_property_type: f.propertyType || null,
                p_furnishing: f.furnishing || null,
                p_limit: 200
            });
            if (response && response.error) throw response.error;

            const existingById = new Map((Array.isArray(allProperties) ? allProperties : [])
                .filter(row => row && row.id != null)
                .map(row => [String(row.id), row]));
            const hasMaxBudget = f.maxBudget !== null && f.maxBudget !== undefined && String(f.maxBudget).trim() !== "";
            const rows = (Array.isArray(response && response.data) ? response.data : [])
                .filter(row => {
                    if (!row || row.id == null) return false;
                    const status = String(row.status || "").toLowerCase();
                    const verification = String(row.verification_status || "").toLowerCase();
                    if (verification === "verified" && row.owner_verified !== true) return false;
                    if (verification === "pending" && status !== "pending") return false;
                    if (verification !== "verified" && verification !== "pending") return false;
                    if (status !== "pending" && status !== "verified") return false;
                    const distance = Number(row.distance_km);
                    if (!Number.isFinite(distance) || distance > radiusKm) return false;
                    const rent = Number(row.rent);
                    if (hasMinRent && rent < Number(f.minBudget)) return false;
                    if (f.quickBudget && rent > Number(f.quickBudget)) return false;
                    if (hasMaxBudget) {
                        const exclusive = ["5000", "10000", "15000", "20000", "30000"].includes(String(f.maxPreset || ""));
                        if (exclusive ? rent >= Number(f.maxBudget) : rent > Number(f.maxBudget)) return false;
                    }
                    if (selectedBhk) {
                        const n = Number(row.bhk);
                        const isFivePlus = selectedBhk === "5+" || Number(selectedBhk) === 5;
                        if (isFivePlus ? n < 5 : n !== Number(selectedBhk)) return false;
                    }
                    if (f.listingType && String(row.listing_type || "home") !== f.listingType) return false;
                    if (f.propertyType && String(row.property_type || "").toLowerCase() !== String(f.propertyType).toLowerCase()) return false;
                    if (f.furnishing && row.furnishing && String(row.furnishing).toLowerCase() !== String(f.furnishing).toLowerCase()) return false;
                    if (f.propertyStatus === "vacant" && status !== "pending" && status !== "verified") return false;
                    if (f.roomType && String(row.room_type || "").toLowerCase() !== String(f.roomType).toLowerCase()) return false;
                    return true;
                })
                .map(row => Object.assign({}, existingById.get(String(row.id)) || {}, row, {
                    listing_type: row.listing_type || "home",
                    distanceKm: Number(row.distance_km)
                }))
                .sort((a, b) => a.distanceKm - b.distanceKm);
            return { rows, radiusKm };
        }

        async function filterProperties() {
            const locationQuery = String(document.getElementById("locationInput")?.value || "").trim();
            const location = locationQuery.toLowerCase();
            const listingType = document.getElementById("listingTypeSelect")?.value || "";
            const renterPropertyType = document.getElementById("renterSearchPropertyType")?.value || "";
            const bhk = document.getElementById("bhkSelect")?.value || "";
            const budget = document.getElementById("budgetSelect")?.value || "";
            const minBudgetRaw = String(document.getElementById("minBudget")?.value || document.getElementById("renterMinBudget")?.value || "").trim();
            const maxBudgetRaw = String(document.getElementById("maxBudget")?.value || document.getElementById("renterMaxBudget")?.value || "").trim();
            const minBudget = minBudgetRaw === "" ? null : Number(minBudgetRaw);
            const maxBudget = maxBudgetRaw === "" ? null : Number(maxBudgetRaw);
            const furnishing = document.getElementById("furnishedSelect")?.value || "";
            const propertyStatus = document.getElementById("propertyStatusSelect")?.value || "";
            const renterRoomType = document.getElementById("renterRoomType")?.value || "";
            const renterGenderPreference = document.getElementById("renterGenderPreference")?.value || "";
            const renterFoodPreference = document.getElementById("renterFoodPreference")?.value || "";

            const hasCustomBudget = Number.isFinite(minBudget) || Number.isFinite(maxBudget);
            const hasSearchCriteria = Boolean(location || listingType || bhk || budget || hasCustomBudget || furnishing || propertyStatus);

            if (!hasSearchCriteria) {
                showMessage("backendMessage", "Please enter a location, budget or choose at least one filter before searching.", "info");
                document.getElementById("locationInput")?.focus();
                return;
            }
            if (Number.isFinite(minBudget) && minBudget < 0 || Number.isFinite(maxBudget) && maxBudget < 0) {
                showMessage("backendMessage", "Budget cannot be negative.", "error");
                return;
            }
            if (Number.isFinite(minBudget) && Number.isFinite(maxBudget) && minBudget > maxBudget) {
                showMessage("backendMessage", "Minimum budget cannot be greater than maximum budget.", "error");
                return;
            }

            // Refresh inventory on every explicit search so newly added or edited
            // owner listings cannot be missed because of a stale in-memory array.
            await loadProperties(false);

            // Resolve exact PIN matches from the live GharDekho inventory FIRST.
            // India Post is only an optional helper for listings that do not store
            // the PIN; a postal API outage must never block matching local records.
            const pinMatch = location.match(/(?:^|\D)(\d{6})(?:\D|$)/);
            const pinTerms = pinMatch ? [pinMatch[1]] : [];
            const normalizeSearchText = value => {
                const normalizer = window.GDRRenterExperience?.normalizeSearchText;
                if (typeof normalizer === "function") return normalizer(value);
                return String(value || "").toLowerCase().normalize("NFKC")
                    .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
            };
            const pinInventoryMatches = pinTerms.length ? allProperties.filter(property => {
                const inventoryText = normalizeSearchText([
                    property.title, property.location, property.address, property.area, property.name
                ].filter(value => value !== null && value !== undefined).join(" "));
                return pinTerms.some(pin => inventoryText.includes(pin));
            }) : [];
            let resolvedPinOfficeNames = [];
            let resolvedPinDistrict = "";
            if (pinTerms.length && !pinInventoryMatches.length) {
                try {
                    const pinResponse = await fetch("https://api.postalpincode.in/pincode/" + encodeURIComponent(pinTerms[0]), {
                        headers: { Accept: "application/json" }
                    });
                    if (!pinResponse.ok) throw new Error("PIN lookup unavailable");
                    const pinPayload = await pinResponse.json();
                    const pinResult = Array.isArray(pinPayload) ? pinPayload[0] : null;
                    const pinOffices = pinResult && pinResult.Status === "Success" && Array.isArray(pinResult.PostOffice)
                        ? pinResult.PostOffice : [];
                    if (pinOffices.length) {
                        resolvedPinOfficeNames = [...new Set(pinOffices
                            .map(office => String(office?.Name || office?.Block || "").trim().toLowerCase())
                            .filter(Boolean))];
                        resolvedPinDistrict = String(pinOffices.find(office => office?.District)?.District || "").trim().toLowerCase();
                    }
                } catch (pinError) {
                    console.warn("India Post PIN lookup unavailable; continuing with live inventory matches.", pinError);
                }
            }

            const filtered = allProperties.filter(function(property) {
                const searchableText = normalizeSearchText([
                    property.title, property.location, property.address, property.area,
                    property.name, property.description, property.listing_type,
                    property.room_type, property.gender_preference, property.furnishing,
                    property.bhk, property.rent, property.status, property.verification_status
                ].filter(value => value !== null && value !== undefined).join(" "));

                const pinExistsInInventory = pinTerms.some(pin => allProperties.some(item =>
                    normalizeSearchText([item.title, item.location, item.address, item.area, item.name].join(" ")).includes(pin)
                ));
                const exactPinMatch = pinTerms.some(pin => searchableText.includes(pin));
                const typedLocation = normalizeSearchText(location.replace(/\b\d{6}\b/g, " ").replace(/\b(?:pin|pincode|postal code)\b/gi, " "));
                const typedTerms = typedLocation.split(" ").filter(term =>
                    term.length > 1 && !["india", "madhya", "pradesh", "district", "state", "pin", "pincode", "postal", "code"].includes(term)
                );
                const pinOfficeMatch = resolvedPinOfficeNames.some(office => {
                    const normalizedOffice = normalizeSearchText(office);
                    return normalizedOffice && searchableText.includes(normalizedOffice);
                });
                const pinDistrictMatch = resolvedPinDistrict && searchableText.includes(normalizeSearchText(resolvedPinDistrict));
                // Match location by exact tokens first, then by a conservative
                // one-character typo fallback. This helps real locality spellings
                // such as "Churkee/Churki" without turning the search into "show all".
                const searchableWords = searchableText.split(" ").filter(Boolean);
                const editDistanceAtMostOne = (a, b) => {
                    if (!a || !b || Math.abs(a.length - b.length) > 1) return false;
                    if (a === b) return true;
                    let i = 0, j = 0, edits = 0;
                    while (i < a.length && j < b.length) {
                        if (a[i] === b[j]) { i++; j++; continue; }
                        if (++edits > 1) return false;
                        if (a.length > b.length) i++;
                        else if (b.length > a.length) j++;
                        else { i++; j++; }
                    }
                    return edits + ((i < a.length || j < b.length) ? 1 : 0) <= 1;
                };
                // Every meaningful word in a locality must match. Matching only a generic
                // token such as "nagar" can incorrectly return listings from other areas.
                const typedLocationMatch = typedTerms.every(term =>
                    searchableText.includes(term) ||
                    (term.length >= 5 && searchableWords.some(word => editDistanceAtMostOne(term, word)))
                );
                const pinLocalityMatch = pinOfficeMatch || typedLocationMatch;
                // For a PIN, always allow its verified district as a fallback.
                // For a typed locality/city, match any meaningful location token.
                const locationMatch = pinTerms.length
                    ? (exactPinMatch || pinLocalityMatch || pinDistrictMatch)
                    : (!typedTerms.length || typedLocationMatch);

                const propertyBhk = Number(property.bhk);
                const listingTypeMatch = !listingType || (property.listing_type || "home") === listingType;
                const propertyTypeMatch = !renterPropertyType || String(property.property_type || "").toLowerCase() === renterPropertyType;
                const bhkMatch = !bhk || (String(bhk) === "5+" ? propertyBhk >= 5 : (Number(bhk) === 5 ? propertyBhk >= 5 : propertyBhk === Number(bhk)));

                const rent = Number(property.rent);
                const quickBudgetMatch = !budget || rent <= Number(budget);
                const minBudgetMatch = !Number.isFinite(minBudget) || rent >= minBudget;
                const maxPreset = document.getElementById("renterMaxBudgetPreset")?.value || "";
                const isUnderPreset = ["5000", "10000", "15000", "20000", "30000"].includes(maxPreset);
                const maxBudgetMatch = !Number.isFinite(maxBudget) || (isUnderPreset ? rent < maxBudget : rent <= maxBudget);
                const budgetMatch = quickBudgetMatch && minBudgetMatch && maxBudgetMatch;

                // A blank furnishing value means the owner has not specified it yet;
                // do not hide that listing just because the renter selected a furnishing preference.
                const propertyFurnishing = String(property.furnishing || "").trim().toLowerCase();
                const furnishingMatch = !furnishing || !propertyFurnishing ||
                    propertyFurnishing === String(furnishing).trim().toLowerCase();
                // A newly listed property starts as "pending" and is vacant by default.
                // "verified" is also an available/vacant listing; only occupied is excluded.
                const normalizedPropertyStatus = String(property.status || "").toLowerCase().trim();
                const propertyStatusMatch = !propertyStatus ||
                    (propertyStatus === "vacant"
                        ? (normalizedPropertyStatus === "pending" || normalizedPropertyStatus === "verified")
                        : true);
                const roomTypeMatch = !renterRoomType || String(property.room_type || "").toLowerCase() === renterRoomType.toLowerCase();
                const genderValue = String(property.gender_preference || "").toLowerCase();
                const genderMatch = !renterGenderPreference || renterGenderPreference === "Any" || genderValue === renterGenderPreference.toLowerCase() || genderValue === "any";
                const propertyFood = String(property.food_included ?? "").toLowerCase();
                const foodMatch = !renterFoodPreference || propertyFood === renterFoodPreference.toLowerCase() || (renterFoodPreference === "yes" && propertyFood === "true") || (renterFoodPreference === "no" && propertyFood === "false");

                return locationMatch && listingTypeMatch && propertyTypeMatch && bhkMatch && budgetMatch && furnishingMatch && propertyStatusMatch && roomTypeMatch && genderMatch && foodMatch;
            });

            // A PIN is an explicit location request. If the renter's saved or
            // default budget/BHK/furnishing preferences accidentally hide every
            // listing in that PIN, show the real PIN inventory rather than a
            // misleading empty state. Preserve the explicit stay-type and
            // vacancy filters; never turn "Vacant only" into occupied results.
            let finalResults = filtered;
            let pinFallbackUsed = false;
            let localityFallbackUsed = false;
            let localityFallbackRadius = 0;
            if (!finalResults.length && pinTerms.length) {
                const pin = pinTerms[0];
                const pinOnlyMatches = pinInventoryMatches.filter(function(property) {
                    const normalizedStatus = String(property.status || "").toLowerCase().trim();
                    const stayTypeMatch = !listingType || (property.listing_type || "home") === listingType;
                    const vacancyMatch = !propertyStatus ||
                        (propertyStatus === "vacant" &&
                         (normalizedStatus === "pending" || normalizedStatus === "verified"));
                    return stayTypeMatch && vacancyMatch;
                });
                if (pinOnlyMatches.length) {
                    finalResults = pinOnlyMatches;
                    pinFallbackUsed = true;
                }
            }

            if (!finalResults.length && !pinTerms.length) {
                try {
                    const nearby = await searchNearbyBhopalLocalityProperties(locationQuery, {
                        minBudget,
                        maxBudget,
                        maxPreset: document.getElementById("renterMaxBudgetPreset")?.value || "",
                        quickBudget: budget,
                        listingType,
                        propertyType: renterPropertyType,
                        bhk,
                        furnishing,
                        propertyStatus,
                        roomType: renterRoomType,
                        genderPreference: renterGenderPreference,
                        foodPreference: renterFoodPreference
                    });
                    if (nearby.rows.length) {
                        finalResults = nearby.rows;
                        localityFallbackUsed = true;
                        localityFallbackRadius = nearby.radiusKm;
                    }
                } catch (fallbackError) {
                    console.warn("Bhopal locality radius fallback was unavailable; keeping the exact-search result.", fallbackError);
                }
            }

            currentPropertyPage = 1;
            renderProperties(finalResults);
            if (pinFallbackUsed) {
                showMessage(
                    "backendMessage",
                    "Found " + finalResults.length + " properties in PIN " + pinTerms[0] +
                    ". Your selected budget, BHK or furnishing filters were hiding them, so we are showing the PIN's listings. Check each home's rent, configuration and availability before proceeding.",
                    "info"
                );
            } else if (localityFallbackUsed) {
                showMessage(
                    "backendMessage",
                    "No exact listing was found in " + locationQuery + ". Showing " + finalResults.length +
                    " available properties within " + localityFallbackRadius + " km of that locality.",
                    "info"
                );
            } else if (!finalResults.length && pinTerms.length) {
                showMessage("backendMessage", "No properties in PIN " + pinTerms[0] + " match the selected stay type and availability. Try All properties or another PIN.", "info");
            }
            scrollToSection("propertiesSection");
        }

        /* =========================================================
           PROPERTY DETAILS
           ========================================================= */

        function sharePropertyToGharDekhoWhatsApp(property) {
            const gharDekhoWhatsAppNumber = "917389598902";
            const imageUrl = String(property?.image_url || "").trim();
            const propertyUrl = window.location.origin + window.location.pathname + "?property=" + encodeURIComponent(property?.id || "");

            const lines = [
                "🏠 *GharDekho Property Share*",
                "",
                "*Property:* " + String(property?.title || "Rental Property"),
                "*Rent:* " + formatRent(property?.rent),
                "*Location:* " + String(property?.location || property?.address || "Not specified"),
                "*Configuration:* " + String(
                    property?.listing_type === "home" || !property?.listing_type
                        ? ((property?.bhk || "-") + " BHK")
                        : (property?.room_type || "Shared stay")
                ),
                "*Furnishing:* " + String(property?.furnishing || "Not specified"),
                "*Status:* " + (
                    property?.status === "occupied"
                        ? "Occupied"
                        : property?.status === "soon_available"
                            ? "Vacating Soon"
                            : "Available"
                ),
                "",
                "*View property:* " + propertyUrl
            ];

            if (imageUrl) {
                lines.push("*Property photo:* " + imageUrl);
            }

            lines.push("", "Please help me with this property.");

            const encodedMessage = encodeURIComponent(lines.join("\n"));
            const desktopWhatsAppUrl =
                "https://web.whatsapp.com/send?phone=" + gharDekhoWhatsAppNumber + "&text=" + encodedMessage;
            const mobileWhatsAppUrl =
                "whatsapp://send?phone=" + gharDekhoWhatsAppNumber + "&text=" + encodedMessage;

            // Open the exact one-to-one conversation. The user does NOT need
            // to save the GharDekho number in contacts.
            const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

            if (isMobileDevice) {
                let fallbackTimer = setTimeout(() => {
                    window.location.href =
                        "https://api.whatsapp.com/send?phone=" +
                        gharDekhoWhatsAppNumber +
                        "&text=" +
                        encodedMessage;
                }, 1200);

                window.location.href = mobileWhatsAppUrl;
                window.addEventListener("pagehide", () => clearTimeout(fallbackTimer), { once: true });
            } else {
                // WhatsApp Web's /send endpoint targets the exact phone number
                // instead of opening the WhatsApp home/search screen.
                window.location.href = desktopWhatsAppUrl;
            }
        }
        async function openPropertyDetails(propertyId) {
            const navigationOptions = arguments[1] || null;
            // Capture the exact originating screen before any role or visibility state changes.
            const detailsOrigin = window.__gdrPropertyDetailsNavigation && window.__gdrPropertyDetailsNavigation.open
                ? window.__gdrPropertyDetailsNavigation
                : captureGdrPropertyDetailsOrigin();

            /* Owner dashboard properties come from the owner inventory query.
               Reuse that trusted row first. This avoids a second direct
               properties-table read being blocked by owner-side RLS and makes
               the View Details button work reliably for owners. */
            propertyId = String(propertyId || "").trim();
            if (!propertyId) {
                showMessage("backendMessage", "Property ID is missing.", "error");
                return;
            }

            let property = allProperties.find(item => String(item.id) === propertyId);

            if (!property && Array.isArray(ownerPropertiesCache)) {
                property = ownerPropertiesCache.find(item => String(item.id) === propertyId) || null;
            }

            if (property && activeRole === "owner" && !property.owner_id && currentOwnerProfile?.id) {
                property = { ...property, owner_id: currentOwnerProfile.id };
            }

            if (!property) {
                /*
                 * Search, map and Nearby cards can be rendered from separate
                 * result sets. A row shown by those SECURITY DEFINER inventory
                 * RPCs may not be directly selectable from properties under
                 * renter RLS. Resolve public detail rows through the same
                 * public inventory RPC instead of bypassing its visibility rules.
                 * Owner-only/private rows are resolved from ownerPropertiesCache above.
                 */
                const { data: publicRows, error: publicRowsError } = await supabaseClient
                    .rpc("get_public_properties");

                if (publicRowsError) {
                    console.error("Public property details RPC failed:", publicRowsError);
                    showMessage("backendMessage", getSafeErrorMessage(publicRowsError, "Property details are temporarily unavailable. Please try again."), "error");
                    return;
                }

                property = (Array.isArray(publicRows) ? publicRows : [])
                    .find(item => String(item.id) === propertyId) || null;

                if (!property) {
                    showMessage("backendMessage", "This property is no longer publicly available. Please refresh the search results.", "error");
                    return;
                }

                property = {
                    ...property,
                    listing_type: property.listing_type || "home",
                    room_type: property.room_type || null,
                    gender_preference: property.gender_preference || null,
                    food_included: property.food_included ?? null,
                    total_beds: property.total_beds ?? null,
                    available_beds: property.available_beds ?? null
                };

                if (!allProperties.some(item => String(item.id) === propertyId)) {
                    allProperties = [property, ...allProperties];
                }
            }

            // Enrich map/Nearby result rows with renter-safe Property Studio fields.
            if (property && (!Array.isArray(property.photo_urls) || !Object.prototype.hasOwnProperty.call(property, "nearby_places"))) {
                const { data: studioRows, error: studioRowsError } = await supabaseClient.rpc("get_public_properties");
                if (!studioRowsError && Array.isArray(studioRows)) {
                    const enriched = studioRows.find(item => String(item.id) === propertyId);
                    if (enriched) property = { ...property, ...enriched };
                }
            }
            currentProperty = property;

            const details = document.getElementById("propertyDetails");
            const content = document.getElementById("propertyDetailsContent");

            if (!details || !content) return;

            let owner = null;

            // Owner contact is released directly for an authenticated renter,
            // but only when the listing, owner and vacancy are all GDR-verified.
            // The database RPC independently enforces the same restrictions.
            if (
                property.id &&
                currentUser &&
                activeRole === "renter" &&
                property.status !== "occupied" &&
                property.status !== "soon_available"
            ) {
                const { data, error } = await supabaseClient.rpc(
                    "get_available_owner_contact_for_property",
                    { p_property_id: property.id }
                );
                if (error) {
                    console.error("Direct owner contact lookup error:", error);
                } else {
                    owner = Array.isArray(data) ? (data[0] || null) : data;
                }
            }

            const photos = Array.isArray(property.photo_urls) && property.photo_urls.length
                ? property.photo_urls.filter(Boolean)
                : (property.image_url ? [property.image_url] : []);
            const image = photos[0] || property.image_url || getDefaultPropertyImage();
            const photoGalleryHtml = photos.length > 1
                ? '<div class="gdr-property-detail-thumbs">' + photos.slice(1, 8).map((url, index) =>
                    '<button type="button" data-gdr-gallery-src="' + escapeHtml(url) + '" aria-label="View property photo ' + (index + 2) + '"><img src="' + escapeHtml(url) + '" alt="Property photo ' + (index + 2) + '" loading="lazy"></button>'
                  ).join("") + '</div>'
                : "";

            const propertyLatitude = property.latitude === null || property.latitude === undefined || String(property.latitude).trim() === "" ? NaN : Number(property.latitude);
            const propertyLongitude = property.longitude === null || property.longitude === undefined || String(property.longitude).trim() === "" ? NaN : Number(property.longitude);
            const hasExactPropertyPoint = Number.isFinite(propertyLatitude) && Number.isFinite(propertyLongitude)
                && propertyLatitude >= 6 && propertyLatitude <= 38.5
                && propertyLongitude >= 68 && propertyLongitude <= 98.5;
            const mapDestination = hasExactPropertyPoint
                ? propertyLatitude + "," + propertyLongitude
                : String(property.address || property.location || "").trim();
            const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapDestination)}&travelmode=driving`;

            const statusHtml =
                property.status === "occupied"
                    ? '<button type="button" class="property-status-button occupied" disabled>● Occupied</button>'
                    : property.status === "soon_available"
                        ? '<button type="button" class="property-status-button soon" disabled>● Vacating Soon</button>'
                        : property.status === "pending"
                            ? '<button type="button" class="property-status-button pending" disabled>● Pending review</button>'
                            : '<button type="button" class="property-status-button available" disabled>✓ Available</button>';

            
            const ownerContactDigits = String(owner?.phone || "").replace(/\D/g, "");
            const ownerContactVisible =
                !!currentUser &&
                activeRole === "renter" &&
                !!owner?.phone;
            const ownerDialNumber = ownerContactDigits.length === 10
                ? "+91" + ownerContactDigits
                : ownerContactDigits.length === 12 && ownerContactDigits.startsWith("91")
                    ? "+" + ownerContactDigits
                    : "";
            const ownerWhatsAppNumber = ownerContactDigits.length === 10
                ? "91" + ownerContactDigits
                : ownerContactDigits.length === 12 && ownerContactDigits.startsWith("91")
                    ? ownerContactDigits
                    : "";
            const ownerPhoneHtml = ownerContactVisible && ownerDialNumber
                ? `<a href="tel:${escapeHtml(ownerDialNumber)}">${escapeHtml(owner.phone)}</a>`
                : currentUser && activeRole === "renter"
                    ? '<span class="small-text">Owner contact appears here after GDR verifies the owner and confirms the property is vacant.</span>'
                    : '<button type="button" class="text-button" id="loginToOwnerPhoneBtn">Sign in as Renter to contact owner</button>';

            const callOwnerHtml = ownerContactVisible && ownerDialNumber
                ? `<a class="call-button" href="tel:${escapeHtml(ownerDialNumber)}">📞 Call Owner</a>`
                : "";

            const whatsappOwnerHtml = ownerContactVisible && ownerWhatsAppNumber
                ? `<a class="call-button whatsapp-owner-button" target="_blank" rel="noopener noreferrer" href="https://wa.me/${escapeHtml(ownerWhatsAppNumber)}">💬 WhatsApp Owner</a>`
                : "";

            const isManagingOwnProperty = activeRole === "owner" &&
                !!currentUser &&
                !!property.owner_id &&
                !!currentOwnerProfile?.id &&
                String(property.owner_id) === String(currentOwnerProfile.id);
            const propertyVerification = String(property.verification_status || "").toLowerCase();
            const isPendingGdrReview = propertyVerification === "pending" || String(property.status || "").toLowerCase() === "pending";
            const detailBedCount = property.available_beds === null || property.available_beds === undefined || String(property.available_beds).trim() === ""
                ? null : Number(property.available_beds);
            const detailAvailabilityUnconfirmed = isPendingGdrReview &&
                (property.listing_type === "pg" || property.listing_type === "hostel") &&
                (detailBedCount === null || detailBedCount <= 0);
            const verificationLabel = propertyVerification === "verified"
                ? "✓ Verified by GDR"
                : propertyVerification === "rejected"
                    ? "Verification needs attention"
                    : propertyVerification === "pending"
                        ? "Pending GDR verification"
                        : "Verification status unavailable";
            const listingStatus = property.status === "occupied"
                ? "Occupied"
                : property.status === "soon_available"
                    ? "Vacating soon"
                    : property.status === "pending"
                        ? "Pending review"
                        : property.status === "verified"
                            ? "Available"
                            : "Status unavailable";
            const ownerManagementHtml = isManagingOwnProperty
                ? `<section class="gdr-owner-property-management" aria-label="Owner property management">
                    <div class="gdr-owner-management-heading">
                        <div><span>OWNER WORKSPACE</span><h3>Property management</h3><p>Review this listing’s live status and make changes to its saved details.</p></div>
                        <span class="gdr-owner-management-reference">Ref · ${escapeHtml(String(property.id).slice(0, 8).toUpperCase())}</span>
                    </div>
                    <div class="gdr-owner-management-status-grid">
                        <div><span>LISTING / AVAILABILITY</span><strong class="gdr-owner-management-status">${escapeHtml(listingStatus)}</strong></div>
                        <div><span>GDR VERIFICATION</span><strong class="gdr-owner-management-verification ${propertyVerification === "verified" ? "is-verified" : propertyVerification === "rejected" ? "is-rejected" : "is-pending"}">${escapeHtml(verificationLabel)}</strong></div>
                        <div><span>LISTED ON</span><strong>${escapeHtml(ownerInventoryDate(property.created_at))}</strong></div>
                    </div>
                    <p class="gdr-owner-management-note">Availability follows the saved listing and active tenancy records. Verification is managed separately by GDR.</p>
                    <div class="gdr-owner-management-actions">
                        <button type="button" id="gdrOwnerDetailEditProperty">✎ Edit Property</button>
                        <button type="button" id="gdrOwnerDetailDeleteProperty" class="is-danger">Delete Property</button>
                    </div>
                </section>`
                : "";

            content.innerHTML = `
                <div class="property-detail-card">
                    <div class="gdr-property-detail-gallery">
                      <img class="property-detail-image" id="gdrPropertyDetailMainImage" src="${escapeHtml(image)}" alt="${escapeHtml(property.title || "Rental property")}" loading="lazy" onerror="this.src='${getDefaultPropertyImage()}'">
                      ${photoGalleryHtml}
                    </div>

                    <div class="property-detail-body">
                        <button type="button" id="backToPropertiesBtn" class="secondary-button">← Back to Properties</button>
                        ${isPendingGdrReview ? '<div class="pending-badge" role="note" style="display:block;margin:12px 0;padding:12px;white-space:normal">⚠ Not verified by GDR. This is a visible lead only. Do not pay an advance until GDR verification is complete.</div>' : ''}
                        ${detailAvailabilityUnconfirmed ? '<div class="pending-badge" role="note" style="display:block;margin:12px 0;padding:12px;white-space:normal">Availability is not confirmed yet. Please wait for the owner and GDR to confirm available beds.</div>' : ''}

                        <h2>${escapeHtml(property.title || "Rental Property")}</h2>
                        <div class="detail-rent">${formatRent(property.rent)}</div>

                        <div class="detail-meta">
                            <div class="detail-meta-item">
                                <span class="detail-meta-label">Location</span>
                                <span class="detail-meta-value">${escapeHtml(formatPropertyLocation(property.location || property.address || "Not specified"))}</span>
                            </div>
                            <div class="detail-meta-item">
                                <span class="detail-meta-label">Full address</span>
                                <span class="detail-meta-value">${escapeHtml(property.address || property.location || "Address not provided")}</span>
                            </div>
                            <div class="detail-meta-item">
                                <span class="detail-meta-label">Stay type</span>
                                <span class="detail-meta-value">${property.property_type === "apartment" ? "Apartment / Flat" : property.property_type === "independent_house" ? "Independent House" : property.property_type === "villa" ? "Villa" : property.property_type === "other" ? "Other" : property.listing_type === "pg" ? "🛏️ PG" : property.listing_type === "hostel" ? "🏫 Hostel" : "🏠 Home"}</span>
                            </div>
                            <div class="detail-meta-item">
                                <span class="detail-meta-label">Configuration</span>
                                <span class="detail-meta-value">${property.listing_type === "home" || !property.listing_type ? escapeHtml(property.configuration || (property.bhk ? property.bhk + " BHK" : "-")) : escapeHtml(property.room_type || "Shared stay")}</span>
                            </div>
                            <div class="detail-meta-item">
                                <span class="detail-meta-label">Furnishing</span>
                                <span class="detail-meta-value">${escapeHtml(property.furnishing || "Not specified")}</span>
                            </div>
                            ${property.listing_type !== "home" ? `
                            <div class="detail-meta-item">
                                <span class="detail-meta-label">Gender</span>
                                <span class="detail-meta-value">${escapeHtml(property.gender_preference || "Any")}</span>
                            </div>
                            <div class="detail-meta-item">
                                <span class="detail-meta-label">Beds</span>
                                <span class="detail-meta-value">${escapeHtml(property.available_beds ?? "-")} available / ${escapeHtml(property.total_beds ?? "-")} total</span>
                            </div>
                            <div class="detail-meta-item">
                                <span class="detail-meta-label">Meals</span>
                                <span class="detail-meta-value">${property.food_included === true ? "Included" : property.food_included === false ? "Not included" : "Not specified"}</span>
                            </div>` : ""}
                            <div class="detail-meta-item">
                                <span class="detail-meta-label">Security deposit</span>
                                <span class="detail-meta-value">${property.security_deposit !== null && property.security_deposit !== undefined ? "₹" + Number(property.security_deposit).toLocaleString("en-IN") : "Not specified"}</span>
                            </div>
                            <div class="detail-meta-item">
                                <span class="detail-meta-label">Status</span>
                                <span class="detail-meta-value">${statusHtml}</span>
                            </div>
                        </div>

                        ${ownerManagementHtml}

                        ${isManagingOwnProperty ? "" : `<p>👤 Owner: <strong>${escapeHtml(owner?.name || "Verified owner")}</strong>
                            ${owner?.verification_status === "verified"
                                ? '<span class="owner-badge">✓ Verified Owner</span>'
                                : ''}
                        </p>

                        <p>📞 Phone: ${ownerPhoneHtml}</p>`}

                        <div class="detail-actions">
                            ${callOwnerHtml}
                            ${whatsappOwnerHtml}
                            <a class="map-button" target="_blank" rel="noopener noreferrer" href="${escapeHtml(mapsUrl)}">🗺️ Open in Google Maps</a>
                            <button type="button" id="detailsWhatsAppBtn" class="whatsapp-share-button">💬 Share on WhatsApp</button>
                            <button type="button" id="detailsSaveBtn">♡ Save Property</button>
                        </div>

                        <h3>About this property</h3>
                        <p>${escapeHtml(property.description || "No description provided.")}</p>

                        ${Array.isArray(property.nearby_places) && property.nearby_places.length ? (
                          '<section class="gdr-property-nearby-public" aria-label="Nearby public places"><h3>Nearby places</h3><div class="gdr-property-nearby-grid">' +
                          property.nearby_places.slice(0,30).map(place =>
                            '<div class="gdr-property-nearby-item"><span><strong>' + escapeHtml(place.name || "Nearby place") + '</strong><small>' + escapeHtml(place.category || "Public place") + '</small></span><b>' +
                            (Number(place.distance_m) < 1000 ? Math.round(Number(place.distance_m)) + " m" : (Number(place.distance_m)/1000).toFixed(1) + " km") +
                            '</b></div>'
                          ).join("") + '</div></section>'
                        ) : ""}

                        ${currentUser && activeRole === "renter" ? `
                        <div class="renter-owner-details-card">
                            <div class="renter-owner-details-head">
                                <div>
                                    <span class="dashboard-section-kicker">OWNER DETAILS</span>
                                    <h3>Property Owner</h3>
                                </div>
                                ${owner?.verification_status === "verified" ? '<span class="owner-badge">✓ Verified Owner</span>' : '<span class="pending-badge">Owner not verified</span>'}
                            </div>
                            <div class="renter-owner-details-grid">
                                <div><span>Name</span><strong>${escapeHtml(owner?.name || "Not available")}</strong></div>
                                <div><span>Phone</span><strong>${ownerPhoneHtml}</strong></div>
                                <div><span>Availability</span><strong>${ownerContactVisible ? "Vacant" : escapeHtml(property.status || "Unavailable")}</strong></div>
                                <div><span>Property verification</span><strong>${property.verification_status === "verified" ? "✓ Verified Property" : "Pending verification"}</strong></div>
                            </div>
                        </div>
                        <div class="renter-payment-warning">
                            <strong>⚠️ IMPORTANT: DO NOT PAY WITHOUT VERIFYING THE OWNER AND PROPERTY. GHAR DEKHO ONLY CONNECTS BOTH PARTIES; WE DO NOT HOLD PAYMENTS OR ACCEPT RESPONSIBILITY FOR PAYMENTS MADE BETWEEN THEM.</strong>
                        </div>
                        ` : ""}
                    </div>
                </div>`;

            // Enter a dedicated details route only after the requested row is loaded.
            if (activeRole === "owner" && currentUser) {
                ownerExploreMode = true;
                setRoleSpecificUI("owner");
            } else if (activeRole === "renter" && currentUser) {
                document.body.classList.add("gd-renter-explore-mode");
            }
            openGdrPropertyDetailsNavigation(propertyId, detailsOrigin, Boolean(navigationOptions && navigationOptions.fromHistory));
            [
                "loggedOutLanding","homeSection","propertiesSection","dashboardSection",
                "renterDashboard","ownerDashboard","adminDashboard","renterFindHomeSection",
                "ownerNearbyMapSection","ownerNearbyHomesSection","ownerMapSection",
                "visitSection","loginSection","passwordResetSection","gdAuthGateway",
                "gdMobileBottomNav","gdrxCompare","gdrxCompareStudio"
            ].forEach(id => {
                const section = document.getElementById(id);
                if (section) {
                    section.style.setProperty("display", "none", "important");
                    section.setAttribute("aria-hidden", "true");
                }
            });
            details.hidden = false;
            details.style.setProperty("display", "block", "important");
            content.querySelectorAll("[data-gdr-gallery-src]").forEach(button => {
                button.addEventListener("click", () => {
                    const mainImage = document.getElementById("gdrPropertyDetailMainImage");
                    if (mainImage) mainImage.src = button.getAttribute("data-gdr-gallery-src");
                });
            });
            details.setAttribute("aria-hidden", "false");
            const backButton = document.getElementById("backToPropertiesBtn");
            if (backButton) {
                backButton.onclick = () => {
                    const navigation = window.__gdrPropertyDetailsNavigation;
                    if (navigation && navigation.open && navigation.historyPushed) {
                        window.history.back();
                        return;
                    }
                    restoreGdrPropertyDetailsOrigin();
                };
            }

            const whatsappShareButton = document.getElementById("detailsWhatsAppBtn");
            if (whatsappShareButton) {
                whatsappShareButton.addEventListener("click", () => sharePropertyToGharDekhoWhatsApp(property));
            }

            const saveButton = document.getElementById("detailsSaveBtn");
            if (saveButton) {
                saveButton.addEventListener("click", () => saveProperty(property.id));
            }

            if (isManagingOwnProperty) {
                document.getElementById("gdrOwnerDetailEditProperty")?.addEventListener("click", () => openPropertyEditor(property.id));
                document.getElementById("gdrOwnerDetailDeleteProperty")?.addEventListener("click", async () => {
                    await deleteOwnerProperty(property.id);
                    const stillListed = ownerPropertiesCache.some(item => String(item.id) === String(property.id));
                    if (!stillListed) {
                        details.style.display = "none";
                        details.setAttribute("aria-hidden", "true");
                        window.__gdrPropertyDetailsNavigation = null;
                        try {
                            if (history.state && history.state.gdrPropertyDetails) {
                                const nextState = Object.assign({},history.state);
                                delete nextState.gdrPropertyDetails;
                                history.replaceState(nextState,document.title,window.location.href);
                            }
                        } catch (_) {}
                        ownerExploreMode = false;
                        setRoleSpecificUI("owner");
                        await renderActiveDashboard();
                    }
                });
            }

            const loginPhoneButton = document.getElementById("loginToOwnerPhoneBtn");
            if (loginPhoneButton) {
                loginPhoneButton.addEventListener("click", openLoginSection);
            }

            await refreshSaveButtons(property.id);
            scrollToSection("propertyDetails");
        }

        /* Direct owner contact replaces the former visit-request workflow. */

        /* =========================================================
           FAVORITES
           ========================================================= */

async function saveProperty(propertyId) {
    if (!currentUser) {
        showMessage("backendMessage", "Please login to save properties.", "error");
        openLoginSection();
        return;
    }
    if ((activeRole !== "renter" && activeRole !== "owner") || !accountHasRole(activeRole)) {
        showMessage("backendMessage", "Please choose Renter or Owner mode first.", "error");
        return;
    }
    if (!propertyId) {
        showMessage("backendMessage", "Property could not be identified.", "error");
        return;
    }

    const buttons = document.querySelectorAll(`[data-id="${CSS.escape(String(propertyId))}"].favorite-property-btn, #detailsSaveBtn`);
    buttons.forEach(btn => { btn.disabled = true; btn.textContent = "Saving..."; });

    try {
        // Use a security-definer RPC for the actual toggle. This avoids
        // browser-side RLS/403 failures while the database function still
        // verifies the authenticated user and property eligibility.
        const { data: toggleData, error: toggleError } = await supabaseClient
            .rpc("toggle_saved_property", { p_property_id: propertyId });

        if (toggleError) {
            console.error("Favorite toggle error:", toggleError);
            showMessage("backendMessage", getSafeErrorMessage(toggleError, "Unable to update saved homes right now."), "error");
            return;
        }

        // Normalize every possible Supabase RPC response shape.
        // PostgreSQL may return { saved: false }, [{ saved: false }],
        // or a primitive/string value depending on the deployed function version.
        const rawSaved = Array.isArray(toggleData)
            ? toggleData[0]?.saved
            : (toggleData && typeof toggleData === "object" ? toggleData.saved : toggleData);

        const isSavedNow = rawSaved === true ||
            rawSaved === 1 ||
            String(rawSaved).toLowerCase() === "true";

        showMessage(
            "backendMessage",
            isSavedNow ? "Home saved successfully." : "Removed from saved homes.",
            "success"
        );

        // Immediately remove the card from Saved Properties after a
        // confirmed unsave, then refresh the server-backed list.
        if (!isSavedNow) {
            document.querySelectorAll(
                `.saved-property-card[data-saved-property-id="${CSS.escape(String(propertyId))}"]`
            ).forEach(card => card.remove());
        }

        await refreshSaveButtons(propertyId);
        await loadSavedProperties();

        // Keep the renter dashboard Saved Properties panel synchronized
        // immediately after every save/unsave operation.
        if (activeRole === "renter") {
            const savedSection = document.getElementById("renterSavedPropertiesSection");
            const savedCount = document.getElementById("renterSavedSectionCount");
            const savedRows = await supabaseClient.rpc("get_my_saved_properties");
            if (!savedRows.error) {
                const total = Array.isArray(savedRows.data) ? savedRows.data.length : 0;
                if (savedCount) savedCount.textContent = total + " saved";
                const actionCount = document.getElementById("renterSavedActionCount");
                if (actionCount) actionCount.textContent = total ? total + " saved homes" : "No saved homes yet";
            }
            if (savedSection && savedSection.dataset.gdAutoReveal === "1") {
                savedSection.hidden = false;
            }
        }
    } finally {
        buttons.forEach(btn => { btn.disabled = false; });
    }
}

async function refreshSaveButtons(propertyId) {
    if (!currentUser || (activeRole !== "renter" && activeRole !== "owner")) return;
    // Read saved state through the same user-scoped RPC used by the
    // dashboard. This keeps the browser out of the RLS-sensitive table query.
    const { data: rows, error } = await supabaseClient.rpc("get_my_saved_properties");
    if (error) {
        console.error("Saved state error:", error);
        return;
    }
    const saved = (Array.isArray(rows) ? rows : []).some(
        row => String(row.property_id) === String(propertyId)
    );
    document.querySelectorAll(`.favorite-property-btn[data-id="${CSS.escape(String(propertyId))}"]`).forEach(btn => {
        btn.textContent = saved ? "♥ Saved" : "♡ Save";
        btn.setAttribute("aria-pressed", saved ? "true" : "false");
    });
    const detailButton = document.getElementById("detailsSaveBtn");
    if (detailButton && currentProperty?.id === propertyId) {
        detailButton.textContent = saved ? "♥ Saved" : "♡ Save Property";
        detailButton.setAttribute("aria-pressed", saved ? "true" : "false");
    }
}

        /* =========================================================
           OWNER - LOCATION VERIFICATION
           ========================================================= */

        async function verifyPropertyLocation() {
            const addressInput = document.getElementById("propertyLocation");
            const message = document.getElementById("verificationMessage");
            const button = document.getElementById("verifyLocationBtn");
            const address = addressInput?.value.trim() || "";

            if (!address) {
                showMessage("verificationMessage","Enter the property address first.","error");
                return false;
            }

            button.disabled = true;
            button.textContent = "Verifying location...";
            verifiedPropertyLocation = null;
            message.textContent = "";

            try {
                // Prefer the exact coordinates selected from the property-address
                // suggestions. This prevents a generic address query from jumping
                // to a similarly named place in another city/state.
                const selectedLat = Number(addressInput.dataset.gdSelectedLat);
                const selectedLng = Number(addressInput.dataset.gdSelectedLng);
                const selectedAddress = String(addressInput.dataset.gdSelectedDisplayName || "").trim();

                if (Number.isFinite(selectedLat) && Number.isFinite(selectedLng)) {
                    verifiedPropertyLocation = {
                        address: address,
                        latitude: selectedLat,
                        longitude: selectedLng
                    };

                    showMessage(
                        "verificationMessage",
                        "✓ Exact location selected. Property can now be submitted.",
                        "success"
                    );
                    button.textContent = "✓ Location Verified";
                    return true;
                }

                // No suggestion was selected. Try one exact geocoding request,
                // but reject a result that is clearly unrelated to the typed text.
                const pin = String(document.getElementById("propertyPincode")?.value || "").trim();
                const geocodeQuery = [address, /^\d{6}$/.test(pin) ? pin : "", "India"].filter(Boolean).join(", ");
                const url = "https://photon.komoot.io/api/?limit=7&lang=en&q=" + encodeURIComponent(geocodeQuery);
                const response = await fetch(url,{headers:{Accept:"application/json"}});
                if (!response.ok) throw new Error("Location service failed (" + response.status + ").");

                const data = await response.json();
                const features = Array.isArray(data.features) ? data.features : [];
                const typed = address.toLowerCase();

                const ranked = features
                    .filter(f => f && f.geometry && Array.isArray(f.geometry.coordinates))
                    .map(f => {
                        const p=f.properties||{};
                        const text=[p.name,p.street,p.locality,p.district,p.city,p.state,p.country].filter(Boolean).join(", ").toLowerCase();
                        let score=0;
                        typed.split(/[,\s]+/).filter(x=>x.length>2).forEach(token=>{if(text.includes(token))score+=1;});
                        if(String(p.countrycode||"").toLowerCase()==="in")score+=2;
                        return {f,score};
                    })
                    .sort((a,b)=>b.score-a.score);

                const best=ranked[0]?.f;
                if(!best || ranked[0].score < 2) {
                    throw new Error("Please select the exact property location from the suggestions.");
                }

                const [longitude,latitude]=best.geometry.coordinates.map(Number);
                if(!Number.isFinite(latitude)||!Number.isFinite(longitude)) throw new Error("Invalid coordinates.");

                const p=best.properties||{};
                const verifiedAddress=[p.name,p.street,p.locality,p.district,p.city,p.state,p.country]
                    .filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(", ");

                verifiedPropertyLocation={
                    address:verifiedAddress || address,
                    latitude,
                    longitude
                };

                // Keep exactly what the owner typed in the address field.
                // Geocoding is only used to obtain coordinates; it must never
                // replace or rewrite the owner's original address.
                showMessage("verificationMessage","✓ Location confirmed. Your entered address has been kept unchanged.","success");
                button.textContent="✓ Location Verified";
                return true;
            } catch(error) {
                console.error("Location verification error:",error);
                showMessage("verificationMessage","❌ " + (error.message || "Unable to verify this property location.") ,"error");
                return false;
            } finally {
                button.disabled=false;
                if(!verifiedPropertyLocation) button.textContent="📍 Verify Property Location";
            }
        }

        async function useOwnerCurrentLocation() {
            const button = document.getElementById("useOwnerCurrentLocationBtn");
            const addressInput = document.getElementById("propertyLocation");
            const pinInput = document.getElementById("propertyPincode");
            const message = document.getElementById("verificationMessage");
            if (!navigator.geolocation) {
                showMessage("verificationMessage","This browser does not support device location. Enter the address manually and use Verify Property Location.","error");
                return;
            }
            if (button) { button.disabled = true; button.textContent = "Getting location…"; }
            if (message) message.textContent = "Allow location access. Make sure you are standing at the property.";
            try {
                const position = await new Promise((resolve,reject) => {
                    window.GDRGeolocation.getCurrentPosition(resolve,reject,{
                        enableHighAccuracy:true, timeout:20000, maximumAge:60000
                    });
                });
                const latitude = Number(position.coords.latitude);
                const longitude = Number(position.coords.longitude);
                if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error("Your device returned invalid coordinates.");
                let displayAddress = "";
                let postalCode = "";
                try {
                    const reverseUrl = "https://photon.komoot.io/reverse?lon=" +
                        encodeURIComponent(longitude) + "&lat=" + encodeURIComponent(latitude) + "&lang=en";
                    const response = await fetch(reverseUrl,{headers:{Accept:"application/json"}});
                    if (response.ok) {
                        const payload = await response.json();
                        const feature = Array.isArray(payload.features) ? payload.features[0] : null;
                        const p = feature?.properties || {};
                        displayAddress = [p.name,p.street,p.locality,p.district,p.city,p.state,p.country]
                            .filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(", ");
                        postalCode = String(p.postcode || "").replace(/\D/g,"").slice(0,6);
                    }
                } catch (reverseError) {
                    console.warn("Reverse geocoding unavailable; keeping coordinates only.",reverseError);
                }
                if (!displayAddress) displayAddress = "Current location (" + latitude.toFixed(6) + ", " + longitude.toFixed(6) + ")";
                if (addressInput) {
                    addressInput.value = displayAddress;
                    addressInput.dataset.gdSelectedLat = String(latitude);
                    addressInput.dataset.gdSelectedLng = String(longitude);
                    addressInput.dataset.gdSelectedDisplayName = displayAddress;
                    addressInput.dataset.gdLocationSelected = "1";
                    addressInput.dispatchEvent(new Event("input",{bubbles:true}));
                    addressInput.dispatchEvent(new Event("change",{bubbles:true}));
                }
                if (postalCode && pinInput && /^\d{6}$/.test(postalCode)) {
                    pinInput.value = postalCode;
                    pinInput.dataset.gdrVerifiedPin = postalCode;
                }
                verifiedPropertyLocation = {address:displayAddress,latitude,longitude};
                if (message) message.textContent = "✓ Exact device location captured. Check the address and PIN code before submitting.";
                const verifyButton = document.getElementById("verifyLocationBtn");
                if (verifyButton) verifyButton.textContent = "✓ Location Captured";
            } catch (error) {
                const reason = window.GDRGeolocation.getErrorMessage(error, "Unable to get your current location. Enter the address manually or try again.");
                if (message) message.textContent = "❌ " + reason;
            } finally {
                if (button) { button.disabled = false; button.textContent = "📍 Use Current Location"; }
            }
        }

        // Expose the same verified handler for mobile/modal event delegation.
        window.verifyPropertyLocation = verifyPropertyLocation;
        window.useOwnerCurrentLocation = useOwnerCurrentLocation;

        /* =========================================================
           OWNER - PROPERTY IMAGE GALLERY UPLOAD
           ========================================================= */

        function resetPropertyImagePicker() {
            selectedPropertyImageFile = null;
            const input = document.getElementById("propertyImageFile");
            const preview = document.getElementById("propertyImagePreview");
            const previewImg = document.getElementById("propertyImagePreviewImg");
            const fileName = document.getElementById("propertyImageFileName");
            const removeBtn = document.getElementById("removePropertyImageBtn");
            if (input) input.value = "";
            if (previewImg) previewImg.removeAttribute("src");
            if (fileName) fileName.textContent = "";
            if (preview) preview.hidden = true;
            if (removeBtn) removeBtn.hidden = true;
        }

        function handlePropertyImageSelection(event) {
            const file = event.target?.files?.[0] || null;
            if (!file) return;
            const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
            if (!allowedTypes.has(file.type)) {
                showMessage("backendMessage", "Please choose a JPG, PNG or WebP image.", "error");
                resetPropertyImagePicker();
                return;
            }
            if (file.size > 5 * 1024 * 1024) {
                showMessage("backendMessage", "Property image must be 5 MB or smaller.", "error");
                resetPropertyImagePicker();
                return;
            }
            selectedPropertyImageFile = file;
            const preview = document.getElementById("propertyImagePreview");
            const previewImg = document.getElementById("propertyImagePreviewImg");
            const fileName = document.getElementById("propertyImageFileName");
            const removeBtn = document.getElementById("removePropertyImageBtn");
            if (fileName) fileName.textContent = file.name;
            if (removeBtn) removeBtn.hidden = false;
            const reader = new FileReader();
            reader.onload = () => {
                if (previewImg) {
                    previewImg.onload = () => { previewImg.hidden = false; };
                    previewImg.onerror = () => { previewImg.hidden = true; };
                    previewImg.src = String(reader.result || "");
                }
                if (preview) preview.hidden = false;
            };
            reader.readAsDataURL(file);
            const urlInput = document.getElementById("propertyImage");
            if (urlInput) urlInput.value = "";
        }

        async function uploadPropertyImage(file) {
            if (!file || !currentUser?.id) throw new Error("Please login first.");
            const extensionMap = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
            const extension = extensionMap[file.type];
            if (!extension) throw new Error("Unsupported image type");
            if (file.size > 5 * 1024 * 1024) throw new Error("Image is larger than 5 MB");
            const uniqueId = (window.crypto && typeof window.crypto.randomUUID === "function")
                ? window.crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            const path = `${currentUser.id}/${uniqueId}.${extension}`;
            const { data, error } = await supabaseClient.storage.from("property-images").upload(path, file, {
                cacheControl: "3600", contentType: file.type, upsert: false
            });
            if (error) throw error;
            const { data: publicUrlData } = supabaseClient.storage.from("property-images").getPublicUrl(data.path);
            const publicUrl = publicUrlData?.publicUrl || "";
            if (!publicUrl) throw new Error("Unable to create image URL");
            return publicUrl;
        }

        /* =========================================================
           OWNER - ADD PROPERTY
           ========================================================= */

        (function(){
            if (document.getElementById("gdr-owner-required-field-validation")) return;
            const style = document.createElement("style");
            style.id = "gdr-owner-required-field-validation";
            style.textContent = "#addPropertyForm .gd-field-invalid{border:2px solid #c62828!important;outline:3px solid rgba(198,40,40,.14)!important;background-color:#fff6f6!important;box-shadow:0 0 0 2px rgba(198,40,40,.08)!important}";
            document.head.appendChild(style);
        })();

        function focusInvalidPropertyField(field, message) {
            const form = document.getElementById("addPropertyForm");
            if (!form || !field) return;
            form.querySelectorAll(".gd-field-invalid").forEach(el => el.classList.remove("gd-field-invalid"));
            field.classList.add("gd-field-invalid");
            field.setAttribute("aria-invalid", "true");
            const clearInvalid = () => {
                if (field.value && String(field.value).trim()) {
                    field.classList.remove("gd-field-invalid");
                    field.removeAttribute("aria-invalid");
                }
            };
            field.addEventListener("input", clearInvalid, { once: true });
            field.addEventListener("change", clearInvalid, { once: true });
            showMessage("backendMessage", message, "error");
            field.focus({ preventScroll: true });
            requestAnimationFrame(() => field.scrollIntoView({ behavior: "smooth", block: "center" }));
        }

        async function verifyOwnerPropertyPincode(pin, input) {
            const status = document.getElementById("propertyPincodeStatus");
            if (!/^\\d{6}$/.test(pin)) {
                if (status) status.textContent = "Enter a valid 6-digit Indian PIN code.";
                focusInvalidPropertyField(input, "Please enter a valid 6-digit PIN code.");
                return null;
            }
            if (status) status.textContent = "Verifying PIN code with India Post…";
            input.classList.remove("gd-field-invalid");
            input.removeAttribute("aria-invalid");
            try {
                const response = await fetch("https://api.postalpincode.in/pincode/" + encodeURIComponent(pin), { headers: { Accept: "application/json" } });
                if (!response.ok) throw new Error("PIN lookup is unavailable");
                const payload = await response.json();
                const record = Array.isArray(payload) ? payload[0] : null;
                const offices = record && record.Status === "Success" && Array.isArray(record.PostOffice) ? record.PostOffice : [];
                if (!offices.length) throw new Error("This PIN code was not found by India Post. Check the number.");
                const office = offices.find(item => item && item.Name) || offices[0];
                const base = [office.Name, office.District, office.State].filter(Boolean).filter((value,index,array) => array.indexOf(value) === index).join(", ");
                input.dataset.gdrVerifiedPin = pin;
                input.dataset.gdrAppliedBase = base;
                if (status) status.textContent = "✓ PIN verified: " + base;
                return { base, office };
            } catch (error) {
                if (status) status.textContent = error.message || "PIN verification failed. Please try again.";
                focusInvalidPropertyField(input, error.message || "Could not verify the PIN code. Please try again.");
                return null;
            }
        }

        async function addProperty(event) {
            event.preventDefault();
            if (isSubmittingProperty) return;
            isSubmittingProperty = true;

            try {
            if (!currentUser) {
                showMessage(
                    "backendMessage",
                    "Please login first.",
                    "error"
                );

                return;
            }

            if (!accountHasRole("owner")) {
                showMessage(
                    "backendMessage",
                    "Only owner accounts can add properties.",
                    "error"
                );

                return;
            }

            const listingType =
                document.getElementById("propertyListingType")?.value || "home";

            // Custom validation puts the user directly on the missing field.
            const requiredFields = [
                ["propertyTitle", "Please enter the property name."],
                ["propertyPincode", "Please enter a valid 6-digit PIN code."],
                ["propertyLocation", "Please enter the property address / street / landmark."],
                ["propertyRent", "Please enter the monthly rent."]
            ];
            if (listingType === "home") {
                requiredFields.push(["propertyBhk", "Please enter the BHK for this home."]);
            } else {
                requiredFields.push(
                    ["propertyRoomType", "Please select a room type for the PG/Hostel."],
                    ["propertyGender", "Please select a gender preference for the PG/Hostel."],
                    ["propertyTotalBeds", "Please enter the total number of beds."],
                    ["propertyAvailableBeds", "Please enter the available number of beds."]
                );
            }
            for (const [fieldId, errorMessage] of requiredFields) {
                const field = document.getElementById(fieldId);
                if (!field || !String(field.value || "").trim()) {
                    if (field) focusInvalidPropertyField(field, errorMessage);
                    else showMessage("backendMessage", errorMessage, "error");
                    return;
                }
            }

            const pinInput = document.getElementById("propertyPincode");
            const pinValue = String(pinInput?.value || "").trim();
            if (pinInput?.dataset.gdrVerifiedPin !== pinValue) {
                const pinResult = await verifyOwnerPropertyPincode(pinValue, pinInput);
                if (!pinResult) return;
            }

            const title =
                document.getElementById("propertyTitle")
                    .value.trim();

            const roomType = document.getElementById("propertyRoomType")?.value || null;
            const genderPreference = document.getElementById("propertyGender")?.value || null;
            const foodIncludedValue = document.getElementById("propertyFoodIncluded")?.value || "";
            const totalBedsRaw = document.getElementById("propertyTotalBeds")?.value || "";
            const availableBedsRaw = document.getElementById("propertyAvailableBeds")?.value || "";

            const propertyAddressInput = document.getElementById("propertyLocation");
            const typedPropertyAddress = propertyAddressInput?.value.trim() || "";
            const propertyPinInput = document.getElementById("propertyPincode");
            const propertyPin = String(propertyPinInput?.value || "").trim();
            const pinLocationBase = String(propertyPinInput?.dataset.gdrAppliedBase || "").trim();
            const locationParts = [typedPropertyAddress, pinLocationBase, /^\d{6}$/.test(propertyPin) ? "PIN " + propertyPin : "", "India"];
            const location = locationParts.filter(Boolean).filter((value,index,array) =>
                array.findIndex(other => other.toLowerCase() === value.toLowerCase()) === index
            ).join(", ");

            const bhk =
                document.getElementById("propertyBhk")
                    .value;

            const rent =
                document.getElementById("propertyRent")
                    .value;

            const furnishing =
                document.getElementById("propertyFurnishing")
                    .value;

            const description =
                document.getElementById("propertyDescription")
                    .value.trim();

            let imageUrl =
                document.getElementById("propertyImage")
                    .value.trim();

            if (title.length > APP_LIMITS.maxTitleLength ||
                location.length > APP_LIMITS.maxLocationLength ||
                description.length > APP_LIMITS.maxDescriptionLength) {
                showMessage(
                    "backendMessage",
                    "Please keep title, address and description within the allowed length.",
                    "error"
                );
                return;
            }

            const bhkNumber = bhk ? Number(bhk) : null;
            const rentNumber = Number(rent);
            const totalBeds = totalBedsRaw === "" ? null : Number(totalBedsRaw);
            const availableBeds = availableBedsRaw === "" ? null : Number(availableBedsRaw);

            if (!title || !location || !Number.isFinite(rentNumber) ||
                rentNumber <= 0 || rentNumber > APP_LIMITS.maxRent) {
                const missingField =
                    !title ? document.getElementById("propertyTitle") :
                    !location ? document.getElementById("propertyLocation") :
                    document.getElementById("propertyRent");

                const message = !title
                    ? "Please enter the property name."
                    : !location
                    ? "Please enter the property address."
                    : "Please enter a valid monthly rent.";

                showMessage("backendMessage", message, "error");

                /* On mobile, take the user directly to the field that
                   prevented submission instead of leaving the error hidden
                   underneath the sticky action bar. */
                if (missingField) {
                    missingField.focus({preventScroll:true});
                    const form = document.getElementById("addPropertyForm");
                    if (form && typeof missingField.offsetTop === "number") {
                        form.scrollTo({
                            top: Math.max(0, missingField.offsetTop - 24),
                            behavior: "smooth"
                        });
                    } else {
                        missingField.scrollIntoView({behavior:"smooth", block:"center"});
                    }
                }
                return;
            }

            if (listingType === "home" && (!Number.isInteger(bhkNumber) || bhkNumber < 1 || bhkNumber > APP_LIMITS.maxBhk)) {
                showMessage("backendMessage", "BHK is required for a home listing (1–20).", "error");
                return;
            }

            if (listingType !== "home") {
                if (!roomType || !genderPreference || !Number.isInteger(totalBeds) || totalBeds < 1 ||
                    !Number.isInteger(availableBeds) || availableBeds < 0 || availableBeds > totalBeds) {
                    showMessage("backendMessage", "For PG/Hostel, add room type, gender preference and valid bed counts.", "error");
                    return;
                }
            }

            if (imageUrl && !/^https:\/\/[A-Za-z0-9.-]+(?:\/[^\s]*)?$/i.test(imageUrl)) {
                showMessage(
                    "backendMessage",
                    "Property image URL must be a valid HTTPS URL.",
                    "error"
                );
                return;
            }

            const submitButton = document.getElementById("addPropertyBtn");
            if (submitButton) {
                submitButton.disabled = true;
                submitButton.textContent = "Submitting...";
            }

            const verificationBadge = document.getElementById("ownerVerificationBadge");
            const verificationText = document.getElementById("ownerVerificationText");
            const verificationTitle = document.getElementById("ownerVerificationTitle");

            // Location suggestions are optional. Owners may type any address
            // freely and submit without selecting a suggestion or pressing
            // "Verify Location". If an exact suggestion was selected earlier,
            // keep its coordinates for maps/distance features.
            if (!verifiedPropertyLocation) {
                const addressInput = document.getElementById("propertyLocation");
                const selectedLat = Number(addressInput?.dataset.gdSelectedLat);
                const selectedLng = Number(addressInput?.dataset.gdSelectedLng);
                const selectedAddress = String(addressInput?.dataset.gdSelectedDisplayName || "").trim();
                if (Number.isFinite(selectedLat) && Number.isFinite(selectedLng) &&
                    addressInput?.dataset.gdLocationSelected === "1") {
                    verifiedPropertyLocation = {
                        address: location || selectedAddress,
                        latitude: selectedLat,
                        longitude: selectedLng
                    };
                } else {
                    // Manual addresses remain allowed, but the UI explicitly
                    // tells the owner when map coordinates were not resolved.
                    verifiedPropertyLocation = {
                        address: location,
                        latitude: null,
                        longitude: null
                    };
                }
            }

            // The secure owner_add_property RPC verifies auth.uid() and the
            // owner record server-side. Do not block submission on a client-side
            // owners-table read (which may be restricted by RLS).
            const ownerReady = true;

            if (selectedPropertyImageFile) {
                try {
                    showMessage("backendMessage", "Uploading property image… please wait.", "info");

                    /* Mobile networks/storage requests can occasionally hang
                       without returning an error. Never leave the owner stuck
                       on "Submitting…" forever. */
                    const uploadPromise = uploadPropertyImage(selectedPropertyImageFile);
                    const timeoutPromise = new Promise((_, reject) =>
                        setTimeout(() => reject(new Error(
                            "Image upload is taking too long. Please try again with a smaller photo or remove the photo and submit."
                        )), 25000)
                    );

                    imageUrl = await Promise.race([uploadPromise, timeoutPromise]);
                } catch (uploadError) {
                    console.error("Property image upload error:", uploadError);
                    showMessage(
                        "backendMessage",
                        getSafeErrorMessage(uploadError, "Unable to upload the property image. Please try again."),
                        "error"
                    );
                    return;
                }
            }

            showMessage("backendMessage", "Saving property details…", "info");

            const addPropertyPromise = supabaseClient.rpc("owner_add_property", {
                p_listing_type: listingType,
                p_room_type: roomType,
                p_gender_preference: genderPreference,
                p_food_included: listingType === "home"
                    ? null
                    : (foodIncludedValue === "yes" ? true : foodIncludedValue === "no" ? false : null),
                p_total_beds: listingType === "home" ? null : totalBeds,
                p_available_beds: listingType === "home" ? null : availableBeds,
                p_name: title,
                p_title: title,
                p_location: location,
                p_area: location,
                p_address: verifiedPropertyLocation.address,
                p_latitude: verifiedPropertyLocation.latitude,
                p_longitude: verifiedPropertyLocation.longitude,
                p_bhk: listingType === "home" ? bhkNumber : null,
                p_rent: rentNumber,
                p_furnishing: furnishing || null,
                p_description: description || null,
                p_image_url: imageUrl || null
            });
            const addTimeout = new Promise((_, reject) =>
                setTimeout(() => reject(new Error("Saving property is taking too long. Please try again.")), 20000)
            );
            const { data: savedProperty, error } = await Promise.race([addPropertyPromise, addTimeout]);

            if (error || !savedProperty) {
                console.error("Add property error:", error);
                showMessage(
                    "backendMessage",
                    getSafeErrorMessage(
                        error,
                        "Property could not be submitted. Please check the details you entered (property name, address, rent, and required property/PG details) and try again."
                    ),
                    "error"
                );
                return;
            }

            showMessage(
                "backendMessage",
                "✓ Property saved successfully. It is now in My Properties with Pending verification status.",
                "success"
            );

            document.getElementById("addPropertyForm")?.reset();
            resetPropertyImagePicker();
            verifiedPropertyLocation = null;
            const addressInputAfterSave = document.getElementById("propertyLocation");
            if (addressInputAfterSave) {
                delete addressInputAfterSave.dataset.gdSelectedLat;
                delete addressInputAfterSave.dataset.gdSelectedLng;
                delete addressInputAfterSave.dataset.gdSelectedDisplayName;
                delete addressInputAfterSave.dataset.gdLocationSelected;
            }
            const suggestionsAfterSave = document.getElementById("gdPropertyLocationSuggestions");
            if (suggestionsAfterSave) suggestionsAfterSave.hidden = true;

            const verificationMessageAfterSave = document.getElementById("verificationMessage");
            if (verificationMessageAfterSave) verificationMessageAfterSave.textContent = "";
            const verifyButtonAfterSave = document.getElementById("verifyLocationBtn");
            if (verifyButtonAfterSave) verifyButtonAfterSave.textContent = "📍 Verify Property Location";

            // The database insert has already succeeded. A dashboard refresh
            // failure must never tell the owner that their saved property failed.
            const refreshResults = await Promise.allSettled([
                loadProperties(),
                loadOwnerProperties()
            ]);
            if (refreshResults[1].status === "rejected") {
                console.error("Property saved, but My Properties refresh failed:", refreshResults[1].reason);
                showMessage("backendMessage", "Property saved successfully. My Properties could not refresh automatically—reopen the dashboard or refresh once.", "success");
            }

            // Close the mobile modal only after the database insert succeeded.
            window.__gdCloseOwnerPropertyModal?.();
            } catch (error) {
                console.error("Add property failed:", error);
                showMessage(
                    "backendMessage",
                    getSafeErrorMessage(error, "Property could not be submitted. Please check the details you entered and try again."),
                    "error"
                );
            } finally {
                isSubmittingProperty = false;
                const submitButton = document.getElementById("addPropertyBtn");
                if (submitButton) {
                    submitButton.disabled = false;
                    submitButton.textContent = "Submit Property";
                }
            }
        }

        // The sticky mobile submit control calls this public entry point directly.
        window.addProperty = addProperty;

        /* =========================================================
           OWNER - MY PROPERTIES
           ========================================================= */
        document.addEventListener("change",function(e){
            if(e.target && e.target.id==="editPropertyListingType") syncEditStayDetails();
        });


        function closeLoginPage(){
    document.body.classList.remove("gd-auth-page");
    window.__gdAuthRequested=false;
    const e=document.getElementById("loginSection");if(e)e.style.display="none";
    const gateway=document.getElementById("gdAuthGateway"),form=document.getElementById("gdAuthFormShell");
    if(gateway)gateway.style.display="block";
    if(form)form.style.display="none";
    try{history.replaceState({},"",window.location.pathname+window.location.search);}catch(err){}
    const l=document.getElementById("loggedOutLanding");
    const h=document.getElementById("homeSection");
    const p=document.getElementById("propertiesSection");
    if(!currentUser){
        if(l){l.style.display="block";l.scrollIntoView({behavior:"smooth",block:"start"});}
        if(h)h.style.display="none";
        if(p)p.style.display="none";
    }else{
        if(l)l.style.display="none";
        if(h){h.style.display="block";h.scrollIntoView({behavior:"smooth",block:"start"});}
        if(p)p.style.display="block";
    }
}

function openPropertyEditor(id){
    if(isAdminAccount()) return openAdminPropertyEditor(id);
    if(!currentUser||activeRole!=="owner"||!accountHasRole("owner")) return showMessage("backendMessage","Only the property owner can edit properties.","error");
    const p=ownerPropertiesCache.find(x=>String(x.id)===String(id)) || allProperties.find(x=>String(x.id)===String(id));
    if(!p) return showMessage("backendMessage","Property details could not be loaded.","error");
    const set=(n,v)=>{const e=document.getElementById(n);if(e)e.value=v??"";};
    set("editPropertyId",id);
    set("editPropertyListingType",p.listing_type||"home");
    set("editPropertyTitle",p.title||p.name||"");
    set("editPropertyRent",p.rent||"");
    set("editPropertyLocation",p.location||p.address||"");
    set("editPropertyPincode",p.pincode||"");
    set("editPropertyLatitude",p.latitude??"");
    set("editPropertyLongitude",p.longitude??"");
    set("editPropertyBhk",p.bhk||"");
    set("editPropertyFurnishing",p.furnishing||"");
    set("editPropertyRoomType",p.room_type||"");
    set("editPropertyGender",p.gender_preference||"");
    set("editPropertyTotalBeds",p.total_beds??"");
    set("editPropertyAvailableBeds",p.available_beds??"");
    set("editPropertyFood",p.food_included===true?"yes":p.food_included===false?"no":"");
    set("editPropertyDescription",p.description||"");
    set("editPropertyImageUrl",p.image_url||"");
    const file=document.getElementById("editPropertyImageFile");if(file)file.value="";
    const name=document.getElementById("editPropertyImageName");if(name)name.textContent=p.image_url?"Current photo saved. Choose a new photo to replace it.":"Choose a new JPG, PNG or WebP photo (max 5 MB).";
    document.getElementById("propertyEditorMessage").textContent="";
    document.getElementById("propertyEditor").classList.add("active");
    const type=document.getElementById("editPropertyListingType");if(type){type.dispatchEvent(new Event("change"));syncEditStayDetails();}
    const savedLocation=String(p.location||p.address||"").trim();
    const savedPin=String(p.pincode||"").trim();
    const savedLat=p.latitude==null?"":String(p.latitude);
    const savedLng=p.longitude==null?"":String(p.longitude);
    window.__gdrOwnerPropertyLocationEdit={
        addressInputId:"editPropertyLocation",
        pincodeInputId:"editPropertyPincode",
        latitudeInputId:"editPropertyLatitude",
        longitudeInputId:"editPropertyLongitude",
        confirmed:false,
        original:{location:savedLocation,address:String(p.address||savedLocation).trim(),pincode:savedPin,latitude:savedLat,longitude:savedLng}
    };
    const locationStatus=document.getElementById("editPropertyLocationStatus");
    if(locationStatus)locationStatus.textContent="Saved point: "+(savedLat&&savedLng?(Number(savedLat).toFixed(6)+", "+Number(savedLng).toFixed(6)):"No exact map point saved")+". Your typed address is kept exactly as entered.";
    const editMapButton=document.getElementById("editPropertySelectMapBtn");
    if(editMapButton&&!editMapButton.dataset.gdrLocationBound){
        editMapButton.dataset.gdrLocationBound="1";
        editMapButton.addEventListener("click",()=>{
            const status=document.getElementById("editPropertyLocationStatus");
            if(!window.__gdrOwnerPropertyLocationEdit)return;
            if(!window.GDRMapExperience||typeof window.GDRMapExperience.openOwnerMapPicker!=="function"){
                if(status)status.textContent="The map is still loading. Please try again.";
                return;
            }
            window.GDRMapExperience.openOwnerMapPicker().catch(error=>{
                console.error("Owner property edit map failed:",error);
                if(status)status.textContent="The map could not be opened. Enter latitude and longitude manually or retry.";
            });
        });
    }
    ["editPropertyLatitude","editPropertyLongitude"].forEach(id=>{
        const field=document.getElementById(id);
        if(field&&!field.dataset.gdrLocationBound){
            field.dataset.gdrLocationBound="1";
            field.addEventListener("input",()=>{
                const context=window.__gdrOwnerPropertyLocationEdit;
                if(!context)return;
                const lat=Number(document.getElementById("editPropertyLatitude")?.value);
                const lng=Number(document.getElementById("editPropertyLongitude")?.value);
                const valid=Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=6&&lat<=38.5&&lng>=68&&lng<=98.5;
                context.confirmed=valid;
                const status=document.getElementById("editPropertyLocationStatus");
                if(status)status.textContent=valid?"Manual exact point entered: "+lat.toFixed(6)+", "+lng.toFixed(6)+". Save Changes to store this location.":"Enter valid latitude and longitude within India, or select the exact point on the map.";
            });
        }
    });
    window.__gdrApplyOwnerPropertyLocation=function(point){
        const context=window.__gdrOwnerPropertyLocationEdit;
        if(!context||!point)return false;
        const lat=Number(point.lat),lng=Number(point.lng);
        if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat<6||lat>38.5||lng<68||lng>98.5)return false;
        const addressField=document.getElementById(context.addressInputId);
        const pinField=document.getElementById(context.pincodeInputId);
        const latField=document.getElementById(context.latitudeInputId);
        const lngField=document.getElementById(context.longitudeInputId);
        if(!addressField||!latField||!lngField)return false;
        if(point.address)addressField.value=String(point.address).trim().slice(0,300);
        if(pinField&&point.pincode)pinField.value=String(point.pincode).replace(/\D/g,"").slice(0,6);
        latField.value=String(lat);lngField.value=String(lng);
        context.confirmed=true;
        const status=document.getElementById("editPropertyLocationStatus");
        if(status)status.textContent="Exact map point selected: "+lat.toFixed(6)+", "+lng.toFixed(6)+". Your manually entered address has been preserved. Save Changes to store it.";
        return true;
    };
}
function syncEditStayDetails(){
    const type=document.getElementById("editPropertyListingType")?.value || "home";
    const box=document.getElementById("editStayDetailsFields");
    const isStay=type==="pg"||type==="hostel";
    if(box){
        box.hidden=!isStay;
        box.classList.toggle("is-visible",isStay);
        box.setAttribute("aria-hidden",String(!isStay));
    }
}
function closePropertyEditor(){
    document.getElementById("propertyEditor")?.classList.remove("active");
    window.__gdrOwnerPropertyLocationEdit=null;
    if(window.GDRMapExperience&&typeof window.GDRMapExperience.closeOwnerMapPicker==="function")window.GDRMapExperience.closeOwnerMapPicker();
}
async function deleteOwnerProperty(id){if(isAdminAccount())return deleteAdminProperty(id);if(!currentUser||activeRole!=="owner"||!accountHasRole("owner"))return showMessage("backendMessage","Only the property owner can delete properties.","error");if(!confirm("Delete this property permanently? This action cannot be undone."))return;const {data,error:pe}=await getMyOwnerProfileShared();const owner=Array.isArray(data)?(data[0]||null):data;if(pe||!owner)return showMessage("backendMessage","Unable to verify property ownership.","error");const {error}=await supabaseClient.from("properties").delete().eq("id",id).eq("owner_id",owner.id);if(error)return showMessage("backendMessage",getSafeErrorMessage(error,"Unable to delete this property."),"error");showMessage("backendMessage","Property deleted successfully.","success");await Promise.allSettled([loadProperties(),loadOwnerProperties()]);}
async function savePropertyEdit(e){
    e.preventDefault();
    if(isAdminAccount()){
        const id=document.getElementById("editPropertyId").value,title=document.getElementById("editPropertyTitle").value.trim(),location=document.getElementById("editPropertyLocation").value.trim(),rent=Number(document.getElementById("editPropertyRent").value),bhk=document.getElementById("editPropertyBhk").value,furnishing=document.getElementById("editPropertyFurnishing").value,description=document.getElementById("editPropertyDescription").value.trim();
        let imageUrl=document.getElementById("editPropertyImageUrl").value.trim(),imageFile=document.getElementById("editPropertyImageFile")?.files?.[0]||null,msg=document.getElementById("propertyEditorMessage"),btn=document.getElementById("savePropertyEditBtn");
        if(!id||!title||!location||!Number.isFinite(rent)||rent<1){msg.textContent="Enter a valid name, location and rent.";return}
        btn.disabled=true;msg.textContent="Saving admin changes...";
        try{
            if(imageUrl && !/^https:\/\/[A-Za-z0-9.-]+(?:\/[^\s]*)?$/i.test(imageUrl))throw new Error("Image URL must start with https://");
            if(imageFile){msg.textContent="Uploading new property photo...";imageUrl=await uploadPropertyImage(imageFile);}
            const {data:r,error:updateError}=await supabaseClient.rpc("admin_update_property",{p_property_id:id,p_title:title,p_rent:rent,p_location:location,p_bhk:bhk?Number(bhk):null,p_furnishing:furnishing||null,p_description:description||null,p_image_url:imageUrl||null});
            if(updateError)throw updateError;
            if(!r?.success)throw new Error(r?.message||"Admin update was not confirmed by the database.");
            msg.textContent="Property updated successfully.";
            await Promise.allSettled([loadAdminDashboard(),loadProperties()]);
            setTimeout(closePropertyEditor,500);
        }catch(err){console.error("Admin property update failed:",err);msg.textContent=`Save failed: ${err?.message||"Database update blocked"}`;}finally{btn.disabled=false}
        return;
    }

    if(!currentUser||activeRole!=="owner"||!accountHasRole("owner"))return;
    const id=document.getElementById("editPropertyId").value,listingType=document.getElementById("editPropertyListingType").value||"home",title=document.getElementById("editPropertyTitle").value.trim(),location=document.getElementById("editPropertyLocation").value.trim(),rent=Number(document.getElementById("editPropertyRent").value),bhk=document.getElementById("editPropertyBhk").value,furnishing=document.getElementById("editPropertyFurnishing").value,roomType=document.getElementById("editPropertyRoomType").value,gender=document.getElementById("editPropertyGender").value,totalBeds=document.getElementById("editPropertyTotalBeds").value,availableBeds=document.getElementById("editPropertyAvailableBeds").value,foodValue=document.getElementById("editPropertyFood").value,description=document.getElementById("editPropertyDescription").value.trim(),imageUrlInput=document.getElementById("editPropertyImageUrl").value.trim(),imageFile=document.getElementById("editPropertyImageFile")?.files?.[0]||null,msg=document.getElementById("propertyEditorMessage"),btn=document.getElementById("savePropertyEditBtn");
    const locationContext=window.__gdrOwnerPropertyLocationEdit||null;
    const pincode=String(document.getElementById("editPropertyPincode")?.value||"").replace(/\D/g,"").slice(0,6);
    const latitudeText=String(document.getElementById("editPropertyLatitude")?.value||"").trim();
    const longitudeText=String(document.getElementById("editPropertyLongitude")?.value||"").trim();
    const latitude=latitudeText===""?null:Number(latitudeText);
    const longitude=longitudeText===""?null:Number(longitudeText);
    const validExactPoint=latitude!==null&&longitude!==null&&Number.isFinite(latitude)&&Number.isFinite(longitude)&&latitude>=6&&latitude<=38.5&&longitude>=68&&longitude<=98.5;
    const originalLocation=locationContext?.original||{};
    const locationChanged=!!locationContext&&(
        location!==originalLocation.location||
        pincode!==originalLocation.pincode||
        latitudeText!==originalLocation.latitude||
        longitudeText!==originalLocation.longitude
    );
    if(!id||!title||!location||!Number.isFinite(rent)||rent<1){msg.textContent="Enter a valid name, location and rent.";return}
    if(pincode!==""&&!/^\d{6}$/.test(pincode)){msg.textContent="Enter a valid six-digit PIN code.";return}
    if(locationChanged&&(!validExactPoint||!locationContext?.confirmed)){
        msg.textContent="You changed the property location. Select the exact point on the map or enter valid latitude and longitude before saving.";
        document.getElementById("editPropertyLocationStatus")?.scrollIntoView({behavior:"smooth",block:"center"});
        return;
    }
    if(listingType==="home"&&!bhk){msg.textContent="BHK is required for a home/flat.";return}
    if(listingType!=="home"&&availableBeds!==""&&totalBeds!==""&&Number(availableBeds)>Number(totalBeds)){msg.textContent="Available beds cannot exceed total beds.";return}
    btn.disabled=true;msg.textContent="Saving all property details, including the exact location...";
    try{
        let imageUrl=imageUrlInput;
        if(imageUrl && !/^https:\/\/[A-Za-z0-9.-]+(?:\/[^\s]*)?$/i.test(imageUrl))throw new Error("Image URL must start with https://");
        if(imageFile){msg.textContent="Uploading new property photo...";imageUrl=await uploadPropertyImage(imageFile);}
        const {data:updateResult,error}=await supabaseClient.rpc("owner_update_property",{
            p_property_id:id,
            p_listing_type:listingType,
            p_room_type:listingType!=="home"?(roomType||null):null,
            p_gender_preference:listingType!=="home"?(gender||null):null,
            p_food_included:listingType!=="home"&&foodValue!==""?foodValue==="yes":null,
            p_total_beds:listingType!=="home"&&totalBeds?Number(totalBeds):null,
            p_available_beds:listingType!=="home"&&availableBeds!==""?Number(availableBeds):null,
            p_title:title,
            p_location:location,
            p_rent:rent,
            p_bhk:listingType==="home"&&bhk?Number(bhk):null,
            p_furnishing:furnishing||null,
            p_description:description||null,
            p_image_url:imageUrl||null,
            p_address:location!==originalLocation.location?location:(originalLocation.address||location),
            p_pincode:pincode,
            p_latitude:validExactPoint?latitude:null,
            p_longitude:validExactPoint?longitude:null
        });
        if(error)throw error;
        if(!updateResult?.success)throw new Error(updateResult?.message||"Property update was not confirmed by the database.");
        msg.textContent=updateResult?.requires_reverification
            ? "Changes saved. This property's address or listing type changed, so it is pending admin re-verification and hidden from public search until approved."
            : "All property details updated successfully.";
        await Promise.allSettled([loadProperties(),loadOwnerProperties()]);
        setTimeout(closePropertyEditor,500);
    }catch(err){msg.textContent=getSafeErrorMessage(err,"Unable to update this property.")}finally{btn.disabled=false}
}

async function loadOwnerVerificationStatus() {
    if (!currentUser || !accountHasRole("owner")) return;

    const badge = document.getElementById("ownerVerificationBadge");
    const text = document.getElementById("ownerVerificationText");
    const title = document.getElementById("ownerVerificationTitle");

    try {
        let owner = null;
        const { data, error } = await getMyOwnerProfileShared();

        if (!error) {
            owner = Array.isArray(data) ? (data[0] || null) : data;
        } else {
            console.warn("Owner profile RPC unavailable; trying the owner row directly:", error);
        }

        // The direct, authenticated owner-row read is a safe fallback if the
        // RPC is temporarily unavailable or returns no row.
        if (!owner) {
            const { data: fallbackOwner, error: fallbackError } = await supabaseClient
                .from("owners")
                .select("id,name,phone,verification_status")
                .eq("user_id", currentUser.id)
                .maybeSingle();

            if (fallbackError) throw fallbackError;
            owner = fallbackOwner || null;
        }

        currentOwnerProfile = owner || null;

        // Name/phone can come from the owner row; email and any missing
        // fields fall back to the authenticated user's saved public profile.
        updateOwnerProfileUI(owner || currentProfile || {});

        if (!owner) {
            if (badge) {
                badge.textContent = "Pending verification";
                badge.className = "pending-badge";
            }
            if (text) text.textContent = "Your owner profile is awaiting verification by GharDekho administration.";
            if (title) title.textContent = "Owner verification";
            return;
        }

        const status = String(owner.verification_status || "pending").toLowerCase();

        if (badge) {
            if (status === "verified") {
                badge.textContent = "✓ Verified Owner";
                badge.className = "owner-badge";
            } else if (status === "rejected") {
                badge.textContent = "✕ Verification rejected";
                badge.className = "pending-badge";
            } else {
                badge.textContent = "Pending verification";
                badge.className = "pending-badge";
            }
        }

        if (title) {
            title.textContent = owner.name ? owner.name + " • Owner verification" : "Owner verification";
        }

        if (text) {
            text.textContent =
                status === "verified"
                    ? "Your owner account has been verified by GharDekho administration. ✓"
                    : status === "rejected"
                        ? "Your owner verification was rejected by GharDekho administration. Please contact the administrator before relisting."
                        : "Your owner profile is awaiting verification by GharDekho administration.";
        }
    } catch (error) {
        console.error("Owner verification status error:", error);
        // Keep the saved name, email and phone visible even when the
        // verification-status request itself fails.
        updateOwnerProfileUI(currentOwnerProfile || currentProfile || {});
        if (badge) {
            badge.textContent = "Unable to check";
            badge.className = "pending-badge";
        }
        if (text) text.textContent = "We could not load your verification status. Your saved profile details are still available above.";
    }
}

const OWNER_INVENTORY_PAGE_SIZE = 250;
const OWNER_INVENTORY_MAX_ROWS = 10000;

async function readOwnerInventoryPages(queryFactory, label) {
    const rows = [];
    for (let offset = 0; offset < OWNER_INVENTORY_MAX_ROWS; offset += OWNER_INVENTORY_PAGE_SIZE) {
        const { data, error } = await queryFactory()
            .range(offset, offset + OWNER_INVENTORY_PAGE_SIZE - 1);
        if (error) throw error;
        const page = Array.isArray(data) ? data : [];
        rows.push(...page);
        if (page.length < OWNER_INVENTORY_PAGE_SIZE) return rows;
    }
    throw new Error(label + " exceeds the supported 10,000-property inventory window.");
}

async function fetchOwnerInventoryRows(ownerId) {
    let directError = null;
    try {
        const directRows = await readOwnerInventoryPages(
            () => supabaseClient
                .from("properties")
                .select("id,title,name,location,address,rent,status,verification_status,created_at,listing_type,room_type,gender_preference,food_included,total_beds,available_beds,bhk,furnishing,description,image_url,latitude,longitude,owner_id,property_type,configuration,security_deposit,pincode,photo_urls,nearby_places,deleted_at")
                .eq("owner_id", ownerId)
                .is("deleted_at", null)
                .order("created_at", { ascending: false })
                .order("id", { ascending: false }),
            "Owner properties"
        );
        if (directRows.length) return directRows;
    } catch (error) {
        directError = error;
        console.warn("Direct owner inventory query failed; trying the secure owner inventory RPC:", error);
    }

    // The RPC is scoped by auth.uid() inside PostgreSQL and also excludes archived rows.
    // It is used when the direct RLS-protected query is unavailable or returns no rows.
    try {
        return await readOwnerInventoryPages(
            () => supabaseClient.rpc("get_my_owner_properties"),
            "Owner properties"
        );
    } catch (rpcError) {
        console.error("Owner inventory RPC fallback failed:", rpcError);
        if (directError) {
            throw new Error(
                "Your properties could not be loaded. The owner query and secure inventory fallback both failed. " +
                (rpcError.message || directError.message || "Please retry.")
            );
        }
        throw rpcError;
    }
}

function ownerInventoryDate(value) {
    if (!value) return "Date unavailable";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? "Date unavailable"
        : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function renderOwnerInventorySummary(properties) {
    const rows = Array.isArray(properties) ? properties : [];
    const total = rows.length;
    const occupied = rows.filter(property => property.status === "occupied" || property.status === "soon_available").length;
    const vacant = rows.filter(property => !["occupied", "soon_available", "rejected"].includes(String(property.status || "").toLowerCase())).length;
    const pending = rows.filter(property => String(property.verification_status || "").toLowerCase() === "pending").length;
    const verified = rows.filter(property => String(property.verification_status || "").toLowerCase() === "verified").length;
    const metric = (label, value, key, detail) =>
        '<div class="gdr-owner-inventory-metric">' +
        '<span>' + label + '</span><strong data-inventory-count="' + key + '">' + value + '</strong><small>' + detail + '</small></div>';
    const addLabel = total ? "＋ Add New Property" : "＋ List Your First Property";
    const header = '<div class="gdr-owner-inventory-heading"><div><span>YOUR PORTFOLIO</span><h4>My Properties</h4><p>Manage and track all your listed properties.</p></div><button type="button" data-gdr-owner-add-property>' + addLabel + '</button></div>';
    return '<section id="gdrOwnerInventorySummary" class="gdr-owner-inventory-summary" aria-label="Property portfolio summary">' +
        header +
        metric("Total listings", total, "total", "Your properties") +
        metric("Vacant", vacant, "available", "No active tenancy") +
        metric("Occupied", occupied, "occupied", "Active / moving out") +
        metric("Pending verification", pending, "pending", "Awaiting GDR review") +
        metric("Verified by GDR", verified, "verified", "Approved listings") +
        '</section>';
}

function bindOwnerInventoryRetry(container) {
    const retry = container && container.querySelector("[data-gdr-owner-inventory-retry]");
    if (retry) retry.addEventListener("click", () => loadOwnerProperties());
}

function bindOwnerInventoryAddProperty(container) {
    if (!container) return;
    container.querySelectorAll("[data-gdr-owner-add-property]").forEach(button => {
        if (button.dataset.gdrBound === "1") return;
        button.dataset.gdrBound = "1";
        button.addEventListener("click", () => {
            const launcher = document.getElementById("gdrListPropertyStart") || document.getElementById("ownerAddPropertyBtn");
            if (launcher) launcher.click();
            else if (window.GDRPropertyStudio && typeof window.GDRPropertyStudio.open === "function") {
                window.GDRPropertyStudio.open();
            }
        });
    });
}

async function loadOwnerProperties() {
    if (!currentUser || !accountHasRole("owner")) return;

    const container = document.getElementById("ownerPropertiesContainer");
    if (!container) return;

    const verificationBadge = document.getElementById("ownerVerificationBadge");
    const verificationText = document.getElementById("ownerVerificationText");
    const verificationTitle = document.getElementById("ownerVerificationTitle");

    container.setAttribute("aria-busy", "true");
    container.innerHTML =
        '<div class="gdr-owner-inventory-loading" role="status" aria-live="polite">' +
        '<span class="gdr-owner-inventory-skeleton"></span>' +
        '<span class="gdr-owner-inventory-skeleton"></span>' +
        '<span class="gdr-owner-inventory-skeleton"></span>' +
        '<p>Loading your property portfolio…</p></div>';

    try {
        const { data: ownerProfile, error: ownerLookupError } = await getMyOwnerProfileShared();
        let ownerRecord = Array.isArray(ownerProfile) ? (ownerProfile[0] || null) : ownerProfile;

        if (ownerLookupError || !ownerRecord) {
            console.warn("Owner profile RPC unavailable; trying the authenticated owner's profile row:", ownerLookupError);
            const { data: fallbackOwner, error: fallbackError } = await supabaseClient
                .from("owners")
                .select("id,name,phone,verification_status")
                .eq("user_id", currentUser.id)
                .maybeSingle();
            if (fallbackError) throw fallbackError;
            ownerRecord = fallbackOwner || null;
        }

        if (!ownerRecord || !ownerRecord.id) {
            throw new Error("We could not find an owner profile linked to this login. Please sign out and sign in again using your Owner account.");
        }

        currentOwnerProfile = ownerRecord;
        updateOwnerProfileUI(ownerRecord);

        const verificationStatus = String(ownerRecord.verification_status || "pending").toLowerCase();
        if (verificationBadge) {
            verificationBadge.textContent = verificationStatus === "verified"
                ? "✓ Verified Owner"
                : verificationStatus === "rejected"
                    ? "✕ Verification rejected"
                    : "Pending verification";
            verificationBadge.className = verificationStatus === "verified" ? "owner-badge" : "pending-badge";
        }
        if (verificationTitle) {
            verificationTitle.textContent = ownerRecord.name
                ? ownerRecord.name + " • Owner verification"
                : "Owner verification";
        }
        if (verificationText) {
            verificationText.textContent = verificationStatus === "verified"
                ? "Your owner account has been verified by GharDekho administration. ✓"
                : verificationStatus === "rejected"
                    ? "Your owner verification was rejected by GharDekho administration."
                    : "Your owner profile is awaiting verification by GharDekho administration.";
        }

        const data = await fetchOwnerInventoryRows(ownerRecord.id);
        ownerPropertiesCache = Array.isArray(data) ? data : [];

        const total = ownerPropertiesCache.length;
        const occupied = ownerPropertiesCache.filter(property => property.status === "occupied" || property.status === "soon_available").length;
        const vacant = ownerPropertiesCache.filter(property => !["occupied", "soon_available", "rejected"].includes(String(property.status || "").toLowerCase())).length;
        const countValues = {
            ownerPropertyCount: total,
            ownerAvailableCount: vacant,
            ownerOccupiedCount: occupied
        };
        Object.entries(countValues).forEach(([id, value]) => {
            const element = document.getElementById(id);
            if (element) element.textContent = String(value);
        });

        const summary = renderOwnerInventorySummary(ownerPropertiesCache);
        if (!ownerPropertiesCache.length) {
            const dashboard = document.getElementById("ownerDashboard");
            if (dashboard) dashboard.dataset.gdrOwnerPropertyFilter = "all";
            container.innerHTML = summary +
                '<div class="gdr-owner-inventory-state gdr-owner-inventory-empty" role="status">' +
                '<div class="gdr-owner-inventory-empty-icon" aria-hidden="true">⌂</div>' +
                '<span class="gdr-owner-inventory-eyebrow">YOUR PROPERTY PORTFOLIO</span>' +
                '<h3>You haven’t listed a property yet.</h3>' +
                '<p>Start with your first listing. Once it is saved, you can track its availability and GDR verification here.</p>' +
                '</div>';
            bindOwnerInventoryAddProperty(container);
            container.removeAttribute("aria-busy");
            const occupancyContainer = document.getElementById("ownerOccupancyContainer");
            if (occupancyContainer) {
                occupancyContainer.innerHTML =
                    '<div class="gd-renter-empty"><div class="gd-renter-empty-icon">⌂</div><strong>No current renters</strong><p>There are no property listings linked to this Owner account yet.</p></div>';
            }
            return;
        }

        container.innerHTML = summary + '<div id="ownerPropertiesCards" class="gdr-owner-property-card-track" aria-label="Your listed properties">' + ownerPropertiesCache.map(function (property) {
            const propertyId = escapeHtml(property.id);
            const title = property.title || property.name || "Rental Property";
            const address = property.address || property.location || "Location not specified";
            // Use the exterior as the inventory-card thumbnail when available.
            // Interior and all remaining photos stay available in Manage Property.
            const propertyPhotos = Array.isArray(property.photo_urls)
                ? property.photo_urls.filter(url => typeof url === "string" && url.trim())
                : [];
            const exteriorPhoto = propertyPhotos.find(url => /\/exterior\//i.test(url));
            const image = exteriorPhoto || property.image_url ||
                propertyPhotos[0] || getDefaultPropertyImage();
            const typeValue = String(property.property_type || property.listing_type || "home").replace(/_/g, " ");
            const typeLabel = typeValue.charAt(0).toUpperCase() + typeValue.slice(1);
            const configLabel = property.configuration ||
                (property.listing_type === "home" || !property.listing_type
                    ? (property.bhk ? property.bhk + " BHK" : "Configuration not specified")
                    : (property.room_type || "Shared stay"));
            const availabilityStatus = String(property.status || "").toLowerCase();
            const initialStatusLabel = availabilityStatus === "occupied"
                ? "Occupied"
                : availabilityStatus === "soon_available"
                    ? "Vacating Soon"
                    : "Checking availability";
            const initialStatusClass = availabilityStatus === "occupied"
                ? "occupied"
                : availabilityStatus === "soon_available"
                    ? "soon"
                    : "syncing";
            const verification = String(property.verification_status || "").toLowerCase();
            const verificationMarkup = verification === "verified"
                ? '<span class="owner-property-verification verified" title="This property has been verified by GDR">✓ Verified by GDR</span>'
                : verification === "rejected"
                    ? '<span class="owner-property-verification rejected" title="This property needs verification attention">! Verification needs attention</span>'
                    : verification === "pending"
                        ? '<span class="owner-property-verification pending" title="This property is awaiting GDR verification">◷ Pending GDR verification</span>'
                        : '<span class="owner-property-verification unknown">Verification status unavailable</span>';
            const deposit = property.security_deposit == null
                ? ""
                : '<span class="owner-property-detail-chip">Deposit · ₹' + Number(property.security_deposit).toLocaleString("en-IN") + '</span>';
            const listedDate = ownerInventoryDate(property.created_at);

            return '<article class="owner-property-premium-card" data-property-id="' + propertyId + '">' +
                '<div class="owner-property-photo">' +
                    '<img src="' + escapeHtml(image) + '" alt="' + escapeHtml(title) + '" loading="lazy" onerror="this.src=&#39;' + escapeHtml(getDefaultPropertyImage()) + '&#39;">' +
                    '<span class="owner-property-photo-badge ' + initialStatusClass + '">' + initialStatusLabel + '</span>' +
                '</div>' +
                '<div class="owner-property-premium-body">' +
                    '<div class="owner-property-topline">' +
                        '<span class="owner-property-type">' + escapeHtml(typeLabel) + '</span>' +
                        '<span class="owner-property-listing-date">Listed ' + escapeHtml(listedDate) + '</span>' +
                    '</div>' +
                    '<h4>' + escapeHtml(title) + '</h4>' +
                    '<p class="owner-property-location">📍 ' + escapeHtml(address) + '</p>' +
                    '<div class="owner-property-tags">' +
                        '<span>⌂ ' + escapeHtml(configLabel) + '</span>' +
                        '<span>🛋️ ' + escapeHtml(property.furnishing || "Furnishing not specified") + '</span>' +
                        deposit +
                    '</div>' +
                    '<div class="owner-property-verification-row">' + verificationMarkup + '</div>' +
                    '<div class="owner-property-bottom">' +
                        '<strong>' + formatRent(property.rent) + '</strong>' +
                        '<span class="owner-property-status-text">' + initialStatusLabel + '</span>' +
                    '</div>' +
                    '<div class="owner-property-actions premium-property-actions">' +
                        '<button type="button" class="owner-view-property-btn premium-view-btn" data-id="' + propertyId + '">◉ Manage Property</button>' +
                        '<button type="button" class="owner-edit-property-btn premium-edit-btn" data-id="' + propertyId + '">✎ Edit Property</button>' +
                        '<button type="button" class="owner-delete-property-btn premium-delete-btn" data-id="' + propertyId + '">⌫ Delete</button>' +
                    '</div>' +
                    '<div class="owner-occupancy-inline premium-occupancy" id="owner-occupancy-' + propertyId + '"><span class="small-text">Checking live occupancy…</span></div>' +
                '</div>' +
            '</article>';
        }).join("") + '</div>';
        bindOwnerInventoryAddProperty(container);

        container.querySelectorAll(".owner-view-property-btn").forEach(btn => {
            btn.addEventListener("click", async function (event) {
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();
                const propertyId = this.dataset.id;
                if (!propertyId) return;
                this.disabled = true;
                this.textContent = "Opening…";
                try {
                    await openPropertyDetails(propertyId);
                } catch (error) {
                    console.error("Owner property details error:", error);
                    showMessage("backendMessage", "Could not open property details. Please try again.", "error");
                } finally {
                    this.disabled = false;
                    this.textContent = "◉ Manage Property";
                }
            });
        });
        container.querySelectorAll(".owner-edit-property-btn").forEach(btn => btn.addEventListener("click", function (event) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const id = this.dataset.id;
            if (id) openPropertyEditor(id);
        }));
        container.querySelectorAll(".owner-delete-property-btn").forEach(btn => btn.addEventListener("click", function (event) {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            const id = this.dataset.id;
            if (id) deleteOwnerProperty(id);
        }));

        container.removeAttribute("aria-busy");
        await loadOwnerCurrentRenters(ownerPropertiesCache);
    } catch (error) {
        console.error("My Properties could not be loaded:", error);
        ownerPropertiesCache = [];
        ["ownerPropertyCount", "ownerAvailableCount", "ownerOccupiedCount"].forEach(id => {
            const element = document.getElementById(id);
            if (element) element.textContent = "—";
        });
        container.innerHTML =
            '<div class="gdr-owner-inventory-state gdr-owner-inventory-error" role="alert">' +
            '<div class="gdr-owner-inventory-empty-icon" aria-hidden="true">!</div>' +
            '<h3>We couldn’t load your properties.</h3>' +
            '<p>' + escapeHtml(getSafeErrorMessage(error, "Your property records are safe. Please retry the owner inventory request.")) + '</p>' +
            '<button type="button" data-gdr-owner-inventory-retry>↻ Retry</button>' +
            '</div>';
        container.removeAttribute("aria-busy");
        bindOwnerInventoryRetry(container);
    }
}

async function loadOwnerCurrentRenters(properties) {
    if (!currentUser || !accountHasRole("owner")) return;
    const container = document.getElementById("ownerOccupancyContainer");
    if (!container) return;

    const ownerPropertiesForFallback = Array.isArray(properties) ? properties : [];
    const { data: rows, error } = await supabaseClient.rpc("owner_get_current_renters_management");
    if (error) {
        console.error("Current renters error:", error);
        container.innerHTML = '<p class="dashboard-empty">Unable to load current renters right now. Property availability could not be refreshed.</p>';
        ownerPropertiesForFallback.forEach(property => {
            const card = document.querySelector('.owner-property-premium-card[data-property-id="' + CSS.escape(String(property.id)) + '"]');
            if (!card) return;
            const badge = card.querySelector(".owner-property-photo-badge");
            if (badge) {
                badge.textContent = "Availability unavailable";
                badge.className = "owner-property-photo-badge unknown";
            }
            const bottom = card.querySelector(".owner-property-status-text");
            if (bottom) {
                bottom.textContent = "Status unavailable";
                bottom.className = "owner-property-status-text unknown";
            }
            const occupancy = card.querySelector(".owner-occupancy-inline");
            if (occupancy) {
                occupancy.dataset.liveStatus = "unknown";
                occupancy.innerHTML = '<span class="gd-live-occupancy-label">Live tenancy could not be checked. Retry by refreshing the dashboard.</span>';
            }
        });
        ["ownerAvailableCount", "ownerOccupiedCount"].forEach(id => {
            const element = document.getElementById(id);
            if (element) element.textContent = "—";
        });
        ["available", "occupied"].forEach(key => {
            const element = document.querySelector('#gdrOwnerInventorySummary [data-inventory-count="' + key + '"]');
            if (element) element.textContent = "—";
        });
        return;
    }

    const activeRows = Array.isArray(rows) ? rows : [];
    const activeByProperty = new Map();
    activeRows.forEach(row => {
        const key = String(row.property_id);
        if (!activeByProperty.has(key)) activeByProperty.set(key, []);
        activeByProperty.get(key).push(row);
    });

    const ownerProperties = Array.isArray(properties) ? properties : [];
    let occupiedCount = 0;
    let availableCount = 0;

    ownerProperties.forEach(property => {
        const active = activeByProperty.get(String(property.id)) || [];
        const hasActive = active.length > 0;
        const type = property.listing_type || "home";
        // LIVE OCCUPANCY is determined by active rental records, not by
        // admin verification. Verification and occupancy are separate states.
        // A property with no active renter is vacant even while verification
        // is still pending.
        const isVacatingSoon = property.status === "soon_available" && hasActive;
        const effective = isVacatingSoon
            ? "soon_available"
            : type === "home"
                ? (hasActive ? "occupied" : "available")
                : (hasActive && Number(property.available_beds || 0) <= 0
                    ? "occupied"
                    : hasActive
                        ? "partially_occupied"
                        : "available");

        if (effective === "occupied" || effective === "soon_available") occupiedCount++;
        if (effective === "available" || effective === "partially_occupied") availableCount++;

        const propertyCard = document.querySelector('.owner-property-premium-card[data-property-id="'+CSS.escape(String(property.id))+'"]');
        if (propertyCard) {
            const isOccupied = effective === "occupied" || effective === "partially_occupied";
            const isSoon = effective === "soon_available";
            const statusText = effective === "occupied"
                ? "OCCUPIED"
                : effective === "partially_occupied"
                    ? "PARTIALLY OCCUPIED"
                    : isSoon
                        ? "VACATING SOON"
                        : "VACANT";
            const statusClass = isOccupied ? "occupied" : isSoon ? "soon" : "available";

            // Live tenancy records are authoritative for occupancy. GDR verification
            // remains a separate badge and is never overwritten by this update.
            const photoBadge = propertyCard.querySelector(".owner-property-photo-badge");
            if (photoBadge) {
                photoBadge.textContent = statusText;
                photoBadge.className = "owner-property-photo-badge " + statusClass;
            }

            const bottomStatus = propertyCard.querySelector(".owner-property-status-text");
            if (bottomStatus) {
                bottomStatus.textContent = statusText;
                bottomStatus.className = "owner-property-status-text " + (isOccupied ? "occupied" : isSoon ? "soon" : "vacant");
            }

            const occupancyEl = propertyCard.querySelector(".owner-occupancy-inline");
            if (occupancyEl) {
                occupancyEl.setAttribute("data-live-status", effective);
                occupancyEl.innerHTML = effective === "occupied"
                    ? '<button type="button" class="gd-live-occupancy-btn occupied" disabled>● OCCUPIED</button><span class="gd-live-occupancy-label">Currently rented</span>'
                    : effective === "partially_occupied"
                        ? '<button type="button" class="gd-live-occupancy-btn occupied" disabled>● PARTIALLY OCCUPIED</button><span class="gd-live-occupancy-label">Some beds occupied</span>'
                        : isSoon
                            ? '<button type="button" class="gd-live-occupancy-btn soon" disabled>● VACATING SOON</button><span class="gd-live-occupancy-label">A move-out notice is active</span>'
                            : '<button type="button" class="gd-live-occupancy-btn vacant" disabled>● VACANT</button><span class="gd-live-occupancy-label">No active tenancy</span>';
            }
        }
    });

    const ownerAvailableCountEl = document.getElementById("ownerAvailableCount");
    const ownerOccupiedCountEl = document.getElementById("ownerOccupiedCount");
    if (ownerAvailableCountEl) ownerAvailableCountEl.textContent = String(availableCount);
    if (ownerOccupiedCountEl) ownerOccupiedCountEl.textContent = String(occupiedCount);
    const summaryAvailable = document.querySelector('#gdrOwnerInventorySummary [data-inventory-count="available"]');
    const summaryOccupied = document.querySelector('#gdrOwnerInventorySummary [data-inventory-count="occupied"]');
    if (summaryAvailable) summaryAvailable.textContent = String(availableCount);
    if (summaryOccupied) summaryOccupied.textContent = String(occupiedCount);

    window.__gdCurrentRenters = activeRows.map(row => ({
        ...row,
        id: row.occupancy_id || row.id,
        monthly_rent: row.monthly_rent,
        security_deposit_agreed: row.security_deposit_agreed,
        unit_label: row.unit_label,
        account_status: row.account_status || (row.renter_id ? "linked" : "manual_unregistered"),
        property: {
            title: row.property_title,
            name: row.property_title,
            address: row.property_address,
            location: row.property_location,
            rent: row.monthly_rent != null ? row.monthly_rent : row.property_rent,
            listing_type: row.property_listing_type
        }
    }));

    if (!activeRows.length) {
        container.innerHTML = '<div class="gd-renter-empty"><div class="gd-renter-empty-icon">⌂</div><strong>No current renters</strong><p>No active occupancy record exists for your properties. A property is treated as occupied only when an active rental record exists.</p></div>';
        return;
    }

    container.innerHTML = window.__gdCurrentRenters.map(row => {
        const p = row.property || {};
        const start = row.occupied_at ? new Date(row.occupied_at) : null;
        const startText = start && !Number.isNaN(start.getTime()) ? start.toLocaleDateString("en-IN", {day:"2-digit",month:"short",year:"numeric"}) : "—";
        const duration = start && !Number.isNaN(start.getTime()) ? formatRentalDuration(start) : "—";
        const propertyName = p.title || p.name || "Rental property";
        const propertyAddress = p.address || p.location || "Address not available";
        const propertyType = p.listing_type ? String(p.listing_type).replace(/_/g, " ") : "Rental";
        return '<button type="button" class="gd-current-renter-card gd-current-renter-card-v2" data-occupancy-id="' + escapeHtml(row.id) + '">' +
          '<div class="gd-current-renter-avatar">' + escapeHtml((row.renter_name || "R").trim().charAt(0).toUpperCase()) + '</div>' +
          '<div class="gd-current-renter-main">' +
            '<div class="gd-current-renter-top"><strong>' + escapeHtml(row.renter_name || "Renter") + '</strong><span class="gd-active-pill">● Active</span></div>' +
            '<div class="gd-renter-property-label">LIVING AT</div>' +
            '<span class="gd-current-renter-property">' + escapeHtml(propertyName) + '</span>' +
            '<span class="gd-current-renter-address">📍 ' + escapeHtml(propertyAddress) + '</span>' +
            '<div class="gd-current-renter-facts"><span>' + escapeHtml(propertyType) + '</span><span>' + escapeHtml(row.unit_label || "Unit not set") + '</span><span>' + escapeHtml(formatRent(p.rent)) + '/month</span><span>Deposit ' + escapeHtml(formatRent(row.security_deposit_agreed || 0)) + '</span><span>Moved in ' + escapeHtml(startText) + '</span><span>' + escapeHtml(duration) + '</span></div>' +
            '<small class="gd-renter-account-link-status">' + (row.renter_id ? 'GDR Account Linked' : 'Manual Renter · Not Registered') + '</small>' +
          '</div>' +
          '</button>';
    }).join("");

    container.querySelectorAll(".gd-current-renter-card").forEach(btn => btn.addEventListener("click", () => openCurrentRenterDetails(btn.dataset.occupancyId)));
}

const gdLiveOccupancyStyle = document.createElement("style");
gdLiveOccupancyStyle.id = "gd-live-occupancy-style";
gdLiveOccupancyStyle.textContent = `
/* Compact live occupancy status for owner property cards */
.gd-live-occupancy-inline{
  display:flex;
  align-items:center;
  justify-content:flex-start;
  gap:7px;
  flex-wrap:nowrap;
  min-height:34px;
  box-sizing:border-box;
  margin-top:8px;
  padding:6px 8px;
  border-radius:11px;
  background:rgba(255,255,255,.78);
  border:1px solid rgba(15,23,42,.08);
  overflow:hidden;
}
.gd-live-occupancy-btn{
  flex:0 0 auto;
  border:0;
  border-radius:999px;
  padding:6px 10px;
  font-weight:850;
  font-size:10px;
  line-height:1;
  letter-spacing:.04em;
  white-space:nowrap;
  cursor:default;
}
.gd-live-occupancy-btn.occupied{background:#dcfce7;color:#166534;border:1px solid #86efac}
.gd-live-occupancy-btn.vacant{background:#f59e0b;color:#fff;border:1px solid #f59e0b;box-shadow:0 3px 9px rgba(245,158,11,.16)}
.gd-live-occupancy-btn.pending{background:#fef3c7;color:#92400e;border:1px solid #fcd34d}
.gd-live-occupancy-label{
  min-width:0;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
  font-size:10.5px;
  line-height:1.2;
  font-weight:750;
  color:#475569;
}
`;
document.head.appendChild(gdLiveOccupancyStyle);

const gdOwnerPropertyStatusStyle = document.createElement("style");
gdOwnerPropertyStatusStyle.id = "gd-owner-property-status-live-v1";
gdOwnerPropertyStatusStyle.textContent = `
.owner-property-photo-badge.available{background:#fff3cd!important;color:#8a5a00!important;border:1px solid #f0d58a!important}
.owner-property-photo-badge.occupied{background:#dcfce7!important;color:#166534!important;border:1px solid #86efac!important}
.owner-property-status-text{font-weight:900!important;letter-spacing:.04em}
.owner-property-status-text.vacant{color:#b45309!important}
.owner-property-status-text.occupied{color:#15803d!important}
.owner-occupancy-inline[data-live-status="available"]{border-color:#f0d58a!important;background:#fffaf0!important}
.owner-occupancy-inline[data-live-status="occupied"]{border-color:#86efac!important;background:#f0fdf4!important}
`;
document.head.appendChild(gdOwnerPropertyStatusStyle);

function formatRentalDuration(start) {
    const now = new Date();
    let months = (now.getFullYear() - start.getFullYear()) * 12 + (now.getMonth() - start.getMonth());
    if (now.getDate() < start.getDate()) months--;
    if (months >= 1) return months === 1 ? "1 month" : months + " months";
    const days = Math.max(0, Math.floor((now - start) / 86400000));
    return days <= 1 ? "Started today" : days + " days";
}

function openCurrentRenterDetails(occupancyId) {
    const row = (window.__gdCurrentRenters || []).find(r => String(r.id) === String(occupancyId));
    if (!row) return;
    let modal = document.getElementById("gdCurrentRenterModal");
    if (!modal) { modal = document.createElement("div"); modal.id = "gdCurrentRenterModal"; modal.className = "gd-current-renter-modal"; document.body.appendChild(modal); }
    const p = row.property || {};
    const start = row.occupied_at ? new Date(row.occupied_at) : null;
    const startText = start && !Number.isNaN(start.getTime()) ? start.toLocaleDateString("en-IN",{day:"2-digit",month:"long",year:"numeric"}) : "—";
    const duration = start && !Number.isNaN(start.getTime()) ? formatRentalDuration(start) : "—";
    modal.innerHTML = '<div class="gd-current-renter-backdrop" data-close-renter-modal></div>' +
      '<div class="gd-current-renter-dialog" role="dialog" aria-modal="true" aria-label="Current renter details">' +
      '<div class="gd-renter-modal-head"><div><span class="dashboard-section-kicker">CURRENT RENTER</span><h3>' + escapeHtml(row.renter_name || "Renter") + '</h3><p>Active rental at ' + escapeHtml(p.title || p.name || "your property") + '</p></div><button type="button" class="gd-renter-modal-close" data-close-renter-modal>×</button></div>' +
      '<div class="gd-renter-detail-grid">' +
      '<div><span>RENTAL STATUS</span><strong><i class="gd-status-dot"></i> Active</strong></div>' +
      '<div><span>MOVE-IN DATE</span><strong>' + escapeHtml(startText) + '</strong></div>' +
      '<div><span>TIME IN PROPERTY</span><strong>' + escapeHtml(duration) + '</strong></div>' +
      '<div><span>MONTHLY RENT</span><strong>' + escapeHtml(formatRent(p.rent)) + '</strong></div>' +
      '<div class="gd-renter-detail-wide"><span>PROPERTY</span><strong>' + escapeHtml(p.title || p.name || "Rental property") + '</strong><small>' + escapeHtml(p.address || p.location || "Address not available") + '</small></div>' +
      '<div class="gd-renter-detail-wide"><span>CONTACT</span><strong>' + escapeHtml(row.renter_phone || "Phone not provided") + '</strong></div></div>' +
      '<div class="gd-renter-modal-note"><span>RENTAL CONDITION</span><strong>Active / Ongoing</strong><p>The current database tracks the renter, move-in date and active or released state. A separate physical-condition field is not currently stored.</p></div>' +
      '<div class="gd-renter-modal-actions"><button type="button" class="secondary-button" data-close-renter-modal>Close</button><button type="button" class="danger-action gd-release-renter-btn" data-property-id="' + escapeHtml(row.property_id) + '">Release Renter</button></div></div>';
    modal.classList.add("active");
    modal.querySelectorAll("[data-close-renter-modal]").forEach(el => el.addEventListener("click", closeCurrentRenterDetails));
    modal.querySelector(".gd-release-renter-btn")?.addEventListener("click", async () => {
        if (!confirm("Release this renter and mark the property available again?")) return;
        const btn = modal.querySelector(".gd-release-renter-btn"); btn.disabled = true;
        const { error } = await supabaseClient.rpc("release_property_occupancy", {p_property_id: row.property_id});
        if (error) { showMessage("backendMessage", getSafeErrorMessage(error, "Unable to release this renter."), "error"); btn.disabled = false; return; }
        closeCurrentRenterDetails();
        await Promise.allSettled([loadOwnerProperties(), loadOwnerVisits()]);
    });
}

function closeCurrentRenterDetails() {
    const modal = document.getElementById("gdCurrentRenterModal");
    if (modal) modal.classList.remove("active");
}

async function markVisitAsCurrentRenter(visitId) {
    if (!currentUser || activeRole !== "owner") return;
    const btns = document.querySelectorAll('[data-visit-id="' + CSS.escape(String(visitId)) + '"]');
    btns.forEach(b => b.disabled = true);
    try {
        const { error } = await supabaseClient.rpc("mark_property_occupied", {p_visit_id: visitId});
        if (error) { showMessage("backendMessage", getSafeErrorMessage(error, "Unable to mark this renter as current."), "error"); return; }
        showMessage("backendMessage", "Renter marked as current successfully.", "success");
        await Promise.allSettled([loadOwnerProperties(), loadOwnerVisits()]);
    } finally { btns.forEach(b => b.disabled = false); }
}

async function loadOwnerVisits() {
    if (!currentUser || !accountHasRole("owner")) return;

    const container = document.getElementById("ownerVisitsContainer");
    const pendingEl = document.getElementById("ownerPendingVisitCount");
    if (!container) return;

    const { data: ownerProfile, error: ownerError } =
        await getMyOwnerProfileShared();

    const ownerRecord = Array.isArray(ownerProfile)
        ? (ownerProfile[0] || null)
        : ownerProfile;

    if (ownerError || !ownerRecord) {
        console.error("Owner profile error while loading visits:", ownerError);
        container.innerHTML = "<p>Unable to verify your owner account.</p>";
        if (pendingEl) pendingEl.textContent = "—";
        return;
    }

    const { data: visits, error } = await supabaseClient
        .from("visit_requests")
        .select("id,property_id,tenant_id,name,phone,visit_date,visit_time,status,created_at")
        .eq("owner_id", ownerRecord.id)
        .order("created_at", { ascending: false });

    if (error) {
        console.error("Owner visit requests error:", error);
        container.innerHTML = "<p>Unable to load visit requests.</p>";
        if (pendingEl) pendingEl.textContent = "—";
        return;
    }

    const rows = Array.isArray(visits) ? visits : [];
    const pendingCount = rows.filter(v => v.status === "pending").length;
    if (pendingEl) pendingEl.textContent = String(pendingCount);

    if (!rows.length) {
        container.innerHTML = "<p>No visit requests yet.</p>";
        return;
    }

    const propertyIds = [...new Set(rows.map(v => v.property_id).filter(Boolean))];
    let propertyMap = new Map();

    if (propertyIds.length) {
        const { data: properties, error: propertyError } = await supabaseClient
            .from("properties")
            .select("id,title,location,address,rent")
            .in("id", propertyIds);

        if (propertyError) {
            console.error("Owner visit property lookup error:", propertyError);
        } else {
            propertyMap = new Map((properties || []).map(p => [p.id, p]));
        }
    }

    container.innerHTML = rows.map(visit => {
        const property = propertyMap.get(visit.property_id) || {};
        const status = String(visit.status || "pending").toLowerCase();
        const statusLabel = status === "approved" ? "Approved" : status === "rejected" ? "Rejected" : status === "completed" ? "Completed" : "Pending";
        const actionButtons = status === "pending"
            ? `<div class="owner-property-actions premium-visit-actions">
                <button type="button" class="premium-approve-btn" data-visit-id="${escapeHtml(visit.id)}" onclick="updateVisitStatus('${escapeHtml(visit.id)}','approved')">✓ Approve Visit</button>
                <button type="button" class="premium-reject-btn" data-visit-id="${escapeHtml(visit.id)}" onclick="updateVisitStatus('${escapeHtml(visit.id)}','rejected')">✕ Reject</button>
              </div>`
            : status === "approved"
                ? `<div class="owner-property-actions premium-visit-actions">
                    <button type="button" class="dashboard-primary-action gd-mark-renter-btn" data-visit-id="${escapeHtml(visit.id)}" onclick="markVisitAsCurrentRenter('${escapeHtml(visit.id)}')">⌂ Mark as Current Renter</button>
                  </div>`
                : "";
        return `
            <article class="premium-visit-card">
                <div class="premium-visit-icon">⌁</div>
                <div class="premium-visit-main">
                    <div class="premium-visit-head">
                        <div><span class="premium-visit-kicker">PROPERTY VISIT</span><h4>${escapeHtml(property.title || "Property")}</h4></div>
                        <span class="premium-visit-status ${status}">${statusLabel}</span>
                    </div>
                    <div class="premium-visit-grid">
                        <span>📍 <b>Location</b> ${escapeHtml(property.address || property.location || "Address not available")}</span>
                        <span>♙ <b>Renter</b> ${escapeHtml(visit.name || "Renter")}</span>
                        <span>☎ <b>Phone</b> ${escapeHtml(visit.phone || "Not provided")}</span>
                        <span>📅 <b>Date</b> ${escapeHtml(visit.visit_date || "-")}</span>
                        <span>◷ <b>Time</b> ${escapeHtml(visit.visit_time || "-")}</span>
                    </div>
                    ${actionButtons}
                </div>
            </article>`;
    }).join("");
}

async function updateVisitStatus(visitId, newStatus) {
    const allowed = ["approved", "rejected"];
    if (!allowed.includes(newStatus)) {
        showMessage("backendMessage", "Invalid visit status.", "error");
        return;
    }    if (!currentUser || activeRole !== "owner" || !accountHasRole("owner")) {
        showMessage("backendMessage", "Only the property owner can update visit requests.", "error");
        return;
    }
    if (!visitId) return;

    const buttons = document.querySelectorAll(`[data-visit-id="${CSS.escape(String(visitId))}"]`);
    buttons.forEach(btn => { btn.disabled = true; });

    try {
        const { error } = await supabaseClient.rpc("update_visit_status", {
            p_visit_id: visitId,
            p_new_status: newStatus
        });
        if (error) {
            console.error("STATUS UPDATE ERROR:", error);
            showMessage("backendMessage", getSafeErrorMessage(error, "Unable to update this visit request."), "error");
            return;
        }
        showMessage("backendMessage", `Visit request ${newStatus} successfully.`, "success");
        await Promise.allSettled([loadOwnerVisits(), loadTenantVisits()]);
    } finally {
        buttons.forEach(btn => { btn.disabled = false; });
    }
}

/* Keep the owner visit actions callable from dynamically-rendered buttons. */
window.updateVisitStatus = updateVisitStatus;
window.markVisitAsCurrentRenter = markVisitAsCurrentRenter;

/* ==================================================
   OWNER - VISIT REQUESTS
   ================================================== */
   async function loadTenantVisits() {
    if (!currentUser || activeRole !== "renter" || !accountHasRole("renter")) {
        return;
    }

    const container = document.getElementById("tenantVisitsContainer");

    if (!container) {
        return;
    }

    // IMPORTANT: visit_requests.property_id is not exposed as a
    // PostgREST relationship to properties in the current schema.
    // Fetch the tenant's visits first, then fetch the referenced
    // properties in a second query. This avoids the 400 relationship
    // error while preserving the existing RLS protections.
    const { data: visits, error } = await supabaseClient
        .from("visit_requests")
        .select("id,property_id,visit_date,visit_time,status,created_at")
        .eq("tenant_id", currentUser.id)
        .order("created_at", { ascending: false });

    if (error) {
        console.error("Tenant visits error:", error);
        container.innerHTML = "<p>Unable to load visit requests.</p>";
        const totalEl = document.getElementById("renterVisitCount");
        const approvedEl = document.getElementById("renterApprovedCount");
        if (totalEl) totalEl.textContent = "—";
        if (approvedEl) approvedEl.textContent = "—";
        return;
    }

    const totalVisitCount = Array.isArray(visits) ? visits.length : 0;
    const approvedVisitCount = Array.isArray(visits)
        ? visits.filter(v => v.status === "approved").length
        : 0;
    const renterVisitEl = document.getElementById("renterVisitCount");
    const renterApprovedEl = document.getElementById("renterApprovedCount");
    if (renterVisitEl) renterVisitEl.textContent = String(totalVisitCount);
    if (renterApprovedEl) renterApprovedEl.textContent = String(approvedVisitCount);

    if (!visits || visits.length === 0) {
        container.innerHTML = "<p>No visit requests yet.</p>";
        return;
    }

    const propertyIds = [...new Set(
        visits.map(v => v.property_id).filter(Boolean)
    )];

    let propertyMap = new Map();

    if (propertyIds.length) {
        const { data: properties, error: propertyError } = await supabaseClient
            .from("properties")
            .select("id,title,address,rent")
            .in("id", propertyIds);

        if (propertyError) {
            console.error("Tenant visit property lookup error:", propertyError);
        } else {
            propertyMap = new Map((properties || []).map(p => [p.id, p]));
        }
    }

    container.innerHTML = visits.map(function (visit) {
        const property = propertyMap.get(visit.property_id) || {};

        return `
            <div class="visit-row">
                <strong>${escapeHtml(property.title || "Property")}</strong>
                <br>
                📍 ${escapeHtml(property.address || "Address not available")}
                <br>
                📅 Date: ${escapeHtml(visit.visit_date || "-")}
                <br>
                🕐 Time: ${escapeHtml(visit.visit_time || "-")}
                <br>
                Status:
                <strong>${escapeHtml(visit.status || "pending")}</strong>
            </div>
        `;
    }).join("");
}
        
        async function loadSavedProperties() {
            if (!currentUser || (activeRole !== "renter" && activeRole !== "owner")) return;

            const isOwnerSavedView = activeRole === "owner";
            const container = document.getElementById(isOwnerSavedView ? "ownerSavedContainer" : "renterSavedContainer");
            if (!container) return;

            // Use the owner-safe RPC so a user's own saved homes are
            // visible even while a property's public verification is pending.
            // Directly selecting properties here was blocked by public RLS,
            // which made the Saved Homes count appear as 0/empty.
            const { data: savedRows, error } = await supabaseClient
                .rpc("get_my_saved_properties");

            const countEl = document.getElementById(
                isOwnerSavedView ? "ownerSavedSectionCount" : "renterSavedCount"
            );
            const sectionCountEl = document.getElementById(
                isOwnerSavedView ? "ownerSavedSectionCount" : "renterSavedSectionCount"
            );

            if (error) {
                console.error("Saved properties error:", error);
                container.innerHTML = '<div class="saved-empty-state"><div class="saved-empty-icon">♡</div><strong>Couldn’t load saved properties</strong><p>Please refresh and try again.</p></div>';
                if (countEl) countEl.textContent = "—";
                if (sectionCountEl) sectionCountEl.textContent = "Unavailable";
                return;
            }

            const savedTotal = savedRows?.length || 0;
            if (isOwnerSavedView) {
                if (sectionCountEl) sectionCountEl.textContent = savedTotal + " saved";
            } else {
                if (countEl) countEl.textContent = String(savedTotal);
                if (sectionCountEl) sectionCountEl.textContent = savedTotal + " saved";
            }

            if (!savedTotal) {
                container.innerHTML = `
                    <div class="saved-empty-state">
                        <div class="saved-empty-icon">♡</div>
                        <strong>No saved properties yet</strong>
                        <p>Explore homes and tap <b>♡ Save</b> on any property you like. Your favourites will appear here.</p>
                    </div>
                `;
                return;
            }

            // get_my_saved_properties() already returns the saved row plus
            // its property details, so no second RLS-blocked properties query
            // is needed.
            container.innerHTML = savedRows.map(row => {
                const property = {
                    id: row.property_id,
                    title: row.title,
                    location: row.location,
                    address: row.address,
                    bhk: row.bhk,
                    rent: row.rent,
                    furnishing: row.furnishing,
                    image_url: row.image_url,
                    status: row.status,
                    listing_type: row.listing_type,
                    room_type: row.room_type,
                    verification_status: row.verification_status
                };
                const image = property.image_url || getDefaultPropertyImage();
                const stayType = property.listing_type === "pg"
                    ? "🛏️ PG"
                    : property.listing_type === "hostel"
                        ? "🏫 Hostel"
                        : "🏠 Home";
                const configuration = property.listing_type === "home" || !property.listing_type
                    ? ((property.bhk ? property.bhk + " BHK" : "BHK not specified"))
                    : (property.room_type || "Shared stay");

                return `
                    <article class="saved-property-card" data-saved-property-id="${escapeHtml(row.property_id)}">
                        <div class="saved-property-image-wrap">
                            <img
                                class="saved-property-image"
                                src="${escapeHtml(image)}"
                                alt="${escapeHtml(property.title || "Saved property")}"
                                loading="lazy"
                                onerror="this.src='${getDefaultPropertyImage()}'"
                            >
                            <span class="saved-property-status ${property.status === "occupied" ? "occupied" : "available"}">
                                ${property.status === "occupied" ? "● Occupied" : "✓ Available"}
                            </span>
                            <span class="saved-property-heart">♥</span>
                        </div>

                        <div class="saved-property-body">
                            <div class="saved-property-topline">
                                <span class="saved-property-type">${stayType}</span>
                                <span class="saved-property-date">Saved recently</span>
                            </div>
                            <h4>${escapeHtml(property.title || "Property")}</h4>
                            <p class="saved-property-location">📍 ${escapeHtml(formatPropertyLocation(property.location || property.address || "Location not available"))}</p>

                            <div class="saved-property-tags">
                                <span>⌂ ${escapeHtml(configuration)}</span>
                                <span>🛋️ ${escapeHtml(property.furnishing || "Not specified")}</span>
                            </div>

                            <div class="saved-property-footer">
                                <strong class="saved-property-rent">${formatRent(property.rent)}</strong>
                                <div class="saved-property-actions">
                                    <button type="button" class="saved-details-btn" data-id="${escapeHtml(row.property_id)}">View Details →</button>
                                    <button type="button" class="saved-unsave-btn" data-id="${escapeHtml(row.property_id)}" aria-label="Remove this property from saved homes">♡ Unsave</button>
                                </div>
                            </div>
                        </div>
                    </article>
                `;
            }).join("");

            container.querySelectorAll(".saved-details-btn").forEach(btn => {
                btn.addEventListener("click", async function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    const propertyId = this.getAttribute("data-id");
                    if (!propertyId) return;
                    this.disabled = true;
                    this.textContent = "Opening…";
                    try {
                        await openPropertyDetails(propertyId);
                    } catch (error) {
                        console.error("Saved property details error:", error);
                        showMessage("backendMessage", "Could not open this property. Please try again.", "error");
                    } finally {
                        this.disabled = false;
                        this.textContent = "View Details →";
                    }
                });
            });

            container.querySelectorAll(".saved-unsave-btn").forEach(btn => {
                btn.addEventListener("click", async function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();

                    const propertyId = this.getAttribute("data-id");
                    if (!propertyId || this.dataset.removing === "1") return;

                    this.dataset.removing = "1";
                    this.disabled = true;
                    this.textContent = "Removing…";

                    try {
                        if (!currentUser) {
                            throw new Error("Please login again before removing this saved home.");
                        }

                        /*
                         * IMPORTANT:
                         * Do NOT call saveProperty() here.
                         * saveProperty() is a generic save/toggle entry point and
                         * this button is already specifically an UNSAVE action.
                         * Calling the generic toggle from multiple UI paths can
                         * toggle the same row twice and make it appear saved again.
                         */
                        const { data: toggleData, error: toggleError } = await supabaseClient
                            .rpc("toggle_saved_property", { p_property_id: propertyId });

                        if (toggleError) throw toggleError;

                        const rawSaved = Array.isArray(toggleData)
                            ? toggleData[0]?.saved
                            : (toggleData && typeof toggleData === "object" ? toggleData.saved : toggleData);

                        const savedAfterToggle =
                            rawSaved === true ||
                            rawSaved === 1 ||
                            String(rawSaved).toLowerCase() === "true";

                        if (savedAfterToggle) {
                            throw new Error("The property was not removed. Please try Unsave once more.");
                        }

                        // Remove the card immediately — no stale visual state.
                        const card = this.closest(".saved-property-card");
                        if (card) card.remove();

                        // Re-read the user's saved homes from Supabase.
                        const { data: freshRows, error: freshError } =
                            await supabaseClient.rpc("get_my_saved_properties");

                        if (freshError) throw freshError;

                        const remaining = Array.isArray(freshRows) ? freshRows : [];
                        const count = remaining.length;

                        const countEl = document.getElementById("renterSavedCount");
                        const sectionCountEl = document.getElementById("renterSavedSectionCount");
                        const actionCount = document.getElementById("renterSavedActionCount");

                        if (countEl) countEl.textContent = String(count);
                        if (sectionCountEl) sectionCountEl.textContent = count + " saved";
                        if (actionCount) actionCount.textContent = count ? count + " saved homes" : "No saved homes yet";

                        if (count === 0) {
                            container.innerHTML = `
                                <div class="saved-empty-state">
                                    <div class="saved-empty-icon">♡</div>
                                    <strong>No saved properties yet</strong>
                                    <p>No property saved yet. Explore homes and tap <b>♡ Save</b> on any property you like.</p>
                                </div>
                            `;
                        } else {
                            // Keep the server state authoritative after removal.
                            await loadSavedProperties();
                        }

                        showMessage("backendMessage", "Property removed from saved homes.", "success");
                    } catch (error) {
                        console.error("Saved property remove error:", error);
                        showMessage(
                            "backendMessage",
                            getSafeErrorMessage(error, "Could not remove this property right now."),
                            "error"
                        );
                        this.disabled = false;
                        this.dataset.removing = "0";
                        this.textContent = "♡ Unsave";
                    }
                });
            });
        }

        function bindOwnerSavedPropertiesShortcut() {
    const btn=document.getElementById("ownerSavedPropertiesBtn");
    const section=document.getElementById("ownerSavedPropertiesSection");
    if(!btn||!section||btn.dataset.gdSavedBound==="1") return;
    btn.dataset.gdSavedBound="1";
    btn.addEventListener("click",async function(){
        btn.disabled=true;
        const oldText=btn.textContent;
        btn.textContent="Loading saved…";
        try{
            // Always refresh the owner favourites before opening the section.
            // This prevents a stale "0 saved" state after switching
            // between Renter and Owner mode with the same login.
            if(typeof loadSavedProperties==="function" && currentUser && activeRole==="owner"){
                await loadSavedProperties();
            }
            section.scrollIntoView({behavior:"smooth",block:"start"});
        }catch(err){
            console.warn("Owner saved properties refresh failed:",err);
        }finally{
            btn.disabled=false;
            btn.textContent=oldText;
        }
    });
}
bindOwnerSavedPropertiesShortcut();
new MutationObserver(bindOwnerSavedPropertiesShortcut).observe(document.body,{childList:true,subtree:true});

function bindRenterBecomeOwnerShortcut() {
    const btn=document.getElementById("renterBecomeOwnerBtn");
    if(!btn||btn.dataset.gdOwnerBound==="1") return;
    btn.dataset.gdOwnerBound="1";
    btn.addEventListener("click",async function(){
        btn.disabled=true;
        btn.textContent="Opening Owner…";
        try {
            await switchAccountRole("owner");
        } finally {
            btn.disabled=false;
            btn.textContent="🏠 List a Property";
        }
    });
}
bindRenterBecomeOwnerShortcut();
new MutationObserver(bindRenterBecomeOwnerShortcut).observe(document.body,{childList:true,subtree:true});

async function loadRenterNearbyHomes() {
    const container = document.getElementById("renterNearbyContainer");
    const button = document.getElementById("renterExploreNearbyRefreshBtn");
    if (!container) return;

    if (button) { button.disabled = true; button.textContent = "📍 Loading…"; }
    container.innerHTML = '<div class="loading-text">Finding nearby homes…</div>';

    try {
        // Ensure the same verified public inventory used by Explore is available.
        await loadProperties(false);

        const requestedRadiusKm = Number(document.getElementById("radiusSelect")?.value || 5);
        // Preserve the existing Nearby radius options while rejecting malformed values.
        const radiusKm = Number.isFinite(requestedRadiusKm)
            ? Math.min(20, Math.max(1, requestedRadiusKm))
            : 5;
        const listingType = document.getElementById("listingTypeSelect")?.value || "";

        if (!navigator.geolocation) {
            throw new Error("Location is not supported by this browser.");
        }

        const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
                enableHighAccuracy:false,
                timeout:7000,
                maximumAge:120000
            });
        });

        userLatitude = Number(position.coords.latitude);
        userLongitude = Number(position.coords.longitude);

        const nearby = allProperties
            .map(property => {
                const lat = Number(property.latitude);
                const lon = Number(property.longitude);
                if (listingType && (property.listing_type || "home") !== listingType) return null;
                const status = String(property.status || "").trim().toLowerCase();
                if (["occupied", "rejected", "removed", "deleted", "unavailable"].includes(status)) return null;
                if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
                const distanceKm = calculateDistanceKm(userLatitude,userLongitude,lat,lon);
                // Defense in depth: never render a property outside the selected radius.
                return Number.isFinite(distanceKm) && distanceKm >= 0 && distanceKm <= radiusKm
                    ? {...property,distanceKm}
                    : null;
            })
            .filter(Boolean)
            .sort((a,b) => a.distanceKm - b.distanceKm);

        renderProperties(nearby, "renterNearbyContainer", "renterNearbyPagination", false);

        if (!nearby.length) {
            container.innerHTML = '<div class="saved-empty-state"><div class="saved-empty-icon">📍</div><strong>No nearby properties found</strong><p>Try expanding the radius and search again.</p></div>';
            showNoNearbyPropertiesPopup(radiusKm, "your current location");
        }

        document.getElementById("renterNearbyPropertiesSection")?.scrollIntoView({behavior:"smooth",block:"start"});
    } catch (error) {
        console.error("Renter nearby load error:", error);
        container.innerHTML = '<div class="saved-empty-state"><div class="saved-empty-icon">📍</div><strong>Nearby homes could not be loaded</strong><p>Please allow location access and try again.</p></div>';
    } finally {
        if (button) { button.disabled = false; button.textContent = "📍 Explore Nearby"; }
    }
}


function bindRenterSavedPropertiesShortcut() {
    const btn=document.getElementById("renterSavedPropertiesBtn");
    const section=document.getElementById("renterSavedPropertiesSection");
    if(!btn||!section||btn.dataset.gdSavedBound==="1") return;
    btn.dataset.gdSavedBound="1";
    btn.addEventListener("click",async function(){
        section.hidden=false;
        section.dataset.gdAutoReveal="1";
        section.scrollIntoView({behavior:"smooth",block:"start"});
        if(typeof loadSavedProperties==="function") await loadSavedProperties();
    });
}
bindRenterSavedPropertiesShortcut();
new MutationObserver(bindRenterSavedPropertiesShortcut).observe(document.body,{childList:true,subtree:true});

function bindRenterExploreNearbyShortcut() {
    const btn=document.getElementById("renterExploreNearbyBtn");
    if(!btn || btn.dataset.gdNearbyBound==="1") return;
    btn.dataset.gdNearbyBound="1";
    btn.addEventListener("click", function(){
        const section=document.getElementById("renterNearbyPropertiesSection");
        if(section) section.hidden=false;
        loadRenterNearbyHomes();
        section?.scrollIntoView({behavior:"smooth",block:"start"});
    });
}
bindRenterExploreNearbyShortcut();
new MutationObserver(bindRenterExploreNearbyShortcut).observe(document.body,{childList:true,subtree:true});

function bindOwnerExploreNearbyShortcut() {
    const btn = document.getElementById("ownerExploreNearbyBtn");
    if (!btn || btn.dataset.gdOwnerExploreBound === "1") return;
    btn.dataset.gdOwnerExploreBound = "1";
    btn.addEventListener("click", function(event) {
        event.preventDefault();
        event.stopPropagation();
        openOwnerNearbyHomes();
    });
}
bindOwnerExploreNearbyShortcut();
new MutationObserver(bindOwnerExploreNearbyShortcut).observe(document.body,{childList:true,subtree:true});

function updateStayTypeFields() {
            const type = document.getElementById("propertyListingType")?.value || "home";
            const form = document.getElementById("addPropertyForm");
            const bhk = document.getElementById("propertyBhk");
            const shell = document.getElementById("gdStayDetailsShell");
            const title = document.getElementById("gdStayDetailsTitle");
            const subtitle = document.getElementById("gdStayDetailsSubtitle");
            const badge = document.getElementById("gdStayTypeBadge");
            const roomType = document.getElementById("propertyRoomType");
            const gender = document.getElementById("propertyGender");
            const totalBeds = document.getElementById("propertyTotalBeds");
            const availableBeds = document.getElementById("propertyAvailableBeds");
            const food = document.getElementById("propertyFoodIncluded");
            const help = document.getElementById("stayTypeHelp");
            const isSharedStay = type === "pg" || type === "hostel";

            if (form) form.dataset.listingType = type;
            if (shell) {
                shell.dataset.stayType = type;
                shell.hidden = !isSharedStay;
            }

            if (bhk) {
                bhk.required = type === "home";
                bhk.disabled = isSharedStay;
                bhk.hidden = isSharedStay;
                if (isSharedStay) bhk.value = "";
            }

            const roomOptions = type === "pg"
                ? [
                    ["", "Select PG room type"],
                    ["Single", "Single"],
                    ["Double Sharing", "Double Sharing"],
                    ["Triple Sharing", "Triple Sharing"],
                    ["Dormitory", "Dormitory"]
                ]
                : [
                    ["", "Select Hostel room type"],
                    ["Single", "Single Room"],
                    ["Double Sharing", "Double Sharing"],
                    ["Triple Sharing", "Triple Sharing"],
                    ["Dormitory", "Dormitory / Shared"]
                ];

            if (roomType) {
                const previous = roomType.value;
                roomType.innerHTML = roomOptions.map(([value,label]) => '<option value="' + value + '">' + label + '</option>').join("");
                if (roomOptions.some(([value]) => value === previous)) roomType.value = previous;
                roomType.required = isSharedStay;
                roomType.disabled = !isSharedStay;
            }

            [gender,totalBeds,availableBeds,food].forEach(el => {
                if (!el) return;
                el.disabled = !isSharedStay;
                el.required = false;
            });

            if (title) title.textContent = type === "pg" ? "PG details" : "Hostel details";
            if (subtitle) subtitle.textContent = type === "pg"
                ? "Only PG-specific information is shown for this listing."
                : "Only Hostel-specific information is shown for this listing.";
            if (badge) badge.textContent = type === "pg" ? "PG" : "HOSTEL";
            if (help) help.textContent = isSharedStay
                ? (type === "pg"
                    ? "PG owners: add only the room, gender, meals and bed details relevant to this PG."
                    : "Hostel owners: add only the room, gender, meals and bed details relevant to this hostel.")
                : "Home listings use BHK, furnishing and monthly rent. PG/Hostel details stay hidden.";

            if (isSharedStay) {
                const label = document.getElementById("propertyTotalBeds");
                const avail = document.getElementById("propertyAvailableBeds");
                if (label) label.placeholder = type === "pg" ? "Total PG beds" : "Total hostel beds";
                if (avail) avail.placeholder = type === "pg" ? "Available PG beds" : "Available hostel beds";
            }
        }

        function protectAuthInputsFromBrowserAutofill() {
            const fields = [
                document.getElementById("userName"),
                document.getElementById("userEmail"),
                document.getElementById("userPhone"),
                document.getElementById("userPassword")
            ].filter(Boolean);

            if (!fields.length) return;

            // Keep Chrome/password-manager autofill from inserting a saved
            // account before the user intentionally chooses a field.
            fields.forEach(input => {
                input.setAttribute("autocomplete", "off");
                input.setAttribute("readonly", "readonly");

                const unlock = () => {
                    input.removeAttribute("readonly");
                    input.setAttribute("autocomplete", "off");
                };

                input.addEventListener("mousedown", unlock, { once: true });
                input.addEventListener("touchstart", unlock, { once: true });
                input.addEventListener("focus", unlock, { once: true });
            });

            // Do not run delayed clearing here: it could erase text the user
            // has already entered. The readonly state is the autofill guard.
        }

        function protectSearchInputsFromBrowserAutofill() {
            const input = document.getElementById("locationInput");
            if (!input) return;

            const looksLikeEmail = value =>
                /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());

            const clearEmailAutofill = () => {
                if (looksLikeEmail(input.value)) {
                    input.value = "";
                }
            };

            // This field is a property/location search, never an account field.
            // Keep it readonly until the user intentionally focuses it so Chrome
            // cannot pre-fill the saved account email into this search box.
            clearEmailAutofill();

            const unlockForUser = () => {
                clearEmailAutofill();
                input.removeAttribute("readonly");
                input.setAttribute("autocomplete", "off");
                input.focus();
            };

            input.addEventListener("mousedown", unlockForUser, { once: true });
            input.addEventListener("touchstart", unlockForUser, { once: true });
            input.addEventListener("focus", () => {
                clearEmailAutofill();
                input.removeAttribute("readonly");
                input.setAttribute("autocomplete", "off");
            });
            input.addEventListener("input", clearEmailAutofill);

            // Chrome may apply autofill after page load. Check briefly during
            // startup, but never overwrite normal user-entered location text.
            const startupChecks = [50, 150, 300, 600, 1000, 1500, 2500, 4000];
            startupChecks.forEach(delay => window.setTimeout(() => {
                if (!input.matches(":focus")) clearEmailAutofill();
            }, delay));
        }

        // Admin search inputs call this renderer. Keep it defined even before the first admin data load.
        function adminRender() {
            if (!isAdminAccount()) return;
            loadAdminDashboard();
        }

        /*
         * ADMIN CONTROLS
         * Bind these after the admin dashboard is actually visible. The admin
         * route can be opened after the main listener setup has already run,
         * so binding only during initial startup can leave the tabs/refresh
         * button without handlers.
         */
        function bindAdminControls() {
            const dashboard = document.getElementById("adminDashboard");
            const refreshBtn = document.getElementById("adminRefreshBtn");

            if (refreshBtn && refreshBtn.dataset.adminBound !== "1") {
                refreshBtn.dataset.adminBound = "1";
                refreshBtn.addEventListener("click", async function(event) {
                    event.preventDefault();
                    event.stopPropagation();

                    if (!isAdminAccount()) return showAdminDenied();

                    const message = document.getElementById("adminDataMessage");
                    const originalText = refreshBtn.textContent;

                    refreshBtn.disabled = true;
                    refreshBtn.textContent = "↻ Refreshing...";
                    if (message) {
                        message.textContent = "Refreshing properties, owners, renters and visits...";
                        message.className = "small-text";
                    }

                    try {
                        await loadAdminDashboard();
                        if (message) {
                            message.textContent = "All admin data refreshed successfully ✓";
                            message.className = "small-text";
                        }
                    } catch (error) {
                        console.error("Admin refresh error:", error);
                        if (message) {
                            message.textContent = getSafeErrorMessage(error, "Unable to refresh admin data.");
                            message.className = "small-text";
                        }
                    } finally {
                        refreshBtn.disabled = false;
                        refreshBtn.textContent = originalText;
                    }
                });
            }

            if (dashboard && dashboard.dataset.adminTabsBound !== "1") {
                dashboard.dataset.adminTabsBound = "1";
                dashboard.addEventListener("click", async function(event) {
                    const tab = event.target.closest(".gd-admin-tab");
                    if (!tab || !dashboard.contains(tab)) return;

                    event.preventDefault();
                    event.stopPropagation();

                    dashboard.querySelectorAll(".gd-admin-tab").forEach(button => {
                        button.classList.remove("active");
                    });
                    dashboard.querySelectorAll(".gd-admin-panel").forEach(panel => {
                        panel.classList.remove("active");
                    });

                    tab.classList.add("active");

                    const panelId =
                        "adminPanel" +
                        String(tab.dataset.adminTab || "")
                            .charAt(0).toUpperCase() +
                        String(tab.dataset.adminTab || "").slice(1);

                    const panel = document.getElementById(panelId);
                    if (panel) panel.classList.add("active");

                    try {
                        if (isAdminAccount()) await loadAdminPeopleAndConnections();
                    } catch (error) {
                        console.error("Admin tab refresh error:", error);
                    }
                });
            }
        }

        async function refreshAdminData() {
            const btn = document.getElementById("adminRefreshBtn");
            if (btn) btn.click();
            else await loadAdminDashboard();
        }

        function setupEventListeners() {
            bindAdminControls();
            document.getElementById("adminOwnerForm")?.addEventListener("submit", saveAdminOwner);
        document.getElementById("renterProfileForm")?.addEventListener("submit", saveRenterProfile);
        document.getElementById("renterEditProfileBtn")?.addEventListener("click", openRenterProfileEditor);
        document.getElementById("ownerProfileForm")?.addEventListener("submit", saveOwnerProfile);
        document.getElementById("ownerEditProfileBtn")?.addEventListener("click", openOwnerProfileEditor);
            document.getElementById("propertyEditorForm")?.addEventListener("submit", savePropertyEdit);
            document.getElementById("closePropertyEditorBtn")?.addEventListener("click", closePropertyEditor);
            document.getElementById("cancelPropertyEditorBtn")?.addEventListener("click", closePropertyEditor);
            document.getElementById("deletePropertyFromEditorBtn")?.addEventListener("click", () => {
                const id = document.getElementById("editPropertyId")?.value;
                if (id) deleteOwnerProperty(id);
            });

            /* Mobile property editor action guard.
             * The editor has its own action layer, so handle these four controls
             * at capture phase. This prevents the fixed mobile navigation or
             * another parent click handler from swallowing the tap.
             * Save still uses the existing form submit handler; no business logic
             * is duplicated here.
             */
            document.addEventListener("click", function gdPropertyEditorTapGuard(event) {
                const button = event.target?.closest?.(
                    "#propertyEditor #closePropertyEditorBtn, " +
                    "#propertyEditor #cancelPropertyEditorBtn, " +
                    "#propertyEditor #deletePropertyFromEditorBtn, " +
                    "#propertyEditor #savePropertyEditBtn"
                );
                if (!button) return;
                if (!document.getElementById("propertyEditor")?.classList.contains("active")) return;

                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();

                if (button.id === "closePropertyEditorBtn" || button.id === "cancelPropertyEditorBtn") {
                    closePropertyEditor();
                    return;
                }

                if (button.id === "deletePropertyFromEditorBtn") {
                    const id = document.getElementById("editPropertyId")?.value;
                    if (id) deleteOwnerProperty(id);
                    return;
                }

                if (button.id === "savePropertyEditBtn") {
                    const form = document.getElementById("propertyEditorForm");
                    if (form && typeof form.requestSubmit === "function") {
                        form.requestSubmit(button);
                    } else if (form) {
                        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
                    }
                }
            }, true);
            document.getElementById("adminDashboard")?.addEventListener("click",function(e){const btn=e.target.closest("[data-admin-action]");if(!btn)return;const id=btn.dataset.id,action=btn.dataset.adminAction;if(action==="edit-property")openAdminPropertyEditor(id);else if(action==="edit-owner")openAdminOwnerEditor(id);else if(action==="verify-property")verifyAdminProperty(id);else if(action==="verify-owner")verifyAdminOwner(id);else if(action==="reject-owner")rejectAdminOwner(id);else if(action==="revoke-owner")revokeAdminOwner(id);else if(action==="release-occupancy")releaseAdminOccupancy(id);else if(action==="delete-property")deleteAdminProperty(id);});
            // Tab switching is handled by bindAdminControls() using event delegation,
            // so it still works when the Admin dashboard is opened after startup.["adminPropertySearch","adminOwnerSearch","adminRenterSearch","adminVisitSearch","adminConnectionSearch"].forEach(id=>document.getElementById(id)?.addEventListener("input",adminRender));
            const signupBtn = document.getElementById("signupBtn");
            const loginSubmitBtn = document.getElementById("loginSubmitBtn");
            const forgotPasswordBtn = document.getElementById("forgotPasswordBtn");
            const googleLoginBtn = document.getElementById("googleLoginBtn");
            const adminLoginModeBtn = document.getElementById("adminLoginModeBtn");
            const updatePasswordBtn = document.getElementById("updatePasswordBtn");
            const verifyPasswordOtpBtn = document.getElementById("verifyPasswordOtpBtn");
            const resendPasswordOtpBtn = document.getElementById("resendPasswordOtpBtn");
            const cancelPasswordResetBtn = document.getElementById("cancelPasswordResetBtn");
            const logoutBtn = document.getElementById("logoutBtn");
            const searchBtn = document.getElementById("searchBtn");
            const nearMeBtn = document.getElementById("nearMeBtn");
            const liveNearbyBtn = document.getElementById("liveNearbyBtn");
            const locationInput = document.getElementById("locationInput");
            const listingTypeSelect = document.getElementById("listingTypeSelect");
            const propertyListingType = document.getElementById("propertyListingType");
            const addPropertyForm = document.getElementById("addPropertyForm");
            const verifyLocationBtn = document.getElementById("verifyLocationBtn");
            const renterFindHomeBtn = document.getElementById("renterFindHomeBtn");
            const renterTopPropertiesBtn = document.getElementById("renterTopPropertiesBtn");
            const ownerAddPropertyBtn = document.getElementById("ownerAddPropertyBtn");
            const ownerExploreNearbyBtn = document.getElementById("ownerExploreNearbyBtn");
            const topLoginBtn = document.getElementById("loginBtn");
            const renterRoleChoice = document.querySelector(".gd-renter-choice");
            const ownerRoleChoice = document.querySelector(".gd-owner-choice");

            // Use JavaScript listeners as the primary action so the landing-page
            // role buttons still work when inline handlers are blocked by a CSP.
            if (topLoginBtn) topLoginBtn.addEventListener("click", function(e){ e.preventDefault(); e.stopPropagation(); openLoginSection(); });
            if (renterRoleChoice) renterRoleChoice.addEventListener("click", () => openSignupAs("renter"));
            if (ownerRoleChoice) ownerRoleChoice.addEventListener("click", () => openSignupAs("owner"));

            if (signupBtn) signupBtn.addEventListener("click", signupUser);
            if (loginSubmitBtn) loginSubmitBtn.addEventListener("click", function(e) {
                e.preventDefault();
                e.stopPropagation();
                loginUser();
            });
            document.getElementById("loginForm")?.addEventListener("submit", function(e) {
                e.preventDefault();
                e.stopPropagation();
                loginUser();
            });
            if (forgotPasswordBtn) forgotPasswordBtn.addEventListener("click", forgotPassword);
            if (googleLoginBtn) googleLoginBtn.addEventListener("click", loginWithGoogle);
            if (adminLoginModeBtn) adminLoginModeBtn.addEventListener("click", openAdminLogin);
            if (updatePasswordBtn) updatePasswordBtn.addEventListener("click", updatePassword);
            if (verifyPasswordOtpBtn) verifyPasswordOtpBtn.addEventListener("click", verifyPasswordOtp);
            if (resendPasswordOtpBtn) resendPasswordOtpBtn.addEventListener("click", resendPasswordOtp);
            if (cancelPasswordResetBtn) cancelPasswordResetBtn.addEventListener("click", cancelPasswordReset);
            if (logoutBtn) logoutBtn.addEventListener("click", logoutUser);
            if (searchBtn) searchBtn.addEventListener("click", filterProperties);
            if (nearMeBtn) nearMeBtn.addEventListener("click", findPropertiesNearMe);
            if (liveNearbyBtn) liveNearbyBtn.addEventListener("click", startLiveNearby);
            if (listingTypeSelect) listingTypeSelect.addEventListener("change", filterProperties);
            const propertyStatusSelect = document.getElementById("propertyStatusSelect");
            if (propertyStatusSelect) propertyStatusSelect.addEventListener("change", filterProperties);
            if (propertyListingType) propertyListingType.addEventListener("change", updateStayTypeFields);
            if (locationInput) locationInput.addEventListener("keydown", event => {
                if (event.key === "Enter") {
                    event.preventDefault();
                    filterProperties();
                }
            });
            if (addPropertyForm) addPropertyForm.addEventListener("submit", addProperty);
            if (verifyLocationBtn) verifyLocationBtn.addEventListener("click", verifyPropertyLocation);
            const useOwnerCurrentLocationBtn = document.getElementById("useOwnerCurrentLocationBtn");
            if (useOwnerCurrentLocationBtn && useOwnerCurrentLocationBtn.dataset.gdLocationBound !== "1") {
                useOwnerCurrentLocationBtn.dataset.gdLocationBound = "1";
                useOwnerCurrentLocationBtn.addEventListener("click", useOwnerCurrentLocation);
            }
            const choosePropertyImageBtn = document.getElementById("choosePropertyImageBtn");
            const propertyImageFile = document.getElementById("propertyImageFile");
            const removePropertyImageBtn = document.getElementById("removePropertyImageBtn");
            const propertyImageDropzone = document.querySelector("[data-gd-open-property-picker]");
            if (propertyImageFile && propertyImageFile.dataset.gdClickGuardBound !== "1") {
                propertyImageFile.dataset.gdClickGuardBound = "1";
                propertyImageFile.addEventListener("click", function(event) {
                    if (propertyImageFile.dataset.gdPickerAuthorized !== "1") {
                        event.preventDefault();
                        event.stopImmediatePropagation();
                        return;
                    }
                    propertyImageFile.dataset.gdPickerAuthorized = "0";
                }, true);
            }
            const openPropertyImagePicker = function(event) {
                event.preventDefault();
                event.stopPropagation();
                if (!propertyImageFile) return;
                propertyImageFile.dataset.gdPickerAuthorized = "1";
                propertyImageFile.click();
            };
            if (choosePropertyImageBtn && propertyImageFile && choosePropertyImageBtn.dataset.gdImageBound !== "1") {
                choosePropertyImageBtn.dataset.gdImageBound = "1";
                choosePropertyImageBtn.addEventListener("click", openPropertyImagePicker);
            }
            if (propertyImageDropzone && propertyImageFile && propertyImageDropzone.dataset.gdImageBound !== "1") {
                propertyImageDropzone.dataset.gdImageBound = "1";
                propertyImageDropzone.addEventListener("click", openPropertyImagePicker);
            }
            if (propertyImageFile && propertyImageFile.dataset.gdImageBound !== "1") {
                propertyImageFile.dataset.gdImageBound = "1";
                propertyImageFile.addEventListener("change", handlePropertyImageSelection);
            }
            if (removePropertyImageBtn && removePropertyImageBtn.dataset.gdImageBound !== "1") {
                removePropertyImageBtn.dataset.gdImageBound = "1";
                removePropertyImageBtn.addEventListener("click", resetPropertyImagePicker);
            }
            if (renterFindHomeBtn) renterFindHomeBtn.addEventListener("click", function() { window.openRenterFindHomePage(); });
            if (ownerExploreNearbyBtn && ownerExploreNearbyBtn.dataset.gdOwnerExploreBound !== "1") {
                ownerExploreNearbyBtn.dataset.gdOwnerExploreBound = "1";
                ownerExploreNearbyBtn.addEventListener("click", function(event) {
                    event.preventDefault();
                    event.stopPropagation();
                    openOwnerNearbyHomes();
                });
            }
            if (ownerAddPropertyBtn) ownerAddPropertyBtn.addEventListener("click", (event) => {
                event.preventDefault();
                event.stopPropagation();
                // The modal controller is installed by the owner-flow repair below.
                // Use it when available; keep a direct fallback for slow mobile loads.
                if (typeof window.__gdOpenOwnerPropertyModal === "function") {
                    window.__gdOpenOwnerPropertyModal();
                    return;
                }
                const card = document.getElementById("ownerAddPropertyCard");
                if (card) {
                    card.classList.add("gd-property-modal-open");
                    document.body.classList.add("gd-property-modal-active");
                    setTimeout(() => document.getElementById("propertyTitle")?.focus(), 220);
                }
            });
        }

        /* =========================================================
           AUTH STATE LISTENER
           ========================================================= */

        supabaseClient.auth.onAuthStateChange(function (event, session) {
            if (window.__gdPasswordRecovery === true && event !== "SIGNED_OUT") {
                currentUser = session ? session.user : currentUser;
                setTimeout(() => showPasswordResetForm(), 0);
                return;
            }

            const urlLooksLikeRecovery =
                String(window.location.hash || "").toLowerCase().includes("type=recovery") ||
                new URLSearchParams(window.location.search).get("type") === "recovery" ||
                new URLSearchParams(window.location.search).get("reset") === "1" ||
                new URLSearchParams(window.location.search).has("code") ||
                String(window.location.hash || "").toLowerCase().includes("reset");

            if (event === "INITIAL_SESSION" && !urlLooksLikeRecovery) return;

            if (event === "PASSWORD_RECOVERY" || urlLooksLikeRecovery) {
                // Supabase consumes the recovery token and may clean the URL
                // before startApp() finishes. Keep a durable flag so the normal
                // landing-page initialization cannot overwrite the reset screen.
                window.__gdPasswordRecovery = true;
                currentUser = session ? session.user : null;
                passwordResetVerified = true;
                setTimeout(() => showPasswordResetForm(), 0);
                return;
            }

            currentUser = session ? session.user : null;
            setTimeout(() => updateAuthUI(), 0);
        });

        /* =========================================================
           START APPLICATION
           ========================================================= */

        async function handlePasswordRecoveryTokenHash() {
            const search = new URLSearchParams(window.location.search);
            const tokenHash = search.get("token_hash");
            const tokenType = String(search.get("type") || "").toLowerCase();

            if (!tokenHash || tokenType !== "recovery") return false;

            const resetMessage = document.getElementById("passwordResetMessage");
            const resetSection = document.getElementById("passwordResetSection");
            const loginSection = document.getElementById("loginSection");
            const landing = document.getElementById("loggedOutLanding");

            try {
                const { data, error } = await supabaseClient.auth.verifyOtp({
                    token_hash: tokenHash,
                    type: "recovery"
                });

                if (error || !data?.session) {
                    console.error("Password recovery token verification error:", error);
                    if (landing) landing.style.display = "none";
                    if (loginSection) loginSection.style.display = "block";
                    if (resetSection) resetSection.style.display = "none";
                    if (resetMessage) resetMessage.textContent = "This password-reset link is invalid or has already been used. Please request a new reset email.";
                    return true;
                }

                window.__gdPasswordRecovery = true;
                currentUser = data.session.user;
                passwordResetVerified = true;

                if (landing) landing.style.display = "none";
                if (loginSection) loginSection.style.display = "none";
                if (resetSection) resetSection.style.display = "block";
                preparePasswordResetForm();
                if (resetMessage) resetMessage.textContent = "Reset link verified. Enter your new password below.";

                // Remove the one-time token from the browser URL immediately
                // after successful verification.
                window.history.replaceState({}, document.title, window.location.origin + window.location.pathname);
                scrollToSection("passwordResetSection");
                return true;
            } catch (error) {
                console.error("Password recovery token verification exception:", error);
                if (loginSection) loginSection.style.display = "block";
                if (resetSection) resetSection.style.display = "none";
                if (resetMessage) resetMessage.textContent = "This password-reset link could not be verified. Please request a new reset email.";
                return true;
            }
        }

        async function handlePasswordRecoveryLink() {
            const hash = String(window.location.hash || "");
            const search = new URLSearchParams(window.location.search);
            const hashParams = new URLSearchParams(hash.replace(/^#/, ""));
            const recoveryType = String(hashParams.get("type") || search.get("type") || "").toLowerCase();
            const hasRecoveryTokens =
                recoveryType === "recovery" ||
                hashParams.has("access_token") ||
                search.has("code") ||
                search.get("reset") === "1" ||
                String(hashParams.get("reset") || "").toLowerCase() === "1" ||
                hashParams.has("reset");

            if (!hasRecoveryTokens) return false;

            const resetMessage = document.getElementById("passwordResetMessage");
            const resetSection = document.getElementById("passwordResetSection");
            const loginSection = document.getElementById("loginSection");
            const landing = document.getElementById("loggedOutLanding");

            // Show the dedicated reset screen immediately when our recovery
            // marker is present. Do not fall back to the normal login screen
            // while Supabase is still establishing the recovery session.
            if (landing) landing.style.display = "none";
            if (loginSection) loginSection.style.display = "none";
            if (resetSection) resetSection.style.display = "block";
            document.body.classList.add("gd-auth-page");
            if (resetMessage) resetMessage.textContent = "Verifying your password-reset link…";

            // Supabase is configured with detectSessionInUrl:true, so it
            // automatically consumes the implicit recovery hash and creates
            // the temporary recovery session. Do not manually exchange tokens.
            let session = null;
            let lastSessionError = null;

            // The hosted Supabase /verify endpoint can finish a recovery request
            // just before the browser app starts. Poll briefly for the resulting
            // session instead of racing it and falling back to the normal login.
            for (let attempt = 0; attempt < 16; attempt++) {
                const result = await supabaseClient.auth.getSession();
                lastSessionError = result.error || null;
                if (lastSessionError) break;
                if (result.data?.session) {
                    session = result.data.session;
                    break;
                }
                await new Promise(resolve => setTimeout(resolve, 500));
            }

            if (lastSessionError) {
                console.error("Password recovery session error:", lastSessionError);
                if (resetMessage) resetMessage.textContent = "We could not verify this reset session yet. Please open the newest reset email again.";
                return true;
            }

            if (!session) {
                if (resetMessage) resetMessage.textContent = "Reset link received, but no recovery session was created. Please open the reset email in the same browser where you requested it.";
                return true;
            }

            const data = { session };

            currentUser = data.session.user;
            passwordResetVerified = true;

            if (landing) landing.style.display = "none";
            if (loginSection) loginSection.style.display = "none";
            if (resetSection) resetSection.style.display = "block";
            preparePasswordResetForm();
            if (resetMessage) resetMessage.textContent = "Reset link verified. Enter your new password below.";

            // Do not remove the recovery hash before Supabase has consumed it.
            // After the session exists, clean the URL without reloading the page.
            setTimeout(() => {
                try {
                    const cleanUrl = window.location.origin + window.location.pathname;
                    window.history.replaceState({}, document.title, cleanUrl);
                } catch (e) {
                    console.warn("Could not clean recovery URL:", e);
                }
            }, 300);

            scrollToSection("passwordResetSection");
            return true;
        }

        async function startApp() {
            console.log("GharDekho Renters starting...");

            document.body.classList.remove("gd-auth-page", "gd-authenticated", "gd-owner-mode", "gd-renter-mode");
            const initialLanding = document.getElementById("loggedOutLanding");
            const initialLogin = document.getElementById("loginSection");
            const initialPasswordReset = document.getElementById("passwordResetSection");

            // Preserve a direct #login route. Previously startup always reset
            // __gdAuthRequested and removed #login, so the landing page came
            // back even when the browser was already on the login URL.
            const initialLoginHash = window.location.hash.toLowerCase() === "#login";
            window.__gdAuthRequested = initialLoginHash;
            if (initialLoginHash) {
                const savedDestination = sessionStorage.getItem("gd_login_destination");
                const savedRole = sessionStorage.getItem("gd_pending_login_role");
                if (savedDestination === "admin") {
                    window.__gdAdminLoginRequested = true;
                    pendingLoginRole = "admin";
                    activeRole = "admin";
                } else {
                    pendingLoginRole = savedRole === "owner" ? "owner" : "renter";
                    activeRole = pendingLoginRole;
                }
            }

            const initialSearchParams = new URLSearchParams(window.location.search);

            // Do not infer password recovery from a previous "Forgot password" click.
            // Supabase's actual recovery callback (type=recovery / code / token_hash)
            // is the only signal allowed to open the new-password screen.

            const recoveryInUrl =
                String(window.location.hash || "").toLowerCase().includes("type=recovery") ||
                initialSearchParams.get("type") === "recovery" ||
                initialSearchParams.has("code") ||
                (initialSearchParams.get("type") === "recovery" && initialSearchParams.has("token_hash")) ||
                String(window.location.hash || "").toLowerCase().includes("reset") ||
                window.__gdPasswordRecovery === true;

            // Never strip #login during startup. It is a real client-side
            // route used by the landing-page login buttons.
            // Password-recovery URLs are handled separately below.

            // Never initialize the ordinary home page over a password-recovery session.
            if (initialLanding) initialLanding.style.display = "none";
            if (initialLogin) initialLogin.style.display = "none";
            if (initialPasswordReset) initialPasswordReset.style.display = "none";

            setupEventListeners();

            // DIRECT ADMIN ROUTE: handle /admin and /admin/ before the normal
            // renter/owner route can render. This keeps Admin Login authoritative.
            const directAdminRoute =
                window.__gdAdminHardRoute === true ||
                window.location.pathname.replace(/\/+$/, "") === "/admin" ||
        window.location.pathname.replace(/\/+$/, "") === "/admin/control" || window.location.pathname.replace(/\/+$/, "") === "/admin/control.html" ||
                new URLSearchParams(window.location.search).get("admin") === "1";

            if (directAdminRoute) {
                // ADMIN STARTUP ISOLATION:
                // Restore the admin destination before any generic auth UI
                // code runs. This prevents a persisted admin session from
                // being interpreted as a Renter/Owner session during refresh.
                window.__gdAdminLoginRequested = true;
                activeRole = "admin";
                pendingLoginRole = "admin";
                sessionStorage.setItem("gd_login_destination", "admin");
                sessionStorage.setItem("gd_pending_login_role", "admin");
                sessionStorage.setItem("gd_active_role", "admin");
                localStorage.setItem("gd_login_destination", "admin");
                localStorage.setItem("gd_active_role", "admin");

                // Render the Admin route FIRST. Do not call the generic
                // loadCurrentUser/updateAuthUI pipeline before the Admin UI is
                // visible; that pipeline can repaint the public landing page
                // during Supabase session restoration.
                openAdminLogin();

                // Restore the Supabase session in the background. If the
                // authorized admin session exists, immediately promote the
                // already-visible Admin screen to the Control Center.
                try {
                    await loadCurrentUser();

                    if (currentUser && isAdminAccount()) {
                        const { data: adminProfile } = await supabaseClient
                            .from("users")
                            .select("id,name,email,phone,role,roles")
                            .eq("id", currentUser.id)
                            .maybeSingle();

                        currentProfile = adminProfile || {
                            id: currentUser.id,
                            name: currentUser.email || "Admin",
                            email: currentUser.email || "",
                            phone: null,
                            role: "admin",
                            roles: ["admin"]
                        };

                        activeRole = "admin";
                        pendingLoginRole = "admin";
                        sessionStorage.setItem("gd_login_destination", "admin");
                        sessionStorage.setItem("gd_pending_login_role", "admin");
                        sessionStorage.setItem("gd_active_role", "admin");

                        if (typeof showAdminDashboard === "function") {
                            await showAdminDashboard();
                        } else {
                            setRoleSpecificUI("admin");
                            const dashboard = document.getElementById("dashboardSection");
                            const loginSection = document.getElementById("loginSection");
                            if (loginSection) loginSection.style.setProperty("display","none","important");
                            if (dashboard) dashboard.style.setProperty("display","block","important");
                            await renderActiveDashboard();
                        }
                    }
                } catch (adminRestoreError) {
                    console.error("Admin session restore failed:", adminRestoreError);
                    // Stay on the Admin Login screen. Never fall back to public
                    // homepage for an Admin route.
                    openAdminLogin();
                }

                console.log("GharDekho Admin route ready.");
                return;
            }

            // A normal public login route can never inherit a stale Admin mode.
            window.__gdAdminLoginRequested = false;
            sessionStorage.removeItem("gd_login_destination");
            if (sessionStorage.getItem("gd_pending_login_role") === "admin") {
                sessionStorage.removeItem("gd_pending_login_role");
            }
            if (sessionStorage.getItem("gd_active_role") === "admin") {
                sessionStorage.removeItem("gd_active_role");
            }

            const tokenHashRecovery = await handlePasswordRecoveryTokenHash();
            const handledRecovery = tokenHashRecovery || await handlePasswordRecoveryLink();

            // If the URL was already consumed/cleaned, wait for the recovery
            // session before allowing the normal login flow to render.
            // Give Supabase Auth a short window to emit PASSWORD_RECOVERY and
            // establish the recovery session before normal auth UI can render.
            if (recoveryInUrl && !handledRecovery && window.__gdPasswordRecovery !== true) {
                await new Promise(resolve => setTimeout(resolve, 900));
                if (window.__gdPasswordRecovery !== true) {
                    const recoverySession = await supabaseClient.auth.getSession();
                    if (recoverySession.data?.session) {
                        window.__gdPasswordRecovery = true;
                        currentUser = recoverySession.data.session.user;
                        passwordResetVerified = true;
                        showPasswordResetForm();
                    }
                }
            }

            // PASSWORD_RECOVERY can arrive through onAuthStateChange after the
            // URL has already been cleaned by Supabase. In that case the event
            // handler has already opened the form; do not replace it with home UI.
            if (window.__gdPasswordRecovery === true || recoveryInUrl) {
                await Promise.allSettled([handledRecovery ? Promise.resolve() : loadCurrentUser()]);
            } else {
                // Do not preload the public property inventory. Renters see
                // results only after they explicitly submit a search.
                await Promise.allSettled([
                    handledRecovery ? Promise.resolve() : loadCurrentUser()
                ]);
            }

            // Final route guard: after Supabase finishes restoring the session,
            // enforce the same state one last time. This prevents the logged-out
            // landing page from repainting over an authenticated renter after a
            // #login navigation/auth-state race.
            if (!handledRecovery && initialLoginHash) {
                if (currentUser) {
                    const requestedDestination =
                        sessionStorage.getItem("gd_login_destination") ||
                        sessionStorage.getItem("gd_pending_login_role") ||
                        pendingLoginRole ||
                        "renter";
                    const destinationRole = requestedDestination === "owner" ? "owner" : "renter";

                    activeRole = destinationRole;
                    pendingLoginRole = destinationRole;
                    sessionStorage.setItem("gd_active_role", destinationRole);
                    sessionStorage.setItem("gd_pending_login_role", destinationRole);

                    setRoleSpecificUI(destinationRole);
                    const landing = document.getElementById("loggedOutLanding");
                    const loginSection = document.getElementById("loginSection");
                    const homeSection = document.getElementById("homeSection");
                    const propertiesSection = document.getElementById("propertiesSection");
                    const dashboardSection = document.getElementById("dashboardSection");

                    if (landing) landing.style.display = "none";
                    if (loginSection) loginSection.style.display = "none";
                    if (dashboardSection) dashboardSection.style.display = "block";

                    // IMPORTANT: a renter must land directly on the Renter Dashboard.
                    // The public landing/search pages are NOT part of the authenticated
                    // renter home screen. They are opened only through Find a Home /
                    // Explore Nearby after the renter explicitly asks for discovery.
                    if (homeSection) homeSection.style.display = "none";
                    if (propertiesSection) propertiesSection.style.display = "none";
                    document.body.classList.remove("gd-renter-explore-mode");

                    await renderActiveDashboard();
                    if (destinationRole === "renter") {
                        document.body.classList.add("gd-authenticated","gd-renter-mode");
                        document.body.classList.remove("gd-renter-explore-mode","gd-renter-find-page-open");
                        const renterLanding=document.getElementById("loggedOutLanding");
                        const renterHome=document.getElementById("homeSection");
                        const renterProperties=document.getElementById("propertiesSection");
                        if(renterLanding) renterLanding.style.display="none";
                        if(renterHome) renterHome.style.display="none";
                        if(renterProperties) renterProperties.style.display="none";
                        document.getElementById("dashboardSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }
                } else {
                    openLoginAs(pendingLoginRole);
                }
            }

            const propertyId = new URLSearchParams(window.location.search).get("property");
            if (propertyId && !handledRecovery) {
                await openPropertyDetails(propertyId);
            }

            console.log("GharDekho Renters ready.");
        }

        window.addEventListener("error", event => {
            console.error("Unhandled GharDekho Renters error:", event.error || event.message);
        });
        window.addEventListener("unhandledrejection", event => {
            console.error("Unhandled GharDekho Renters promise rejection:", event.reason);
        });

        updateStayTypeFields();
        protectAuthInputsFromBrowserAutofill();
        protectSearchInputsFromBrowserAutofill();
        startApp();
