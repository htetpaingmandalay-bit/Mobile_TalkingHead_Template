# Skill 02 — Forced Alignment & Gate 2 Standalone 3-Style Picker

1. **Acoustic Forced Alignment (Auto GPU/CPU + Safe RMS Fallback)**:
   ```bash
   python scripts/acoustic_force_align.py
   ```
2. **Generate 3 Distinct Standalone Styles (`output/preview/style_options.png`)**:
   ```bash
   node scripts/generate_style_options.mjs
   ```
   - Batch 1: `Style_CinematicDark`, `Style_ViralKinetic`, `Style_SplitStage` (or Custom Drive Reference Style as Option 1 + 2 distinct engines).
   - `reroll` (Batch 2): `node scripts/generate_style_options.mjs --reroll` -> strictly switches to `Style_KineticPoster`, `Style_PaperEditorial`, `Style_MinimalDoc`.
3. **Visual Self-Check**:
   Inspect `output/preview/style_options.png` before presenting: confirm ZERO dark pills on speaker forehead, ZERO repeated white arch crops, wide readable Burmese typography (`>= 38px` graphic, `58–76px` subtitles), and 3 unmistakably different worlds.
4. **HARD STOP — Gate 2**:
   Show `output/preview/style_options.png` and wait for `1`, `2`, `3`, or `reroll`. Apply selection with:
   ```bash
   node scripts/apply_style_option.mjs --option <N>
   ```
