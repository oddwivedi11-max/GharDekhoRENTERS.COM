const { test, expect } = require("@playwright/test");

async function openAuth(page, role) {
  await page.goto("/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForFunction(() => typeof window.openLoginAs === "function");
  await page.evaluate(async selected => {
    await window.openLoginAs(selected);
  }, role || "renter");
  await expect(page.locator("#gdAuthFormShell")).toBeVisible();
}

test.describe("GharDekho new-user and returning-user entry", () => {
  test("Find a Home opens the Renter Sign Up form directly", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForFunction(() => typeof window.openSignupAs === "function");
    await page.locator(".gdr-v2-cta-renter").click();

    await expect(page.locator("#gdAuthFormShell")).toBeVisible();
    await expect(page.locator("#premiumAuthTitle")).toHaveText("Create your Renter account");
    await expect(page.locator("#signupBtn")).toBeVisible();
    await expect(page.locator("#loginSubmitBtn")).toBeHidden();
    await expect(page.locator("#userName")).toBeVisible();
    await expect(page.locator("#gdLoginPhoneField")).toBeVisible();
    expect(await page.locator("#userPhone").evaluate(input => input.required)).toBe(true);
    expect(await page.locator("#roleRenter").isChecked()).toBe(true);
  });

  test("List Your Property opens the Owner Sign Up form directly", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForFunction(() => typeof window.openSignupAs === "function");
    await page.locator(".gdr-v2-cta-owner").click();

    await expect(page.locator("#gdAuthFormShell")).toBeVisible();
    await expect(page.locator("#premiumAuthTitle")).toHaveText("Create your Owner account");
    await expect(page.locator("#signupBtn")).toBeVisible();
    await expect(page.locator("#loginSubmitBtn")).toBeHidden();
    await expect(page.locator("#userName")).toBeVisible();
    await expect(page.locator("#gdLoginPhoneField")).toBeVisible();
    expect(await page.locator("#userPhone").evaluate(input => input.required)).toBe(true);
    expect(await page.locator("#roleOwner").isChecked()).toBe(true);
  });

  test("returning users can tap the header Login button and go straight to Sign In", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.locator("#loginBtn").click();

    await expect(page.locator("#gdAuthFormShell")).toBeVisible();
    await expect(page.locator("#premiumAuthTitle")).toHaveText("Welcome back, Renter");
    await expect(page.locator("#loginSubmitBtn")).toBeVisible();
    await expect(page.locator("#signupBtn")).toBeHidden();
    await expect(page.locator("#gdLoginPhoneField")).toBeHidden();
    expect(await page.locator("#userPhone").evaluate(input => input.required)).toBe(false);
  });

  test("new-user Sign Up screen keeps a direct Login tab for existing accounts", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.locator(".gdr-v2-cta-owner").click();
    await expect(page.locator("#premiumAuthTitle")).toHaveText("Create your Owner account");
    await page.locator("#authSignInTab").click();

    await expect(page.locator("#premiumAuthTitle")).toHaveText("Welcome back, Owner");
    await expect(page.locator("#loginSubmitBtn")).toBeVisible();
    await expect(page.locator("#signupBtn")).toBeHidden();
    await expect(page.locator("#gdLoginPhoneField")).toBeHidden();
    expect(await page.locator("#userPhone").evaluate(input => input.required)).toBe(false);
  });
});

