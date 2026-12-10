from pathlib import Path
import re

INDEX = Path("index.html")
ASSET = Path("assets/gdr-main-core.js")
SCRIPT_TAG = '<script src="/assets/gdr-main-core.js?v=20261211-core-cache-refresh1"></script>'
MARKER = "GHARDEKHO - SUPABASE FRONTEND"

source = INDEX.read_text(encoding="utf-8")
pattern = re.compile(r'<script\s*>([\s\S]*?' + re.escape(MARKER) + r'[\s\S]*?)</script>', re.I)
match = pattern.search(source)
if match:
    core = match.group(1).rstrip() + chr(10)
    ASSET.write_text(core, encoding="utf-8")
    source = source[:match.start()] + SCRIPT_TAG + source[match.end():]
    print("Externalized the patched main frontend bundle.")
elif SCRIPT_TAG in source:
    print("Main frontend is already externalized.")
else:
    raise SystemExit("Could not find the main frontend source to externalize.")

# Keep exactly one owner archive controller. Prefer its versioned URL.
archive_pattern = re.compile(r"""<script\b[^>]*\bsrc=["']/assets/gdr-owner-property-archive\.js(?:\?[^"']*)?["'][^>]*>\s*</script>""", re.I)
archive_matches = list(archive_pattern.finditer(source))
if len(archive_matches) > 1:
    keep = next((m for m in archive_matches if "?v=" in m.group(0)), archive_matches[0])
    for item in reversed(archive_matches):
        if item.start() != keep.start():
            source = source[:item.start()] + source[item.end():]
    print("Removed duplicate owner archive script includes.")
elif not archive_matches:
    if "</body>" not in source.lower():
        raise SystemExit("Could not safely restore the owner archive controller.")
    body_end = source.lower().rfind("</body>")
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
