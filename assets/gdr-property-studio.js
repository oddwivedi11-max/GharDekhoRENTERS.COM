(function(){
"use strict";
const VERSION="20261213-owner-phone-multi-listing1";
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const state={
  user:null,owner:null,step:0,opening:false,publishing:false,published:false,propertyType:"",propertyCategory:"",propertyName:"",configuration:"",draftPhotosNeedReselect:false,draftUpdatedAt:null,
  rent:"",deposit:"",furnishing:"",description:"",address:"",pincode:"",lat:null,lng:null,
  locationConfirmed:false,locationAccuracyM:null,resolvedPincode:"",pinCenter:null,pinCenterSource:null,
  roomType:"",gender:"",totalBeds:"",availableBeds:"",foodIncluded:"",
  files:[],coverIndex:0,photoCategory:"exterior",uploadedPhotos:[],uploadedPaths:[],nearbyPlaces:[],selectedNearbyPlaces:[],
  submissionId:"",mapParent:null,mapNext:null
};
const typeLabels={
 apartment:"Apartment / Flat",independent_house:"Independent House",villa:"Villa",room:"Room",
 pg:"PG",hostel:"Hostel",other:"Other"
};
const configurations=["1 RK","1 BHK","2 BHK","3 BHK","4 BHK","5+ BHK"];
const allowedTypes=["image/jpeg","image/png","image/webp"];
const STUDIO_SWIPE_THRESHOLD=56;
let searchTimer=null,searchController=null,addressSearchSequence=0,nearbyRun=0,nearbyController=null;
let stepTransitionTimer=null,stepTransitionSequence=0;
let swipeGesture=null,swipeSnapTimer=null,swipeChoiceClickGuard=null,swipeChoiceClickTimer=null;
function client(){return window.__gdrSupabaseClient||null;}
function studio(){return $("#gdrPropertyStudio");}
function message(text,tone){
 const el=$("#gdrStudioMessage");if(!el)return;
 el.textContent=text||"";el.dataset.tone=tone||"info";el.hidden=!text;
}
function setStatus(text){const el=$("#gdrStudioDraftStatus");if(el)el.textContent=text;}
function uuid(){
 if(window.crypto&&typeof window.crypto.randomUUID==="function")return window.crypto.randomUUID();
 return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==="x"?r:(r&3|8)).toString(16);});
}
function draftKey(){return "gdr_property_studio_draft_v1:"+String(state.user&&state.user.id||"guest");}
function clearLegacyDraft(){
 try{localStorage.removeItem(draftKey());}catch(e){console.warn("Could not clear an older Property Studio draft",e);}
}
function saveDraft(){
 if(!state.user)return;
 const fields={propertyType:state.propertyType,propertyCategory:state.propertyCategory,propertyName:state.propertyName,configuration:state.configuration,rent:state.rent,deposit:state.deposit,
  furnishing:state.furnishing,description:state.description,roomType:state.roomType,gender:state.gender,totalBeds:state.totalBeds,
  availableBeds:state.availableBeds,foodIncluded:state.foodIncluded};
 const meaningful=Object.values(fields).some(value=>value!==null&&value!==undefined&&String(value).trim()!=="");
 if(!meaningful){clearLegacyDraft();return;}
 const payload={version:3,ownerId:state.user.id,submissionId:state.submissionId,savedAt:new Date().toISOString(),step:state.step,fields:fields,
  pendingPhotoCount:state.files.length+state.uploadedPhotos.length,
  uploadedPhotos:state.uploadedPhotos.map(photo=>({url:photo.url,path:photo.path,category:photo.category||"interior"})),
  photoCategories:state.files.map(file=>file.gdrCategory||"interior").concat(state.uploadedPhotos.map(photo=>photo.category||"interior"))};
 try{
  localStorage.setItem(draftKey(),JSON.stringify(payload));state.draftUpdatedAt=payload.savedAt;
  setStatus("Draft saved on this device · "+new Date(payload.savedAt).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}));
 }catch(error){console.warn("Property Studio draft could not be saved",error);setStatus("Draft storage is unavailable in this browser. Keep this page open while editing.");}
}
function restoreDraft(){
 if(!state.user)return false;
 let payload;
 try{payload=JSON.parse(localStorage.getItem(draftKey())||"null");}catch(error){console.warn("Saved listing draft could not be read",error);return false;}
 if(!payload)return false;
 if(payload.version!==3||payload.ownerId!==state.user.id||!payload.fields||typeof payload.fields!=="object"){
  clearLegacyDraft();dismissDraftRecovery();return false;
 }
 const savedAt=Date.parse(payload.savedAt||"");
 if(!Number.isFinite(savedAt)||savedAt>Date.now()+300000||Date.now()-savedAt>14*86400000){clearLegacyDraft();dismissDraftRecovery();return false;}
 const fields=payload.fields,validTypes=["apartment","room","independent_house","villa","pg","hostel","other"];
 state.propertyType=validTypes.includes(fields.propertyType)?fields.propertyType:"";
 state.propertyCategory=["home","pg","hostel"].includes(fields.propertyCategory)?fields.propertyCategory:(state.propertyType==="pg"?"pg":state.propertyType==="hostel"?"hostel":state.propertyType?"home":"");
 state.propertyName=String(fields.propertyName??"").slice(0,50);
 state.configuration=configurations.includes(fields.configuration)?fields.configuration:(fields.configuration==="Other"?"Other":"");
 state.rent=String(fields.rent??"").slice(0,12);state.deposit=String(fields.deposit??"").slice(0,12);
 state.furnishing=["Furnished","Semi-Furnished","Unfurnished"].includes(fields.furnishing)?fields.furnishing:"";
 state.description=String(fields.description??"").slice(0,2000);
 // Property address and precise coordinates are deliberately never persisted in browser storage.
 // Re-enter the address and confirm the exact marker when a draft is restored.
 state.address="";state.pincode="";state.lat=null;state.lng=null;state.locationConfirmed=false;
 state.pinCenter=null;state.pinCenterSource=null;state.resolvedPincode="";
 state.roomType=String(fields.roomType??"").slice(0,80);state.gender=String(fields.gender??"").slice(0,40);
 state.totalBeds=String(fields.totalBeds??"").slice(0,5);state.availableBeds=String(fields.availableBeds??"").slice(0,5);
 state.foodIncluded=["yes","no"].includes(fields.foodIncluded)?fields.foodIncluded:"";
 const savedStep=Math.max(0,Math.min(4,Number(payload.step)||0));
 state.step=savedStep>=2?2:savedStep;
 const savedSubmissionId=String(payload.submissionId||"");
 state.submissionId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(savedSubmissionId)?savedSubmissionId:uuid();
 state.files=[];state.uploadedPhotos=[];state.uploadedPaths=[];state.coverIndex=0;
 const publicPrefix="https://gktmaiwqvtusnegevdle.supabase.co/storage/v1/object/public/property-images/"+state.user.id+"/";
 state.uploadedPhotos=(Array.isArray(payload.uploadedPhotos)?payload.uploadedPhotos:[]).filter(photo=>photo&&typeof photo.path==="string"&&photo.path.startsWith(state.user.id+"/")&&typeof photo.url==="string"&&photo.url.startsWith(publicPrefix)).slice(0,8).map(photo=>({url:photo.url,path:photo.path,category:photo.category==="exterior"?"exterior":"interior"}));
 state.uploadedPaths=state.uploadedPhotos.map(photo=>photo.path);
 state.draftPhotosNeedReselect=Number(payload.pendingPhotoCount||0)>state.uploadedPhotos.length;
 state.draftUpdatedAt=typeof payload.savedAt==="string"?payload.savedAt:null;
 syncFormFromState();renderPhotos();
 const banner=$("#gdrStudioDraftRecovery"),note=$("#gdrStudioDraftNote");
 if(banner){banner.hidden=false;if(note)note.textContent="Recovered "+(state.draftUpdatedAt?new Date(state.draftUpdatedAt).toLocaleString("en-IN"):"saved")+" · "+(state.draftPhotosNeedReselect?"Select any unuploaded image files again; uploaded images have been restored.":"Your text details and uploaded images are ready to continue.");}
 setStatus("Saved draft recovered · Review your details before publishing");
 return true;
}
function dismissDraftRecovery(){const banner=$("#gdrStudioDraftRecovery");if(banner)banner.hidden=true;}
function syncFormFromState(){
 const values={
  gdrStudioPropertyName:state.propertyName,gdrStudioLocation:state.address,gdrStudioPincode:state.pincode,gdrStudioRent:state.rent,
  gdrStudioDeposit:state.deposit,gdrStudioFurnishing:state.furnishing,gdrStudioDescription:state.description,
  gdrStudioRoomType:state.roomType,gdrStudioGender:state.gender,
  gdrStudioTotalBeds:state.totalBeds,gdrStudioAvailableBeds:state.availableBeds
 };
 Object.keys(values).forEach(id=>{const el=document.getElementById(id);if(el)el.value=values[id]??"";});
 const food=$("#gdrStudioFoodIncluded");if(food)food.value=state.foodIncluded||"";
 updateTypeCards();updateConfigurationCards();updateConditionalFields();updateLocationStatus();
}

