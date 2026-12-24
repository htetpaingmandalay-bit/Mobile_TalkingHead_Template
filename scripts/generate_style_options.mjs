#!/usr/bin/env node
/**
 * Gate 2 — 6 STANDALONE REMOTION ENGINE PICKER (ZERO SHARED LAYOUTS, REAL BATCH REROLL)
 *
 * Strictly enforces ZERO duplicate `.tsx` engines per sheet:
 *   - Batch 1 (default):
 *       Option 1 -> Style_CinematicDark  (Moody Luxury / Dubai Gold & Luke Belmar World)
 *       Option 2 -> Style_ViralKinetic   (High-Retention Creator / Viral AE & Spice Up World)
 *       Option 3 -> Style_SplitStage     (True 50/50 Visual Stage / Google Split & Trial Reels World)
 *   - Batch 2 (--reroll):
 *       Option 1 -> Style_KineticPoster  (Bold Editorial Typography / Motion Trends & 2into9 World)
 *       Option 2 -> Style_PaperEditorial (Tactile Editorial / Dr Plants & Italy Ribbon World)
 *       Option 3 -> Style_MinimalDoc     (Ultra-Clean Authentic Authority World)
 *   - Further --reroll calls cycle across the 6 standalone engines with fresh color palettes &
 *     wide bold Burmese Dual-Font pairs while NEVER showing the same `.tsx` engine twice!
 *
 * Usage:
 *   node scripts/generate_style_options.mjs
 *   node scripts/generate_style_options.mjs --reroll
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildStoryBeatPlan } from './story_beat_planner.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const REMOTION_DIR = path.join(ROOT_DIR, 'remotion');
const REMOTION_PUBLIC_DIR = path.join(REMOTION_DIR, 'public');
const FONT_CATALOG_PATH = path.join(ROOT_DIR, 'style_brain', 'font_catalog.json');
const CUSTOM_REFS_PATH = path.join(ROOT_DIR, 'style_brain', 'custom_references.json');
const TRANSCRIPT_GATE1_PATH = path.join(ROOT_DIR, 'work', 'transcript_gate1.json');
const TIMELINE_PATH = path.join(ROOT_DIR, 'work', 'timeline.json');
const OPTIONS_JSON_PATH = path.join(ROOT_DIR, 'work', 'style_options.json');
const MOTION_PLAN_PATH = path.join(ROOT_DIR, 'work', 'motion_plan.json');
const HISTORY_PATH = path.join(ROOT_DIR, 'work', 'gate2_history.json');
const OUT_SHEET_PATH = path.join(ROOT_DIR, 'output', 'preview', 'style_options.png');

const remotionRequire = createRequire(path.join(REMOTION_DIR, 'package.json'));

function parseArgs(argv) {
  const args = { seed: null, reroll: false, batch: null, timeline: TIMELINE_PATH, out: OUT_SHEET_PATH };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--reroll') args.reroll = true;
    if (argv[i] === '--batch' && argv[i + 1]) args.batch = Number(argv[++i]);
    if (argv[i] === '--seed' && argv[i + 1]) args.seed = Number(argv[++i]);
    if (argv[i] === '--timeline' && argv[i + 1]) args.timeline = path.resolve(argv[++i]);
    if (argv[i] === '--out' && argv[i + 1]) args.out = path.resolve(argv[++i]);
  }
  return args;
}

function makeRng(seedNum) {
  let s = (seedNum >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * The 6 Completely Separate Standalone `.tsx` Engine Specs
 * Each engine has its own curated world, tailored palettes, and representative 4 preview moments.
 */
