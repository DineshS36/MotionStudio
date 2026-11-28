import React, { useMemo } from "react";
import {
  CalculateMetadataFunction,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont as loadSpaceGrotesk } from "@remotion/google-fonts/SpaceGrotesk";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";
import { StudioAudioTrack } from "../audio/StudioAudioTrack";
import { VirtualCamera } from "../camera/VirtualCamera";
import { MotionConfigProvider } from "../context/MotionConfigContext";
import { SceneProvider } from "../context/SceneContext";
import { ImpactFX } from "../motion/ImpactFX";
import { KineticText } from "../motion/KineticText";
import { BackgroundGrid } from "../surfaces/BackgroundGrid";
import { STUDIO_COLORS, STUDIO_FONTS } from "../tokens";
import { AnalyticsKpiCard } from "./AnalyticsKpiCard";
import { CommentWallBackdrop } from "./CommentWallBackdrop";
import { DepthSubjectStage } from "./DepthSubjectStage";
import { HookCategoryPill } from "./HookCategoryPill";
import { PhoneMockup } from "./PhoneMockup";
import { SplitScreenInsert } from "./SplitScreenInsert";
import { ViewCountBadge } from "./ViewCountBadge";
import { ViralCaptions } from "./ViralCaptions";
import {
  CreatorReel,
  CreatorReelSchema,
  computeCreatorReelTimeline,
} from "./creatorReelSchema";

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

export const calculateCreatorReelMetadata: CalculateMetadataFunction<CreatorReel> = ({
  props,
}) => {
  const parsed = CreatorReelSchema.parse(props);
  return {
    durationInFrames: parsed.durationInFrames,
    fps: parsed.fps,
    width: parsed.width,
    height: parsed.height,
  };
};