function resetNewListing(preserveDraft){
restoreMapPanel();
 if(searchTimer){clearTimeout(searchTimer);searchTimer=null;}
 if(searchController){try{searchController.abort();}catch(e){}searchController=null;}
 if(nearbyController){try{nearbyController.abort();}catch(e){}nearbyController=null;}
 if(pincodeResolveController){try{pincodeResolveController.abort();}catch(e){}pincodeResolveController=null;}
 if(pinResolveTimer){clearTimeout(pinResolveTimer);pinResolveTimer=null;}
 pinResolveSequence++;state.resolvedPincode="";state.pinCenter=null;state.pinCenterSource=null;state.locationConfirmed=false;
 state.step=0;state.publishing=false;state.published=false;
 state.propertyType="";state.propertyCategory="";state.propertyName="";state.configuration="";state.rent="";state.deposit="";
 state.furnishing="";state.description="";state.address="";state.pincode="";
 state.lat=null;state.lng=null;state.roomType="";state.gender="";
 state.totalBeds="";state.availableBeds="";state.foodIncluded="";
 state.files.forEach(file=>{if(file.previewUrl&&String(file.previewUrl).startsWith("blob:")){try{URL.revokeObjectURL(file.previewUrl);}catch(e){}}});
 state.files=[];state.coverIndex=0;state.photoCategory="exterior";state.uploadedPhotos=[];state.uploadedPaths=[];
 $$("[data-gdr-photo-category]").forEach(btn=>{const active=btn.dataset.gdrPhotoCategory==="exterior";btn.classList.toggle("is-selected",active);btn.setAttribute("aria-pressed",active?"true":"false");});
 state.nearbyPlaces=[];state.selectedNearbyPlaces=[];state.locationAccuracyM=null;state.draftPhotosNeedReselect=false;state.draftUpdatedAt=null;state.submissionId=uuid();
 state.mapParent=null;state.mapNext=null;
 if(!preserveDraft)clearLegacyDraft();
 syncFormFromState();
 const photoFiles=$("#gdrStudioPhotoFiles"),cameraFiles=$("#gdrStudioCameraFiles");
 if(photoFiles)photoFiles.value="";if(cameraFiles)cameraFiles.value="";
 const preview=$("#gdrStudioPhotoPreview");if(preview){preview.innerHTML="";preview.hidden=true;}
 const suggestions=$("#gdrStudioLocationSuggestions");if(suggestions){suggestions.innerHTML="";suggestions.hidden=true;}
 renderPhotos();renderNearby();updateStep();message("");
 setStatus("Manual entry · No previous listing details loaded");
}
function updateTypeCards(){
 $$("[data-gdr-property-type]").forEach(b=>{
  const active=b.dataset.gdrPropertyType===state.propertyType;
  b.classList.toggle("is-selected",active);b.setAttribute("aria-pressed",active?"true":"false");
 });
 $$("[data-gdr-property-category]").forEach(b=>{
  const active=b.dataset.gdrPropertyCategory===state.propertyCategory;
  b.classList.toggle("is-selected",active);b.setAttribute("aria-pressed",active?"true":"false");
 });
}
function updateConfigurationCards(){
 $$("[data-gdr-configuration]").forEach(b=>{
  const active=b.dataset.gdrConfiguration===state.configuration;
  b.classList.toggle("is-selected",active);b.setAttribute("aria-pressed",active?"true":"false");
 });
}
function normalizePropertyName(value){
 return String(value??"").replace(/[\u0000-\u001f\u007f<>]/g," ").replace(/\s+/g," ").trim();
}
function propertyCategoryLabel(){
 return state.propertyCategory==="pg"?"PG Accommodation":state.propertyCategory==="hostel"?"Hostel":"Independent Home";
}
function propertyNameGuidance(){
 if(state.propertyCategory==="pg")return {title:"Give your PG a memorable name",examples:["Urban Nest PG","Scholar's Stay","Comfort Living PG"]};
 if(state.propertyCategory==="hostel")return {title:"Name your hostel",examples:["Campus Living Hostel","The Student Hub","Sunrise Boys Hostel"]};
 return {title:"Name your home",examples:["The Green Villa","Shree Homes","Sunrise Residency"]};
}
function updateIdentityControls(){
 const wrap=$("#gdrStudioIdentityWrap"),title=$("#gdrStudioIdentityTitle"),examples=$("#gdrStudioNameExamples");
 const input=$("#gdrStudioPropertyName"),counter=$("#gdrStudioNameCount");
 if(wrap)wrap.hidden=!state.propertyType;
 const guidance=propertyNameGuidance();
 if(title)title.textContent=guidance.title;
 if(examples)examples.textContent="Ideas: "+guidance.examples.join(" · ");
 if(input){input.value=state.propertyName||input.value||"";}
 if(counter)counter.textContent=normalizePropertyName(input?input.value:state.propertyName).length+" / 50";
}
function selectPropertyCategory(category){
 if(category==="home"){
  state.propertyCategory="home";state.propertyType="";state.configuration="";
  updateTypeCards();updateConfigurationCards();updateConditionalFields();updateIdentityControls();renderPropertyIdentityPreview();saveDraft();
  return;
 }
 if(category==="pg"||category==="hostel")selectedType(category);
}
function updateConditionalFields(){
 const home=["apartment","room","independent_house","villa","other"].includes(state.propertyType);
 const other=state.propertyType==="other";
 const pg=["pg","hostel"].includes(state.propertyType);
 const subtypes=$("#gdrStudioHomeSubtypes");if(subtypes)subtypes.hidden=state.propertyCategory!=="home";
 const config=$("#gdrStudioConfigurationWrap");if(config)config.hidden=!(home&&["apartment","independent_house","villa","other"].includes(state.propertyType));
 const pgWrap=$("#gdrStudioPgDetails");if(pgWrap)pgWrap.hidden=!pg;
 const confLabel=$("#gdrStudioConfigurationLabel");if(confLabel)confLabel.textContent=other?"Property configuration":"BHK configuration";
 if(other){
  const wrap=$("#gdrStudioConfigurationOptions");if(wrap)wrap.hidden=true;
  const hint=$("#gdrStudioOtherHint");if(hint)hint.hidden=false;
 }else{
  const wrap=$("#gdrStudioConfigurationOptions");if(wrap)wrap.hidden=false;
  const hint=$("#gdrStudioOtherHint");if(hint)hint.hidden=true;
 }
 updateIdentityControls();
 renderPropertyIdentityPreview();
}
function updateLocationStatus(){
 const el=$("#gdrStudioLocationStatus");if(!el)return;
 if(validIndiaPoint(Number(state.lat),Number(state.lng))){
  const coordinates=Number(state.lat).toFixed(5)+", "+Number(state.lng).toFixed(5);
  const accuracy=Number.isFinite(Number(state.locationAccuracyM))?" · GPS accuracy ±"+Math.round(Number(state.locationAccuracyM))+" m":"";
  el.textContent="Location pin placed automatically"+accuracy+" · "+coordinates+". Map adjustment is optional.";
 }else el.textContent="Choose a matching address result or use Current Location to place the property pin automatically.";
}
function validIndiaPoint(lat,lng){return Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=6&&lat<=38.5&&lng>=68&&lng<=98.5;}
function setLocation(address,lat,lng,pincode,confirmed,accuracyMeters){
 state.address=String(address||"").trim();
 const valid=validIndiaPoint(Number(lat),Number(lng));
 const changed=!valid||state.lat===null||state.lng===null||distanceMeters(Number(state.lat),Number(state.lng),Number(lat),Number(lng))>20;
 state.lat=valid?Number(lat):null;state.lng=valid?Number(lng):null;
 // A selected address result, verified PIN locality or GPS fix is an accepted
 // automatic map pin. Owners may refine it on the map, but manual confirmation
 // is never a prerequisite for publishing.
 state.locationConfirmed=valid;
 state.locationAccuracyM=valid&&Number.isFinite(Number(accuracyMeters))?Number(accuracyMeters):null;
 if(changed)state.selectedNearbyPlaces=[];
 if(pincode!==undefined&&pincode!==null)state.pincode=String(pincode).replace(/\D/g,"").slice(0,6);
 const input=$("#gdrStudioLocation");if(input)input.value=state.address;
 const pin=$("#gdrStudioPincode");if(pin&&pincode!==undefined&&pincode!==null)pin.value=state.pincode;
 const ownerLocation=$("#propertyLocation");
 if(ownerLocation){
  ownerLocation.value=state.address;
  if(valid){ownerLocation.dataset.gdSelectedLat=String(state.lat);ownerLocation.dataset.gdSelectedLng=String(state.lng);ownerLocation.dataset.gdSelectedDisplayName=state.address;}
  else ["gdSelectedLat","gdSelectedLng","gdSelectedDisplayName"].forEach(key=>delete ownerLocation.dataset[key]);
 }
 updateLocationStatus();saveDraft();renderPropertyIdentityPreview();
 if(valid)loadNearbyPlaces();
}
function clearStudioCoordinateSelection(){
 if(pincodeResolveController){try{pincodeResolveController.abort();}catch(e){}pincodeResolveController=null;}
 if(pinResolveTimer){clearTimeout(pinResolveTimer);pinResolveTimer=null;}
 pinResolveSequence++;
 state.lat=null;state.lng=null;state.locationConfirmed=false;state.locationAccuracyM=null;state.pinCenter=null;state.pinCenterSource=null;state.resolvedPincode="";state.selectedNearbyPlaces=[];
 const ownerLocation=$("#propertyLocation");
 if(ownerLocation){ownerLocation.value=state.address||"";["gdSelectedLat","gdSelectedLng","gdSelectedDisplayName"].forEach(key=>delete ownerLocation.dataset[key]);}
 if(window.GDRMapExperience&&typeof window.GDRMapExperience.clearOwnerMapSelectionForPinChange==="function")window.GDRMapExperience.clearOwnerMapSelectionForPinChange();
 updateLocationStatus();
}
function invalidateStudioLocationForPinChange(nextPin){
 if(pincodeResolveController){try{pincodeResolveController.abort();}catch(e){}pincodeResolveController=null;}
 if(pinResolveTimer){clearTimeout(pinResolveTimer);pinResolveTimer=null;}
 pinResolveSequence++;state.pincode=String(nextPin||"").replace(/\D/g,"").slice(0,6);
 state.address="";state.nearbyPlaces=[];clearStudioCoordinateSelection();
 const address=$("#gdrStudioLocation");if(address)address.value="";
 const suggestions=$("#gdrStudioLocationSuggestions");if(suggestions){suggestions.innerHTML="";suggestions.hidden=true;}
 const status=$("#gdrStudioLocationStatus");if(status)status.textContent="PIN changed. The previous address and map pin have been cleared; locating the latest PIN code.";
 renderNearby();saveDraft();
}
function preferredPostOffice(offices){
 const rows=Array.isArray(offices)?offices.filter(item=>item&&item.Name):[];
 // Prefer the Sub Office for this PIN; a Head Office can be far from its branch area.
 return rows.find(item=>/sub office/i.test(String(item.BranchType||item.OfficeType||"")))
  ||rows.find(item=>/branch office/i.test(String(item.BranchType||item.OfficeType||""))&&/delivery/i.test(String(item.DeliveryStatus||"")))
  ||rows.find(item=>/delivery/i.test(String(item.DeliveryStatus||"")))
  ||rows.find(item=>/branch office/i.test(String(item.BranchType||item.OfficeType||"")))
  ||rows.find(item=>/head office/i.test(String(item.BranchType||item.OfficeType||"")))
  ||rows[0];
}

function postalOfficeNameKey(value){
 const clean=String(value||"")
  .replace(/\b(?:branch\s+office|sub\s+office|head\s+office)\b/gi," ")
  .replace(/\b(?:B|S|H)\s*\.?\s*O\.?\b/gi," ");
 return String(clean).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
async function lookupPostalApiCoordinates(pin,officeRecords,stateName,districtName,signal){
 const officeNames=(Array.isArray(officeRecords)?officeRecords:[officeRecords])
  .map(item=>typeof item==="string"?item:(item&&(item.Name||item.office_name||item.officeName||item.name))||"")
  .map(value=>String(value||"").trim()).filter(Boolean);
 const officeKeys=Array.from(new Set(officeNames.map(postalOfficeNameKey).filter(value=>value.length>=3)));
 if(!/^\d{6}$/.test(String(pin||"")))return null;
 const cacheKey="gdr:postal-office-coordinate:v2:"+pin;
 const validCached=value=>value&&value.pincode===String(pin)&&Date.now()-Number(value.cachedAt||0)<30*24*60*60*1000&&validIndiaPoint(Number(value.lat),Number(value.lng));
 try{const saved=JSON.parse(localStorage.getItem(cacheKey)||"null");if(validCached(saved))return saved;}catch(_){}
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9000),relayAbort=()=>controller.abort();
 if(signal){if(signal.aborted)controller.abort();else signal.addEventListener("abort",relayAbort,{once:true});}
 try{
  const response=await fetch("https://api.pincodeapi.in/api/v1/pincode/"+encodeURIComponent(pin),{headers:{Accept:"application/json"},signal:controller.signal});
  if(!response.ok)return null;
  const payload=await response.json(),rows=payload&&payload.success===true&&payload.data&&Array.isArray(payload.data.post_offices)?payload.data.post_offices:[];
  const expectedState=postalOfficeNameKey(stateName),expectedDistrict=postalOfficeNameKey(districtName);
  const matches=rows.map(row=>{
   // The request URL is already scoped to this PIN. Some data sources omit
   // pincode from each office row, so use the requested PIN in that case.
   const rowPin=String(row&&(row.pincode||row.pin_code||row.postal_code)||pin);
   const rowName=postalOfficeNameKey(row&&(row.office_name||row.officeName||row.name)||"");
   const rowState=postalOfficeNameKey(row&&(row.state||row.state_name||row.stateName)||"");
   const rowDistrict=postalOfficeNameKey(row&&(row.district||row.district_name||row.districtName)||"");
   const lat=Number(row&&row.latitude),lng=Number(row&&row.longitude);
   const nameScore=officeKeys.reduce((best,key,index)=>{
    if(!rowName||!key)return best;
    const preferredOfficeBonus=Math.max(0,200-index*20);
    if(rowName===key)return Math.max(best,preferredOfficeBonus+30);
    if(rowName.includes(key)||key.includes(rowName))return Math.max(best,preferredOfficeBonus+20);
    const parts=key.split(" ").filter(part=>part.length>=4);
    const overlap=parts.filter(part=>rowName.includes(part)).length;
    return Math.max(best,parts.length?preferredOfficeBonus+Math.round(overlap/parts.length*10):0);
   },0);
   const stateMatch=!expectedState||!rowState||rowState===expectedState||rowState.includes(expectedState)||expectedState.includes(rowState);
   const districtMatch=!expectedDistrict||!rowDistrict||rowDistrict===expectedDistrict||rowDistrict.includes(expectedDistrict)||expectedDistrict.includes(rowDistrict);
   const type=String(row&&(row.office_type||row.officeType||row.type)||"").toUpperCase();
   const delivery=postalOfficeNameKey(row&&(row.delivery_status||row.deliveryStatus)||"")==="delivery";
   const score=nameScore+(stateMatch?20:0)+(districtMatch?10:0)+(type==="SO"?8:type==="HO"?6:type==="BO"?2:0)+(delivery?3:0);
   return {row,rowPin,lat,lng,stateMatch,districtMatch,score};
  }).filter(item=>item.rowPin===String(pin)&&item.stateMatch&&item.districtMatch&&validIndiaPoint(item.lat,item.lng)).sort((a,b)=>b.score-a.score);
  if(!matches.length)return null;
  const best=matches[0],result={pincode:String(pin),officeName:String(best.row.office_name||best.row.officeName||best.row.name||officeNames[0]||""),district:String(best.row.district||best.row.district_name||districtName||""),state:String(best.row.state||best.row.state_name||stateName||""),lat:best.lat,lng:best.lng,cachedAt:Date.now()};
  try{localStorage.setItem(cacheKey,JSON.stringify(result));}catch(_){}
  return result;
 }catch(error){if(error&&error.name!=="AbortError")console.warn("Postal coordinate fallback unavailable:",error);return null;}
 finally{clearTimeout(timer);if(signal)signal.removeEventListener("abort",relayAbort);}
}

