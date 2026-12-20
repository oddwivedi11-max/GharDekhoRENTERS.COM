/* GDR optional My Info and private document workspace. */
(function () {
  "use strict";
  const BUCKET = "gdr-private-identity";
  const LIMIT = 8 * 1024 * 1024;
  const PHOTO_LIMIT = 3 * 1024 * 1024;
  const TYPES = {
    profile_photo: "Passport-size / profile photo",
    masked_aadhaar: "Masked Aadhaar",
    police_verification: "Police verification",
    supporting_document: "Other supporting document"
  };
  const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
  const state = { role: null, user: null, profile: null, docs: [], occupancyId: null, adminDocs: [], adminBusy: false, adminLoaded: false };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const db = () => window.__gdrSupabaseClient || window.supabaseClient || null;
  const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
  const dateText = v => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}) : "—"; };
  const id = () => window.crypto?.randomUUID ? window.crypto.randomUUID() : "gdr-" + Date.now().toString(36) + Math.random().toString(36).slice(2);
  function say(node, text, error) { if (!node) return; node.textContent = text || ""; node.classList.toggle("is-error",!!error); node.classList.toggle("is-success",!!text&&!error); }
  function getActiveRole() {
    if (document.body.classList.contains("gd-owner-mode")) return "owner";
    if (document.body.classList.contains("gd-renter-mode")) return "renter";
    if (typeof window.activeRole === "string") return window.activeRole === "tenant" ? "renter" : window.activeRole;
    if (typeof activeRole !== "undefined") return String(activeRole).toLowerCase() === "tenant" ? "renter" : String(activeRole).toLowerCase();
    return null;
  }
  async function userNow() {
    const c = db(); if (!c) throw new Error("Account service is unavailable. Refresh and try again.");
    const r = await c.auth.getUser(); if (r.error || !r.data?.user) throw new Error("Please sign in again.");
    return r.data.user;
  }
  async function validateAccount(role, user) {
    const c = db();
    if (role === "owner") {
      const r = await c.from("owners").select("id,name,phone,verification_status").eq("user_id",user.id).maybeSingle();
      if (r.error || !r.data) throw new Error("Owner profile could not be found.");
      const u = await c.from("users").select("email,created_at").eq("id",user.id).maybeSingle();
      return { profile:{...r.data,email:u.data?.email||user.email}, occupancyId:null };
    }
    const r = await c.from("users").select("id,name,email,phone,role,roles,created_at").eq("id",user.id).maybeSingle();
    const roles = Array.isArray(r.data?.roles) ? r.data.roles : [];
    if (r.error || !r.data || (!roles.includes("tenant") && !roles.includes("renter") && !["tenant","renter"].includes(String(r.data.role||"").toLowerCase()))) throw new Error("Renter profile could not be found.");
    const rental = await c.rpc("get_my_current_rental_details");
    const data = Array.isArray(rental.data) ? rental.data[0] : rental.data;
    return { profile:r.data, occupancyId:!rental.error && data?.occupancy_id ? data.occupancy_id : null };
  }
  function styles() {
    if ($("#gdrMyInfoStyles")) return;
    const s = document.createElement("style"); s.id = "gdrMyInfoStyles";
    s.textContent = [
      "#gdrMyInfoOverlay[hidden],#gdrMiPreview[hidden]{display:none!important}",
      "#gdrMyInfoOverlay{position:fixed;inset:0;z-index:2147482000;overflow:auto;padding:20px;background:rgba(8,24,18,.65);backdrop-filter:blur(9px)}",
      ".gdr-mi-shell{width:min(1040px,100%);min-height:calc(100vh - 40px);margin:auto;padding:26px;border:1px solid #e1e8dc;border-radius:24px;background:linear-gradient(145deg,#fff,#f5f8f1);color:#193d2c;box-shadow:0 25px 85px #0004}",
      ".gdr-mi-top,.gdr-mi-section-head,.gdr-mi-doc-head,.gdr-mi-row,.gdr-mi-review-head{display:flex;align-items:center;justify-content:space-between;gap:12px}",
      ".gdr-mi-brand{display:flex;align-items:center;gap:10px}.gdr-mi-mark{display:grid;place-items:center;width:42px;height:42px;border-radius:13px;background:#16452f;color:#f4dfa0;font-weight:1000}.gdr-mi-brand strong{display:block;font-size:13px;letter-spacing:.1em}.gdr-mi-brand small{color:#8b978b;font-size:9px;letter-spacing:.13em}",
      ".gdr-mi-close,.gdr-mi-entry-button{min-height:42px;padding:0 14px;border:1px solid #cfded0;border-radius:11px;background:#fff;color:#28593b;font-size:11px;font-weight:900;cursor:pointer}",
      ".gdr-mi-heading{margin:18px 0}.gdr-mi-eyebrow{color:#a17a36;font-size:9px;font-weight:1000;letter-spacing:.16em}.gdr-mi-heading h1{margin:6px 0;color:#183d2c;font-size:clamp(27px,4vw,36px);letter-spacing:-.04em}.gdr-mi-heading p{margin:0;color:#738176;font-size:12px;line-height:1.6}",
      ".gdr-mi-profile{display:grid;grid-template-columns:64px minmax(0,1fr) auto;align-items:center;gap:14px;padding:15px;border:1px solid #dce7d9;border-radius:17px;background:#fff}.gdr-mi-avatar{display:grid;place-items:center;width:62px;height:62px;border-radius:16px;background:#eaf1e7;color:#315d3f;font-size:20px;font-weight:950}.gdr-mi-avatar img{width:100%;height:100%;object-fit:cover;border-radius:inherit}.gdr-mi-profile-copy strong{display:block;margin:4px 0;color:#193d2b;font-size:17px;overflow-wrap:anywhere}.gdr-mi-profile-copy span{color:#758277;font-size:10px;overflow-wrap:anywhere}.gdr-mi-edit{min-height:38px;padding:0 12px;border:1px solid #d6e2d4;border-radius:10px;background:#f8fbf6;color:#2d6040;font-size:10px;font-weight:900;cursor:pointer}",
      ".gdr-mi-section{margin-top:15px;padding:17px;border:1px solid #e0e8dc;border-radius:18px;background:#fff}.gdr-mi-section h2{margin:4px 0;color:#1b412e;font-size:18px}.gdr-mi-section-head p{margin:0;color:#7c897e;font-size:10px;line-height:1.5}.gdr-mi-optional{padding:5px 9px;border:1px solid #e7dfc4;border-radius:99px;background:#fffaf0;color:#92702d;font-size:9px;font-weight:950;white-space:nowrap}",
      ".gdr-mi-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}.gdr-mi-card{min-width:0;padding:14px;border:1px solid #e1e9df;border-radius:14px;background:linear-gradient(145deg,#fff,#f8faf6)}.gdr-mi-card p{margin:6px 0 10px;color:#7c897e;font-size:10px;line-height:1.5}.gdr-mi-file{width:100%;min-height:40px;padding:7px;border:1px dashed #c7d7c5;border-radius:9px;background:#fff;color:#657568;font-size:10px}.gdr-mi-hint{display:block;margin-top:6px;color:#89958b;font-size:9px;line-height:1.4}",
      ".gdr-mi-list{display:grid;gap:7px;margin-top:10px}.gdr-mi-row{align-items:flex-start;padding:9px;border:1px solid #e1e9df;border-radius:10px;background:#f9fbf7}.gdr-mi-row strong{display:block;color:#325941;font-size:10px;overflow-wrap:anywhere}.gdr-mi-row small{display:block;margin-top:3px;color:#829084;font-size:9px}.gdr-mi-actions{display:flex;gap:5px;flex-wrap:wrap}.gdr-mi-mini{min-height:31px;padding:0 8px;border:1px solid #d3e1d1;border-radius:8px;background:#fff;color:#356747;font-size:9px;font-weight:900;cursor:pointer}.gdr-mi-mini.danger{border-color:#efd4ce;color:#a14e42}",
      ".gdr-mi-status{display:inline-block;padding:3px 6px;border-radius:99px;background:#fff3d7;color:#8d6924;font-size:9px;font-weight:900}.gdr-mi-status.verified{background:#e8f5e9;color:#286943}.gdr-mi-status.rejected{background:#fff0ee;color:#a34238}",
      ".gdr-mi-consent{display:flex;align-items:flex-start;gap:7px;margin-top:9px;color:#617467;font-size:9px;line-height:1.45}.gdr-mi-consent input{width:15px;height:15px;flex:0 0 15px;margin:0;accent-color:#247349}",
      ".gdr-mi-message{min-height:17px;margin:10px 0 0;color:#2d7147;font-size:10px;font-weight:800}.gdr-mi-message.is-error{color:#b44439}.gdr-mi-privacy{margin-top:14px;padding:11px 13px;border:1px solid #dce8da;border-radius:12px;background:#f1f7ef;color:#607566;font-size:10px;line-height:1.5}.gdr-mi-skip{display:flex;justify-content:flex-end;margin-top:14px}.gdr-mi-skip button{min-height:40px;padding:0 14px;border:1px solid #d6e2d4;border-radius:10px;background:#fff;color:#315b41;font-size:10px;font-weight:900}",
      "#gdrMiPreview{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:14px;background:#071610dd}.gdr-mi-preview-card{width:min(900px,100%);max-height:92dvh;overflow:auto;padding:13px;border-radius:16px;background:#fff}.gdr-mi-preview-card header{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}.gdr-mi-preview-body{display:grid;place-items:center;max-height:78dvh;overflow:auto;background:#f2f5f0}.gdr-mi-preview-body img{max-width:100%;max-height:75dvh}.gdr-mi-preview-body iframe{width:100%;height:75dvh;border:0}",
      ".gdr-mi-review{margin-bottom:14px;padding:14px;border:1px solid #dce7dd;border-radius:16px;background:#f8fbf7}.gdr-mi-review-list{display:grid;gap:8px}.gdr-mi-review-card{display:grid;grid-template-columns:minmax(0,1fr) minmax(180px,.9fr);gap:10px;padding:11px;border:1px solid #e1e9df;border-radius:11px;background:#fff}.gdr-mi-review-card strong{font-size:10px;color:#31573e}.gdr-mi-review-card small{display:block;margin-top:4px;color:#829084;font-size:9px;line-height:1.4}.gdr-mi-review-controls{display:grid;grid-template-columns:1fr 1fr;gap:6px}.gdr-mi-review-controls input,.gdr-mi-review-controls select{grid-column:1/-1;min-height:32px;padding:5px;border:1px solid #d6e2d4;border-radius:8px;background:#fff;font-size:10px}.gdr-mi-review-controls button{min-height:32px;border:1px solid #cbdcc9;border-radius:8px;background:#f2f8f1;color:#2b6040;font-size:9px;font-weight:900;cursor:pointer}.gdr-mi-review-msg{grid-column:1/-1;font-size:9px}",
      ".gdr-mi-entry-card{margin:13px 0!important;border-color:#dce8da!important;background:linear-gradient(135deg,#fff,#f5f9f2)!important}",
      "@media(max-width:680px){#gdrMyInfoOverlay{padding:0;background:#f6f8f3}.gdr-mi-shell{width:100%;min-height:100dvh;padding:13px;border:0;border-radius:0;box-shadow:none}.gdr-mi-profile{grid-template-columns:52px minmax(0,1fr);gap:10px;padding:12px}.gdr-mi-avatar{width:50px;height:50px}.gdr-mi-edit{grid-column:1/-1;width:100%}.gdr-mi-grid{grid-template-columns:1fr}.gdr-mi-row{display:grid;grid-template-columns:1fr}.gdr-mi-review-card{grid-template-columns:1fr}.gdr-mi-skip button{width:100%}}",
      "@media(prefers-reduced-motion:reduce){#gdrMyInfoOverlay *{transition:none!important;animation:none!important}}"
    ].join("\n");
    document.head.appendChild(s);
  }
  function ensureOverlay() {
    if ($("#gdrMyInfoOverlay")) return $("#gdrMyInfoOverlay");
    document.body.insertAdjacentHTML("beforeend",
      '<section id="gdrMyInfoOverlay" hidden><div class="gdr-mi-shell">' +
      '<div class="gdr-mi-top"><div class="gdr-mi-brand"><span class="gdr-mi-mark">GDR</span><div><strong>GHARDEKHO RENTERS</strong><small>PRIVATE ACCOUNT WORKSPACE</small></div></div><button class="gdr-mi-close" type="button" data-mi-close>× Close</button></div>' +
      '<header class="gdr-mi-heading"><span class="gdr-mi-eyebrow">YOUR ACCOUNT · OPTIONAL DETAILS</span><h1>My Info</h1><p>Manage your personal details and optional documents. You can skip every upload and continue using GDR normally.</p></header>' +
      '<div id="gdrMiProfile" class="gdr-mi-profile"><div class="gdr-mi-avatar">G</div><div class="gdr-mi-profile-copy"><small>ACCOUNT PROFILE</small><strong>Loading…</strong><span>—</span></div><button type="button" class="gdr-mi-edit" data-mi-edit>Edit contact details</button></div>' +
      '<section class="gdr-mi-section"><div class="gdr-mi-section-head"><div><span class="gdr-mi-eyebrow">OPTIONAL DOCUMENTS</span><h2>Identity & verification</h2><p>All uploads are optional. Leave any field blank.</p></div><span class="gdr-mi-optional">Everything optional</span></div><div id="gdrMiDocs" class="gdr-mi-grid"><p>Loading private documents…</p></div><p id="gdrMiMessage" class="gdr-mi-message" aria-live="polite"></p></section>' +
      '<div class="gdr-mi-privacy"><b>Privacy:</b> Your documents are stored privately, are never shown on public listings, and are not visible to your Owner unless you explicitly enable sharing for an active tenancy.</div>' +
      '<div class="gdr-mi-skip"><button type="button" data-mi-close>Skip for now · Back to My Account</button></div></div></section>');
    const overlay = $("#gdrMyInfoOverlay");
    overlay.addEventListener("click", e => {
      if (e.target === overlay || e.target.closest("[data-mi-close]")) { close(); return; }
      if (e.target.closest("[data-mi-edit]")) { const role=state.role; close(); if(role==="owner") $("#ownerEditProfileBtn")?.click(); else if(typeof window.openRenterProfileEditor==="function") window.openRenterProfileEditor(); else $("#renterEditProfileBtn")?.click(); }
      const preview = e.target.closest("[data-mi-preview]");
      if (preview) { const row=state.docs.find(d=>String(d.id)===preview.dataset.miPreview); if(row) previewDoc(row); }
      const remove = e.target.closest("[data-mi-delete]");
      if (remove) { const row=state.docs.find(d=>String(d.id)===remove.dataset.miDelete); if(row) deleteOwnDoc(row,remove); }
    });
    overlay.addEventListener("change", e => {
      const file=e.target.closest("[data-mi-upload]"); if(file) uploadOwnFile(file);
      const toggle=e.target.closest("[data-mi-share]"); if(toggle) setShare(toggle);
    });
    return overlay;
  }
  function close() {
    const el=$("#gdrMyInfoOverlay"); if(el) el.hidden=true;
    state.role=null;state.user=null;state.profile=null;state.docs=[];state.occupancyId=null;
  }
  function status(value) {
    const v=String(value||"pending");
    return '<span class="gdr-mi-status '+esc(v)+'">'+esc(v==="pending"?"Pending review":v)+'</span>';
  }
  function accept(type) { return type==="profile_photo"?"image/jpeg,image/png,image/webp":"image/jpeg,image/png,image/webp,application/pdf"; }
  function bytes(value) { const n=Number(value||0); return n>=1048576?(n/1048576).toFixed(1)+" MB":Math.max(1,Math.round(n/1024))+" KB"; }
  function renderProfile() {
    const box=$("#gdrMiProfile"); if(!box)return;
    const p=state.profile||{},u=state.user||{};
    const name=p.name||u.user_metadata?.name||u.user_metadata?.full_name||"GharDekho "+state.role;
    const email=p.email||u.email||"Email not added",phone=p.phone||u.user_metadata?.phone||"Phone not added";
    box.querySelector(".gdr-mi-avatar").textContent=name.trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase()||"G";
    box.querySelector(".gdr-mi-profile-copy").innerHTML='<small>'+esc(state.role.toUpperCase())+' ACCOUNT</small><strong>'+esc(name)+'</strong><span>'+esc(email)+' · '+esc(phone)+'</span>';
    renderProfilePhoto();
  }
  async function renderProfilePhoto() {
    const avatar=$("#gdrMiProfile .gdr-mi-avatar"),photo=state.docs.find(row=>row.document_type==="profile_photo");
    if(!avatar||!photo)return;
    try {
      const result=await db().storage.from(BUCKET).createSignedUrl(photo.storage_path,90);
      if(result.error||!result.data?.signedUrl)return;
      const image=document.createElement("img");image.alt="Private account profile photo";image.src=result.data.signedUrl;
      avatar.replaceChildren(image);
    } catch (error) { /* Keep the initials fallback if the secure preview is unavailable. */ }
  }
  function renderDocs() {
    const root=$("#gdrMiDocs");if(!root)return;
    root.innerHTML=Object.entries(TYPES).map(([type,title])=>{
      const rows=state.docs.filter(d=>d.document_type===type);
      const fileRows=rows.map(d=>'<div class="gdr-mi-row"><div><strong>'+esc(d.original_filename)+'</strong><small>'+esc(dateText(d.created_at))+' · '+esc(bytes(d.file_size))+' · '+status(d.review_status)+'</small>'+
        (state.role==="renter"?'<label class="gdr-mi-consent"><input type="checkbox" data-mi-share="'+esc(d.id)+'"'+(d.share_with_owner?" checked":"")+(!state.occupancyId?" disabled":"")+'><span>Allow my current Owner to view this document for this active tenancy (optional).</span></label>':'')+
        '</div><div class="gdr-mi-actions"><button type="button" class="gdr-mi-mini" data-mi-preview="'+esc(d.id)+'">Preview</button><button type="button" class="gdr-mi-mini danger" data-mi-delete="'+esc(d.id)+'">Remove</button></div></div>').join("");
      const consent=state.role==="renter"?(state.occupancyId?'<label class="gdr-mi-consent"><input type="checkbox" data-mi-share-upload="'+type+'"><span>I voluntarily allow my current Owner to view this new document for this active tenancy. Optional.</span></label>':'<small class="gdr-mi-hint">Owner sharing is available only when you have an active GDR tenancy.</small>'):"";
      return '<article class="gdr-mi-card"><div class="gdr-mi-doc-head"><strong>'+esc(title)+'</strong><span class="gdr-mi-optional">Optional</span></div><p>'+
        (type==="masked_aadhaar"?"Prefer Masked Aadhaar. Do not upload an unmasked Aadhaar copy.":type==="profile_photo"?"Images only · 3 MB maximum.":type==="police_verification"?"Upload only when you choose to.":"Optional supporting identity document.")+
        '</p><input class="gdr-mi-file" type="file" data-mi-upload="'+type+'" accept="'+accept(type)+'"><small class="gdr-mi-hint">JPG, PNG, WebP or PDF · 8 MB maximum. Nothing is compulsory.</small>'+consent+
        (fileRows?'<div class="gdr-mi-list">'+fileRows+'</div>':'<small class="gdr-mi-hint">Not uploaded · You can leave this blank.</small>')+'</article>';
    }).join("");
  }
  async function open(role) {
    styles();const overlay=ensureOverlay();const chosen=role||getActiveRole();
    if(!["owner","renter"].includes(chosen))return;
    state.role=chosen;overlay.hidden=false;$("#gdrMiDocs").innerHTML='<p>Loading private documents…</p>';say($("#gdrMiMessage"),"Loading account details…",false);
    try{
      state.user=await userNow();
      const verified=await validateAccount(chosen,state.user);
      state.profile=verified.profile;state.occupancyId=verified.occupancyId;
      const r=await db().from("gdr_private_documents").select("id,account_role,document_type,subject_user_id,uploaded_by,occupancy_id,storage_path,original_filename,mime_type,file_size,review_status,review_note,share_with_owner,created_at")
        .eq("account_role",chosen).eq("subject_user_id",state.user.id).order("created_at",{ascending:false});
      if(r.error)throw r.error;state.docs=r.data||[];renderProfile();renderDocs();say($("#gdrMiMessage"),"",false);
    }catch(e){state.docs=[];renderDocs();say($("#gdrMiMessage"),e.message||"Could not load My Info.",true);}
  }
  async function uploadFile(file, role, type, extra) {
    const c=db(),u=state.user||await userNow();
    if(!file)throw new Error("Choose a file first.");
    if(!ALLOWED.has(file.type))throw new Error("Use a JPG, PNG, WebP or PDF file.");
    if(file.size>LIMIT)throw new Error("File must be 8 MB or smaller.");
    if(type==="profile_photo"&&(file.type==="application/pdf"||file.size>PHOTO_LIMIT))throw new Error("Profile photo must be JPG, PNG or WebP and 3 MB or smaller.");
    const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp","application/pdf":"pdf"}[file.type],docId=id();
    const path=u.id+"/"+(role==="external_renter"?"external_renter":role)+"/"+docId+"."+ext;
    const filename=String(file.name||("document."+ext)).split(/[\\/]/).pop().slice(0,200);
    const put=await c.storage.from(BUCKET).upload(path,file,{contentType:file.type,cacheControl:"0",upsert:false});
    if(put.error)throw put.error;
    const payload={account_role:role,document_type:type,subject_user_id:extra?.subject_user_id||(role==="external_renter"?null:u.id),uploaded_by:u.id,occupancy_id:extra?.occupancy_id||(role==="renter"?state.occupancyId:null),subject_display_name:extra?.subject_display_name||null,storage_path:path,original_filename:filename,mime_type:file.type,file_size:file.size,review_status:"pending",share_with_owner:!!extra?.share_with_owner};
    const inserted=await c.from("gdr_private_documents").insert(payload).select("id").maybeSingle();
    if(inserted.error||!inserted.data?.id){await c.storage.from(BUCKET).remove([path]);throw inserted.error||new Error("Document record could not be saved.");}
    return inserted.data.id;
  }
  async function reloadOwnDocs() {
    const r=await db().from("gdr_private_documents").select("id,account_role,document_type,subject_user_id,uploaded_by,occupancy_id,storage_path,original_filename,mime_type,file_size,review_status,review_note,share_with_owner,created_at")
      .eq("account_role",state.role).eq("subject_user_id",state.user.id).order("created_at",{ascending:false});
    if(r.error)throw r.error;state.docs=r.data||[];renderProfile();renderDocs();
  }
  async function removeDoc(row) {
    const a=await db().storage.from(BUCKET).remove([row.storage_path]);if(a.error)throw a.error;
    const b=await db().from("gdr_private_documents").delete().eq("id",row.id).select("id").maybeSingle();
    if(b.error||!b.data?.id)throw b.error||new Error("Document record could not be removed.");
  }
  async function deleteOwnDoc(row,button) {
    if(!window.confirm("Remove this optional document from your GDR account?"))return;
    button.disabled=true;
    try{await removeDoc(row);await reloadOwnDocs();say($("#gdrMiMessage"),"Document removed.",false);}
    catch(e){button.disabled=false;say($("#gdrMiMessage"),e.message||"Could not remove document.",true);}
  }
  async function uploadOwnFile(input) {
    const file=input.files?.[0];if(!file)return;const type=input.dataset.miUpload,consent=$('[data-mi-share-upload="'+type+'"]');
    input.disabled=true;say($("#gdrMiMessage"),"Uploading securely…",false);
    try{
      if(state.role==="renter"&&consent?.checked&&!state.occupancyId)throw new Error("Sharing requires an active GDR tenancy.");
      const newId=await uploadFile(file,state.role,type,{occupancy_id:state.role==="renter"?state.occupancyId:null,share_with_owner:state.role==="renter"&&!!consent?.checked});
      for(const old of state.docs.filter(d=>d.document_type===type&&d.id!==newId)){try{await removeDoc(old);}catch(e){console.warn("[GDR] Previous document cleanup did not finish.");}}
      await reloadOwnDocs();say($("#gdrMiMessage"),"Your optional document was saved privately.",false);
    }catch(e){say($("#gdrMiMessage"),e.message||"Upload failed.",true);}
    finally{input.disabled=false;input.value="";if(consent)consent.checked=false;}
  }
  async function setShare(input) {
    const row=state.docs.find(d=>String(d.id)===input.dataset.miShare);if(!row)return;
    if(input.checked&&!window.confirm("Allow your current Owner to view this document for this active tenancy? You can turn this off later.")){input.checked=false;return;}
    input.disabled=true;
    try{
      const r=await db().rpc("renter_set_document_owner_sharing",{p_document_id:row.id,p_share_with_owner:input.checked});
      if(r.error||r.data!==true)throw r.error||new Error("Sharing preference could not be saved.");
      await reloadOwnDocs();say($("#gdrMiMessage"),input.checked?"Sharing enabled for your current Owner.":"Sharing turned off.",false);
    }catch(e){input.checked=!input.checked;input.disabled=false;say($("#gdrMiMessage"),e.message||"Could not update sharing.",true);}
  }
  function previewModal() {
    if($("#gdrMiPreview"))return $("#gdrMiPreview");
    document.body.insertAdjacentHTML("beforeend",'<section id="gdrMiPreview" hidden><div class="gdr-mi-preview-card"><header><strong id="gdrMiPreviewTitle">Private preview</strong><button type="button" class="gdr-mi-close" data-mi-preview-close>Close</button></header><div id="gdrMiPreviewBody" class="gdr-mi-preview-body"></div></div></section>');
    const modal=$("#gdrMiPreview");modal.addEventListener("click",e=>{if(e.target===modal||e.target.closest("[data-mi-preview-close]")){modal.hidden=true;$("#gdrMiPreviewBody").replaceChildren();}});
    return modal;
  }
  async function previewPath(path,mime,title) {
    const result=await db().storage.from(BUCKET).createSignedUrl(path,90);
    if(result.error||!result.data?.signedUrl)throw result.error||new Error("Private preview unavailable.");
    previewModal();$("#gdrMiPreviewTitle").textContent=title||"Private document preview";const body=$("#gdrMiPreviewBody");body.replaceChildren();
    if(String(mime).startsWith("image/")){const im=document.createElement("img");im.alt="Private document preview";im.src=result.data.signedUrl;body.appendChild(im);}
    else{const frame=document.createElement("iframe");frame.title="Private PDF preview";frame.referrerPolicy="no-referrer";frame.src=result.data.signedUrl;body.appendChild(frame);}
    $("#gdrMiPreview").hidden=false;
  }
  async function previewDoc(row) {try{await previewPath(row.storage_path,row.mime_type,row.original_filename);}catch(e){say($("#gdrMiMessage"),e.message||"Preview unavailable.",true);}}

  function ownerEntry() {
    const card=$("#ownerDashboard .owner-profile-card");if(!card||!document.body.classList.contains("gd-owner-mode")||card.querySelector("[data-gdr-my-info-open]"))return;
    const edit=$("#ownerEditProfileBtn",card),button=document.createElement("button");button.type="button";button.className="gdr-mi-entry-button";button.dataset.gdrMyInfoOpen="owner";button.textContent="My Info & Documents";
    if(edit?.parentNode)edit.insertAdjacentElement("afterend",button);else card.querySelector(".dashboard-card-heading")?.appendChild(button);
  }
  function renterEntry() {
    const overview=$("#gdRenterAccountOverview");if(!overview||!document.body.classList.contains("gd-renter-mode")||overview.querySelector("[data-gdr-my-info-open]"))return;
    const card=document.createElement("section");card.className="gdr-account-panel gdr-mi-entry-card";
    card.innerHTML='<div class="gdr-account-section-heading"><div><span>YOUR PROFILE</span><h3>My Info & Documents</h3><p>Optional photo and identity documents kept in private storage.</p></div></div><button class="gdr-mi-entry-button" type="button" data-gdr-my-info-open="renter">Open My Info →</button><small class="gdr-mi-hint">Every new field and upload is optional. Skip this section whenever you like.</small>';
    const panel=$(".gdr-account-panel",overview);if(panel)panel.insertAdjacentElement("afterend",card);else overview.appendChild(card);
  }

  async function attachOwnerRenter(row,page) {
    if(!row||!page?.isConnected||$("#gdrMiOccupancyDocs",page))return;
    const grid=$(".gdr-rp-grid",page);if(!grid)return;
    const external=!row.renter_id,section=document.createElement("section");section.className="gdr-rp-card gdr-rp-wide";section.id="gdrMiOccupancyDocs";
    section.innerHTML='<h2>Optional renter documents</h2><p class="gdr-rp-note">'+(external?"External renter · upload only after explicitly confirming the renter consented. No document is required.":"Only documents this GDR-linked renter has voluntarily shared for this active tenancy appear here.")+'</p><div class="gdr-mi-list" id="gdrMiOccupancyList"><p class="gdr-rp-note">Loading authorised documents…</p></div>'+
      (external?'<form id="gdrMiExternalForm" class="gdr-rp-form"><label>Document type<select name="type"><option value="masked_aadhaar">Masked Aadhaar</option><option value="police_verification">Police verification</option><option value="supporting_document">Other supporting document</option><option value="profile_photo">Passport-size / profile photo</option></select></label><label class="gdr-rp-full">Choose file<input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf"></label><label class="gdr-rp-full"><span><input name="consent" type="checkbox" required> I confirm the external renter explicitly consented to this optional upload and private storage.</span></label><div class="gdr-rp-actions"><button type="submit" class="gdr-rp-btn primary">Upload with renter consent</button></div><p class="gdr-rp-message" id="gdrMiExternalMsg" aria-live="polite"></p></form>':'');
    grid.appendChild(section);const list=$("#gdrMiOccupancyList",section);
    const load=async()=>{
      const q=db().from("gdr_private_documents").select("id,account_role,document_type,occupancy_id,storage_path,original_filename,mime_type,file_size,review_status,created_at").eq("occupancy_id",row.id).order("created_at",{ascending:false});
      if(external)q.eq("account_role","external_renter");else q.eq("account_role","renter").eq("subject_user_id",row.renter_id).eq("share_with_owner",true);
      const r=await q;if(r.error)throw r.error;section._docs=r.data||[];
      list.innerHTML=section._docs.length?section._docs.map(d=>'<div class="gdr-mi-row"><div><strong>'+esc(TYPES[d.document_type]||d.original_filename)+' · '+esc(d.original_filename)+'</strong><small>'+esc(status(d.review_status))+' · '+esc(dateText(d.created_at))+'</small></div><div class="gdr-mi-actions"><button type="button" class="gdr-mi-mini" data-mi-renter-preview="'+esc(d.id)+'">Preview</button>'+(external?'<button type="button" class="gdr-mi-mini danger" data-mi-renter-delete="'+esc(d.id)+'">Remove</button>':'')+'</div></div>').join(""):'<p class="gdr-rp-note">'+(external?"No optional documents have been uploaded.":"This renter has not shared documents with you.")+'</p>';
    };
    try{await load();}catch(e){list.textContent=e.message||"Could not load authorised documents.";}
    section.addEventListener("click",async e=>{
      const p=e.target.closest("[data-mi-renter-preview]");if(p){const d=(section._docs||[]).find(x=>String(x.id)===p.dataset.miRenterPreview);if(d)try{await previewPath(d.storage_path,d.mime_type,d.original_filename);}catch(err){window.alert(err.message||"Preview unavailable.");}return;}
      const rem=e.target.closest("[data-mi-renter-delete]");if(rem){const d=(section._docs||[]).find(x=>String(x.id)===rem.dataset.miRenterDelete);if(!d||!window.confirm("Remove this optional external renter document?"))return;rem.disabled=true;try{await removeDoc(d);await load();}catch(err){rem.disabled=false;window.alert(err.message||"Could not remove document.");}}
    });
    const form=$("#gdrMiExternalForm",section);
    if(form)form.addEventListener("submit",async e=>{
      e.preventDefault();const file=form.elements.file.files?.[0],msg=$("#gdrMiExternalMsg",section),button=form.querySelector('[type="submit"]');
      if(!form.elements.consent.checked){say(msg,"Confirm renter consent before uploading.",true);return;}
      if(!file){say(msg,"Choose an optional document or leave this section unused.",true);return;}
      button.disabled=true;say(msg,"Uploading privately…",false);
      try{const auth=await userNow();state.user=auth;await uploadFile(file,"external_renter",form.elements.type.value,{occupancy_id:row.id,subject_display_name:row.renter_name||"External renter"});form.reset();await load();say(msg,"Document uploaded securely with renter consent.",false);}
      catch(err){say(msg,err.message||"Upload failed.",true);}finally{button.disabled=false;}
    });
  }

  function adminBlocks() {
    [["#adminPanelOwners","owner","gdrMiAdminOwners","Owner documents"],["#adminPanelRenters","renter","gdrMiAdminRenters","Renter documents"]].forEach(([selector,role,id,title])=>{
      const panel=$(selector);if(!panel||$("#"+id,panel))return;const section=document.createElement("section");section.className="gdr-mi-review";section.id=id;section.dataset.role=role;
      section.innerHTML='<div class="gdr-mi-review-head"><div><span class="gdr-mi-eyebrow">PRIVATE DOCUMENT REVIEW</span><h3>'+title+'</h3><p>Optional submissions · review before marking Verified.</p></div><button type="button" class="gdr-mi-mini" data-mi-admin-refresh>Refresh</button></div><div class="gdr-mi-review-list"><small>Queue loads after Admin access is verified.</small></div>';
      panel.insertAdjacentElement("afterbegin",section);section.addEventListener("click",adminAction);
    });
    const refresh=$("#adminRefreshBtn");if(refresh&&refresh.dataset.miBound!=="1"){refresh.dataset.miBound="1";refresh.addEventListener("click",()=>{state.adminLoaded=false;loadAdmin();});}
  }
  async function adminUser() {
    const u=await userNow(),r=await db().from("admin_users").select("user_id").eq("user_id",u.id).maybeSingle();
    return r.error||!r.data?null:u;
  }
  function renderAdmin() {
    const render=(rows,empty)=>rows.length?rows.map(d=>{
      const who=d.subject_display_name||d._name||(d.account_role==="external_renter"?"External renter":"Account "+String(d.subject_user_id||"").slice(0,8));
      return '<article class="gdr-mi-review-card" data-mi-admin-card="'+esc(d.id)+'"><div><strong>'+esc(who)+' · '+esc(TYPES[d.document_type]||d.document_type)+'</strong><small>'+esc(d.original_filename)+'<br>'+esc(d.account_role.split("_").join(" "))+' · '+esc(dateText(d.created_at))+' · '+esc(bytes(d.file_size))+'</small>'+status(d.review_status)+'</div><div class="gdr-mi-review-controls"><button type="button" data-mi-admin-preview="'+esc(d.id)+'">Secure preview</button><select data-mi-admin-status="'+esc(d.id)+'"><option value="pending"'+(d.review_status==="pending"?" selected":"")+'>Pending</option><option value="verified"'+(d.review_status==="verified"?" selected":"")+'>Verified</option><option value="rejected"'+(d.review_status==="rejected"?" selected":"")+'>Rejected</option></select><input type="text" maxlength="500" data-mi-admin-note="'+esc(d.id)+'" placeholder="Optional review note" value="'+esc(d.review_note||"")+'"><button type="button" data-mi-admin-save="'+esc(d.id)+'">Save review</button><span class="gdr-mi-review-msg" aria-live="polite"></span></div></article>';
    }).join(""):'<small>'+empty+'</small>';
    const owners=$("#gdrMiAdminOwners .gdr-mi-review-list"),renters=$("#gdrMiAdminRenters .gdr-mi-review-list");
    if(owners)owners.innerHTML=render(state.adminDocs.filter(d=>d.account_role==="owner"),"No Owner documents submitted.");
    if(renters)renters.innerHTML=render(state.adminDocs.filter(d=>d.account_role==="renter"||d.account_role==="external_renter"),"No Renter documents submitted.");
  }
  async function loadAdmin() {
    if(state.adminBusy)return;const ol=$("#gdrMiAdminOwners .gdr-mi-review-list"),rl=$("#gdrMiAdminRenters .gdr-mi-review-list");if(!ol&&!rl)return;
    state.adminBusy=true;
    try{
      const u=await adminUser();if(!u){if(ol)ol.textContent="Admin access required.";if(rl)rl.textContent="Admin access required.";state.adminLoaded=true;return;}
      const r=await db().from("gdr_private_documents").select("id,account_role,document_type,subject_user_id,uploaded_by,occupancy_id,subject_display_name,storage_path,original_filename,mime_type,file_size,review_status,review_note,created_at").order("created_at",{ascending:false}).limit(300);
      if(r.error)throw r.error;state.adminDocs=r.data||[];
      const ids=[...new Set(state.adminDocs.map(d=>d.subject_user_id).filter(Boolean))];
      if(ids.length){const ures=await db().from("users").select("id,name,email").in("id",ids);if(!ures.error){const map=new Map((ures.data||[]).map(u=>[u.id,u.name||u.email||"GDR account"]));state.adminDocs=state.adminDocs.map(d=>({...d,_name:map.get(d.subject_user_id)||null}));}}
      state.adminLoaded=true;renderAdmin();
    }catch(e){if(ol)ol.textContent=e.message||"Owner documents could not load.";if(rl)rl.textContent=e.message||"Renter documents could not load.";state.adminLoaded=true;}
    finally{state.adminBusy=false;}
  }
  async function adminAction(event) {
    const preview=event.target.closest("[data-mi-admin-preview]");if(preview){const d=state.adminDocs.find(x=>String(x.id)===preview.dataset.miAdminPreview);if(d)try{await previewPath(d.storage_path,d.mime_type,d.original_filename);}catch(e){window.alert(e.message||"Preview unavailable.");}return;}
    if(event.target.closest("[data-mi-admin-refresh]")){state.adminLoaded=false;loadAdmin();return;}
    const save=event.target.closest("[data-mi-admin-save]");if(!save)return;const d=state.adminDocs.find(x=>String(x.id)===save.dataset.miAdminSave);if(!d)return;
    const card=save.closest("[data-mi-admin-card]"),st=$('[data-mi-admin-status="'+d.id+'"]',card)?.value||"pending",note=$('[data-mi-admin-note="'+d.id+'"]',card)?.value||"",out=$(".gdr-mi-review-msg",card);
    save.disabled=true;say(out,"Saving…",false);
    try{const u=await adminUser();if(!u)throw new Error("Admin access required.");
      const payload=st==="pending"?{review_status:st,reviewed_by:null,reviewed_at:null,review_note:note.trim()||null}:{review_status:st,reviewed_by:u.id,reviewed_at:new Date().toISOString(),review_note:note.trim()||null};
      const r=await db().from("gdr_private_documents").update(payload).eq("id",d.id).select("id").maybeSingle();if(r.error||!r.data?.id)throw r.error||new Error("Review could not be saved.");
      d.review_status=st;d.review_note=note.trim()||null;d.reviewed_by=payload.reviewed_by;d.reviewed_at=payload.reviewed_at;renderAdmin();
    }catch(e){say(out,e.message||"Review failed.",true);save.disabled=false;}
  }
  function boot() {
    styles();ownerEntry();renterEntry();adminBlocks();
    const admin=$("#adminDashboard");if(admin&&admin.style.display!=="none"&&!admin.hidden&&!state.adminLoaded&&!state.adminBusy)loadAdmin();
  }
  document.addEventListener("click",e=>{const b=e.target.closest("[data-gdr-my-info-open]");if(!b)return;e.preventDefault();e.stopPropagation();open(b.dataset.gdrMyInfoOpen);},true);
  let observer=null;
  function init(){boot();if(!observer&&document.body){observer=new MutationObserver(()=>{ownerEntry();renterEntry();adminBlocks();const a=$("#adminDashboard");if(a&&a.style.display!=="none"&&!a.hidden&&!state.adminLoaded&&!state.adminBusy)loadAdmin();});observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["class","style","hidden"]});}}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
  window.addEventListener("load",init,{once:true});
  window.GDRMyInfo={open,close,attachOwnerRenter};
})();