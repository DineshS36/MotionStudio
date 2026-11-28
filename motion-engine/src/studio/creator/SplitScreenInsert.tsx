import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { STUDIO_FONTS } from "../tokens";

interface SplitScreenInsertProps {
  topTitle?: string;
  bottomTitle?: string;
  topContent: React.ReactNode;
  bottomContent: React.ReactNode;
  splitRatio?: number;
  dividerColor?: string;
  delay?: number;
}

/**
 * Clean 50/50 vertical split-screen frame for B-roll / telemetry inserts
 * layered cleanly in 9:16 compositions.
 */
export const SplitScreenInsert: React.FC<SplitScreenInsertProps> = ({
  topTitle,
  bottomTitle,
  topContent,
  bottomContent,
  splitRatio = 0.5,
  dividerColor = "#38BDF8",
  delay = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const s = spring({
    frame: frame - delay,
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 150 },
  });
  const clipProgress = interpolate(s, [0, 1], [50, 0]);
  const opacity = interpolate(s, [0, 0.25, 1], [0, 1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const topPct = Math.round(splitRatio * 100);
  const bottomPct = 100 - topPct;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        display: "flex",
        flexDirection: "column",
        opacity,
        clipPath: `inset(${clipProgress.toFixed(2)}% 0% ${clipProgress.toFixed(2)}% 0%)`,
      }}
    >
      <div
        style={{
          height: `${topPct}%`,
          position: "relative",
          overflow: "hidden",
        }}
      >
        {topContent}
        {topTitle && (
          <div
            style={{
              position: "absolute",
              top: 64,
              left: 48,
              padding: "6px 14px",
              borderRadius: 8,
              backgroundColor: "rgba(7, 9, 14, 0.86)",
              border: `1px solid ${dividerColor}`,
              fontFamily: STUDIO_FONTS.mono,
              fontSize: 15,
              fontWeight: 800,
              color: dividerColor,
              letterSpacing: "0.08em",
            }}
          >
            {topTitle}
          </div>
        )}
      </div>

      {/* Luminous Center Split Divider */}
      <div
        style={{
          height: 4,
          backgroundColor: dividerColor,
          boxShadow: `0 0 18px ${dividerColor}`,
          zIndex: 5,
        }}
      />

      <div
        style={{
          height: `${bottomPct}%`,
          position: "relative",
          overflow: "hidden",
        }}
      >
        {bottomContent}
        {bottomTitle && (
          <div
            style={{
              position: "absolute",
              top: 24,
              left: 48,
              padding: "6px 14px",
              borderRadius: 8,
              backgroundColor: "rgba(7, 9, 14, 0.86)",
              border: `1px solid rgba(255, 255, 255, 0.22)`,
              fontFamily: STUDIO_FONTS.mono,
              fontSize: 15,
              fontWeight: 800,
              color: "#F8FAFC",
              letterSpacing: "0.08em",
            }}
          >
            {bottomTitle}
          </div>
        )}
      </div>
    </div>
  );
};
