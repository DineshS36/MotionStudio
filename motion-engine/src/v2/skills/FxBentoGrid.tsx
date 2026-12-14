import React from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import { renderTechIcon } from "../assets/iconBank";
import type { FxLayer } from "../schema/sceneManifest.schema";
import type { PixelRect } from "../spatial/safeZones";
import { V2_FONTS, V2ThemePalette, isBannedOrangeColor } from "../theme/theme.tokens";

export type FxBentoGridProps = Extract<
  FxLayer,
  { skill: "fx-bento-grid" }
>["props"];

interface SkillRenderProps<P> {
  props: P;
  rect: PixelRect;
  theme: V2ThemePalette;
  localFrame: number;
  durationFrames: number;
  aspectRatio: "9:16" | "16:9";
}

export const FxBentoGrid: React.FC<SkillRenderProps<FxBentoGridProps>> = ({
  props,
  rect,
  theme,
  localFrame,
  aspectRatio,
}) => {
  const { fps } = useVideoConfig();
  const cols = aspectRatio === "9:16" ? Math.min(2, props.columns) : props.columns;
  const sweepDeg = (localFrame * 3.5) % 360;
  const isCobalt = theme.preset === "obsidian-cobalt";

  return (
    <div
      style={{
        width: rect.width,
        height: rect.height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 14,
      }}
    >
      {props.title && (
        <div
          style={{
            fontFamily: V2_FONTS.mono,
            fontSize: 13,
            fontWeight: 700,
            letterSpacing: "0.14em",
            textTransform: "uppercase",
            color: theme.secondary ?? theme.primary,
          }}
        >
          {props.title}
        </div>
      )}

      <div
        style={{
          flex: rect.height <= 260 ? 1 : "0 1 auto",
          display: "grid",
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gap: 14,
          alignContent: "center",
          alignItems: "stretch",
        }}
      >
        {props.cards.map((card, idx) => {
          const stagger = idx * 4;
          const enter = spring({
            frame: Math.max(0, localFrame - stagger),
            fps,
            config: { damping: 14, mass: 0.6, stiffness: 185 },
          });
          const scale = interpolate(enter, [0, 1], [0.92, 1]);
          const opacity = interpolate(enter, [0, 0.35, 1], [0, 1, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          });

          const enforceNoOrange = theme.enforceNoOrange !== false;
          const accent =
            card.accent && (!enforceNoOrange || !isBannedOrangeColor(card.accent))
              ? card.accent
              : idx % 3 === 0
                ? theme.primary
                : idx % 3 === 1
                  ? theme.secondary ?? theme.emerald
                  : theme.ice ?? theme.violet;

          return (
            <div
              key={`${card.title}-${idx}`}
              style={{
                gridColumn: `span ${Math.min(cols, card.span)}`,
                padding: isCobalt ? 1.5 : 2,
                borderRadius: 20,
                background: isCobalt
                  ? `linear-gradient(${sweepDeg + idx * 45}deg, ${accent}80, ${theme.borderSubtle} 48%, ${theme.ice ?? theme.violet}33)`
                  : `linear-gradient(${sweepDeg + idx * 45}deg, ${accent}66, rgba(255,255,255,0.08) 45%, ${theme.violet}44)`,
                boxShadow: `0 18px 42px rgba(0, 0, 0, 0.55)`,
                opacity,
                transform: `scale(${scale.toFixed(4)})`,
              }}
            >
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  minHeight: 112,
                  boxSizing: "border-box",
                  borderRadius: 18,
                  padding: aspectRatio === "9:16" ? "16px 18px" : "20px 22px",
                  backgroundColor: theme.surface,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: card.subtitle ? "space-between" : "center",
                  gap: card.subtitle ? 10 : 8,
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
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    {card.icon &&
                      renderTechIcon({
                        name: card.icon,
                        size: 20,
                        color: accent,
                      })}
                    <span
                      style={{
                        fontFamily: V2_FONTS.mono,
                        fontSize: 12,
                        fontWeight: 700,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: theme.textMuted,
                      }}
                    >
                      {card.title}
                    </span>
                  </div>
                  {card.badge && (
                    <span
                      style={{
                        fontFamily: V2_FONTS.mono,
                        fontSize: 11,
                        fontWeight: 700,
                        color: accent,
                        padding: "3px 8px",
                        borderRadius: 999,
                        backgroundColor: `${accent}16`,
                        border: `1px solid ${accent}44`,
                      }}
                    >
                      {card.badge}
                    </span>
                  )}
                </div>

                <div
                  style={{
                    fontFamily: V2_FONTS.headline,
                    fontSize: aspectRatio === "9:16" ? 32 : 36,
                    fontWeight: 800,
                    letterSpacing: "-0.02em",
                    color: theme.text,
                  }}
                >
                  {card.value}
                </div>

                {card.subtitle && (
                  <div
                    style={{
                      fontFamily: V2_FONTS.body,
                      fontSize: 14,
                      color: theme.textMuted,
                      lineHeight: 1.35,
                    }}
                  >
                    {card.subtitle}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
