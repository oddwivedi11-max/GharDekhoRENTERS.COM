const { test, expect } = require("@playwright/test");

async function openAuth(page, role) {
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForFunction(() => typeof window.openLoginAs === "function");
  await page.evaluate(async selected => {
    await window.openLoginAs(selected);
  }, role || "renter");
  await expect(page.locator("#gdAuthFormShell")).toBeVisible();
}

test.describe("GharDekho Owner/Renter authentication", () => {
  test("Renter password login hides phone; Owner sign-in exposes the phone field for Google", async ({ page }) => {
    for (const role of ["renter", "owner"]) {
      await openAuth(page, role);
      await expect(page.locator("#loginSubmitBtn")).toBeVisible();
      await expect(page.locator("#signupBtn")).toBeHidden();
      await expect(page.locator("#userEmail")).toBeVisible();
      await expect(page.locator("#userPassword")).toBeVisible();
      if (role === "owner") {
        await expect(page.locator("#gdLoginPhoneField")).toBeVisible();
      } else {
        await expect(page.locator("#gdLoginPhoneField")).toBeHidden();
      }
      expect(await page.locator("#userPhone").evaluate(input => input.required)).toBe(false);
    }
  });

  test("selecting Owner on Sign Up keeps the Create Account form open", async ({ page }) => {
    await openAuth(page, "renter");
    await page.locator("#authSignUpTab").click();
    await expect(page.locator("#premiumAuthTitle")).toHaveText("Create your Renter account");
    await page.locator(".gd-v4-role-switch label").filter({ has: page.locator("#roleOwner") }).click();
    await expect(page.locator("#userName")).toBeVisible();
    await expect(page.locator("#signupTermsField")).toBeVisible();
    await expect(page.locator("#gdLoginPhoneField")).toBeVisible();
    expect(await page.locator("#userPhone").evaluate(input => input.required)).toBe(true);

    await expect(page.locator("#premiumAuthTitle")).toHaveText("Create your Owner account");
    await expect(page.locator("#signupBtn")).toBeVisible();
    await expect(page.locator("#loginSubmitBtn")).toBeHidden();
    await expect(page.locator("#userName")).toBeVisible();
    await expect(page.locator("#signupTermsField")).toBeVisible();
  });

  test("selecting Renter on Sign Up also keeps Create Account active", async ({ page }) => {
    await openAuth(page, "owner");
    await page.locator("#authSignUpTab").click();
    await expect(page.locator("#premiumAuthTitle")).toHaveText("Create your Owner account");
    await page.locator(".gd-v4-role-switch label").filter({ has: page.locator("#roleRenter") }).click();
    await expect(page.locator("#premiumAuthTitle")).toHaveText("Create your Renter account");
    await expect(page.locator("#signupBtn")).toBeVisible();
    await expect(page.locator("#loginSubmitBtn")).toBeHidden();
    await expect(page.locator("#gdLoginPhoneField")).toBeVisible();
  });

  test("switching Owner Sign Up back to Login keeps the Google phone field available", async ({ page }) => {
    await openAuth(page, "owner");
    await page.locator("#authSignUpTab").click();
    await page.locator("#authSignInTab").click();
    await expect(page.locator("#loginSubmitBtn")).toBeVisible();
    await expect(page.locator("#signupBtn")).toBeHidden();
    await expect(page.locator("#userName")).toBeHidden();
    await expect(page.locator("#signupTermsField")).toBeHidden();
    await expect(page.locator("#gdLoginPhoneField")).toBeVisible();
    expect(await page.locator("#userPhone").evaluate(input => input.required)).toBe(false);
  });

  test("Google Owner login refuses to redirect until a valid Indian mobile number is entered", async ({ page }) => {
    await openAuth(page, "owner");
    await page.locator("#googleLoginBtn").click();
    await expect(page.locator("#authMessage")).toContainText("valid 10-digit Indian mobile number");
    await expect(page).toHaveURL(/#login/);
  });
});
