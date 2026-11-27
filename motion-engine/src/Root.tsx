import React from "react";
import { ComparisonComposition } from "./projects/gemini-vs-claude/Composition";

export { motionCompositionSchema, DEFAULT_MOTION_CONFIG } from "./studio";
export type { MotionCompositionProps } from "./studio";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <ComparisonComposition />
    </>
  );
};
