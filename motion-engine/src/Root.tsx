import React from "react";
import { Composition } from "remotion";
import {
  BUNKER_SLICE_16X9,
  BUNKER_SLICE_9X16,
  MotionStoryEngine,
  ShotSheetSchema,
  calculateMotionStoryMetadata,
} from "./story";
import {
  DEMO_MANIFEST_16X9,
  DEMO_MANIFEST_9X16,
  MotionStudioV2,
  SceneManifestSchema,
  calculateMotionStudioV2Metadata,
} from "./v2";

export const RemotionRoot: React.FC = () => {
  return (
    <>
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
        id="MotionStory-9x16"
        component={MotionStoryEngine}
        durationInFrames={BUNKER_SLICE_9X16.meta.durationFrames}
        fps={BUNKER_SLICE_9X16.meta.fps}
        width={1080}
        height={1920}
        schema={ShotSheetSchema}
        defaultProps={BUNKER_SLICE_9X16}
        calculateMetadata={calculateMotionStoryMetadata}
      />
      <Composition
        id="MotionStory-16x9"
        component={MotionStoryEngine}
        durationInFrames={BUNKER_SLICE_16X9.meta.durationFrames}
        fps={BUNKER_SLICE_16X9.meta.fps}
        width={1920}
        height={1080}
        schema={ShotSheetSchema}
        defaultProps={BUNKER_SLICE_16X9}
        calculateMetadata={calculateMotionStoryMetadata}
      />
    </>
  );
};
