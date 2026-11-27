// Reusable Studio Core Design Tokens (Project-Agnostic)
export const STUDIO_VIDEO_WIDTH = 1920;
export const STUDIO_VIDEO_HEIGHT = 1080;
export const STUDIO_VIDEO_FPS = 30;
export const STUDIO_SAFE_MARGIN = 100;

export const STUDIO_COLORS = {
  bg: "#0B0D12",
  bgSecondary: "#121620",
  text: "#F2F2F2",
  textMuted: "#8E95A5",
  accentPrimary: "#4F8BFF",
  accentSecondary: "#9B6BFF",
  accentWarm: "#D97757",
  highlightGold: "#FFD166",
  highlightGoldGlow: "rgba(255, 209, 102, 0.4)",
  cardBg: "rgba(18, 22, 33, 0.82)",
  cardBorder: "rgba(255, 255, 255, 0.1)",
} as const;

export const STUDIO_FONTS = {
  headline: "'Space Grotesk', -apple-system, BlinkMacSystemFont, sans-serif",
  body: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
  mono: "'JetBrains Mono', 'SF Mono', Consolas, monospace",
} as const;

export const STUDIO_ACCENT_THEMES = {
  default: {
    leftAccent: "#4F8BFF",
    leftSecondary: "#9B6BFF",
    rightAccent: "#D97757",
    rightSecondary: "#F09A7D",
    winnerAccent: "#FFD166",
    wipeEdge: "#38BDF8",
    gridLine: "rgba(255, 255, 255, 0.038)",
  },
  "cyber-cyan": {
    leftAccent: "#38BDF8",
    leftSecondary: "#818CF8",
    rightAccent: "#FB7185",
    rightSecondary: "#FDA4AF",
    winnerAccent: "#22D3EE",
    wipeEdge: "#38BDF8",
    gridLine: "rgba(56, 189, 248, 0.055)",
  },
  "gold-noir": {
    leftAccent: "#60A5FA",
    leftSecondary: "#C084FC",
    rightAccent: "#F59E0B",
    rightSecondary: "#FCD34D",
    winnerAccent: "#FBBF24",
    wipeEdge: "#FBBF24",
    gridLine: "rgba(251, 191, 36, 0.045)",
  },
} as const;

export type StudioAccentThemeKey = keyof typeof STUDIO_ACCENT_THEMES;
