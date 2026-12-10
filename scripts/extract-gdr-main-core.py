from pathlib import Path
import hashlib
import re

INDEX = Path("index.html")
ASSET = Path("assets/gdr-main-core.js")
MARKER = "GHARDEKHO - SUPABASE FRONTEND"

INLINE_PATTERN = re.compile(
    r'<script\s*>([\s\S]*?' + re.escape(MARKER) + r'[\s\S]*?)</script>',
    re.I
)
EXTERNAL_PATTERN = re.compile(
    r"""<script\b[^>]*\bsrc=["']/assets/gdr-main-core\.js(?:\?v=[^"']*)?["'][^>]*>\s*</script>""",
    re.I
)

source = INDEX.read_text(encoding="utf-8")
inline_match = INLINE_PATTERN.search(source)
external_matches = list(EXTERNAL_PATTERN.finditer(source))

if inline_match and external_matches:
    raise SystemExit("Both inline and external main-core scripts were found; refusing an ambiguous rewrite.")
if len(external_matches) > 1:
    raise SystemExit("Expected one external main-core script tag.")

if inline_match:
    core = inline_match.group(1).rstrip() + chr(10)
    ASSET.write_text(core, encoding="utf-8")
    print("Externalized the patched main frontend bundle.")
elif external_matches:
    if not ASSET.is_file():
        raise SystemExit("Main-core asset is missing; refusing to version a missing bundle.")
    core = ASSET.read_text(encoding="utf-8")
    if MARKER not in core:
        raise SystemExit("Main-core asset does not contain the expected frontend marker.")
    print("Main frontend is already externalized; refreshed its content-hash URL.")
else:
    raise SystemExit("Could not find the main frontend source to externalize.")

if MARKER not in core:
    raise SystemExit("Main-core source does not contain the expected frontend marker.")

core_version = "sha256-" + hashlib.sha256(core.encode("utf-8")).hexdigest()[:12]
script_tag = f'<script src="/assets/gdr-main-core.js?v={core_version}"></script>'
if inline_match:
    source = source[:inline_match.start()] + script_tag + source[inline_match.end():]
else:
    match = external_matches[0]
    source = source[:match.start()] + script_tag + source[match.end():]

# Keep exactly one owner archive controller. Prefer its versioned URL.
archive_pattern = re.compile(
    r"""<script\b[^>]*\bsrc=["']/assets/gdr-owner-property-archive\.js(?:\?[^"']*)?["'][^>]*>\s*</script>""",
    re.I
)
archive_matches = list(archive_pattern.finditer(source))
if len(archive_matches) > 1:
    keep = next((m for m in archive_matches if "?v=" in m.group(0)), archive_matches[0])
    keep_start = keep.start()
    for item in reversed(archive_matches):
        if item.start() != keep_start:
            source = source[:item.start()] + source[item.end():]
    print("Removed duplicate owner archive script includes.")
elif not archive_matches:
    body_end = source.lower().rfind("</body>")
    if body_end < 0:
        raise SystemExit("Could not safely restore the owner archive controller.")
    tag = '<script src="/assets/gdr-owner-property-archive.js?v=20261109-soft-archive1"></script>'
    source = source[:body_end] + tag + chr(10) + source[body_end:]
    print("Restored the single owner archive controller.")

# Remove the redundant CTA that only forwards to the existing Find Near Me button.
while 'id="gdV6NearMe"' in source:
    marker = source.index('id="gdV6NearMe"')
    start = source.rfind("<button", 0, marker)
    end = source.find("</button>", marker)
    if start < 0 or end < 0:
        raise SystemExit("Found the redundant CTA ID but could not safely isolate its button.")
    source = source[:start] + source[end + len("</button>"):]
    print("Removed redundant Homes near me CTA.")

# Keep the preload URL in lockstep with the content-hashed script URL.
preload_pattern = re.compile(
    r"""<link\b[^>]*\brel=["']preload["'][^>]*\bas=["']script["'][^>]*\bhref=["']/assets/gdr-main-core\.js(?:\?v=[^"']*)?["'][^>]*>""",
    re.I
)
preload_matches = list(preload_pattern.finditer(source))
if len(preload_matches) != 1:
    raise SystemExit("Expected exactly one preload link for the main-core bundle.")
preload_tag = f'<link rel="preload" as="script" href="/assets/gdr-main-core.js?v={core_version}">'
preload_match = preload_matches[0]
source = source[:preload_match.start()] + preload_tag + source[preload_match.end():]

if source.count(script_tag) != 1:
    raise SystemExit("Main-core script URL did not normalize to exactly one content-hash tag.")

INDEX.write_text(source, encoding="utf-8")
