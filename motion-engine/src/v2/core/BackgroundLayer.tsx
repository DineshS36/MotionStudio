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

  const gridShiftX = (frame * 0.35) % 64;
  const gridShiftY = (frame * 0.55) % 64;
  const glowPulse = 0.16 + audioEnergy * 0.12 + Math.sin(frame * 0.05) * 0.04;
  const effectiveBlurPx = Math.min(background.blurPx ?? 10, 10);
  const showCutoutRimGlow =
    subjectMode === "cutout" &&
    (background.mode === "cyber-grid" || background.mode === "studio-dark");
  const rimCenterX = faceBBox
    ? (faceBBox.x + faceBBox.width * 0.5) * 100
    : height > width
      ? 50
      : 65;
  const rimCenterY = faceBBox
    ? (faceBBox.y + faceBBox.height * 0.55) * 100
    : 44;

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
          <div
            style={{
              position: "absolute",
              inset: 0,
              filter:
                background.mode === "blur-bokeh"
                  ? `blur(${effectiveBlurPx}px) brightness(0.42) saturate(0.72)`
                  : undefined,
              transform: background.mode === "blur-bokeh" ? "none" : undefined,
            }}
          >
            {videoOverlay}
          </div>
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
              background: `radial-gradient(circle, ${activePalette.primary}44 0%, transparent 68%)`,
              opacity: glowPulse,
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
              background: `radial-gradient(circle, ${activePalette.violet}44 0%, transparent 68%)`,
              opacity: glowPulse * 0.9,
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

      {/* Subtle Studio Rim Glow behind head/shoulders on dark cutout scenes */}
      {showCutoutRimGlow && (
        <>
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(ellipse 46% 38% at ${rimCenterX.toFixed(1)}% ${rimCenterY.toFixed(1)}%, ${activePalette.primary}40 0%, ${activePalette.violet}22 44%, rgba(7, 9, 14, 0) 76%)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(ellipse 56% 28% at ${rimCenterX.toFixed(1)}% ${Math.min(84, rimCenterY + 18).toFixed(1)}%, ${activePalette.violet}28 0%, rgba(7, 9, 14, 0) 72%)`,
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
                      ? activePalette.emerald
                      : "#FFFFFF",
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
      {!isContrast && (background.vignette ?? 0.65) > 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(circle at 50% 45%, transparent 40%, rgba(7, 9, 14, ${(background.vignette ?? 0.65).toFixed(2)}) 100%)`,
          }}
        />
      )}
    </div>
  );
};
