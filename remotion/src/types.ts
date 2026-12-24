/**
 * Core data schema for work/timeline.json, 6 Standalone Style Engines,
 * 70-preset text animation engine, 80-preset camera/transition engine, and TikTok 9:16 safe-zone math.
 */

export const CANVAS_WIDTH = 1080;
export const CANVAS_HEIGHT = 1920;
export const DEFAULT_FPS = 30;

// Strict TikTok 9:16 unobstructed safe margins (style/my_edit_style.md)
export const SAFE_MARGIN_TOP = 200;
export const SAFE_MARGIN_BOTTOM = 420;
export const SAFE_MARGIN_LEFT = 72;
export const SAFE_MARGIN_RIGHT = 160;
export const SAFE_BOX_WIDTH = CANVAS_WIDTH - SAFE_MARGIN_LEFT - SAFE_MARGIN_RIGHT; // 848px
export const SAFE_BOX_HEIGHT = CANVAS_HEIGHT - SAFE_MARGIN_TOP - SAFE_MARGIN_BOTTOM; // 1300px
export const SAFE_BOX_BOTTOM_Y = CANVAS_HEIGHT - SAFE_MARGIN_BOTTOM; // 1500px
export const SAFE_CENTER_X = SAFE_MARGIN_LEFT + SAFE_BOX_WIDTH / 2; // 496px

export type StandaloneStyleEngineId =
  | 'Style_CinematicDark'
  | 'Style_ViralKinetic'
  | 'Style_SplitStage'
  | 'Style_KineticPoster'
  | 'Style_PaperEditorial'
  | 'Style_MinimalDoc';

export interface FontSpec {
  file: string;
  asset_path?: string;
  public_src?: string;
  optical_scale_ratio: number;
  body_scale_ratio?: number;
  recommended_line_height: number;
}

export interface StylePalette {
  name: string;
  accent: string;
  accent_secondary: string;
  bg_primary: string;
  bg_secondary: string;
  ink_on_accent: string;
  paper_bg?: string;
  paper_accent?: string;
  poster_bg_1?: string;
  poster_bg_2?: string;
  grade_filter?: string;
}

export interface ThemeSpec {
  accent_color: string;
  accent_glow?: string;
  accent_secondary?: string;
  text_color: string;
  secondary_text_color?: string;
  light_canvas_text?: string;
  stroke_color?: string;
  keyword_pill_bg?: string;
  dual_font_pattern: 'inline_mixed' | 'section_contrast';
}

export interface CameraMove {
  start_sec: number;
  end_sec: number;
  type: 'static' | 'push_in' | 'pull_out' | 'punch_in';
  /** Preset from 80-preset cameraTransitionCatalog (CAM_TRANS_01..CAM_TRANS_26) */
  preset_id?: string;
  from_scale?: number;
  to_scale?: number;
  anchor_y_pct?: number;
  anchor_x_pct?: number;
}

export interface CaptionSegment {
  id: number;
  start_sec: number;
  end_sec: number;
  /** Burmese Unicode text. Wrap hero words in **...** for Accent styling. */
  text: string;
  eyebrow?: string;
  emphasis_words?: string[];
  highlight_at_sec?: number;
  animation_style?: 'blur_slide' | 'spring_pop' | 'phrase_lift';
  /** Parametric preset ID from 70-preset textAnimationCatalog (TEXT_ANIM_01..TEXT_ANIM_70) */
  text_anim_id?: string;
  primary_font_size_px?: number;
  accent_font_size_px?: number;
  visual_height_pct?: number;
  accent_visual_height_pct?: number;
  position_y_pct?: number;
  /** Prop-protection Y override when physical book or phone screenshot is visible */
  prop_safe_y_pct?: number;
  dual_font_pattern?: 'inline_mixed' | 'section_contrast';
  use_accent_font?: boolean;
  backing?: 'vignette_shadow' | 'shadow' | 'light_editorial' | 'dark_editorial';
}

export type BeatIntent =
  | 'hook'
  | 'stat_number'
  | 'comparison'
  | 'headline_slam'
  | 'risk_gauge'
  | 'icon_burst'
  | 'steps_focus'
  | 'progress_metric'
  | 'topic_tag'
  | 'prop_safe_cta';

