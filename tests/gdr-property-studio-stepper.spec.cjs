const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "assets/gdr-property-studio.js"), "utf8");
const markup = fs.readFileSync(path.join(root, "assets/gdr-property-studio.txt"), "utf8");
const css = fs.readFileSync(path.join(root, "assets/gdr-property-studio.css"), "utf8");
const stepperMarkup = markup.match(/<div class="gdr-studio-stepper"[\\s\\S]*?<\\/div>/)?.[0];
const start = source.indexOf("function goToStep(");
const end = source.indexOf("\\nfunction initStepSwipe", start);
if (!stepperMarkup || start < 0 || end <= start) {
  throw new Error("Could not extract the real Property Studio stepper or navigation function.");
}
const goToStepFunction = source.slice(start, end);

test("Owner can open each Property Studio page from the top step buttons without skipping required steps", async ({ page }) => {
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.setContent(`
      <!doctype html><html><head><style>${css}</style></head><body>
      <section id="gdrPropertyStudio">
        <div class="gdr-studio-progress-wrap">${stepperMarkup}</div>
        <main id="gdrStudioMain">
          <h1 id="gdrStudioStepTitle">Property identity</h1>
          <div id="gdrStudioPanelStage">
            <section class="gdr-studio-panel" data-gdr-studio-panel="0">Identity form</section>
            <section class="gdr-studio-panel" data-gdr-studio-panel="1" hidden>Pricing form</section>
            <section class="gdr-studio-panel" data-gdr-studio-panel="2" hidden>Location form</section>
            <section class="gdr-studio-panel" data-gdr-studio-panel="3" hidden>Photos form</section>
            <section class="gdr-studio-panel" data-gdr-studio-panel="4" hidden>Preview form</section>
          </div>
          <p id="gdrStudioMessage" hidden aria-live="polite"></p>
        </main>
      </section></body></html>`);

    await page.addScriptTag({ content: `
      const root = document.querySelector("#gdrPropertyStudio");
      const $ = selector => root.querySelector(selector);
      const state = window.__gdrStepperTestState = { step: 0, validThrough: -1 };
      function studio(){ return root; }
      function message(text,tone){
        const el=$("#gdrStudioMessage");
        el.textContent=text||"";
        el.dataset.tone=tone||"info";
        el.hidden=!text;
      }
      function validateStep(step){
        if(step>=3)return true;
        if(step<=state.validThrough)return true;
        message(["Complete property identity first","Add monthly rent first","Enter the address and PIN first"][step]||"Complete this step","error");
        return false;
      }
      function updateStep(){
        root.querySelectorAll("[data-gdr-studio-panel]").forEach(panel=>{
          panel.hidden=Number(panel.dataset.gdrStudioPanel)!==state.step;
        });
        root.querySelectorAll("[data-gdr-studio-step-indicator]").forEach(button=>{
          const index=Number(button.dataset.gdrStudioStepIndicator);
          button.classList.toggle("is-current",index===state.step);
          button.classList.toggle("is-complete",index<state.step);
          if(index===state.step)button.setAttribute("aria-current","step");
          else button.removeAttribute("aria-current");
        });
        $("#gdrStudioStepTitle").textContent=["Property identity","Pricing details","Property location","Property photographs","Final preview & publish"][state.step];
      }
      function saveDraft(){}
      ${goToStepFunction}
      root.addEventListener("click",event=>{
        const step=event.target.closest("[data-gdr-studio-goto]");
        if(step)goToStep(Number(step.dataset.gdrStudioGoto));
      });
    `});

    const steps = page.locator("#gdrPropertyStudio [data-gdr-studio-goto]");
    await expect(steps).toHaveCount(5);
    await expect(steps.nth(0)).toBeVisible();
    await expect(steps.nth(4)).toBeVisible();

    await steps.nth(4).click();
    await expect(page.locator("#gdrStudioStepTitle")).toHaveText("Property identity");
    await expect(page.locator("#gdrStudioMessage")).toHaveText("Complete property identity first");

    await page.evaluate(() => { window.__gdrStepperTestState.validThrough = 0; });
    await steps.nth(4).click();
    await expect(page.locator("#gdrStudioStepTitle")).toHaveText("Pricing details");
    await expect(page.locator("#gdrStudioMessage")).toHaveText("Add monthly rent first");
    await expect(steps.nth(1)).toHaveAttribute("aria-current", "step");

    await page.evaluate(() => { window.__gdrStepperTestState.validThrough = 1; });
    await steps.nth(3).click();
    await expect(page.locator("#gdrStudioStepTitle")).toHaveText("Property location");
    await expect(page.locator("#gdrStudioMessage")).toHaveText("Enter the address and PIN first");
    await expect(steps.nth(2)).toHaveAttribute("aria-current", "step");

    await page.evaluate(() => { window.__gdrStepperTestState.validThrough = 2; });
    await steps.nth(3).click();
    await expect(page.locator("#gdrStudioStepTitle")).toHaveText("Property photographs");
    await expect(page.locator('[data-gdr-studio-panel="3"]')).toBeVisible();

    await steps.nth(4).click();
    await expect(page.locator("#gdrStudioStepTitle")).toHaveText("Final preview & publish");
    await expect(page.locator('[data-gdr-studio-panel="4"]')).toBeVisible();

    await steps.nth(0).click();
    await expect(page.locator("#gdrStudioStepTitle")).toHaveText("Property identity");
    await expect(steps.nth(0)).toHaveAttribute("aria-current", "step");
  }
});
