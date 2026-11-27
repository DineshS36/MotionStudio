import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";

interface KineticTextProps {
  text: string;
  mode?: "words" | "lines";
  delay?: number;
  stagger?: number;
  trackingCompression?: boolean;
  highlightWords?: Record<string, string>;
  style?: React.CSSProperties;
  as?: "h1" | "h2" | "p" | "div" | "span";
}

/**
 * Reusable masked kinetic typography reveal:
 * - Per-word or per-line overflow-hidden baseline slide-up
 * - Staggered spring physics (mass: 0.7, stiffness: 180, damping: 16)
 * - Optional tracking/letter-spacing compression on arrival
 */
export const KineticText: React.FC<KineticTextProps> = ({
  text,
  mode = "words",
  delay = 0,
  stagger = 3,
  trackingCompression = true,
  highlightWords,
  style,
  as = "div",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const segments =
    mode === "lines" ? text.split("\n") : text.split(/(\s+)/).filter((s) => s.length > 0);

  let animIndex = 0;
  const Component = as;

  return (
    <Component style={style}>
      {segments.map((segment, idx) => {
        if (mode === "words" && /^\s+$/.test(segment)) {
          if (segment.includes("\n")) {
            return <br key={`br-${idx}`} />;
          }
          return <React.Fragment key={`sp-${idx}`}> </React.Fragment>;
        }

        const itemDelay = delay + animIndex * stagger;
        animIndex += 1;

        const progress = spring({
          frame: frame - itemDelay,
          fps,
          config: {
            mass: 0.7,
            stiffness: 180,
            damping: 16,
          },
        });

        const translateY = interpolate(progress, [0, 1], [115, 0]);
        const opacity = interpolate(progress, [0, 0.25, 1], [0, 1, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
        const letterSpacingDelta = trackingCompression
          ? interpolate(progress, [0, 1], [0.055, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          : 0;

        const cleanWord = segment.replace(/[.,!?:;]/g, "");
        const highlightColor =
          highlightWords?.[segment] ?? highlightWords?.[cleanWord];

        return (
          <span
            key={`seg-${idx}`}
            style={{
              display: mode === "lines" ? "block" : "inline-block",
              overflow: "hidden",
              verticalAlign: "bottom",
              paddingBottom: "0.06em",
              marginBottom: "-0.06em",
            }}
          >
            <span
              style={{
                display: "inline-block",
                transform: `translate3d(0px, ${translateY.toFixed(2)}%, 0px)`,
                opacity,
                letterSpacing: trackingCompression
                  ? `${letterSpacingDelta.toFixed(4)}em`
                  : undefined,
                color: highlightColor,
                willChange: "transform, opacity",
              }}
            >
              {segment}
            </span>
          </span>
        );
      })}
    </Component>
  );
};
