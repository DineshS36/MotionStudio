import { STUDIO_FONTS } from "../../studio/tokens";

export type V2ThemePreset =
  | "cyber-obsidian"
  | "slate-contrast"
  | "obsidian-cobalt";

export interface V2ThemePalette {
  preset: V2ThemePreset;
  bg: string;
  studioMid?: string;
  surface: string;
  surfaceGlass: string;
  surfaceElevated: string;
  border: string;
  borderSubtle: string;
  primary: string;
  secondary?: string;
  ice?: string;
  emerald: string;
  violet: string;
  text: string;
  textMuted: string;
  danger: string;
  gridLine: string;
  isLight: boolean;
  enforceNoOrange?: boolean;
}

export interface ResolveThemeOptions {
  enforceNoOrange?: boolean;
}

export const V2_FONTS = STUDIO_FONTS;

export const V2_THEME_PRESETS: Record<V2ThemePreset, V2ThemePalette> = {
  "cyber-obsidian": {
    preset: "cyber-obsidian",
    bg: "#07090E",
    surface: "#0F141F",
    surfaceGlass: "rgba(15, 20, 31, 0.88)",
    surfaceElevated: "rgba(20, 28, 44, 0.94)",
    border: "rgba(0, 240, 255, 0.24)",
    borderSubtle: "rgba(248, 250, 252, 0.12)",
    primary: "#00F0FF",
    emerald: "#00FF9D",
    violet: "#9D4EDD",
    text: "#F8FAFC",
    textMuted: "#94A3B8",
    danger: "#FB7185",
    gridLine: "rgba(0, 240, 255, 0.065)",
    isLight: false,
  },
  "slate-contrast": {
    preset: "slate-contrast",
    bg: "#F1F5F9",
    surface: "#FFFFFF",
    surfaceGlass: "rgba(255, 255, 255, 0.94)",
    surfaceElevated: "rgba(248, 250, 252, 0.98)",
    border: "rgba(9, 13, 22, 0.16)",
    borderSubtle: "rgba(9, 13, 22, 0.10)",
    primary: "#0284C7",
    emerald: "#059669",
    violet: "#7C3AED",
    text: "#090D16",
    textMuted: "#475569",
    danger: "#E11D48",
    gridLine: "rgba(9, 13, 22, 0.06)",
    isLight: true,
  },
  "obsidian-cobalt": {
    preset: "obsidian-cobalt",
    bg: "#0E1117",
    studioMid: "#182030",
    surface: "#131A26",
    surfaceGlass: "rgba(19, 26, 38, 0.92)",
    surfaceElevated: "rgba(24, 32, 48, 0.96)",
    border: "rgba(59, 130, 246, 0.45)",
    borderSubtle: "rgba(148, 163, 184, 0.18)",
    primary: "#3B82F6",
    secondary: "#38BDF8",
    ice: "#E0F2FE",
    emerald: "#38BDF8",
    violet: "#E0F2FE",
    text: "#F1F5F9",
    textMuted: "#94A3B8",
    danger: "#FB7185",
    gridLine: "rgba(148, 163, 184, 0.055)",
    isLight: false,
  },
};

export const BANNED_ORANGE_HEXES: readonly string[] = [
  "#FF6B00",
  "#F97316",
  "#EA580C",
  "#D97757",
  "#FB923C",
  "#F59E0B",
  "#C2410C",
  "#FF7A00",
  "#FF5500",
  "#E65100",
  "#FF8C00",
  "#FF7F50",
];

function parseHexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean) || /^[0-9a-fA-F]{8}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return [r, g, b];
  }
  return null;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  const l = (max + min) / 2;

  if (d === 0) {
    return [0, 0, l];
  }
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  } else if (max === gn) {
    h = ((bn - rn) / d + 2) * 60;
  } else {
    h = ((rn - gn) / d + 4) * 60;
  }
  return [h, s, l];
}

/**
 * Detect banned orange/terracotta hex or rgb colors per MotionStudio v2 brand specification.
 */
export function isBannedOrangeColor(color?: string | null): boolean {
  if (!color) {
    return false;
  }
  const normalized = color.trim().toUpperCase();
  if (BANNED_ORANGE_HEXES.indexOf(normalized) !== -1) {
    return true;
  }
  const rgb = parseHexToRgb(normalized);
  if (rgb) {
    const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
    if (h >= 12 && h <= 42 && s >= 0.42 && l >= 0.25 && l <= 0.72) {
      return true;
    }
  }
  const rgbMatch = normalized.match(/^RGBA?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const [h, s, l] = rgbToHsl(
      Number(rgbMatch[1]),
      Number(rgbMatch[2]),
      Number(rgbMatch[3])
    );
    if (h >= 12 && h <= 42 && s >= 0.42 && l >= 0.25 && l <= 0.72) {
      return true;
    }
  }
  return false;
}

export function resolveV2Theme(
  preset: V2ThemePreset = "cyber-obsidian",
  accentOverride?: string,
  options: ResolveThemeOptions = {}
): V2ThemePalette {
  const base = V2_THEME_PRESETS[preset];
  const enforceNoOrange = options.enforceNoOrange ?? true;
  if (!accentOverride || (enforceNoOrange && isBannedOrangeColor(accentOverride))) {
    return {
      ...base,
      enforceNoOrange,
    };
  }
  return {
    ...base,
    primary: accentOverride,
    enforceNoOrange,
  };
}
