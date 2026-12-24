/**
 * Dynamic Transcript-Driven Semantic Story Beat Planner (100% Video-Agnostic)
 *
 * Works on ANY Burmese talking-head video of ANY duration:
 *   - Derives pure semantic `story_beat` overlays directly from `baseTimeline.captions`
 *     (zero hardcoded script text, zero hardcoded timestamps).
 *   - Loads Custom-First SFX pools from `style_brain/sfx_catalog.json` (custom Google Drive
 *     uploads prioritized over bundled `assets/sfx/{whoosh,pop,click,chime,riser}/`).
 *   - Builds smooth non-jarring camera moves + optical blur transitions.
 *   - Preserves 100% of acoustic forced-alignment timestamps on captions.
 *   - Picks 6 well-spaced Gate 3 `preview_frames` covering distinct visual moments.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SFX_CATALOG_PATH = path.join(ROOT_DIR, 'style_brain', 'sfx_catalog.json');

const BURMESE_DIGITS = { '၀': '0', '၁': '1', '၂': '2', '၃': '3', '၄': '4', '၅': '5', '၆': '6', '၇': '7', '၈': '8', '၉': '9' };

function stripMarkup(text) {
  return String(text || '').replace(/\*\*/g, '').replace(/\*/g, '').trim();
}

function shortPhrase(text, maxChars = 32) {
  const clean = stripMarkup(text).replace(/[။၊!?]+$/, '').trim();
  if (clean.length <= maxChars) return clean;
  const words = clean.split(/\s+/);
  let out = '';
  for (const w of words) {
    if ((out + ' ' + w).trim().length > maxChars && out.length >= 10) break;
    out = (out + ' ' + w).trim();
  }
  return out || clean.slice(0, maxChars);
}

function extractNumberToken(text) {
  const clean = stripMarkup(text);
  const m = clean.match(/([0-9၀-၉]+(?:\.[0-9၀-၉]+)?\s*(?:%|x|X|K|M|\/[0-9၀-၉]+)?)/);
  if (!m) return null;
  const latin = m[1].replace(/[၀-၉]/g, (d) => BURMESE_DIGITS[d] || d).trim();
  return latin || null;
}

function loadCustomFirstSfxPools() {
  const pools = { whoosh: [], pop: [], click: [], chime: [], riser: [], impact: [] };
  if (fs.existsSync(SFX_CATALOG_PATH)) {
    try {
      const cat = JSON.parse(fs.readFileSync(SFX_CATALOG_PATH, 'utf8'));
      const entries = (cat.sfx || []).filter((s) => !s.error && s.asset_path);
      // Sort Custom-First (priority 100 before bundled priority 10)
      entries.sort((a, b) => (b.priority || 0) - (a.priority || 0));

      const hasCustomByBucket = {};
      for (const e of entries) {
        const b = pools[e.bucket] ? e.bucket : 'pop';
        if (e.source === 'custom_drive') hasCustomByBucket[b] = true;
      }

      for (const e of entries) {
        const b = pools[e.bucket] ? e.bucket : 'pop';
        // Custom-First: if user uploaded custom SFX for this bucket, prioritize them first
        if (hasCustomByBucket[b] && e.source !== 'custom_drive') continue;
        pools[b].push(e.asset_path);
      }

      // If any bucket is still empty (e.g. impact uses riser/whoosh), fill from all entries
      for (const b of Object.keys(pools)) {
        if (pools[b].length === 0) {
          const fallback = entries.filter((e) => e.bucket === b || (b === 'impact' && (e.bucket === 'riser' || e.bucket === 'whoosh')));
          for (const e of fallback) pools[b].push(e.asset_path);
        }
      }
    } catch {
      // Fall through to bundled defaults below
    }
  }

  const defaults = {
    whoosh: [
      'assets/sfx/whoosh/SFX- Swoosh18.mp3',
      'assets/sfx/whoosh/SFX- Swoosh19.mp3',
      'assets/sfx/whoosh/SFX- Swoosh15.mp3',
      'assets/sfx/whoosh/SFX- Swoosh16.mp3',
    ],
    pop: [
      'assets/sfx/pop/SoundsCrate-Stylized_Bubble_Pop_1.mp3',
      'assets/sfx/pop/SoundsCrate-Stylized_Bubble_Pop_2.mp3',
      'assets/sfx/pop/mixkit-explainer-video-pops-whoosh-light-pop-3005.wav',
      'assets/sfx/pop/Pop-sound-effect.mp3',
    ],
    click: [
      'assets/sfx/click/GUI, Select.mp3',
      'assets/sfx/click/Tech Button 01.mp3',
      'assets/sfx/click/Digital SLR, Sony Alpha, Take Photo, Shutter Click Only.mp3',
    ],
    chime: [
      'assets/sfx/chime/Correct Tone.mp3',
      'assets/sfx/chime/Notification, Message, Text.mp3',
      'assets/sfx/chime/Mobile Phone, Notification Tone 02.mp3',
    ],
    riser: [
      'assets/sfx/riser/mixkit-fast-small-sweep-transition-166.wav',
      'assets/sfx/riser/SoundsCrate-Motion_Design_Riser_2.mp3',
      'assets/sfx/riser/Impact whoosh.wav',
    ],
    impact: [
      'assets/sfx/riser/Impact whoosh.wav',
      'assets/sfx/riser/Punch whoosh.wav',
      'assets/sfx/whoosh/Cool whoosh.wav',
    ],
  };

  for (const k of Object.keys(defaults)) {
    if (pools[k].length === 0) pools[k] = defaults[k];
  }
  return pools;
}

