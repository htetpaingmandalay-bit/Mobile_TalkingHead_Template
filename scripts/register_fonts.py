#!/usr/bin/env python3
"""
Zero-Chromium Burmese Unicode Font Registrar (fontTools, works on Linux Cloud Sandbox).

Scans BOTH:
  - assets/fonts/          (bundled defaults, priority 10)
  - custom_assets/fonts/   (user's Google Drive `fonts/` uploads, priority 100 = Custom-First)

For every new/changed .ttf/.otf (filename + SHA-256 incremental cache) it:
  1. Parses cmap Myanmar Unicode coverage (U+1000..U+109F core set) & PUA usage,
     GSUB script tags (mym2 / mymr), OS/2 weight + width classes.
  2. Estimates optical ink height (optical_scale_ratio), body height, and Burmese
     test-line width from real glyph outlines (BoundsPen) so Remotion can optically
     scale every font to the same visual caption height.
  3. Classifies width_class / weight and sets primary_caption_eligible /
     accent_caption_eligible + exclusion_reasons (condensed, thin, script, Zawgyi/invalid).
  4. Writes style_brain/font_catalog.json with relative asset paths. Existing reviewed
     entries (identical SHA-256) are preserved untouched.

Usage:
  python scripts/register_fonts.py
  python scripts/register_fonts.py --force
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
FONT_DIRS = [
    (ROOT_DIR / "assets" / "fonts", "bundled", 10),
    (ROOT_DIR / "custom_assets" / "fonts", "custom_drive", 100),
]
CATALOG_PATH = ROOT_DIR / "style_brain" / "font_catalog.json"
FONT_EXTS = {".ttf", ".otf"}
BASELINE_PX = 72

TEST_LINE = "မြန်မာစာတန်း အကြီး ၂၀၂၆ — ကြည်လင်ပြတ်သားသော စကားလုံး (မန္တလေး ဗုဒ္ဓ)"
BODY_PROBE = "ကခဂငစတနပမလသအ"
TALL_PROBE = "ကြည်လင်ပြတ်သားဗုဒ္ဓမြန်မာ"
CORE_CODEPOINTS = [
    0x1000, 0x1001, 0x1002, 0x1004, 0x1005, 0x1010, 0x1012, 0x1013, 0x1014,
    0x1015, 0x1017, 0x1019, 0x101C, 0x101E, 0x1021, 0x102C, 0x102E, 0x102F,
    0x1031, 0x1036, 0x1038, 0x1039, 0x103A, 0x103C, 0x1040, 0x1042, 0x1046,
]
SCRIPT_NAME_HINTS = re.compile(r"script|hand|cursive|brush|latyay|koz|callig", re.I)
DISPLAY_ACCENT_HINTS = re.compile(r"cartoon|candy|kanbaung|burma025|antivirus|display|poster", re.I)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def make_id(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", Path(name).stem.lower()).strip("_") or "font"


def _glyph_bounds(font, glyph_set, cmap: dict, text: str) -> tuple[float, float] | None:
    from fontTools.pens.boundsPen import BoundsPen

    y_min, y_max = None, None
    for ch in set(text):
        gname = cmap.get(ord(ch))
        if not gname or gname not in glyph_set:
            continue
        pen = BoundsPen(glyph_set)
        try:
            glyph_set[gname].draw(pen)
        except Exception:
            continue
        if pen.bounds:
            _, gy0, _, gy1 = pen.bounds
            y_min = gy0 if y_min is None else min(y_min, gy0)
            y_max = gy1 if y_max is None else max(y_max, gy1)
    if y_min is None or y_max is None:
        return None
    return y_min, y_max


def inspect_font(path: Path) -> dict:
    from fontTools.ttLib import TTFont

    info: dict = {"load_error": None}
    try:
        font = TTFont(str(path), lazy=True, fontNumber=0)
    except Exception as err:
        return {"load_error": str(err)}

    upm = font["head"].unitsPerEm or 1000
    cmap = font.getBestCmap() or {}
    names = font["name"] if "name" in font else None

    def name_id(i: int) -> str | None:
        if not names:
            return None
        rec = names.getDebugName(i)
        return rec.strip() if rec else None

    gsub_scripts: list[str] = []
    if "GSUB" in font:
        try:
            gsub_scripts = sorted({sr.ScriptTag for sr in font["GSUB"].table.ScriptList.ScriptRecord})
        except Exception:
            gsub_scripts = []

    os2 = font["OS/2"] if "OS/2" in font else None
    weight_class = int(getattr(os2, "usWeightClass", 400) or 400)
    width_class_os2 = int(getattr(os2, "usWidthClass", 5) or 5)

    covered = sum(1 for cp in CORE_CODEPOINTS if cp in cmap)
    coverage = round(covered / len(CORE_CODEPOINTS), 3)
    has_pua = any(0xE000 <= cp <= 0xF8FF for cp in cmap)

    glyph_set = font.getGlyphSet()
    tall = _glyph_bounds(font, glyph_set, cmap, TALL_PROBE + TEST_LINE)
    body = _glyph_bounds(font, glyph_set, cmap, BODY_PROBE)
    scale = BASELINE_PX / upm
    optical_h = round((tall[1] - tall[0]) * scale) if tall else BASELINE_PX
    body_h = round((body[1] - body[0]) * scale) if body else round(BASELINE_PX * 0.8)

    hmtx = font["hmtx"].metrics if "hmtx" in font else {}
    width_units = 0
    for ch in TEST_LINE:
        gname = cmap.get(ord(ch))
        if gname and gname in hmtx:
            width_units += hmtx[gname][0]
    optical_w = round(width_units * scale)

    info.update(
        {
            "family_name": name_id(1),
            "subfamily_name": name_id(2),
            "full_name": name_id(4),
            "units_per_em": upm,
            "baseline_px": BASELINE_PX,
            "optical_height_px": optical_h,
            "optical_scale_ratio": round(optical_h / BASELINE_PX, 4),
            "body_height_px": body_h,
            "body_scale_ratio": round(body_h / BASELINE_PX, 4),
            "optical_width_px": optical_w,
            "recommended_line_height": round(min(2.1, max(1.5, (optical_h / BASELINE_PX) * 1.12)), 2),
            "opentype": {
                "gsub_scripts": gsub_scripts,
                "has_mym2": "mym2" in gsub_scripts,
                "has_mymr": "mymr" in gsub_scripts,
                "myanmar_base_coverage": coverage,
                "has_pua_glyphs": has_pua,
                "os2_weight_class": weight_class,
                "os2_width_class": width_class_os2,
            },
        }
    )
    font.close()
    return info


def classify(entry: dict) -> dict:
    ot = entry.get("opentype", {})
    fname = entry["file"]
    full = f"{fname} {entry.get('family_name') or ''} {entry.get('subfamily_name') or ''}"
    reasons: list[str] = []

    is_valid = ot.get("myanmar_base_coverage", 0) >= 0.95 and (ot.get("has_mym2") or ot.get("has_mymr"))
    if ot.get("myanmar_base_coverage", 0) < 0.95:
        reasons.append("incomplete_myanmar_unicode_cmap")
    if not (ot.get("has_mym2") or ot.get("has_mymr")):
        reasons.append("missing_gsub_mym2_or_mymr_shaping (possible Zawgyi)")

    w = entry.get("optical_width_px", 0)
    width_class = (
        "wide" if w >= 2050 else "normal" if w >= 1850 else "semi_condensed" if w >= 1600
        else "condensed" if w >= 1350 else "extra_condensed"
    )
    if re.search(r"condensed|narrow", full, re.I) and width_class in ("wide", "normal"):
        width_class = "condensed"

    wc = ot.get("os2_weight_class", 400)
    bold_name = re.search(r"bold|black|heavy|extra", full, re.I)
    weight = (
        "thin" if wc <= 250 else "light" if wc <= 350 else
        "bold" if (wc >= 600 or bold_name) else "medium" if wc >= 500 else "regular"
    )
    if re.search(r"black|heavy", full, re.I):
        weight = "heavy"

    is_script = bool(SCRIPT_NAME_HINTS.search(full))
    is_display_accent = bool(DISPLAY_ACCENT_HINTS.search(full))
    if width_class in ("condensed", "extra_condensed", "semi_condensed"):
        reasons.append(f"{width_class}_too_narrow_for_primary")
    if weight in ("thin", "light"):
        reasons.append("light_stroke_too_thin_for_mobile")
    if is_script:
        reasons.append("handwritten_or_script_accent_only")
    if is_display_accent:
        reasons.append("display_style_accent_only")

    primary_ok = bool(
        is_valid and width_class in ("wide", "normal") and weight not in ("thin", "light")
        and not is_script and not is_display_accent
    )
    accent_ok = bool(is_valid and weight not in ("thin", "light") and width_class not in ("extra_condensed", "condensed"))

    entry.update(
        {
            "is_valid_unicode": bool(is_valid),
            "width_class": width_class,
            "weight": weight,
            "role": "primary" if primary_ok else ("accent" if accent_ok else "excluded"),
            "primary_caption_eligible": primary_ok,
            "accent_caption_eligible": accent_ok,
            "exclusion_reasons": reasons if not primary_ok else [],
            "vibe": entry.get("vibe") or (["custom_upload"] if entry.get("source") == "custom_drive" else ["clean_modern"]),
            "reviewed": entry.get("reviewed", False),
            "auto_classified": True,
        }
    )
    return entry


def main() -> None:
    ap = argparse.ArgumentParser(description="Register bundled + custom Burmese fonts into font_catalog.json")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    existing: dict = {}
    if CATALOG_PATH.exists():
        try:
            existing = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
        except Exception:
            existing = {}
    prev_by_path = {f.get("asset_path"): f for f in existing.get("fonts", [])}

    fonts: list[dict] = []
    seen_hashes: dict[str, str] = {}
    new_count = 0
    for folder, source, priority in FONT_DIRS:
        if not folder.exists():
            continue
        for p in sorted(folder.rglob("*"), key=lambda x: x.name.lower()):
            if not p.is_file() or p.suffix.lower() not in FONT_EXTS:
                continue
            rel = p.relative_to(ROOT_DIR).as_posix()
            digest = sha256_file(p)
            prev = prev_by_path.get(rel)
            if prev and prev.get("sha256") == digest and not args.force:
                entry = dict(prev)
                entry["source"], entry["priority"] = source, priority
            else:
                new_count += 1
                entry = {
                    "id": make_id(p.name),
                    "file": p.name,
                    "filename": p.name,
                    "asset_path": rel,
                    "sha256": digest,
                    "size_bytes": p.stat().st_size,
                    "source": source,
                    "priority": priority,
                }
                entry.update(inspect_font(p))
                entry = classify(entry)
                print(f"  [+] {rel}: valid={entry['is_valid_unicode']} width={entry['width_class']} "
                      f"weight={entry['weight']} primary={entry['primary_caption_eligible']}")
            entry["duplicate_of"] = seen_hashes.get(digest)
            seen_hashes.setdefault(digest, entry["file"])
            fonts.append(entry)

    fonts.sort(key=lambda f: (-int(f.get("priority", 0)), f["file"].lower()))
    valid = [f for f in fonts if f.get("is_valid_unicode") and not f.get("duplicate_of")]
    catalog = {
        "schema_version": "2.0-mobile",
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "engine": "fonttools-outline-estimate (+ chromium-measured values preserved for reviewed bundled fonts)",
        "baseline_font_size_px": BASELINE_PX,
        "default_line_height": 1.5,
        "sizing_formula": "cssFontSize = targetInkHeightPx / optical_scale_ratio; line-height >= max(1.5, recommended_line_height)",
        "custom_first_rule": "Fonts with source=custom_drive (priority 100) are always offered first in Gate 2 when caption-eligible.",
        "summary": {
            "total": len(fonts),
            "custom_drive": sum(1 for f in fonts if f.get("source") == "custom_drive"),
            "bundled": sum(1 for f in fonts if f.get("source") == "bundled"),
            "valid_unicode": len(valid),
            "primary_eligible": sum(1 for f in valid if f.get("primary_caption_eligible")),
            "accent_eligible": sum(1 for f in valid if f.get("accent_caption_eligible")),
        },
        "fonts": fonts,
    }
    CATALOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CATALOG_PATH.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[Fonts] {len(fonts)} font(s) registered ({new_count} new/changed) -> {CATALOG_PATH.relative_to(ROOT_DIR).as_posix()}")


if __name__ == "__main__":
    main()
