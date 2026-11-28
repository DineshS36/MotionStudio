import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Counter } from "../motion/Counter";
import { STUDIO_FONTS } from "../tokens";

interface AnalyticsKpiCardProps {
  title?: string;
  value: number;
  deltaText: string;
  delay?: number;
  accentColor?: string;
  deltaColor?: string;
  style?: React.CSSProperties;
}

/**
 * Floating dark creator analytics card with rolling odometer and emerald delta pill.
 */
export const AnalyticsKpiCard: React.FC<AnalyticsKpiCardProps> = ({
  title = "Views",
  value,
  deltaText,
  delay = 0,
  accentColor = "#38BDF8",
  deltaColor = "#34D399",
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const s = spring({
    frame: frame - delay,
    fps,
    config: { damping: 13, mass: 0.7, stiffness: 155 },
  });
  const translateY = interpolate(s, [0, 1], [32, 0]);
  const scale = interpolate(s, [0, 1], [0.9, 1]);
  const opacity = interpolate(s, [0, 0.3, 1], [0, 1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        backgroundColor: "rgba(11, 15, 25, 0.94)",
        border: `1.5px solid ${accentColor}66`,
        borderRadius: 20,
        padding: "22px 26px",
        display: "flex",
        flexDirection: "column",
        gap: 10,
        boxShadow: `0 18px 42px rgba(0, 0, 0, 0.75), 0 0 26px ${accentColor}26`,
        transform: `translate3d(0px, ${translateY.toFixed(2)}px, 0px) scale(${scale.toFixed(4)})`,
        opacity,
        minWidth: 320,
        ...style,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span
          style={{
            fontFamily: STUDIO_FONTS.body,
            fontSize: 18,
            fontWeight: 600,
            color: "#94A3B8",
          }}
        >
          {title}
        </span>
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: "50%",
            backgroundColor: deltaColor,
            boxShadow: `0 0 10px ${deltaColor}`,
          }}
        />
      </div>

      <div style={{ lineHeight: 1.05 }}>
        <Counter
          to={value}
          decimals={0}
          delay={delay + 4}
          duration={26}
          fontSize={52}
          color="#FFFFFF"
        />
      </div>

      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 8,
          alignSelf: "flex-start",
          padding: "6px 12px",
          borderRadius: 999,
          backgroundColor: "rgba(52, 211, 153, 0.14)",
          border: `1px solid ${deltaColor}66`,
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <path
            d="M4 17L10 11L14 15L20 7M20 7H14M20 7V13"
            stroke={deltaColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span
          style={{
            fontFamily: STUDIO_FONTS.mono,
            fontSize: 15,
            fontWeight: 800,
            color: deltaColor,
          }}
        >
          {deltaText}
        </span>
      </div>
    </div>
  );
};