function pickIconForText(text, idx) {
  const t = String(text || '').toLowerCase();
  if (/video|content|reel|tiktok|youtube|camera/.test(t)) return 'video';
  if (/စာအုပ်|book|ဖတ်|သင်|learn|guide|pdf/.test(t)) return 'book';
  if (/စကား|speak|mic|podcast|ပြော/.test(t)) return 'mic';
  if (/တိုးတက်|growth|profit|view|%|scale|ရလဒ်/.test(t)) return 'trend';
  if (/အဆင့်|step|နည်းလမ်း|plan|cycle/.test(t)) return 'steps';
  if (/ကာကွယ်|safe|risk|အန္တရာယ်|shield/.test(t)) return 'shield';
  const icons = ['book', 'trend', 'mic', 'video', 'steps', 'shield', 'content'];
  return icons[idx % icons.length];
}

function generateDynamicStoryBeats(captions, duration) {
  // Keep user-supplied story_beat overlays if already explicitly authored for this video
  const safeCaps = Array.isArray(captions) ? captions : [];
  const beats = [];

  const capAtTime = (sec) => {
    if (safeCaps.length === 0) return null;
    const hit = safeCaps.find((c) => sec >= c.start_sec && sec <= c.end_sec);
    if (hit) return hit;
    return safeCaps.reduce((best, c) =>
      Math.abs((c.start_sec + c.end_sec) / 2 - sec) < Math.abs((best.start_sec + best.end_sec) / 2 - sec) ? c : best
    );
  };

  // Beat 1: Opening Hook (0.0s .. ~3.2s)
  const firstCap = safeCaps[0];
  const secondCap = safeCaps[1];
  const hookEnd = Math.min(duration - 0.5, Math.max(2.6, Math.min(3.8, (firstCap?.end_sec || 3.2) + 0.4)));
  const hookTitle = firstCap ? shortPhrase(firstCap.text, 30) : 'အဓိက အချက်';
  const hookSub = secondCap ? shortPhrase(secondCap.text, 34) : 'အစကနေ အဆုံး ကြည့်ပါ';
  const hookBadge = (firstCap?.emphasis_words?.[0]) ? shortPhrase(firstCap.emphasis_words[0], 18) : 'အဓိက';

  beats.push({
    id: 'sb_01_hook',
    kind: 'story_beat',
    intent: 'hook',
    start_sec: 0.0,
    end_sec: Number(hookEnd.toFixed(2)),
    badge: hookBadge,
    title: hookTitle,
    subtitle: hookSub,
    stat_value: '01',
    left_label: 'အရင်နည်း',
    right_label: 'နည်းလမ်းသစ်',
    icon: pickIconForText(hookTitle, 0),
    sfx_type: 'impact',
  });

  // Dynamically space semantic visual beats every ~7-10s across the rest of the video
  const intentCycle = [
    { intent: 'icon_burst', sfx: 'pop', badge: 'အချက်အလက်' },
    { intent: 'comparison', sfx: 'whoosh', badge: 'နှိုင်းယှဉ်ချက်' },
    { intent: 'headline_slam', sfx: 'impact', badge: 'အဓိကအချက်' },
    { intent: 'stat_number', sfx: 'impact', badge: 'ကိန်းဂဏန်း' },
    { intent: 'progress_metric', sfx: 'pop', badge: 'တိုးတက်မှု' },
    { intent: 'steps_focus', sfx: 'whoosh', badge: 'အဆင့်များ' },
    { intent: 'topic_tag', sfx: 'click', badge: 'မှတ်သားရန်' },
    { intent: 'risk_gauge', sfx: 'whoosh', badge: 'သတိပြုရန်' },
  ];

  const interval = duration < 30 ? 5.5 : duration < 75 ? 7.5 : 9.0;
  let cursor = Math.max(hookEnd + 2.2, 5.5);
  let idx = 0;

  while (cursor < duration - 3.2 && idx < 18) {
    const cap = capAtTime(cursor);
    const nextCap = cap ? safeCaps.find((c) => c.start_sec >= cap.end_sec - 0.05 && c.id !== cap.id) : null;
    const rawText = cap ? stripMarkup(cap.text) : '';
    const numTok = extractNumberToken(rawText);

    // Choose semantic intent — upgrade to stat_number when a real number appears in speech!
    let spec = intentCycle[idx % intentCycle.length];
    if (numTok && idx % 2 === 1) {
      spec = { intent: 'stat_number', sfx: 'impact', badge: 'ကိန်းဂဏန်း' };
    }

    const startSec = Number((cap ? Math.max(cursor - 0.8, cap.start_sec) : cursor).toFixed(2));
    const beatDur = spec.intent === 'steps_focus' || spec.intent === 'risk_gauge' ? 4.2 : 3.2;
    const endSec = Number(Math.min(duration - 0.8, startSec + beatDur).toFixed(2));

    if (endSec - startSec >= 1.8) {
      const title = cap ? shortPhrase(cap.text, 30) : `အချက် ${idx + 2}`;
      const sub = nextCap ? shortPhrase(nextCap.text, 32) : shortPhrase(rawText, 32);
      const emph = cap?.emphasis_words?.[0] ? shortPhrase(cap.emphasis_words[0], 18) : spec.badge;
      const pctNum = numTok && numTok.includes('%') ? Math.max(25, Math.min(98, parseInt(numTok, 10) || 80)) : 75 + ((idx * 7) % 20);

      const beat = {
        id: `sb_${String(idx + 2).padStart(2, '0')}_${spec.intent}`,
        kind: 'story_beat',
        intent: spec.intent,
        start_sec: startSec,
        end_sec: endSec,
        badge: emph,
        title,
        subtitle: sub,
        icon: pickIconForText(rawText, idx + 1),
        sfx_type: spec.sfx,
      };

      if (spec.intent === 'stat_number') {
        beat.stat_value = numTok || `${String(idx + 1).padStart(2, '0')}`;
        beat.dot_total = 10;
        beat.dot_highlight = Math.min(10, Math.max(3, parseInt(numTok || '8', 10) || 8));
      } else if (spec.intent === 'comparison') {
        beat.left_label = 'အရင်ပုံစံ';
        beat.right_label = emph || 'နည်းလမ်းသစ်';
      } else if (spec.intent === 'progress_metric') {
        beat.stat_value = `${pctNum}%`;
        beat.metric_pct = pctNum;
      } else if (spec.intent === 'steps_focus') {
        beat.stat_value = '3 STEPS';
        beat.steps = [
          { label: 'စတင်ပါ' },
          { label: emph || 'လေ့ကျင့်ပါ' },
          { label: 'ရလဒ်ထုတ်ပါ' },
        ];
      } else if (spec.intent === 'risk_gauge') {
        beat.stat_value = 'CHECK';
        beat.left_label = 'စိတ်ချရ';
        beat.right_label = 'သတိထား';
        beat.needle_pct = 72;
      }

      beats.push(beat);
    }

    cursor = endSec + Math.max(2.5, interval - beatDur);
    idx++;
  }

  return beats;
}

