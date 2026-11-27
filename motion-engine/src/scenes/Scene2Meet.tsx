import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { COLOR_TEXT, FONT_HEADLINE, SAFE_MARGIN } from "../constants";
import { VIDEO_DATA } from "../data";
import { CaptionOverlay } from "../components/CaptionOverlay";
import { KineticText } from "../components/KineticText";
import { ModelCard } from "../components/ModelCard";
import { ParallaxLayer } from "../components/ParallaxLayer";
import { SourceBadge } from "../components/SourceBadge";
import { VirtualCamera } from "../components/VirtualCamera";

export const Scene2Meet: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Header entrance
  const headerSpring = spring({
    frame,
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 120 },
  });
  const headerY = interpolate(headerSpring, [0, 1], [-30, 0]);
  const headerOpacity = interpolate(headerSpring, [0, 1], [0, 1]);

  // Dynamic camera tilt toward cards as they enter
  const cameraTiltY = interpolate(
    frame,
    [0, 20, 45, 90, 150],
    [0, 2.8, -2.5, 0.5, 0],
    { extrapolateRight: "clamp" }
  );

  return (
    <VirtualCamera
      preset="whip-settle"
      tiltY={cameraTiltY}
      scaleEnd={1.06}
      impactFrame={26}
      impactStrength={0.65}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          padding: SAFE_MARGIN,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          position: "relative",
        }}
      >
        {/* Top Header Row on Subtle Foreground HUD Plane */}
        <ParallaxLayer depth={0.14}>
          <div
            style={{
              transform: `translate3d(0px, ${headerY.toFixed(2)}px, 0px)`,
              opacity: headerOpacity,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
              paddingBottom: 16,
            }}
          >
            <div>
              <span
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 16,
                  fontWeight: 700,
                  color: "#8E95A5",
                  letterSpacing: "0.15em",
                  textTransform: "uppercase",
                }}
              >
                ROUND 01 // OVERVIEW & ACCESS
              </span>
              <KineticText
                as="h2"
                text={VIDEO_DATA.meet.headline}
                delay={4}
                stagger={3}
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 48,
                  fontWeight: 800,
                  color: COLOR_TEXT,
                  margin: "4px 0 0 0",
                  letterSpacing: "-0.02em",
                }}
              />
            </div>

            <SourceBadge source={VIDEO_DATA.meet.source} />
          </div>
        </ParallaxLayer>

        {/* Dual Model Cards (Gemini Left, Claude Right) */}
        <div
          style={{
            display: "flex",
            gap: 40,
            alignItems: "stretch",
            justifyContent: "center",
            margin: "auto 0",
            flex: 1,
            maxHeight: 520,
          }}
        >
          {/* Gemini 4 Carbon (LEFT) - Enters at frame 10 */}
          <ModelCard
            model={VIDEO_DATA.models.gemini}
            side="left"
            delay={10}
            highlight={frame < 70}
          />

          {/* Claude Opus 5.5 (RIGHT) - Enters at frame 26 */}
          <ModelCard
            model={VIDEO_DATA.models.claude}
            side="right"
            delay={26}
            highlight={frame >= 70}
          />
        </div>

        <CaptionOverlay sceneId="scene2" />
      </div>
    </VirtualCamera>
  );
};
