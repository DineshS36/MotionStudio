import React, { useId } from "react";
import { interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import type { NormalizedRect, SceneBlock } from "../schema/sceneManifest.schema";
import { V2ThemePalette, V2_THEME_PRESETS } from "../theme/theme.tokens";

interface BackgroundLayerProps {
  background: SceneBlock["background"];
  theme: V2ThemePalette;
  audioEnergy?: number;
  videoOverlay?: React.ReactNode;
  subjectMode?: "full" | "cutout" | "hidden";
  faceBBox?: NormalizedRect | null;
}

interface CyberParticle {
  id: number;
  xNorm: number;
  yNorm: number;
  size: number;
  speedY: number;
  phase: number;
  opacity: number;
}

const CYBER_PARTICLES: readonly CyberParticle[] = Array.from({ length: 24 }).map(
  (_, i) => ({
    id: i,
    xNorm: random(`v2-p-x-${i}`),
    yNorm: random(`v2-p-y-${i}`),
    size: 1.5 + random(`v2-p-s-${i}`) * 2.4,
    speedY: 0.4 + random(`v2-p-v-${i}`) * 0.8,
    phase: random(`v2-p-p-${i}`) * Math.PI * 2,
    opacity: 0.14 + random(`v2-p-o-${i}`) * 0.28,
  })
);

export const BackgroundLayer: React.FC<BackgroundLayerProps> = ({
  background,
  theme,
  audioEnergy = 0,
  videoOverlay,
  subjectMode,
  faceBBox,
}) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const grainFilterId = `v2grain-${useId().replace(/:/g, "")}`;

  const isContrast = background.mode === "contrast-cut";
  const activePalette = isContrast
    ? V2_THEME_PRESETS["slate-contrast"]
    : theme;
  const isCobalt = activePalette.preset === "obsidian-cobalt";
  const edgeRgb = isCobalt ? "14, 17, 23" : "7, 9, 14";

  const gridShiftX = (frame * 0.35) % 64;
  const gridShiftY = (frame * 0.55) % 64;
  const glowPulse = 0.16 + audioEnergy * 0.12 + Math.sin(frame * 0.05) * 0.04;
  const isCutoutBlur =
    background.mode === "blur-bokeh" && subjectMode === "cutout";
  const effectiveBlurPx = isCutoutBlur ? 14 : Math.min(background.blurPx ?? 14, 24);
  const showCutoutRimGlow =
    subjectMode === "cutout" &&
    (background.mode === "cyber-grid" || background.mode === "studio-dark");
  const rimCenterX = faceBBox
    ? (faceBBox.x + faceBBox.width * 0.5) * 100
    : height > width
      ? 50
      : 65;
  const torsoCenterY = faceBBox
    ? Math.min(72, (faceBBox.y + faceBBox.height * 1.15) * 100)
    : height > width
      ? 54
      : 50;
  const vignetteStrength = isCobalt
    ? Math.min(0.68, (background.vignette ?? 0.55) * 0.78)
    : background.vignette ?? 0.65;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 0,
        backgroundColor: activePalette.bg,
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      {/* Source video as BG plane aligned 1:1 with FG subject when original or blur-bokeh */}
      {videoOverlay &&
        (background.mode === "original" || background.mode === "blur-bokeh") && (
          <>
            <div
              style={{
                position: "absolute",
                inset: 0,
                filter:
                  background.mode === "blur-bokeh"
                    ? isCutoutBlur
                      ? "blur(14px) brightness(0.38) saturate(0.35)"
                      : `blur(${effectiveBlurPx}px) brightness(0.42) saturate(0.72)`
                    : undefined,
                transform: background.mode === "blur-bokeh" ? "none" : undefined,
              }}
            >
              {videoOverlay}
            </div>
            {isCutoutBlur && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  backgroundColor: "rgba(14, 17, 23, 0.35)",
                }}
              />
            )}
          </>
        )}

      {/* Ambient radial blooms */}
      {!isContrast && background.mode !== "original" && (
        <>
          <div
            style={{
              position: "absolute",
              top: "-10%",
              left: "-15%",
              width: Math.round(width * 0.85),
              height: Math.round(width * 0.85),
              borderRadius: "50%",
              background: isCobalt
                ? `radial-gradient(circle, ${activePalette.primary}38 0%, transparent 68%)`
                : `radial-gradient(circle, ${activePalette.primary}44 0%, transparent 68%)`,
              opacity: isCobalt ? glowPulse * 0.58 : glowPulse,
            }}
          />
          <div
            style={{
              position: "absolute",
              bottom: "-12%",
              right: "-15%",
              width: Math.round(width * 0.85),
              height: Math.round(width * 0.85),
              borderRadius: "50%",
              background: isCobalt
                ? "radial-gradient(circle, #1E293B99 0%, transparent 70%)"
                : `radial-gradient(circle, ${activePalette.violet}44 0%, transparent 68%)`,
              opacity: isCobalt ? glowPulse * 0.72 : glowPulse * 0.9,
            }}
          />
        </>
      )}

      {/* Perspective Cyber Grid */}
      {(background.mode === "cyber-grid" || background.mode === "contrast-cut") && (
        <div
          style={{
            position: "absolute",
            inset: "-20%",
            backgroundImage: `
              linear-gradient(to right, ${activePalette.gridLine} 1px, transparent 1px),
              linear-gradient(to bottom, ${activePalette.gridLine} 1px, transparent 1px)
            `,
            backgroundSize: "64px 64px",
            transform: `translate3d(${gridShiftX.toFixed(1)}px, ${gridShiftY.toFixed(1)}px, 0px)`,
          }}
        />
      )}

      {/* Wide Studio Key Backdrop & Rim Separation behind upper torso & shoulders */}
      {showCutoutRimGlow && (
        <>
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: isCobalt
                ? `radial-gradient(ellipse 96% 58% at ${rimCenterX.toFixed(1)}% ${torsoCenterY.toFixed(1)}%, #1E293B 0%, ${activePalette.studioMid ?? "#182030"} 42%, rgba(${edgeRgb}, 0) 82%)`
                : `radial-gradient(ellipse 88% 54% at ${rimCenterX.toFixed(1)}% ${torsoCenterY.toFixed(1)}%, ${activePalette.primary}38 0%, ${activePalette.violet}20 44%, rgba(${edgeRgb}, 0) 78%)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: isCobalt
                ? `radial-gradient(ellipse 74% 42% at ${rimCenterX.toFixed(1)}% ${Math.max(24, torsoCenterY - 4).toFixed(1)}%, rgba(59, 130, 246, 0.20) 0%, rgba(56, 189, 248, 0.11) 42%, rgba(${edgeRgb}, 0) 76%)`
                : `radial-gradient(ellipse 76% 36% at ${rimCenterX.toFixed(1)}% ${Math.min(82, torsoCenterY + 12).toFixed(1)}%, ${activePalette.violet}26 0%, rgba(${edgeRgb}, 0) 74%)`,
            }}
          />
        </>
      )}

      {/* Deterministic Seeded Particle Dust */}
      {!isContrast &&
        background.mode !== "original" &&
        CYBER_PARTICLES.map((p) => {
          const px = p.xNorm * width;
          const py = ((p.yNorm * height - frame * p.speedY) % height + height) % height;
          const op =
            p.opacity *
            (isCobalt ? 0.6 : 1) *
            interpolate(Math.sin(frame * 0.05 + p.phase), [-1, 1], [0.45, 1.0]);

          return (
            <div
              key={p.id}
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: p.size,
                height: p.size,
                borderRadius: "50%",
                backgroundColor:
                  p.id % 3 === 0
                    ? activePalette.primary
                    : p.id % 3 === 1
                      ? activePalette.secondary ?? activePalette.emerald
                      : activePalette.ice ?? "#FFFFFF",
                opacity: op,
                transform: `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0px)`,
              }}
            />
          );
        })}

      {/* Procedural SVG Noise Grain Overlay */}
      {background.mode !== "original" && (
        <svg
          width="100%"
          height="100%"
          style={{
            position: "absolute",
            inset: 0,
            opacity: isContrast ? 0.035 : 0.05,
          }}
        >
          <defs>
            <filter id={grainFilterId}>
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.82"
                numOctaves={2}
                seed={17}
              />
            </filter>
          </defs>
          <rect width="100%" height="100%" filter={`url(#${grainFilterId})`} />
        </svg>
      )}

      {/* Edge Vignette */}
      {!isContrast && vignetteStrength > 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(circle at 50% 45%, transparent ${isCobalt ? 46 : 40}%, rgba(${edgeRgb}, ${vignetteStrength.toFixed(2)}) 100%)`,
          }}
        />
      )}
    </div>
  );
};
