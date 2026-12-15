import React, { useId } from "react";
import { interpolate, random } from "remotion";
import type { StoryLighting, StoryPalette } from "../schema/shotSheet.schema";
import type { ResolvedStoryEvent } from "./beatResolver";

interface LightingFxLayerProps {
  width: number;
  height: number;
  globalFrame: number;
  fps: number;
  beatId: string;
  lighting?: StoryLighting;
  palette: StoryPalette;
  blackoutFrame: number | null;
  events: readonly ResolvedStoryEvent[];
}

function getMoodTint(
  mood: StoryLighting["mood"],
  palette: StoryPalette
): { overlay: string; coneDefault: string; vignetteRgb: string } {
  switch (mood) {
    case "amber-alert":
      return {
        overlay: "rgba(245, 158, 11, 0.14)",
        coneDefault: palette.alert,
        vignetteRgb: "12, 9, 4",
      };
    case "red-emergency":
      return {
        overlay: "rgba(239, 68, 68, 0.16)",
        coneDefault: palette.danger,
        vignetteRgb: "14, 4, 4",
      };
    case "cold-fluorescent":
      return {
        overlay: "rgba(148, 163, 184, 0.06)",
        coneDefault: "#CBD5E1",
        vignetteRgb: "6, 8, 10",
      };
    case "blackout":
      return {
        overlay: "rgba(2, 3, 5, 0.84)",
        coneDefault: palette.secondary,
        vignetteRgb: "0, 0, 0",
      };
    default:
      return {
        overlay: "rgba(0, 0, 0, 0)",
        coneDefault: palette.primary,
        vignetteRgb: "6, 8, 10",
      };
  }
}

