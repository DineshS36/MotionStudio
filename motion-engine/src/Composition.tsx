import React from "react";
import { Composition } from "remotion";
import { TransitionSeries } from "@remotion/transitions";
import { loadFont as loadSpaceGrotesk } from "@remotion/google-fonts/SpaceGrotesk";
import { loadFont as loadInter } from "@remotion/google-fonts/Inter";
import { loadFont as loadJetBrainsMono } from "@remotion/google-fonts/JetBrainsMono";

import {
  COLOR_BG,
  SCENE_DURATIONS,
  SCENE_TRANSITION_DURATIONS,
  TOTAL_FRAMES,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
} from "./constants";
import {
  DEFAULT_MOTION_CONFIG,
  MotionCompositionProps,
  MotionConfigProvider,
  motionCompositionSchema,
} from "./context/MotionConfigContext";
import { SceneProvider } from "./context/SceneContext";
import { BackgroundGrid } from "./components/BackgroundGrid";
import {
  depthZoomTransition,
  expoOutTiming,
  kineticMaskWipe,
  snappySpringTiming,
  whipPanTransition,
} from "./transitions";
import { Scene1Hook } from "./scenes/Scene1Hook";
import { Scene2Meet } from "./scenes/Scene2Meet";
import { Scene3Intelligence } from "./scenes/Scene3Intelligence";
import { Scene4RealWorld } from "./scenes/Scene4RealWorld";
import { Scene5Cost } from "./scenes/Scene5Cost";
import { Scene6Cyber } from "./scenes/Scene6Cyber";
import { Scene7Catch } from "./scenes/Scene7Catch";
import { Scene8Verdict } from "./scenes/Scene8Verdict";

