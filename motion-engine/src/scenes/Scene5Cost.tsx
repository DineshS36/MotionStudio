import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  COLOR_CLAUDE,
  COLOR_GEMINI_BLUE,
  COLOR_TEXT,
  COLOR_TEXT_MUTED,
  COLOR_WINNER_GOLD,
  COLOR_WINNER_GOLD_GLOW,
  FONT_BODY,
  FONT_HEADLINE,
  FONT_MONO,
  SAFE_MARGIN,
} from "../constants";
import { VIDEO_DATA } from "../data";
import { CaptionOverlay } from "../components/CaptionOverlay";
import { Counter } from "../components/Counter";
import { ImpactFX } from "../components/ImpactFX";
import { KineticText } from "../components/KineticText";
import { ParallaxLayer } from "../components/ParallaxLayer";
import { SourceBadge } from "../components/SourceBadge";
import { VirtualCamera } from "../components/VirtualCamera";

export const Scene5Cost: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Camera: Top-down then tilt up smoothly
  const cameraTiltX = interpolate(frame, [0, 80], [20, 2], {
    extrapolateRight: "clamp",
  });

  // Header entrance
  const headerSpring = spring({
    frame,
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 120 },
  });
  const headerY = interpolate(headerSpring, [0, 1], [-30, 0]);
  const headerOpacity = interpolate(headerSpring, [0, 1], [0, 1]);

  // Tower rising springs (ratio ~3:1 matching $51 vs $16)
  const geminiTowerSpring = spring({
    frame: frame - 20,
    fps,
    config: { damping: 14, mass: 0.8, stiffness: 100 },
  });
  const geminiTowerHeight = interpolate(geminiTowerSpring, [0, 1], [0, 95]);

  const claudeTowerSpring = spring({
    frame: frame - 32,
    fps,
    config: { damping: 14, mass: 0.9, stiffness: 90 },
  });
  const claudeTowerHeight = interpolate(claudeTowerSpring, [0, 1], [0, 275]);

  // Win callout pop at frame 75
  const calloutFrame = 75;
  const calloutSpring = spring({
    frame: frame - calloutFrame,
    fps,
    config: { damping: 12, mass: 0.5, stiffness: 160 },
  });
  const calloutScale = interpolate(calloutSpring, [0, 1], [0.8, 1]);
  const calloutOpacity = interpolate(calloutSpring, [0, 1], [0, 1]);

  return (
    <VirtualCamera
      preset="whip-settle"
      tiltX={cameraTiltX}
      scaleEnd={1.06}
      impactFrame={calloutFrame}
      impactStrength={0.9}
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
          perspective: 1200,
        }}
      >
        {/* Top Header */}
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
                  color: COLOR_WINNER_GOLD,
                  letterSpacing: "0.15em",
                }}
              >
                ROUND 04 // ECONOMIC EFFICIENCY
              </span>
              <KineticText
                as="h2"
                text="Almost the same score. About 3x cheaper."
                delay={4}
                stagger={3}
                highlightWords={{
                  About: COLOR_WINNER_GOLD,
                  "3x": COLOR_WINNER_GOLD,
                  "cheaper.": COLOR_WINNER_GOLD,
                }}
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 48,
                  fontWeight: 800,
                  color: COLOR_TEXT,
                  margin: "4px 0 0 0",
                  letterSpacing: "-0.02em",
                  lineHeight: 1.1,
                }}
              />
            </div>

            <SourceBadge source={VIDEO_DATA.cost.source} />
          </div>
        </ParallaxLayer>

        {/* Central 3x Advantage Banner Row with Beat ImpactFX */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            marginTop: 10,
            transform: `scale(${calloutScale.toFixed(4)})`,
            opacity: calloutOpacity,
          }}
        >
          <ImpactFX
            triggerFrame={calloutFrame}
            duration={6}
            color={COLOR_WINNER_GOLD}
            ringSize={340}
          >
            <div
              style={{
                backgroundColor: "rgba(255, 209, 102, 0.15)",
                border: `1.5px solid ${COLOR_WINNER_GOLD}`,
                borderRadius: 30,
                padding: "10px 28px",
                boxShadow: `0 0 30px ${COLOR_WINNER_GOLD_GLOW}`,
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}
            >
              <span style={{ fontSize: 20 }}>💰</span>
              <span
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 22,
                  fontWeight: 800,
                  color: COLOR_WINNER_GOLD,
                  letterSpacing: "0.02em",
                }}
              >
                CARBON CUTS COST BY ~68% PER COMPLETED TASK
              </span>
            </div>
          </ImpactFX>
        </div>

        {/* 3D Cost Comparison Columns (Gemini Left, Claude Right) */}
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-end",
            gap: 140,
            height: 380,
            marginBottom: 70,
            position: "relative",
          }}
        >
          {/* Gemini 4 Carbon (LEFT) - $16 / task */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              width: 380,
            }}
          >
            <div style={{ textAlign: "center", marginBottom: 16 }}>
              <div
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 24,
                  fontWeight: 800,
                  color: COLOR_GEMINI_BLUE,
                  letterSpacing: "0.02em",
                }}
              >
                GEMINI 4 CARBON
              </div>
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 64,
                  fontWeight: 800,
                  color: COLOR_WINNER_GOLD,
                  textShadow: `0 0 20px ${COLOR_WINNER_GOLD_GLOW}`,
                }}
              >
                <Counter
                  prefix="~$ "
                  to={16}
                  delay={25}
                  duration={40}
                  fontSize={64}
                  color={COLOR_WINNER_GOLD}
                />
              </div>
              <span
                style={{
                  fontFamily: FONT_BODY,
                  fontSize: 16,
                  color: COLOR_TEXT_MUTED,
                }}
              >
                per completed benchmark task
              </span>
            </div>

            <div
              style={{
                width: 240,
                height: geminiTowerHeight,
                background: `linear-gradient(180deg, ${COLOR_GEMINI_BLUE} 0%, rgba(79, 139, 255, 0.3) 100%)`,
                borderRadius: "12px 12px 0 0",
                border: `2px solid ${COLOR_WINNER_GOLD}`,
                boxShadow: `0 0 35px ${COLOR_WINNER_GOLD_GLOW}`,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "center",
                position: "relative",
              }}
            >
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 16,
                  fontWeight: 700,
                  color: "#FFF",
                  backgroundColor: "rgba(0,0,0,0.6)",
                  padding: "4px 12px",
                  borderRadius: 6,
                }}
              >
                HIGH EFFICIENCY
              </span>
            </div>

            <div
              style={{
                marginTop: 16,
                textAlign: "center",
                backgroundColor: "rgba(255, 255, 255, 0.05)",
                padding: "12px 20px",
                borderRadius: 8,
                border: "1px solid rgba(255, 255, 255, 0.08)",
                width: "100%",
                boxSizing: "border-box",
              }}
            >
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 13,
                  color: COLOR_TEXT_MUTED,
                }}
              >
                API TOKEN PRICING
              </div>
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 18,
                  fontWeight: 700,
                  color: COLOR_TEXT,
                  marginTop: 4,
                }}
              >
                $2 / $10 intro ($4 / $20 std)
              </div>
            </div>
          </div>

          {/* Claude Opus 5.5 (RIGHT) - $51 / task */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              width: 380,
            }}
          >
            <div style={{ textAlign: "center", marginBottom: 16 }}>
              <div
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 24,
                  fontWeight: 800,
                  color: COLOR_CLAUDE,
                  letterSpacing: "0.02em",
                }}
              >
                CLAUDE OPUS 5.5
              </div>
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 64,
                  fontWeight: 800,
                  color: "#F2F2F2",
                }}
              >
                <Counter
                  prefix="~$ "
                  to={51}
                  delay={35}
                  duration={45}
                  fontSize={64}
                  color="#F2F2F2"
                />
              </div>
              <span
                style={{
                  fontFamily: FONT_BODY,
                  fontSize: 16,
                  color: COLOR_TEXT_MUTED,
                }}
              >
                per completed benchmark task
              </span>
            </div>

            <div
              style={{
                width: 240,
                height: claudeTowerHeight,
                background: `linear-gradient(180deg, ${COLOR_CLAUDE} 0%, rgba(217, 119, 87, 0.2) 100%)`,
                borderRadius: "12px 12px 0 0",
                border: "1.5px solid rgba(217, 119, 87, 0.6)",
                boxShadow: "0 0 25px rgba(217, 119, 87, 0.3)",
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                alignItems: "center",
                position: "relative",
              }}
            >
              <span
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 16,
                  fontWeight: 700,
                  color: "#FFF",
                  backgroundColor: "rgba(0,0,0,0.6)",
                  padding: "4px 12px",
                  borderRadius: 6,
                }}
              >
                PREMIUM COMPUTE
              </span>
            </div>

            <div
              style={{
                marginTop: 16,
                textAlign: "center",
                backgroundColor: "rgba(255, 255, 255, 0.05)",
                padding: "12px 20px",
                borderRadius: 8,
                border: "1px solid rgba(255, 255, 255, 0.08)",
                width: "100%",
                boxSizing: "border-box",
              }}
            >
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 13,
                  color: COLOR_TEXT_MUTED,
                }}
              >
                API TOKEN PRICING
              </div>
              <div
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 18,
                  fontWeight: 700,
                  color: COLOR_TEXT,
                  marginTop: 4,
                }}
              >
                $4 in / $20 out per 1M
              </div>
            </div>
          </div>
        </div>

        <CaptionOverlay sceneId="scene5" />
      </div>
    </VirtualCamera>
  );
};
