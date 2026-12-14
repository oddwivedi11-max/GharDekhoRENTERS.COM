const { test, expect } = require('@playwright/test');

test.describe('GharDekho homepage mobile readability (visual-only)', () => {
  for (const viewport of [
    { width: 360, height: 800, name: 'small mobile' },
    { width: 390, height: 844, name: 'standard mobile' },
  ]) {
    test(`hero caption, Explore Nearby chip and 2026 footer stay visible at ${viewport.name}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await expect(page.locator('#loggedOutLanding')).toBeVisible();
      await expect(page.locator('#loggedOutLanding .gdr-v2-visual-frame')).toBeVisible();
      await expect(page.locator('#loggedOutLanding .gdr-v2-image-caption strong')).toContainText('A home that feels');
      await expect(page.locator('#loggedOutLanding .gdr-v2-float-bottom')).toContainText('Explore nearby');
      await page.waitForTimeout(700);

      const hero = await page.evaluate(() => {
        const rect = selector => {
          const node = document.querySelector(selector);
          if (!node) return null;
          const box = node.getBoundingClientRect();
          return { top: box.top, right: box.right, bottom: box.bottom, left: box.left, width: box.width, height: box.height };
        };
        const captionText = document.querySelector('#loggedOutLanding .gdr-v2-image-caption strong');
        return {
          viewportWidth: document.documentElement.clientWidth,
          documentWidth: document.documentElement.scrollWidth,
          frame: rect('#loggedOutLanding .gdr-v2-visual-frame'),
          visual: rect('#loggedOutLanding .gdr-v2-visual'),
          caption: rect('#loggedOutLanding .gdr-v2-image-caption'),
          captionText: rect('#loggedOutLanding .gdr-v2-image-caption strong'),
          nearby: rect('#loggedOutLanding .gdr-v2-float-bottom'),
          captionScrollHeight: captionText?.scrollHeight ?? 0,
          captionClientHeight: captionText?.clientHeight ?? 0,
        };
      });

      expect(hero.documentWidth, 'homepage should not scroll horizontally').toBeLessThanOrEqual(hero.viewportWidth + 1);
      expect(hero.frame).not.toBeNull();
      expect(hero.caption).not.toBeNull();
      expect(hero.nearby).not.toBeNull();
      expect(hero.caption.top).toBeGreaterThanOrEqual(hero.frame.top - 1);
      expect(hero.caption.bottom).toBeLessThanOrEqual(hero.frame.bottom + 1);
      expect(hero.captionText.bottom).toBeLessThanOrEqual(hero.frame.bottom + 1);
      expect(hero.captionScrollHeight).toBeLessThanOrEqual(hero.captionClientHeight + 1);
      expect(hero.nearby.top, 'Explore Nearby chip must sit below the photo, not cover its caption').toBeGreaterThanOrEqual(hero.frame.bottom - 1);
      expect(hero.nearby.bottom).toBeLessThanOrEqual(hero.visual.bottom + 1);

      // Scroll to the real bottom: the copyright line must clear the fixed mobile nav.
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await page.waitForTimeout(120);
      const footer = await page.evaluate(() => {
        const copy = document.querySelector('#gd-founder-footer .gdr-footer-copy');
        const nav = document.querySelector('.gd-mobile-nav');
        if (!copy || !nav) return { ready: false };
        const copyBox = copy.getBoundingClientRect();
        const navBox = nav.getBoundingClientRect();
        const navStyle = getComputedStyle(nav);
        return {
          ready: true,
          copyBottom: copyBox.bottom,
          navTop: navBox.top,
          navVisible: navStyle.display !== 'none' && navBox.height > 0,
          copyright: copy.textContent,
        };
      });

      expect(footer.ready).toBe(true);
      expect(footer.navVisible).toBe(true);
      expect(footer.copyright).toContain('2026');
      expect(footer.copyBottom, '2026 copyright must be visible above the fixed mobile navigation').toBeLessThan(footer.navTop - 8);
    });
  }
});
