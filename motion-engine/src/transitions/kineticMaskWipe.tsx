import React from "react";
import {
  TransitionPresentation,
  TransitionPresentationComponentProps,
} from "@remotion/transitions";
import { AbsoluteFill, interpolate } from "remotion";
import { COLOR_WINNER_GOLD } from "../constants";
import { useMotionConfig } from "../context/MotionConfigContext";

export interface KineticMaskWipeProps extends Record<string, unknown> {
  slantPercent?: number;
  accentColor?: string;
}

const KineticMaskWipePresentation: React.FC<
  TransitionPresentationComponentProps<KineticMaskWipeProps>
> = ({
  children,
  presentationProgress,
  presentationDirection,
  passedProps: { slantPercent = 14, accentColor },
}) => {
  const { themePalette } = useMotionConfig();
  const edgeColor = accentColor ?? themePalette.wipeEdge ?? COLOR_WINNER_GOLD;

  if (presentationDirection === "exiting") {
    // Outgoing scene recedes subtly while incoming angled wipe sweeps across
    const exitScale = interpolate(presentationProgress, [0, 1], [1.0, 0.96]);
    const exitOpacity = interpolate(presentationProgress, [0, 0.85, 1], [1, 0.8, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });

    return (
      <AbsoluteFill
        showInTimeline={false}
        style={{
          width: "100%",
          height: "100%",
          transform: `scale(${exitScale.toFixed(4)}) translate3d(0px, 0px, 0px)`,
          opacity: exitOpacity,
          willChange: "transform, opacity",
        }}
      >
        {children}
      </AbsoluteFill>
    );
  }

  const p = presentationProgress;
  const xTop = interpolate(p, [0, 1], [0, 100 + slantPercent]);
  const xBottom = interpolate(p, [0, 1], [-slantPercent, 100]);
  const showEdge = p > 0.01 && p < 0.99;

  return (
    <AbsoluteFill
      showInTimeline={false}
      style={{
        width: "100%",
        height: "100%",
        clipPath: `polygon(0% 0%, ${xTop.toFixed(2)}% 0%, ${xBottom.toFixed(2)}% 100%, 0% 100%)`,
      }}
    >
      {children}

      {/* Luminous high-contrast leading edge line synced to wipe front */}
      {showEdge && (
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            zIndex: 99,
          }}
        >
          <line
            x1={xTop}
            y1={0}
            x2={xBottom}
            y2={100}
            stroke={edgeColor}
            strokeWidth={8}
            strokeOpacity={0.35}
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1={xTop}
            y1={0}
            x2={xBottom}
            y2={100}
            stroke="#FFFFFF"
            strokeWidth={2.5}
            strokeOpacity={0.95}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
    </AbsoluteFill>
  );
};

export const kineticMaskWipe = (
  props?: KineticMaskWipeProps
): TransitionPresentation<KineticMaskWipeProps> => {
  return {
    component: KineticMaskWipePresentation,
    props: props ?? {},
  };
};
