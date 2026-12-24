#!/usr/bin/env node
/**
 * Applies a user-selected Gate 2 Standalone `.tsx` Style Engine Option (1, 2, or 3) +
 * semantic transcript-driven story beats + prop-safe Burmese captions +
 * 70/80 anti-repeat motion presets + 30+ pre-normalized audible SFX cues
 * directly to work/timeline.json WITHOUT altering acoustic forced-alignment timestamps.
 *
 * Usage:
 *   node scripts/apply_style_option.mjs --option 1
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStoryBeatPlan } from './story_beat_planner.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const TIMELINE_PATH = path.join(ROOT_DIR, 'work', 'timeline.json');
const OPTIONS_PATH = path.join(ROOT_DIR, 'work', 'style_options.json');
const MOTION_PLAN_PATH = path.join(ROOT_DIR, 'work', 'motion_plan.json');

function parseArgs(argv) {
  const args = { option: 1 };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--option' && argv[i + 1]) args.option = Number(argv[++i]);
  }
  return args;
}

function main() {
  const { option } = parseArgs(process.argv.slice(2));
  const optDoc = JSON.parse(fs.readFileSync(OPTIONS_PATH, 'utf8'));
  const chosen = (optDoc.options || []).find((o) => o.option_id === option);
  if (!chosen) {
    throw new Error(`Option ${option} not found in work/style_options.json`);
  }

  const timeline = JSON.parse(fs.readFileSync(TIMELINE_PATH, 'utf8'));
  const motionPlan = fs.existsSync(MOTION_PLAN_PATH)
    ? JSON.parse(fs.readFileSync(MOTION_PLAN_PATH, 'utf8'))
    : null;

  const beatPlan = buildStoryBeatPlan(timeline, chosen.engine_id);

  timeline.schema_version = '4.0-standalone-engines';
  timeline.style_engine = chosen.engine_id;
  timeline.style_palette = chosen.palette;
  delete timeline.blueprint;
  delete timeline.fusion_mode;

  timeline.fonts = {
    primary: { ...chosen.fonts.primary, public_src: undefined },
    accent: { ...chosen.fonts.accent, public_src: undefined },
  };
  timeline.style_config = chosen.style_config;
  timeline.theme = {
    ...timeline.theme,
    accent_color: chosen.palette.accent,
    accent_secondary: chosen.palette.accent_secondary,
    stroke_color: '#05070B',
    text_color: '#FFFFFF',
  };

  timeline.captions = beatPlan.captions;
  timeline.overlays = beatPlan.overlays;
  timeline.camera_moves = beatPlan.camera_moves;
  timeline.sfx_cues = beatPlan.sfx_cues;
  timeline.preview_frames = beatPlan.preview_frames;

  // Apply randomized anti-repeat 70-text & 80-camera/transition presets
  if (motionPlan) {
    const capById = new Map((timeline.captions || []).map((c) => [c.id, c]));
    for (const cp of motionPlan.captions || []) {
      const cap = capById.get(cp.caption_id);
      if (cap) cap.text_anim_id = cp.preset_id;
    }
    for (const cm of motionPlan.camera_moves || []) {
      if (timeline.camera_moves?.[cm.index] && cm.preset_id) {
        timeline.camera_moves[cm.index].preset_id = cm.preset_id;
      }
    }
    const ovById = new Map((timeline.overlays || []).map((o) => [o.id, o]));
    for (const tr of motionPlan.transitions || []) {
      const ov = ovById.get(tr.overlay_id);
      if (ov) ov.transition_preset_id = tr.preset_id;
    }
    for (const rf of motionPlan.rack_focus || []) {
      const ov = ovById.get(rf.overlay_id);
      if (ov) ov.rack_focus_preset_id = rf.preset_id;
    }
  }

  fs.writeFileSync(TIMELINE_PATH, JSON.stringify(timeline, null, 2) + '\n', 'utf8');
  console.log(`[ApplyStyle-Standalone] Applied Option ${chosen.option_id}: ${chosen.name} (${chosen.engine_id}.tsx)`);
  console.log(`  Palette: ${chosen.palette.name} | Accent=${chosen.palette.accent}`);
  console.log(`  Fonts: Primary=${chosen.fonts.primary.file} | Accent=${chosen.fonts.accent.file}`);
  console.log(`  Audible SFX Cues: ${beatPlan.sfx_cues.length} pre-normalized single-hit cues (~1 every ${(timeline.duration_sec / Math.max(1, beatPlan.sfx_cues.length)).toFixed(1)}s)`);
}

main();
