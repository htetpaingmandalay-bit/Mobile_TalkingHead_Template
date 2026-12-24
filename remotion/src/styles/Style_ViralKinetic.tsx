import React from 'react';
import {
  AbsoluteFill,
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

function splitViralTokens(cap: CaptionSegment): WordToken[][] {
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

const FramelessGraphicIcon: React.FC<{ icon?: string; color: string; size?: number }> = ({
  icon,
  color,
  size = 156,
}) => {
  const strokeFilter = 'drop-shadow(0 14px 26px rgba(0,0,0,0.85))';
  switch (icon) {
    case 'mic':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: strokeFilter }}>
          <rect x="22" y="6" width="20" height="30" rx="10" fill={color} stroke="#05070B" strokeWidth="4.5" />
          <path d="M13 31C13 41.5 21.5 50 32 50C42.5 50 51 41.5 51 31" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M32 50V59M21 59H43" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" />
        </svg>
      );
    case 'book':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: strokeFilter }}>
          <path d="M10 12C10 9 12.5 7 15.5 7H52V53H15.5C12.5 53 10 50.5 10 47.5V12Z" fill={color} stroke="#05070B" strokeWidth="4.5" />
          <path d="M20 7V53M28 21H44M28 31H42" stroke="#05070B" strokeWidth="4.5" strokeLinecap="round" />
        </svg>
      );
    case 'shield':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: strokeFilter }}>
          <path d="M32 6L10 15V31C10 44.5 19.5 55.5 32 59C44.5 55.5 54 44.5 54 31V15L32 6Z" fill={color} stroke="#05070B" strokeWidth="4.5" strokeLinejoin="round" />
          <path d="M22 33L29 40L44 24" stroke="#05070B" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'content':
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: strokeFilter }}>
          <rect x="11" y="7" width="42" height="50" rx="8" fill={color} stroke="#05070B" strokeWidth="4.5" />
          <path d="M21 21H43M21 32H43M21 43H35" stroke="#05070B" strokeWidth="5" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 64 64" fill="none" style={{ filter: strokeFilter }}>
          <path d="M8 46L25 28L36 39L55 17" stroke={color} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M40 17H55V32" stroke={color} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
};

/**
 * ENGINE 2 — Style_ViralKinetic (High-Retention Creator / Viral AE & Spice Up World)
 *
 * Visual Identity:
 *  - Bright crisp high-contrast full-bleed A-roll with energetic punch-zooms — speaker NEVER disappears into boring PowerPoint slides!
 *  - BIG bold punchy viral captions (66px primary / 78px accent) right in the lower-mid impact zone with thick 5px black stroke,
 *    hard graphic offset shadow, and active-word pop color + scale (1.0 -> 1.15).
 *  - Visual Beats: FRAMELESS bold vector icons (156px!), giant stylized floating numbers (140px!), hand-drawn curved arrows,
 *    and kinetic word-stack bursts directly over smoothly rack-focus blurred A-roll (ZERO rectangle box containers around icons!).
 *  - Forbidden: Zero forehead dark pills, zero white arch cutaways, zero dark PowerPoint slides.
 */
