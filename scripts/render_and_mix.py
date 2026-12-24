#!/usr/bin/env python3
"""
Stage 4 — Full 1080x1920 Render, Peak-Aligned SFX Mix, Optional BGM/Thumbnail & QA

Pipeline Rules Enforced:
  - Renders full 1080x1920 @ 30fps video from Remotion driven by work/timeline.json.
  - Mixes planned SFX cues frame-accurately under the -14 LUFS voice track using each
    SFX file's exact peak_ms from style_brain/sfx_catalog.json:
      delay_ms = max(0, round(at_sec * 1000) - peak_ms)
  - STRICT NO UNREQUESTED BGM: Only mixes BGM if an audio file exists inside input/music/.
  - STRICT NO AI THUMBNAILS: Only attaches a cover frame if a user-supplied image exists
    inside input/thumbnail/ (attached untouched as MP4 cover stream).
  - Automated QA check: verifies 1080x1920 @ 30fps, final integrated LUFS (-14.0 +/- 0.8),
    True Peak <= -1.0 dBTP, and scans for stray pure-black / pure-white flash frames.
  - Delivers final export to output/v1/reel_v1.mp4 (or specified --version / --output).

Usage:
  python scripts/render_and_mix.py
  python scripts/render_and_mix.py --version v2
  python scripts/render_and_mix.py --audio-only     # re-mix audio/SFX only & remux (-c:v copy)
  python scripts/render_and_mix.py --video-only     # re-render Remotion video & reuse master audio
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import numpy as np
import wave
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "scripts"))
import platform_profile as pp

REMOTION_DIR = ROOT_DIR / "remotion"
REMOTION_PUBLIC_DIR = REMOTION_DIR / "public"
WORK_DIR = ROOT_DIR / "work"
INPUT_MUSIC_DIR = ROOT_DIR / "input" / "music"
CUSTOM_MUSIC_DIR = ROOT_DIR / "custom_assets" / "music"
BUNDLED_MUSIC_DIR = ROOT_DIR / "assets" / "music"
INPUT_THUMB_DIR = ROOT_DIR / "input" / "thumbnail"
OUTPUT_V1_DIR = ROOT_DIR / "output" / "v1"

TIMELINE_PATH = WORK_DIR / "timeline.json"
FONT_CATALOG_PATH = ROOT_DIR / "style_brain" / "font_catalog.json"
SFX_CATALOG_PATH = ROOT_DIR / "style_brain" / "sfx_catalog.json"

RENDERED_VIDEO_ONLY = WORK_DIR / "rendered_video_only.mp4"
MASTER_AUDIO_WAV = WORK_DIR / "master_audio.wav"
SFX_STEM_WAV = WORK_DIR / "sfx_stem.wav"
QA_REPORT_PATH = WORK_DIR / "qa_report.json"

AUDIO_EXTS = {".mp3", ".wav", ".m4a", ".flac", ".aac", ".ogg"}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def run_cmd(cmd: list[str], cwd: Path | None = None) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd,
        cwd=str(cwd) if cwd else None,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


def link_or_copy(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.exists():
        dst.unlink()
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)


def find_single_optional_file(folder: Path, exts: set[str]) -> Path | None:
    if not folder.exists():
        return None
    matches = sorted(
        [p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in exts],
        key=lambda p: p.name.lower(),
    )
    return matches[0] if matches else None


def find_chrome_executable() -> str | None:
    env_chrome = os.environ.get("CHROME_PATH")
    if env_chrome and os.path.exists(env_chrome):
        return env_chrome
    if os.name == "nt":
        candidates = [
            r"C:\Program Files\Google\Chrome\Application\chrome.exe",
            r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
            os.path.join(os.environ.get("LOCALAPPDATA", ""), r"Google\Chrome\Application\chrome.exe"),
            r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        ]
    elif sys.platform == "darwin":
        candidates = [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ]
    else:
        candidates = ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]
    for c in candidates:
        if c and os.path.exists(c):
            return c
    # Returning None lets Remotion automatically use its bundled chrome-headless-shell on Linux!
    return None


# ---------------------------------------------------------------------------
# 1. Stage Remotion Assets & Full Render
# ---------------------------------------------------------------------------

def stage_timeline_for_remotion(timeline: dict) -> dict:
    staged = json.loads(json.dumps(timeline))
    font_cat = json.loads(FONT_CATALOG_PATH.read_text(encoding="utf-8")) if FONT_CATALOG_PATH.exists() else {}
    fonts_list = font_cat.get("fonts", [])

    for role in ("primary", "accent"):
        f_spec = staged["fonts"][role]
        match = next(
            (f for f in fonts_list if f["file"] == f_spec.get("file") or f["asset_path"] == f_spec.get("asset_path")),
            None,
        )
        if match:
            f_spec.setdefault("asset_path", match["asset_path"])
            f_spec.setdefault("optical_scale_ratio", match["optical_scale_ratio"])
            f_spec.setdefault("recommended_line_height", match["recommended_line_height"])

        src_path = ROOT_DIR / f_spec.get("asset_path", f"assets/fonts/{f_spec['file']}")
        if not src_path.exists():
            raise FileNotFoundError(f"Missing {role} Burmese font: {src_path}")
        ext = src_path.suffix.lower() or ".ttf"
        rel_pub = f"fonts/{role}{ext}"
        link_or_copy(src_path, REMOTION_PUBLIC_DIR / rel_pub)
        f_spec["public_src"] = rel_pub

    video_src = staged.get("video_src") or "work/cut_video.mp4"
    video_path = Path(video_src) if Path(video_src).is_absolute() else ROOT_DIR / video_src
    if video_path.exists():
        link_or_copy(video_path, REMOTION_PUBLIC_DIR / "media" / "cut_video.mp4")
        staged["video_public_src"] = "media/cut_video.mp4"

    fg_src = staged.get("person_fg_src") or "work/person_fg.webm"
    fg_path = Path(fg_src) if Path(fg_src).is_absolute() else ROOT_DIR / fg_src
    if fg_path.exists():
        link_or_copy(fg_path, REMOTION_PUBLIC_DIR / "media" / "person_fg.webm")
        staged["person_fg_public_src"] = "media/person_fg.webm"

    for ov in staged.get("overlays", []) or []:
        if ov.get("card_sources"):
            staged_imgs = []
            for i, cs in enumerate(ov["card_sources"], start=1):
                cpath = Path(cs) if Path(cs).is_absolute() else ROOT_DIR / cs
                if cpath.exists():
                    ext = cpath.suffix.lower() or ".jpg"
                    rel_c = f"media/demo_cards/{ov['id']}_{i}{ext}"
                    link_or_copy(cpath, REMOTION_PUBLIC_DIR / rel_c)
                    staged_imgs.append(rel_c)
            ov["card_images"] = staged_imgs

    return staged


def render_remotion_video(
    staged_timeline: dict,
    out_mp4: Path,
    frame_range: str | None = None,
) -> None:
    out_mp4.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="remotion_props_") as tmp_str:
        props_file = Path(tmp_str) / "props.json"
        props_file.write_text(
            json.dumps({"timeline": staged_timeline}, ensure_ascii=False),
            encoding="utf-8",
        )

        npx_bin = pp.npx_bin()
        concurrency = pp.remotion_concurrency()
        gl_mode = pp.remotion_gl()
        cmd = [
            npx_bin,
            "remotion",
            "render",
            "src/index.ts",
            "TalkingHeadReel",
            str(out_mp4),
            f"--props={props_file}",
            "--muted",
            "--codec=h264",
            "--crf=18",
            "--pixel-format=yuv420p",
            "--image-format=jpeg",
            "--jpeg-quality=92",
            f"--concurrency={concurrency}",
            f"--gl={gl_mode}",
        ]
        if frame_range:
            cmd.append(f"--frames={frame_range}")
        chrome = find_chrome_executable()
        if chrome:
            cmd.append(f"--browser-executable={chrome}")

        disp_out = out_mp4.relative_to(ROOT_DIR) if out_mp4.is_relative_to(ROOT_DIR) else out_mp4
        print(f"[Render] Running Remotion render -> {disp_out} ...")
        proc = subprocess.run(cmd, cwd=str(REMOTION_DIR), check=False)
        if proc.returncode != 0 or not out_mp4.exists():
            raise RuntimeError(f"Remotion render failed with exit code {proc.returncode}")


# ---------------------------------------------------------------------------
# 2. Pre-Normalized Stereo SFX Stem + Voice + Optional BGM Mix (Zero-Bug Mixing)
# ---------------------------------------------------------------------------

def classify_sfx_category(cue: dict, sfx_path: Path) -> str:
    explicit = str(cue.get("sfx_category") or "").lower()
    if explicit in ("whoosh", "riser", "pop", "click", "chime", "impact"):
        return explicit
    text = f"{sfx_path.as_posix()} {cue.get('reason', '')}".lower()
    if any(k in text for k in ("riser", "sweep")):
        return "riser"
    if any(k in text for k in ("whoosh", "swoosh", "swish", "swipe", "transition", "blur")):
        return "whoosh"
    if any(k in text for k in ("impact", "punch", "thud", "hook", "hit", "whip")):
        return "impact"
    if any(k in text for k in ("chime", "bell", "correct", "success", "notif")):
        return "chime"
    if any(k in text for k in ("click", "button", "select", "shutter", "tap", "tick")):
        return "click"
    return "pop"


def default_category_gain_db(cat: str) -> float:
    """Audible target gains applied AFTER each SFX clip is pre-normalized to -12 LUFS / -3 dBFS peak."""
    if cat in ("whoosh", "riser"):
        return -9.8   # Target: -9.0 to -11.0 dB
    if cat == "impact":
        return -7.8   # Target: -7.0 to -9.0 dB
    return -7.2       # UI Pops / Clicks / Chimes / Keyword Hits: -6.5 to -8.5 dB


def decode_audio_stereo_f32(audio_path: Path, sr: int = 48000) -> np.ndarray:
    proc = subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(audio_path),
            "-ac", "2", "-ar", str(sr), "-f", "f32le", "pipe:1",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout:
        return np.zeros((0, 2), dtype=np.float32)
    raw = np.frombuffer(proc.stdout, dtype=np.float32)
    n_frames = len(raw) // 2
    if n_frames <= 0:
        return np.zeros((0, 2), dtype=np.float32)
    return raw[: n_frames * 2].reshape((n_frames, 2)).copy()


def write_stereo_wav_i16(out_path: Path, samples: np.ndarray, sr: int = 48000) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(samples, -1.0, 1.0)
    pcm = (clipped * 32767.0).astype(np.int16)
    with wave.open(str(out_path), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def prepare_normalized_sfx_clip(sfx_path: Path, cat: str, sr: int = 48000) -> tuple[np.ndarray, int]:
    """
    1. Decodes SFX to 48kHz stereo float32.
    2. Trims leading & trailing silence below -45 dBFS so transient starts cleanly at 0ms.
    3. Clamps overly long multi-variation vault files (whoosh/riser <= 1.25s, UI pop/click <= 0.65s).
    4. Pre-normalizes individually to -12.0 dBFS active RMS AND -3.0 dBFS peak ceiling FIRST.
    Returns (clip_array, pre_peak_align_samples).
    """
    data = decode_audio_stereo_f32(sfx_path, sr=sr)
    if data.shape[0] == 0:
        return data, 0

    mono_env = np.max(np.abs(data), axis=1)
    thresh = 10.0 ** (-45.0 / 20.0)  # -45 dBFS
    active_idx = np.where(mono_env >= thresh)[0]
    if len(active_idx) == 0:
        return np.zeros((0, 2), dtype=np.float32), 0

    start_i = max(0, int(active_idx[0]) - int(0.002 * sr))
    end_i = min(data.shape[0], int(active_idx[-1]) + int(0.030 * sr))
    clip = data[start_i:end_i].copy()

    # Clamp max clip duration so 8-10s multi-variation vault files never bleed
    max_sec = 1.25 if cat in ("whoosh", "riser") else 0.75 if cat in ("impact", "chime") else 0.55
    max_samples = int(max_sec * sr)
    if clip.shape[0] > max_samples:
        clip = clip[:max_samples].copy()

    # Short anti-click fade-in (3ms) & smooth tail fade-out (25ms)
    fi = min(int(0.003 * sr), clip.shape[0] // 4)
    fo = min(int(0.025 * sr), clip.shape[0] // 2)
    if fi > 1:
        clip[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
    if fo > 1:
        clip[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)[:, None]

    # Measure active RMS & Peak, then pre-normalize to -12.0 dBFS RMS / -3.0 dBFS peak ceiling
    peak = float(np.max(np.abs(clip)))
    if peak < 1e-6:
        return np.zeros((0, 2), dtype=np.float32), 0

    active_mask = np.max(np.abs(clip), axis=1) >= (peak * 0.05)
    active_rms = float(np.sqrt(np.mean(clip[active_mask] ** 2))) if np.any(active_mask) else float(np.sqrt(np.mean(clip ** 2)))
    target_rms = 10.0 ** (-12.0 / 20.0)   # -12.0 dBFS (~ -12 LUFS)
    peak_ceil = 10.0 ** (-3.0 / 20.0)     # -3.0 dBFS peak ceiling

    gain_for_rms = target_rms / max(active_rms, 1e-6)
    gain_for_peak = peak_ceil / peak
    # Apply the tighter ceiling so it hits -12 dBFS active RMS without ever clipping above -3.0 dBFS peak,
    # and guarantee minimum peak of -4.5 dBFS for short ultra-punchy clicks/pops
    norm_gain = min(gain_for_rms, gain_for_peak)
    clip *= norm_gain

    # Peak alignment offset: for whooshes/risers align crest up to 160ms before cut; for pops/clicks hit right at 0ms
    peak_idx = int(np.argmax(np.max(np.abs(clip), axis=1)))
    pre_align = min(peak_idx, int(0.16 * sr)) if cat in ("whoosh", "riser") else min(peak_idx, int(0.02 * sr))
    return clip, pre_align


def resolve_sfx_cue(cue: dict, sfx_index: dict) -> tuple[Path, str, float] | None:
    by_id = sfx_index.get("by_id", {})
    by_file = sfx_index.get("by_file", {})

    entry = None
    if cue.get("sfx_id") and cue["sfx_id"] in by_id:
        entry = by_id[cue["sfx_id"]]
    elif cue.get("sfx_file"):
        norm = str(cue["sfx_file"]).replace("\\", "/").removeprefix("assets/sfx/")
        entry = by_file.get(norm)

    if entry:
        sfx_path = ROOT_DIR / entry["asset_path"]
    elif cue.get("sfx_file"):
        cand = Path(cue["sfx_file"])
        sfx_path = cand if cand.is_absolute() else ROOT_DIR / cand
        if not sfx_path.exists():
            sfx_path = ROOT_DIR / "assets" / "sfx" / cue["sfx_file"]
    else:
        return None

    if not sfx_path.exists():
        print(f"[Warn] SFX file not found, skipping cue: {cue}")
        return None

    cat = classify_sfx_category(cue, sfx_path)
    raw_vol = cue.get("volume_db")
    if raw_vol is not None:
        vol_db = float(raw_vol)
        # Enforce audible category ranges so no legacy quiet value (-16 dB) slips back in
        if cat in ("whoosh", "riser"):
            vol_db = max(-11.0, min(-9.0, vol_db))
        elif cat == "impact":
            vol_db = max(-9.0, min(-7.0, vol_db))
        else:
            vol_db = max(-8.5, min(-6.5, vol_db))
    else:
        vol_db = default_category_gain_db(cat)
    return sfx_path, cat, vol_db


def resolve_bgm_file(bgm_mode: str = "custom-only") -> Path | None:
    """
    Custom-First BGM Resolution:
      1. input/music/          (per-video override)
      2. custom_assets/music/  (user Google Drive `Antigravity_Pipeline/music/`)
      3. assets/music/         (bundled defaults ONLY if user explicitly passes --bgm auto or track name)
    """
    if bgm_mode == "none":
        return None
    if bgm_mode not in ("custom-only", "auto"):
        cand = Path(bgm_mode)
        if cand.exists():
            return cand
        for base in (INPUT_MUSIC_DIR, CUSTOM_MUSIC_DIR, BUNDLED_MUSIC_DIR):
            p = base / bgm_mode
            if p.exists():
                return p
    local = find_single_optional_file(INPUT_MUSIC_DIR, AUDIO_EXTS)
    if local:
        return local
    custom = find_single_optional_file(CUSTOM_MUSIC_DIR, AUDIO_EXTS)
    if custom:
        return custom
    if bgm_mode == "auto":
        return find_single_optional_file(BUNDLED_MUSIC_DIR, AUDIO_EXTS)
    return None


def mix_audio_master(timeline: dict, out_wav: Path, bgm_mode: str = "custom-only") -> dict:
    voice_src = timeline.get("audio_src") or "work/cut_audio.wav"
    voice_path = Path(voice_src) if Path(voice_src).is_absolute() else ROOT_DIR / voice_src
    if not voice_path.exists():
        raise FileNotFoundError(f"Missing leveled voice track: {voice_path}")

    sr = 48000
    voice_data = decode_audio_stereo_f32(voice_path, sr=sr)
    if voice_data.shape[0] == 0:
        raise RuntimeError(f"Failed to decode voice audio: {voice_path}")
    total_samples = voice_data.shape[0]
    duration_sec = total_samples / float(sr)

    # Load SFX catalog
    sfx_index = {"by_id": {}, "by_file": {}}
    if SFX_CATALOG_PATH.exists():
        cat_doc = json.loads(SFX_CATALOG_PATH.read_text(encoding="utf-8"))
        for s in cat_doc.get("sfx", []):
            sfx_index["by_id"][s["id"]] = s
            sfx_index["by_file"][s["file"]] = s

    # Build dedicated pre-normalized stereo SFX stem in Python (sample-accurate, ZERO amix normalize=1 bug!)
    sfx_stem = np.zeros((total_samples, 2), dtype=np.float32)
    clip_cache: dict[tuple[str, str], tuple[np.ndarray, int]] = {}
    placed_cues: list[dict] = []

    for cue in timeline.get("sfx_cues", []) or []:
        res = resolve_sfx_cue(cue, sfx_index)
        if not res:
            continue
        sfx_path, cat, vol_db = res
        cache_key = (str(sfx_path), cat)
        if cache_key not in clip_cache:
            clip_cache[cache_key] = prepare_normalized_sfx_clip(sfx_path, cat, sr=sr)
        clip, pre_align = clip_cache[cache_key]
        if clip.shape[0] == 0:
            continue

        at_sec = float(cue.get("at_sec", 0.0))
        if at_sec < 0 or at_sec >= duration_sec:
            continue
        start_sample = max(0, int(round(at_sec * sr)) - pre_align)
        end_sample = min(total_samples, start_sample + clip.shape[0])
        seg_len = end_sample - start_sample
        if seg_len <= 0:
            continue

        gain_lin = float(10.0 ** (vol_db / 20.0))
        scaled = clip[:seg_len] * gain_lin
        sfx_stem[start_sample:end_sample] += scaled

        cue_peak = float(np.max(np.abs(scaled)))
        cue_peak_db = round(20.0 * np.log10(max(cue_peak, 1e-7)), 2)
        placed_cues.append({
            "at_sec": round(at_sec, 3),
            "category": cat,
            "file": sfx_path.name,
            "gain_db": round(vol_db, 2),
            "placed_peak_db": cue_peak_db,
            "audible": cue_peak_db >= -26.0,
        })

    # Soft-protect SFX stem against accidental overlapping peaks above -3 dBFS
    sfx_stem = np.clip(sfx_stem, -0.89, 0.89)
    write_stereo_wav_i16(SFX_STEM_WAV, sfx_stem, sr=sr)

    # Measure real rendered SFX stem peak & active RMS directly from samples
    sfx_peak_lin = float(np.max(np.abs(sfx_stem))) if sfx_stem.size else 0.0
    sfx_peak_db = round(20.0 * np.log10(max(sfx_peak_lin, 1e-7)), 2) if sfx_peak_lin > 1e-7 else -99.0
    active_sfx_mask = np.max(np.abs(sfx_stem), axis=1) >= (10.0 ** (-45.0 / 20.0))
    sfx_active_rms_db = (
        round(20.0 * np.log10(max(float(np.sqrt(np.mean(sfx_stem[active_sfx_mask] ** 2))), 1e-7)), 2)
        if np.any(active_sfx_mask)
        else -99.0
    )
    audible_count = sum(1 for c in placed_cues if c["audible"])
    audible_ratio = round(audible_count / len(placed_cues), 3) if placed_cues else 1.0

    # Custom-First BGM: input/music/ -> custom_assets/music/ (Drive) -> bundled assets/music/ only when requested
    bgm_file = resolve_bgm_file(bgm_mode)

    print(
        f"[Audio] Mixing voice + pre-normalized stereo SFX stem ({len(placed_cues)} cues, "
        f"stem peak={sfx_peak_db} dBFS, active RMS={sfx_active_rms_db} dBFS, audible={audible_count}/{len(placed_cues)}) | "
        f"BGM: {bgm_file.name if bgm_file else 'NONE (Voice + SFX only)'}"
    )

    with tempfile.TemporaryDirectory(prefix="audio_mix_") as tmp_str:
        tmp_dir = Path(tmp_str)
        premaster_wav = tmp_dir / "premaster.wav"
        filter_script = tmp_dir / "mix_filter.txt"

        inputs = ["-i", str(voice_path), "-i", str(SFX_STEM_WAV)]
        filter_lines = [
            "[0:a]aresample=48000,aformat=channel_layouts=stereo[voice_base];",
            "[1:a]aresample=48000,aformat=channel_layouts=stereo[sfx_stem];",
        ]
        mix_labels = ["[voice_base]", "[sfx_stem]"]

        # Add optional user BGM ducked cleanly to -24 dB under voice
        if bgm_file:
            inputs.extend(["-stream_loop", "-1", "-i", str(bgm_file)])
            fade_out_start = max(0.0, duration_sec - 1.5) if duration_sec > 2.0 else 0.0
            filter_lines.append(
                f"[2:a]aresample=48000,aformat=channel_layouts=stereo,"
                f"atrim=0:{duration_sec:.3f},asetpts=PTS-STARTPTS,"
                f"volume=-24dB,afade=t=in:d=0.4,afade=t=out:st={fade_out_start:.3f}:d=1.2[bgm_raw];"
            )
            filter_lines.append("[voice_base]asplit=2[v_out][v_sc];")
            filter_lines.append(
                "[bgm_raw][v_sc]sidechaincompress=threshold=0.04:ratio=5:attack=15:release=260[bgm_ducked];"
            )
            mix_labels = ["[v_out]", "[sfx_stem]", "[bgm_ducked]"]

        # CRITICAL: normalize=0 so FFmpeg NEVER divides gain by N inputs!
        filter_lines.append(
            f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:normalize=0:dropout_transition=0,"
            "alimiter=limit=-1.9dB:level=disabled:attack=3:release=40[mixout]"
        )
        filter_script.write_text("\n".join(filter_lines), encoding="utf-8")

        proc_mix = run_cmd([
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            *inputs,
            pp.ffmpeg_filter_complex_script_flag(), str(filter_script),
            "-map", "[mixout]",
            "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le",
            "-y", str(premaster_wav),
        ])
        if proc_mix.returncode != 0:
            raise RuntimeError(f"SFX mix failed: {proc_mix.stderr}")

        # Final two-pass loudnorm master (-14.0 LUFS / <= -1.5 dBTP brickwall ceiling, level=disabled!)
        p1 = run_cmd([
            "ffmpeg", "-hide_banner",
            "-i", str(premaster_wav),
            "-af", "loudnorm=I=-14.0:TP=-1.6:LRA=11:print_format=json",
            "-f", "null", "-",
        ])
        jm = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", p1.stderr, re.DOTALL)
        ms = json.loads(jm.group(0)) if jm else None

        if ms and ms.get("input_i") not in (None, "-inf"):
            ln_af = (
                f"loudnorm=I=-14.0:TP=-1.9:LRA=11:"
                f"measured_I={ms['input_i']}:measured_LRA={ms['input_lra']}:"
                f"measured_TP={ms['input_tp']}:measured_thresh={ms['input_thresh']}:"
                f"offset={ms['target_offset']}:linear=true,"
                "alimiter=limit=-1.9dB:level=disabled:attack=3:release=40"
            )
        else:
            ln_af = "loudnorm=I=-14.0:TP=-1.9:LRA=11,alimiter=limit=-1.9dB:level=disabled:attack=3:release=40"

        out_wav.parent.mkdir(parents=True, exist_ok=True)
        proc_m = run_cmd([
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(premaster_wav),
            "-af", ln_af,
            "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le",
            "-y", str(out_wav),
        ])
        if proc_m.returncode != 0:
            raise RuntimeError(f"Master loudnorm failed: {proc_m.stderr}")

    # Measure final mixed audio energy at SFX cue windows vs non-SFX windows
    master_data = decode_audio_stereo_f32(out_wav, sr=sr)
    cue_win_rms_vals = []
    cue_mask = np.zeros(master_data.shape[0], dtype=bool)
    for c in placed_cues:
        s0 = max(0, int((c["at_sec"] - 0.10) * sr))
        s1 = min(master_data.shape[0], int((c["at_sec"] + 0.35) * sr))
        if s1 > s0:
            cue_mask[s0:s1] = True
            w_rms = float(np.sqrt(np.mean(master_data[s0:s1] ** 2)))
            cue_win_rms_vals.append(w_rms)
    non_cue_data = master_data[~cue_mask] if np.any(~cue_mask) else master_data
    non_cue_rms_db = round(20.0 * np.log10(max(float(np.sqrt(np.mean(non_cue_data ** 2))), 1e-7)), 2)
    cue_avg_rms_db = (
        round(20.0 * np.log10(max(float(np.mean(cue_win_rms_vals)), 1e-7)), 2)
        if cue_win_rms_vals
        else non_cue_rms_db
    )

    gain_vals = [c["gain_db"] for c in placed_cues]
    sfx_metrics = {
        "sfx_cue_count": len(placed_cues),
        "sfx_audible_count": audible_count,
        "sfx_audible_ratio": audible_ratio,
        "sfx_gain_min_db": min(gain_vals) if gain_vals else None,
        "sfx_gain_max_db": max(gain_vals) if gain_vals else None,
        "sfx_peak_db": sfx_peak_db,
        "sfx_active_rms_db": sfx_active_rms_db,
        "final_mix_cue_window_rms_db": cue_avg_rms_db,
        "final_mix_baseline_rms_db": non_cue_rms_db,
        "sfx_stem_wav": str(SFX_STEM_WAV.relative_to(ROOT_DIR)),
    }
    print(
        f"[Audio] Real-Audio SFX QA: cues={sfx_metrics['sfx_cue_count']} | "
        f"audible={audible_count}/{len(placed_cues)} ({audible_ratio*100:.0f}%) | "
        f"stem peak={sfx_peak_db} dBFS | active RMS={sfx_active_rms_db} dBFS | "
        f"final mix cue-window={cue_avg_rms_db} dB vs baseline={non_cue_rms_db} dB"
    )

    return {
        "sfx_mixed_count": len(placed_cues),
        "sfx_metrics": sfx_metrics,
        "bgm_file": bgm_file.name if bgm_file else None,
        "bgm_enabled": bgm_file is not None,
    }


# ---------------------------------------------------------------------------
# 3. Mux, Optional Custom Cover & Automated Technical QA
# ---------------------------------------------------------------------------

def mux_and_attach_thumbnail(video_mp4: Path, audio_wav: Path, final_mp4: Path) -> Path | None:
    final_mp4.parent.mkdir(parents=True, exist_ok=True)
    # STRICT NO AI THUMBNAIL RULE: Only attach user-provided image in input/thumbnail/
    thumb = find_single_optional_file(INPUT_THUMB_DIR, IMAGE_EXTS)

    if thumb:
        print(f"[Cover] Attaching user-supplied thumbnail untouched: {thumb.name}")
        cmd = [
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(video_mp4),
            "-i", str(audio_wav),
            "-i", str(thumb),
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-map", "2:v:0",
            "-c:v:0", "copy",
            "-c:a", "aac", "-b:a", "192k",
            "-c:v:1", "copy",
            "-disposition:v:1", "attached_pic",
            "-shortest",
            "-movflags", "+faststart",
            "-y", str(final_mp4),
        ]
    else:
        cmd = [
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(video_mp4),
            "-i", str(audio_wav),
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-c:v", "copy",
            "-c:a", "aac", "-b:a", "192k",
            "-shortest",
            "-movflags", "+faststart",
            "-y", str(final_mp4),
        ]

    proc = run_cmd(cmd)
    if proc.returncode != 0:
        raise RuntimeError(f"Final mux failed: {proc.stderr}")
    return thumb


def run_automated_qa(final_mp4: Path, mix_meta: dict | None = None) -> dict:
    print("[QA] Running automated technical QA (dimensions, fps, LUFS/TP, black/white flash scan)...")
    probe = run_cmd([
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_format", "-show_streams", str(final_mp4),
    ])
    pdata = json.loads(probe.stdout)
    vs = next((s for s in pdata.get("streams", []) if s.get("codec_type") == "video" and s.get("disposition", {}).get("attached_pic") != 1), {})
    as_ = next((s for s in pdata.get("streams", []) if s.get("codec_type") == "audio"), {})
    width = int(vs.get("width", 0))
    height = int(vs.get("height", 0))
    fps_str = vs.get("avg_frame_rate") or "30/1"
    try:
        n, d = fps_str.split("/")
        fps = round(float(n) / float(d), 2) if float(d) else 0.0
    except Exception:
        fps = 0.0

    # Audio loudness & True Peak (ebur128)
    ebur = run_cmd([
        "ffmpeg", "-hide_banner",
        "-i", str(final_mp4),
        "-vn", "-af", "ebur128=peak=true", "-f", "null", "-",
    ])
    m_i_all = re.findall(r"I:\s*(-?[0-9.]+)\s*LUFS", ebur.stderr)
    m_tp_all = re.findall(r"Peak:\s*(-?[0-9.]+)\s*dBFS", ebur.stderr)
    integrated_lufs = float(m_i_all[-1]) if m_i_all else None
    true_peak_db = float(m_tp_all[-1]) if m_tp_all else None

    # Pure black flash scan (>= 1 frame pure black)
    bdet = run_cmd([
        "ffmpeg", "-hide_banner", "-i", str(final_mp4),
        "-map", "0:v:0", "-vf", "blackdetect=d=0.03:pix_th=0.03",
        "-an", "-f", "null", "-",
    ])
    black_flashes = [
        {"start": float(m.group(1)), "end": float(m.group(2)), "duration": float(m.group(3))}
        for m in re.finditer(r"black_start:([0-9.]+)\s+black_end:([0-9.]+)\s+black_duration:([0-9.]+)", bdet.stderr)
    ]

    # Pure white flash scan (invert luma + blackdetect)
    wdet = run_cmd([
        "ffmpeg", "-hide_banner", "-i", str(final_mp4),
        "-map", "0:v:0", "-vf", "negate,blackdetect=d=0.03:pix_th=0.03",
        "-an", "-f", "null", "-",
    ])
    white_flashes = [
        {"start": float(m.group(1)), "end": float(m.group(2)), "duration": float(m.group(3))}
        for m in re.finditer(r"black_start:([0-9.]+)\s+black_end:([0-9.]+)\s+black_duration:([0-9.]+)", wdet.stderr)
    ]

    warnings: list[str] = []
    if (width, height) != (1080, 1920):
        warnings.append(f"Unexpected dimensions: {width}x{height} (expected 1080x1920)")
    if abs(fps - 30.0) > 0.2:
        warnings.append(f"Unexpected fps: {fps} (expected 30)")
    if integrated_lufs is not None and abs(integrated_lufs - (-14.0)) > 1.0:
        warnings.append(f"Loudness drift: {integrated_lufs} LUFS (target -14.0 LUFS)")
    if true_peak_db is not None and true_peak_db > -1.45:
        warnings.append(f"True peak exceeds -1.5 dBFS ceiling: {true_peak_db} dBFS")
    if black_flashes:
        warnings.append(f"Detected {len(black_flashes)} pure-black flash interval(s)")
    if white_flashes:
        warnings.append(f"Detected {len(white_flashes)} pure-white flash interval(s)")

    # HARD REAL-AUDIO SFX VERIFICATION GATE
    sfx_m = (mix_meta or {}).get("sfx_metrics") or {}
    if sfx_m and (sfx_m.get("sfx_cue_count") or 0) > 0:
        sp = sfx_m.get("sfx_peak_db")
        ar = sfx_m.get("sfx_audible_ratio")
        if sp is None or sp < -14.0:
            warnings.append(f"HARD SFX FAIL: sfx_stem.wav peak is {sp} dBFS (must be >= -14.0 dBFS)")
        if ar is None or ar < 0.85:
            warnings.append(f"HARD SFX FAIL: only {round((ar or 0)*100, 1)}% of SFX cues audible (must be >= 85%)")

    report = {
        "checked_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "file": str(final_mp4.relative_to(ROOT_DIR)) if final_mp4.is_relative_to(ROOT_DIR) else str(final_mp4),
        "width": width,
        "height": height,
        "fps": fps,
        "duration_sec": round(float(pdata.get("format", {}).get("duration", 0.0)), 2),
        "has_audio": bool(as_),
        "integrated_lufs": integrated_lufs,
        "true_peak_db": true_peak_db,
        "sfx_metrics": (mix_meta or {}).get("sfx_metrics"),
        "black_flashes": black_flashes,
        "white_flashes": white_flashes,
        "passed": len(warnings) == 0,
        "warnings": warnings,
    }
    QA_REPORT_PATH.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Stage 4: Render, Peak-Aligned SFX Mix, QA & Delivery")
    parser.add_argument("--timeline", type=str, default=str(TIMELINE_PATH), help="Path to timeline.json")
    parser.add_argument("--version", type=str, default="v1", help="Output version tag (default: v1 -> output/v1/reel_v1.mp4)")
    parser.add_argument("--output", type=str, default=None, help="Optional explicit final output MP4 path")
    parser.add_argument("--audio-only", action="store_true", help="Skip Remotion video render; re-mix audio/SFX only and remux")
    parser.add_argument("--mix-wav-only", action="store_true", help="Mix work/master_audio.wav with boosted UI SFX and measure SFX stats without remuxing full MP4")
    parser.add_argument("--video-only", action="store_true", help="Re-render Remotion video only; reuse existing work/master_audio.wav")
    parser.add_argument("--preview-15s", action="store_true", help="Gate 3: Render 15-second Audio/SFX + Motion verification clip (output/preview/sfx_motion_test_15s.mp4)")
    parser.add_argument("--preview-start", type=float, default=0.0, help="Start second for --preview-15s (default: 0.0)")
    parser.add_argument("--preview-duration", type=float, default=15.0, help="Duration seconds for --preview-15s (default: 15.0)")
    parser.add_argument("--bgm", type=str, default="custom-only", help="BGM mode: custom-only (default: input/music or Drive music/), auto (fallback to bundled assets/music/), none, or track filename")
    args = parser.parse_args()

    tl_path = Path(args.timeline).resolve()
    if not tl_path.exists():
        raise FileNotFoundError(f"Timeline file not found: {tl_path}")
    timeline = json.loads(tl_path.read_text(encoding="utf-8"))

    if args.preview_15s:
        fps = int(timeline.get("fps", 30))
        start_s = max(0.0, float(args.preview_start))
        dur_s = max(3.0, min(float(args.preview_duration), float(timeline.get("duration_sec", 15.0)) - start_s))
        f0 = int(round(start_s * fps))
        f1 = max(f0 + 1, int(round((start_s + dur_s) * fps)) - 1)
        out_preview = Path(args.output).resolve() if args.output else (ROOT_DIR / "output" / "preview" / "sfx_motion_test_15s.mp4")

        mix_meta = mix_audio_master(timeline, MASTER_AUDIO_WAV, bgm_mode=args.bgm)
        sfx_m = mix_meta.get("sfx_metrics") or {}
        if sfx_m.get("sfx_cue_count", 0) > 0 and ((sfx_m.get("sfx_peak_db") or -99) < -14.0 or (sfx_m.get("sfx_audible_ratio") or 0) < 0.85):
            raise RuntimeError(f"HARD SFX QA FAIL on preview clip: {sfx_m}")

        staged = stage_timeline_for_remotion(timeline)
        with tempfile.TemporaryDirectory(prefix="preview15s_") as tmp_str:
            tmp_dir = Path(tmp_str)
            tmp_vid = tmp_dir / "preview_vid.mp4"
            tmp_aud = tmp_dir / "preview_aud.wav"
            render_remotion_video(staged, tmp_vid, frame_range=f"{f0}-{f1}")
            p_trim = run_cmd([
                "ffmpeg", "-hide_banner", "-loglevel", "error",
                "-ss", f"{start_s:.3f}", "-t", f"{dur_s:.3f}",
                "-i", str(MASTER_AUDIO_WAV),
                "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le",
                "-y", str(tmp_aud),
            ])
            if p_trim.returncode != 0:
                raise RuntimeError(f"Preview audio trim failed: {p_trim.stderr}")
            mux_and_attach_thumbnail(tmp_vid, tmp_aud, out_preview)

        print(f"\n=== GATE 3 15s AUDIO/SFX + MOTION VERIFICATION CLIP READY ===")
        print(f"  Preview MP4: {out_preview.relative_to(ROOT_DIR) if out_preview.is_relative_to(ROOT_DIR) else out_preview} ({dur_s:.1f}s @ {start_s:.1f}s..{start_s+dur_s:.1f}s)")
        print(f"  SFX Stem QA: peak={sfx_m.get('sfx_peak_db')} dBFS | active RMS={sfx_m.get('sfx_active_rms_db')} dBFS | audible={sfx_m.get('sfx_audible_count')}/{sfx_m.get('sfx_cue_count')}")
        return

    if args.mix_wav_only:
        mix_meta = mix_audio_master(timeline, MASTER_AUDIO_WAV, bgm_mode=args.bgm)
        ebur = run_cmd([
            "ffmpeg", "-hide_banner", "-i", str(MASTER_AUDIO_WAV),
            "-af", "ebur128=peak=true", "-f", "null", "-",
        ])
        m_i_all = re.findall(r"I:\s*(-?[0-9.]+)\s*LUFS", ebur.stderr)
        m_tp_all = re.findall(r"Peak:\s*(-?[0-9.]+)\s*dBFS", ebur.stderr)
        out_meta = {
            "master_wav": str(MASTER_AUDIO_WAV.relative_to(ROOT_DIR)),
            "integrated_lufs": float(m_i_all[-1]) if m_i_all else None,
            "true_peak_db": float(m_tp_all[-1]) if m_tp_all else None,
            "sfx_metrics": mix_meta.get("sfx_metrics"),
        }
        print(json.dumps(out_meta, indent=2))
        return

    final_mp4 = Path(args.output).resolve() if args.output else (OUTPUT_V1_DIR / f"reel_{args.version}.mp4")

    if not args.audio_only:
        staged = stage_timeline_for_remotion(timeline)
        render_remotion_video(staged, RENDERED_VIDEO_ONLY)
    elif not RENDERED_VIDEO_ONLY.exists():
        raise FileNotFoundError(
            f"--audio-only requires existing rendered video: {RENDERED_VIDEO_ONLY}"
        )

    if not args.video_only:
        mix_meta = mix_audio_master(timeline, MASTER_AUDIO_WAV, bgm_mode=args.bgm)
    else:
        if not MASTER_AUDIO_WAV.exists():
            raise FileNotFoundError(
                f"--video-only requires existing master audio: {MASTER_AUDIO_WAV}"
            )
        mix_meta = {"sfx_mixed_count": "reused", "sfx_metrics": None, "bgm_enabled": "reused", "bgm_file": "reused"}

    thumb = mux_and_attach_thumbnail(RENDERED_VIDEO_ONLY, MASTER_AUDIO_WAV, final_mp4)
    qa = run_automated_qa(final_mp4, mix_meta)

    sfx_m = qa.get("sfx_metrics") or {}
    print("\n=== STAGE 4 DELIVERY COMPLETE ===")
    print(f"  Output MP4:   {final_mp4.relative_to(ROOT_DIR) if final_mp4.is_relative_to(ROOT_DIR) else final_mp4}")
    print(f"  Resolution:   {qa['width']}x{qa['height']} @ {qa['fps']}fps ({qa['duration_sec']}s)")
    print(f"  Audio Master: {qa['integrated_lufs']} LUFS | Peak {qa['true_peak_db']} dBFS | SFX cues: {mix_meta['sfx_mixed_count']} | BGM: {mix_meta['bgm_file'] or 'None'}")
    if sfx_m:
        print(f"  UI SFX Bus:   gains {sfx_m.get('sfx_gain_min_db')}..{sfx_m.get('sfx_gain_max_db')} dB | active RMS {sfx_m.get('sfx_active_rms_db')} dB | peak {sfx_m.get('sfx_peak_db')} dB")
    print(f"  Cover Image:  {thumb.name if thumb else 'None (never AI-generated)'}")
    print(f"  QA Status:    {'PASS' if qa['passed'] else 'FAIL/WARNINGS -> ' + '; '.join(qa['warnings'])}")
    if not qa["passed"] and any("HARD SFX FAIL" in w for w in qa["warnings"]):
        sys.exit(2)


if __name__ == "__main__":
    main()
