import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  COLOR_TEXT,
  COLOR_WINNER_GOLD,
  FONT_HEADLINE,
  SAFE_MARGIN,
} from "../constants";
import { VIDEO_DATA } from "../data";
import { ParallaxLayer } from "./ParallaxLayer";

interface CaptionOverlayProps {
  sceneId: string;
}

export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({ sceneId }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Filter captions for this scene
  const sceneCaptions = VIDEO_DATA.captions.filter(
    (c) => c.sceneId === sceneId
  );

  // Find the most recent active caption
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

  // Spring entrance for caption line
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
        bottom: SAFE_MARGIN - 20,
        left: SAFE_MARGIN,
        right: SAFE_MARGIN,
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
              backgroundColor: COLOR_WINNER_GOLD,
              boxShadow: `0 0 10px ${COLOR_WINNER_GOLD}`,
              display: "inline-block",
            }}
          />
          <span
            style={{
              fontFamily: FONT_HEADLINE,
              fontSize: 26,
              fontWeight: 700,
              color: COLOR_TEXT,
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
