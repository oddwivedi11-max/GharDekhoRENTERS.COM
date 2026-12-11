(function () {
  "use strict";
  const $ = (id, root = document) => root.getElementById(id);
  const money = value => "₹" + new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Number(value || 0));
  const db = () => window.__gdrSupabaseClient || window.supabaseClient || null;
  let page = null, occupancySection = null, originalParent = null, originalNext = null, returnScroll = 0, previousBodyOverflow = "", busy = false;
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

      /* Premium Current Renters workspace — warm ivory, forest green and quiet brass. */
      #gdrOwnerCurrentRentersPage{
        padding:clamp(13px,2.2vw,30px)!important;
        background:
          radial-gradient(circle at 96% 0%,rgba(34,104,77,.09),transparent 28rem),
          linear-gradient(180deg,#f6f8f3 0%,#eef3ed 100%)!important;
        color:#1c332a!important;
        overscroll-behavior:contain;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-shell{
        width:min(1260px,100%)!important;
        min-height:calc(100vh - 60px)!important;
        gap:19px!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-brandbar{
        display:flex!important;align-items:center!important;justify-content:space-between!important;
        gap:16px!important;padding:2px 2px 14px!important;
        border-bottom:1px solid #dbe6dc!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-brandbar .gdr-ocr-brand{display:flex!important}
      #gdrOwnerCurrentRentersPage .gdr-ocr-brandmark{
        width:46px!important;height:46px!important;flex:0 0 46px!important;
        border:1px solid #c5d8c8!important;border-radius:15px!important;
        background:linear-gradient(145deg,#1e5943,#103b2c)!important;color:#f5f8ee!important;
        font:950 13px/1 "Arial Black",sans-serif!important;letter-spacing:.02em!important;
        box-shadow:0 5px 0 #0b2c20,0 10px 18px rgba(18,60,42,.16)!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-brandname{
        margin:0!important;color:#153e30!important;font-family:inherit!important;
        font-size:16px!important;font-weight:950!important;letter-spacing:.12em!important;
        text-shadow:none!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-brandtag{
        margin:5px 0 0!important;color:#7d8e7c!important;font-family:inherit!important;
        font-size:9px!important;font-weight:850!important;letter-spacing:.13em!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-home{
        display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:9px!important;
        width:auto!important;min-width:0!important;min-height:44px!important;padding:0 16px!important;
        border:1px solid #bfd4c3!important;border-radius:13px!important;
        background:linear-gradient(180deg,#fff,#f5f8f2)!important;color:#1b5b41!important;
        font:850 12px/1 inherit!important;white-space:nowrap!important;
        box-shadow:0 3px 0 #e0e9df,0 8px 18px rgba(24,70,47,.07)!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-home-icon{font-size:18px!important}
      #gdrOwnerCurrentRentersPage .gdr-ocr-head{
        display:flex!important;align-items:flex-end!important;justify-content:space-between!important;
        gap:18px!important;margin:0!important;padding:3px 2px 0!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-kicker{
        margin:0 0 8px!important;color:#9b7741!important;font-size:10px!important;
        font-weight:950!important;letter-spacing:.19em!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-title{
        margin:0!important;color:#153f30!important;font-size:clamp(29px,4.2vw,42px)!important;
        font-weight:950!important;letter-spacing:-.055em!important;line-height:1.02!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-subtitle{
        max-width:680px!important;margin:9px 0 0!important;color:#687b70!important;
        font-size:14px!important;line-height:1.6!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-head-status{
        display:inline-flex!important;align-items:center!important;gap:8px!important;flex:0 0 auto!important;
        min-height:34px!important;padding:0 12px!important;border:1px solid #c9decf!important;
        border-radius:999px!important;background:#eff7ef!important;color:#286246!important;
        font-size:9px!important;font-weight:950!important;letter-spacing:.12em!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-head-status i{
        width:7px!important;height:7px!important;border-radius:50%!important;background:#3c9b63!important;
        box-shadow:0 0 0 4px rgba(60,155,99,.12)!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-stats{
        display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;
        gap:13px!important;margin:0!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-stat{
        min-width:0!important;padding:17px 18px 16px!important;
        border:1px solid #dce7dc!important;border-radius:19px!important;
        background:linear-gradient(150deg,#fff 0%,#f8faf5 100%)!important;
        box-shadow:0 8px 22px rgba(24,62,43,.055),inset 0 1px 0 #fff!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-stat-top{
        display:flex!important;align-items:center!important;justify-content:space-between!important;gap:10px!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-stat small{
        color:#829183!important;font-size:9px!important;font-weight:950!important;
        letter-spacing:.13em!important;line-height:1.35!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-stat-icon{
        display:grid!important;place-items:center!important;width:31px!important;height:31px!important;flex:0 0 31px!important;
        border:1px solid #d3e2d4!important;border-radius:11px!important;
        background:#edf5ec!important;color:#286348!important;font-size:17px!important;font-weight:900!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-stat strong{
        display:block!important;margin:10px 0 0!important;color:#183f30!important;
        font-size:clamp(23px,2.6vw,31px)!important;font-weight:950!important;
        letter-spacing:-.045em!important;line-height:1.08!important;overflow-wrap:anywhere!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-stat em{
        display:block!important;margin:6px 0 0!important;color:#819083!important;
        font-size:10px!important;font-style:normal!important;line-height:1.45!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-content{
        display:grid!important;grid-template-columns:minmax(0,1.55fr) minmax(290px,.82fr)!important;
        gap:17px!important;align-items:start!important;flex:1 0 auto!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-list{
        min-width:0!important;padding:clamp(16px,2.2vw,23px)!important;
        border:1px solid #dce6dc!important;border-radius:22px!important;
        background:linear-gradient(180deg,#fff 0%,#fcfdf9 100%)!important;
        box-shadow:0 12px 30px rgba(26,65,44,.06)!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-list .premium-section-heading{margin-bottom:14px!important}
      #gdrOwnerCurrentRentersPage .gdr-ocr-list #ownerOccupancyContainer{margin-top:14px!important}
      #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-current-renter-card,
      #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-current-renter-card-v2{
        border-color:#e0e9e0!important;border-radius:16px!important;
        box-shadow:0 5px 15px rgba(22,61,40,.045)!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-renter-empty{
        position:relative!important;display:grid!important;justify-items:center!important;
        gap:11px!important;min-height:230px!important;margin:0!important;padding:30px 20px!important;
        overflow:hidden!important;text-align:center!important;
        border:1px dashed #bcd2c0!important;border-radius:19px!important;
        background:
          radial-gradient(circle at 50% 0%,rgba(59,133,87,.09),transparent 68%),
          linear-gradient(180deg,#f8fbf6 0%,#f1f7ef 100%)!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-renter-empty:before{
        content:"OCCUPANCY STATUS"!important;display:block!important;
        color:#77917a!important;font-size:9px!important;font-weight:950!important;letter-spacing:.18em!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-renter-empty-icon{
        display:grid!important;place-items:center!important;width:62px!important;height:62px!important;
        margin:0!important;border:1px solid #c7ddca!important;border-radius:20px!important;
        background:linear-gradient(145deg,#e5f1e3,#f8fbf4)!important;color:#2b6948!important;
        font-size:29px!important;box-shadow:0 7px 18px rgba(34,93,57,.10)!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-renter-empty strong{
        display:block!important;margin:0!important;color:#1c4b35!important;
        font-size:21px!important;font-weight:950!important;letter-spacing:-.025em!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-renter-empty p{
        max-width:500px!important;margin:0!important;color:#728477!important;
        font-size:13px!important;line-height:1.7!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-side{display:flex!important;flex-direction:column!important;gap:14px!important;min-width:0!important}
      #gdrOwnerCurrentRentersPage .gdr-ocr-sidecard{
        min-width:0!important;padding:19px!important;border:1px solid #dce7dc!important;
        border-radius:20px!important;background:linear-gradient(155deg,#fff 0%,#f8faf5 100%)!important;
        box-shadow:0 10px 25px rgba(24,62,43,.05)!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-side-kicker{
        margin:0 0 7px!important;color:#9a7847!important;font-size:9px!important;
        font-weight:950!important;letter-spacing:.17em!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-sidecard h2{
        margin:0!important;color:#1c4432!important;font-size:18px!important;
        font-weight:900!important;letter-spacing:-.035em!important;line-height:1.2!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-side-desc{
        margin:7px 0 0!important;color:#7a897c!important;font-size:11px!important;line-height:1.55!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-side-metrics{
        display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;
        gap:9px!important;margin:15px 0 0!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-side-metric{
        min-width:0!important;padding:13px!important;border:1px solid #e0e9df!important;
        border-radius:14px!important;background:#f4f8f1!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-side-metric small{
        display:block!important;color:#879586!important;font-size:8px!important;
        font-weight:950!important;letter-spacing:.10em!important;line-height:1.4!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-side-number{
        display:block!important;margin:8px 0 3px!important;color:#1a5036!important;
        font-size:clamp(19px,2vw,25px)!important;font-weight:950!important;
        letter-spacing:-.045em!important;overflow-wrap:anywhere!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-side-metric span{
        display:block!important;color:#89978a!important;font-size:9px!important;line-height:1.4!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-side-footnote{
        display:flex!important;align-items:flex-start!important;gap:8px!important;
        margin:12px 0 0!important;color:#718273!important;font-size:10px!important;line-height:1.55!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-side-footnote span{
        display:grid!important;place-items:center!important;flex:0 0 16px!important;width:16px!important;height:16px!important;
        border-radius:50%!important;background:#e5f0e3!important;color:#39704b!important;
        font-size:10px!important;font-weight:950!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-guide-list{
        display:grid!important;gap:0!important;margin:13px 0 0!important;padding:0!important;list-style:none!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-guide-item{
        display:grid!important;grid-template-columns:31px minmax(0,1fr)!important;
        gap:10px!important;align-items:start!important;padding:12px 0!important;
        border-top:1px solid #e8eee6!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-guide-index{
        display:grid!important;place-items:center!important;width:29px!important;height:29px!important;
        border:1px solid #d2e2d1!important;border-radius:10px!important;background:#eef5eb!important;
        color:#34704c!important;font-size:9px!important;font-weight:950!important;letter-spacing:.04em!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-guide-item strong{
        display:block!important;margin:1px 0 4px!important;color:#294d38!important;
        font-size:11px!important;font-weight:900!important;line-height:1.35!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-guide-item small{
        display:block!important;color:#829083!important;font-size:10px!important;line-height:1.55!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-note-card{
        display:flex!important;align-items:flex-start!important;gap:11px!important;
        padding:15px!important;border:1px solid #244e3c!important;border-radius:17px!important;
        background:linear-gradient(145deg,#194a35,#103827)!important;
        box-shadow:0 8px 18px rgba(16,56,39,.13)!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-note-icon{
        display:grid!important;place-items:center!important;flex:0 0 29px!important;width:29px!important;height:29px!important;
        border-radius:10px!important;background:rgba(218,239,207,.14)!important;color:#d9edc9!important;font-size:15px!important;font-weight:950!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-note-card strong{
        display:block!important;color:#f5f9ef!important;font-size:11px!important;font-weight:900!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-note-card p{
        margin:4px 0 0!important;color:#c6d8c9!important;font-size:10px!important;line-height:1.55!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-footer{
        display:flex!important;align-items:center!important;justify-content:space-between!important;
        gap:12px!important;padding:12px 3px 3px!important;border-top:1px solid #dbe6dc!important;
        color:#8b998b!important;font-size:9px!important;font-weight:850!important;letter-spacing:.13em!important;
      }
      #gdrOwnerCurrentRentersPage .gdr-ocr-footer i{color:#b39a69!important;font-style:normal!important}
      @media(max-width:850px){
        #gdrOwnerCurrentRentersPage .gdr-ocr-content{grid-template-columns:1fr!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-side{display:grid!important;grid-template-columns:1fr 1fr!important;align-items:start!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-note-card{grid-column:1/-1!important}
      }
      @media(max-width:700px){
        #gdrOwnerCurrentRentersPage{padding:max(12px,env(safe-area-inset-top)) 12px max(14px,env(safe-area-inset-bottom))!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-shell{min-height:0!important;gap:14px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-brandbar{align-items:center!important;flex-wrap:nowrap!important;padding:0 0 12px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-brand{gap:9px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-brandmark{width:40px!important;height:40px!important;flex-basis:40px!important;border-radius:13px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-brandname{font-size:13px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-brandtag{max-width:180px!important;font-size:7px!important;letter-spacing:.10em!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-brandbar>.gdr-ocr-home{width:auto!important;min-height:39px!important;padding:0 10px!important;font-size:10px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-head{align-items:flex-start!important;flex-direction:column!important;gap:9px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-title{font-size:30px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-subtitle{max-width:100%!important;margin-top:7px!important;font-size:12px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-head-status{min-height:29px!important;font-size:8px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-stats{grid-template-columns:1fr 1fr!important;gap:8px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-stat{padding:12px!important;border-radius:16px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-stat:last-child{grid-column:1/-1!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-stat small{font-size:8px!important;letter-spacing:.08em!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-stat-icon{width:27px!important;height:27px!important;flex-basis:27px!important;border-radius:9px!important;font-size:14px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-stat strong{font-size:21px!important;margin-top:8px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-stat em{font-size:9px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-content{grid-template-columns:1fr!important;gap:11px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-list{padding:13px!important;border-radius:18px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-renter-empty{min-height:195px!important;padding:22px 14px!important;gap:9px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-renter-empty-icon{width:54px!important;height:54px!important;border-radius:17px!important;font-size:25px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-renter-empty strong{font-size:18px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-list .gd-renter-empty p{font-size:11px!important;line-height:1.6!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-side{display:grid!important;grid-template-columns:1fr!important;gap:11px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-sidecard{padding:16px!important;border-radius:18px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-side-metrics{gap:8px!important;margin-top:12px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-side-metric{padding:11px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-side-number{font-size:21px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-note-card{grid-column:auto!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-footer{font-size:8px!important;letter-spacing:.08em!important}
      }
      @media(max-width:380px){
        #gdrOwnerCurrentRentersPage .gdr-ocr-brandtag{max-width:132px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-home{gap:5px!important;padding:0 8px!important;font-size:9px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-title{font-size:27px!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-side-metrics{grid-template-columns:1fr!important}
        #gdrOwnerCurrentRentersPage .gdr-ocr-stat strong{font-size:19px!important}
      }
      @media(prefers-reduced-motion:reduce){
        #gdrOwnerCurrentRentersPage *,#gdrOwnerCurrentRentersPage *::before,#gdrOwnerCurrentRentersPage *::after{
          scroll-behavior:auto!important;transition:none!important;animation:none!important;
        }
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
    const expected = renters.reduce((sum, row) => sum + Number(row.property?.rent || 0), 0);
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

  async function open() {
    if (busy) return;
    const section = document.querySelector("#ownerDashboard .owner-occupancy-card");
    if (!section) return;
    busy = true;
    try {
      styles();
      removeRedundantHeadingIcon();
      returnScroll = window.scrollY;
      previousBodyOverflow = document.body.style.overflow || "";
      if (!page) {
        page = document.createElement("section");
        page.id = "gdrOwnerCurrentRentersPage";
        page.setAttribute("aria-label", "Current Renters dashboard");
        page.innerHTML = '<div class="gdr-ocr-shell">
  <div class="gdr-ocr-brandbar">
    <div class="gdr-ocr-brand">
      <span class="gdr-ocr-brandmark">GDR</span>
      <div>
        <p class="gdr-ocr-brandname">GHARDEKHO</p>
        <p class="gdr-ocr-brandtag">OWNER CONSOLE · RENTAL OPERATIONS</p>
      </div>
    </div>
    <button type="button" class="gdr-ocr-home" id="gdrOcrHome">
      <span class="gdr-ocr-home-icon" aria-hidden="true">←</span>
      <span>Owner Dashboard</span>
    </button>
  </div>
  <header class="gdr-ocr-head">
    <div class="gdr-ocr-head-copy">
      <p class="gdr-ocr-kicker">OWNER WORKSPACE <span aria-hidden="true">/</span> TENANCY</p>
      <h1 class="gdr-ocr-title">Current Renters</h1>
      <p class="gdr-ocr-subtitle">Your active tenants, monthly rent and recorded receipts — organised in one clear workspace.</p>
    </div>
    <div class="gdr-ocr-head-status"><i aria-hidden="true"></i><span>LIVE ACCOUNT SUMMARY</span></div>
  </header>
  <div class="gdr-ocr-stats" id="gdrOcrStats">
    <article class="gdr-ocr-stat">
      <div class="gdr-ocr-stat-top"><small>ACTIVE RENTERS</small><span class="gdr-ocr-stat-icon" aria-hidden="true">⌂</span></div>
      <strong>—</strong><em>Current occupancy records</em>
    </article>
    <article class="gdr-ocr-stat">
      <div class="gdr-ocr-stat-top"><small>MONTHLY RENT EXPECTED</small><span class="gdr-ocr-stat-icon" aria-hidden="true">₹</span></div>
      <strong>—</strong><em>Combined base rent for active tenancies</em>
    </article>
    <article class="gdr-ocr-stat">
      <div class="gdr-ocr-stat-top"><small>RENT RECEIVED THIS MONTH</small><span class="gdr-ocr-stat-icon" aria-hidden="true">↗</span></div>
      <strong>—</strong><em>Owner-recorded receipts</em>
    </article>
  </div>
  <div class="gdr-ocr-content">
    <div class="gdr-ocr-list" id="gdrOcrList"></div>
    <aside class="gdr-ocr-side">
      <section class="gdr-ocr-sidecard gdr-ocr-snapshot-card">
        <div class="gdr-ocr-card-heading">
          <p class="gdr-ocr-side-kicker">PORTFOLIO SNAPSHOT</p>
          <h2>Tenancy at a glance</h2>
          <p class="gdr-ocr-side-desc">A quick view of the active rental relationships linked to your owner account.</p>
        </div>
        <div class="gdr-ocr-side-metrics">
          <div class="gdr-ocr-side-metric">
            <small>ACTIVE RENTERS</small>
            <strong class="gdr-ocr-side-number" id="gdrOcrSideRenters">—</strong>
            <span>Current records</span>
          </div>
          <div class="gdr-ocr-side-metric">
            <small>MONTHLY BASE RENT</small>
            <strong class="gdr-ocr-side-number" id="gdrOcrSideExpected">—</strong>
            <span>Expected from active tenancies</span>
          </div>
        </div>
        <p class="gdr-ocr-side-footnote"><span aria-hidden="true">i</span> Only properties with an active rental record are counted as occupied.</p>
      </section>
      <section class="gdr-ocr-sidecard gdr-ocr-guide-card">
        <p class="gdr-ocr-side-kicker">OWNER QUICK GUIDE</p>
        <h2>Manage every tenancy with confidence</h2>
        <p class="gdr-ocr-side-desc">Use each renter record to keep essential rental tasks organised.</p>
        <ol class="gdr-ocr-guide-list">
          <li class="gdr-ocr-guide-item">
            <span class="gdr-ocr-guide-index">01</span>
            <div><strong>Review renter details</strong><small>Open a renter card to view the profile and update contact information.</small></div>
          </li>
          <li class="gdr-ocr-guide-item">
            <span class="gdr-ocr-guide-index">02</span>
            <div><strong>Record rent received</strong><small>Capture partial or full receipts and review monthly collections.</small></div>
          </li>
          <li class="gdr-ocr-guide-item">
            <span class="gdr-ocr-guide-index">03</span>
            <div><strong>Manage charges and due dates</strong><small>Update additional charges, rent due dates and late-fee rules.</small></div>
          </li>
        </ol>
      </section>
      <section class="gdr-ocr-note-card">
        <span class="gdr-ocr-note-icon" aria-hidden="true">✓</span>
        <div><strong>Clear occupancy records</strong><p>A property is treated as occupied only while an active rental record exists.</p></div>
      </section>
    </aside>
  </div>
  <footer class="gdr-ocr-footer">
    <span>GDR RENTERS <i aria-hidden="true">·</i> GHARDEKHO</span>
    <span>OWNER MANAGEMENT</span>
  </footer>
</div>';
        document.body.appendChild(page);
        $("gdrOcrHome").addEventListener("click", function(event){event.preventDefault();event.stopPropagation();close();});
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
      const data = await stats();
      if ($("gdrOcrStats")) {
        $("gdrOcrStats").innerHTML =
          '<article class="gdr-ocr-stat"><div class="gdr-ocr-stat-top"><small>ACTIVE RENTERS</small><span class="gdr-ocr-stat-icon" aria-hidden="true">⌂</span></div><strong>' + data.renters + '</strong><em>Live occupancy records</em></article>' +
          '<article class="gdr-ocr-stat"><div class="gdr-ocr-stat-top"><small>MONTHLY RENT EXPECTED</small><span class="gdr-ocr-stat-icon" aria-hidden="true">₹</span></div><strong>' + money(data.expected) + '</strong><em>Combined base rent for active renters</em></article>' +
          '<article class="gdr-ocr-stat"><div class="gdr-ocr-stat-top"><small>RENT RECEIVED THIS MONTH</small><span class="gdr-ocr-stat-icon" aria-hidden="true">↗</span></div><strong>' + (data.received === null ? "—" : money(data.received)) + '</strong><em>' + (data.received === null ? "Receipt summary unavailable" : "Owner-recorded ledger receipts") + '</em></article>'
        $("gdrOcrSideRenters").textContent = data.renters;
        $("gdrOcrSideExpected").textContent = money(data.expected);
      }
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