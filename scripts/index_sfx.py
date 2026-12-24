#!/usr/bin/env python3
"""
Incremental SFX Library Indexer — Custom-First Priority (Pure Python + FFmpeg)

Scans BOTH:
  - custom_assets/sfx/  (user Google Drive `sfx/` uploads, priority 100 = Custom-First)
  - assets/sfx/         (bundled default crisp UI SFX: whoosh/, pop/, click/, chime/, riser/, priority 10)

Measures exact duration_ms, peak_ms (10ms RMS crest), peak_db, and rms_db,
and incrementally saves style_brain/sfx_catalog.json with relative paths.

Usage:
  python scripts/index_sfx.py
  python scripts/index_sfx.py --force
"""

from __future__ import annotations

import argparse
import array
import concurrent.futures
import hashlib
import json
import math
import os
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
SFX_SOURCES = [
    (ROOT_DIR / "custom_assets" / "sfx", "custom_drive", 100),
    (ROOT_DIR / "assets" / "sfx", "bundled", 10),
]
CATALOG_PATH = ROOT_DIR / "style_brain" / "sfx_catalog.json"

AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac"}
SAMPLE_RATE = 16000


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(262144)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def infer_tags(category_path: str, filename: str) -> list[str]:
    text = f"{category_path} {Path(filename).stem}".lower()
    tag_rules = [
        ("whoosh", r"whoosh|swoosh|swish|whip|swing|pass\s*by|air"),
        ("impact", r"impact|hit|thud|boom|punch|slam|bass\s*drop|sub"),
        ("riser", r"riser|swell|sweep|build|tension|reverse"),
        ("click", r"click|button|switch|toggle|mouse|snap|shutter|gui|select"),
        ("tap", r"tap|pluck|tick|wood|knock"),
        ("pop", r"pop|bubble|bloop|blip"),
        ("chime", r"chime|tone|confirm|notify|notification|bell|ding|ping|success|correct|alert|ui-sound"),
        ("camera", r"camera|shutter|photo|flash"),
        ("glitch", r"glitch|data|digital|static|cyber|tech"),
    ]
    tags = [tag for tag, pat in tag_rules if re.search(pat, text)]
    return tags or ["pop"]


def infer_bucket(top_category: str, tags: list[str]) -> str:
    tc = top_category.lower()
    if tc in ("whoosh", "pop", "click", "chime", "riser", "impact"):
        return tc
    for cand in ("whoosh", "riser", "impact", "chime", "click", "pop"):
        if cand in tags:
            return cand
    return "pop"


