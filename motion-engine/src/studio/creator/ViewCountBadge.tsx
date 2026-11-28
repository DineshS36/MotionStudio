import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { STUDIO_FONTS } from "../tokens";

interface ViewCountBadgeProps {
  value: string;
  label?: string;
  delay?: number;
  accentColor?: string;
  style?: React.CSSProperties;
}

/**
 * Floating view-count pill with vector eye icon and formatted counter (e.g. "40.5M").
 */
export const ViewCountBadge: React.FC<ViewCountBadgeProps> = ({
  value,
  label = "VIEWS",
  delay = 0,
  accentColor = "#38BDF8",
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const s = spring({
    frame: frame - delay,
    fps,
    config: { damping: 12, mass: 0.6, stiffness: 180 },
  });
  const scale = interpolate(s, [0, 1], [0.78, 1]);
  const opacity = interpolate(s, [0, 0.3, 1], [0, 1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 12,
        padding: "12px 22px",
        borderRadius: 999,
        backgroundColor: "rgba(11, 15, 25, 0.92)",
        border: `1.5px solid rgba(255, 255, 255, 0.16)`,
        boxShadow: `0 12px 30px rgba(0, 0, 0, 0.65), 0 0 18px ${accentColor}26`,
        transform: `scale(${scale.toFixed(4)})`,
        opacity,
        ...style,
      }}
    >
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
        <path
          d="M2 12C4.5 7.5 8 5.5 12 5.5C16 5.5 19.5 7.5 22 12C19.5 16.5 16 18.5 12 18.5C8 18.5 4.5 16.5 2 12Z"
          stroke={accentColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="12" r="3" fill={accentColor} />
      </svg>
      <span
        style={{
          fontFamily: STUDIO_FONTS.mono,
          fontSize: 28,
          fontWeight: 900,
          color: "#FFFFFF",
          letterSpacing: "-0.02em",
        }}
      >
        {value}
      </span>
      <span
        style={{
          fontFamily: STUDIO_FONTS.mono,
          fontSize: 15,
          fontWeight: 700,
          color: "#94A3B8",
          letterSpacing: "0.08em",
        }}
      >
        {label}
      </span>
    </div>
  );
};
