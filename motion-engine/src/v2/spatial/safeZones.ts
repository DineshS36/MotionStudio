import type {
  NormalizedRect,
  V2AspectRatio,
  V2PlatformTarget,
} from "../schema/sceneManifest.schema";

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExclusionZone {
  id: string;
  normalized: NormalizedRect;
  rect: PixelRect;
}

export const DEFAULT_9X16_OUTER_MARGIN_NORM = 0.055;

const PLATFORM_EXCLUSION_NORMS: Record<
  V2PlatformTarget,
  Array<{ id: string; rect: NormalizedRect }>
> = {
  "ig-reels": [
    { id: "ig-top-header", rect: { x: 0, y: 0, width: 1, height: 0.12 } },
    { id: "ig-bottom-overlay", rect: { x: 0, y: 0.78, width: 1, height: 0.22 } },
    { id: "ig-right-rail", rect: { x: 0.88, y: 0.52, width: 0.12, height: 0.32 } },
  ],
  "yt-shorts": [
    { id: "yts-top-header", rect: { x: 0, y: 0, width: 1, height: 0.1 } },
    { id: "yts-bottom-overlay", rect: { x: 0, y: 0.76, width: 1, height: 0.24 } },
    { id: "yts-right-rail", rect: { x: 0.87, y: 0.5, width: 0.13, height: 0.32 } },
  ],
  "yt-long": [
    { id: "yt-bottom-scrub", rect: { x: 0, y: 0.9, width: 1, height: 0.1 } },
    { id: "yt-top-right-card", rect: { x: 0.88, y: 0, width: 0.12, height: 0.12 } },
  ],
};

export function normalizedToPixelRect(
  norm: NormalizedRect,
  width: number,
  height: number
): PixelRect {
  return {
    x: Math.round(norm.x * width),
    y: Math.round(norm.y * height),
    width: Math.round(norm.width * width),
    height: Math.round(norm.height * height),
  };
}

export function getPlatformExclusionZones(
  platformTarget: V2PlatformTarget,
  width: number,
  height: number
): ExclusionZone[] {
  const entries = PLATFORM_EXCLUSION_NORMS[platformTarget];
  return entries.map((entry) => ({
    id: entry.id,
    normalized: entry.rect,
    rect: normalizedToPixelRect(entry.rect, width, height),
  }));
}

/**
 * Compute symmetric 9:16 horizontal bounds centered at 50%.
 * Vertical bands overlapping the social right-rail mirror its inset onto both sides.
 */
export function getSymmetric9x16HorizontalBounds(
  y: number,
  slotHeight: number,
  exclusions: readonly ExclusionZone[],
  width: number,
  outerMarginNorm: number = DEFAULT_9X16_OUTER_MARGIN_NORM
): { x: number; width: number } {
  let insetPx = Math.round(width * outerMarginNorm);
  const slotBottom = y + slotHeight;

  for (const zone of exclusions) {
    if (zone.id.indexOf("right-rail") === -1) continue;
    const railTop = zone.rect.y;
    const railBottom = zone.rect.y + zone.rect.height;
    if (y < railBottom && slotBottom > railTop) {
      const mirroredInset = Math.max(0, width - zone.rect.x);
      if (mirroredInset > insetPx) {
        insetPx = mirroredInset;
      }
    }
  }

  return {
    x: insetPx,
    width: Math.max(120, width - insetPx * 2),
  };
}

export function getCaptionSafeRect(
  aspectRatio: V2AspectRatio,
  platformTarget: V2PlatformTarget,
  width: number,
  height: number
): PixelRect {
  if (aspectRatio === "9:16") {
    const bottomCap = platformTarget === "yt-shorts" ? 0.75 : 0.765;
    const h = Math.round(height * 0.085);
    const y = Math.round(height * bottomCap) - h;
    const exclusions = getPlatformExclusionZones(platformTarget, width, height);
    const horiz = getSymmetric9x16HorizontalBounds(y, h, exclusions, width);
    return {
      x: horiz.x,
      y,
      width: horiz.width,
      height: h,
    };
  }

  return {
    x: Math.round(width * 0.16),
    y: Math.round(height * 0.76),
    width: Math.round(width * 0.68),
    height: Math.round(height * 0.11),
  };
}
