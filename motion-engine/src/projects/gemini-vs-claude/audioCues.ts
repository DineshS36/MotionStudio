import { StudioAudioCue } from "../../studio";
import { SCENE_DURATIONS, SCENE_TRANSITION_DURATIONS } from "./constants";

const s1Start = 0;
const s2Start =
  s1Start + SCENE_DURATIONS.scene1 - SCENE_TRANSITION_DURATIONS.t1to2;
const s3Start =
  s2Start + SCENE_DURATIONS.scene2 - SCENE_TRANSITION_DURATIONS.t2to3;
const s4Start =
  s3Start + SCENE_DURATIONS.scene3 - SCENE_TRANSITION_DURATIONS.t3to4;
const s5Start =
  s4Start + SCENE_DURATIONS.scene4 - SCENE_TRANSITION_DURATIONS.t4to5;
const s6Start =
  s5Start + SCENE_DURATIONS.scene5 - SCENE_TRANSITION_DURATIONS.t5to6;
const s7Start =
  s6Start + SCENE_DURATIONS.scene6 - SCENE_TRANSITION_DURATIONS.t6to7;
const s8Start =
  s7Start + SCENE_DURATIONS.scene7 - SCENE_TRANSITION_DURATIONS.t7to8;

function makeTickBurst(
  prefix: string,
  startFrame: number,
  count: number,
  spacing = 5,
  volume = 0.55
): StudioAudioCue[] {
  const safeSpacing = Math.max(3, spacing);
  return Array.from({ length: count }).map((_, i) => ({
    id: `${prefix}-tick-${i}`,
    frame: startFrame + i * safeSpacing,
    type: "counter-tick",
    volume: volume * (1 - i / (count * 1.6)),
    playbackRate: 0.96 + (i % 3) * 0.04,
    durationInFrames: 8,
  }));
}

/**
 * Broadcast-calibrated beat map bound to SCENE_TRANSITION_DURATIONS and ImpactFX frames.
 */
export const GEMINI_VS_CLAUDE_AUDIO_CUES: StudioAudioCue[] = [
  // Opening hook riser & collision impact
  { id: "fx-s1-riser", frame: 4, type: "riser-swoosh", volume: 0.72, durationInFrames: 24 },
  { id: "fx-s1-collision", frame: s1Start + 20, type: "impact-sub", volume: 0.92, durationInFrames: 24 },

  // Transition SFX aligned to TransitionSeries overlap frames
  { id: "tr-1-2", frame: s2Start, type: "whip-whoosh", volume: 0.85, durationInFrames: 24 },
  { id: "tr-2-3", frame: s3Start, type: "wipe-shimmer", volume: 0.82, durationInFrames: 24 },
  { id: "tr-3-4", frame: s4Start, type: "whip-whoosh", volume: 0.85, durationInFrames: 24 },
  { id: "tr-4-5", frame: s5Start, type: "whip-whoosh", volume: 0.82, playbackRate: 0.88, durationInFrames: 24 },
  { id: "tr-5-6", frame: s6Start, type: "wipe-shimmer", volume: 0.82, durationInFrames: 24 },
  { id: "tr-6-7", frame: s7Start, type: "whip-whoosh", volume: 0.88, playbackRate: 0.82, durationInFrames: 24 },
  { id: "tr-7-8", frame: s8Start, type: "whip-whoosh", volume: 0.85, durationInFrames: 24 },

  // ImpactFX sub-bass hits locked to exact scene beat frames
  { id: "fx-s2-cards", frame: s2Start + 26, type: "impact-sub", volume: 0.78, durationInFrames: 24 },
  { id: "fx-s3-win", frame: s3Start + 75, type: "impact-sub", volume: 0.9, durationInFrames: 24 },
  { id: "fx-s4-touch", frame: s4Start + 95, type: "impact-sub", volume: 0.86, durationInFrames: 24 },
  { id: "fx-s5-3x", frame: s5Start + 75, type: "impact-sub", volume: 0.9, durationInFrames: 24 },
  { id: "fx-s6-shield", frame: s6Start + 60, type: "impact-sub", volume: 0.92, durationInFrames: 24 },
  { id: "fx-s7-flip", frame: s7Start + 50, type: "impact-sub", volume: 0.9, durationInFrames: 24 },
  { id: "fx-s8-endcard", frame: s8Start + 120, type: "impact-sub", volume: 0.95, durationInFrames: 24 },

  // Mechanical counter ticks during odometer spins
  ...makeTickBurst("s3-gemini", s3Start + 25, 6, 5, 0.52),
  ...makeTickBurst("s4-gdpx", s4Start + 25, 7, 6, 0.48),
  ...makeTickBurst("s5-cost", s5Start + 25, 6, 5, 0.52),
  ...makeTickBurst("s6-cyber", s6Start + 25, 6, 6, 0.48),
];
