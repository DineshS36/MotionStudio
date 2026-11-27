import React from "react";
import {
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  COLOR_CARD_BG,
  COLOR_TEXT,
  COLOR_TEXT_MUTED,
  FONT_BODY,
  FONT_HEADLINE,
  FONT_MONO,
} from "../constants";
import { ModelProfile } from "../data";
import { SourceBadge } from "./SourceBadge";
import { useCameraContext } from "./VirtualCamera";

interface ModelCardProps {
  model: ModelProfile;
  side: "left" | "right";
  delay?: number;
  highlight?: boolean;
}

export const ModelCard: React.FC<ModelCardProps> = ({
  model,
  side,
  delay = 0,
  highlight = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { tiltY, tiltX, progress } = useCameraContext();

  // Entrance spring with slight overshoot
  const cardSpring = spring({
    frame: frame - delay,
    fps,
    config: {
      damping: 12,
      mass: 0.8,
      stiffness: 110,
    },
  });

  const slideX =
    side === "left"
      ? interpolate(cardSpring, [0, 1], [-120, 0])
      : interpolate(cardSpring, [0, 1], [120, 0]);

  const opacity = interpolate(cardSpring, [0, 1], [0, 1]);
  const scale = interpolate(cardSpring, [0, 1], [0.92, 1]);

  // Dynamic diagonal specular light sweep driven by CameraContext tilt & progress
  const sweepAngle = 115 + tiltY * 3.5 - tiltX * 1.5;
  const sweepCenter =
    interpolate(cardSpring, [0, 1], [-20, 45]) + progress * 65 + tiltY * 6;
  const sheenIntensity = highlight ? 0.14 : 0.07;

  const isLimited = model.accessStatus.toLowerCase().includes("limited");

  const badgeBg = isLimited
    ? "rgba(79, 139, 255, 0.15)"
    : "rgba(34, 197, 94, 0.15)";
  const badgeBorder = isLimited
    ? "rgba(79, 139, 255, 0.45)"
    : "rgba(34, 197, 94, 0.45)";
  const badgeColor = isLimited ? "#70A6FF" : "#4ADE80";

  return (
    <div
      style={{
        flex: 1,
        maxWidth: 800,
        backgroundColor: COLOR_CARD_BG,
        backgroundImage:
          "linear-gradient(155deg, rgba(255,255,255,0.04) 0%, rgba(11,13,18,0.25) 100%)",
        borderRadius: 16,
        border: `1.5px solid ${
          highlight ? model.primaryColor : "rgba(255, 255, 255, 0.12)"
        }`,
        boxShadow: highlight
          ? `0 0 35px ${model.primaryColor}40, inset 0 0 20px ${model.primaryColor}15`
          : "0 10px 40px rgba(0,0,0,0.5)",
        padding: 40,
        display: "flex",
        flexDirection: "column",
        gap: 24,
        transform: `translate3d(${slideX.toFixed(2)}px, 0px, 0px) scale(${scale.toFixed(4)})`,
        opacity,
        position: "relative",
        overflow: "hidden",
        willChange: "transform, opacity",
      }}
    >
      {/* Dynamic Camera-Coupled Specular Light Sweep */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `linear-gradient(${sweepAngle.toFixed(1)}deg, transparent ${(sweepCenter - 18).toFixed(1)}%, rgba(255, 255, 255, ${sheenIntensity}) ${sweepCenter.toFixed(1)}%, transparent ${(sweepCenter + 18).toFixed(1)}%)`,
          pointerEvents: "none",
          zIndex: 1,
        }}
      />

      {/* Top brand accent strip */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 4,
          background: `linear-gradient(90deg, ${model.gradientColors[0]}, ${model.gradientColors[1]})`,
        }}
      />

      {/* Header: Logo, Model Name, Vendor */}
      <div style={{ display: "flex", alignItems: "center", gap: 20, zIndex: 2 }}>
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: 16,
            background: "rgba(255, 255, 255, 0.05)",
            border: "1px solid rgba(255, 255, 255, 0.12)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 12,
            boxShadow: `0 0 20px ${model.primaryColor}33`,
          }}
        >
          <Img
            src={staticFile(model.logoPath)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
            }}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <span
            style={{
              fontFamily: FONT_HEADLINE,
              fontSize: 44,
              fontWeight: 800,
              color: COLOR_TEXT,
              letterSpacing: "-0.02em",
              lineHeight: 1.1,
            }}
          >
            {model.name}
          </span>
          <span
            style={{
              fontFamily: FONT_BODY,
              fontSize: 20,
              color: model.primaryColor,
              fontWeight: 600,
              marginTop: 4,
            }}
          >
            {model.vendor}
          </span>
        </div>
      </div>

      {/* Status & Release Badge Row */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, zIndex: 2 }}>
        {/* Availability Badge */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 16px",
            borderRadius: 8,
            backgroundColor: badgeBg,
            border: `1px solid ${badgeBorder}`,
            color: badgeColor,
            fontFamily: FONT_MONO,
            fontSize: 16,
            fontWeight: 700,
            letterSpacing: "0.04em",
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              backgroundColor: badgeColor,
              boxShadow: `0 0 8px ${badgeColor}`,
            }}
          />
          {model.accessStatus.toUpperCase()}
        </div>

        {/* Release Date Badge */}
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            padding: "8px 16px",
            borderRadius: 8,
            backgroundColor: "rgba(255, 255, 255, 0.05)",
            border: "1px solid rgba(255, 255, 255, 0.1)",
            color: COLOR_TEXT_MUTED,
            fontFamily: FONT_MONO,
            fontSize: 16,
            fontWeight: 600,
          }}
        >
          Released: {model.releaseDate}
        </div>
      </div>

      {/* Access Details Body */}
      <div
        style={{
          fontFamily: FONT_BODY,
          fontSize: 20,
          color: COLOR_TEXT,
          lineHeight: 1.45,
          opacity: 0.9,
          background: "rgba(0, 0, 0, 0.25)",
          padding: "16px 20px",
          borderRadius: 8,
          border: "1px solid rgba(255, 255, 255, 0.05)",
          zIndex: 2,
        }}
      >
        <span
          style={{
            color: COLOR_TEXT_MUTED,
            display: "block",
            fontSize: 14,
            fontFamily: FONT_MONO,
            marginBottom: 4,
          }}
        >
          DEPLOYMENT SCOPE
        </span>
        {model.accessDetail}
      </div>

      {/* Pricing Row */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "rgba(0, 0, 0, 0.25)",
          padding: "16px 20px",
          borderRadius: 8,
          border: "1px solid rgba(255, 255, 255, 0.05)",
          zIndex: 2,
        }}
      >
        <div>
          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: 14,
              color: COLOR_TEXT_MUTED,
              display: "block",
            }}
          >
            API TOKEN PRICING (1M IN / OUT)
          </span>
          <span
            style={{
              fontFamily: FONT_MONO,
              fontSize: 22,
              fontWeight: 700,
              color: model.primaryColor,
              marginTop: 4,
              display: "block",
            }}
          >
            {model.pricing.pricingNote}
          </span>
        </div>
      </div>

      {/* Source Attribution */}
      <div style={{ marginTop: "auto", zIndex: 2 }}>
        <SourceBadge source={model.pricing.source} />
      </div>
    </div>
  );
};