const STANDALONE_ENGINES = {
  Style_CinematicDark: {
    engine_id: 'Style_CinematicDark',
    tsx_file: 'remotion/src/styles/Style_CinematicDark.tsx',
    title: 'Cinematic Dark Luxury',
    world: 'Moody Film Grade • Luminous Glow Captions • Obsidian Headline Slams',
    palettes: [
      {
        name: 'Dubai Obsidian Gold',
        accent: '#F59E0B',
        accent_secondary: '#B45309',
        bg_primary: '#06070A',
        bg_secondary: '#1B1408',
        ink_on_accent: '#09090B',
        grade_filter: 'contrast(1.13) saturate(0.84) brightness(0.90)',
      },
      {
        name: 'Luke Belmar Crimson Noir',
        accent: '#FB7185',
        accent_secondary: '#BE123C',
        bg_primary: '#070406',
        bg_secondary: '#240810',
        ink_on_accent: '#FFFFFF',
        grade_filter: 'contrast(1.15) saturate(0.82) brightness(0.88)',
      },
      {
        name: 'Midnight Ice Silver',
        accent: '#38BDF8',
        accent_secondary: '#0369A1',
        bg_primary: '#05080F',
        bg_secondary: '#0D1B2E',
        ink_on_accent: '#060911',
        grade_filter: 'contrast(1.12) saturate(0.86) brightness(0.90)',
      },
    ],
    preview_panels: [
      { label: '1. MOODY HOOK', sec: 1.85 },
      { label: '2. HEADLINE SLAM', sec: 26.2 },
      { label: '3. HERO STAT 13/13', sec: 57.6 },
      { label: '4. LUXURY GAUGE', sec: 111.5 },
    ],
  },
  Style_ViralKinetic: {
    engine_id: 'Style_ViralKinetic',
    tsx_file: 'remotion/src/styles/Style_ViralKinetic.tsx',
    title: 'Viral Kinetic Creator',
    world: 'Punchy Crisp A-Roll • Thick Stroke Pop Captions • Frameless Floating Icons & Numbers',
    palettes: [
      {
        name: 'Electric Lime & Yellow Pop',
        accent: '#A3E635',
        accent_secondary: '#FACC15',
        bg_primary: '#05070B',
        bg_secondary: '#111827',
        ink_on_accent: '#05070B',
        grade_filter: 'contrast(1.09) saturate(1.16) brightness(1.03)',
      },
      {
        name: 'Cyber Cyan & Coral Pop',
        accent: '#22D3EE',
        accent_secondary: '#FB923C',
        bg_primary: '#05070B',
        bg_secondary: '#0F172A',
        ink_on_accent: '#05070B',
        grade_filter: 'contrast(1.10) saturate(1.18) brightness(1.02)',
      },
      {
        name: 'Hot Amber & White Pop',
        accent: '#FBBF24',
        accent_secondary: '#F97316',
        bg_primary: '#05070B',
        bg_secondary: '#18181B',
        ink_on_accent: '#05070B',
        grade_filter: 'contrast(1.08) saturate(1.15) brightness(1.03)',
      },
    ],
    preview_panels: [
      { label: '1. VIRAL HOOK BURST', sec: 1.85 },
      { label: '2. FRAMELESS ICON', sec: 30.0 },
      { label: '3. GIANT 13/13 POP', sec: 57.6 },
      { label: '4. X vs CHECK BURST', sec: 14.0 },
    ],
  },
  Style_SplitStage: {
    engine_id: 'Style_SplitStage',
    tsx_file: 'remotion/src/styles/Style_SplitStage.tsx',
    title: 'True 50/50 Visual Stage',
    world: 'Edge-to-Edge Horizontal Split • Top Graphic Stage / Sharp Bottom Speaker • Divider Subtitle Bar',
    palettes: [
      {
        name: 'Studio Cobalt Split',
        accent: '#38BDF8',
        accent_secondary: '#0284C7',
        bg_primary: '#0A1222',
        bg_secondary: '#132444',
        ink_on_accent: '#060B14',
      },
      {
        name: 'Emerald Tech Split',
        accent: '#34D399',
        accent_secondary: '#059669',
        bg_primary: '#071715',
        bg_secondary: '#0E2E29',
        ink_on_accent: '#051210',
      },
      {
        name: 'Violet Broadcast Split',
        accent: '#C084FC',
        accent_secondary: '#7C3AED',
        bg_primary: '#110A22',
        bg_secondary: '#221346',
        ink_on_accent: '#0B0617',
      },
    ],
    preview_panels: [
      { label: '1. 50/50 HOOK STAGE', sec: 1.85 },
      { label: '2. 50/50 COMPARISON', sec: 14.0 },
      { label: '3. 50/50 BAR CHART', sec: 57.6 },
      { label: '4. 50/50 RISK GAUGE', sec: 111.5 },
    ],
  },
  Style_KineticPoster: {
    engine_id: 'Style_KineticPoster',
    tsx_file: 'remotion/src/styles/Style_KineticPoster.tsx',
    title: 'Bold Kinetic Typography Poster',
    world: 'Full-Bleed Color-Block Posters • 100px+ Word-by-Word Burmese Typography • High-Contrast A-Roll',
    palettes: [
      {
        name: 'Deep Cobalt & Gold Poster',
        accent: '#FACC15',
        accent_secondary: '#1D4ED8',
        bg_primary: '#071430',
        bg_secondary: '#0C2D6B',
        poster_bg_1: '#0E3480',
        poster_bg_2: '#071430',
        ink_on_accent: '#071430',
      },
      {
        name: 'Emerald & Cream Poster',
        accent: '#FDE047',
        accent_secondary: '#047857',
        bg_primary: '#041F17',
        bg_secondary: '#065F46',
        poster_bg_1: '#065F46',
        poster_bg_2: '#031E16',
        ink_on_accent: '#041F17',
      },
      {
        name: 'Crimson & White Poster',
        accent: '#FDBA74',
        accent_secondary: '#991B1B',
        bg_primary: '#24080A',
        bg_secondary: '#7F1D1D',
        poster_bg_1: '#881337',
        poster_bg_2: '#1F070C',
        ink_on_accent: '#1F070C',
      },
    ],
    preview_panels: [
      { label: '1. POSTER HOOK', sec: 1.85 },
      { label: '2. CLEAN A-ROLL BEAT', sec: 30.0 },
      { label: '3. POSTER SLAM', sec: 26.2 },
      { label: '4. POSTER 13/13', sec: 57.6 },
    ],
  },
  Style_PaperEditorial: {
    engine_id: 'Style_PaperEditorial',
    tsx_file: 'remotion/src/styles/Style_PaperEditorial.tsx',
    title: 'Tactile Paper Editorial',
    world: 'Warm Dot-Grid Paper • Marker-Highlighter Sweeps • Polaroid Photo Cutout & Minimal Vector Art',
    palettes: [
      {
        name: 'Warm Cream & Highlighter Yellow',
        accent: '#FACC15',
        accent_secondary: '#0F766E',
        bg_primary: '#F6F1E7',
        bg_secondary: '#EAE1D0',
        paper_bg: '#F6F1E7',
        paper_accent: '#FACC15',
        ink_on_accent: '#111827',
      },
      {
        name: 'Ivory Paper & Coral Marker',
        accent: '#FB923C',
        accent_secondary: '#B45309',
        bg_primary: '#FAF6EE',
        bg_secondary: '#EDE4D3',
        paper_bg: '#FAF6EE',
        paper_accent: '#FDBA74',
        ink_on_accent: '#111827',
      },
      {
        name: 'Editorial Sand & Mint Marker',
        accent: '#6EE7B7',
        accent_secondary: '#047857',
        bg_primary: '#F5F4EE',
        bg_secondary: '#E6E4DA',
        paper_bg: '#F5F4EE',
        paper_accent: '#6EE7B7',
        ink_on_accent: '#111827',
      },
    ],
    preview_panels: [
      { label: '1. POLAROID PAPER HOOK', sec: 1.85 },
      { label: '2. PAPER 13/13 GRID', sec: 57.6 },
      { label: '3. PAPER RISK GAUGE', sec: 111.5 },
      { label: '4. CLEAN A-ROLL + MARKER', sec: 30.0 },
    ],
  },
  Style_MinimalDoc: {
    engine_id: 'Style_MinimalDoc',
    tsx_file: 'remotion/src/styles/Style_MinimalDoc.tsx',
    title: 'Minimal Authentic Authority',
    world: 'Zero Cutaways • Zero Boxes • Natural Grade • Razor-Sharp Lower-Third Hairline Topic Tags',
    palettes: [
      {
        name: 'Warm Amber Authority',
        accent: '#F59E0B',
        accent_secondary: '#D97706',
        bg_primary: '#0A0C10',
        bg_secondary: '#111827',
        ink_on_accent: '#0A0C10',
      },
      {
        name: 'Crisp Sky Editorial',
        accent: '#38BDF8',
        accent_secondary: '#0284C7',
        bg_primary: '#0A0C10',
        bg_secondary: '#111827',
        ink_on_accent: '#0A0C10',
      },
      {
        name: 'Sage Mint Documentary',
        accent: '#34D399',
        accent_secondary: '#059669',
        bg_primary: '#0A0C10',
        bg_secondary: '#111827',
        ink_on_accent: '#0A0C10',
      },
    ],
    preview_panels: [
      { label: '1. NATURAL OPENING', sec: 1.85 },
      { label: '2. LOWER-THIRD TAG', sec: 14.0 },
      { label: '3. STAT HAIRLINE TAG', sec: 57.6 },
      { label: '4. PURE AUTHORITY CLOSE', sec: 129.0 },
    ],
  },
};

