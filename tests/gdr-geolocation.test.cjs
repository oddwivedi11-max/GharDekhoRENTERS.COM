const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('assets/gdr-geolocation.js', 'utf8');

function loadGeolocation(provider) {
  const context = {
    window: {},
    navigator: { geolocation: provider },
    Promise,
    Number,
    Math,
    Error,
    console
  };
  vm.runInNewContext(source, context, { filename: 'gdr-geolocation.js' });
  return context.window.GDRGeolocation;
}

const position = {
  coords: { latitude: 23.2599, longitude: 77.4126, accuracy: 65 }
};

test('retries a timed-out coarse location request with alternate accuracy mode', async () => {
  const attempts = [];
  const geo = loadGeolocation({
    getCurrentPosition(success, failure, options) {
      attempts.push(options);
      if (attempts.length === 1) failure({ code: 3, message: 'timeout' });
      else success(position);
    }
  });
  const found = await geo.getCurrentPosition({
    enableHighAccuracy: false, timeout: 7000, maximumAge: 0
  });
  assert.equal(found.coords.latitude, 23.2599);
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].enableHighAccuracy, false);
  assert.equal(attempts[1].enableHighAccuracy, true);
  assert.ok(attempts[0].timeout >= 12000);
  assert.ok(attempts[0].maximumAge >= 60000);
});

test('does not retry after location permission is explicitly denied', async () => {
  let calls = 0;
  const geo = loadGeolocation({
    getCurrentPosition(success, failure) {
      calls += 1;
      failure({ code: 1, message: 'denied' });
    }
  });
  await assert.rejects(
    geo.getCurrentPosition({ enableHighAccuracy: true }),
    error => error.code === 1
  );
  assert.equal(calls, 1);
});

test('falls back from preferred high-accuracy mode to network-friendly location', async () => {
  const attempts = [];
  const geo = loadGeolocation({
    getCurrentPosition(success, failure, options) {
      attempts.push(options);
      if (attempts.length === 1) failure({ code: 2, message: 'unavailable' });
      else success(position);
    }
  });
  const found = await geo.getCurrentPosition({
    enableHighAccuracy: true, timeout: 15000, maximumAge: 0
  });
  assert.equal(found.coords.accuracy, 65);
  assert.equal(attempts[0].enableHighAccuracy, true);
  assert.equal(attempts[1].enableHighAccuracy, false);
});

test('retries when a device returns invalid coordinates', async () => {
  let calls = 0;
  const geo = loadGeolocation({
    getCurrentPosition(success) {
      calls += 1;
      if (calls === 1) success({ coords: { latitude: 200, longitude: 77 } });
      else success(position);
    }
  });
  const found = await geo.getCurrentPosition({ enableHighAccuracy: false });
  assert.equal(calls, 2);
  assert.equal(found.coords.longitude, 77.4126);
});

test('provides separate guidance for permission, timeout and device-service errors', () => {
  const geo = loadGeolocation({ getCurrentPosition() {} });
  assert.match(geo.getErrorMessage({ code: 1 }), /Location access is blocked/);
  assert.match(geo.getErrorMessage({ code: 3 }), /took too long/);
  assert.match(geo.getErrorMessage({ code: 2 }), /cannot determine a location/);
});

test('shared location helper loads before the main application bundle', () => {
  const html = fs.readFileSync('index.html', 'utf8');
  const helper = html.indexOf('<script src="/assets/gdr-geolocation.js');
  const mainPreload = html.indexOf('<link rel="preload" as="script" href="/assets/gdr-main-core.js');
  assert.ok(helper >= 0 && mainPreload >= 0 && helper < mainPreload,
    'The shared GPS helper must load in the document head before the main application bundle is requested.');
});
