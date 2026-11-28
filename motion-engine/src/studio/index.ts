// LAYER 2: Reusable Studio Core Public API Barrel

export * from "./tokens";
export * from "./types";

// Contexts
export { SceneProvider, useSceneContext } from "./context/SceneContext";
export type { SceneContextValue } from "./context/SceneContext";
export {
  DEFAULT_MOTION_CONFIG,
  MotionConfigProvider,
  motionCompositionSchema,
  useMotionConfig,
} from "./context/MotionConfigContext";
export type { MotionCompositionProps } from "./context/MotionConfigContext";

// Camera Rig
export { VirtualCamera, useCameraContext } from "./camera/VirtualCamera";
export type {
  CameraContextValue,
  CameraPreset,
} from "./camera/VirtualCamera";
export { ParallaxLayer } from "./camera/ParallaxLayer";

// Motion Primitives
export { KineticText } from "./motion/KineticText";
export { ImpactFX, useImpactShake } from "./motion/ImpactFX";
export { Counter } from "./motion/Counter";
export { Bar } from "./motion/Bar";

// Surfaces & HUD
export { BackgroundGrid } from "./surfaces/BackgroundGrid";
export { ModelCard } from "./surfaces/ModelCard";
export { CaptionOverlay } from "./surfaces/CaptionOverlay";
export { SourceBadge } from "./surfaces/SourceBadge";

// Non-Linear Transitions
export * from "./transitions";

// Audio Trigger Engine
export { StudioAudioTrack } from "./audio/StudioAudioTrack";

// Declarative Storyboard IR Engine (Wave 2)
export * from "./storyboard";

// 9:16 Creator A-Roll & Viral Motion Graphics Engine (Wave 3)
export * from "./creator";
