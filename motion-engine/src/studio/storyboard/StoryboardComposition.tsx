import React, { useMemo } from "react";
import {
  CalculateMetadataFunction,
  interpolate,
  interpolateColors,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { TransitionSeries } from "@remotion/transitions";
import { loadFont as loadSpaceGrotesk } from "@remotion/google-fonts/SpaceGrotesk";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";
import { StudioAudioTrack } from "../audio/StudioAudioTrack";
import { ParallaxLayer } from "../camera/ParallaxLayer";
import { VirtualCamera } from "../camera/VirtualCamera";
import { MotionConfigProvider } from "../context/MotionConfigContext";
import { SceneProvider } from "../context/SceneContext";
import { Bar } from "../motion/Bar";
import { ImpactFX } from "../motion/ImpactFX";
import { KineticText } from "../motion/KineticText";
import { BackgroundGrid } from "../surfaces/BackgroundGrid";
import { CaptionOverlay } from "../surfaces/CaptionOverlay";
import { SourceBadge } from "../surfaces/SourceBadge";
import { STUDIO_COLORS, STUDIO_FONTS, STUDIO_SAFE_MARGIN } from "../tokens";
import {
  depthZoomTransition,
  expoOutTiming,
  kineticMaskWipe,
  whipPanTransition,
} from "../transitions";
import { StudioSceneCaption } from "../types";
import { computeStoryboardTimeline } from "./compiler";
import {
  BarRaceScene,
  HeroHookScene,
  RankOvertakeScene,
  Storyboard,
  StoryboardScene,
  StoryboardSchema,
  VerdictCardScene,
} from "./schema";

loadSpaceGrotesk("normal", {
  weights: ["500", "700"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
loadInter("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
loadJetBrainsMono("normal", {
  weights: ["500", "700", "800"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});

export const calculateStoryboardMetadata: CalculateMetadataFunction<Storyboard> = ({
  props,
}) => {
  const parsed = StoryboardSchema.parse(props);
  const { totalFrames } = computeStoryboardTimeline(parsed);
  return {
    durationInFrames: totalFrames,
    fps: parsed.fps,
    width: parsed.width,
    height: parsed.height,
  };
};

const HeroHookBlock: React.FC<{
  scene: HeroHookScene;
  captions: StudioSceneCaption[];
}> = ({ scene, captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const subSpring = spring({
    frame: frame - (scene.impactBeatFrame + 14),
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 120 },
  });
  const subOpacity = interpolate(subSpring, [0, 1], [0, 1]);
  const subY = interpolate(subSpring, [0, 1], [18, 0]);

  const pulseScale = interpolate(
    frame,
    [0, scene.impactBeatFrame, scene.impactBeatFrame + 24],
    [0.4, 1.35, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const pulseOpacity = interpolate(
    frame,
    [0, scene.impactBeatFrame, scene.impactBeatFrame + 24],
    [0, 0.75, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <VirtualCamera
      preset={scene.cameraPreset}
      impactFrame={scene.impactBeatFrame}
      impactStrength={0.95}
      scaleEnd={1.07}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          padding: STUDIO_SAFE_MARGIN,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
        }}
      >
        {pulseOpacity > 0 && (
          <ParallaxLayer
            depth={-0.35}
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
            }}
          >
            <div
              style={{
                width: 340,
                height: 340,
                borderRadius: "50%",
                background: `radial-gradient(circle, ${scene.accentColor} 0%, rgba(56, 189, 248, 0.12) 45%, transparent 72%)`,
                transform: `scale(${pulseScale.toFixed(3)})`,
                opacity: pulseOpacity,
              }}
            />
          </ParallaxLayer>
        )}

        <div
          style={{
            position: "absolute",
            top: STUDIO_SAFE_MARGIN,
            right: STUDIO_SAFE_MARGIN,
            opacity: subOpacity,
          }}
        >
          <ParallaxLayer depth={0.2}>
            <SourceBadge source={scene.source} />
          </ParallaxLayer>
        </div>

        <ImpactFX
          triggerFrame={scene.impactBeatFrame}
          duration={6}
          color={scene.accentColor}
          ringSize={400}
        >
          <div style={{ textAlign: "center", maxWidth: 1320 }}>
            <div
              style={{
                display: "inline-block",
                padding: "6px 16px",
                borderRadius: 6,
                backgroundColor: "rgba(56, 189, 248, 0.14)",
                border: `1px solid ${scene.accentColor}`,
                color: scene.accentColor,
                fontFamily: STUDIO_FONTS.mono,
                fontSize: 15,
                fontWeight: 700,
                letterSpacing: "0.14em",
                marginBottom: 24,
              }}
            >
              {scene.eyebrow}
            </div>

            <KineticText
              as="h1"
              text={scene.headline}
              delay={6}
              stagger={3}
              highlightWords={scene.highlightWords}
              style={{
                fontFamily: STUDIO_FONTS.headline,
                fontSize: 82,
                fontWeight: 900,
                color: STUDIO_COLORS.text,
                lineHeight: 1.08,
                letterSpacing: "-0.03em",
                margin: 0,
                textShadow: "0 12px 40px rgba(0, 0, 0, 0.85)",
              }}
            />

            <p
              style={{
                fontFamily: STUDIO_FONTS.body,
                fontSize: 28,
                color: STUDIO_COLORS.textMuted,
                marginTop: 24,
                opacity: subOpacity,
                transform: `translate3d(0px, ${subY.toFixed(2)}px, 0px)`,
              }}
            >
              {scene.subtitle}
            </p>
          </div>
        </ImpactFX>

        <CaptionOverlay
          sceneId={scene.id}
          captions={captions}
          accentColor={scene.accentColor}
        />
      </div>
    </VirtualCamera>
  );
};

const BarRaceBlock: React.FC<{
  scene: BarRaceScene;
  captions: StudioSceneCaption[];
}> = ({ scene, captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerSpring = spring({
    frame,
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 120 },
  });
  const headerY = interpolate(headerSpring, [0, 1], [-24, 0]);
  const headerOpacity = interpolate(headerSpring, [0, 1], [0, 1]);

  const sortedVals = [...scene.bars]
    .map((b) => b.value)
    .sort((a, b) => b - a);
  const runnerUpValue = sortedVals.length > 1 ? sortedVals[1] : undefined;

  return (
    <VirtualCamera
      preset={scene.cameraPreset}
      impactFrame={65}
      impactStrength={0.8}
      scaleEnd={1.07}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          padding: STUDIO_SAFE_MARGIN,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          position: "relative",
        }}
      >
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
                  fontFamily: STUDIO_FONTS.mono,
                  fontSize: 15,
                  fontWeight: 700,
                  color: "#38BDF8",
                  letterSpacing: "0.14em",
                }}
              >
                {scene.eyebrow}
              </span>
              <KineticText
                as="h2"
                text={scene.title}
                delay={3}
                stagger={3}
                style={{
                  fontFamily: STUDIO_FONTS.headline,
                  fontSize: 48,
                  fontWeight: 800,
                  color: STUDIO_COLORS.text,
                  margin: "4px 0 0 0",
                  letterSpacing: "-0.02em",
                }}
              />
            </div>

            <SourceBadge source={scene.source} />
          </div>
        </ParallaxLayer>

        <ImpactFX
          triggerFrame={65}
          duration={6}
          color="#38BDF8"
          x="82%"
          y="25%"
          ringSize={260}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 28,
              maxWidth: 1520,
              width: "100%",
              margin: "0 auto",
              backgroundColor: "rgba(13, 18, 30, 0.78)",
              padding: "36px 46px",
              borderRadius: 16,
              border: "1px solid rgba(56, 189, 248, 0.22)",
              boxShadow: "0 20px 50px rgba(0, 0, 0, 0.5)",
            }}
          >
            {scene.bars.map((bar, idx) => (
              <Bar
                key={bar.label}
                label={bar.label}
                sublabel={bar.sublabel}
                value={bar.value}
                rivalValue={bar.highlight ? runnerUpValue : undefined}
                maxValue={scene.maxValue}
                decimals={scene.decimals}
                unit={bar.unit}
                isWinner={bar.highlight}
                barColor={bar.accent}
                gradientColors={[bar.accent, "#818CF8"]}
                delay={10 + idx * 8}
                duration={42}
                source={scene.source}
                height={58}
              />
            ))}
          </div>
        </ImpactFX>

        <CaptionOverlay
          sceneId={scene.id}
          captions={captions}
          accentColor="#38BDF8"
        />
      </div>
    </VirtualCamera>
  );
};

