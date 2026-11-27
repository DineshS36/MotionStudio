import React from "react";
import { ComparisonComposition } from "./Composition";

export { motionCompositionSchema, DEFAULT_MOTION_CONFIG } from "./context/MotionConfigContext";
export type { MotionCompositionProps } from "./context/MotionConfigContext";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <ComparisonComposition />
    </>
  );
};
