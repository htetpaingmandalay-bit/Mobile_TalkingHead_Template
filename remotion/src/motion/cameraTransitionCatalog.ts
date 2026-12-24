/**
 * Parametric 80-Preset Camera, Zoom, Blur & Transition Engine
 * (`CAM_TRANS_01` through `CAM_TRANS_80`).
 *
 * Strictly commercial-grade guardrails:
 *  - Every camera pan/drift/whip mathematically enforces safe crop scaling so ZERO black edges ever appear.
 *  - Every blur/whip transition enforces `scale >= 1.06` during peak motion blur to hide edge bleed cleanly.
 *  - Every optical light/exposure sheen is capped safely below white-flash QA thresholds (max sheen <= 0.28).
 */

import { Easing, interpolate } from 'remotion';

export type CamTransFamily =
  | 'eased_zoom'       // 14 presets: CAM_TRANS_01 .. CAM_TRANS_14
  | 'camera_drift'     // 12 presets: CAM_TRANS_15 .. CAM_TRANS_26
  | 'blur_pulse'       // 14 presets: CAM_TRANS_27 .. CAM_TRANS_40
  | 'whip_blur'        // 14 presets: CAM_TRANS_41 .. CAM_TRANS_54
  | 'zoom_blur_punch'  // 10 presets: CAM_TRANS_55 .. CAM_TRANS_64
  | 'rack_focus'       //  8 presets: CAM_TRANS_65 .. CAM_TRANS_72
  | 'optical_dissolve';//  8 presets: CAM_TRANS_73 .. CAM_TRANS_80

export type CamTransRole = 'camera' | 'transition' | 'rack_focus';

export interface CamTransPreset {
  id: string;
  name: string;
  family: CamTransFamily;
  role: CamTransRole;
  intensity: 'calm' | 'medium' | 'dynamic';
  /** Camera zoom/drift fields */
  fromScale?: number;
  toScale?: number;
  anchorX?: number;
  anchorY?: number;
  panFromX?: number; // % of canvas width (-3..+3)
  panToX?: number;
  panFromY?: number; // % of canvas height (-2.5..+2.5)
  panToY?: number;
  curve?: 'cubic_inout' | 'cubic_out' | 'quad_inout' | 'breathe' | 'stepped' | 'sway';
  /** Transition / blur fields */
  blurPx?: number;
  whipScale?: number;
  whipDxPct?: number;
  whipDyPct?: number;
  doubleBeat?: boolean;
  /** Optical dissolve / sheen fields */
  sheenOpacity?: number; // strictly <= 0.28
  sheenAngleDeg?: number;
  exposureBoost?: number; // strictly <= 0.14
  /** Rack-focus depth fields */
  depthBlurPx?: number;
  depthBrightness?: number;
  depthVignette?: number;
}

