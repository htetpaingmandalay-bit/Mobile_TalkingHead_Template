#!/usr/bin/env python3
"""
True Acoustic Forced Alignment for Burmese Talking-Head Videos
(Meta MMS-300M CTC Auto GPU/CPU + Safe 10ms RMS Fallback for CPU-Only Cloud Containers)

Single Source of Truth:
  1. Audits work/cut_video.mp4 (verifies 30.000 fps CFR & A/V start offset).
  2. Extracts work/sync_reference.wav (16kHz mono PCM) directly from work/cut_video.mp4.
  3. Auto-detects GPU vs CPU (`device = "cuda" if torch.cuda.is_available() else "cpu"`).
     - Prefers cached INT8 ONNX MMS-300M if present in `work/models/mms_onnx/`.
     - Otherwise uses `torchaudio.pipelines.MMS_FA` on CUDA GPU or CPU (when available RAM >= 2.5 GB).
     - Safe Fallback: if torch/torchaudio/uroman are absent, RAM is tight on a CPU-only
       Linux container, or MMS fails/OOMs, falls back gracefully to 10ms RMS Waveform
       Voice-Activity Onset Alignment so the pipeline NEVER crashes or OOMs!
  4. Writes updated caption timestamps into work/timeline.json + work/acoustic_sync_report.json.

Usage:
  python scripts/acoustic_force_align.py
  python scripts/acoustic_force_align.py --rms-only
"""

from __future__ import annotations

import argparse
import json
import math
import os
import subprocess
import sys
import wave
from datetime import datetime, timezone
from pathlib import Path

import numpy as np

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "scripts"))
import platform_profile as pp

WORK_DIR = ROOT_DIR / "work"
MODELS_DIR = WORK_DIR / "models" / "torch_hub"
MMS_ONNX_DIR = WORK_DIR / "models" / "mms_onnx"
MMS_ONNX_MODEL = MMS_ONNX_DIR / "model_int8.onnx"
MMS_ONNX_VOCAB = MMS_ONNX_DIR / "vocab.json"

CUT_VIDEO_PATH = WORK_DIR / "cut_video.mp4"
SYNC_WAV_PATH = WORK_DIR / "sync_reference.wav"
CUT_MAP_PATH = WORK_DIR / "cut_map.json"
TRANSCRIPT_JSON_PATH = WORK_DIR / "transcript_gate1.json"
TIMELINE_PATH = WORK_DIR / "timeline.json"
REPORT_PATH = WORK_DIR / "acoustic_sync_report.json"

BURMESE_DIGIT_WORDS = {
    "၀": "thonenya", "၁": "tit", "၂": "hnit", "၃": "thone", "၄": "lay",
    "၅": "nga", "၆": "chauk", "၇": "khunhnit", "၈": "shit", "၉": "ko",
}


