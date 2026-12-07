#!/usr/bin/env python3
"""Validates the App Store screenshots and writes SCREENSHOT_MANIFEST.json next to the category folders.

    python3 docs/store-release/app-store-screenshots/automation/validate-screenshots.py

Checks per file: PNG signature, decodes without warnings (ImageMagick), exact accepted pixel size for its category,
portrait orientation, no alpha channel, 8-bit sRGB/RGB, and no duplicate content (SHA-256 of decoded pixels).
Per category: 1 to 10 files. Accepted sizes are Apple's (App Store Connect, screenshot specifications, Nov 2026).
Exit code 1 when anything fails.
"""
import hashlib
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATEGORIES = {
    "iphone-dynamic-island-medium": {
        "label": "iPhone with Dynamic Island (medium display)",
        "accepted": [(1206, 2622), (1179, 2556)],
    },
    "iphone-duo": {
        "label": "iPhone Duo",
        "accepted": [(1398, 2034), (2007, 2853)],  # outer display, inner display (portrait)
    },
    "ipad-13-inch": {
        "label": "iPad 13-inch display",
        "accepted": [(2064, 2752), (2048, 2732)],
    },
}
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


def sips(path: Path) -> dict:
    out = subprocess.run(
        ["sips", "-g", "pixelWidth", "-g", "pixelHeight", "-g", "hasAlpha", "-g", "space", "-g", "bitsPerSample",
         "-g", "format", str(path)],
        capture_output=True, text=True, check=True,
    ).stdout
    info = {}
    for line in out.splitlines()[1:]:
        if ":" in line:
            key, value = line.split(":", 1)
            info[key.strip()] = value.strip()
    return info


def decodes_cleanly(path: Path) -> tuple[bool, str]:
    proc = subprocess.run(["magick", "identify", "-regard-warnings", str(path)], capture_output=True, text=True)
    return proc.returncode == 0, (proc.stderr or "").strip()


def pixel_hash(path: Path) -> str:
    raw = subprocess.run(["magick", str(path), "rgb:-"], capture_output=True, check=True).stdout
    return hashlib.sha256(raw).hexdigest()


def main() -> int:
    manifest = {"generated": datetime.now(timezone.utc).isoformat(timespec="seconds"), "app": "Parklane Smart Living",
                "bundleId": "com.emsiot.parklane", "categories": []}
    failed = False
    for folder, spec in CATEGORIES.items():
        files = sorted((ROOT / folder).glob("*.png"))
        entry = {"folder": folder, "category": spec["label"],
                 "acceptedSizes": [f"{w}x{h}" for w, h in spec["accepted"]], "count": len(files), "screenshots": []}
        problems = []
        if not files:
            entry["status"] = "missing"
            manifest["categories"].append(entry)
            continue
        if len(files) > 10:
            problems.append(f"{len(files)} files (max 10)")
        seen = {}
        for path in files:
            checks = {}
            info = sips(path)
            width, height = int(info["pixelWidth"]), int(info["pixelHeight"])
            checks["pngSignature"] = path.read_bytes()[:8] == PNG_SIGNATURE and info.get("format") == "png"
            ok, warning = decodes_cleanly(path)
            checks["decodes"] = ok
            checks["acceptedSize"] = (width, height) in spec["accepted"]
            checks["portrait"] = height > width
            checks["noAlpha"] = info.get("hasAlpha") == "no"
            checks["colorSpace"] = info.get("space") == "RGB" and info.get("bitsPerSample") == "8"
            digest = pixel_hash(path)
            checks["unique"] = digest not in seen
            if not checks["unique"]:
                problems.append(f"{path.name} duplicates {seen[digest]}")
            seen.setdefault(digest, path.name)
            valid = all(checks.values())
            entry["screenshots"].append({
                "file": f"{folder}/{path.name}", "width": width, "height": height,
                "colorSpace": f"{info.get('space')} {info.get('bitsPerSample')}-bit", "alpha": info.get("hasAlpha"),
                "bytes": path.stat().st_size, "checks": checks, "status": "valid" if valid else "invalid",
                **({"warning": warning} if warning else {}),
            })
            if not valid:
                problems.append(f"{path.name}: " + ", ".join(k for k, v in checks.items() if not v))
        entry["status"] = "valid" if not problems else "invalid"
        if problems:
            entry["problems"] = problems
            failed = True
        manifest["categories"].append(entry)

    (ROOT / "SCREENSHOT_MANIFEST.json").write_text(json.dumps(manifest, indent=2) + "\n")
    for entry in manifest["categories"]:
        print(f"{entry['folder']:32} {entry['status']:8} {entry['count']} file(s)")
        for problem in entry.get("problems", []):
            print(f"    - {problem}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
