export {
  SHOT_SHEET_SCHEMA_VERSION,
  SeriesManifestSchema,
  ShotSheetSchema,
  StoryBeatSchema,
  StoryFormatSchema,
  StoryPaletteSchema,
  getStoryDimensions,
} from "./schema/shotSheet.schema";
export type {
  SeriesManifest,
  ShotSheet,
  StoryActorInstance,
  StoryAspectRatio,
  StoryBeat,
  StoryCallout,
  StoryCamera,
  StoryEvent,
  StoryFormat,
  StoryLighting,
  StoryLightingMood,
  StoryMode,
  StoryPalette,
  StoryPropInstance,
  StoryTrigger,
  StoryWeather,
} from "./schema/shotSheet.schema";

export {
  MotionStoryEngine,
  STORY_SFX_MASTER_GAIN,
  calculateMotionStoryMetadata,
} from "./core/MotionStoryEngine";
export type { MotionStoryEngineProps } from "./core/MotionStoryEngine";

export {
  mergeHudState,
  parseWordTriggerString,
  resolveActorPoseOverridesAtFrame,
  resolveBeatTimeline,
  resolveHudStateAtFrame,
  resolveStoryTriggerFrame,
} from "./core/beatResolver";

export {
  KNOWN_STORY_ACTOR_IDS,
  KNOWN_STORY_HUD_SKINS,
  KNOWN_STORY_PROP_IDS,
  KNOWN_STORY_SCENE_IDS,
  isKnownStoryAssetId,
  registerStoryActor,
  registerStoryHudSkin,
  registerStoryProp,
  registerStoryScene,
} from "./assets/global/registry";

export { validateShotSheet } from "./validator/storyValidator";
export type {
  StoryValidationIssue,
  StoryValidationReport,
} from "./validator/storyValidator";

export {
  BUNKER_MOCK_TELEMETRY,
  BUNKER_SLICE_16X9,
  BUNKER_SLICE_9X16,
} from "./episodes/bunker-slice-01";
