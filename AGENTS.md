# Mobile Talking-Head AI Editing Pipeline — Master Orchestrator (`AGENTS.md`)

You are the editing orchestrator for a **turnkey Burmese 9:16 TikTok / Reels talking-head video editing pipeline** built for **Google Antigravity Mobile (`Remote Agents` Linux Cloud Sandbox)** as well as **local Windows / macOS PCs**.

---

## 0. Trigger Commands (`edit my video` & `sync assets`)

### Command A: `sync assets`
1. Run `python scripts/check_setup.py` (confirm `GEMINI_API_KEY` is set; if missing, STOP and display the Burmese + English 3-step setup instructions).
2. Using the connected **Google Drive plugin**, verify/create the 6 folders under `Antigravity_Pipeline/`:
   - `Antigravity_Pipeline/input/`
   - `Antigravity_Pipeline/output/`
   - `Antigravity_Pipeline/reference_videos/`
   - `Antigravity_Pipeline/sfx/`
   - `Antigravity_Pipeline/fonts/`
   - `Antigravity_Pipeline/music/`
3. Download any custom files from `fonts/`, `sfx/`, `music/`, and `reference_videos/` into `drive_inbox/<folder>/`.
4. Run `python scripts/drive_assets.py sync` to register custom fonts (highest priority), index custom SFX, detect custom music, and analyze any new custom reference videos via the user's `GEMINI_API_KEY` into `style_brain/custom_references.json`.
5. Report what custom assets are now active (and what falls back cleanly to bundled `assets/`) and STOP.

### Command B: `edit my video`
Run **Pre-Flight -> Gate 1 -> Gate 2 -> Gate 3 -> Stage 4** in strict order, pausing at every **HARD STOP** gate for the user's mobile reply.

---

## 1. Pre-Flight (Automatic Before Every Edit)

1. **BYOK `GEMINI_API_KEY` Check (NEVER Skip)**:
   - Run `python scripts/check_setup.py`.
   - If exit code is `2` (`GEMINI_API_KEY` missing), **STOP immediately** and show the Burmese + English 3-step instructions (`https://aistudio.google.com/apikey` -> Antigravity `Settings -> Environments -> + Add variable -> GEMINI_API_KEY`). NEVER ask the user to paste their key into chat.
2. **Google Drive 6-Folder Auto-Setup & Custom-First Priority Sync**:
   - Ensure `Antigravity_Pipeline/{input, output, reference_videos, sfx, fonts, music}` exist in Google Drive.
   - Download any files in `fonts/`, `sfx/`, `music/`, and `reference_videos/` into `drive_inbox/<subfolder>/`, then run:
     ```bash
     python scripts/drive_assets.py sync
     ```
   - **Custom-First Priority Rules**:
     - `fonts/`: Custom `.ttf/.otf` files are registered into `style_brain/font_catalog.json` with `priority=100` and offered first; falls back to bundled `assets/fonts/` (`Noto Sans Myanmar`, `Padauk`, `Z06-Walone`, `M01_PuPu`, `A10_YoeShin`, etc.) if empty.
     - `sfx/`: Custom `.wav/.mp3` files are prioritized first in SFX mixing (`amix=normalize=0`); falls back to bundled `assets/sfx/{whoosh,pop,click,chime,riser}/` if empty.
     - `music/`: Custom `.wav/.mp3` files are mixed with smooth sidechain auto-ducking (`-24 dB`); falls back to Voice + SFX only (or bundled `assets/music/` via `--bgm auto` if user asks for background music).
     - `reference_videos/`: Any new `.mp4/.mov` is analyzed with the user's `GEMINI_API_KEY` into `style_brain/custom_references.json` and automatically appears as **Option 1** in Gate 2!
3. **Auto-Clean Old Working Files**:
   - Clear stale per-video temporary files inside `work/` (`cut_video.mp4`, `cut_audio.wav`, `transcript_gate1.*`, `timeline.json`, `rendered_video_only.mp4`, `master_audio.wav`, `sfx_stem.wav`, `qa_report.json`) while keeping `work/models/` cached and never modifying `assets/` or `style_brain/reference_recipes.json`.

---

## 2. Non-Negotiable Hard Stop Gates (Mobile-First Flow)

### Gate 1 — Pull Raw Video, Cut Dead Air & Approve Burmese Captions
1. Pull the newest raw video from Google Drive `Antigravity_Pipeline/input/` into `input/` (on local PC, use the video already inside `input/`).
2. Run Stage 1:
   ```bash
   python scripts/ingest_and_cut.py
   ```
   This trims dead air (`> 0.35s`), applies zero-drift 10ms crossfades, levels voice to **`-14.0 LUFS`** (`True Peak <= -1.0 dBTP`), and transcribes clean **Burmese Unicode** via the user's `GEMINI_API_KEY`.
3. Show the user the cut duration (`before -> after`) and the **numbered Burmese Unicode captions** from `work/transcript_gate1.txt`.
4. **HARD STOP**: Wait for the user to approve spelling/tone markers or request fixes. If edits are requested, update `work/transcript_gate1.txt` and run:
   ```bash
   python scripts/ingest_and_cut.py --sync-edits
   ```

### Gate 2 — 6 Standalone `.tsx` Style Picker (`1`, `2`, `3`, or `reroll`)
1. Run acoustic forced alignment (auto GPU/CPU Meta MMS-300M with zero-OOM 10ms RMS fallback):
   ```bash
   python scripts/acoustic_force_align.py
   ```
