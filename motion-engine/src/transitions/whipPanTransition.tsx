import React, { useId, useMemo } from "react";
import {
  TransitionPresentation,
  TransitionPresentationComponentProps,
} from "@remotion/transitions";
import { AbsoluteFill } from "remotion";
import { useMotionConfig } from "../context/MotionConfigContext";

export type WhipPanDirection =
  | "from-right"
  | "from-left"
  | "from-top"
  | "from-bottom";

export interface WhipPanProps extends Record<string, unknown> {
  direction?: WhipPanDirection;
  maxBlur?: number;
}

const WhipPanPresentation: React.FC<
  TransitionPresentationComponentProps<WhipPanProps>
> = ({
  children,
  presentationProgress,
  presentationDirection,
  passedProps: { direction = "from-right", maxBlur = 26 },
}) => {
  const { enableMotionBlur } = useMotionConfig();
  const filterId = `whip-${useId().replace(/:/g, "")}`;
  const isHorizontal = direction === "from-right" || direction === "from-left";

  // Velocity bell curve peaks at transition midpoint, strictly 0 at start & end
  const velocityBell = Math.pow(Math.sin(Math.PI * presentationProgress), 1.35);
  const blurStdDev = enableMotionBlur ? velocityBell * maxBlur : 0;
  const applyBlurFilter = blurStdDev > 0.2;

  const transformStyle = useMemo(() => {
    const p = presentationProgress;
    const epsilon = p === 1 ? 0 : 0.01;
    if (presentationDirection === "exiting") {
      switch (direction) {
        case "from-right":
          return `translate3d(${(-p * 100).toFixed(3)}%, 0px, 0px)`;
        case "from-left":
          return `translate3d(${(p * 100 - epsilon).toFixed(3)}%, 0px, 0px)`;
        case "from-bottom":
          return `translate3d(0px, ${(-p * 100).toFixed(3)}%, 0px)`;
        case "from-top":
          return `translate3d(0px, ${(p * 100 - epsilon).toFixed(3)}%, 0px)`;
      }
    }

    switch (direction) {
      case "from-right":
        return `translate3d(${(100 - p * 100 + epsilon).toFixed(3)}%, 0px, 0px)`;
      case "from-left":
        return `translate3d(${(-100 + p * 100).toFixed(3)}%, 0px, 0px)`;
      case "from-bottom":
        return `translate3d(0px, ${(100 - p * 100 + epsilon).toFixed(3)}%, 0px)`;
      case "from-top":
        return `translate3d(0px, ${(-100 + p * 100).toFixed(3)}%, 0px)`;
    }
  }, [direction, presentationDirection, presentationProgress]);

  const stdDevAttr = isHorizontal
    ? `${blurStdDev.toFixed(2)} 0`
    : `0 ${blurStdDev.toFixed(2)}`;

  return (
    <AbsoluteFill
      showInTimeline={false}
      style={{
        width: "100%",
        height: "100%",
        transform: transformStyle,
        filter: applyBlurFilter ? `url(#${filterId})` : undefined,
        willChange: "transform",
      }}
    >
      {applyBlurFilter && (
        <svg
          width="0"
          height="0"
          style={{ position: "absolute", pointerEvents: "none" }}
        >
          <defs>
            <filter id={filterId} x="-10%" y="-10%" width="120%" height="120%">
              <feGaussianBlur stdDeviation={stdDevAttr} />
            </filter>
          </defs>
        </svg>
      )}
      {children}
    </AbsoluteFill>
  );
};

export const whipPanTransition = (
  props?: WhipPanProps
): TransitionPresentation<WhipPanProps> => {
  return {
    component: WhipPanPresentation,
    props: props ?? {},
  };
};
