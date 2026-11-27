import React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { COLOR_WINNER_GOLD } from "../constants";

interface ImpactFXProps {
  /** Scene-relative frame when the impact beat triggers */
  triggerFrame: number;
  /** Duration of peak chromatic impulse (4-6 frames recommended) */
  duration?: number;
  color?: string;
  /** Percentage or pixel X coordinate for shockwave center */
  x?: string | number;
  /** Percentage or pixel Y coordinate for shockwave center */
  y?: string | number;
  ringSize?: number;
  showShockwave?: boolean;
  showChromaticFlash?: boolean;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}

/**
 * Deterministic damped-decay micro camera shake hook for beat frames.
 */
export const useImpactShake = (
  triggerFrame: number,
  amplitude = 6,
  duration = 8
): { x: number; y: number } => {
  const frame = useCurrentFrame();
  const dt = frame - triggerFrame;
  if (dt < 0 || dt >= duration) {
    return { x: 0, y: 0 };
  }

  const decay = Math.exp(-dt * 0.42);
  return {
    x: Math.sin(dt * 3.1) * amplitude * decay,
    y: Math.cos(dt * 3.7) * (amplitude * 0.7) * decay,
  };
};

/**
 * Reusable beat-frame micro-FX:
 * - 4-6 frame deterministic chromatic edge split on wrapped content
 * - Crisp expanding SVG shockwave ring
 */
export const ImpactFX: React.FC<ImpactFXProps> = ({
  triggerFrame,
  duration = 6,
  color = COLOR_WINNER_GOLD,
  x = "50%",
  y = "50%",
  ringSize = 360,
  showShockwave = true,
  showChromaticFlash = true,
  children,
  style,
}) => {
  const frame = useCurrentFrame();
  const dt = frame - triggerFrame;

  // 4-6 frame chromatic split & micro-shake
  const isImpacting = dt >= 0 && dt < duration;
  const flashProgress = isImpacting
    ? interpolate(dt, [0, duration], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;

  const shakeX = isImpacting ? Math.sin(dt * 2.8) * 3.2 * flashProgress : 0;
  const shakeY = isImpacting ? Math.cos(dt * 3.4) * 2.2 * flashProgress : 0;

  // Expanding SVG shockwave ring (16-frame crisp bloom)
  const ringDuration = duration + 12;
  const ringProgress = interpolate(dt, [0, ringDuration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const showRing = showShockwave && dt >= 0 && dt <= ringDuration;
  const ringOpacity = interpolate(ringProgress, [0, 0.15, 1], [0, 0.85, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const currentRadius = interpolate(ringProgress, [0, 1], [18, ringSize / 2]);
  const strokeWidth = interpolate(ringProgress, [0, 1], [5, 0.8]);

  return (
    <div
      style={{
        position: "relative",
        transform: isImpacting
          ? `translate3d(${shakeX.toFixed(2)}px, ${shakeY.toFixed(2)}px, 0px)`
          : undefined,
        ...style,
      }}
    >
      {/* Subtle 2px RGB chromatic edge split echoes during 4-6 frame impulse */}
      {showChromaticFlash && isImpacting && children && (
        <>
          <div
            aria-hidden
            style={{
              position: "absolute",
              inset: 0,
              transform: `translate3d(${(-2.2 * flashProgress).toFixed(2)}px, 0px, 0px)`,
              opacity: 0.35 * flashProgress,
              filter: "drop-shadow(2px 0 0 rgba(79, 139, 255, 0.85))",
              pointerEvents: "none",
            }}
          >
            {children}
          </div>
          <div
            aria-hidden
            style={{
              position: "absolute",
              inset: 0,
              transform: `translate3d(${(2.2 * flashProgress).toFixed(2)}px, 0px, 0px)`,
              opacity: 0.35 * flashProgress,
              filter: "drop-shadow(-2px 0 0 rgba(217, 119, 87, 0.85))",
              pointerEvents: "none",
            }}
          >
            {children}
          </div>
        </>
      )}

      {children}

      {/* Expanding crisp SVG shockwave ring */}
      {showRing && (
        <svg
          width={ringSize}
          height={ringSize}
          viewBox={`0 0 ${ringSize} ${ringSize}`}
          style={{
            position: "absolute",
            left: x,
            top: y,
            transform: "translate(-50%, -50%)",
            pointerEvents: "none",
            zIndex: 40,
            overflow: "visible",
          }}
        >
          <circle
            cx={ringSize / 2}
            cy={ringSize / 2}
            r={currentRadius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            opacity={ringOpacity}
          />
        </svg>
      )}
    </div>
  );
};
