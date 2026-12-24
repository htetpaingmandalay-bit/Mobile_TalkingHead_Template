# Skill 04 — Stage 4 Full 9:16 Render, Audible SFX Mix, QA & Drive Upload

1. **Render & Mix**:
   ```bash
   python scripts/render_and_mix.py
   ```
   *(Use `--bgm auto` only if user requested bundled background music when Drive `music/` is empty.)*
   - Auto-tunes Remotion concurrency (`2` on Linux Cloud Sandbox, up to `8` on Windows GPU).
   - Pre-normalizes every SFX clip individually (`-12 dBFS` active RMS / `-3 dBFS` peak ceiling) and mixes with FFmpeg `amix=normalize=0` beneath `-14.0 LUFS` voice (`True Peak <= -1.5 dBFS`).
   - Runs automated QA (`work/qa_report.json`) including the HARD Real-Audio SFX audibility gate.
2. **Deliver to Google Drive**:
   Upload `output/v1/reel_v1.mp4` directly to **`Antigravity_Pipeline/output/`** via the Google Drive plugin (or `python scripts/drive_assets.py upload-output output/v1/reel_v1.mp4`).
