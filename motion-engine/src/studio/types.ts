export interface StudioModelPricing {
  inputPer1M: number;
  outputPer1M: number;
  introInputPer1M?: number;
  introOutputPer1M?: number;
  pricingNote: string;
  source: string;
}

export interface StudioModelProfile {
  name: string;
  shortName: string;
  vendor: string;
  releaseDate: string;
  accessStatus: string;
  accessDetail: string;
  primaryColor: string;
  gradientColors: [string, string];
  logoPath: string;
  pricing: StudioModelPricing;
}

export interface StudioSceneCaption {
  sceneId: string;
  frameOffset: number;
  text: string;
  subtext?: string;
}

export type StudioAudioCueType =
  | "whip-whoosh"
  | "impact-sub"
  | "counter-tick"
  | "wipe-shimmer"
  | "ui-pop"
  | "riser-swoosh";

export interface StudioAudioCue {
  id: string;
  /** Global composition frame where cue starts */
  frame: number;
  type: StudioAudioCueType;
  /** Optional custom path under public/ (defaults to /sfx/<type>.wav) */
  sfxPath?: string;
  volume?: number;
  playbackRate?: number;
  durationInFrames?: number;
}

export interface StudioMusicBedConfig {
  /** Path relative to public/ (e.g., "/sfx/ambient-pulse-bed.wav") */
  src: string;
  volume: number;
  loop?: boolean;
  /** Duration of one loop cycle in frames (e.g., 480 frames for 16s @ 30fps) */
  loopDurationInFrames?: number;
  duckDuringSpeech?: boolean;
  duckRanges?: Array<{ startFrame: number; endFrame: number }>;
}
