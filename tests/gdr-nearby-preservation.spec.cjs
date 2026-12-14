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

test.describe('GDR Nearby preservation and radius safety', () => {
  test('keeps Nearby separate from map-first Explore and retains radius filtering', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    const source = await readLoadedScripts(page);
    const checks = await page.evaluate(source => ({
      nearbyEntryPoint: source.includes('renterExploreNearbyBtn'),
      nearbySection: source.includes('renterNearbyPropertiesSection'),
      mapEntryPoint: Boolean(document.getElementById('renterExploreMapBtn')),
      mapPanel: Boolean(document.getElementById('gdrExploreMapPanel')),
      radiusControl: Boolean(document.getElementById('radiusSelect')),
    }), source);

    expect(checks.nearbyEntryPoint).toBe(true);
    expect(checks.nearbySection).toBe(true);
    expect(source).toContain('loadRenterNearbyHomes');
    expect(source).toContain('get_nearby_properties');
    expect(checks.mapEntryPoint).toBe(true);
    expect(checks.mapPanel).toBe(true);
    expect(checks.radiusControl).toBe(true);
    expect(source).toContain('function fetchNearbyPropertiesFromBackend');
    expect(source).toContain('LIVE_NEARBY_START_RADIUS_KM = 5');
    expect(source).toContain('Math.min(LIVE_NEARBY_MAX_RADIUS_KM, Math.max(1, requestedRadius))');
    expect(source).toContain('homepageRadiusSelect?.value || LIVE_NEARBY_START_RADIUS_KM');
    expect(source).toContain('distanceKm <= Number(result.radiusKm)');
    expect(source).toContain('get_nearby_properties');
  });

  test('retains the homepage radius options and defaults renter Live Nearby to 5 km', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    const values = await page.locator('#radiusSelect option').evaluateAll(options =>
      options.map(option => option.value)
    );
    expect(values).toEqual(['3', '5', '10', '15', '20']);

    const liveNearbyValues = await page.locator('#renterLiveNearbyRadius option').evaluateAll(options =>
      options.map(option => option.value)
    );
    expect(liveNearbyValues).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    await expect(page.locator('#renterLiveNearbyRadius')).toHaveValue('5');
    const source = await readLoadedScripts(page);
    expect(source).toContain('byId("renterLiveNearbyRadius")?.value||5');
  });
});
