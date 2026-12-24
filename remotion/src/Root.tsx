import React from 'react';
import { Composition } from 'remotion';
import { TalkingHeadReel, type TalkingHeadReelProps } from './TalkingHeadReel';
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  DEFAULT_FPS,
  type TimelineSpec,
} from './types';

export const DEFAULT_TIMELINE: TimelineSpec = {
  schema_version: '3.0',
  style_engine: 'Style_CinematicDark',
  fps: DEFAULT_FPS,
  width: CANVAS_WIDTH,
  height: CANVAS_HEIGHT,
  duration_sec: 12,
  fonts: {
    primary: {
      file: 'Z06-Walone Bold.ttf',
      optical_scale_ratio: 1.3889,
      body_scale_ratio: 0.875,
      recommended_line_height: 1.54,
    },
    accent: {
      file: 'M01_PuPu-Bold.ttf',
      optical_scale_ratio: 1.34,
      body_scale_ratio: 0.85,
      recommended_line_height: 1.52,
    },
  },
  theme: {
    accent_color: '#F59E0B',
    accent_glow: '#B45309',
    text_color: '#FFFFFF',
    dual_font_pattern: 'inline_mixed',
  },
  camera_moves: [
    { start_sec: 0, end_sec: 6, type: 'push_in', from_scale: 1.0, to_scale: 1.06 },
  ],
  captions: [
    {
      id: 1,
      start_sec: 0.0,
      end_sec: 4.0,
      text: 'မြန်မာစာတန်း **စတိုင်သစ်** ၂၀၂၆',
      emphasis_words: ['စတိုင်သစ်'],
      primary_font_size_px: 62,
      accent_font_size_px: 72,
      position_y_pct: 71,
      backing: 'vignette_shadow',
    },
  ],
  overlays: [],
  sfx_cues: [],
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="TalkingHeadReel"
      component={TalkingHeadReel as unknown as React.FC<Record<string, unknown>>}
      width={CANVAS_WIDTH}
      height={CANVAS_HEIGHT}
      fps={DEFAULT_FPS}
      durationInFrames={DEFAULT_FPS * 12}
      defaultProps={{ timeline: DEFAULT_TIMELINE } as unknown as Record<string, unknown>}
      calculateMetadata={({ props }) => {
        const tl = (props as unknown as TalkingHeadReelProps)?.timeline || DEFAULT_TIMELINE;
        const fps = tl.fps || DEFAULT_FPS;
        const durationInFrames = Math.max(1, Math.ceil((tl.duration_sec || 12) * fps));
        return {
          fps,
          width: tl.width || CANVAS_WIDTH,
          height: tl.height || CANVAS_HEIGHT,
          durationInFrames,
        };
      }}
    />
  );
};
