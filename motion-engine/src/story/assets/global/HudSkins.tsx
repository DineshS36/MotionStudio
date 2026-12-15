import React from "react";
import type { StoryAspectRatio, StoryPalette } from "../../schema/shotSheet.schema";

export interface HudSkinRenderProps {
  hudState: Record<string, unknown>;
  palette: StoryPalette;
  aspectRatio: StoryAspectRatio;
  width: number;
  height: number;
  globalFrame: number;
  fps: number;
}

function readStr(state: Record<string, unknown>, key: string, fallback = ""): string {
  const val = state[key];
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  return fallback;
}

function getAlertAccent(alertLevel: string, palette: StoryPalette): string {
  const upper = alertLevel.toUpperCase();
  if (
    upper.indexOf("RED") !== -1 ||
    upper.indexOf("LOCKDOWN") !== -1 ||
    upper.indexOf("BREACH") !== -1 ||
    upper.indexOf("DANGER") !== -1
  ) {
    return palette.danger;
  }
  if (
    upper.indexOf("AMBER") !== -1 ||
    upper.indexOf("WARN") !== -1 ||
    upper.indexOf("CAUTION") !== -1
  ) {
    return palette.alert;
  }
  return palette.primary;
}

export const BunkerHudSkin: React.FC<HudSkinRenderProps> = ({
  hudState,
  palette,
  aspectRatio,
  width,
  height,
  globalFrame,
  fps,
}) => {
  const sector = readStr(hudState, "sector", "SECTOR 04");
  const power = readStr(hudState, "power", "82%");
  const oxygen = readStr(hudState, "oxygen", "96%");
  const rule = readStr(hudState, "rule", "");
  const alert = readStr(hudState, "alert", "NOMINAL");
  const accent = getAlertAccent(alert, palette);
  const pulse = Math.floor(globalFrame / Math.max(1, Math.round(fps * 0.45))) % 2 === 0;
  const isVertical = aspectRatio === "9:16";

  if (isVertical) {
    // 9:16 Bunker top strip positioned cleanly below IG/YT Shorts top UI overlay
    const topPx = Math.round(height * 0.125);
    const sidePx = Math.round(width * 0.055);
    return (
      <div
        style={{
          position: "absolute",
          top: topPx,
          left: sidePx,
          right: sidePx,
          display: "flex",
          flexDirection: "column",
          gap: 10,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 18px",
            borderRadius: 10,
            backgroundColor: "rgba(11, 15, 18, 0.88)",
            border: `1.5px solid ${accent}66`,
            boxShadow: `0 12px 30px rgba(0, 0, 0, 0.55)`,
            fontFamily: "JetBrains Mono, monospace",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                backgroundColor: accent,
                opacity: alert.toUpperCase() === "NOMINAL" ? 0.9 : pulse ? 1 : 0.3,
              }}
            />
            <span
              style={{
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: "0.08em",
                color: palette.text,
              }}
            >
              {sector}
            </span>
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 18,
              fontSize: 20,
              fontWeight: 700,
              color: palette.textMuted,
            }}
          >
            <span>
              PWR <span style={{ color: accent }}>{power}</span>
            </span>
            <span>
              O2 <span style={{ color: palette.text }}>{oxygen}</span>
            </span>
          </div>
        </div>

        {rule && (
          <div
            style={{
              alignSelf: "flex-start",
              padding: "8px 16px",
              borderRadius: 8,
              backgroundColor: "rgba(11, 15, 18, 0.84)",
              borderLeft: `4px solid ${accent}`,
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: "0.06em",
              color: accent,
            }}
          >
            {rule}
          </div>
        )}
      </div>
    );
  }

  // 16:9 Corner telemetry + rule banner (clears center vanishing-point stage completely)
  const padX = Math.round(width * 0.04);
  const padY = Math.round(height * 0.048);
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {/* Top-left sector & status */}
      <div
        style={{
          position: "absolute",
          top: padY,
          left: padX,
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "12px 18px",
          borderRadius: 10,
          backgroundColor: "rgba(11, 15, 18, 0.86)",
          border: `1.5px solid ${accent}66`,
          fontFamily: "JetBrains Mono, monospace",
        }}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: "50%",
            backgroundColor: accent,
            opacity: alert.toUpperCase() === "NOMINAL" ? 0.9 : pulse ? 1 : 0.3,
          }}
        />
        <span
          style={{
            fontSize: 18,
            fontWeight: 800,
            letterSpacing: "0.1em",
            color: palette.text,
          }}
        >
          {sector}
        </span>
        <span
          style={{
            fontSize: 16,
            fontWeight: 700,
            letterSpacing: "0.08em",
            color: accent,
            padding: "3px 10px",
            borderRadius: 6,
            border: `1px solid ${accent}66`,
          }}
        >
          {alert}
        </span>
      </div>

      {/* Top-right telemetry readout */}
      <div
        style={{
          position: "absolute",
          top: padY,
          right: padX,
          display: "flex",
          alignItems: "center",
          gap: 22,
          padding: "12px 20px",
          borderRadius: 10,
          backgroundColor: "rgba(11, 15, 18, 0.86)",
          border: `1.5px solid rgba(148, 163, 184, 0.25)`,
          fontFamily: "JetBrains Mono, monospace",
          fontSize: 18,
          fontWeight: 700,
          color: palette.textMuted,
        }}
      >
        <span>
          PWR <span style={{ color: accent }}>{power}</span>
        </span>
        <span>
          O2 <span style={{ color: palette.text }}>{oxygen}</span>
        </span>
      </div>

      {/* Optional rule banner anchored top-center clear of central horizon */}
      {rule && (
        <div
          style={{
            position: "absolute",
            top: padY + 68,
            left: padX,
            padding: "8px 16px",
            borderRadius: 8,
            backgroundColor: "rgba(11, 15, 18, 0.84)",
            borderLeft: `4px solid ${accent}`,
            fontFamily: "JetBrains Mono, monospace",
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: "0.08em",
            color: palette.text,
          }}
        >
          {rule}
        </div>
      )}
    </div>
  );
};

export const ExplainerHudSkin: React.FC<HudSkinRenderProps> = ({
  hudState,
  palette,
  aspectRatio,
  width,
  height,
}) => {
  const chapter = readStr(hudState, "chapter", "");
  const badge = readStr(hudState, "badge", "");
  if (!chapter && !badge) {
    return null;
  }
  const isVertical = aspectRatio === "9:16";
  return (
    <div
      style={{
        position: "absolute",
        top: Math.round(height * (isVertical ? 0.125 : 0.05)),
        left: Math.round(width * (isVertical ? 0.055 : 0.04)),
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "10px 18px",
        borderRadius: 10,
        backgroundColor: "rgba(14, 17, 23, 0.86)",
        border: `1px solid ${palette.primary}66`,
        fontFamily: "JetBrains Mono, monospace",
        pointerEvents: "none",
      }}
    >
      {badge && (
        <span
          style={{
            fontSize: isVertical ? 18 : 15,
            fontWeight: 800,
            color: palette.primary,
            letterSpacing: "0.1em",
          }}
        >
          {badge}
        </span>
      )}
      {chapter && (
        <span
          style={{
            fontSize: isVertical ? 20 : 17,
            fontWeight: 700,
            color: palette.text,
          }}
        >
          {chapter}
        </span>
      )}
    </div>
  );
};
