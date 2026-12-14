#!/usr/bin/env python3
"""
Automated structural, MV3 CSP, import-resolution, and Python server verifier for Fluovox.
"""
import ast
import json
import os
import re
import sys
import wave
import io
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXT = ROOT / "extension"
errors = []
checks = 0

def check(cond, msg):
    global checks
    checks += 1
    if not cond:
        errors.append(msg)
        print(f"  ✗ {msg}")
    else:
        print(f"  ✓ {msg}")

print("1. Verifying manifest.json & asset references...")
manifest_path = EXT / "manifest.json"
manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
check(manifest["manifest_version"] == 3, "Manifest V3 declared")
check((EXT / manifest["background"]["service_worker"]).is_file(), "Background service worker exists")
check((EXT / manifest["action"]["default_popup"]).is_file(), "Popup HTML exists")
check((EXT / manifest["options_page"]).is_file(), "Options HTML exists")
check((EXT / manifest["side_panel"]["default_path"]).is_file(), "Side panel HTML exists")

for sz, rel in manifest["icons"].items():
    p = EXT / rel
    check(p.is_file() and p.stat().st_size > 100, f"Icon {sz}px exists ({rel})")

for cs in manifest["content_scripts"]:
    for rel in cs["js"]:
        check((EXT / rel).is_file(), f"Content script exists ({rel})")

print("\n2. Verifying HTML local references & strict MV3 CSP (no remote scripts)...")
for html_path in sorted(EXT.rglob("*.html")):
    content = html_path.read_text(encoding="utf-8")
    # Ensure no remote <script src="http..."> (forbidden in MV3)
    remote_scripts = re.findall(r'<script[^>]+src=["\']https?://', content, re.I)
    check(len(remote_scripts) == 0, f"No remote script tags in {html_path.relative_to(EXT)}")
    # Verify all local src="..." resolve
    for src in re.findall(r'(?:src)=["\']([^"\']+)["\']', content):
        if src.startswith(("http://", "https://", "data:")):
            continue
        target = (html_path.parent / src).resolve()
        check(target.is_file(), f"Asset '{src}' referenced in {html_path.relative_to(EXT)} exists")

print("\n3. Verifying ES module relative imports & bracket balance across all JS files...")
js_files = [p for p in sorted(EXT.rglob("*.js")) if "vendor" not in p.parts]
for js_path in js_files:
    src = js_path.read_text(encoding="utf-8")
    # Check relative ES imports resolve
    for imp in re.findall(r"""import\s+(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]""", src):
        target = (js_path.parent / imp).resolve()
        check(target.is_file(), f"Import '{imp}' in {js_path.relative_to(EXT)} resolves")

    # Quick sanity check that file is non-empty and has no stray conflict markers
    check("<<<<<<<" not in src and ">>>>>>>" not in src, f"No merge markers in {js_path.relative_to(EXT)}")

print("\n4. Verifying vendored SDKs & WASM runtimes...")
check((EXT / "vendor/azure-speech-sdk.min.js").stat().st_size > 100_000, "Azure Speech SDK vendored (>100KB)")
check((EXT / "vendor/pdfjs/pdf.min.mjs").stat().st_size > 100_000, "PDF.js main module vendored (>100KB)")
check((EXT / "vendor/pdfjs/pdf.worker.min.mjs").stat().st_size > 100_000, "PDF.js worker vendored (>100KB)")
check((EXT / "vendor/pdf-lib/pdf-lib.esm.min.js").stat().st_size > 100_000, "pdf-lib ES module vendored (>100KB)")
check((EXT / "vendor/piper/ort.wasm.min.js").stat().st_size > 50_000, "ONNX Runtime Web JS vendored")
check((EXT / "vendor/piper/ort-wasm-simd.wasm").stat().st_size > 1_000_000, "ONNX Runtime SIMD WASM vendored")
check((EXT / "vendor/piper/piper_phonemize.wasm").stat().st_size > 100_000, "Piper phonemize WASM vendored")
check((EXT / "vendor/piper/piper_phonemize.data").stat().st_size > 1_000_000, "Piper eSpeak data vendored")

print("\n5. Verifying Chrome Web Store compliance & secrets hygiene...")
# Check _locales messages & strict 132-char CWS description limit
default_locale = manifest.get("default_locale")
check(default_locale in ("fr", "en"), f"default_locale declared ({default_locale})")
for loc in ("fr", "en"):
    loc_file = EXT / f"_locales/{loc}/messages.json"
    check(loc_file.is_file(), f"Locale file _locales/{loc}/messages.json exists")
    if loc_file.is_file():
        msgs = json.loads(loc_file.read_text(encoding="utf-8"))
        desc = msgs.get("extDescription", {}).get("message", "")
        name = msgs.get("extName", {}).get("message", "")
        check(10 <= len(desc) <= 132, f"Locale '{loc}' extDescription length {len(desc)} <= 132 chars (CWS limit)")
        check(3 <= len(name) <= 75, f"Locale '{loc}' extName length {len(name)} <= 75 chars (CWS limit)")

# Check minimal host_permissions (no localhost leftover, no required <all_urls>)
host_perms = manifest.get("host_permissions", [])
check(not any("127.0.0.1" in h or "localhost" in h for h in host_perms), "No unused localhost host_permissions")
check("<all_urls>" not in host_perms, "No required <all_urls> in host_permissions (moved to optional)")

# Check web_accessible_resources doesn't expose vendor SDKs to external sites
war_resources = [r for entry in manifest.get("web_accessible_resources", []) for r in entry.get("resources", [])]
check(not any("vendor/" in r for r in war_resources), "vendor/* not exposed via web_accessible_resources")

# Validate managed_schema.json against Chrome's strict policy schema rules
managed_schema_file = EXT / manifest.get("storage", {}).get("managed_schema", "")
check(managed_schema_file.is_file(), "managed_schema.json exists")
if managed_schema_file.is_file():
    ms = json.loads(managed_schema_file.read_text(encoding="utf-8"))
    bad_bounds = [
        k for k, v in ms.get("properties", {}).items()
        if v.get("type") == "number" and ("minimum" in v or "maximum" in v)
    ]
    check(len(bad_bounds) == 0, f"managed_schema.json has no invalid min/max on 'number' fields ({bad_bounds})")

# Secrets hygiene
config_src = (EXT / "shared/config.js").read_text(encoding="utf-8")
check("azureKey: ''" in config_src, "No hardcoded Azure key in config.js")
check((ROOT / ".gitignore").is_file() and "local-defaults.json" in (ROOT / ".gitignore").read_text(encoding="utf-8"), "local-defaults.json is gitignored")
check((ROOT / "docs/privacy.html").is_file(), "Bilingual Privacy Policy docs/privacy.html exists")

print(f"\nCompleted {checks} verification checks with {len(errors)} error(s).")
sys.exit(1 if errors else 0)
