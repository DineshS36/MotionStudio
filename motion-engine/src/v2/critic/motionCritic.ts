import type { StudioTelemetry } from "../../pipeline";
import { sanitizeSvg } from "../assets/svgSanitizer";
import {
  SceneBlock,
  SceneManifest,
  SceneManifestSchema,
  VisionTelemetry,
  getManifestDimensions,
} from "../schema/sceneManifest.schema";
import {
  checkRectCollisions,
  rectsIntersect,
  resolveLayout,
} from "../spatial/layoutSolver";
import { PixelRect, normalizedToPixelRect } from "../spatial/safeZones";
import { V2_THEME_PRESETS, isBannedOrangeColor } from "../theme/theme.tokens";

export type CriticSeverity = "ERROR" | "WARN";

export interface CriticFixItem {
  severity: CriticSeverity;
  ruleId:
    | "SCHEMA_INVALID"
    | "HOOK_VELOCITY"
    | "FLAT_STRETCH"
    | "SPATIAL_COLLISION"
    | "CAPTION_DENSITY"
    | "SFX_PACING_LOCK"
    | "BRAND_AND_SVG_GUARD"
    | "CUTOUT_LIGHT_BG_MISMATCH"
    | "SCENE_TIMELINE_COVERAGE";
  startSec: number;
  endSec: number;
  message: string;
  suggestedAction: string;
}

export interface CriticMetrics {
  hookFirstBeatSec: number;
  maxFlatStretchSec: number;
  bigMomentsPerSec: number;
  collisionCount: number;
  sfxCoveragePct: number;
}

export interface CriticReport {
  verdict: "PASS" | "FAIL";
  score: number;
  metrics: CriticMetrics;
  fixList: CriticFixItem[];
}

export type CriticProfile = "creator" | "story";

export interface CriticOptions {
  telemetry?: StudioTelemetry | null;
  visionTelemetry?: VisionTelemetry | null;
  knownSfxAssets?: readonly string[];
  /** Engine profile: "creator" (default strict Engine 1 rules) or "story" (relaxed color/pacing for Engine 2). */
  profile?: CriticProfile;
  /** Override SaaS orange color ban (defaults to true for creator profile, false for story profile). */
  enforceNoOrange?: boolean;
  /** Override maximum allowed first-beat delay in seconds (defaults to 1.2s in creator profile, Infinity in story profile). */
  hookMaxSec?: number;
  /** Override maximum allowed flat stretch in seconds (defaults to 2.2s in creator profile, Infinity in story profile). */
  maxFlatStretchSec?: number;
}

export const BUILTIN_SFX_ASSET_IDS: readonly string[] = [
  "ambient-pulse-bed",
  "counter-tick",
  "impact-sub",
  "riser-swoosh",
  "ui-pop",
  "whip-whoosh",
  "wipe-shimmer",
];

function roundSec(frame: number, fps: number): number {
  return Number((frame / fps).toFixed(2));
}

