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

function tokenizeCaption(cap: CaptionSegment): WordToken[][] {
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
  const groups: WordToken[][] = [];
  let cur: WordToken[] = [];
  for (const part of marked.split(/(\*\*[^*]+\*\*)/g).filter(Boolean)) {
    const isAccent = part.startsWith('**') && part.endsWith('**') && part.length > 4;
    const content = isAccent ? part.slice(2, -2) : part;
    for (const piece of content.split(/(\s+)/)) {
      if (!piece) continue;
      if (/^\s+$/.test(piece)) {
        if (cur.length > 0) {
          groups.push(cur);
          cur = [];
        }
      } else {
        cur.push({ text: piece, isAccent });
      }
    }
  }
  if (cur.length > 0) groups.push(cur);
  return groups;
}

/**
 * ENGINE 1 — Style_CinematicDark (Moody Luxury / Dubai Gold & Luke Belmar World)
 *
 * Visual Identity:
 *  - Deep luxury film contrast + moody grade + heavy cinematic lower vignette + subtle film grain.
 *  - Large refined centered/lower-third luminous captions (NO box background, NO forehead pills).
 *  - Dramatic full-screen dark obsidian Oversized Kinetic Headline Slams (88px-110px glowing Burmese),
 *    slow cinematic push-ins, and huge bold single-number stat callouts (125px hero number).
 *  - Forbidden: Zero white/cream backgrounds, zero rounded arch crops, zero forehead pills, zero tiny text tables.
 */
