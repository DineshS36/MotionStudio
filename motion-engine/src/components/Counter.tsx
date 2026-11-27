import React, { useId } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_MONO } from "../constants";
import { useMotionConfig } from "../context/MotionConfigContext";

interface CounterProps {
  from?: number;
  to: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  delay?: number; // Delay in frames relative to scene start
  duration?: number; // Count duration in frames
  fontSize?: number;
  color?: string;
  style?: React.CSSProperties;
}

const DIGIT_STRIP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
const CELL_HEIGHT_EM = 1.15;

const computeColumnProgress = (
  frame: number,
  fps: number,
  delay: number,
  duration: number,
  colFromRight: number
): number => {
  // Units/tenths spin slightly longer with snappy deceleration; higher places settle slightly earlier
  const colDelay = delay + colFromRight * 2;
  const colDuration = Math.max(12, duration - colFromRight * 3);

  const raw = interpolate(frame, [colDelay, colDelay + colDuration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  if (raw <= 0) return 0;
  if (raw >= 1) return 1;

  // Blend expo-out deceleration with subtle spring settle
  const expo = 1 - Math.pow(2, -9 * raw);
  const s = spring({
    frame: frame - colDelay,
    fps,
    durationInFrames: colDuration,
    config: {
      damping: 18,
      mass: 0.75,
      stiffness: 110,
    },
  });

  return expo * 0.65 + Math.min(1, s) * 0.35;
};

interface OdometerDigitProps {
  startDigit: number;
  targetDigit: number;
  colFromRight: number;
  extraSpins: number;
  delay: number;
  duration: number;
  enableMotionBlur: boolean;
  filterId: string;
}

const OdometerDigit: React.FC<OdometerDigitProps> = ({
  startDigit,
  targetDigit,
  colFromRight,
  extraSpins,
  delay,
  duration,
  enableMotionBlur,
  filterId,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const progress = computeColumnProgress(
    frame,
    fps,
    delay,
    duration,
    colFromRight
  );
  const prevProgress = computeColumnProgress(
    Math.max(0, frame - 1),
    fps,
    delay,
    duration,
    colFromRight
  );

  const deltaSteps = (targetDigit - startDigit + 10) % 10;
  const totalSteps = extraSpins * 10 + deltaSteps;

  const pos = startDigit + totalSteps * progress;
  const prevPos = startDigit + totalSteps * prevProgress;
  const velocity = Math.abs(pos - prevPos);

  const wrappedPos = ((pos % 10) + 10) % 10;
  const blurY =
    enableMotionBlur && velocity > 0.25 ? Math.min(3.0, velocity * 2.1) : 0;

  return (
    <span
      style={{
        display: "inline-block",
        position: "relative",
        height: `${CELL_HEIGHT_EM}em`,
        width: "0.64em",
        overflow: "hidden",
        verticalAlign: "baseline",
        lineHeight: `${CELL_HEIGHT_EM}em`,
      }}
    >
      {blurY > 0.2 && (
        <svg
          width="0"
          height="0"
          style={{ position: "absolute", pointerEvents: "none" }}
        >
          <defs>
            <filter id={filterId}>
              <feGaussianBlur stdDeviation={`0 ${blurY.toFixed(2)}`} />
            </filter>
          </defs>
        </svg>
      )}
      <span
        style={{
          display: "flex",
          flexDirection: "column",
          transform: `translate3d(0px, ${(-wrappedPos * CELL_HEIGHT_EM).toFixed(4)}em, 0px)`,
          filter: blurY > 0.2 ? `url(#${filterId})` : undefined,
          willChange: "transform",
        }}
      >
        {DIGIT_STRIP.map((digit, i) => (
          <span
            key={i}
            style={{
              height: `${CELL_HEIGHT_EM}em`,
              lineHeight: `${CELL_HEIGHT_EM}em`,
              textAlign: "center",
              display: "block",
            }}
          >
            {digit}
          </span>
        ))}
      </span>
    </span>
  );
};

export const Counter: React.FC<CounterProps> = ({
  from = 0,
  to,
  decimals = 0,
  prefix = "",
  suffix = "",
  delay = 10,
  duration = 35,
  fontSize = 48,
  color = "#F2F2F2",
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { enableMotionBlur } = useMotionConfig();
  const baseFilterId = useId().replace(/:/g, "");

  const targetFormatted = to.toFixed(decimals);
  const startFormattedRaw = from.toFixed(decimals);
  const startFormatted = startFormattedRaw.padStart(
    targetFormatted.length,
    "0"
  );

  // Pop animation on landing
  const landingFrame = delay + duration;
  let popScale = 1;
  if (frame >= landingFrame) {
    const popSpring = spring({
      frame: frame - landingFrame,
      fps,
      config: {
        damping: 12,
        mass: 0.4,
        stiffness: 220,
      },
    });
    popScale = interpolate(popSpring, [0, 1], [1.14, 1.0]);
  }

  // Count digit columns from right to left
  const chars = targetFormatted.split("");
  const digitIndices = chars
    .map((ch, idx) => (/\d/.test(ch) ? idx : -1))
    .filter((idx) => idx !== -1);

  const hasChange = Math.abs(to - from) > 1e-6;

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        fontFamily: FONT_MONO,
        fontVariantNumeric: "tabular-nums",
        fontSize,
        fontWeight: 700,
        color,
        lineHeight: `${CELL_HEIGHT_EM}em`,
        transform: `scale(${popScale.toFixed(4)})`,
        transformOrigin: "center center",
        willChange: "transform",
        ...style,
      }}
    >
      {prefix && <span style={{ opacity: 0.8, marginRight: 2 }}>{prefix}</span>}
      <span style={{ display: "inline-flex", alignItems: "center" }}>
        {chars.map((char, idx) => {
          if (!/\d/.test(char)) {
            return (
              <span
                key={`sep-${idx}`}
                style={{
                  display: "inline-block",
                  lineHeight: `${CELL_HEIGHT_EM}em`,
                  padding: "0 0.02em",
                }}
              >
                {char}
              </span>
            );
          }

          const rankInDigits = digitIndices.indexOf(idx);
          const colFromRight = digitIndices.length - 1 - rankInDigits;
          const targetDigit = Number(char);
          const startChar = startFormatted[idx];
          const startDigit = /\d/.test(startChar) ? Number(startChar) : 0;

          // Least significant digit spins 1 extra cycle; higher places roll monotonically
          const extraSpins = hasChange && colFromRight === 0 ? 1 : 0;

          return (
            <OdometerDigit
              key={`col-${idx}`}
              startDigit={startDigit}
              targetDigit={targetDigit}
              colFromRight={colFromRight}
              extraSpins={extraSpins}
              delay={delay}
              duration={duration}
              enableMotionBlur={enableMotionBlur}
              filterId={`${baseFilterId}-d${idx}`}
            />
          );
        })}
      </span>
      {suffix && <span style={{ opacity: 0.8, marginLeft: 2 }}>{suffix}</span>}
    </span>
  );
};
