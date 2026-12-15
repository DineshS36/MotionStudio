import React from "react";
import type { StudioTelemetry } from "../../pipeline";
import { FxCaptions } from "../../v2/skills/FxCaptions";
import type { V2ThemePalette } from "../../v2/theme/theme.tokens";
import type {
  ShotSheet,
  StoryCallout,
  StoryLightingMood,
  StoryPropInstance,
} from "../schema/shotSheet.schema";
import {
  resolveStoryActor,
  resolveStoryProp,
  resolveStoryScene,
} from "../assets/global/registry";
import { WeatherOverlay } from "../assets/global/WeatherOverlay";
import {
  ResolvedStoryBeat,
  resolveActorPoseOverridesAtFrame,
} from "./beatResolver";
import { DiegeticHudLayer } from "./DiegeticHudLayer";
import { LightingFxLayer } from "./LightingFxLayer";

interface Stage25DProps {
  sheet: ShotSheet;
  resolvedBeat: ResolvedStoryBeat;
  hudState: Record<string, unknown>;
  telemetry: StudioTelemetry | null;
  globalFrame: number;
  beatLocalFrame: number;
  width: number;
  height: number;
  fps: number;
  parallaxX: number;
  parallaxY: number;
}

function buildCaptionTheme(
  sheet: ShotSheet,
  mood: StoryLightingMood
): V2ThemePalette {
  const activeAccent =
    mood === "red-emergency"
      ? sheet.palette.danger
      : mood === "amber-alert"
        ? sheet.palette.alert
        : sheet.palette.primary;

  return {
    preset: "obsidian-cobalt",
    bg: sheet.palette.bg,
    studioMid: sheet.palette.mid,
    surface: sheet.palette.mid,
    surfaceGlass: "rgba(11, 15, 18, 0.88)",
    surfaceElevated: "rgba(18, 24, 29, 0.94)",
    border: `${activeAccent}66`,
    borderSubtle: "rgba(148, 163, 184, 0.22)",
    primary: activeAccent,
    secondary: activeAccent,
    ice: sheet.palette.text,
    emerald: activeAccent,
    violet: sheet.palette.secondary,
    text: sheet.palette.text,
    textMuted: sheet.palette.textMuted,
    danger: sheet.palette.danger,
    gridLine: "rgba(148, 163, 184, 0.08)",
    isLight: false,
    enforceNoOrange: false,
  };
}

function resolveActiveCallout(
  resolvedBeat: ResolvedStoryBeat,
  globalFrame: number
): { callout?: StoryCallout; localFrame: number } {
  let callout: StoryCallout | undefined = resolvedBeat.beat.callout;
  let localFrame = globalFrame - resolvedBeat.beat.startFrame;

  for (let i = 0; i < resolvedBeat.events.length; i++) {
    const ev = resolvedBeat.events[i];
    if (ev.action === "callout" && ev.resolved && ev.frame <= globalFrame) {
      if (typeof ev.payload.title === "string") {
        callout = {
          title: ev.payload.title,
          eyebrow:
            typeof ev.payload.eyebrow === "string" ? ev.payload.eyebrow : undefined,
          body: typeof ev.payload.body === "string" ? ev.payload.body : undefined,
          tone:
            ev.payload.tone === "info" ||
            ev.payload.tone === "warning" ||
            ev.payload.tone === "danger"
              ? ev.payload.tone
              : "neutral",
          align:
            ev.payload.align === "center" || ev.payload.align === "right"
              ? ev.payload.align
              : "left",
          position:
            ev.payload.position === "center" || ev.payload.position === "bottom"
              ? ev.payload.position
              : "top",
        };
        localFrame = globalFrame - ev.frame;
      }
    }
  }
  return { callout, localFrame: Math.max(0, localFrame) };
}

/**
 * Deterministic 6-layer 2.5D Story Stage:
 * 0:  BG_WORLD (Canvas 2D / SVG scene environment, 0.35x parallax)
 * 10: MID_PROPS (0.7x parallax)
 * 20: ACTORS (1.0x parallax)
 * 30: FG_WEATHER_PROPS (1.2x parallax + Canvas 2D WeatherOverlay)
 * 40: LIGHTING_FX (light cones, blackout shutter, CCTV scanlines, vignette, 12fps grain)
 * 50: DIEGETIC_HUD_CAPTIONS (persistent HUD state machine, callout cards, reusable FxCaptions)
 */
