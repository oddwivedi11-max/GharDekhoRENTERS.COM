const { test, expect } = require('@playwright/test');

test.describe('Map location search uses the requested place, not a stale inventory pin', () => {
  test('six-digit PIN is resolved through India Post and rejects a different district', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.GDRMapExperience && typeof window.GDRMapExperience.resolveMapQuery === 'function');

    const result = await page.evaluate(async () => {
      const originalFetch = window.fetch.bind(window);
      window.fetch = async input => {
        const url = String(input);
        if (url.includes('api.postalpincode.in/pincode/462022')) {
          return {
            ok: true,
            json: async () => [{
              Status: 'Success',
              PostOffice: [{ Name: 'Bhopal', District: 'Bhopal', State: 'Madhya Pradesh', BranchType: 'Head Office' }]
            }]
          };
        }
        if (url.includes('photon.komoot.io/api/')) {
          return {
            ok: true,
            json: async () => ({
              features: [
                { geometry: { coordinates: [82.66, 24.10] }, properties: { city: 'Waidhan', district: 'Singrauli', state: 'Madhya Pradesh', postcode: '486886', country: 'India', countrycode: 'in' } },
                { geometry: { coordinates: [77.41, 23.23] }, properties: { city: 'Bhopal', district: 'Bhopal', state: 'Madhya Pradesh', postcode: '462022', country: 'India', countrycode: 'in' } }
              ]
            })
          };
        }
        return originalFetch(input);
      };
      return await window.GDRMapExperience.resolveMapQuery('462022');
    });

    expect(result.lat).toBeCloseTo(23.23, 2);
    expect(result.lng).toBeCloseTo(77.41, 2);
    expect(result.label).toContain('Bhopal');
  });

  test('Bhopal PIN 462001 resolves to Bhopal', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.GDRMapExperience && typeof window.GDRMapExperience.resolveMapQuery === 'function');
    const result = await page.evaluate(async () => {
      const originalFetch = window.fetch.bind(window);
      window.fetch = async input => {
        const url = String(input);
        if (url.includes('api.postalpincode.in/pincode/462001')) {
          return { ok: true, json: async () => [{ Status: 'Success', PostOffice: [
            { Name: 'Bhopal G.P.O.', District: 'Bhopal', State: 'Madhya Pradesh', BranchType: 'Head Office' }
          ] }] };
        }
        if (url.includes('photon.komoot.io/api/')) {
          return { ok: true, json: async () => ({ features: [
            { geometry: { coordinates: [82.67, 24.20] }, properties: { city: 'Singrauli', district: 'Singrauli', state: 'Madhya Pradesh', postcode: '486889', country: 'India' } },
            { geometry: { coordinates: [77.41, 23.23] }, properties: { city: 'Bhopal', district: 'Bhopal', state: 'Madhya Pradesh', postcode: '462001', country: 'India' } }
          ] }) };
        }
        return originalFetch(input);
      };
      return await window.GDRMapExperience.resolveMapQuery('462001');
    });
    expect(result.lat).toBeCloseTo(23.23, 2);
    expect(result.lng).toBeCloseTo(77.41, 2);
    expect(result.label).toContain('Bhopal');
  });

  test('PIN 462022 resolves Jamunia Kalan from postal coordinates when Photon has no indexed match', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.GDRMapExperience && typeof window.GDRMapExperience.resolveMapQuery === 'function');
    const result = await page.evaluate(async () => {
      const originalFetch = window.fetch.bind(window);
      window.fetch = async input => {
        const url = String(input);
        if (url.includes('api.postalpincode.in/pincode/462022')) {
          return { ok: true, json: async () => [{ Status: 'Success', PostOffice: [
            { Name: 'BHEL H.O.', District: 'Bhopal', State: 'Madhya Pradesh', BranchType: 'Head Office' },
            { Name: 'Jamunia Kalan B.O.', District: 'Bhopal', State: 'Madhya Pradesh', BranchType: 'Branch Office', DeliveryStatus: 'Delivery' }
          ] }] };
        }
        if (url.includes('photon.komoot.io/api/')) return { ok: true, json: async () => ({ features: [] }) };
        if (url.includes('api.pincodeapi.in/api/v1/pincode/462022')) {
          return { ok: true, json: async () => ({ success: true, data: { pincode: '462022', post_offices: [
            { office_name: 'BHEL H.O.', pincode: '462022', office_type: 'HO', district: 'Bhopal', state: 'Madhya Pradesh', latitude: 23.2400, longitude: 77.4700 },
            { office_name: 'Jamunia Kalan', pincode: '462022', office_type: 'BO', district: 'Bhopal', state: 'Madhya Pradesh', latitude: 23.2405833, longitude: 77.4704722 }
          ] } }) };
        }
        return originalFetch(input);
      };
      return await window.GDRMapExperience.resolveMapQuery('462022');
    });
    expect(result.lat).toBeCloseTo(23.2405833, 5);
    expect(result.lng).toBeCloseTo(77.4704722, 5);
    expect(result.label).toContain('Jamunia Kalan');
  });

  test('PIN 486886 selects Waidhan Sub Office instead of the Sidhi Head Office', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.GDRMapExperience && typeof window.GDRMapExperience.resolveMapQuery === 'function');

    const result = await page.evaluate(async () => {
      const originalFetch = window.fetch.bind(window);
      window.fetch = async input => {
        const url = String(input);
        if (url.includes('api.postalpincode.in/pincode/486886')) {
          return { ok: true, json: async () => [{ Status: 'Success', PostOffice: [
            { Name: 'Sidhi H.O.', District: 'Sidhi', State: 'Madhya Pradesh', BranchType: 'Head Office' },
            { Name: 'Waidhan S.O.', District: 'Sidhi', State: 'Madhya Pradesh', BranchType: 'Sub Office' }
          ] }] };
        }
        if (url.includes('photon.komoot.io/api/')) {
          return { ok: true, json: async () => ({ features: [
            { geometry: { coordinates: [77.41, 24.40] }, properties: { city: 'Sidhi', district: 'Sidhi', state: 'Madhya Pradesh', postcode: '486661', country: 'India', countrycode: 'in' } },
            { geometry: { coordinates: [82.66, 24.10] }, properties: { city: 'Waidhan', district: 'Singrauli', state: 'Madhya Pradesh', postcode: '486886', country: 'India', countrycode: 'in' } },
            { geometry: { coordinates: [82.67, 24.20] }, properties: { city: 'Singrauli', district: 'Singrauli', state: 'Madhya Pradesh', postcode: '486889', country: 'India', countrycode: 'in' } }
          ] }) };
        }
        return originalFetch(input);
      };
      return await window.GDRMapExperience.resolveMapQuery('486886');
    });

    expect(result.lat).toBeCloseTo(24.10, 2);
    expect(result.lng).toBeCloseTo(82.66, 2);
    expect(result.label).toContain('Waidhan');
  });

  test('Singrauli PIN 486889 resolves to Singrauli rather than an unrelated Bhopal or Waidhan result', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.GDRMapExperience && typeof window.GDRMapExperience.resolveMapQuery === 'function');
    const result = await page.evaluate(async () => {
      const originalFetch = window.fetch.bind(window);
      window.fetch = async input => {
        const url = String(input);
        if (url.includes('api.postalpincode.in/pincode/486889')) {
          return { ok: true, json: async () => [{ Status: 'Success', PostOffice: [
            { Name: 'Singrauli Colliery S.O.', District: 'Singrauli', State: 'Madhya Pradesh', BranchType: 'Sub Office' }
          ] }] };
        }
        if (url.includes('photon.komoot.io/api/')) {
          return { ok: true, json: async () => ({ features: [
            { geometry: { coordinates: [77.41, 23.23] }, properties: { city: 'Bhopal', district: 'Bhopal', state: 'Madhya Pradesh', postcode: '462001', country: 'India' } },
            { geometry: { coordinates: [82.66, 24.10] }, properties: { city: 'Waidhan', district: 'Singrauli', state: 'Madhya Pradesh', postcode: '486886', country: 'India' } },
            { geometry: { coordinates: [82.67, 24.20] }, properties: { city: 'Singrauli', district: 'Singrauli', state: 'Madhya Pradesh', postcode: '486889', country: 'India' } }
          ] }) };
        }
        return originalFetch(input);
      };
      return await window.GDRMapExperience.resolveMapQuery('486889');
    });
    expect(result.lat).toBeCloseTo(24.20, 2);
    expect(result.lng).toBeCloseTo(82.67, 2);
    expect(result.label).toContain('Singrauli');
  });


  test('formatted Bhopal geocoder labels use the saved centre without waiting for Photon', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.GDRMapExperience && typeof window.GDRMapExperience.resolveMapQuery === 'function');
    const result = await page.evaluate(async () => {
      const originalFetch = window.fetch.bind(window);
      let photonRequests = 0;
      window.fetch = async (input, options) => {
        if (String(input).includes('photon.komoot.io/api/')) {
          photonRequests++;
          throw new TypeError('Photon should not be required for a known city centre');
        }
        return originalFetch(input, options);
      };
      const point = await window.GDRMapExperience.resolveMapQuery('Bhopal, Madhya Pradesh, 462001, India');
      return { point, photonRequests };
    });
    expect(result.point.lat).toBeCloseTo(23.2599, 4);
    expect(result.point.lng).toBeCloseTo(77.4126, 4);
    expect(result.point.label).toContain('Bhopal');
    expect(result.point.coordinateSource).toBe('offline-city');
    expect(result.point.properties.type).toBe('city');
    expect(result.photonRequests).toBe(0);
    expect(result.point.label).toBe('Bhopal, Madhya Pradesh, India');
  });

  test('PIN coordinate lookup never substitutes a generic city centre', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    const source = await page.locator('script[src*="gdr-map-experience.js"]').getAttribute('src');
    const script = await page.evaluate(async src => await (await fetch(src)).text(), source);
    const start = script.indexOf('async function photonGeocode(query){');
    const end = script.indexOf('function normalizedText(value)', start);
    const geocoder = script.slice(start, end);
    expect(geocoder).toContain('const url=PHOTON+"?limit=8&lang=en&q="+encodeURIComponent(query)');
    expect(geocoder).not.toContain('offlineIndiaCityFeature');
  });

  test('opening the map does not jump to the first property or request GPS automatically', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    const source = await page.locator('script[src*="gdr-map-experience.js"]').getAttribute('src');
    expect(source).toContain('gdr-map-experience.js');
    const script = await page.evaluate(async src => await (await fetch(src)).text(), source);
    expect(script).not.toContain('const first=state.inventory[0];if(first)state.renterMap.setView');
    expect(script).toContain('Tap anywhere on the map to place your starting location');
    expect(script).toContain('else if(kind==="renter")searchTypedMapLocation();');
    expect(script).not.toContain('$("#gdrMapPlaceSearch")?.addEventListener("keydown"');
    expect(script).toContain('state.renterMap.setView(state.searchCenter,targetZoom,{animate:false})');
    expect(script).toContain('radiusInput.addEventListener("input",e=>{state.radiusManuallySet=true;state.radiusKm=Math.max(.5,Math.min(10,Number(e.target.value)||5));');
    expect(script).toContain('$("gdrMapRadius")?.addEventListener("change",()=>{if(state.renterMap&&state.searchCenter)searchRenterArea(undefined,state.searchUsesRadius);})');
    expect(script).toContain('state.renterMap.on("click",e=>{');
    expect(script).toContain("state.searchUsesRadius=true;");
    expect(script).toContain('setRenterPin(e.latlng,"Selected map location");');
    expect(script).toContain('draggable:true');
    expect(script).toContain('async function reverseGeocodeRenter(lat,lng)');
    expect(script).toContain('setRenterPin(point,label)');
    expect(script).toContain('fetchBounds(bounds,state.searchCenter,state.currentPrefs)');
    expect(script).toContain('gdrDistanceKm<=state.radiusKm');
    expect(script).toContain('sort((a,b)=>a.gdrDistanceKm-b.gdrDistanceKm)');
  });
  test('renter map begins over India, keeps its pin and allows dragging', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    const source = await page.locator('script[src*="gdr-map-experience.js"]').getAttribute('src');
    const script = await page.evaluate(async src => await (await fetch(src)).text(), source);
    const initStart = script.indexOf('function initRenterMap(){');
    const initEnd = script.indexOf('function ensureMapVoiceAssistant(){', initStart);
    const init = script.slice(initStart, initEnd);
    expect(init).toContain('state.renterMap.setView(INDIA_CENTER,5)');
    expect(init).not.toContain('setView([23.2599,77.4126],12)');
    expect(init).toContain('state.renterMap.on("click",e=>{');
    expect(init).toContain("state.searchUsesRadius=true;");
    expect(init).toContain('setRenterPin(e.latlng,"Selected map location");');
    expect(script).toContain('draggable:true');
    expect(script).toContain('marker.on("dragend",event=>handleRenterPinDragEnd(event,marker))');
    expect(script).toContain('if(state.renterPin&&preservePin===false)');
    expect(script).toContain('const validIndiaPoint=(lat,lng)=>');
    expect(script).toContain('searchRenterArea(undefined,true)');
  });

  test('Search this area resolves typed text before querying the map viewport', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    const source = await page.locator('script[src*="gdr-map-experience.js"]').getAttribute('src');
    const script = await page.evaluate(async src => await (await fetch(src)).text(), source);
    expect(script).toContain('const query=String($("gdrMapPlaceSearch")?.value||"").trim();if(query)searchTypedMapLocation();else if(Array.isArray(state.browseInventory))renderBrowseViewport();else searchRenterArea(undefined,state.searchUsesRadius);');
    expect(script).toContain('function withTimeout(promise,timeoutMs,message)');
    expect(script).toContain('City-wide home search timed out. Please retry or choose a nearby locality.');
    expect(script).toContain('const searchCityWide=cityLike&&!bhopalArea;');
    expect(script).toContain('if(bhopalArea&&!state.radiusManuallySet){');
    expect(script).toContain('p_search_text:citySearchText.slice(0,200)');
    expect(script).toContain('pointProperties.city||pointProperties.town||pointProperties.district');
    expect(script).toContain('if(locationSearchId===state.locationSearchId&&button){button.disabled=false;button.textContent="Search this area";}');
    expect(script).toContain('const cityName=String(props.city||props.town||props.name||props.district||q).split(",")[0].trim()');
  });

  test('a failed typed location search preserves the current map state', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    const source = await page.locator('script[src*="gdr-map-experience.js"]').getAttribute('src');
    const script = await page.evaluate(async src => await (await fetch(src)).text(), source);
    const start = script.indexOf('async function searchTypedMapLocation(){');
    const end = script.indexOf('async function searchRenterArea(', start);
    const typedSearch = script.slice(start, end);
    expect(typedSearch.indexOf('const point=await resolveMapQuery(query);')).toBeLessThan(typedSearch.indexOf('state.boundsRows=[];state.visible=[];'));
    expect(typedSearch).toContain('A failed search must not throw the user back');
  });

  test('owner place suggestions add Bhopal locality and PIN context without blocking India-wide PINs', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.GDRMapExperience && typeof window.GDRMapExperience.buildPlaceSearchQueries === 'function');
    const queries = await page.evaluate(() => ({
      patel: window.GDRMapExperience.buildPlaceSearchQueries('Patel Nagar', 'owner'),
      patelTypo: window.GDRMapExperience.buildPlaceSearchQueries('Patel Naga', 'owner'),
      patelPunctuation: window.GDRMapExperience.buildPlaceSearchQueries('Pate Ngar', 'owner'),
      jamunia: window.GDRMapExperience.buildPlaceSearchQueries('Jamunia Kalan', 'owner'),
      hostel: window.GDRMapExperience.buildPlaceSearchQueries('Solitaire Boys Hostel', 'owner', { pin: '462022' }),
      singrauli: window.GDRMapExperience.buildPlaceSearchQueries('Hostel', 'owner', { pin: '486886' })
    }));
    expect(queries.patel[0]).toBe('Patel Nagar, Bhopal, Madhya Pradesh, India');
    expect(queries.patelTypo[0]).toBe('Patel Nagar, Bhopal, Madhya Pradesh, India');
    expect(queries.patelPunctuation[0]).toBe('Patel Nagar, Bhopal, Madhya Pradesh, India');
    expect(queries.jamunia[0]).toBe('Jamunia Kalan, Bhopal, Madhya Pradesh, India');
    expect(queries.hostel[0]).toContain('462022, Bhopal, Madhya Pradesh, India');
    expect(queries.singrauli[0]).toBe('Hostel, 486886, India');
    expect(queries.singrauli.join(' ')).not.toContain('Bhopal');
  });

  test('Property Studio uses shared owner-aware autocomplete instead of a global-only Photon query', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    const script = await page.evaluate(async () => await (await fetch('/assets/gdr-property-studio.js')).text());
    expect(script).toContain('searchPlaceSuggestions(query,"owner",12,controller.signal)');
  });


  test('Geoapify autocomplete is used when a restricted free-tier key is configured', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.GDRMapExperience && typeof window.GDRMapExperience.searchPlaceSuggestions === 'function');
    const result = await page.evaluate(async () => {
      window.GDR_GEOAPIFY_API_KEY = 'test-restricted-key';
      const originalFetch = window.fetch.bind(window);
      let requested = '';
      window.fetch = async (input, options) => {
        const url = String(input);
        if (url.includes('api.geoapify.com/v1/geocode/autocomplete')) {
          requested = url;
          return new Response(JSON.stringify({
            type: 'FeatureCollection',
            features: [{
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [77.45, 23.23] },
              properties: {
                name: 'Swastik Hospital',
                address_line1: 'Swastik Hospital',
                address_line2: 'Bhopal, Madhya Pradesh, India',
                city: 'Bhopal',
                state: 'Madhya Pradesh',
                country: 'India',
                country_code: 'in',
                result_type: 'amenity',
                rank: { confidence: 0.96 }
              }
            }]
          }), { status: 200, headers: { 'Content-Type': 'application/geo+json' } });
        }
        return originalFetch(input, options);
      };
      const features = await window.GDRMapExperience.searchPlaceSuggestions('Swastik Hospital', 'renter', 8);
      const url = new URL(requested);
      return {
        featureCount: features.length,
        name: features[0] && features[0].properties.name,
        countrycode: features[0] && features[0].properties.countrycode,
        provider: features[0] && features[0].properties._gdrProvider,
        filter: url.searchParams.get('filter'),
        apiKey: url.searchParams.get('apiKey')
      };
    });
    expect(result.featureCount).toBe(1);
    expect(result.name).toBe('Swastik Hospital');
    expect(result.countrycode).toBe('in');
    expect(result.provider).toBe('geoapify');
    expect(result.filter).toBe('countrycode:in');
    expect(result.apiKey).toBe('test-restricted-key');
  });

  test('Photon remains the zero-key fallback when Geoapify is not configured', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => window.GDRMapExperience && typeof window.GDRMapExperience.searchPlaceSuggestions === 'function');
    const result = await page.evaluate(async () => {
      window.GDR_GEOAPIFY_API_KEY = '';
      const originalFetch = window.fetch.bind(window);
      let geoRequests = 0, photonRequests = 0;
      window.fetch = async (input, options) => {
        const url = String(input);
        if (url.includes('api.geoapify.com')) geoRequests++;
        if (url.includes('photon.komoot.io/api/')) {
          photonRequests++;
          return new Response(JSON.stringify({
            features: [{
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [77.41, 23.23] },
              properties: { name: 'Patel Nagar', city: 'Bhopal', state: 'Madhya Pradesh', country: 'India', countrycode: 'in' }
            }]
          }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }
        return originalFetch(input, options);
      };
      const features = await window.GDRMapExperience.searchPlaceSuggestions('Patel Nagar', 'owner', 8);
      return { geoRequests, photonRequests, featureCount: features.length };
    });
    expect(result.geoRequests).toBe(0);
    expect(result.photonRequests).toBeGreaterThan(0);
    expect(result.featureCount).toBeGreaterThan(0);
  });

});