const BATCH_1_ENGINES = ['Style_CinematicDark', 'Style_ViralKinetic', 'Style_SplitStage'];
const BATCH_2_ENGINES = ['Style_KineticPoster', 'Style_PaperEditorial', 'Style_MinimalDoc'];

function loadHistory() {
  if (!fs.existsSync(HISTORY_PATH)) {
    return { rolls: 0, last_batch: 0, last_engines: [], palette_idx: 0 };
  }
  try {
    const h = JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf8'));
    return {
      rolls: h.rolls || 0,
      last_batch: h.last_batch || 0,
      last_engines: Array.isArray(h.last_engines) ? h.last_engines : [],
      palette_idx: h.palette_idx || 0,
    };
  } catch {
    return { rolls: 0, last_batch: 0, last_engines: [], palette_idx: 0 };
  }
}

function saveHistory(history, batchNum, chosenEngines, paletteIdx) {
  fs.mkdirSync(path.dirname(HISTORY_PATH), { recursive: true });
  fs.writeFileSync(
    HISTORY_PATH,
    JSON.stringify(
      {
        rolls: (history.rolls || 0) + 1,
        last_batch: batchNum,
        last_engines: chosenEngines,
        palette_idx: paletteIdx,
        updated_at: new Date().toISOString(),
      },
      null,
      2
    ) + '\n',
    'utf8'
  );
}

function loadCustomReferenceStyle() {
  if (!fs.existsSync(CUSTOM_REFS_PATH)) return null;
  try {
    const doc = JSON.parse(fs.readFileSync(CUSTOM_REFS_PATH, 'utf8'));
    const refs = Array.isArray(doc.custom_references) ? doc.custom_references : [];
    return refs.length > 0 ? refs[0] : null;
  } catch {
    return null;
  }
}

