import React from "react";
import {
  TransitionPresentation,
  TransitionPresentationComponentProps,
} from "@remotion/transitions";
import { AbsoluteFill, interpolate } from "remotion";

export interface DepthZoomProps extends Record<string, unknown> {
  exitScale?: number;
  enterScale?: number;
}

const DepthZoomPresentation: React.FC<
  TransitionPresentationComponentProps<DepthZoomProps>
> = ({
  children,
  presentationProgress,
  presentationDirection,
  passedProps: { exitScale = 1.18, enterScale = 0.88 },
}) => {
  const isExiting = presentationDirection === "exiting";

  const scale = isExiting
    ? interpolate(presentationProgress, [0, 1], [1.0, exitScale])
    : interpolate(presentationProgress, [0, 1], [enterScale, 1.0]);

  const opacity = isExiting
    ? interpolate(presentationProgress, [0, 0.72, 1], [1, 0.35, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : interpolate(presentationProgress, [0, 0.2, 1], [0, 0.4, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });

  return (
    <AbsoluteFill
      showInTimeline={false}
      style={{
        width: "100%",
        height: "100%",
        transform: `scale(${scale.toFixed(4)}) translate3d(0px, 0px, 0px)`,
        transformOrigin: "center center",
        opacity,
        willChange: "transform, opacity",
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

export const depthZoomTransition = (
  props?: DepthZoomProps
): TransitionPresentation<DepthZoomProps> => {
  return {
    component: DepthZoomPresentation,
    props: props ?? {},
  };
};
