import React from "react";
import { COLOR_TEXT_MUTED, FONT_MONO } from "../constants";

interface SourceBadgeProps {
  source: string;
  style?: React.CSSProperties;
}

export const SourceBadge: React.FC<SourceBadgeProps> = ({ source, style }) => {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 4,
        background: "rgba(255, 255, 255, 0.05)",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        color: COLOR_TEXT_MUTED,
        fontFamily: FONT_MONO,
        fontSize: 12,
        letterSpacing: "0.06em",
        textTransform: "uppercase",
        userSelect: "none",
        ...style,
      }}
    >
      <span
        style={{
          width: 6,
          height: 6,
          borderRadius: "50%",
          backgroundColor: "rgba(255, 255, 255, 0.4)",
          display: "inline-block",
        }}
      />
      <span>SRC: {source}</span>
    </div>
  );
};

