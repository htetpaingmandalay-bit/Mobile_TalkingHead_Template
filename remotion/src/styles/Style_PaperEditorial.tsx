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

function tokenizePaper(cap: CaptionSegment): WordToken[][] {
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
 * ENGINE 5 — Style_PaperEditorial (Tactile Editorial / Dr Plants & Italy Ribbon World)
 *
 * Visual Identity:
 *  - Warm tactile paper / dot-grid editorial canvas cutaways (#F6F1E7) with bold marker-highlighter
 *    pen sweeps, ONE big clean minimal vector diagram per slide (e.g., huge 13/13 grid highlight,
 *    bold clean paper SVG gauge, or crisp rectangular polaroid/photo cutout on the hook — NEVER an arch crop!).
 *  - Captions: Crisp dark ink (#111827) with bright marker-highlighter sweep behind accent keyword on paper,
 *    and crisp white with dark stroke + subtle shadow on live A-roll.
 *  - Forbidden: Zero dark HUD boxes, zero neon glow, zero arch crops, zero forehead pills, zero tiny subtext (< 40px).
 */
export const Style_PaperEditorial: React.FC<StandaloneStyleProps> = ({
  timeline,
  videoSrc,
  styleConfig,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const pal = timeline.style_palette || styleConfig.palette || DEFAULT_PALETTE;
  const paperBg = pal.paper_bg || '#F6F1E7';
  const markerColor = pal.paper_accent || pal.accent || '#FACC15';
  const inkDark = '#111827';
  const accentDark = pal.accent_secondary || '#0F766E';

  const overlays = timeline.overlays || [];
  const blurTransitions = overlays.filter((o) => o.kind === 'optical_blur_transition');
  const activeBeat: OverlayMove | undefined = overlays.find(
    (o) => o.kind === 'story_beat' && currentSec >= o.start_sec && currentSec < o.end_sec
  );

  const isPaperCutaway = Boolean(
    activeBeat &&
      (activeBeat.intent === 'hook' ||
        activeBeat.intent === 'stat_number' ||
        activeBeat.intent === 'risk_gauge' ||
        activeBeat.intent === 'comparison' ||
        activeBeat.intent === 'headline_slam' ||
        activeBeat.intent === 'steps_focus')
  );

  const beatStartF = activeBeat ? Math.round(activeBeat.start_sec * fps) : 0;
  const beatEndF = activeBeat ? Math.round(activeBeat.end_sec * fps) : 1;
  const beatLocalF = Math.max(0, frame - beatStartF);
  const beatTotalF = Math.max(1, beatEndF - beatStartF);
  const beatSpring = spring({
    frame: beatLocalF,
    fps,
    config: { damping: 14, stiffness: 200, mass: 0.72 },
    durationInFrames: 12,
  });
  const beatOp = Math.min(
    interpolate(beatLocalF, [0, 5], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
    interpolate(beatLocalF, [Math.max(0, beatTotalF - 5), beatTotalF], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  );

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
      presetId: activeCap.text_anim_id || 'TEXT_ANIM_49',
      localFrame: lf,
      totalFrames: tf,
      fps,
      kwLocalFrame: Math.max(0, frame - Math.round(kwStart * fps)),
      kwActive: currentSec >= kwStart,
    });
    const groups = tokenizePaper(activeCap);
    const yPct = isPaperCutaway ? 77.5 : activeCap.prop_safe_y_pct ?? 72.0;
    const topPx = clampSafeY(yPct, 210);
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
          zIndex: 48,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            alignItems: 'baseline',
            columnGap: 16,
            rowGap: 6,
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
                    fontSize: tok.isAccent ? 70 : 60,
                    lineHeight: Math.max(lhP, lhA),
                    color: isPaperCutaway ? inkDark : tok.isAccent ? inkDark : '#FFFFFF',
                    backgroundColor: tok.isAccent ? markerColor : 'transparent',
                    padding: tok.isAccent ? '2px 16px' : '0px',
                    borderRadius: tok.isAccent ? 8 : 0,
                    WebkitTextStroke: !isPaperCutaway && !tok.isAccent ? '3.8px #0A0D14' : undefined,
                    paintOrder: 'stroke fill',
                    textShadow: !isPaperCutaway && !tok.isAccent ? '0 6px 18px rgba(0,0,0,0.88)' : 'none',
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

  const renderPaperStage = () => {
    if (!activeBeat) return null;
    const sweepPct = interpolate(beatLocalF, [4, 20], [0, 100], {
      easing: Easing.out(Easing.cubic),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

    return (
      <AbsoluteFill
        style={{
          backgroundColor: paperBg,
          backgroundImage: 'radial-gradient(rgba(30, 41, 59, 0.14) 1.6px, transparent 1.6px)',
          backgroundSize: '34px 34px',
          opacity: beatOp,
          zIndex: 22,
        }}
      >
        {activeBeat.intent === 'hook' ? (
          /* Crisp Rectangular Drop-Shadow Photo Cutout + Marker Headline (NO arch crop!) */
          <div style={{ position: 'absolute', top: 205, left: SAFE_MARGIN_LEFT, width: SAFE_BOX_WIDTH, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ position: 'relative', display: 'inline-block', marginBottom: 30 }}>
              <div
                style={{
                  position: 'absolute',
                  left: -8,
                  bottom: 10,
                  height: 36,
                  width: `${sweepPct.toFixed(1)}%`,
                  backgroundColor: markerColor,
                  opacity: 0.78,
                  borderRadius: 6,
                }}
              />
              <div style={{ position: 'relative', fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 64, lineHeight: lhA, color: inkDark, textAlign: 'center' }}>
                {activeBeat.title}
              </div>
            </div>

            {/* Clean Tilted Rectangular Polaroid/Editorial Photo Cutout (NOT rounded arch!) */}
            <div
              style={{
                width: 720,
                height: 760,
                padding: 18,
                backgroundColor: '#FFFFFF',
                border: `4px solid ${inkDark}`,
                boxShadow: `18px 18px 0px ${accentDark}`,
                transform: `rotate(-1.8deg) scale(${interpolate(beatSpring, [0, 1], [0.92, 1.0]).toFixed(4)})`,
              }}
            >
              <div style={{ width: '100%', height: '100%', overflow: 'hidden', backgroundColor: '#1E293B' }}>
                {videoSrc ? (
                  <OffthreadVideo
                    src={videoSrc}
                    muted
                    style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 24%' }}
                  />
                ) : null}
              </div>
            </div>
          </div>
        ) : activeBeat.intent === 'stat_number' ? (
          /* ONE Big Readable 13/13 Minimal Vector Dot Highlight (Zero tiny subtext!) */
          <div style={{ position: 'absolute', top: 260, left: SAFE_MARGIN_LEFT, width: SAFE_BOX_WIDTH, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 122, lineHeight: 1.05, color: accentDark, marginBottom: 18 }}>
              {activeBeat.stat_value || '13/13'}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 22, width: '100%', marginBottom: 34 }}>
              {Array.from({ length: activeBeat.dot_total ?? 13 }, (_, idx) => {
                const isLast = idx + 1 === (activeBeat.dot_highlight ?? 13);
                return (
                  <div
                    key={idx}
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 18,
                      border: `4px solid ${inkDark}`,
                      backgroundColor: isLast ? markerColor : '#FFFFFF',
                      boxShadow: isLast ? `8px 8px 0px ${inkDark}` : '4px 4px 0px rgba(17,24,39,0.16)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontFamily: `"${ACCENT_FONT_FAMILY}", sans-serif`,
                      fontSize: isLast ? 44 : 38,
                      color: inkDark,
                      transform: isLast ? 'scale(1.12)' : 'scale(1)',
                    }}
                  >
                    {idx + 1}
                  </div>
                );
              })}
            </div>
            <div style={{ fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 60, lineHeight: lhA, color: inkDark, textAlign: 'center' }}>
              {activeBeat.title}
            </div>
          </div>
        ) : activeBeat.intent === 'risk_gauge' ? (
          /* Clean Tactile Editorial Paper Gauge (Zero dark HUD box, zero neon!) */
          <div style={{ position: 'absolute', top: 260, left: SAFE_MARGIN_LEFT, width: SAFE_BOX_WIDTH, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 72, lineHeight: lhA, color: inkDark, marginBottom: 24 }}>
              {activeBeat.title}
            </div>
            <svg width="680" height="350" viewBox="0 0 680 350">
              <path d="M 65 300 A 275 275 0 0 1 615 300" fill="none" stroke="#E5DDD0" strokeWidth="44" strokeLinecap="round" />
              <path d="M 65 300 A 275 275 0 0 1 340 25" fill="none" stroke="#16A34A" strokeWidth="44" strokeLinecap="round" />
              <path d="M 340 25 A 275 275 0 0 1 615 300" fill="none" stroke="#DC2626" strokeWidth="44" strokeLinecap="round" />
              <g
                transform={`translate(340, 300) rotate(${(
                  -90 +
                  ((activeBeat.needle_pct ?? 76) / 100) *
                    180 *
                    interpolate(beatLocalF, [4, 26], [0, 1], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
                ).toFixed(2)})`}
              >
                <polygon points="-10,0 10,0 3,-230 -3,-230" fill={inkDark} />
                <circle cx="0" cy="0" r="24" fill={markerColor} stroke={inkDark} strokeWidth="6" />
              </g>
            </svg>
            <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', marginTop: 12 }}>
              <span style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 44, color: '#15803D' }}>{activeBeat.left_label}</span>
              <span style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 44, color: '#B91C1C' }}>{activeBeat.right_label}</span>
            </div>
          </div>
        ) : (
          /* Tactile Marker-Highlighter Statement / Comparison Slide (ONE big readable visual idea!) */
          <div style={{ position: 'absolute', top: 320, left: SAFE_MARGIN_LEFT, width: SAFE_BOX_WIDTH, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 34 }}>
            <div
              style={{
                padding: '10px 26px',
                border: `4px solid ${inkDark}`,
                backgroundColor: '#FFFFFF',
                boxShadow: `8px 8px 0px ${inkDark}`,
                fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                fontSize: 40,
                color: inkDark,
              }}
            >
              {activeBeat.badge || 'EDITORIAL NOTE'}
            </div>
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <div
                style={{
                  position: 'absolute',
                  left: -10,
                  bottom: 14,
                  height: 44,
                  width: `${sweepPct.toFixed(1)}%`,
                  backgroundColor: markerColor,
                  opacity: 0.82,
                  borderRadius: 6,
                }}
              />
              <div style={{ position: 'relative', fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 82, lineHeight: lhA, color: inkDark }}>
                {activeBeat.intent === 'comparison' ? activeBeat.right_label : activeBeat.title}
              </div>
            </div>
            {activeBeat.intent === 'comparison' && activeBeat.left_label ? (
              <div style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 50, lineHeight: lhP, color: '#64748B', textDecoration: 'line-through', textDecorationColor: '#DC2626', textDecorationThickness: '6px' }}>
                {activeBeat.left_label}
              </div>
            ) : activeBeat.subtitle ? (
              <div style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 48, lineHeight: lhP, color: '#334155' }}>
                {activeBeat.subtitle}
              </div>
            ) : null}
          </div>
        )}
      </AbsoluteFill>
    );
  };

  return (
    <AbsoluteFill style={{ backgroundColor: paperBg }}>
      {!isPaperCutaway ? (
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
                filter: 'contrast(1.04) saturate(1.02) sepia(0.06)',
              }}
            />
          ) : null}
        </SmoothZoomWrapper>
      ) : null}

      {!isPaperCutaway ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 640,
            background: 'linear-gradient(to top, rgba(15, 23, 42, 0.72) 0%, transparent 100%)',
            pointerEvents: 'none',
            zIndex: 18,
          }}
        />
      ) : null}

      {isPaperCutaway ? renderPaperStage() : null}

      {capNode}

      {blurTransitions.map((o) => (
        <OpticalBlurTransition key={o.id} overlay={o} styleConfig={styleConfig} />
      ))}
    </AbsoluteFill>
  );
};
