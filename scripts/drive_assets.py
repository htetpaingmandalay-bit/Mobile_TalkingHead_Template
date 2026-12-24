#!/usr/bin/env python3
"""
Dynamic Google Drive Custom Upload System (`Antigravity_Pipeline/` — Custom-First Priority)

Manages the 6 standard user folders inside Google Drive under `Antigravity_Pipeline/`:
  1. Antigravity_Pipeline/input/             -> Drop raw talking-head video(s) here
  2. Antigravity_Pipeline/output/            -> Finished 9:16 MP4 reels uploaded here
  3. Antigravity_Pipeline/reference_videos/  -> Optional custom style reference MP4/MOV clips
  4. Antigravity_Pipeline/sfx/               -> Optional custom UI SFX (.wav/.mp3/.m4a)
  5. Antigravity_Pipeline/fonts/             -> Optional custom Burmese Unicode fonts (.ttf/.otf)
  6. Antigravity_Pipeline/music/             -> Optional custom BGM tracks (.mp3/.wav/.m4a)

How it works on Antigravity Mobile (Remote Agents) AND Laptop:
  - In Antigravity Mobile/Remote Agents, the connected **Google Drive plugin (`gdrive`)**
    creates/lists/downloads files into `drive_inbox/` (or `custom_assets/`), then runs
    `python scripts/drive_assets.py sync` to ingest, register, index, and analyze everything
    with **Custom-First Priority**.
  - Optional direct Drive API v3 mode: if `GOOGLE_DRIVE_TOKEN_JSON` or
    `GOOGLE_APPLICATION_CREDENTIALS` is configured, `sync` can also verify/create the
    6 Drive folders and pull/push directly via `google-api-python-client`.

Subcommands:
  python scripts/drive_assets.py plan                # Show Drive folder spec & active asset pools
  python scripts/drive_assets.py sync                # Ingest custom fonts/sfx/music/refs + refresh catalogs
  python scripts/drive_assets.py analyze-references  # Analyze new custom reference videos with GEMINI_API_KEY
  python scripts/drive_assets.py resolve-assets      # Print JSON of active Custom-First asset pools
  python scripts/drive_assets.py upload-output <mp4> # Upload finished reel to Drive output/ (when API auth present)
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT_DIR / "scripts"))

DRIVE_ROOT_NAME = "Antigravity_Pipeline"
DRIVE_SUBFOLDERS = ("input", "output", "reference_videos", "sfx", "fonts", "music")

INBOX_DIR = ROOT_DIR / "drive_inbox"
CUSTOM_DIR = ROOT_DIR / "custom_assets"
INPUT_DIR = ROOT_DIR / "input"
BUNDLED_FONTS_DIR = ROOT_DIR / "assets" / "fonts"
BUNDLED_SFX_DIR = ROOT_DIR / "assets" / "sfx"
BUNDLED_MUSIC_DIR = ROOT_DIR / "assets" / "music"

FONT_CATALOG_PATH = ROOT_DIR / "style_brain" / "font_catalog.json"
SFX_CATALOG_PATH = ROOT_DIR / "style_brain" / "sfx_catalog.json"
CUSTOM_REFS_PATH = ROOT_DIR / "style_brain" / "custom_references.json"

FONT_EXTS = {".ttf", ".otf"}
AUDIO_EXTS = {".wav", ".mp3", ".m4a", ".flac", ".ogg", ".aac"}
VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".m4v"}

STANDALONE_ENGINES = (
    "Style_CinematicDark",
    "Style_ViralKinetic",
    "Style_SplitStage",
    "Style_KineticPoster",
    "Style_PaperEditorial",
    "Style_MinimalDoc",
)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def slugify(name: str) -> str:
    stem = Path(name).stem
    norm = unicodedata.normalize("NFKD", stem).encode("ascii", "ignore").decode("ascii").lower()
    slug = re.sub(r"[^a-z0-9]+", "_", norm).strip("_")[:48]
    return slug or "custom_ref"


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


def ensure_local_dirs() -> None:
    for sub in ("fonts", "sfx", "music", "reference_videos"):
        (CUSTOM_DIR / sub).mkdir(parents=True, exist_ok=True)
        (INBOX_DIR / sub).mkdir(parents=True, exist_ok=True)
    (INBOX_DIR / "input").mkdir(parents=True, exist_ok=True)
    (INPUT_DIR / "music").mkdir(parents=True, exist_ok=True)
    (INPUT_DIR / "thumbnail").mkdir(parents=True, exist_ok=True)
    (ROOT_DIR / "output" / "v1").mkdir(parents=True, exist_ok=True)
    (ROOT_DIR / "output" / "preview").mkdir(parents=True, exist_ok=True)


def list_files(folder: Path, exts: set[str]) -> list[Path]:
    if not folder.exists():
        return []
    return sorted(
        [p for p in folder.rglob("*") if p.is_file() and p.suffix.lower() in exts],
        key=lambda p: p.stat().st_mtime,
        reverse=True,
    )


# ---------------------------------------------------------------------------
# Optional Direct Google Drive API v3 Connector (when OAuth/Service Account exists)
# ---------------------------------------------------------------------------

def _get_drive_service():
    """Returns a Google Drive v3 service if local credentials are configured, else None."""
    token_path = os.environ.get("GOOGLE_DRIVE_TOKEN_JSON", "").strip()
    sa_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS", "").strip()
    if not token_path and not sa_path:
        return None
    try:
        from googleapiclient.discovery import build  # type: ignore
    except ImportError:
        return None

    creds = None
    if token_path and Path(token_path).exists():
        from google.oauth2.credentials import Credentials  # type: ignore

        creds = Credentials.from_authorized_user_file(
            token_path, ["https://www.googleapis.com/auth/drive"]
        )
    elif sa_path and Path(sa_path).exists():
        from google.oauth2 import service_account  # type: ignore

        creds = service_account.Credentials.from_service_account_file(
            sa_path, scopes=["https://www.googleapis.com/auth/drive"]
        )
    if creds is None:
        return None
    return build("drive", "v3", credentials=creds, cache_discovery=False)


def _find_or_create_drive_folder(service, name: str, parent_id: str | None = None) -> str:
    q = f"name='{name}' and mimeType='application/vnd.google-apps.folder' and trashed=false"
    if parent_id:
        q += f" and '{parent_id}' in parents"
    res = service.files().list(q=q, spaces="drive", fields="files(id, name)", pageSize=5).execute()
    files = res.get("files", [])
    if files:
        return files[0]["id"]
    meta: dict = {"name": name, "mimeType": "application/vnd.google-apps.folder"}
    if parent_id:
        meta["parents"] = [parent_id]
    created = service.files().create(body=meta, fields="id").execute()
    return created["id"]


def ensure_drive_folders_api(service) -> dict[str, str]:
    root_id = _find_or_create_drive_folder(service, DRIVE_ROOT_NAME)
    ids = {"root": root_id}
    for sub in DRIVE_SUBFOLDERS:
        ids[sub] = _find_or_create_drive_folder(service, sub, parent_id=root_id)
    return ids


def pull_from_drive_api(service) -> dict:
    """Downloads new files from the 6 Antigravity_Pipeline/ folders via Drive API v3."""
    from googleapiclient.http import MediaIoBaseDownload  # type: ignore
    import io

    folder_ids = ensure_drive_folders_api(service)
    downloaded: dict[str, list[str]] = {k: [] for k in DRIVE_SUBFOLDERS if k != "output"}

    ext_map = {
        "input": VIDEO_EXTS,
        "reference_videos": VIDEO_EXTS,
        "sfx": AUDIO_EXTS,
        "fonts": FONT_EXTS,
        "music": AUDIO_EXTS,
    }
    for sub, allowed_exts in ext_map.items():
        q = f"'{folder_ids[sub]}' in parents and trashed=false"
        res = service.files().list(
            q=q,
            orderBy="modifiedTime desc",
            fields="files(id, name, size, modifiedTime)",
            pageSize=50,
        ).execute()
        files = res.get("files", [])
        if sub == "input":
            files = [f for f in files if Path(f["name"]).suffix.lower() in allowed_exts][:1]
        for fobj in files:
            fname = fobj["name"]
            if Path(fname).suffix.lower() not in allowed_exts:
                continue
            dst_dir = (INBOX_DIR / sub)
            dst_dir.mkdir(parents=True, exist_ok=True)
            dst_path = dst_dir / fname
            if dst_path.exists() and str(dst_path.stat().st_size) == str(fobj.get("size", "")):
                continue
            request = service.files().get_media(fileId=fobj["id"])
            with io.FileIO(str(dst_path), "wb") as fh:
                downloader = MediaIoBaseDownload(fh, request)
                done = False
                while not done:
                    _, done = downloader.next_chunk()
            downloaded[sub].append(fname)
    return downloaded


def upload_output_via_api(mp4_path: Path) -> str | None:
    service = _get_drive_service()
    if service is None:
        return None
    from googleapiclient.http import MediaFileUpload  # type: ignore

    folder_ids = ensure_drive_folders_api(service)
    media = MediaFileUpload(str(mp4_path), mimetype="video/mp4", resumable=True)
    meta = {"name": mp4_path.name, "parents": [folder_ids["output"]]}
    created = service.files().create(body=meta, media_body=media, fields="id, webViewLink").execute()
    return created.get("webViewLink") or created.get("id")


# ---------------------------------------------------------------------------
# Custom Reference Video Analyzer (Uses User's BYOK GEMINI_API_KEY)
# ---------------------------------------------------------------------------

def _get_api_key() -> str | None:
    try:
        import check_setup

        return check_setup.get_api_key()
    except Exception:
        return (os.environ.get("GEMINI_API_KEY") or "").strip() or None


def _probe_reference_video(video_path: Path) -> dict:
    proc = run_cmd([
        "ffprobe", "-v", "error", "-print_format", "json",
        "-show_format", "-show_streams", str(video_path),
    ])
    if proc.returncode != 0:
        return {"duration_sec": 30.0, "width": 1080, "height": 1920, "fps": 30.0}
    data = json.loads(proc.stdout)
    vs = next((s for s in data.get("streams", []) if s.get("codec_type") == "video"), {})
    dur = float(data.get("format", {}).get("duration") or vs.get("duration") or 30.0)
    fps_str = vs.get("avg_frame_rate") or "30/1"
    try:
        n, d = fps_str.split("/")
        fps = round(float(n) / float(d), 2) if float(d) else 30.0
    except Exception:
        fps = 30.0
    return {
        "duration_sec": round(dur, 2),
        "width": int(vs.get("width", 1080)),
        "height": int(vs.get("height", 1920)),
        "fps": fps,
    }


def _detect_cuts(video_path: Path) -> list[float]:
    proc = run_cmd([
        "ffmpeg", "-hide_banner", "-i", str(video_path),
        "-vf", "select='gt(scene,0.28)',showinfo", "-an", "-f", "null", "-",
    ])
    cuts: list[float] = []
    for line in proc.stderr.splitlines():
        if "showinfo" in line and "pts_time:" in line:
            m = re.search(r"pts_time:([0-9]+(?:\.[0-9]+)?)", line)
            if m:
                cuts.append(round(float(m.group(1)), 2))
    return sorted(set(cuts))


def _extract_contact_sheet(video_path: Path, duration: float, out_jpg: Path) -> bool:
    fps_sample = max(0.15, min(1.5, 16.0 / max(duration, 1.0)))
    vf = (
        f"fps={fps_sample:.4f},"
        "scale=320:568:force_original_aspect_ratio=decrease,"
        "pad=320:568:(ow-iw)/2:(oh-ih)/2:color=#0b0e14,"
        "tile=4x4:padding=4:margin=4:color=#0b0e14"
    )
    res = run_cmd([
        "ffmpeg", "-hide_banner", "-loglevel", "error",
        "-i", str(video_path), "-vf", vf, "-frames:v", "1", "-q:v", "4", "-y", str(out_jpg),
    ])
    return res.returncode == 0 and out_jpg.exists()


def _call_gemini_reference_dna(api_key: str, sheet_jpg: Path, meta: dict, cuts: list[float]) -> dict:
    b64_img = base64.b64encode(sheet_jpg.read_bytes()).decode("ascii")
    avg_cut = round(meta["duration_sec"] / max(1, len(cuts) + 1), 2)
    prompt = (
        "You are an expert short-form 9:16 talking-head video editor analyzing a user's custom "
        "reference reel contact sheet (4x4 frames sampled chronologically).\n"
        f"Measured stats: duration={meta['duration_sec']}s, scene_cuts={len(cuts)}, avg_cut_sec={avg_cut}s.\n"
        "Extract its visual editing DNA as strict JSON with these exact keys:\n"
        "{\n"
        '  "style_name": "Short catchy 2-4 word style name",\n'
        '  "world_summary": "Concise 1-line summary of pacing, subtitles, color grade, and cut style",\n'
        f'  "recommended_engine": "ONE OF: {", ".join(STANDALONE_ENGINES)}",\n'
        '  "pacing": {"rhythm": "fast|medium|deliberate", "avg_cut_sec": number, "cut_style": "description"},\n'
        '  "subtitle_look": {"zone": "center_chest|lower_mid|lower_third", "style": "description", "uses_stroke": true},\n'
        '  "color_grade": {"mood": "moody_dark|bright_commercial|warm_film|natural|high_contrast", "css_filter": "contrast(...) saturate(...) brightness(...)"},\n'
        '  "palette": {\n'
        '    "name": "Palette name",\n'
        '    "accent": "#HEX",\n'
        '    "accent_secondary": "#HEX",\n'
        '    "bg_primary": "#HEX",\n'
        '    "bg_secondary": "#HEX",\n'
        '    "ink_on_accent": "#09090B or #FFFFFF"\n'
        "  }\n"
        "}\n"
        "Return strict valid JSON only."
    )
    payload = {
        "contents": [{
            "parts": [
                {"inline_data": {"mime_type": "image/jpeg", "data": b64_img}},
                {"text": prompt},
            ]
        }],
        "generationConfig": {"temperature": 0.15, "responseMimeType": "application/json"},
    }
    body_bytes = json.dumps(payload).encode("utf-8")
    models = [
        m for m in [os.environ.get("GEMINI_MODEL", "").strip(), "gemini-3-flash-preview", "gemini-2.5-flash"] if m
    ]
    last_err: Exception | None = None
    for model in dict.fromkeys(models):
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
        req = urllib.request.Request(url, data=body_bytes, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=120) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
            txt = "".join(p.get("text", "") for p in parts).strip()
            parsed = json.loads(txt)
            parsed["_analyzed_model"] = model
            return parsed
        except Exception as err:
            last_err = err
            continue
    raise last_err or RuntimeError("Gemini reference video analysis failed")


def analyze_custom_references(force: bool = False) -> dict:
    """Scans custom_assets/reference_videos/ and analyzes any new clip via user's GEMINI_API_KEY."""
    ensure_local_dirs()
    ref_dir = CUSTOM_DIR / "reference_videos"
    videos = list_files(ref_dir, VIDEO_EXTS)

    existing_doc = {"schema_version": "1.0", "updated_at": None, "custom_references": []}
    if CUSTOM_REFS_PATH.exists():
        try:
            existing_doc = json.loads(CUSTOM_REFS_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass

    cached_by_hash = {
        r.get("sha256"): r for r in existing_doc.get("custom_references", []) if r.get("sha256")
    }
    if not videos:
        print("[DriveRefs] No custom reference videos in custom_assets/reference_videos/ (using bundled styles).")
        return existing_doc

    api_key = _get_api_key()
    updated_refs: list[dict] = []
    analyzed_new = 0

    for vp in videos:
        digest = sha256_file(vp)
        if not force and digest in cached_by_hash:
            updated_refs.append(cached_by_hash[digest])
            print(f"  [Cached] Custom reference: {vp.name}")
            continue

        meta = _probe_reference_video(vp)
        cuts = _detect_cuts(vp)
        avg_cut = round(meta["duration_sec"] / max(1, len(cuts) + 1), 2)

        dna = None
        if api_key:
            with tempfile.TemporaryDirectory(prefix="custom_ref_") as tmp_str:
                sheet = Path(tmp_str) / "ref_sheet.jpg"
                if _extract_contact_sheet(vp, meta["duration_sec"], sheet):
                    try:
                        print(f"  [Gemini] Analyzing custom reference video: {vp.name} ...")
                        dna = _call_gemini_reference_dna(api_key, sheet, meta, cuts)
                    except Exception as err:
                        print(f"  [WARN] Gemini analysis failed for {vp.name} ({err}); using heuristic profile.")
        else:
            print(f"  [WARN] GEMINI_API_KEY missing; saving FFmpeg pacing profile for {vp.name}.")

        if not dna:
            dna = {
                "style_name": f"Custom: {vp.stem[:24]}",
                "world_summary": f"Custom Reference • {avg_cut}s avg cut pacing • Clean High-Contrast Burmese Captions",
                "recommended_engine": "Style_ViralKinetic" if avg_cut <= 2.5 else "Style_CinematicDark",
                "pacing": {"rhythm": "fast" if avg_cut <= 2.5 else "medium", "avg_cut_sec": avg_cut, "cut_style": "rhythmic"},
                "subtitle_look": {"zone": "lower_mid", "style": "bold outlined high-contrast", "uses_stroke": True},
                "color_grade": {"mood": "high_contrast", "css_filter": "contrast(1.08) saturate(1.10) brightness(1.01)"},
                "palette": {
                    "name": f"{vp.stem[:18]} Palette",
                    "accent": "#FACC15",
                    "accent_secondary": "#EA580C",
                    "bg_primary": "#07090F",
                    "bg_secondary": "#181C29",
                    "ink_on_accent": "#07090F",
                },
            }

        eng = dna.get("recommended_engine")
        if eng not in STANDALONE_ENGINES:
            eng = "Style_CinematicDark"

        pal = dna.get("palette") or {}
        pal.setdefault("name", dna.get("style_name") or vp.stem)
        pal.setdefault("accent", "#F59E0B")
        pal.setdefault("accent_secondary", "#B45309")
        pal.setdefault("bg_primary", "#07080C")
        pal.setdefault("bg_secondary", "#151923")
        pal.setdefault("ink_on_accent", "#09090B")
        if dna.get("color_grade", {}).get("css_filter"):
            pal["grade_filter"] = dna["color_grade"]["css_filter"]

        updated_refs.append({
            "slug": slugify(vp.name),
            "filename": vp.name,
            "sha256": digest,
            "analyzed_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "meta": meta,
            "scene_cut_count": len(cuts),
            "avg_cut_sec": avg_cut,
            "style_name": dna.get("style_name") or f"Custom: {vp.stem[:24]}",
            "world_summary": dna.get("world_summary") or "Custom Google Drive Reference Style",
            "recommended_engine": eng,
            "pacing": dna.get("pacing") or {"rhythm": "medium", "avg_cut_sec": avg_cut},
            "subtitle_look": dna.get("subtitle_look") or {},
            "color_grade": dna.get("color_grade") or {},
            "palette": pal,
        })
        analyzed_new += 1

    out_doc = {
        "schema_version": "1.0",
        "updated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "custom_references": updated_refs,
    }
    CUSTOM_REFS_PATH.parent.mkdir(parents=True, exist_ok=True)
    CUSTOM_REFS_PATH.write_text(json.dumps(out_doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[DriveRefs] Saved {len(updated_refs)} custom reference(s) ({analyzed_new} newly analyzed) -> style_brain/custom_references.json")
    return out_doc


# ---------------------------------------------------------------------------
# Sync Inbox -> Custom Assets + Refresh Font/SFX/Reference Catalogs
# ---------------------------------------------------------------------------

def ingest_inbox_to_custom() -> dict[str, int]:
    """Moves/copies any newly downloaded Google Drive files from drive_inbox/ into custom_assets/ and input/."""
    ensure_local_dirs()
    counts = {"input": 0, "fonts": 0, "sfx": 0, "music": 0, "reference_videos": 0}
    mapping = [
        ("fonts", CUSTOM_DIR / "fonts", FONT_EXTS),
        ("sfx", CUSTOM_DIR / "sfx", AUDIO_EXTS),
        ("music", CUSTOM_DIR / "music", AUDIO_EXTS),
        ("reference_videos", CUSTOM_DIR / "reference_videos", VIDEO_EXTS),
    ]
    for sub, dst_dir, exts in mapping:
        for fp in list_files(INBOX_DIR / sub, exts):
            rel = fp.relative_to(INBOX_DIR / sub)
            dst = dst_dir / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            if not dst.exists() or dst.stat().st_size != fp.stat().st_size:
                shutil.copy2(fp, dst)
                counts[sub] += 1

    # Latest input video -> input/ (keep only the single newest video ready for Stage 1)
    inbox_videos = list_files(INBOX_DIR / "input", VIDEO_EXTS)
    if inbox_videos:
        latest = inbox_videos[0]
        dst = INPUT_DIR / latest.name
        if not dst.exists() or dst.stat().st_size != latest.stat().st_size:
            shutil.copy2(latest, dst)
            counts["input"] = 1
    return counts


def resolve_active_assets() -> dict:
    """Computes the exact Custom-First Priority pools currently active."""
    ensure_local_dirs()
    custom_fonts = list_files(CUSTOM_DIR / "fonts", FONT_EXTS)
    bundled_fonts = list_files(BUNDLED_FONTS_DIR, FONT_EXTS)

    custom_sfx = list_files(CUSTOM_DIR / "sfx", AUDIO_EXTS)
    bundled_sfx = list_files(BUNDLED_SFX_DIR, AUDIO_EXTS)

    input_music = list_files(INPUT_DIR / "music", AUDIO_EXTS)
    custom_music = list_files(CUSTOM_DIR / "music", AUDIO_EXTS)
    bundled_music = list_files(BUNDLED_MUSIC_DIR, AUDIO_EXTS)

    custom_refs: list[dict] = []
    if CUSTOM_REFS_PATH.exists():
        try:
            custom_refs = json.loads(CUSTOM_REFS_PATH.read_text(encoding="utf-8")).get("custom_references", [])
        except Exception:
            custom_refs = []

    input_videos = [
        p for p in sorted(INPUT_DIR.iterdir(), key=lambda x: x.stat().st_mtime, reverse=True)
        if p.is_file() and p.suffix.lower() in VIDEO_EXTS
    ]

    return {
        "drive_root_folder": DRIVE_ROOT_NAME,
        "required_drive_subfolders": [f"{DRIVE_ROOT_NAME}/{s}/" for s in DRIVE_SUBFOLDERS],
        "input_video": input_videos[0].relative_to(ROOT_DIR).as_posix() if input_videos else None,
        "fonts": {
            "active_priority": "custom_drive" if custom_fonts else "bundled_default",
            "custom_count": len(custom_fonts),
            "bundled_count": len(bundled_fonts),
        },
        "sfx": {
            "active_priority": "custom_drive" if custom_sfx else "bundled_default",
            "custom_count": len(custom_sfx),
            "bundled_count": len(bundled_sfx),
        },
        "music": {
            "active_priority": (
                "input_music" if input_music else ("custom_drive" if custom_music else "bundled_default")
            ),
            "custom_count": len(input_music) + len(custom_music),
            "bundled_count": len(bundled_music),
            "custom_top_track": (
                input_music[0].relative_to(ROOT_DIR).as_posix()
                if input_music
                else (custom_music[0].relative_to(ROOT_DIR).as_posix() if custom_music else None)
            ),
            "bundled_tracks": [p.relative_to(ROOT_DIR).as_posix() for p in bundled_music],
        },
        "reference_videos": {
            "custom_analyzed_count": len(custom_refs),
            "custom_styles": [
                {"slug": r["slug"], "style_name": r["style_name"], "engine": r["recommended_engine"]}
                for r in custom_refs
            ],
        },
    }


def run_sync(force_refs: bool = False) -> None:
    ensure_local_dirs()
    service = _get_drive_service()
    if service is not None:
        print(f"[DriveAPI] Connected! Ensuring {DRIVE_ROOT_NAME}/ (6 subfolders) & pulling custom assets...")
        pulled = pull_from_drive_api(service)
        print(f"[DriveAPI] Pulled: {pulled}")
    else:
        print(f"[DriveSync] Using Antigravity Drive plugin / local inbox ({INBOX_DIR.relative_to(ROOT_DIR).as_posix()}/).")

    copied = ingest_inbox_to_custom()
    print(f"[DriveSync] Ingested new custom files: {copied}")

    py = sys.executable or ("python" if os.name == "nt" else "python3")
    for script_name in ("register_fonts.py", "index_sfx.py"):
        sp = ROOT_DIR / "scripts" / script_name
        if sp.exists():
            res = subprocess.run([py, str(sp)], check=False)
            if res.returncode != 0:
                print(f"[WARN] {script_name} exited with {res.returncode}")

    analyze_custom_references(force=force_refs)
    print("\n=== Active Custom-First Priority Summary ===")
    print(json.dumps(resolve_active_assets(), ensure_ascii=False, indent=2))


def main() -> None:
    ap = argparse.ArgumentParser(description="Google Drive Custom-First Asset Sync & Reference Analyzer")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("plan", help="Show required 6 Google Drive folders & current asset pools")
    sub.add_parser("resolve-assets", help="Print JSON of active Custom-First asset pools")
    p_sync = sub.add_parser("sync", help="Sync custom assets (fonts/sfx/music/reference_videos) & refresh catalogs")
    p_sync.add_argument("--force-refs", action="store_true")
    p_ref = sub.add_parser("analyze-references", help="Analyze custom reference videos using GEMINI_API_KEY")
    p_ref.add_argument("--force", action="store_true")
    p_up = sub.add_parser("upload-output", help="Upload finished MP4 to Drive Antigravity_Pipeline/output/")
    p_up.add_argument("mp4", type=str)
    args = ap.parse_args()

    if args.cmd in ("plan", "resolve-assets"):
        print(json.dumps(resolve_active_assets(), ensure_ascii=False, indent=2))
    elif args.cmd == "sync":
        run_sync(force_refs=args.force_refs)
    elif args.cmd == "analyze-references":
        analyze_custom_references(force=args.force)
    elif args.cmd == "upload-output":
        mp4 = Path(args.mp4).resolve()
        if not mp4.exists():
            raise FileNotFoundError(f"Output MP4 not found: {mp4}")
        link = upload_output_via_api(mp4)
        if link:
            print(f"[DriveAPI] Uploaded {mp4.name} -> {link}")
        else:
            print(f"[DriveUpload] Ready for Antigravity Google Drive plugin upload -> {DRIVE_ROOT_NAME}/output/{mp4.name}")


if __name__ == "__main__":
    main()
