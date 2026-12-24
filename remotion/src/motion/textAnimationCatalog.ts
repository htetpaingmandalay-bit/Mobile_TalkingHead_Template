/**
 * Parametric 70-Preset Smooth Commercial Text Animation Engine
 * (`TEXT_ANIM_01` through `TEXT_ANIM_70`).
 *
 * Strictly commercial-grade motion guardrails:
 *  - ZERO 3D flips, erratic spins, rubbery distortion, or letter-splitting that breaks Burmese shaping.
 *  - Every preset enters cleanly within 4-6 frames synced to acoustic speech onset.
 *  - Vertical clip-path reveals preserve generous -18% vertical padding so Burmese vowels & subscripts never clip.
 *  - Word cascades operate strictly on space-separated Burmese word-groups (`white-space: nowrap`).
 */

import { Easing, interpolate, spring } from 'remotion';

export type TextAnimFamily =
  | 'blur_glide'      // 12 presets: TEXT_ANIM_01 .. TEXT_ANIM_12
  | 'spring_pop'      // 12 presets: TEXT_ANIM_13 .. TEXT_ANIM_24
  | 'clip_reveal'     // 12 presets: TEXT_ANIM_25 .. TEXT_ANIM_36
  | 'keyword_lift'    // 12 presets: TEXT_ANIM_37 .. TEXT_ANIM_48
  | 'phrase_cascade'  // 12 presets: TEXT_ANIM_49 .. TEXT_ANIM_60
  | 'focus_float';    // 10 presets: TEXT_ANIM_61 .. TEXT_ANIM_70

export type TextAnimEnergy = 'calm' | 'medium' | 'punchy';

export interface TextAnimPreset {
  id: string;
  name: string;
  family: TextAnimFamily;
  energy: TextAnimEnergy;
  /** Container entrance parameters */
  dx: number;
  dy: number;
  fromScale: number;
  blurPx: number;
  damping: number;
  stiffness: number;
  mass: number;
  fadeFrames: number;
  /** Optional clip-path mode (always uses safe vertical padding for Burmese diacritics) */
  clipMode?: 'none' | 'left_to_right' | 'right_to_left' | 'bottom_up' | 'top_down' | 'center_out_h' | 'center_out_v';
  /** Optional keyword emphasis behavior synced to highlight_at_sec */
  kwMode?: 'none' | 'scale_lift' | 'color_sweep' | 'pill_pop' | 'underline_draw' | 'focus_glow' | 'lift_and_underline';
  kwScalePeak?: number;
  kwLiftY?: number;
  /** Optional word-group cascade stagger */
  wordStaggerFrames?: number;
  wordDy?: number;
  wordDx?: number;
  wordBlurPx?: number;
  wordFromScale?: number;
  /** Optional subtle continuous airy float after landing */
  driftY?: number;
  driftX?: number;
}

