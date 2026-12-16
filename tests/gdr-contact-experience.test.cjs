const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const contact=fs.readFileSync("contact.html","utf8");
const home=fs.readFileSync("index.html","utf8");
const hunter=fs.readFileSync("gdr-hunter.html","utf8");
const core=fs.readFileSync("assets/gdr-main-core.js","utf8");
const privacy=fs.readFileSync("privacy.html","utf8");
const terms=fs.readFileSync("terms.html","utf8");
const css=fs.readFileSync("assets/gdr-contact-experience.css","utf8");
const email="mailto:ghardekhorenters@gmail.com?subject=GharDekho%20Renters%20%E2%80%93%20Support%20Request&amp;body=Hello%20GharDekho%20Renters%2C%0A%0AI%20need%20assistance%20regarding%3A%0A%0AMy%20registered%20email%3A%0A%0AProperty%20%2F%20Account%20details%3A%0A%0AThank%20you.";
const whatsapp="https://wa.me/917389598902?text=Hello%20GharDekho%20Renters!%20I%20need%20some%20assistance.";

test("email actions include the exact support recipient, subject and prefilled fields",()=>{
  for(const page of [contact,home,privacy,terms]) assert.ok(page.includes(email));
  assert.ok(contact.includes("My%20registered%20email"));
  assert.ok(contact.includes("Property%20%2F%20Account%20details"));
});
test("email card precedes WhatsApp card and WhatsApp uses the exact requested URL",()=>{
  assert.ok(contact.indexOf("gdr-help-card--email")<contact.indexOf("gdr-help-card--whatsapp"));
  assert.ok(home.indexOf("gdr-help-card--email")<home.indexOf("gdr-help-card--whatsapp"));
  assert.ok(contact.includes(whatsapp));
  assert.ok(home.includes(whatsapp));
  assert.ok(contact.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(home.includes('target="_blank" rel="noopener noreferrer"'));
  assert.ok(hunter.includes("wa.me/917389598902"));
});
test("GDR team WhatsApp links use the supplied official number",()=>{
  assert.ok(hunter.includes('const WA="917389598902"'));
  assert.ok(core.includes('const gharDekhoWhatsAppNumber = "917389598902"'));
  assert.ok(!/917389898902|917389595902|7389898902|73898 98902/.test(contact+home+hunter+core));
});
test("shared contact styling supports mobile breakpoints and accessibility",()=>{
  for(const rule of ["@media(max-width:760px)","@media(max-width:430px)","@media(max-width:360px)",":focus-visible","prefers-reduced-motion:reduce"]) assert.ok(css.includes(rule));
});
test("renter Support still routes to the Contact page",()=>{
  const renter=fs.readFileSync("assets/gdr-renter-experience.js","utf8");
  assert.ok(renter.includes('b.onclick=()=>location.href="/contact.html"'));
});
test("homepage and contact page load the same contact stylesheet",()=>{
  const link='/assets/gdr-contact-experience.css?v=20261217-premium-contact1';
  assert.ok(home.includes(link));
  assert.ok(contact.includes(link));
});
