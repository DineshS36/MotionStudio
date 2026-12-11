import type {
  NormalizedRect,
  V2AspectRatio,
  V2Mode,
  V2PlacementIntent,
  V2PlatformTarget,
} from "../schema/sceneManifest.schema";
import {
  DEFAULT_9X16_OUTER_MARGIN_NORM,
  ExclusionZone,
  PixelRect,
  getCaptionSafeRect,
  getPlatformExclusionZones,
  getSymmetric9x16HorizontalBounds,
  normalizedToPixelRect,
} from "./safeZones";

export interface LayoutRequest {
  width: number;
  height: number;
  aspectRatio: V2AspectRatio;
  platformTarget: V2PlatformTarget;
  mode: V2Mode;
  faceBBox?: NormalizedRect | null;
  captionsEnabled: boolean;
  hasTopHudCard?: boolean;
}

export interface SpatialCollision {
  rectId: string;
  blockerId: string;
  overlapArea: number;
  intersection: PixelRect;
}

export interface SolvedLayoutMap {
  width: number;
  height: number;
  aspectRatio: V2AspectRatio;
  exclusions: ExclusionZone[];
  captionRect: PixelRect;
  faceRect: PixelRect | null;
  slots: Record<V2PlacementIntent, PixelRect>;
}

export function rectsIntersect(a: PixelRect, b: PixelRect): PixelRect | null {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  if (x2 <= x1 || y2 <= y1) {
    return null;
  }
  return {
    x: x1,
    y: y1,
    width: x2 - x1,
    height: y2 - y1,
  };
}

function overlapArea(a: PixelRect, b: PixelRect): number {
  const inter = rectsIntersect(a, b);
  return inter ? inter.width * inter.height : 0;
}

export function checkRectCollisions(
  placedRects: Array<{ id: string; rect: PixelRect }>,
  blockers: Array<{ id: string; rect: PixelRect }>
): SpatialCollision[] {
  const collisions: SpatialCollision[] = [];
  for (const placed of placedRects) {
    for (const blocker of blockers) {
      const inter = rectsIntersect(placed.rect, blocker.rect);
      if (inter && inter.width > 1 && inter.height > 1) {
        collisions.push({
          rectId: placed.id,
          blockerId: blocker.id,
          overlapArea: inter.width * inter.height,
          intersection: inter,
        });
      }
    }
  }
  return collisions;
}

/**
 * Clamp a rectangle inward so it remains clear of platform exclusion masks and caption zones.
 */
function clampClearOfBlockers(
  rect: PixelRect,
  blockers: PixelRect[],
  width: number,
  height: number
): PixelRect {
  const x = rect.x;
  let { y, width: w, height: h } = rect;
  for (const b of blockers) {
    const inter = rectsIntersect({ x, y, width: w, height: h }, b);
    if (!inter) continue;

    // Right rail blocker (high x, tall height): trim width cleanly
    if (b.x > width * 0.65 && b.height > height * 0.25) {
      w = Math.max(120, Math.min(w, b.x - 12 - x));
      continue;
    }
    // Top bar blocker
    if (b.y <= height * 0.05 && b.height < height * 0.25 && b.width > width * 0.5) {
      const nextY = Math.max(y, b.y + b.height + 10);
      h = Math.max(100, h - (nextY - y));
      y = nextY;
      continue;
    }
    // Top-right card blocker
    if (b.x > width * 0.75 && b.y <= height * 0.05) {
      if (y < b.y + b.height + 10) {
        w = Math.max(120, Math.min(w, b.x - 16 - x));
      }
      continue;
    }
    // Bottom overlay or moved mid-frame caption blocker
    if (b.width > width * 0.45) {
      if (b.y >= height * 0.55 && y < b.y) {
        h = Math.max(100, Math.min(h, b.y - 14 - y));
      } else {
        const curBottom = y + h;
        const aboveH = b.y - 14 - y;
        const belowY = b.y + b.height + 14;
        const belowH = curBottom - belowY;
        if (aboveH >= 120 && aboveH >= belowH) {
          h = aboveH;
        } else if (belowH >= 120) {
          y = belowY;
          h = belowH;
        } else if (y < b.y) {
          h = Math.max(100, b.y - 14 - y);
        } else {
          y = belowY;
          h = Math.max(100, curBottom - belowY);
        }
      }
    }
  }
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(w),
    height: Math.round(h),
  };
}

