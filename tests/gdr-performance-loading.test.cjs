const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const core = fs.readFileSync(path.join(root, "assets", "gdr-main-core.js"), "utf8");

test("main application JavaScript is an external preloaded cacheable bundle", () => {
  assert.match(html, /<link rel="preload" as="script" href="\/assets\/gdr-main-core\.js\?v=20261211-core-cache-refresh1">/);
  assert.match(html, /<script src="\/assets\/gdr-main-core\.js\?v=20261211-core-cache-refresh1"><\/script>/);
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
