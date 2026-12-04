import React from "react";
import { OffthreadVideo, staticFile } from "remotion";
import type { StudioTelemetry } from "../../pipeline";
import type {
  FxLayer,
  SceneBlock,
  SceneManifest,
} from "../schema/sceneManifest.schema";
import { renderFxLayer } from "../skills/registry";
import { FxCaptions } from "../skills/FxCaptions";
import type { SolvedLayoutMap } from "../spatial/layoutSolver";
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
  alphaMaskPath?: string | null;
}

function resolveMediaSource(src: string): string {
  return src.startsWith("http://") || src.startsWith("https://")
    ? src
    : staticFile(src);
}

/**
 * Strictly ordered 3-Plane + FG Subject Z-Depth Compositor:
 * 0: BG_PLANE (BackgroundLayer + BG FX)
 * 10: MID_PLANE (behind-subject typography / midground layers)
 * 20: FG_SUBJECT_PLANE (talking-head video + Phase 3 alphaMask compositing hook)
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

  const renderPlaneLayers = (plane: FxLayer["zPlane"]) =>
    scene.layers
      .filter((layer) => layer.zPlane === plane && isLayerVisible(layer))
      .map((layer) => {
        const rect = layer.customRect
          ? normalizedToPixelRect(layer.customRect, layout.width, layout.height)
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
            })}
          </div>
        );
      });

  const hasVideo = Boolean(manifest.inputs.masterVideoPath);
  const videoSrc = manifest.inputs.masterVideoPath
    ? resolveMediaSource(manifest.inputs.masterVideoPath)
    : null;
  const resolvedMaskSrc = alphaMaskPath
    ? resolveMediaSource(alphaMaskPath)
    : manifest.inputs.alphaMaskVideoPath
      ? resolveMediaSource(manifest.inputs.alphaMaskVideoPath)
      : null;

  const muteVideoAudio = Boolean(manifest.inputs.masterAudioPath);
  const useAmbientContain =
    layout.aspectRatio === "16:9" &&
    scene.background.mode === "original" &&
    !resolvedMaskSrc;

  const subjectElement =
    videoSrc &&
    (scene.background.mode === "original" || Boolean(resolvedMaskSrc)) ? (
      useAmbientContain ? (
        <div style={{ position: "relative", width: "100%", height: "100%" }}>
          <OffthreadVideo
            src={videoSrc}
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
            src={videoSrc}
            trimBefore={scene.startFrame}
            muted={muteVideoAudio}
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
          src={videoSrc}
          trimBefore={scene.startFrame}
          muted={muteVideoAudio}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
          }}
        />
      )
    ) : null;

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      {/* Plane 0: BG_PLANE */}
      <BackgroundLayer
        background={scene.background}
        theme={effectiveTheme}
        audioEnergy={audioEnergy}
        videoOverlay={
          videoSrc && scene.background.mode === "blur-bokeh" ? (
            <OffthreadVideo
              src={videoSrc}
              trimBefore={scene.startFrame}
              muted
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : undefined
        }
      />
      <div style={{ position: "absolute", inset: 0, zIndex: 2 }}>
        {renderPlaneLayers("BG_PLANE")}
      </div>

      {/* Plane 10: MID_PLANE (behind FG subject) */}
      <div style={{ position: "absolute", inset: 0, zIndex: 10 }}>
        {renderPlaneLayers("MID_PLANE")}
      </div>

      {/* Plane 20: FG_SUBJECT_PLANE (talking-head video + Phase 3 alpha mask slot) */}
      {hasVideo && subjectElement && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 20,
            pointerEvents: "none",
            maskImage: resolvedMaskSrc ? `url(${resolvedMaskSrc})` : undefined,
            WebkitMaskImage: resolvedMaskSrc
              ? `url(${resolvedMaskSrc})`
              : undefined,
            maskSize: resolvedMaskSrc ? "cover" : undefined,
            WebkitMaskSize: resolvedMaskSrc ? "cover" : undefined,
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
          />
        )}
      </div>
    </div>
  );
};
