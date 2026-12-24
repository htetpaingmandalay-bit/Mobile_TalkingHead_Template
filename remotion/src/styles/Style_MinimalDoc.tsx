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

function tokenizeMinimal(cap: CaptionSegment): WordToken[][] {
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
 * ENGINE 6 — Style_MinimalDoc (Ultra-Clean Authentic Authority World)
 *
 * Visual Identity:
 *  - ZERO clutter, ZERO flashy boxes, ZERO gimmicks!
 *  - Clean natural color grade, deliberate smooth camera drift/push-ins.
 *  - Razor-sharp lower-third editorial subtitles with subtle keyword color accent + soft lower scrim.
 *  - Occasional clean minimalist LOWER-THIRD left-aligned topic title tag with thin 5px vertical
 *    hairline accent (anchored cleanly at lower-third above subtitles — NEVER floating on the forehead!).
 *  - Forbidden: Zero full-screen slide cutaways, zero forehead pills, zero arch crops, zero heavy HUD boxes.
 */
export const Style_MinimalDoc: React.FC<StandaloneStyleProps> = ({
  timeline,
  videoSrc,
  styleConfig,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  const pal = timeline.style_palette || styleConfig.palette || DEFAULT_PALETTE;
  const accent = pal.accent || '#F59E0B';

  const overlays = timeline.overlays || [];
  const activeBeat: OverlayMove | undefined = overlays.find(
    (o) =>
      o.kind === 'story_beat' &&
      (o.intent === 'hook' ||
        o.intent === 'stat_number' ||
        o.intent === 'comparison' ||
        o.intent === 'risk_gauge' ||
        o.intent === 'topic_tag') &&
      currentSec >= o.start_sec &&
      currentSec < o.end_sec
  );

  const beatStartF = activeBeat ? Math.round(activeBeat.start_sec * fps) : 0;
  const beatEndF = activeBeat ? Math.round(activeBeat.end_sec * fps) : 1;
  const beatLocalF = Math.max(0, frame - beatStartF);
  const beatTotalF = Math.max(1, beatEndF - beatStartF);
  const tagSpring = spring({
    frame: beatLocalF,
    fps,
    config: { damping: 18, stiffness: 180, mass: 0.8 },
    durationInFrames: 12,
  });
  const tagOp = Math.min(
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
    const kwStart = activeCap.highlight_at_sec ?? activeCap.start_sec + 0.3;
    const anim = evaluateTextAnimation({
      presetId: activeCap.text_anim_id || 'TEXT_ANIM_61',
      localFrame: lf,
      totalFrames: tf,
      fps,
      kwLocalFrame: Math.max(0, frame - Math.round(kwStart * fps)),
      kwActive: currentSec >= kwStart,
    });
    const groups = tokenizeMinimal(activeCap);
    const yPct = activeCap.prop_safe_y_pct ?? 75.5;
    const topPx = clampSafeY(yPct, 195);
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
          zIndex: 45,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-start',
            alignItems: 'baseline',
            columnGap: 15,
            rowGap: 4,
            textAlign: 'left',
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
                    fontSize: tok.isAccent ? 66 : 60,
                    lineHeight: Math.max(lhP, lhA),
                    color: tok.isAccent ? accent : '#FFFFFF',
                    WebkitTextStroke: '3.2px rgba(6, 9, 16, 0.94)',
                    paintOrder: 'stroke fill',
                    textShadow: '0 4px 16px rgba(0, 0, 0, 0.88)',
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

  return (
    <AbsoluteFill style={{ backgroundColor: '#0A0C10' }}>
      {/* 100% Pure Uninterrupted Natural Talking Head with Deliberate Smooth Camera Drift */}
      <SmoothZoomWrapper moves={timeline.camera_moves || []}>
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
              filter: 'contrast(1.04) saturate(1.02)',
            }}
          />
        ) : null}
      </SmoothZoomWrapper>

      {/* Soft Natural Lower-Third Scrim (Guarantees Crisp Readability Over White Shirt) */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 760,
          background: 'linear-gradient(to top, rgba(6, 9, 15, 0.84) 0%, rgba(6, 9, 15, 0.42) 48%, transparent 100%)',
          pointerEvents: 'none',
          zIndex: 16,
        }}
      />

      {/* Occasional Minimalist LOWER-THIRD Left-Aligned Topic Tag with Thin Hairline Accent (NEVER on forehead!) */}
      {activeBeat ? (
        <div
          style={{
            position: 'absolute',
            left: SAFE_MARGIN_LEFT,
            bottom: 650,
            maxWidth: SAFE_BOX_WIDTH - 40,
            paddingLeft: 20,
            borderLeft: `5px solid ${accent}`,
            opacity: tagOp,
            transform: `translateX(${interpolate(tagSpring, [0, 1], [-22, 0]).toFixed(1)}px)`,
            pointerEvents: 'none',
            zIndex: 35,
          }}
        >
          <div
            style={{
              fontFamily: `"${PRIMARY_FONT_FAMILY}", "Myanmar Text", sans-serif`,
              fontSize: 38,
              lineHeight: 1.38,
              color: accent,
              textShadow: '0 3px 12px rgba(0,0,0,0.92)',
            }}
          >
            {activeBeat.stat_value ? `${activeBeat.stat_value} — ${activeBeat.title}` : activeBeat.title}
          </div>
        </div>
      ) : null}

      {/* Razor-Sharp Lower-Third Editorial Subtitles */}
      {capNode}
    </AbsoluteFill>
  );
};
