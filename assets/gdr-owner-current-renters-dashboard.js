(function () {
  "use strict";
  const $ = (id, root = document) => root.getElementById(id);
  const money = value => "₹" + new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Number(value || 0));
  const db = () => window.__gdrSupabaseClient || window.supabaseClient || null;
  let page = null, occupancySection = null, originalParent = null, originalNext = null, returnScroll = 0, previousBodyOverflow = "", busy = false, savingManualRenter = false;
  let currentRenterObserver = null, currentRenterFrame = 0;
  const pendingRenterNodes = new Set();

  function styles() {
    if ($("gdr-owner-renters-dashboard-style")) return;
    const style = document.createElement("style");
    style.id = "gdr-owner-renters-dashboard-style";
    style.textContent = `
      /* Keep occupancy records off the long owner dashboard; they move into the dedicated renter workspace when opened. */
      #ownerDashboard .owner-occupancy-card{display:none!important}
      .gd-current-renter-card-v2{grid-template-columns:58px minmax(0,1fr) auto!important;align-items:center!important}
      .gd-current-renter-view-action{display:inline-flex!important;align-items:center!important;justify-content:center!important;min-height:40px!important;padding:0 15px!important;border:1px solid #e94d86!important;border-radius:12px!important;background:linear-gradient(145deg,#ff8db7,#ed4f89)!important;color:#fff!important;font-size:12px!important;font-weight:950!important;letter-spacing:.01em!important;white-space:nowrap!important;box-shadow:0 5px 0 #c93670,0 9px 17px rgba(220,55,116,.2)!important}
      .gd-current-renter-card-v2 .gd-current-renter-view-action{justify-self:end!important;align-self:center!important}
      .gd-current-renter-card-v2:hover .gd-current-renter-view-action{transform:translateY(-1px);box-shadow:0 6px 0 #c93670,0 12px 20px rgba(220,55,116,.24)!important}
      @media(max-width:700px){.gd-current-renter-card-v2{grid-template-columns:42px minmax(0,1fr) auto!important;gap:10px!important}.gd-current-renter-view-action{min-height:35px!important;padding:0 9px!important;font-size:10px!important;border-radius:10px!important}}
      .gdr-owner-entry-grid{grid-template-columns:repeat(2,minmax(0,1fr))!important;align-items:stretch}
      .gdr-owner-entry-card{min-height:184px!important;justify-content:space-between!important;padding:24px!important;border-radius:22px!important}
      .gdr-current-renters-entry{background:linear-gradient(145deg,#fbf4eb,#f1e4d6)!important;border:1px solid #dfc9b3!important;box-shadow:0 12px 28px rgba(93,62,39,.10),inset 0 1px 0 rgba(255,255,255,.9)!important}
      .gdr-current-renters-entry h3{color:#493326!important}
      .gdr-current-renters-entry .dashboard-muted{color:#806b5b!important}
      .gdr-current-renters-open{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:52px;padding:0 17px;border:1px solid #79553d;border-radius:14px;background:linear-gradient(180deg,#8d674c,#765039);color:#fff;font:850 14px/1.2 inherit;box-shadow:0 7px 0 #5b3d2b,0 12px 22px rgba(70,43,26,.18);cursor:pointer;transition:transform .18s ease,box-shadow .18s ease,filter .18s ease}
      .gdr-current-renters-open:hover{transform:translateY(-2px);filter:brightness(1.04);box-shadow:0 9px 0 #5b3d2b,0 16px 26px rgba(70,43,26,.2)}
      .gdr-current-renters-open:active{transform:translateY(4px);box-shadow:0 3px 0 #5b3d2b,0 7px 12px rgba(70,43,26,.16)}
      .gdr-current-renters-open-icon{display:grid;place-items:center;width:29px;height:29px;border-radius:9px;background:rgba(255,255,255,.16);font-size:19px}
      .gdr-current-renters-open-arrow{margin-left:auto;font-size:20px}
      body.gdr-current-renters-open>header,body.gdr-current-renters-open header{display:none!important;visibility:hidden!important;pointer-events:none!important}
      #gdrOwnerCurrentRentersPage{position:fixed;inset:0;z-index:85000;overflow:auto;background:#f8f5f0;color:#30251e;padding:clamp(14px,3vw,32px)}
      #gdrOwnerCurrentRentersPage *{box-sizing:border-box}
      .gdr-ocr-shell{width:min(1220px,100%);min-height:calc(100vh - 64px);margin:0 auto;display:flex;flex-direction:column;gap:18px}
      .gdr-ocr-brandbar{display:flex;align-items:center;justify-content:flex-end;gap:16px;padding:10px 0;border:0;border-radius:0;background:transparent;box-shadow:none}
      .gdr-ocr-brandbar .gdr-ocr-brand{display:none!important}
      .gdr-ocr-home{min-height:46px;padding:0 18px;border:1px solid #c8ddd0;border-radius:13px;background:#fff;color:#174a35;font-weight:900;cursor:pointer;pointer-events:auto;position:relative;z-index:3}
      #gdrOwnerCurrentRentersPage button{pointer-events:auto;touch-action:manipulation}
      #gdrOwnerCurrentRentersPage{z-index:100100!important}
      #gdrOwnerCurrentRentersPage .gdr-ocr-shell{gap:14px}
      .gdr-ocr-brand{display:flex;align-items:center;gap:13px;min-width:0}
      .gdr-ocr-brandmark{display:grid;place-items:center;width:48px;height:48px;flex:0 0 48px;border-radius:14px;background:#4b3427;color:#fff;font:950 15px/1 "Arial Black","Orbitron",monospace;letter-spacing:-.08em;box-shadow:0 5px 0 #302117,0 10px 18px rgba(48,33,23,.18)}
      .gdr-ocr-brandname{margin:0;color:#38271d;font-family:"Arial Black","Orbitron",monospace;font-size:clamp(21px,3vw,30px);font-weight:1000;letter-spacing:.075em;line-height:1;text-transform:uppercase;text-shadow:1px 1px 0 #d7c0aa,2px 2px 0 rgba(88,58,38,.12)}
      .gdr-ocr-brandtag{margin:6px 0 0;color:#8b6b53;font-size:10px;font-weight:900;letter-spacing:.19em;text-transform:uppercase}
      .gdr-ocr-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin:0 0 0;padding:0 2px}
      .gdr-ocr-head .gdr-ocr-title{font-size:clamp(24px,3vw,32px)}
      .gdr-ocr-stats{margin-bottom:0}
      .gdr-ocr-content{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(250px,.8fr);gap:16px;align-items:stretch;flex:1}
      .gdr-ocr-list{min-width:0;height:100%}
      .gdr-ocr-side{display:flex;flex-direction:column;gap:14px}
      .gdr-ocr-sidecard{padding:20px;border:1px solid #e7dacf;border-radius:20px;background:linear-gradient(150deg,#fffdfa,#f7eee5);box-shadow:0 12px 28px rgba(76,51,34,.06)}
      .gdr-ocr-sidecard h2{margin:0 0 8px;color:#493326;font-size:16px}
      .gdr-ocr-sidecard p{margin:0;color:#806f63;font-size:13px;line-height:1.65}
      .gdr-ocr-side-kicker{margin:0 0 8px;color:#9a775d;font-size:10px;font-weight:950;letter-spacing:.17em}
      .gdr-ocr-side-number{display:block;margin:10px 0 4px;color:#493326;font-size:29px;font-weight:950;letter-spacing:-.04em}
      .gdr-ocr-building{position:relative;min-height:115px;overflow:hidden;margin-top:auto;border:1px solid #e2d1c0;border-radius:20px;background:linear-gradient(135deg,#ead9c8,#f8eee4)}
      .gdr-ocr-building:before{content:"";position:absolute;left:13%;bottom:-18px;width:35%;height:105px;border:5px solid #87664d;border-bottom:0;border-radius:8px 8px 0 0;background:repeating-linear-gradient(90deg,transparent 0 18px,#9b795f 18px 22px),repeating-linear-gradient(0deg,#f9f1e9 0 19px,#b99577 19px 23px)}
      .gdr-ocr-building:after{content:"";position:absolute;right:13%;bottom:-20px;width:28%;height:80px;border:5px solid #76543c;border-bottom:0;border-radius:8px 8px 0 0;background:repeating-linear-gradient(90deg,#f9f1e9 0 17px,#a9876c 17px 21px),repeating-linear-gradient(0deg,transparent 0 18px,#a9876c 18px 22px)}
      .gdr-ocr-footer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 3px 0;border-top:1px solid #e7dacf;color:#9a8878;font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}
      .gdr-ocr-back{min-height:44px;padding:0 15px;border:1px solid #dfd2c5;border-radius:12px;background:#fff;color:#674a36;font-weight:850;cursor:pointer}
      .gdr-ocr-home{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:46px;padding:0 19px;border:1px solid #176b5e;border-radius:13px;background:linear-gradient(180deg,#238474 0%,#176b5e 100%);color:#fff;font:850 14px/1 inherit;text-decoration:none;white-space:nowrap;box-shadow:0 5px 0 #105447,0 10px 20px rgba(23,107,94,.17);cursor:pointer;transition:transform .18s ease,box-shadow .18s ease,filter .18s ease}
      .gdr-ocr-home:hover{transform:translateY(-2px);filter:brightness(1.05);box-shadow:0 7px 0 #105447,0 14px 24px rgba(23,107,94,.21)}
      .gdr-ocr-home:active{transform:translateY(3px);box-shadow:0 2px 0 #105447,0 5px 12px rgba(23,107,94,.16)}
      .gdr-ocr-home-icon{font-size:17px;line-height:1}
      @media(max-width:700px){.gdr-ocr-brandbar{align-items:flex-start;flex-wrap:wrap}.gdr-ocr-home{min-height:42px;padding:0 13px;font-size:12px}.gdr-ocr-brandbar>.gdr-ocr-home{width:100%}}
      .gdr-ocr-kicker{margin:0 0 6px;color:#8b6b53;font-size:11px;font-weight:950;letter-spacing:.16em}
      .gdr-ocr-title{margin:0;color:#35261d;font-size:clamp(27px,4vw,38px);letter-spacing:-.045em;line-height:1.05}
      .gdr-ocr-subtitle{margin:8px 0 0;color:#806f63;font-size:14px}
      .gdr-ocr-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:0 0 18px}
      .gdr-ocr-stat{padding:18px;border:1px solid #e8ddd2;border-radius:17px;background:linear-gradient(145deg,#fff,#fbf6f0);box-shadow:0 8px 22px rgba(76,51,34,.055)}
      .gdr-ocr-stat small{display:block;color:#907763;font-size:11px;font-weight:800}
      .gdr-ocr-stat strong{display:block;margin-top:8px;color:#493326;font-size:clamp(20px,3vw,27px);letter-spacing:-.03em}
      .gdr-ocr-stat em{display:block;margin-top:4px;color:#9b897b;font-size:11px;font-style:normal}
      .gdr-ocr-list{padding:clamp(15px,2.5vw,25px);border:1px solid #e7dacf;border-radius:21px;background:#fffdfa;box-shadow:0 14px 34px rgba(76,51,34,.07)}
      .gdr-ocr-list .owner-occupancy-card{display:block!important;width:100%!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;box-shadow:none!important}
      .gdr-ocr-list .premium-section-heading{margin-bottom:12px}
      .gdr-ocr-list .premium-section-heading .dashboard-mini-badge{display:none}
      /* The original Owner Dashboard already has a Current Renters entry button.
         Keep the section title here, but remove its redundant icon and helper pill. */
      .gdr-ocr-list .premium-section-heading .dashboard-mini-badge,
      .gdr-ocr-list .premium-section-heading .section-icon,
      .gdr-ocr-list .premium-section-heading .section-heading-icon,
      .gdr-ocr-list .premium-section-heading .heading-icon,
      .gdr-ocr-list .premium-section-heading .icon,
      .gdr-ocr-list .premium-section-heading [aria-hidden="true"]{display:none!important}
      .gdr-ocr-list .premium-section-heading{display:flex!important;align-items:center!important;justify-content:flex-start!important;gap:0!important}
      /* Remove the redundant pawn emblem from the Current Renters section heading.
         The dedicated Current Renters dashboard button remains the only entry icon. */
      .gdr-ocr-list .premium-section-heading > [class*="icon"],
      .gdr-ocr-list .premium-section-heading > [class*="Icon"],
      .gdr-ocr-list .premium-section-heading > .owner-section-symbol,
      .gdr-ocr-list .premium-section-heading > .section-symbol,
      .gdr-ocr-list .premium-section-heading > span:has(svg),
      .gdr-ocr-list .premium-section-heading > span:has(img){display:none!important}
      .gdr-ocr-list .premium-section-heading::before,
      .gdr-ocr-list .premium-section-heading::after{content:none!important;display:none!important}


      .gdr-ocr-list #ownerOccupancyContainer{margin-top:12px}
      .gdr-ocr-list .gd-current-renter-card{margin:10px 0!important}
      @media(max-width:850px){.gdr-ocr-content{grid-template-columns:1fr}.gdr-ocr-side{display:grid;grid-template-columns:1fr 1fr}.gdr-ocr-building{min-height:100px;margin-top:0}}
      @media(max-width:700px){
        .gdr-owner-entry-grid{grid-template-columns:1fr!important;gap:12px!important}
        .gdr-owner-entry-card{min-height:150px!important;padding:19px!important}
        #gdrOwnerCurrentRentersPage{padding:12px}
        .gdr-ocr-shell{min-height:calc(100vh - 24px);gap:12px}
        .gdr-ocr-brandbar{padding:13px 14px;border-radius:16px}
        .gdr-ocr-brandmark{width:41px;height:41px;flex-basis:41px}
        .gdr-ocr-brandname{font-size:21px}
        .gdr-ocr-brandtag{font-size:8px;letter-spacing:.13em}
        .gdr-ocr-head{align-items:flex-start}
        .gdr-ocr-head .gdr-ocr-title{font-size:25px}
        .gdr-ocr-back{min-height:40px;padding:0 11px;font-size:12px}
        .gdr-ocr-stats{grid-template-columns:1fr 1fr;gap:8px}
        .gdr-ocr-stat{padding:13px}
        .gdr-ocr-stat:last-child{grid-column:1/-1}
        .gdr-ocr-content{grid-template-columns:1fr;gap:11px}
        .gdr-ocr-list{padding:12px}
        .gdr-ocr-list .gd-current-renter-card{grid-template-columns:42px minmax(0,1fr) auto!important;gap:10px!important;padding:13px!important}
        .gdr-ocr-side{grid-template-columns:1fr}
        .gdr-ocr-sidecard{padding:15px}
        .gdr-ocr-building{min-height:85px}
        .gdr-ocr-footer{font-size:8px;letter-spacing:.07em}
      }
    `;
    document.head.appendChild(style);
  }


  function removeRedundantHeadingIcon() {
    const heading=document.querySelector("#ownerDashboard .owner-occupancy-card .premium-section-heading");
    if(!heading)return;
    heading.querySelectorAll(":scope > span,:scope > i,:scope > div,:scope > svg").forEach(function(el){
      const value=(el.textContent||"").trim();
      if(/^[♙♟♜♞♝♛♚♔♕♖♗♘♙🏠🏡♟️]+$/.test(value) || el.matches("svg,img,[class*='icon'],[class*='Icon']")) el.remove();
    });
  }

  function addEntryCard() {
    const grid = document.querySelector("#ownerDashboard .owner-dashboard-quick-grid");
    if (!grid || $("ownerCurrentRentersBtn")) return;
    // The deployment patch creates the button in the HTML. This fallback keeps
    // the entry point available if a cached or older dashboard shell is loaded.
    const card = document.createElement("article");
    card.className = "dashboard-card owner-quick-card gdr-owner-entry-card gdr-current-renters-entry";
    card.innerHTML = '<div><span class="dashboard-section-kicker">TENANCY MANAGEMENT</span><h3>Current Renters</h3><p class="dashboard-muted">Manage active tenants, rental details and monthly rent records.</p></div><button type="button" class="gdr-current-renters-open" id="ownerCurrentRentersBtn"><span class="gdr-current-renters-open-icon" aria-hidden="true">♙</span><span>Current Renters</span><span class="gdr-current-renters-open-arrow" aria-hidden="true">→</span></button>';
    grid.appendChild(card);
    bindButton();
  }

  async function stats() {
    const renters = Array.isArray(window.__gdCurrentRenters) ? window.__gdCurrentRenters : [];
    const expected = renters.reduce((sum, row) => sum + Number(row.monthly_rent != null ? row.monthly_rent : (row.property?.rent || 0)), 0);
    let received = null;
    const client = db();
    try {
      if (client) {
        const auth = await client.auth.getUser();
        const userId = auth.data?.user?.id;
        if (userId) {
          const owner = await client.from("owners").select("id").eq("user_id", userId).maybeSingle();
          if (!owner.error && owner.data?.id) {
            const now = new Date();
            const period = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-01";
            const payments = await client.from("owner_rent_ledger_entries").select("amount,received_at,payment_method").eq("owner_id", owner.data.id).eq("billing_period", period).order("received_at", { ascending: false });
            if (!payments.error) {
              const rows = payments.data || [];
              received = rows.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
              window.__gdrCurrentMonthReceipts = rows;
            }
          }
        }
      }
    } catch (error) {
      console.warn("[GharDekho] Could not load current-month renter receipts", error);
    }
    return { renters: renters.length, expected, received };
  }

  function localToday() {
    const date = new Date();
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  }

  function renderWorkspaceStats(data) {
    const statsNode = $("gdrOcrStats");
    if (!statsNode) return;
    statsNode.innerHTML =
      '<article class="gdr-ocr-stat"><small>ACTIVE RENTERS</small><strong>' + data.renters + '</strong><em>Live occupancy records</em></article>' +
      '<article class="gdr-ocr-stat"><small>MONTHLY RENT EXPECTED</small><strong>' + money(data.expected) + '</strong><em>Combined base rent for active renters</em></article>' +
      '<article class="gdr-ocr-stat"><small>RENT RECEIVED THIS MONTH</small><strong>' + (data.received === null ? "—" : money(data.received)) + '</strong><em>' + (data.received === null ? "Receipt summary unavailable" : "Owner-recorded ledger receipts") + '</em></article>';
    const renterCount = $("gdrOcrSideRenters");
    const expected = $("gdrOcrSideExpected");
    if (renterCount) renterCount.textContent = data.renters;
    if (expected) expected.textContent = money(data.expected);
  }

  function setManualRenterStatus(message, isError) {
    const status = $("gdrOcrAddStatus");
    if (!status) return;
    status.textContent = message || "";
    status.className = "gdr-ocr-add-status" + (isError ? " is-error" : " is-success");
  }

  function manualRenterStyles() {
    if ($("gdr-owner-manual-renter-style")) return;
    const style = document.createElement("style");
    style.id = "gdr-owner-manual-renter-style";
    style.textContent = [
      "#gdrOwnerCurrentRentersPage .gdr-ocr-head{align-items:flex-start}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-renter{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:46px;padding:0 17px;border:1px solid #176b5e;border-radius:13px;background:linear-gradient(180deg,#238474,#176b5e);color:#fff;font-size:13px;font-weight:900;box-shadow:0 4px 0 #0c5148,0 10px 18px rgba(23,107,94,.16);cursor:pointer;touch-action:manipulation}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-renter:active{transform:translateY(2px);box-shadow:0 2px 0 #0c5148}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-renter:focus-visible,#gdrOwnerCurrentRentersPage .gdr-ocr-add-panel button:focus-visible{outline:3px solid #6ba88d;outline-offset:3px}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-panel{display:grid;gap:14px;padding:20px;border:1px solid #d4e5da;border-radius:20px;background:linear-gradient(145deg,#fff,#f3f8f2);box-shadow:0 12px 26px rgba(28,73,49,.07)}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-panel[hidden]{display:none!important}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-panel-head h2{margin:3px 0 5px;color:#173b2b;font-size:20px}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-panel-head p{margin:0;color:#66796d;font-size:12px;line-height:1.5}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-eyebrow{color:#518166;font-size:10px;font-weight:950;letter-spacing:.15em;text-transform:uppercase}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-close{width:40px;min-height:40px;border:1px solid #d4e2d8;border-radius:12px;background:#fff;color:#315b43;font-size:22px;font-weight:800;cursor:pointer}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-form label{display:grid;gap:6px;min-width:0;color:#365747;font-size:12px;font-weight:850}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-form label:first-child{grid-column:1/-1}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-form input,#gdrOwnerCurrentRentersPage .gdr-ocr-add-form select{width:100%;min-width:0;min-height:45px;padding:10px 12px;border:1px solid #d1e0d5;border-radius:11px;background:#fff;color:#203c2b;font:inherit}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-form input:focus,#gdrOwnerCurrentRentersPage .gdr-ocr-add-form select:focus{outline:3px solid rgba(81,129,102,.18);border-color:#619575}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-help{grid-column:1/-1;margin:0;color:#718277;font-size:11px;line-height:1.5}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-status{grid-column:1/-1;min-height:18px;margin:0;color:#326e4c;font-size:12px;font-weight:750}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-status.is-error{color:#b33b35}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-actions{grid-column:1/-1;display:flex;justify-content:flex-end;gap:9px}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-actions button{min-height:44px;padding:0 16px;border:1px solid #d3e0d7;border-radius:11px;background:#fff;color:#3f614c;font-weight:850;cursor:pointer}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-actions button[type=submit]{border-color:#176b5e;background:linear-gradient(180deg,#238474,#176b5e);color:#fff;box-shadow:0 3px 0 #0c5148}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-add-actions button:disabled{opacity:.58;cursor:not-allowed}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-workspace-notice{padding:10px 13px;border:1px solid #d2e5d8;border-radius:11px;background:#eff8f0;color:#27603e;font-size:12px;font-weight:800}",
      "#gdrOwnerCurrentRentersPage .gdr-ocr-workspace-notice[hidden]{display:none!important}",
      "@media(max-width:640px){#gdrOwnerCurrentRentersPage .gdr-ocr-head{align-items:stretch;flex-direction:column}#gdrOwnerCurrentRentersPage .gdr-ocr-add-renter{width:100%}#gdrOwnerCurrentRentersPage .gdr-ocr-add-panel{padding:15px}#gdrOwnerCurrentRentersPage .gdr-ocr-add-form{grid-template-columns:1fr}#gdrOwnerCurrentRentersPage .gdr-ocr-add-form label:first-child,#gdrOwnerCurrentRentersPage .gdr-ocr-add-help,#gdrOwnerCurrentRentersPage .gdr-ocr-add-status,#gdrOwnerCurrentRentersPage .gdr-ocr-add-actions{grid-column:1}#gdrOwnerCurrentRentersPage .gdr-ocr-add-actions{display:grid;grid-template-columns:1fr}#gdrOwnerCurrentRentersPage .gdr-ocr-add-actions button{width:100%}}"
    ].join("\n");
    document.head.appendChild(style);
  }

  async function loadManualRenterProperties() {
    const select = $("gdrOcrAddProperty");
    const save = $("gdrOcrAddSave");
    if (!select) return;
    const client = db();
    if (!client) {
      select.innerHTML = '<option value="">Account service unavailable</option>';
      if (save) save.disabled = true;
      setManualRenterStatus("Refresh the dashboard and try again.", true);
      return;
    }
    select.innerHTML = '<option value="">Loading your properties…</option>';
    if (save) save.disabled = true;
    setManualRenterStatus("Loading properties and availability…", false);
    try {
      const auth = await client.auth.getUser();
      if (auth.error || !auth.data?.user) throw new Error("Please sign in again to add a renter.");
      const owner = await client.from("owners").select("id").eq("user_id", auth.data.user.id).maybeSingle();
      if (owner.error || !owner.data?.id) throw new Error("Owner profile could not be found.");
      const results = await Promise.all([
        client.from("properties")
          .select("id,title,name,address,location,rent,listing_type,total_beds,available_beds,status")
          .eq("owner_id", owner.data.id)
          .is("deleted_at", null)
          .order("created_at", {ascending:false}),
        client.from("property_occupancies")
          .select("property_id")
          .eq("owner_id", owner.data.id)
          .is("released_at", null)
      ]);
      if (results[0].error) throw results[0].error;
      if (results[1].error) throw results[1].error;
      const properties = Array.isArray(results[0].data) ? results[0].data : [];
      const activeHomes = new Set((results[1].data || []).map(row => String(row.property_id)));
      select.replaceChildren(new Option("Choose a property", ""));
      let availableCount = 0;
      properties.forEach(property => {
        const type = String(property.listing_type || "home").toLowerCase();
        const isHome = type === "home";
        const beds = Number(property.available_beds || 0);
        const status = String(property.status || "").toLowerCase();
        const unavailable = isHome
          ? activeHomes.has(String(property.id)) || ["occupied", "soon_available"].includes(status)
          : beds < 1;
        const title = property.title || property.name || "Rental property";
        const place = property.address || property.location || "";
        const typeLabel = isHome ? "Home" : (type === "hostel" ? "Hostel" : "PG");
        const capacity = isHome ? typeLabel : typeLabel + " · " + beds + "/" + Number(property.total_beds || 0) + " beds available";
        const rent = property.rent == null ? "" : " · " + money(property.rent) + "/month";
        const option = new Option(title + (place ? " · " + place : "") + " · " + capacity + rent + (unavailable ? " · Not available" : ""), String(property.id));
        option.disabled = unavailable;
        select.add(option);
        if (!unavailable) availableCount++;
      });
      if (!properties.length) {
        setManualRenterStatus("List a property before adding a renter.", true);
      } else if (!availableCount) {
        setManualRenterStatus("No vacant home or PG/Hostel bed is available right now.", true);
      } else {
        setManualRenterStatus("This can be any renter—even someone who has never created a GDR account.", false);
      }
      if (save) save.disabled = availableCount === 0;
      const moveIn = $("gdrOcrMoveIn");
      if (moveIn) {
        moveIn.max = localToday();
        if (!moveIn.value) moveIn.value = localToday();
      }
      const moveOut = $("gdrOcrExpectedMoveOut");
      if (moveOut) moveOut.min = moveIn?.value || localToday();
    } catch (error) {
      select.replaceChildren(new Option("Could not load properties", ""));
      if (save) save.disabled = true;
      setManualRenterStatus(error.message || "Could not load your properties.", true);
    }
  }

  function bindManualRenterActions() {
    const add = $("gdrOcrAddRenter");
    const panel = $("gdrOcrAddRenterPanel");
    const form = $("gdrOcrAddForm");
    if (!add || !panel || !form || add.dataset.gdrBound === "1") return;
    add.dataset.gdrBound = "1";
    const hide = () => {
      panel.hidden = true;
      add.setAttribute("aria-expanded", "false");
    };
    const show = async () => {
      panel.hidden = false;
      add.setAttribute("aria-expanded", "true");
      panel.scrollIntoView({behavior:"smooth",block:"nearest"});
      await loadManualRenterProperties();
      $("gdrOcrRenterName")?.focus({preventScroll:true});
    };
    add.addEventListener("click", () => {
      if (panel.hidden) show();
      else hide();
    });
    $("gdrOcrAddCancel")?.addEventListener("click", hide);
    $("gdrOcrAddClose")?.addEventListener("click", hide);
    const propertySelect = $("gdrOcrAddProperty");
    propertySelect?.addEventListener("change", () => {
      const option = propertySelect.selectedOptions[0];
      const rentInput = $("gdrOcrAddRenterPanel")?.querySelector('[name="monthly_rent"]');
      const match = option && option.textContent.match(/₹([\d,]+(?:\.\d+)?)(?:\/month)/);
      if (rentInput && !rentInput.value && match) rentInput.placeholder = "Defaults to ₹" + match[1];
    });
    const moveIn = $("gdrOcrMoveIn");
    const moveOut = $("gdrOcrExpectedMoveOut");
    moveIn?.addEventListener("change", () => {
      if (moveOut) moveOut.min = moveIn.value || localToday();
    });
    form.addEventListener("submit", saveManualRenter);
  }

  async function saveManualRenter(event) {
    event.preventDefault();
    if (savingManualRenter) return;
    const form = event.currentTarget;
    const client = db();
    if (!client) {
      setManualRenterStatus("Account service unavailable. Refresh and try again.", true);
      return;
    }
    const propertyId = form.elements.property_id.value;
    const name = form.elements.renter_name.value.trim();
    let phone = form.elements.renter_phone.value.replace(/[^0-9]/g, "");
    const moveIn = form.elements.move_in_date.value || localToday();
    const moveOut = form.elements.expected_move_out_at.value || null;
    if (phone.length === 12 && phone.startsWith("91")) phone = phone.slice(-10);
    if (!propertyId || !name || name.length < 2) {
      setManualRenterStatus("Choose a property and enter the renter name.", true);
      return;
    }
    if (phone && !/^[6-9][0-9]{9}$/.test(phone)) {
      setManualRenterStatus("Enter a valid 10-digit Indian mobile number, or leave it blank.", true);
      return;
    }
    if (moveOut && moveOut < moveIn) {
      setManualRenterStatus("Expected move-out date cannot be earlier than move-in date.", true);
      return;
    }
    const button = $("gdrOcrAddSave");
    savingManualRenter = true;
    if (button) {
      button.disabled = true;
      button.textContent = "Saving renter…";
    }
    setManualRenterStatus("Saving this renter to your private tenancy records…", false);
    try {
      const monthlyRent = form.elements.monthly_rent.value === "" ? null : Number(form.elements.monthly_rent.value);
      const deposit = Number(form.elements.security_deposit_agreed.value || 0);
      const dueDay = Number(form.elements.rent_due_day.value || 5);
      const graceDays = Number(form.elements.grace_period_days.value || 0);
      if (monthlyRent !== null && (!Number.isFinite(monthlyRent) || monthlyRent < 0)) throw new Error("Enter a valid monthly rent.");
      if (!Number.isFinite(deposit) || deposit < 0) throw new Error("Enter a valid security deposit.");
      if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) throw new Error("Rent due day must be from 1 to 28.");
      if (!Number.isInteger(graceDays) || graceDays < 0 || graceDays > 30) throw new Error("Grace period must be from 0 to 30 days.");
      const result = await client.rpc("owner_create_renter_tenancy", {
        p_property_id: propertyId,
        p_renter_name: name,
        p_renter_phone: phone || null,
        p_renter_email: form.elements.renter_email.value.trim() || null,
        p_unit_label: form.elements.unit_label.value.trim() || null,
        p_move_in_date: moveIn,
        p_expected_move_out_at: moveOut,
        p_monthly_rent: monthlyRent,
        p_security_deposit_agreed: deposit,
        p_rent_due_day: dueDay,
        p_grace_period_days: graceDays,
        p_current_address: form.elements.current_address.value.trim() || null,
        p_emergency_contact_name: form.elements.emergency_contact_name.value.trim() || null,
        p_emergency_contact_phone: form.elements.emergency_contact_phone.value.trim() || null,
        p_special_terms: form.elements.special_terms.value.trim() || null
      });
      if (result.error) throw result.error;
      panel.hidden = true;
      add.setAttribute("aria-expanded", "false");
      form.reset();
      try {
        if (typeof window.loadOwnerProperties === "function") {
          await window.loadOwnerProperties();
        }
        renderWorkspaceStats(await stats());
      } catch (refreshError) {
        console.warn("[GharDekho] Renter was saved, but the workspace refresh failed", refreshError);
      }
      const notice = $("gdrOcrNotice");
      if (notice) {
        notice.hidden = false;
        notice.textContent = "Renter tenancy created successfully. No GDR account was created. Open the renter profile to generate a secure account-link invitation.";
      }
      setManualRenterStatus("", false);
    } catch (error) {
      setManualRenterStatus(error.message || "Could not add this renter. Please try again.", true);
    } finally {
      savingManualRenter = false;
      if (button) {
        button.disabled = false;
        button.textContent = "Add renter";
      }
    }
  }

  async function open() {
    if (busy) return;
    const section = document.querySelector("#ownerDashboard .owner-occupancy-card");
    if (!section) return;
    busy = true;
    try {
      styles();
      manualRenterStyles();
      removeRedundantHeadingIcon();
      returnScroll = window.scrollY;
      previousBodyOverflow = document.body.style.overflow || "";
      if (!page) {
        page = document.createElement("section");
        page.id = "gdrOwnerCurrentRentersPage";
        page.setAttribute("aria-label", "Current Renters dashboard");
        page.innerHTML = '<div class="gdr-ocr-shell"><div class="gdr-ocr-brandbar"><div class="gdr-ocr-brand"><span class="gdr-ocr-brandmark">GDR</span><div><p class="gdr-ocr-brandname">GDR RENTERS</p><p class="gdr-ocr-brandtag">Rental operations / owner console</p></div></div><button type="button" class="gdr-ocr-home" id="gdrOcrHome"><span class="gdr-ocr-home-icon" aria-hidden="true">⌂</span><span>Back to Home</span></button></div><header class="gdr-ocr-head"><div><p class="gdr-ocr-kicker">OWNER WORKSPACE / TENANCY</p><h1 class="gdr-ocr-title">Current Renters</h1><p class="gdr-ocr-subtitle">Your active tenants, rental details and monthly rent overview.</p></div><button type="button" class="gdr-ocr-add-renter" id="gdrOcrAddRenter" aria-expanded="false" aria-controls="gdrOcrAddRenterPanel">＋ Add renter</button></header><section class="gdr-ocr-add-panel" id="gdrOcrAddRenterPanel" hidden><div class="gdr-ocr-add-panel-head"><div><span class="gdr-ocr-add-eyebrow">DIRECT / EXTERNAL TENANCY</span><h2>Add a renter</h2><p>Add anyone renting your property directly. They do not need a GDR account or login.</p></div><button type="button" class="gdr-ocr-add-close" id="gdrOcrAddClose" aria-label="Close add renter form">×</button></div><form id="gdrOcrAddForm" class="gdr-ocr-add-form"><label>Property<select id="gdrOcrAddProperty" name="property_id" required><option value="">Choose a property</option></select></label><label>Renter name<input id="gdrOcrRenterName" name="renter_name" type="text" maxlength="120" required placeholder="Full name"></label><label>Phone number (optional)<input name="renter_phone" type="tel" inputmode="numeric" maxlength="12" placeholder="10-digit mobile number"></label><label>Email address (optional)<input name="renter_email" type="email" maxlength="254" placeholder="renter@example.com"></label><label>Room / Unit (optional)<input name="unit_label" type="text" maxlength="80" placeholder="e.g. Room 203"></label><label>Move-in date<input id="gdrOcrMoveIn" name="move_in_date" type="date" required></label><label>Expected move-out (optional)<input id="gdrOcrExpectedMoveOut" name="expected_move_out_at" type="date"></label><label>Agreed monthly rent (₹)<input name="monthly_rent" type="number" min="0" max="10000000" step="0.01" placeholder="Defaults to property rent"></label><label>Security deposit agreed (₹)<input name="security_deposit_agreed" type="number" min="0" max="10000000" step="0.01" value="0"></label><label>Rent due day (1–28)<input name="rent_due_day" type="number" min="1" max="28" value="5" required></label><label>Grace period (days)<input name="grace_period_days" type="number" min="0" max="30" value="0" required></label><label class="gdr-ocr-form-full">Current address (optional)<textarea name="current_address" rows="2" maxlength="500" placeholder="Renter's current address"></textarea></label><label>Emergency contact name<input name="emergency_contact_name" type="text" maxlength="120"></label><label>Emergency contact phone<input name="emergency_contact_phone" type="tel" maxlength="30"></label><label class="gdr-ocr-form-full">Special tenancy terms (optional)<textarea name="special_terms" rows="3" maxlength="2000" placeholder="Agreed terms, restrictions or notes"></textarea></label><p class="gdr-ocr-add-help">This creates an owner-managed tenancy record. No GDR login is created. You can later generate a secure account-link invitation for the renter.</p><p id="gdrOcrAddStatus" class="gdr-ocr-add-status" aria-live="polite"></p><div class="gdr-ocr-add-actions"><button type="button" id="gdrOcrAddCancel">Cancel</button><button type="submit" id="gdrOcrAddSave">Add renter</button></div></form></section><div id="gdrOcrNotice" class="gdr-ocr-workspace-notice" role="status" aria-live="polite" hidden></div><div class="gdr-ocr-stats" id="gdrOcrStats"><article class="gdr-ocr-stat"><small>ACTIVE RENTERS</small><strong>—</strong><em>Loading live records</em></article><article class="gdr-ocr-stat"><small>MONTHLY RENT EXPECTED</small><strong>—</strong><em>Based on active tenancies</em></article><article class="gdr-ocr-stat"><small>RENT RECEIVED THIS MONTH</small><strong>—</strong><em>Owner-recorded receipts only</em></article></div><div class="gdr-ocr-content"><div class="gdr-ocr-list" id="gdrOcrList"></div><aside class="gdr-ocr-side"><section class="gdr-ocr-sidecard"><p class="gdr-ocr-side-kicker">TENANCY SNAPSHOT</p><h2>Portfolio at a glance</h2><strong class="gdr-ocr-side-number" id="gdrOcrSideRenters">—</strong><p>Active rental relationships linked to your owner account.</p><strong class="gdr-ocr-side-number" id="gdrOcrSideExpected">—</strong><p>Combined monthly base rent from active properties.</p></section><section class="gdr-ocr-sidecard"><p class="gdr-ocr-side-kicker">QUICK GUIDE</p><h2>Manage with clarity</h2><p>Open any renter card to view their profile, update contact details, manage additional charges, record partial or full rent receipts, and configure due dates and late-fee rules.</p></section><div class="gdr-ocr-building" aria-hidden="true"></div></aside></div><footer class="gdr-ocr-footer"><span>GDR RENTERS · GHARDEKHO</span><span>OWNER MANAGEMENT SPACE</span></footer></div>';
        document.body.appendChild(page);
        $("gdrOcrHome").addEventListener("click", function(event){event.preventDefault();event.stopPropagation();close();});
        bindManualRenterActions();
      }
      occupancySection = section;
      originalParent = section.parentNode;
      originalNext = section.nextSibling;
      const list = $("gdrOcrList");
      if (!list) throw new Error("Current Renters list container is unavailable.");
      list.appendChild(section);
      page.hidden = false;
      document.body.classList.add("gdr-current-renters-open");
      document.body.style.overflow = "hidden";
      page.scrollTop = 0;
      renderWorkspaceStats(await stats());
    } catch (error) {
      console.error("[GharDekho] Current Renters workspace failed to open", error);
      if (page) page.hidden = true;
      document.body.classList.remove("gdr-current-renters-open");
      document.body.style.overflow = previousBodyOverflow;
      if (occupancySection && originalParent) {
        if (originalNext && originalNext.parentNode === originalParent) originalParent.insertBefore(occupancySection, originalNext);
        else originalParent.appendChild(occupancySection);
      }
      occupancySection = null; originalParent = null; originalNext = null;
      const status = document.getElementById("backendMessage");
      if (status) { status.textContent = error.message || "Could not open Current Renters. Please try again."; status.className = "backend-message error"; }
    } finally {
      busy = false;
    }
  }

  function close() {
    if (occupancySection && originalParent) {
      if (originalNext && originalNext.parentNode === originalParent) originalParent.insertBefore(occupancySection, originalNext);
      else originalParent.appendChild(occupancySection);
    }
    if (page) { page.hidden = true; page.scrollTop = 0; }
    const addPanel = $("gdrOcrAddRenterPanel"); if (addPanel) addPanel.hidden = true;
    const addButton = $("gdrOcrAddRenter"); if (addButton) addButton.setAttribute("aria-expanded", "false");
    document.body.classList.remove("gdr-current-renters-open");
    document.body.style.overflow = previousBodyOverflow;
    requestAnimationFrame(()=>window.scrollTo({ top: returnScroll, behavior: "smooth" }));
    occupancySection = null;
    originalParent = null;
    originalNext = null;
  }

  function bindButton() {
    const button = $("ownerCurrentRentersBtn");
    if (!button || button.dataset.gdrBound === "1") return;
    button.dataset.gdrBound = "1";
    button.addEventListener("click", open);
  }

  function ensureRenterActions(root = document) {
    const selector = "#ownerDashboard .owner-occupancy-card .gd-current-renter-card-v2,#gdrOwnerCurrentRentersPage .gd-current-renter-card-v2";
    const cards = [];
    if (root && root.nodeType === 1 && root.matches && root.matches(selector)) cards.push(root);
    if (root && root.querySelectorAll) cards.push(...root.querySelectorAll(selector));
    cards.forEach(card => {
      if (card.querySelector(".gd-current-renter-view-action")) return;
      const action=document.createElement("span");
      action.className="gd-current-renter-view-action";
      action.setAttribute("aria-hidden","true");
      action.textContent="View Details →";
      card.appendChild(action);
    });
  }

  function isCurrentRenterMountNode(node) {
    if (!node || node.nodeType !== 1) return false;
    const selector = ".owner-dashboard-quick-grid,.owner-occupancy-card,.gd-current-renter-card-v2,#gdrOwnerCurrentRentersPage";
    return !!((node.matches && node.matches(selector)) || (node.querySelector && node.querySelector(selector)));
  }

  function scheduleCurrentRenterRefresh(nodes) {
    nodes.forEach(node => pendingRenterNodes.add(node));
    if (currentRenterFrame) return;
    const run = () => {
      currentRenterFrame = 0;
      addEntryCard();
      bindButton();
      const batch = Array.from(pendingRenterNodes);
      pendingRenterNodes.clear();
      batch.forEach(node => ensureRenterActions(node));
    };
    currentRenterFrame = typeof window.requestAnimationFrame === "function"
      ? window.requestAnimationFrame(run)
      : window.setTimeout(run, 16);
  }

  function observeCurrentRenterMounts() {
    if (!document.body || currentRenterObserver) return;
    currentRenterObserver = new MutationObserver(records => {
      const added = [];
      records.forEach(record => Array.from(record.addedNodes || []).forEach(node => {
        if (isCurrentRenterMountNode(node)) added.push(node);
      }));
      if (added.length) scheduleCurrentRenterRefresh(added);
    });
    currentRenterObserver.observe(document.body, { childList: true, subtree: true });
  }

  function boot() {
    styles();
    addEntryCard();
    bindButton();
    ensureRenterActions();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { boot(); observeCurrentRenterMounts(); }, { once: true });
  } else {
    boot();
    observeCurrentRenterMounts();
  }
  window.GDROwnerCurrentRenters = { open, close };
})();