export function buildStoryBeatPlan(baseTimeline, engineId) {
  const duration = Math.max(3, Number(baseTimeline.duration_sec || 30));
  const captionsIn = Array.isArray(baseTimeline.captions) ? baseTimeline.captions : [];

  // Preserve custom user-authored story_beat overlays if already present and marked manual,
  // otherwise build fresh semantic beats from the actual Burmese transcript.
  const existingBeats = (baseTimeline.overlays || []).filter((o) => o.kind === 'story_beat' && o.manual === true);
  const beats = existingBeats.length > 0 ? existingBeats : generateDynamicStoryBeats(captionsIn, duration);

  // Smooth optical transitions on major cutaway moments (skipped in MinimalDoc for pure authority flow)
  const transitionOverlays = [];
  const majorIntents = new Set(['comparison', 'headline_slam', 'stat_number', 'steps_focus', 'risk_gauge']);
  if (engineId !== 'Style_MinimalDoc') {
    beats.forEach((b, idx) => {
      if (b.start_sec > 0.5 && majorIntents.has(b.intent)) {
        transitionOverlays.push({
          id: `tr_${String(idx + 1).padStart(2, '0')}`,
          kind: 'optical_blur_transition',
          start_sec: Math.max(0.2, Number((b.start_sec - 0.14).toFixed(2))),
          end_sec: Number(Math.min(duration - 0.05, b.start_sec + 0.14).toFixed(2)),
          blur_px: 12,
          whip_scale: 1.08,
        });
      }
    });
  }

  // Smooth rhythmic camera moves covering full duration dynamically
  const cameraMoves = [];
  const segLen = Math.max(6.0, Math.min(12.0, duration / Math.max(2, Math.round(duration / 9.5))));
  const movePattern = [
    { type: 'push_in', from_scale: 1.0, to_scale: 1.06, anchor_y_pct: 36 },
    { type: 'punch_in', from_scale: 1.05, to_scale: 1.09, anchor_y_pct: 35 },
    { type: 'pull_out', from_scale: 1.07, to_scale: 1.01, anchor_y_pct: 36 },
    { type: 'push_in', from_scale: 1.01, to_scale: 1.07, anchor_y_pct: 35 },
  ];
  let camT = 0.0;
  let camIdx = 0;
  while (camT < duration - 0.2) {
    const nextT = Math.min(duration, Number((camT + segLen).toFixed(2)));
    const spec = movePattern[camIdx % movePattern.length];
    cameraMoves.push({
      start_sec: Number(camT.toFixed(2)),
      end_sec: nextT,
      ...spec,
    });
    camT = nextT;
    camIdx++;
  }

  // Custom-First single-hit SFX cues (pre-normalized in render_and_mix.py -> loud, punchy, audible!)
  const sfxPools = loadCustomFirstSfxPools();
  const poolIdx = { whoosh: 0, pop: 0, click: 0, chime: 0, riser: 0, impact: 0 };
  const nextSfx = (cat) => {
    const arr = sfxPools[cat] || sfxPools.pop;
    const f = arr[poolIdx[cat] % arr.length];
    poolIdx[cat]++;
    return f;
  };
  const gainFor = (cat) => {
    if (cat === 'whoosh' || cat === 'riser') return -9.6;
    if (cat === 'impact') return -7.4;
    if (cat === 'chime') return -7.2;
    if (cat === 'click') return -7.0;
    return -6.8;
  };

  const sfxCues = [];
  for (const b of beats) {
    const cat = b.sfx_type || 'pop';
    const at = b.start_sec < 0.05 ? 0.06 : b.start_sec;
    sfxCues.push({
      at_sec: Number(at.toFixed(2)),
      sfx_file: nextSfx(cat),
      sfx_category: cat,
      volume_db: gainFor(cat),
      reason: `${b.intent} (${b.id})`,
    });
    if (majorIntents.has(b.intent) && b.end_sec < duration - 0.8) {
      sfxCues.push({
        at_sec: Number((b.end_sec - 0.06).toFixed(2)),
        sfx_file: nextSfx('whoosh'),
        sfx_category: 'whoosh',
        volume_db: -10.0,
        reason: `exit ${b.id}`,
      });
    }
  }

  // Add subtle keyword pops every ~4-5s in quiet gaps so pacing stays crisp (~1 SFX per 3.5-5s)
  for (let i = 1; i < captionsIn.length; i++) {
    const c = captionsIn[i];
    if (c.start_sec > duration - 0.6) continue;
    const hasEmph = Array.isArray(c.emphasis_words) && c.emphasis_words.length > 0;
    const farEnough = sfxCues.every((s) => Math.abs(s.at_sec - c.start_sec) >= 3.6);
    if (hasEmph && farEnough) {
      const cat = i % 3 === 0 ? 'chime' : i % 2 === 0 ? 'click' : 'pop';
      sfxCues.push({
        at_sec: Number(c.start_sec.toFixed(2)),
        sfx_file: nextSfx(cat),
        sfx_category: cat,
        volume_db: gainFor(cat),
        reason: `keyword accent (cap #${c.id})`,
      });
    }
  }
  sfxCues.sort((a, b) => a.at_sec - b.at_sec);

  // Preserve exact forced-alignment timestamps on every caption; snap beat #1 cleanly to 0.000s if < 0.15s
  const captions = captionsIn.map((c, idx) => {
    const out = { ...c };
    if (idx === 0 && out.start_sec > 0 && out.start_sec < 0.15) {
      out.start_sec = 0.0;
    }
    return out;
  });

  // Build 6 representative Gate 3 preview frames across distinct beats
  const previewFrames = [];
  const usedSecs = [];
  const pickSec = (sec, slot) => {
    const clamped = Number(Math.max(0.2, Math.min(duration - 0.3, sec)).toFixed(2));
    if (usedSecs.every((u) => Math.abs(u - clamped) >= Math.min(1.5, duration / 12))) {
      usedSecs.push(clamped);
      previewFrames.push({ slot, sec: clamped });
    }
  };
  for (const b of beats) {
    if (previewFrames.length >= 5) break;
    pickSec((b.start_sec + b.end_sec) * 0.5, `${previewFrames.length + 1}. ${b.intent.toUpperCase()}`);
  }
  const fallbackFracs = [0.06, 0.22, 0.40, 0.58, 0.76, 0.92];
  let fbIdx = 0;
  while (previewFrames.length < 6 && fbIdx < fallbackFracs.length) {
    const s = Number((duration * fallbackFracs[fbIdx]).toFixed(2));
    previewFrames.push({ slot: `${previewFrames.length + 1}. FRAME`, sec: s });
    fbIdx++;
  }

  const cleanOverlays = [
    ...beats.map(({ sfx_type, ...rest }) => rest),
    ...transitionOverlays,
  ];

  return {
    overlays: cleanOverlays,
    camera_moves: cameraMoves,
    sfx_cues: sfxCues,
    captions,
    preview_frames: previewFrames.slice(0, 6),
  };
}
