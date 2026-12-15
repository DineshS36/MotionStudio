import React from "react";
import type { StoryLightingMood, StoryPalette } from "../../schema/shotSheet.schema";

export interface BunkerPropRenderProps {
  width: number;
  height: number;
  frame: number;
  fps: number;
  palette: StoryPalette;
  mood: StoryLightingMood;
  opacity?: number;
  props?: Record<string, unknown>;
}

export const BunkerWallPanelProp: React.FC<BunkerPropRenderProps> = ({
  width,
  height,
  palette,
  mood,
  opacity = 1,
  props,
}) => {
  const label = typeof props?.label === "string" ? props.label : "RULE 01";
  const sub = typeof props?.sub === "string" ? props.sub : "CHECK LAMP";
  const accent =
    mood === "red-emergency"
      ? palette.danger
      : mood === "amber-alert"
        ? palette.alert
        : palette.secondary;

  return (
    <div
      style={{
        width,
        height,
        opacity,
        borderRadius: 8,
        backgroundColor: "rgba(18, 24, 29, 0.94)",
        border: `2px solid ${accent}88`,
        boxShadow: `0 12px 28px rgba(0,0,0,0.65)`,
        padding: "10px 14px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 4,
        fontFamily: "JetBrains Mono, monospace",
        boxSizing: "border-box",
      }}
    >
      <div
        style={{
          fontSize: Math.max(12, Math.round(height * 0.22)),
          fontWeight: 800,
          letterSpacing: "0.1em",
          color: accent,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: Math.max(11, Math.round(height * 0.16)),
          fontWeight: 700,
          color: palette.text,
          letterSpacing: "0.06em",
        }}
      >
        {sub}
      </div>
    </div>
  );
};

export const BunkerHazardBeaconProp: React.FC<BunkerPropRenderProps> = ({
  width,
  height,
  frame,
  fps,
  palette,
  mood,
  opacity = 1,
}) => {
  const pulse = 0.55 + Math.sin((frame / Math.max(1, fps)) * Math.PI * 3.2) * 0.45;
  const col =
    mood === "red-emergency"
      ? palette.danger
      : mood === "amber-alert"
        ? palette.alert
        : palette.secondary;

  return (
    <div
      style={{
        width,
        height,
        opacity,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <svg width={width} height={height} viewBox="0 0 80 80">
        <circle cx="40" cy="40" r="34" fill={col} fillOpacity={0.18 * pulse} />
        <rect x="24" y="54" width="32" height="12" rx="3" fill="#1E293B" />
        <path
          d="M28 54 L28 32 Q28 18 40 18 Q52 18 52 32 L52 54 Z"
          fill={col}
          fillOpacity={0.45 + 0.55 * pulse}
          stroke="#0F172A"
          strokeWidth="2.5"
        />
      </svg>
    </div>
  );
};
