# Skill 03 — Gate 3 6-Frame Visual Contact Sheet Proof

1. **Type-Check & Export 6-Frame Contact Sheet**:
   ```bash
   cd remotion && npx tsc --noEmit && cd ..
   node scripts/export_preview.mjs --skip-audio-clip
   ```
   *(Remove `--skip-audio-clip` if a 15-second Audio/SFX test clip is also desired.)*
2. **Visual Self-Check**:
   Open `output/preview/contact_sheet.png` and verify:
   - Zero clipped Burmese Unicode diacritics (`line-height >= 1.5`).
   - Crisp high-contrast captions unobstructed by TikTok UI (`x: 72..920`, `y: 200..1500`).
   - Unobstructed speaker face and props.
3. **HARD STOP — Gate 3**:
   Present `output/preview/contact_sheet.png` and wait for explicit **`go`** (or tweak requests) before full Stage 4 render.
