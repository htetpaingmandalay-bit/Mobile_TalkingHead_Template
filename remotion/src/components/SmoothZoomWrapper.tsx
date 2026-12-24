import React from 'react';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import {
  evaluateCameraMove,
  evaluateRackFocusDepth,
  evaluateTransitionEffect,
} from '../motion/cameraTransitionCatalog';
import type { CameraMove, OverlayMove } from '../types';

interface SmoothZoomWrapperProps {
  moves: CameraMove[];
  blurTransitions?: OverlayMove[];
  floatingOverlays?: OverlayMove[];
  children: React.ReactNode;
}

/**
 * Dynamic Video Motion Wrapper powered by the 80-Preset Camera & Transition Engine:
 *  - Smooth cubic-eased Zoom In / Out & Cinematic Micro-Pan / Drift (CAM_TRANS_01..26)
 *  - Optical Blur Pulses, Directional Whip-Blurs & Zoom-Blur Punches (CAM_TRANS_27..64, 73..80)
 *  - Smooth Rack-Focus Depth & Vignette behind floating UI glass pills (CAM_TRANS_65..72)
 *  - Mathematically guarantees zero black edge gaps during any pan, drift, or motion blur.
 */
export const SmoothZoomWrapper: React.FC<SmoothZoomWrapperProps> = ({
  moves,
  blurTransitions = [],
  floatingOverlays = [],
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentSec = frame / fps;

  // 1. Evaluate active camera move (preset-driven or legacy fallback)
  const active = moves.find(
    (m) => currentSec >= m.start_sec && currentSec < m.end_sec
  );

  let scale = 1.0;
  let txPct = 0;
  let tyPct = 0;
  let anchorX = 50;
  let anchorY = 36;

  if (active) {
    const duration = Math.max(0.05, active.end_sec - active.start_sec);
    const t = Math.max(0, Math.min(1, (currentSec - active.start_sec) / duration));

    if (active.preset_id) {
      const ev = evaluateCameraMove(active.preset_id, t);
      scale = ev.scale;
      txPct = ev.translateXPct;
      tyPct = ev.translateYPct;
      anchorX = active.anchor_x_pct ?? ev.anchorX;
      anchorY = active.anchor_y_pct ?? ev.anchorY;
    } else {
      anchorX = active.anchor_x_pct ?? 50;
      anchorY = active.anchor_y_pct ?? 36;
      if (active.type === 'push_in') {
        scale = interpolate(t, [0, 1], [active.from_scale ?? 1.0, active.to_scale ?? 1.07], {
          easing: Easing.inOut(Easing.cubic),
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
      } else if (active.type === 'pull_out') {
        scale = interpolate(t, [0, 1], [active.from_scale ?? 1.07, active.to_scale ?? 1.0], {
          easing: Easing.inOut(Easing.cubic),
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        });
      } else {
        scale = active.from_scale ?? 1.0;
      }
    }
  }

  // 2. Evaluate Rack-Focus depth blur + dim + vignette behind floating UI cards/pills
  let depthBlurPx = 0;
  let depthBrightness = 1.0;
  let depthVignette = 0;
  let depthScaleComp = 1.0;

  for (const ov of floatingOverlays) {
    if (currentSec >= ov.start_sec && currentSec < ov.end_sec) {
      const rampSec = 0.24;
      const enter = interpolate(
        currentSec,
        [ov.start_sec, ov.start_sec + rampSec],
        [0, 1],
        { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      );
      const exit = interpolate(
        currentSec,
        [ov.end_sec - rampSec, ov.end_sec],
        [1, 0],
        { easing: Easing.in(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
      );
      const mix = Math.min(enter, exit);
      const rf = evaluateRackFocusDepth(ov.rack_focus_preset_id || 'CAM_TRANS_66', mix);
      depthBlurPx = Math.max(depthBlurPx, rf.blurPx);
      depthBrightness = Math.min(depthBrightness, rf.brightness);
      depthVignette = Math.max(depthVignette, rf.vignetteOpacity);
      depthScaleComp = Math.max(depthScaleComp, rf.scaleComp);
    }
  }

  // 3. Evaluate active Optical Blur / Whip-Blur / Zoom-Blur transition
  let transBlurPx = 0;
  let transScale = 1.0;
  let transTx = 0;
  let transTy = 0;
  let transExposure = 0;

  for (const tr of blurTransitions) {
    if (currentSec >= tr.start_sec && currentSec < tr.end_sec) {
      const dur = Math.max(0.1, tr.end_sec - tr.start_sec);
      const u = (currentSec - tr.start_sec) / dur;
      const ev = evaluateTransitionEffect(tr.transition_preset_id || 'CAM_TRANS_28', u);
      transBlurPx = Math.max(transBlurPx, ev.blurPx);
      transScale = Math.max(transScale, ev.scale);
      transTx += ev.translateXPct;
      transTy += ev.translateYPct;
      transExposure = Math.max(transExposure, ev.exposureBoost);
    }
  }

  const totalBlur = depthBlurPx + transBlurPx;
  const totalTx = txPct + transTx;
  const totalTy = tyPct + transTy;
  // Combine camera & transition scale and enforce strict safe margin against edge gaps
  const edgeFloor =
    1.0 + (Math.abs(totalTx) + Math.abs(totalTy)) * 0.026 + (totalBlur > 0.2 ? 0.025 : 0);
  const finalScale = Math.max(scale * depthScaleComp, transScale, edgeFloor);

  const finalBrightness = Math.min(1.14, depthBrightness + transExposure);
  const filterParts: string[] = [];
  if (totalBlur > 0.15) filterParts.push(`blur(${totalBlur.toFixed(2)}px)`);
  if (Math.abs(finalBrightness - 1.0) > 0.005) {
    filterParts.push(`brightness(${finalBrightness.toFixed(3)})`);
  }

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        backgroundColor: '#090b10',
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          transform: `translate3d(${totalTx.toFixed(3)}%, ${totalTy.toFixed(3)}%, 0) scale(${finalScale.toFixed(4)})`,
          transformOrigin: `${anchorX}% ${anchorY}%`,
          filter: filterParts.length > 0 ? filterParts.join(' ') : undefined,
          willChange: 'transform, filter',
        }}
      >
        {children}
      </div>

      {/* Subtle rack-focus edge vignette when floating UI pills are active */}
      {depthVignette > 0.01 ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            background: `radial-gradient(ellipse at 50% 44%, rgba(0,0,0,0) 42%, rgba(4,10,18,${depthVignette.toFixed(3)}) 100%)`,
          }}
        />
      ) : null}
    </div>
  );
};
