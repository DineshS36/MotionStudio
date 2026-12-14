import React, { useEffect, useMemo, useState } from "react";
import {
  Audio,
  CalculateMetadataFunction,
  Easing,
  Loop,
  Sequence,
  cancelRender,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont as loadSpaceGrotesk } from "@remotion/google-fonts/SpaceGrotesk";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";
import {
  StudioTelemetry,
  getActiveWordAtFrame,
  getEnergyAtFrame,
  isEmphasisFrame,
  validateTelemetry,
} from "../../pipeline";
import {
  SceneManifest,
  SceneManifestSchema,
  VisionTelemetry,
  VisionTelemetrySchema,
  getManifestDimensions,
} from "../schema/sceneManifest.schema";
import { resolveLayout } from "../spatial/layoutSolver";
import { resolveV2Theme } from "../theme/theme.tokens";
import { CameraRig } from "./CameraRig";
import { DepthStage } from "./DepthStage";

loadSpaceGrotesk("normal", {
  weights: ["500", "700"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
loadInter("normal", {
  weights: ["400", "500", "600", "700", "800"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
loadJetBrainsMono("normal", {
  weights: ["500", "700", "800"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});

export const SFX_MASTER_GAIN = 0.28;
export const DEFAULT_AMBIENT_BED_VOLUME = 0.07;

export interface MotionStudioV2Props extends SceneManifest {
  inlineTelemetry?: StudioTelemetry;
}

export const calculateMotionStudioV2Metadata: CalculateMetadataFunction<
  SceneManifest
> = ({ props }) => {
  const parsed = SceneManifestSchema.parse(props);
  const dims = getManifestDimensions(parsed.meta.aspectRatio);
  return {
    durationInFrames: parsed.meta.durationFrames,
    fps: parsed.meta.fps,
    width: dims.width,
    height: dims.height,
  };
};

function resolvePublicAsset(pathStr: string): string {
  if (pathStr.startsWith("http://") || pathStr.startsWith("https://")) {
    return pathStr;
  }
  const clean = pathStr
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/^\/+/, "")
    .replace(/^motion-engine\/public\//, "")
    .replace(/^public\//, "");
  if (clean.indexOf("/") === -1 && !clean.endsWith(".wav") && !clean.endsWith(".mp3")) {
    return staticFile(`sfx/${clean}.wav`);
  }
  return staticFile(clean);
}

const SceneTransitionShell: React.FC<{
  transitionIn: SceneManifest["scenes"][number]["transitionIn"];
  width: number;
  children: React.ReactNode;
}> = ({ transitionIn, width, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  let tx = 0;
  let scale = 1;
  let flashOpacity = 0;

  if (transitionIn === "whip-left" && frame < 10) {
    const p = interpolate(frame, [0, 9], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    tx = interpolate(p, [0, 1], [width * 0.25, 0]);
  } else if (transitionIn === "zoom-through" && frame < 12) {
    const z = spring({
      frame,
      fps,
      config: { damping: 14, mass: 0.6, stiffness: 200 },
    });
    scale = interpolate(z, [0, 1], [1.14, 1.0]);
  } else if (transitionIn === "contrast-flash" && frame < 3) {
    flashOpacity = interpolate(frame, [0, 2], [0.85, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        transform: `translate3d(${tx.toFixed(2)}px, 0px, 0px) scale(${scale.toFixed(4)})`,
      }}
    >
      {children}
      {flashOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: "#F1F5F9",
            opacity: flashOpacity,
            pointerEvents: "none",
            zIndex: 99,
          }}
        />
      )}
    </div>
  );
};

export const MotionStudioV2: React.FC<SceneManifest> = (rawProps) => {
  const manifest = useMemo(() => SceneManifestSchema.parse(rawProps), [rawProps]);
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();

  const [telemetry, setTelemetry] = useState<StudioTelemetry | null>(
    (rawProps as MotionStudioV2Props).inlineTelemetry ?? null
  );
  const [visionTelemetry, setVisionTelemetry] = useState<VisionTelemetry | null>(
    null
  );

  const telemetryPath = manifest.inputs.telemetryPath;
  const visionPath = manifest.inputs.visionTelemetryPath;

  useEffect(() => {
    if (!telemetryPath && !visionPath) {
      return;
    }
    const handle = delayRender("Loading MotionStudio v2 telemetry");
    let cancelled = false;

    const loadAll = async () => {
      try {
        if (telemetryPath) {
          const resp = await fetch(resolvePublicAsset(telemetryPath));
          if (!resp.ok) {
            throw new Error(`Failed to fetch telemetry at ${telemetryPath}: ${resp.status}`);
          }
          const json: unknown = await resp.json();
          const valid = validateTelemetry(json);
          if (!cancelled) setTelemetry(valid);
        }
        if (visionPath) {
          const vResp = await fetch(resolvePublicAsset(visionPath));
          if (!vResp.ok) {
            throw new Error(`Failed to fetch vision telemetry at ${visionPath}: ${vResp.status}`);
          }
          const vJson: unknown = await vResp.json();
          const validVision = VisionTelemetrySchema.parse(vJson);
          if (!cancelled) setVisionTelemetry(validVision);
        }
        continueRender(handle);
      } catch (err) {
        cancelRender(err);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [telemetryPath, visionPath]);

  const theme = useMemo(
    () =>
      resolveV2Theme(manifest.theme.preset, manifest.theme.accentOverride, {
        enforceNoOrange: manifest.theme.enforceNoOrange,
      }),
    [
      manifest.theme.preset,
      manifest.theme.accentOverride,
      manifest.theme.enforceNoOrange,
    ]
  );

  const activeVisionFrame = useMemo(() => {
    if (!visionTelemetry || visionTelemetry.frames.length === 0) return null;
    const direct = visionTelemetry.frames[frame];
    if (direct && direct.frame === frame) {
      return direct;
    }
    const found = visionTelemetry.frames.find((vf) => vf.frame === frame);
    if (found) return found;
    const last = visionTelemetry.frames[visionTelemetry.frames.length - 1];
    return frame >= last.frame ? last : visionTelemetry.frames[0];
  }, [visionTelemetry, frame]);

  const activeFaceBBox =
    activeVisionFrame?.faceBBox ?? manifest.inputs.defaultFaceBBox ?? null;

  const hasTopHudCard = useMemo(() => {
    const activeScene = manifest.scenes.find(
      (sc) => frame >= sc.startFrame && frame < sc.endFrame
    );
    if (!activeScene) return false;
    const localF = frame - activeScene.startFrame;
    return activeScene.layers.some(
      (layer) =>
        layer.zPlane === "HUD_PLANE" &&
        (layer.placementIntent === "top-stage" ||
          layer.placementIntent === "floating-tl" ||
          layer.placementIntent === "floating-tr" ||
          layer.placementIntent === "auto-avoid-face") &&
        localF >= layer.enterFrameOffset &&
        (layer.exitFrameOffset === undefined || localF < layer.exitFrameOffset)
    );
  }, [manifest.scenes, frame]);

  const layout = useMemo(
    () =>
      resolveLayout({
        width,
        height,
        aspectRatio: manifest.meta.aspectRatio,
        platformTarget: manifest.meta.platformTarget,
        mode: manifest.meta.mode,
        faceBBox: activeFaceBBox,
        captionsEnabled: manifest.captions.enabled,
        hasTopHudCard,
      }),
    [
      width,
      height,
      manifest.meta.aspectRatio,
      manifest.meta.platformTarget,
      manifest.meta.mode,
      activeFaceBBox,
      manifest.captions.enabled,
      hasTopHudCard,
    ]
  );

  const audioEnergy = telemetry ? getEnergyAtFrame(telemetry, frame) : 0;
  const emphasisNow = telemetry ? isEmphasisFrame(telemetry, frame) : false;

  const bedVolume = manifest.inputs.ambientBedVolume ?? DEFAULT_AMBIENT_BED_VOLUME;
  const hasActiveSpeechWord = telemetry
    ? getActiveWordAtFrame(telemetry, frame) !== null
    : false;
  const isVoiceActive = Boolean(
    telemetry && (audioEnergy > 0.08 || hasActiveSpeechWord)
  );
  const speechDuckMultiplier = isVoiceActive ? 0.45 : telemetry ? 0.85 : 1.0;

  return (
    <div
      style={{
        width,
        height,
        position: "relative",
        backgroundColor: theme.bg,
        overflow: "hidden",
      }}
    >
      {/* Master Speech Audio */}
      {manifest.inputs.masterAudioPath && (
        <Audio src={resolvePublicAsset(manifest.inputs.masterAudioPath)} volume={1.0} />
      )}

      {/* Continuous Ducked Ambient Bed */}
      {manifest.inputs.ambientBedPath && (
        <Loop durationInFrames={Math.round(16 * fps)}>
          <Audio
            src={resolvePublicAsset(manifest.inputs.ambientBedPath)}
            volume={() => bedVolume * speechDuckMultiplier}
          />
        </Loop>
      )}

      {/* Scene Timeline */}
      {manifest.scenes.map((scene) => {
        const sceneDuration = scene.endFrame - scene.startFrame;
        const sceneLocalFrame = frame - scene.startFrame;

        return (
          <Sequence
            key={scene.id}
            from={scene.startFrame}
            durationInFrames={sceneDuration}
          >
            <SceneTransitionShell
              transitionIn={scene.transitionIn}
              width={width}
            >
              <CameraRig
                sceneId={scene.id}
                camera={scene.camera}
                durationFrames={sceneDuration}
                audioEnergy={audioEnergy}
                isEmphasis={emphasisNow}
              >
                <DepthStage
                  manifest={manifest}
                  scene={scene}
                  sceneLocalFrame={Math.max(0, sceneLocalFrame)}
                  sceneDurationFrames={sceneDuration}
                  globalFrame={frame}
                  layout={layout}
                  theme={theme}
                  telemetry={telemetry}
                  audioEnergy={audioEnergy}
                  visionTelemetry={visionTelemetry}
                  alphaMaskPath={activeVisionFrame?.alphaMaskPath ?? null}
                />
              </CameraRig>
            </SceneTransitionShell>

            {/* Scene-relative SFX Cues */}
            {scene.sfxCues.map((cue, idx) => (
              <Sequence
                key={`${scene.id}-sfx-${idx}`}
                from={cue.frameOffset}
                durationInFrames={Math.max(24, Math.round(fps * 0.9))}
                layout="none"
              >
                <Audio
                  src={resolvePublicAsset(cue.assetId)}
                  volume={Math.max(0, Math.min(1, cue.volume * SFX_MASTER_GAIN))}
                />
              </Sequence>
            ))}
          </Sequence>
        );
      })}
    </div>
  );
};
