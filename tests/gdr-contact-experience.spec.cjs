const {test,expect}=require("@playwright/test");
const EMAIL="mailto:ghardekhorenters@gmail.com?subject=GharDekho%20Renters%20%E2%80%93%20Support%20Request&body=Hello%20GharDekho%20Renters%2C%0A%0AI%20need%20assistance%20regarding%3A%0A%0AMy%20registered%20email%3A%0A%0AProperty%20%2F%20Account%20details%3A%0A%0AThank%20you.";
const WHATSAPP="https://wa.me/917389898902?text=Hello%20GharDekho%20Renters!%20I%20need%20some%20assistance.";

test.describe("GDR premium contact experience",()=>{
  test("contact page fits 360, 390, 430 and desktop widths with working contact links",async({page})=>{
    for(const width of [360,390,430,1280]){
      await page.setViewportSize({width,height:900});
      await page.goto("/contact.html");
      const email=page.locator(".gdr-help-page .gdr-help-card--email");
      const whatsapp=page.locator(".gdr-help-page .gdr-help-card--whatsapp");
      await expect(email).toBeVisible();
      await expect(whatsapp).toBeVisible();
      expect(await email.getAttribute("href")).toBe(EMAIL);
      expect(await whatsapp.getAttribute("href")).toBe(WHATSAPP);
      await expect(whatsapp).toContainText("+91 73898 98902");
      const layout=await page.evaluate(()=>{
        const box=e=>{const r=e.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top}};
        return{scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth,main:box(document.querySelector(".gdr-help-page")),email:box(document.querySelector(".gdr-help-page .gdr-help-card--email")),whatsapp:box(document.querySelector(".gdr-help-page .gdr-help-card--whatsapp"))};
      });
      expect(layout.scrollWidth).toBeLessThanOrEqual(width);
      expect(layout.main.left).toBeGreaterThanOrEqual(0);
      expect(layout.main.right).toBeLessThanOrEqual(width+1);
      expect(layout.whatsapp.right).toBeLessThanOrEqual(layout.main.right+1);
      if(width<=760) expect(layout.whatsapp.top).toBeGreaterThan(layout.email.top);
    }
  });
  test("homepage support panel and footer use the same destinations",async({page})=>{
    await page.setViewportSize({width:390,height:900});
    await page.goto("/");
    const section=page.locator("#gd-contact-section");
    await expect(section.locator(".gdr-help-card--email")).toHaveAttribute("href",EMAIL);
    await expect(section.locator(".gdr-help-card--whatsapp")).toHaveAttribute("href",WHATSAPP);
    await expect(page.locator("#gd-founder-footer .gdr-footer-whatsapp")).toHaveAttribute("href",WHATSAPP);
    const rect=await section.evaluate(el=>{const r=el.getBoundingClientRect();return{left:r.left,right:r.right,scroll:document.documentElement.scrollWidth,width:innerWidth}});
    expect(rect.left).toBeGreaterThanOrEqual(0);
    expect(rect.right).toBeLessThanOrEqual(rect.width+1);
    expect(rect.scroll).toBeLessThanOrEqual(rect.width);
  });
});