test.describe("GharDekho Owner/Renter authentication", () => {
  test("Owner and Renter sign-in both hide the phone field; only Sign Up requires it", async ({ page }) => {
    for (const role of ["renter", "owner"]) {
      await openAuth(page, role);
      await expect(page.locator("#loginSubmitBtn")).toBeVisible();
      await expect(page.locator("#signupBtn")).toBeHidden();
      await expect(page.locator("#userEmail")).toBeVisible();
      await expect(page.locator("#userPassword")).toBeVisible();
      await expect(page.locator("#gdLoginPhoneField")).toBeHidden();
      expect(await page.locator("#userPhone").evaluate(input => input.required)).toBe(false);
    }
  });

  test("login password Show/Hide control reveals and re-masks the password", async ({ page }) => {
    await openAuth(page, "renter");
    const password = page.locator("#userPassword");
    const toggle = page.locator('.gd-password-toggle[data-password-target="userPassword"]');

    await expect(password).toHaveAttribute("type", "password");
    await expect(toggle).toBeVisible();
    await expect.poll(() => page.evaluate(() => typeof window.togglePasswordVisibility)).toBe("function");

    await toggle.click();
    await expect(password).toHaveAttribute("type", "text");
    await expect(toggle).toHaveText("Hide");
    await expect(toggle).toHaveAttribute("aria-pressed", "true");

    await toggle.click();
    await expect(password).toHaveAttribute("type", "password");
    await expect(toggle).toHaveText("Show");
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
  });

  test("signup confirm-password Show/Hide control also works", async ({ page }) => {
    await openAuth(page, "owner");
    await page.locator("#authSignUpTab").click();
    const confirm = page.locator("#userPasswordConfirm");
    const toggle = page.locator("#gdSignupPasswordConfirmToggle");

    await expect(confirm).toHaveAttribute("type", "password");
    await toggle.click();
    await expect(confirm).toHaveAttribute("type", "text");
    await expect(toggle).toHaveText("Hide");
    await toggle.click();
    await expect(confirm).toHaveAttribute("type", "password");
    await expect(toggle).toHaveText("Show");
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

  test("switching Owner Sign Up back to Login hides the phone field again", async ({ page }) => {
    await openAuth(page, "owner");
    await page.locator("#authSignUpTab").click();
    await page.locator("#authSignInTab").click();
    await expect(page.locator("#loginSubmitBtn")).toBeVisible();
    await expect(page.locator("#signupBtn")).toBeHidden();
    await expect(page.locator("#userName")).toBeHidden();
    await expect(page.locator("#signupTermsField")).toBeHidden();
    await expect(page.locator("#gdLoginPhoneField")).toBeHidden();
    expect(await page.locator("#userPhone").evaluate(input => input.required)).toBe(false);
  });

  test("Google Owner login gates first-time accounts for phone and password setup after OAuth", async ({ page }) => {
    let requestedOAuthUrl = "";
    await page.route("**/auth/v1/authorize**", async route => {
      requestedOAuthUrl = route.request().url();
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ url: "https://example.com/mock-google-auth" })
      });
    });
    await page.route("https://example.com/mock-google-auth", async route => {
      await route.fulfill({ status: 200, contentType: "text/html", body: "<main>Mock Google sign-in</main>" });
    });

    await openAuth(page, "owner");
    await expect(page.locator("#gdLoginPhoneField")).toBeHidden();
    await expect(page.locator("#userPassword")).toBeVisible();
    expect(await page.locator("#userPhone").evaluate(input => input.required)).toBe(false);

    await page.locator("#googleLoginBtn").click();
    await expect.poll(() => requestedOAuthUrl).toContain("provider=google");
    expect(requestedOAuthUrl).not.toContain("prompt=select_account");
  });

  test("signup shows an actionable message when Supabase rejects an already-linked phone", async ({ page }) => {
    let signupRequests = 0;
    await page.route("**/auth/v1/signup**", async route => {
      signupRequests += 1;
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          code: "unexpected_failure",
          error_code: "unexpected_failure",
          msg: "Database error saving new user",
          message: "Database error saving new user"
        })
      });
    });

    await openAuth(page, "renter");
    await page.locator("#authSignUpTab").click();
    const name = page.locator("#userName");
    await name.click(); // user gesture unlocks the autofill guard before typing
    await name.fill("Phone Conflict Regression");
    await expect(name).toHaveValue("Phone Conflict Regression");
    await page.locator("#userEmail").fill("phone-conflict-regression@example.test");
    const phone = page.locator("#userPhone");
    await phone.evaluate(input => input.focus());
    await phone.fill("9575018779");
    await page.locator("#userPassword").evaluate(input => input.focus());
    await page.locator("#userPassword").fill("StrongPassword123");
    await page.locator("#userPasswordConfirm").fill("StrongPassword123");
    await page.locator("#signupTermsAccepted").check();
    await page.locator("#signupBtn").click();

    await expect(page.locator("#authMessage")).toContainText("mobile number may already be linked");
    await expect(page.locator("#authMessage")).toContainText("Login or Forgot Password");
    expect(signupRequests).toBe(1);
  });

  test("Email/password Sign Up requires a matching confirmation before sending the signup request", async ({ page }) => {
    let signupRequests = 0;
    await page.route("**/auth/v1/signup**", async route => {
      signupRequests += 1;
      await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ msg: "blocked by regression test" }) });
    });

    await openAuth(page, "renter");
    await page.locator("#authSignUpTab").click();
    await expect(page.locator("#gdSignupConfirmPasswordField")).toBeVisible();
    await page.locator("#userName").fill("Regression Test");
    await page.locator("#userEmail").fill("auth-regression@example.test");
    await page.locator("#userPassword").evaluate(input => input.focus());
    await page.locator("#userPassword").fill("StrongPassword123");
    await page.locator("#userPasswordConfirm").fill("DifferentPassword123");
    await page.locator("#signupTermsAccepted").check();
    await page.locator("#signupBtn").click();

    await expect(page.locator("#authMessage")).toHaveText("Passwords do not match.");
    expect(signupRequests).toBe(0);
  });
});