let pincodeResolveController=null,pinResolveTimer=null,pinResolveSequence=0;
async function resolveStudioPincode(rawPin){
 const input=$("#gdrStudioPincode"),pin=String(rawPin||"").replace(/\D/g,"").slice(0,6);
 if(!/^\d{6}$/.test(pin))return false;
 if(input&&String(input.value||"").replace(/\D/g,"").slice(0,6)!==pin)return false;
 if(state.resolvedPincode===pin&&validIndiaPoint(Number(state.lat),Number(state.lng)))return true;
 if(pinResolveTimer){clearTimeout(pinResolveTimer);pinResolveTimer=null;}
 if(pincodeResolveController){try{pincodeResolveController.abort();}catch(e){}}
 pincodeResolveController=new AbortController();
 const signal=pincodeResolveController.signal,run=++pinResolveSequence;
 const isCurrent=()=>run===pinResolveSequence&&(!input||String(input.value||"").replace(/\D/g,"").slice(0,6)===pin);
 const status=$("#gdrStudioLocationStatus");state.pincode=pin;
 if(status)status.textContent="Verifying PIN "+pin+" with India Post and finding its locality…";
 try{
  const postalResponse=await fetch("https://api.postalpincode.in/pincode/"+encodeURIComponent(pin),{headers:{Accept:"application/json"},signal});
  if(!isCurrent())return false;
  if(!postalResponse.ok)throw new Error("India Post lookup is unavailable. Please retry.");
  const postalPayload=await postalResponse.json();if(!isCurrent())return false;
  const record=Array.isArray(postalPayload)?postalPayload[0]:null;
  const offices=record&&record.Status==="Success"&&Array.isArray(record.PostOffice)?record.PostOffice.filter(item=>item&&item.Name):[];
  if(!offices.length)throw new Error("PIN "+pin+" was not found in the India Post directory. Check the six digits and try again.");
  const office=preferredPostOffice(offices),officeName=String(office.Name||"").trim();
  const district=String(office.District||office.Block||"").trim(),region=String(office.State||"").trim();
  if(!officeName||!region)throw new Error("India Post returned incomplete locality details for PIN "+pin+". Please retry.");
  const label=[officeName,district,region,"India"].filter(Boolean).join(", ");
  const normalize=value=>postalOfficeNameKey(value).replace(/\bdistrict\b/g," ").trim();
  const expectedDistrict=normalize(district),expectedState=normalize(region);
  const officeNames=offices.map(item=>String(item&&item.Name||"").trim()).filter(Boolean);
  const matchesFromPhoton=(rows,allowDistrictFallback)=>{
   return (Array.isArray(rows)?rows:[]).map(feature=>{
    const props=feature&&feature.properties||{},coords=feature&&feature.geometry&&feature.geometry.coordinates||[];
    const stateText=normalize(props.state||props.state_name||props.region||"");
    const countryCode=String(props.countrycode||"").toLowerCase(),countryText=normalize(props.country||"");
    const postcode=normalize(props.postcode||"");
    const fields=[props.name,props.locality,props.suburb,props.village,props.town,props.city,props.district,props.county].map(normalize).filter(Boolean);
    const officeMatch=officeNames.some(name=>{const key=normalize(name);return key&&fields.some(value=>value===key||value.includes(key)||key.includes(value));});
    const postcodeMatch=postcode===normalize(pin);
    const districtText=normalize([props.county,props.city,props.district,props.locality,props.suburb,props.village,props.town,props.name].filter(Boolean).join(" "));
    const districtMatch=!!expectedDistrict&&districtText.includes(expectedDistrict);
    const stateMatch=!!expectedState&&(!stateText||stateText===expectedState||stateText.includes(expectedState)||expectedState.includes(stateText));
    const countryMatch=countryCode==="in"||countryText==="india"||(!countryCode&&!countryText&&stateMatch);
    const score=(postcodeMatch?1000:0)+(officeMatch?200:0)+(districtMatch?50:0)+(stateMatch?25:0);
    return {coords,officeMatch,postcodeMatch,districtMatch,stateMatch,countryMatch,score};
   }).filter(item=>{
    if(!Array.isArray(item.coords)||item.coords.length<2||!validIndiaPoint(Number(item.coords[1]),Number(item.coords[0])))return false;
    if(!item.countryMatch||!item.stateMatch)return false;
    return item.officeMatch||item.postcodeMatch||(allowDistrictFallback&&item.districtMatch);
   }).sort((a,b)=>b.score-a.score);
  };
  const exactQueries=Array.from(new Set([
   [officeName,district,region,"India"],
   [officeName,region,"India"],
   [pin,officeName,district,region,"India"],
   [pin,district,region,"India"]
  ].map(parts=>parts.filter(Boolean).join(", "))));
  let candidates=[];
  for(const query of exactQueries){
   if(!isCurrent())return false;
   try{
    const response=await fetch("https://photon.komoot.io/api/?limit=12&lang=en&q="+encodeURIComponent(query),{headers:{Accept:"application/json"},signal});
    if(!isCurrent())return false;
    if(!response.ok)continue;
    const payload=await response.json();if(!isCurrent())return false;
    candidates=matchesFromPhoton(payload&&payload.features,false);
    if(candidates.length)break;
   }catch(error){if(error&&error.name==="AbortError")return false;console.info("PIN locality geocoding attempt unavailable:",error);}
  }
  let resolvedCoords=candidates.length?candidates[0].coords:null;
  let coordinateSource="post-office";
  if(!resolvedCoords){
   const prioritizedOffices=[office,...offices.filter(item=>item!==office)];
   const postalPoint=await lookupPostalApiCoordinates(pin,prioritizedOffices,region,district,signal);
   if(!isCurrent())return false;
   if(postalPoint){resolvedCoords=[postalPoint.lng,postalPoint.lat];coordinateSource="postal-coordinate";}
  }
  // A genuine PIN can lack an OSM feature at post-office level. Use only
  // a geocoded feature in the verified district + state as the final fallback.
  if(!resolvedCoords&&district){
   const districtQuery=[district,region,"India"].filter(Boolean).join(", ");
   try{
    const response=await fetch("https://photon.komoot.io/api/?limit=12&lang=en&q="+encodeURIComponent(districtQuery),{headers:{Accept:"application/json"},signal});
    if(!isCurrent())return false;
    if(response.ok){
     const payload=await response.json();if(!isCurrent())return false;
     candidates=matchesFromPhoton(payload&&payload.features,true);
     if(candidates.length){resolvedCoords=candidates[0].coords;coordinateSource="district-centre";}
    }
   }catch(error){if(error&&error.name==="AbortError")return false;console.info("Verified district-centre fallback unavailable:",error);}
  }
  if(!resolvedCoords)throw new Error("PIN "+pin+" was verified for "+officeName+", "+district+", "+region+", but no matching map coordinates are available yet. The PIN is valid; try Select on Map and search the locality.");
  const lat=Number(resolvedCoords[1]),lng=Number(resolvedCoords[0]);
  state.pinCenter={lat,lng};state.pinCenterSource=coordinateSource;state.resolvedPincode=pin;setLocation(label,lat,lng,pin,true);
  if(window.GDRMapExperience&&typeof window.GDRMapExperience.centerOwnerMapPicker==="function")window.GDRMapExperience.centerOwnerMapPicker(lat,lng,label);
  const note=coordinateSource==="district-centre"?" This is a district-level starting point; use a full street address or GPS at the property for entrance-level accuracy.":coordinateSource==="postal-coordinate"?" This pin uses the PIN-specific postal coordinate record.":" This pin uses the matched post-office map feature.";
  if(status)status.textContent="✓ PIN "+pin+" verified · location pinned automatically · "+label+"."+note+" Opening the map and manually confirming the pin are optional.";
  message("PIN verified and map pin placed automatically. You can continue without opening the map.","success");
  return true;
 }catch(error){
  if(error&&error.name==="AbortError")return false;
  if(!isCurrent())return false;
  console.warn("Property Studio PIN resolution:",error);
  state.lat=null;state.lng=null;state.locationConfirmed=false;state.locationAccuracyM=null;state.pinCenter=null;state.pinCenterSource=null;state.resolvedPincode="";state.selectedNearbyPlaces=[];
  const ownerLocation=$("#propertyLocation");if(ownerLocation){ownerLocation.value="";["gdSelectedLat","gdSelectedLng","gdSelectedDisplayName"].forEach(key=>delete ownerLocation.dataset[key]);}
  if(window.GDRMapExperience&&typeof window.GDRMapExperience.clearOwnerMapSelectionForPinChange==="function")window.GDRMapExperience.clearOwnerMapSelectionForPinChange();
  updateLocationStatus();
  if(status)status.textContent=error.message||"Could not locate this PIN. The old map pin was cleared; enter the locality manually or use GPS.";
  return false;
 }}
