const { test, expect } = require('@playwright/test');

async function readLoadedScripts(page) {
  return page.evaluate(async () => {
    const scripts = Array.from(document.scripts);
    const contents = await Promise.all(scripts.map(async script => {
      if (!script.src) return script.textContent || '';
      try {
        const response = await fetch(script.src, { cache: 'no-store' });
        return response.ok ? await response.text() : '';
      } catch (_) { return ''; }
    }));
    return contents.join('\n');
  });
}

test.describe('Renter Find Home premium search regression', () => {
  test('keeps all preference fields, Nearby entry point and smooth responsive layout', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'domcontentloaded', timeout: 45000 });

    const section = page.locator('#renterFindHomeSection');
    await expect(section).toHaveCount(1);
    await expect(page.locator('#renterSearchLocation')).toHaveAttribute('placeholder', /Search city, area, district or 6-digit PIN/i);
    await expect(page.locator('#renterMinBudgetPreset')).toHaveCount(1);
    await expect(page.locator('#renterMaxBudgetPreset')).toHaveCount(1);
    await expect(page.locator('#renterStayType')).toHaveCount(1);
    await expect(page.locator('#renterSearchBhk')).toHaveCount(1);
    await expect(page.locator('#renterSearchFurnishing')).toHaveCount(1);
    await expect(page.locator('#renterSearchStatus')).toHaveCount(1);

    const source = await readLoadedScripts(page);
    const checks = await page.evaluate(source => ({
      smoothStylePresent: Boolean(document.getElementById('gdr-find-home-smooth-v4')),
      nearbyFeaturePreserved: source.includes('renterExploreNearbyBtn') && source.includes('renterNearbyPropertiesSection'),
      mobileWidth: document.documentElement.clientWidth,
      pageWidth: document.documentElement.scrollWidth,
    }), source);

    expect(checks.smoothStylePresent).toBe(true);
    expect(source).toContain('editDistanceAtMostOne');
    expect(source).toContain('pinDistrictMatch');
    expect(source).toContain('async function searchNearbyBhopalLocalityProperties');
    expect(source).toContain('get_available_map_properties_in_bounds');
    expect(source).toContain('No exact listing was found in');
    expect(source).toContain('No matching rental properties found');
    expect(checks.nearbyFeaturePreserved).toBe(true);
    expect(checks.pageWidth).toBeLessThanOrEqual(checks.mobileWidth + 1);
  });

  test('suggests Bhopal for city, state and India input without duplicating the country', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'load', timeout: 45000 });
    await page.waitForFunction(() => {
      const input = document.getElementById('renterSearchLocation');
      return input
        && input.dataset.gdrLocationAutocompleteV3 === '1'
        && window.GDRMapExperience
        && typeof window.GDRMapExperience.searchPlaceSuggestions === 'function';
    }, null, { timeout: 20000 });

    await page.evaluate(() => {
      ['dashboardSection','renterDashboard','renterFindHomeSection'].forEach(id => {
        const section = document.getElementById(id);
        if (section) {
          section.hidden = false;
          section.style.setProperty('display', 'block', 'important');
          section.style.setProperty('visibility', 'visible', 'important');
        }
      });
      window.__gdrLocationSuggestionCalls = [];
      window.GDRMapExperience.searchPlaceSuggestions = async (query, kind, limit) => {
        window.__gdrLocationSuggestionCalls.push({ query, kind, limit });
        return [{
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [77.4126, 23.2599] },
          properties: {
            name: 'Bhopal',
            city: 'Bhopal',
            district: 'Bhopal',
            state: 'Madhya Pradesh',
            country: 'India',
            countrycode: 'in'
          }
        }];
      };
      const input = document.getElementById('renterSearchLocation');
      input.value = 'Bhopal Madhya Pradesh, India';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const option = page.locator('#gdrRenterPinSuggestions .gdr-pin-option').first();
    await expect(option).toBeVisible({ timeout: 15000 });
    await expect(option.locator('strong')).toHaveText('Bhopal');
    await expect(option.locator('small')).toContainText('Madhya Pradesh');

    const calls = await page.evaluate(() => window.__gdrLocationSuggestionCalls);
    expect(calls[0]).toEqual({ query: 'Bhopal Madhya Pradesh', kind: 'renter', limit: 8 });

    await option.evaluate(button => button.click());
    await expect(page.locator('#renterSearchLocation')).toHaveValue('Bhopal, Madhya Pradesh, India');
    await page.waitForTimeout(650);
    await expect(page.locator('#gdrRenterPinSuggestions')).toBeHidden();
    const selected = await page.locator('#renterSearchLocation').evaluate(input => ({
      lat: input.dataset.gdSelectedLat,
      lng: input.dataset.gdSelectedLng
    }));
    expect(selected).toEqual({ lat: '23.2599', lng: '77.4126' });
  });
});
