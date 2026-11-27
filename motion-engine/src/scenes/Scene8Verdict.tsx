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
import { ImpactFX } from "../components/ImpactFX";
import { KineticText } from "../components/KineticText";
import { ParallaxLayer } from "../components/ParallaxLayer";
import { SourceBadge } from "../components/SourceBadge";
import { VirtualCamera } from "../components/VirtualCamera";

export const Scene8Verdict: React.FC = () => {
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

  // Left card spring
  const leftSpring = spring({
    frame: frame - 4,
    fps,
    config: { damping: 14, mass: 0.8, stiffness: 120 },
  });
  const leftX = interpolate(leftSpring, [0, 1], [-60, 0]);
  const leftOpacity = interpolate(leftSpring, [0, 1], [0, 1]);

  // Right card spring
  const rightSpring = spring({
    frame: frame - 10,
    fps,
    config: { damping: 14, mass: 0.8, stiffness: 120 },
  });
  const rightX = interpolate(rightSpring, [0, 1], [60, 0]);
  const rightOpacity = interpolate(rightSpring, [0, 1], [0, 1]);

  // Final End Card overlay reveal (frames 120 - 210)
  const endCardBeat = 120;
  const endCardSpring = spring({
    frame: frame - endCardBeat,
    fps,
    config: { damping: 12, mass: 0.7, stiffness: 120 },
  });
  const endCardScale = interpolate(endCardSpring, [0, 1], [0.85, 1]);
  const endCardOpacity = interpolate(endCardSpring, [0, 1], [0, 1]);
  const bgDim = interpolate(endCardSpring, [0, 1], [1, 0.2]);

  return (
    <VirtualCamera
      preset="push-in"
      scaleEnd={1.06}
      impactFrame={endCardBeat}
      impactStrength={1.0}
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
              <span
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 16,
                  fontWeight: 700,
                  color: COLOR_WINNER_GOLD,
                  letterSpacing: "0.15em",
                }}
              >
                FINAL SUMMARY // DECISION MATRIX
              </span>
              <KineticText
                as="h2"
                text={VIDEO_DATA.verdict.headline}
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

            <SourceBadge source={VIDEO_DATA.verdict.source} />
          </div>
        </ParallaxLayer>

        {/* Split Screen Columns (Gemini Left, Claude Right) */}
        <div
          style={{
            display: "flex",
            gap: 40,
            alignItems: "stretch",
            justifyContent: "center",
            opacity: bgDim,
            margin: "auto 0",
            flex: 1,
            maxHeight: 520,
          }}
        >
          {/* Pick Carbon If (LEFT) */}
          <div
            style={{
              flex: 1,
              backgroundColor: "rgba(18, 22, 33, 0.78)",
              border: `1.5px solid ${COLOR_GEMINI_BLUE}`,
              borderRadius: 16,
              padding: "36px 32px",
              display: "flex",
              flexDirection: "column",
              gap: 20,
              transform: `translate3d(${leftX.toFixed(2)}px, 0px, 0px)`,
              opacity: leftOpacity,
              boxShadow: "0 0 35px rgba(79, 139, 255, 0.25)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: 14,
                  backgroundColor: "rgba(79, 139, 255, 0.15)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 10,
                }}
              >
                <Img
                  src={staticFile("/logos/gemini.svg")}
                  style={{ width: "100%", height: "100%" }}
                />
              </div>
              <div>
                <span
                  style={{
                    fontFamily: FONT_HEADLINE,
                    fontSize: 28,
                    fontWeight: 800,
                    color: COLOR_GEMINI_BLUE,
                  }}
                >
                  Pick Gemini 4 Carbon if:
                </span>
                <span
                  style={{
                    fontFamily: FONT_BODY,
                    fontSize: 14,
                    color: COLOR_TEXT_MUTED,
                    display: "block",
                  }}
                >
                  Google DeepMind • Focus on Security & Scale
                </span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 14,
                marginTop: 10,
              }}
            >
              {VIDEO_DATA.verdict.geminiRecommendations.map((point, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 12,
                    fontFamily: FONT_BODY,
                    fontSize: 18,
                    color: COLOR_TEXT,
                    lineHeight: 1.4,
                  }}
                >
                  <span
                    style={{
                      color: COLOR_GEMINI_BLUE,
                      fontSize: 20,
                      lineHeight: 1,
                    }}
                  >
                    ✔
                  </span>
                  <span>{point}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Pick Opus 5.5 If (RIGHT) */}
          <div
            style={{
              flex: 1,
              backgroundColor: "rgba(18, 22, 33, 0.78)",
              border: `1.5px solid ${COLOR_CLAUDE}`,
              borderRadius: 16,
              padding: "36px 32px",
              display: "flex",
              flexDirection: "column",
              gap: 20,
              transform: `translate3d(${rightX.toFixed(2)}px, 0px, 0px)`,
              opacity: rightOpacity,
              boxShadow: "0 0 35px rgba(217, 119, 87, 0.25)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: 14,
                  backgroundColor: "rgba(217, 119, 87, 0.15)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 12,
                }}
              >
                <Img
                  src={staticFile("/logos/claude.svg")}
                  style={{ width: "100%", height: "100%" }}
                />
              </div>
              <div>
                <span
                  style={{
                    fontFamily: FONT_HEADLINE,
                    fontSize: 28,
                    fontWeight: 800,
                    color: COLOR_CLAUDE,
                  }}
                >
                  Pick Claude Opus 5.5 if:
                </span>
                <span
                  style={{
                    fontFamily: FONT_BODY,
                    fontSize: 14,
                    color: COLOR_TEXT_MUTED,
                    display: "block",
                  }}
                >
                  Anthropic • Instant Production Agent
                </span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 14,
                marginTop: 10,
              }}
            >
              {VIDEO_DATA.verdict.claudeRecommendations.map((point, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 12,
                    fontFamily: FONT_BODY,
                    fontSize: 18,
                    color: COLOR_TEXT,
                    lineHeight: 1.4,
                  }}
                >
                  <span
                    style={{ color: COLOR_CLAUDE, fontSize: 20, lineHeight: 1 }}
                  >
                    ✔
                  </span>
                  <span>{point}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* High-Impact End Card (Reveals at frame 120, no expensive backdropFilter) */}
        {endCardOpacity > 0 && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 60,
              pointerEvents: "none",
            }}
          >
            <ParallaxLayer depth={0.2}>
              <ImpactFX
                triggerFrame={endCardBeat}
                duration={6}
                color={COLOR_WINNER_GOLD}
                ringSize={460}
              >
                <div
                  style={{
                    backgroundColor: "rgba(11, 13, 18, 0.96)",
                    backgroundImage:
                      "radial-gradient(circle at 50% 0%, rgba(255, 209, 102, 0.12) 0%, rgba(11, 13, 18, 0) 65%)",
                    border: `2px solid ${COLOR_WINNER_GOLD}`,
                    borderRadius: 24,
                    padding: "60px 80px",
                    maxWidth: 1300,
                    textAlign: "center",
                    boxShadow: `0 0 80px ${COLOR_WINNER_GOLD_GLOW}, 0 20px 60px rgba(0,0,0,0.85)`,
                    transform: `scale(${endCardScale.toFixed(4)})`,
                    opacity: endCardOpacity,
                  }}
                >
                  <div
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 16,
                      color: COLOR_WINNER_GOLD,
                      letterSpacing: "0.2em",
                      marginBottom: 16,
                    }}
                  >
                    THE ARCHITECT&apos;S RULE
                  </div>
                  <KineticText
                    as="h1"
                    text="Test on YOUR tasks,"
                    delay={endCardBeat + 4}
                    stagger={3}
                    highlightWords={{ YOUR: COLOR_WINNER_GOLD }}
                    style={{
                      fontFamily: FONT_HEADLINE,
                      fontSize: 74,
                      fontWeight: 900,
                      color: COLOR_TEXT,
                      margin: 0,
                      lineHeight: 1.15,
                      letterSpacing: "-0.02em",
                    }}
                  />
                  <KineticText
                    as="div"
                    text="not just benchmarks."
                    delay={endCardBeat + 14}
                    stagger={3}
                    highlightWords={{ "benchmarks.": COLOR_GEMINI_BLUE }}
                    style={{
                      fontFamily: FONT_HEADLINE,
                      fontSize: 74,
                      fontWeight: 900,
                      color: COLOR_TEXT,
                      margin: 0,
                      lineHeight: 1.15,
                      letterSpacing: "-0.02em",
                    }}
                  />
                  <p
                    style={{
                      fontFamily: FONT_BODY,
                      fontSize: 24,
                      color: COLOR_TEXT_MUTED,
                      marginTop: 24,
                      marginBottom: 0,
                    }}
                  >
                    Enterprise workloads reward contextual alignment over
                    leaderboards.
                  </p>
                </div>
              </ImpactFX>
            </ParallaxLayer>
          </div>
        )}

        <CaptionOverlay sceneId="scene8" />
      </div>
    </VirtualCamera>
  );
};
