import React from 'react';
import { staticFile } from 'remotion';
import { DualFontLoader } from './DualFontLoader';
import { Style_CinematicDark } from './styles/Style_CinematicDark';
import { Style_KineticPoster } from './styles/Style_KineticPoster';
import { Style_MinimalDoc } from './styles/Style_MinimalDoc';
import { Style_PaperEditorial } from './styles/Style_PaperEditorial';
import { Style_SplitStage } from './styles/Style_SplitStage';
import { Style_ViralKinetic } from './styles/Style_ViralKinetic';
import { resolveStyleConfig, type StandaloneStyleEngineId, type TimelineSpec } from './types';

export interface TalkingHeadReelProps {
  timeline: TimelineSpec;
}

/**
 * Master Standalone Style Engine Router
 *
 * Dispatches directly to ONE of 6 completely independent standalone `.tsx`
 * master compositions under `remotion/src/styles/` (ZERO shared layout widgets):
 *   1. Style_CinematicDark  — Moody luxury film grade, luminous captions, obsidian headline slams
 *   2. Style_ViralKinetic   — High-retention creator, frameless floating icons/numbers, punchy stroke captions
 *   3. Style_SplitStage     — True horizontal 50/50 top-graphic / bottom-speaker split (NO arch crop!)
 *   4. Style_KineticPoster  — Full-bleed color-block kinetic Burmese typography posters (96px-120px)
 *   5. Style_PaperEditorial — Warm dot-grid paper, marker-highlighter sweeps, clean minimal diagrams
 *   6. Style_MinimalDoc     — Ultra-clean natural authority talking head, subtle lower-third hairline tags
 */
export const TalkingHeadReel: React.FC<TalkingHeadReelProps> = ({ timeline }) => {
  const styleConfig = resolveStyleConfig(timeline);
  const engineId: StandaloneStyleEngineId =
    timeline.style_engine || styleConfig.engine_id || 'Style_CinematicDark';

  const videoSrc = timeline.video_public_src
    ? timeline.video_public_src.startsWith('http')
      ? timeline.video_public_src
      : staticFile(timeline.video_public_src)
    : null;

  const renderEngine = () => {
    switch (engineId) {
      case 'Style_CinematicDark':
        return <Style_CinematicDark timeline={timeline} videoSrc={videoSrc} styleConfig={styleConfig} />;
      case 'Style_ViralKinetic':
        return <Style_ViralKinetic timeline={timeline} videoSrc={videoSrc} styleConfig={styleConfig} />;
      case 'Style_SplitStage':
        return <Style_SplitStage timeline={timeline} videoSrc={videoSrc} styleConfig={styleConfig} />;
      case 'Style_KineticPoster':
        return <Style_KineticPoster timeline={timeline} videoSrc={videoSrc} styleConfig={styleConfig} />;
      case 'Style_PaperEditorial':
        return <Style_PaperEditorial timeline={timeline} videoSrc={videoSrc} styleConfig={styleConfig} />;
      case 'Style_MinimalDoc':
        return <Style_MinimalDoc timeline={timeline} videoSrc={videoSrc} styleConfig={styleConfig} />;
      default:
        return <Style_CinematicDark timeline={timeline} videoSrc={videoSrc} styleConfig={styleConfig} />;
    }
  };

  return (
    <DualFontLoader primary={timeline.fonts.primary} accent={timeline.fonts.accent}>
      {renderEngine()}
    </DualFontLoader>
  );
};
