import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  COLOR_WINNER_GOLD,
  COLOR_WINNER_GOLD_GLOW,
  FONT_HEADLINE,
  FONT_MONO,
} from "../constants";
import { Counter } from "./Counter";
import { SourceBadge } from "./SourceBadge";
import { useCameraContext } from "./VirtualCamera";

interface BarProps {
  label: string;
  sublabel?: string;
  value: number;
  maxValue: number;
  decimals?: number;
  unit?: string;
  isWinner: boolean;
  barColor: string;
  gradientColors?: [string, string];
  delay?: number;
  duration?: number;
  modelSide?: "left" | "right";
  source: string;
  height?: number;
  /** Optional rival peak value used to trigger an animated delta callout pill upon overtaking */
  rivalValue?: number;
  deltaLabel?: string;
}

const computeEasedProgress = (
  frame: number,
  startFrame: number,
  duration: number
): number => {
  const raw = interpolate(frame, [startFrame, startFrame + duration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return raw === 1 ? 1 : 1 - Math.pow(2, -10 * raw);
};

export const Bar: React.FC<BarProps> = ({
  label,
  sublabel,
  value,
  maxValue,
  decimals = 0,
  unit = "",
  isWinner,
  barColor,
  gradientColors,
  delay = 10,
  duration = 45,
  source,
  height = 68,
  rivalValue,
  deltaLabel,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { tiltY, tiltX, progress: camProgress } = useCameraContext();

  // Entrance spring for label and container
  const entranceSpring = spring({
    frame: frame - delay,
    fps,
    config: {
      damping: 14,
      mass: 0.8,
      stiffness: 120,
    },
  });

  const entranceOpacity = interpolate(entranceSpring, [0, 1], [0, 1]);
  const entranceTranslateY = interpolate(entranceSpring, [0, 1], [30, 0]);

  const barStart = delay + 10;
  const easedProgress = computeEasedProgress(frame, barStart, duration);
  const prevEasedProgress = computeEasedProgress(
    Math.max(0, frame - 1),
    barStart,
    duration
  );
  const barVelocity = Math.max(0, easedProgress - prevEasedProgress);

  const targetPercent = Math.min(100, Math.max(0, (value / maxValue) * 100));
  const fillPercentage = targetPercent * easedProgress;

  // Flash gold when growth finishes if winner
  const flashStart = barStart + duration;
  const flashSpring = spring({
    frame: frame - flashStart,
    fps,
    config: { damping: 15, mass: 0.5, stiffness: 160 },
  });

  const goldFlashOpacity = isWinner
    ? interpolate(flashSpring, [0, 0.4, 1], [0, 0.9, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;

  // Loser dims to 60% opacity deterministically after race finishes
  const loserDimProgress = interpolate(
    frame,
    [flashStart, flashStart + 20],
    [1.0, 0.6],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const containerOpacity = isWinner ? 1.0 : loserDimProgress;

  // Animated delta callout pill springs in once winning bar crosses rival's peak value
  let deltaCrossFrame = flashStart;
  if (isWinner && rivalValue !== undefined && value > rivalValue) {
    const ratio = rivalValue / value;
    const rawCross = -Math.log2(Math.max(0.0001, 1 - ratio)) / 10;
    deltaCrossFrame = Math.round(
      barStart + Math.min(1, Math.max(0, rawCross)) * duration
    );
  }
  const showDeltaPill =
    isWinner &&
    (rivalValue !== undefined || deltaLabel !== undefined) &&
    frame >= deltaCrossFrame;
  const deltaSpring = spring({
    frame: frame - deltaCrossFrame,
    fps,
    config: { damping: 12, mass: 0.5, stiffness: 200 },
  });
  const deltaScale = interpolate(deltaSpring, [0, 1], [0.6, 1]);
  const deltaOpacity = interpolate(deltaSpring, [0, 1], [0, 1]);
  const computedDeltaText =
    deltaLabel ??
    (rivalValue !== undefined
      ? `+${(value - rivalValue).toFixed(decimals)}${unit} LEAD`
      : "");

  // Dynamic diagonal specular sheen driven by CameraContext tilt & bar velocity
  const sheenAngle = 108 + tiltY * 2.2 - tiltX * 1.1;
  const sheenPos =
    interpolate(easedProgress, [0, 1], [-30, 120]) +
    (camProgress * 35 + tiltY * 4);
  const sheenAlpha = Math.min(0.45, 0.16 + barVelocity * 4.5);

  const bgGradient = gradientColors
    ? `linear-gradient(90deg, ${gradientColors[0]} 0%, ${gradientColors[1]} 100%)`
    : barColor;

  const tipGlowOpacity = interpolate(
    easedProgress,
    [0, 0.05, 0.96, 1],
    [0, 1, 1, 0.45],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <div
      style={{
        width: "100%",
        opacity: entranceOpacity * containerOpacity,
        transform: `translate3d(0px, ${entranceTranslateY}px, 0px)`,
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      {/* Top Header: Label, Winner Badge, Delta Callout, Counter */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            style={{
              fontFamily: FONT_HEADLINE,
              fontSize: 32,
              fontWeight: 800,
              color: isWinner ? COLOR_WINNER_GOLD : "#FFFFFF",
              letterSpacing: "-0.01em",
            }}
          >
            {label}
          </span>
          {sublabel && (
            <span
              style={{
                fontFamily: FONT_HEADLINE,
                fontSize: 20,
                color: "#8E95A5",
                fontWeight: 500,
              }}
            >
              {sublabel}
            </span>
          )}
          {isWinner && frame >= flashStart && (
            <span
              style={{
                padding: "2px 10px",
                borderRadius: 4,
                backgroundColor: "rgba(255, 209, 102, 0.15)",
                border: "1px solid rgba(255, 209, 102, 0.6)",
                color: COLOR_WINNER_GOLD,
                fontFamily: FONT_MONO,
                fontSize: 14,
                fontWeight: 700,
                letterSpacing: "0.08em",
                boxShadow: `0 0 16px ${COLOR_WINNER_GOLD_GLOW}`,
              }}
            >
              WINNER #1
            </span>
          )}
          {showDeltaPill && computedDeltaText && (
            <span
              style={{
                padding: "3px 10px",
                borderRadius: 20,
                backgroundColor: "rgba(79, 139, 255, 0.2)",
                border: `1px solid ${barColor}`,
                color: "#FFFFFF",
                fontFamily: FONT_MONO,
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: "0.06em",
                transform: `scale(${deltaScale.toFixed(3)})`,
                opacity: deltaOpacity,
                display: "inline-block",
              }}
            >
              {computedDeltaText}
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <Counter
            to={value}
            decimals={decimals}
            suffix={unit}
            delay={barStart}
            duration={duration}
            fontSize={44}
            color={isWinner ? COLOR_WINNER_GOLD : "#F2F2F2"}
          />
        </div>
      </div>

      {/* Bar Track Container */}
      <div
        style={{
          position: "relative",
          width: "100%",
          height,
          backgroundColor: "rgba(255, 255, 255, 0.05)",
          borderRadius: 8,
          overflow: "hidden",
          border: isWinner
            ? `1.5px solid ${COLOR_WINNER_GOLD}`
            : "1px solid rgba(255, 255, 255, 0.08)",
          boxShadow: isWinner
            ? `0 0 25px ${COLOR_WINNER_GOLD_GLOW}, inset 0 0 15px rgba(255, 209, 102, 0.18)`
            : "none",
        }}
      >
        {/* Animated Fill Bar */}
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: `${fillPercentage}%`,
            background: bgGradient,
            borderRadius: 7,
            boxShadow: `0 0 20px ${barColor}66`,
            overflow: "hidden",
          }}
        >
          {/* Velocity & Camera-Coupled Specular Sheen */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `linear-gradient(${sheenAngle.toFixed(1)}deg, transparent ${(sheenPos - 22).toFixed(1)}%, rgba(255, 255, 255, ${sheenAlpha.toFixed(3)}) ${sheenPos.toFixed(1)}%, transparent ${(sheenPos + 22).toFixed(1)}%)`,
              pointerEvents: "none",
            }}
          />

          {/* Glowing Leading-Edge Tip Indicator */}
          {fillPercentage > 0.5 && (
            <div
              style={{
                position: "absolute",
                right: 0,
                top: 0,
                bottom: 0,
                width: 6,
                background:
                  "linear-gradient(180deg, rgba(255,255,255,0.95) 0%, #FFFFFF 50%, rgba(255,255,255,0.95) 100%)",
                boxShadow: `0 0 14px #FFFFFF, 0 0 22px ${isWinner ? COLOR_WINNER_GOLD : barColor}`,
                opacity: tipGlowOpacity,
              }}
            />
          )}
        </div>

        {/* Gold Flash Overlay on Win */}
        {isWinner && goldFlashOpacity > 0 && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundColor: COLOR_WINNER_GOLD,
              opacity: goldFlashOpacity,
              mixBlendMode: "screen",
              pointerEvents: "none",
            }}
          />
        )}

        {/* Crisp SVG Precision Tick-Marks along Track */}
        <svg
          width="100%"
          height="100%"
          preserveAspectRatio="none"
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
          }}
        >
          {Array.from({ length: 19 }).map((_, i) => {
            const pct = (i + 1) * 5;
            const isMajor = pct % 10 === 0;
            return (
              <line
                key={pct}
                x1={`${pct}%`}
                x2={`${pct}%`}
                y1={isMajor ? "0%" : "68%"}
                y2="100%"
                stroke={
                  isMajor
                    ? "rgba(255, 255, 255, 0.14)"
                    : "rgba(255, 255, 255, 0.08)"
                }
                strokeWidth={isMajor ? 1.5 : 1}
              />
            );
          })}
        </svg>
      </div>

      {/* Source attribution directly under bar */}
      <div style={{ marginTop: 2 }}>
        <SourceBadge source={source} />
      </div>
    </div>
  );
};
