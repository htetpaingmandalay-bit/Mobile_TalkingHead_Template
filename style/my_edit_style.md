# Burmese 9:16 TikTok Talking-Head Style Guide (`my_edit_style.md`)

This file defines the visual, typographic, framing, and audio standards for every reel produced by this pipeline. Load this file before planning, building, rendering, or revising any video.

---

## 1. Canvas & Delivery Specs
- **Resolution**: `1080 x 1920` (9:16 vertical)
- **Frame Rate**: `30 fps` (constant frame rate)
- **Color Space**: Rec. 709 / sRGB, clean neutral editorial contrast
- **Visual Identity**: Clean, minimal, high-clarity talking-head motion design modeled on `references/my_style_vault/` and `style_brain/catalog.json`.
- **Forbidden Styles**: **NEVER** use OMERA aesthetics, 3D mannequin figures, plastic 3D avatars, cluttered neon HUDs, or AI-generated thumbnails.

---

## 2. Dual-Font Pairing Rule (Burmese Unicode)
Every video uses **exactly 2 compatible Burmese Unicode fonts** chosen from `style_brain/font_catalog.json` (sourced from `assets/fonts/`):

1. **Primary Font (`75–80%` usage)**:
   - Used for body captions, clean lower/chest subtitles, list items, and card body copy.
   - Must have crisp legibility at small-to-medium sizes on mobile screens and full Burmese Unicode diacritic support.
2. **Accent Font (`20–25%` usage)**:
   - Used exclusively for hook titles, section headers, key stats, and emphasized hero keywords.
   - Must pair harmonically in stroke weight and visual mood with the Primary font.

### Optical Sizing & Burmese Diacritic Protection
- **Reference-Matched Optical Scaling**: Never copy raw `px` values blindly from Latin references. Scale each Burmese font using its **optical height ratio** from `style_brain/font_catalog.json` so its rendered visual cap/body height matches the reference video's subtitle scale.
- **Mandatory Line Height**: Set `line-height: 1.5` (minimum `1.45`) on all Burmese text containers so stacked consonants (*virama* / pat-sint), upper vowels (`ိ`, `ီ`, `ံ`), and lower medials (`ု`, `ူ`, `ြ`, `ွ`) never clip or collide.
- **Overflow Protection**: Never use tight `overflow: hidden` wrappers directly around Burmese glyphs without generous vertical padding (`>= 12px` top/bottom).
- **Encoding**: Strictly **Burmese Unicode** (UTF-8). Never Zawgyi.

---

## 3. Strict TikTok 9:16 Safe Margins (`1080 x 1920`)
All captions, motion cards, callouts, and key graphics MUST stay strictly inside the TikTok unobstructed safe zone:

| Edge | Minimum Margin | Reason |
| --- | --- | --- |
| **Top** | `200 px` (`y >= 200`) | Clears status bar, Following/For You tabs, and search icon |
| **Bottom** | `420 px` (`y <= 1500`) | Clears creator handle, video description, audio ticker, and bottom nav bar |
| **Right** | `160 px` (`x <= 920`) | Clears profile avatar, Like, Comment, Bookmark, Share, and sound disc rail |
| **Left** | `72 px` (`x >= 72`) | Keeps balanced breathing room from the left screen edge |

- **Safe Content Box**: `x: 72..920` (width `848 px`), `y: 200..1500` (height `1300 px`).
- **Default Caption Anchor**: Center-weighted horizontally inside the safe box (visually centered on chest/lower-mid frame around `y = 1180–1380 px`), never colliding with the speaker's eyes/mouth or bottom TikTok UI.

---

## 4. Motion & Pacing Principles
- **Pacing**: Introduce a purposeful visual beat (cut, subtle push-in, keyword highlight, or minimal motion card) every `2–3 seconds` so talking-head retention stays high without visual chaos.
- **Easing**: Smooth, deliberate ease-out entrances that land early and hold cleanly for reading; no jittery bounce loops or abrupt jump-zooms.
- **Frame-Clean Cuts**: Zero stray frames, zero flash frames, and clean audio crossfades (`~15–30 ms`) across speech cuts.

---

## 5. Audio & Loudness Standards
- **Voice Level**: Clean, de-noised speech leveled to **`-14 LUFS`** integrated (True Peak `<= -1.0 dBTP`).
- **SFX**: Subtle, frame-accurate cues from `assets/sfx/` timed to motion landings, card pops, and key transitions — always mixed **strictly under the voice** (typically `-18 dB` to `-26 dB` relative to voice peaks so SFX supports without distracting).
- **Background Music (BGM)**: **Disabled by default.** Only mix BGM if the user has placed an audio file inside `input/music/`; when present, duck softly beneath speech (`-24` to `-30 dB` under voice).
- **Custom Thumbnail/Cover**: **Disabled by default.** Only bake a cover frame if the user placed a custom image in `input/thumbnail/`.