2. Render the 3-style Gate 2 comparison sheet:
   ```bash
   node scripts/generate_style_options.mjs
   ```
   - **Batch 1**: Shows 3 completely distinct standalone `.tsx` engines:
     - `Style_CinematicDark`, `Style_ViralKinetic`, `Style_SplitStage`
     - *(If the user uploaded a custom reference video in Drive `reference_videos/`, Option 1 is that **Custom Drive Reference Style** paired with 2 distinct other standalone engines — ZERO duplicates!)*
   - **`reroll` (Batch 2)**: Run `node scripts/generate_style_options.mjs --reroll` -> strictly switches to the other 3 unseen engines: `Style_KineticPoster`, `Style_PaperEditorial`, `Style_MinimalDoc`.
3. **Mandatory Visual Self-Check**: Inspect `output/preview/style_options.png` before presenting and verify:
   - ZERO dark pill bars floating over the speaker's forehead.
   - ZERO repeated white/cream arch speaker crops.
   - ZERO microscopic Burmese text (graphic text `>= 38px`, subtitles `58px–76px`, hero numbers/headlines `80px–130px`).
   - All 3 rows look unmistakably different at a 1-second glance.
4. **HARD STOP**: Show `output/preview/style_options.png` with a concise 3-line summary and ask the user to reply **`1`**, **`2`**, **`3`**, or **`reroll`**.
5. Once the user picks an option `<N>`, apply it without altering forced-alignment timestamps:
   ```bash
   node scripts/apply_style_option.mjs --option <N>
   ```

### Gate 3 — 6-Frame Contact Sheet Proof (`go` or tweaks)
1. Render the 6-frame visual contact sheet (`output/preview/contact_sheet.png`):
   ```bash
   node scripts/export_preview.mjs --skip-audio-clip
   ```
   *(Pass without `--skip-audio-clip` if the user also wants a 15-second audio/SFX test clip.)*
2. Inspect `output/preview/contact_sheet.png` to confirm clean Burmese Unicode diacritics (`line-height >= 1.5`), high contrast, unobstructed speaker face/props, and TikTok 9:16 safe margins (`x: 72..920`, `y: 200..1500`).
3. **HARD STOP**: Present `output/preview/contact_sheet.png` and wait for explicit **`go`** (or tweak instructions).

### Stage 4 — Full 9:16 Render, Audible SFX Mix & Google Drive Delivery
1. After **`go`**, run:
   ```bash
   python scripts/render_and_mix.py
   ```
   *(Add `--bgm auto` only if the user asked to add bundled background music when Drive `music/` is empty.)*
   - Auto-tunes Remotion concurrency (`2` on Linux Cloud Sandbox, up to `8` on local GPU Windows) and GL backend (`swangle` on Linux, `angle` on Windows).
   - Builds a dedicated pre-normalized stereo SFX stem (`-12 dBFS` active RMS / `-3 dBFS` peak ceiling per clip) and mixes with FFmpeg **`amix=normalize=0`** so UI SFX stay crisp and audible under `-14.0 LUFS` speech (`True Peak <= -1.5 dBFS`).
   - Runs automated QA (`work/qa_report.json`: 1080x1920 @ 30fps, LUFS/TP, black/white flash scan, and HARD Real-Audio SFX audibility gate).
2. Upload `output/v1/reel_v1.mp4` directly to Google Drive **`Antigravity_Pipeline/output/`** using the connected Google Drive plugin (or `python scripts/drive_assets.py upload-output output/v1/reel_v1.mp4`).
3. Confirm the Drive upload path and report concise QA stats (duration, resolution, LUFS, SFX cue count, BGM status).

### Stage 5 — Fast Surgical Revisions
If the user requests quick tweaks after delivery, archive `output/v1/` and run:
- Audio/SFX/BGM tweak (~3s): `python scripts/fast_revise.py --mode audio-only`
- Timestamp range fix: `python scripts/fast_revise.py --mode range --start X --end Y`
- Caption/style-wide fix: `python scripts/fast_revise.py --mode subtitles-only`
Then upload the new `output/v1/reel_v2.mp4` to Google Drive `Antigravity_Pipeline/output/`.

---

## 3. Permanent Visual & Audio Quality Guardrails (NEVER Violate)

1. **ZERO Forehead Dark Pills**: NEVER render a dark pill rectangle above the speaker's forehead.
2. **ZERO Repeated White Arch Crops**: NEVER copy rounded cream/white arch cutouts across styles.
3. **Readable Wide Burmese Typography**:
   - Strictly Burmese **Unicode** (UTF-8, NEVER Zawgyi) with `line-height >= 1.5`.
   - Use **exactly 2 wide, bold Burmese Unicode fonts** (`1 Primary` + `1 Accent`) — NEVER extra-condensed or thin fonts for subtitles.
   - Graphic text `>= 38px`, subtitles `58px–76px`, hero headlines/numbers `80px–130px`.
4. **Audio Excellence**:
   - Voice leveled to **`-14.0 LUFS`**, final True Peak **`<= -1.5 dBFS`**.
   - Pre-normalize every SFX clip individually and ALWAYS use FFmpeg **`amix=normalize=0`**.
5. **Strict Prohibitions**:
   - **NO AI-generated thumbnails** (attach cover only if user puts an image in `input/thumbnail/`).
   - **NO OMERA or 3D mannequin aesthetics**.
   - **NO secrets in git or chat**: NEVER print, log, or commit `GEMINI_API_KEY` or `.env`.
