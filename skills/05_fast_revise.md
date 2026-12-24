# Skill 05 — Fast Surgical Revisions (`fast_revise.py`)

Archives previous delivery in `output/v1/` into `output/archive/` automatically, then patches only what changed:
- **Audio / SFX / BGM only (~3s)**: `python scripts/fast_revise.py --mode audio-only`
- **Targeted timestamp range**: `python scripts/fast_revise.py --mode range --start X --end Y`
- **Subtitle / style-wide visual update**: `python scripts/fast_revise.py --mode subtitles-only`

Upload the updated `output/v1/reel_v2.mp4` to Google Drive `Antigravity_Pipeline/output/`.
