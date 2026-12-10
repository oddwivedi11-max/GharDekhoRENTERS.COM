const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const root=path.join(__dirname,"..");
const read=file=>fs.readFileSync(path.join(root,file),"utf8");
const js=read("assets/gdr-property-studio.js");
const markup=read("assets/gdr-property-studio.txt");
const legacyMarkup=read("assets/gdr-property-studio.html");
const css=read("assets/gdr-property-studio.css");
const renterVoice=read("assets/gdr-map-voice.js");

test("owner Property Studio no longer contains the GDR speaking assistant or microphone UI",()=>{
 for(const source of [markup,legacyMarkup]){
  assert.doesNotMatch(source,/gdrStudioVoice|gdr-studio-voice|gdrStudioLive|gdr-studio-live-|gdrStudioNext|Start speaking|Fill details by speaking|voice assistant/i);
 }
});

test("owner Property Studio controller no longer loads microphone or speech synthesis code",()=>{
 assert.doesNotMatch(js,/SpeechRecognition|webkitSpeechRecognition|SpeechSynthesisUtterance|speechSynthesis|state\.voice|state\.recording|state\.recognition|renderLiveVoiceForm|processVoiceTurn|startVoice|stopVoice|gdrStudioVoice|gdrStudioNext|openByVoice|gdrListPropertySpeak/);
 assert.match(js,/owner_publish_property_studio/);
 assert.match(js,/function bindEvents\(\)/);
});

test("manual owner listing still has its five steps, location, photographs and final publish action",()=>{
 for(const id of ["gdrStudioPropertyName","gdrStudioRent","gdrStudioDeposit","gdrStudioLocation","gdrStudioPincode","gdrStudioUseGps","gdrStudioOpenMap","gdrStudioPhotoFiles","gdrStudioCameraFiles","gdrStudioPublish"]){
  assert.ok(markup.includes('id="'+id+'"'),id);
 }
 for(let step=0;step<=4;step++)assert.ok(markup.includes('data-gdr-studio-panel="'+step+'"'),"step "+step);
 assert.match(markup,/id="gdrStudioFormNext"[^>]*>Next/);
 assert.match(js,/\$\("#gdrStudioFormNext"\)\?\.addEventListener\("click",\(\)=>goToStep\(state\.step\+1\)\)/);
 assert.match(js,/owner_publish_property_studio/);
 assert.match(js,/function uploadPhotos\(/);
});

test("renter map voice search remains available and queries rental listings",()=>{
 assert.match(renterVoice,/SpeechRecognition|webkitSpeechRecognition/);
 assert.match(renterVoice,/searchAssistantListings/);
 assert.match(renterVoice,/gdrMapVoiceResults/);
});

test("Property Studio styles retain manual navigation and remove owner microphone-only styles",()=>{
 assert.match(css,/gdr-studio-form-navigation/);
 assert.match(css,/gdr-studio-footer/);
 assert.doesNotMatch(css,/gdr-studio-voice|gdrStudioVoice|gdr-studio-live-|gdrStudioLive|gdrStudioMicPulse|gdr-studio-mic-|gdrStudioNext/);
});
