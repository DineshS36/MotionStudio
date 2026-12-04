import React from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import type { FxLayer } from "../schema/sceneManifest.schema";
import type { PixelRect } from "../spatial/safeZones";
import { V2_FONTS, V2ThemePalette } from "../theme/theme.tokens";

export type FxCodeFocusProps = Extract<FxLayer, { skill: "fx-code-focus" }>["props"];

interface SkillRenderProps<P> {
  props: P;
  rect: PixelRect;
  theme: V2ThemePalette;
  localFrame: number;
  durationFrames: number;
  aspectRatio: "9:16" | "16:9";
}

interface CodeToken {
  text: string;
  color: string;
}

const KEYWORDS = new Set([
  "import",
  "from",
  "export",
  "const",
  "let",
  "function",
  "return",
  "async",
  "await",
  "type",
  "interface",
  "if",
  "else",
  "for",
  "def",
  "class",
  "true",
  "false",
  "null",
]);

function tokenizeLine(line: string, theme: V2ThemePalette): CodeToken[] {
  const commentIdx = line.indexOf("//");
  const pyCommentIdx = line.indexOf("#");
  const splitIdx =
    commentIdx !== -1 && (pyCommentIdx === -1 || commentIdx < pyCommentIdx)
      ? commentIdx
      : pyCommentIdx;

  const codePart = splitIdx !== -1 ? line.slice(0, splitIdx) : line;
  const commentPart = splitIdx !== -1 ? line.slice(splitIdx) : "";

  const tokens: CodeToken[] = [];
  const regex = /("[^"]*"|'[^']*'|`[^`]*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b|[^\sA-Za-z0-9_"']+|\s+)/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(codePart)) !== null) {
    const seg = match[0];
    if (/^\s+$/.test(seg)) {
      tokens.push({ text: seg, color: theme.text });
    } else if (/^["'`]/.test(seg)) {
      tokens.push({ text: seg, color: theme.emerald });
    } else if (/^\d/.test(seg)) {
      tokens.push({ text: seg, color: theme.primary });
    } else if (KEYWORDS.has(seg)) {
      tokens.push({ text: seg, color: theme.violet });
    } else if (/^[A-Z]/.test(seg)) {
      tokens.push({ text: seg, color: theme.primary });
    } else {
      tokens.push({ text: seg, color: theme.text });
    }
  }

  if (commentPart) {
    tokens.push({ text: commentPart, color: theme.textMuted });
  }
  return tokens;
}

export const FxCodeFocus: React.FC<SkillRenderProps<FxCodeFocusProps>> = ({
  props,
  rect,
  theme,
  localFrame,
  aspectRatio,
}) => {
  const { fps } = useVideoConfig();

  const enterSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 170 },
  });
  const translateY = interpolate(enterSpring, [0, 1], [28, 0]);
  const opacity = interpolate(enterSpring, [0, 0.35, 1], [0, 1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const focusSpring = spring({
    frame: Math.max(0, localFrame - 8),
    fps,
    config: { damping: 15, mass: 0.65, stiffness: 140 },
  });

  const lines = props.code.split(/\r?\n/);
  const hasHighlights = props.highlightLines.length > 0;
  const totalChars = props.code.length;
  const revealedChars = props.typingReveal
    ? Math.floor(
        interpolate(localFrame, [0, Math.max(24, lines.length * 6)], [0, totalChars], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      )
    : totalChars;

  const fontSize = aspectRatio === "9:16" ? 19 : 21;
  let charCursor = 0;

  return (
    <div
      style={{
        width: rect.width,
        height: rect.height,
        borderRadius: 20,
        backgroundColor: theme.isLight ? theme.surface : "rgba(10, 14, 23, 0.94)",
        border: `1.5px solid ${theme.border}`,
        boxShadow: `0 24px 60px rgba(0, 0, 0, 0.65), 0 0 28px ${theme.primary}22`,
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        transform: `translate3d(0px, ${translateY.toFixed(2)}px, 0px)`,
        opacity,
      }}
    >
      {/* Window Header */}
      <div
        style={{
          height: 44,
          padding: "0 18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: `1px solid ${theme.borderSubtle}`,
          backgroundColor: theme.isLight
            ? "rgba(9, 13, 22, 0.04)"
            : "rgba(15, 20, 31, 0.96)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              backgroundColor: theme.danger,
            }}
          />
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              backgroundColor: theme.violet,
            }}
          />
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              backgroundColor: theme.emerald,
            }}
          />
          <span
            style={{
              marginLeft: 10,
              fontFamily: V2_FONTS.mono,
              fontSize: 13,
              fontWeight: 600,
              color: theme.text,
            }}
          >
            {props.title}
          </span>
        </div>
        <span
          style={{
            fontFamily: V2_FONTS.mono,
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            color: theme.primary,
            padding: "4px 10px",
            borderRadius: 999,
            border: `1px solid ${theme.primary}44`,
            backgroundColor: `${theme.primary}14`,
          }}
        >
          {props.language}
        </span>
      </div>

      {/* Code Lines */}
      <div
        style={{
          flex: 1,
          padding: aspectRatio === "9:16" ? "16px 14px" : "20px 22px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 6,
          overflow: "hidden",
        }}
      >
        {lines.map((rawLine, idx) => {
          const lineNo = idx + 1;
          const isHighlighted = props.highlightLines.indexOf(lineNo) !== -1;
          const lineStart = charCursor;
          charCursor += rawLine.length + 1;

          const visibleLen = Math.max(0, Math.min(rawLine.length, revealedChars - lineStart));
          const displayLine = props.typingReveal
            ? rawLine.slice(0, visibleLen)
            : rawLine;

          const dimFactor =
            hasHighlights && props.dimUnfocused && !isHighlighted
              ? interpolate(focusSpring, [0, 1], [0.85, 0.34])
              : 1;

          const tokens = tokenizeLine(displayLine, theme);

          return (
            <div
              key={lineNo}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: "5px 12px",
                borderRadius: 8,
                backgroundColor: isHighlighted
                  ? `${theme.primary}1A`
                  : "transparent",
                borderLeft: isHighlighted
                  ? `3px solid ${theme.primary}`
                  : "3px solid transparent",
                opacity: dimFactor,
                transform: isHighlighted
                  ? `scale(${interpolate(focusSpring, [0, 1], [1, 1.015]).toFixed(4)})`
                  : undefined,
                transformOrigin: "left center",
              }}
            >
              <span
                style={{
                  width: 28,
                  textAlign: "right",
                  fontFamily: V2_FONTS.mono,
                  fontSize: fontSize - 3,
                  color: isHighlighted ? theme.primary : theme.textMuted,
                  userSelect: "none",
                }}
              >
                {lineNo}
              </span>
              <pre
                style={{
                  margin: 0,
                  fontFamily: V2_FONTS.mono,
                  fontSize,
                  lineHeight: 1.4,
                  whiteSpace: "pre",
                  overflow: "hidden",
                }}
              >
                {tokens.map((t, tIdx) => (
                  <span key={tIdx} style={{ color: t.color }}>
                    {t.text}
                  </span>
                ))}
              </pre>
            </div>
          );
        })}
      </div>
    </div>
  );
};
