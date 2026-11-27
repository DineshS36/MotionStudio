import React from "react";
import { Composition } from "remotion";
import { ComparisonComposition } from "./projects/gemini-vs-claude/Composition";
import studioShowcaseRaw from "./projects/studio-showcase/storyboard.json";
import {
  StoryboardComposition,
  StoryboardSchema,
  calculateStoryboardMetadata,
  computeStoryboardTimeline,
} from "./studio";

export { motionCompositionSchema, DEFAULT_MOTION_CONFIG } from "./studio";
export type { MotionCompositionProps } from "./studio";

const studioShowcaseDefaultProps = StoryboardSchema.parse(studioShowcaseRaw);
const studioShowcaseTimeline = computeStoryboardTimeline(
  studioShowcaseDefaultProps
);

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <ComparisonComposition />
      <Composition
        id="StudioShowcaseIR"
        component={StoryboardComposition}
        durationInFrames={studioShowcaseTimeline.totalFrames}
        fps={studioShowcaseDefaultProps.fps}
        width={studioShowcaseDefaultProps.width}
        height={studioShowcaseDefaultProps.height}
        schema={StoryboardSchema}
        defaultProps={studioShowcaseDefaultProps}
        calculateMetadata={calculateStoryboardMetadata}
      />
    </>
  );
};