def measure_audio_pcm(audio_path: Path) -> dict:
    proc = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel", "error",
            "-i", str(audio_path),
            "-vn",
            "-ac", "1",
            "-ar", str(SAMPLE_RATE),
            "-f", "s16le",
            "pipe:1",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        return {
            "duration_ms": 0,
            "peak_ms": 0,
            "peak_db": -96.0,
            "rms_db": -96.0,
            "error": err or "Failed to decode audio",
        }

    raw = proc.stdout
    usable = len(raw) - (len(raw) % 2)
    samples = array.array("h")
    samples.frombytes(raw[:usable])
    if sys.byteorder != "little":
        samples.byteswap()

    n = len(samples)
    if n == 0:
        return {
            "duration_ms": 0,
            "peak_ms": 0,
            "peak_db": -96.0,
            "rms_db": -96.0,
            "error": "Empty audio stream",
        }

    duration_ms = int(round((n / SAMPLE_RATE) * 1000.0))
    total_sq = sum(v * v for v in samples)
    overall_rms = math.sqrt(total_sq / n) / 32768.0
    rms_db = round(20.0 * math.log10(max(overall_rms, 1e-6)), 1)

    win = int(SAMPLE_RATE * 0.010)
    hop = int(SAMPLE_RATE * 0.005)
    if n <= win * 3:
        best_idx = max(range(n), key=lambda i: abs(samples[i]))
        peak_ms = int(round((best_idx / SAMPLE_RATE) * 1000.0))
        peak_db = round(20.0 * math.log10(max(abs(samples[best_idx]) / 32768.0, 1e-6)), 1)
    else:
        best_sq = -1.0
        best_center = 0
        for start in range(0, n - win + 1, hop):
            seg = samples[start : start + win]
            sq = sum(v * v for v in seg)
            if sq > best_sq:
                best_sq = sq
                best_center = start + (win // 2)
        peak_ms = int(round((best_center / SAMPLE_RATE) * 1000.0))
        peak_rms = math.sqrt(best_sq / win) / 32768.0
        peak_db = round(20.0 * math.log10(max(peak_rms, 1e-6)), 1)

    return {
        "duration_ms": duration_ms,
        "peak_ms": peak_ms,
        "peak_db": peak_db,
        "rms_db": rms_db,
        "error": None,
    }


def make_id(rel_path: str) -> str:
    stem = Path(rel_path).with_suffix("").as_posix().lower()
    return re.sub(r"[^a-z0-9]+", "_", stem).strip("_")[:80]


def process_one(task: tuple[Path, str, str, str, int, str, int]) -> dict:
    full_path, rel_within_dir, asset_path, source, priority, digest, size_bytes = task
    parent_rel = Path(rel_within_dir).parent.as_posix()
    category_path = "root" if parent_rel in ("", ".") else parent_rel
    parts = category_path.split("/")
    top_category = parts[0]
    category = parts[-1]
    tags = infer_tags(category_path, full_path.name)
    bucket = infer_bucket(top_category, tags)
    metrics = measure_audio_pcm(full_path)

    return {
        "id": make_id(f"{source}_{rel_within_dir}" if source == "custom_drive" else rel_within_dir),
        "file": rel_within_dir,
        "asset_path": asset_path,
        "filename": full_path.name,
        "source": source,
        "priority": priority,
        "bucket": bucket,
        "category": category,
        "category_path": category_path,
        "top_category": top_category,
        "ext": full_path.suffix.lower(),
        "size_bytes": size_bytes,
        "sha256": digest,
        "duration_ms": metrics["duration_ms"],
        "peak_ms": metrics["peak_ms"],
        "peak_db": metrics["peak_db"],
        "rms_db": metrics["rms_db"],
        "tags": tags,
        "error": metrics["error"],
    }


def load_existing_catalog() -> dict:
    if not CATALOG_PATH.exists():
        return {}
    try:
        return json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    except Exception:
        return {}


def main() -> None:
    parser = argparse.ArgumentParser(description="Incremental Custom-First SFX Library Indexer")
    parser.add_argument("--force", action="store_true", help="Re-measure all SFX files")
    parser.add_argument("--workers", type=int, default=min(6, (os.cpu_count() or 2)))
    args = parser.parse_args()

    CATALOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    existing = load_existing_catalog()
    existing_by_asset = {e.get("asset_path"): e for e in existing.get("sfx", []) if e.get("asset_path")}

    cached_entries: list[dict] = []
    tasks: list[tuple[Path, str, str, str, int, str, int]] = []
    total_found = 0

    for folder, source, priority in SFX_SOURCES:
        if not folder.exists():
            continue
        discovered = sorted(
            [p for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in AUDIO_EXTS],
            key=lambda p: p.relative_to(folder).as_posix().lower(),
        )
        for fp in discovered:
            total_found += 1
            rel = fp.relative_to(folder).as_posix()
            asset_path = fp.relative_to(ROOT_DIR).as_posix()
            size_bytes = fp.stat().st_size
            digest = sha256_file(fp)
            prev = existing_by_asset.get(asset_path)
            is_cached = (
                not args.force
                and prev is not None
                and prev.get("sha256") == digest
                and prev.get("size_bytes") == size_bytes
                and prev.get("error") is None
                and isinstance(prev.get("duration_ms"), int)
            )
            if is_cached:
                entry = dict(prev)
                entry["source"] = source
                entry["priority"] = priority
                entry.setdefault("bucket", infer_bucket(entry.get("top_category", "root"), entry.get("tags", [])))
                cached_entries.append(entry)
            else:
                tasks.append((fp, rel, asset_path, source, priority, digest, size_bytes))

    if total_found == 0:
        print("No SFX audio files found in custom_assets/sfx/ or assets/sfx/.")
        return

    print(f"[SFX] Found {total_found} file(s) ({len(tasks)} new/changed, {len(cached_entries)} cached).")

    measured_entries: list[dict] = []
    if tasks:
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as ex:
            for entry in ex.map(process_one, tasks):
                measured_entries.append(entry)

    all_entries = sorted(
        cached_entries + measured_entries,
        key=lambda e: (-int(e.get("priority", 0)), e["asset_path"].lower()),
    )

    seen_ids: dict[str, int] = {}
    for e in all_entries:
        base_id = e["id"]
        if base_id in seen_ids:
            seen_ids[base_id] += 1
            e["id"] = f"{base_id}_{seen_ids[base_id]}"
        else:
            seen_ids[base_id] = 1

    by_bucket: dict[str, int] = {}
    custom_count = 0
    error_count = 0
    for e in all_entries:
        b = e.get("bucket", "pop")
        by_bucket[b] = by_bucket.get(b, 0) + 1
        if e.get("source") == "custom_drive":
            custom_count += 1
        if e.get("error"):
            error_count += 1

    catalog = {
        "schema_version": "2.0-mobile",
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "sfx_dir": "assets/sfx",
        "custom_sfx_dir": "custom_assets/sfx",
        "custom_first_rule": "Entries with source=custom_drive (priority 100) are prioritized automatically over bundled assets/sfx/.",
        "alignment_formula": "sfx_start_ms = visual_hit_ms - peak_ms",
        "summary": {
            "total_sfx": len(all_entries),
            "custom_drive_sfx": custom_count,
            "bundled_sfx": len(all_entries) - custom_count,
            "decoded_ok": len(all_entries) - error_count,
            "decode_errors": error_count,
            "by_bucket": dict(sorted(by_bucket.items(), key=lambda kv: (-kv[1], kv[0]))),
        },
        "sfx": all_entries,
    }

    CATALOG_PATH.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"[SFX] Saved {CATALOG_PATH.relative_to(ROOT_DIR).as_posix()} ({len(all_entries)} SFX, {custom_count} custom, {error_count} error(s)).")


if __name__ == "__main__":
    main()