export const Style_ViralKinetic: React.FC<StandaloneStyleProps> = ({
  timeline,
  videoSrc,
  styleConfig,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const pal = timeline.style_palette || styleConfig.palette || DEFAULT_PALETTE;
  const accent = pal.accent || '#A3E635';
  const accentSec = pal.accent_secondary || '#FACC15';
  const gradeFilter = pal.grade_filter || 'contrast(1.09) saturate(1.16) brightness(1.03)';

  const overlays = timeline.overlays || [];
  const blurTransitions = overlays.filter((o) => o.kind === 'optical_blur_transition');
  const activeBeat: OverlayMove | undefined = overlays.find(
    (o) => o.kind === 'story_beat' && currentSec >= o.start_sec && currentSec < o.end_sec
  );

  // Trigger clean rack-focus blur behind frameless viral graphics (NEVER hides the speaker completely!)
  const hasRackFocusGraphic = Boolean(
    activeBeat &&
      activeBeat.intent !== 'prop_safe_cta' &&
      activeBeat.intent !== 'topic_tag'
  );
  const rackOverlays = hasRackFocusGraphic && activeBeat ? [activeBeat] : [];

  const beatStartF = activeBeat ? Math.round(activeBeat.start_sec * fps) : 0;
  const beatEndF = activeBeat ? Math.round(activeBeat.end_sec * fps) : 1;
  const beatLocalF = Math.max(0, frame - beatStartF);
  const beatTotalF = Math.max(1, beatEndF - beatStartF);
  const popSpring = spring({
    frame: beatLocalF,
    fps,
    config: { damping: 11, stiffness: 250, mass: 0.65 },
    durationInFrames: 11,
  });
  const beatOp = Math.min(
    interpolate(beatLocalF, [0, 3], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
    interpolate(beatLocalF, [Math.max(0, beatTotalF - 3), beatTotalF], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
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
    const kwStart = activeCap.highlight_at_sec ?? activeCap.start_sec + Math.min(0.28, (activeCap.end_sec - activeCap.start_sec) * 0.25);
    const anim = evaluateTextAnimation({
      presetId: activeCap.text_anim_id || 'TEXT_ANIM_13',
      localFrame: lf,
      totalFrames: tf,
      fps,
      kwLocalFrame: Math.max(0, frame - Math.round(kwStart * fps)),
      kwActive: currentSec >= kwStart,
    });
    const kwPop = spring({
      frame: Math.max(0, frame - Math.round(kwStart * fps)),
      fps,
      config: { damping: 11, stiffness: 260, mass: 0.6 },
      durationInFrames: 9,
    });
    const groups = splitViralTokens(activeCap);
    const yPct = activeCap.prop_safe_y_pct ?? 68.5;
    const topPx = clampSafeY(yPct, 220);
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
            columnGap: 18,
            rowGap: 6,
            textAlign: 'center',
            lineHeight: Math.max(lhP, lhA),
            transform: `translate3d(${anim.translateX.toFixed(1)}px, ${anim.translateY.toFixed(1)}px, 0) scale(${anim.scale.toFixed(4)}) rotate(-1.5deg)`,
            opacity: anim.opacity,
            filter: blurCss,
          }}
        >
          {groups.map((grp, gIdx) => {
            const ws = anim.getWordStyle(gIdx);
            return (
              <span
                key={gIdx}
                style={{
                  display: 'inline-flex',
                  alignItems: 'baseline',
                  whiteSpace: 'nowrap',
                  opacity: ws.opacity,
                }}
              >
                {grp.map((tok, tIdx) => {
                  const popScale = tok.isAccent && currentSec >= kwStart ? interpolate(kwPop, [0, 1], [1.0, 1.14]) : 1.0;
                  return (
                    <span
                      key={tIdx}
                      style={{
                        display: 'inline-block',
                        fontFamily: tok.isAccent ? `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif` : `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                        fontSize: tok.isAccent ? 76 : 64,
                        lineHeight: Math.max(lhP, lhA),
                        color: tok.isAccent ? accent : '#FFFFFF',
                        WebkitTextStroke: tok.isAccent ? '5.2px #05070B' : '4.6px #05070B',
                        paintOrder: 'stroke fill',
                        textShadow: '0 8px 0 rgba(5, 7, 11, 0.95), 0 14px 28px rgba(0, 0, 0, 0.72)',
                        transform: `scale(${popScale.toFixed(4)})`,
                        transformOrigin: 'center bottom',
                      }}
                    >
                      {tok.text}
                    </span>
                  );
                })}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: '#05070B' }}>
      {/* Live Bright High-Contrast Full-Bleed Speaker (Rack-Focus Blurred ONLY during frameless floating bursts!) */}
      <SmoothZoomWrapper
        moves={timeline.camera_moves || []}
        blurTransitions={blurTransitions}
        floatingOverlays={rackOverlays}
      >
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
              filter: gradeFilter,
            }}
          />
        ) : null}
      </SmoothZoomWrapper>

      {/* Clean subtle lower contrast scrim (ZERO opaque boxes!) */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 680,
          background: 'linear-gradient(to top, rgba(4, 6, 12, 0.76) 0%, rgba(4, 6, 12, 0.25) 54%, transparent 100%)',
          pointerEvents: 'none',
          zIndex: 18,
        }}
      />

      {/* FRAMELESS VIRAL GRAPHICS OVER RACK-FOCUS A-ROLL (ZERO RECTANGLE CONTAINERS!) */}
      {hasRackFocusGraphic && activeBeat ? (
        <AbsoluteFill style={{ pointerEvents: 'none', opacity: beatOp, zIndex: 34 }}>
          {activeBeat.intent === 'stat_number' ? (
            /* GIANT FRAMELESS FLOATING NUMBER (13/13) + HAND-DRAWN CURVED ARROW */
            <div
              style={{
                position: 'absolute',
                top: 230,
                left: SAFE_MARGIN_LEFT,
                width: SAFE_BOX_WIDTH,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                transform: `scale(${interpolate(popSpring, [0, 1], [0.55, 1.0]).toFixed(4)}) rotate(-4deg)`,
              }}
            >
              <div
                style={{
                  fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                  fontSize: 158,
                  lineHeight: 1.0,
                  color: accent,
                  WebkitTextStroke: '8px #05070B',
                  paintOrder: 'stroke fill',
                  textShadow: '0 14px 0 #05070B, 0 24px 48px rgba(0,0,0,0.8)',
                }}
              >
                {activeBeat.stat_value || '13/13'}
              </div>
              {/* Hand-drawn neon highlighter swoosh underneath */}
              <svg width="440" height="44" viewBox="0 0 440 44" style={{ marginTop: 6 }}>
                <path
                  d="M 16 26 Q 160 6, 280 22 T 426 16"
                  fill="none"
                  stroke={accentSec}
                  strokeWidth="12"
                  strokeLinecap="round"
                />
              </svg>
              <div
                style={{
                  marginTop: 8,
                  fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                  fontSize: 54,
                  lineHeight: 1.38,
                  color: '#FFFFFF',
                  WebkitTextStroke: '4px #05070B',
                  paintOrder: 'stroke fill',
                  textShadow: '0 6px 0 #05070B',
                  textAlign: 'center',
                }}
              >
                {activeBeat.title}
              </div>
            </div>
          ) : activeBeat.intent === 'icon_burst' || activeBeat.intent === 'progress_metric' ? (
            /* FRAMELESS BIG FLOATING VECTOR ICON + BOLD ANGLED LABEL (NO BOX!) */
            <div
              style={{
                position: 'absolute',
                top: 230,
                left: SAFE_MARGIN_LEFT,
                width: SAFE_BOX_WIDTH,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                transform: `scale(${interpolate(popSpring, [0, 1], [0.6, 1.0]).toFixed(4)}) rotate(${activeBeat.intent === 'icon_burst' ? '-5deg' : '3deg'})`,
              }}
            >
              <FramelessGraphicIcon icon={activeBeat.icon} color={accent} size={168} />
              {activeBeat.stat_value ? (
                <div
                  style={{
                    fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                    fontSize: 96,
                    lineHeight: 1.08,
                    color: accentSec,
                    WebkitTextStroke: '6px #05070B',
                    paintOrder: 'stroke fill',
                    textShadow: '0 10px 0 #05070B',
                    marginTop: 8,
                  }}
                >
                  {activeBeat.stat_value}
                </div>
              ) : null}
              <div
                style={{
                  marginTop: 12,
                  fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                  fontSize: 56,
                  lineHeight: 1.38,
                  color: '#FFFFFF',
                  WebkitTextStroke: '4.5px #05070B',
                  paintOrder: 'stroke fill',
                  textShadow: '0 8px 0 #05070B',
                  textAlign: 'center',
                }}
              >
                {activeBeat.title}
              </div>
            </div>
          ) : activeBeat.intent === 'comparison' ? (
            /* FRAMELESS BOLD X vs CHECK KINETIC BURST OVER BLURRED A-ROLL */
            <div
              style={{
                position: 'absolute',
                top: 225,
                left: SAFE_MARGIN_LEFT,
                width: SAFE_BOX_WIDTH,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 12,
                transform: `scale(${interpolate(popSpring, [0, 1], [0.78, 1.0]).toFixed(4)})`,
              }}
            >
              <div
                style={{
                  fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                  fontSize: 58,
                  lineHeight: 1.32,
                  color: '#FCA5A5',
                  WebkitTextStroke: '4.5px #05070B',
                  paintOrder: 'stroke fill',
                  textDecoration: 'line-through',
                  textDecorationColor: '#EF4444',
                  textDecorationThickness: '9px',
                  textShadow: '0 8px 0 #05070B',
                }}
              >
                ✕ {activeBeat.left_label}
              </div>
              <svg width="46" height="46" viewBox="0 0 64 64">
                <path d="M32 8V52M14 36L32 54L50 36" stroke={accent} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </svg>
              <div
                style={{
                  fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                  fontSize: 66,
                  lineHeight: 1.34,
                  color: accent,
                  WebkitTextStroke: '5px #05070B',
                  paintOrder: 'stroke fill',
                  textShadow: '0 10px 0 #05070B',
                  textAlign: 'center',
                }}
              >
                ✓ {activeBeat.right_label}
              </div>
            </div>
          ) : (
            /* FRAMELESS KINETIC WORD-STACK BURST (Hook / Headline Slam / Steps / Risk) */
            <div
              style={{
                position: 'absolute',
                top: activeBeat.intent === 'hook' ? 235 : 255,
                left: SAFE_MARGIN_LEFT,
                width: SAFE_BOX_WIDTH,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                transform: `scale(${interpolate(popSpring, [0, 1], [0.7, 1.0]).toFixed(4)}) rotate(-2deg)`,
              }}
            >
              <div
                style={{
                  fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                  fontSize: activeBeat.intent === 'hook' ? 76 : 86,
                  lineHeight: 1.36,
                  color: accent,
                  WebkitTextStroke: '6px #05070B',
                  paintOrder: 'stroke fill',
                  textShadow: '0 10px 0 #05070B, 0 20px 36px rgba(0,0,0,0.72)',
                }}
              >
                {activeBeat.title}
              </div>
              {activeBeat.subtitle ? (
                <div
                  style={{
                    marginTop: 14,
                    fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                    fontSize: 48,
                    lineHeight: 1.4,
                    color: '#FFFFFF',
                    WebkitTextStroke: '4px #05070B',
                    paintOrder: 'stroke fill',
                    textShadow: '0 6px 0 #05070B',
                  }}
                >
                  {activeBeat.subtitle}
                </div>
              ) : null}
            </div>
          )}
        </AbsoluteFill>
      ) : null}

      {/* Big Punchy Viral Captions */}
      {capNode}

      {/* Smooth Optical Transitions */}
      {blurTransitions.map((o) => (
        <OpticalBlurTransition key={o.id} overlay={o} styleConfig={styleConfig} />
      ))}
    </AbsoluteFill>
  );
};
