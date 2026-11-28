import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { STUDIO_FONTS } from "../tokens";

interface HookCategoryPillProps {
  number: number | string;
  label: string;
  delay?: number;
  accentColor?: string;
  style?: React.CSSProperties;
}

/**
 * Floating dark glass creator hook category pill with glowing circular number badge.
 */
export const HookCategoryPill: React.FC<HookCategoryPillProps> = ({
  number,
  label,
  delay = 0,
  accentColor = "#38BDF8",
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const s = spring({
    frame: frame - delay,
    fps,
    config: { damping: 12, mass: 0.65, stiffness: 175 },
  });

  const translateY = interpolate(s, [0, 1], [28, 0]);
  const scale = interpolate(s, [0, 1], [0.84, 1]);
  const opacity = interpolate(s, [0, 0.3, 1], [0, 1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 14,
        padding: "12px 22px 12px 14px",
        borderRadius: 999,
        backgroundColor: "rgba(11, 15, 25, 0.92)",
        border: `1.5px solid ${accentColor}88`,
        boxShadow: `0 12px 32px rgba(0, 0, 0, 0.65), 0 0 20px ${accentColor}33`,
        transform: `translate3d(0px, ${translateY.toFixed(2)}px, 0px) scale(${scale.toFixed(4)})`,
        opacity,
        ...style,
      }}
    >
      <span
        style={{
          width: 38,
          height: 38,
          borderRadius: "50%",
          backgroundColor: accentColor,
          color: "#07090E",
          fontFamily: STUDIO_FONTS.mono,
          fontSize: 20,
          fontWeight: 900,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 0 14px ${accentColor}`,
        }}
      >
        {number}
      </span>
      <span
        style={{
          fontFamily: STUDIO_FONTS.headline,
          fontSize: 28,
          fontWeight: 800,
          color: "#F8FAFC",
          letterSpacing: "-0.01em",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </span>
    </div>
  );
};