function loadWideCleanBurmeseFonts() {
  const cat = JSON.parse(fs.readFileSync(FONT_CATALOG_PATH, 'utf8'));
  const valid = (cat.fonts || []).filter((f) => {
    if (f.is_valid_unicode !== true || f.duplicate_of) return false;
    const nameL = String(f.file || '').toLowerCase();
    const vibes = f.vibe || [];
    const wClass = String(f.width_class || '').toLowerCase();
    const weight = String(f.weight || '').toLowerCase();
    if (nameL.includes('condensed') || vibes.includes('condensed') || wClass === 'extra_condensed' || wClass === 'condensed' || wClass === 'semi_condensed') return false;
    if (weight === 'thin' || weight === 'light' || vibes.includes('thin')) return false;
    if (vibes.includes('handwritten') || vibes.includes('script') || vibes.includes('cursive')) return false;
    if (nameL.includes('antivirus')) return false;
    if (!(f.opentype?.has_mym2 || f.opentype?.has_mymr)) return false;
    return true;
  });

  // Custom-First Priority: user Google Drive fonts (priority 100) come first!
  valid.sort((a, b) => (b.priority || 0) - (a.priority || 0));

  const primaries = valid.filter((f) =>
    (f.primary_caption_eligible === true || (f.role === 'primary' && f.primary_caption_eligible !== false)) &&
    (f.optical_width_px || 2000) >= 1850
  );
  const accents = valid.filter((f) =>
    f.accent_caption_eligible === true ||
    (f.role === 'accent' && (f.optical_width_px || 2000) >= 1800) ||
    primaries.some((p) => p.file === f.file)
  );
  return {
    primaries: primaries.length > 0 ? primaries : valid,
    accents: accents.length > 0 ? accents : valid,
  };
}

function buildThreeEngineOptions(rng, engineIds, paletteIdx, { primaries, accents }, customRef = null) {
  // Custom-First Priority: put custom Drive fonts at the front of candidate pairs
  const customP = primaries.filter((f) => f.source === 'custom_drive');
  const bundledP = shuffle(primaries.filter((f) => f.source !== 'custom_drive'), rng);
  const orderedP = [...customP, ...bundledP];

  const customA = accents.filter((f) => f.source === 'custom_drive');
  const bundledA = shuffle(accents.filter((f) => f.source !== 'custom_drive'), rng);
  const orderedA = [...customA, ...bundledA];

  const chosenPairs = [];
  const usedP = new Set();
  const usedA = new Set();
  for (let i = 0; i < 3; i++) {
    const p = orderedP.find((f) => !usedP.has(f.file)) || orderedP[i % orderedP.length];
    const a = orderedA.find((f) => f.file !== p.file && !usedA.has(f.file))
      || orderedA.find((f) => f.file !== p.file)
      || p;
    usedP.add(p.file);
    usedA.add(a.file);
    chosenPairs.push({ p, a });
  }

  return engineIds.map((eid, idx) => {
    const spec = STANDALONE_ENGINES[eid];
    const isCustomSlot = Boolean(customRef && idx === 0 && customRef.recommended_engine === eid);
    const pal = isCustomSlot && customRef.palette
      ? { ...spec.palettes[0], ...customRef.palette }
      : spec.palettes[paletteIdx % spec.palettes.length];
    const title = isCustomSlot ? `Custom Ref: ${customRef.style_name}` : spec.title;
    const world = isCustomSlot ? (customRef.world_summary || spec.world) : spec.world;
    const { p: pFont, a: aFont } = chosenPairs[idx];

    return {
      option_id: idx + 1,
      engine_id: spec.engine_id,
      tsx_file: spec.tsx_file,
      is_custom_reference: isCustomSlot,
      custom_reference_slug: isCustomSlot ? customRef.slug : null,
      name: title,
      world,
      palette: pal,
      preview_panels: spec.preview_panels,
      fonts: {
        primary: {
          file: pFont.file,
          asset_path: pFont.asset_path,
          optical_scale_ratio: pFont.optical_scale_ratio,
          body_scale_ratio: pFont.body_scale_ratio,
          recommended_line_height: Math.max(1.48, Math.min(1.56, pFont.recommended_line_height || 1.52)),
        },
        accent: {
          file: aFont.file,
          asset_path: aFont.asset_path,
          optical_scale_ratio: aFont.optical_scale_ratio,
          body_scale_ratio: aFont.body_scale_ratio,
          recommended_line_height: Math.max(1.48, Math.min(1.56, aFont.recommended_line_height || 1.52)),
        },
      },
      style_config: {
        option_id: idx + 1,
        engine_id: spec.engine_id,
        name: `${title} (${pal.name})`,
        summary: world,
        accent_color: pal.accent,
        accent_secondary: pal.accent_secondary,
        text_color: '#FFFFFF',
        stroke_color: '#05070B',
        palette: pal,
      },
    };
  });
}

