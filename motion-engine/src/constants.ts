// Video configuration constants for Remotion
export const VIDEO_WIDTH = 1920;
export const VIDEO_HEIGHT = 1080;
export const VIDEO_FPS = 30;
export const SAFE_MARGIN = 100;

// Color Palette
export const COLOR_BG = "#0B0D12";
export const COLOR_BG_SECONDARY = "#121620";
export const COLOR_GEMINI_BLUE = "#4F8BFF";
export const COLOR_GEMINI_VIOLET = "#9B6BFF";
export const COLOR_CLAUDE = "#D97757";
export const COLOR_CLAUDE_LIGHT = "#F09A7D";
export const COLOR_TEXT = "#F2F2F2";
export const COLOR_TEXT_MUTED = "#8E95A5";
export const COLOR_WINNER_GOLD = "#FFD166";
export const COLOR_WINNER_GOLD_GLOW = "rgba(255, 209, 102, 0.4)";
export const COLOR_CARD_BG = "rgba(18, 22, 33, 0.82)";
export const COLOR_CARD_BORDER = "rgba(255, 255, 255, 0.1)";

// Additive Studio Accent Themes (Schema Parameterizable)
export const ACCENT_THEMES = {
  default: {
    geminiPrimary: COLOR_GEMINI_BLUE,
    geminiSecondary: COLOR_GEMINI_VIOLET,
    claudePrimary: COLOR_CLAUDE,
    claudeSecondary: COLOR_CLAUDE_LIGHT,
    winnerAccent: COLOR_WINNER_GOLD,
    wipeEdge: "#38BDF8",
    gridLine: "rgba(255, 255, 255, 0.038)",
  },
  "cyber-cyan": {
    geminiPrimary: "#38BDF8",
    geminiSecondary: "#818CF8",
    claudePrimary: "#FB7185",
    claudeSecondary: "#FDA4AF",
    winnerAccent: "#22D3EE",
    wipeEdge: "#38BDF8",
    gridLine: "rgba(56, 189, 248, 0.055)",
  },
  "gold-noir": {
    geminiPrimary: "#60A5FA",
    geminiSecondary: "#C084FC",
    claudePrimary: "#F59E0B",
    claudeSecondary: "#FCD34D",
    winnerAccent: "#FBBF24",
    wipeEdge: "#FBBF24",
    gridLine: "rgba(251, 191, 36, 0.045)",
  },
} as const;

export type AccentThemeKey = keyof typeof ACCENT_THEMES;

// Fonts
export const FONT_HEADLINE =
  "'Space Grotesk', -apple-system, BlinkMacSystemFont, sans-serif";
export const FONT_BODY =
  "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
export const FONT_MONO =
  "'JetBrains Mono', 'SF Mono', Consolas, monospace";

// Scene Durations in Frames (at 30 fps)
// Total scenes = 8 (~60s video)
export const SCENE_DURATIONS = {
  scene1: 150, // Hook: 0-5s (5s)
  scene2: 210, // Meet The Models: 5-12s (7s)
  scene3: 300, // Intelligence: 12-22s (10s)
  scene4: 360, // Real-World Tasks: 22-34s (12s)
  scene5: 300, // Cost: 34-44s (10s)
  scene6: 240, // Cybersecurity: 44-52s (8s)
  scene7: 180, // The Catch: 52-58s (6s)
  scene8: 210, // Verdict: 58-65s (7s)
} as const;

export const TRANSITION_DURATION = 15; // Backwards-compatible default

// Choreographed per-beat transition durations (sum = 114 frames)
export const SCENE_TRANSITION_DURATIONS = {
  t1to2: 14, // Whip pan into Meet The Models
  t2to3: 16, // Kinetic mask wipe into Intelligence
  t3to4: 14, // Whip pan into Real-World Tasks
  t4to5: 18, // Depth zoom into Cost
  t5to6: 16, // Kinetic mask wipe into Cyber Fortress
  t6to7: 20, // Dramatic depth zoom into The Catch twist
  t7to8: 16, // Whip pan into Final Verdict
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