const RankOvertakeBlock: React.FC<{
  scene: RankOvertakeScene;
  captions: StudioSceneCaption[];
}> = ({ scene, captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerSpring = spring({
    frame,
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 120 },
  });
  const headerY = interpolate(headerSpring, [0, 1], [-24, 0]);
  const headerOpacity = interpolate(headerSpring, [0, 1], [0, 1]);

  const swapProgress = spring({
    frame: frame - scene.swapFrame,
    fps,
    config: { damping: 14, mass: 0.8, stiffness: 115 },
  });
  const clampedSwap = Math.max(0, Math.min(1, swapProgress));
  const isShuffled = frame >= scene.swapFrame;

  const computedRows = useMemo(() => {
    const before = scene.items
      .map((item, idx) => ({ idx, score: item.scoreBefore }))
      .sort((a, b) => b.score - a.score)
      .map((e) => e.idx);
    const after = scene.items
      .map((item, idx) => ({ idx, score: item.scoreAfter }))
      .sort((a, b) => b.score - a.score)
      .map((e) => e.idx);

    return scene.items.map((item, idx) => ({
      item,
      fromIndex: before.indexOf(idx),
      toIndex: after.indexOf(idx),
    }));
  }, [scene.items]);

  const rowHeight = 82;
  const rowGap = 18;
  const rowStride = rowHeight + rowGap;

  return (
    <VirtualCamera
      preset={scene.cameraPreset}
      impactFrame={scene.swapFrame}
      impactStrength={0.85}
      scaleEnd={1.06}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          padding: STUDIO_SAFE_MARGIN,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          position: "relative",
        }}
      >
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
                  fontFamily: STUDIO_FONTS.mono,
                  fontSize: 15,
                  fontWeight: 700,
                  color: "#818CF8",
                  letterSpacing: "0.14em",
                }}
              >
                {scene.eyebrow}
              </span>
              <KineticText
                as="h2"
                text={scene.title}
                delay={3}
                stagger={3}
                style={{
                  fontFamily: STUDIO_FONTS.headline,
                  fontSize: 46,
                  fontWeight: 800,
                  color: STUDIO_COLORS.text,
                  margin: "4px 0 0 0",
                  letterSpacing: "-0.02em",
                }}
              />
            </div>

            <SourceBadge source={scene.source} />
          </div>
        </ParallaxLayer>

        <div
          style={{
            display: "flex",
            gap: 40,
            alignItems: "center",
            margin: "auto 0",
            flex: 1,
            maxHeight: 440,
          }}
        >
          <div style={{ flex: 1.5, position: "relative" }}>
            <ImpactFX
              triggerFrame={scene.swapFrame}
              duration={6}
              color="#38BDF8"
              x="50%"
              y="45%"
              ringSize={320}
            >
              <div
                style={{
                  position: "relative",
                  height: rowStride * computedRows.length,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: -34,
                    left: 0,
                    right: 0,
                    display: "flex",
                    justifyContent: "space-between",
                    fontFamily: STUDIO_FONTS.mono,
                    fontSize: 13,
                    color: STUDIO_COLORS.textMuted,
                  }}
                >
                  <span>
                    REGIME:{" "}
                    <strong style={{ color: isShuffled ? "#38BDF8" : "#818CF8" }}>
                      {isShuffled ? scene.modeAfterLabel : scene.modeBeforeLabel}
                    </strong>
                  </span>
                  <span>THROUGHPUT SCORE</span>
                </div>

                {computedRows.map(({ item, fromIndex, toIndex }) => {
                  const yPos = interpolate(
                    swapProgress,
                    [0, 1],
                    [fromIndex * rowStride, toIndex * rowStride]
                  );
                  const isOvertaking = toIndex < fromIndex;
                  const isDropping = toIndex > fromIndex;
                  const arcLift = isOvertaking
                    ? Math.sin(Math.PI * clampedSwap)
                    : 0;
                  const dropRecede = isDropping
                    ? Math.sin(Math.PI * clampedSwap)
                    : 0;
                  const cardScale = 1 + arcLift * 0.045 - dropRecede * 0.015;
                  const borderColor = interpolateColors(
                    clampedSwap,
                    [0, 1],
                    [
                      fromIndex === 0 ? item.color : "rgba(255, 255, 255, 0.12)",
                      toIndex === 0 ? item.color : "rgba(255, 255, 255, 0.14)",
                    ]
                  );
                  const activeRank = isShuffled ? toIndex + 1 : fromIndex + 1;
                  const activeScore = isShuffled
                    ? item.scoreAfter
                    : item.scoreBefore;

                  return (
                    <div
                      key={item.name}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        height: rowHeight,
                        backgroundColor: "rgba(13, 18, 30, 0.85)",
                        border: `1.5px solid ${borderColor}`,
                        borderRadius: 12,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "0 24px",
                        transform: `translate3d(0px, ${yPos.toFixed(2)}px, 0px) scale(${cardScale.toFixed(4)})`,
                        boxShadow:
                          arcLift > 0.01
                            ? `0 ${(10 + arcLift * 20).toFixed(1)}px 34px rgba(0, 0, 0, 0.7), 0 0 24px ${item.color}55`
                            : "0 6px 20px rgba(0,0,0,0.4)",
                        zIndex: isOvertaking ? 20 : isDropping ? 5 : 10,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                        <span
                          style={{
                            fontFamily: STUDIO_FONTS.mono,
                            fontSize: 22,
                            fontWeight: 800,
                            color: item.color,
                          }}
                        >
                          #{activeRank}
                        </span>
                        <div>
                          <div
                            style={{
                              fontFamily: STUDIO_FONTS.headline,
                              fontSize: 24,
                              fontWeight: 800,
                              color: "#FFF",
                            }}
                          >
                            {item.name}
                          </div>
                          <div
                            style={{
                              fontFamily: STUDIO_FONTS.body,
                              fontSize: 13,
                              color: STUDIO_COLORS.textMuted,
                            }}
                          >
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <div
                        style={{
                          fontFamily: STUDIO_FONTS.mono,
                          fontSize: 28,
                          fontWeight: 800,
                          color: item.color,
                        }}
                      >
                        {activeScore.toFixed(1)}%
                      </div>
                    </div>
                  );
                })}
              </div>
            </ImpactFX>
          </div>

          <div
            style={{
              flex: 0.9,
              backgroundColor: "rgba(13, 18, 30, 0.88)",
              border: "1px solid rgba(56, 189, 248, 0.25)",
              borderRadius: 16,
              padding: "28px 24px",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <span
              style={{
                fontFamily: STUDIO_FONTS.mono,
                fontSize: 15,
                fontWeight: 800,
                color: "#38BDF8",
                letterSpacing: "0.08em",
              }}
            >
              {scene.noteTitle}
            </span>
            <p
              style={{
                fontFamily: STUDIO_FONTS.body,
                fontSize: 17,
                color: STUDIO_COLORS.text,
                lineHeight: 1.5,
                margin: 0,
              }}
            >
              {scene.noteBody}
            </p>
            <SourceBadge source={scene.source} />
          </div>
        </div>

        <CaptionOverlay
          sceneId={scene.id}
          captions={captions}
          accentColor="#38BDF8"
        />
      </div>
    </VirtualCamera>
  );
};

