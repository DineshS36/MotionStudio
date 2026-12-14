import React from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import type { FxLayer } from "../schema/sceneManifest.schema";
import type { PixelRect } from "../spatial/safeZones";
import { V2_FONTS, V2ThemePalette } from "../theme/theme.tokens";

export type FxSpotlightTypeProps = Extract<
  FxLayer,
  { skill: "fx-spotlight-type" }
>["props"];

interface SkillRenderProps<P> {
  props: P;
  rect: PixelRect;
  theme: V2ThemePalette;
  localFrame: number;
  durationFrames: number;
  aspectRatio: "9:16" | "16:9";
  anchorBottom?: boolean;
}

function normalizeArrows(input: string): string {
  return input
    .replace(/->/g, "→")
    .replace(/<-/g, "←")
    .replace(/=>/g, "⇒");
}

export const FxSpotlightType: React.FC<SkillRenderProps<FxSpotlightTypeProps>> = ({
  props,
  rect,
  theme,
  localFrame,
  aspectRatio,
  anchorBottom = false,
}) => {
  const { fps } = useVideoConfig();

  const accentSet = new Set(
    props.accentWords.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, ""))
  );

  const lines = normalizeArrows(props.text).split(/\r?\n/);
  const baseFontSize =
    props.fontSize ?? (aspectRatio === "9:16" ? 104 : 112);
  const eyebrowFontSize =
    aspectRatio === "9:16" ? 24 : Math.max(20, Math.round(baseFontSize * 0.22));
  const eyebrowColor = theme.secondary ?? theme.primary;

  const eyebrowEnter = spring({
    frame: localFrame,
    fps,
    config: { damping: 16, mass: 0.6, stiffness: 180 },
  });

  let wordCounter = 0;

  return (
    <div
      style={{
        width: rect.width,
        height: rect.height,
        display: "flex",
        flexDirection: "column",
        justifyContent: anchorBottom ? "flex-end" : "center",
        alignItems:
          props.align === "left"
            ? "flex-start"
            : props.align === "right"
              ? "flex-end"
              : "center",
        textAlign: props.align,
        padding: anchorBottom ? "6px 16px 0px" : "16px 24px",
        gap: anchorBottom ? 6 : 14,
      }}
    >
      {props.eyebrow && (
        <div
          style={{
            fontFamily: V2_FONTS.mono,
            fontSize: eyebrowFontSize,
            fontWeight: 700,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: eyebrowColor,
            opacity: eyebrowEnter,
            transform: `translate3d(0px, ${interpolate(eyebrowEnter, [0, 1], [10, 0]).toFixed(1)}px, 0px)`,
          }}
        >
          {normalizeArrows(props.eyebrow)}
        </div>
      )}

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems:
            props.align === "left"
              ? "flex-start"
              : props.align === "right"
                ? "flex-end"
                : "center",
          gap: anchorBottom ? 4 : 6,
        }}
      >
        {lines.map((line, lIdx) => {
          const words = line.trim().split(/\s+/).filter(Boolean);
          return (
            <div
              key={lIdx}
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent:
                  props.align === "left"
                    ? "flex-start"
                    : props.align === "right"
                      ? "flex-end"
                      : "center",
                gap: "0.22em",
                fontFamily: V2_FONTS.headline,
                fontSize: baseFontSize,
                fontWeight: 900,
                lineHeight: anchorBottom ? 0.9 : 0.96,
                letterSpacing: "-0.035em",
              }}
            >
              {words.map((word, wIdx) => {
                const idx = wordCounter++;
                const s = spring({
                  frame: Math.max(0, localFrame - idx * 2),
                  fps,
                  config: { damping: 13, mass: 0.55, stiffness: 215 },
                });
                const clean = word.toLowerCase().replace(/[^a-z0-9]/g, "");
                const isAccented = accentSet.has(clean);
                const color = isAccented ? theme.primary : theme.text;
                const y = interpolate(s, [0, 1], [26, 0]);
                const scale = interpolate(s, [0, 1], [0.88, 1]);

                return (
                  <span
                    key={`${lIdx}-${wIdx}`}
                    style={{
                      display: "inline-block",
                      color,
                      opacity: interpolate(s, [0, 0.35, 1], [0, 1, 1], {
                        extrapolateLeft: "clamp",
                        extrapolateRight: "clamp",
                      }),
                      transform: `translate3d(0px, ${y.toFixed(2)}px, 0px) scale(${scale.toFixed(4)})`,
                      textShadow:
                        props.glow && isAccented
                          ? `0 0 36px ${theme.primary}66`
                          : "0 12px 32px rgba(0, 0, 0, 0.55)",
                    }}
                  >
                    {word}
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>

      {props.subtext && (
        <div
          style={{
            fontFamily: V2_FONTS.body,
            fontSize: aspectRatio === "9:16" ? 22 : 24,
            fontWeight: 500,
            color: theme.textMuted,
            maxWidth: aspectRatio === "9:16" ? "90%" : "72%",
            opacity: interpolate(localFrame, [6, 18], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          {normalizeArrows(props.subtext)}
        </div>
      )}
    </div>
  );
};
