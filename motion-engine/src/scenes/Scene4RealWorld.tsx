import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  COLOR_CLAUDE,
  COLOR_GEMINI_BLUE,
  COLOR_TEXT,
  COLOR_TEXT_MUTED,
  COLOR_WINNER_GOLD,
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

export const Scene4RealWorld: React.FC = () => {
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

  // Track & Dots Entrance (starts at frame 15)
  const trackSpring = spring({
    frame: frame - 15,
    fps,
    config: { damping: 14, mass: 0.8, stiffness: 110 },
  });
  const trackScale = interpolate(trackSpring, [0, 1], [0.95, 1]);
  const trackOpacity = interpolate(trackSpring, [0, 1], [0, 1]);

  // Animated dots movement on the benchmark axis (0% to 15%)
  const progressRaw = interpolate(frame, [25, 95], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const easedProgress =
    progressRaw === 1 ? 1 : 1 - Math.pow(2, -10 * progressRaw);

  const maxTrackVal = 15.0;
  const geminiPosPercent = (10.9 / maxTrackVal) * 100 * easedProgress;
  const claudePosPercent = (12.0 / maxTrackVal) * 100 * easedProgress;

  // Pulse when dots reach final near-touch position
  const touchFrame = 95;
  const touchPulse =
    frame >= touchFrame
      ? interpolate(Math.sin((frame - touchFrame) * 0.1), [-1, 1], [0.85, 1.15])
      : 1;

  // Additional metric: Terminal-Bench-Science 58.7% for Opus
  const scienceSpring = spring({
    frame: frame - 140,
    fps,
    config: { damping: 12, mass: 0.6, stiffness: 130 },
  });
  const scienceOpacity = interpolate(scienceSpring, [0, 1], [0, 1]);
  const scienceY = interpolate(scienceSpring, [0, 1], [20, 0]);

  return (
    <VirtualCamera
      preset="orbital-tilt"
      tiltY={-1.5}
      scaleEnd={1.06}
      impactFrame={touchFrame}
      impactStrength={0.75}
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
                  ROUND 03 // INDEPENDENT AGENT BENCHMARK
                </span>
                <span
                  style={{
                    padding: "3px 10px",
                    borderRadius: 4,
                    backgroundColor: "rgba(217, 119, 87, 0.15)",
                    border: "1px solid rgba(217, 119, 87, 0.5)",
                    color: COLOR_CLAUDE,
                    fontFamily: FONT_MONO,
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {VIDEO_DATA.realWorld.typeLabel.toUpperCase()}
                </span>
              </div>

              <KineticText
                as="h2"
                text={VIDEO_DATA.realWorld.benchmarkName}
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

            <SourceBadge source={VIDEO_DATA.realWorld.source} />
          </div>
        </ParallaxLayer>

        {/* Narrative Box & Precision Track with Beat ImpactFX */}
        <ImpactFX
          triggerFrame={touchFrame}
          duration={6}
          color={COLOR_CLAUDE}
          x="80%"
          y="56%"
          ringSize={220}
        >
          <div
            style={{
              backgroundColor: "rgba(18, 22, 33, 0.78)",
              borderRadius: 16,
              border: "1px solid rgba(255, 255, 255, 0.1)",
              padding: "36px 44px",
              display: "flex",
              flexDirection: "column",
              gap: 28,
              transform: `scale(${trackScale.toFixed(4)})`,
              opacity: trackOpacity,
            }}
          >
            {/* Subheading Narrative */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <span
                  style={{
                    fontFamily: FONT_HEADLINE,
                    fontSize: 28,
                    fontWeight: 700,
                    color: COLOR_TEXT,
                  }}
                >
                  Narrative Flip: Opus 5.5 claims #1 — but Carbon is on its heels
                </span>
                <p
                  style={{
                    fontFamily: FONT_BODY,
                    fontSize: 18,
                    color: COLOR_TEXT_MUTED,
                    margin: "6px 0 0 0",
                  }}
                >
                  206 multi-hour expert engineering tasks across 11 key industries
                </p>
              </div>

              {/* Score pill comparison */}
              <div style={{ display: "flex", gap: 20 }}>
                <div
                  style={{
                    padding: "10px 20px",
                    borderRadius: 8,
                    backgroundColor: "rgba(79, 139, 255, 0.15)",
                    border: `1.5px solid ${COLOR_GEMINI_BLUE}`,
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      color: COLOR_GEMINI_BLUE,
                      fontFamily: FONT_MONO,
                    }}
                  >
                    GEMINI 4 CARBON
                  </div>
                  <div
                    style={{
                      fontSize: 32,
                      fontWeight: 700,
                      color: "#FFF",
                      fontFamily: FONT_MONO,
                    }}
                  >
                    <Counter
                      to={10.9}
                      decimals={1}
                      suffix="%"
                      delay={25}
                      duration={60}
                      fontSize={32}
                    />
                  </div>
                </div>

                <div
                  style={{
                    padding: "10px 20px",
                    borderRadius: 8,
                    backgroundColor: "rgba(217, 119, 87, 0.15)",
                    border: `1.5px solid ${COLOR_CLAUDE}`,
                    textAlign: "center",
                    boxShadow: "0 0 20px rgba(217, 119, 87, 0.3)",
                  }}
                >
                  <div
                    style={{
                      fontSize: 13,
                      color: COLOR_CLAUDE,
                      fontFamily: FONT_MONO,
                    }}
                  >
                    CLAUDE OPUS 5.5 (#1)
                  </div>
                  <div
                    style={{
                      fontSize: 32,
                      fontWeight: 700,
                      color: COLOR_WINNER_GOLD,
                      fontFamily: FONT_MONO,
                    }}
                  >
                    <Counter
                      to={12.0}
                      decimals={1}
                      suffix="%"
                      delay={25}
                      duration={60}
                      fontSize={32}
                      color={COLOR_WINNER_GOLD}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Precision Track with Animated Dots Nearly Touching */}
            <div style={{ position: "relative", height: 110, marginTop: 10 }}>
              {/* Horizontal Axis Line */}
              <div
                style={{
                  position: "absolute",
                  top: 50,
                  left: 0,
                  right: 0,
                  height: 4,
                  backgroundColor: "rgba(255, 255, 255, 0.15)",
                  borderRadius: 2,
                }}
              />

              {/* Scale Tick Marks */}
              {[0, 3, 6, 9, 12, 15].map((val) => {
                const leftPercent = (val / maxTrackVal) * 100;
                return (
                  <div
                    key={val}
                    style={{
                      position: "absolute",
                      left: `${leftPercent}%`,
                      top: 42,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                    }}
                  >
                    <div
                      style={{
                        width: 2,
                        height: 20,
                        backgroundColor: "rgba(255, 255, 255, 0.3)",
                      }}
                    />
                    <span
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 13,
                        color: COLOR_TEXT_MUTED,
                        marginTop: 6,
                      }}
                    >
                      {val}%
                    </span>
                  </div>
                );
              })}

              {/* Gemini 4 Carbon Marker (LEFT / 10.9%) */}
              <div
                style={{
                  position: "absolute",
                  left: `${geminiPosPercent}%`,
                  top: 8,
                  transform: "translateX(-50%)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  zIndex: 5,
                }}
              >
                <div
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 14,
                    fontWeight: 700,
                    color: COLOR_GEMINI_BLUE,
                    backgroundColor: "rgba(11, 13, 18, 0.95)",
                    padding: "3px 10px",
                    borderRadius: 4,
                    border: `1px solid ${COLOR_GEMINI_BLUE}`,
                    marginBottom: 6,
                    whiteSpace: "nowrap",
                    transform: "translateX(-55px)",
                    boxShadow: "0 2px 10px rgba(0,0,0,0.5)",
                  }}
                >
                  Carbon: 10.9%
                </div>
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    backgroundColor: COLOR_GEMINI_BLUE,
                    boxShadow: `0 0 20px ${COLOR_GEMINI_BLUE}`,
                    border: "3px solid #FFF",
                  }}
                />
              </div>

              {/* Claude Opus 5.5 Marker (RIGHT / 12.0%) */}
              <div
                style={{
                  position: "absolute",
                  left: `${claudePosPercent}%`,
                  top: 8,
                  transform: `translateX(-50%) scale(${touchPulse.toFixed(3)})`,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  zIndex: 6,
                }}
              >
                <div
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 14,
                    fontWeight: 700,
                    color: COLOR_CLAUDE,
                    backgroundColor: "rgba(11, 13, 18, 0.95)",
                    padding: "3px 10px",
                    borderRadius: 4,
                    border: `1px solid ${COLOR_CLAUDE}`,
                    marginBottom: 6,
                    whiteSpace: "nowrap",
                    transform: "translateX(55px)",
                    boxShadow: "0 2px 10px rgba(0,0,0,0.5)",
                  }}
                >
                  Opus 5.5: 12.0%
                </div>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: "50%",
                    backgroundColor: COLOR_CLAUDE,
                    boxShadow: `0 0 25px ${COLOR_CLAUDE}`,
                    border: "3px solid #FFD166",
                  }}
                />
              </div>
            </div>

            {/* Bottom Callout: Terminal-Bench-Science & Gap Analysis */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                transform: `translate3d(0px, ${scienceY.toFixed(2)}px, 0px)`,
                opacity: scienceOpacity,
                borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                paddingTop: 16,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <span
                  style={{
                    fontFamily: FONT_HEADLINE,
                    fontSize: 18,
                    fontWeight: 700,
                    color: COLOR_CLAUDE,
                  }}
                >
                  Opus 5.5 Scientific Coding:
                </span>
                <span
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 18,
                    color: COLOR_TEXT,
                  }}
                >
                  Terminal-Bench-Science: <strong>58.7%</strong> (2x jump over
                  Opus 5: 29.0%)
                </span>
              </div>

              <SourceBadge source="Anthropic News & Terminal-Bench-Science 0.1" />
            </div>
          </div>
        </ImpactFX>

        <CaptionOverlay sceneId="scene4" />
      </div>
    </VirtualCamera>
  );
};
