import React from "react";
import { interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { useMotionConfig } from "../context/MotionConfigContext";
import {
  STUDIO_COLORS,
  STUDIO_FONTS,
  STUDIO_SAFE_MARGIN,
  STUDIO_VIDEO_HEIGHT,
  STUDIO_VIDEO_WIDTH,
} from "../tokens";

interface DustMote {
  id: number;
  x: number;
  y: number;
  size: number;
  speedY: number;
  speedX: number;
  baseOpacity: number;
  phase: number;
}

const DUST_MOTES: DustMote[] = Array.from({ length: 28 }).map((_, i) => ({
  id: i,
  x: random(`dust-x-${i}`) * STUDIO_VIDEO_WIDTH,
  y: random(`dust-y-${i}`) * STUDIO_VIDEO_HEIGHT,
  size: 1.5 + random(`dust-s-${i}`) * 2.5,
  speedY: 0.25 + random(`dust-sy-${i}`) * 0.55,
  speedX: (random(`dust-sx-${i}`) - 0.5) * 0.3,
  baseOpacity: 0.14 + random(`dust-o-${i}`) * 0.26,
  phase: random(`dust-p-${i}`) * Math.PI * 2,
}));

interface BackgroundGridProps {
  leftGlowColor?: string;
  rightGlowColor?: string;
  safeMargin?: number;
}

export const BackgroundGrid: React.FC<BackgroundGridProps> = ({
  leftGlowColor,
  rightGlowColor,
  safeMargin = STUDIO_SAFE_MARGIN,
}) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { cameraIntensity, themePalette } = useMotionConfig();

  const leftColor = leftGlowColor ?? themePalette.leftAccent;
  const rightColor = rightGlowColor ?? themePalette.rightAccent;

  const gridOffsetY = (frame * 0.45) % 60;
  const gridOffsetX = (frame * 0.22) % 60;
  const perspectiveShiftX = Math.sin(frame * 0.018) * 18 * cameraIntensity;
  const perspectiveShiftY = Math.cos(frame * 0.014) * 12 * cameraIntensity;

  const focalX = interpolate(Math.sin(frame * 0.015), [-1, 1], [35, 65]);
  const pulseLeft = interpolate(Math.sin(frame * 0.04), [-1, 1], [0.16, 0.26]);
  const pulseRight = interpolate(
    Math.cos(frame * 0.04),
    [-1, 1],
    [0.13, 0.22]
  );

  const timeSec = (frame / fps).toFixed(1);

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        backgroundColor: STUDIO_COLORS.bg,
        overflow: "hidden",
        zIndex: 0,
        pointerEvents: "none",
      }}
    >
      {/* Left Ambient Glow */}
      <div
        style={{
          position: "absolute",
          top: "5%",
          left: "-12%",
          width: 960,
          height: 960,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${leftColor} 0%, rgba(79, 139, 255, 0.14) 35%, rgba(79, 139, 255, 0) 70%)`,
          opacity: pulseLeft,
          transform: `translate3d(${(perspectiveShiftX * 0.4).toFixed(1)}px, ${(perspectiveShiftY * 0.4).toFixed(1)}px, 0px)`,
        }}
      />

      {/* Right Ambient Glow */}
      <div
        style={{
          position: "absolute",
          bottom: "5%",
          right: "-12%",
          width: 960,
          height: 960,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${rightColor} 0%, rgba(217, 119, 87, 0.14) 35%, rgba(217, 119, 87, 0) 70%)`,
          opacity: pulseRight,
          transform: `translate3d(${(-perspectiveShiftX * 0.4).toFixed(1)}px, ${(-perspectiveShiftY * 0.4).toFixed(1)}px, 0px)`,
        }}
      />

      {/* Depth-Reactive Perspective Grid Plane (overscanned for tilt safety) */}
      <div
        style={{
          position: "absolute",
          inset: "-22%",
          perspective: 900,
          transform: `translate3d(${(-perspectiveShiftX * 0.6).toFixed(1)}px, ${(-perspectiveShiftY * 0.6).toFixed(1)}px, 0px) scale(1.12)`,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `
              linear-gradient(to right, ${themePalette.gridLine} 1px, transparent 1px),
              linear-gradient(to bottom, ${themePalette.gridLine} 1px, transparent 1px)
            `,
            backgroundSize: "60px 60px",
            transform: `rotateX(8deg) translate3d(${gridOffsetX.toFixed(2)}px, ${gridOffsetY.toFixed(2)}px, 0px)`,
            transformOrigin: "center center",
          }}
        />
      </div>

      {/* Intersection Micro-Dots */}
      <div
        style={{
          position: "absolute",
          inset: -60,
          backgroundImage:
            "radial-gradient(rgba(255, 255, 255, 0.12) 1px, transparent 1px)",
          backgroundSize: "120px 120px",
          opacity: 0.55,
          transform: `translate3d(${(gridOffsetX * 0.5).toFixed(1)}px, ${(gridOffsetY * 0.5).toFixed(1)}px, 0px)`,
        }}
      />

      {/* Deterministic Procedural Particle Dust */}
      {DUST_MOTES.map((mote) => {
        const mx =
          ((mote.x + frame * mote.speedX + perspectiveShiftX * 0.35) % width +
            width) %
          width;
        const my =
          ((mote.y - frame * mote.speedY + perspectiveShiftY * 0.35) % height +
            height) %
          height;
        const twinkle =
          mote.baseOpacity *
          interpolate(
            Math.sin(frame * 0.05 + mote.phase),
            [-1, 1],
            [0.5, 1.0]
          );

        return (
          <div
            key={mote.id}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: mote.size,
              height: mote.size,
              borderRadius: "50%",
              backgroundColor:
                mote.id % 3 === 0
                  ? leftColor
                  : mote.id % 3 === 1
                    ? rightColor
                    : "#FFFFFF",
              opacity: twinkle,
              transform: `translate3d(${mx.toFixed(1)}px, ${my.toFixed(1)}px, 0px)`,
            }}
          />
        );
      })}

      {/* Safe Margin Corner Brackets */}
      <div
        style={{
          position: "absolute",
          top: safeMargin,
          left: safeMargin,
          width: 16,
          height: 16,
          borderTop: "1.5px solid rgba(255, 255, 255, 0.2)",
          borderLeft: "1.5px solid rgba(255, 255, 255, 0.2)",
        }}
      />
      <div
        style={{
          position: "absolute",
          top: safeMargin,
          right: safeMargin,
          width: 16,
          height: 16,
          borderTop: "1.5px solid rgba(255, 255, 255, 0.2)",
          borderRight: "1.5px solid rgba(255, 255, 255, 0.2)",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: safeMargin,
          left: safeMargin,
          width: 16,
          height: 16,
          borderBottom: "1.5px solid rgba(255, 255, 255, 0.2)",
          borderLeft: "1.5px solid rgba(255, 255, 255, 0.2)",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: safeMargin,
          right: safeMargin,
          width: 16,
          height: 16,
          borderBottom: "1.5px solid rgba(255, 255, 255, 0.2)",
          borderRight: "1.5px solid rgba(255, 255, 255, 0.2)",
        }}
      />

      {/* Coordinate Telemetry Ticks */}
      <div
        style={{
          position: "absolute",
          top: safeMargin - 26,
          left: safeMargin,
          fontFamily: STUDIO_FONTS.mono,
          fontSize: 10,
          letterSpacing: "0.14em",
          color: "rgba(255, 255, 255, 0.24)",
        }}
      >
        MOTION.RIG // T+{timeSec}S // FR.{String(frame).padStart(4, "0")}
      </div>
      <div
        style={{
          position: "absolute",
          bottom: safeMargin - 26,
          right: safeMargin,
          fontFamily: STUDIO_FONTS.mono,
          fontSize: 10,
          letterSpacing: "0.14em",
          color: "rgba(255, 255, 255, 0.24)",
        }}
      >
        XY [{(gridOffsetX * 1.4).toFixed(0)},{(gridOffsetY * 1.4).toFixed(0)}] // FOCAL {focalX.toFixed(0)}%
      </div>

      {/* Focal-Aware Vignette */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(circle at ${focalX.toFixed(1)}% 50%, transparent 42%, rgba(11, 13, 18, 0.82) 100%)`,
        }}
      />
    </div>
  );
};
