#!/usr/bin/env python3
"""
Stage 5 — Fast Surgical Revision Engine (Audio-Only, Subtitle-Only, or Range Splice)

Follows skills/05_fast_revise.md strictly:
  1. Archives the existing delivered export from output/v1/ into output/archive/ first.
  2. Executes the fastest clean revision path:
     - --mode audio-only:    Re-mixes voice/SFX/BGM only & remuxes (-c:v copy, ~3s).
     - --mode subtitles-only: Re-renders Remotion visuals & reuses work/master_audio.wav (-c:a copy).
     - --mode range:         Re-renders ONLY [--start, --end] sec in Remotion, splices cleanly
                             into work/rendered_video_only.mp4 at exact frame boundaries,
                             remuxes existing audio, and runs automated QA.

Usage:
  python scripts/fast_revise.py --mode audio-only
  python scripts/fast_revise.py --mode subtitles-only
  python scripts/fast_revise.py --mode range --start 8.0 --end 12.5
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "scripts"))
import render_and_mix as rm

OUTPUT_V1_DIR = ROOT_DIR / "output" / "v1"
OUTPUT_ARCHIVE_DIR = ROOT_DIR / "output" / "archive"


def archive_existing_delivery() -> tuple[list[Path], str]:
    """Archives current output/v1/reel_v*.mp4 files into output/archive/ and returns next version tag."""
    OUTPUT_ARCHIVE_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_V1_DIR.mkdir(parents=True, exist_ok=True)

    existing = sorted(OUTPUT_V1_DIR.glob("reel_v*.mp4"))
    max_ver = 0
    archived: list[Path] = []
    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    for mp4 in existing:
        m = re.search(r"reel_v(\d+)\.mp4$", mp4.name)
        if m:
            max_ver = max(max_ver, int(m.group(1)))
        dst = OUTPUT_ARCHIVE_DIR / f"{mp4.stem}_{stamp}.mp4"
        shutil.copy2(mp4, dst)
        archived.append(dst)

    next_ver = f"v{max_ver + 1}" if max_ver >= 1 else "v2"
    return archived, next_ver


def splice_video_range(
    base_video: Path,
    patch_video: Path,
    start_sec: float,
    end_sec: float,
    total_duration: float,
    fps: int,
    out_video: Path,
) -> None:
    """Cleanly splices a re-rendered frame range into the existing full video."""
    with tempfile.TemporaryDirectory(prefix="range_splice_") as tmp_str:
        tmp_dir = Path(tmp_str)
        parts: list[Path] = []

        if start_sec > (1.0 / fps):
            pre_mp4 = tmp_dir / "01_pre.mp4"
            res = rm.run_cmd([
                "ffmpeg", "-hide_banner", "-loglevel", "error",
                "-i", str(base_video),
                "-t", f"{start_sec:.4f}",
                "-c:v", "libx264", "-crf", "18", "-preset", "veryfast",
                "-r", str(fps), "-pix_fmt", "yuv420p", "-an",
                "-y", str(pre_mp4),
            ])
            if res.returncode != 0:
                raise RuntimeError(f"Pre-segment trim failed: {res.stderr}")
            parts.append(pre_mp4)

        parts.append(patch_video)

        if end_sec < total_duration - (1.0 / fps):
            post_mp4 = tmp_dir / "03_post.mp4"
            res = rm.run_cmd([
                "ffmpeg", "-hide_banner", "-loglevel", "error",
                "-ss", f"{end_sec:.4f}",
                "-i", str(base_video),
                "-c:v", "libx264", "-crf", "18", "-preset", "veryfast",
                "-r", str(fps), "-pix_fmt", "yuv420p", "-an",
                "-y", str(post_mp4),
            ])
            if res.returncode != 0:
                raise RuntimeError(f"Post-segment trim failed: {res.stderr}")
            parts.append(post_mp4)

        concat_txt = tmp_dir / "concat.txt"
        concat_txt.write_text(
            "\n".join(f"file '{p.as_posix()}'" for p in parts) + "\n",
            encoding="utf-8",
        )
        res = rm.run_cmd([
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-f", "concat", "-safe", "0",
            "-i", str(concat_txt),
            "-c:v", "copy", "-an",
            "-y", str(out_video),
        ])
        if res.returncode != 0:
            raise RuntimeError(f"Range splice concat failed: {res.stderr}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Stage 5: Fast Surgical Revisions")
    parser.add_argument(
        "--mode",
        required=True,
        choices=["audio-only", "subtitles-only", "range"],
        help="Revision mode: audio-only (no video render), subtitles-only (reuse audio), or range (patch frame range)",
    )
    parser.add_argument("--start", type=float, default=None, help="Range mode: start time in sec")
    parser.add_argument("--end", type=float, default=None, help="Range mode: end time in sec")
    parser.add_argument("--version", type=str, default=None, help="Optional explicit version tag (e.g. v2)")
    parser.add_argument("--timeline", type=str, default=str(rm.TIMELINE_PATH), help="Path to timeline.json")
    args = parser.parse_args()

    archived, auto_ver = archive_existing_delivery()
    version_tag = args.version or auto_ver
    if archived:
        print(f"[Archive] Saved {len(archived)} previous export(s) into output/archive/.")

    tl_path = Path(args.timeline).resolve()
    timeline = json.loads(tl_path.read_text(encoding="utf-8"))
    final_mp4 = OUTPUT_V1_DIR / f"reel_{version_tag}.mp4"

    if args.mode == "audio-only":
        print(f"[FastRevise] Audio/SFX-only re-mix -> {final_mp4.relative_to(ROOT_DIR)}")
        if not rm.RENDERED_VIDEO_ONLY.exists():
            raise FileNotFoundError(f"Missing base video: {rm.RENDERED_VIDEO_ONLY}")
        rm.mix_audio_master(timeline, rm.MASTER_AUDIO_WAV)
        thumb = rm.mux_and_attach_thumbnail(rm.RENDERED_VIDEO_ONLY, rm.MASTER_AUDIO_WAV, final_mp4)
        qa = rm.run_automated_qa(final_mp4)

    elif args.mode == "subtitles-only":
        print(f"[FastRevise] Visual/subtitle re-render (reusing master audio) -> {final_mp4.relative_to(ROOT_DIR)}")
        if not rm.MASTER_AUDIO_WAV.exists():
            raise FileNotFoundError(f"Missing master audio: {rm.MASTER_AUDIO_WAV}")
        staged = rm.stage_timeline_for_remotion(timeline)
        rm.render_remotion_video(staged, rm.RENDERED_VIDEO_ONLY)
        thumb = rm.mux_and_attach_thumbnail(rm.RENDERED_VIDEO_ONLY, rm.MASTER_AUDIO_WAV, final_mp4)
        qa = rm.run_automated_qa(final_mp4)

    else:
        if args.start is None or args.end is None or args.end <= args.start:
            raise ValueError("--mode range requires valid --start and --end seconds (end > start).")
        if not rm.RENDERED_VIDEO_ONLY.exists() or not rm.MASTER_AUDIO_WAV.exists():
            raise FileNotFoundError("Range splice requires existing work/rendered_video_only.mp4 and work/master_audio.wav.")

        fps = int(timeline.get("fps", 30))
        dur = float(timeline.get("duration_sec", 0.0))
        start_f = max(0, int(round(args.start * fps)))
        end_f = min(max(0, int(round(dur * fps)) - 1), int(round(args.end * fps)))
        print(f"[FastRevise] Patching frames {start_f}-{end_f} ({args.start:.2f}s..{args.end:.2f}s)...")

        staged = rm.stage_timeline_for_remotion(timeline)
        with tempfile.TemporaryDirectory(prefix="patch_range_") as tmp_str:
            patch_mp4 = Path(tmp_str) / "patch.mp4"
            spliced_mp4 = Path(tmp_str) / "spliced.mp4"
            rm.render_remotion_video(staged, patch_mp4, frame_range=f"{start_f}-{end_f}")
            splice_video_range(
                rm.RENDERED_VIDEO_ONLY,
                patch_mp4,
                start_f / fps,
                (end_f + 1) / fps,
                dur,
                fps,
                spliced_mp4,
            )
            shutil.copy2(spliced_mp4, rm.RENDERED_VIDEO_ONLY)

        thumb = rm.mux_and_attach_thumbnail(rm.RENDERED_VIDEO_ONLY, rm.MASTER_AUDIO_WAV, final_mp4)
        qa = rm.run_automated_qa(final_mp4)

    print("\n=== FAST REVISION COMPLETE ===")
    print(f"  New Export:  {final_mp4.relative_to(ROOT_DIR)}")
    print(f"  Cover Image: {thumb.name if thumb else 'None'}")
    print(f"  QA Status:   {'PASS' if qa['passed'] else 'WARNINGS -> ' + '; '.join(qa['warnings'])}")


if __name__ == "__main__":
    main()