function buildAntiRepeatMotionPlan(timeline, rng) {
  const textFamilies = {
    blur_glide: Array.from({ length: 12 }, (_, i) => `TEXT_ANIM_${String(i + 1).padStart(2, '0')}`),
    spring_pop: Array.from({ length: 12 }, (_, i) => `TEXT_ANIM_${String(i + 13).padStart(2, '0')}`),
    clip_reveal: Array.from({ length: 12 }, (_, i) => `TEXT_ANIM_${String(i + 25).padStart(2, '0')}`),
    keyword_lift: Array.from({ length: 12 }, (_, i) => `TEXT_ANIM_${String(i + 37).padStart(2, '0')}`),
    phrase_cascade: Array.from({ length: 12 }, (_, i) => `TEXT_ANIM_${String(i + 49).padStart(2, '0')}`),
    focus_float: Array.from({ length: 10 }, (_, i) => `TEXT_ANIM_${String(i + 61).padStart(2, '0')}`),
  };
  const camMoveFamilies = {
    eased_zoom: Array.from({ length: 14 }, (_, i) => `CAM_TRANS_${String(i + 1).padStart(2, '0')}`),
    camera_drift: Array.from({ length: 12 }, (_, i) => `CAM_TRANS_${String(i + 15).padStart(2, '0')}`),
  };
  const transFamilies = {
    blur_pulse: Array.from({ length: 14 }, (_, i) => `CAM_TRANS_${String(i + 27).padStart(2, '0')}`),
    whip_blur: Array.from({ length: 14 }, (_, i) => `CAM_TRANS_${String(i + 41).padStart(2, '0')}`),
    zoom_blur_punch: Array.from({ length: 10 }, (_, i) => `CAM_TRANS_${String(i + 55).padStart(2, '0')}`),
    optical_dissolve: Array.from({ length: 8 }, (_, i) => `CAM_TRANS_${String(i + 73).padStart(2, '0')}`),
  };
  const rackFocusPresets = Array.from({ length: 8 }, (_, i) => `CAM_TRANS_${String(i + 65).padStart(2, '0')}`);

  const pickNonRepeating = (familyMap, allowedFamilies, lastFamily, usedRecent) => {
    const validFams = allowedFamilies.filter((f) => f !== lastFamily && familyMap[f]?.length > 0);
    const fam = validFams[Math.floor(rng() * validFams.length)] || allowedFamilies[0];
    const pool = familyMap[fam];
    const fresh = pool.filter((id) => !usedRecent.includes(id));
    const chosen = (fresh.length > 0 ? fresh : pool)[Math.floor(rng() * (fresh.length > 0 ? fresh.length : pool.length))];
    return { family: fam, preset_id: chosen };
  };

  const captionPlan = [];
  let lastTextFam = '';
  const recentTextIds = [];
  for (let i = 0; i < (timeline.captions || []).length; i++) {
    const cap = timeline.captions[i];
    const hasKw = Array.isArray(cap.emphasis_words) && cap.emphasis_words.length > 0;
    const allowed = hasKw
      ? ['keyword_lift', 'blur_glide', 'phrase_cascade', 'clip_reveal', 'focus_float', 'spring_pop']
      : ['blur_glide', 'clip_reveal', 'phrase_cascade', 'focus_float', 'spring_pop'];
    const pick = pickNonRepeating(textFamilies, allowed, lastTextFam, recentTextIds);
    lastTextFam = pick.family;
    recentTextIds.push(pick.preset_id);
    if (recentTextIds.length > 18) recentTextIds.shift();
    captionPlan.push({ caption_id: cap.id, start_sec: cap.start_sec, family: pick.family, preset_id: pick.preset_id });
  }

  const cameraPlan = [];
  let lastCamFam = '';
  const recentCamIds = [];
  for (let i = 0; i < (timeline.camera_moves || []).length; i++) {
    const mv = timeline.camera_moves[i];
    if (mv.type === 'static') {
      cameraPlan.push({ index: i, start_sec: mv.start_sec, family: 'static_clear', preset_id: null });
      continue;
    }
    const pick = pickNonRepeating(camMoveFamilies, ['eased_zoom', 'camera_drift'], lastCamFam, recentCamIds);
    lastCamFam = pick.family;
    recentCamIds.push(pick.preset_id);
    if (recentCamIds.length > 8) recentCamIds.shift();
    cameraPlan.push({ index: i, start_sec: mv.start_sec, family: pick.family, preset_id: pick.preset_id });
  }

  const transitionPlan = [];
  const rackFocusPlan = [];
  let lastTransFam = '';
  const recentTransIds = [];
  let lastRackId = '';
  for (const ov of timeline.overlays || []) {
    if (ov.kind === 'optical_blur_transition') {
      const pick = pickNonRepeating(transFamilies, ['blur_pulse', 'whip_blur', 'zoom_blur_punch', 'optical_dissolve'], lastTransFam, recentTransIds);
      lastTransFam = pick.family;
      recentTransIds.push(pick.preset_id);
      if (recentTransIds.length > 8) recentTransIds.shift();
      transitionPlan.push({ overlay_id: ov.id, start_sec: ov.start_sec, family: pick.family, preset_id: pick.preset_id });
    } else if (ov.kind === 'story_beat') {
      const pool = rackFocusPresets.filter((id) => id !== lastRackId);
      const chosen = pool[Math.floor(rng() * pool.length)];
      lastRackId = chosen;
      rackFocusPlan.push({ overlay_id: ov.id, start_sec: ov.start_sec, family: 'rack_focus', preset_id: chosen });
    }
  }

  return {
    generated_at: new Date().toISOString(),
    unique_text_presets_used: new Set(captionPlan.map((c) => c.preset_id)).size,
    unique_camera_presets_used: new Set(cameraPlan.map((c) => c.preset_id).filter(Boolean)).size,
    unique_transition_presets_used: new Set(transitionPlan.map((t) => t.preset_id)).size,
    unique_rack_focus_presets_used: new Set(rackFocusPlan.map((r) => r.preset_id)).size,
    captions: captionPlan,
    camera_moves: cameraPlan,
    transitions: transitionPlan,
    rack_focus: rackFocusPlan,
  };
}

function findChromeExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return candidates.find((p) => p && fs.existsSync(p)) || undefined;
}

function findMonoFont() {
  return [
    'C:/Windows/Fonts/consolab.ttf',
    'C:/Windows/Fonts/arialbd.ttf',
    '/System/Library/Fonts/Menlo.ttc',
    '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
  ].find((p) => fs.existsSync(p)) || null;
}

function loadOrCreateBaseTimeline(timelinePath) {
  if (fs.existsSync(timelinePath)) {
    return JSON.parse(fs.readFileSync(timelinePath, 'utf8'));
  }
  if (!fs.existsSync(TRANSCRIPT_GATE1_PATH)) {
    throw new Error(`Missing ${timelinePath} and work/transcript_gate1.json. Run Stage 1 ingest_and_cut.py first.`);
  }
  const tr = JSON.parse(fs.readFileSync(TRANSCRIPT_GATE1_PATH, 'utf8'));
  const tl = {
    schema_version: '4.0-standalone-engines',
    style_engine: 'Style_CinematicDark',
    fps: 30,
    width: 1080,
    height: 1920,
    duration_sec: tr.duration_sec || 30,
    video_src: 'work/cut_video.mp4',
    audio_src: 'work/cut_audio.wav',
    fonts: {
      primary: { file: 'Z06-Walone Bold.ttf', asset_path: 'assets/fonts/Z06-Walone Bold.ttf', optical_scale_ratio: 1.3889, recommended_line_height: 1.54 },
      accent: { file: 'M01_PuPu-Bold.ttf', asset_path: 'assets/fonts/M01_PuPu-Bold.ttf', optical_scale_ratio: 1.1667, recommended_line_height: 1.52 },
    },
    theme: { accent_color: '#F59E0B', accent_secondary: '#B45309', text_color: '#FFFFFF', stroke_color: '#05070B', dual_font_pattern: 'inline_mixed' },
    camera_moves: [],
    captions: (tr.segments || []).map((s, i) => ({
      id: i + 1,
      start_sec: s.start,
      end_sec: s.end,
      text: s.text,
      emphasis_words: s.emphasis_words || [],
      primary_font_size_px: 62,
      accent_font_size_px: 72,
      position_y_pct: 71,
      backing: 'vignette_shadow',
    })),
    overlays: [],
    sfx_cues: [],
  };
  fs.mkdirSync(path.dirname(timelinePath), { recursive: true });
  fs.writeFileSync(timelinePath, JSON.stringify(tl, null, 2) + '\n', 'utf8');
  return tl;
}

function buildDynamicPreviewPanels(beatPlan, durationSec) {
  const dur = Math.max(3, Number(durationSec || 30));
  const beats = (beatPlan.overlays || []).filter((o) => o.kind === 'story_beat');
  const panels = [];
  const pickAt = (b, label) => {
    const s = Number(Math.max(0.25, Math.min(dur - 0.3, (b.start_sec + b.end_sec) * 0.5)).toFixed(2));
    panels.push({ label, sec: s });
  };
  if (beats[0]) pickAt(beats[0], '1. HOOK');
  for (const b of beats.slice(1)) {
    if (panels.length >= 4) break;
    pickAt(b, `${panels.length + 1}. ${String(b.intent || 'BEAT').toUpperCase().slice(0, 14)}`);
  }
  const fracs = [0.06, 0.32, 0.60, 0.85];
  while (panels.length < 4) {
    const s = Number((dur * fracs[panels.length]).toFixed(2));
    panels.push({ label: `${panels.length + 1}. BEAT`, sec: s });
  }
  return panels;
}

function escDrawtext(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'").replace(/%/g, '\\%');
}