export const LightingFxLayer: React.FC<LightingFxLayerProps> = ({
  width,
  height,
  globalFrame,
  fps,
  beatId,
  lighting,
  palette,
  blackoutFrame,
  events,
}) => {
  const grainFilterId = `storygrain-${useId().replace(/:/g, "")}`;
  const cfg: StoryLighting = lighting ?? {
    mood: "normal",
    cones: [],
    cctv: false,
    scanlineOpacity: 0.1,
    vignette: 0.65,
    grainOpacity: 0.06,
    flickerIntensity: 0,
    blackoutDurationFrames: 10,
  };

  const moodMeta = getMoodTint(cfg.mood, palette);
  // Step grain seed at ~12fps for classic film texture without distracting buzz
  const grainStep = Math.floor(globalFrame / Math.max(1, Math.round(fps / 12)));
  const flickerWave =
    cfg.flickerIntensity > 0
      ? (random(`story-flicker-${beatId}-${grainStep}`) - 0.5) *
        2 *
        cfg.flickerIntensity
      : 0;
  const moodFlickerBase = Math.max(0, Math.min(0.45, flickerWave * 0.22));
  let moodFlickerDim = moodFlickerBase;

  // Blackout shutter from lighting.blackoutAt OR explicit "blackout" event
  let blackoutOpacity = cfg.mood === "blackout" ? 0.78 : 0;
  if (blackoutFrame !== null) {
    const dt = globalFrame - blackoutFrame;
    const dur = Math.max(2, cfg.blackoutDurationFrames ?? 10);
    if (dt >= 0 && dt < dur) {
      blackoutOpacity = Math.max(
        blackoutOpacity,
        interpolate(dt, [0, 1, dur - 2, dur], [0.94, 0.96, 0.9, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      );
    }
  }
  let flashOpacity = 0;
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (!ev.resolved) continue;
    const dt = globalFrame - ev.frame;
    if (ev.action === "blackout") {
      const dur =
        typeof ev.payload.durationFrames === "number"
          ? Math.max(2, ev.payload.durationFrames)
          : 10;
      if (dt >= 0 && dt < dur) {
        blackoutOpacity = Math.max(
          blackoutOpacity,
          interpolate(dt, [0, 1, dur - 2, dur], [0.92, 0.96, 0.88, 0], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        );
      }
    } else if (ev.action === "light-flicker") {
      const dur =
        typeof ev.payload.durationFrames === "number"
          ? Math.max(2, ev.payload.durationFrames)
          : 14;
      const intensity =
        typeof ev.payload.intensity === "number"
          ? Math.max(0, Math.min(1, ev.payload.intensity))
          : 0.8;
      if (dt >= 0 && dt < dur) {
        const decay = 1 - dt / dur;
        const burst = random(`ev-flicker-${ev.id}-${grainStep}`) * 0.72 * intensity * decay;
        moodFlickerDim = Math.max(moodFlickerDim, Math.min(0.75, burst));
      }
    } else if (ev.action === "flash" && dt >= 0 && dt < 6) {
      flashOpacity = Math.max(
        flashOpacity,
        interpolate(dt, [0, 5], [0.72, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      );
    }
  }

  // Deterministic CCTV timecode (ES2015-safe two-digit padding)
  const pad2 = (n: number): string => (n < 10 ? `0${n}` : String(n));
  const totalSec = Math.floor(globalFrame / Math.max(1, fps));
  const mm = pad2(Math.floor(totalSec / 60));
  const ss = pad2(totalSec % 60);
  const ff = pad2(globalFrame % Math.max(1, fps));
  const recOn = Math.floor(globalFrame / Math.max(1, Math.round(fps * 0.6))) % 2 === 0;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      {/* Mood color wash */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundColor: moodMeta.overlay,
        }}
      />

      {/* Volumetric light cones */}
      {cfg.cones.map((cone, idx) => {
        const cx = cone.x * width;
        const cy = cone.y * height;
        const cw = cone.width * width;
        const ch = cone.height * height;
        const col = cone.color ?? moodMeta.coneDefault;
        const coneFlicker = cone.flicker
          ? 0.72 + random(`cone-${beatId}-${idx}-${grainStep}`) * 0.42
          : 1;
        const op = Math.max(0, Math.min(1, cone.opacity * coneFlicker));
        const topSpread = cw * 0.14;
        const poly = `${(cx - topSpread).toFixed(1)},${cy.toFixed(1)} ${(cx + topSpread).toFixed(1)},${cy.toFixed(1)} ${(cx + cw * 0.5).toFixed(1)},${(cy + ch).toFixed(1)} ${(cx - cw * 0.5).toFixed(1)},${(cy + ch).toFixed(1)}`;
        return (
          <svg
            key={`cone-${idx}`}
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            style={{ position: "absolute", inset: 0 }}
          >
            <defs>
              <linearGradient
                id={`cone-grad-${grainFilterId}-${idx}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={col} stopOpacity={op} />
                <stop offset="70%" stopColor={col} stopOpacity={op * 0.25} />
                <stop offset="100%" stopColor={col} stopOpacity={0} />
              </linearGradient>
            </defs>
            <polygon
              points={poly}
              fill={`url(#cone-grad-${grainFilterId}-${idx})`}
            />
          </svg>
        );
      })}

      {/* Flicker dim pulse */}
      {moodFlickerDim > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: `rgba(0, 0, 0, ${moodFlickerDim.toFixed(3)})`,
          }}
        />
      )}

      {/* CCTV scanlines & corner REC stamp */}
      {cfg.cctv && (
        <>
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `repeating-linear-gradient(to bottom, rgba(0, 0, 0, ${cfg.scanlineOpacity.toFixed(2)}) 0px, rgba(0, 0, 0, ${cfg.scanlineOpacity.toFixed(2)}) 2px, transparent 2px, transparent 6px)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              right: Math.round(width * (height > width ? 0.055 : 0.045)),
              ...(height > width
                ? { top: Math.round(height * 0.163) }
                : { bottom: Math.round(height * 0.045) }),
              display: "flex",
              alignItems: "center",
              gap: 10,
              fontFamily: "JetBrains Mono, monospace",
              fontSize: width > height ? 18 : 20,
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: palette.text,
              opacity: 0.78,
              textShadow: "0 2px 8px rgba(0,0,0,0.85)",
            }}
          >
            <span
              style={{
                width: 11,
                height: 11,
                borderRadius: "50%",
                backgroundColor: recOn ? palette.danger : "transparent",
                border: `2px solid ${palette.danger}`,
              }}
            />
            <span>{`REC ${mm}:${ss}:${ff}`}</span>
          </div>
        </>
      )}

      {/* Atmospheric Vignette */}
      {cfg.vignette > 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(ellipse at 50% 48%, transparent 36%, rgba(${moodMeta.vignetteRgb}, ${Math.min(0.95, cfg.vignette).toFixed(2)}) 100%)`,
          }}
        />
      )}

      {/* 12fps Seeded Film Grain */}
      {cfg.grainOpacity > 0 && (
        <svg
          width="100%"
          height="100%"
          style={{
            position: "absolute",
            inset: 0,
            opacity: cfg.grainOpacity,
          }}
        >
          <defs>
            <filter id={grainFilterId}>
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.78"
                numOctaves={2}
                seed={10 + (grainStep % 97)}
              />
            </filter>
          </defs>
          <rect width="100%" height="100%" filter={`url(#${grainFilterId})`} />
        </svg>
      )}

      {/* Blackout shutter */}
      {blackoutOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: `rgba(2, 3, 5, ${blackoutOpacity.toFixed(3)})`,
          }}
        />
      )}

      {/* Event flash */}
      {flashOpacity > 0.01 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: `rgba(241, 245, 249, ${flashOpacity.toFixed(3)})`,
          }}
        />
      )}
    </div>
  );
};