function escapeHtml(value){
 return String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#039;");
}
function distanceMeters(a,b,c,d){
 const rad=x=>x*Math.PI/180,R=6371000;
 const dLat=rad(c-a),dLng=rad(d-b);
 const q=Math.sin(dLat/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(dLng/2)**2;
 return 2*R*Math.atan2(Math.sqrt(q),Math.sqrt(1-q));
}
function distanceLabel(m){
 const n=Number(m||0);return n<1000?Math.round(n)+" m":(n/1000).toFixed(1)+" km";
}
function formatINR(v){
 const n=Number(v||0);return "₹"+n.toLocaleString("en-IN",{maximumFractionDigits:0});
}
function normalizeAddressSearch(value){
 return String(value||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
function showSuggestions(items,query){
 const box=$("#gdrStudioLocationSuggestions");if(!box)return;
 box.innerHTML="";
 if(!items.length){box.hidden=true;return;}
 const queryTokens=normalizeAddressSearch(query).split(/\s+/).filter(token=>token.length>=2);
 const seen=new Set();
 const ranked=items.map(item=>{
  const p=item.properties||{},coords=item.geometry&&item.geometry.coordinates||[];
  const parts=[p.name,p.street,p.locality,p.suburb,p.village,p.town,p.district,p.county,p.city,p.state,p.postcode].filter(Boolean);
  const normalizedParts=parts.map(normalizeAddressSearch);
  const haystack=normalizedParts.join(" ");
  const tokenHits=queryTokens.filter(token=>haystack.includes(token)).length;
  const exactName=normalizedParts.some(value=>value===normalizeAddressSearch(query));
  const streetMatch=queryTokens.some(token=>token.length>=4&&normalizeAddressSearch([p.name,p.street].filter(Boolean).join(" ")).includes(token));
  const cityMatch=queryTokens.some(token=>token.length>=4&&normalizeAddressSearch([p.city,p.district,p.county,p.state].filter(Boolean).join(" ")).includes(token));
  const score=(exactName?100:0)+(streetMatch?24:0)+(cityMatch?18:0)+tokenHits*8+(p.postcode?2:0);
  return {p,coords,score};
 }).sort((a,b)=>b.score-a.score);
 ranked.forEach(({p,coords})=>{
  const label=[p.name,p.street,p.locality,p.suburb,p.village,p.town,p.district,p.county,p.city,p.state,p.postcode,p.country].filter((v,i,a)=>v&&a.indexOf(v)===i).join(", ");
  if(!label||coords.length<2)return;
  const key=normalizeAddressSearch(label)+"|"+Number(coords[1]).toFixed(5)+"|"+Number(coords[0]).toFixed(5);
  if(seen.has(key))return;seen.add(key);
  const b=document.createElement("button");b.type="button";b.className="gdr-studio-suggestion";b.setAttribute("role","option");
  const strong=document.createElement("strong");strong.textContent=label;
  const small=document.createElement("small");small.textContent="Matched map location · pin placed automatically";
  b.append(strong,small);
  b.addEventListener("click",()=>{
   const lat=Number(coords[1]),lng=Number(coords[0]);
   setLocation(label,lat,lng,p.postcode||"",true);
   if(window.GDRMapExperience&&typeof window.GDRMapExperience.centerOwnerMapPicker==="function")window.GDRMapExperience.centerOwnerMapPicker(lat,lng,label);
   box.hidden=true;
   const status=$("#gdrStudioLocationStatus");if(status)status.textContent="Matched location pinned automatically. For entrance-level accuracy, use Current Location while you are at the property; opening or adjusting the map is optional.";
  });
  box.appendChild(b);
 });
 box.hidden=!box.childElementCount;
}
async function searchAddress(query){
 const requestId=++addressSearchSequence;
 if(searchController)searchController.abort();
 searchController=new AbortController();
 const controller=searchController,box=$("#gdrStudioLocationSuggestions"),status=$("#gdrStudioLocationStatus");
 const isCurrent=()=>requestId===addressSearchSequence&&$("#gdrStudioLocation")?.value.trim()===String(query||"").trim();
 if(box){box.innerHTML="";box.hidden=false;}
 if(status)status.textContent="Searching Indian addresses…";
 try{
  let india=[];
  if(window.GDRMapExperience&&typeof window.GDRMapExperience.searchPlaceSuggestions==="function"){
   india=await window.GDRMapExperience.searchPlaceSuggestions(query,"owner",12,controller.signal);
  }else{
   const pin=String($("#gdrStudioPincode")?.value||"").replace(/\D/g,"").slice(0,6);
   const candidates=pin?[query+", "+pin+", India",query+", India"]:[query+", India"];
   for(const candidate of candidates){
    const url="https://photon.komoot.io/api/?limit=12&lang=en&q="+encodeURIComponent(candidate);
    const res=await fetch(url,{headers:{Accept:"application/json"},signal:controller.signal});
    if(!isCurrent())return;
    if(!res.ok)continue;
    const data=await res.json();if(!isCurrent())return;
    const features=(Array.isArray(data.features)?data.features:[]).filter(f=>f&&f.geometry&&Array.isArray(f.geometry.coordinates)&&Number.isFinite(Number(f.geometry.coordinates[0]))&&Number.isFinite(Number(f.geometry.coordinates[1]))&&validIndiaPoint(Number(f.geometry.coordinates[1]),Number(f.geometry.coordinates[0]))&&String(f.properties&&f.properties.countrycode||"").toLowerCase()==="in");
    india.push(...features);
    if(india.length>=12)break;
   }
  }
  if(!isCurrent())return;
  showSuggestions(india,query);
  if(status)status.textContent=india.length?"Choose the matching locality, district, building or PIN suggestion. Its map pin will be placed automatically.":"No matching Indian address found. Try adding the city, district or six-digit PIN code.";
 }catch(e){
  if(e.name==="AbortError"||!isCurrent())return;
  if(status)status.textContent="Address suggestions are unavailable. You can still use GPS or the map pin.";
  if(box)box.hidden=true;
 }
}
async function reverseGeocode(lat,lng){
 const url="https://photon.komoot.io/reverse?lat="+encodeURIComponent(lat)+"&lon="+encodeURIComponent(lng)+"&lang=en";
 const res=await fetch(url,{headers:{Accept:"application/json"}});
 if(!res.ok)throw new Error("Address lookup unavailable");
 const data=await res.json(),p=data&&data.features&&data.features[0]&&data.features[0].properties||{};
 return {
  address:[p.name,p.street,p.locality,p.district,p.city,p.state,p.postcode,p.country].filter((v,i,a)=>v&&a.indexOf(v)===i).join(", "),
  pincode:p.postcode||""
 };
}
async function useGps(){
 if(!navigator.geolocation){message("GPS is not supported in this browser. Search for the address or use the map pin.","error");return;}
 message("Requesting device location and placing the property pin…","info");
 window.GDRGeolocation.getCurrentPosition(async pos=>{
  const lat=Number(pos.coords.latitude),lng=Number(pos.coords.longitude);
  const accuracy=Number(pos.coords.accuracy);
  try{
   const found=await reverseGeocode(lat,lng);
   if(!found.address)throw new Error("Address lookup returned no readable address");
   state.pinCenter={lat,lng};state.pinCenterSource="gps";state.resolvedPincode=found.pincode||"";
   setLocation(found.address,lat,lng,found.pincode||"",true,pos.coords.accuracy);
   if(window.GDRMapExperience&&typeof window.GDRMapExperience.centerOwnerMapPicker==="function")window.GDRMapExperience.centerOwnerMapPicker(lat,lng,found.address);
   message("Device location captured ("+(Number.isFinite(accuracy)?"±"+Math.round(accuracy)+" m":"accuracy unavailable")+"). Review the property pin before publishing.","success");
  }catch(e){
   state.pinCenter={lat,lng};state.pinCenterSource="gps";state.resolvedPincode="";
   setLocation(state.address||"Current location",lat,lng,"",true,accuracy);
   if(window.GDRMapExperience&&typeof window.GDRMapExperience.centerOwnerMapPicker==="function")window.GDRMapExperience.centerOwnerMapPicker(lat,lng,state.address||"Current location");
   message("GPS coordinates were saved ("+(Number.isFinite(accuracy)?"±"+Math.round(accuracy)+" m":"accuracy unavailable")+"). The readable address service is unavailable; edit the address if needed.","info");
  }
 },err=>{
  message(window.GDRGeolocation.getErrorMessage(err,"Could not detect your device location. Retry or choose a matching address suggestion."),"error");
 },{enableHighAccuracy:true,timeout:20000,maximumAge:60000});
}

function moveMapToStudio(){
 const panel=$("#gdrOwnerMapPicker"),host=$("#gdrStudioMapHost");
 if(!panel||!host)return false;
 if(!state.mapParent){state.mapParent=panel.parentNode;state.mapNext=panel.nextSibling;}
 const oldInput=$("#propertyLocation");if(oldInput)oldInput.value=state.address;
 host.appendChild(panel);panel.hidden=false;
 return true;
}
function restoreMapPanel(){
 const panel=$("#gdrOwnerMapPicker");
 if(!panel||!state.mapParent)return;
 panel.hidden=true;
 try{state.mapParent.insertBefore(panel,state.mapNext&&state.mapNext.parentNode===state.mapParent?state.mapNext:null);}catch(e){}
}
async function openMap(){
 const host=$("#gdrStudioMapHost");
 if(!host)return;
 if(!moveMapToStudio()){
  message("The map picker is unavailable. Please use address search or GPS.","error");
  return;
 }
 if(!window.GDRMapExperience||typeof window.GDRMapExperience.openOwnerMapPicker!=="function"){
  message("The free OpenStreetMap picker is still loading. Please try again.","error");
  restoreMapPanel();
  return;
 }
 try{
  await window.GDRMapExperience.openOwnerMapPicker();
  message("Tap the property entrance or drag the pin, then confirm its location.","info");
 }catch(e){
  message(e.message||"Could not open the map picker.","error");
  restoreMapPanel();
 }
}
function wrapMapCallback(){
  const current=window.__gdrSetPropertyLocation;
  if(current&&current.__gdrStudioWrapped)return;
  const original=typeof current==="function"?current:function(address,lat,lng){
   const target=$("#propertyLocation"),latitude=Number(lat),longitude=Number(lng),label=String(address||"").trim();
   if(!target||!label||!validIndiaPoint(latitude,longitude))return false;
   target.value=label;
   target.dispatchEvent(new Event("input",{bubbles:true}));
   target.dispatchEvent(new Event("change",{bubbles:true}));
   target.dataset.gdSelectedLat=String(latitude);
   target.dataset.gdSelectedLng=String(longitude);
   target.dataset.gdSelectedDisplayName=label;
   return true;
  };
  const wrapped=function(address,lat,lng){
   const inStudio=!!(studio()&&!studio().hidden);
   if(inStudio&&!validIndiaPoint(Number(lat),Number(lng))){message("Choose a property location within India.","error");return false;}
   if(!inStudio&&!validIndiaPoint(Number(lat),Number(lng)))return false;
   const outsidePinArea=!!(inStudio&&state.pinCenter&&state.pinCenterSource!=="district-centre"&&distanceMeters(state.pinCenter.lat,state.pinCenter.lng,Number(lat),Number(lng))>25000);
   if(outsidePinArea){
    const distance=(distanceMeters(state.pinCenter.lat,state.pinCenter.lng,Number(lat),Number(lng))/1000).toFixed(1);
    message("This map pin is "+distance+" km from the verified PIN-code locality. Correct the PIN or move the marker to the property's actual locality before confirming.","error");
    return false;
   }
   const ok=original(address,lat,lng);
   if(ok&&inStudio){
    setLocation(address,Number(lat),Number(lng),state.pincode,true);
    message("Exact property pin confirmed. Nearby place discovery is refreshing.","info");
    setTimeout(restoreMapPanel,120);
   }
   return ok;
  };
  wrapped.__gdrStudioWrapped=true;
  window.__gdrSetPropertyLocation=wrapped;
 }
const osmCategory=tags=>{
 if(tags.railway==="station")return "Railway station";
 if(tags.amenity==="bus_station")return "Bus station";
 if(tags.public_transport==="station")return "Transit station";
 if(tags.highway==="bus_stop"||tags.public_transport==="platform")return "Bus stop";
 if(tags.amenity==="hospital"||tags.healthcare==="hospital")return "Hospital";
 if(tags.amenity==="school")return "School";
 if(tags.amenity==="college")return "College";
 if(tags.amenity==="university")return "University";
 if(tags.amenity==="marketplace")return "Market";
 if(tags.shop==="supermarket"||tags.shop==="mall")return "Market / shopping";
 if(tags.leisure==="park")return "Park";
 if(tags.leisure==="stadium")return "Stadium";
 return "Public place";
};
function renderNearby(){
 const box=$("#gdrStudioNearbyList"),status=$("#gdrStudioNearbyStatus");
 if(!box||!status)return;
 box.replaceChildren();
 if(!validIndiaPoint(Number(state.lat),Number(state.lng))){
  status.textContent="Choose a matching address or use Current Location. The nearest places will appear automatically.";
  return;
 }
 if(!state.nearbyPlaces.length){
  status.textContent="Finding the five closest named places within 2 km…";
  return;
 }
 const confirmed=new Set((state.selectedNearbyPlaces||[]).map(place=>String(place.osm_type)+":"+String(place.osm_id)));
 state.nearbyPlaces.slice(0,5).forEach(place=>{
  const key=String(place.osm_type)+":"+String(place.osm_id);
  const isConfirmed=confirmed.has(key);
  const row=document.createElement("div");row.className="gdr-studio-nearby-row";
  const left=document.createElement("span"),name=document.createElement("strong"),category=document.createElement("small");
  name.textContent=place.name;category.textContent=place.category;
  left.append(name,category);
  const dist=document.createElement("b");dist.textContent=distanceLabel(place.distance_m);
  const action=document.createElement("button");action.type="button";action.className="gdr-studio-nearby-confirm";
  action.textContent=isConfirmed?"Confirmed ✓":"Confirm nearby";
  action.setAttribute("aria-pressed",isConfirmed?"true":"false");
  action.addEventListener("click",()=>{
   const selected=state.selectedNearbyPlaces||[];
   const index=selected.findIndex(item=>String(item.osm_type)+":"+String(item.osm_id)===key);
   if(index>=0)selected.splice(index,1);else selected.push({...place});
   state.selectedNearbyPlaces=selected;
   const active=index<0;
   action.textContent=active?"Confirmed ✓":"Confirm nearby";
   action.setAttribute("aria-pressed",active?"true":"false");
   row.classList.toggle("is-confirmed",active);
   status.textContent=selected.length
    ?selected.length+" nearby place"+(selected.length===1?"":"s")+" confirmed by you. Tap again to undo."
    :"No nearby places confirmed yet. Select only places that are genuinely close to this property.";
  });
  row.classList.toggle("is-confirmed",isConfirmed);
  row.append(left,dist,action);box.appendChild(row);
 });
 status.textContent=state.nearbyPlaces.length+" closest named places found within 2 km · Confirm only places that are genuinely nearby.";
}
async function loadNearbyPlaces(){
 const run=++nearbyRun;
 if(nearbyController){nearbyController.abort();nearbyController=null;}
 state.nearbyPlaces=[];state.selectedNearbyPlaces=[];
 const status=$("#gdrStudioNearbyStatus");
 if(status)status.textContent="Searching for the five closest named places within 2 km…";
 renderNearby();
 if(!validIndiaPoint(Number(state.lat),Number(state.lng)))return;
 const lat=Number(state.lat),lng=Number(state.lng);
 const radius=2000;
 // Versioned 24-hour cache; the old v1 cache stored a five-kilometre list.
 const cacheKey="gdr_osm_nearby_v2:"+lat.toFixed(4)+":"+lng.toFixed(4);
 const normalizePlaces=places=>places
  .filter(place=>place&&Number.isFinite(Number(place.latitude))&&Number.isFinite(Number(place.longitude)))
  .map(place=>({...place,distance_m:Math.round(distanceMeters(lat,lng,Number(place.latitude),Number(place.longitude)))}))
  .filter(place=>place.distance_m<=radius)
  .sort((a,b)=>a.distance_m-b.distance_m)
  .slice(0,5);
 try{
  const cached=JSON.parse(localStorage.getItem(cacheKey)||"null");
  if(cached&&Number.isFinite(cached.savedAt)&&Date.now()-cached.savedAt<86400000&&Array.isArray(cached.places)){
   state.nearbyPlaces=normalizePlaces(cached.places);
   renderNearby();
   if(!state.nearbyPlaces.length&&status)status.textContent="No named public places were found within 2 km. You can continue without confirming any.";
   return;
  }
 }catch(e){console.warn("OpenStreetMap nearby cache could not be read",e);}
 const query="[out:json][timeout:20];\n(\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[railway=station];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[public_transport=station];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[amenity=bus_station];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[highway=bus_stop];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[amenity=hospital];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[healthcare=hospital];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[amenity=school];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[amenity=college];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[amenity=university];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[amenity=marketplace];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[shop=supermarket];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[shop=mall];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[leisure=park];\n"+
 " nwr(around:"+radius+","+lat+","+lng+")[leisure=stadium];\n"+
 ");\nout center tags;";
 const controller=new AbortController();nearbyController=controller;
 const timeout=setTimeout(()=>controller.abort(),22000);
 try{
  const endpoints=["https://overpass.private.coffee/api/interpreter","https://maps.mail.ru/osm/tools/overpass/api/interpreter","https://overpass-api.de/api/interpreter"];
  let data=null,lastError=null;
  for(const endpoint of endpoints){
   const endpointController=new AbortController();
   const abortWithParent=()=>endpointController.abort();
   if(controller.signal.aborted)break;
   controller.signal.addEventListener("abort",abortWithParent,{once:true});
   const endpointTimeout=setTimeout(()=>endpointController.abort(),7000);
   try{
    const response=await fetch(endpoint,{
     method:"POST",
     headers:{"Content-Type":"application/x-www-form-urlencoded;charset=UTF-8","Accept":"application/json"},
     body:"data="+encodeURIComponent(query),
     signal:endpointController.signal
    });
    if(!response.ok)throw new Error("OpenStreetMap nearby service returned HTTP "+response.status);
    const payload=await response.json();
    if(payload&&payload.remark)throw new Error("OpenStreetMap nearby service: "+String(payload.remark).slice(0,180));
    if(!payload||!Array.isArray(payload.elements))throw new Error("OpenStreetMap returned an invalid nearby-places response.");
    data=payload;break;
   }catch(error){
    lastError=error;
    if(controller.signal.aborted)throw error;
   }finally{
    clearTimeout(endpointTimeout);
    controller.signal.removeEventListener("abort",abortWithParent);
   }
  }
  if(!data)throw lastError||new Error("Nearby places are unavailable from OpenStreetMap.");
  if(run!==nearbyRun)return;
  const unique=new Map();
  (Array.isArray(data.elements)?data.elements:[]).forEach(element=>{
   const tags=element.tags||{};
   const name=String(tags.name||tags["name:en"]||"").trim();
   const point=element.type==="node"?element:{center:element.center};
   const placeLat=Number(point.lat??point.center?.lat);
   const placeLng=Number(point.lon??point.center?.lon);
   if(!name||!Number.isFinite(placeLat)||!Number.isFinite(placeLng))return;
   const distance=Math.round(distanceMeters(lat,lng,placeLat,placeLng));
   if(distance>radius)return;
   const key=element.type+":"+element.id;
   unique.set(key,{name,category:osmCategory(tags),distance_m:distance,latitude:placeLat,longitude:placeLng,osm_type:element.type,osm_id:element.id});
  });
  state.nearbyPlaces=Array.from(unique.values()).sort((a,b)=>a.distance_m-b.distance_m).slice(0,5);
  try{localStorage.setItem(cacheKey,JSON.stringify({savedAt:Date.now(),places:state.nearbyPlaces}));}catch(e){}
  renderNearby();
  if(!state.nearbyPlaces.length&&status)status.textContent="No named public places were found within 2 km. You can continue without confirming any.";
 }catch(e){
  if(run!==nearbyRun)return;
  console.warn("OpenStreetMap nearby discovery unavailable",e);
  if(status)status.textContent=controller.signal.aborted||e.name==="AbortError"
   ?"Nearby-place lookup timed out. Your automatic location pin is saved; you can continue without nearby confirmations."
   :"Nearby places are temporarily unavailable. Your automatic location pin is saved; you can continue without nearby confirmations.";
 }
 finally{
  clearTimeout(timeout);
  if(run===nearbyRun)nearbyController=null;
 }
}
function revokePreviews(){
 state.files.forEach(f=>{if(f.previewUrl)URL.revokeObjectURL(f.previewUrl);});
}
function photoEntries(){
 const uploaded=state.uploadedPhotos.map((photo,index)=>({kind:"uploaded",value:photo,index,category:photo.category==="exterior"?"exterior":photo.category==="interior"?"interior":"other"}));
 const pending=state.files.map((file,index)=>({kind:"file",value:file,index:state.uploadedPhotos.length+index,category:file.gdrCategory==="exterior"?"exterior":file.gdrCategory==="interior"?"interior":"other"}));
 return uploaded.concat(pending);
}
function renderPhotos(){
 const wrap=$("#gdrStudioPhotoPreview");if(!wrap)return;
 wrap.replaceChildren();
 const entries=photoEntries();
 if(!entries.length){wrap.hidden=true;renderPropertyIdentityPreview();return;}
 wrap.hidden=false;
 ["exterior","interior","other"].forEach(category=>{
  const items=entries.filter(entry=>entry.category===category),group=document.createElement("section");
  group.className="gdr-studio-photo-group gdr-studio-photo-group-"+category;
  const heading=document.createElement("h3");
  heading.textContent=(category==="exterior"?"Exterior photos":category==="interior"?"Interior photos":"Other photos")+" · "+items.length;
  group.appendChild(heading);
  const grid=document.createElement("div");grid.className="gdr-studio-photo-grid";
  items.forEach(entry=>{
   const card=document.createElement("article");card.className="gdr-studio-photo-card";
   const img=document.createElement("img");img.src=entry.kind==="file"?entry.value.previewUrl:entry.value.url;
   img.alt=(category==="exterior"?"Exterior":category==="interior"?"Interior":"Property")+" photo";
   const meta=document.createElement("div"),name=document.createElement("span"),label=document.createElement("small");
   name.textContent=entry.value.name||"Property photo";label.textContent=category;
   const cover=document.createElement("button");cover.type="button";cover.textContent=entry.index===state.coverIndex?"✓ Cover photo":"Set as cover";cover.disabled=entry.index===state.coverIndex;
   cover.addEventListener("click",()=>{state.coverIndex=entry.index;saveDraft();renderPhotos();});
   const moveUp=document.createElement("button");moveUp.type="button";moveUp.textContent="Move up";moveUp.disabled=items.indexOf(entry)===0;
   moveUp.addEventListener("click",()=>movePhotoWithinCategory(category,entry.index,-1));
   const moveDown=document.createElement("button");moveDown.type="button";moveDown.textContent="Move down";moveDown.disabled=items.indexOf(entry)===items.length-1;
   moveDown.addEventListener("click",()=>movePhotoWithinCategory(category,entry.index,1));
   const remove=document.createElement("button");remove.type="button";remove.textContent="Remove photo";remove.className="gdr-studio-photo-remove";
   remove.addEventListener("click",async()=>{
    if(entry.kind==="file"){
     const localIndex=entry.index-state.uploadedPhotos.length,removed=state.files.splice(localIndex,1)[0];
     if(removed?.previewUrl)URL.revokeObjectURL(removed.previewUrl);
    }else{
     const removed=state.uploadedPhotos.splice(entry.index,1)[0],path=state.uploadedPaths.splice(entry.index,1)[0];
     if(path){try{await client().storage.from("property-images").remove([path]);}catch(error){console.warn("Could not remove property photo",error);}}
    }
    if(state.coverIndex===entry.index)state.coverIndex=0;else if(state.coverIndex>entry.index)state.coverIndex--;
    if(state.uploadedPhotos.length+state.files.length===0)state.coverIndex=0;
    saveDraft();renderPhotos();
   });
   meta.append(name,label,cover,moveUp,moveDown,remove);card.append(img,meta);grid.appendChild(card);
  });
  group.appendChild(grid);
  if(!items.length){const empty=document.createElement("p");empty.className="gdr-studio-photo-empty";empty.textContent=category==="exterior"?"No exterior photos added yet.":category==="interior"?"No interior photos added yet.":"No additional photos added.";group.appendChild(empty);}
  wrap.appendChild(group);
 });
 renderPropertyIdentityPreview();
}
function movePhotoWithinCategory(category,index,direction){
 const entries=photoEntries(),siblings=entries.filter(entry=>entry.category===category),position=siblings.findIndex(entry=>entry.index===index),target=siblings[position+direction],current=siblings[position];
 if(!current||!target)return;
 if(current.kind!==target.kind){message("Photos already uploaded and photos waiting for upload are kept in separate groups. Move the photo after upload.","info");return;}
 if(current.kind==="file"){
  const a=current.index-state.uploadedPhotos.length,b=target.index-state.uploadedPhotos.length;
  const moved=state.files.splice(a,1)[0];state.files.splice(b,0,moved);
 }else{
  const a=current.index,b=target.index;
  const moved=state.uploadedPhotos.splice(a,1)[0],movedPath=state.uploadedPaths.splice(a,1)[0];
  state.uploadedPhotos.splice(b,0,moved);state.uploadedPaths.splice(b,0,movedPath);
 }
 if(state.coverIndex===current.index)state.coverIndex=target.index;else if(state.coverIndex===target.index)state.coverIndex=current.index;
 saveDraft();renderPhotos();
}
async function removeUploadedFiles(){
 const c=client();if(!c||!state.uploadedPaths.length)return;
 try{await c.storage.from("property-images").remove(state.uploadedPaths);}catch(error){console.warn("Could not clean up Property Studio photos",error);}
 state.uploadedPaths=[];state.uploadedPhotos=[];
}
async function acceptFiles(list){
 const incoming=Array.from(list||[]);if(!incoming.length)return;
 const current=state.files.length+state.uploadedPhotos.length;
 if(current+incoming.length>8){message("Choose up to 8 photos across both categories.","error");return;}
 for(const file of incoming){
  if(!allowedTypes.includes(file.type)){message("Use JPG, PNG or WEBP photos only.","error");return;}
  if(file.size>5*1024*1024){message("Each photo must be 5 MB or smaller.","error");return;}
 }
 incoming.forEach(file=>{file.gdrCategory=["exterior","interior","other"].includes(state.photoCategory)?state.photoCategory:"exterior";file.previewUrl=URL.createObjectURL(file);state.files.push(file);});
 if(!state.uploadedPhotos.length&&state.coverIndex>=state.files.length)state.coverIndex=0;
 renderPhotos();saveDraft();message("Photos added. Both Interior and Exterior categories are optional; one or two photos are enough.","success");
}
function uploadPhotos(){
 const c=client();
 if(!state.files.length)return Promise.resolve(state.uploadedPhotos);
 return (async()=>{
  const existing=state.uploadedPhotos.slice(),pending=state.files.slice(),newUploads=new Array(pending.length),newPaths=[];
  try{
   for(let start=0;start<pending.length;start+=3){
    const batch=pending.slice(start,start+3);
    const settled=await Promise.allSettled(batch.map(async(file)=>{
     const ext=file.type==="image/jpeg"?"jpg":file.type==="image/png"?"png":"webp";
     const category=["exterior","interior","other"].includes(file.gdrCategory)?file.gdrCategory:"other";
     const path=state.user.id+"/"+category+"/"+uuid()+"."+ext;
     const result=await c.storage.from("property-images").upload(path,file,{cacheControl:"3600",contentType:file.type,upsert:false});
     if(result.error)throw result.error;
     const publicResult=c.storage.from("property-images").getPublicUrl(result.data.path),url=publicResult?.data?.publicUrl;
     if(!url)throw new Error("Could not create the uploaded photo URL.");
     newPaths.push(result.data.path);return {url,path:result.data.path,category};
    }));
    const failed=settled.find(item=>item.status==="rejected");if(failed)throw failed.reason;
    settled.forEach((item,offset)=>{newUploads[start+offset]=item.value;});
   }
   const combined=existing.concat(newUploads),coverIndex=Math.max(0,Math.min(Number(state.coverIndex)||0,combined.length-1));
   const cover=combined.splice(coverIndex,1)[0],ordered=cover?[cover,...combined]:combined;
   state.uploadedPhotos=ordered;state.uploadedPaths=ordered.map(photo=>photo.path);
   state.files.forEach(file=>{if(file.previewUrl)URL.revokeObjectURL(file.previewUrl);});
   state.files=[];state.coverIndex=0;state.draftPhotosNeedReselect=false;renderPhotos();saveDraft();return ordered;
  }catch(error){
   if(newPaths.length){try{await c.storage.from("property-images").remove(newPaths);}catch(cleanupError){console.warn("Could not remove partially uploaded new photos",cleanupError);}}
   state.uploadedPhotos=existing;state.uploadedPaths=existing.map(photo=>photo.path);saveDraft();throw error;
  }
 })();
}
function titleForListing(){
 const customName=normalizePropertyName($("#gdrStudioPropertyName")?.value||state.propertyName);
 if(customName.length>=3&&customName.length<=50)return customName;
 const type=typeLabels[state.propertyType]||"Rental property";
 const config=state.configuration&&state.configuration!=="Other"?state.configuration+" ":"";
 const place=state.address.split(",").map(v=>v.trim()).filter(Boolean)[0]||"your area";
 return (config+type+" in "+place).slice(0,120);
}
function renderPropertyIdentityPreview(){
 const box=$("#gdrStudioIdentityPreview");if(!box)return;
 const input=$("#gdrStudioPropertyName");
 const name=normalizePropertyName(input?input.value:state.propertyName);
 const photos=photoEntries().map(entry=>entry.kind==="file"?entry.value.previewUrl:entry.value.url);
 const cover=photos[state.coverIndex]||photos[0]||"/assets/gdr-property-placeholder.svg";
 const rent=$("#gdrStudioRent")?.value||state.rent;
 const address=$("#gdrStudioLocation")?.value||state.address;
 const locality=String(address||"").split(",").map(part=>part.trim()).filter(Boolean).slice(0,3).join(", ");
 const category=propertyCategoryLabel();
 let configuration="";
 if(state.propertyCategory==="pg"||state.propertyCategory==="hostel"){
  configuration=state.roomType||"Room details";
  if(state.availableBeds||state.totalBeds)configuration+=" · "+(state.availableBeds||"0")+" of "+(state.totalBeds||"—")+" beds available";
 }else configuration=state.propertyType==="room"?"Private room":state.propertyType==="other"?"Property details":(state.configuration||typeLabels[state.propertyType]||"Add configuration");
 const furnishing=state.furnishing||"Furnishing not selected";
 const price=rent&&Number(rent)>0?formatINR(rent)+" / month":"Add monthly rent";
 box.innerHTML='<article class="gdr-studio-identity-card"><div class="gdr-studio-identity-image"><img src="'+escapeHtml(cover)+'" alt="Property cover preview"></div><div class="gdr-studio-identity-card-body"><span class="gdr-studio-preview-kicker">YOUR GHARDEKHO LISTING</span><span class="gdr-studio-identity-badge">'+escapeHtml(category)+'</span><h3>'+escapeHtml(name||"Your property name will appear here")+'</h3><p class="gdr-studio-identity-location">'+escapeHtml(locality||"Your property locality will appear here")+'</p><strong class="gdr-studio-preview-rent">'+escapeHtml(price)+'</strong><div class="gdr-studio-identity-meta"><span>'+escapeHtml(configuration)+'</span><span>'+escapeHtml(furnishing)+'</span></div></div></article>';
}
function normalizeStayBedCounts(totalValue,availableValue){
 const totalText=String(totalValue??"").trim();
 const availableText=String(availableValue??"").trim();
 if(!/^\d+$/.test(totalText))return {valid:false,field:"total"};
 const total=Number(totalText);
 if(total<1||total>1000)return {valid:false,field:"total"};
 if(!/^\d+$/.test(availableText))return {valid:false,field:"available"};
 const available=Number(availableText);
 if(available>1000)return {valid:false,field:"available"};
 return {valid:true,total:Math.max(total,available),available,adjusted:available>total};
}
function validateStep(step,options){
 const strictLocation=!!(options&&options.strictLocation===true);
 if(step===0){
  if(!state.propertyType){message("Please choose a property category and type before continuing.","error");return false;}
  const nameInput=$("#gdrStudioPropertyName");
  state.propertyName=normalizePropertyName(nameInput?nameInput.value:state.propertyName);
  if(state.propertyName.length<3||state.propertyName.length>50){
   if(nameInput){nameInput.setAttribute("aria-invalid","true");nameInput.focus();}
   message("Enter a property name between 3 and 50 characters.","error");return false;
  }
  if(nameInput){nameInput.value=state.propertyName;nameInput.removeAttribute("aria-invalid");}
  if(["apartment","independent_house","villa"].includes(state.propertyType)&&!state.configuration){message("Please select the BHK configuration.","error");return false;}
  if(state.propertyType==="pg"||state.propertyType==="hostel"){
   const room=$("#gdrStudioRoomType"),gender=$("#gdrStudioGender"),total=$("#gdrStudioTotalBeds"),available=$("#gdrStudioAvailableBeds");
   state.roomType=room&&room.value||"";state.gender=gender&&gender.value||"";
   state.totalBeds=total&&total.value||"";state.availableBeds=available&&available.value||"";
   state.foodIncluded=$("#gdrStudioFoodIncluded")?.value||"";
   if(!state.roomType){
    if(room){room.setAttribute("aria-invalid","true");room.focus();}
    message("Choose a room type before continuing.","error");return false;
   }
   if(!state.gender){
    if(gender){gender.setAttribute("aria-invalid","true");gender.focus();}
    message("Choose who can stay before continuing.","error");return false;
   }
   const bedCounts=normalizeStayBedCounts(total&&total.value,available&&available.value);
   if(!bedCounts.valid){
    const invalidField=bedCounts.field==="total"?total:available;
    if(invalidField){invalidField.setAttribute("aria-invalid","true");invalidField.focus();}
    message(bedCounts.field==="total"?"Enter a whole-number total bed count from 1 to 1000.":"Enter a whole-number available bed count from 0 to 1000.","error");
    return false;
   }
   if(total){total.value=String(bedCounts.total);total.removeAttribute("aria-invalid");}
   if(available){available.value=String(bedCounts.available);available.removeAttribute("aria-invalid");}
   state.totalBeds=String(bedCounts.total);
   state.availableBeds=String(bedCounts.available);
   if(bedCounts.adjusted)renderPropertyIdentityPreview();
  }
 }
 if(step===1){
  state.rent=$("#gdrStudioRent")?.value||state.rent;
  state.deposit=$("#gdrStudioDeposit")?.value||state.deposit;
 state.furnishing=$("#gdrStudioFurnishing")?.value||state.furnishing;
  if(!Number.isFinite(Number(state.rent))||Number(state.rent)<1||Number(state.rent)>10000000){message("Enter a valid monthly rent.","error");return false;}
  if(state.deposit!==""&&(!Number.isFinite(Number(state.deposit))||Number(state.deposit)<0||Number(state.deposit)>10000000)){message("Enter a valid security deposit or leave it blank.","error");return false;}
 }
 if(step===2){
  state.address=$("#gdrStudioLocation")?.value.trim()||state.address;
  state.pincode=$("#gdrStudioPincode")?.value.trim()||state.pincode;
  if(!state.address){message("Please search for the property address or enter its locality and city.","error");return false;}
  const pinInput=$("#gdrStudioPincode");
  if(!/^\d{6}$/.test(state.pincode)){
   if(pinInput){pinInput.setAttribute("aria-invalid","true");pinInput.focus();}
   message("Enter the property's six-digit PIN code before continuing.","error");return false;
  }
  if(pinInput)pinInput.removeAttribute("aria-invalid");
  // Normal navigation accepts a typed address and six-digit PIN. At final
  // submission, a valid automatic pin from GPS, a selected address match or a
  // verified PIN lookup is sufficient. Manual map adjustment is optional.
  if(!strictLocation)return true;
  if(!validIndiaPoint(Number(state.lat),Number(state.lng))){message("Choose a matching address suggestion or use Current Location to place the property pin automatically before submitting. Manual map pinning is optional.","error");return false;}
  // Automatic map pin: coordinates have been matched and saved; do not block
  // publication on a separate tap/drag/confirm action.
  state.locationConfirmed=true;
  if(state.pinCenter&&validIndiaPoint(Number(state.pinCenter.lat),Number(state.pinCenter.lng))){
   const rad=n=>n*Math.PI/180,a=Number(state.pinCenter.lat),b=Number(state.pinCenter.lng),c=Number(state.lat),d=Number(state.lng);
   const h=Math.sin(rad(c-a)/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(rad(d-b)/2)**2;
   const distance=6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
   if(distance>25&&state.pinCenterSource!=="district-centre"){
    message("The selected property pin is "+distance.toFixed(1)+" km from the verified PIN-code locality. This is too far to publish against the current PIN. Correct the PIN or select the property's actual locality on the map.","error");
    return false;
   }
  }
 }
 return true;
}
function renderPreview(){
 const title=titleForListing();
 const rent=$("#gdrStudioRent")?.value||state.rent;
 const deposit=$("#gdrStudioDeposit")?.value||state.deposit;
 const address=$("#gdrStudioLocation")?.value||state.address;
 const photos=photoEntries().map(entry=>entry.kind==="file"?entry.value.previewUrl:entry.value.url);
 const cover=photos[state.coverIndex]||photos[0]||"/assets/gdr-property-placeholder.svg";
 const box=$("#gdrStudioPreview");if(!box)return;
 const config=state.propertyType==="other"?"Other":state.configuration;
 const details=[
  ["Property",typeLabels[state.propertyType]||"—"],
  ["Listing category",propertyCategoryLabel()],
  ["Configuration",config||"—"],
  ["Monthly rent",formatINR(rent)],
  ["Security deposit",deposit?formatINR(deposit):"Not specified"],
  ["Furnishing",state.furnishing||"Not specified"],
  ["Location",address||"—"],
  ["Availability","Pending verification after submission"]
 ];
  const nearbyHtml=state.selectedNearbyPlaces.length
   ?'<div class="gdr-studio-preview-nearby-list">'+state.selectedNearbyPlaces.slice(0,5).map(place=>'<div><span><b>'+escapeHtml(place.name||"Nearby place")+'</b><small>'+escapeHtml(place.category||"Public place")+'</small></span><strong>'+escapeHtml(distanceLabel(place.distance_m))+'</strong></div>').join("")+'</div>'
   :'<p>No nearby places have been confirmed by the owner.</p>';
  box.innerHTML=
   '<div class="gdr-studio-final-heading"><span>FINAL LISTING REVIEW</span><h3>Your Property Is Ready to Meet Its Next Resident.</h3><p>Review your property name, location, pricing and photographs before publishing. Accurate information helps renters make confident decisions.</p></div>'+
   '<div class="gdr-studio-preview-card"><img src="'+escapeHtml(cover)+'" alt="Property cover photo"><div class="gdr-studio-preview-copy"><span class="gdr-studio-preview-kicker">RENTER VIEW PREVIEW</span><h3>'+escapeHtml(title)+'</h3><strong class="gdr-studio-preview-rent">'+escapeHtml(formatINR(rent))+' <small>/ month</small></strong><div class="gdr-studio-preview-meta">'+details.map(d=>'<div><small>'+escapeHtml(d[0])+'</small><b>'+escapeHtml(d[1])+'</b></div>').join("")+'</div><p>'+escapeHtml(state.description||"No additional description.")+'</p></div></div>'+
   (photos.length>1?'<div class="gdr-studio-preview-strip">'+photos.map(p=>'<img src="'+escapeHtml(p)+'" alt="Property photo preview">').join("")+'</div>':"")+
   '<div class="gdr-studio-preview-nearby"><strong>Nearby places</strong>'+nearbyHtml+'</div>';
}
function finishStepPanelTransition(sequence,activeStep){
 if(sequence!==stepTransitionSequence)return;
 stepTransitionTimer=null;
 const root=studio();if(!root)return;
 const stage=$("#gdrStudioPanelStage",root);
 $$("[data-gdr-studio-panel]",root).forEach(panel=>{
  const active=Number(panel.dataset.gdrStudioPanel)===activeStep;
  panel.hidden=!active;
  if(active){panel.removeAttribute("inert");panel.setAttribute("aria-hidden","false");}
  else{panel.setAttribute("inert","");panel.setAttribute("aria-hidden","true");}
  panel.classList.remove("gdr-studio-panel-exit-left","gdr-studio-panel-exit-right","gdr-studio-panel-enter-from-right","gdr-studio-panel-enter-from-left","gdr-studio-swipe-preview");
  panel.style.removeProperty("transform");
  panel.style.removeProperty("transition");
  panel.style.removeProperty("opacity");
  panel.style.removeProperty("--gdr-step-swipe-start-x");
  panel.style.removeProperty("--gdr-step-swipe-end-x");
  panel.style.removeProperty("--gdr-step-enter-start-x");
  panel.style.removeProperty("--gdr-step-enter-start-opacity");
 });
 if(stage){stage.classList.remove("is-transitioning","is-swipe-dragging");stage.removeAttribute("data-transition-direction");}
}
function updateStep(transition){
 const root=studio();if(!root)return;
 
 const stage=$("#gdrStudioPanelStage",root);
 if(stepTransitionTimer!==null){clearTimeout(stepTransitionTimer);stepTransitionTimer=null;}
 const sequence=++stepTransitionSequence;
 if(stage){stage.classList.remove("is-transitioning","is-swipe-dragging");stage.removeAttribute("data-transition-direction");}
 const panels=$$("[data-gdr-studio-panel]",root);
 panels.forEach(panel=>{
  panel.classList.remove("gdr-studio-panel-exit-left","gdr-studio-panel-exit-right","gdr-studio-panel-enter-from-right","gdr-studio-panel-enter-from-left","gdr-studio-swipe-preview");
  panel.style.removeProperty("transform");panel.style.removeProperty("transition");panel.style.removeProperty("opacity");panel.style.removeProperty("--gdr-step-swipe-start-x");
 });
 const fromStep=transition&&Number.isInteger(Number(transition.fromStep))?Number(transition.fromStep):null;
 const fromPanel=fromStep===null?null:panels.find(panel=>Number(panel.dataset.gdrStudioPanel)===fromStep);
 const activePanel=panels.find(panel=>Number(panel.dataset.gdrStudioPanel)===state.step);
 let animate=!!(stage&&transition&&fromPanel&&activePanel&&fromPanel!==activePanel);
 try{if(window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches)animate=false;}catch(e){}
 if(animate){
  panels.forEach(panel=>{
   const index=Number(panel.dataset.gdrStudioPanel),shown=index===fromStep||index===state.step,active=index===state.step;
   panel.hidden=!shown;
   if(active){panel.removeAttribute("inert");panel.setAttribute("aria-hidden","false");}
   else{panel.setAttribute("inert","");panel.setAttribute("aria-hidden","true");}
  });
  const direction=transition.direction==="previous"?"previous":"next";
  const offset=Number(transition.swipeOffset)||0;
  if(offset){
   const width=Math.max(1,stage.getBoundingClientRect().width||stage.clientWidth||window.innerWidth||1);
   const travel=Math.min(width,Math.abs(offset));
   const signedTravel=offset<0?-travel:travel;
   const progress=Math.min(1,travel/width);
   fromPanel.style.setProperty("--gdr-step-swipe-start-x",signedTravel+"px");
   fromPanel.style.setProperty("--gdr-step-swipe-end-x",direction==="next"?"-100%":"100%");
   activePanel.style.setProperty("--gdr-step-enter-start-x",direction==="next"?"calc(100% - "+travel+"px)":"calc(-100% + "+travel+"px)");
   activePanel.style.setProperty("--gdr-step-enter-start-opacity",String(.78+progress*.22));
  }
  stage.dataset.transitionDirection=direction;stage.classList.add("is-transitioning");
  fromPanel.classList.add(direction==="next"?"gdr-studio-panel-exit-left":"gdr-studio-panel-exit-right");
  activePanel.classList.add(direction==="next"?"gdr-studio-panel-enter-from-right":"gdr-studio-panel-enter-from-left");
  stepTransitionTimer=window.setTimeout(()=>finishStepPanelTransition(sequence,state.step),360);
 }else{
  panels.forEach(panel=>{
   const active=Number(panel.dataset.gdrStudioPanel)===state.step;
   panel.hidden=!active;
   if(active){panel.removeAttribute("inert");panel.setAttribute("aria-hidden","false");}
   else{panel.setAttribute("inert","");panel.setAttribute("aria-hidden","true");}
  });
 }
 $$("[data-gdr-studio-step-indicator]",root).forEach(el=>{
  const n=Number(el.dataset.gdrStudioStepIndicator);
  el.classList.toggle("is-current",n===state.step);el.classList.toggle("is-complete",n<state.step);
  if(n===state.step)el.setAttribute("aria-current","step");else el.removeAttribute("aria-current");
 });
 const back=$("#gdrStudioBack"),formNext=$("#gdrStudioFormNext"),publish=$("#gdrStudioPublish"),navStep=$("#gdrStudioNavStep");
 if(back)back.hidden=state.step===0;
 if(formNext)formNext.hidden=state.step===4;
 if(publish)publish.hidden=state.step!==4;
 if(navStep)navStep.textContent=String(state.step+1);
 if(state.step===4)renderPreview();
 if(state.step===0)renderPropertyIdentityPreview();
 const title=$("#gdrStudioStepTitle");
 if(title)title.textContent=["Property identity","Pricing details","Property location","Property photographs","Final preview & publish"][state.step];
 const progress=$("#gdrStudioProgressFill");if(progress)progress.style.width=((state.step+1)/5*100)+"%";
}
function goToStep(n,source,swipeOffset,preserveMessage){
 const requested=Number(n);
 if(!Number.isFinite(requested))return false;
 const target=Math.min(4,Math.max(0,Math.trunc(requested)));
 if(target===state.step)return false;
 const fromStep=state.step;
 // Top progress tabs are direct navigation controls: open exactly the page
 // the owner selected. The normal Next button and swipe still validate the
 // current page; final Publish validates every required field separately.
 if(target>fromStep&&source!=="stepper"&&!validateStep(fromStep))return false;
 const direction=target>fromStep?"next":"previous";
 state.step=target;
 updateStep({fromStep,direction,source:source||"button",swipeOffset:source==="swipe"?Number(swipeOffset)||0:0});
 saveDraft();
 const main=$("#gdrStudioMain");if(main)main.scrollIntoView({behavior:"smooth",block:"start"});
 if(!preserveMessage)message("");
 return true;
}
function initStepSwipe(root){
 const stage=$("#gdrStudioPanelStage",root);
 if(!stage||stage.dataset.gdrSwipeBound==="1")return;
 stage.dataset.gdrSwipeBound="1";

 // Keep native controls, maps, uploads and nested horizontal scrollers in charge
 // of their own gestures. Horizontal swipes are intercepted only on plain panel space.
 const excluded=[
  "input","textarea","select","button:not(.gdr-studio-choice)","a",
  "[contenteditable='true']","[role='button']","[role='slider']","[role='spinbutton']",
  "#gdrStudioMapHost",".leaflet-container",".leaflet-control-container",
  "#gdrStudioPhotoPreview",".gdr-studio-photo-grid",
  ".gdr-studio-photo-strip",".gdr-studio-preview-strip",".gdr-property-detail-thumbs",
  "[data-gdr-studio-photo-upload]","[data-gdr-studio-photo-camera]",
  "[data-gdr-studio-no-swipe]","[data-native-horizontal-scroll]","video","iframe"
 ].join(",");
 const targetElement=target=>target&&target.nodeType===1?target:(target&&target.parentElement?target.parentElement:null);
 const panelFor=step=>$("[data-gdr-studio-panel='"+step+"']",stage);
 function clearSnapTimer(){
  if(swipeSnapTimer!==null){clearTimeout(swipeSnapTimer);swipeSnapTimer=null;}
 }
 function clearPanelStyle(panel){
  if(!panel)return;
  ["transform","transition","opacity","--gdr-step-swipe-start-x","--gdr-step-swipe-end-x","--gdr-step-enter-start-x","--gdr-step-enter-start-opacity"].forEach(property=>panel.style.removeProperty(property));
  panel.classList.remove("gdr-studio-swipe-preview");
 }
 function hidePreview(panel){
  if(!panel)return;
  clearPanelStyle(panel);
  panel.hidden=true;
  panel.setAttribute("inert","");
  panel.setAttribute("aria-hidden","true");
 }
 function canBegin(target){
  const element=targetElement(target);
  if(!element||root.hidden||stage.classList.contains("is-transitioning")||swipeSnapTimer!==null)return null;
  const panel=element.closest("[data-gdr-studio-panel]");
  if(!panel||panel.hidden||Number(panel.dataset.gdrStudioPanel)!==state.step)return null;
  if(element.closest(excluded))return null;
  return {panel,choice:element.closest(".gdr-studio-choice")};
 }
 function springBack(panel,preview,direction,width){
  stage.classList.remove("is-swipe-dragging");
  if(!panel)return;
  panel.style.transition="transform 190ms cubic-bezier(.2,.75,.25,1), opacity 190ms ease-out";
  panel.style.transform="translate3d(0,0,0)";
  panel.style.opacity="1";
  if(preview){
   preview.hidden=false;
   preview.style.transition="transform 190ms cubic-bezier(.2,.75,.25,1), opacity 190ms ease-out";
   preview.style.transform="translate3d("+(direction==="next"?width:-width)+"px,0,0)";
   preview.style.opacity=".72";
  }
  clearSnapTimer();
  swipeSnapTimer=window.setTimeout(()=>{
   clearPanelStyle(panel);
   hidePreview(preview);
   swipeSnapTimer=null;
  },220);
 }
 function begin(target,x,y,kind,pointerId){
  if(swipeGesture)return;
  const eligible=canBegin(target);if(!eligible)return;
  clearSnapTimer();
  clearPanelStyle(eligible.panel);
  swipeGesture={
   startX:x,startY:y,lastX:x,lastY:y,deltaX:0,deltaY:0,axis:null,
   kind,pointerId,choice:eligible.choice,panel:eligible.panel,
   previewPanel:null,previewDirection:null,width:Math.max(1,stage.getBoundingClientRect().width||stage.clientWidth||window.innerWidth||1),
   captured:false
  };
 }
 function move(x,y,event){
  const gesture=swipeGesture;if(!gesture)return;
  gesture.lastX=x;gesture.lastY=y;
  gesture.deltaX=x-gesture.startX;gesture.deltaY=y-gesture.startY;
  const dx=gesture.deltaX,dy=gesture.deltaY;
  if(!gesture.axis){
   if(Math.max(Math.abs(dx),Math.abs(dy))<12)return;
   if(Math.abs(dx)>Math.abs(dy)*1.15)gesture.axis="horizontal";
   else if(Math.abs(dy)>Math.abs(dx)*1.15){gesture.axis="vertical";return;}
   else return;
  }
  if(gesture.axis!=="horizontal")return;
  if(event&&event.cancelable&&typeof event.preventDefault==="function")event.preventDefault();
  if(!stage.classList.contains("is-swipe-dragging"))stage.classList.add("is-swipe-dragging");

  const width=Math.max(1,stage.getBoundingClientRect().width||gesture.width||window.innerWidth||1);
  const direction=dx<0?"next":"previous";
  const targetStep=state.step+(direction==="next"?1:-1);
  const canNavigate=targetStep>=0&&targetStep<=4;
  const travel=Math.max(-width,Math.min(width,dx));
  const progress=Math.min(1,Math.abs(travel)/width);
  const activeOffset=canNavigate?travel:travel*.22;

  // Move the active panel with the finger, and reveal the adjacent panel just
  // outside the viewport so both pages travel together instead of snapping in later.
  gesture.panel.style.transition="none";
  gesture.panel.style.transform="translate3d("+activeOffset+"px,0,0)";
  gesture.panel.style.opacity=String(1-progress*.08);

  if(canNavigate){
   const candidate=panelFor(targetStep);
   if(candidate){
    if(gesture.previewPanel&&gesture.previewPanel!==candidate)hidePreview(gesture.previewPanel);
    gesture.previewPanel=candidate;
    gesture.previewDirection=direction;
    candidate.hidden=false;
    candidate.setAttribute("inert","");
    candidate.setAttribute("aria-hidden","true");
    candidate.classList.add("gdr-studio-swipe-preview");
    candidate.style.transition="none";
    const incomingOffset=(direction==="next"?width:-width)+travel;
    candidate.style.transform="translate3d("+incomingOffset+"px,0,0)";
    candidate.style.opacity=String(.78+progress*.22);
   }
  }else if(gesture.previewPanel){
   hidePreview(gesture.previewPanel);
   gesture.previewPanel=null;
   gesture.previewDirection=null;
  }
 }
 function armChoiceClickGuard(choice){
  if(!choice)return;
  swipeChoiceClickGuard=choice;
  if(swipeChoiceClickTimer!==null)clearTimeout(swipeChoiceClickTimer);
  swipeChoiceClickTimer=window.setTimeout(()=>{
   swipeChoiceClickGuard=null;swipeChoiceClickTimer=null;
  },500);
 }
 function finish(x,y,event){
  const gesture=swipeGesture;if(!gesture)return;
  if(Number.isFinite(x)&&Number.isFinite(y)){
   gesture.lastX=x;gesture.lastY=y;
   gesture.deltaX=x-gesture.startX;gesture.deltaY=y-gesture.startY;
  }
  swipeGesture=null;
  const horizontal=gesture.axis==="horizontal"&&Math.abs(gesture.deltaX)>=STUDIO_SWIPE_THRESHOLD;
  if(horizontal&&event&&event.cancelable&&typeof event.preventDefault==="function")event.preventDefault();
  if(horizontal){
   armChoiceClickGuard(gesture.choice);
   stage.classList.remove("is-swipe-dragging");
   const moved=goToStep(state.step+(gesture.deltaX<0?1:-1),"swipe",gesture.deltaX);
   if(!moved)springBack(gesture.panel,gesture.previewPanel,gesture.previewDirection,gesture.width);
   return;
  }
  if(gesture.axis==="horizontal")springBack(gesture.panel,gesture.previewPanel,gesture.previewDirection,gesture.width);
  else if(gesture.previewPanel)hidePreview(gesture.previewPanel);
 }
 function cancel(){
  const gesture=swipeGesture;if(!gesture)return;
  swipeGesture=null;
  if(gesture.axis==="horizontal")springBack(gesture.panel,gesture.previewPanel,gesture.previewDirection,gesture.width);
  else if(gesture.previewPanel)hidePreview(gesture.previewPanel);
 }
 stage.addEventListener("touchstart",event=>{
  if(!event.touches||event.touches.length!==1){cancel();return;}
  const touch=event.touches[0];
  begin(event.target,touch.clientX,touch.clientY,"touch",touch.identifier);
 },{passive:true});
 stage.addEventListener("touchmove",event=>{
  if(!swipeGesture||swipeGesture.kind!=="touch")return;
  if(!event.touches||event.touches.length!==1){cancel();return;}
  const touch=event.touches[0];
  move(touch.clientX,touch.clientY,event);
 },{passive:false});
 stage.addEventListener("touchend",event=>{
  if(!swipeGesture||swipeGesture.kind!=="touch")return;
  const changed=Array.from(event.changedTouches||[]);
  const touch=changed.find(item=>item.identifier===swipeGesture.pointerId)||changed[0];
  finish(touch?touch.clientX:swipeGesture.lastX,touch?touch.clientY:swipeGesture.lastY,event);
 },{passive:false});
 stage.addEventListener("touchcancel",()=>{if(swipeGesture&&swipeGesture.kind==="touch")cancel();},{passive:true});
 stage.addEventListener("pointerdown",event=>{
  if((event.pointerType!=="mouse"&&event.pointerType!=="pen")||event.button!==0)return;
  begin(event.target,event.clientX,event.clientY,"pointer",event.pointerId);
 });
 stage.addEventListener("pointermove",event=>{
  if(!swipeGesture||swipeGesture.kind!=="pointer"||event.pointerId!==swipeGesture.pointerId)return;
  move(event.clientX,event.clientY,event);
  if(swipeGesture&&swipeGesture.axis==="horizontal"&&!swipeGesture.captured){
   try{stage.setPointerCapture(event.pointerId);swipeGesture.captured=true;}catch(e){}
  }
 });
 stage.addEventListener("pointerup",event=>{
  if(!swipeGesture||swipeGesture.kind!=="pointer"||event.pointerId!==swipeGesture.pointerId)return;
  finish(event.clientX,event.clientY,event);
 });
 stage.addEventListener("pointercancel",event=>{
  if(swipeGesture&&swipeGesture.kind==="pointer"&&event.pointerId===swipeGesture.pointerId)cancel();
 });
 stage.addEventListener("lostpointercapture",event=>{
  if(swipeGesture&&swipeGesture.kind==="pointer"&&event.pointerId===swipeGesture.pointerId)cancel();
 });
 stage.addEventListener("click",event=>{
  if(!swipeChoiceClickGuard)return;
  const clicked=targetElement(event.target)?.closest(".gdr-studio-choice");
  if(clicked&&clicked===swipeChoiceClickGuard){
   event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
   swipeChoiceClickGuard=null;
   if(swipeChoiceClickTimer!==null){clearTimeout(swipeChoiceClickTimer);swipeChoiceClickTimer=null;}
  }
 },true);
 window.addEventListener("blur",cancel);
 document.addEventListener("visibilitychange",()=>{if(document.hidden)cancel();});
}
async function getOwner(){
 const c=client();if(!c)throw new Error("Account service is not ready. Refresh the page and sign in again.");
 const auth=await c.auth.getUser();
 if(auth.error||!auth.data||!auth.data.user)throw new Error("Please sign in to your Owner account.");
 const user=auth.data.user;
 const profile=await c.from("owners").select("id,name").eq("user_id",user.id).maybeSingle();
 if(profile.error||!profile.data)throw new Error("This account does not have an Owner profile. Please sign in using your Owner account.");
 return {user:user,owner:profile.data};
}
function showLauncherFeedback(text,tone){
 const hero=$("#gdrListPropertyHero");
 if(!hero)return;
 let feedback=$("#gdrListPropertyFeedback",hero);
 if(!text){if(feedback)feedback.remove();return;}
 if(!feedback){
  feedback=document.createElement("p");
  feedback.id="gdrListPropertyFeedback";
  feedback.className="gdr-list-hero-feedback";
  feedback.setAttribute("role","alert");
  const actions=$(".gdr-list-hero-actions",hero);
  if(actions)actions.insertAdjacentElement("afterend",feedback);
  else hero.appendChild(feedback);
 }
 feedback.dataset.tone=tone||"error";
 feedback.textContent=String(text);
}
async function open(){
 if(state.publishing||state.opening)return false;
 state.opening=true;
 showLauncherFeedback("Opening Property Studio…","info");
 try{
  await readyPromise;
  const dash=$("#ownerDashboard");
  // Judge actual on-screen visibility, not aria-hidden. Some legacy dashboard
  // flows leave aria-hidden=true after activating the Owner portal even though
  // the dashboard is visibly rendered. That stale accessibility flag must not
  // block the primary Start Listing action.
  const dashStyle=dash?window.getComputedStyle(dash):null;
  const dashRect=dash?dash.getBoundingClientRect():null;
  const dashboardVisible=!!dash&&!dash.hidden&&!!dashStyle&&dashStyle.display!=="none"&&dashStyle.visibility!=="hidden"&&!!dashRect&&dashRect.width>0&&dashRect.height>0;
  if(!dashboardVisible){
   throw new Error("Open the Owner Dashboard to start a property listing.");
  }
  const account=await getOwner();state.user=account.user;state.owner=account.owner;
  // Every new listing starts clean; owners enter their own details.
  resetNewListing(true);
  const recovered=restoreDraft();
  const root=studio();if(!root)throw new Error("Property Studio could not be loaded. Refresh and try again.");
  root.hidden=false;document.body.classList.add("gdr-property-studio-open");
  const dashSection=$("#dashboardSection");if(dashSection){dashSection.style.display="none";dashSection.setAttribute("aria-hidden","true");}
  updateStep();if(!recovered)dismissDraftRecovery();root.scrollTop=0;root.scrollTo({top:0,behavior:"instant"});window.scrollTo({top:0,behavior:"instant"});
  wrapMapCallback();
  showLauncherFeedback("");
  return true;
 }catch(e){
  const errorText=e&&e.message?e.message:"Could not open Property Studio. Please retry.";
  console.error("GharDekho Start Listing could not open Property Studio",e);
  message(errorText,"error");
  showLauncherFeedback(errorText,"error");
  const m=$("#backendMessage");if(m){m.textContent=errorText;m.className="backend-message error";}
  return false;
 }finally{
  state.opening=false;
 }
}
async function returnToOwnerDashboard(scrollToProperties){
restoreMapPanel();
 const root=studio(),success=$("#gdrStudioSuccessView");
 if(success)success.remove();
 const main=$("#gdrStudioMain");if(main){main.hidden=false;main.style.removeProperty("display");}
 const progress=$(".gdr-studio-progress-wrap",root);if(progress){progress.hidden=false;progress.style.removeProperty("display");}
 if(root)root.hidden=true;
 document.body.classList.remove("gdr-property-studio-open");
 const dashboard=$("#dashboardSection");
 if(dashboard){dashboard.style.display="block";dashboard.setAttribute("aria-hidden","false");}
 // Remove a stale #login hash without navigating or touching the Supabase session.
 if(String(window.location.hash||"").toLowerCase()==="#login"){
  try{window.history.replaceState(window.history.state,document.title,window.location.pathname+window.location.search);}catch(e){}
 }
 try{
  if(typeof window.renderActiveDashboard==="function")await window.renderActiveDashboard();
  else{const owner=$("#ownerDashboard");if(owner){owner.classList.add("active");owner.style.display="block";}}
 }catch(e){console.error("Owner dashboard refresh after listing failed",e);}
 state.published=false;state.publishing=false;resetNewListing();
 if(scrollToProperties)window.setTimeout(()=>$("#ownerPropertiesContainer")?.scrollIntoView({behavior:"smooth",block:"start"}),180);
 else window.scrollTo({top:0,behavior:"instant"});
}
function close(){
 if(state.publishing)return;
 if(state.published){returnToOwnerDashboard(false);return;}
restoreMapPanel();
 const root=studio();if(root)root.hidden=true;
 document.body.classList.remove("gdr-property-studio-open");
 const dash=$("#dashboardSection");if(dash){dash.style.display="block";dash.setAttribute("aria-hidden","false");}
 if(String(window.location.hash||"").toLowerCase()==="#login"){
  try{window.history.replaceState(window.history.state,document.title,window.location.pathname+window.location.search);}catch(e){}
 }
 window.scrollTo({top:0,behavior:"instant"});saveDraft();
}
function selectedType(type){
 state.propertyType=type;
 state.propertyCategory=type==="pg"?"pg":type==="hostel"?"hostel":"home";
 
 if(type==="other")state.configuration="Other";
 else if(type==="room")state.configuration="";
 else if(type==="pg"||type==="hostel")state.configuration="";
 else if(state.configuration==="Other")state.configuration="";
 updateTypeCards();updateConfigurationCards();updateConditionalFields();updateIdentityControls();saveDraft();renderPropertyIdentityPreview();
}
function setConfiguration(value){state.configuration=value;updateConfigurationCards();saveDraft();renderPropertyIdentityPreview();}
function setCover(i){state.coverIndex=i;renderPhotos();saveDraft();}
// Please review and correct every field before continuing; publishing remains a manual owner action.
function bindEvents(){
 const root=studio();if(!root||root.dataset.bound==="1")return;root.dataset.bound="1";
 
 initStepSwipe(root);
 // Disable browser-saved suggestions for all listing inputs.
 $$("input,select,textarea",root).forEach(el=>{
  el.setAttribute("autocomplete","off");
  el.setAttribute("autocorrect","off");
  el.setAttribute("autocapitalize","off");
  if(el.id&&!el.name)el.name="gdr_manual_"+el.id;
 });
 root.addEventListener("click",e=>{
  const photoCategory=e.target.closest("[data-gdr-photo-category]");if(photoCategory){state.photoCategory=photoCategory.dataset.gdrPhotoCategory;$$("[data-gdr-photo-category]",root).forEach(btn=>{const active=btn===photoCategory;btn.classList.toggle("is-selected",active);btn.setAttribute("aria-pressed",active?"true":"false");});return;}
  const category=e.target.closest("[data-gdr-property-category]");if(category){selectPropertyCategory(category.dataset.gdrPropertyCategory);return;}
  const type=e.target.closest("[data-gdr-property-type]");if(type){selectedType(type.dataset.gdrPropertyType);return;}
  const config=e.target.closest("[data-gdr-configuration]");if(config){setConfiguration(config.dataset.gdrConfiguration);return;}
 });
 // Bind the visible step tabs directly. This keeps navigation reliable on
 // touch devices and avoids depending on click-target bubbling from nested labels.
 root.querySelectorAll("[data-gdr-studio-goto]").forEach(button=>{
  if(button.dataset.gdrStepBound==="1")return;
  button.dataset.gdrStepBound="1";
  button.addEventListener("click",event=>{
   event.preventDefault();
   event.stopPropagation();
   goToStep(Number(button.getAttribute("data-gdr-studio-goto")),"stepper");
  });
 });
 $("#gdrStudioBack")?.addEventListener("click",()=>goToStep(state.step-1));
 $("#gdrStudioFormNext")?.addEventListener("click",()=>goToStep(state.step+1));
 $("#gdrStudioClose")?.addEventListener("click",close);
 $("#gdrStudioDraftResume")?.addEventListener("click",dismissDraftRecovery);
 $("#gdrStudioDraftStartFresh")?.addEventListener("click",async()=>{
  if(!window.confirm("Discard this saved property draft and start a blank listing?"))return;
  clearLegacyDraft();await removeUploadedFiles();resetNewListing();dismissDraftRecovery();
  message("A fresh blank listing is ready. Your published properties are unchanged.","success");
 });
 $("#gdrStudioPropertyName")?.addEventListener("input",e=>{
  state.propertyName=String(e.target.value||"").slice(0,50);
  const counter=$("#gdrStudioNameCount");if(counter)counter.textContent=normalizePropertyName(state.propertyName).length+" / 50";
  e.target.removeAttribute("aria-invalid");saveDraft();renderPropertyIdentityPreview();
 });
 $("#gdrStudioLocation")?.addEventListener("input",e=>{
  state.address=e.target.value;state.pincode="";clearStudioCoordinateSelection();const pin=$("#gdrStudioPincode");if(pin)pin.value="";state.nearbyPlaces=[];renderNearby();saveDraft();
  if(searchTimer)clearTimeout(searchTimer);
  renderPropertyIdentityPreview();
  const q=e.target.value.trim();if(q.length<3){$("#gdrStudioLocationSuggestions").hidden=true;updateLocationStatus();return;}
  searchTimer=setTimeout(()=>searchAddress(q),350);
 });
 $("#gdrStudioPincode")?.addEventListener("input",e=>{
  const nextPin=e.target.value.replace(/\D/g,"").slice(0,6);e.target.value=nextPin;
  if(nextPin!==state.pincode)invalidateStudioLocationForPinChange(nextPin);else state.pincode=nextPin;
  
  if(pinResolveTimer){clearTimeout(pinResolveTimer);pinResolveTimer=null;}
  if(nextPin.length===6)pinResolveTimer=setTimeout(()=>resolveStudioPincode(nextPin),450);
  saveDraft();
 });
 $("#gdrStudioPincode")?.addEventListener("change",e=>{const pin=String(e.target.value||"").replace(/\D/g,"").slice(0,6);if(pin.length===6)resolveStudioPincode(pin);});
 $("#gdrStudioPincode")?.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();const pin=String(e.target.value||"").replace(/\D/g,"").slice(0,6);if(pin.length===6)resolveStudioPincode(pin);}});

 ["gdrStudioRent","gdrStudioDeposit","gdrStudioFurnishing","gdrStudioDescription","gdrStudioRoomType","gdrStudioGender","gdrStudioTotalBeds","gdrStudioAvailableBeds","gdrStudioFoodIncluded"].forEach(id=>{
  const el=document.getElementById(id);if(!el)return;
  el.addEventListener("input",()=>{const key={gdrStudioRent:"rent",gdrStudioDeposit:"deposit",gdrStudioFurnishing:"furnishing",gdrStudioDescription:"description",gdrStudioRoomType:"roomType",gdrStudioGender:"gender",gdrStudioTotalBeds:"totalBeds",gdrStudioAvailableBeds:"availableBeds",gdrStudioFoodIncluded:"foodIncluded"}[id];state[key]=el.value;saveDraft();renderPropertyIdentityPreview();});
  el.addEventListener("change",()=>{const key={gdrStudioRent:"rent",gdrStudioDeposit:"deposit",gdrStudioFurnishing:"furnishing",gdrStudioDescription:"description",gdrStudioRoomType:"roomType",gdrStudioGender:"gender",gdrStudioTotalBeds:"totalBeds",gdrStudioAvailableBeds:"availableBeds",gdrStudioFoodIncluded:"foodIncluded"}[id];state[key]=el.value;saveDraft();renderPropertyIdentityPreview();});
 });
 $("#gdrStudioUseGps")?.addEventListener("click",useGps);
 $("#gdrStudioOpenMap")?.addEventListener("click",openMap);
 $("#gdrStudioPhotoFiles")?.addEventListener("change",e=>{acceptFiles(e.target.files);e.target.value="";});
 $("#gdrStudioCameraFiles")?.addEventListener("change",e=>{acceptFiles(e.target.files);e.target.value="";});
 root.querySelectorAll("[data-gdr-studio-photo-upload]").forEach(button=>button.addEventListener("click",()=>{
  state.photoCategory=button.dataset.gdrStudioPhotoUpload==="interior"?"interior":"exterior";
  $("#gdrStudioPhotoFiles")?.click();
 }));
 root.querySelectorAll("[data-gdr-studio-photo-camera]").forEach(button=>button.addEventListener("click",()=>{
  state.photoCategory=button.dataset.gdrStudioPhotoCamera==="interior"?"interior":"exterior";
  $("#gdrStudioCameraFiles")?.click();
 }));
 $("#gdrStudioChoosePhotos")?.addEventListener("click",()=>$("#gdrStudioPhotoFiles")?.click());
 $("#gdrStudioTakePhotos")?.addEventListener("click",()=>$("#gdrStudioCameraFiles")?.click());
 $("#gdrStudioPublish")?.addEventListener("click",publish);
 document.addEventListener("click",e=>{
  const target=e.target&&e.target.closest?e.target:null;
  if(target&&target.closest("#gdrCloseOwnerMapPickerBtn"))setTimeout(restoreMapPanel,120);
  if(target&&target.closest("#gdrConfirmOwnerMapLocation"))setTimeout(restoreMapPanel,180);
 },true);
 document.addEventListener("click",e=>{
  const cover=e.target.closest("[data-gdr-studio-cover]");
  if(cover){setCover(Number(cover.dataset.gdrStudioCover));}
  const remove=e.target.closest("[data-gdr-studio-remove-photo]");
  if(remove){
   const index=Number(remove.dataset.gdrStudioRemovePhoto);
   if(state.files[index]){URL.revokeObjectURL(state.files[index].previewUrl);state.files.splice(index,1);}
   state.coverIndex=Math.max(0,Math.min(state.coverIndex,state.files.length-1));renderPhotos();saveDraft();
  }
 });
 const formInputs=$$("#gdrPropertyStudio input,#gdrPropertyStudio select,#gdrPropertyStudio textarea");
 formInputs.forEach(el=>el.addEventListener("change",saveDraft));
}
async function publish(){
 if(state.publishing)return;
 for(let i=0;i<4;i++){
  if(!validateStep(i,{strictLocation:true})){
   const failureMessage=$("#gdrStudioMessage")?.textContent||"Please complete the required listing details.";
   if(i!==state.step)goToStep(i,"validation",0,true);
   message(failureMessage,"error");
   const focusTarget=i===2
    ?(!/^\d{6}$/.test(String($("#gdrStudioPincode")?.value||""))?$("#gdrStudioPincode"):$("#gdrStudioLocation"))
    :null;
   if(focusTarget)focusTarget.focus({preventScroll:true});
   return;
  }
 }
 state.address=$("#gdrStudioLocation")?.value.trim()||state.address;
 state.rent=$("#gdrStudioRent")?.value||state.rent;
 state.deposit=$("#gdrStudioDeposit")?.value||state.deposit;
 state.description=$("#gdrStudioDescription")?.value||state.description;
 state.pincode=$("#gdrStudioPincode")?.value||state.pincode;
 try{
  const account=await getOwner();state.user=account.user;state.owner=account.owner;
  state.publishing=true;
  const btn=$("#gdrStudioPublish");if(btn){btn.disabled=true;btn.textContent="Publishing securely…";}
  message("Uploading your genuine property photos…","info");
  const uploaded=await uploadPhotos();
  const photoUrls=uploaded.map(p=>p.url);
  const coverUrl=photoUrls[0]||null;
  const propertyType=state.propertyType;
  const listingType=propertyType==="pg"?"pg":propertyType==="hostel"?"hostel":"home";
  const config=propertyType==="other"?"Other":(propertyType==="room"?null:state.configuration);
  const bhk=propertyType==="room"?null:(listingType==="home"?(config==="1 RK"||config==="1 BHK"?1:config==="2 BHK"?2:config==="3 BHK"?3:config==="4 BHK"?4:config==="5+ BHK"?5:1):null);
  const title=titleForListing();
  const params={
   p_submission_id:state.submissionId||uuid(),
   p_property_type:propertyType,
   p_configuration:config||null,
   p_security_deposit:state.deposit===""?null:Number(state.deposit),
   p_pincode:state.pincode,
   p_photo_urls:photoUrls,
   p_nearby_places:state.selectedNearbyPlaces,
   p_listing_type:listingType,
   p_room_type:listingType==="home"?null:state.roomType,
   p_gender_preference:listingType==="home"?null:state.gender,
   p_food_included:listingType==="home"?null:(state.foodIncluded==="yes"?true:state.foodIncluded==="no"?false:null),
   p_total_beds:listingType==="home"?null:Number(state.totalBeds),
   p_available_beds:listingType==="home"?null:Number(state.availableBeds),
   p_name:normalizePropertyName(state.propertyName),
   p_title:normalizePropertyName(state.propertyName),
   p_location:state.address,
   p_area:state.address.split(",")[0].trim(),
   p_address:state.address,
   p_latitude:state.lat,
   p_longitude:state.lng,
   p_bhk:bhk,
   p_rent:Number(state.rent),
   p_furnishing:state.furnishing||null,
   p_description:state.description||null,
   p_image_url:coverUrl
  };
  const c=client();
  const {data,error}=await c.rpc("owner_publish_property_studio",params);
  if(error||!data)throw error||new Error("The property could not be saved. Please try again.");
  try{localStorage.removeItem(draftKey());}catch(e){}
  state.publishing=false;
  showSuccess(data);
 }catch(e){
  console.error("GharDekho Property Studio publish failed",e);
  message(e.message||"Your property could not be published. Your draft is saved; please try again.","error");
 }finally{
  state.publishing=false;
  const btn=$("#gdrStudioPublish");if(btn){btn.disabled=false;btn.textContent="Submit Your Property";}
 }
}
function showSuccess(property){
 const root=studio();if(!root)return;
 state.published=true;
 const main=$("#gdrStudioMain"),progress=$(".gdr-studio-progress-wrap",root);
 if(main){main.hidden=true;main.style.display="none";}
 if(progress){progress.hidden=true;progress.style.display="none";}
 let view=$("#gdrStudioSuccessView");
 if(!view){view=document.createElement("section");view.id="gdrStudioSuccessView";view.className="gdr-studio-success";root.appendChild(view);}
 view.hidden=false;
 const verification=String(property&&property.verification_status||"pending").toLowerCase();
 const verificationText=verification==="verified"
  ?"Your listing is verified and ready for renters."
  :verification==="rejected"
   ?"Your listing needs changes before it can be verified. Please review the status in My Properties."
   :"Your listing has been saved. GDR verification is pending; you can track its status in My Properties.";
 const title=String(property&&(property.title||property.name)||"Your rental property");
 const location=String(property&&(property.address||property.location)||"Location not provided");
 const rent=Number(property&&property.rent);
 const rentLabel=Number.isFinite(rent)&&rent>0?"₹"+rent.toLocaleString("en-IN")+"/month":"Rent saved";
 const cover=String(property&&(property.image_url||(Array.isArray(property.photo_urls)?property.photo_urls[0]:""))||"");
 const coverHtml=cover?'<img class="gdr-studio-success-cover" src="'+escapeHtml(cover)+'" alt="'+escapeHtml(title)+'" loading="lazy">':'<div class="gdr-studio-success-cover-placeholder" aria-hidden="true">⌂</div>';
 view.innerHTML=
  '<div class="gdr-studio-success-mark">✓</div>'+
  '<span>GHARDEKHO PROPERTY STUDIO</span>'+
  '<h1>Your Property Has Been Listed Successfully!</h1>'+
  '<p>'+escapeHtml(verificationText)+'</p>'+
  '<div class="gdr-studio-success-property">'+coverHtml+
   '<div class="gdr-studio-success-property-copy"><strong>'+escapeHtml(title)+'</strong>'+
   '<span>'+escapeHtml(location)+'</span><b>'+escapeHtml(rentLabel)+'</b></div></div>'+
  '<div class="gdr-studio-success-id">Verification status <b>'+escapeHtml(verification.replace(/_/g," "))+'</b><br>Property reference <b>'+escapeHtml(property&&property.id||"Saved")+'</b></div>'+
  '<button type="button" id="gdrStudioViewInventory">Open My Properties</button>'+
  '<button type="button" id="gdrStudioAddAnotherProperty" class="gdr-studio-success-add-another">＋ Register Another Property</button>'+
  '<button type="button" class="gdr-studio-success-secondary" id="gdrStudioSuccessClose">Back to Dashboard</button>';
 $("#gdrStudioAddAnotherProperty")?.addEventListener("click",async()=>{
  const button=$("#gdrStudioAddAnotherProperty");
  if(button){button.disabled=true;button.textContent="Opening a new listing…";}
  try{
   await returnToOwnerDashboard(false);
   await open();
  }finally{
   if(button&&button.isConnected){button.disabled=false;button.textContent="＋ Register Another Property";}
  }
 });
 $("#gdrStudioViewInventory")?.addEventListener("click",()=>returnToOwnerDashboard(true));
 $("#gdrStudioSuccessClose")?.addEventListener("click",()=>returnToOwnerDashboard(false));
}
async function init(){
 const mount=$("#gdrPropertyStudioMount");
 if(mount&&!studio()){
  const response=await fetch("/assets/gdr-property-studio.txt?v="+VERSION,{cache:"no-cache"});
  if(!response.ok)throw new Error("Property Studio layout could not be loaded.");
  mount.innerHTML=await response.text();
 }
 bindEvents();wrapMapCallback();
 const studioRoot=studio();
 if(studioRoot)studioRoot.hidden=true;
}
let readyPromise=Promise.resolve();
window.GDRPropertyStudio={open:()=>open(),close:close};
function bindPropertyStudioLauncher(){
 if(window.__gdrListPropertyLauncherBound===VERSION)return;
 const selector="#gdrListPropertyStart,#ownerAddPropertyBtn";
 // Window capture runs before document-level dashboard guards. This prevents
 // other owner-dashboard click handlers from swallowing the primary launcher.
 window.addEventListener("click",function(event){
  const rawTarget=event.target;
  const target=rawTarget&&rawTarget.nodeType===1?rawTarget:(rawTarget&&rawTarget.parentElement?rawTarget.parentElement:null);
  const trigger=target&&typeof target.closest==="function"?target.closest(selector):null;
  if(!trigger)return;
  event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
  if(state.publishing||state.opening)return;
  if(!window.GDRPropertyStudio||typeof window.GDRPropertyStudio.open!=="function"){
   showLauncherFeedback("Property Studio is still loading. Refresh the page and try again.","error");
   return;
  }
  const originalLabel=trigger.textContent;
  trigger.disabled=true;trigger.setAttribute("aria-busy","true");
  if(trigger.id==="gdrListPropertyStart")trigger.textContent="Opening…";
  Promise.resolve()
   .then(()=>window.GDRPropertyStudio.open())
   .catch(error=>{
    console.error("GharDekho listing launcher failed",error);
    showLauncherFeedback(error&&error.message?error.message:"Could not open Property Studio. Please retry.","error");
   })
   .finally(()=>{
    trigger.disabled=false;trigger.removeAttribute("aria-busy");
    if(trigger.isConnected&&trigger.id==="gdrListPropertyStart")trigger.textContent=originalLabel;
   });
 },true);
 window.__gdrListPropertyLauncherBound=VERSION;
}
bindPropertyStudioLauncher();

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>{readyPromise=init();},{once:true});else readyPromise=init();
})();