def ensure_starter_timeline(duration_sec: float) -> dict:
    """Loads work/timeline.json or builds a starter timeline from work/transcript_gate1.json."""
    if TIMELINE_PATH.exists():
        return json.loads(TIMELINE_PATH.read_text(encoding="utf-8"))
    if not TRANSCRIPT_JSON_PATH.exists():
        raise FileNotFoundError(
            "Missing work/timeline.json and work/transcript_gate1.json. Run Stage 1 ingest_and_cut.py first."
        )
    tr = json.loads(TRANSCRIPT_JSON_PATH.read_text(encoding="utf-8"))
    captions = []
    for idx, seg in enumerate(tr.get("segments", []), start=1):
        captions.append({
            "id": idx,
            "start_sec": round(float(seg.get("start", 0.0)), 3),
            "end_sec": round(float(seg.get("end", 1.0)), 3),
            "text": str(seg.get("text", "")).strip(),
            "emphasis_words": seg.get("emphasis_words") or [],
            "primary_font_size_px": 62,
            "accent_font_size_px": 72,
            "position_y_pct": 71,
            "backing": "vignette_shadow",
        })
    timeline = {
        "schema_version": "4.0-standalone-engines",
        "style_engine": "Style_CinematicDark",
        "fps": 30,
        "width": 1080,
        "height": 1920,
        "duration_sec": round(duration_sec, 3),
        "video_src": "work/cut_video.mp4",
        "audio_src": "work/cut_audio.wav",
        "fonts": {
            "primary": {
                "file": "Z06-Walone Bold.ttf",
                "asset_path": "assets/fonts/Z06-Walone Bold.ttf",
                "optical_scale_ratio": 1.3889,
                "recommended_line_height": 1.54,
            },
            "accent": {
                "file": "M01_PuPu-Bold.ttf",
                "asset_path": "assets/fonts/M01_PuPu-Bold.ttf",
                "optical_scale_ratio": 1.1667,
                "recommended_line_height": 1.52,
            },
        },
        "theme": {
            "accent_color": "#F59E0B",
            "accent_secondary": "#B45309",
            "text_color": "#FFFFFF",
            "stroke_color": "#05070B",
            "dual_font_pattern": "inline_mixed",
        },
        "camera_moves": [],
        "captions": captions,
        "overlays": [],
        "sfx_cues": [],
    }
    TIMELINE_PATH.write_text(json.dumps(timeline, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return timeline


def ensure_sync_reference_wav() -> dict:
    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-print_format", "json",
            "-show_format", "-show_streams", str(CUT_VIDEO_PATH),
        ],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, check=True,
    )
    pdata = json.loads(probe.stdout)
    vs = next(s for s in pdata["streams"] if s["codec_type"] == "video")
    as_ = next(s for s in pdata["streams"] if s["codec_type"] == "audio")

    r_fps = vs.get("r_frame_rate", "30/1")
    avg_fps = vs.get("avg_frame_rate", "30/1")
    v_start = float(vs.get("start_time", 0.0))
    a_start = float(as_.get("start_time", 0.0))
    v_dur = float(vs.get("duration") or pdata.get("format", {}).get("duration") or 0.0)
    a_dur = float(as_.get("duration") or v_dur)

    subprocess.run(
        [
            "ffmpeg", "-hide_banner", "-loglevel", "error",
            "-i", str(CUT_VIDEO_PATH),
            "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le",
            "-y", str(SYNC_WAV_PATH),
        ],
        check=True,
    )
    return {
        "cfr_30fps": r_fps == avg_fps == "30/1",
        "r_frame_rate": r_fps,
        "avg_frame_rate": avg_fps,
        "video_start_sec": v_start,
        "audio_start_sec": a_start,
        "video_duration_sec": round(v_dur, 4),
        "audio_duration_sec": round(a_dur, 4),
        "av_start_offset_ms": round((a_start - v_start) * 1000.0, 2),
    }


def read_wav_16k(wav_path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(wav_path), "rb") as wf:
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    return samples, sr


