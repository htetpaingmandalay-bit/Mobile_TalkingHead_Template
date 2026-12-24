#!/usr/bin/env python3
"""
Stage 1 Ingest, Dead-Air Cut, Voice Leveling (-14 LUFS) & Burmese Transcription (Gate 1)

Workflow:
  1. Finds the single raw video inside input/ (ignoring input/thumbnail/ and input/music/).
  2. Runs FFmpeg silencedetect to remove dead-air gaps (>0.35s default) while keeping
     natural ~110ms speech padding and zero-drift 10ms audio crossfades at every splice.
  3. Applies clean voice EQ (80Hz high-pass) + two-pass FFmpeg loudnorm (-14 LUFS, -1.0 dBTP),
     writing work/cut_video.mp4 and work/cut_audio.wav.
  4. Transcribes to Burmese Unicode (UTF-8):
       - Local zero-cost first: faster-whisper (CPU int8) -> openai-whisper
       - Optional Gemini Free API cleanup (or direct audio transcription fallback)
         when GEMINI_API_KEY is set in .env (works via google-genai OR stdlib REST).
  5. Writes work/transcript_gate1.json + human-readable work/transcript_gate1.txt.
  6. Use --sync-edits after editing work/transcript_gate1.txt at Gate 1 to merge
     spelling fixes and *emphasis* keywords back into work/transcript_gate1.json
     without re-cutting the video.

Usage:
  python scripts/ingest_and_cut.py
  python scripts/ingest_and_cut.py --silence-db -32 --min-silence 0.35 --pad-ms 110
  python scripts/ingest_and_cut.py --sync-edits
"""

from __future__ import annotations

import argparse
import base64
import json
import math
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "scripts"))
import platform_profile as pp

INPUT_DIR = ROOT_DIR / "input"
WORK_DIR = ROOT_DIR / "work"
ENV_PATH = ROOT_DIR / ".env"

CUT_VIDEO_PATH = WORK_DIR / "cut_video.mp4"
CUT_AUDIO_PATH = WORK_DIR / "cut_audio.wav"
CUT_MAP_PATH = WORK_DIR / "cut_map.json"
TRANSCRIPT_JSON_PATH = WORK_DIR / "transcript_gate1.json"
TRANSCRIPT_TXT_PATH = WORK_DIR / "transcript_gate1.txt"

VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".m4v", ".webm"}
IGNORED_INPUT_SUBDIRS = {"thumbnail", "music"}


# ---------------------------------------------------------------------------
# Utilities & .env Loading
# ---------------------------------------------------------------------------

def load_dotenv_file(env_path: Path = ENV_PATH) -> None:
    if not env_path.exists():
        return
    try:
        from dotenv import load_dotenv  # type: ignore
        load_dotenv(dotenv_path=env_path, override=False)
        return
    except Exception:
        pass
    for raw_line in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip().strip('"').strip("'")
        if k and k not in os.environ:
            os.environ[k] = v


