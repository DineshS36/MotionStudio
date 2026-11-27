import {
  STUDIO_ACCENT_THEMES,
  STUDIO_COLORS,
  STUDIO_FONTS,
  STUDIO_SAFE_MARGIN,
  STUDIO_VIDEO_FPS,
  STUDIO_VIDEO_HEIGHT,
  STUDIO_VIDEO_WIDTH,
} from "../../studio";

// Video configuration constants (backwards-compatible project exports)
export const VIDEO_WIDTH = STUDIO_VIDEO_WIDTH;
export const VIDEO_HEIGHT = STUDIO_VIDEO_HEIGHT;
export const VIDEO_FPS = STUDIO_VIDEO_FPS;
export const SAFE_MARGIN = STUDIO_SAFE_MARGIN;

// Color Palette
export const COLOR_BG = STUDIO_COLORS.bg;
export const COLOR_BG_SECONDARY = STUDIO_COLORS.bgSecondary;
export const COLOR_GEMINI_BLUE = "#4F8BFF";
export const COLOR_GEMINI_VIOLET = "#9B6BFF";
export const COLOR_CLAUDE = "#D97757";
export const COLOR_CLAUDE_LIGHT = "#F09A7D";
export const COLOR_TEXT = STUDIO_COLORS.text;
export const COLOR_TEXT_MUTED = STUDIO_COLORS.textMuted;
export const COLOR_WINNER_GOLD = STUDIO_COLORS.highlightGold;
export const COLOR_WINNER_GOLD_GLOW = STUDIO_COLORS.highlightGoldGlow;
export const COLOR_CARD_BG = STUDIO_COLORS.cardBg;
export const COLOR_CARD_BORDER = STUDIO_COLORS.cardBorder;

export const ACCENT_THEMES = STUDIO_ACCENT_THEMES;
export type AccentThemeKey = keyof typeof ACCENT_THEMES;

// Fonts
export const FONT_HEADLINE = STUDIO_FONTS.headline;
export const FONT_BODY = STUDIO_FONTS.body;
export const FONT_MONO = STUDIO_FONTS.mono;

// Scene Durations in Frames (at 30 fps)
export const SCENE_DURATIONS = {
  scene1: 150, // Hook: 0-5s
  scene2: 210, // Meet The Models: 5-12s
  scene3: 300, // Intelligence: 12-22s
  scene4: 360, // Real-World Tasks: 22-34s
  scene5: 300, // Cost: 34-44s
  scene6: 240, // Cybersecurity: 44-52s
  scene7: 180, // The Catch: 52-58s
  scene8: 210, // Verdict: 58-65s
} as const;

export const TRANSITION_DURATION = 15; // Backwards-compatible default

// Choreographed per-beat transition durations (sum = 114 frames)
export const SCENE_TRANSITION_DURATIONS = {
  t1to2: 14,
  t2to3: 16,
  t3to4: 14,
  t4to5: 18,
  t5to6: 16,
  t6to7: 20,
  t7to8: 16,
} as const;

const TOTAL_SCENE_FRAMES = Object.values(SCENE_DURATIONS).reduce(
  (acc, curr) => acc + curr,
  0
);
const TOTAL_TRANSITION_OVERLAP = Object.values(
  SCENE_TRANSITION_DURATIONS
).reduce((acc, curr) => acc + curr, 0);

// Total calculated frames with TransitionSeries overlaps:
// 1950 - 114 = 1836 frames (61.2s)
export const TOTAL_FRAMES = TOTAL_SCENE_FRAMES - TOTAL_TRANSITION_OVERLAP;