const CreatorReelStageInner: React.FC<{ reel: CreatorReel }> = ({ reel }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Giant behind-subject headline entrance & fade-out
  const hlStart = reel.behindHeadline.startFrame;
  const hlEnd = reel.behindHeadline.endFrame;
  const hlIn = spring({
    frame: frame - hlStart,
    fps,
    config: { damping: 14, mass: 0.7, stiffness: 150 },
  });
  const hlOut = interpolate(frame, [hlEnd - 14, hlEnd], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const hlScale = interpolate(hlIn, [0, 1], [0.85, 1]);
  const hlOpacity = interpolate(hlIn, [0, 0.3, 1], [0, 0.9, 0.9], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  }) * hlOut;

  // Split-screen insert active window
  const splitActive =
    reel.splitInsert &&
    frame >= reel.splitInsert.startFrame &&
    frame <= reel.splitInsert.endFrame;

  const mainBeat = reel.punchInBeats[1] ?? 90;

  return (
    <VirtualCamera
      preset="push-in"
      scaleEnd={1.04}
      impactFrame={mainBeat}
      impactStrength={0.75}
    >
      <ImpactFX
        triggerFrame={mainBeat}
        duration={6}
        color={reel.accentColor}
        x="50%"
        y="46%"
        ringSize={480}
        style={{ width: "100%", height: "100%" }}
      >
        <DepthSubjectStage
          aRollSrc={reel.aRollSrc}
          matteVideoSrc={reel.matteSrc}
          subjectImageSrc={reel.subjectImageSrc}
          punchInBeats={reel.punchInBeats}
          accentColor={reel.accentColor}
          behindSubject={
            <div style={{ width: "100%", height: "100%", position: "relative" }}>
              {/* Scrolling Social Comment Wall behind subject */}
              {reel.comments.length > 0 && (
                <CommentWallBackdrop
                  comments={reel.comments}
                  scrollSpeed={2.8}
                  startFrame={40}
                  opacity={0.62}
                />
              )}

              {/* Giant Behind-Subject Typography */}
              {hlOpacity > 0.01 && (
                <div
                  style={{
                    position: "absolute",
                    top: 390,
                    left: 48,
                    right: 48,
                    textAlign: "center",
                    transform: `scale(${hlScale.toFixed(4)})`,
                    opacity: hlOpacity,
                  }}
                >
                  <KineticText
                    as="div"
                    text={reel.behindHeadline.text}
                    delay={hlStart}
                    stagger={3}
                    style={{
                      fontFamily: STUDIO_FONTS.headline,
                      fontSize: 128,
                      fontWeight: 900,
                      lineHeight: 0.95,
                      letterSpacing: "-0.04em",
                      textTransform: "uppercase",
                      color: reel.accentColor,
                      textShadow: `0 0 42px ${reel.accentColor}66`,
                    }}
                  />
                </div>
              )}
            </div>
          }
          inFrontOfSubject={
            <div style={{ width: "100%", height: "100%", position: "relative" }}>
              {/* Top-left Hook Category Pill */}
              {frame >= reel.hookPill.startFrame && (
                <div style={{ position: "absolute", top: 130, left: 56 }}>
                  <HookCategoryPill
                    number={reel.hookPill.number}
                    label={reel.hookPill.label}
                    delay={reel.hookPill.startFrame}
                    accentColor={reel.accentColor}
                  />
                </div>
              )}

              {/* Top-right View Count Badge */}
              {frame >= reel.viewBadge.startFrame && (
                <div style={{ position: "absolute", top: 225, right: 56 }}>
                  <ViewCountBadge
                    value={reel.viewBadge.value}
                    label={reel.viewBadge.label}
                    delay={reel.viewBadge.startFrame}
                    accentColor={reel.accentColor}
                  />
                </div>
              )}

              {/* Left Floating Analytics KPI Card */}
              {frame >= reel.kpiCard.startFrame && (
                <div style={{ position: "absolute", top: 760, left: 56 }}>
                  <AnalyticsKpiCard
                    title={reel.kpiCard.title}
                    value={reel.kpiCard.value}
                    deltaText={reel.kpiCard.deltaText}
                    delay={reel.kpiCard.startFrame}
                    accentColor={reel.accentColor}
                  />
                </div>
              )}

              {/* Right Floating 2.5D Phone Mockup */}
              {frame >= reel.phoneMockup.startFrame && (
                <div style={{ position: "absolute", top: 690, right: 54 }}>
                  <PhoneMockup
                    label={reel.phoneMockup.label}
                    delay={reel.phoneMockup.startFrame}
                    tiltDeg={reel.phoneMockup.tiltDeg}
                    accentColor={reel.accentColor}
                    width={285}
                    height={520}
                  />
                </div>
              )}

              {/* Brief 50/50 Vertical Split-Screen Insert */}
              {splitActive && reel.splitInsert && (
                <SplitScreenInsert
                  topTitle={reel.splitInsert.topTitle}
                  bottomTitle={reel.splitInsert.bottomTitle}
                  delay={reel.splitInsert.startFrame}
                  dividerColor={reel.accentColor}
                  topContent={
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        background:
                          "linear-gradient(135deg, rgba(14,24,42,0.96) 0%, rgba(7,9,14,0.98) 100%)",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 16,
                      }}
                    >
                      <div
                        style={{
                          fontFamily: STUDIO_FONTS.mono,
                          fontSize: 24,
                          color: reel.accentColor,
                          letterSpacing: "0.14em",
                        }}
                      >
                        HOOK RETENTION: +41.8%
                      </div>
                      <div
                        style={{
                          width: 680,
                          height: 16,
                          borderRadius: 999,
                          backgroundColor: "rgba(255,255,255,0.1)",
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: "84%",
                            height: "100%",
                            background: `linear-gradient(90deg, ${reel.accentColor}, #34D399)`,
                          }}
                        />
                      </div>
                    </div>
                  }
                  bottomContent={
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        background:
                          "radial-gradient(circle at 50% 45%, rgba(129,140,248,0.22) 0%, rgba(7,9,14,0.95) 75%)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontFamily: STUDIO_FONTS.headline,
                        fontSize: 42,
                        fontWeight: 800,
                        color: STUDIO_COLORS.text,
                      }}
                    >
                      A-ROLL + DEPTH LAYERING
                    </div>
                  }
                />
              )}

              {/* Word-Synced Kinetic Captions */}
              <ViralCaptions
                words={reel.words}
                maxWordsPerLine={3}
                bottomOffset={250}
                accentColor={reel.accentColor}
              />
            </div>
          }
        />
      </ImpactFX>
    </VirtualCamera>
  );
};

export const CreatorReelComposition: React.FC<CreatorReel> = (rawProps) => {
  const reel = useMemo(() => CreatorReelSchema.parse(rawProps), [rawProps]);
  const { durationInFrames, audioCues } = useMemo(
    () => computeCreatorReelTimeline(reel),
    [reel]
  );

  return (
    <MotionConfigProvider
      cameraIntensity={reel.cameraIntensity}
      enableMotionBlur={reel.enableMotionBlur}
      enableAudio={reel.audio.enableAudio}
      masterVolume={reel.audio.masterVolume}
      accentTheme={reel.accentTheme}
    >
      <div
        style={{
          width: reel.width,
          height: reel.height,
          backgroundColor: "#07090E",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <BackgroundGrid
          leftGlowColor={reel.accentColor}
          rightGlowColor="#818CF8"
          safeMargin={56}
        />
        <StudioAudioTrack
          cues={audioCues}
          musicBed={{
            src: "/sfx/ambient-pulse-bed.wav",
            volume: reel.audio.bedVolume,
            loop: true,
            loopDurationInFrames: 480,
            duckDuringSpeech: true,
          }}
        />
        <SceneProvider
          sceneId={reel.id}
          sceneIndex={0}
          sceneDuration={durationInFrames}
        >
          <CreatorReelStageInner reel={reel} />
        </SceneProvider>
      </div>
    </MotionConfigProvider>
  );
};
