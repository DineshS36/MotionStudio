import React from "react";
import { Composition } from "remotion";
import { ComparisonComposition } from "./projects/gemini-vs-claude/Composition";
import studioShowcaseRaw from "./projects/studio-showcase/storyboard.json";
import creatorReelRaw from "./projects/creator-reel-demo/reel.json";
import {
  CreatorReelComposition,
  CreatorReelSchema,
  StoryboardComposition,
  StoryboardSchema,
  calculateCreatorReelMetadata,
  calculateStoryboardMetadata,
  computeStoryboardTimeline,
} from "./studio";
import {
  DEMO_MANIFEST_16X9,
  DEMO_MANIFEST_9X16,
  MotionStudioV2,
  SceneManifestSchema,
  calculateMotionStudioV2Metadata,
} from "./v2";
import {
  CLAUDE_REEL_MANIFEST_16X9,
  CLAUDE_REEL_MANIFEST_9X16,
} from "./projects/claude-5-things-reel/manifests";

export { motionCompositionSchema, DEFAULT_MOTION_CONFIG } from "./studio";
export type { MotionCompositionProps } from "./studio";

const studioShowcaseDefaultProps = StoryboardSchema.parse(studioShowcaseRaw);
const studioShowcaseTimeline = computeStoryboardTimeline(
  studioShowcaseDefaultProps
);

const creatorReelDefaultProps = CreatorReelSchema.parse(creatorReelRaw);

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
      <Composition
        id="CreatorReelDemo"
        component={CreatorReelComposition}
        durationInFrames={creatorReelDefaultProps.durationInFrames}
        fps={creatorReelDefaultProps.fps}
        width={creatorReelDefaultProps.width}
        height={creatorReelDefaultProps.height}
        schema={CreatorReelSchema}
        defaultProps={creatorReelDefaultProps}
        calculateMetadata={calculateCreatorReelMetadata}
      />
      <Composition
        id="MotionStudioV2-9x16"
        component={MotionStudioV2}
        durationInFrames={DEMO_MANIFEST_9X16.meta.durationFrames}
        fps={DEMO_MANIFEST_9X16.meta.fps}
        width={1080}
        height={1920}
        schema={SceneManifestSchema}
        defaultProps={DEMO_MANIFEST_9X16}
        calculateMetadata={calculateMotionStudioV2Metadata}
      />
      <Composition
        id="MotionStudioV2-16x9"
        component={MotionStudioV2}
        durationInFrames={DEMO_MANIFEST_16X9.meta.durationFrames}
        fps={DEMO_MANIFEST_16X9.meta.fps}
        width={1920}
        height={1080}
        schema={SceneManifestSchema}
        defaultProps={DEMO_MANIFEST_16X9}
        calculateMetadata={calculateMotionStudioV2Metadata}
      />
      <Composition
        id="Claude5ThingsReel-9x16"
        component={MotionStudioV2}
        durationInFrames={CLAUDE_REEL_MANIFEST_9X16.meta.durationFrames}
        fps={CLAUDE_REEL_MANIFEST_9X16.meta.fps}
        width={1080}
        height={1920}
        schema={SceneManifestSchema}
        defaultProps={CLAUDE_REEL_MANIFEST_9X16}
        calculateMetadata={calculateMotionStudioV2Metadata}
      />
      <Composition
        id="Claude5ThingsReel-16x9"
        component={MotionStudioV2}
        durationInFrames={CLAUDE_REEL_MANIFEST_16X9.meta.durationFrames}
        fps={CLAUDE_REEL_MANIFEST_16X9.meta.fps}
        width={1920}
        height={1080}
        schema={SceneManifestSchema}
        defaultProps={CLAUDE_REEL_MANIFEST_16X9}
        calculateMetadata={calculateMotionStudioV2Metadata}
      />
    </>
  );
};
