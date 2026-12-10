from pathlib import Path
import re

INDEX = Path("index.html")
ASSET = Path("assets/gdr-main-core.js")
SCRIPT_TAG_PATTERN = re.compile(r"""<script\s+src=["']/assets/gdr-main-core\.js(?:\?v=[^"']*)?["']\s*>\s*</script>""", re.I)
MARKER = "GHARDEKHO - SUPABASE FRONTEND"

source = INDEX.read_text(encoding="utf-8")
matches = list(SCRIPT_TAG_PATTERN.finditer(source))
if not matches:
    if MARKER in source:
        print("Main frontend is already inline for legacy patch scripts.")
    else:
        raise SystemExit("Could not find the main-core script tag or its inline source.")
elif len(matches) != 1:
    raise SystemExit("Expected exactly one main-core script tag.")
else:
    if not ASSET.is_file():
        raise SystemExit("Main-core asset is missing; refusing to run legacy patches.")
    core = ASSET.read_text(encoding="utf-8").rstrip()
    if MARKER not in core:
        raise SystemExit("Main-core asset does not contain the expected frontend marker.")
    tag = matches[0].group(0)
    source = source.replace(tag, "<script>" + chr(10) + core + chr(10) + "</script>", 1)
    INDEX.write_text(source, encoding="utf-8")
    print("Rehydrated main frontend for legacy patch scripts.")