// Initialize official Google Fonts via @remotion/google-fonts (single deterministic load path)
loadSpaceGrotesk("normal", {
  weights: ["500", "700"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
loadInter("normal", {
  weights: ["400", "500", "600", "700"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});
loadJetBrainsMono("normal", {
  weights: ["500", "700", "800"],
  subsets: ["latin"],
  ignoreTooManyRequestsWarning: true,
});

export const MainComparisonVideo: React.FC<MotionCompositionProps> = ({
  cameraIntensity = DEFAULT_MOTION_CONFIG.cameraIntensity,
  enableMotionBlur = DEFAULT_MOTION_CONFIG.enableMotionBlur,
  accentTheme = DEFAULT_MOTION_CONFIG.accentTheme,
}) => {
  return (
    <MotionConfigProvider
      cameraIntensity={cameraIntensity}
      enableMotionBlur={enableMotionBlur}
      accentTheme={accentTheme}
    >
      <div
        style={{
          width: VIDEO_WIDTH,
          height: VIDEO_HEIGHT,
          backgroundColor: COLOR_BG,
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Persistent Depth-Reactive Background Plane */}
        <BackgroundGrid />

        {/* Choreographed Non-Linear TransitionSeries */}
        <TransitionSeries>
          {/* Scene 1: Hook */}
          <TransitionSeries.Sequence
            durationInFrames={SCENE_DURATIONS.scene1}
            name="Scene 1: Hook"
          >
            <SceneProvider
              sceneId="scene1"
              sceneIndex={0}
              sceneDuration={SCENE_DURATIONS.scene1}
            >
              <Scene1Hook />
            </SceneProvider>
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={whipPanTransition({ direction: "from-right" })}
            timing={expoOutTiming({
              durationInFrames: SCENE_TRANSITION_DURATIONS.t1to2,
            })}
          />

          {/* Scene 2: Meet The Models */}
          <TransitionSeries.Sequence
            durationInFrames={SCENE_DURATIONS.scene2}
            name="Scene 2: Meet The Models"
          >
            <SceneProvider
              sceneId="scene2"
              sceneIndex={1}
              sceneDuration={SCENE_DURATIONS.scene2}
            >
              <Scene2Meet />
            </SceneProvider>
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={kineticMaskWipe({ slantPercent: 14 })}
            timing={expoOutTiming({
              durationInFrames: SCENE_TRANSITION_DURATIONS.t2to3,
            })}
          />

          {/* Scene 3: Raw Intelligence */}
          <TransitionSeries.Sequence
            durationInFrames={SCENE_DURATIONS.scene3}
            name="Scene 3: Intelligence"
          >
            <SceneProvider
              sceneId="scene3"
              sceneIndex={2}
              sceneDuration={SCENE_DURATIONS.scene3}
            >
              <Scene3Intelligence />
            </SceneProvider>
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={whipPanTransition({ direction: "from-right" })}
            timing={snappySpringTiming({
              durationInFrames: SCENE_TRANSITION_DURATIONS.t3to4,
            })}
          />

          {/* Scene 4: Real-World Tasks */}
          <TransitionSeries.Sequence
            durationInFrames={SCENE_DURATIONS.scene4}
            name="Scene 4: Real-World Tasks"
          >
            <SceneProvider
              sceneId="scene4"
              sceneIndex={3}
              sceneDuration={SCENE_DURATIONS.scene4}
            >
              <Scene4RealWorld />
            </SceneProvider>
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={depthZoomTransition({ exitScale: 1.18, enterScale: 0.88 })}
            timing={expoOutTiming({
              durationInFrames: SCENE_TRANSITION_DURATIONS.t4to5,
            })}
          />

          {/* Scene 5: Cost */}
          <TransitionSeries.Sequence
            durationInFrames={SCENE_DURATIONS.scene5}
            name="Scene 5: Cost"
          >
            <SceneProvider
              sceneId="scene5"
              sceneIndex={4}
              sceneDuration={SCENE_DURATIONS.scene5}
            >
              <Scene5Cost />
            </SceneProvider>
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={kineticMaskWipe({ slantPercent: 16 })}
            timing={expoOutTiming({
              durationInFrames: SCENE_TRANSITION_DURATIONS.t5to6,
            })}
          />

          {/* Scene 6: Cybersecurity */}
          <TransitionSeries.Sequence
            durationInFrames={SCENE_DURATIONS.scene6}
            name="Scene 6: Cybersecurity"
          >
            <SceneProvider
              sceneId="scene6"
              sceneIndex={5}
              sceneDuration={SCENE_DURATIONS.scene6}
            >
              <Scene6Cyber />
            </SceneProvider>
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={depthZoomTransition({ exitScale: 1.2, enterScale: 0.86 })}
            timing={snappySpringTiming({
              durationInFrames: SCENE_TRANSITION_DURATIONS.t6to7,
            })}
          />

          {/* Scene 7: The Catch */}
          <TransitionSeries.Sequence
            durationInFrames={SCENE_DURATIONS.scene7}
            name="Scene 7: The Catch"
          >
            <SceneProvider
              sceneId="scene7"
              sceneIndex={6}
              sceneDuration={SCENE_DURATIONS.scene7}
            >
              <Scene7Catch />
            </SceneProvider>
          </TransitionSeries.Sequence>

          <TransitionSeries.Transition
            presentation={whipPanTransition({ direction: "from-bottom" })}
            timing={expoOutTiming({
              durationInFrames: SCENE_TRANSITION_DURATIONS.t7to8,
            })}
          />

          {/* Scene 8: Verdict */}
          <TransitionSeries.Sequence
            durationInFrames={SCENE_DURATIONS.scene8}
            name="Scene 8: Verdict"
          >
            <SceneProvider
              sceneId="scene8"
              sceneIndex={7}
              sceneDuration={SCENE_DURATIONS.scene8}
            >
              <Scene8Verdict />
            </SceneProvider>
          </TransitionSeries.Sequence>
        </TransitionSeries>
      </div>
    </MotionConfigProvider>
  );
};

export const ComparisonComposition: React.FC = () => {
  return (
    <Composition
      id="GeminiCarbonVsClaudeOpus"
      component={MainComparisonVideo}
      durationInFrames={TOTAL_FRAMES}
      fps={VIDEO_FPS}
      width={VIDEO_WIDTH}
      height={VIDEO_HEIGHT}
      schema={motionCompositionSchema}
      defaultProps={DEFAULT_MOTION_CONFIG}
    />
  );
};
