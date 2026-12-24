# Skill 01 — Pre-Flight, Ingest, Dead-Air Cut & Gate 1 Transcript

1. **Pre-Flight Check**:
   ```bash
   python scripts/check_setup.py
   ```
   If `GEMINI_API_KEY` is missing (exit code 2), STOP and print the Burmese + English 3-step setup instructions.
2. **Drive Custom-First Sync**:
   Ensure `Antigravity_Pipeline/{input,output,reference_videos,sfx,fonts,music}` exist in Google Drive, pull any custom assets + latest input video into `drive_inbox/`, and run:
   ```bash
   python scripts/drive_assets.py sync
   ```
3. **Run Stage 1**:
   ```bash
   python scripts/ingest_and_cut.py
   ```
   Trims dead air (`> 0.35s`), applies 10ms zero-drift crossfades, levels voice to `-14.0 LUFS` (`-1.0 dBTP`), and transcribes clean Burmese Unicode via the user's `GEMINI_API_KEY`.
4. **HARD STOP — Gate 1**:
   Show numbered Burmese Unicode lines from `work/transcript_gate1.txt` + before/after cut duration. Wait for user approval. If edited, run:
   ```bash
   python scripts/ingest_and_cut.py --sync-edits
   ```