const RAW_PRESETS: TextAnimPreset[] = [
  // =========================================================================
  // FAMILY 1: Optical Blur-Glide & Directional Slides (12 presets: 01 - 12)
  // =========================================================================
  { id: 'TEXT_ANIM_01', name: 'Silk Blur-Glide Up', family: 'blur_glide', energy: 'medium', dx: 0, dy: 24, fromScale: 0.99, blurPx: 6.5, damping: 20, stiffness: 205, mass: 0.72, fadeFrames: 5 },
  { id: 'TEXT_ANIM_02', name: 'Whisper Blur-Glide Up', family: 'blur_glide', energy: 'calm', dx: 0, dy: 16, fromScale: 1.0, blurPx: 4.5, damping: 22, stiffness: 185, mass: 0.76, fadeFrames: 6 },
  { id: 'TEXT_ANIM_03', name: 'Crisp Rise De-Blur', family: 'blur_glide', energy: 'punchy', dx: 0, dy: 30, fromScale: 0.97, blurPx: 7.5, damping: 18, stiffness: 240, mass: 0.66, fadeFrames: 4 },
  { id: 'TEXT_ANIM_04', name: 'Soft Drop Blur-Glide', family: 'blur_glide', energy: 'calm', dx: 0, dy: -20, fromScale: 0.99, blurPx: 5.5, damping: 21, stiffness: 195, mass: 0.74, fadeFrames: 5 },
  { id: 'TEXT_ANIM_05', name: 'Editorial Slide-Left Blur', family: 'blur_glide', energy: 'medium', dx: 28, dy: 0, fromScale: 0.99, blurPx: 5.5, damping: 20, stiffness: 215, mass: 0.7, fadeFrames: 5 },
  { id: 'TEXT_ANIM_06', name: 'Editorial Slide-Right Blur', family: 'blur_glide', energy: 'medium', dx: -28, dy: 0, fromScale: 0.99, blurPx: 5.5, damping: 20, stiffness: 215, mass: 0.7, fadeFrames: 5 },
  { id: 'TEXT_ANIM_07', name: 'Diagonal Mist Rise Left', family: 'blur_glide', energy: 'medium', dx: 20, dy: 18, fromScale: 0.98, blurPx: 6.0, damping: 19, stiffness: 205, mass: 0.72, fadeFrames: 5 },
  { id: 'TEXT_ANIM_08', name: 'Diagonal Mist Rise Right', family: 'blur_glide', energy: 'medium', dx: -20, dy: 18, fromScale: 0.98, blurPx: 6.0, damping: 19, stiffness: 205, mass: 0.72, fadeFrames: 5 },
  { id: 'TEXT_ANIM_09', name: 'Velvet Micro-Lift Blur', family: 'blur_glide', energy: 'calm', dx: 0, dy: 12, fromScale: 0.995, blurPx: 5.0, damping: 24, stiffness: 190, mass: 0.78, fadeFrames: 6 },
  { id: 'TEXT_ANIM_10', name: 'Swift Lateral Snap-Blur', family: 'blur_glide', energy: 'punchy', dx: 36, dy: 0, fromScale: 0.98, blurPx: 7.0, damping: 18, stiffness: 255, mass: 0.65, fadeFrames: 4 },
  { id: 'TEXT_ANIM_11', name: 'Airy Top-Diagonal Glide', family: 'blur_glide', energy: 'calm', dx: -16, dy: -16, fromScale: 0.99, blurPx: 4.8, damping: 22, stiffness: 195, mass: 0.74, fadeFrames: 5 },
  { id: 'TEXT_ANIM_12', name: 'Cinema Deep-Rise De-Blur', family: 'blur_glide', energy: 'medium', dx: 0, dy: 26, fromScale: 0.96, blurPx: 8.0, damping: 21, stiffness: 210, mass: 0.72, fadeFrames: 5 },

  // =========================================================================
  // FAMILY 2: Silky Spring Pop & Elastic Settles (12 presets: 13 - 24)
  // =========================================================================
  { id: 'TEXT_ANIM_13', name: 'Silky Hook Spring Pop', family: 'spring_pop', energy: 'punchy', dx: 0, dy: 10, fromScale: 0.88, blurPx: 0, damping: 11.5, stiffness: 230, mass: 0.68, fadeFrames: 4 },
  { id: 'TEXT_ANIM_14', name: 'Soft Cushion Scale-In', family: 'spring_pop', energy: 'medium', dx: 0, dy: 6, fromScale: 0.92, blurPx: 0, damping: 15, stiffness: 210, mass: 0.72, fadeFrames: 5 },
  { id: 'TEXT_ANIM_15', name: 'Punchy Stat Pop-Lock', family: 'spring_pop', energy: 'punchy', dx: 0, dy: 8, fromScale: 0.84, blurPx: 2.0, damping: 11, stiffness: 250, mass: 0.65, fadeFrames: 4 },
  { id: 'TEXT_ANIM_16', name: 'Micro-Overshoot Settle', family: 'spring_pop', energy: 'medium', dx: 0, dy: 4, fromScale: 0.91, blurPx: 0, damping: 12.5, stiffness: 220, mass: 0.7, fadeFrames: 4 },
  { id: 'TEXT_ANIM_17', name: 'Gentle Gravity Drop-Pop', family: 'spring_pop', energy: 'medium', dx: 0, dy: -14, fromScale: 0.93, blurPx: 1.5, damping: 13.5, stiffness: 215, mass: 0.72, fadeFrames: 5 },
  { id: 'TEXT_ANIM_18', name: 'Warm Lift Spring Bloom', family: 'spring_pop', energy: 'medium', dx: 0, dy: 18, fromScale: 0.90, blurPx: 2.5, damping: 13, stiffness: 210, mass: 0.7, fadeFrames: 5 },
  { id: 'TEXT_ANIM_19', name: 'Tight Editorial Pop', family: 'spring_pop', energy: 'calm', dx: 0, dy: 0, fromScale: 0.94, blurPx: 0, damping: 17, stiffness: 225, mass: 0.7, fadeFrames: 5 },
  { id: 'TEXT_ANIM_20', name: 'Snappy Stat Impact Pop', family: 'spring_pop', energy: 'punchy', dx: 0, dy: 12, fromScale: 0.85, blurPx: 3.0, damping: 10.8, stiffness: 260, mass: 0.64, fadeFrames: 4 },
  { id: 'TEXT_ANIM_21', name: 'Side-Nudge Spring Left', family: 'spring_pop', energy: 'medium', dx: 18, dy: 0, fromScale: 0.90, blurPx: 0, damping: 13, stiffness: 225, mass: 0.68, fadeFrames: 4 },
  { id: 'TEXT_ANIM_22', name: 'Side-Nudge Spring Right', family: 'spring_pop', energy: 'medium', dx: -18, dy: 0, fromScale: 0.90, blurPx: 0, damping: 13, stiffness: 225, mass: 0.68, fadeFrames: 4 },
  { id: 'TEXT_ANIM_23', name: 'Airy Bloom Scale-Up', family: 'spring_pop', energy: 'calm', dx: 0, dy: 8, fromScale: 0.93, blurPx: 3.0, damping: 16, stiffness: 195, mass: 0.75, fadeFrames: 5 },
  { id: 'TEXT_ANIM_24', name: 'Headline Elastic Stamp', family: 'spring_pop', energy: 'punchy', dx: 0, dy: 0, fromScale: 0.86, blurPx: 1.5, damping: 11.2, stiffness: 245, mass: 0.66, fadeFrames: 4 },

  // =========================================================================
  // FAMILY 3: Clip-Path & Mask Reveals (12 presets: 25 - 36)
  // =========================================================================
  { id: 'TEXT_ANIM_25', name: 'Crisp Wipe Left-to-Right', family: 'clip_reveal', energy: 'medium', dx: -8, dy: 0, fromScale: 1.0, blurPx: 0, damping: 20, stiffness: 210, mass: 0.7, fadeFrames: 4, clipMode: 'left_to_right' },
  { id: 'TEXT_ANIM_26', name: 'Crisp Wipe Right-to-Left', family: 'clip_reveal', energy: 'medium', dx: 8, dy: 0, fromScale: 1.0, blurPx: 0, damping: 20, stiffness: 210, mass: 0.7, fadeFrames: 4, clipMode: 'right_to_left' },
  { id: 'TEXT_ANIM_27', name: 'Editorial Mask Rise', family: 'clip_reveal', energy: 'medium', dx: 0, dy: 16, fromScale: 1.0, blurPx: 0, damping: 19, stiffness: 215, mass: 0.72, fadeFrames: 4, clipMode: 'bottom_up' },
  { id: 'TEXT_ANIM_28', name: 'Editorial Mask Drop', family: 'clip_reveal', energy: 'calm', dx: 0, dy: -14, fromScale: 1.0, blurPx: 0, damping: 21, stiffness: 200, mass: 0.74, fadeFrames: 5, clipMode: 'top_down' },
  { id: 'TEXT_ANIM_29', name: 'Center-Out Curtain Open', family: 'clip_reveal', energy: 'punchy', dx: 0, dy: 0, fromScale: 0.98, blurPx: 0, damping: 18, stiffness: 225, mass: 0.68, fadeFrames: 4, clipMode: 'center_out_h' },
  { id: 'TEXT_ANIM_30', name: 'Vertical Horizon Unfold', family: 'clip_reveal', energy: 'medium', dx: 0, dy: 6, fromScale: 0.99, blurPx: 0, damping: 19, stiffness: 210, mass: 0.72, fadeFrames: 5, clipMode: 'center_out_v' },
  { id: 'TEXT_ANIM_31', name: 'Soft-Edge Blur Wipe Left', family: 'clip_reveal', energy: 'calm', dx: -12, dy: 0, fromScale: 1.0, blurPx: 3.5, damping: 22, stiffness: 195, mass: 0.75, fadeFrames: 5, clipMode: 'left_to_right' },
  { id: 'TEXT_ANIM_32', name: 'Soft-Edge Blur Wipe Right', family: 'clip_reveal', energy: 'calm', dx: 12, dy: 0, fromScale: 1.0, blurPx: 3.5, damping: 22, stiffness: 195, mass: 0.75, fadeFrames: 5, clipMode: 'right_to_left' },
  { id: 'TEXT_ANIM_33', name: 'Snappy Curtain Pop', family: 'clip_reveal', energy: 'punchy', dx: 0, dy: 8, fromScale: 0.95, blurPx: 0, damping: 15, stiffness: 245, mass: 0.66, fadeFrames: 4, clipMode: 'center_out_h' },
  { id: 'TEXT_ANIM_34', name: 'Baselines Rising Curtain', family: 'clip_reveal', energy: 'medium', dx: 0, dy: 20, fromScale: 0.99, blurPx: 2.5, damping: 20, stiffness: 215, mass: 0.7, fadeFrames: 4, clipMode: 'bottom_up' },
  { id: 'TEXT_ANIM_35', name: 'Upper Shutter Reveal', family: 'clip_reveal', energy: 'medium', dx: 0, dy: -16, fromScale: 0.99, blurPx: 2.0, damping: 20, stiffness: 215, mass: 0.7, fadeFrames: 4, clipMode: 'top_down' },
  { id: 'TEXT_ANIM_36', name: 'Wide Split Aperture Reveal', family: 'clip_reveal', energy: 'calm', dx: 0, dy: 0, fromScale: 1.02, blurPx: 2.5, damping: 21, stiffness: 195, mass: 0.74, fadeFrames: 5, clipMode: 'center_out_v' },

  // =========================================================================
  // FAMILY 4: Synced Keyword Highlight & Emphasis Lifts (12 presets: 37 - 48)
  // =========================================================================
  { id: 'TEXT_ANIM_37', name: 'Synced Keyword Lift', family: 'keyword_lift', energy: 'medium', dx: 0, dy: 12, fromScale: 0.99, blurPx: 0, damping: 20, stiffness: 220, mass: 0.7, fadeFrames: 4, kwMode: 'scale_lift', kwScalePeak: 1.06, kwLiftY: -3 },
  { id: 'TEXT_ANIM_38', name: 'Punchy Keyword Surge', family: 'keyword_lift', energy: 'punchy', dx: 0, dy: 14, fromScale: 0.97, blurPx: 2.0, damping: 18, stiffness: 235, mass: 0.68, fadeFrames: 4, kwMode: 'scale_lift', kwScalePeak: 1.075, kwLiftY: -4 },
  { id: 'TEXT_ANIM_39', name: 'Synced Color Sweep', family: 'keyword_lift', energy: 'calm', dx: 0, dy: 10, fromScale: 1.0, blurPx: 2.5, damping: 22, stiffness: 200, mass: 0.74, fadeFrames: 5, kwMode: 'color_sweep', kwScalePeak: 1.03, kwLiftY: -1.5 },
  { id: 'TEXT_ANIM_40', name: 'Highlight Pill Snap', family: 'keyword_lift', energy: 'punchy', dx: 0, dy: 12, fromScale: 0.98, blurPx: 0, damping: 18, stiffness: 225, mass: 0.7, fadeFrames: 4, kwMode: 'pill_pop', kwScalePeak: 1.05, kwLiftY: -2 },
  { id: 'TEXT_ANIM_41', name: 'Soft Pill Highlight Glide', family: 'keyword_lift', energy: 'medium', dx: 0, dy: 16, fromScale: 0.99, blurPx: 3.5, damping: 20, stiffness: 205, mass: 0.72, fadeFrames: 5, kwMode: 'pill_pop', kwScalePeak: 1.035, kwLiftY: -1.5 },
  { id: 'TEXT_ANIM_42', name: 'Editorial Underline Draw', family: 'keyword_lift', energy: 'medium', dx: 0, dy: 12, fromScale: 1.0, blurPx: 0, damping: 20, stiffness: 215, mass: 0.72, fadeFrames: 4, kwMode: 'underline_draw', kwScalePeak: 1.04, kwLiftY: -2 },
  { id: 'TEXT_ANIM_43', name: 'Bold Lift & Underline', family: 'keyword_lift', energy: 'punchy', dx: 0, dy: 14, fromScale: 0.96, blurPx: 1.5, damping: 16, stiffness: 235, mass: 0.68, fadeFrames: 4, kwMode: 'lift_and_underline', kwScalePeak: 1.07, kwLiftY: -3.5 },
  { id: 'TEXT_ANIM_44', name: 'Luminous Keyword Focus', family: 'keyword_lift', energy: 'medium', dx: 0, dy: 10, fromScale: 0.99, blurPx: 2.0, damping: 21, stiffness: 205, mass: 0.72, fadeFrames: 5, kwMode: 'focus_glow', kwScalePeak: 1.055, kwLiftY: -2.5 },
  { id: 'TEXT_ANIM_45', name: 'Slide-In Keyword Pop', family: 'keyword_lift', energy: 'medium', dx: 16, dy: 0, fromScale: 0.99, blurPx: 3.0, damping: 20, stiffness: 215, mass: 0.7, fadeFrames: 4, kwMode: 'scale_lift', kwScalePeak: 1.065, kwLiftY: -3 },
  { id: 'TEXT_ANIM_46', name: 'Calm Ink-Shift Emphasis', family: 'keyword_lift', energy: 'calm', dx: 0, dy: 8, fromScale: 1.0, blurPx: 0, damping: 23, stiffness: 195, mass: 0.76, fadeFrames: 5, kwMode: 'color_sweep', kwScalePeak: 1.025, kwLiftY: -1 },
  { id: 'TEXT_ANIM_47', name: 'Stat Pill Emphasis Rise', family: 'keyword_lift', energy: 'punchy', dx: 0, dy: 18, fromScale: 0.95, blurPx: 2.5, damping: 15, stiffness: 240, mass: 0.66, fadeFrames: 4, kwMode: 'pill_pop', kwScalePeak: 1.06, kwLiftY: -3 },
  { id: 'TEXT_ANIM_48', name: 'Crisp Accent Underline Glide', family: 'keyword_lift', energy: 'calm', dx: 0, dy: 14, fromScale: 1.0, blurPx: 3.0, damping: 21, stiffness: 205, mass: 0.74, fadeFrames: 5, kwMode: 'underline_draw', kwScalePeak: 1.03, kwLiftY: -1.5 },

  // =========================================================================
  // FAMILY 5: Word/Phrase Cascade & Staggered Flows (12 presets: 49 - 60)
  // =========================================================================
  { id: 'TEXT_ANIM_49', name: 'Smooth Phrase Wave Up', family: 'phrase_cascade', energy: 'medium', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 18, stiffness: 225, mass: 0.68, fadeFrames: 4, wordStaggerFrames: 2, wordDy: 16, wordDx: 0, wordBlurPx: 2.5, wordFromScale: 0.96 },
  { id: 'TEXT_ANIM_50', name: 'Rapid Kinetic Cascade', family: 'phrase_cascade', energy: 'punchy', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 14, stiffness: 255, mass: 0.64, fadeFrames: 4, wordStaggerFrames: 1.5, wordDy: 20, wordDx: 0, wordBlurPx: 3.0, wordFromScale: 0.92 },
  { id: 'TEXT_ANIM_51', name: 'Gentle Stagger Blur-Fade', family: 'phrase_cascade', energy: 'calm', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 22, stiffness: 195, mass: 0.74, fadeFrames: 5, wordStaggerFrames: 2.2, wordDy: 10, wordDx: 0, wordBlurPx: 4.5, wordFromScale: 0.99 },
  { id: 'TEXT_ANIM_52', name: 'Lateral Phrase Flow Left', family: 'phrase_cascade', energy: 'medium', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 19, stiffness: 220, mass: 0.7, fadeFrames: 4, wordStaggerFrames: 2, wordDy: 0, wordDx: 18, wordBlurPx: 2.5, wordFromScale: 0.98 },
  { id: 'TEXT_ANIM_53', name: 'Lateral Phrase Flow Right', family: 'phrase_cascade', energy: 'medium', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 19, stiffness: 220, mass: 0.7, fadeFrames: 4, wordStaggerFrames: 2, wordDy: 0, wordDx: -18, wordBlurPx: 2.5, wordFromScale: 0.98 },
  { id: 'TEXT_ANIM_54', name: 'Rhythm Step Drop-In', family: 'phrase_cascade', energy: 'medium', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 17, stiffness: 230, mass: 0.68, fadeFrames: 4, wordStaggerFrames: 2, wordDy: -14, wordDx: 0, wordBlurPx: 2.0, wordFromScale: 0.96 },
  { id: 'TEXT_ANIM_55', name: 'Spring Pop Word Chain', family: 'phrase_cascade', energy: 'punchy', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 12, stiffness: 245, mass: 0.66, fadeFrames: 4, wordStaggerFrames: 2, wordDy: 8, wordDx: 0, wordBlurPx: 0, wordFromScale: 0.88 },
  { id: 'TEXT_ANIM_56', name: 'Airy Editorial Word Mist', family: 'phrase_cascade', energy: 'calm', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 23, stiffness: 190, mass: 0.76, fadeFrames: 6, wordStaggerFrames: 2.5, wordDy: 8, wordDx: 0, wordBlurPx: 5.0, wordFromScale: 1.0 },
  { id: 'TEXT_ANIM_57', name: 'Diagonal Phrase Sweep', family: 'phrase_cascade', energy: 'medium', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 18, stiffness: 225, mass: 0.7, fadeFrames: 4, wordStaggerFrames: 1.8, wordDy: 14, wordDx: 12, wordBlurPx: 3.0, wordFromScale: 0.96 },
  { id: 'TEXT_ANIM_58', name: 'Crisp Focus Word Lock', family: 'phrase_cascade', energy: 'medium', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 20, stiffness: 225, mass: 0.7, fadeFrames: 4, wordStaggerFrames: 1.8, wordDy: 0, wordDx: 0, wordBlurPx: 4.0, wordFromScale: 1.07 },
  { id: 'TEXT_ANIM_59', name: 'Snappy Beat-Pop Cascade', family: 'phrase_cascade', energy: 'punchy', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 13, stiffness: 260, mass: 0.64, fadeFrames: 4, wordStaggerFrames: 1.4, wordDy: 12, wordDx: 0, wordBlurPx: 1.5, wordFromScale: 0.90 },
  { id: 'TEXT_ANIM_60', name: 'Soft Ascending Cadence', family: 'phrase_cascade', energy: 'calm', dx: 0, dy: 0, fromScale: 1.0, blurPx: 0, damping: 21, stiffness: 205, mass: 0.74, fadeFrames: 5, wordStaggerFrames: 2.4, wordDy: 12, wordDx: 0, wordBlurPx: 2.0, wordFromScale: 0.98 },

  // =========================================================================
  // FAMILY 6: Optical Focus Zoom & Airy Float Settles (10 presets: 61 - 70)
  // =========================================================================
  { id: 'TEXT_ANIM_61', name: 'Optical Focus Lock-In', family: 'focus_float', energy: 'medium', dx: 0, dy: 0, fromScale: 1.10, blurPx: 5.5, damping: 20, stiffness: 210, mass: 0.72, fadeFrames: 5 },
  { id: 'TEXT_ANIM_62', name: 'Cinema Lens Pull-In', family: 'focus_float', energy: 'punchy', dx: 0, dy: 0, fromScale: 1.14, blurPx: 7.0, damping: 18, stiffness: 230, mass: 0.68, fadeFrames: 4 },
  { id: 'TEXT_ANIM_63', name: 'Subtle Macro Focus Settle', family: 'focus_float', energy: 'calm', dx: 0, dy: 0, fromScale: 1.07, blurPx: 4.0, damping: 23, stiffness: 190, mass: 0.76, fadeFrames: 6 },
  { id: 'TEXT_ANIM_64', name: 'Airy Upward Micro-Drift', family: 'focus_float', energy: 'calm', dx: 0, dy: 10, fromScale: 1.0, blurPx: 2.5, damping: 22, stiffness: 195, mass: 0.75, fadeFrames: 5, driftY: -6 },
  { id: 'TEXT_ANIM_65', name: 'Weightless Lateral Float', family: 'focus_float', energy: 'calm', dx: -8, dy: 0, fromScale: 1.0, blurPx: 2.0, damping: 22, stiffness: 195, mass: 0.75, fadeFrames: 5, driftX: 6 },
  { id: 'TEXT_ANIM_66', name: 'Editorial Minimalist Fade', family: 'focus_float', energy: 'calm', dx: 0, dy: 4, fromScale: 0.99, blurPx: 1.5, damping: 24, stiffness: 200, mass: 0.74, fadeFrames: 5 },
  { id: 'TEXT_ANIM_67', name: 'Soft Focus & Rise Drift', family: 'focus_float', energy: 'medium', dx: 0, dy: 12, fromScale: 1.08, blurPx: 4.5, damping: 20, stiffness: 205, mass: 0.72, fadeFrames: 5, driftY: -4 },
  { id: 'TEXT_ANIM_68', name: 'Clean Aperture Settle', family: 'focus_float', energy: 'medium', dx: 0, dy: -6, fromScale: 1.09, blurPx: 5.0, damping: 19, stiffness: 215, mass: 0.7, fadeFrames: 4 },
  { id: 'TEXT_ANIM_69', name: 'Calm Horizon Float', family: 'focus_float', energy: 'calm', dx: 6, dy: 6, fromScale: 1.04, blurPx: 3.0, damping: 22, stiffness: 195, mass: 0.75, fadeFrames: 5, driftX: -5, driftY: -3 },
  { id: 'TEXT_ANIM_70', name: 'Crisp Lens Snap Focus', family: 'focus_float', energy: 'punchy', dx: 0, dy: 0, fromScale: 1.12, blurPx: 6.0, damping: 17, stiffness: 245, mass: 0.66, fadeFrames: 4 },
];

