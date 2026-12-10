from pathlib import Path
import re

INDEX = Path("index.html")
ASSET = Path("assets/gdr-main-core.js")
MARKER = "GHARDEKHO - SUPABASE FRONTEND"

INLINE_SCRIPT_PATTERN = re.compile(
    r'<script\b[^>]*>([\s\S]*?)</script>',
    re.I
)
EXTERNAL_PATTERN = re.compile(
    r"""<script\b[^>]*\bsrc=["']/assets/gdr-main-core\.js(?:\?v=[^"']*)?["'][^>]*>\s*</script>""",
    re.I
)
PRELOAD_PATTERN = re.compile(
    r"""<link\b[^>]*\brel=["']preload["'][^>]*\bas=["']script["'][^>]*\bhref=["'](/assets/gdr-main-core\.js(?:\?v=[^"']*)?)["'][^>]*>""",
    re.I
)

source = INDEX.read_text(encoding="utf-8")
preload_matches = list(PRELOAD_PATTERN.finditer(source))
if len(preload_matches) != 1:
    raise SystemExit("Expected exactly one main-core preload URL.")
main_core_url = preload_matches[0].group(1)

inline_matches = [
    match for match in INLINE_SCRIPT_PATTERN.finditer(source)
    if MARKER in match.group(1) or "const SUPABASE_URL" in match.group(1)
]
external_matches = list(EXTERNAL_PATTERN.finditer(source))

if inline_matches and external_matches:
    raise SystemExit("Both inline and external main-core scripts were found; refusing an ambiguous rewrite.")
if len(inline_matches) > 1 or len(external_matches) > 1:
    raise SystemExit("Expected exactly one main-core script source.")

script_tag = '<script src="' + main_core_url + '"></script>'
if inline_matches:
    match = inline_matches[0]
    core = match.group(1).rstrip() + chr(10)
    if MARKER not in core and "const SUPABASE_URL" not in core:
        raise SystemExit("The inline main frontend marker is missing.")
    ASSET.write_text(core, encoding="utf-8")
    source = source[:match.start()] + script_tag + source[match.end():]
    print("Externalized the patched main frontend bundle with the matching preload URL.")
elif external_matches:
    if not ASSET.is_file():
        raise SystemExit("Main-core asset is missing; refusing to publish an empty bundle.")
    core = ASSET.read_text(encoding="utf-8")
    if MARKER not in core and "const SUPABASE_URL" not in core:
        raise SystemExit("Main-core asset does not contain the expected frontend marker.")
    match = external_matches[0]
    source = source[:match.start()] + script_tag + source[match.end():]
    print("Main frontend is already externalized; synchronized its script URL with the preload.")
else:
    raise SystemExit("Could not find the main frontend source to externalize.")

if len(list(EXTERNAL_PATTERN.finditer(source))) != 1:
    raise SystemExit("Main-core script URL did not normalize to exactly one script tag.")

# Keep exactly one owner archive controller. Prefer its existing versioned URL.
archive_pattern = re.compile(
    r"""<script\b[^>]*\bsrc=["']/assets/gdr-owner-property-archive\.js(?:\?v=[^"']*)?["'][^>]*>\s*</script>""",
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

INDEX.write_text(source, encoding="utf-8")