function getTopSafeFloorPx(
  aspectRatio: V2AspectRatio,
  exclusions: readonly ExclusionZone[],
  height: number
): number {
  let topOverlayBottom = 0;
  for (const z of exclusions) {
    if (z.normalized.y <= 0.05 && z.normalized.width > 0.5) {
      topOverlayBottom = Math.max(topOverlayBottom, z.rect.y + z.rect.height);
    }
  }
  const baseline = Math.round(height * (aspectRatio === "9:16" ? 0.13 : 0.065));
  return Math.max(baseline, topOverlayBottom > 0 ? topOverlayBottom + 12 : 0);
}

function getBottomOverlayTopPx(
  exclusions: readonly ExclusionZone[],
  height: number,
  width: number
): number {
  let bottomTop = height;
  for (const z of exclusions) {
    if (z.normalized.y >= 0.55 && z.rect.width > width * 0.5) {
      bottomTop = Math.min(bottomTop, z.rect.y);
    }
  }
  return bottomTop;
}

function resolveFaceAwareCaptionRect(params: {
  aspectRatio: V2AspectRatio;
  platformTarget: V2PlatformTarget;
  width: number;
  height: number;
  exclusions: readonly ExclusionZone[];
  faceNorm: NormalizedRect | null;
  hasTopHudCard?: boolean;
}): PixelRect {
  const {
    aspectRatio,
    platformTarget,
    width,
    height,
    exclusions,
    faceNorm,
    hasTopHudCard,
  } = params;
  const baseRect = getCaptionSafeRect(aspectRatio, platformTarget, width, height);
  if (!faceNorm) {
    return baseRect;
  }

  const mouthTopPx = Math.round((faceNorm.y + faceNorm.height * 0.45) * height);
  const mouthBottomPx = Math.round(
    (faceNorm.y + faceNorm.height * 1.02) * height
  );
  const mouthRect: PixelRect = {
    x: Math.round(faceNorm.x * width),
    y: mouthTopPx,
    width: Math.max(1, Math.round(faceNorm.width * width)),
    height: Math.max(1, mouthBottomPx - mouthTopPx),
  };

  if (!rectsIntersect(baseRect, mouthRect)) {
    return baseRect;
  }

  const bottomOverlayTop = getBottomOverlayTopPx(exclusions, height, width);
  const safeTopPx = getTopSafeFloorPx(aspectRatio, exclusions, height);

  // Option 1: Clean placement below chin above platform bottom exclusion
  const belowChinY = Math.round((faceNorm.y + faceNorm.height + 0.025) * height);
  let targetY = baseRect.y;
  if (belowChinY + baseRect.height <= bottomOverlayTop - 8) {
    targetY = belowChinY;
  } else {
    // Option 2: Move above forehead + hair crown while clearing top exclusion and active top HUD card
    const hairCrownMarginNorm = faceNorm.height * 0.28;
    const rawAboveY =
      Math.round((faceNorm.y - hairCrownMarginNorm - 0.025) * height) -
      baseRect.height;
    const hudReservePx = hasTopHudCard
      ? Math.round(height * (aspectRatio === "9:16" ? 0.115 : 0.18))
      : 0;
    const minY = safeTopPx + hudReservePx;
    const maxY = bottomOverlayTop - baseRect.height - 8;
    targetY = Math.max(minY, Math.min(rawAboveY, maxY));
  }

  if (aspectRatio === "9:16") {
    const horiz = getSymmetric9x16HorizontalBounds(
      targetY,
      baseRect.height,
      exclusions,
      width
    );
    return {
      x: horiz.x,
      y: targetY,
      width: horiz.width,
      height: baseRect.height,
    };
  }

  return {
    x: baseRect.x,
    y: targetY,
    width: baseRect.width,
    height: baseRect.height,
  };
}

/**
 * Anchor MID_PLANE behind-head typography so its bottom edge overlaps only the top ~22% crown of faceBBox.
 */
export function resolveCrownOverlapRect(params: {
  faceRect: PixelRect;
  exclusions: readonly ExclusionZone[];
  width: number;
  height: number;
  aspectRatio: V2AspectRatio;
  minTopY?: number;
}): PixelRect {
  const { faceRect, exclusions, width, height, aspectRatio, minTopY } = params;
  const safeTopPx = getTopSafeFloorPx(aspectRatio, exclusions, height);
  const targetBottomY = Math.round(faceRect.y + faceRect.height * 0.19);
  const minBoxH = aspectRatio === "9:16" ? 180 : 140;
  const desiredTop =
    minTopY !== undefined ? Math.max(safeTopPx, minTopY) : safeTopPx;
  const clampedTop = Math.min(
    desiredTop,
    Math.max(safeTopPx, targetBottomY - minBoxH)
  );
  const boxH = Math.max(minBoxH, targetBottomY - clampedTop);
  const finalY = Math.max(safeTopPx, targetBottomY - boxH);

  if (aspectRatio === "9:16") {
    const horiz = getSymmetric9x16HorizontalBounds(
      finalY,
      boxH,
      exclusions,
      width
    );
    return {
      x: horiz.x,
      y: finalY,
      width: horiz.width,
      height: boxH,
    };
  }

  return {
    x: Math.round(width * 0.1),
    y: finalY,
    width: Math.round(width * 0.8),
    height: boxH,
  };
}