def run_cmd(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


def format_ts(sec: float) -> str:
    sec = max(0.0, sec)
    m = int(sec // 60)
    s = sec - m * 60
    return f"{m:02d}:{s:05.2f}"


def parse_ts(ts_str: str) -> float:
    m, s = ts_str.strip().split(":")
    return round(int(m) * 60 + float(s), 3)


def looks_like_zawgyi(text: str) -> bool:
    """Quick heuristic check to warn if user accidentally pasted Zawgyi text."""
    # Common Zawgyi-only codepoints / visual-order markers
    zawgyi_markers = re.compile(r"[\u1060-\u1097\u103b\u103d]\u1031|\u1031[\u1000-\u1021]\u1039|\u103a\u1037\u103a|\u107e|\u107f|\u1080|\u1081|\u1082|\u1083|\u1084")
    return bool(zawgyi_markers.search(text))


# ---------------------------------------------------------------------------
# 1. Source Video Discovery & Probing
# ---------------------------------------------------------------------------

def find_input_video(explicit_input: str | None = None) -> Path:
    if explicit_input:
        p = Path(explicit_input).resolve()
        if not p.exists():
            raise FileNotFoundError(f"Input video not found: {p}")
        return p

    if not INPUT_DIR.exists():
        raise FileNotFoundError(f"Input directory not found: {INPUT_DIR}")

    candidates = [
        p
        for p in sorted(INPUT_DIR.iterdir(), key=lambda x: x.name.lower())
        if p.is_file()
        and p.suffix.lower() in VIDEO_EXTS
        and p.name.lower() not in IGNORED_INPUT_SUBDIRS
    ]

    if len(candidates) == 0:
        raise FileNotFoundError(
            "No raw video (.mp4/.mov) found directly inside input/. "
            "Drop a single talking-head video into input/ (ignoring input/thumbnail/ and input/music/)."
        )
    if len(candidates) > 1:
        names = ", ".join(c.name for c in candidates)
        raise RuntimeError(
            f"Found {len(candidates)} videos in input/ ({names}). "
            "Keep a single raw video in input/ or specify --input <path>."
        )
    return candidates[0]


def probe_media(video_path: Path) -> dict:
    proc = run_cmd([
        "ffprobe",
        "-v", "error",
        "-print_format", "json",
        "-show_format",
        "-show_streams",
        str(video_path),
    ])
    if proc.returncode != 0:
        raise RuntimeError(f"ffprobe failed: {proc.stderr}")

    data = json.loads(proc.stdout)
    fmt = data.get("format", {})
    streams = data.get("streams", [])
    vs = next((s for s in streams if s.get("codec_type") == "video"), None)
    as_ = next((s for s in streams if s.get("codec_type") == "audio"), None)
    if not vs:
        raise RuntimeError("No video stream found in input file.")
    if not as_:
        raise RuntimeError("No audio stream found in input file (talking-head audio required).")

    duration = float(fmt.get("duration") or vs.get("duration") or 0.0)
    fps_str = vs.get("avg_frame_rate") or vs.get("r_frame_rate") or "30/1"
    try:
        n, d = fps_str.split("/")
        fps = round(float(n) / float(d), 3) if float(d) else 30.0
    except Exception:
        fps = 30.0

    return {
        "duration_sec": round(duration, 3),
        "width": int(vs.get("width", 0)),
        "height": int(vs.get("height", 0)),
        "fps": fps,
        "video_codec": vs.get("codec_name"),
        "audio_codec": as_.get("codec_name"),
        "audio_sample_rate": int(as_.get("sample_rate", 48000)),
    }


# ---------------------------------------------------------------------------
# 2. Tight Dead-Air Detection & Speech Segment Planning
# ---------------------------------------------------------------------------

def detect_speech_segments(
    video_path: Path,
    duration: float,
    silence_db: float,
    min_silence_sec: float,
    pad_ms: int,
    highpass_hz: int,
    target_fps: int,
) -> tuple[list[tuple[float, float]], list[tuple[float, float]]]:
    """
    Runs FFmpeg silencedetect (after 80Hz high-pass so room rumble doesn't mask silence),
    inverts silence spans into speech segments, adds natural padding (~110ms),
    merges overlapping segments, and snaps boundaries to the target CFR frame grid.
    """
    proc = run_cmd([
        "ffmpeg",
        "-hide_banner",
        "-i", str(video_path),
        "-vn",
        "-af", f"highpass=f={highpass_hz},silencedetect=noise={silence_db}dB:d={min_silence_sec}",
        "-f", "null",
        "-",
    ])

    silences: list[tuple[float, float]] = []
    cur_start: float | None = None

    for line in proc.stderr.splitlines():
        m_start = re.search(r"silence_start:\s*([0-9.]+)", line)
        if m_start:
            cur_start = float(m_start.group(1))
            continue
        m_end = re.search(r"silence_end:\s*([0-9.]+)", line)
        if m_end:
            end_t = float(m_end.group(1))
            start_t = cur_start if cur_start is not None else 0.0
            silences.append((max(0.0, start_t), min(duration, end_t)))
            cur_start = None

    if cur_start is not None:
        silences.append((max(0.0, cur_start), duration))

    # Invert silences into raw speech spans
    raw_speech: list[tuple[float, float]] = []
    cursor = 0.0
    for s_start, s_end in silences:
        if s_start > cursor + 0.02:
            raw_speech.append((cursor, s_start))
        cursor = max(cursor, s_end)
    if duration > cursor + 0.02:
        raw_speech.append((cursor, duration))

    if not raw_speech:
        raw_speech = [(0.0, duration)]

    # Apply natural speech padding and merge close segments
    pad_sec = pad_ms / 1000.0
    padded: list[tuple[float, float]] = []
    for s, e in raw_speech:
        ps = max(0.0, s - pad_sec)
        pe = min(duration, e + pad_sec)
        if padded and ps <= padded[-1][1] + 0.06:
            padded[-1] = (padded[-1][0], max(padded[-1][1], pe))
        else:
            padded.append((ps, pe))

    # Snap cleanly to frame grid so cuts are frame-clean (zero stray frames)
    frame_dur = 1.0 / target_fps
    snapped: list[tuple[float, float]] = []
    for s, e in padded:
        fs = round(math.floor(s / frame_dur) * frame_dur, 4)
        fe = round(min(duration, math.ceil(e / frame_dur) * frame_dur), 4)
        if fe - fs < 0.08:
            continue
        if snapped and fs <= snapped[-1][1] + (2 * frame_dur):
            snapped[-1] = (snapped[-1][0], max(snapped[-1][1], fe))
        else:
            snapped.append((fs, fe))

    if not snapped:
        snapped = [(0.0, round(duration, 4))]

    return snapped, silences


# ---------------------------------------------------------------------------
# 3. Zero-Drift 10ms Crossfade Cutting + Two-Pass -14 LUFS Voice Leveling
# ---------------------------------------------------------------------------

def cut_and_level_media(
    video_path: Path,
    segments: list[tuple[float, float]],
    duration: float,
    xfade_ms: int,
    highpass_hz: int,
    target_lufs: float,
    target_tp: float,
    target_fps: int,
) -> dict:
    """
    Cuts video and audio to the speech segments with zero-drift audio crossfades
    (each interior audio boundary extends by xfade/2 so acrossfade preserves exact
    video timeline length), then runs clean 80Hz HPF + two-pass loudnorm (-14 LUFS).
    """
    WORK_DIR.mkdir(parents=True, exist_ok=True)
    xfade_sec = max(0.0, xfade_ms / 1000.0)
    half_xf = xfade_sec / 2.0
    n = len(segments)

    with tempfile.TemporaryDirectory(prefix="ingest_cut_") as tmp_str:
        tmp_dir = Path(tmp_str)
        raw_cut_video = tmp_dir / "video_only.mp4"
        raw_cut_audio = tmp_dir / "audio_spliced.wav"
        v_filter_file = tmp_dir / "video_filter.txt"
        a_filter_file = tmp_dir / "audio_filter.txt"

        # A. Video concat filtergraph (frame-clean CFR)
        v_lines: list[str] = []
        v_labels: list[str] = []
        for idx, (s, e) in enumerate(segments):
            v_lines.append(
                f"[0:v]trim=start={s:.4f}:end={e:.4f},setpts=PTS-STARTPTS[v{idx}];"
            )
            v_labels.append(f"[v{idx}]")

        if n == 1:
            v_lines.append(f"[v0]fps={target_fps},format=yuv420p[vout]")
        else:
            v_lines.append(
                f"{''.join(v_labels)}concat=n={n}:v=1:a=0,fps={target_fps},format=yuv420p[vout]"
            )
        v_filter_file.write_text("\n".join(v_lines), encoding="utf-8")

        # B. Audio splice filtergraph with zero-drift acrossfades
        a_lines: list[str] = []
        for idx, (s, e) in enumerate(segments):
            a_s = max(0.0, s - (half_xf if idx > 0 else 0.0))
            a_e = min(duration, e + (half_xf if idx < n - 1 else 0.0))
            a_lines.append(
                f"[0:a]atrim=start={a_s:.4f}:end={a_e:.4f},asetpts=PTS-STARTPTS[a{idx}];"
            )

        if n == 1:
            a_lines.append(f"[a0]highpass=f={highpass_hz}[aout]")
        elif xfade_sec > 0:
            prev_lbl = "a0"
            for idx in range(1, n):
                out_lbl = "amerged" if idx == n - 1 else f"ax{idx}"
                a_lines.append(
                    f"[{prev_lbl}][a{idx}]acrossfade=d={xfade_sec:.4f}:c1=tri:c2=tri[{out_lbl}];"
                )
                prev_lbl = out_lbl
            a_lines.append(f"[amerged]highpass=f={highpass_hz}[aout]")
        else:
            a_labels = "".join(f"[a{i}]" for i in range(n))
            a_lines.append(f"{a_labels}concat=n={n}:v=0:a=1,highpass=f={highpass_hz}[aout]")

        a_filter_file.write_text("\n".join(a_lines), encoding="utf-8")

        fc_flag = pp.ffmpeg_filter_complex_script_flag()

        print(f"[Cut] Rendering spliced video ({n} speech segment(s), {target_fps}fps CFR)...")
        proc_v = run_cmd([
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(video_path),
            fc_flag, str(v_filter_file),
            "-map", "[vout]",
            "-an",
            "-c:v", "libx264", "-crf", "18", "-preset", "veryfast",
            "-movflags", "+faststart",
            "-y", str(raw_cut_video),
        ])
        if proc_v.returncode != 0:
            raise RuntimeError(f"Video cut failed: {proc_v.stderr}")

        print(f"[Audio] Splicing voice with {xfade_ms}ms zero-drift crossfades + {highpass_hz}Hz high-pass...")
        proc_a = run_cmd([
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(video_path),
            fc_flag, str(a_filter_file),
            "-map", "[aout]",
            "-vn",
            "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le",
            "-y", str(raw_cut_audio),
        ])
        if proc_a.returncode != 0:
            raise RuntimeError(f"Audio splice failed: {proc_a.stderr}")

        # C. Two-pass loudnorm to -14 LUFS / -1.0 dBTP
        print(f"[Audio] Measuring voice loudness (pass 1 -> target {target_lufs} LUFS, TP {target_tp} dB)...")
        ln_pass1 = run_cmd([
            "ffmpeg", "-hide_banner",
            "-i", str(raw_cut_audio),
            "-af", f"loudnorm=I={target_lufs}:TP={target_tp}:LRA=11:print_format=json",
            "-f", "null", "-",
        ])
        json_match = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", ln_pass1.stderr, re.DOTALL)
        measured_stats = None
        if json_match:
            try:
                measured_stats = json.loads(json_match.group(0))
            except Exception:
                measured_stats = None

        if measured_stats and measured_stats.get("input_i") not in (None, "-inf"):
            ln_filter = (
                f"loudnorm=I={target_lufs}:TP={target_tp}:LRA=11:"
                f"measured_I={measured_stats['input_i']}:"
                f"measured_LRA={measured_stats['input_lra']}:"
                f"measured_TP={measured_stats['input_tp']}:"
                f"measured_thresh={measured_stats['input_thresh']}:"
                f"offset={measured_stats['target_offset']}:"
                f"linear=true:print_format=summary"
            )
        else:
            ln_filter = f"loudnorm=I={target_lufs}:TP={target_tp}:LRA=11"

        print("[Audio] Applying two-pass voice leveling -> work/cut_audio.wav ...")
        proc_ln = run_cmd([
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(raw_cut_audio),
            "-af", ln_filter,
            "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le",
            "-y", str(CUT_AUDIO_PATH),
        ])
        if proc_ln.returncode != 0:
            raise RuntimeError(f"Loudnorm pass 2 failed: {proc_ln.stderr}")

        # D. Mux video + leveled audio into work/cut_video.mp4
        print("[Mux] Writing work/cut_video.mp4 ...")
        proc_mux = run_cmd([
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(raw_cut_video),
            "-i", str(CUT_AUDIO_PATH),
            "-map", "0:v:0", "-map", "1:a:0",
            "-c:v", "copy",
            "-c:a", "aac", "-b:a", "192k",
            "-shortest",
            "-movflags", "+faststart",
            "-y", str(CUT_VIDEO_PATH),
        ])
        if proc_mux.returncode != 0:
            raise RuntimeError(f"Muxing cut_video.mp4 failed: {proc_mux.stderr}")

    cut_meta = probe_media(CUT_VIDEO_PATH)
    return {
        "cut_duration_sec": cut_meta["duration_sec"],
        "measured_input_lufs": measured_stats.get("input_i") if measured_stats else None,
        "target_lufs": target_lufs,
        "target_tp_db": target_tp,
    }


# ---------------------------------------------------------------------------
# 4. Burmese Unicode Transcription (Local Whisper First + Optional Gemini API)
# ---------------------------------------------------------------------------

def transcribe_with_faster_whisper(audio_path: Path, model_size: str) -> list[dict] | None:
    try:
        from faster_whisper import WhisperModel  # type: ignore
    except ImportError:
        return None

    print(f"[Transcribe] Running local faster-whisper ({model_size}, CPU int8, language='my')...")
    model = WhisperModel(model_size, device="cpu", compute_type="int8")
    segments_iter, _info = model.transcribe(
        str(audio_path),
        language="my",
        word_timestamps=True,
        vad_filter=False,
    )
    results: list[dict] = []
    for idx, seg in enumerate(segments_iter, start=1):
        words = []
        if seg.words:
            for w in seg.words:
                w_text = (w.word or "").strip()
                if w_text:
                    words.append({
                        "word": w_text,
                        "start": round(float(w.start), 2),
                        "end": round(float(w.end), 2),
                    })
        results.append({
            "id": idx,
            "start": round(float(seg.start), 2),
            "end": round(float(seg.end), 2),
            "text": (seg.text or "").strip(),
            "emphasis_words": [],
            "words": words,
        })
    return results


def transcribe_with_openai_whisper(audio_path: Path, model_size: str) -> list[dict] | None:
    try:
        import whisper  # type: ignore
    except ImportError:
        return None

    print(f"[Transcribe] Running local openai-whisper ({model_size}, language='my')...")
    model = whisper.load_model(model_size)
    out = model.transcribe(str(audio_path), language="my", word_timestamps=True)
    results: list[dict] = []
    for idx, seg in enumerate(out.get("segments", []), start=1):
        words = []
        for w in seg.get("words", []) or []:
            w_text = (w.get("word") or "").strip()
            if w_text:
                words.append({
                    "word": w_text,
                    "start": round(float(w.get("start", seg["start"])), 2),
                    "end": round(float(w.get("end", seg["end"])), 2),
                })
        results.append({
            "id": idx,
            "start": round(float(seg["start"]), 2),
            "end": round(float(seg["end"]), 2),
            "text": (seg.get("text") or "").strip(),
            "emphasis_words": [],
            "words": words,
        })
    return results


def _call_gemini_rest(api_key: str, parts: list[dict], model: str | None = None) -> tuple[str, str]:
    """
    Zero-dependency Gemini API call using Python stdlib urllib.
    Prioritizes high-accuracy multimodal / transcription models (NEVER silently
    downgrades to low-accuracy flash-lite).
    """
    env_model = os.environ.get("GEMINI_MODEL", "").strip()
    candidates = [
        m
        for m in [
            model,
            env_model,
            "gemini-3-flash-preview",
            "gemini-3.5-transcribe",
            "gemini-3.5-flash",
            "gemini-pro-latest",
        ]
        if m
    ]
    seen: list[str] = []
    for c in candidates:
        if c not in seen:
            seen.append(c)

    payload = {
        "contents": [{"parts": parts}],
        "generationConfig": {
            "temperature": 0.05,
            "responseMimeType": "application/json",
        },
    }
    body_bytes = json.dumps(payload).encode("utf-8")
    last_err: Exception | None = None

    for cand in seen:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{cand}:generateContent?key={api_key}"
        req = urllib.request.Request(
            url,
            data=body_bytes,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=150) as resp:
                body = json.loads(resp.read().decode("utf-8"))
            candidates_out = body.get("candidates") or []
            if not candidates_out:
                raise RuntimeError(f"Gemini returned no candidates: {body}")
            text_parts = candidates_out[0].get("content", {}).get("parts", [])
            return "".join(p.get("text", "") for p in text_parts).strip(), cand
        except urllib.error.HTTPError as err:
            err_body = err.read().decode("utf-8", errors="replace")[:300]
            last_err = RuntimeError(f"HTTP {err.code} on {cand}: {err_body}")
            if err.code in (400, 404, 429, 500, 503):
                print(f"[Gemini] {cand} unavailable (HTTP {err.code}); trying next high-accuracy model...")
                continue
            raise last_err
        except Exception as err:
            last_err = err
            print(f"[Gemini] {cand} failed ({err}); trying next high-accuracy model...")
            continue

    raise last_err or RuntimeError("All high-accuracy Gemini transcription models failed (refusing silent downgrade).")


def extract_visual_context_sheet(video_path: Path, duration_sec: float, out_jpg: Path) -> bool:
    """
    Extracts a lightweight 16-frame (4x4) JPEG contact sheet from work/cut_video.mp4
    so Gemini multimodal transcription can visually read on-screen English tech names,
    UI labels, and numbers (e.g. model names, pricing, laptop demos) alongside the audio.
    """
    if not video_path.exists() or duration_sec <= 0.5:
        return False
    fps_sample = max(0.15, min(1.0, 16.0 / max(duration_sec, 1.0)))
    vf = (
        f"fps={fps_sample:.4f},"
        "scale=360:640:force_original_aspect_ratio=decrease,"
        "pad=360:640:(ow-iw)/2:(oh-ih)/2:color=#0b0e14,"
        "tile=4x4:padding=4:margin=4:color=#0b0e14"
    )
    res = run_cmd([
        "ffmpeg", "-hide_banner", "-loglevel", "error",
        "-i", str(video_path),
        "-vf", vf,
        "-frames:v", "1",
        "-q:v", "4",
        "-y", str(out_jpg),
    ])
    return res.returncode == 0 and out_jpg.exists()


def load_optional_vocabulary() -> str:
    vocab_path = WORK_DIR / "vocabulary.txt"
    if vocab_path.exists():
        return vocab_path.read_text(encoding="utf-8", errors="replace").strip()
    return ""


def gemini_polish_burmese_segments(api_key: str, segments: list[dict]) -> tuple[list[dict], str]:
    """Optional Gemini API cleanup for Burmese Unicode spelling & tone markers."""
    print("[Gemini] Polishing Burmese Unicode spelling & suggesting emphasis_words...")
    compact = [{"id": s["id"], "start": s["start"], "end": s["end"], "text": s["text"]} for s in segments]
    vocab = load_optional_vocabulary()
    vocab_note = f"\nCustom vocabulary / exact spellings: {vocab}\n" if vocab else ""
    prompt = (
        "You are an expert native Burmese video copyeditor fluent in modern English tech terminology. "
        "Fix Burmese Unicode spelling, tone markers (့, း, ်), stacked consonants, natural compound spacing "
        "(write natural Burmese like ကျွန်တော်တို့, မဟုတ်ဘူး, ရှိလား — NOT fragmented spaces between every syllable), "
        "and accurate English tech loanwords in each segment below.\n"
        "STRICT RULES: Output valid Burmese Unicode (UTF-8, NEVER Zawgyi). "
        "Keep exact segment id, start, and end timestamps unchanged. "
        "Also suggest 0-2 short hero keywords per segment in emphasis_words (must appear verbatim in text). "
        f"{vocab_note}"
        "Return JSON: {\"segments\": [{\"id\": 1, \"text\": \"...\", \"emphasis_words\": [\"...\"]}]}.\n\n"
        f"INPUT:\n{json.dumps(compact, ensure_ascii=False)}"
    )
    raw, used_model = _call_gemini_rest(api_key, [{"text": prompt}])
    parsed = json.loads(raw)
    by_id = {item["id"]: item for item in parsed.get("segments", [])}
    for seg in segments:
        fix = by_id.get(seg["id"])
        if fix and fix.get("text"):
            seg["text"] = str(fix["text"]).strip()
            if isinstance(fix.get("emphasis_words"), list):
                seg["emphasis_words"] = [str(w).strip() for w in fix["emphasis_words"] if str(w).strip()]
    return segments, used_model


def gemini_transcribe_audio_direct(
    api_key: str,
    audio_path: Path,
    duration_sec: float,
    video_path: Path | None = None,
) -> tuple[list[dict], str]:
    """
    High-accuracy multimodal Burmese Unicode transcription via Gemini API.
    Sends BOTH the clean leveled voice audio (cut_audio.wav -> 64k MP3) AND a compact
    16-frame visual context sheet from cut_video.mp4 so on-screen English tech/brand
    names and numbers are read accurately instead of guessed phonetically.
    """
    print("[Gemini] Transcribing cut_audio.wav (+ visual frame context) via high-accuracy Gemini multimodal...")
    parts: list[dict] = []

    with tempfile.TemporaryDirectory(prefix="gem_audio_") as tmp_str:
        tmp_dir = Path(tmp_str)
        mp3_path = tmp_dir / "voice.mp3"
        run_cmd([
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(audio_path),
            "-ac", "1", "-ar", "16000", "-b:a", "64k",
            "-y", str(mp3_path),
        ])
        b64_audio = base64.b64encode(mp3_path.read_bytes()).decode("ascii")
        parts.append({"inline_data": {"mime_type": "audio/mp3", "data": b64_audio}})

        has_visual = False
        if video_path and video_path.exists():
            sheet_jpg = tmp_dir / "visual_context.jpg"
            if extract_visual_context_sheet(video_path, duration_sec, sheet_jpg):
                b64_img = base64.b64encode(sheet_jpg.read_bytes()).decode("ascii")
                parts.append({"inline_data": {"mime_type": "image/jpeg", "data": b64_img}})
                has_visual = True
                print(f"[Gemini] Attached 4x4 visual context sheet ({sheet_jpg.stat().st_size // 1024} KB) for on-screen term grounding.")

    vocab = load_optional_vocabulary()
    vocab_note = f"\nKnown domain terms / exact spellings to preserve when spoken: {vocab}\n" if vocab else ""
    visual_note = (
        "An image contact sheet of frames from the video is also attached — inspect any laptop/phone "
        "screens, UI labels, model names, and numbers shown on screen to spell every spoken English "
        "tech/brand term with 100% accuracy (do NOT phonetically guess terms visible on screen).\n"
        if has_visual
        else ""
    )

    prompt = (
        f"You are a native Myanmar (Burmese) transcriber and bilingual English tech editor.\n"
        f"Listen carefully to this {duration_sec:.2f}-second Burmese talking-head voice recording and transcribe "
        "EVERY spoken word verbatim with ZERO spelling errors.\n"
        f"{visual_note}"
        f"{vocab_note}"
        "STRICT RULES:\n"
        "1. Use strictly valid Burmese Unicode (UTF-8, NEVER Zawgyi) with accurate Burmese spelling, "
        "tone markers (့, း, ်), and natural Burmese compound spacing (write natural Burmese words like "
        "ကျွန်တော်တို့, မဟုတ်ဘူး, ရှိလား, ဆွဲတဲ့အခါ, ရောက်လာတာ — NEVER put spaces between every single syllable).\n"
        "2. Preserve spoken English tech terms in clean English spelling (e.g., Google Flow, credit, video, "
        "model, download, 4K, upscale, third-party website, account, TikTok bio, Telegram, etc. — only transcribe "
        "exact words actually spoken).\n"
        "3. Split into clean, readable TikTok caption segments of roughly 2.0 to 4.0 seconds each, covering the "
        f"entire audio from 0.00s to {duration_sec:.2f}s with accurate start/end timestamps aligned to speech.\n"
        "4. For each segment, pick 0-2 short emphasis_words (exact verbatim substrings from text) suitable for "
        "Dual-Font Accent styling.\n"
        "Return strict JSON only:\n"
        "{\"segments\": [{\"id\": 1, \"start\": 0.0, \"end\": 2.6, \"text\": \"...\", \"emphasis_words\": [\"...\"]}]}"
    )
    parts.append({"text": prompt})

    raw, used_model = _call_gemini_rest(api_key, parts)
    parsed = json.loads(raw)
    results: list[dict] = []
    for idx, item in enumerate(parsed.get("segments", []), start=1):
        s_t = round(max(0.0, float(item.get("start", 0.0))), 2)
        e_t = round(min(duration_sec, float(item.get("end", s_t + 2.0))), 2)
        text = str(item.get("text", "")).strip()
        emph = [str(w).strip() for w in (item.get("emphasis_words") or []) if str(w).strip()]
        results.append({
            "id": idx,
            "start": s_t,
            "end": max(s_t + 0.1, e_t),
            "text": text,
            "emphasis_words": emph,
            "words": estimate_word_timestamps(text, s_t, max(s_t + 0.1, e_t)),
        })
    return results, used_model


def estimate_word_timestamps(text: str, start: float, end: float) -> list[dict]:
    tokens = [t for t in text.split() if t]
    if not tokens:
        return []
    total_chars = sum(len(t) for t in tokens) or len(tokens)
    dur = max(0.05, end - start)
    cursor = start
    words: list[dict] = []
    for tok in tokens:
        share = dur * (len(tok) / total_chars)
        w_end = min(end, cursor + share)
        words.append({
            "word": tok,
            "start": round(cursor, 2),
            "end": round(w_end, 2),
        })
        cursor = w_end
    return words


def build_skeleton_segments(cut_segments: list[tuple[float, float]]) -> list[dict]:
    """Fallback timestamped skeleton when neither local Whisper nor GEMINI_API_KEY is available."""
    out: list[dict] = []
    cursor = 0.0
    for idx, (orig_s, orig_e) in enumerate(cut_segments, start=1):
        seg_dur = round(orig_e - orig_s, 2)
        out.append({
            "id": idx,
            "start": round(cursor, 2),
            "end": round(cursor + seg_dur, 2),
            "text": "[TODO: Enter Burmese Unicode transcript or install faster-whisper / set GEMINI_API_KEY]",
            "emphasis_words": [],
            "words": [],
        })
        cursor += seg_dur
    return out


# ---------------------------------------------------------------------------
# 5. Gate 1 Human-Readable Export & --sync-edits Merger
# ---------------------------------------------------------------------------

def render_gate1_txt(segments: list[dict]) -> str:
    lines = [
        "# GATE 1 — BURMESE UNICODE TRANSCRIPT VERIFICATION",
        "# Instructions:",
        "#   1. Fix any Burmese spelling, tone markers, or English loanwords below (Unicode UTF-8 only).",
        "#   2. Optional: Wrap hero keywords in *asterisks* to mark them for the Accent font (emphasis_words).",
        "#   3. Do NOT delete the [ID | MM:SS.ss - MM:SS.ss] header lines.",
        "#   4. Save this file and run: python scripts/ingest_and_cut.py --sync-edits",
        "",
    ]
    for seg in segments:
        display_text = seg.get("text", "")
        for ew in seg.get("emphasis_words") or []:
            if ew and ew in display_text and f"*{ew}*" not in display_text:
                display_text = display_text.replace(ew, f"*{ew}*", 1)
        lines.append(
            f"[{seg['id']:02d} | {format_ts(seg['start'])} - {format_ts(seg['end'])}]"
        )
        lines.append(display_text)
        lines.append("")
    return "\n".join(lines)


def sync_gate1_edits() -> None:
    if not TRANSCRIPT_JSON_PATH.exists() or not TRANSCRIPT_TXT_PATH.exists():
        raise FileNotFoundError(
            "Missing work/transcript_gate1.json or work/transcript_gate1.txt. "
            "Run Stage 1 ingest first before --sync-edits."
        )

    data = json.loads(TRANSCRIPT_JSON_PATH.read_text(encoding="utf-8"))
    txt = TRANSCRIPT_TXT_PATH.read_text(encoding="utf-8")

    header_re = re.compile(
        r"^\[(\d+)\s*\|\s*(\d{2}:\d{2}\.\d{2})\s*-\s*(\d{2}:\d{2}\.\d{2})\]\s*$"
    )

    parsed_blocks: list[dict] = []
    current: dict | None = None
    for raw_line in txt.splitlines():
        line = raw_line.strip()
        if line.startswith("#"):
            continue
        m = header_re.match(line)
        if m:
            if current is not None:
                parsed_blocks.append(current)
            current = {
                "id": int(m.group(1)),
                "start": parse_ts(m.group(2)),
                "end": parse_ts(m.group(3)),
                "lines": [],
            }
        elif current is not None and line:
            current["lines"].append(line)

    if current is not None:
        parsed_blocks.append(current)

    if not parsed_blocks:
        raise RuntimeError("Could not parse any [ID | MM:SS.ss - MM:SS.ss] blocks in transcript_gate1.txt.")

    old_by_id = {s["id"]: s for s in data.get("segments", [])}
    new_segments: list[dict] = []
    zawgyi_warnings: list[int] = []

    for idx, blk in enumerate(parsed_blocks, start=1):
        raw_text = " ".join(blk["lines"]).strip()
        emphasis = [w.strip() for w in re.findall(r"\*([^*]+)\*", raw_text) if w.strip()]
        clean_text = re.sub(r"\*([^*]+)\*", r"\1", raw_text).strip()

        if looks_like_zawgyi(clean_text):
            zawgyi_warnings.append(blk["id"])

        prev = old_by_id.get(blk["id"])
        if prev and prev.get("text") == clean_text and prev.get("words"):
            words = prev["words"]
        else:
            words = estimate_word_timestamps(clean_text, blk["start"], blk["end"])

        new_segments.append({
            "id": idx,
            "start": blk["start"],
            "end": blk["end"],
            "text": clean_text,
            "emphasis_words": emphasis,
            "words": words,
        })

    data["segments"] = new_segments
    data["gate1_synced_at"] = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    TRANSCRIPT_JSON_PATH.write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"Synced {len(new_segments)} segment(s) from work/transcript_gate1.txt -> work/transcript_gate1.json.")
    if zawgyi_warnings:
        print(
            f"WARNING: Potential Zawgyi encoding detected in segment(s): {zawgyi_warnings}. "
            "Convert to Burmese Unicode (UTF-8) before proceeding to Gate 2!"
        )
    # Also refresh starter work/timeline.json captions if timeline already exists
    tl_path = WORK_DIR / "timeline.json"
    if tl_path.exists():
        try:
            tl = json.loads(tl_path.read_text(encoding="utf-8"))
            tl["captions"] = [
                {
                    "id": s["id"],
                    "start_sec": s["start"],
                    "end_sec": s["end"],
                    "text": s["text"],
                    "emphasis_words": s.get("emphasis_words") or [],
                    "primary_font_size_px": 62,
                    "accent_font_size_px": 72,
                    "position_y_pct": 71,
                    "backing": "vignette_shadow",
                }
                for s in new_segments
            ]
            tl_path.write_text(json.dumps(tl, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Main Entry Point
# ---------------------------------------------------------------------------

def main() -> None:
    parser = argparse.ArgumentParser(description="Stage 1: Ingest, Dead-Air Cut, Level (-14 LUFS) & Transcribe")
    parser.add_argument("--input", type=str, default=None, help="Optional explicit input video path")
    parser.add_argument("--silence-db", type=float, default=-34.0, help="Silence threshold in dB (default: -34.0)")
    parser.add_argument("--min-silence", type=float, default=0.35, help="Min silence duration in sec (default: 0.35)")
    parser.add_argument("--pad-ms", type=int, default=110, help="Natural speech padding in ms (default: 110)")
    parser.add_argument("--xfade-ms", type=int, default=10, help="Audio crossfade at cuts in ms (default: 10)")
    parser.add_argument("--highpass-hz", type=int, default=80, help="Voice high-pass EQ cutoff Hz (default: 80)")
    parser.add_argument("--target-lufs", type=float, default=-14.0, help="Target voice loudness LUFS (default: -14.0)")
    parser.add_argument("--target-tp", type=float, default=-1.0, help="Target true peak dBTP (default: -1.0)")
    parser.add_argument("--fps", type=int, default=30, help="Target constant frame rate (default: 30)")
    parser.add_argument("--whisper-model", type=str, default="small", help="Local Whisper model size (default: small)")
    parser.add_argument("--no-gemini", action="store_true", help="Disable Gemini API cleanup/fallback")
    parser.add_argument("--skip-transcribe", action="store_true", help="Cut and level only without transcription")
    parser.add_argument("--transcribe-only", action="store_true", help="Re-run transcription on existing work/cut_audio.wav without re-cutting")
    parser.add_argument("--sync-edits", action="store_true", help="Merge edited work/transcript_gate1.txt into JSON without re-cutting")
    args = parser.parse_args()

    load_dotenv_file()

    if args.sync_edits:
        sync_gate1_edits()
        return

    if args.transcribe_only:
        if not CUT_AUDIO_PATH.exists() or not CUT_MAP_PATH.exists():
            raise FileNotFoundError("--transcribe-only requires existing work/cut_audio.wav and work/cut_map.json.")
        cut_map = json.loads(CUT_MAP_PATH.read_text(encoding="utf-8"))
        speech_segments = [(s["start"], s["end"]) for s in cut_map.get("kept_segments_source_sec", [])]
        level_info = {
            "cut_duration_sec": cut_map["cut_duration_sec"],
            "target_lufs": cut_map.get("params", {}).get("target_lufs", args.target_lufs),
            "target_tp_db": cut_map.get("params", {}).get("target_tp", args.target_tp),
        }
    else:
        video_path = find_input_video(args.input)
        print(f"[Ingest] Source video: {video_path.relative_to(ROOT_DIR) if video_path.is_relative_to(ROOT_DIR) else video_path}")

        meta = probe_media(video_path)
        print(
            f"[Probe] {meta['duration_sec']}s | {meta['width']}x{meta['height']} @ {meta['fps']}fps | "
            f"video={meta['video_codec']} audio={meta['audio_codec']}"
        )

        speech_segments, silences = detect_speech_segments(
            video_path=video_path,
            duration=meta["duration_sec"],
            silence_db=args.silence_db,
            min_silence_sec=args.min_silence,
            pad_ms=args.pad_ms,
            highpass_hz=args.highpass_hz,
            target_fps=args.fps,
        )

        kept_dur = round(sum(e - s for s, e in speech_segments), 2)
        trimmed_dur = round(max(0.0, meta["duration_sec"] - kept_dur), 2)
        print(
            f"[Silence] Detected {len(silences)} silent pause(s); keeping {len(speech_segments)} speech segment(s) "
            f"({meta['duration_sec']}s -> {kept_dur}s, removed {trimmed_dur}s dead air)."
        )

        level_info = cut_and_level_media(
            video_path=video_path,
            segments=speech_segments,
            duration=meta["duration_sec"],
            xfade_ms=args.xfade_ms,
            highpass_hz=args.highpass_hz,
            target_lufs=args.target_lufs,
            target_tp=args.target_tp,
            target_fps=args.fps,
        )

        # Write cut map
        cut_map = {
            "source_video": video_path.relative_to(ROOT_DIR).as_posix() if video_path.is_relative_to(ROOT_DIR) else str(video_path),
            "source_duration_sec": meta["duration_sec"],
            "cut_duration_sec": level_info["cut_duration_sec"],
            "dead_air_removed_sec": trimmed_dur,
            "params": {
                "silence_db": args.silence_db,
                "min_silence_sec": args.min_silence,
                "pad_ms": args.pad_ms,
                "xfade_ms": args.xfade_ms,
                "highpass_hz": args.highpass_hz,
                "target_lufs": args.target_lufs,
                "target_tp": args.target_tp,
                "fps": args.fps,
            },
            "kept_segments_source_sec": [{"start": s, "end": e} for s, e in speech_segments],
        }
        CUT_MAP_PATH.write_text(json.dumps(cut_map, indent=2) + "\n", encoding="utf-8")

    # Transcription (BYOK GEMINI_API_KEY multimodal direct on cloud OR local Whisper + Gemini polish)
    raw_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if raw_key in ("", "your_free_google_ai_studio_key_here") or len(raw_key) < 20:
        raw_key = ""
    gemini_key = None if args.no_gemini else (raw_key or None)
    segments: list[dict] = []
    engine_used = "none"

    if not args.skip_transcribe:
        # On cloud/mobile with BYOK GEMINI_API_KEY, Gemini multimodal is faster and much more accurate for Burmese Unicode!
        if gemini_key:
            try:
                segments, used_model = gemini_transcribe_audio_direct(
                    gemini_key,
                    CUT_AUDIO_PATH,
                    level_info["cut_duration_sec"],
                    video_path=CUT_VIDEO_PATH if CUT_VIDEO_PATH.exists() else None,
                )
                engine_used = f"{used_model}-multimodal"
            except Exception as exc:
                print(f"[Warn] Gemini direct transcription failed ({exc}); falling back to local Whisper...")

        if not segments:
            local_segs = transcribe_with_faster_whisper(CUT_AUDIO_PATH, args.whisper_model)
            if local_segs is not None:
                segments = local_segs
                engine_used = f"faster-whisper:{args.whisper_model}"
            else:
                local_segs = transcribe_with_openai_whisper(CUT_AUDIO_PATH, args.whisper_model)
                if local_segs is not None:
                    segments = local_segs
                    engine_used = f"openai-whisper:{args.whisper_model}"

            if segments and gemini_key:
                try:
                    segments, used_model = gemini_polish_burmese_segments(gemini_key, segments)
                    engine_used += f"+{used_model}"
                except Exception as exc:
                    print(f"[Warn] Gemini polish skipped due to error: {exc}")

    if not segments:
        segments = build_skeleton_segments(speech_segments)
        if not args.skip_transcribe:
            engine_used = "skeleton_no_asr_installed"
            print(
                "\n[Notice] No local Whisper (faster-whisper / openai-whisper) installed and no GEMINI_API_KEY found in .env.\n"
                "         Created a timestamped Gate 1 skeleton. To enable automatic Burmese transcription:\n"
                "           Option A (Zero-install, Free Tier): add GEMINI_API_KEY=your_key to .env\n"
                "           Option B (100% offline CPU):        pip install faster-whisper\n"
            )

    transcript_doc = {
        "schema_version": "1.0",
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "source_video": cut_map["source_video"],
        "cut_video": "work/cut_video.mp4",
        "cut_audio": "work/cut_audio.wav",
        "duration_sec": level_info["cut_duration_sec"],
        "language": "my",
        "encoding": "unicode",
        "transcription_engine": engine_used,
        "audio_leveling": level_info,
        "segments": segments,
    }

    TRANSCRIPT_JSON_PATH.write_text(
        json.dumps(transcript_doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    TRANSCRIPT_TXT_PATH.write_text(render_gate1_txt(segments), encoding="utf-8")

    print("\n=== STAGE 1 COMPLETE — GATE 1 HARD STOP ===")
    print(f"  Cut video:        work/cut_video.mp4 ({level_info['cut_duration_sec']}s)")
    print(f"  Leveled audio:    work/cut_audio.wav (target {args.target_lufs} LUFS, {args.target_tp} dBTP)")
    print(f"  Transcript JSON:  work/transcript_gate1.json ({len(segments)} segments, engine={engine_used})")
    print(f"  Editable TXT:     work/transcript_gate1.txt")
    print("  Next: Review Burmese spelling in work/transcript_gate1.txt, then run --sync-edits if modified.")


if __name__ == "__main__":
    main()
