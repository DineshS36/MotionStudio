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
  COLOR_WINNER_GOLD,
  FONT_HEADLINE,
  SAFE_MARGIN,
} from "../constants";
import { VIDEO_DATA } from "../data";
import { CaptionOverlay } from "../components/CaptionOverlay";
import { ImpactFX } from "../components/ImpactFX";
import { KineticText } from "../components/KineticText";
import { ParallaxLayer } from "../components/ParallaxLayer";
import { SourceBadge } from "../components/SourceBadge";
import { VirtualCamera } from "../components/VirtualCamera";

export const Scene1Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Initial ignition spark (frames 0 - 35)
  const sparkScale = interpolate(frame, [0, 15, 35], [0, 2.5, 0], {
    extrapolateRight: "clamp",
  });
  const sparkOpacity = interpolate(frame, [0, 15, 35], [0, 1, 0], {
    extrapolateRight: "clamp",
  });

  // Logos split apart starting at frame 20
  const splitSpring = spring({
    frame: frame - 20,
    fps,
    config: {
      damping: 14,
      mass: 0.9,
      stiffness: 110,
    },
  });

  // Gemini to the LEFT (-260px), Claude to the RIGHT (+260px)
  const geminiX = interpolate(splitSpring, [0, 1], [0, -260]);
  const claudeX = interpolate(splitSpring, [0, 1], [0, 260]);
  const logosOpacity = interpolate(splitSpring, [0, 1], [0, 1]);
  const logoScale = interpolate(splitSpring, [0, 1], [0.4, 1.0]);

  // 3D Orbit motion
  const orbitAngle = Math.sin(frame * 0.05) * 12;

  // Subtitle / VS tag entrance at frame 55
  const subSpring = spring({
    frame: frame - 55,
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 130 },
  });
  const subOpacity = interpolate(subSpring, [0, 1], [0, 1]);

  return (
    <VirtualCamera
      preset="impact-punch"
      tiltY={orbitAngle * 0.3}
      scaleEnd={1.06}
      impactFrame={20}
      impactStrength={1.1}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          perspective: 1000,
        }}
      >
        {/* Background Ignition Spark on Deeper Parallax Plane */}
        {sparkOpacity > 0 && (
          <ParallaxLayer
            depth={-0.35}
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
              zIndex: 10,
            }}
          >
            <div
              style={{
                width: 180,
                height: 180,
                borderRadius: "50%",
                background:
                  "radial-gradient(circle, #FFFFFF 0%, #FFD166 36%, rgba(79, 139, 255, 0.25) 60%, rgba(79, 139, 255, 0) 80%)",
                transform: `scale(${sparkScale.toFixed(3)})`,
                opacity: sparkOpacity,
              }}
            />
          </ParallaxLayer>
        )}

        {/* Dual Logos Splitting & 3D Orbiting with Beat ImpactFX */}
        <ImpactFX
          triggerFrame={20}
          duration={6}
          color={COLOR_WINNER_GOLD}
          ringSize={420}
        >
          <div
            style={{
              position: "relative",
              width: 700,
              height: 160,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              marginBottom: 40,
              transformStyle: "preserve-3d",
            }}
          >
            {/* Gemini Logo (LEFT) */}
            <div
              style={{
                position: "absolute",
                transform: `translate3d(${geminiX.toFixed(2)}px, 0px, 30px) scale(${logoScale.toFixed(4)}) rotateY(${orbitAngle.toFixed(2)}deg)`,
                opacity: logosOpacity,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div
                style={{
                  width: 100,
                  height: 100,
                  borderRadius: 24,
                  background: "rgba(79, 139, 255, 0.12)",
                  border: "1.5px solid rgba(79, 139, 255, 0.4)",
                  boxShadow: "0 0 35px rgba(79, 139, 255, 0.5)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 16,
                }}
              >
                <Img
                  src={staticFile("/logos/gemini.svg")}
                  style={{ width: "100%", height: "100%" }}
                />
              </div>
              <span
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 22,
                  fontWeight: 700,
                  color: COLOR_GEMINI_BLUE,
                  letterSpacing: "0.04em",
                }}
              >
                GEMINI 4 CARBON
              </span>
            </div>

            {/* Center VS Symbol */}
            <div
              style={{
                opacity: subOpacity,
                fontFamily: FONT_HEADLINE,
                fontSize: 28,
                fontWeight: 800,
                color: "rgba(255, 255, 255, 0.35)",
                letterSpacing: "0.2em",
              }}
            >
              VS
            </div>

            {/* Claude Logo (RIGHT) */}
            <div
              style={{
                position: "absolute",
                transform: `translate3d(${claudeX.toFixed(2)}px, 0px, 30px) scale(${logoScale.toFixed(4)}) rotateY(${(-orbitAngle).toFixed(2)}deg)`,
                opacity: logosOpacity,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div
                style={{
                  width: 100,
                  height: 100,
                  borderRadius: 24,
                  background: "rgba(217, 119, 87, 0.12)",
                  border: "1.5px solid rgba(217, 119, 87, 0.4)",
                  boxShadow: "0 0 35px rgba(217, 119, 87, 0.5)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: 18,
                }}
              >
                <Img
                  src={staticFile("/logos/claude.svg")}
                  style={{ width: "100%", height: "100%" }}
                />
              </div>
              <span
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 22,
                  fontWeight: 700,
                  color: COLOR_CLAUDE,
                  letterSpacing: "0.04em",
                }}
              >
                CLAUDE OPUS 5.5
              </span>
            </div>
          </div>
        </ImpactFX>

        {/* Main Kinetic Headline */}
        <div
          style={{
            textAlign: "center",
            maxWidth: 1200,
          }}
        >
          <KineticText
            as="h1"
            text="Two frontier AIs."
            delay={38}
            stagger={4}
            style={{
              fontFamily: FONT_HEADLINE,
              fontSize: 82,
              fontWeight: 900,
              color: COLOR_TEXT,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              margin: 0,
              textShadow: "0 10px 40px rgba(0, 0, 0, 0.8)",
            }}
          />
          <KineticText
            as="div"
            text="One clear trade-off."
            delay={48}
            stagger={4}
            highlightWords={{
              One: COLOR_GEMINI_BLUE,
              clear: COLOR_WINNER_GOLD,
              "trade-off.": COLOR_CLAUDE,
            }}
            style={{
              fontFamily: FONT_HEADLINE,
              fontSize: 82,
              fontWeight: 900,
              color: COLOR_TEXT,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              margin: 0,
              textShadow: "0 10px 40px rgba(0, 0, 0, 0.8)",
            }}
          />
        </div>

        {/* Source Badge on Foreground Parallax Plane */}
        <div
          style={{
            position: "absolute",
            top: SAFE_MARGIN,
            right: SAFE_MARGIN,
            opacity: subOpacity,
          }}
        >
          <ParallaxLayer depth={0.22}>
            <SourceBadge source={VIDEO_DATA.hook.source} />
          </ParallaxLayer>
        </div>

        <CaptionOverlay sceneId="scene1" />
      </div>
    </VirtualCamera>
  );
};