/**
 * Deterministic spatial solver mapping placement intents to pixel rects across 9:16 and 16:9.
 */
export function resolveLayout(req: LayoutRequest): SolvedLayoutMap {
  const {
    width,
    height,
    aspectRatio,
    platformTarget,
    mode,
    captionsEnabled,
    hasTopHudCard,
  } = req;
  const exclusions = getPlatformExclusionZones(platformTarget, width, height);

  const effectiveFaceNorm: NormalizedRect | null = req.faceBBox
    ? req.faceBBox
    : mode === "talking-head"
      ? aspectRatio === "9:16"
        ? { x: 0.28, y: 0.26, width: 0.44, height: 0.34 }
        : { x: 0.63, y: 0.16, width: 0.28, height: 0.5 }
      : null;

  const captionRect = resolveFaceAwareCaptionRect({
    aspectRatio,
    platformTarget,
    width,
    height,
    exclusions,
    faceNorm: effectiveFaceNorm,
    hasTopHudCard,
  });

  const faceRect = effectiveFaceNorm
    ? normalizedToPixelRect(effectiveFaceNorm, width, height)
    : null;

  const hardBlockers: PixelRect[] = exclusions.map((z) => z.rect);
  if (captionsEnabled) {
    hardBlockers.push(captionRect);
  }

  let rawSlots: Record<V2PlacementIntent, PixelRect>;

  if (aspectRatio === "9:16") {
    const safeTop = Math.round(height * 0.13);
    const captionAtBottom = !captionsEnabled || captionRect.y >= height * 0.55;
    const bottomCapTop = getBottomOverlayTopPx(exclusions, height, width);
    const captionTop = captionAtBottom
      ? captionsEnabled
        ? captionRect.y - 16
        : Math.round(height * 0.75)
      : bottomCapTop - 16;
    const safeLeft = Math.round(width * DEFAULT_9X16_OUTER_MARGIN_NORM);
    const makeSymmetricSlot = (y: number, slotHeight: number): PixelRect => {
      const horiz = getSymmetric9x16HorizontalBounds(
        y,
        slotHeight,
        exclusions,
        width
      );
      return {
        x: horiz.x,
        y,
        width: horiz.width,
        height: slotHeight,
      };
    };

    const bottomStageY = Math.round(height * 0.43);
    const rightSplitY = Math.round(height * 0.46);
    const floatW = Math.round(width * 0.36);
    const floatH = Math.round(height * 0.105);

    rawSlots = {
      "full-bleed": { x: 0, y: 0, width, height },
      "top-stage": makeSymmetricSlot(safeTop, Math.round(height * 0.265)),
      "bottom-stage": makeSymmetricSlot(
        bottomStageY,
        Math.max(220, captionTop - bottomStageY)
      ),
      // Responsive topology flip: 9:16 left-split -> top stage, right-split -> bottom subject stage
      "left-split": makeSymmetricSlot(
        safeTop,
        Math.max(260, captionTop - safeTop)
      ),
      "right-split": makeSymmetricSlot(
        rightSplitY,
        Math.max(200, captionTop - rightSplitY)
      ),
      "center-stage": makeSymmetricSlot(
        safeTop + 12,
        Math.max(360, captionTop - safeTop - 24)
      ),
      "floating-tl": {
        x: safeLeft,
        y: safeTop,
        width: floatW,
        height: floatH,
      },
      "floating-tr": {
        x: width - safeLeft - floatW,
        y: safeTop,
        width: floatW,
        height: floatH,
      },
      "auto-avoid-face": makeSymmetricSlot(
        safeTop,
        Math.round(height * 0.24)
      ),
    };
  } else {
    const safeTop = Math.round(height * 0.065);
    const captionTop = captionsEnabled
      ? captionRect.y - 18
      : Math.round(height * 0.875);
    const safeLeft = Math.round(width * 0.04);
    const safeW = Math.round(width * 0.92);
    const cardSafeTop = Math.round(height * 0.14);

    rawSlots = {
      "full-bleed": { x: 0, y: 0, width, height },
      "top-stage": {
        x: Math.round(width * 0.13),
        y: safeTop,
        width: Math.round(width * 0.74),
        height: Math.round(height * 0.24),
      },
      "bottom-stage": {
        x: safeLeft,
        y: Math.round(height * 0.42),
        width: safeW,
        height: Math.max(200, captionTop - Math.round(height * 0.42)),
      },
      // Responsive topology flip: 16:9 left-split = 60% primary visual, right-split = 34% subject/metric
      "left-split": {
        x: safeLeft,
        y: cardSafeTop,
        width: Math.round(width * 0.56),
        height: Math.max(320, captionTop - cardSafeTop),
      },
      "right-split": {
        x: Math.round(width * 0.625),
        y: cardSafeTop,
        width: Math.round(width * 0.335),
        height: Math.max(320, captionTop - cardSafeTop),
      },
      "center-stage": {
        x: Math.round(width * 0.07),
        y: cardSafeTop,
        width: Math.round(width * 0.78),
        height: Math.max(340, captionTop - cardSafeTop),
      },
      "floating-tl": {
        x: safeLeft,
        y: safeTop,
        width: Math.round(width * 0.24),
        height: Math.round(height * 0.17),
      },
      "floating-tr": {
        x: Math.round(width * 0.63),
        y: cardSafeTop,
        width: Math.round(width * 0.24),
        height: Math.round(height * 0.17),
      },
      "auto-avoid-face": {
        x: safeLeft,
        y: cardSafeTop,
        width: Math.round(width * 0.56),
        height: Math.max(320, captionTop - cardSafeTop),
      },
    };
  }

  const clampedSlots: Record<V2PlacementIntent, PixelRect> = {
    "full-bleed": rawSlots["full-bleed"],
    "top-stage": clampClearOfBlockers(
      rawSlots["top-stage"],
      hardBlockers,
      width,
      height
    ),
    "bottom-stage": clampClearOfBlockers(
      rawSlots["bottom-stage"],
      hardBlockers,
      width,
      height
    ),
    "left-split": clampClearOfBlockers(
      rawSlots["left-split"],
      hardBlockers,
      width,
      height
    ),
    "right-split": clampClearOfBlockers(
      rawSlots["right-split"],
      hardBlockers,
      width,
      height
    ),
    "center-stage": clampClearOfBlockers(
      rawSlots["center-stage"],
      hardBlockers,
      width,
      height
    ),
    "floating-tl": clampClearOfBlockers(
      rawSlots["floating-tl"],
      hardBlockers,
      width,
      height
    ),
    "floating-tr": clampClearOfBlockers(
      rawSlots["floating-tr"],
      hardBlockers,
      width,
      height
    ),
    "auto-avoid-face": rawSlots["auto-avoid-face"],
  };

  // Pick optimal face-avoiding slot deterministically
  const candidateRects: PixelRect[] =
    aspectRatio === "9:16"
      ? [
          clampedSlots["top-stage"],
          clampedSlots["bottom-stage"],
          clampedSlots["floating-tl"],
          clampedSlots["floating-tr"],
        ]
      : [
          clampedSlots["left-split"],
          clampedSlots["top-stage"],
          clampedSlots["floating-tl"],
          clampedSlots["bottom-stage"],
        ];

  if (faceRect) {
    const safeTop = Math.round(height * (aspectRatio === "9:16" ? 0.13 : 0.065));
    const upperBound =
      captionsEnabled && captionRect.y < faceRect.y
        ? Math.min(faceRect.y, captionRect.y)
        : faceRect.y;
    const candidateH = upperBound - 16 - safeTop;
    if (candidateH >= 120) {
      const faceCandidate: PixelRect =
        aspectRatio === "9:16"
          ? (() => {
              const horiz = getSymmetric9x16HorizontalBounds(
                safeTop,
                candidateH,
                exclusions,
                width
              );
              return {
                x: horiz.x,
                y: safeTop,
                width: horiz.width,
                height: candidateH,
              };
            })()
          : {
              x: Math.round(width * 0.045),
              y: safeTop,
              width: Math.round(width * 0.8),
              height: candidateH,
            };
      candidateRects.unshift(
        clampClearOfBlockers(faceCandidate, hardBlockers, width, height)
      );
    }
  }

  let bestSlot = candidateRects[0];
  if (faceRect) {
    let bestScore = Infinity;
    for (const candidate of candidateRects) {
      const facePenalty = overlapArea(candidate, faceRect);
      const capPenalty = captionsEnabled ? overlapArea(candidate, captionRect) : 0;
      const totalPenalty = facePenalty + capPenalty * 2;
      if (totalPenalty < bestScore) {
        bestScore = totalPenalty;
        bestSlot = candidate;
      }
    }
  }
  clampedSlots["auto-avoid-face"] = bestSlot;

  return {
    width,
    height,
    aspectRatio,
    exclusions,
    captionRect,
    faceRect,
    slots: clampedSlots,
  };
}
