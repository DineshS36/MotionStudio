import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  COLOR_CLAUDE,
  COLOR_GEMINI_BLUE,
  COLOR_GEMINI_VIOLET,
  COLOR_TEXT,
  COLOR_WINNER_GOLD,
  FONT_HEADLINE,
  FONT_MONO,
  SAFE_MARGIN,
} from "../constants";
import { VIDEO_DATA } from "../data";
import { Bar } from "../components/Bar";
import { CaptionOverlay } from "../components/CaptionOverlay";
import { ImpactFX } from "../components/ImpactFX";
import { KineticText } from "../components/KineticText";
import { ParallaxLayer } from "../components/ParallaxLayer";
import { SourceBadge } from "../components/SourceBadge";
import { VirtualCamera } from "../components/VirtualCamera";

export const Scene3Intelligence: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Header entrance
  const headerSpring = spring({
    frame,
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 120 },
  });
  const headerY = interpolate(headerSpring, [0, 1], [-25, 0]);
  const headerOpacity = interpolate(headerSpring, [0, 1], [0, 1]);

  // Camera low-angle and push toward the winner
  const cameraTiltX = interpolate(frame, [0, 120], [-5.5, -1.8], {
    extrapolateRight: "clamp",
  });
  const cameraPanX = interpolate(frame, [40, 180], [0, 28], {
    extrapolateRight: "clamp",
  });

  // Winner bar finishes at delay(15) + 10 + duration(50) = 75
  const winBeatFrame = 75;

  return (
    <VirtualCamera
      preset="push-in"
      tiltX={cameraTiltX}
      panX={cameraPanX}
      scaleEnd={1.08}
      impactFrame={winBeatFrame}
      impactStrength={0.85}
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
        {/* Header */}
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
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span
                  style={{
                    fontFamily: FONT_HEADLINE,
                    fontSize: 16,
                    fontWeight: 700,
                    color: "#8E95A5",
                    letterSpacing: "0.15em",
                  }}
                >
                  ROUND 02 // REASONING SYNTHESIS
                </span>
                <span
                  style={{
                    padding: "3px 10px",
                    borderRadius: 4,
                    backgroundColor: "rgba(255, 209, 102, 0.15)",
                    border: "1px solid rgba(255, 209, 102, 0.5)",
                    color: COLOR_WINNER_GOLD,
                    fontFamily: FONT_MONO,
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: "0.06em",
                  }}
                >
                  {VIDEO_DATA.intelligence.labelNote.toUpperCase()}
                </span>
              </div>

              <KineticText
                as="h2"
                text={`${VIDEO_DATA.intelligence.headline}: ${VIDEO_DATA.intelligence.benchmarkName} ${VIDEO_DATA.intelligence.version}`}
                delay={4}
                stagger={2}
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 46,
                  fontWeight: 800,
                  color: COLOR_TEXT,
                  margin: "4px 0 0 0",
                  letterSpacing: "-0.02em",
                }}
              />
            </div>

            <SourceBadge source={VIDEO_DATA.intelligence.source} />
          </div>
        </ParallaxLayer>

        {/* Big Horizontal Bar Race Container with Winner ImpactFX */}
        <ImpactFX
          triggerFrame={winBeatFrame}
          duration={6}
          color={COLOR_WINNER_GOLD}
          x="84%"
          y="28%"
          ringSize={280}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 40,
              maxWidth: 1500,
              width: "100%",
              margin: "0 auto",
              backgroundColor: "rgba(18, 22, 33, 0.72)",
              padding: "44px 50px",
              borderRadius: 16,
              border: "1px solid rgba(255, 255, 255, 0.1)",
              boxShadow: "0 20px 50px rgba(0, 0, 0, 0.5)",
            }}
          >
            {/* Gemini 4 Carbon (Top Bar, WINNER) */}
            <Bar
              label="Gemini 4 Carbon"
              sublabel="Google DeepMind (Reported Oct 2026)"
              value={VIDEO_DATA.intelligence.gemini.score}
              rivalValue={VIDEO_DATA.intelligence.claude.score}
              maxValue={70}
              decimals={0}
              unit=" pts"
              isWinner={true}
              barColor={COLOR_GEMINI_BLUE}
              gradientColors={[COLOR_GEMINI_BLUE, COLOR_GEMINI_VIOLET]}
              delay={15}
              duration={50}
              source={VIDEO_DATA.intelligence.gemini.source}
              height={74}
            />

            {/* Claude Opus 5.5 (Bottom Bar) */}
            <Bar
              label="Claude Opus 5.5"
              sublabel="Anthropic (Sep 2026)"
              value={VIDEO_DATA.intelligence.claude.score}
              maxValue={70}
              decimals={0}
              unit=" pts"
              isWinner={false}
              barColor={COLOR_CLAUDE}
              gradientColors={["#D97757", "#F09A7D"]}
              delay={27}
              duration={50}
              source={VIDEO_DATA.intelligence.claude.source}
              height={74}
            />
          </div>
        </ImpactFX>

        <CaptionOverlay sceneId="scene3" />
      </div>
    </VirtualCamera>
  );
};
