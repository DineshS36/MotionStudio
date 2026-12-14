import React from "react";
import { OffthreadVideo, staticFile } from "remotion";
import type { StudioTelemetry } from "../../pipeline";
import type {
  FxLayer,
  NormalizedRect,
  SceneBlock,
  SceneManifest,
  VisionTelemetry,
} from "../schema/sceneManifest.schema";
import { renderFxLayer } from "../skills/registry";
import { FxCaptions } from "../skills/FxCaptions";
import {
  resolveCrownOverlapRect,
  type SolvedLayoutMap,
} from "../spatial/layoutSolver";
import { normalizedToPixelRect } from "../spatial/safeZones";
import { V2ThemePalette, V2_THEME_PRESETS } from "../theme/theme.tokens";
import { BackgroundLayer } from "./BackgroundLayer";

interface DepthStageProps {
  manifest: SceneManifest;
  scene: SceneBlock;
  sceneLocalFrame: number;
  sceneDurationFrames: number;
  globalFrame?: number;
  layout: SolvedLayoutMap;
  theme: V2ThemePalette;
  telemetry: StudioTelemetry | null;
  audioEnergy: number;
  visionTelemetry?: VisionTelemetry | null;
  alphaMaskPath?: string | null;
}

function resolveMediaSource(src: string): string {
  if (src.startsWith("http://") || src.startsWith("https://")) {
    return src;
  }
  const clean = src
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/^\/+/, "")
    .replace(/^motion-engine\/public\//, "")
    .replace(/^public\//, "");
  return staticFile(clean);
}

function resolveEffectiveSubjectMode(
  scene: SceneBlock,
  hasMasterVideo: boolean,
  hasFgAlpha: boolean
): "full" | "cutout" | "hidden" {
  const requested = scene.subjectMode ?? "auto";
  if (requested === "hidden") return "hidden";
  if (requested === "full") return hasMasterVideo ? "full" : "hidden";
  if (requested === "cutout") {
    if (hasFgAlpha) return "cutout";
    return hasMasterVideo && scene.background.mode === "original"
      ? "full"
      : "hidden";
  }

  const hasMidPlaneLayers = scene.layers.some(
    (layer) => layer.zPlane === "MID_PLANE"
  );
  if (scene.background.mode === "blur-bokeh" && hasFgAlpha) {
    return "cutout";
  }
  if (
    scene.background.mode === "original" &&
    hasFgAlpha &&
    hasMidPlaneLayers
  ) {
    return "cutout";
  }
  if (scene.background.mode === "original" && hasMasterVideo) {
    return "full";
  }
  return "hidden";
}

/**
 * Strictly ordered 3-Plane + FG Subject Z-Depth Compositor:
 * 0: BG_PLANE (BackgroundLayer + BG FX)
 * 10: MID_PLANE (behind-subject typography / midground layers)
 * 20: FG_SUBJECT_PLANE (talking-head video or transparent VP9 alpha cutout)
 * 30: HUD_PLANE (safe-zone clamped widgets, code, diagrams, UI, and captions)
 */
export const DepthStage: React.FC<DepthStageProps> = ({
  manifest,
  scene,
  sceneLocalFrame,
  sceneDurationFrames,
  globalFrame,
  layout,
  theme,
  telemetry,
  audioEnergy,
  visionTelemetry,
  alphaMaskPath,
}) => {
  const effectiveTheme =
    scene.background.mode === "contrast-cut"
      ? V2_THEME_PRESETS["slate-contrast"]
      : theme;

  const isLayerVisible = (layer: FxLayer): boolean => {
    if (sceneLocalFrame < layer.enterFrameOffset) return false;
    if (
      layer.exitFrameOffset !== undefined &&
      sceneLocalFrame >= layer.exitFrameOffset
    ) {
      return false;
    }
    return true;
  };

  const rawMasterVideoPath =
    manifest.inputs.masterVideoPath ?? manifest.inputs.sourceVideoPath;
  const videoSrc = rawMasterVideoPath
    ? resolveMediaSource(rawMasterVideoPath)
    : null;
  const rawFgAlphaPath =
    manifest.inputs.foregroundAlphaVideoPath ??
    manifest.inputs.fgAlphaPath ??
    visionTelemetry?.foregroundAlphaVideoPath ??
    manifest.inputs.alphaMaskVideoPath ??
    visionTelemetry?.alphaMaskVideoPath ??
    alphaMaskPath ??
    null;
  const fgAlphaSrc = rawFgAlphaPath
    ? resolveMediaSource(rawFgAlphaPath)
    : null;

  const effectiveSubjectMode = resolveEffectiveSubjectMode(
    scene,
    Boolean(videoSrc),
    Boolean(fgAlphaSrc)
  );

  const normalizedFaceBBox: NormalizedRect | null = layout.faceRect
    ? {
        x: layout.faceRect.x / layout.width,
        y: layout.faceRect.y / layout.height,
        width: layout.faceRect.width / layout.width,
        height: layout.faceRect.height / layout.height,
      }
    : null;

  const hasVisibleTopHud = scene.layers.some(
    (layer) =>
      layer.zPlane === "HUD_PLANE" &&
      isLayerVisible(layer) &&
      (layer.placementIntent === "top-stage" ||
        layer.placementIntent === "floating-tl" ||
        layer.placementIntent === "floating-tr" ||
        layer.placementIntent === "auto-avoid-face")
  );
  const crownMinTopY = hasVisibleTopHud
    ? Math.round(layout.height * (layout.aspectRatio === "9:16" ? 0.13 : 0.065)) +
      Math.round(layout.height * (layout.aspectRatio === "9:16" ? 0.118 : 0.19))
    : undefined;

  const renderPlaneLayers = (plane: FxLayer["zPlane"]) =>
    scene.layers
      .filter((layer) => layer.zPlane === plane && isLayerVisible(layer))
      .map((layer) => {
        const useCrownOverlap = Boolean(
          plane === "MID_PLANE" &&
            layer.skill === "fx-spotlight-type" &&
            effectiveSubjectMode === "cutout" &&
            layout.faceRect &&
            !layer.customRect
        );
        const rect = layer.customRect
          ? normalizedToPixelRect(layer.customRect, layout.width, layout.height)
          : useCrownOverlap && layout.faceRect
            ? resolveCrownOverlapRect({
                faceRect: layout.faceRect,
                exclusions: layout.exclusions,
                width: layout.width,
                height: layout.height,
                aspectRatio: layout.aspectRatio,
                minTopY: crownMinTopY,
              })
            : layout.slots[layer.placementIntent];
        const layerLocalFrame = Math.max(0, sceneLocalFrame - layer.enterFrameOffset);
        const layerDuration =
          (layer.exitFrameOffset ?? sceneDurationFrames) - layer.enterFrameOffset;

        return (
          <div
            key={layer.id}
            style={{
              position: "absolute",
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
            }}
          >
            {renderFxLayer({
              layer,
              rect,
              theme: effectiveTheme,
              localFrame: layerLocalFrame,
              durationFrames: Math.max(1, layerDuration),
              aspectRatio: manifest.meta.aspectRatio,
              anchorBottom: useCrownOverlap || Boolean(
                plane === "MID_PLANE" &&
                  layer.skill === "fx-spotlight-type" &&
                  effectiveSubjectMode === "cutout"
              ),
            })}
          </div>
        );
      });

  const muteVideoAudio = Boolean(manifest.inputs.masterAudioPath);
  const is16x9 = layout.aspectRatio === "16:9";
  const subjectObjectFit: "contain" | "cover" = is16x9 ? "contain" : "cover";

  const renderFullVideoLayer = (src: string, muted: boolean) =>
    is16x9 ? (
      <div style={{ position: "relative", width: "100%", height: "100%" }}>
        <OffthreadVideo
          src={src}
          trimBefore={scene.startFrame}
          muted
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "blur(24px) brightness(0.45)",
            transform: "scale(1.1)",
          }}
        />
        <OffthreadVideo
          src={src}
          trimBefore={scene.startFrame}
          muted={muted}
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            objectFit: "contain",
          }}
        />
      </div>
    ) : (
      <OffthreadVideo
        src={src}
        trimBefore={scene.startFrame}
        muted={muted}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
        }}
      />
    );

  const subjectElement =
    effectiveSubjectMode === "cutout" && fgAlphaSrc ? (
      <OffthreadVideo
        src={fgAlphaSrc}
        transparent
        trimBefore={scene.startFrame}
        muted
        style={{
          width: "100%",
          height: "100%",
          objectFit: subjectObjectFit,
        }}
      />
    ) : effectiveSubjectMode === "full" && videoSrc ? (
      renderFullVideoLayer(videoSrc, muteVideoAudio)
    ) : null;

  const needsBgVideoOverlay = Boolean(
    videoSrc &&
      (scene.background.mode === "blur-bokeh" ||
        (scene.background.mode === "original" &&
          effectiveSubjectMode === "cutout"))
  );

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {/* Plane 0: BG_PLANE */}
      <BackgroundLayer
        background={scene.background}
        theme={effectiveTheme}
        audioEnergy={audioEnergy}
        subjectMode={effectiveSubjectMode}
        faceBBox={normalizedFaceBBox}
        videoOverlay={
          needsBgVideoOverlay && videoSrc
            ? renderFullVideoLayer(videoSrc, true)
            : undefined
        }
      />
      <div style={{ position: "absolute", inset: 0, zIndex: 2 }}>
        {renderPlaneLayers("BG_PLANE")}
      </div>

      {/* Plane 10: MID_PLANE (behind FG subject) */}
      <div style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        {renderPlaneLayers("MID_PLANE")}
      </div>

      {/* Plane 20: FG_SUBJECT_PLANE (talking-head video or transparent VP9 alpha cutout) */}
      {subjectElement && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 20,
            pointerEvents: "none",
          }}
        >
          {subjectElement}
        </div>
      )}

      {/* Plane 30: HUD_PLANE (safe-zone clamped foreground widgets & captions) */}
      <div style={{ position: "absolute", inset: 0, zIndex: 30 }}>
        {renderPlaneLayers("HUD_PLANE")}
        {manifest.captions.enabled && (
          <FxCaptions
            telemetry={telemetry}
            captionRect={layout.captionRect}
            styleVariant={manifest.captions.style}
            maxWordsPerBeat={manifest.captions.maxWordsPerBeat}
            theme={effectiveTheme}
            globalFrame={globalFrame ?? scene.startFrame + sceneLocalFrame}
            backgroundMode={scene.background.mode}
            subjectMode={effectiveSubjectMode}
          />
        )}
      </div>
    </div>
  );
};
