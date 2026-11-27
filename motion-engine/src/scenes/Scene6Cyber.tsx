import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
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

export const Scene6Cyber: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Gemini color flooding the background
  const floodOpacity = interpolate(frame, [0, 40], [0.2, 0.5], {
    extrapolateRight: "clamp",
  });

  // Header entrance
  const headerSpring = spring({
    frame,
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 120 },
  });
  const headerY = interpolate(headerSpring, [0, 1], [-25, 0]);
  const headerOpacity = interpolate(headerSpring, [0, 1], [0, 1]);

  const gauges = VIDEO_DATA.cybersecurity.metrics;
  const radius = 64;
  const circumference = 2 * Math.PI * radius;

  // Shield entrance at frame 60
  const shieldBeat = 60;
  const shieldSpring = spring({
    frame: frame - shieldBeat,
    fps,
    config: { damping: 12, mass: 0.7, stiffness: 130 },
  });
  const shieldScale = interpolate(shieldSpring, [0, 1], [0.6, 1]);
  const shieldOpacity = interpolate(shieldSpring, [0, 1], [0, 1]);

  return (
    <VirtualCamera
      preset="impact-punch"
      tiltY={1.5}
      scaleEnd={1.06}
      impactFrame={shieldBeat}
      impactStrength={0.95}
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
          overflow: "hidden",
        }}
      >
        {/* Gemini Color Flood Aura on Background Parallax Plane (no heavy CSS blur filter) */}
        <ParallaxLayer
          depth={-0.4}
          style={{
            position: "absolute",
            inset: -120,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              background: `radial-gradient(ellipse at 32% 50%, rgba(79, 139, 255, ${floodOpacity.toFixed(3)}) 0%, rgba(155, 107, 255, 0.22) 38%, rgba(11, 13, 18, 0) 72%)`,
            }}
          />
        </ParallaxLayer>

        {/* Top Header */}
        <ParallaxLayer depth={0.14} style={{ zIndex: 10 }}>
          <div
            style={{
              transform: `translate3d(0px, ${headerY.toFixed(2)}px, 0px)`,
              opacity: headerOpacity,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              borderBottom: "1px solid rgba(79, 139, 255, 0.3)",
              paddingBottom: 16,
            }}
          >
            <div>
              <span
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 16,
                  fontWeight: 700,
                  color: COLOR_GEMINI_BLUE,
                  letterSpacing: "0.15em",
                }}
              >
                ROUND 05 // SYSTEM RESILIENCE & DEFENSE
              </span>
              <KineticText
                as="h2"
                text={VIDEO_DATA.cybersecurity.headline}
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

            <SourceBadge source={VIDEO_DATA.cybersecurity.source} />
          </div>
        </ParallaxLayer>

        {/* Cyber Centerpiece: 3 Radial Gauges + Shield */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 30,
            zIndex: 10,
            margin: "auto 0",
            flex: 1,
            maxHeight: 520,
          }}
        >
          {/* Three Radial Gauges */}
          <div style={{ display: "flex", gap: 24, flex: 1 }}>
            {gauges.map((gauge, index) => {
              const gaugeDelay = 15 + index * 12;
              const gSpring = spring({
                frame: frame - gaugeDelay,
                fps,
                config: { damping: 14, mass: 0.8, stiffness: 110 },
              });
              const gOpacity = interpolate(gSpring, [0, 1], [0, 1]);
              const gScale = interpolate(gSpring, [0, 1], [0.85, 1]);

              const progressRaw = interpolate(
                frame,
                [gaugeDelay + 10, gaugeDelay + 50],
                [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
              );
              const easedProgress =
                progressRaw === 1 ? 1 : 1 - Math.pow(2, -10 * progressRaw);
              const strokeOffset =
                circumference * (1 - (gauge.value / 100) * easedProgress);

              return (
                <div
                  key={gauge.id}
                  style={{
                    flex: 1,
                    backgroundColor: "rgba(18, 22, 33, 0.85)",
                    border: "1.5px solid rgba(79, 139, 255, 0.35)",
                    borderRadius: 16,
                    padding: "24px 20px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 16,
                    boxShadow: "0 10px 30px rgba(0, 0, 0, 0.4)",
                    transform: `scale(${gScale.toFixed(4)})`,
                    opacity: gOpacity,
                  }}
                >
                  {/* Gauge SVG */}
                  <div style={{ position: "relative", width: 150, height: 150 }}>
                    <svg
                      width="150"
                      height="150"
                      viewBox="0 0 150 150"
                      style={{ transform: "rotate(-90deg)" }}
                    >
                      <circle
                        cx="75"
                        cy="75"
                        r={radius}
                        fill="none"
                        stroke="rgba(255, 255, 255, 0.08)"
                        strokeWidth="12"
                      />
                      <circle
                        cx="75"
                        cy="75"
                        r={radius}
                        fill="none"
                        stroke={COLOR_GEMINI_BLUE}
                        strokeWidth="12"
                        strokeDasharray={circumference}
                        strokeDashoffset={strokeOffset}
                        strokeLinecap="round"
                      />
                    </svg>

                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Counter
                        to={gauge.value}
                        decimals={1}
                        suffix="%"
                        delay={gaugeDelay + 10}
                        duration={40}
                        fontSize={28}
                        color="#FFF"
                      />
                    </div>
                  </div>

                  <div style={{ textAlign: "center" }}>
                    <span
                      style={{
                        fontFamily: FONT_HEADLINE,
                        fontSize: 22,
                        fontWeight: 700,
                        color: COLOR_TEXT,
                        display: "block",
                      }}
                    >
                      {gauge.label}
                    </span>
                    <span
                      style={{
                        fontFamily: FONT_BODY,
                        fontSize: 14,
                        color: COLOR_TEXT_MUTED,
                        marginTop: 4,
                        display: "block",
                        lineHeight: 1.3,
                      }}
                    >
                      {gauge.benchmark}
                    </span>
                  </div>

                  <SourceBadge source={gauge.source} style={{ fontSize: 10 }} />
                </div>
              );
            })}
          </div>

          {/* Prompt Injection 0.0% Breach Shield Fortress Card with ImpactFX */}
          <ImpactFX
            triggerFrame={shieldBeat}
            duration={6}
            color={COLOR_WINNER_GOLD}
            ringSize={360}
          >
            <div
              style={{
                width: 360,
                backgroundColor: "rgba(18, 22, 33, 0.92)",
                border: `2px solid ${COLOR_WINNER_GOLD}`,
                borderRadius: 16,
                padding: "28px 24px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: 16,
                transform: `scale(${shieldScale.toFixed(4)})`,
                opacity: shieldOpacity,
                boxShadow: "0 0 35px rgba(255, 209, 102, 0.3)",
              }}
            >
              <div
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: "50%",
                  backgroundColor: "rgba(255, 209, 102, 0.15)",
                  border: `1.5px solid ${COLOR_WINNER_GOLD}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 0 20px rgba(255, 209, 102, 0.4)",
                }}
              >
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 2L4 5V11.5C4 16.5 7.5 21.1 12 22C16.5 21.1 20 16.5 20 11.5V5L12 2Z"
                    stroke={COLOR_WINNER_GOLD}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="rgba(255, 209, 102, 0.2)"
                  />
                  <path
                    d="M9 12L11 14L15 10"
                    stroke="#FFF"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              <div>
                <div
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 54,
                    fontWeight: 900,
                    color: COLOR_WINNER_GOLD,
                    lineHeight: 1,
                    letterSpacing: "-0.03em",
                  }}
                >
                  <Counter
                    to={0.0}
                    decimals={1}
                    suffix="%"
                    delay={65}
                    duration={30}
                    fontSize={54}
                    color={COLOR_WINNER_GOLD}
                  />
                </div>
                <span
                  style={{
                    fontFamily: FONT_HEADLINE,
                    fontSize: 20,
                    fontWeight: 800,
                    color: "#FFF",
                    marginTop: 6,
                    display: "block",
                  }}
                >
                  PROMPT INJECTION ATTACK RATE
                </span>
                <span
                  style={{
                    fontFamily: FONT_BODY,
                    fontSize: 15,
                    color: COLOR_TEXT_MUTED,
                    marginTop: 6,
                    display: "block",
                    lineHeight: 1.3,
                  }}
                >
                  Zero breaches recorded on Gray Swan indirect prompt injection
                  test suite.
                </span>
              </div>

              <SourceBadge
                source={VIDEO_DATA.cybersecurity.graySwanPromptInjection.source}
                style={{ fontSize: 10 }}
              />
            </div>
          </ImpactFX>
        </div>

        <CaptionOverlay sceneId="scene6" />
      </div>
    </VirtualCamera>
  );
};
