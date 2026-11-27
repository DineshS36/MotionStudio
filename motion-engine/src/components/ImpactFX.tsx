import React, { useId } from "react";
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
 * - 4-6 frame gated SVG <feColorMatrix> + <feOffset> RGB chromatic edge split (zero DOM cloning)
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
  const filterId = `rgb-${useId().replace(/:/g, "")}`;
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
  const splitPx = showChromaticFlash && isImpacting ? 2.4 * flashProgress : 0;
  const applyChromaticFilter = splitPx > 0.2 && Boolean(children);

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
        filter: applyChromaticFilter ? `url(#${filterId})` : undefined,
        ...style,
      }}
    >
      {/* Single-DOM gated SVG RGB channel split filter (active only during 4-6 frame beat) */}
      {applyChromaticFilter && (
        <svg
          width="0"
          height="0"
          style={{ position: "absolute", pointerEvents: "none" }}
        >
          <defs>
            <filter
              id={filterId}
              x="-5%"
              y="-5%"
              width="110%"
              height="110%"
            >
              <feColorMatrix
                in="SourceGraphic"
                type="matrix"
                values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.85 0"
                result="redChannel"
              />
              <feOffset
                in="redChannel"
                dx={(-splitPx).toFixed(2)}
                dy="0"
                result="redShift"
              />
              <feColorMatrix
                in="SourceGraphic"
                type="matrix"
                values="0 0 0 0 0  0 0.75 0 0 0  0 0 1 0 0  0 0 0 0.85 0"
                result="cyanChannel"
              />
              <feOffset
                in="cyanChannel"
                dx={splitPx.toFixed(2)}
                dy="0"
                result="cyanShift"
              />
              <feBlend
                in="redShift"
                in2="cyanShift"
                mode="screen"
                result="rgbFringe"
              />
              <feMerge>
                <feMergeNode in="rgbFringe" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
        </svg>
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
