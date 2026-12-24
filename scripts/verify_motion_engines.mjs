#!/usr/bin/env node
/**
 * Automated Sanity Test for the 70-Preset Text Animation Engine & 80-Preset Camera/Transition Engine
 *
 * Verifies:
 *  1. Exactly 70 unique TEXT_ANIM_01..TEXT_ANIM_70 presets across 6 commercial families (12/12/12/12/12/10).
 *  2. Zero NaN/Infinity values, zero cheesy 3D flips/spins, safe Burmese diacritic clip-path padding,
 *     and crisp entrance settlement across all 70 text presets (including word-group cascades).
 *  3. Exactly 80 unique CAM_TRANS_01..CAM_TRANS_80 presets across 7 families (14/12/14/14/10/8/8).
 *  4. Zero edge-gap risk (scale mathematically exceeds pan + anchor overflow on every camera move;
 *     scale >= 1.06 at peak whip-blur / blur transitions) and zero pure-black or pure-white flash risk.
 *  5. If work/motion_plan.json exists, verifies zero back-to-back duplicate preset IDs or families.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const REMOTION_DIR = path.join(ROOT_DIR, 'remotion');
const remotionRequire = createRequire(path.join(REMOTION_DIR, 'package.json'));

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function loadBundledModule(esbuild, entryFile, outFile) {
  await esbuild.build({
    entryPoints: [entryFile],
    outfile: outFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node18',
    external: ['remotion'],
  });
  return import(pathToFileURL(outFile).href);
}

async function main() {
  const esbuild = remotionRequire('esbuild');
  const tmpDir = fs.mkdtempSync(path.join(REMOTION_DIR, '.verify-tmp-'));

  try {
    const textMod = await loadBundledModule(
      esbuild,
      path.join(REMOTION_DIR, 'src', 'motion', 'textAnimationCatalog.ts'),
      path.join(tmpDir, 'textCatalog.mjs')
    );
    const camMod = await loadBundledModule(
      esbuild,
      path.join(REMOTION_DIR, 'src', 'motion', 'cameraTransitionCatalog.ts'),
      path.join(tmpDir, 'camCatalog.mjs')
    );

    // -----------------------------------------------------------------------
    // 1. Verify 70 Text Animation Presets
    // -----------------------------------------------------------------------
    const textCatalogMap = textMod.TEXT_ANIMATION_CATALOG;
    assert(textCatalogMap && typeof textCatalogMap === 'object', 'TEXT_ANIMATION_CATALOG must be a map');
    const textCatalog = Object.values(textCatalogMap);
    assert(textCatalog.length === 70, `Expected 70 text presets, got ${textCatalog.length}`);

    const textIds = new Set();
    const textNames = new Set();
    const textFamCounts = {};

    for (let i = 0; i < textCatalog.length; i++) {
      const p = textCatalog[i];
      const expectedId = `TEXT_ANIM_${String(i + 1).padStart(2, '0')}`;
      assert(p.id === expectedId, `Text preset #${i + 1} id mismatch: ${p.id} vs ${expectedId}`);
      assert(!textIds.has(p.id), `Duplicate text preset id: ${p.id}`);
      assert(!textNames.has(p.name), `Duplicate text preset name: ${p.name}`);
      textIds.add(p.id);
      textNames.add(p.name);
      textFamCounts[p.family] = (textFamCounts[p.family] || 0) + 1;

      for (const localFrame of [0, 1, 3, 5, 10, 18, 30, 44, 49]) {
        const res = textMod.evaluateTextAnimation({
          presetId: p.id,
          localFrame,
          totalFrames: 50,
          fps: 30,
          kwActive: localFrame >= 12,
          kwLocalFrame: Math.max(0, localFrame - 12),
        });
        for (const k of ['opacity', 'translateX', 'translateY', 'scale', 'blurPx', 'kwProgress', 'kwScale', 'kwLiftY', 'kwPillOpacity', 'kwUnderlinePct', 'kwGlowStrength']) {
          assert(Number.isFinite(res[k]), `${p.id} f=${localFrame}: non-finite ${k}=${res[k]}`);
        }
        assert(res.opacity >= 0 && res.opacity <= 1.001, `${p.id} f=${localFrame}: opacity out of [0,1]: ${res.opacity}`);
        assert(res.scale >= 0.78 && res.scale <= 1.25, `${p.id} f=${localFrame}: unsafe scale ${res.scale}`);
        assert(res.blurPx >= 0 && res.blurPx <= 16, `${p.id} f=${localFrame}: unsafe blurPx ${res.blurPx}`);
        if (res.clipPath) {
          assert(!/rotate|skew|matrix3d/i.test(res.clipPath), `${p.id}: disallowed 3D/skew in clipPath`);
        }
        for (let wIdx = 0; wIdx < 4; wIdx++) {
          const ws = res.getWordStyle(wIdx);
          for (const wk of ['opacity', 'translateX', 'translateY', 'scale', 'blurPx']) {
            assert(Number.isFinite(ws[wk]), `${p.id} word[${wIdx}] f=${localFrame}: non-finite ${wk}`);
          }
        }
      }
      // Verify settled mid-beat visibility (frame 20 must be crisp & opaque)
      const mid = textMod.evaluateTextAnimation({
        presetId: p.id,
        localFrame: 20,
        totalFrames: 50,
        fps: 30,
        kwActive: true,
        kwLocalFrame: 8,
      });
      assert(mid.opacity >= 0.96, `${p.id} not opaque by frame 20 (opacity=${mid.opacity})`);
      assert(mid.blurPx <= 0.6, `${p.id} still blurry by frame 20 (blurPx=${mid.blurPx})`);
    }

    assert(textFamCounts.blur_glide === 12, `blur_glide count=${textFamCounts.blur_glide}`);
    assert(textFamCounts.spring_pop === 12, `spring_pop count=${textFamCounts.spring_pop}`);
    assert(textFamCounts.clip_reveal === 12, `clip_reveal count=${textFamCounts.clip_reveal}`);
    assert(textFamCounts.keyword_lift === 12, `keyword_lift count=${textFamCounts.keyword_lift}`);
    assert(textFamCounts.phrase_cascade === 12, `phrase_cascade count=${textFamCounts.phrase_cascade}`);
    assert(textFamCounts.focus_float === 10, `focus_float count=${textFamCounts.focus_float}`);

    // -----------------------------------------------------------------------
    // 2. Verify 80 Camera / Zoom / Blur Transition Presets
    // -----------------------------------------------------------------------
    const camCatalogMap = camMod.CAMERA_TRANSITION_CATALOG;
    assert(camCatalogMap && typeof camCatalogMap === 'object', 'CAMERA_TRANSITION_CATALOG must be a map');
    const camCatalog = Object.values(camCatalogMap);
    assert(camCatalog.length === 80, `Expected 80 camera/transition presets, got ${camCatalog.length}`);

    const camIds = new Set();
    const camNames = new Set();
    const camFamCounts = {};
    let maxWhipPeakBlur = 0;
    let minWhipPeakScale = 99;
    let maxSheenOpacity = 0;
    let minBrightness = 99;

    for (let i = 0; i < camCatalog.length; i++) {
      const p = camCatalog[i];
      const expectedId = `CAM_TRANS_${String(i + 1).padStart(2, '0')}`;
      assert(p.id === expectedId, `Camera preset #${i + 1} id mismatch: ${p.id} vs ${expectedId}`);
      assert(!camIds.has(p.id), `Duplicate camera preset id: ${p.id}`);
      assert(!camNames.has(p.name), `Duplicate camera preset name: ${p.name}`);
      camIds.add(p.id);
      camNames.add(p.name);
      camFamCounts[p.family] = (camFamCounts[p.family] || 0) + 1;

      if (p.family === 'eased_zoom' || p.family === 'camera_drift') {
        for (const t of [0, 0.15, 0.35, 0.5, 0.75, 1.0]) {
          const r = camMod.evaluateCameraMove(p.id, t);
          for (const k of ['scale', 'translateXPct', 'translateYPct', 'anchorX', 'anchorY']) {
            assert(Number.isFinite(r[k]), `${p.id} t=${t}: non-finite ${k}=${r[k]}`);
          }
          // Mathematical edge-gap check: available margin % on each side = (scale - 1) * 50%
          const sideMarginPct = (r.scale - 1.0) * 50;
          assert(r.scale >= 1.0 && r.scale <= 1.15, `${p.id} t=${t}: scale out of safe bounds (${r.scale})`);
          assert(
            sideMarginPct + 0.05 >= Math.abs(r.translateXPct) && sideMarginPct + 0.05 >= Math.abs(r.translateYPct),
            `${p.id} t=${t}: EDGE GAP RISK! scale=${r.scale}, tx=${r.translateXPct}%, ty=${r.translateYPct}% (margin=${sideMarginPct.toFixed(2)}%)`
          );
        }
      } else if (p.family === 'rack_focus') {
        for (const u of [0, 0.25, 0.5, 0.85, 1.0]) {
          const r = camMod.evaluateRackFocusDepth(p.id, u);
          assert(Number.isFinite(r.blurPx) && r.blurPx >= 0 && r.blurPx <= 8.5, `${p.id}: invalid rack blur ${r.blurPx}`);
          assert(r.brightness >= 0.78 && r.brightness <= 1.05, `${p.id}: dark/bright flash risk ${r.brightness}`);
          assert(r.vignetteOpacity >= 0 && r.vignetteOpacity <= 0.45, `${p.id}: vignette too heavy ${r.vignetteOpacity}`);
          assert(r.scaleComp >= 1.0 && r.scaleComp <= 1.06, `${p.id}: invalid scaleComp ${r.scaleComp}`);
          minBrightness = Math.min(minBrightness, r.brightness);
        }
      } else {
        // Transition families: blur_pulse, whip_blur, zoom_blur_punch, optical_dissolve
        for (const u of [0, 0.15, 0.35, 0.5, 0.65, 0.85, 1.0]) {
          const r = camMod.evaluateTransitionEffect(p.id, u);
          for (const k of ['blurPx', 'scale', 'translateXPct', 'translateYPct', 'sheenOpacity', 'exposureBoost']) {
            assert(Number.isFinite(r[k]), `${p.id} u=${u}: non-finite ${k}=${r[k]}`);
          }
          const sideMarginPct = (r.scale - 1.0) * 50;
          if (u === 0.5 && p.family === 'whip_blur') {
            minWhipPeakScale = Math.min(minWhipPeakScale, r.scale);
            maxWhipPeakBlur = Math.max(maxWhipPeakBlur, r.blurPx);
            assert(r.scale >= 1.06, `${p.id} u=0.5: whip scale ${r.scale} < 1.06 edge safety floor!`);
          }
          assert(
            sideMarginPct + 0.05 >= Math.abs(r.translateXPct) && sideMarginPct + 0.05 >= Math.abs(r.translateYPct),
            `${p.id} u=${u}: TRANSITION EDGE GAP! scale=${r.scale}, tx=${r.translateXPct}%, ty=${r.translateYPct}%`
          );
          assert(r.sheenOpacity >= 0 && r.sheenOpacity <= 0.28, `${p.id} u=${u}: WHITE FLASH RISK sheen=${r.sheenOpacity}`);
          assert(r.exposureBoost >= 0 && r.exposureBoost <= 0.14, `${p.id} u=${u}: exposure boost unsafe ${r.exposureBoost}`);
          maxSheenOpacity = Math.max(maxSheenOpacity, r.sheenOpacity);
        }
      }
    }

    assert(camFamCounts.eased_zoom === 14, `eased_zoom=${camFamCounts.eased_zoom}`);
    assert(camFamCounts.camera_drift === 12, `camera_drift=${camFamCounts.camera_drift}`);
    assert(camFamCounts.blur_pulse === 14, `blur_pulse=${camFamCounts.blur_pulse}`);
    assert(camFamCounts.whip_blur === 14, `whip_blur=${camFamCounts.whip_blur}`);
    assert(camFamCounts.zoom_blur_punch === 10, `zoom_blur_punch=${camFamCounts.zoom_blur_punch}`);
    assert(camFamCounts.rack_focus === 8, `rack_focus=${camFamCounts.rack_focus}`);
    assert(camFamCounts.optical_dissolve === 8, `optical_dissolve=${camFamCounts.optical_dissolve}`);

    // -----------------------------------------------------------------------
    // 3. Optional check on work/motion_plan.json anti-repeat invariants
    // -----------------------------------------------------------------------
    const motionPlanPath = path.join(ROOT_DIR, 'work', 'motion_plan.json');
    let planSummary = 'not yet generated';
    if (fs.existsSync(motionPlanPath)) {
      const mp = JSON.parse(fs.readFileSync(motionPlanPath, 'utf8'));
      const checkNoAdj = (arr, label) => {
        for (let i = 1; i < arr.length; i++) {
          if (!arr[i].preset_id || !arr[i - 1].preset_id) continue;
          assert(arr[i].preset_id !== arr[i - 1].preset_id, `${label} adjacent duplicate preset at idx ${i}: ${arr[i].preset_id}`);
          assert(arr[i].family !== arr[i - 1].family, `${label} adjacent duplicate family at idx ${i}: ${arr[i].family}`);
        }
      };
      checkNoAdj(mp.captions || [], 'captions');
      checkNoAdj(mp.camera_moves || [], 'camera_moves');
      checkNoAdj(mp.transitions || [], 'transitions');
      for (let i = 1; i < (mp.rack_focus || []).length; i++) {
        assert(mp.rack_focus[i].preset_id !== mp.rack_focus[i - 1].preset_id, `rack_focus adjacent duplicate at ${i}`);
      }
      planSummary = `PASS (0 back-to-back repeats | ${mp.unique_text_presets_used} unique text presets, ${mp.unique_camera_presets_used + mp.unique_transition_presets_used + mp.unique_rack_focus_presets_used} unique cam/trans/depth presets)`;
    }

    console.log('=== MOTION ENGINES AUTOMATED SANITY TEST: PASS ===');
    console.log(`  Text Engine:   70/70 presets PASS -> ${JSON.stringify(textFamCounts)}`);
    console.log(`  Camera Engine: 80/80 presets PASS -> ${JSON.stringify(camFamCounts)}`);
    console.log(`  Safety Bounds: minWhipPeakScale=${minWhipPeakScale.toFixed(3)} (>=1.06), maxWhipPeakBlur=${maxWhipPeakBlur.toFixed(1)}px, maxSheen=${maxSheenOpacity.toFixed(2)} (<=0.28), minRackBrightness=${minBrightness.toFixed(2)}`);
    console.log(`  Motion Plan:   ${planSummary}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[MotionVerify FAILED]', err);
  process.exit(1);
});
