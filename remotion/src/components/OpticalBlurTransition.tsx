import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { evaluateTransitionEffect } from '../motion/cameraTransitionCatalog';
import { DEFAULT_STYLE_CONFIG, type DynamicStyleConfig, type OverlayMove } from '../types';

interface OpticalBlurTransitionProps {
  overlay: OverlayMove;
  styleConfig?: DynamicStyleConfig;
}

/**
 * Parametric Optical Sheen / Directional Light-Sweep layer paired with SmoothZoomWrapper's
 * Gaussian blur pulse & scale whip. Strictly capped at max opacity <= 0.28 (zero white flashes).
 */
export const OpticalBlurTransition: React.FC<OpticalBlurTransitionProps> = ({
  overlay,
  styleConfig = DEFAULT_STYLE_CONFIG,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  if (currentSec < overlay.start_sec || currentSec >= overlay.end_sec) {
    return null;
  }

  const dur = Math.max(0.1, overlay.end_sec - overlay.start_sec);
  const u = (currentSec - overlay.start_sec) / dur;
  const ev = evaluateTransitionEffect(overlay.transition_preset_id || 'CAM_TRANS_28', u);
  if (ev.sheenOpacity <= 0.01) {
    return null;
  }

  const sweepX = -30 + u * 160;
  const accent = styleConfig.accent_color || '#38BDF8';

  return (
    <AbsoluteFill style={{ zIndex: 55, pointerEvents: 'none', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `radial-gradient(ellipse 68% 85% at ${sweepX.toFixed(1)}% 48%, ${accent} 0%, transparent 72%)`,
          opacity: ev.sheenOpacity,
          mixBlendMode: 'screen',
        }}
      />
    </AbsoluteFill>
  );
};
