import React, { useMemo } from "react";
import {
  interpolate,
  interpolateColors,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  COLOR_TEXT,
  COLOR_TEXT_MUTED,
  COLOR_WINNER_GOLD,
  FONT_BODY,
  FONT_HEADLINE,
  FONT_MONO,
  SAFE_MARGIN,
} from "../constants";
import { CatchRankingItem, VIDEO_DATA } from "../data";
import { CaptionOverlay } from "../components/CaptionOverlay";
import { ImpactFX } from "../components/ImpactFX";
import { KineticText } from "../components/KineticText";
import { ParallaxLayer } from "../components/ParallaxLayer";
import { SourceBadge } from "../components/SourceBadge";
import { VirtualCamera } from "../components/VirtualCamera";

const ITEM_SUBTITLES: Record<string, string> = {
  "Claude Opus 5.5": "Anthropic • Hardware, Finance & Recursive Coding",
  "GPT-6.1 Sol": "OpenAI • Multi-turn Tool Integration",
  "Claude Sonnet 5.5": "Anthropic • Agentic Speed & Coding",
  "Gemini 4 Carbon":
    "Google DeepMind • Drops 1.3% when specialized domains removed",
};

interface ComputedRankRow {
  item: CatchRankingItem;
  fromIndex: number;
  toIndex: number;
}

const computeDynamicRankings = (
  items: CatchRankingItem[]
): ComputedRankRow[] => {
  const beforeOrder = items
    .map((item, idx) => ({ idx, score: item.scoreWithAll }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.idx);

  const afterOrder = items
    .map((item, idx) => ({ idx, score: item.scoreWithoutCyberBio }))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.idx);

  return items.map((item, idx) => ({
    item,
    fromIndex: beforeOrder.indexOf(idx),
    toIndex: afterOrder.indexOf(idx),
  }));
};

