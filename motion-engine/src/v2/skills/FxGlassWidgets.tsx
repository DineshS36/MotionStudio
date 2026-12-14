import React from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import { renderTechIcon } from "../assets/iconBank";
import type { FxLayer } from "../schema/sceneManifest.schema";
import type { PixelRect } from "../spatial/safeZones";
import { V2_FONTS, V2ThemePalette, isBannedOrangeColor } from "../theme/theme.tokens";

export type FxGlassWidgetsProps = Extract<
  FxLayer,
  { skill: "fx-glass-widgets" }
>["props"];

interface SkillRenderProps<P> {
  props: P;
  rect: PixelRect;
  theme: V2ThemePalette;
  localFrame: number;
  durationFrames: number;
  aspectRatio: "9:16" | "16:9";
}

export const FxGlassWidgets: React.FC<SkillRenderProps<FxGlassWidgetsProps>> = ({
  props,
  rect,
  theme,
  localFrame,
  aspectRatio,
}) => {
  const { fps } = useVideoConfig();
  const isColumn = props.layout === "column" || rect.height > rect.width * 0.9;
  const kpiFontSize = aspectRatio === "9:16" ? 44 : 48;
  const isCobalt = theme.preset === "obsidian-cobalt";

  return (
    <div
      style={{
        width: rect.width,
        height: rect.height,
        display: "flex",
        flexDirection: isColumn ? "column" : "row",
        alignItems: isColumn ? "stretch" : "flex-start",
        justifyContent: isColumn ? "center" : "space-between",
        gap: 14,
      }}
    >
      {props.widgets.map((widget, idx) => {
        const delay = idx * 4;
        const enter = spring({
          frame: Math.max(0, localFrame - delay),
          fps,
          config: { damping: 14, mass: 0.6, stiffness: 185 },
        });
        const countProgress = interpolate(
          Math.max(0, localFrame - delay),
          [0, 22],
          [0, 1],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
        );
        const easedProgress = 1 - Math.pow(1 - countProgress, 3);
        const currentVal = widget.value * easedProgress;
        const formatted = currentVal.toLocaleString("en-US", {
          minimumFractionDigits: widget.decimals,
          maximumFractionDigits: widget.decimals,
        });

        const enforceNoOrange = theme.enforceNoOrange !== false;
        const accent =
          widget.accent && (!enforceNoOrange || !isBannedOrangeColor(widget.accent))
            ? widget.accent
            : idx % 2 === 0
              ? theme.primary
              : theme.secondary ?? theme.emerald;

        const translateY = interpolate(enter, [0, 1], [18, 0]);
        const opacity = interpolate(enter, [0, 0.35, 1], [0, 1, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });

        return (
          <div
            key={`${widget.label}-${idx}`}
            style={{
              flex: isColumn ? "0 0 auto" : 1,
              minHeight: isColumn ? 116 : 132,
              maxHeight: 210,
              boxSizing: "border-box",
              padding: aspectRatio === "9:16" ? "18px 20px" : "20px 24px",
              borderRadius: 18,
              background: theme.isLight
                ? "linear-gradient(160deg, rgba(255,255,255,0.96), rgba(241,245,249,0.9))"
                : isCobalt
                  ? theme.surfaceGlass
                  : "linear-gradient(160deg, rgba(15,20,31,0.92), rgba(7,9,14,0.88))",
              border: isCobalt
                ? `1px solid ${theme.border}`
                : `1.5px solid ${accent}44`,
              boxShadow: isCobalt
                ? `0 16px 36px rgba(0, 0, 0, 0.48), inset 0 1px 0 ${theme.ice ?? "#E0F2FE"}14`
                : `0 18px 40px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.08)`,
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: widget.delta ? 10 : 8,
              opacity,
              transform: `translate3d(0px, ${translateY.toFixed(2)}px, 0px)`,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span
                style={{
                  fontFamily: V2_FONTS.mono,
                  fontSize: 13,
                  fontWeight: 700,
                  letterSpacing: "0.1em",
                  textTransform: "uppercase",
                  color: theme.textMuted,
                }}
              >
                {widget.label}
              </span>
              {widget.icon &&
                renderTechIcon({
                  name: widget.icon,
                  size: 22,
                  color: accent,
                })}
            </div>

            <div
              style={{
                fontFamily: V2_FONTS.mono,
                fontVariantNumeric: "tabular-nums",
                fontSize: kpiFontSize,
                fontWeight: 800,
                letterSpacing: "-0.025em",
                lineHeight: 1.05,
                color: theme.text,
              }}
            >
              {widget.prefix}
              {formatted}
              {widget.suffix}
            </div>

            {widget.delta && (
              <div
                style={{
                  alignSelf: "flex-start",
                  fontFamily: V2_FONTS.mono,
                  fontSize: 12,
                  fontWeight: 700,
                  color: accent,
                  padding: "3px 9px",
                  borderRadius: 999,
                  backgroundColor: `${accent}18`,
                  border: `1px solid ${accent}44`,
                }}
              >
                {widget.delta}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
