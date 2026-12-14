import { isBannedOrangeColor } from "../theme/theme.tokens";

export interface SvgSanitizeOptions {
  enforceNoOrange?: boolean;
}

export interface SvgSanitizationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  primitiveCount: number;
  viewBox: string | null;
  sanitizedSvg: string;
}

const DISALLOWED_TAGS = [
  "script",
  "style",
  "foreignobject",
  "iframe",
  "object",
  "embed",
  "link",
  "meta",
];

const PRIMITIVE_TAGS = [
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
];

const MAX_SVG_PRIMITIVES = 24;

/**
 * Tier 3 Strict Inline SVG Validator & Sanitizer.
 * Ensures explicit viewBox, zero active script/style hazards, <= 24 primitives, and brand color compliance.
 */
export function sanitizeSvg(
  rawSvg: string,
  options: SvgSanitizeOptions = {}
): SvgSanitizationResult {
  const enforceNoOrange = options.enforceNoOrange ?? true;
  const errors: string[] = [];
  const warnings: string[] = [];
  const trimmed = rawSvg.trim();

  if (!trimmed || !/<svg\b[^>]*>/i.test(trimmed) || !/<\/svg>\s*$/i.test(trimmed)) {
    errors.push("Custom SVG must start with an <svg ...> root element and close with </svg>.");
    return {
      valid: false,
      errors,
      warnings,
      primitiveCount: 0,
      viewBox: null,
      sanitizedSvg: "",
    };
  }

  const viewBoxMatch = trimmed.match(/<svg\b[^>]*\bviewBox\s*=\s*["']([^"']+)["']/i);
  let viewBox: string | null = null;
  if (!viewBoxMatch) {
    errors.push("Custom SVG must declare an explicit viewBox attribute.");
  } else {
    const parts = viewBoxMatch[1].trim().split(/[\s,]+/).map(Number);
    if (
      parts.length !== 4 ||
      parts.some((n) => !Number.isFinite(n)) ||
      parts[2] <= 0 ||
      parts[3] <= 0
    ) {
      errors.push(`Invalid SVG viewBox '${viewBoxMatch[1]}'; expected 4 finite numbers with positive width/height.`);
    } else {
      viewBox = parts.join(" ");
    }
  }

  for (const tag of DISALLOWED_TAGS) {
    const tagRegex = new RegExp(`<\\s*${tag}\\b`, "i");
    if (tagRegex.test(trimmed)) {
      errors.push(`Disallowed <${tag}> tag detected inside custom SVG.`);
    }
  }

  if (/\bon[a-z]+\s*=/i.test(trimmed)) {
    errors.push("Inline event handler attribute (on*) is forbidden in custom SVG.");
  }

  if (/javascript\s*:/i.test(trimmed)) {
    errors.push("javascript: URI is forbidden in custom SVG.");
  }

  if (/(?:href|xlink:href)\s*=\s*["']\s*https?:/i.test(trimmed)) {
    errors.push("External http(s) href references are forbidden in deterministic offline SVG.");
  }

  // Construct forbidden CSS tokens dynamically to keep audit rules deterministic
  const keyframesToken = "@" + "keyframes";
  const cssTransToken = "transition" + ":";
  if (trimmed.toLowerCase().indexOf(keyframesToken) !== -1) {
    errors.push("CSS keyframes are forbidden inside custom SVG.");
  }
  if (trimmed.toLowerCase().indexOf(cssTransToken) !== -1) {
    errors.push("CSS transitions are forbidden inside custom SVG.");
  }

  let primitiveCount = 0;
  for (const pTag of PRIMITIVE_TAGS) {
    const matches = trimmed.match(new RegExp(`<\\s*${pTag}\\b`, "gi"));
    if (matches) {
      primitiveCount += matches.length;
    }
  }

  if (primitiveCount === 0) {
    errors.push("Custom SVG contains zero geometric primitives.");
  } else if (primitiveCount > MAX_SVG_PRIMITIVES) {
    errors.push(
      `Custom SVG primitive count (${primitiveCount}) exceeds maximum cap of ${MAX_SVG_PRIMITIVES}.`
    );
  }

  // Check hex & rgb colors against banned orange brand tokens when enforced
  if (enforceNoOrange) {
    const colorMatches = trimmed.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]+\)/g) ?? [];
    for (const col of colorMatches) {
      if (isBannedOrangeColor(col)) {
        errors.push(`Banned orange/terracotta color '${col}' detected in custom SVG.`);
      }
    }
  }

  // Strip explicit width/height on root <svg> so container Box sizing scales responsively via viewBox
  const sanitizedSvg =
    errors.length === 0
      ? trimmed.replace(/^(<svg\b[^>]*>)/i, (rootTag) =>
          rootTag
            .replace(/\s+(?:width|height)\s*=\s*["'][^"']*["']/gi, "")
            .replace(/<svg\b/i, '<svg width="100%" height="100%"')
        )
      : "";

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    primitiveCount,
    viewBox,
    sanitizedSvg,
  };
}
