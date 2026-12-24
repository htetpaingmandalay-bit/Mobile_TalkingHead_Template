import React from 'react';
import {
  AbsoluteFill,
  Easing,
  OffthreadVideo,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { ACCENT_FONT_FAMILY, PRIMARY_FONT_FAMILY } from '../DualFontLoader';
import { OpticalBlurTransition } from '../components/OpticalBlurTransition';
import { SmoothZoomWrapper } from '../components/SmoothZoomWrapper';
import { evaluateTextAnimation } from '../motion/textAnimationCatalog';
import {
  DEFAULT_PALETTE,
  SAFE_BOX_WIDTH,
  SAFE_MARGIN_LEFT,
  clampSafeY,
  getSafeBurmeseLineHeight,
  type CaptionSegment,
  type DynamicStyleConfig,
  type OverlayMove,
  type TimelineSpec,
} from '../types';

export interface StandaloneStyleProps {
  timeline: TimelineSpec;
  videoSrc: string | null;
  styleConfig: DynamicStyleConfig;
}

interface WordToken {
  text: string;
  isAccent: boolean;
}

function tokenizeSplit(cap: CaptionSegment): WordToken[][] {
  const clean = (cap.text || '').replace(/\*\*/g, '').trim();
  if (!clean) return [];
  let marked = cap.text || clean;
  if (!marked.includes('**') && Array.isArray(cap.emphasis_words)) {
    for (const kw of cap.emphasis_words) {
      const k = kw.trim();
      if (k && marked.includes(k) && !marked.includes(`**${k}**`)) {
        marked = marked.replace(k, `**${k}**`);
      }
    }
  }
  const out: WordToken[][] = [];
  let cur: WordToken[] = [];
  for (const part of marked.split(/(\*\*[^*]+\*\*)/g).filter(Boolean)) {
    const isAccent = part.startsWith('**') && part.endsWith('**') && part.length > 4;
    const content = isAccent ? part.slice(2, -2) : part;
    for (const piece of content.split(/(\s+)/)) {
      if (!piece) continue;
      if (/^\s+$/.test(piece)) {
        if (cur.length > 0) {
          out.push(cur);
          cur = [];
        }
      } else {
        cur.push({ text: piece, isAccent });
      }
    }
  }
  if (cur.length > 0) out.push(cur);
  return out;
}

/**
 * ENGINE 3 — Style_SplitStage (True 50/50 Visual Stage / Google Split & Trial Reels World)
 *
 * Visual Identity:
 *  - Clean modern TRUE HORIZONTAL 50/50 SPLIT-SCREEN during key visual moments:
 *      Top 50% (0..920px): Full-width rich motion graphic stage (big animated bar chart,
 *        clean side-by-side comparison, animated progress meter, huge SVG risk gauge, or big takeaway).
 *      Bottom 50% (920..1920px): Clean SHARP full-width speaker frame (edge-to-edge — ZERO arch cutout!).
 *  - Smooth animated transition between Full-Screen A-roll -> 50/50 Top-Graphic Split.
 *  - Captions: Sleek modern translucent subtitle bar anchored cleanly right along the split divider / lower third.
 *  - Forbidden: Zero arch crops, zero forehead pills, zero tiny text (< 40px).
 */
export const Style_SplitStage: React.FC<StandaloneStyleProps> = ({
  timeline,
  videoSrc,
  styleConfig,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const pal = timeline.style_palette || styleConfig.palette || DEFAULT_PALETTE;
  const accent = pal.accent || '#38BDF8';
  const accentSec = pal.accent_secondary || '#0284C7';
  const stageBg1 = pal.bg_primary || '#0B1324';
  const stageBg2 = pal.bg_secondary || '#142442';
  const inkOnAcc = pal.ink_on_accent || '#090D16';

  const overlays = timeline.overlays || [];
  const blurTransitions = overlays.filter((o) => o.kind === 'optical_blur_transition');
  const activeBeat: OverlayMove | undefined = overlays.find(
    (o) => o.kind === 'story_beat' && currentSec >= o.start_sec && currentSec < o.end_sec
  );

  const isSplitActive = Boolean(
    activeBeat &&
      activeBeat.intent !== 'prop_safe_cta' &&
      activeBeat.intent !== 'topic_tag'
  );

  const beatStartF = activeBeat ? Math.round(activeBeat.start_sec * fps) : 0;
  const beatEndF = activeBeat ? Math.round(activeBeat.end_sec * fps) : 1;
  const beatLocalF = Math.max(0, frame - beatStartF);
  const beatTotalF = Math.max(1, beatEndF - beatStartF);

  const splitProgress = isSplitActive
    ? Math.min(
        interpolate(beatLocalF, [0, 9], [0, 1], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
        interpolate(beatLocalF, [Math.max(0, beatTotalF - 7), beatTotalF], [1, 0], { easing: Easing.in(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
      )
    : 0;

  const stageSpring = spring({
    frame: beatLocalF,
    fps,
    config: { damping: 15, stiffness: 190, mass: 0.72 },
    durationInFrames: 12,
  });

  // Top stage height smoothly animates 0 -> 910px (true horizontal 50/50 split!)
  const splitY = Math.round(910 * splitProgress);

  const activeCap = (timeline.captions || []).find(
    (c) => currentSec >= c.start_sec && currentSec < c.end_sec
  );
  const lhP = getSafeBurmeseLineHeight(timeline.fonts.primary);
  const lhA = getSafeBurmeseLineHeight(timeline.fonts.accent);

  let capNode: React.ReactNode = null;
  if (activeCap && activeCap.text.trim()) {
    const sf = Math.round(activeCap.start_sec * fps);
    const ef = Math.round(activeCap.end_sec * fps);
    const lf = Math.max(0, frame - sf);
    const tf = Math.max(1, ef - sf);
    const kwStart = activeCap.highlight_at_sec ?? activeCap.start_sec + 0.25;
    const anim = evaluateTextAnimation({
      presetId: activeCap.text_anim_id || 'TEXT_ANIM_25',
      localFrame: lf,
      totalFrames: tf,
      fps,
      kwLocalFrame: Math.max(0, frame - Math.round(kwStart * fps)),
      kwActive: currentSec >= kwStart,
    });
    const groups = tokenizeSplit(activeCap);
    // Anchor sleek bar right along the split divider when 50/50 is active, or clean lower-third on full A-roll!
    const topPx = isSplitActive && splitProgress > 0.55
      ? Math.max(830, splitY - 82)
      : clampSafeY(activeCap.prop_safe_y_pct ?? 73.0, 190);
    const blurCss = anim.blurPx > 0.15 ? `blur(${anim.blurPx.toFixed(2)}px)` : undefined;

    capNode = (
      <div
        style={{
          position: 'absolute',
          left: SAFE_MARGIN_LEFT,
          width: SAFE_BOX_WIDTH,
          top: topPx,
          display: 'flex',
          justifyContent: 'center',
          pointerEvents: 'none',
          zIndex: 50,
        }}
      >
        <div
          style={{
            width: '100%',
            padding: '16px 28px',
            borderRadius: 18,
            backgroundColor: 'rgba(7, 11, 20, 0.90)',
            border: `2px solid ${accent}`,
            boxShadow: '0 14px 38px rgba(0, 0, 0, 0.52)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'baseline',
            columnGap: 14,
            rowGap: 4,
            textAlign: 'center',
            lineHeight: Math.max(lhP, lhA),
            transform: `translate3d(${anim.translateX.toFixed(1)}px, ${anim.translateY.toFixed(1)}px, 0) scale(${anim.scale.toFixed(4)})`,
            opacity: anim.opacity,
            filter: blurCss,
          }}
        >
          {groups.map((grp, gIdx) => (
            <span key={gIdx} style={{ display: 'inline-flex', alignItems: 'baseline', whiteSpace: 'nowrap' }}>
              {grp.map((tok, tIdx) => (
                <span
                  key={tIdx}
                  style={{
                    fontFamily: tok.isAccent ? `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif` : `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                    fontSize: tok.isAccent ? 66 : 58,
                    lineHeight: Math.max(lhP, lhA),
                    color: tok.isAccent ? accent : '#FFFFFF',
                  }}
                >
                  {tok.text}
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>
    );
  }

  // Render Top 50% Full-Width Graphic Stage (all graphic text >= 40px!)
  const renderTopStage = () => {
    if (!activeBeat) return null;
    const prog = interpolate(beatLocalF, [4, 26], [0, 1], {
      easing: Easing.out(Easing.cubic),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

    if (activeBeat.intent === 'stat_number') {
      const bars = [26, 34, 42, 48, 56, 62, 74, 96];
      return (
        <div style={{ width: '100%', height: '100%', padding: '195px 68px 80px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 24 }}>
            <div style={{ fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 50, lineHeight: 1.35, color: '#FFFFFF' }}>
              {activeBeat.title}
            </div>
            <div style={{ fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 78, color: accent, flexShrink: 0 }}>
              {activeBeat.stat_value || '13/13'}
            </div>
          </div>
          <div style={{ width: '100%', height: 340, display: 'flex', alignItems: 'flex-end', gap: 20 }}>
            {bars.map((val, i) => {
              const isLast = i === bars.length - 1;
              return (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: `${Math.max(10, val * prog)}%`,
                    borderRadius: '14px 14px 4px 4px',
                    backgroundColor: isLast ? accent : 'rgba(255,255,255,0.18)',
                    boxShadow: isLast ? `0 0 28px ${accent}88` : 'none',
                  }}
                />
              );
            })}
          </div>
        </div>
      );
    }

    if (activeBeat.intent === 'risk_gauge') {
      const angle = -90 + ((activeBeat.needle_pct ?? 76) / 100) * 180 * prog;
      return (
        <div style={{ width: '100%', height: '100%', padding: '195px 60px 60px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 60, color: '#FFFFFF', marginBottom: 8 }}>
            {activeBeat.title}
          </div>
          <svg width="620" height="310" viewBox="0 0 620 310">
            <defs>
              <linearGradient id="splitStageGauge" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#22C55E" />
                <stop offset="50%" stopColor="#FACC15" />
                <stop offset="100%" stopColor="#EF4444" />
              </linearGradient>
            </defs>
            <path d="M 60 270 A 250 250 0 0 1 560 270" fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="40" strokeLinecap="round" />
            <path d="M 60 270 A 250 250 0 0 1 560 270" fill="none" stroke="url(#splitStageGauge)" strokeWidth="40" strokeLinecap="round" />
            <g transform={`translate(310, 270) rotate(${angle.toFixed(2)})`}>
              <polygon points="-9,0 9,0 3,-210 -3,-210" fill="#FFFFFF" />
              <circle cx="0" cy="0" r="20" fill={accent} stroke="#FFFFFF" strokeWidth="5" />
            </g>
          </svg>
          <div style={{ width: 640, display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 40, color: '#4ADE80' }}>{activeBeat.left_label}</span>
            <span style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 40, color: '#F87171' }}>{activeBeat.right_label}</span>
          </div>
        </div>
      );
    }

    if (activeBeat.intent === 'comparison') {
      return (
        <div style={{ width: '100%', height: '100%', padding: '215px 60px 75px', display: 'flex', gap: 28, alignItems: 'stretch' }}>
          <div style={{ flex: 1, borderRadius: 24, backgroundColor: 'rgba(239, 68, 68, 0.16)', border: '3px solid #EF4444', padding: '32px 26px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
            <div style={{ fontSize: 64, color: '#F87171', fontWeight: 900, marginBottom: 12 }}>✕</div>
            <div style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 46, lineHeight: 1.4, color: '#FECACA' }}>
              {activeBeat.left_label}
            </div>
          </div>
          <div style={{ flex: 1, borderRadius: 24, backgroundColor: `${accent}24`, border: `3px solid ${accent}`, padding: '32px 26px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', textAlign: 'center' }}>
            <div style={{ fontSize: 64, color: accent, fontWeight: 900, marginBottom: 12 }}>✓</div>
            <div style={{ fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 48, lineHeight: 1.4, color: '#FFFFFF' }}>
              {activeBeat.right_label}
            </div>
          </div>
        </div>
      );
    }

    if (activeBeat.intent === 'progress_metric') {
      const pct = Math.round((activeBeat.metric_pct ?? 85) * prog);
      return (
        <div style={{ width: '100%', height: '100%', padding: '230px 72px 80px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 28 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <div style={{ fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 62, lineHeight: 1.38, color: '#FFFFFF' }}>
              {activeBeat.title}
            </div>
            <div style={{ fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 92, color: accent }}>
              {pct}%
            </div>
          </div>
          <div style={{ width: '100%', height: 42, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' }}>
            <div style={{ width: `${pct}%`, height: '100%', borderRadius: 99, background: `linear-gradient(90deg, ${accentSec}, ${accent})` }} />
          </div>
        </div>
      );
    }

    // Default Top 50% Stage: Big Clean Kinetic Key Takeaway (Hook / Headline / Steps / Icon)
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          padding: '215px 72px 75px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'flex-start',
          transform: `translateY(${interpolate(stageSpring, [0, 1], [32, 0]).toFixed(1)}px)`,
        }}
      >
        {activeBeat.badge ? (
          <div
            style={{
              padding: '10px 26px',
              borderRadius: 12,
              backgroundColor: accent,
              color: inkOnAcc,
              fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
              fontSize: 38,
              lineHeight: 1.35,
              marginBottom: 22,
            }}
          >
            {activeBeat.badge}
          </div>
        ) : null}
        <div
          style={{
            fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
            fontSize: 72,
            lineHeight: lhA,
            color: '#FFFFFF',
          }}
        >
          {activeBeat.title}
        </div>
        {activeBeat.subtitle ? (
          <div
            style={{
              marginTop: 18,
              fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
              fontSize: 44,
              lineHeight: lhP,
              color: 'rgba(255,255,255,0.82)',
            }}
          >
            {activeBeat.subtitle}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <AbsoluteFill style={{ backgroundColor: stageBg1 }}>
      {/* BOTTOM 50% (or Full 100% when not split) — SHARP FULL-WIDTH RECTANGULAR SPEAKER FRAME (NO ARCH!) */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: splitY,
          bottom: 0,
          overflow: 'hidden',
          backgroundColor: '#090D16',
        }}
      >
        <SmoothZoomWrapper moves={timeline.camera_moves || []} blurTransitions={blurTransitions}>
          {videoSrc ? (
            <OffthreadVideo
              src={videoSrc}
              muted
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: isSplitActive ? '50% 24%' : '50% 50%',
                filter: 'contrast(1.06) saturate(1.06)',
              }}
            />
          ) : null}
        </SmoothZoomWrapper>
      </div>

      {/* TOP 50% FULL-WIDTH MOTION GRAPHIC STAGE */}
      {splitY > 4 ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            height: splitY,
            overflow: 'hidden',
            background: `linear-gradient(155deg, ${stageBg2} 0%, ${stageBg1} 100%)`,
            borderBottom: `5px solid ${accent}`,
            boxShadow: `0 10px 40px rgba(0, 0, 0, 0.55)`,
            zIndex: 25,
          }}
        >
          {/* Crisp subtle technical dot background */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `radial-gradient(${accent}22 1.8px, transparent 1.8px)`,
              backgroundSize: '36px 36px',
            }}
          />
          {renderTopStage()}
        </div>
      ) : null}

      {/* Sleek Split-Divider / Lower-Third Subtitle Bar */}
      {capNode}

      {/* Smooth Optical Transitions */}
      {blurTransitions.map((o) => (
        <OpticalBlurTransition key={o.id} overlay={o} styleConfig={styleConfig} />
      ))}
    </AbsoluteFill>
  );
};
