#!/usr/bin/env node
/**
 * Gate 3 — 6-Frame Visual Contact Sheet Preview Exporter
 *
 * Reads work/timeline.json (enriching font optical ratios from style_brain/font_catalog.json),
 * stages the cut video + chosen 2 Burmese Unicode fonts into remotion/public/,
 * renders 6 representative frames across the edit via Remotion Chromium (HarfBuzz),
 * and stitches them into output/preview/contact_sheet.png labeled with exact timestamps,
 * Primary/Accent font filenames, optical ratios, and calculated CSS px sizes.
 *
 * Usage:
 *   node scripts/export_preview.mjs
 *   node scripts/export_preview.mjs --timeline work/timeline.json
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const REMOTION_DIR = path.join(ROOT_DIR, 'remotion');
const REMOTION_PUBLIC_DIR = path.join(REMOTION_DIR, 'public');
const FONT_CATALOG_PATH = path.join(ROOT_DIR, 'style_brain', 'font_catalog.json');
const DEFAULT_TIMELINE_PATH = path.join(ROOT_DIR, 'work', 'timeline.json');
const PREVIEW_OUT_PATH = path.join(ROOT_DIR, 'output', 'preview', 'contact_sheet.png');

const remotionRequire = createRequire(path.join(REMOTION_DIR, 'package.json'));

function parseArgs(argv) {
  const args = { timeline: DEFAULT_TIMELINE_PATH, out: PREVIEW_OUT_PATH, skipAudioClip: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--timeline' && argv[i + 1]) args.timeline = path.resolve(argv[++i]);
    if (argv[i] === '--out' && argv[i + 1]) args.out = path.resolve(argv[++i]);
    if (argv[i] === '--skip-audio-clip') args.skipAudioClip = true;
  }
  return args;
}

function findChromeExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const candidates =
    process.platform === 'win32'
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

function findPythonBin() {
  const venvPy = process.platform === 'win32'
    ? path.join(ROOT_DIR, '.venv', 'Scripts', 'python.exe')
    : path.join(ROOT_DIR, '.venv', 'bin', 'python');
  if (fs.existsSync(venvPy)) return venvPy;
  return process.platform === 'win32' ? 'python' : 'python3';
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

function enrichFontSpec(spec, fontCatalog) {
  if (!spec || !fontCatalog?.fonts) return spec;
  const match = fontCatalog.fonts.find(
    (f) => f.file === spec.file || f.filename === spec.file || f.asset_path === spec.asset_path
  );
  if (!match) return spec;
  return {
    ...spec,
    file: match.file,
    asset_path: match.asset_path,
    optical_scale_ratio: spec.optical_scale_ratio ?? match.optical_scale_ratio,
    body_scale_ratio: spec.body_scale_ratio ?? match.body_scale_ratio,
    recommended_line_height: spec.recommended_line_height ?? match.recommended_line_height,
  };
}

function stageRemotionAssets(timeline) {
  const fontCatalog = fs.existsSync(FONT_CATALOG_PATH)
    ? JSON.parse(fs.readFileSync(FONT_CATALOG_PATH, 'utf8'))
    : null;

  const staged = JSON.parse(JSON.stringify(timeline));
  staged.fonts.primary = enrichFontSpec(staged.fonts.primary, fontCatalog);
  staged.fonts.accent = enrichFontSpec(staged.fonts.accent, fontCatalog);

  // Stage exact 2 chosen Burmese Unicode fonts into remotion/public/fonts/
  for (const role of ['primary', 'accent']) {
    const fSpec = staged.fonts[role];
    const srcPath = path.isAbsolute(fSpec.asset_path || '')
      ? fSpec.asset_path
      : path.join(ROOT_DIR, fSpec.asset_path || path.join('assets', 'fonts', fSpec.file));
    if (!fs.existsSync(srcPath)) {
      throw new Error(`Missing ${role} Burmese font file: ${srcPath}`);
    }
    const ext = path.extname(srcPath).toLowerCase() || '.ttf';
    const relPublic = `fonts/${role}${ext}`;
    linkOrCopy(srcPath, path.join(REMOTION_PUBLIC_DIR, relPublic));
    fSpec.public_src = relPublic;
  }

  // Stage cut video (hardlink = zero extra disk space)
  const rawVideoPath = staged.video_src
    ? path.isAbsolute(staged.video_src)
      ? staged.video_src
      : path.join(ROOT_DIR, staged.video_src)
    : path.join(ROOT_DIR, 'work', 'cut_video.mp4');

  if (fs.existsSync(rawVideoPath)) {
    const relMedia = 'media/cut_video.mp4';
    linkOrCopy(rawVideoPath, path.join(REMOTION_PUBLIC_DIR, relMedia));
    staged.video_public_src = relMedia;
  }

  // Stage transparent foreground person matte (VP9 yuva420p WebM) if present
  const rawPersonFg = staged.person_fg_src
    ? path.isAbsolute(staged.person_fg_src)
      ? staged.person_fg_src
      : path.join(ROOT_DIR, staged.person_fg_src)
    : path.join(ROOT_DIR, 'work', 'person_fg.webm');

  if (fs.existsSync(rawPersonFg)) {
    const relFg = 'media/person_fg.webm';
    linkOrCopy(rawPersonFg, path.join(REMOTION_PUBLIC_DIR, relFg));
    staged.person_fg_public_src = relFg;
  }

  // Stage any behind-subject demo card stills
  for (const ov of staged.overlays || []) {
    if (Array.isArray(ov.card_sources) && ov.card_sources.length > 0) {
      const stagedImgs = [];
      for (let i = 0; i < ov.card_sources.length; i++) {
        const src = path.isAbsolute(ov.card_sources[i])
          ? ov.card_sources[i]
          : path.join(ROOT_DIR, ov.card_sources[i]);
        if (fs.existsSync(src)) {
          const ext = path.extname(src).toLowerCase() || '.jpg';
          const relCard = `media/demo_cards/${ov.id}_${i + 1}${ext}`;
          linkOrCopy(src, path.join(REMOTION_PUBLIC_DIR, relCard));
          stagedImgs.push(relCard);
        }
      }
      ov.card_images = stagedImgs;
    }
  }

  return staged;
}

function pickSixRepresentativeFrames(timeline) {
  const fps = timeline.fps || 30;
  const duration = Math.max(1, timeline.duration_sec || 10);
  const maxFrame = Math.max(0, Math.ceil(duration * fps) - 1);
  const toFrame = (sec) => Math.max(0, Math.min(maxFrame, Math.round(sec * fps)));

  // Use explicit reference-matched preview_frames if supplied in timeline.json
  if (Array.isArray(timeline.preview_frames) && timeline.preview_frames.length === 6) {
    return timeline.preview_frames.map((pf) => ({
      slot: String(pf.slot || 'PREVIEW'),
      sec: Number(pf.sec) || 0,
      frame: toFrame(Number(pf.sec) || 0),
    }));
  }

  const captions = timeline.captions || [];
  const overlays = timeline.overlays || [];
  const mid = (s, e) => s + (e - s) * 0.5;
  const usedSecs = [];
  const isDistinct = (sec, minGap = 2.0) =>
    typeof sec === 'number' &&
    !Number.isNaN(sec) &&
    usedSecs.every((u) => Math.abs(u - sec) >= minGap);

  const choose = (candidates, fallbackFrac) => {
    for (const c of candidates) {
      if (isDistinct(c, 2.0)) {
        usedSecs.push(c);
        return c;
      }
    }
    for (const c of candidates) {
      if (isDistinct(c, 0.8)) {
        usedSecs.push(c);
        return c;
      }
    }
    const fb = duration * fallbackFrac;
    usedSecs.push(fb);
    return fb;
  };

  // Auto-detect Dr Plants editorial style overlays if present
  const hasDrp = overlays.some((o) => String(o.kind || '').startsWith('drp_'));
  if (hasDrp) {
    const pip = overlays.find((o) => o.kind === 'drp_floating_pip_hook');
    const hex = overlays.find((o) => o.kind === 'drp_dark_hexagon_question');
    const pill = overlays.find((o) => o.kind === 'drp_floating_glass_pill');
    const dot = overlays.find((o) => o.kind === 'drp_dot_stat_card');
    const gauge = overlays.find((o) => o.kind === 'drp_gauge_meter_card');
    const lastCap = captions[captions.length - 1];

    const t1 = choose([pip ? mid(pip.start_sec, pip.end_sec) : null], 0.02);
    const t2 = choose([hex ? mid(hex.start_sec, hex.end_sec) : null], 0.15);
    const t3 = choose([pill ? mid(pill.start_sec, pill.end_sec) : null], 0.25);
    const t4 = choose([dot ? dot.start_sec + (dot.end_sec - dot.start_sec) * 0.6 : null], 0.46);
    const t5 = choose([gauge ? gauge.start_sec + (gauge.end_sec - gauge.start_sec) * 0.65 : null], 0.87);
    const t6 = choose([lastCap ? mid(lastCap.start_sec, lastCap.end_sec) : null], 0.96);

    return [
      { slot: '1. PIP HOOK (#02/#03)', sec: t1, frame: toFrame(t1) },
      { slot: '2. DARK HEXAGON (#07)', sec: t2, frame: toFrame(t2) },
      { slot: '3. GLASS PILL (#17)', sec: t3, frame: toFrame(t3) },
      { slot: '4. DOT MATRIX 13/13 (#05)', sec: t4, frame: toFrame(t4) },
      { slot: '5. DOWNSIDE GAUGE (#12)', sec: t5, frame: toFrame(t5) },
      { slot: '6. CLEAN CLOSING (#19)', sec: t6, frame: toFrame(t6) },
    ];
  }

  // Fallback for behind-subject / warm-gold style timelines
  const cardsOv = overlays.find((o) => o.kind === 'behind_subject_cards');
  const t1 = choose(
    [cardsOv ? cardsOv.start_sec + Math.min(1.1, (cardsOv.end_sec - cardsOv.start_sec) * 0.36) : null],
    0.03
  );
  const laptopCap = captions.find((c) => c.start_sec >= 11.0 && c.end_sec <= 25.5);
  const t2 = choose([laptopCap ? mid(laptopCap.start_sec, laptopCap.end_sec) : null], 0.30);
  const flutedOv = overlays.find((o) => o.kind === 'fluted_glass_transition');
  const t3 = choose([flutedOv ? mid(flutedOv.start_sec, flutedOv.end_sec) : null], 0.12);
  const goldBehindOv = overlays.find((o) => o.kind === 'behind_subject_gold_text');
  const t4 = choose(
    [goldBehindOv ? goldBehindOv.start_sec + (goldBehindOv.end_sec - goldBehindOv.start_sec) * 0.5 : null],
    0.75
  );
  const creamOv = overlays.find((o) => o.kind === 'warm_cream_interstitial');
  const t5 = choose([creamOv ? mid(creamOv.start_sec, creamOv.end_sec) : null], 0.66);
  const amberOv = [...overlays].reverse().find((o) => o.kind === 'warm_amber_glass_card');
  const lastCap = captions[captions.length - 1];
  const t6 = choose(
    [
      amberOv ? amberOv.start_sec + (amberOv.end_sec - amberOv.start_sec) * 0.58 : null,
      lastCap ? mid(lastCap.start_sec, lastCap.end_sec) : null,
    ],
    0.95
  );

  return [
    { slot: '1. BEHIND CARDS HOOK (#02)', sec: t1, frame: toFrame(t1) },
    { slot: '2. CLEAN LAPTOP DEMO', sec: t2, frame: toFrame(t2) },
    { slot: '3. FLUTED GLASS (#05)', sec: t3, frame: toFrame(t3) },
    { slot: '4. BEHIND GOLD TEXT (#06)', sec: t4, frame: toFrame(t4) },
    { slot: '5. CREAM INTERSTITIAL (#08)', sec: t5, frame: toFrame(t5) },
    { slot: '6. AMBER 3D GLASS (#04/#18)', sec: t6, frame: toFrame(t6) },
  ];
}

function fmtTs(sec) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = (s - m * 60).toFixed(2).padStart(5, '0');
  return `${String(m).padStart(2, '0')}:${rem}`;
}

function escDrawtext(str) {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%');
}

function findMonoFont() {
  const candidates = [
    'C:/Windows/Fonts/consolab.ttf',
    'C:/Windows/Fonts/arialbd.ttf',
    '/System/Library/Fonts/Menlo.ttc',
    '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function computeOpticalPx(visualPct, ratio, height = 1920) {
  const r = ratio > 0.2 ? ratio : 1.0;
  return Math.round((height * (visualPct / 100)) / r);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(args.timeline)) {
    throw new Error(
      `Missing timeline file: ${args.timeline}\n` +
        'Complete Gate 2 Planning Board first to generate work/timeline.json.'
    );
  }

  const rawTimeline = JSON.parse(fs.readFileSync(args.timeline, 'utf8'));
  const stagedTimeline = stageRemotionAssets(rawTimeline);
  const picks = pickSixRepresentativeFrames(stagedTimeline);

  const { bundle } = remotionRequire('@remotion/bundler');
  const { selectComposition, renderStill } = remotionRequire('@remotion/renderer');

  console.log('[Preview] Bundling Remotion composition...');
  const serveUrl = await bundle({
    entryPoint: path.join(REMOTION_DIR, 'src', 'index.ts'),
    publicDir: REMOTION_PUBLIC_DIR,
  });

  const browserExecutable = findChromeExecutable();
  const glMode = process.env.REMOTION_GL || (process.platform === 'linux' ? 'swangle' : 'angle');
  const inputProps = { timeline: stagedTimeline };
  const composition = await selectComposition({
    serveUrl,
    id: 'TalkingHeadReel',
    inputProps,
    browserExecutable,
    chromiumOptions: { gl: glMode },
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gate3-preview-'));
  try {
    const labeledTiles = [];
    const monoFont = findMonoFont();
    const fontArg = monoFont
      ? `fontfile='${monoFont.replace(/\\/g, '/').replace(/:/g, '\\:')}':`
      : '';

    for (let i = 0; i < picks.length; i++) {
      const p = picks[i];
      const rawPng = path.join(tmpDir, `raw_${i + 1}.png`);
      const tilePng = path.join(tmpDir, `tile_${String(i + 1).padStart(2, '0')}.png`);

      console.log(`[Preview] Rendering ${p.slot} @ ${fmtTs(p.sec)} (frame ${p.frame})...`);
      await renderStill({
        composition,
        serveUrl,
        output: rawPng,
        frame: p.frame,
        inputProps,
        imageFormat: 'png',
        scale: 0.5, // 540x960 crisp preview per tile -> 1660x2060 3x2 contact sheet
        browserExecutable,
        chromiumOptions: { gl: glMode },
      });

      const label = `${p.slot}  |  ${fmtTs(p.sec)}  (f${p.frame})`;
      const vf = [
        'scale=540:960',
        'pad=540:1004:0:44:color=#141922',
        'drawbox=x=0:y=43:w=540:h=1:color=#2c3545:t=fill',
        `drawtext=${fontArg}expansion=none:text='${escDrawtext(label)}':x=14:y=13:fontsize=18:fontcolor=#f0f6fc`,
      ].join(',');

      const res = spawnSync(
        'ffmpeg',
        ['-hide_banner', '-loglevel', 'error', '-i', rawPng, '-vf', vf, '-y', tilePng],
        { encoding: 'utf8' }
      );
      if (res.status !== 0) {
        throw new Error(`FFmpeg tile label failed: ${res.stderr}`);
      }
      labeledTiles.push(tilePng);
    }

    // Compute headline Dual-Font specs for top banner
    const pf = stagedTimeline.fonts.primary;
    const af = stagedTimeline.fonts.accent;
    const sampleCap = (stagedTimeline.captions || [])[0] || {};
    const pPct = sampleCap.visual_height_pct ?? 2.8;
    const aPct = sampleCap.accent_visual_height_pct ?? Number((pPct * 1.45).toFixed(2));
    const pPx = sampleCap.primary_font_size_px ?? computeOpticalPx(pPct, pf.optical_scale_ratio, stagedTimeline.height || 1920);
    const aPx = sampleCap.accent_font_size_px ?? computeOpticalPx(aPct, af.optical_scale_ratio, stagedTimeline.height || 1920);

    const headerLine1 = `GATE 3 VISUAL PREVIEW  |  1080x1920 @ ${stagedTimeline.fps || 30}fps  |  Pattern: ${stagedTimeline.theme?.dual_font_pattern || 'inline_mixed'}`;
    const headerLine2 =
      `PRIMARY: ${pf.file} -> ${pPx}px (${pPct}% / ratio ${pf.optical_scale_ratio}, lh ${Math.max(1.5, pf.recommended_line_height || 1.5)})  |  ` +
      `ACCENT: ${af.file} -> ${aPx}px (${aPct}% / ratio ${af.optical_scale_ratio}, lh ${Math.max(1.5, af.recommended_line_height || 1.5)})`;

    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    const stitchVf = [
      'tile=3x2:padding=12:margin=16:color=#0b0e14',
      'pad=iw:ih+96:0:96:color=#0b0e14',
      'drawbox=x=0:y=94:w=iw:h=2:color=#263042:t=fill',
      `drawtext=${fontArg}expansion=none:text='${escDrawtext(headerLine1)}':x=22:y=18:fontsize=24:fontcolor=#ffffff`,
      `drawtext=${fontArg}expansion=none:text='${escDrawtext(headerLine2)}':x=22:y=56:fontsize=18:fontcolor=#79c0ff`,
    ].join(',');

    const stitch = spawnSync(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel', 'error',
        '-framerate', '1',
        '-i', path.join(tmpDir, 'tile_%02d.png'),
        '-vf', stitchVf,
        '-frames:v', '1',
        '-y', args.out,
      ],
      { encoding: 'utf8' }
    );
    if (stitch.status !== 0) {
      throw new Error(`FFmpeg contact sheet stitch failed: ${stitch.stderr}`);
    }

    console.log(`\n=== GATE 3 CONTACT SHEET READY ===`);
    console.log(`  Saved: ${path.relative(ROOT_DIR, args.out)}`);
    console.log(`  Primary font: ${pf.file} (${pPx}px CSS, ratio ${pf.optical_scale_ratio})`);
    console.log(`  Accent font:  ${af.file} (${aPx}px CSS, ratio ${af.optical_scale_ratio})`);

    // Also render mandatory Gate 3 15-second Audio/SFX + Motion Verification Clip
    if (!args.skipAudioClip) {
      console.log(`\n[Preview] Rendering Gate 3 15s Audio/SFX + Motion Test Clip -> output/preview/sfx_motion_test_15s.mp4 ...`);
      const pyBin = findPythonBin();
      const p15 = spawnSync(
        pyBin,
        [
          path.join(ROOT_DIR, 'scripts', 'render_and_mix.py'),
          '--preview-15s',
          '--preview-start', '0',
          '--preview-duration', '15',
          '--timeline', args.timeline,
          '--output', path.join(ROOT_DIR, 'output', 'preview', 'sfx_motion_test_15s.mp4'),
        ],
        { stdio: 'inherit' }
      );
      if (p15.status !== 0) {
        throw new Error(`15s Audio/SFX preview clip render failed (exit ${p15.status})`);
      }
    }

    console.log(`  HARD STOP: Show contact_sheet.png + sfx_motion_test_15s.mp4 to the user and wait for "Go" before full render.`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[Preview Error]', err);
  process.exit(1);
});
