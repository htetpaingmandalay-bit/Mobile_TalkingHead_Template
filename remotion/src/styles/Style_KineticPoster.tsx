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

function tokenizePoster(cap: CaptionSegment): WordToken[][] {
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
 * ENGINE 4 — Style_KineticPoster (Bold Editorial Typography / Motion Trends & 2into9 World)
 *
 * Visual Identity:
 *  - High-impact alternating rhythm between clean punch-zoomed A-roll and FULL-BLEED saturated
 *    color-block / mesh-gradient Kinetic Typography Posters (deep cobalt, emerald, crimson, or obsidian).
 *  - Huge 96px-126px Burmese hero phrases animating word-by-word across the ENTIRE 1080x1920 canvas
 *    with bold geometric slashes, oversized background watermark numbers, and crisp kinetic accent bars.
 *  - Captions: Bold clean editorial block captions with strong contrast.
 *  - Forbidden: Zero tiny text cards, zero forehead pills, zero arch crops.
 */
export const Style_KineticPoster: React.FC<StandaloneStyleProps> = ({
  timeline,
  videoSrc,
  styleConfig,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const pal = timeline.style_palette || styleConfig.palette || DEFAULT_PALETTE;
  const accent = pal.accent || '#FACC15';
  const poster1 = pal.poster_bg_1 || '#0C2D6B';
  const poster2 = pal.poster_bg_2 || '#071430';
  const inkOnAcc = pal.ink_on_accent || '#090D16';

  const overlays = timeline.overlays || [];
  const blurTransitions = overlays.filter((o) => o.kind === 'optical_blur_transition');
  const activeBeat: OverlayMove | undefined = overlays.find(
    (o) => o.kind === 'story_beat' && currentSec >= o.start_sec && currentSec < o.end_sec
  );

  // Full-bleed color-block Kinetic Poster activates on major punch beats (alternating cleanly with zoomed A-roll!)
  const isPosterActive = Boolean(
    activeBeat &&
      (activeBeat.intent === 'hook' ||
        activeBeat.intent === 'headline_slam' ||
        activeBeat.intent === 'comparison' ||
        activeBeat.intent === 'stat_number' ||
        activeBeat.intent === 'steps_focus' ||
        activeBeat.intent === 'risk_gauge')
  );

  const beatStartF = activeBeat ? Math.round(activeBeat.start_sec * fps) : 0;
  const beatEndF = activeBeat ? Math.round(activeBeat.end_sec * fps) : 1;
  const beatLocalF = Math.max(0, frame - beatStartF);
  const beatTotalF = Math.max(1, beatEndF - beatStartF);
  const beatOp = Math.min(
    interpolate(beatLocalF, [0, 4], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
    interpolate(beatLocalF, [Math.max(0, beatTotalF - 4), beatTotalF], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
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
      presetId: activeCap.text_anim_id || 'TEXT_ANIM_37',
      localFrame: lf,
      totalFrames: tf,
      fps,
      kwLocalFrame: Math.max(0, frame - Math.round(kwStart * fps)),
      kwActive: currentSec >= kwStart,
    });
    const groups = tokenizePoster(activeCap);
    const yPct = isPosterActive ? 78.0 : activeCap.prop_safe_y_pct ?? 72.0;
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
          justifyContent: 'flex-start',
          pointerEvents: 'none',
          zIndex: 48,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            columnGap: 16,
            rowGap: 8,
            padding: '18px 26px',
            borderLeft: `10px solid ${accent}`,
            backgroundColor: isPosterActive ? 'rgba(0, 0, 0, 0.34)' : 'rgba(6, 9, 18, 0.80)',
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
                    fontSize: tok.isAccent ? 72 : 62,
                    lineHeight: Math.max(lhP, lhA),
                    color: tok.isAccent ? inkOnAcc : '#FFFFFF',
                    backgroundColor: tok.isAccent ? accent : 'transparent',
                    padding: tok.isAccent ? '2px 16px' : '0px',
                    borderRadius: tok.isAccent ? 8 : 0,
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

  // Word-by-word poster hero lines (98px-122px HUGE editorial Burmese typography!)
  const renderPosterCanvas = () => {
    if (!activeBeat) return null;
    const words = (activeBeat.title || '').split(/\s+/).filter(Boolean);
    const watermark = activeBeat.stat_value || (activeBeat.intent === 'hook' ? '01' : activeBeat.intent === 'risk_gauge' ? 'RISK' : '★');
    const barW = interpolate(beatLocalF, [2, 18], [0, 100], {
      easing: Easing.out(Easing.cubic),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });

    return (
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 82% 18%, ${accent}38 0%, transparent 45%), linear-gradient(148deg, ${poster1} 0%, ${poster2} 100%)`,
          opacity: beatOp,
          zIndex: 24,
          overflow: 'hidden',
        }}
      >
        {/* Oversized Geometric Diagonal Slash */}
        <div
          style={{
            position: 'absolute',
            top: -180,
            right: -260,
            width: 540,
            height: 2200,
            backgroundColor: 'rgba(255, 255, 255, 0.045)',
            transform: 'rotate(14deg)',
          }}
        />
        {/* Oversized Graphic Watermark Number in Background */}
        <div
          style={{
            position: 'absolute',
            top: 210,
            right: 52,
            fontFamily: `"${ACCENT_FONT_FAMILY}", sans-serif`,
            fontSize: 320,
            lineHeight: 0.9,
            color: 'rgba(255, 255, 255, 0.08)',
            pointerEvents: 'none',
          }}
        >
          {watermark}
        </div>

        {/* Main Full-Canvas Kinetic Word-By-Word Typography Stack */}
        <div
          style={{
            position: 'absolute',
            top: 270,
            left: SAFE_MARGIN_LEFT,
            width: SAFE_BOX_WIDTH,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            gap: 18,
          }}
        >
          {activeBeat.stat_value ? (
            <div
              style={{
                padding: '10px 30px',
                backgroundColor: accent,
                color: inkOnAcc,
                fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                fontSize: 64,
                lineHeight: 1.2,
                transform: `scale(${spring({ frame: beatLocalF, fps, config: { damping: 12, stiffness: 220 }, durationInFrames: 10 }).toFixed(4)})`,
              }}
            >
              {activeBeat.stat_value}
            </div>
          ) : null}

          <div style={{ display: 'flex', flexWrap: 'wrap', columnGap: 22, rowGap: 14, width: '100%' }}>
            {words.map((w, idx) => {
              const wf = Math.max(0, beatLocalF - idx * 3);
              const sp = spring({
                frame: wf,
                fps,
                config: { damping: 13, stiffness: 210, mass: 0.7 },
                durationInFrames: 11,
              });
              const isHeroWord = idx === words.length - 1 || idx === 0;
              return (
                <span
                  key={idx}
                  style={{
                    display: 'inline-block',
                    fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                    fontSize: words.length <= 3 ? 116 : 96,
                    lineHeight: lhA,
                    color: isHeroWord ? accent : '#FFFFFF',
                    textShadow: '0 14px 36px rgba(0, 0, 0, 0.42)',
                    transform: `translateY(${interpolate(sp, [0, 1], [54, 0]).toFixed(1)}px)`,
                    opacity: interpolate(wf, [0, 3], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
                  }}
                >
                  {w}
                </span>
              );
            })}
          </div>

          {/* Bold Geometric Accent Bar Sweep */}
          <div
            style={{
              width: `${(barW * 0.85).toFixed(1)}%`,
              height: 14,
              backgroundColor: accent,
              marginTop: 12,
              marginBottom: 10,
            }}
          />

          {/* Big Readable Punchline / Comparison Line (>= 48px!) */}
          {activeBeat.intent === 'comparison' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
              <div style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 52, lineHeight: lhP, color: 'rgba(255,255,255,0.52)', textDecoration: 'line-through', textDecorationColor: '#EF4444', textDecorationThickness: '6px' }}>
                {activeBeat.left_label}
              </div>
              <div style={{ fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 64, lineHeight: lhA, color: '#FFFFFF' }}>
                → {activeBeat.right_label}
              </div>
            </div>
          ) : activeBeat.subtitle ? (
            <div style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 50, lineHeight: lhP, color: 'rgba(255,255,255,0.92)' }}>
              {activeBeat.subtitle}
            </div>
          ) : null}
        </div>
      </AbsoluteFill>
    );
  };

  return (
    <AbsoluteFill style={{ backgroundColor: poster2 }}>
      {!isPosterActive ? (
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
                filter: 'contrast(1.08) saturate(1.08)',
              }}
            />
          ) : null}
        </SmoothZoomWrapper>
      ) : null}

      {!isPosterActive ? (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 680,
            background: 'linear-gradient(to top, rgba(6, 9, 18, 0.80) 0%, rgba(6, 9, 18, 0.25) 55%, transparent 100%)',
            pointerEvents: 'none',
            zIndex: 18,
          }}
        />
      ) : null}

      {isPosterActive ? renderPosterCanvas() : null}

      {capNode}

      {blurTransitions.map((o) => (
        <OpticalBlurTransition key={o.id} overlay={o} styleConfig={styleConfig} />
      ))}
    </AbsoluteFill>
  );
};
