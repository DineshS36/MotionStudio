import React, { useMemo } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { STUDIO_FONTS } from "../tokens";

export interface ViralCaptionWord {
  word: string;
  startMs: number;
  endMs: number;
  highlight?: "accent" | "glow" | "red";
}

interface ViralCaptionsProps {
  words: ViralCaptionWord[];
  maxWordsPerLine?: number;
  bottomOffset?: number;
  accentColor?: string;
}

interface CaptionChunk {
  startMs: number;
  endMs: number;
  words: ViralCaptionWord[];
}

function groupWordsIntoChunks(
  words: ViralCaptionWord[],
  maxWordsPerLine: number
): CaptionChunk[] {
  const chunks: CaptionChunk[] = [];
  for (let i = 0; i < words.length; i += maxWordsPerLine) {
    const slice = words.slice(i, i + maxWordsPerLine);
    if (slice.length === 0) continue;
    chunks.push({
      startMs: slice[0].startMs,
      endMs: slice[slice.length - 1].endMs,
      words: slice,
    });
  }
  return chunks;
}

/**
 * Word-synced kinetic caption renderer for 9:16 creator reels.
 * Groups words into crisp 2-4 word rhythmic lines and pops the active spoken word
 * with spring overshoot while guaranteeing zero horizontal layout shift.
 */
export const ViralCaptions: React.FC<ViralCaptionsProps> = ({
  words,
  maxWordsPerLine = 3,
  bottomOffset = 260,
  accentColor = "#38BDF8",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const currentMs = (frame / fps) * 1000;

  const chunks = useMemo(
    () => groupWordsIntoChunks(words, Math.max(2, Math.min(4, maxWordsPerLine))),
    [words, maxWordsPerLine]
  );

  const activeChunk = chunks.find(
    (c) => currentMs >= c.startMs && currentMs <= c.endMs + 220
  );

  if (!activeChunk) {
    return null;
  }

  const chunkStartFrame = Math.floor((activeChunk.startMs / 1000) * fps);
  const chunkSpring = spring({
    frame: frame - chunkStartFrame,
    fps,
    config: { damping: 14, mass: 0.55, stiffness: 190 },
  });
  const chunkY = interpolate(chunkSpring, [0, 1], [18, 0]);
  const chunkOpacity = interpolate(chunkSpring, [0, 0.3, 1], [0, 1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        position: "absolute",
        left: 64,
        right: 64,
        bottom: bottomOffset,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          display: "inline-flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: "10px 16px",
          padding: "14px 26px",
          borderRadius: 18,
          backgroundColor: "rgba(7, 9, 14, 0.78)",
          border: "1px solid rgba(255, 255, 255, 0.12)",
          boxShadow: "0 14px 36px rgba(0, 0, 0, 0.72)",
          transform: `translate3d(0px, ${chunkY.toFixed(2)}px, 0px)`,
          opacity: chunkOpacity,
        }}
      >
        {activeChunk.words.map((item, idx) => {
          const wordStartFrame = Math.floor((item.startMs / 1000) * fps);
          const isSpokenOrActive = currentMs >= item.startMs;
          const isCurrentlyActive =
            currentMs >= item.startMs && currentMs <= item.endMs + 80;

          let wordScale = 1.0;
          if (isSpokenOrActive) {
            const pop = spring({
              frame: frame - wordStartFrame,
              fps,
              config: { damping: 11, mass: 0.45, stiffness: 260 },
            });
            wordScale = interpolate(pop, [0, 0.45, 1], [0.88, 1.08, 1.0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
          }

          let color = isCurrentlyActive ? "#FFFFFF" : "rgba(248, 250, 252, 0.72)";
          let textShadow = "0 4px 16px rgba(0, 0, 0, 0.9)";

          if (item.highlight === "accent") {
            color = accentColor;
            if (isCurrentlyActive) {
              textShadow = `0 0 20px ${accentColor}AA, 0 4px 16px rgba(0,0,0,0.9)`;
            }
          } else if (item.highlight === "glow") {
            color = "#F8FAFC";
            textShadow = `0 0 24px ${accentColor}, 0 0 8px #FFFFFF`;
          } else if (item.highlight === "red") {
            color = "#FB7185";
            if (isCurrentlyActive) {
              textShadow = "0 0 18px rgba(251, 113, 133, 0.8), 0 4px 16px rgba(0,0,0,0.9)";
            }
          }

          return (
            <span
              key={`${item.word}-${idx}`}
              style={{
                display: "inline-block",
                fontFamily: STUDIO_FONTS.headline,
                fontSize: 54,
                fontWeight: 900,
                letterSpacing: "-0.02em",
                lineHeight: 1.1,
                textTransform: "uppercase",
                color,
                textShadow,
                transform: `scale(${wordScale.toFixed(4)})`,
                transformOrigin: "center bottom",
                willChange: "transform",
              }}
            >
              {item.word}
            </span>
          );
        })}
      </div>
    </div>
  );
};