export const Scene7Catch: React.FC = () => {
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

  // Ranking shuffle trigger at frame 50
  const shuffleTrigger = 50;
  const shuffleProgress = spring({
    frame: frame - shuffleTrigger,
    fps,
    config: {
      damping: 14,
      mass: 0.8,
      stiffness: 110,
    },
  });
  const clampedSwap = Math.max(0, Math.min(1, shuffleProgress));
  const isShuffled = frame >= shuffleTrigger;

  const rowHeight = 76;
  const rowGap = 16;
  const rowStride = rowHeight + rowGap;

  const computedRows = useMemo(
    () => computeDynamicRankings(VIDEO_DATA.theCatch.rankings),
    []
  );

  return (
    <VirtualCamera
      preset="whip-settle"
      tiltY={-1.5}
      scaleEnd={1.06}
      impactFrame={shuffleTrigger}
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
                    color: "#FF6B6B",
                    letterSpacing: "0.15em",
                  }}
                >
                  CRITICAL ANALYSIS // THE FINE PRINT
                </span>
                <span
                  style={{
                    padding: "3px 10px",
                    borderRadius: 4,
                    backgroundColor: "rgba(255, 107, 107, 0.15)",
                    border: "1px solid rgba(255, 107, 107, 0.5)",
                    color: "#FF8E8E",
                    fontFamily: FONT_MONO,
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  SENSITIVITY BREAKDOWN
                </span>
              </div>

              <KineticText
                as="h2"
                text="Without cyber & bio tasks, rankings shuffle."
                delay={4}
                stagger={3}
                highlightWords={{
                  rankings: "#FF8E8E",
                  "shuffle.": "#FF8E8E",
                }}
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 44,
                  fontWeight: 800,
                  color: COLOR_TEXT,
                  margin: "4px 0 0 0",
                  letterSpacing: "-0.02em",
                }}
              />
            </div>

            <SourceBadge source={VIDEO_DATA.theCatch.source} />
          </div>
        </ParallaxLayer>

        {/* Dynamic Shuffle Container */}
        <div
          style={{
            display: "flex",
            gap: 40,
            alignItems: "center",
            margin: "auto 0",
            flex: 1,
            maxHeight: 460,
          }}
        >
          {/* Data-Driven Reordering Leaderboard List */}
          <div style={{ flex: 1.5, position: "relative" }}>
            <ImpactFX
              triggerFrame={shuffleTrigger}
              duration={6}
              color="#FF8E8E"
              x="50%"
              y="70%"
              ringSize={320}
            >
              <div
                style={{
                  position: "relative",
                  height: rowStride * computedRows.length,
                }}
              >
                {/* Filter Toggle Pill State */}
                <div
                  style={{
                    position: "absolute",
                    top: -36,
                    left: 0,
                    right: 0,
                    display: "flex",
                    justifyContent: "space-between",
                    fontFamily: FONT_MONO,
                    fontSize: 14,
                    color: COLOR_TEXT_MUTED,
                  }}
                >
                  <span>
                    CURRENT MODE:{" "}
                    <strong
                      style={{
                        color: isShuffled ? "#FF8E8E" : COLOR_WINNER_GOLD,
                      }}
                    >
                      {isShuffled
                        ? "EXCLUDING CYBER / BIO / ALIGNMENT TASKS"
                        : "STANDARD ALL-TASK GDPx COMPOSITE"}
                    </strong>
                  </span>
                  <span>SCORE (% SOLVED)</span>
                </div>

                {computedRows.map(({ item, fromIndex, toIndex }) => {
                  const yPos = interpolate(
                    shuffleProgress,
                    [0, 1],
                    [fromIndex * rowStride, toIndex * rowStride]
                  );

                  const isOvertaking = toIndex < fromIndex;
                  const isDropping = toIndex > fromIndex;

                  // Kinetic overtake arc: lift on Z/scale & pulse on crossing threshold
                  const arcLift = isOvertaking
                    ? Math.sin(Math.PI * clampedSwap)
                    : 0;
                  const dropRecede = isDropping
                    ? Math.sin(Math.PI * clampedSwap)
                    : 0;
                  const cardScale = 1 + arcLift * 0.042 - dropRecede * 0.015;
                  const crossPulse = isOvertaking
                    ? Math.exp(-Math.pow((clampedSwap - 0.5) * 4.5, 2))
                    : 0;

                  // Deterministic border color & background interpolation (zero CSS transitions)
                  const preBorder = item.isOpus || item.isCarbon
                    ? item.color
                    : "rgba(255, 255, 255, 0.1)";
                  const postBorder = item.isCarbon
                    ? "rgba(79, 139, 255, 0.35)"
                    : isOvertaking || item.isOpus
                      ? item.color
                      : "rgba(255, 255, 255, 0.1)";
                  const borderColor = interpolateColors(
                    clampedSwap,
                    [0, 1],
                    [preBorder, postBorder]
                  );

                  const preBg = item.isCarbon
                    ? "rgba(79, 139, 255, 0.14)"
                    : item.isOpus
                      ? "rgba(18, 22, 33, 0.82)"
                      : "rgba(18, 22, 33, 0.62)";
                  const postBg = item.isCarbon
                    ? "rgba(18, 22, 33, 0.52)"
                    : isOvertaking
                      ? "rgba(226, 135, 104, 0.14)"
                      : item.isOpus
                        ? "rgba(18, 22, 33, 0.82)"
                        : "rgba(18, 22, 33, 0.62)";
                  const bgColor = interpolateColors(
                    clampedSwap,
                    [0, 1],
                    [preBg, postBg]
                  );

                  const activeRank = isShuffled ? toIndex + 1 : fromIndex + 1;
                  const activeScore = isShuffled
                    ? item.scoreWithoutCyberBio
                    : item.scoreWithAll;
                  const subtitle =
                    ITEM_SUBTITLES[item.name] ?? item.vendor;

                  const borderWidth =
                    item.isOpus || isOvertaking || (!isShuffled && item.isCarbon)
                      ? 1.5
                      : 1;

                  const elevationShadow =
                    arcLift > 0.01
                      ? `0 ${(10 + arcLift * 22).toFixed(1)}px ${(26 + arcLift * 28).toFixed(1)}px rgba(0, 0, 0, 0.65), 0 0 ${(18 + crossPulse * 24).toFixed(1)}px ${item.color}66`
                      : item.isOpus
                        ? "0 4px 20px rgba(0, 0, 0, 0.3)"
                        : item.isCarbon && !isShuffled
                          ? "0 0 25px rgba(79, 139, 255, 0.3)"
                          : "none";

                  return (
                    <div
                      key={item.name}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        right: 0,
                        height: rowHeight,
                        backgroundColor: bgColor,
                        border: `${borderWidth}px solid ${borderColor}`,
                        borderRadius: 12,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "0 24px",
                        transform: `translate3d(0px, ${yPos.toFixed(2)}px, ${(arcLift * 24).toFixed(1)}px) scale(${cardScale.toFixed(4)})`,
                        boxShadow: elevationShadow,
                        zIndex: isOvertaking ? 20 : isDropping ? 5 : 10,
                        willChange: "transform",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 16,
                        }}
                      >
                        <span
                          style={{
                            fontFamily: FONT_MONO,
                            fontSize: 20,
                            fontWeight: 700,
                            color: item.color,
                          }}
                        >
                          #{activeRank}
                        </span>
                        <div>
                          <div
                            style={{
                              fontFamily: FONT_HEADLINE,
                              fontSize: 24,
                              fontWeight: 800,
                              color: "#FFF",
                            }}
                          >
                            {item.name}
                          </div>
                          <div
                            style={{
                              fontFamily: FONT_BODY,
                              fontSize: 13,
                              color: COLOR_TEXT_MUTED,
                            }}
                          >
                            {subtitle}
                          </div>
                        </div>
                      </div>
                      <div
                        style={{
                          fontFamily: FONT_MONO,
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

          {/* Honest Vendor-Reported Note Card */}
          <div
            style={{
              flex: 0.9,
              backgroundColor: "rgba(18, 22, 33, 0.85)",
              border: "1px solid rgba(255, 255, 255, 0.15)",
              borderRadius: 16,
              padding: "28px 24px",
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 22 }}>⚠️</span>
              <span
                style={{
                  fontFamily: FONT_HEADLINE,
                  fontSize: 20,
                  fontWeight: 800,
                  color: COLOR_WINNER_GOLD,
                }}
              >
                DIRECTOR&apos;S HONEST NOTE
              </span>
            </div>

            <p
              style={{
                fontFamily: FONT_BODY,
                fontSize: 18,
                color: COLOR_TEXT,
                lineHeight: 1.5,
                margin: 0,
              }}
            >
              {VIDEO_DATA.theCatch.honestNote}.
            </p>

            <p
              style={{
                fontFamily: FONT_BODY,
                fontSize: 15,
                color: COLOR_TEXT_MUTED,
                lineHeight: 1.45,
                margin: 0,
              }}
            >
              While Carbon leads in cybersecurity benchmarks, general enterprise
              workflows show tight competition. Independent evaluations like
              SemiAnalysis GDPx offer crucial sanity checks against vendor
              claims.
            </p>

            <SourceBadge source={VIDEO_DATA.theCatch.source} />
          </div>
        </div>

        <CaptionOverlay sceneId="scene7" />
      </div>
    </VirtualCamera>
  );
};
