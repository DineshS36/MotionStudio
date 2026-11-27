import { StudioAudioCue } from "../types";
import { Storyboard, StoryboardScene } from "./schema";

export interface CompiledSceneTiming {
  id: string;
  startFrame: number;
  durationInFrames: number;
  transitionOut: StoryboardScene["transitionOut"];
}

export interface CompiledStoryboardTimeline {
  totalFrames: number;
  sceneTimings: CompiledSceneTiming[];
  audioCues: StudioAudioCue[];
}

/**
 * Pure deterministic compiler from Storyboard IR to exact TransitionSeries
 * frame offsets, total composition length, and synchronized audio cues.
 */
export function computeStoryboardTimeline(
  storyboard: Storyboard
): CompiledStoryboardTimeline {
  const sceneTimings: CompiledSceneTiming[] = [];
  const audioCues: StudioAudioCue[] = [];

  let cursor = 0;
  for (let i = 0; i < storyboard.scenes.length; i++) {
    const scene = storyboard.scenes[i];
    const hasTransition =
      i < storyboard.scenes.length - 1 &&
      scene.transitionOut.type !== "none" &&
      scene.transitionOut.durationInFrames > 0;
    const overlap = hasTransition ? scene.transitionOut.durationInFrames : 0;

    sceneTimings.push({
      id: scene.id,
      startFrame: cursor,
      durationInFrames: scene.durationInFrames,
      transitionOut: scene.transitionOut,
    });

    // Scene beat SFX
    if (scene.type === "hero-hook" || scene.type === "verdict-card") {
      audioCues.push({
        id: `ir-${scene.id}-impact`,
        frame: cursor + scene.impactBeatFrame,
        type: "impact-sub",
        volume: 0.65,
        durationInFrames: 16,
      });
    } else if (scene.type === "rank-overtake") {
      audioCues.push({
        id: `ir-${scene.id}-swap`,
        frame: cursor + scene.swapFrame,
        type: "impact-sub",
        volume: 0.68,
        durationInFrames: 16,
      });
    } else if (scene.type === "bar-race") {
      // Throttled counter ticks (>= 3 frames apart) + winner lock-in sub hit
      const tickCount = 5;
      const spacing = 4;
      for (let t = 0; t < tickCount; t++) {
        audioCues.push({
          id: `ir-${scene.id}-tick-${t}`,
          frame: cursor + 22 + t * spacing,
          type: "counter-tick",
          volume: 0.2 * (1 - t / (tickCount * 1.5)),
          playbackRate: 0.96 + (t % 3) * 0.04,
          durationInFrames: 4,
        });
      }
      audioCues.push({
        id: `ir-${scene.id}-win`,
        frame: cursor + 65,
        type: "impact-sub",
        volume: 0.62,
        durationInFrames: 16,
      });
    }

    // Transition SFX aligned to TransitionSeries overlap frame
    if (hasTransition) {
      const transitionStart = cursor + scene.durationInFrames - overlap;
      if (scene.transitionOut.type === "kineticMaskWipe") {
        audioCues.push({
          id: `ir-tr-${scene.id}`,
          frame: transitionStart,
          type: "wipe-shimmer",
          volume: 0.45,
          durationInFrames: overlap,
        });
      } else {
        audioCues.push({
          id: `ir-tr-${scene.id}`,
          frame: transitionStart,
          type: "whip-whoosh",
          volume: 0.5,
          playbackRate: scene.transitionOut.type === "depthZoom" ? 0.88 : 1,
          durationInFrames: overlap,
        });
      }
    }

    cursor += scene.durationInFrames - overlap;
  }

  return {
    totalFrames: Math.max(1, cursor),
    sceneTimings,
    audioCues,
  };
}
