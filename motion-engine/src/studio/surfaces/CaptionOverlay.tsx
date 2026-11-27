import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { ParallaxLayer } from "../camera/ParallaxLayer";
import {
  STUDIO_COLORS,
  STUDIO_FONTS,
  STUDIO_SAFE_MARGIN,
} from "../tokens";
import { StudioSceneCaption } from "../types";

interface CaptionOverlayProps {
  sceneId: string;
  captions: StudioSceneCaption[];
  accentColor?: string;
  safeMargin?: number;
}

export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({
  sceneId,
  captions,
  accentColor = STUDIO_COLORS.highlightGold,
  safeMargin = STUDIO_SAFE_MARGIN,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const sceneCaptions = captions.filter((c) => c.sceneId === sceneId);

  const activeCaptionIndex = sceneCaptions.reduce<number>(
    (acc, curr, index) => {
      if (frame >= curr.frameOffset) {
        return index;
      }
      return acc;
    },
    -1
  );

  if (activeCaptionIndex === -1) {
    return null;
  }

  const currentCaption = sceneCaptions[activeCaptionIndex];
  const framesSinceEntrance = frame - currentCaption.frameOffset;

  const captionSpring = spring({
    frame: framesSinceEntrance,
    fps,
    config: {
      damping: 14,
      mass: 0.5,
      stiffness: 140,
    },
  });

  const translateY = interpolate(captionSpring, [0, 1], [16, 0]);
  const opacity = interpolate(captionSpring, [0, 1], [0, 1]);

  return (
    <div
      style={{
        position: "absolute",
        bottom: safeMargin - 20,
        left: safeMargin,
        right: safeMargin,
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        pointerEvents: "none",
        zIndex: 50,
      }}
    >
      <ParallaxLayer depth={0.32}>
        <div
          style={{
            backgroundColor: "rgba(11, 13, 18, 0.92)",
            backgroundImage:
              "linear-gradient(180deg, rgba(255,255,255,0.06) 0%, rgba(11,13,18,0.0) 100%)",
            border: "1px solid rgba(255, 255, 255, 0.14)",
            borderRadius: 12,
            padding: "12px 28px",
            display: "inline-flex",
            alignItems: "center",
            gap: 12,
            transform: `translate3d(0px, ${translateY.toFixed(2)}px, 0px)`,
            opacity,
            boxShadow: "0 8px 30px rgba(0, 0, 0, 0.65)",
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              backgroundColor: accentColor,
              boxShadow: `0 0 10px ${accentColor}`,
              display: "inline-block",
            }}
          />
          <span
            style={{
              fontFamily: STUDIO_FONTS.headline,
              fontSize: 26,
              fontWeight: 700,
              color: STUDIO_COLORS.text,
              letterSpacing: "-0.01em",
              textAlign: "center",
            }}
          >
            {currentCaption.text}
          </span>
        </div>
      </ParallaxLayer>
    </div>
  );
};
