#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "1. Running Chrome Web Store & extension verification..."
python3 tests/verify_extension.py

if command -v node >/dev/null 2>&1; then
  echo ""
  echo "2. Running JS unit tests..."
  node --test tests/unit_tests.mjs
fi

echo ""
echo "3. Packaging clean Chrome Web Store .zip (excluding local-defaults.json)..."
python3 - <<'PY'
import json, zipfile
from pathlib import Path

root = Path(".")
ext = root / "extension"
manifest = json.loads((ext / "manifest.json").read_text(encoding="utf-8"))
version = manifest["version"]

dist_dir = root / "dist"
dist_dir.mkdir(exist_ok=True)
zip_path = dist_dir / f"fluovox-cws-v{version}.zip"

EXCLUDED_REL = {
    "shared/local-defaults.json",
    "shared/local-defaults.example.json",
}
EXCLUDED_NAMES = {".DS_Store", "Thumbs.db"}

count = 0
with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for p in sorted(ext.rglob("*")):
        if not p.is_file():
            continue
        rel = p.relative_to(ext).as_posix()
        if rel in EXCLUDED_REL or p.name in EXCLUDED_NAMES or p.name.endswith(".map"):
            continue
        zf.write(p, arcname=rel)
        count += 1
    # Include LICENSE and THIRD_PARTY_LICENSES.md inside the distributed extension bundle
    for lic in ("LICENSE", "THIRD_PARTY_LICENSES.md"):
        lic_path = root / lic
        if lic_path.is_file():
            zf.write(lic_path, arcname=lic)
            count += 1

# Post-package security audit on the generated zip
with zipfile.ZipFile(zip_path, "r") as zf:
    names = zf.namelist()
    assert "shared/local-defaults.json" not in names, "CRITICAL: local-defaults.json leaked into zip!"
    assert "manifest.json" in names, "manifest.json missing from zip root!"
    cfg_text = zf.read("shared/config.js").decode("utf-8")
    assert "azureKey: ''" in cfg_text, "CRITICAL: non-empty azureKey found in packaged config.js!"

size_mb = zip_path.stat().st_size / (1024 * 1024)
print(f"✓ Built {zip_path} ({count} files, {size_mb:.2f} MB) — verified clean for Chrome Web Store!")
PY
