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
  random,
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
  validateTelemetry,
} from "../../pipeline";
import {
  ShotSheet,
  ShotSheetSchema,
  StoryCamera,
  StoryTransitionIn,
  getStoryDimensions,
} from "../schema/shotSheet.schema";
import {
  ResolvedStoryEvent,
  resolveBeatTimeline,
  resolveHudStateAtFrame,
} from "./beatResolver";
import { Stage25D } from "./Stage25D";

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

export const STORY_SFX_MASTER_GAIN = 0.34;

export interface MotionStoryEngineProps extends ShotSheet {
  inlineTelemetry?: StudioTelemetry;
}

export const calculateMotionStoryMetadata: CalculateMetadataFunction<
  ShotSheet
> = ({ props }) => {
  const parsed = ShotSheetSchema.parse(props);
  const dims = getStoryDimensions(parsed.meta.aspectRatio);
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

function computeCameraTransform(
  camera: StoryCamera | undefined,
  beatId: string,
  localFrame: number,
  globalFrame: number,
  durationFrames: number,
  events: readonly ResolvedStoryEvent[]
): { zoom: number; panX: number; panY: number; parallaxX: number; parallaxY: number } {
  const cfg: StoryCamera = camera ?? {
    motion: "slow-push",
    intensity: 1,
    shakeIntensity: 0,
  };
  const safeDur = Math.max(1, durationFrames);
  const t = interpolate(localFrame, [0, safeDur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const k = cfg.intensity ?? 1;

  let zoom = 1;
  let panX = 0;
  let panY = 0;

  switch (cfg.motion) {
    case "static":
      break;
    case "slow-push":
      zoom = interpolate(t, [0, 1], [cfg.zoomFrom ?? 1.0, cfg.zoomTo ?? 1.055 * k + (1 - k)]);
      panY = Math.sin(globalFrame * 0.025) * 4 * k;
      break;
    case "dolly-in":
      zoom = interpolate(t, [0, 1], [cfg.zoomFrom ?? 1.0, cfg.zoomTo ?? 1.0 + 0.14 * k], {
        easing: Easing.inOut(Easing.cubic),
      });
      break;
    case "dolly-out":
      zoom = interpolate(t, [0, 1], [cfg.zoomFrom ?? 1.0 + 0.14 * k, cfg.zoomTo ?? 1.0], {
        easing: Easing.inOut(Easing.cubic),
      });
      break;
    case "pan-left":
      zoom = cfg.zoomFrom ?? 1.06;
      panX = interpolate(t, [0, 1], [cfg.panXFrom ?? 28 * k, cfg.panXTo ?? -28 * k]);
      break;
    case "pan-right":
      zoom = cfg.zoomFrom ?? 1.06;
      panX = interpolate(t, [0, 1], [cfg.panXFrom ?? -28 * k, cfg.panXTo ?? 28 * k]);
      break;
    case "handheld":
      zoom = 1.03;
      panX = Math.sin(globalFrame * 0.07) * 5 * k;
      panY = Math.cos(globalFrame * 0.053) * 3.5 * k;
      break;
    case "shake": {
      const mag = Math.max(0.25, cfg.shakeIntensity) * 14 * k;
      panX = (random(`cam-sx-${beatId}-${globalFrame}`) - 0.5) * 2 * mag;
      panY = (random(`cam-sy-${beatId}-${globalFrame}`) - 0.5) * 2 * mag;
      zoom = 1.04;
      break;
    }
  }

  // Add deterministic impulse shake from camera-shake events
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.action !== "camera-shake" || !ev.resolved) continue;
    const dur =
      typeof ev.payload.durationFrames === "number"
        ? Math.max(4, ev.payload.durationFrames)
        : 16;
    const dt = globalFrame - ev.frame;
    if (dt >= 0 && dt < dur) {
      const decay = 1 - dt / dur;
      const amp =
        (typeof ev.payload.intensity === "number" ? ev.payload.intensity : 0.75) *
        18 *
        decay;
      panX += (random(`ev-sx-${ev.id}-${globalFrame}`) - 0.5) * 2 * amp;
      panY += (random(`ev-sy-${ev.id}-${globalFrame}`) - 0.5) * 2 * amp;
      zoom += 0.025 * decay;
    }
  }

  return {
    zoom,
    panX,
    panY,
    parallaxX: panX * 0.85,
    parallaxY: panY * 0.85,
  };
}

const StoryTransitionShell: React.FC<{
  transitionIn: StoryTransitionIn;
  blackoutFrames?: number;
  width: number;
  children: React.ReactNode;
}> = ({ transitionIn, blackoutFrames, width, children }) => {
  const frame = useCurrentFrame();
  let tx = 0;
  let blackOpacity = 0;
  let flashOpacity = 0;
  let contentOpacity = 1;

  const dipFrames = Math.max(2, blackoutFrames ?? 10);
  if (transitionIn === "blackout-dip" && frame < dipFrames) {
    blackOpacity = interpolate(frame, [0, dipFrames - 1], [0.92, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (transitionIn === "fade-in" && frame < 12) {
    contentOpacity = interpolate(frame, [0, 11], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (transitionIn === "flash-white" && frame < 4) {
    flashOpacity = interpolate(frame, [0, 3], [0.78, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (transitionIn === "whip-left" && frame < 8) {
    const p = interpolate(frame, [0, 7], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    });
    tx = interpolate(p, [0, 1], [width * 0.18, 0]);
  }

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        opacity: contentOpacity,
        transform: `translate3d(${tx.toFixed(2)}px, 0px, 0px)`,
      }}
    >
      {children}
      {blackOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: "#000000",
            opacity: blackOpacity,
            pointerEvents: "none",
            zIndex: 98,
          }}
        />
      )}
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

export const MotionStoryEngine: React.FC<ShotSheet> = (rawProps) => {
  const sheet = useMemo(() => ShotSheetSchema.parse(rawProps), [rawProps]);
  const inlineTelemetry = (rawProps as MotionStoryEngineProps).inlineTelemetry;
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();

  const [telemetry, setTelemetry] = useState<StudioTelemetry | null>(
    inlineTelemetry ?? null
  );
  const telemetryPath = sheet.inputs.telemetryPath;

  useEffect(() => {
    if (!telemetryPath || inlineTelemetry) {
      return;
    }
    const handle = delayRender("Loading MotionStoryEngine telemetry");
    let cancelled = false;
    const load = async () => {
      try {
        const resp = await fetch(resolvePublicAsset(telemetryPath));
        if (!resp.ok) {
          throw new Error(`Failed to fetch telemetry at ${telemetryPath}: ${resp.status}`);
        }
        const json: unknown = await resp.json();
        const valid = validateTelemetry(json);
        if (!cancelled) {
          setTelemetry(valid);
        }
        continueRender(handle);
      } catch (err) {
        cancelRender(err);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [telemetryPath, inlineTelemetry]);

  const resolvedBeats = useMemo(
    () => resolveBeatTimeline(sheet, telemetry),
    [sheet, telemetry]
  );

  const hudState = useMemo(
    () => resolveHudStateAtFrame(sheet, resolvedBeats, frame),
    [sheet, resolvedBeats, frame]
  );

  const audioEnergy = telemetry ? getEnergyAtFrame(telemetry, frame) : 0;
  const hasSpeechWord = telemetry ? getActiveWordAtFrame(telemetry, frame) !== null : false;
  const voiceActive = Boolean(telemetry && (audioEnergy > 0.08 || hasSpeechWord));
  const duckMultiplier = voiceActive ? 0.45 : telemetry ? 0.9 : 1.0;

  return (
    <div
      style={{
        width,
        height,
        position: "relative",
        backgroundColor: sheet.palette.bgDeep,
        overflow: "hidden",
      }}
    >
      {/* Voice narration track */}
      {sheet.inputs.voicePath && (
        <Audio src={resolvePublicAsset(sheet.inputs.voicePath)} volume={1.0} />
      )}

      {/* Ambient bed (looped + ducked under narration) */}
      {sheet.inputs.ambientBedPath && (
        <Loop durationInFrames={Math.round(16 * fps)}>
          <Audio
            src={resolvePublicAsset(sheet.inputs.ambientBedPath)}
            volume={() => (sheet.inputs.ambientBedVolume ?? 0.07) * duckMultiplier}
          />
        </Loop>
      )}

      {/* Optional music bed (looped + ducked under narration) */}
      {sheet.inputs.musicPath && (
        <Loop durationInFrames={Math.round(16 * fps)}>
          <Audio
            src={resolvePublicAsset(sheet.inputs.musicPath)}
            volume={() => (sheet.inputs.musicVolume ?? 0.08) * duckMultiplier}
          />
        </Loop>
      )}

      {/* Deterministic Beat Timeline */}
      {resolvedBeats.map((rb) => {
        const { beat, durationFrames, events } = rb;
        const localFrame = Math.max(0, frame - beat.startFrame);
        const cam = computeCameraTransform(
          beat.camera,
          beat.id,
          localFrame,
          frame,
          durationFrames,
          events
        );

        const eventSfx = events.filter(
          (ev) => ev.action === "sfx" && ev.resolved && typeof ev.payload.assetId === "string"
        );

        return (
          <Sequence
            key={beat.id}
            from={beat.startFrame}
            durationInFrames={durationFrames}
          >
            <StoryTransitionShell
              transitionIn={beat.transitionIn}
              blackoutFrames={beat.blackoutFrames}
              width={width}
            >
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  transformOrigin: "center center",
                  transform: `scale(${cam.zoom.toFixed(4)}) translate3d(${cam.panX.toFixed(2)}px, ${cam.panY.toFixed(2)}px, 0px)`,
                }}
              >
                <Stage25D
                  sheet={sheet}
                  resolvedBeat={rb}
                  hudState={hudState}
                  telemetry={telemetry}
                  globalFrame={frame}
                  beatLocalFrame={localFrame}
                  width={width}
                  height={height}
                  fps={fps}
                  parallaxX={cam.parallaxX}
                  parallaxY={cam.parallaxY}
                />
              </div>
            </StoryTransitionShell>

            {/* Beat-relative static SFX cues */}
            {beat.sfxCues.map((cue, idx) => (
              <Sequence
                key={`${beat.id}-sfx-${idx}`}
                from={cue.frameOffset}
                durationInFrames={Math.max(24, Math.round(fps * 1.1))}
                layout="none"
              >
                <Audio
                  src={resolvePublicAsset(cue.assetId)}
                  volume={Math.max(0, Math.min(1, cue.volume * STORY_SFX_MASTER_GAIN))}
                />
              </Sequence>
            ))}

            {/* Word-triggered / frame-triggered event SFX cues */}
            {eventSfx.map((ev) => {
              const assetId = String(ev.payload.assetId);
              const vol =
                typeof ev.payload.volume === "number" ? ev.payload.volume : 0.9;
              return (
                <Sequence
                  key={`${beat.id}-esfx-${ev.id}`}
                  from={ev.localOffset}
                  durationInFrames={Math.max(24, Math.round(fps * 1.1))}
                  layout="none"
                >
                  <Audio
                    src={resolvePublicAsset(assetId)}
                    volume={Math.max(0, Math.min(1, vol * STORY_SFX_MASTER_GAIN))}
                  />
                </Sequence>
              );
            })}
          </Sequence>
        );
      })}
    </div>
  );
};
