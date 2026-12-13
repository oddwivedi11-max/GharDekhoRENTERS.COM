const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const core = fs.readFileSync(path.join(root, "assets", "gdr-main-core.js"), "utf8");
const versionMatches = [...html.matchAll(/gdr-main-core\.js\?v=(build-[0-9a-f]{12})/g)];
const coreVersion = versionMatches[0]?.[1];
const headers = fs.readFileSync(path.join(root, "_headers"), "utf8");
const extractor = fs.readFileSync(path.join(root, "scripts", "extract-gdr-main-core.py"), "utf8");

test("main application JavaScript is an external preloaded cacheable bundle", () => {
  assert.equal(versionMatches.length, 2, "the preload and script must share one build-versioned URL");
  assert.match(coreVersion || "", /^build-[0-9a-f]{12}$/);
  const coreUrl = `/assets/gdr-main-core.js?v=${coreVersion}`;
  const preloadTag = (html.match(/<link\\b[^>]*>/gi) || []).find(tag =>
    /\\brel=["']preload["']/i.test(tag) &&
    /\\bas=["']script["']/i.test(tag) &&
    tag.includes(coreUrl)
  );
  const scriptTag = (html.match(/<script\\b[^>]*>/gi) || []).find(tag => tag.includes(coreUrl));
  assert.ok(preloadTag, "the preload tag must reference the external main-core URL");
  assert.ok(scriptTag, "the executable script tag must reference the same external main-core URL");
  assert.match(headers, /\/assets\/gdr-main-core\.js\s+Cache-Control: public, max-age=31536000, immutable/);
  assert.ok(extractor.includes("main_core_url = preload_matches[0].group(1)"), "the extracted script must reuse the preload URL");
  assert.doesNotMatch(extractor, /20261211-core-cache-refresh1|sha256-/, "the extractor must not reintroduce a stale or independent cache key");
  assert.ok(core.length > 300000, "the complete main frontend bundle should have been extracted");
  assert.match(core, /const SUPABASE_URL/);
  assert.match(core, /window\.__gdrSupabaseClient\s*=\s*supabaseClient/);
  const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .filter(([, attrs]) => !/\bsrc\s*=/i.test(attrs))
    .map(([, , body]) => body.length);
  assert.ok(Math.max(...inlineScripts) < 50000, "no very large inline script should block HTML parsing");
});

test("duplicate archive module and redundant nearby CTA are removed", () => {
  const archiveScripts = html.match(/<script\s+src="\/assets\/gdr-owner-property-archive\.js[^"]*"\s*>\s*<\/script>/gi) || [];
  assert.equal(archiveScripts.length, 1, "owner archive module must load once");
  assert.doesNotMatch(html, /id="gdV6NearMe"/, "redundant Home near me CTA should not render");
  assert.match(html, /id="nearMeBtn"/, "the primary Find Near Me action must remain available");
});
