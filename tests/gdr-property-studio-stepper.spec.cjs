const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "assets/gdr-property-studio.js"), "utf8");
const markup = fs.readFileSync(path.join(root, "assets/gdr-property-studio.txt"), "utf8");
const css = fs.readFileSync(path.join(root, "assets/gdr-property-studio.css"), "utf8");
const stepperStart = markup.indexOf('<div class="gdr-studio-stepper"');
const stepperEnd = markup.indexOf("</div>", stepperStart) + 6;
const stepperMarkup = stepperStart >= 0 && stepperEnd >= 6
  ? markup.slice(stepperStart, stepperEnd)
  : "";
const start = source.indexOf("function goToStep(");
const end = source.indexOf("\nfunction initStepSwipe", start);
if (!stepperMarkup || start < 0 || end <= start) {
  throw new Error("Could not extract the real Property Studio stepper or navigation function.");
}
const goToStepFunction = source.slice(start, end);

test("Property Studio top-tab navigation opens the selected page while Next remains validated", async ({ page }) => {
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.setContent(
      '<!doctype html><html><head><style>' + css + '</style></head><body>' +
      '<section id="gdrPropertyStudio"><div class="gdr-studio-progress-wrap">' + stepperMarkup + '</div>' +
      '<main id="gdrStudioMain"><h1 id="gdrStudioStepTitle">Property identity</h1><button id="gdrStudioNext" type="button">Next</button>' +
      '<div id="gdrStudioPanelStage">' +
      '<section class="gdr-studio-panel" data-gdr-studio-panel="0">Identity form</section>' +
      '<section class="gdr-studio-panel" data-gdr-studio-panel="1" hidden>Pricing form</section>' +
      '<section class="gdr-studio-panel" data-gdr-studio-panel="2" hidden>Location form</section>' +
      '<section class="gdr-studio-panel" data-gdr-studio-panel="3" hidden>Photos form</section>' +
      '<section class="gdr-studio-panel" data-gdr-studio-panel="4" hidden>Preview form</section>' +
      '</div><p id="gdrStudioMessage" hidden aria-live="polite"></p></main></section></body></html>'
    );

    await page.addScriptTag({
      content: [
        'const root = document.querySelector("#gdrPropertyStudio");',
        'const $ = selector => root.querySelector(selector);',
        'const state = window.__gdrStepperTestState = { step: 0, validThrough: -1 };',
        'function studio(){ return root; }',
        'function message(text,tone){ const el=$("#gdrStudioMessage"); el.textContent=text||""; el.dataset.tone=tone||"info"; el.hidden=!text; }',
        'function validateStep(step){ if(step>=3 || step<=state.validThrough)return true; message(["Complete property identity first","Add monthly rent first","Enter the address and PIN first"][step]||"Complete this step","error"); return false; }',
        'function updateStep(){',
        ' root.querySelectorAll("[data-gdr-studio-panel]").forEach(panel=>{panel.hidden=Number(panel.dataset.gdrStudioPanel)!==state.step;});',
        ' root.querySelectorAll("[data-gdr-studio-step-indicator]").forEach(button=>{const i=Number(button.dataset.gdrStudioStepIndicator);button.classList.toggle("is-current",i===state.step);button.classList.toggle("is-complete",i<state.step);if(i===state.step)button.setAttribute("aria-current","step");else button.removeAttribute("aria-current");});',
        ' $("#gdrStudioStepTitle").textContent=["Property identity","Pricing details","Property location","Property photographs","Final preview & publish"][state.step];',
        '}',
        'function saveDraft(){}',
        goToStepFunction,
        'window.__gdrNextStepTest = () => goToStep(state.step+1);',
        'window.__gdrNavigateStepTest = (target, source) => goToStep(target, source);'
      ].join("\n")
    });

    const steps = page.locator("#gdrPropertyStudio [data-gdr-studio-goto]");
    await expect(steps).toHaveCount(5);
    await expect(steps.nth(0)).toBeVisible();
    await expect(steps.nth(4)).toBeVisible();

    // Exercise all explicit top-tab transitions in one browser execution.
    const transitions = await page.evaluate(() => {
      const outcomes = [];
      for (const target of [1, 2, 3, 4, 0]) {
        const accepted = window.__gdrNavigateStepTest(target, "stepper");
        outcomes.push({
          accepted,
          step: window.__gdrStepperTestState.step,
          title: document.getElementById("gdrStudioStepTitle").textContent
        });
      }
      return outcomes;
    });
    expect(transitions).toEqual([
      { accepted: true, step: 1, title: "Pricing details" },
      { accepted: true, step: 2, title: "Property location" },
      { accepted: true, step: 3, title: "Property photographs" },
      { accepted: true, step: 4, title: "Final preview & publish" },
      { accepted: true, step: 0, title: "Property identity" },
    ]);
    await expect(steps.nth(0)).toHaveAttribute("aria-current", "step");

    // The regular Next action still validates the active form before moving.
    const nextResult = await page.evaluate(() => window.__gdrNextStepTest());
    expect(nextResult).toBe(false);
    await expect(page.locator("#gdrStudioStepTitle")).toHaveText("Property identity");
    await expect(page.locator("#gdrStudioMessage")).toHaveText("Complete property identity first");
  }
});