const RAW_CAM_PRESETS: CamTransPreset[] = [
  // =========================================================================
  // FAMILY 1: Cubic-Eased Zoom In / Zoom Out Curves (14 presets: 01 - 14)
  // =========================================================================
  { id: 'CAM_TRANS_01', name: 'Silk Slow Push-In 6%', family: 'eased_zoom', role: 'camera', intensity: 'calm', fromScale: 1.00, toScale: 1.06, anchorX: 50, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_02', name: 'Silk Slow Pull-Out 6%', family: 'eased_zoom', role: 'camera', intensity: 'calm', fromScale: 1.06, toScale: 1.00, anchorX: 50, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_03', name: 'Deep Editorial Push-In 9%', family: 'eased_zoom', role: 'camera', intensity: 'medium', fromScale: 1.00, toScale: 1.09, anchorX: 50, anchorY: 35, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_04', name: 'Deep Editorial Pull-Out 9%', family: 'eased_zoom', role: 'camera', intensity: 'medium', fromScale: 1.09, toScale: 1.00, anchorX: 50, anchorY: 35, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_05', name: 'Hook Lock-In Zoom 10%', family: 'eased_zoom', role: 'camera', intensity: 'dynamic', fromScale: 1.00, toScale: 1.10, anchorX: 50, anchorY: 36, curve: 'cubic_out' },
  { id: 'CAM_TRANS_06', name: 'Hook Release Zoom-Out', family: 'eased_zoom', role: 'camera', intensity: 'medium', fromScale: 1.10, toScale: 1.01, anchorX: 50, anchorY: 36, curve: 'cubic_out' },
  { id: 'CAM_TRANS_07', name: 'Breathing Micro-Zoom 4%', family: 'eased_zoom', role: 'camera', intensity: 'calm', fromScale: 1.00, toScale: 1.045, anchorX: 50, anchorY: 36, curve: 'breathe' },
  { id: 'CAM_TRANS_08', name: 'Breathing Medium Zoom 7%', family: 'eased_zoom', role: 'camera', intensity: 'medium', fromScale: 1.01, toScale: 1.075, anchorX: 50, anchorY: 35, curve: 'breathe' },
  { id: 'CAM_TRANS_09', name: 'Stepped Emphasis Push 8%', family: 'eased_zoom', role: 'camera', intensity: 'dynamic', fromScale: 1.00, toScale: 1.08, anchorX: 50, anchorY: 36, curve: 'stepped' },
  { id: 'CAM_TRANS_10', name: 'Stepped Emphasis Pull 8%', family: 'eased_zoom', role: 'camera', intensity: 'medium', fromScale: 1.08, toScale: 1.00, anchorX: 50, anchorY: 36, curve: 'stepped' },
  { id: 'CAM_TRANS_11', name: 'Intimate Eye-Line Push 11%', family: 'eased_zoom', role: 'camera', intensity: 'dynamic', fromScale: 1.01, toScale: 1.115, anchorX: 50, anchorY: 34, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_12', name: 'Upper-Third Reset Pull', family: 'eased_zoom', role: 'camera', intensity: 'calm', fromScale: 1.07, toScale: 1.00, anchorX: 50, anchorY: 32, curve: 'quad_inout' },
  { id: 'CAM_TRANS_13', name: 'Gentle Authority Creep 5%', family: 'eased_zoom', role: 'camera', intensity: 'calm', fromScale: 1.00, toScale: 1.05, anchorX: 50, anchorY: 37, curve: 'quad_inout' },
  { id: 'CAM_TRANS_14', name: 'Crisp Emphasis Surge 12%', family: 'eased_zoom', role: 'camera', intensity: 'dynamic', fromScale: 1.00, toScale: 1.12, anchorX: 50, anchorY: 35, curve: 'cubic_out' },

  // =========================================================================
  // FAMILY 2: Cinematic Drift, Micro-Pan & Camera Float (12 presets: 15 - 26)
  // =========================================================================
  { id: 'CAM_TRANS_15', name: 'Cinema Micro-Pan Right', family: 'camera_drift', role: 'camera', intensity: 'calm', fromScale: 1.06, toScale: 1.07, panFromX: -1.4, panToX: 1.4, panFromY: 0, panToY: 0, anchorX: 50, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_16', name: 'Cinema Micro-Pan Left', family: 'camera_drift', role: 'camera', intensity: 'calm', fromScale: 1.06, toScale: 1.07, panFromX: 1.4, panToX: -1.4, panFromY: 0, panToY: 0, anchorX: 50, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_17', name: 'Gentle Crane Drift Up', family: 'camera_drift', role: 'camera', intensity: 'calm', fromScale: 1.06, toScale: 1.07, panFromX: 0, panToX: 0, panFromY: 1.2, panToY: -1.2, anchorX: 50, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_18', name: 'Gentle Crane Drift Down', family: 'camera_drift', role: 'camera', intensity: 'calm', fromScale: 1.06, toScale: 1.07, panFromX: 0, panToX: 0, panFromY: -1.2, panToY: 1.2, anchorX: 50, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_19', name: 'Diagonal Drift NE + Push', family: 'camera_drift', role: 'camera', intensity: 'medium', fromScale: 1.05, toScale: 1.09, panFromX: -1.2, panToX: 1.2, panFromY: 0.9, panToY: -0.9, anchorX: 50, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_20', name: 'Diagonal Drift NW + Push', family: 'camera_drift', role: 'camera', intensity: 'medium', fromScale: 1.05, toScale: 1.09, panFromX: 1.2, panToX: -1.2, panFromY: 0.9, panToY: -0.9, anchorX: 50, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_21', name: 'Organic Handheld Float Soft', family: 'camera_drift', role: 'camera', intensity: 'calm', fromScale: 1.05, toScale: 1.06, panFromX: 0.9, panToX: 0.9, panFromY: 0.6, panToY: 0.6, anchorX: 50, anchorY: 36, curve: 'sway' },
  { id: 'CAM_TRANS_22', name: 'Organic Handheld Float Active', family: 'camera_drift', role: 'camera', intensity: 'medium', fromScale: 1.06, toScale: 1.08, panFromX: 1.3, panToX: 1.3, panFromY: 0.8, panToY: 0.8, anchorX: 50, anchorY: 36, curve: 'sway' },
  { id: 'CAM_TRANS_23', name: 'Left-Anchor Push-In', family: 'camera_drift', role: 'camera', intensity: 'medium', fromScale: 1.02, toScale: 1.08, panFromX: 0, panToX: 0.8, panFromY: 0, panToY: 0, anchorX: 42, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_24', name: 'Right-Anchor Push-In', family: 'camera_drift', role: 'camera', intensity: 'medium', fromScale: 1.02, toScale: 1.08, panFromX: 0, panToX: -0.8, panFromY: 0, panToY: 0, anchorX: 58, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_25', name: 'Diagonal Drift SE Pullback', family: 'camera_drift', role: 'camera', intensity: 'medium', fromScale: 1.09, toScale: 1.04, panFromX: -1.1, panToX: 1.1, panFromY: -0.8, panToY: 0.8, anchorX: 50, anchorY: 36, curve: 'cubic_inout' },
  { id: 'CAM_TRANS_26', name: 'Diagonal Drift SW Pullback', family: 'camera_drift', role: 'camera', intensity: 'medium', fromScale: 1.09, toScale: 1.04, panFromX: 1.1, panToX: -1.1, panFromY: -0.8, panToY: 0.8, anchorX: 50, anchorY: 36, curve: 'cubic_inout' },

  // =========================================================================
  // FAMILY 3: Gaussian & Optical Blur Pulses (14 presets: 27 - 40)
  // =========================================================================
  { id: 'CAM_TRANS_27', name: 'Soft Focus Pulse 8px', family: 'blur_pulse', role: 'transition', intensity: 'calm', blurPx: 8, whipScale: 1.06, sheenOpacity: 0.10 },
  { id: 'CAM_TRANS_28', name: 'Optical Blur Pulse 12px', family: 'blur_pulse', role: 'transition', intensity: 'medium', blurPx: 12, whipScale: 1.065, sheenOpacity: 0.16 },
  { id: 'CAM_TRANS_29', name: 'Deep Cinema Blur Pulse 16px', family: 'blur_pulse', role: 'transition', intensity: 'dynamic', blurPx: 16, whipScale: 1.075, sheenOpacity: 0.20 },
  { id: 'CAM_TRANS_30', name: 'Snap Micro-Blur 7px', family: 'blur_pulse', role: 'transition', intensity: 'calm', blurPx: 7, whipScale: 1.06, sheenOpacity: 0.08 },
  { id: 'CAM_TRANS_31', name: 'Breathing Cross-Blur 11px', family: 'blur_pulse', role: 'transition', intensity: 'medium', blurPx: 11, whipScale: 1.065, sheenOpacity: 0.14 },
  { id: 'CAM_TRANS_32', name: 'Double-Beat Soft Focus', family: 'blur_pulse', role: 'transition', intensity: 'medium', blurPx: 10, whipScale: 1.065, doubleBeat: true, sheenOpacity: 0.14 },
  { id: 'CAM_TRANS_33', name: 'Double-Beat Deep Focus', family: 'blur_pulse', role: 'transition', intensity: 'dynamic', blurPx: 14, whipScale: 1.07, doubleBeat: true, sheenOpacity: 0.18 },
  { id: 'CAM_TRANS_34', name: 'Silk Mist Soften 9px', family: 'blur_pulse', role: 'transition', intensity: 'calm', blurPx: 9, whipScale: 1.06, sheenOpacity: 0.12 },
  { id: 'CAM_TRANS_35', name: 'Editorial Cut Blur 13px', family: 'blur_pulse', role: 'transition', intensity: 'medium', blurPx: 13, whipScale: 1.07, sheenOpacity: 0.15 },
  { id: 'CAM_TRANS_36', name: 'Crisp Lens Defocus 15px', family: 'blur_pulse', role: 'transition', intensity: 'dynamic', blurPx: 15, whipScale: 1.075, sheenOpacity: 0.18 },
  { id: 'CAM_TRANS_37', name: 'Velvet Micro-Soften 6px', family: 'blur_pulse', role: 'transition', intensity: 'calm', blurPx: 6, whipScale: 1.06, sheenOpacity: 0.06 },
  { id: 'CAM_TRANS_38', name: 'Luminous Bokeh Pulse 12px', family: 'blur_pulse', role: 'transition', intensity: 'medium', blurPx: 12, whipScale: 1.07, sheenOpacity: 0.22, exposureBoost: 0.08 },
  { id: 'CAM_TRANS_39', name: 'Rapid Focus Tap 10px', family: 'blur_pulse', role: 'transition', intensity: 'medium', blurPx: 10, whipScale: 1.065, sheenOpacity: 0.12 },
  { id: 'CAM_TRANS_40', name: 'Atmospheric Soft Blur 14px', family: 'blur_pulse', role: 'transition', intensity: 'dynamic', blurPx: 14, whipScale: 1.07, sheenOpacity: 0.20, exposureBoost: 0.06 },

  // =========================================================================
  // FAMILY 4: Directional Whip-Blur & Motion-Blur Sweeps (14 presets: 41 - 54)
  // =========================================================================
  { id: 'CAM_TRANS_41', name: 'Whip-Blur Sweep Right', family: 'whip_blur', role: 'transition', intensity: 'dynamic', blurPx: 13, whipScale: 1.08, whipDxPct: 2.2, whipDyPct: 0, sheenOpacity: 0.18, sheenAngleDeg: 0 },
  { id: 'CAM_TRANS_42', name: 'Whip-Blur Sweep Left', family: 'whip_blur', role: 'transition', intensity: 'dynamic', blurPx: 13, whipScale: 1.08, whipDxPct: -2.2, whipDyPct: 0, sheenOpacity: 0.18, sheenAngleDeg: 180 },
  { id: 'CAM_TRANS_43', name: 'Whip-Blur Sweep Up', family: 'whip_blur', role: 'transition', intensity: 'dynamic', blurPx: 12, whipScale: 1.08, whipDxPct: 0, whipDyPct: -2.0, sheenOpacity: 0.16, sheenAngleDeg: 90 },
  { id: 'CAM_TRANS_44', name: 'Whip-Blur Sweep Down', family: 'whip_blur', role: 'transition', intensity: 'dynamic', blurPx: 12, whipScale: 1.08, whipDxPct: 0, whipDyPct: 2.0, sheenOpacity: 0.16, sheenAngleDeg: 270 },
  { id: 'CAM_TRANS_45', name: 'Soft Motion-Glide Right', family: 'whip_blur', role: 'transition', intensity: 'medium', blurPx: 9, whipScale: 1.07, whipDxPct: 1.4, whipDyPct: 0, sheenOpacity: 0.12, sheenAngleDeg: 0 },
  { id: 'CAM_TRANS_46', name: 'Soft Motion-Glide Left', family: 'whip_blur', role: 'transition', intensity: 'medium', blurPx: 9, whipScale: 1.07, whipDxPct: -1.4, whipDyPct: 0, sheenOpacity: 0.12, sheenAngleDeg: 180 },
  { id: 'CAM_TRANS_47', name: 'Soft Motion-Glide Up', family: 'whip_blur', role: 'transition', intensity: 'medium', blurPx: 9, whipScale: 1.07, whipDxPct: 0, whipDyPct: -1.4, sheenOpacity: 0.12, sheenAngleDeg: 90 },
  { id: 'CAM_TRANS_48', name: 'Soft Motion-Glide Down', family: 'whip_blur', role: 'transition', intensity: 'medium', blurPx: 9, whipScale: 1.07, whipDxPct: 0, whipDyPct: 1.4, sheenOpacity: 0.12, sheenAngleDeg: 270 },
  { id: 'CAM_TRANS_49', name: 'Diagonal Whip NE', family: 'whip_blur', role: 'transition', intensity: 'dynamic', blurPx: 14, whipScale: 1.085, whipDxPct: 1.8, whipDyPct: -1.5, sheenOpacity: 0.20, sheenAngleDeg: 45 },
  { id: 'CAM_TRANS_50', name: 'Diagonal Whip NW', family: 'whip_blur', role: 'transition', intensity: 'dynamic', blurPx: 14, whipScale: 1.085, whipDxPct: -1.8, whipDyPct: -1.5, sheenOpacity: 0.20, sheenAngleDeg: 135 },
  { id: 'CAM_TRANS_51', name: 'Diagonal Whip SE', family: 'whip_blur', role: 'transition', intensity: 'dynamic', blurPx: 14, whipScale: 1.085, whipDxPct: 1.8, whipDyPct: 1.5, sheenOpacity: 0.20, sheenAngleDeg: 315 },
  { id: 'CAM_TRANS_52', name: 'Diagonal Whip SW', family: 'whip_blur', role: 'transition', intensity: 'dynamic', blurPx: 14, whipScale: 1.085, whipDxPct: -1.8, whipDyPct: 1.5, sheenOpacity: 0.20, sheenAngleDeg: 225 },
  { id: 'CAM_TRANS_53', name: 'Micro-Swipe Blur Right', family: 'whip_blur', role: 'transition', intensity: 'calm', blurPx: 7.5, whipScale: 1.065, whipDxPct: 1.0, whipDyPct: 0, sheenOpacity: 0.10, sheenAngleDeg: 0 },
  { id: 'CAM_TRANS_54', name: 'Micro-Swipe Blur Left', family: 'whip_blur', role: 'transition', intensity: 'calm', blurPx: 7.5, whipScale: 1.065, whipDxPct: -1.0, whipDyPct: 0, sheenOpacity: 0.10, sheenAngleDeg: 180 },

  // =========================================================================
  // FAMILY 5: Zoom-Blur Punch Transitions (10 presets: 55 - 64)
  // =========================================================================
  { id: 'CAM_TRANS_55', name: 'Zoom-Blur Punch 8%', family: 'zoom_blur_punch', role: 'transition', intensity: 'medium', blurPx: 11, whipScale: 1.08, sheenOpacity: 0.16 },
  { id: 'CAM_TRANS_56', name: 'Zoom-Blur Surge 11%', family: 'zoom_blur_punch', role: 'transition', intensity: 'dynamic', blurPx: 14, whipScale: 1.11, sheenOpacity: 0.20 },
  { id: 'CAM_TRANS_57', name: 'Soft Zoom-Blur Bridge 7%', family: 'zoom_blur_punch', role: 'transition', intensity: 'calm', blurPx: 8.5, whipScale: 1.07, sheenOpacity: 0.12 },
  { id: 'CAM_TRANS_58', name: 'Card-Entry Zoom-Blur 10%', family: 'zoom_blur_punch', role: 'transition', intensity: 'dynamic', blurPx: 13, whipScale: 1.10, sheenOpacity: 0.18, exposureBoost: 0.08 },
  { id: 'CAM_TRANS_59', name: 'Topic-Shift Zoom Whip', family: 'zoom_blur_punch', role: 'transition', intensity: 'dynamic', blurPx: 15, whipScale: 1.115, whipDxPct: 0.9, sheenOpacity: 0.22 },
  { id: 'CAM_TRANS_60', name: 'Micro-Punch Optical Snap', family: 'zoom_blur_punch', role: 'transition', intensity: 'medium', blurPx: 9.5, whipScale: 1.075, sheenOpacity: 0.14 },
  { id: 'CAM_TRANS_61', name: 'Hook-Out Zoom-Blur', family: 'zoom_blur_punch', role: 'transition', intensity: 'dynamic', blurPx: 12, whipScale: 1.095, sheenOpacity: 0.18, exposureBoost: 0.07 },
  { id: 'CAM_TRANS_62', name: 'Stat-Reveal Zoom Surge', family: 'zoom_blur_punch', role: 'transition', intensity: 'dynamic', blurPx: 14, whipScale: 1.105, sheenOpacity: 0.20, exposureBoost: 0.10 },
  { id: 'CAM_TRANS_63', name: 'Double-Pulse Zoom-Blur', family: 'zoom_blur_punch', role: 'transition', intensity: 'medium', blurPx: 11, whipScale: 1.085, doubleBeat: true, sheenOpacity: 0.15 },
  { id: 'CAM_TRANS_64', name: 'Cinema Impact Zoom-Blur', family: 'zoom_blur_punch', role: 'transition', intensity: 'dynamic', blurPx: 16, whipScale: 1.12, sheenOpacity: 0.22, exposureBoost: 0.09 },

  // =========================================================================
  // FAMILY 6: Rack-Focus Depth & Card-Entry Transitions (8 presets: 65 - 72)
  // =========================================================================
  { id: 'CAM_TRANS_65', name: 'Airy Rack-Focus 3.5px', family: 'rack_focus', role: 'rack_focus', intensity: 'calm', depthBlurPx: 3.5, depthBrightness: 0.90, depthVignette: 0.18 },
  { id: 'CAM_TRANS_66', name: 'Cinema Rack-Focus 4.8px', family: 'rack_focus', role: 'rack_focus', intensity: 'medium', depthBlurPx: 4.8, depthBrightness: 0.85, depthVignette: 0.26 },
  { id: 'CAM_TRANS_67', name: 'Deep Portrait Bokeh 6.2px', family: 'rack_focus', role: 'rack_focus', intensity: 'dynamic', depthBlurPx: 6.2, depthBrightness: 0.80, depthVignette: 0.34 },
  { id: 'CAM_TRANS_68', name: 'Subtle Glass Depth 4.0px', family: 'rack_focus', role: 'rack_focus', intensity: 'calm', depthBlurPx: 4.0, depthBrightness: 0.88, depthVignette: 0.22 },
  { id: 'CAM_TRANS_69', name: 'Studio Dim & Soften 5.5px', family: 'rack_focus', role: 'rack_focus', intensity: 'medium', depthBlurPx: 5.5, depthBrightness: 0.82, depthVignette: 0.30 },
  { id: 'CAM_TRANS_70', name: 'Crisp Pill Spotlight 4.5px', family: 'rack_focus', role: 'rack_focus', intensity: 'medium', depthBlurPx: 4.5, depthBrightness: 0.84, depthVignette: 0.28 },
  { id: 'CAM_TRANS_71', name: 'Max Cinema Depth 7.0px', family: 'rack_focus', role: 'rack_focus', intensity: 'dynamic', depthBlurPx: 7.0, depthBrightness: 0.78, depthVignette: 0.38 },
  { id: 'CAM_TRANS_72', name: 'Light Editorial Haze 3.2px', family: 'rack_focus', role: 'rack_focus', intensity: 'calm', depthBlurPx: 3.2, depthBrightness: 0.91, depthVignette: 0.16 },

  // =========================================================================
  // FAMILY 7: Luminous Optical Cross-Dissolves & Editorial Cuts (8 presets: 73 - 80)
  // =========================================================================
  { id: 'CAM_TRANS_73', name: 'Luminous Optical Dissolve', family: 'optical_dissolve', role: 'transition', intensity: 'medium', blurPx: 10, whipScale: 1.065, sheenOpacity: 0.24, sheenAngleDeg: 30, exposureBoost: 0.11 },
  { id: 'CAM_TRANS_74', name: 'Warm Soft Exposure Lift', family: 'optical_dissolve', role: 'transition', intensity: 'calm', blurPx: 8, whipScale: 1.06, sheenOpacity: 0.22, sheenAngleDeg: 60, exposureBoost: 0.10 },
  { id: 'CAM_TRANS_75', name: 'Editorial Slide-Push Sweep', family: 'optical_dissolve', role: 'transition', intensity: 'medium', blurPx: 11, whipScale: 1.075, whipDxPct: 1.6, sheenOpacity: 0.20, sheenAngleDeg: 0, exposureBoost: 0.08 },
  { id: 'CAM_TRANS_76', name: 'Split-Focus Horizon Sweep', family: 'optical_dissolve', role: 'transition', intensity: 'medium', blurPx: 12, whipScale: 1.07, whipDyPct: -1.1, sheenOpacity: 0.24, sheenAngleDeg: 90, exposureBoost: 0.09 },
  { id: 'CAM_TRANS_77', name: 'Silky Prism Sheen Bridge', family: 'optical_dissolve', role: 'transition', intensity: 'dynamic', blurPx: 13, whipScale: 1.08, sheenOpacity: 0.26, sheenAngleDeg: 45, exposureBoost: 0.12 },
  { id: 'CAM_TRANS_78', name: 'Minimalist Air Dissolve', family: 'optical_dissolve', role: 'transition', intensity: 'calm', blurPx: 7, whipScale: 1.06, sheenOpacity: 0.16, sheenAngleDeg: 120, exposureBoost: 0.07 },
  { id: 'CAM_TRANS_79', name: 'Crisp Diagonal Light Wipe', family: 'optical_dissolve', role: 'transition', intensity: 'dynamic', blurPx: 12, whipScale: 1.08, whipDxPct: -1.4, whipDyPct: 0.9, sheenOpacity: 0.26, sheenAngleDeg: 135, exposureBoost: 0.12 },
  { id: 'CAM_TRANS_80', name: 'Chapter-Break Optical Bloom', family: 'optical_dissolve', role: 'transition', intensity: 'dynamic', blurPx: 14, whipScale: 1.09, sheenOpacity: 0.28, sheenAngleDeg: 15, exposureBoost: 0.13 },
];

export const CAMERA_TRANSITION_LIST: CamTransPreset[] = RAW_CAM_PRESETS;
export const CAMERA_TRANSITION_CATALOG: Record<string, CamTransPreset> = Object.fromEntries(
  RAW_CAM_PRESETS.map((p) => [p.id, p])
);

export interface EvaluatedCameraMove {
  scale: number;
  translateXPct: number;
  translateYPct: number;
  anchorX: number;
  anchorY: number;
}

export function evaluateCameraMove(presetId: string | undefined, tRaw: number): EvaluatedCameraMove {
  const t = Math.max(0, Math.min(1, tRaw));
  const preset = (presetId && CAMERA_TRANSITION_CATALOG[presetId]) || CAMERA_TRANSITION_CATALOG['CAM_TRANS_01'];

  const fromS = preset.fromScale ?? 1.0;
  const toS = preset.toScale ?? 1.06;
  const anchorX = preset.anchorX ?? 50;
  const anchorY = preset.anchorY ?? 36;

  let eased = t;
  let scale = 1.0;
  let tx = 0;
  let ty = 0;

  if (preset.curve === 'breathe') {
    const wave = Math.sin(t * Math.PI);
    scale = fromS + (toS - fromS) * wave;
  } else if (preset.curve === 'stepped') {
    // Smooth 2-step emphasis curve
    const s1 = interpolate(t, [0, 0.42], [0, 0.52], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    const s2 = interpolate(t, [0.55, 1.0], [0, 0.48], { easing: Easing.inOut(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
    scale = fromS + (toS - fromS) * (s1 + s2);
  } else if (preset.curve === 'sway') {
    scale = interpolate(t, [0, 1], [fromS, toS], { easing: Easing.inOut(Easing.quad) });
    tx = Math.sin(t * Math.PI * 2) * (preset.panFromX ?? 0.9);
    ty = Math.sin(t * Math.PI * 2 + 1.1) * (preset.panFromY ?? 0.6);
  } else {
    const easeFn =
      preset.curve === 'cubic_out'
        ? Easing.out(Easing.cubic)
        : preset.curve === 'quad_inout'
          ? Easing.inOut(Easing.quad)
          : Easing.inOut(Easing.cubic);
    eased = easeFn(t);
    scale = fromS + (toS - fromS) * eased;
    tx = (preset.panFromX ?? 0) + ((preset.panToX ?? 0) - (preset.panFromX ?? 0)) * eased;
    ty = (preset.panFromY ?? 0) + ((preset.panToY ?? 0) - (preset.panFromY ?? 0)) * eased;
  }

  // Mathematically enforce zero black border gaps from any pan/anchor combination
  const anchorOffsetFactor = Math.max(Math.abs(anchorX - 50), Math.abs(anchorY - 50)) / 50;
  const minSafeScale = 1.0 + (Math.abs(tx) * 0.024) + (Math.abs(ty) * 0.024) + (anchorOffsetFactor * 0.015);
  const safeScale = Math.max(scale, minSafeScale);

  return {
    scale: Number(safeScale.toFixed(4)),
    translateXPct: Number(tx.toFixed(3)),
    translateYPct: Number(ty.toFixed(3)),
    anchorX,
    anchorY,
  };
}

export interface EvaluatedTransition {
  blurPx: number;
  scale: number;
  translateXPct: number;
  translateYPct: number;
  sheenOpacity: number;
  sheenAngleDeg: number;
  exposureBoost: number;
}

export function evaluateTransitionEffect(presetId: string | undefined, uRaw: number): EvaluatedTransition {
  const u = Math.max(0, Math.min(1, uRaw));
  const preset = (presetId && CAMERA_TRANSITION_CATALOG[presetId]) || CAMERA_TRANSITION_CATALOG['CAM_TRANS_28'];

  const bell = preset.doubleBeat
    ? Math.pow(Math.abs(Math.sin(u * Math.PI * 2)), 1.5)
    : Math.pow(Math.sin(u * Math.PI), 2);

  const blurPx = bell * (preset.blurPx ?? 12);
  // Antisymmetric S-sweep for directional whip translations, zero at endpoints
  const whipWave = Math.sin(u * Math.PI * 2) * Math.sin(u * Math.PI);
  const tx = whipWave * (preset.whipDxPct ?? 0);
  const ty = whipWave * (preset.whipDyPct ?? 0);

  // Enforce scale >= 1.06 during active blur/whip so ZERO black edge borders ever appear!
  const targetPeakScale = Math.max(1.06, preset.whipScale ?? 1.07);
  const edgeMargin = (Math.abs(tx) + Math.abs(ty)) * 0.026 + (blurPx > 0.3 ? 0.018 : 0);
  const scale = 1.0 + bell * (targetPeakScale - 1.0) + (bell > 0.05 ? edgeMargin : 0);

  return {
    blurPx: Number(blurPx.toFixed(2)),
    scale: Number(Math.max(1.0, scale).toFixed(4)),
    translateXPct: Number(tx.toFixed(3)),
    translateYPct: Number(ty.toFixed(3)),
    sheenOpacity: Number(Math.min(0.28, bell * (preset.sheenOpacity ?? 0.16)).toFixed(3)),
    sheenAngleDeg: preset.sheenAngleDeg ?? 35,
    exposureBoost: Number(Math.min(0.14, bell * (preset.exposureBoost ?? 0)).toFixed(3)),
  };
}

export interface EvaluatedRackFocus {
  blurPx: number;
  brightness: number;
  vignetteOpacity: number;
  scaleComp: number;
}

export function evaluateRackFocusDepth(presetId: string | undefined, depthMixRaw: number): EvaluatedRackFocus {
  const mix = Math.max(0, Math.min(1, depthMixRaw));
  const preset = (presetId && CAMERA_TRANSITION_CATALOG[presetId]) || CAMERA_TRANSITION_CATALOG['CAM_TRANS_66'];
  const blurPx = mix * (preset.depthBlurPx ?? 4.8);
  const targetBright = preset.depthBrightness ?? 0.85;
  const brightness = 1.0 - mix * (1.0 - targetBright);
  const vignetteOpacity = mix * (preset.depthVignette ?? 0.26);
  const scaleComp = blurPx > 0.2 ? 1.0 + Math.min(0.04, blurPx * 0.006 + 0.01) : 1.0;

  return {
    blurPx: Number(blurPx.toFixed(2)),
    brightness: Number(brightness.toFixed(3)),
    vignetteOpacity: Number(vignetteOpacity.toFixed(3)),
    scaleComp: Number(scaleComp.toFixed(4)),
  };
}
