import React from "react";
import { interpolate, spring } from "remotion";
import type {
  StoryAspectRatio,
  StoryCallout,
  StoryPalette,
} from "../schema/shotSheet.schema";
import { resolveStoryHudSkin } from "../assets/global/registry";

interface DiegeticHudLayerProps {
  hudSkin?: string;
  hudState: Record<string, unknown>;
  callout?: StoryCallout;
  calloutLocalFrame: number;
  palette: StoryPalette;
  aspectRatio: StoryAspectRatio;
  width: number;
  height: number;
  globalFrame: number;
  fps: number;
}

function getCalloutAccent(tone: StoryCallout["tone"], palette: StoryPalette): string {
  switch (tone) {
    case "danger":
      return palette.danger;
    case "warning":
      return palette.alert;
    case "info":
      return palette.primary;
    default:
      return palette.secondary;
  }
}

export const DiegeticHudLayer: React.FC<DiegeticHudLayerProps> = ({
  hudSkin,
  hudState,
  callout,
  calloutLocalFrame,
  palette,
  aspectRatio,
  width,
  height,
  globalFrame,
  fps,
}) => {
  const SkinComponent =
    hudSkin && hudSkin !== "none" ? resolveStoryHudSkin(hudSkin) : null;
  const isVertical = aspectRatio === "9:16";

  const calloutSpring = callout
    ? spring({
        frame: Math.max(0, calloutLocalFrame),
        fps,
        config: { damping: 16, mass: 0.65, stiffness: 185 },
      })
    : 0;
  const calloutAccent = callout
    ? getCalloutAccent(callout.tone, palette)
    : palette.primary;

  const calloutTop =
    callout?.position === "bottom"
      ? Math.round(height * (isVertical ? 0.56 : 0.64))
      : callout?.position === "center"
        ? Math.round(height * (isVertical ? 0.34 : 0.36))
        : Math.round(height * (isVertical ? 0.24 : 0.16));

  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {SkinComponent && (
        <SkinComponent
          hudState={hudState}
          palette={palette}
          aspectRatio={aspectRatio}
          width={width}
          height={height}
          globalFrame={globalFrame}
          fps={fps}
        />
      )}

      {callout && (
        <div
          style={{
            position: "absolute",
            top: calloutTop,
            left: Math.round(width * (isVertical ? 0.06 : 0.04)),
            right: Math.round(width * (isVertical ? 0.06 : 0.04)),
            display: "flex",
            justifyContent:
              callout.align === "center"
                ? "center"
                : callout.align === "right"
                  ? "flex-end"
                  : "flex-start",
          }}
        >
          <div
            style={{
              maxWidth: isVertical ? "94%" : "44%",
              padding: isVertical ? "16px 22px" : "18px 24px",
              borderRadius: 12,
              backgroundColor: "rgba(11, 15, 18, 0.88)",
              borderLeft: `4px solid ${calloutAccent}`,
              border: `1px solid ${calloutAccent}55`,
              boxShadow: "0 18px 40px rgba(0,0,0,0.58)",
              textAlign: callout.align,
              opacity: interpolate(calloutSpring, [0, 0.3, 1], [0, 1, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
              transform: `translate3d(0px, ${interpolate(calloutSpring, [0, 1], [14, 0]).toFixed(1)}px, 0px)`,
            }}
          >
            {callout.eyebrow && (
              <div
                style={{
                  fontFamily: "JetBrains Mono, monospace",
                  fontSize: isVertical ? 20 : 16,
                  fontWeight: 700,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: calloutAccent,
                  marginBottom: 6,
                }}
              >
                {callout.eyebrow}
              </div>
            )}
            <div
              style={{
                fontFamily: "Space Grotesk, Inter, sans-serif",
                fontSize: isVertical ? 38 : 34,
                fontWeight: 800,
                lineHeight: 1.08,
                color: palette.text,
              }}
            >
              {callout.title}
            </div>
            {callout.body && (
              <div
                style={{
                  fontFamily: "Inter, sans-serif",
                  fontSize: isVertical ? 22 : 19,
                  lineHeight: 1.38,
                  color: palette.textMuted,
                  marginTop: 8,
                }}
              >
                {callout.body}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