export interface OverlayMove {
  id: string;
  kind: 'story_beat' | 'optical_blur_transition';
  /** Semantic story intent (each standalone engine renders this in its own unique visual world!) */
  intent?: BeatIntent;
  start_sec: number;
  end_sec: number;
  transition_preset_id?: string;
  rack_focus_preset_id?: string;
  /** Big readable Burmese headline (rendered >= 48-115px) */
  title?: string;
  /** Short crisp Burmese punchline / sub-headline (rendered >= 38-48px) */
  subtitle?: string;
  /** Huge hero stat or number (e.g. "13/13", "01", "92%") */
  stat_value?: string;
  /** Short 1-2 word visual tag (rendered >= 36px — NEVER tiny microscopic text!) */
  badge?: string;
  icon?: 'trend' | 'mic' | 'video' | 'content' | 'book' | 'shield' | 'steps';
  left_label?: string;
  right_label?: string;
  needle_pct?: number;
  metric_pct?: number;
  dot_total?: number;
  dot_highlight?: number;
  steps?: { label: string }[];
  blur_px?: number;
  whip_scale?: number;
}

export interface PreviewFramePick {
  slot: string;
  sec: number;
}

export interface SfxCue {
  at_sec: number;
  sfx_file?: string;
  sfx_id?: string;
  sfx_category?: string;
  volume_db?: number;
  reason?: string;
}

export interface DynamicStyleConfig {
  option_id?: number;
  engine_id?: StandaloneStyleEngineId;
  name: string;
  summary: string;
  accent_color: string;
  accent_secondary: string;
  text_color: string;
  stroke_color: string;
  palette?: StylePalette;
}

export interface TimelineSpec {
  schema_version: string;
  /** Selects ONE of the 6 completely standalone .tsx master compositions */
  style_engine: StandaloneStyleEngineId;
  style_palette?: StylePalette;
  fps: number;
  width: number;
  height: number;
  duration_sec: number;
  video_public_src?: string;
  video_src?: string;
  audio_src?: string;
  fonts: {
    primary: FontSpec;
    accent: FontSpec;
  };
  theme: ThemeSpec;
  style_config?: DynamicStyleConfig;
  camera_moves: CameraMove[];
  captions: CaptionSegment[];
  overlays: OverlayMove[];
  sfx_cues: SfxCue[];
  preview_frames?: PreviewFramePick[];
}

export const DEFAULT_PALETTE: StylePalette = {
  name: 'Obsidian Gold',
  accent: '#F59E0B',
  accent_secondary: '#B45309',
  bg_primary: '#07080C',
  bg_secondary: '#17130C',
  ink_on_accent: '#09090B',
  paper_bg: '#F7F3EA',
  paper_accent: '#D97706',
  poster_bg_1: '#1E1B4B',
  poster_bg_2: '#09090B',
};

export const DEFAULT_STYLE_CONFIG: DynamicStyleConfig = {
  engine_id: 'Style_CinematicDark',
  name: 'Cinematic Dark Luxury',
  summary: 'Moody film grade, luminous captions, obsidian headline slams',
  accent_color: '#F59E0B',
  accent_secondary: '#B45309',
  text_color: '#FFFFFF',
  stroke_color: '#05070B',
  palette: DEFAULT_PALETTE,
};

export function resolveStyleConfig(timeline: Pick<TimelineSpec, 'theme' | 'style_config' | 'style_engine' | 'style_palette'>): DynamicStyleConfig {
  if (timeline.style_config) {
    return {
      ...DEFAULT_STYLE_CONFIG,
      ...timeline.style_config,
      palette: timeline.style_palette || timeline.style_config.palette || DEFAULT_PALETTE,
    };
  }
  return {
    ...DEFAULT_STYLE_CONFIG,
    engine_id: timeline.style_engine || 'Style_CinematicDark',
    accent_color: timeline.theme?.accent_color || DEFAULT_STYLE_CONFIG.accent_color,
    accent_secondary: timeline.theme?.accent_secondary || DEFAULT_STYLE_CONFIG.accent_secondary,
    text_color: timeline.theme?.text_color || DEFAULT_STYLE_CONFIG.text_color,
    stroke_color: timeline.theme?.stroke_color || DEFAULT_STYLE_CONFIG.stroke_color,
    palette: timeline.style_palette || DEFAULT_PALETTE,
  };
}

export function getSafeBurmeseLineHeight(font: FontSpec): number {
  return Math.max(1.46, Math.min(1.58, Number((font.recommended_line_height || 1.5).toFixed(2))));
}

export function clampSafeY(positionYPct: number, elementHeightEstimate: number = 180): number {
  const rawY = CANVAS_HEIGHT * (positionYPct / 100);
  const minY = SAFE_MARGIN_TOP + 8;
  const maxY = SAFE_BOX_BOTTOM_Y - elementHeightEstimate;
  return Math.round(Math.max(minY, Math.min(maxY, rawY - elementHeightEstimate / 2)));
}
