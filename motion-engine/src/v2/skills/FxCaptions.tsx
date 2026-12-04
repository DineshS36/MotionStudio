import React, { useMemo } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { StudioTelemetry, TelemetryWord } from "../../pipeline";
import { getActiveCaptionAtFrame } from "../../pipeline";
import type { PixelRect } from "../spatial/safeZones";
import { V2_FONTS, V2ThemePalette } from "../theme/theme.tokens";

export type CaptionStyle = "kinetic-pop" | "terminal-mono" | "editorial-bold";

interface FxCaptionsProps {
  telemetry: StudioTelemetry | null;
  captionRect: PixelRect;
  styleVariant: CaptionStyle;
  maxWordsPerBeat: number;
  theme: V2ThemePalette;
  globalFrame?: number;
}

interface CaptionDisplayChunk {
  id: number;
  startFrame: number;
  endFrame: number;
  words: TelemetryWord[];
}

function buildFallbackChunks(
  words: readonly TelemetryWord[],
  maxWordsPerBeat: number
): CaptionDisplayChunk[] {
  const step = Math.max(1, maxWordsPerBeat);
  const chunks: CaptionDisplayChunk[] = [];
  for (let i = 0; i < words.length; i += step) {
    const slice = words.slice(i, i + step);
    if (slice.length === 0) continue;
    chunks.push({
      id: chunks.length,
      startFrame: slice[0].startFrame,
      endFrame: slice[slice.length - 1].endFrame,
      words: slice,
    });
  }
  return chunks;
}

export const FxCaptions: React.FC<FxCaptionsProps> = ({
  telemetry,
  captionRect,
  styleVariant,
  maxWordsPerBeat,
  theme,
  globalFrame,
}) => {
  const localFrame = useCurrentFrame();
  const frame = globalFrame ?? localFrame;
  const { fps } = useVideoConfig();

  const wordsById = useMemo(() => {
    const map: Record<number, TelemetryWord> = {};
    if (!telemetry) return map;
    for (const w of telemetry.words) {
      map[w.id] = w;
    }
    return map;
  }, [telemetry]);

  const fallbackChunks = useMemo(
    () =>
      telemetry
        ? buildFallbackChunks(telemetry.words, maxWordsPerBeat)
        : [],
    [telemetry, maxWordsPerBeat]
  );

  if (!telemetry || telemetry.words.length === 0) {
    return null;
  }

  const activeCaption = getActiveCaptionAtFrame(telemetry, frame);
  let activeWords: TelemetryWord[] = [];
  let chunkStartFrame = frame;
  let chunkEndFrame = frame + 1;

  if (activeCaption) {
    activeWords = activeCaption.wordIds
      .map((id) => wordsById[id])
      .filter((w): w is TelemetryWord => Boolean(w));
    chunkStartFrame = activeCaption.startFrame;
    chunkEndFrame = activeCaption.endFrame;
  } else {
    const fb = fallbackChunks.find(
      (c) => frame >= c.startFrame && frame < c.endFrame
    );
    if (fb) {
      activeWords = fb.words;
      chunkStartFrame = fb.startFrame;
      chunkEndFrame = fb.endFrame;
    }
  }

  if (activeWords.length === 0) {
    return null;
  }

  const chunkSpring = spring({
    frame: Math.max(0, frame - chunkStartFrame),
    fps,
    config: { damping: 14, mass: 0.55, stiffness: 205 },
  });

  const isTerminal = styleVariant === "terminal-mono";
  const isEditorial = styleVariant === "editorial-bold";
  const fontSize = isTerminal ? 32 : isEditorial ? 42 : 46;
  const progressRatio = interpolate(
    frame,
    [chunkStartFrame, Math.max(chunkStartFrame + 1, chunkEndFrame)],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );

  return (
    <div
      style={{
        position: "absolute",
        left: captionRect.x,
        top: captionRect.y,
        width: captionRect.width,
        height: captionRect.height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          position: "relative",
          maxWidth: "100%",
          display: "inline-flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "center",
          gap: isTerminal ? "8px 10px" : "8px 14px",
          padding: isTerminal ? "12px 20px" : "12px 24px",
          borderRadius: isTerminal ? 12 : 18,
          backgroundColor: theme.isLight
            ? "rgba(9, 13, 22, 0.90)"
            : "rgba(7, 9, 14, 0.86)",
          border: `1.5px solid ${isTerminal ? theme.emerald : theme.border}`,
          boxShadow: `0 16px 38px rgba(0, 0, 0, 0.72), 0 0 20px ${theme.primary}22`,
          transform: `translate3d(0px, ${interpolate(chunkSpring, [0, 1], [14, 0]).toFixed(2)}px, 0px)`,
          opacity: interpolate(chunkSpring, [0, 0.3, 1], [0, 1, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
          overflow: "hidden",
        }}
      >
        {isTerminal && (
          <span
            style={{
              fontFamily: V2_FONTS.mono,
              fontSize: fontSize - 4,
              fontWeight: 700,
              color: theme.emerald,
              marginRight: 4,
            }}
          >
            &gt;
          </span>
        )}

        {activeWords.map((word) => {
          const isActive = frame >= word.startFrame && frame < word.endFrame;
          const wordPop =
            frame >= word.startFrame
              ? spring({
                  frame: frame - word.startFrame,
                  fps,
                  config: { damping: 11, mass: 0.45, stiffness: 260 },
                })
              : 0;
          const scale =
            styleVariant === "kinetic-pop" && isActive
              ? interpolate(wordPop, [0, 0.45, 1], [0.9, 1.09, 1.02], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                })
              : 1;

          const color = word.isEmphasis
            ? theme.emerald
            : isActive
              ? theme.primary
              : "#F8FAFC";

          return (
            <span
              key={word.id}
              style={{
                display: "inline-block",
                fontFamily: isTerminal
                  ? V2_FONTS.mono
                  : isEditorial
                    ? V2_FONTS.body
                    : V2_FONTS.headline,
                fontSize,
                fontWeight: isEditorial ? 800 : 900,
                textTransform: isTerminal ? "none" : "uppercase",
                letterSpacing: isTerminal ? "0.01em" : "-0.02em",
                lineHeight: 1.08,
                color: isTerminal && isActive ? "#07090E" : color,
                backgroundColor:
                  isTerminal && isActive ? theme.primary : "transparent",
                padding: isTerminal && isActive ? "2px 8px" : undefined,
                borderRadius: isTerminal && isActive ? 6 : undefined,
                textShadow:
                  !isTerminal && isActive
                    ? `0 0 18px ${color}99, 0 4px 14px rgba(0,0,0,0.9)`
                    : "0 4px 12px rgba(0,0,0,0.85)",
                transform: `scale(${scale.toFixed(4)})`,
              }}
            >
              {word.text}
            </span>
          );
        })}

        {isEditorial && (
          <div
            style={{
              position: "absolute",
              left: 0,
              bottom: 0,
              height: 3,
              width: `${(progressRatio * 100).toFixed(1)}%`,
              background: `linear-gradient(90deg, ${theme.primary}, ${theme.emerald})`,
            }}
          />
        )}
      </div>
    </div>
  );
};