def compute_rms_envelope(samples: np.ndarray, sr: int, hop_ms: int = 10, win_ms: int = 25) -> dict:
    hop = max(1, int(sr * hop_ms / 1000))
    win = max(hop, int(sr * win_ms / 1000))
    n_frames = max(1, 1 + max(0, len(samples) - win) // hop)
    idx = np.arange(win)[None, :] + (np.arange(n_frames) * hop)[:, None]
    idx = np.clip(idx, 0, max(0, len(samples) - 1))
    frames = samples[idx]
    rms = np.sqrt(np.mean(frames * frames, axis=1) + 1e-12)
    db = 20.0 * np.log10(rms + 1e-12)
    p10 = float(np.percentile(db, 10))
    p75 = float(np.percentile(db, 75))
    thresh = max(p10 + 9.0, min(p75 - 15.0, -33.0))
    active = db >= thresh
    return {"hop_ms": hop_ms, "db": db, "active": active, "thresh_db": round(thresh, 2)}


def refine_onset_with_rms(
    acoustic_start_sec: float,
    acoustic_end_sec: float,
    prev_end_sec: float,
    rms_env: dict,
) -> tuple[float, float, float]:
    hop_ms = rms_env["hop_ms"]
    active = rms_env["active"]
    n = len(active)
    idx = max(0, min(n - 1, int(round(acoustic_start_sec * 1000 / hop_ms))))
    rms_onset_sec = acoustic_start_sec

    if not active[idx]:
        hi = min(n - 1, idx + int(150 / hop_ms))
        for k in range(idx, hi + 1):
            if active[k]:
                rms_onset_sec = k * hop_ms / 1000.0
                break
        final_start = max(prev_end_sec, rms_onset_sec)
    else:
        lo = max(0, idx - int(50 / hop_ms))
        for k in range(idx, lo, -1):
            if active[k] and not active[k - 1]:
                rms_onset_sec = k * hop_ms / 1000.0
                break
        final_start = max(prev_end_sec, acoustic_start_sec, rms_onset_sec)

    final_start = min(final_start, max(prev_end_sec, acoustic_end_sec - 0.12))
    delta_ms = round((final_start - rms_onset_sec) * 1000.0, 1)
    return round(final_start, 3), round(rms_onset_sec, 3), delta_ms


def run_mms_forced_align(captions: list[dict], samples: np.ndarray, sr: int) -> tuple[dict[int, list[dict]], str]:
    """Runs Meta MMS-300M CTC forced alignment (ONNX INT8 or PyTorch auto GPU/CPU)."""
    import torch
    import torchaudio
    import uroman as ur

    device_str = "cuda" if torch.cuda.is_available() else "cpu"
    env_dev = os.environ.get("ALIGN_DEVICE", "").strip().lower()
    if env_dev in ("cpu", "cuda"):
        device_str = env_dev
    device = torch.device(device_str)

    use_onnx = MMS_ONNX_MODEL.exists() and MMS_ONNX_VOCAB.exists()
    if not use_onnx and device_str == "cpu" and pp.available_ram_gb() < 2.5:
        raise MemoryError(
            f"Available RAM ({pp.available_ram_gb():.1f} GB) below 2.5 GB safety floor for CPU MMS-300M."
        )

    uroman_inst = ur.Uroman()
    if use_onnx:
        engine_label = "meta-mms-300m-int8-onnx+viterbi-ctc"
        raw_vocab = json.loads(MMS_ONNX_VOCAB.read_text(encoding="utf-8"))
        dictionary = {k: int(v) for k, v in raw_vocab.items()}
        blank_id = int(dictionary.get("<blank>", 0))
        if "<unk>" in dictionary and "*" not in dictionary:
            dictionary["*"] = dictionary["<unk>"]
    else:
        MODELS_DIR.mkdir(parents=True, exist_ok=True)
        torch.hub.set_dir(str(MODELS_DIR))
        engine_label = f"meta-mms-300m-ctc-forced-aligner ({device_str})"
        print(f"[MMS_FA] Loading Meta MMS-300M on {device_str}...", flush=True)
        bundle = torchaudio.pipelines.MMS_FA
        model = bundle.get_model(with_star=True).to(device)
        model.eval()
        dictionary = bundle.get_dict(star="*")
        blank_id = 0

    word_entries: list[dict] = []
    target_tokens: list[int] = []
    for cap in captions:
        words = [w for w in cap["text"].replace("**", "").strip().split() if w]
        for w_idx, w in enumerate(words):
            stripped = w.strip("။၊.,!?\"'()[]{}—-")
            if not stripped:
                continue
            expanded = stripped
            for d, sp in BURMESE_DIGIT_WORDS.items():
                if d in expanded:
                    expanded = expanded.replace(d, f" {sp} ")
            rom = uroman_inst.romanize_string(expanded, lcode="mya").lower()
            tids = [dictionary[ch] for ch in rom if ch in dictionary and ch != "-"]
            if not tids and "*" in dictionary:
                tids = [dictionary["*"]]
            if not tids:
                continue
            tok_start = len(target_tokens)
            target_tokens.extend(tids)
            word_entries.append({
                "cap_id": cap["id"],
                "word_idx": w_idx,
                "word": w,
                "tok_start": tok_start,
                "tok_end": len(target_tokens),
            })

    if not target_tokens:
        raise RuntimeError("No phonetic tokens produced for MMS forced alignment.")

    total_samples = len(samples)
    chunk_sec = 20.0 if use_onnx else (16.0 if device_str == "cpu" else 24.0)
    overlap_sec = 2.0
    chunk_samples = int(chunk_sec * sr)
    overlap_samples = int(overlap_sec * sr)
    step_samples = max(sr, chunk_samples - 2 * overlap_samples)

    if use_onnx:
        import onnxruntime as ort

        opts = ort.SessionOptions()
        opts.intra_op_num_threads = max(2, min(8, os.cpu_count() or 2))
        sess = ort.InferenceSession(str(MMS_ONNX_MODEL), sess_options=opts, providers=["CPUExecutionProvider"])
        in_name = sess.get_inputs()[0].name

        def encode_seg(seg_1d: np.ndarray) -> torch.Tensor:
            mean = float(np.mean(seg_1d))
            var = float(np.var(seg_1d))
            norm = ((seg_1d - mean) / math.sqrt(var + 1e-7)).astype(np.float32)[None, :]
            logits = sess.run(None, {in_name: norm})[0]
            return torch.log_softmax(torch.from_numpy(logits), dim=-1)
    else:
        waveform = torch.from_numpy(samples).unsqueeze(0)

        def encode_seg(seg_1d: np.ndarray) -> torch.Tensor:
            seg = torch.from_numpy(seg_1d).unsqueeze(0).to(device)
            with torch.inference_mode():
                em, _ = model(seg)
                return torch.log_softmax(em, dim=-1).cpu()

    probe_len = min(total_samples, sr * 2)
    probe_em = encode_seg(samples[:probe_len])
    samples_per_frame = probe_len / max(1, probe_em.shape[1])

    parts: list[torch.Tensor] = []
    start = 0
    while start < total_samples:
        win_start = max(0, start - overlap_samples)
        win_end = min(total_samples, start + step_samples + overlap_samples)
        log_probs = encode_seg(samples[win_start:win_end])
        n_em = log_probs.shape[1]
        left_trim = int(round((start - win_start) / samples_per_frame))
        right_keep = n_em if (start + step_samples >= total_samples) else min(
            n_em, int(round((min(total_samples, start + step_samples) - win_start) / samples_per_frame))
        )
        parts.append(log_probs[:, left_trim:right_keep, :])
        if start + step_samples >= total_samples:
            break
        start += step_samples

    emission = torch.cat(parts, dim=1)
    frame_sec = (total_samples / sr) / max(1, emission.shape[1])

    targets_tensor = torch.tensor([target_tokens], dtype=torch.int32)
    aligned_tokens, scores = torchaudio.functional.forced_align(emission, targets_tensor, blank=blank_id)
    token_spans = torchaudio.functional.merge_tokens(aligned_tokens[0], scores[0].exp())
    if len(token_spans) != len(target_tokens):
        raise RuntimeError(f"Span count mismatch: {len(token_spans)} vs {len(target_tokens)}")

    cap_words: dict[int, list[dict]] = {}
    for we in word_entries:
        sp0 = token_spans[we["tok_start"]]
        sp1 = token_spans[we["tok_end"] - 1]
        w_score = round(float(np.mean([token_spans[k].score for k in range(we["tok_start"], we["tok_end"])])), 3)
        cap_words.setdefault(we["cap_id"], []).append({
            "word": we["word"],
            "start": round(sp0.start * frame_sec, 3),
            "end": round(sp1.end * frame_sec, 3),
            "score": w_score,
        })
    return cap_words, engine_label


def run_rms_fallback_align(captions: list[dict], rms_env: dict, duration_sec: float) -> tuple[dict[int, list[dict]], str]:
    """
    Zero-OOM safe fallback: anchors each caption's existing timestamp directly to the
    nearest 10ms RMS waveform voice onset and distributes word timings proportionally.
    """
    cap_words: dict[int, list[dict]] = {}
    prev_end = 0.0
    for cap in captions:
        raw_s = max(prev_end, float(cap.get("start_sec", prev_end)))
        raw_e = min(duration_sec, max(raw_s + 0.35, float(cap.get("end_sec", raw_s + 2.0))))
        snapped_s, _, _ = refine_onset_with_rms(raw_s, raw_e, prev_end, rms_env)
        words = [w for w in cap["text"].replace("**", "").strip().split() if w]
        if not words:
            continue
        total_ch = sum(len(w) for w in words) or len(words)
        span = max(0.25, raw_e - snapped_s)
        cur = snapped_s
        wlist = []
        for w in words:
            w_end = min(raw_e, cur + span * (len(w) / total_ch))
            wlist.append({"word": w, "start": round(cur, 3), "end": round(w_end, 3), "score": 0.85})
            cur = w_end
        cap_words[cap["id"]] = wlist
        prev_end = raw_e
    return cap_words, "rms-waveform-fallback (CPU-safe)"


def main() -> None:
    ap = argparse.ArgumentParser(description="Acoustic Forced Alignment (MMS-300M Auto GPU/CPU + RMS Fallback)")
    ap.add_argument("--rms-only", action="store_true", help="Force lightweight 10ms RMS onset alignment")
    args = ap.parse_args()

    print("=== STEP 1: A/V CFR AUDIT & SYNC_REFERENCE EXTRACTION ===", flush=True)
    av_audit = ensure_sync_reference_wav()
    samples, sr = read_wav_16k(SYNC_WAV_PATH)
    duration_sec = len(samples) / sr
    rms_env = compute_rms_envelope(samples, sr, hop_ms=10, win_ms=25)

    timeline = ensure_starter_timeline(duration_sec)
    captions = timeline.get("captions") or []
    for idx, c in enumerate(captions, start=1):
        c["id"] = idx
    print(f"[Audio] {duration_sec:.2f}s @ {sr}Hz | Captions: {len(captions)} | Device pref: {pp.align_device()}", flush=True)

    cap_words: dict[int, list[dict]]
    engine_label: str
    if args.rms_only:
        cap_words, engine_label = run_rms_fallback_align(captions, rms_env, duration_sec)
    else:
        try:
            cap_words, engine_label = run_mms_forced_align(captions, samples, sr)
        except Exception as err:
            print(f"[WARN] MMS-300M alignment unavailable/skipped ({err}). Using safe 10ms RMS onset fallback.", flush=True)
            cap_words, engine_label = run_rms_fallback_align(captions, rms_env, duration_sec)

    fps = int(timeline.get("fps", 30))
    prev_end = 0.0
    aligned_records: list[dict] = []

    for i, cap in enumerate(captions):
        wlist = cap_words.get(cap["id"], [])
        if not wlist:
            continue
        raw_s = wlist[0]["start"]
        raw_e = wlist[-1]["end"]
        final_s, rms_onset, _ = refine_onset_with_rms(raw_s, raw_e, prev_end, rms_env)

        next_raw_s = duration_sec
        if i + 1 < len(captions):
            nw = cap_words.get(captions[i + 1]["id"], [])
            if nw:
                next_raw_s = nw[0]["start"]

        natural_e = min(duration_sec, max(final_s + 0.35, raw_e + 0.14))
        final_e = round(min(natural_e, max(final_s + 0.30, next_raw_s)), 3)

        kws = cap.get("emphasis_words") or []
        hl_sec = None
        if kws:
            kw_target = kws[0].strip()
            for wobj in wlist:
                if kw_target in wobj["word"] or wobj["word"].strip("။၊.,") in kw_target:
                    hl_sec = round(max(final_s, min(final_e - 0.08, wobj["start"])), 3)
                    break
            if hl_sec is None:
                hl_sec = round(final_s + (final_e - final_s) * 0.35, 3)

        cap["start_sec"] = final_s
        cap["end_sec"] = final_e
        cap["highlight_at_sec"] = hl_sec

        avg_score = round(float(np.mean([w["score"] for w in wlist])), 3)
        start_frame = int(round(final_s * fps))
        frame_vs_onset_ms = round(((start_frame / fps) - rms_onset) * 1000.0, 1)
        aligned_records.append({
            "id": cap["id"],
            "text": cap["text"],
            "acoustic_start_sec": raw_s,
            "rms_onset_sec": rms_onset,
            "caption_start_sec": final_s,
            "caption_end_sec": final_e,
            "caption_start_frame": start_frame,
            "delta_ms": frame_vs_onset_ms,
            "ctc_confidence": avg_score,
        })
        prev_end = final_e

    for i in range(len(captions) - 1):
        if captions[i]["end_sec"] > captions[i + 1]["start_sec"]:
            captions[i]["end_sec"] = captions[i + 1]["start_sec"]

    timeline["duration_sec"] = round(duration_sec, 3)
    timeline["captions"] = captions
    TIMELINE_PATH.write_text(json.dumps(timeline, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    all_deltas = [abs(r["delta_ms"]) for r in aligned_records] or [0.0]
    within_50 = sum(1 for d in all_deltas if d <= 50.0)
    report = {
        "generated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "engine": engine_label,
        "av_audit": av_audit,
        "total_captions": len(aligned_records),
        "within_50ms_count": within_50,
        "within_50ms_pct": round(100.0 * within_50 / max(1, len(aligned_records)), 1),
        "median_abs_delta_ms": round(float(np.median(all_deltas)), 1),
        "max_abs_delta_ms": round(float(np.max(all_deltas)), 1),
    }
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[Sync] Done via {engine_label} | {within_50}/{len(aligned_records)} within +/-50ms (median {report['median_abs_delta_ms']}ms)", flush=True)


if __name__ == "__main__":
    main()