export const TEXT_ANIMATION_LIST: TextAnimPreset[] = RAW_PRESETS;
export const TEXT_ANIMATION_CATALOG: Record<string, TextAnimPreset> = Object.fromEntries(
  RAW_PRESETS.map((p) => [p.id, p])
);

export interface TextAnimEvalInput {
  presetId: string;
  localFrame: number;
  totalFrames: number;
  fps: number;
  kwLocalFrame: number;
  kwActive: boolean;
}

export interface EvaluatedTextAnim {
  preset: TextAnimPreset;
  opacity: number;
  translateX: number;
  translateY: number;
  scale: number;
  blurPx: number;
  clipPath?: string;
  kwProgress: number;
  kwScale: number;
  kwLiftY: number;
  kwPillOpacity: number;
  kwUnderlinePct: number;
  kwGlowStrength: number;
  getWordStyle: (wordIdx: number) => {
    opacity: number;
    translateX: number;
    translateY: number;
    scale: number;
    blurPx: number;
  };
}

export function evaluateTextAnimation(input: TextAnimEvalInput): EvaluatedTextAnim {
  const preset = TEXT_ANIMATION_CATALOG[input.presetId] || TEXT_ANIMATION_CATALOG['TEXT_ANIM_01'];
  const { localFrame, totalFrames, fps, kwLocalFrame, kwActive } = input;
  const safeTotal = Math.max(1, totalFrames);

  // Clean 2-frame crisp exit fade (NEVER blur-fade out into unreadable smudges)
  const exitOpacity = interpolate(
    localFrame,
    [Math.max(0, safeTotal - 2), safeTotal],
    [1, 0],
    { easing: Easing.in(Easing.quad), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }
  );

  // Main silky entrance spring (snappy 9-frame lock so captions feel tight and readable)
  const p = spring({
    frame: localFrame,
    fps,
    config: { damping: preset.damping, stiffness: preset.stiffness, mass: preset.mass },
    durationInFrames: 9,
  });

  const enterOpacity = interpolate(localFrame, [0, Math.min(3, Math.max(2, preset.fadeFrames))], [0, 1], {
    easing: Easing.out(Easing.cubic),
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Gentle continuous airy float after landing (for focus_float family)
  const normT = Math.max(0, Math.min(1, localFrame / safeTotal));
  const driftX = (preset.driftX || 0) * normT;
  const driftY = (preset.driftY || 0) * normT;

  const translateX = interpolate(p, [0, 1], [preset.dx, 0]) + driftX;
  const translateY = interpolate(p, [0, 1], [preset.dy, 0]) + driftY;
  const scale = interpolate(p, [0, 1], [preset.fromScale, 1.0]);
  // Fast-Lock Crisp Entrance: cap ALL entrance blur strictly to <= 4.0px clearing to 0px within 3 frames (<= 100ms)!
  const cappedBlur = Math.min(4.0, Math.max(0, preset.blurPx || 0));
  const blurPx =
    cappedBlur > 0 && localFrame < 3
      ? interpolate(localFrame, [0, 3], [cappedBlur, 0], {
          easing: Easing.out(Easing.cubic),
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
        })
      : 0;

  // Clip-path mask reveal (ALWAYS uses -20% top/bottom inset when horizontal to protect Burmese upper/lower diacritics!)
  let clipPath: string | undefined;
  if (preset.clipMode && preset.clipMode !== 'none') {
    const cp = interpolate(localFrame, [0, 9], [0, 1], {
      easing: Easing.out(Easing.cubic),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    if (cp < 0.995) {
      const rem = (1 - cp) * 100;
      switch (preset.clipMode) {
        case 'left_to_right':
          clipPath = `inset(-22% ${rem.toFixed(1)}% -22% -4%)`;
          break;
        case 'right_to_left':
          clipPath = `inset(-22% -4% -22% ${rem.toFixed(1)}%)`;
          break;
        case 'bottom_up':
          clipPath = `inset(${Math.max(-22, rem - 15).toFixed(1)}% -6% -22% -6%)`;
          break;
        case 'top_down':
          clipPath = `inset(-22% -6% ${Math.max(-22, rem - 15).toFixed(1)}% -6%)`;
          break;
        case 'center_out_h': {
          const side = (rem * 0.5).toFixed(1);
          clipPath = `inset(-22% ${side}% -22% ${side}%)`;
          break;
        }
        case 'center_out_v': {
          const tb = Math.max(-22, rem * 0.5 - 10).toFixed(1);
          clipPath = `inset(${tb}% -6% ${tb}% -6%)`;
          break;
        }
      }
    }
  }

  // Synced keyword emphasis curve
  const hasKwAnim = Boolean(preset.kwMode && preset.kwMode !== 'none');
  const kwProgress = hasKwAnim
    ? kwActive
      ? spring({
          frame: Math.max(0, kwLocalFrame),
          fps,
          config: { damping: 13.5, stiffness: 225, mass: 0.66 },
          durationInFrames: 11,
        })
      : 0
    : 1;

  const kwScale = hasKwAnim
    ? interpolate(kwProgress, [0, 1], [1.0, preset.kwScalePeak ?? 1.06])
    : 1.0;
  const kwLiftY = hasKwAnim
    ? interpolate(kwProgress, [0, 1], [0, preset.kwLiftY ?? -3])
    : 0;
  const kwPillOpacity =
    preset.kwMode === 'pill_pop' ? Math.max(0, Math.min(1, kwProgress)) : 0;
  const kwUnderlinePct =
    preset.kwMode === 'underline_draw' || preset.kwMode === 'lift_and_underline'
      ? Math.max(0, Math.min(100, kwProgress * 100))
      : 0;
  const kwGlowStrength =
    preset.kwMode === 'focus_glow' ? Math.max(0, Math.min(1, kwProgress)) : 0;

  // Per-word-group cascade evaluator (preserves Burmese Unicode shaping inside each space-delimited word group)
  const getWordStyle = (wordIdx: number) => {
    if (!preset.wordStaggerFrames || preset.wordStaggerFrames <= 0) {
      return { opacity: 1, translateX: 0, translateY: 0, scale: 1, blurPx: 0 };
    }
    const delayF = Math.min(5, wordIdx * Math.min(2, preset.wordStaggerFrames));
    const wf = Math.max(0, localFrame - delayF);
    const wp = spring({
      frame: wf,
      fps,
      config: { damping: preset.damping, stiffness: preset.stiffness, mass: preset.mass },
      durationInFrames: 8,
    });
    const wOp = interpolate(wf, [0, 2], [0, 1], {
      easing: Easing.out(Easing.cubic),
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
    });
    const wBlurCap = Math.min(3.5, Math.max(0, preset.wordBlurPx || 0));
    const wBlur =
      wBlurCap > 0 && wf < 3
        ? interpolate(wf, [0, 3], [wBlurCap, 0], {
            easing: Easing.out(Easing.cubic),
            extrapolateLeft: 'clamp',
            extrapolateRight: 'clamp',
          })
        : 0;
    return {
      opacity: wOp,
      translateX: interpolate(wp, [0, 1], [preset.wordDx ?? 0, 0]),
      translateY: interpolate(wp, [0, 1], [preset.wordDy ?? 0, 0]),
      scale: interpolate(wp, [0, 1], [preset.wordFromScale ?? 1.0, 1.0]),
      blurPx: wBlur,
    };
  };

  return {
    preset,
    opacity: Math.max(0, Math.min(1, Math.min(enterOpacity, exitOpacity))),
    translateX,
    translateY,
    scale,
    blurPx,
    clipPath,
    kwProgress,
    kwScale,
    kwLiftY,
    kwPillOpacity,
    kwUnderlinePct,
    kwGlowStrength,
    getWordStyle,
  };
}
