/* GharDekho Renter Account — mobile-first account home.
 * Reuses the current renter profile editor, rental RPC, saved-property flow
 * and verified rent-payment screens. No new database access rules are added.
 */
(function () {
  "use strict";

  var PAGE_ID = "gdRenterAccountPage";
  var state = { active: false, view: "overview", moved: new Map(), loadToken: 0, bound: false };

  function byId(id) { return document.getElementById(id); }
  function text(id, value) {
    var node = byId(id);
    if (node) node.textContent = value == null || value === "" ? "—" : String(value);
  }
  function renterUser() {
    return typeof currentUser !== "undefined" && currentUser &&
      typeof activeRole !== "undefined" &&
      ["renter", "tenant"].indexOf(String(activeRole || "").toLowerCase()) >= 0 &&
      document.body.classList.contains("gd-renter-mode") &&
      !document.body.classList.contains("gd-owner-mode") &&
      !document.body.classList.contains("gd-admin-mode");
  }
  function db() {
    return typeof supabaseClient !== "undefined" ? supabaseClient : null;
  }
  function profile() {
    return typeof currentProfile !== "undefined" && currentProfile ? currentProfile : {};
  }
  function safeDate(value) {
    if (!value) return "—";
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  }
  function money(value) {
    var amount = Number(value);
    if (!Number.isFinite(amount)) return "—";
    return new Intl.NumberFormat("en-IN", {
      style: "currency", currency: "INR", maximumFractionDigits: 0
    }).format(amount);
  }
  function initials(name) {
    var words = String(name || "GharDekho Renter").trim().split(/\s+/).filter(Boolean);
    return words.slice(0, 2).map(function (part) { return part.charAt(0).toUpperCase(); }).join("") || "G";
  }

  function markup() {
    return [
      '<section id="gdRenterAccountPage" class="gdr-account-page" aria-label="My renter account" hidden>',
      '  <div class="gdr-account-topline">',
      '    <div><span class="gdr-account-eyebrow">YOUR GHARDEKHO SPACE</span><h2>My Account</h2><p>Everything about your rental, payments and personal details.</p></div>',
      '    <button type="button" class="gdr-account-dashboard-button" data-gdr-account-exit>← Dashboard</button>',
      '  </div>',
      '  <div id="gdRenterAccountOverview" class="gdr-account-overview">',
      '    <section class="gdr-account-identity-card">',
      '      <div class="gdr-account-avatar" id="gdAccountAvatar" aria-hidden="true">G</div>',
      '      <div class="gdr-account-identity-copy"><span class="gdr-account-role">RENTER ACCOUNT</span><h3 id="gdAccountName">Your account</h3><p id="gdAccountEmail">Contact email not added</p></div>',
      '      <span class="gdr-account-live-dot" aria-label="Signed in"></span>',
      '    </section>',
      '    <div class="gdr-account-stat-grid" aria-label="Account summary">',
      '      <article class="gdr-account-stat-card"><span class="gdr-account-stat-icon">⌂</span><small>MY PROPERTY</small><strong id="gdAccountPropertySummary">Checking…</strong><span id="gdAccountPropertyMeta">Rental status</span></article>',
      '      <article class="gdr-account-stat-card gdr-account-stat-payment"><span class="gdr-account-stat-icon">₹</span><small>MY PAYMENTS</small><strong id="gdAccountPaymentSummary">Checking…</strong><span id="gdAccountPaymentMeta">Latest payment</span></article>',
      '      <article class="gdr-account-stat-card gdr-account-stat-saved"><span class="gdr-account-stat-icon">♡</span><small>SAVED HOMES</small><strong id="gdAccountSavedSummary">—</strong><span>Private to your account</span></article>',
      '    </div>',
      '    <section class="gdr-account-panel">',
      '      <div class="gdr-account-section-heading"><div><span>PERSONAL INFORMATION</span><h3>Contact details</h3><p>Keep your details up to date so owners can reach you.</p></div><button type="button" class="gdr-account-edit-button" data-gdr-account-edit>✎ Edit</button></div>',
      '      <div class="gdr-account-detail-grid">',
      '        <div class="gdr-account-detail"><span>Full name</span><strong id="gdAccountDetailName">—</strong></div>',
      '        <div class="gdr-account-detail"><span>Contact email</span><strong id="gdAccountDetailEmail">—</strong></div>',
      '        <div class="gdr-account-detail"><span>Mobile number</span><strong id="gdAccountDetailPhone">—</strong></div>',
      '        <div class="gdr-account-detail"><span>Account type</span><strong>Renter</strong></div>',
      '        <div class="gdr-account-detail"><span>Member since</span><strong id="gdAccountMemberSince">—</strong></div>',
      '      </div>',
      '      <p class="gdr-account-contact-note">These are your GharDekho contact details. Your sign-in credentials remain protected.</p>',
      '    </section>',
      '    <section class="gdr-account-panel">',
      '      <div class="gdr-account-section-heading"><div><span>YOUR ACTIVITY</span><h3>Rental dashboard</h3><p>Open a section to see its complete details.</p></div></div>',
      '      <div class="gdr-account-actions">',
      '        <button type="button" class="gdr-account-action" data-gdr-account-view="property"><span class="gdr-account-action-icon">⌂</span><span><strong>My Property</strong><small>Current home, rent, owner and move-out details</small><em id="gdAccountPropertyActionMeta">View your tenancy</em></span><span class="gdr-account-arrow">›</span></button>',
      '        <button type="button" class="gdr-account-action" data-gdr-account-view="payments"><span class="gdr-account-action-icon gdr-account-action-blue">₹</span><span><strong>My Payments</strong><small>Monthly bill, UPI details and payment history</small><em id="gdAccountPaymentActionMeta">View rent and receipts</em></span><span class="gdr-account-arrow">›</span></button>',
      '        <button type="button" class="gdr-account-action" data-gdr-account-view="saved"><span class="gdr-account-action-icon gdr-account-action-coral">♡</span><span><strong>Saved Properties</strong><small>Your favourite homes and saved listings</small><em id="gdAccountSavedActionMeta">View saved homes</em></span><span class="gdr-account-arrow">›</span></button>',
      '        <button type="button" class="gdr-account-action gdr-account-query-action" data-gdr-account-view="queries"><span class="gdr-account-action-icon gdr-account-action-query">⚑</span><span><strong>My Queries</strong><small>Report property issues and track owner replies</small><em id="gdAccountQueryActionMeta">View your property support requests</em></span><span class="gdr-account-arrow">›</span></button>',
      '      </div>',
      '    </section>',
      '    <section class="gdr-account-security-card">',
      '      <div><span>ACCOUNT SECURITY</span><strong>Password & sign-in</strong><p>Update your password using the secure account editor.</p></div>',
      '      <button type="button" data-gdr-account-security>Manage</button>',
      '    </section>',
      '    <button type="button" class="gdr-account-logout" data-gdr-account-logout><span>↪</span> Log out of GharDekho</button>',
      '    <p class="gdr-account-footer-note">Your personal rental information is visible only to your signed-in account under GharDekho access controls.</p>',
      '  </div>',
      '  <section id="gdRenterAccountSubview" class="gdr-account-subview" hidden>',
      '    <button type="button" class="gdr-account-back-button" data-gdr-account-back>← Back to My Account</button>',
      '    <div class="gdr-account-subview-heading"><span id="gdAccountSubviewKicker">YOUR ACCOUNT</span><h3 id="gdAccountSubviewTitle">Account details</h3><p id="gdAccountSubviewDescription">View your information below.</p></div>',
      '    <div id="gdRenterAccountSubviewMount"></div>',
      '  </section>',
      '</section>'
    ].join("");
  }

  function mount() {
    var root = byId("renterDashboard");
    if (!root) return false;
    if (!byId(PAGE_ID)) root.insertAdjacentHTML("beforeend", markup());
    if (state.bound) return true;
    var page = byId(PAGE_ID);
    if (!page) return false;

    page.addEventListener("click", function (event) {
      var target = event.target && event.target.closest ? event.target.closest("button") : null;
      if (!target) return;
      if (target.hasAttribute("data-gdr-account-exit")) {
        event.preventDefault();
        exitAccount();
        return;
      }
      if (target.hasAttribute("data-gdr-account-edit")) {
        event.preventDefault();
        openProfileEditor(false);
        return;
      }
      if (target.hasAttribute("data-gdr-account-security")) {
        event.preventDefault();
        openProfileEditor(true);
        return;
      }
      if (target.hasAttribute("data-gdr-account-logout")) {
        event.preventDefault();
        exitAccount();
        if (typeof logoutUser === "function") logoutUser();
        return;
      }
      if (target.hasAttribute("data-gdr-account-back")) {
        event.preventDefault();
        returnToOverview();
        return;
      }
      var viewButton = target.closest("[data-gdr-account-view]");
      if (viewButton) {
        event.preventDefault();
        openSubview(viewButton.getAttribute("data-gdr-account-view"));
        return;
      }
      if (target.closest("#renterSavedPropertiesSection") &&
          target.matches(".saved-details-btn,.view-property-btn,[data-id]")) {
        // Let the existing property-details flow continue on the normal page.
        exitAccount();
      }
      if (target.hasAttribute("data-rental-close")) {
        // The rental suite closes its own panel first; then restore it to the
        // dashboard and return the renter to the Account overview.
        window.setTimeout(returnToOverview, 0);
      }
    });

    state.bound = true;
    return true;
  }

  function fillContactDetails() {
    var p = profile();
    var user = typeof currentUser !== "undefined" && currentUser ? currentUser : {};
    var metadata = user.user_metadata || {};
    var name = p.name || metadata.name || metadata.full_name || "GharDekho renter";
    var email = p.email || user.email || "Contact email not added";
    var phone = p.phone || metadata.phone || "Mobile number not added";
    text("gdAccountName", name);
    text("gdAccountEmail", email);
    text("gdAccountDetailName", name);
    text("gdAccountDetailEmail", email);
    text("gdAccountDetailPhone", phone);
    text("gdAccountMemberSince", safeDate(user.created_at || p.created_at));
    var avatar = byId("gdAccountAvatar");
    if (avatar) avatar.textContent = initials(name);
  }

  function setRentalSummary(rental) {
    if (rental) {
      var propertyName = rental.title || rental.name || "Your current home";
      text("gdAccountPropertySummary", propertyName);
      text("gdAccountPropertyMeta", [rental.address || rental.location, rental.rent ? money(rental.rent) + " / month" : ""].filter(Boolean).join(" · ") || "Active tenancy");
      text("gdAccountPropertyActionMeta", propertyName + (rental.rent ? " · " + money(rental.rent) + " / month" : ""));
    } else {
      text("gdAccountPropertySummary", "No active home");
      text("gdAccountPropertyMeta", "Explore homes to get started");
      text("gdAccountPropertyActionMeta", "No active tenancy yet · Explore available homes");
    }
  }

  async function refreshSummary() {
    fillContactDetails();
    var client = db();
    var user = typeof currentUser !== "undefined" && currentUser ? currentUser : null;
    if (!client || !user || !user.id) return;
    var token = ++state.loadToken;

    var rentalTask = client.rpc("get_my_current_rental_details");
    var savedTask = client.from("saved_properties")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    var paymentTask = client.from("rent_payment_records")
      .select("id,status,total_amount,billing_period,created_at")
      .eq("renter_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    var results = await Promise.allSettled([rentalTask, savedTask, paymentTask]);
    if (token !== state.loadToken || !state.active) return;

    var rentalResult = results[0];
    if (rentalResult.status === "fulfilled" && !rentalResult.value.error) {
      var data = rentalResult.value.data;
      var rental = Array.isArray(data) ? (data[0] || null) : data;
      state.rental = rental;
      setRentalSummary(rental);
    } else {
      text("gdAccountPropertySummary", "Unavailable");
      text("gdAccountPropertyMeta", "Please open My Property to retry");
      text("gdAccountPropertyActionMeta", "Tap to check your rental details");
    }

    var savedResult = results[1];
    if (savedResult.status === "fulfilled" && !savedResult.value.error) {
      var count = Number(savedResult.value.count || 0);
      text("gdAccountSavedSummary", String(count));
      text("gdAccountSavedActionMeta", count + (count === 1 ? " saved home" : " saved homes"));
    } else {
      text("gdAccountSavedSummary", "—");
      text("gdAccountSavedActionMeta", "Open to refresh saved homes");
    }

    var paymentResult = results[2];
    if (paymentResult.status === "fulfilled" && !paymentResult.value.error && paymentResult.value.data) {
      var payment = paymentResult.value.data;
      var status = String(payment.status || "pending").replaceAll("_", " ");
      status = status.charAt(0).toUpperCase() + status.slice(1);
      text("gdAccountPaymentSummary", status);
      text("gdAccountPaymentMeta", money(payment.total_amount) + " · " + safeDate(payment.billing_period));
      text("gdAccountPaymentActionMeta", "Latest: " + status + (payment.total_amount ? " · " + money(payment.total_amount) : ""));
    } else if (paymentResult.status === "fulfilled" && !paymentResult.value.error) {
      text("gdAccountPaymentSummary", "No payments");
      text("gdAccountPaymentMeta", "No submissions recorded yet");
      text("gdAccountPaymentActionMeta", "View your monthly bill and payment options");
    } else {
      text("gdAccountPaymentSummary", "View bills");
      text("gdAccountPaymentMeta", "Open payment history");
      text("gdAccountPaymentActionMeta", "Open to check payment details");
    }
  }

  function rememberAndMove(node, mountPoint) {
    if (!node || !mountPoint) return false;
    if (!state.moved.has(node)) {
      state.moved.set(node, {
        parent: node.parentNode,
        next: node.nextSibling,
        hidden: !!node.hidden
      });
    }
    mountPoint.appendChild(node);
    node.hidden = false;
    return true;
  }

  function restoreDashboardPanels() {
    restoreMovedNodes();
    var saved = byId("renterSavedPropertiesSection");
    // The rental suite hides Saved Properties while a tenancy or payment
    // detail panel is open. Restore the dashboard's normal saved section
    // visibility before returning to its overview or another nav destination.
    if (saved) saved.hidden = false;
  }

  function restoreMovedNodes() {
    state.moved.forEach(function (location, node) {
      if (location.parent) {
        if (location.next && location.next.parentNode === location.parent) {
          location.parent.insertBefore(node, location.next);
        } else {
          location.parent.appendChild(node);
        }
      }
      node.hidden = location.hidden;
    });
    state.moved.clear();
  }

  function showSubview(title, description, kicker) {
    var overview = byId("gdRenterAccountOverview");
    var subview = byId("gdRenterAccountSubview");
    var mountPoint = byId("gdRenterAccountSubviewMount");
    if (overview) overview.hidden = true;
    if (subview) subview.hidden = false;
    if (mountPoint) mountPoint.replaceChildren();
    text("gdAccountSubviewTitle", title);
    text("gdAccountSubviewDescription", description);
    text("gdAccountSubviewKicker", kicker || "YOUR GHARDEKHO ACCOUNT");
    state.view = title;
  }

  function openSubview(view) {
    var mountPoint = byId("gdRenterAccountSubviewMount");
    if (!mountPoint) return;
    if (view === "queries") {
      showSubview("My Queries", "Track the problems you report and every reply from your property owner.", "PROPERTY SUPPORT");
      mountPoint.innerHTML = '<div id="gdrRenterAccountQueryMount"></div>';
      if (window.GDRRenterQuerySystem && typeof window.GDRRenterQuerySystem.renderMyQueries === "function") {
        window.GDRRenterQuerySystem.renderMyQueries(byId("gdrRenterAccountQueryMount"));
      } else {
        mountPoint.textContent = "Your query workspace is loading. Please try again in a moment.";
      }
      return;
    }
    var config = {
      property: {
        title: "My Property",
        description: "Your current home, rental details, owner contact and move-out notice.",
        kicker: "YOUR CURRENT TENANCY",
        panel: "gdrRenterHomePanel",
        action: "gdrRenterHomeAction"
      },
      payments: {
        title: "My Payments",
        description: "Review your monthly bill, payment instructions, submitted screenshots and verification status.",
        kicker: "RENT & PAYMENT HISTORY",
        panel: "gdrRenterPaymentsPanel",
        action: "gdrRenterPaymentsAction"
      },
      saved: {
        title: "Saved Properties",
        description: "The homes you have saved are kept with your renter account.",
        kicker: "YOUR FAVOURITES",
        panel: "renterSavedPropertiesSection",
        action: "renterSavedPropertiesBtn"
      }
    }[view];
    if (!config) return;
    showSubview(config.title, config.description, config.kicker);

    var panel = byId(config.panel);
    if (!panel) {
      mountPoint.textContent = "This section is still loading. Please go back and try again.";
      return;
    }
    rememberAndMove(panel, mountPoint);

    if (view === "saved") {
      panel.hidden = false;
      var savedAction = byId(config.action);
      if (savedAction) savedAction.click();
    } else {
      var action = byId(config.action);
      if (action) {
        action.click();
        var closeButton = panel.querySelector("[data-rental-close]");
        if (closeButton) closeButton.textContent = "← Back to My Account";
      } else {
        panel.hidden = false;
        mountPoint.insertAdjacentHTML("afterbegin", '<p class="gdr-account-inline-notice">Your rental section is loading. Please try again in a moment.</p>');
      }
    }
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function returnToOverview() {
    ["gdrRenterHomePanel", "gdrRenterPaymentsPanel"].forEach(function (id) {
      var panel = byId(id);
      if (panel && state.moved.has(panel)) panel.hidden = true;
    });
    restoreDashboardPanels();
    var overview = byId("gdRenterAccountOverview");
    var subview = byId("gdRenterAccountSubview");
    if (overview) overview.hidden = false;
    if (subview) subview.hidden = true;
    state.view = "overview";
    refreshSummary();
    var page = byId(PAGE_ID);
    if (page) page.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function exitAccount() {
    if (!state.active) return;
    state.loadToken++;
    ["gdrRenterHomePanel", "gdrRenterPaymentsPanel"].forEach(function (id) {
      var panel = byId(id);
      if (panel && state.moved.has(panel)) panel.hidden = true;
    });
    restoreDashboardPanels();
    var root = byId("renterDashboard");
    var page = byId(PAGE_ID);
    if (root) root.classList.remove("gdr-account-open");
    if (page) page.hidden = true;
    state.active = false;
    state.view = "overview";
    if (typeof window.gdSetMobileNavActive === "function") {
      window.gdSetMobileNavActive("home");
    }
  }

  function openProfileEditor(passwordOnly) {
    if (typeof openRenterProfileEditor === "function") {
      openRenterProfileEditor();
    } else {
      var fallback = byId("renterEditProfileBtn");
      if (fallback) fallback.click();
    }
    if (!passwordOnly) return;
    window.setTimeout(function () {
      var panel = byId("renterChangePasswordPanel");
      var toggle = document.querySelector("#renterProfileEditor .gd-change-password-toggle");
      if (panel && panel.hidden && toggle) toggle.click();
    }, 0);
  }

  function openAccount() {
    if (!renterUser() || !mount()) return false;
    var root = byId("renterDashboard");
    var page = byId(PAGE_ID);
    if (!root || !page) return false;
    restoreDashboardPanels();
    var dashboard = byId("dashboardSection");
    if (dashboard) {
      dashboard.style.display = "block";
      dashboard.setAttribute("aria-hidden", "false");
    }
    root.classList.add("gdr-account-open");
    page.hidden = false;
    state.active = true;
    state.view = "overview";
    var overview = byId("gdRenterAccountOverview");
    var subview = byId("gdRenterAccountSubview");
    if (overview) overview.hidden = false;
    if (subview) subview.hidden = true;
    fillContactDetails();
    refreshSummary();
    if (typeof window.gdSetMobileNavActive === "function") {
      window.gdSetMobileNavActive("account");
    }
    page.scrollIntoView({ behavior: "smooth", block: "start" });
    return true;
  }

  function bindMobileNavigation() {
    if (state.navBound) return;
    state.navBound = true;
    document.addEventListener("click", function (event) {
      var target = event.target && event.target.closest
        ? event.target.closest("#gdMobileNav [data-gd-nav], #gdMobileBottomNav [data-mobile-nav]")
        : null;
      if (!target) return;
      var destination = target.getAttribute("data-gd-nav") || target.getAttribute("data-mobile-nav");
      if (destination === "account" && renterUser()) {
        event.preventDefault();
        event.stopImmediatePropagation();
        openAccount();
        return;
      }
      if (state.active && destination !== "account") {
        // Restore the real dashboard DOM before the existing Home / Explore /
        // Saved mobile-nav handlers run.
        exitAccount();
      }
    }, true);
  }

  function bindProfileRefresh() {
    var editor = byId("renterProfileEditor");
    if (!editor || editor.dataset.gdrAccountRefreshBound === "1") return;
    editor.dataset.gdrAccountRefreshBound = "1";
    new MutationObserver(function () {
      if (!editor.classList.contains("active") && state.active) {
        fillContactDetails();
        refreshSummary();
      }
    }).observe(editor, { attributes: true, attributeFilter: ["class"] });
  }

  function initialize() {
    mount();
    bindMobileNavigation();
    bindProfileRefresh();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
  window.addEventListener("load", initialize, { once: true });
  window.GDRRenterAccount = {
    open: openAccount,
    close: exitAccount,
    refresh: refreshSummary
  };
})();