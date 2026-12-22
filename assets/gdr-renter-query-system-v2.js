(function () {
  "use strict";

  var BUCKET = "gdr-renter-query-attachments";
  var CATEGORIES = [
    "Plumbing Issues", "Electrical Problems", "Water Supply", "Cleaning & Maintenance",
    "Internet / Wi-Fi", "Furniture / Appliances", "Security Issues", "Property Damage",
    "Rent / Payment Related", "Other"
  ];
  var PRIORITIES = ["low", "medium", "high", "urgent"];
  var STATUS_LABELS = {
    new: "New", acknowledged: "Acknowledged", in_progress: "In progress",
    resolved: "Resolved", closed: "Closed"
  };
  var state = {
    uid: null,
    role: null,
    channel: null,
    syncTimer: null,
    observer: null,
    files: [],
    occupancies: [],
    ownerProfileId: null,
    ownerLinkUserId: null,
    ownerLinkPromise: null,
    ownerLinkReady: false,
    ownerHasLinkedRenters: false,
    ownerLinkCheckedAt: 0,
    ownerGateNotifiedUserId: null,
    renterLinkUserId: null,
    renterLinkPromise: null,
    renterLinkReady: false,
    renterLinkedOccupancies: [],
    renterLinkCheckedAt: 0,
    notifications: [],
    seenNotifications: new Set(),
    detailQueryId: null,
    detailRole: null,
    detailQuery: null,
    formBusy: false,
    ownerFilter: "open"
  };

  function $(selector, root) { return (root || document).querySelector(selector); }
  function $$(selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); }
  function el(id) { return document.getElementById(id); }
  function db() { return typeof supabaseClient !== "undefined" ? supabaseClient : window.supabaseClient || null; }
  function user() {
    if (typeof currentUser !== "undefined" && currentUser) return currentUser;
    return window.currentUser || null;
  }
  function activeRoleName() {
    if (typeof activeRole !== "undefined" && activeRole) return String(activeRole).toLowerCase();
    return String(window.activeRole || "").toLowerCase();
  }
  function isRenter() {
    return !!user() && ["renter", "tenant"].indexOf(activeRoleName()) >= 0 &&
      document.body.classList.contains("gd-renter-mode") &&
      !document.body.classList.contains("gd-owner-mode") &&
      !document.body.classList.contains("gd-admin-mode");
  }
  function isOwner() {
    return !!user() && activeRoleName() === "owner" &&
      document.body.classList.contains("gd-owner-mode") &&
      !document.body.classList.contains("gd-admin-mode");
  }
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }
  function dateTime(value) {
    if (!value) return "—";
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short"
    }) + " IST";
  }
  function dateOnly(value) {
    if (!value) return "—";
    var d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
  }
  function statusText(value) { return STATUS_LABELS[value] || String(value || "New").replaceAll("_", " "); }
  function propertyName(property) {
    return property && (property.title || property.name) || "Your property";
  }
  function toast(message, type) {
    var node = el("gdrQuerySystemToast");
    if (!node) {
      node = document.createElement("div");
      node.id = "gdrQuerySystemToast";
      node.className = "gdr-query-system-toast";
      node.setAttribute("role", "status");
      node.setAttribute("aria-live", "polite");
      document.body.appendChild(node);
    }
    node.className = "gdr-query-system-toast" + (type ? " is-" + type : "");
    node.textContent = message;
    node.hidden = false;
    window.clearTimeout(node._hideTimer);
    node._hideTimer = window.setTimeout(function () { node.hidden = true; }, 5200);
  }
  function addStyle() {
    if (el("gdrRenterQuerySystemStyles")) return;
    var link = document.createElement("link");
    link.id = "gdrRenterQuerySystemStyles";
    link.rel = "stylesheet";
    link.href = "/assets/gdr-renter-query-system-v2.css?v=20261222-query-system3";
    document.head.appendChild(link);
  }
  function uid() {
    return user() && user().id || null;
  }
  function randomId() {
    return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() :
      (Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
  }

  function removeRenterHomeQueryUi() {
    var host = el("gdrRenterHomeContent");
    var summary = el("gdrRenterHomeSummary");
    if (host && summary && summary.parentNode === host) {
      while (summary.firstChild) host.insertBefore(summary.firstChild, summary);
      summary.remove();
    }
    ["gdrRenterHomeQueryLauncher", "gdrRenterHomeQueryView"].forEach(function (id) {
      var node = el(id);
      if (node) node.remove();
    });
  }

  function mountRenterDashboard() {
    var oldLauncher = el("gdrRenterQueryLauncher");
    var oldPanel = el("gdrRenterQueryDashboardPanel");
    if (oldLauncher) oldLauncher.remove();
    if (oldPanel) oldPanel.remove();
    var accountAction = $('[data-gdr-account-view="queries"]');
    var allowed = isRenter() && state.renterLinkReady && state.renterLinkedOccupancies.length > 0;
    if (accountAction) accountAction.hidden = !allowed;
    if (!allowed) {
      removeRenterHomeQueryUi();
      return;
    }
    mountRenterHomeQueryLauncher();
  }

  function mountRenterHomeQueryLauncher() {
    if (!isRenter() || !state.renterLinkReady || !state.renterLinkedOccupancies.length) return;
    var host = el("gdrRenterHomeContent");
    if (!host || !$(".gdr-home-hero", host)) return;
    var summary = el("gdrRenterHomeSummary");
    if (!summary) {
      summary = document.createElement("div");
      summary.id = "gdrRenterHomeSummary";
      while (host.firstChild) summary.appendChild(host.firstChild);
      host.appendChild(summary);
    }
    if (!el("gdrRenterHomeQueryLauncher")) {
      var launch = document.createElement("section");
      launch.id = "gdrRenterHomeQueryLauncher";
      launch.className = "gdr-query-renter-launcher gdr-query-home-launcher";
      launch.innerHTML =
        '<div class="gdr-query-launcher-copy"><span class="gdr-query-eyebrow">NEED HELP WITH YOUR RENTAL?</span>' +
        '<strong>Something needs attention?</strong><small>Report a property issue to the owner linked to your active tenancy.</small></div>' +
        '<div class="gdr-query-launcher-actions"><button type="button" class="gdr-query-primary" data-gdr-query-report>⚠ REPORT A PROBLEM</button>' +
        '<button type="button" class="gdr-query-secondary" data-gdr-query-list>View My Queries</button></div>';
      host.appendChild(launch);
    }
    if (!el("gdrRenterHomeQueryView")) {
      var view = document.createElement("section");
      view.id = "gdrRenterHomeQueryView";
      view.className = "gdr-query-home-list-view";
      view.hidden = true;
      view.innerHTML =
        '<div class="gdr-query-page-head"><div><span class="gdr-query-eyebrow">PROPERTY SUPPORT</span><h3>My Queries</h3>' +
        '<p>Track your reported issues and the responses from your linked property owner.</p></div>' +
        '<button type="button" class="gdr-query-back" data-gdr-query-renter-back>← My Home</button></div>' +
        '<div class="gdr-query-list-toolbar"><span id="gdrRenterQueryHomeCount">Your submitted issues</span>' +
        '<button type="button" class="gdr-query-primary gdr-query-small" data-gdr-query-report>＋ Raise a Query</button></div>' +
        '<div id="gdrRenterHomeQueryList" class="gdr-query-card-list"><div class="gdr-query-empty">Loading your queries…</div></div>';
      host.appendChild(view);
    }
  }

  function mountOwnerCommandEntry() {
    var grid = $(".gdr-occ-grid", el("gdrOwnerCommandCenterHome") || document);
    if (!grid || el("gdrOwnerQueryCommandEntry")) return;
    var card = document.createElement("button");
    card.type = "button";
    card.id = "gdrOwnerQueryCommandEntry";
    card.className = "gdr-occ-card gdr-occ-teal gdr-owner-query-command-entry";
    card.setAttribute("data-gdr-owner-query-open", "");
    card.innerHTML =
      '<span class="gdr-occ-icon" aria-hidden="true">⚑</span>' +
      '<span class="gdr-occ-copy"><b>Renter Queries</b>' +
      '<small>Review property issues and reply to your tenants.</small>' +
      '<em><strong id="gdrOwnerQueryEntryCount">0</strong> unread notifications</em></span>' +
      '<span class="gdr-occ-arrow" aria-hidden="true">↗</span>' +
      '<span class="gdr-query-entry-badge" id="gdrOwnerQueryEntryBadge" hidden>0</span>';
    grid.appendChild(card);
  }

  function clearOwnerQueryWorkspace() {
    ["gdrOwnerQueryCommandEntry", "gdrOwnerQueryBell", "gdrOwnerQueriesPanel"].forEach(function (id) {
      var node = el(id);
      if (node) node.remove();
    });
  }

  function mountOwnerDashboard() {
    if (!isOwner()) {
      clearOwnerQueryWorkspace();
      return;
    }
    refreshOwnerLinkEligibility(false).then(function (allowed) {
      if (!isOwner()) return;
      if (!allowed) {
        clearOwnerQueryWorkspace();
        renderBell();
        return;
      }
      var dash = el("ownerDashboard");
      if (!dash) return;
      mountOwnerCommandEntry();
      if (!el("gdrOwnerQueriesPanel")) {
        var panel = document.createElement("section");
        panel.id = "gdrOwnerQueriesPanel";
        panel.className = "gdr-owner-queries-panel";
        panel.hidden = true;
        panel.innerHTML =
          '<div class="gdr-query-page-head"><div><span class="gdr-query-eyebrow">OWNER WORKSPACE</span><h2>Renter Queries</h2>' +
          '<p>Review renter reports, respond and update issue status.</p></div>' +
          '<button type="button" class="gdr-query-back" data-gdr-owner-query-back>← Back to Dashboard</button></div>' +
          '<div class="gdr-owner-query-toolbar"><span id="gdrOwnerQueryCount">Loading renter issues…</span>' +
          '<select id="gdrOwnerQueryFilter" aria-label="Filter renter queries"><option value="open">Open issues</option><option value="all">All queries</option>' +
          '<option value="urgent">Urgent priority</option><option value="resolved">Resolved / closed</option></select></div>' +
          '<div id="gdrOwnerQueryList" class="gdr-query-card-list"><div class="gdr-query-empty">Loading renter queries…</div></div>';
        dash.appendChild(panel);
      }
      mountOwnerBell();
      renderBell();
      if (state.ownerGateNotifiedUserId !== uid()) {
        state.ownerGateNotifiedUserId = uid();
        loadNotifications(true);
      }
    }).catch(function () {
      clearOwnerQueryWorkspace();
      renderBell();
    });
  }

  function mountOwnerBell() {
    var header = $(".dashboard-heading-actions", el("dashboardSection") || document);
    if (!header || el("gdrOwnerQueryBell")) return;
    var bell = document.createElement("button");
    bell.type = "button";
    bell.id = "gdrOwnerQueryBell";
    bell.className = "gdr-owner-query-bell";
    bell.setAttribute("aria-label", "Renter query notifications");
    bell.setAttribute("data-gdr-owner-query-bell", "");
    bell.setAttribute("aria-expanded", "false");
    bell.innerHTML = '<span aria-hidden="true">♧</span><b id="gdrOwnerQueryBellBadge" hidden>0</b>';
    var logout = $("#dashboardLogoutBtn", header);
    if (logout) header.insertBefore(bell, logout);
    else header.appendChild(bell);
  }

  function mountCommonOverlays() {
    if (!el("gdrRenterQueryModal")) {
      var form = document.createElement("div");
      form.id = "gdrRenterQueryModal";
      form.className = "gdr-query-overlay";
      form.hidden = true;
      form.innerHTML =
        '<section class="gdr-query-dialog gdr-query-form-dialog" role="dialog" aria-modal="true" aria-labelledby="gdrQueryFormTitle">' +
        '<header class="gdr-query-dialog-head"><div><span class="gdr-query-eyebrow">RENTER SUPPORT</span><h2 id="gdrQueryFormTitle">Report a Problem</h2>' +
        '<p>Your query will be sent to the owner of the selected rental.</p></div><button type="button" class="gdr-query-close" data-gdr-query-close aria-label="Close">×</button></header>' +
        '<form id="gdrRenterQueryForm" novalidate>' +
        '<label class="gdr-query-field"><span>Select your rented property</span><select id="gdrQueryOccupancy" required><option value="">Loading your rentals…</option></select>' +
        '<small id="gdrQueryPropertyHint">Only active rentals linked to your GharDekho account are shown.</small></label>' +
        '<label class="gdr-query-field"><span>Problem category</span><select id="gdrQueryCategory" required>' +
        '<option value="">Choose problem category</option>' +
        CATEGORIES.map(function (item) { return '<option value="' + esc(item) + '">' + esc(item) + '</option>'; }).join("") +
        '</select></label>' +
        '<div class="gdr-query-field"><span>Attach photos <small>(optional · up to 5)</small></span>' +
        '<div class="gdr-query-upload-actions"><button type="button" data-gdr-query-camera>▣ TAKE PHOTO</button><button type="button" data-gdr-query-gallery>▧ UPLOAD FROM GALLERY</button></div>' +
        '<input id="gdrQueryCameraInput" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden>' +
        '<input id="gdrQueryGalleryInput" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>' +
        '<div id="gdrQueryPhotoPreviews" class="gdr-query-photo-previews"></div><small>JPG, PNG or WEBP · maximum 8 MB each after compression.</small></div>' +
        '<label class="gdr-query-field"><span>Describe the problem</span><textarea id="gdrQueryDescription" rows="5" maxlength="5000" placeholder="Describe the problem in detail. Tell us what happened and when you noticed it..." required></textarea>' +
        '<small class="gdr-query-char-count" id="gdrQueryDescriptionCount">0 / 5000</small></label>' +
        '<label class="gdr-query-field"><span>Priority level</span><select id="gdrQueryPriority"><option value="low">Low</option><option value="medium" selected>Medium</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>' +
        '<p id="gdrQueryUrgentWarning" class="gdr-query-urgent-warning" hidden>Urgent issues are highlighted for the owner. For immediate danger or emergencies, contact local emergency services directly.</p>' +
        '<p id="gdrQueryFormMessage" class="gdr-query-form-message" role="status" aria-live="polite"></p>' +
        '<div class="gdr-query-form-actions"><button type="button" class="gdr-query-back" data-gdr-query-close>Cancel</button>' +
        '<button type="submit" id="gdrQuerySubmit" class="gdr-query-submit">SUBMIT QUERY</button></div>' +
        '</form></section></div>';
      document.body.appendChild(form);
    }
    if (!el("gdrQueryDetailModal")) {
      var detail = document.createElement("div");
      detail.id = "gdrQueryDetailModal";
      detail.className = "gdr-query-overlay";
      detail.hidden = true;
      detail.innerHTML = '<section class="gdr-query-dialog gdr-query-detail-dialog" role="dialog" aria-modal="true" aria-label="Query details">' +
        '<div id="gdrQueryDetailMount"><div class="gdr-query-empty">Loading query…</div></div></section>';
      document.body.appendChild(detail);
    }
    if (!el("gdrOwnerQueryNotificationPanel")) {
      var notifications = document.createElement("div");
      notifications.id = "gdrOwnerQueryNotificationPanel";
      notifications.className = "gdr-owner-query-notification-panel";
      notifications.hidden = true;
      document.body.appendChild(notifications);
    }
    if (!el("gdrOwnerQueryPopup")) {
      var popup = document.createElement("aside");
      popup.id = "gdrOwnerQueryPopup";
      popup.className = "gdr-owner-query-popup";
      popup.hidden = true;
      popup.setAttribute("role", "status");
      popup.setAttribute("aria-live", "polite");
      document.body.appendChild(popup);
    }
    if (!el("gdrQuerySystemToast")) {
      var notice = document.createElement("div");
      notice.id = "gdrQuerySystemToast";
      notice.className = "gdr-query-system-toast";
      notice.hidden = true;
      notice.setAttribute("role", "status");
      notice.setAttribute("aria-live", "polite");
      document.body.appendChild(notice);
    }
  }

  async function fetchOccupancies() {
    var client = db(), current = user();
    if (!client || !current || !current.id) return [];
    var result = await client.from("property_occupancies")
      .select("id,property_id,owner_id,occupied_at,renter_name")
      .eq("renter_id", current.id)
      .is("released_at", null)
      .order("occupied_at", { ascending: false });
    if (result.error) throw result.error;
    var rows = result.data || [];
    if (!rows.length) return [];
    var ids = rows.map(function (r) { return r.property_id; });
    var propertyResult = await client.from("properties")
      .select("id,owner_id,title,name,address,location,image_url,listing_type")
      .in("id", ids);
    if (propertyResult.error) throw propertyResult.error;
    var map = {};
    (propertyResult.data || []).forEach(function (p) { map[p.id] = p; });
    return rows.filter(function (r) {
      return !!r.owner_id && !!map[r.property_id] && map[r.property_id].owner_id === r.owner_id;
    }).map(function (r) {
      return Object.assign({}, r, { property: map[r.property_id] });
    });
  }

  function openForm(preferredOccupancyId) {
    if (!isRenter()) {
      toast("Sign in as the renter linked to this property to report an issue.", "warning");
      return;
    }
    mountCommonOverlays();
    var modal = el("gdrRenterQueryModal");
    var select = el("gdrQueryOccupancy");
    var hint = el("gdrQueryPropertyHint");
    var message = el("gdrQueryFormMessage");
    state.files.forEach(function (entry) { if (entry.preview) URL.revokeObjectURL(entry.preview); });
    state.files = [];
    renderPreviews();
    if (el("gdrRenterQueryForm")) el("gdrRenterQueryForm").reset();
    if (message) message.textContent = "";
    var previousSuccess = $(".gdr-query-success-state", el("gdrRenterQueryForm"));
    if (previousSuccess) previousSuccess.remove();
    var retryButton = $(".gdr-query-retry-notification", el("gdrRenterQueryForm"));
    if (retryButton) retryButton.remove();
    if (el("gdrQueryDescriptionCount")) el("gdrQueryDescriptionCount").textContent = "0 / 5000";
    if (el("gdrQueryUrgentWarning")) el("gdrQueryUrgentWarning").hidden = true;
    if (select) select.innerHTML = '<option value="">Loading your active rentals…</option>';
    modal.hidden = false;
    document.body.classList.add("gdr-query-modal-open");
    fetchOccupancies().then(function (occupancies) {
      state.occupancies = occupancies;
      if (!select) return;
      if (!occupancies.length) {
        select.innerHTML = '<option value="">No active GDR rental is linked to this account</option>';
        select.disabled = true;
        if (hint) hint.textContent = "Ask the property owner to link your GharDekho renter account to the active tenancy before raising a property query.";
        el("gdrQuerySubmit").disabled = true;
        return;
      }
      select.disabled = false;
      el("gdrQuerySubmit").disabled = false;
      select.innerHTML = '<option value="">Choose your rental</option>' + occupancies.map(function (r) {
        var p = r.property || {};
        var label = propertyName(p) + (p.address ? " · " + p.address : "");
        return '<option value="' + esc(r.id) + '">' + esc(label) + '</option>';
      }).join("");
      if (preferredOccupancyId && occupancies.some(function (r) { return r.id === preferredOccupancyId; })) {
        select.value = preferredOccupancyId;
      } else if (occupancies.length === 1) {
        select.value = occupancies[0].id;
      }
    }).catch(function (error) {
      if (select) select.innerHTML = '<option value="">Could not load your rentals</option>';
      if (message) message.textContent = error.message || "Your active rental details could not be loaded.";
    });
  }

  function closeForm() {
    var modal = el("gdrRenterQueryModal");
    if (modal) modal.hidden = true;
    document.body.classList.remove("gdr-query-modal-open");
  }

  function renderPreviews() {
    var target = el("gdrQueryPhotoPreviews");
    if (!target) return;
    target.innerHTML = state.files.map(function (entry, index) {
      return '<div class="gdr-query-photo-preview"><img src="' + esc(entry.preview) + '" alt="Problem photo ' + (index + 1) + '">' +
        '<button type="button" data-gdr-query-remove-file="' + index + '" aria-label="Remove photo ' + (index + 1) + '">×</button>' +
        '<small>' + esc(entry.file.name) + '</small></div>';
    }).join("");
  }

  async function compressImage(file) {
    var allowed = ["image/jpeg", "image/png", "image/webp"];
    if (!file || allowed.indexOf(file.type) < 0) throw new Error("Choose a JPG, PNG or WEBP image.");
    if (file.size > 20 * 1024 * 1024) throw new Error("Each original photo must be under 20 MB.");
    if (file.size <= 1800 * 1024) return file;
    if (typeof createImageBitmap !== "function") {
      if (file.size <= 8 * 1024 * 1024) return file;
      throw new Error("This browser cannot compress the selected large image. Choose a smaller photo.");
    }
    var bitmap = await createImageBitmap(file);
    var maxSide = 1600;
    var scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    var canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    var context = canvas.getContext("2d", { alpha: false });
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, "image/jpeg", 0.82); });
    if (!blob) throw new Error("The selected photo could not be compressed.");
    if (blob.size > 8 * 1024 * 1024) {
      blob = await new Promise(function (resolve) { canvas.toBlob(resolve, "image/jpeg", 0.68); });
    }
    if (!blob || blob.size > 8 * 1024 * 1024) throw new Error("This photo is too large after compression.");
    var baseName = String(file.name || "problem-photo").replace(/\.[^.]+$/, "");
    return new File([blob], baseName + ".jpg", { type: "image/jpeg", lastModified: Date.now() });
  }

  async function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    for (var i = 0; i < files.length; i++) {
      if (state.files.length >= 5) {
        toast("A maximum of 5 photos can be attached.", "warning");
        break;
      }
      try {
        var compressed = await compressImage(files[i]);
        state.files.push({ file: compressed, preview: URL.createObjectURL(compressed) });
      } catch (error) {
        toast(error.message || "A photo could not be added.", "error");
      }
    }
    renderPreviews();
  }

  function queryCard(query, property, attachmentUrl, ownerView) {
    var p = property || {};
    var priority = String(query.priority || "medium");
    var status = String(query.status || "new");
    return '<article class="gdr-query-card gdr-query-priority-' + esc(priority) + '">' +
      '<div class="gdr-query-card-top"><span class="gdr-query-code">' + esc(query.ticket_code) + '</span>' +
      '<span class="gdr-query-status gdr-query-status-' + esc(status) + '">' + esc(statusText(status)) + '</span></div>' +
      '<div class="gdr-query-card-body">' +
      (attachmentUrl ? '<img class="gdr-query-card-thumb" src="' + esc(attachmentUrl) + '" alt="Problem photo" loading="lazy">' : '') +
      '<div class="gdr-query-card-copy"><h3>' + esc(propertyName(p)) + '</h3>' +
      '<p>' + esc(query.category) + ' · <span class="gdr-query-priority-label">' + esc(priority.toUpperCase()) + ' priority</span></p>' +
      (ownerView ? '<p class="gdr-query-renter-name">Renter: ' + esc(query.renter_name || "GDR renter") + '</p>' : '') +
      '<p class="gdr-query-card-description">' + esc(query.description) + '</p>' +
      '<small>' + esc(dateTime(query.created_at)) + (p.address ? ' · ' + esc(p.address) : '') + '</small></div></div>' +
      '<button type="button" class="gdr-query-card-open" data-gdr-query-detail="' + esc(query.id) + '" data-gdr-query-view="' + (ownerView ? 'owner' : 'renter') + '">View query & conversation <span>→</span></button>' +
      '</article>';
  }

  async function getPropertiesMap(queries) {
    var ids = Array.from(new Set((queries || []).map(function (q) { return q.property_id; }).filter(Boolean)));
    if (!ids.length) return {};
    var result = await db().from("properties").select("id,title,name,address,location,image_url,listing_type").in("id", ids);
    if (result.error) throw result.error;
    var map = {};
    (result.data || []).forEach(function (p) { map[p.id] = p; });
    return map;
  }

  async function getFirstAttachmentMap(queries) {
    var ids = (queries || []).map(function (q) { return q.id; });
    if (!ids.length) return {};
    var result = await db().from("gdr_renter_query_attachments")
      .select("id,query_id,file_path").in("query_id", ids).order("created_at", { ascending: true });
    if (result.error) return {};
    var first = {};
    for (var i = 0; i < (result.data || []).length; i++) {
      var row = result.data[i];
      if (first[row.query_id]) continue;
      var signed = await db().storage.from(BUCKET).createSignedUrl(row.file_path, 3600);
      if (!signed.error && signed.data && signed.data.signedUrl) first[row.query_id] = signed.data.signedUrl;
    }
    return first;
  }

  async function loadQueries(role) {
    var current = user();
    if (!current || !current.id) return [];
    var request = db().from("gdr_renter_queries").select("*").order("created_at", { ascending: false }).limit(100);
    if (role === "owner") {
      if (!state.ownerProfileId) await loadOwnerProfile();
      if (!state.ownerProfileId) return [];
      request = request.eq("owner_id", state.ownerProfileId);
    } else {
      request = request.eq("renter_id", current.id);
    }
    var result = await request;
    if (result.error) throw result.error;
    return result.data || [];
  }

  async function renderMyQueries(mountPoint) {
    var target = mountPoint || el("gdrRenterHomeQueryList") || el("gdrRenterQueryDashboardList") || el("gdrRenterAccountQueryMount");
    if (!target) return;
    if (target.id === "gdrRenterAccountQueryMount") {
      target.innerHTML =
        '<div class="gdr-query-account-toolbar"><strong>Property support requests</strong>' +
        '<button type="button" class="gdr-query-primary gdr-query-small" data-gdr-query-report>＋ Raise a Query</button></div>' +
        '<div class="gdr-query-account-list"><div class="gdr-query-loading">Loading your submitted queries…</div></div>';
      target = $(".gdr-query-account-list", target);
    } else {
      target.innerHTML = '<div class="gdr-query-loading">Loading your submitted queries…</div>';
    }
    try {
      var queries = await loadQueries("renter");
      var props = await getPropertiesMap(queries);
      var photos = await getFirstAttachmentMap(queries);
      if (!queries.length) {
        target.innerHTML = '<div class="gdr-query-empty"><span>✓</span><strong>No queries yet</strong><p>When you report a problem with your rented property, its status and owner response will appear here.</p>' +
          '<button type="button" class="gdr-query-primary" data-gdr-query-report>REPORT A PROBLEM</button></div>';
      } else {
        target.innerHTML = queries.map(function (q) { return queryCard(q, props[q.property_id], photos[q.id], false); }).join("");
      }
      var count = el("gdrRenterQueryHomeCount") || el("gdrRenterQueryCount");
      if (count) count.textContent = queries.length + (queries.length === 1 ? " query submitted" : " queries submitted");
      var accountMeta = el("gdAccountQueryActionMeta");
      if (accountMeta) accountMeta.textContent = queries.length + (queries.length === 1 ? " submitted query" : " submitted queries");
    } catch (error) {
      target.innerHTML = '<div class="gdr-query-empty is-error">Your queries could not be loaded. ' + esc(error.message || "Please try again.") + '</div>';
    }
  }

  async function loadOwnerProfile() {
    if (state.ownerProfileId) return state.ownerProfileId;
    var current = user();
    if (!current || !current.id) return null;
    var result = await db().from("owners").select("id").eq("user_id", current.id).maybeSingle();
    if (result.error) throw result.error;
    state.ownerProfileId = result.data && result.data.id || null;
    return state.ownerProfileId;
  }

  async function refreshOwnerLinkEligibility(force) {
    var current = user();
    if (!isOwner() || !current || !current.id) {
      state.ownerLinkReady = false;
      state.ownerHasLinkedRenters = false;
      return false;
    }
    var id = current.id;
    if (!force && state.ownerLinkUserId === id) {
      if (state.ownerLinkPromise) return state.ownerLinkPromise;
      if (state.ownerLinkReady && Date.now() - state.ownerLinkCheckedAt < 30000) return state.ownerHasLinkedRenters;
    }
    state.ownerLinkUserId = id;
    state.ownerLinkReady = false;
    state.ownerHasLinkedRenters = false;
    state.ownerLinkPromise = (async function () {
      var ownerId = await loadOwnerProfile();
      if (!ownerId) return false;
      var result = await db().from("property_occupancies").select("id")
        .eq("owner_id", ownerId).not("renter_id", "is", null)
        .is("released_at", null).limit(1);
      if (result.error) throw result.error;
      return !!(result.data && result.data.length);
    })().then(function (allowed) {
      if (user() && user().id === id) {
        state.ownerHasLinkedRenters = allowed;
        state.ownerLinkReady = true;
        state.ownerLinkCheckedAt = Date.now();
      }
      state.ownerLinkPromise = null;
      return allowed;
    }).catch(function (error) {
      console.warn("GDR owner/renter link eligibility could not be checked:", error && error.message);
      if (user() && user().id === id) {
        state.ownerHasLinkedRenters = false;
        state.ownerLinkReady = true;
        state.ownerLinkCheckedAt = Date.now();
      }
      state.ownerLinkPromise = null;
      return false;
    });
    return state.ownerLinkPromise;
  }

  async function refreshRenterLinkEligibility(force) {
    var current = user();
    if (!isRenter() || !current || !current.id) {
      state.renterLinkReady = false;
      state.renterLinkedOccupancies = [];
      state.renterLinkPromise = null;
      return [];
    }
    var id = current.id;
    if (!force && state.renterLinkUserId === id) {
      if (state.renterLinkPromise) return state.renterLinkPromise;
      if (state.renterLinkReady && Date.now() - state.renterLinkCheckedAt < 30000) return state.renterLinkedOccupancies;
    }
    state.renterLinkUserId = id;
    state.renterLinkReady = false;
    state.renterLinkedOccupancies = [];
    state.renterLinkPromise = fetchOccupancies().then(function (rows) {
      if (user() && user().id === id) {
        state.renterLinkedOccupancies = rows;
        state.occupancies = rows;
        state.renterLinkReady = true;
        state.renterLinkCheckedAt = Date.now();
        mountRenterDashboard();
      }
      state.renterLinkPromise = null;
      return rows;
    }).catch(function (error) {
      console.warn("GDR renter/owner link eligibility could not be checked:", error && error.message);
      if (user() && user().id === id) {
        state.renterLinkedOccupancies = [];
        state.occupancies = [];
        state.renterLinkReady = true;
        state.renterLinkCheckedAt = Date.now();
        mountRenterDashboard();
      }
      state.renterLinkPromise = null;
      return [];
    });
    return state.renterLinkPromise;
  }

  async function renderOwnerQueries() {
    var target = el("gdrOwnerQueryList");
    if (!target) return;
    target.innerHTML = '<div class="gdr-query-loading">Loading renter queries…</div>';
    try {
      var queries = await loadQueries("owner");
      var filter = state.ownerFilter;
      if (filter === "open") queries = queries.filter(function (q) { return ["new", "acknowledged", "in_progress"].indexOf(q.status) >= 0; });
      if (filter === "urgent") queries = queries.filter(function (q) { return q.priority === "urgent"; });
      if (filter === "resolved") queries = queries.filter(function (q) { return ["resolved", "closed"].indexOf(q.status) >= 0; });
      var props = await getPropertiesMap(queries);
      var photos = await getFirstAttachmentMap(queries);
      if (!queries.length) {
        target.innerHTML = '<div class="gdr-query-empty"><span>✓</span><strong>No renter queries here</strong><p>New reports from your active GDR renters will appear in this workspace.</p></div>';
      } else {
        target.innerHTML = queries.map(function (q) { return queryCard(q, props[q.property_id], photos[q.id], true); }).join("");
      }
      var count = el("gdrOwnerQueryCount");
      if (count) count.textContent = queries.length + (queries.length === 1 ? " renter query" : " renter queries");
    } catch (error) {
      target.innerHTML = '<div class="gdr-query-empty is-error">Renter queries could not be loaded. ' + esc(error.message || "Please try again.") + '</div>';
    }
  }

  async function signedAttachments(queryId) {
    var result = await db().from("gdr_renter_query_attachments")
      .select("id,file_path,file_name,mime_type,file_size,created_at")
      .eq("query_id", queryId).order("created_at", { ascending: true });
    if (result.error) throw result.error;
    var rows = result.data || [];
    for (var i = 0; i < rows.length; i++) {
      var signed = await db().storage.from(BUCKET).createSignedUrl(rows[i].file_path, 3600);
      rows[i].url = !signed.error && signed.data ? signed.data.signedUrl : null;
    }
    return rows;
  }

  async function openQueryDetail(queryId, view, focusReply) {
    mountCommonOverlays();
    var modal = el("gdrQueryDetailModal"), mount = el("gdrQueryDetailMount");
    state.detailQueryId = queryId;
    state.detailRole = view || (isOwner() ? "owner" : "renter");
    modal.hidden = false;
    document.body.classList.add("gdr-query-modal-open");
    mount.innerHTML = '<div class="gdr-query-loading">Loading the full query and conversation…</div>';
    try {
      var queryResult = await db().from("gdr_renter_queries").select("*").eq("id", queryId).maybeSingle();
      if (queryResult.error) throw queryResult.error;
      if (!queryResult.data) throw new Error("This query is not available to your account.");
      var query = queryResult.data;
      var properties = await getPropertiesMap([query]);
      var property = properties[query.property_id] || {};
      var attachments = await signedAttachments(queryId);
      var messageResult = await db().from("gdr_renter_query_messages")
        .select("id,sender_id,message,created_at").eq("query_id", queryId).order("created_at", { ascending: true });
      if (messageResult.error) throw messageResult.error;
      var eventResult = await db().from("gdr_renter_query_events")
        .select("id,actor_role,event_type,old_status,new_status,note,created_at")
        .eq("query_id", queryId).order("created_at", { ascending: true });
      if (eventResult.error) throw eventResult.error;
      state.detailQuery = query;
      var currentId = uid();
      var isOwnerView = state.detailRole === "owner" && isOwner();
      var messages = messageResult.data || [];
      var events = eventResult.data || [];
      var images = attachments.map(function (item) {
        return item.url ? '<a href="' + esc(item.url) + '" target="_blank" rel="noopener"><img src="' + esc(item.url) + '" alt="' + esc(item.file_name) + '" loading="lazy"></a>' : "";
      }).join("");
      var messageHtml = messages.map(function (m) {
        var mine = m.sender_id === currentId;
        var sender = mine ? (isOwnerView ? "You · Owner" : "You · Renter") : (isOwnerView ? "Renter" : "Property Owner");
        return '<article class="gdr-query-message' + (mine ? " is-mine" : "") + '"><div><strong>' + sender + '</strong><small>' + esc(dateTime(m.created_at)) + '</small></div><p>' + esc(m.message) + '</p></article>';
      }).join("");
      var timeline = events.map(function (event) {
        var label = event.event_type === "query_submitted" ? "Query submitted" :
          event.event_type === "owner_notified" ? "Owner notified" :
          event.event_type === "status_changed" ? "Status changed to " + statusText(event.new_status) : "Message sent";
        return '<li><span></span><div><strong>' + esc(label) + '</strong><small>' + esc(dateTime(event.created_at)) + '</small>' +
          (event.note ? '<p>' + esc(event.note) + '</p>' : '') + '</div></li>';
      }).join("");
      var ownerControls = isOwnerView ?
        '<section class="gdr-query-owner-update"><h3>Update issue status</h3>' +
        '<label class="gdr-query-field"><span>Status</span><select id="gdrQueryDetailStatus">' +
        ['acknowledged','in_progress','resolved','closed'].map(function (s) {
          return '<option value="' + s + '"' + (query.status === s ? " selected" : "") + '>' + esc(statusText(s)) + '</option>';
        }).join("") + '</select></label>' +
        '<label class="gdr-query-field"><span>Resolution / progress note <small>(optional)</small></span><textarea id="gdrQueryResolutionNote" rows="3" maxlength="2000" placeholder="Add an update for the renter…">' + esc(query.owner_resolution_note || "") + '</textarea></label>' +
        '<button type="button" class="gdr-query-update-button" data-gdr-query-update-status>Save status update</button></section>' : "";
      mount.innerHTML =
        '<header class="gdr-query-dialog-head"><div><span class="gdr-query-eyebrow">' + (isOwnerView ? "OWNER WORKSPACE" : "YOUR RENTAL SUPPORT") +
        '</span><h2>' + esc(query.ticket_code) + '</h2><p>' + esc(propertyName(property)) + (property.address ? " · " + esc(property.address) : "") +
        '</p></div><button type="button" class="gdr-query-close" data-gdr-query-detail-close aria-label="Close">×</button></header>' +
        '<div class="gdr-query-detail-scroll"><div class="gdr-query-detail-facts">' +
        '<div><small>CATEGORY</small><strong>' + esc(query.category) + '</strong></div>' +
        '<div><small>PRIORITY</small><strong class="gdr-query-priority-label">' + esc(String(query.priority).toUpperCase()) + '</strong></div>' +
        '<div><small>STATUS</small><strong>' + esc(statusText(query.status)) + '</strong></div>' +
        '<div><small>SUBMITTED</small><strong>' + esc(dateTime(query.created_at)) + '</strong></div>' +
        '</div>' +
        (isOwnerView ? '<p class="gdr-query-renter-name">Reported by <strong>' + esc(query.renter_name || "GDR renter") + '</strong></p>' : '') +
        '<section class="gdr-query-detail-section"><h3>Problem description</h3><p class="gdr-query-detail-description">' + esc(query.description) + '</p></section>' +
        (images ? '<section class="gdr-query-detail-section"><h3>Problem photos</h3><div class="gdr-query-attachment-grid">' + images + '</div></section>' : '') +
        ownerControls +
        '<section class="gdr-query-detail-section"><h3>Conversation</h3><div class="gdr-query-messages">' + (messageHtml || '<p class="gdr-query-muted">No replies yet. Send an update here so the conversation stays with this query.</p>') + '</div>' +
        '<div class="gdr-query-reply-box"><label for="gdrQueryReplyText">Your message</label><textarea id="gdrQueryReplyText" rows="3" maxlength="2500" placeholder="Write a reply or update…"></textarea>' +
        '<button type="button" class="gdr-query-update-button" data-gdr-query-send-message>Send reply</button></div></section>' +
        '<section class="gdr-query-detail-section"><h3>Activity timeline</h3><ol class="gdr-query-timeline">' + (timeline || '<li><span></span><div><strong>Query submitted</strong><small>' + esc(dateTime(query.created_at)) + '</small></div></li>') + '</ol></section>' +
        '<p id="gdrQueryDetailMessage" class="gdr-query-form-message" role="status" aria-live="polite"></p></div>';
      await markQueryNotificationsRead(queryId);
      if (focusReply) {
        window.setTimeout(function () {
          var reply = el("gdrQueryReplyText");
          if (reply) reply.focus();
        }, 120);
      }
    } catch (error) {
      mount.innerHTML = '<header class="gdr-query-dialog-head"><h2>Query details</h2><button type="button" class="gdr-query-close" data-gdr-query-detail-close>×</button></header>' +
        '<div class="gdr-query-empty is-error">' + esc(error.message || "Unable to load this query.") + '</div>';
    }
  }

  async function markQueryNotificationsRead(queryId) {
    var current = user();
    if (!current || !current.id) return;
    var result = await db().from("gdr_user_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("recipient_id", current.id).eq("query_id", queryId).eq("is_read", false);
    if (result.error) console.warn("Could not mark renter query notifications as read:", result.error.message);
    await loadNotifications(false);
  }

  function closeDetail() {
    var modal = el("gdrQueryDetailModal");
    if (modal) modal.hidden = true;
    document.body.classList.remove("gdr-query-modal-open");
    state.detailQueryId = null;
    state.detailQuery = null;
  }

  async function sendMessage() {
    var query = state.detailQuery;
    var current = user();
    var box = el("gdrQueryReplyText");
    var message = box ? box.value.trim() : "";
    var feedback = el("gdrQueryDetailMessage");
    if (!query || !current || !message) {
      if (feedback) feedback.textContent = "Write a message before sending.";
      return;
    }
    var button = $("[data-gdr-query-send-message]", el("gdrQueryDetailMount"));
    if (button) { button.disabled = true; button.textContent = "Sending…"; }
    var result = await db().from("gdr_renter_query_messages").insert({
      query_id: query.id,
      sender_id: current.id,
      message: message
    });
    if (result.error) {
      if (feedback) feedback.textContent = result.error.message || "Your reply could not be sent.";
      if (button) { button.disabled = false; button.textContent = "Send reply"; }
      return;
    }
    await openQueryDetail(query.id, state.detailRole, false);
    toast("Your reply has been sent.", "success");
  }

  async function saveOwnerStatus() {
    var query = state.detailQuery;
    if (!query) return;
    var status = el("gdrQueryDetailStatus");
    var note = el("gdrQueryResolutionNote");
    var button = $("[data-gdr-query-update-status]", el("gdrQueryDetailMount"));
    var feedback = el("gdrQueryDetailMessage");
    if (!status) return;
    if (button) { button.disabled = true; button.textContent = "Saving…"; }
    var result = await db().rpc("owner_update_property_query", {
      p_query_id: query.id,
      p_status: status.value,
      p_resolution_note: note ? note.value.trim() : null
    });
    if (result.error) {
      if (feedback) feedback.textContent = result.error.message || "The status could not be updated.";
      if (button) { button.disabled = false; button.textContent = "Save status update"; }
      return;
    }
    await openQueryDetail(query.id, "owner", false);
    renderOwnerQueries();
    toast("Query status updated. The renter has been notified.", "success");
  }

  async function submitQuery(event) {
    if (event) event.preventDefault();
    if (state.formBusy) return;
    var current = user();
    var occupancyId = el("gdrQueryOccupancy") && el("gdrQueryOccupancy").value;
    var category = el("gdrQueryCategory") && el("gdrQueryCategory").value;
    var description = el("gdrQueryDescription") && el("gdrQueryDescription").value.trim();
    var priority = el("gdrQueryPriority") && el("gdrQueryPriority").value;
    var feedback = el("gdrQueryFormMessage");
    var button = el("gdrQuerySubmit");
    if (!current || !occupancyId || !category || !description || description.length < 10) {
      if (feedback) feedback.textContent = "Choose your property and category, then describe the issue in at least 10 characters.";
      return;
    }
    if (description.length > 5000) {
      if (feedback) feedback.textContent = "Your description must be 5000 characters or less.";
      return;
    }
    state.formBusy = true;
    if (button) { button.disabled = true; button.textContent = "Submitting…"; }
    if (feedback) feedback.textContent = "Creating your query…";
    var created = await db().rpc("renter_create_property_query", {
      p_occupancy_id: occupancyId,
      p_category: category,
      p_description: description,
      p_priority: priority
    });
    if (created.error || !created.data || !created.data.id) {
      state.formBusy = false;
      if (button) { button.disabled = false; button.textContent = "SUBMIT QUERY"; }
      if (feedback) feedback.textContent = created.error ? (created.error.message || "The query could not be saved.") : "The query could not be saved.";
      return;
    }
    var queryId = created.data.id;
    var failures = [];
    for (var i = 0; i < state.files.length; i++) {
      var entry = state.files[i];
      if (feedback) feedback.textContent = "Uploading photo " + (i + 1) + " of " + state.files.length + "…";
      var extension = entry.file.type === "image/png" ? "png" : entry.file.type === "image/webp" ? "webp" : "jpg";
      var path = current.id + "/" + queryId + "/" + (i + 1) + "-" + randomId() + "." + extension;
      var upload = await db().storage.from(BUCKET).upload(path, entry.file, {
        cacheControl: "3600", upsert: false, contentType: entry.file.type
      });
      if (upload.error) {
        failures.push(entry.file.name + ": " + upload.error.message);
        continue;
      }
      var attachment = await db().from("gdr_renter_query_attachments").insert({
        query_id: queryId,
        uploaded_by: current.id,
        file_path: path,
        file_name: entry.file.name || ("Problem photo " + (i + 1)),
        mime_type: entry.file.type,
        file_size: entry.file.size
      });
      if (attachment.error) {
        failures.push(entry.file.name + ": " + attachment.error.message);
        await db().storage.from(BUCKET).remove([path]);
      }
    }
    if (feedback) feedback.textContent = "Notifying the property owner…";
    var finalized = await db().rpc("renter_finalize_property_query", { p_query_id: queryId });
    state.formBusy = false;
    if (button) { button.disabled = false; button.textContent = "SUBMIT QUERY"; }
    if (finalized.error) {
      if (feedback) feedback.textContent = "Your query " + created.data.ticket_code + " was saved, but owner notification is pending. Open My Queries and retry notification.";
      toast("Query saved. Owner notification is pending.", "warning");
      showRetryNotify(queryId, created.data.ticket_code);
      return;
    }
    var ticketCode = created.data.ticket_code || "GDRQ";
    if (failures.length) {
      if (feedback) feedback.textContent = "Your query " + ticketCode + " was submitted and the owner was notified. Some photos could not be attached: " + failures.join(" · ");
    } else if (feedback) {
      feedback.textContent = "Your query has been submitted successfully. The property owner has been notified. Ticket: " + ticketCode;
    }
    var success = document.createElement("div");
    success.className = "gdr-query-success-state";
    success.innerHTML = '<span>✓</span><strong>Your query has been submitted successfully.</strong><p>The property owner has been notified.</p><b>' + esc(ticketCode) + '</b>' +
      '<button type="button" class="gdr-query-secondary" data-gdr-query-success-close>Close</button>';
    var form = el("gdrRenterQueryForm");
    if (form) form.appendChild(success);
    state.files.forEach(function (item) { if (item.preview) URL.revokeObjectURL(item.preview); });
    state.files = [];
    renderPreviews();
    await loadNotifications(false);
    if (el("gdrRenterHomeQueryList")) renderMyQueries(el("gdrRenterHomeQueryList"));
    if (failures.length) toast("Query submitted; one or more photos did not upload.", "warning");
    else toast("Query submitted. The property owner has been notified.", "success");
  }

  function showRetryNotify(queryId, ticketCode) {
    var form = el("gdrRenterQueryForm");
    if (!form) return;
    var retry = document.createElement("button");
    retry.type = "button";
    retry.className = "gdr-query-submit";
    retry.textContent = "RETRY OWNER NOTIFICATION";
    retry.addEventListener("click", async function () {
      retry.disabled = true;
      var result = await db().rpc("renter_finalize_property_query", { p_query_id: queryId });
      if (result.error) {
        retry.disabled = false;
        toast("Notification retry failed: " + result.error.message, "error");
        return;
      }
      toast("Owner notification sent for " + ticketCode + ".", "success");
      closeForm();
    });
    retry.classList.add("gdr-query-retry-notification");
    form.appendChild(retry);
  }

  async function loadNotifications(showPending) {
    var current = user();
    if (!current || !current.id || !db()) return;
    var result = await db().from("gdr_user_notifications")
      .select("id,recipient_id,query_id,kind,source_id,title,message,is_read,created_at")
      .eq("recipient_id", current.id)
      .eq("is_read", false)
      .order("created_at", { ascending: false })
      .limit(40);
    if (result.error) {
      console.warn("GDR query notifications could not be loaded:", result.error.message);
      return;
    }
    state.notifications = result.data || [];
    renderBell();
    if (showPending) {
      if (isOwner()) {
        var pending = state.notifications.find(function (n) {
          return n.kind === "renter_query_created" && !state.seenNotifications.has(n.id);
        });
        if (pending) {
          state.seenNotifications.add(pending.id);
          showNewQueryPopup(pending);
        }
      } else if (isRenter() && state.renterLinkReady && state.renterLinkedOccupancies.length) {
        var renterPending = state.notifications.find(function (n) {
          return n.kind !== "renter_query_created" && !state.seenNotifications.has(n.id);
        });
        if (renterPending) {
          state.seenNotifications.add(renterPending.id);
          toast(renterPending.title + ": " + renterPending.message, "info");
        }
      }
    }
  }

  function renderBell() {
    var unread = state.notifications.length;
    ["gdrOwnerQueryBellBadge", "gdrOwnerQueryEntryBadge"].forEach(function (id) {
      var badge = el(id);
      if (!badge) return;
      badge.textContent = unread > 99 ? "99+" : String(unread);
      badge.hidden = unread === 0;
    });
    var count = el("gdrOwnerQueryEntryCount");
    if (count) count.textContent = String(unread);
    var bell = el("gdrOwnerQueryBell");
    if (bell) {
      bell.hidden = !isOwner() || !state.ownerLinkReady || !state.ownerHasLinkedRenters;
      bell.setAttribute("aria-label", unread + " unread GharDekho notifications");
    }
  }

  async function showNewQueryPopup(notification) {
    if (!notification || !notification.query_id) return;
    var popup = el("gdrOwnerQueryPopup");
    if (!popup) return;
    var queryResult = await db().from("gdr_renter_queries").select("*").eq("id", notification.query_id).maybeSingle();
    if (queryResult.error || !queryResult.data) return;
    var query = queryResult.data;
    var props = await getPropertiesMap([query]);
    var property = props[query.property_id] || {};
    var attachments = await signedAttachments(query.id).catch(function () { return []; });
    var thumbnail = attachments.find(function (a) { return a.url; });
    popup.innerHTML =
      '<button type="button" class="gdr-query-popup-close" data-gdr-query-popup-close aria-label="Dismiss">×</button>' +
      '<span class="gdr-query-popup-dot"></span><span class="gdr-query-eyebrow">NEW RENTER QUERY!</span>' +
      '<h3>' + esc(query.renter_name || "A renter") + ' reported an issue</h3>' +
      '<p><strong>' + esc(propertyName(property)) + '</strong> · ' + esc(query.category) + '</p>' +
      '<p class="gdr-query-popup-description">' + esc(query.description.slice(0, 220)) + (query.description.length > 220 ? "…" : "") + '</p>' +
      '<div class="gdr-query-popup-meta"><b class="gdr-query-priority-label">' + esc(query.priority.toUpperCase()) + ' PRIORITY</b><small>' + esc(dateTime(query.created_at)) + '</small></div>' +
      (thumbnail ? '<img class="gdr-query-popup-photo" src="' + esc(thumbnail.url) + '" alt="Renter problem photo">' : '') +
      '<div class="gdr-query-popup-actions"><button type="button" class="gdr-query-secondary" data-gdr-popup-view="' + esc(query.id) + '">VIEW QUERY</button>' +
      '<button type="button" class="gdr-query-primary" data-gdr-popup-respond="' + esc(query.id) + '">RESPOND NOW</button></div>';
    popup.hidden = false;
  }

  function renderNotificationPanel() {
    var panel = el("gdrOwnerQueryNotificationPanel");
    if (!panel) return;
    if (!state.notifications.length) {
      panel.innerHTML = '<div class="gdr-query-notifications-head"><strong>Notifications</strong><button type="button" data-gdr-query-notifications-close>×</button></div><p class="gdr-query-empty">You are all caught up.</p>';
      return;
    }
    panel.innerHTML = '<div class="gdr-query-notifications-head"><strong>Notifications (' + state.notifications.length + ')</strong>' +
      '<button type="button" data-gdr-query-notifications-close>×</button></div>' +
      '<div class="gdr-query-notifications-list">' + state.notifications.map(function (n) {
        return '<button type="button" class="gdr-query-notification-item" data-gdr-notification-open="' + esc(n.id) + '" data-gdr-notification-query="' + esc(n.query_id || "") + '">' +
          '<span class="gdr-query-notification-unread"></span><span><strong>' + esc(n.title) + '</strong><small>' + esc(n.message) + '</small><em>' + esc(dateTime(n.created_at)) + '</em></span></button>';
      }).join("") + '</div>' +
      '<button type="button" class="gdr-query-mark-all" data-gdr-notifications-mark-all>Mark all as read</button>';
  }

  async function markAllNotificationsRead() {
    var current = user();
    if (!current || !current.id) return;
    var result = await db().from("gdr_user_notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("recipient_id", current.id).eq("is_read", false);
    if (result.error) {
      toast("Notifications could not be marked as read.", "error");
      return;
    }
    state.notifications = [];
    renderBell();
    renderNotificationPanel();
  }

  function openOwnerPanel() {
    if (!isOwner()) {
      toast("Sign in to the property owner account to view renter queries.", "warning");
      return;
    }
    refreshOwnerLinkEligibility(false).then(function (allowed) {
      if (!allowed) {
        toast("Renter queries are available only after a renter is linked to one of your active properties.", "warning");
        return;
      }
      var dash = el("ownerDashboard");
      var panel = el("gdrOwnerQueriesPanel");
      if (!dash || !panel) return;
      panel.hidden = false;
      dash.classList.add("gdr-owner-queries-open");
      renderOwnerQueries();
      panel.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function closeOwnerPanel() {
    var dash = el("ownerDashboard");
    var panel = el("gdrOwnerQueriesPanel");
    if (dash) dash.classList.remove("gdr-owner-queries-open");
    if (panel) panel.hidden = true;
  }

  function openRenterDashboardQueries() {
    if (!isRenter()) {
      toast("Sign in as a renter to view your queries.", "warning");
      return;
    }
    refreshRenterLinkEligibility(false).then(function (rows) {
      if (!rows.length) {
        toast("Your owner must link your GharDekho account to an active rental first.", "warning");
        return;
      }
      mountRenterHomeQueryLauncher();
      var summary = el("gdrRenterHomeSummary");
      var launcher = el("gdrRenterHomeQueryLauncher");
      var view = el("gdrRenterHomeQueryView");
      if (!summary || !launcher || !view) {
        toast("Open My Home first to view your property support requests.", "warning");
        return;
      }
      summary.hidden = true;
      launcher.hidden = true;
      view.hidden = false;
      renderMyQueries(el("gdrRenterHomeQueryList"));
      view.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function closeRenterDashboardQueries() {
    var summary = el("gdrRenterHomeSummary");
    var launcher = el("gdrRenterHomeQueryLauncher");
    var view = el("gdrRenterHomeQueryView");
    if (summary) summary.hidden = false;
    if (launcher) launcher.hidden = false;
    if (view) view.hidden = true;
    if (el("gdrRenterHomePanel")) el("gdrRenterHomePanel").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function openNotifications() {
    if (!isOwner()) return;
    var panel = el("gdrOwnerQueryNotificationPanel");
    if (!panel) return;
    renderNotificationPanel();
    panel.hidden = !panel.hidden;
    var bell = el("gdrOwnerQueryBell");
    if (bell) bell.setAttribute("aria-expanded", String(!panel.hidden));
  }

  function bind() {
    document.addEventListener("click", function (event) {
      var target = event.target && event.target.closest ? event.target.closest("button") : null;
      if (!target) return;
      if (target.hasAttribute("data-gdr-query-report")) {
        event.preventDefault(); openForm(); return;
      }
      if (target.hasAttribute("data-gdr-query-list")) {
        event.preventDefault(); openRenterDashboardQueries(); return;
      }
      if (target.hasAttribute("data-gdr-query-renter-back")) {
        event.preventDefault(); closeRenterDashboardQueries(); return;
      }
      if (target.hasAttribute("data-gdr-owner-query-open")) {
        event.preventDefault(); openOwnerPanel(); return;
      }
      if (target.hasAttribute("data-gdr-owner-query-back")) {
        event.preventDefault(); closeOwnerPanel(); return;
      }
      if (target.hasAttribute("data-gdr-query-camera")) {
        event.preventDefault(); var cam = el("gdrQueryCameraInput"); if (cam) cam.click(); return;
      }
      if (target.hasAttribute("data-gdr-query-gallery")) {
        event.preventDefault(); var gal = el("gdrQueryGalleryInput"); if (gal) gal.click(); return;
      }
      if (target.hasAttribute("data-gdr-query-close")) {
        event.preventDefault(); closeForm(); return;
      }
      if (target.hasAttribute("data-gdr-query-success-close")) {
        event.preventDefault(); closeForm(); return;
      }
      if (target.hasAttribute("data-gdr-query-detail-close")) {
        event.preventDefault(); closeDetail(); return;
      }
      if (target.hasAttribute("data-gdr-query-send-message")) {
        event.preventDefault(); sendMessage(); return;
      }
      if (target.hasAttribute("data-gdr-query-update-status")) {
        event.preventDefault(); saveOwnerStatus(); return;
      }
      if (target.hasAttribute("data-gdr-query-popup-close")) {
        event.preventDefault(); var pop = el("gdrOwnerQueryPopup"); if (pop) pop.hidden = true; return;
      }
      if (target.hasAttribute("data-gdr-popup-view") || target.hasAttribute("data-gdr-popup-respond")) {
        event.preventDefault();
        var queryId = target.getAttribute("data-gdr-popup-view") || target.getAttribute("data-gdr-popup-respond");
        var focus = target.hasAttribute("data-gdr-popup-respond");
        var pop2 = el("gdrOwnerQueryPopup"); if (pop2) pop2.hidden = true;
        openOwnerPanel();
        openQueryDetail(queryId, "owner", focus);
        return;
      }
      if (target.hasAttribute("data-gdr-owner-query-bell")) {
        event.preventDefault(); openNotifications(); return;
      }
      if (target.hasAttribute("data-gdr-query-detail")) {
        event.preventDefault();
        openQueryDetail(target.getAttribute("data-gdr-query-detail"), target.getAttribute("data-gdr-query-view") || "renter", false);
        return;
      }
      if (target.hasAttribute("data-gdr-notification-open")) {
        event.preventDefault();
        var notificationId = target.getAttribute("data-gdr-notification-open");
        var notification = state.notifications.find(function (n) { return n.id === notificationId; });
        var panel = el("gdrOwnerQueryNotificationPanel"); if (panel) panel.hidden = true;
        if (notification && notification.query_id) {
          openQueryDetail(notification.query_id, isOwner() ? "owner" : "renter", false);
        }
        return;
      }
      if (target.hasAttribute("data-gdr-notifications-mark-all")) {
        event.preventDefault(); markAllNotificationsRead(); return;
      }
      if (target.hasAttribute("data-gdr-query-remove-file")) {
        event.preventDefault();
        var index = Number(target.getAttribute("data-gdr-query-remove-file"));
        if (state.files[index]) {
          if (state.files[index].preview) URL.revokeObjectURL(state.files[index].preview);
          state.files.splice(index, 1);
          renderPreviews();
        }
        return;
      }
    }, true);

    var form = el("gdrRenterQueryForm");
    if (form) form.addEventListener("submit", submitQuery);
    var camera = el("gdrQueryCameraInput");
    if (camera) camera.addEventListener("change", function () { addFiles(camera.files); camera.value = ""; });
    var gallery = el("gdrQueryGalleryInput");
    if (gallery) gallery.addEventListener("change", function () { addFiles(gallery.files); gallery.value = ""; });
    var desc = el("gdrQueryDescription");
    if (desc) desc.addEventListener("input", function () {
      var count = el("gdrQueryDescriptionCount");
      if (count) count.textContent = desc.value.length + " / 5000";
    });
    var priority = el("gdrQueryPriority");
    if (priority) priority.addEventListener("change", function () {
      var warning = el("gdrQueryUrgentWarning");
      if (warning) warning.hidden = priority.value !== "urgent";
    });
    var ownerFilter = el("gdrOwnerQueryFilter");
    if (ownerFilter) ownerFilter.addEventListener("change", function () { state.ownerFilter = ownerFilter.value; renderOwnerQueries(); });
  }

  function onNotification(payload) {
    var row = payload && payload.new;
    if (!row || row.recipient_id !== uid() || state.seenNotifications.has(row.id)) return;
    state.seenNotifications.add(row.id);
    state.notifications.unshift(row);
    renderBell();
    if (row.kind === "renter_query_created" && isOwner() && state.ownerLinkReady && state.ownerHasLinkedRenters) {
      showNewQueryPopup(row);
    } else if (isRenter() && state.renterLinkReady && state.renterLinkedOccupancies.length) {
      toast(row.title + ": " + row.message, "info");
    }
    if (isOwner() && el("gdrOwnerQueriesPanel") && !el("gdrOwnerQueriesPanel").hidden) renderOwnerQueries();
    if (isRenter() && state.renterLinkReady && state.renterLinkedOccupancies.length &&
        el("gdrRenterHomeQueryView") && !el("gdrRenterHomeQueryView").hidden) renderMyQueries(el("gdrRenterHomeQueryList"));
  }

  async function syncAuth() {
    var current = user();
    if (!current || !current.id) {
      if (state.channel && db()) db().removeChannel(state.channel);
      state.channel = null;
      state.uid = null;
      state.role = null;
      state.notifications = [];
      state.ownerProfileId = null;
      state.ownerLinkUserId = null;
      state.ownerLinkPromise = null;
      state.ownerLinkReady = false;
      state.ownerHasLinkedRenters = false;
      state.ownerLinkCheckedAt = 0;
      state.ownerGateNotifiedUserId = null;
      state.renterLinkUserId = null;
      state.renterLinkPromise = null;
      state.renterLinkReady = false;
      state.renterLinkedOccupancies = [];
      state.renterLinkCheckedAt = 0;
      clearOwnerQueryWorkspace();
      mountRenterDashboard();
      renderBell();
      return;
    }
    var role = activeRoleName();
    if (state.uid !== current.id) {
      if (state.channel && db()) db().removeChannel(state.channel);
      state.uid = current.id;
      state.role = role;
      state.ownerProfileId = null;
      state.ownerLinkUserId = null;
      state.ownerLinkPromise = null;
      state.ownerLinkReady = false;
      state.ownerHasLinkedRenters = false;
      state.ownerLinkCheckedAt = 0;
      state.ownerGateNotifiedUserId = null;
      state.renterLinkUserId = null;
      state.renterLinkPromise = null;
      state.renterLinkReady = false;
      state.renterLinkedOccupancies = [];
      state.renterLinkCheckedAt = 0;
      state.seenNotifications.clear();
      state.notifications = [];
      loadNotifications(true);
      state.channel = db().channel("gdr-query-notifications-" + current.id)
        .on("postgres_changes", {
          event: "INSERT",
          schema: "public",
          table: "gdr_user_notifications",
          filter: "recipient_id=eq." + current.id
        }, onNotification)
        .subscribe();
    } else if (state.role !== role) {
      state.role = role;
      state.ownerProfileId = null;
      state.ownerLinkUserId = null;
      state.ownerLinkPromise = null;
      state.ownerLinkReady = false;
      state.ownerHasLinkedRenters = false;
      state.ownerLinkCheckedAt = 0;
      state.ownerGateNotifiedUserId = null;
      state.renterLinkUserId = null;
      state.renterLinkPromise = null;
      state.renterLinkReady = false;
      state.renterLinkedOccupancies = [];
      state.renterLinkCheckedAt = 0;
      loadNotifications(false);
    }
    if (isOwner()) mountOwnerDashboard();
    if (isRenter()) {
      mountRenterDashboard();
      mountPropertyDetailsAction();
      refreshRenterLinkEligibility(false).then(function () {
        if (isRenter()) mountRenterDashboard();
      });
    }
    renderBell();
  }

  function mountPropertyDetailsAction() {
    var oldAction = el("gdrPropertyQueryAction");
    var oldWrap = oldAction && oldAction.closest(".gdr-property-query-action-wrap");
    if (oldWrap) oldWrap.remove();
    else if (oldAction) oldAction.remove();
  }

  function initialize() {
    addStyle();
    mountCommonOverlays();
    mountRenterDashboard();
    mountOwnerDashboard();
    bind();
    mountPropertyDetailsAction();
    var observerTarget = document.body;
    if (observerTarget && !state.observer) {
      state.observer = new MutationObserver(function () {
        if (isRenter()) {
          mountRenterDashboard();
          mountPropertyDetailsAction();
          if (state.renterLinkReady && state.renterLinkedOccupancies.length) mountRenterHomeQueryLauncher();
        }
        if (isOwner()) mountOwnerDashboard();
      });
      state.observer.observe(observerTarget, { childList: true, subtree: true });
    }
    if (!state.syncTimer) state.syncTimer = window.setInterval(syncAuth, 1600);
    syncAuth();
  }

  window.GDRRenterQuerySystem = {
    openForm: openForm,
    openRenterQueries: openRenterDashboardQueries,
    openOwnerQueries: openOwnerPanel,
    renderMyQueries: renderMyQueries,
    refresh: function () {
      if (isRenter() && state.renterLinkReady && state.renterLinkedOccupancies.length) renderMyQueries(el("gdrRenterHomeQueryList"));
      if (isOwner() && state.ownerLinkReady && state.ownerHasLinkedRenters) renderOwnerQueries();
      loadNotifications(false);
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
  window.addEventListener("load", initialize, { once: true });
})();