const VerdictCardBlock: React.FC<{
  scene: VerdictCardScene;
  captions: StudioSceneCaption[];
}> = ({ scene, captions }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerSpring = spring({
    frame,
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 120 },
  });
  const headerY = interpolate(headerSpring, [0, 1], [-24, 0]);
  const headerOpacity = interpolate(headerSpring, [0, 1], [0, 1]);

  return (
    <VirtualCamera
      preset={scene.cameraPreset}
      impactFrame={scene.impactBeatFrame}
      impactStrength={0.9}
      scaleEnd={1.06}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          padding: STUDIO_SAFE_MARGIN,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          position: "relative",
        }}
      >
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
                  fontFamily: STUDIO_FONTS.mono,
                  fontSize: 15,
                  fontWeight: 700,
                  color: "#34D399",
                  letterSpacing: "0.14em",
                }}
              >
                {scene.eyebrow}
              </span>
              <KineticText
                as="h2"
                text={scene.headline}
                delay={4}
                stagger={3}
                highlightWords={scene.highlightWords}
                style={{
                  fontFamily: STUDIO_FONTS.headline,
                  fontSize: 48,
                  fontWeight: 800,
                  color: STUDIO_COLORS.text,
                  margin: "4px 0 0 0",
                  letterSpacing: "-0.02em",
                }}
              />
            </div>

            <SourceBadge source={scene.source} />
          </div>
        </ParallaxLayer>

        <ImpactFX
          triggerFrame={scene.impactBeatFrame}
          duration={6}
          color="#38BDF8"
          ringSize={400}
        >
          <div
            style={{
              display: "flex",
              gap: 28,
              alignItems: "stretch",
              justifyContent: "center",
            }}
          >
            {scene.cards.map((card, idx) => {
              const cardSpring = spring({
                frame: frame - (8 + idx * 7),
                fps,
                config: { damping: 13, mass: 0.75, stiffness: 125 },
              });
              const cardY = interpolate(cardSpring, [0, 1], [36, 0]);
              const cardOpacity = interpolate(cardSpring, [0, 1], [0, 1]);

              return (
                <div
                  key={card.title}
                  style={{
                    flex: 1,
                    backgroundColor: "rgba(13, 18, 30, 0.86)",
                    border: `1.5px solid ${card.accentColor}`,
                    borderRadius: 16,
                    padding: "28px 26px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 18,
                    transform: `translate3d(0px, ${cardY.toFixed(2)}px, 0px)`,
                    opacity: cardOpacity,
                    boxShadow: `0 12px 35px rgba(0,0,0,0.5), 0 0 24px ${card.accentColor}28`,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: STUDIO_FONTS.headline,
                        fontSize: 28,
                        fontWeight: 800,
                        color: "#FFFFFF",
                      }}
                    >
                      {card.title}
                    </span>
                    <span
                      style={{
                        fontFamily: STUDIO_FONTS.mono,
                        fontSize: 12,
                        fontWeight: 700,
                        color: card.accentColor,
                        padding: "4px 10px",
                        borderRadius: 6,
                        border: `1px solid ${card.accentColor}`,
                        backgroundColor: "rgba(255,255,255,0.04)",
                      }}
                    >
                      {card.badge}
                    </span>
                  </div>

                  <div
                    style={{
                      fontFamily: STUDIO_FONTS.body,
                      fontSize: 15,
                      color: STUDIO_COLORS.textMuted,
                    }}
                  >
                    {card.subtitle}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                      marginTop: "auto",
                    }}
                  >
                    {card.metrics.map((m) => (
                      <div
                        key={m.label}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "10px 14px",
                          borderRadius: 8,
                          backgroundColor: "rgba(255,255,255,0.04)",
                        }}
                      >
                        <span
                          style={{
                            fontFamily: STUDIO_FONTS.body,
                            fontSize: 14,
                            color: STUDIO_COLORS.textMuted,
                          }}
                        >
                          {m.label}
                        </span>
                        <span
                          style={{
                            fontFamily: STUDIO_FONTS.mono,
                            fontSize: 17,
                            fontWeight: 800,
                            color: card.accentColor,
                          }}
                        >
                          {m.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </ImpactFX>

        <div
          style={{
            textAlign: "center",
            fontFamily: STUDIO_FONTS.mono,
            fontSize: 18,
            color: "#38BDF8",
            letterSpacing: "0.08em",
            marginBottom: 40,
          }}
        >
          {scene.closingTagline}
        </div>

        <CaptionOverlay
          sceneId={scene.id}
          captions={captions}
          accentColor="#38BDF8"
        />
      </div>
    </VirtualCamera>
  );
};

function renderSceneBlock(
  scene: StoryboardScene,
  captions: StudioSceneCaption[]
): React.ReactNode {
  switch (scene.type) {
    case "hero-hook":
      return <HeroHookBlock scene={scene} captions={captions} />;
    case "bar-race":
      return <BarRaceBlock scene={scene} captions={captions} />;
    case "rank-overtake":
      return <RankOvertakeBlock scene={scene} captions={captions} />;
    case "verdict-card":
      return <VerdictCardBlock scene={scene} captions={captions} />;
  }
}

export const StoryboardComposition: React.FC<Storyboard> = (rawProps) => {
  const storyboard = useMemo(() => StoryboardSchema.parse(rawProps), [rawProps]);
  const { audioCues } = useMemo(
    () => computeStoryboardTimeline(storyboard),
    [storyboard]
  );

  const captions: StudioSceneCaption[] = useMemo(
    () =>
      storyboard.scenes
        .filter((s) => Boolean(s.caption))
        .map((s) => ({
          sceneId: s.id,
          frameOffset: 10,
          text: s.caption ?? "",
        })),
    [storyboard.scenes]
  );

  return (
    <MotionConfigProvider
      cameraIntensity={storyboard.cameraIntensity}
      enableMotionBlur={storyboard.enableMotionBlur}
      enableAudio={storyboard.audio.enableAudio}
      masterVolume={storyboard.audio.masterVolume}
      accentTheme={storyboard.accentTheme}
    >
      <div
        style={{
          width: storyboard.width,
          height: storyboard.height,
          backgroundColor: storyboard.bgColor,
          position: "relative",
          overflow: "hidden",
        }}
      >
        <BackgroundGrid
          leftGlowColor={storyboard.leftGlowColor}
          rightGlowColor={storyboard.rightGlowColor}
        />
        <StudioAudioTrack cues={audioCues} />

        <TransitionSeries>
          {storyboard.scenes.map((scene, index) => {
            const hasTransition =
              index < storyboard.scenes.length - 1 &&
              scene.transitionOut.type !== "none" &&
              scene.transitionOut.durationInFrames > 0;

            return (
              <React.Fragment key={scene.id}>
                <TransitionSeries.Sequence
                  durationInFrames={scene.durationInFrames}
                  name={scene.id}
                >
                  <SceneProvider
                    sceneId={scene.id}
                    sceneIndex={index}
                    sceneDuration={scene.durationInFrames}
                  >
                    {renderSceneBlock(scene, captions)}
                  </SceneProvider>
                </TransitionSeries.Sequence>

                {hasTransition &&
                  (scene.transitionOut.type === "kineticMaskWipe" ? (
                    <TransitionSeries.Transition
                      presentation={kineticMaskWipe({ slantPercent: 14 })}
                      timing={expoOutTiming({
                        durationInFrames: scene.transitionOut.durationInFrames,
                      })}
                    />
                  ) : scene.transitionOut.type === "depthZoom" ? (
                    <TransitionSeries.Transition
                      presentation={depthZoomTransition({
                        exitScale: 1.18,
                        enterScale: 0.88,
                      })}
                      timing={expoOutTiming({
                        durationInFrames: scene.transitionOut.durationInFrames,
                      })}
                    />
                  ) : (
                    <TransitionSeries.Transition
                      presentation={whipPanTransition({
                        direction: scene.transitionOut.direction ?? "from-right",
                      })}
                      timing={expoOutTiming({
                        durationInFrames: scene.transitionOut.durationInFrames,
                      })}
                    />
                  ))}
              </React.Fragment>
            );
          })}
        </TransitionSeries>
      </div>
    </MotionConfigProvider>
  );
};