export const Stage25D: React.FC<Stage25DProps> = ({
  sheet,
  resolvedBeat,
  hudState,
  telemetry,
  globalFrame,
  beatLocalFrame,
  width,
  height,
  fps,
  parallaxX,
  parallaxY,
}) => {
  const { beat } = resolvedBeat;
  const mood: StoryLightingMood = beat.lighting?.mood ?? "normal";
  const SceneComp = resolveStoryScene(beat.sceneComponentId);
  const poseOverrides = resolveActorPoseOverridesAtFrame(resolvedBeat, globalFrame);
  const { callout, localFrame: calloutLocalFrame } = resolveActiveCallout(
    resolvedBeat,
    globalFrame
  );

  const renderPropGroup = (items: StoryPropInstance[]) =>
    items.map((prop) => {
      const PropComp = resolveStoryProp(prop.componentId);
      if (!PropComp) return null;
      const pw = Math.round((prop.width ?? 0.16) * width);
      const ph = Math.round((prop.height ?? 0.08) * height);
      return (
        <div
          key={prop.id}
          style={{
            position: "absolute",
            left: Math.round(prop.x * width),
            top: Math.round(prop.y * height),
            transform: "translate(-50%, -50%)",
          }}
        >
          <PropComp
            width={pw}
            height={ph}
            frame={globalFrame}
            fps={fps}
            palette={sheet.palette}
            mood={mood}
            opacity={prop.opacity}
            props={prop.props}
          />
        </div>
      );
    });

  const bgProps = beat.props.filter((p) => p.layer === "bg");
  const midProps = beat.props.filter((p) => p.layer === "mid");
  const fgProps = beat.props.filter((p) => p.layer === "fg");

  const isVertical = sheet.meta.aspectRatio === "9:16";
  const captionRect = isVertical
    ? {
        x: Math.round(width * 0.08),
        y: Math.round(height * 0.72) - 150,
        width: Math.round(width * 0.84),
        height: 150,
      }
    : {
        x: Math.round(width * 0.14),
        y: Math.round(height * 0.81),
        width: Math.round(width * 0.72),
        height: Math.round(height * 0.12),
      };

  const captionTheme = buildCaptionTheme(sheet, mood);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: sheet.palette.bgDeep,
        overflow: "hidden",
      }}
    >
      {/* Layer 0: BG_WORLD (0.35x parallax) */}
      <div
        style={{
          position: "absolute",
          inset: -24,
          zIndex: 0,
          transform: `translate3d(${(parallaxX * 0.35).toFixed(2)}px, ${(parallaxY * 0.35).toFixed(2)}px, 0px)`,
        }}
      >
        {SceneComp && (
          <SceneComp
            width={width + 48}
            height={height + 48}
            frame={globalFrame}
            fps={fps}
            beatId={beat.id}
            aspectRatio={sheet.meta.aspectRatio}
            palette={sheet.palette}
            mood={mood}
            sceneProps={beat.sceneProps}
          />
        )}
        {renderPropGroup(bgProps)}
      </div>

      {/* Layer 10: MID_PROPS (0.7x parallax) */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 10,
          pointerEvents: "none",
          transform: `translate3d(${(parallaxX * 0.7).toFixed(2)}px, ${(parallaxY * 0.7).toFixed(2)}px, 0px)`,
        }}
      >
        {renderPropGroup(midProps)}
      </div>

      {/* Layer 20: ACTORS (1.0x parallax) */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 20,
          pointerEvents: "none",
          transform: `translate3d(${parallaxX.toFixed(2)}px, ${parallaxY.toFixed(2)}px, 0px)`,
        }}
      >
        {beat.actors.map((actor) => {
          const ActorComp = resolveStoryActor(actor.componentId);
          if (!ActorComp) return null;
          const activePose = poseOverrides[actor.id] ?? actor.pose;
          return (
            <div
              key={actor.id}
              style={{
                position: "absolute",
                left: Math.round(actor.x * width),
                top: Math.round(actor.y * height),
              }}
            >
              <ActorComp
                frame={globalFrame}
                fps={fps}
                pose={activePose}
                gaze={actor.gaze}
                flipX={actor.flipX}
                scale={actor.scale}
                opacity={actor.opacity}
                palette={sheet.palette}
                mood={mood}
                props={actor.props}
              />
            </div>
          );
        })}
      </div>

      {/* Layer 30: FG_WEATHER_PROPS (1.2x parallax + Canvas 2D weather) */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 30,
          pointerEvents: "none",
          transform: `translate3d(${(parallaxX * 1.2).toFixed(2)}px, ${(parallaxY * 1.2).toFixed(2)}px, 0px)`,
        }}
      >
        {renderPropGroup(fgProps)}
        <WeatherOverlay
          width={width}
          height={height}
          frame={globalFrame}
          fps={fps}
          beatId={beat.id}
          weather={beat.weather}
          palette={sheet.palette}
        />
      </div>

      {/* Layer 40: LIGHTING_FX */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 40,
          pointerEvents: "none",
        }}
      >
        <LightingFxLayer
          width={width}
          height={height}
          globalFrame={globalFrame}
          fps={fps}
          beatId={beat.id}
          lighting={beat.lighting}
          palette={sheet.palette}
          blackoutFrame={resolvedBeat.blackoutFrame}
          events={resolvedBeat.events}
        />
      </div>

      {/* Layer 50: DIEGETIC_HUD_CAPTIONS */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 50,
          pointerEvents: "none",
        }}
      >
        <DiegeticHudLayer
          hudSkin={sheet.hudSkin}
          hudState={hudState}
          callout={callout}
          calloutLocalFrame={calloutLocalFrame}
          palette={sheet.palette}
          aspectRatio={sheet.meta.aspectRatio}
          width={width}
          height={height}
          globalFrame={globalFrame}
          fps={fps}
        />
        {sheet.captions.enabled &&
          (beat.captionOverride?.showCaptions ?? true) &&
          telemetry && (
          <FxCaptions
            telemetry={telemetry}
            captionRect={captionRect}
            styleVariant={sheet.captions.style}
            maxWordsPerBeat={sheet.captions.maxWordsPerBeat}
            theme={captionTheme}
            globalFrame={globalFrame}
          />
        )}
      </div>

      {/* Unused beatLocalFrame hook kept explicit for future layer entrances */}
      {beatLocalFrame < 0 ? null : null}
    </div>
  );
};