function linkOrCopy(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (fs.existsSync(dst)) fs.unlinkSync(dst);
  try {
    fs.linkSync(src, dst);
  } catch {
    fs.copyFileSync(src, dst);
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const seed = Number.isFinite(args.seed) && args.seed !== null ? args.seed : crypto.randomInt(100000, 999999999);
  const rng = makeRng(seed);

  const baseTimeline = loadOrCreateBaseTimeline(args.timeline);
  const fontPools = loadWideCleanBurmeseFonts();
  const customRef = loadCustomReferenceStyle();
  const history = loadHistory();

  // Deterministic zero-duplicate Batch selection:
  //   Batch 1 (initial) -> [Custom Drive Reference (if present) + 2 distinct Batch 1 styles] OR [Style_CinematicDark, Style_ViralKinetic, Style_SplitStage]
  //   Batch 2 (reroll)  -> [Style_KineticPoster, Style_PaperEditorial, Style_MinimalDoc]
  //   Batch 3+ (reroll) -> rotates palette variants across Batch 1 / Batch 2 (NEVER duplicating an engine in a sheet!)
  let batchNum = 1;
  let paletteIdx = 0;
  if (args.batch === 1 || args.batch === 2) {
    batchNum = args.batch;
    paletteIdx = 0;
  } else if (args.reroll) {
    if (history.last_batch === 1) {
      batchNum = 2;
      paletteIdx = history.palette_idx || 0;
    } else {
      batchNum = 1;
      paletteIdx = ((history.palette_idx || 0) + 1) % 3;
    }
  } else {
    batchNum = 1;
    paletteIdx = 0;
  }

  let chosenEngineIds;
  let activeCustomRef = null;
  if (batchNum === 1 && customRef && STANDALONE_ENGINES[customRef.recommended_engine]) {
    activeCustomRef = customRef;
    const rest = BATCH_1_ENGINES.filter((e) => e !== customRef.recommended_engine);
    chosenEngineIds = [customRef.recommended_engine, ...rest].slice(0, 3);
  } else {
    chosenEngineIds = batchNum === 1 ? [...BATCH_1_ENGINES] : [...BATCH_2_ENGINES];
  }
  if (new Set(chosenEngineIds).size !== 3) {
    throw new Error('Duplicate standalone engine detected in Gate 2 batch!');
  }

  const options = buildThreeEngineOptions(rng, chosenEngineIds, paletteIdx, fontPools, activeCustomRef);
  const samplePlan = buildStoryBeatPlan(baseTimeline, chosenEngineIds[0]);
  const motionPlan = buildAntiRepeatMotionPlan(
    {
      captions: samplePlan.captions,
      camera_moves: samplePlan.camera_moves,
      overlays: samplePlan.overlays,
    },
    rng
  );

  fs.mkdirSync(path.dirname(OPTIONS_JSON_PATH), { recursive: true });
  fs.writeFileSync(
    OPTIONS_JSON_PATH,
    JSON.stringify(
      {
        schema_version: '4.0-standalone-engines',
        generated_at: new Date().toISOString(),
        seed,
        batch: batchNum,
        palette_variant_idx: paletteIdx,
        options,
      },
      null,
      2
    ) + '\n',
    'utf8'
  );
  fs.writeFileSync(MOTION_PLAN_PATH, JSON.stringify(motionPlan, null, 2) + '\n', 'utf8');
  saveHistory(history, batchNum, chosenEngineIds, paletteIdx);

  // Stage cut video & all 3 options' Burmese fonts into remotion/public/ BEFORE bundling!
  const rawVideoPath = path.join(ROOT_DIR, baseTimeline.video_src || 'work/cut_video.mp4');
  if (fs.existsSync(rawVideoPath)) {
    linkOrCopy(rawVideoPath, path.join(REMOTION_PUBLIC_DIR, 'media', 'cut_video.mp4'));
  }
  for (const opt of options) {
    for (const role of ['primary', 'accent']) {
      const fSpec = opt.fonts[role];
      const src = path.join(ROOT_DIR, fSpec.asset_path || path.join('assets', 'fonts', fSpec.file));
      const ext = path.extname(src).toLowerCase() || '.ttf';
      const rel = `fonts/opt${opt.option_id}_${role}${ext}`;
      linkOrCopy(src, path.join(REMOTION_PUBLIC_DIR, rel));
      fSpec.public_src = rel;
    }
  }

  const { bundle } = remotionRequire('@remotion/bundler');
  const { renderStill, selectComposition } = remotionRequire('@remotion/renderer');
  const browserExecutable = findChromeExecutable();
  const glMode = process.env.REMOTION_GL || (process.platform === 'linux' ? 'swangle' : 'angle');

  console.log(`[Gate2-Standalone] Batch ${batchNum} | Engines: ${chosenEngineIds.join(' | ')} | paletteVariant=${paletteIdx}`);
  console.log('[Gate2-Standalone] Bundling Remotion project...');
  const serveUrl = await bundle({
    entryPoint: path.join(REMOTION_DIR, 'src', 'index.ts'),
    publicDir: REMOTION_PUBLIC_DIR,
    webpackOverride: (cfg) => cfg,
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate2-standalone-'));
  const fps = baseTimeline.fps || 30;
  const maxFrame = Math.max(0, Math.ceil((baseTimeline.duration_sec || 138) * fps) - 1);
  const monoFont = findMonoFont();
  const fontArg = monoFont ? `fontfile='${escDrawtext(monoFont)}':` : '';
  const rowPngs = [];

  try {
    for (const opt of options) {
      const beatPlan = buildStoryBeatPlan(baseTimeline, opt.engine_id);
      const stagedTimeline = {
        ...baseTimeline,
        schema_version: '4.0-standalone-engines',
        style_engine: opt.engine_id,
        style_palette: opt.palette,
        video_public_src: 'media/cut_video.mp4',
        fonts: {
          primary: { ...opt.fonts.primary },
          accent: { ...opt.fonts.accent },
        },
        style_config: opt.style_config,
        theme: {
          ...baseTimeline.theme,
          accent_color: opt.palette.accent,
          accent_secondary: opt.palette.accent_secondary,
          text_color: '#FFFFFF',
          stroke_color: '#05070B',
        },
        captions: beatPlan.captions,
        overlays: beatPlan.overlays,
        camera_moves: beatPlan.camera_moves,
        sfx_cues: beatPlan.sfx_cues,
      };

      const comp = await selectComposition({
        serveUrl,
        id: 'TalkingHeadReel',
        inputProps: { timeline: stagedTimeline },
        browserExecutable,
        chromiumOptions: { gl: glMode },
      });

      const panels = buildDynamicPreviewPanels(beatPlan, baseTimeline.duration_sec);
      const panelPngs = [];
      for (let pIdx = 0; pIdx < panels.length; pIdx++) {
        const pInfo = panels[pIdx];
        const frameNum = Math.max(0, Math.min(maxFrame, Math.round(pInfo.sec * fps)));
        const rawPng = path.join(tmpDir, `opt${opt.option_id}_p${pIdx}.png`);
        const lblPng = path.join(tmpDir, `opt${opt.option_id}_p${pIdx}_lbl.png`);
        await renderStill({
          composition: comp,
          serveUrl,
          output: rawPng,
          frame: frameNum,
          inputProps: { timeline: stagedTimeline },
          imageFormat: 'png',
          browserExecutable,
          chromiumOptions: { gl: glMode },
        });

        const tagText = `${pInfo.label} (${pInfo.sec.toFixed(1)}s)`;
        const vf = `scale=360:640,drawbox=x=0:y=0:w=iw:h=36:color=black@0.80:t=fill,drawtext=${fontArg}text='${escDrawtext(tagText)}':fontcolor=white:fontsize=15:x=12:y=10`;
        const res = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', rawPng, '-vf', vf, '-y', lblPng]);
        if (res.status !== 0) throw new Error(`Panel label failed: ${res.stderr?.toString()}`);
        panelPngs.push(lblPng);
      }

      const rowPng = path.join(tmpDir, `row_${opt.option_id}.png`);
      const pName = opt.fonts.primary.file.replace(/\.(ttf|otf)$/i, '');
      const aName = opt.fonts.accent.file.replace(/\.(ttf|otf)$/i, '');
      const hLine1 = `OPTION ${opt.option_id}: ${opt.name}  [${opt.engine_id}.tsx]  |  Palette: ${opt.palette.name}`;
      const hLine2 = `${opt.world}  |  Fonts: ${pName} + ${aName}`;

      const rowFilter = [
        `[0:v][1:v][2:v][3:v]hstack=inputs=4,pad=iw+36:ih+96:18:82:color=#0A0D14`,
        `drawbox=x=18:y=10:w=iw-36:h=64:color=${opt.palette.accent_secondary}@0.28:t=fill`,
        `drawbox=x=18:y=10:w=9:h=64:color=${opt.palette.accent}:t=fill`,
        `drawtext=${fontArg}text='${escDrawtext(hLine1)}':fontcolor=white:fontsize=21:x=36:y=17`,
        `drawtext=${fontArg}text='${escDrawtext(hLine2)}':fontcolor=#CBD5E1:fontsize=14:x=36:y=49`,
      ].join(',');

      const rRes = spawnSync('ffmpeg', [
        '-hide_banner', '-loglevel', 'error',
        '-i', panelPngs[0], '-i', panelPngs[1], '-i', panelPngs[2], '-i', panelPngs[3],
        '-filter_complex', rowFilter,
        '-y', rowPng,
      ]);
      if (rRes.status !== 0) throw new Error(`Row stitch failed: ${rRes.stderr?.toString()}`);
      rowPngs.push(rowPng);
      console.log(`  Rendered Option ${opt.option_id}: ${opt.engine_id}.tsx (${opt.palette.name} | ${pName} + ${aName})`);
    }

    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    const otherBatchNote = batchNum === 1
      ? '"reroll" -> Batch 2 (KineticPoster, PaperEditorial, MinimalDoc)'
      : '"reroll" -> Batch 1 fresh palettes (CinematicDark, ViralKinetic, SplitStage)';
    const titleBanner = `GATE 2 (BATCH ${batchNum}/2) — 3 STANDALONE .TSX ENGINES  |  ${otherBatchNote}`;
    const stackFilter = [
      `[0:v][1:v][2:v]vstack=inputs=3,pad=iw:ih+62:0:62:color=#05070C`,
      `drawtext=${fontArg}text='${escDrawtext(titleBanner)}':fontcolor=#F8FAFC:fontsize=18:x=24:y=21`,
    ].join(',');

    const sRes = spawnSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error',
      '-i', rowPngs[0], '-i', rowPngs[1], '-i', rowPngs[2],
      '-filter_complex', stackFilter,
      '-y', args.out,
    ]);
    if (sRes.status !== 0) throw new Error(`Final Gate 2 stitch failed: ${sRes.stderr?.toString()}`);

    console.log(`\n[Gate2-Standalone] Saved 12-panel Batch ${batchNum} Proof Sheet -> ${path.relative(ROOT_DIR, args.out)}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[Gate2-Standalone] ERROR:', err);
  process.exit(1);
});