export const Style_CinematicDark: React.FC<StandaloneStyleProps> = ({
  timeline,
  videoSrc,
  styleConfig,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const pal = timeline.style_palette || styleConfig.palette || DEFAULT_PALETTE;
  const accent = pal.accent || '#F59E0B';
  const darkBg1 = pal.bg_primary || '#06070A';
  const darkBg2 = pal.bg_secondary || '#181209';
  const gradeFilter = pal.grade_filter || 'contrast(1.13) saturate(0.84) brightness(0.90)';

  const overlays = timeline.overlays || [];
  const blurTransitions = overlays.filter((o) => o.kind === 'optical_blur_transition');
  const activeBeat: OverlayMove | undefined = overlays.find(
    (o) => o.kind === 'story_beat' && currentSec >= o.start_sec && currentSec < o.end_sec
  );

  const isSlamCutaway = Boolean(
    activeBeat &&
      (activeBeat.intent === 'headline_slam' ||
        activeBeat.intent === 'comparison' ||
        activeBeat.intent === 'stat_number' ||
        activeBeat.intent === 'risk_gauge')
  );

  // Subtle translucent stat callout over moody darkened A-roll (NO forehead pill!)
  const isAmbientNumber = Boolean(
    activeBeat && (activeBeat.intent === 'progress_metric' || activeBeat.intent === 'steps_focus')
  );

  const beatStartF = activeBeat ? Math.round(activeBeat.start_sec * fps) : 0;
  const beatEndF = activeBeat ? Math.round(activeBeat.end_sec * fps) : 1;
  const beatLocalF = Math.max(0, frame - beatStartF);
  const beatTotalF = Math.max(1, beatEndF - beatStartF);
  const beatSpring = spring({
    frame: beatLocalF,
    fps,
    config: { damping: 16, stiffness: 170, mass: 0.8 },
    durationInFrames: 14,
  });
  const beatOp = Math.min(
    interpolate(beatLocalF, [0, 6], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
    interpolate(beatLocalF, [Math.max(0, beatTotalF - 5), beatTotalF], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
  );

  // Caption evaluation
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
    const kwStart = activeCap.highlight_at_sec ?? activeCap.start_sec + Math.min(0.32, (activeCap.end_sec - activeCap.start_sec) * 0.28);
    const anim = evaluateTextAnimation({
      presetId: activeCap.text_anim_id || 'TEXT_ANIM_01',
      localFrame: lf,
      totalFrames: tf,
      fps,
      kwLocalFrame: Math.max(0, frame - Math.round(kwStart * fps)),
      kwActive: currentSec >= kwStart,
    });
    const groups = tokenizeCaption(activeCap);
    const yPct = isSlamCutaway ? 77.0 : activeCap.prop_safe_y_pct ?? 72.5;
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
          zIndex: 45,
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
                {grp.map((tok, tIdx) => (
                  <span
                    key={tIdx}
                    style={{
                      position: 'relative',
                      fontFamily: tok.isAccent ? `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif` : `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                      fontSize: tok.isAccent ? 72 : 62,
                      lineHeight: Math.max(lhP, lhA),
                      color: tok.isAccent ? accent : '#F8FAFC',
                      WebkitTextStroke: tok.isAccent ? '3.5px #040508' : '3.2px #040508',
                      paintOrder: 'stroke fill',
                      textShadow: tok.isAccent
                        ? `0 0 28px ${accent}77, 0 8px 22px rgba(0, 0, 0, 0.96)`
                        : '0 8px 22px rgba(0, 0, 0, 0.96), 0 2px 6px rgba(0, 0, 0, 0.98)',
                    }}
                  >
                    {tok.text}
                    {tok.isAccent ? (
                      <span
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          bottom: 2,
                          height: 4,
                          borderRadius: 99,
                          background: `linear-gradient(90deg, transparent 0%, ${accent} 50%, transparent 100%)`,
                          boxShadow: `0 0 16px ${accent}`,
                        }}
                      />
                    ) : null}
                  </span>
                ))}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: darkBg1 }}>
      {/* Full-bleed Moody Cinematic A-Roll */}
      {!isSlamCutaway ? (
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
                filter: gradeFilter,
              }}
            />
          ) : null}
        </SmoothZoomWrapper>
      ) : null}

      {/* Heavy Moody Film Vignette + Subtle Cinematic Grain (NO flat boxes!) */}
      {!isSlamCutaway ? (
        <>
          <AbsoluteFill
            style={{
              background: `radial-gradient(ellipse at 50% 38%, transparent 32%, ${darkBg1}D8 100%)`,
              pointerEvents: 'none',
              zIndex: 12,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: 820,
              background: `linear-gradient(to top, ${darkBg1}F2 0%, ${darkBg1}A8 46%, transparent 100%)`,
              pointerEvents: 'none',
              zIndex: 14,
            }}
          />
          {/* Subtle Luxury Top Hairline Light Flare on Hook ONLY (NOT a dark forehead box!) */}
          {activeBeat?.intent === 'hook' ? (
            <div
              style={{
                position: 'absolute',
                top: 235,
                left: SAFE_MARGIN_LEFT,
                width: SAFE_BOX_WIDTH,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                opacity: beatOp,
                transform: `translateY(${interpolate(beatSpring, [0, 1], [-18, 0]).toFixed(1)}px)`,
                zIndex: 25,
                pointerEvents: 'none',
              }}
            >
              <div
                style={{
                  width: 140,
                  height: 3,
                  background: `linear-gradient(90deg, transparent, ${accent}, transparent)`,
                  marginBottom: 14,
                  boxShadow: `0 0 18px ${accent}`,
                }}
              />
              <div
                style={{
                  fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                  fontSize: 48,
                  lineHeight: 1.38,
                  color: accent,
                  textAlign: 'center',
                  textShadow: `0 0 32px ${accent}66, 0 6px 20px rgba(0,0,0,0.95)`,
                }}
              >
                {activeBeat.subtitle || activeBeat.title}
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {/* Ambient Translucent Big Bold Number Callout (Big Number ONLY — NEVER tiny text table!) */}
      {isAmbientNumber && activeBeat ? (
        <div
          style={{
            position: 'absolute',
            left: SAFE_MARGIN_LEFT,
            bottom: 620,
            opacity: beatOp,
            transform: `translateX(${interpolate(beatSpring, [0, 1], [-32, 0]).toFixed(1)}px)`,
            zIndex: 28,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
              fontSize: 118,
              lineHeight: 1.05,
              color: accent,
              textShadow: `0 0 42px ${accent}66, 0 10px 28px rgba(0,0,0,0.92)`,
            }}
          >
            {activeBeat.stat_value || `${activeBeat.metric_pct ?? 90}%`}
          </div>
          <div
            style={{
              width: 120,
              height: 4,
              backgroundColor: accent,
              marginTop: 8,
              marginBottom: 10,
              boxShadow: `0 0 16px ${accent}`,
            }}
          />
          <div
            style={{
              fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
              fontSize: 44,
              lineHeight: 1.4,
              color: '#F8FAFC',
              textShadow: '0 6px 18px rgba(0,0,0,0.95)',
            }}
          >
            {activeBeat.title}
          </div>
        </div>
      ) : null}

      {/* FULL-SCREEN DARK OBSIDIAN OVERSIZED KINETIC HEADLINE SLAM / BIG STAT / LUXURY GAUGE */}
      {isSlamCutaway && activeBeat ? (
        <AbsoluteFill
          style={{
            background: `radial-gradient(circle at 50% 38%, ${darkBg2} 0%, ${darkBg1} 82%)`,
            zIndex: 22,
          }}
        >
          {/* Ambient radial spotlight (always visible on frame 0 so zero 1-frame pure-black flash!) */}
          <div
            style={{
              position: 'absolute',
              top: '18%',
              left: '8%',
              width: '84%',
              height: '48%',
              borderRadius: '50%',
              background: `radial-gradient(circle, ${accent}2E 0%, transparent 72%)`,
            }}
          />

          <div
            style={{
              position: 'absolute',
              top: 290,
              left: SAFE_MARGIN_LEFT,
              width: SAFE_BOX_WIDTH,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              opacity: beatOp,
              transform: `scale(${interpolate(beatSpring, [0, 1], [0.88, 1.0]).toFixed(4)})`,
            }}
          >
            {/* Huge Hero Stat Number (13/13) OR Glowing Hairline Slam */}
            {activeBeat.intent === 'stat_number' ? (
              <>
                <div
                  style={{
                    fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                    fontSize: 132,
                    lineHeight: 1.05,
                    color: accent,
                    textShadow: `0 0 54px ${accent}77, 0 14px 36px rgba(0,0,0,0.85)`,
                    marginBottom: 18,
                  }}
                >
                  {activeBeat.stat_value || '13/13'}
                </div>
                <div style={{ width: 220, height: 4, background: `linear-gradient(90deg, transparent, ${accent}, transparent)`, marginBottom: 28 }} />
                <div
                  style={{
                    fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                    fontSize: 66,
                    lineHeight: lhA,
                    color: '#FFFFFF',
                    textShadow: '0 10px 30px rgba(0,0,0,0.8)',
                  }}
                >
                  {activeBeat.title}
                </div>
              </>
            ) : activeBeat.intent === 'risk_gauge' ? (
              <>
                <div
                  style={{
                    fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                    fontSize: 72,
                    lineHeight: lhA,
                    color: '#FFFFFF',
                    marginBottom: 24,
                  }}
                >
                  {activeBeat.title}
                </div>
                <svg width="680" height="350" viewBox="0 0 680 350">
                  <defs>
                    <linearGradient id="cinDarkGauge" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#10B981" />
                      <stop offset="55%" stopColor={accent} />
                      <stop offset="100%" stopColor="#EF4444" />
                    </linearGradient>
                  </defs>
                  <path d="M 65 300 A 275 275 0 0 1 615 300" fill="none" stroke="rgba(255,255,255,0.10)" strokeWidth="36" strokeLinecap="round" />
                  <path d="M 65 300 A 275 275 0 0 1 615 300" fill="none" stroke="url(#cinDarkGauge)" strokeWidth="36" strokeLinecap="round" />
                  <g
                    transform={`translate(340, 300) rotate(${(
                      -90 +
                      ((activeBeat.needle_pct ?? 76) / 100) *
                        180 *
                        interpolate(beatLocalF, [4, 26], [0, 1], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })
                    ).toFixed(2)})`}
                  >
                    <polygon points="-9,0 9,0 2,-235 -2,-235" fill="#FFFFFF" />
                    <circle cx="0" cy="0" r="22" fill={accent} stroke="#FFFFFF" strokeWidth="5" />
                  </g>
                </svg>
                <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
                  <span style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 40, color: '#34D399' }}>
                    {activeBeat.left_label}
                  </span>
                  <span style={{ fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`, fontSize: 40, color: '#F87171' }}>
                    {activeBeat.right_label}
                  </span>
                </div>
              </>
            ) : activeBeat.intent === 'comparison' ? (
              <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 46, marginTop: 40 }}>
                <div
                  style={{
                    fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                    fontSize: 60,
                    lineHeight: lhP,
                    color: 'rgba(255,255,255,0.42)',
                    textDecoration: 'line-through',
                    textDecorationColor: '#EF4444',
                    textDecorationThickness: '6px',
                  }}
                >
                  {activeBeat.left_label}
                </div>
                <div style={{ width: 160, height: 3, alignSelf: 'center', background: `linear-gradient(90deg, transparent, ${accent}, transparent)` }} />
                <div
                  style={{
                    fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                    fontSize: 82,
                    lineHeight: lhA,
                    color: accent,
                    textShadow: `0 0 38px ${accent}66`,
                  }}
                >
                  {activeBeat.right_label}
                </div>
              </div>
            ) : (
              /* Oversized Kinetic Headline Slam */
              <>
                <div style={{ width: 180, height: 4, background: `linear-gradient(90deg, transparent, ${accent}, transparent)`, marginBottom: 38, boxShadow: `0 0 22px ${accent}` }} />
                <div
                  style={{
                    fontFamily: `"${ACCENT_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                    fontSize: 94,
                    lineHeight: lhA,
                    color: '#FFFFFF',
                    textShadow: `0 0 42px ${accent}55, 0 14px 40px rgba(0,0,0,0.88)`,
                    marginBottom: 34,
                  }}
                >
                  {activeBeat.title}
                </div>
                {activeBeat.subtitle ? (
                  <div
                    style={{
                      fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
                      fontSize: 48,
                      lineHeight: lhP,
                      color: accent,
                      opacity: 0.94,
                    }}
                  >
                    {activeBeat.subtitle}
                  </div>
                ) : null}
              </>
            )}
          </div>
        </AbsoluteFill>
      ) : null}

      {/* Luminous Cinematic Captions */}
      {capNode}

      {/* Smooth Optical Transitions */}
      {blurTransitions.map((o) => (
        <OpticalBlurTransition key={o.id} overlay={o} styleConfig={styleConfig} />
      ))}
    </AbsoluteFill>
  );
};