function isKnownSfxAsset(
  assetId: string,
  knownAssets?: readonly string[]
): boolean {
  const clean = assetId.trim().replace(/^\/+/, "").replace(/^sfx\//, "").replace(/\.wav$/i, "");
  if (BUILTIN_SFX_ASSET_IDS.indexOf(clean) !== -1) {
    return true;
  }
  if (knownAssets) {
    const normalized = assetId.trim().replace(/^\/+/, "");
    return knownAssets.indexOf(normalized) !== -1 || knownAssets.indexOf(clean) !== -1;
  }
  return false;
}

function sceneHasActiveSpeech(
  scene: SceneBlock,
  telemetry?: StudioTelemetry | null
): boolean {
  if (!telemetry) return false;
  if (
    telemetry.words.some(
      (w) => w.endFrame >= scene.startFrame && w.startFrame <= scene.endFrame
    )
  ) {
    return true;
  }
  const rms = telemetry.audioEnvelope.rmsPerFrame;
  const lo = Math.max(0, scene.startFrame);
  const hi = Math.min(rms.length - 1, scene.endFrame);
  let activeFrames = 0;
  for (let f = lo; f <= hi; f++) {
    if ((rms[f] ?? 0) > 0.08) {
      activeFrames += 1;
      if (activeFrames >= 3) return true;
    }
  }
  return false;
}

export function evaluateMotionCritic(
  rawManifest: unknown,
  options: CriticOptions = {}
): CriticReport {
  const parsed = SceneManifestSchema.safeParse(rawManifest);
  if (!parsed.success) {
    return {
      verdict: "FAIL",
      score: 0,
      metrics: {
        hookFirstBeatSec: 0,
        maxFlatStretchSec: 0,
        bigMomentsPerSec: 0,
        collisionCount: 0,
        sfxCoveragePct: 0,
      },
      fixList: parsed.error.issues.map((issue) => ({
        severity: "ERROR",
        ruleId: "SCHEMA_INVALID",
        startSec: 0,
        endSec: 0,
        message: `${issue.path.join(".") || "manifest"}: ${issue.message}`,
        suggestedAction: "Fix manifest schema field to conform to SceneManifestSchema v2.0.0.",
      })),
    };
  }

  const manifest: SceneManifest = parsed.data;
  const profile: CriticProfile = options.profile ?? "creator";
  const enforceNoOrange =
    options.enforceNoOrange ??
    manifest.theme.enforceNoOrange ??
    profile === "creator";
  const hookLimitSec =
    options.hookMaxSec ?? (profile === "creator" ? 1.2 : Infinity);
  const flatLimitSec =
    options.maxFlatStretchSec ?? (profile === "creator" ? 2.2 : Infinity);
  const fps = manifest.meta.fps;
  const totalFrames = manifest.meta.durationFrames;
  const totalSec = totalFrames / fps;
  const { width, height } = getManifestDimensions(manifest.meta.aspectRatio);
  const fixList: CriticFixItem[] = [];

  // 1. HOOK_VELOCITY: First visual FX beat must occur <= hookLimitSec (default 1.2s for creator)
  const sortedScenes = [...manifest.scenes].sort(
    (a, b) => a.startFrame - b.startFrame
  );
  const firstScene = sortedScenes[0];
  let firstVisualFrame = totalFrames;

  const firstVisibleLayers = firstScene.layers.filter(
    (l) => l.zPlane !== "BG_PLANE"
  );
  if (firstVisibleLayers.length > 0) {
    firstVisualFrame = Math.min(
      ...firstVisibleLayers.map((l) => firstScene.startFrame + l.enterFrameOffset)
    );
  } else if (sortedScenes.length > 1) {
    firstVisualFrame = sortedScenes[1].startFrame;
  }

  const hookFirstBeatSec = roundSec(firstVisualFrame, fps);
  if (Number.isFinite(hookLimitSec) && hookFirstBeatSec > hookLimitSec) {
    fixList.push({
      severity: "ERROR",
      ruleId: "HOOK_VELOCITY",
      startSec: 0,
      endSec: hookFirstBeatSec,
      message: `First visual FX entrance occurs at ${hookFirstBeatSec}s (> ${hookLimitSec.toFixed(2)}s hook velocity limit).`,
      suggestedAction: `Move first scene layer enterFrameOffset to <= ${Math.floor(hookLimitSec * fps)} frames.`,
    });
  }

  // 2. FLAT_STRETCH: Flag spans > 2.2s without kinetic beat, camera motion cut, or emphasis
  const beatFrames = new Set<number>();
  for (const sc of sortedScenes) {
    const hasNonBgLayer = sc.layers.some((l) => l.zPlane !== "BG_PLANE");
    if (sc.startFrame > 0 || hasNonBgLayer) {
      beatFrames.add(sc.startFrame);
    }
    for (const layer of sc.layers) {
      if (layer.zPlane === "BG_PLANE") {
        continue;
      }
      beatFrames.add(sc.startFrame + layer.enterFrameOffset);
      if (layer.exitFrameOffset !== undefined) {
        beatFrames.add(sc.startFrame + layer.exitFrameOffset);
      }
      if (layer.skill === "fx-ui-showcase") {
        beatFrames.add(
          sc.startFrame + layer.enterFrameOffset + layer.props.clickFrameOffset
        );
      }
    }
  }
  if (options.telemetry) {
    for (const ef of options.telemetry.audioEnvelope.emphasisFrames) {
      if (ef >= 0 && ef <= totalFrames) {
        beatFrames.add(ef);
      }
    }
  }

  const orderedBeats = Array.from(beatFrames)
    .filter((f) => f >= 0 && f <= totalFrames)
    .sort((a, b) => a - b);

  const timelinePoints = [...orderedBeats];
  if (timelinePoints.length === 0 || timelinePoints[0] > 0) {
    timelinePoints.unshift(0);
  }
  if (timelinePoints[timelinePoints.length - 1] < totalFrames) {
    timelinePoints.push(totalFrames);
  }

  let maxFlatStretchSec = 0;
  for (let i = 0; i < timelinePoints.length - 1; i++) {
    const startF = timelinePoints[i];
    const endF = timelinePoints[i + 1];
    const gapSec = (endF - startF) / fps;
    if (gapSec > maxFlatStretchSec) {
      maxFlatStretchSec = gapSec;
    }
    if (Number.isFinite(flatLimitSec) && gapSec > flatLimitSec) {
      const startSec = roundSec(startF, fps);
      const endSec = roundSec(endF, fps);
      fixList.push({
        severity: "ERROR",
        ruleId: "FLAT_STRETCH",
        startSec,
        endSec,
        message: `Flat stretch of ${gapSec.toFixed(2)}s detected between ${startSec}s and ${endSec}s (> ${flatLimitSec.toFixed(2)}s max).`,
        suggestedAction: `Insert an FX widget entrance, scene cut, or camera beat near ${((startSec + endSec) / 2).toFixed(2)}s.`,
      });
    }
  }
  maxFlatStretchSec = Number(maxFlatStretchSec.toFixed(2));
  const bigMomentsPerSec = Number(
    (orderedBeats.length / Math.max(0.1, totalSec)).toFixed(2)
  );

  // 3. SPATIAL_COLLISION: HUD_PLANE vs exclusions, caption-safe, faceBBox, and overlapping siblings
  const defaultFace =
    manifest.inputs.defaultFaceBBox ??
    options.visionTelemetry?.frames.find((vf) => vf.faceBBox !== null)?.faceBBox ??
    null;

  const layout = resolveLayout({
    width,
    height,
    aspectRatio: manifest.meta.aspectRatio,
    platformTarget: manifest.meta.platformTarget,
    mode: manifest.meta.mode,
    faceBBox: defaultFace,
    captionsEnabled: manifest.captions.enabled,
  });

  const blockers: Array<{ id: string; rect: PixelRect }> = layout.exclusions.map(
    (e) => ({ id: e.id, rect: e.rect })
  );
  if (manifest.captions.enabled) {
    blockers.push({ id: "caption-safe", rect: layout.captionRect });
  }
  if (layout.faceRect) {
    blockers.push({ id: "face-bbox", rect: layout.faceRect });
  }

  let collisionCount = 0;
  for (const sc of sortedScenes) {
    const hudLayers = sc.layers.filter((l) => l.zPlane === "HUD_PLANE");
    const placedHud: Array<{
      id: string;
      rect: PixelRect;
      enter: number;
      exit: number;
    }> = hudLayers.map((l) => ({
      id: l.id,
      rect: l.customRect
        ? normalizedToPixelRect(l.customRect, width, height)
        : layout.slots[l.placementIntent],
      enter: sc.startFrame + l.enterFrameOffset,
      exit:
        sc.startFrame +
        (l.exitFrameOffset ?? sc.endFrame - sc.startFrame),
    }));

    const blockerCollisions = checkRectCollisions(
      placedHud.map((p) => ({ id: p.id, rect: p.rect })),
      blockers
    );

    for (const col of blockerCollisions) {
      collisionCount += 1;
      const layerItem = placedHud.find((p) => p.id === col.rectId);
      fixList.push({
        severity: "ERROR",
        ruleId: "SPATIAL_COLLISION",
        startSec: roundSec(layerItem?.enter ?? sc.startFrame, fps),
        endSec: roundSec(layerItem?.exit ?? sc.endFrame, fps),
        message: `HUD layer '${col.rectId}' collides with '${col.blockerId}' (${col.intersection.width}x${col.intersection.height}px overlap).`,
        suggestedAction: `Switch '${col.rectId}' placementIntent to 'auto-avoid-face' or 'top-stage' and remove customRect.`,
      });
    }

    // Sibling HUD layer collision when time intervals overlap
    for (let i = 0; i < placedHud.length; i++) {
      for (let j = i + 1; j < placedHud.length; j++) {
        const a = placedHud[i];
        const b = placedHud[j];
        const timeOverlap = a.enter < b.exit && b.enter < a.exit;
        if (!timeOverlap) continue;
        const inter = rectsIntersect(a.rect, b.rect);
        if (inter && inter.width > 2 && inter.height > 2) {
          collisionCount += 1;
          fixList.push({
            severity: "ERROR",
            ruleId: "SPATIAL_COLLISION",
            startSec: roundSec(Math.max(a.enter, b.enter), fps),
            endSec: roundSec(Math.min(a.exit, b.exit), fps),
            message: `Simultaneous HUD layers '${a.id}' and '${b.id}' overlap (${inter.width}x${inter.height}px).`,
            suggestedAction: `Stagger exitFrameOffset/enterFrameOffset or assign separate slots ('top-stage' vs 'bottom-stage').`,
          });
        }
      }
    }
  }

  // 4. CAPTION_DENSITY
  if (
    manifest.captions.enabled &&
    manifest.meta.aspectRatio === "9:16" &&
    manifest.captions.maxWordsPerBeat > 5
  ) {
    fixList.push({
      severity: "ERROR",
      ruleId: "CAPTION_DENSITY",
      startSec: 0,
      endSec: roundSec(totalFrames, fps),
      message: `9:16 captions.maxWordsPerBeat (${manifest.captions.maxWordsPerBeat}) exceeds maximum 5 words per beat.`,
      suggestedAction: "Set captions.maxWordsPerBeat <= 4.",
    });
  }

  if (options.telemetry && manifest.captions.enabled) {
    for (const cap of options.telemetry.captions) {
      const wordCount = Math.max(
        cap.wordIds.length,
        cap.text.trim().split(/\s+/).filter(Boolean).length
      );
      if (manifest.meta.aspectRatio === "9:16" && wordCount > 5) {
        fixList.push({
          severity: "ERROR",
          ruleId: "CAPTION_DENSITY",
          startSec: roundSec(cap.startFrame, fps),
          endSec: roundSec(cap.endFrame, fps),
          message: `Caption beat #${cap.id} has ${wordCount} words (> 5 limit for 9:16).`,
          suggestedAction: "Re-run Phase 1 ingest with --max-caption-words 4.",
        });
      }
      if (
        cap.startFrame < 0 ||
        cap.endFrame > totalFrames ||
        cap.endFrame < cap.startFrame
      ) {
        fixList.push({
          severity: "ERROR",
          ruleId: "CAPTION_DENSITY",
          startSec: roundSec(Math.max(0, cap.startFrame), fps),
          endSec: roundSec(Math.max(0, cap.endFrame), fps),
          message: `Caption beat #${cap.id} frame span [${cap.startFrame}, ${cap.endFrame}] is out of bounds [0, ${totalFrames}].`,
          suggestedAction: "Align meta.durationFrames to telemetry.audioEnvelope.frameCount.",
        });
      }
    }
  }

  // 5. SFX_PACING_LOCK
  const allSfxEvents: Array<{ frame: number; assetId: string; sceneId: string }> = [];
  let scenesWithSfx = 0;

  sortedScenes.forEach((sc, idx) => {
    if (sc.sfxCues.length > 0) {
      scenesWithSfx += 1;
    }
    if (idx > 0) {
      const hasCutSfx = sc.sfxCues.some((c) => c.frameOffset <= 6);
      const isSoftTransition = sc.transitionIn === "hard-cut";
      const hasActiveSpeech = sceneHasActiveSpeech(sc, options.telemetry);
      if (!hasCutSfx && !isSoftTransition && !hasActiveSpeech) {
        fixList.push({
          severity: "WARN",
          ruleId: "SFX_PACING_LOCK",
          startSec: roundSec(sc.startFrame, fps),
          endSec: roundSec(sc.startFrame + 6, fps),
          message: `Scene '${sc.id}' transition lacks an SFX cue within 6 frames of cut.`,
          suggestedAction: `Add { frameOffset: 0, assetId: "whip-whoosh", volume: 0.85 } to scene '${sc.id}'.`,
        });
      }
    }

    for (const cue of sc.sfxCues) {
      if (!isKnownSfxAsset(cue.assetId, options.knownSfxAssets)) {
        fixList.push({
          severity: "ERROR",
          ruleId: "SFX_PACING_LOCK",
          startSec: roundSec(sc.startFrame + cue.frameOffset, fps),
          endSec: roundSec(sc.startFrame + cue.frameOffset, fps),
          message: `Unknown SFX assetId '${cue.assetId}' in scene '${sc.id}'.`,
          suggestedAction: `Use one of: ${BUILTIN_SFX_ASSET_IDS.join(", ")}.`,
        });
      }
      allSfxEvents.push({
        frame: sc.startFrame + cue.frameOffset,
        assetId: cue.assetId,
        sceneId: sc.id,
      });
    }
  });

  allSfxEvents.sort((a, b) => a.frame - b.frame);
  const minSfxGapFrames = Math.ceil(0.15 * fps);
  for (let i = 1; i < allSfxEvents.length; i++) {
    const prev = allSfxEvents[i - 1];
    const cur = allSfxEvents[i];
    if (cur.frame - prev.frame < minSfxGapFrames) {
      fixList.push({
        severity: "ERROR",
        ruleId: "SFX_PACING_LOCK",
        startSec: roundSec(prev.frame, fps),
        endSec: roundSec(cur.frame, fps),
        message: `SFX cues '${prev.assetId}' and '${cur.assetId}' overlap within ${Math.round(((cur.frame - prev.frame) / fps) * 1000)}ms (< 150ms minimum spacing).`,
        suggestedAction: `Space SFX cue frameOffset by at least ${minSfxGapFrames} frames.`,
      });
    }
  }

  const sfxCoveragePct = Math.round(
    (scenesWithSfx / Math.max(1, sortedScenes.length)) * 100
  );

  // 6. BRAND_AND_SVG_GUARD
  if (enforceNoOrange && isBannedOrangeColor(manifest.theme.accentOverride)) {
    fixList.push({
      severity: "ERROR",
      ruleId: "BRAND_AND_SVG_GUARD",
      startSec: 0,
      endSec: roundSec(totalFrames, fps),
      message: `Banned orange theme.accentOverride '${manifest.theme.accentOverride}' violates brand system.`,
      suggestedAction: "Use #00F0FF (neon-cyan), #00FF9D (emerald), or #9D4EDD (violet).",
    });
  }

  for (const sc of sortedScenes) {
    const sStart = roundSec(sc.startFrame, fps);
    const sEnd = roundSec(sc.endFrame, fps);
    for (const layer of sc.layers) {
      const checkColor = (col: string | undefined, label: string) => {
        if (enforceNoOrange && isBannedOrangeColor(col)) {
          fixList.push({
            severity: "ERROR",
            ruleId: "BRAND_AND_SVG_GUARD",
            startSec: sStart,
            endSec: sEnd,
            message: `Banned orange color '${col}' on ${label} in layer '${layer.id}'.`,
            suggestedAction: "Replace with #00F0FF, #00FF9D, or #9D4EDD.",
          });
        }
      };

      if (layer.skill === "fx-glass-widgets") {
        layer.props.widgets.forEach((w, idx) => checkColor(w.accent, `widgets[${idx}].accent`));
      } else if (layer.skill === "fx-bento-grid") {
        layer.props.cards.forEach((c, idx) => checkColor(c.accent, `cards[${idx}].accent`));
      } else if (layer.skill === "fx-svg-diagram") {
        layer.props.nodes.forEach((n, idx) => checkColor(n.accent, `nodes[${idx}].accent`));
        layer.props.chartData.forEach((d, idx) => checkColor(d.accent, `chartData[${idx}].accent`));
        if (layer.props.kind === "custom-svg") {
          const svgRes = sanitizeSvg(layer.props.customSvg ?? "", {
            enforceNoOrange,
          });
          if (!svgRes.valid) {
            fixList.push({
              severity: "ERROR",
              ruleId: "BRAND_AND_SVG_GUARD",
              startSec: sStart,
              endSec: sEnd,
              message: `Layer '${layer.id}' custom-svg failed sanitizer: ${svgRes.errors.join(" | ")}`,
              suggestedAction: "Provide safe inline SVG with explicit viewBox, <=24 primitives, and zero script/style tags.",
            });
          }
        }
      }
    }
  }

  // 7. SCENE_TIMELINE_COVERAGE: Continuous [0, totalFrames) coverage + no empty hidden-subject scenes
  let coveredEnd = 0;
  if (sortedScenes[0].startFrame > 0) {
    fixList.push({
      severity: "ERROR",
      ruleId: "SCENE_TIMELINE_COVERAGE",
      startSec: 0,
      endSec: roundSec(sortedScenes[0].startFrame, fps),
      message: `Uncovered gap at timeline start: frames [0, ${sortedScenes[0].startFrame}).`,
      suggestedAction: "Set the first scene startFrame to 0 so frame 0 renders active studio content.",
    });
  }
  for (let i = 0; i < sortedScenes.length; i++) {
    const sc = sortedScenes[i];
    if (i > 0 && sc.startFrame > coveredEnd) {
      fixList.push({
        severity: "ERROR",
        ruleId: "SCENE_TIMELINE_COVERAGE",
        startSec: roundSec(coveredEnd, fps),
        endSec: roundSec(sc.startFrame, fps),
        message: `Uncovered frame gap [${coveredEnd}, ${sc.startFrame}) between '${sortedScenes[i - 1].id}' and '${sc.id}'.`,
        suggestedAction: `Align '${sc.id}'.startFrame to ${coveredEnd} or extend '${sortedScenes[i - 1].id}'.endFrame to ${sc.startFrame}.`,
      });
    }
    if (sc.endFrame > coveredEnd) {
      coveredEnd = sc.endFrame;
    }

    if (sc.subjectMode === "hidden") {
      const hasImmediateVisualLayer = sc.layers.some(
        (layer) =>
          layer.zPlane !== "BG_PLANE" &&
          layer.enterFrameOffset === 0 &&
          (layer.exitFrameOffset === undefined || layer.exitFrameOffset > 0)
      );
      if (!hasImmediateVisualLayer) {
        fixList.push({
          severity: "ERROR",
          ruleId: "SCENE_TIMELINE_COVERAGE",
          startSec: roundSec(sc.startFrame, fps),
          endSec: roundSec(sc.endFrame, fps),
          message: `Scene '${sc.id}' uses subjectMode 'hidden' with no non-caption visual layer active at frame offset 0 (dead black frame risk).`,
          suggestedAction: `Set enterFrameOffset: 0 on the primary visual layer in '${sc.id}'.`,
        });
      }
    }
  }
  if (coveredEnd < totalFrames) {
    fixList.push({
      severity: "ERROR",
      ruleId: "SCENE_TIMELINE_COVERAGE",
      startSec: roundSec(coveredEnd, fps),
      endSec: roundSec(totalFrames, fps),
      message: `Uncovered gap at timeline end: frames [${coveredEnd}, ${totalFrames}).`,
      suggestedAction: `Extend the final scene endFrame to ${totalFrames}.`,
    });
  }

  // 8. CUTOUT_LIGHT_BG_MISMATCH (creator profile): Ban light themes / contrast-cut behind cutout subjects
  if (profile === "creator") {
    const manifestThemeIsLight = V2_THEME_PRESETS[manifest.theme.preset].isLight;
    for (const sc of sortedScenes) {
      if (sc.subjectMode !== "cutout") continue;
      if (manifestThemeIsLight || sc.background.mode === "contrast-cut") {
        const bgLabel =
          sc.background.mode === "contrast-cut"
            ? "contrast-cut"
            : manifest.theme.preset;
        fixList.push({
          severity: "ERROR",
          ruleId: "CUTOUT_LIGHT_BG_MISMATCH",
          startSec: roundSec(sc.startFrame, fps),
          endSec: roundSec(sc.endFrame, fps),
          message: `Scene '${sc.id}' combines light background '${bgLabel}' with subjectMode 'cutout' (paste-on artifact).`,
          suggestedAction:
            "Use subjectMode 'hidden' for light contrast cuts, or switch cutout scenes to 'obsidian-cobalt' with 'studio-dark', 'cyber-grid', or 'blur-bokeh'.",
        });
      }
    }
  }

  const errorCount = fixList.filter((f) => f.severity === "ERROR").length;
  const warnCount = fixList.filter((f) => f.severity === "WARN").length;
  const score = Math.max(0, Math.min(100, 100 - errorCount * 25 - warnCount * 5));

  return {
    verdict: errorCount === 0 ? "PASS" : "FAIL",
    score,
    metrics: {
      hookFirstBeatSec,
      maxFlatStretchSec,
      bigMomentsPerSec,
      collisionCount,
      sfxCoveragePct,
    },
    fixList,
  };
}
