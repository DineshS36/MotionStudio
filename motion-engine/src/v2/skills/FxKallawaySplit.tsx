import React from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import type { FxLayer } from "../schema/sceneManifest.schema";
import type { PixelRect } from "../spatial/safeZones";
import { V2_FONTS, V2ThemePalette } from "../theme/theme.tokens";

export type FxKallawaySplitProps = Extract<
  FxLayer,
  { skill: "fx-kallaway-split" }
>["props"];

interface SkillRenderProps<P> {
  props: P;
  rect: PixelRect;
  theme: V2ThemePalette;
  localFrame: number;
  durationFrames: number;
  aspectRatio: "9:16" | "16:9";
}

export const FxKallawaySplit: React.FC<SkillRenderProps<FxKallawaySplitProps>> = ({
  props,
  rect,
  theme,
  localFrame,
  aspectRatio,
}) => {
  const { fps } = useVideoConfig();

  const enterSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 16, mass: 0.65, stiffness: 175 },
  });
  const dividerSpring = spring({
    frame: Math.max(0, localFrame - 4),
    fps,
    config: { damping: 18, mass: 0.5, stiffness: 200 },
  });

  const isVertical = aspectRatio === "9:16";
  const opacity = interpolate(enterSpring, [0, 0.3, 1], [0, 1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const slidePx = interpolate(enterSpring, [0, 1], [24, 0]);

  return (
    <div
      style={{
        width: rect.width,
        height: rect.height,
        display: "flex",
        flexDirection: isVertical ? "column" : "row",
        borderRadius: 22,
        overflow: "hidden",
        border: `1.5px solid ${theme.border}`,
        backgroundColor: theme.surfaceGlass,
        boxShadow: `0 22px 54px rgba(0, 0, 0, 0.6), 0 0 30px ${theme.primary}18`,
        opacity,
        transform: isVertical
          ? `translate3d(0px, ${slidePx.toFixed(2)}px, 0px)`
          : `translate3d(${(-slidePx).toFixed(2)}px, 0px, 0px)`,
      }}
    >
      {/* Primary Visual Stage (Top 52% in 9:16, Left 62% in 16:9) */}
      <div
        style={{
          flex: isVertical ? "0 0 54%" : "0 0 62%",
          padding: isVertical ? "22px 24px" : "30px 34px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: theme.isLight
            ? "linear-gradient(155deg, rgba(255,255,255,0.98) 0%, rgba(241,245,249,0.92) 100%)"
            : "linear-gradient(155deg, rgba(15,20,31,0.95) 0%, rgba(7,9,14,0.95) 100%)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span
            style={{
              fontFamily: V2_FONTS.mono,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: theme.primary,
            }}
          >
            {props.topOrLeftLabel ?? "ARCHITECTURE SPLIT"}
          </span>
          <span
            style={{
              fontFamily: V2_FONTS.mono,
              fontSize: 11,
              color: theme.emerald,
              padding: "3px 9px",
              borderRadius: 999,
              border: `1px solid ${theme.emerald}44`,
              backgroundColor: `${theme.emerald}14`,
            }}
          >
            {isVertical ? "9:16 STACK" : "16:9 62/38"}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div
            style={{
              fontFamily: V2_FONTS.headline,
              fontSize: isVertical ? 34 : 42,
              fontWeight: 800,
              lineHeight: 1.08,
              letterSpacing: "-0.025em",
              color: theme.text,
            }}
          >
            {props.headline}
          </div>
          {props.subheadline && (
            <div
              style={{
                fontFamily: V2_FONTS.body,
                fontSize: isVertical ? 17 : 20,
                lineHeight: 1.4,
                color: theme.textMuted,
              }}
            >
              {props.subheadline}
            </div>
          )}
        </div>

        {props.codeSnippet && (
          <div
            style={{
              padding: "12px 16px",
              borderRadius: 12,
              backgroundColor: theme.isLight ? "#090D16" : "rgba(7, 9, 14, 0.9)",
              border: `1px solid ${theme.borderSubtle}`,
              fontFamily: V2_FONTS.mono,
              fontSize: isVertical ? 15 : 16,
              lineHeight: 1.45,
              color: theme.emerald,
              whiteSpace: "pre-wrap",
            }}
          >
            {props.codeSnippet}
          </div>
        )}
      </div>

      {/* Laser Divider */}
      <div
        style={{
          flex: isVertical ? "0 0 2px" : "0 0 2px",
          background: `linear-gradient(${isVertical ? "90deg" : "180deg"}, transparent, ${theme.primary}, ${theme.emerald}, transparent)`,
          transform: isVertical
            ? `scaleX(${dividerSpring.toFixed(4)})`
            : `scaleY(${dividerSpring.toFixed(4)})`,
          boxShadow: props.showDividerPulse ? `0 0 18px ${theme.primary}` : undefined,
        }}
      />

      {/* Secondary Subject / Metric Pane (Bottom 46% in 9:16, Right 38% in 16:9) */}
      <div
        style={{
          flex: 1,
          padding: isVertical ? "20px 24px" : "28px 26px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: isVertical ? "flex-start" : "center",
          gap: 8,
          backgroundColor: theme.isLight
            ? "rgba(241, 245, 249, 0.72)"
            : "rgba(11, 15, 25, 0.72)",
        }}
      >
        {props.subjectLabel && (
          <div
            style={{
              fontFamily: V2_FONTS.mono,
              fontSize: 12,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: theme.textMuted,
            }}
          >
            {props.subjectLabel}
          </div>
        )}
        {props.metricValue && (
          <div
            style={{
              fontFamily: V2_FONTS.headline,
              fontSize: isVertical ? 52 : 60,
              fontWeight: 900,
              letterSpacing: "-0.03em",
              color: theme.primary,
              textShadow: `0 0 24px ${theme.primary}44`,
            }}
          >
            {props.metricValue}
          </div>
        )}
        {props.metricDelta && (
          <div
            style={{
              fontFamily: V2_FONTS.mono,
              fontSize: 14,
              fontWeight: 700,
              color: theme.emerald,
              padding: "5px 12px",
              borderRadius: 999,
              border: `1px solid ${theme.emerald}44`,
              backgroundColor: `${theme.emerald}14`,
            }}
          >
            {props.metricDelta}
          </div>
        )}
      </div>
    </div>
  );
};
