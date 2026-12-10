from pathlib import Path

INDEX = Path("index.html")
ASSET = Path("assets/gdr-main-core.js")
SCRIPT_TAG = '<script src="/assets/gdr-main-core.js?v=20261210-performance1"></script>'
MARKER = "GHARDEKHO - SUPABASE FRONTEND"

source = INDEX.read_text(encoding="utf-8")
if SCRIPT_TAG not in source:
    if MARKER in source:
        print("Main frontend is already inline for legacy patch scripts.")
    else:
        raise SystemExit("Could not find the versioned main-core script tag or its inline source.")
else:
    if source.count(SCRIPT_TAG) != 1:
        raise SystemExit("Expected exactly one main-core script tag.")
    if not ASSET.is_file():
        raise SystemExit("Main-core asset is missing; refusing to run legacy patches.")
    core = ASSET.read_text(encoding="utf-8").rstrip()
    if MARKER not in core:
        raise SystemExit("Main-core asset does not contain the expected frontend marker.")
    source = source.replace(SCRIPT_TAG, "<script>" + chr(10) + core + chr(10) + "</script>", 1)
    INDEX.write_text(source, encoding="utf-8")
    print("Rehydrated main frontend for legacy patch scripts.")
