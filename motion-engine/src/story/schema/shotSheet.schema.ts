import { z } from "zod";

export const SHOT_SHEET_SCHEMA_VERSION = "2.0.0" as const;

export const StoryFormatSchema = z.enum(["shorts-9x16", "longform-16x9"]);
export const StoryAspectRatioSchema = z.enum(["9:16", "16:9"]);
export const StoryModeSchema = z.enum(["series", "standalone"]);
export const StoryLightingMoodSchema = z.enum([
  "normal",
  "amber-alert",
  "red-emergency",
  "cold-fluorescent",
  "blackout",
]);
export const StoryWeatherKindSchema = z.enum([
  "none",
  "rain",
  "dust",
  "fog",
  "ash",
]);
export const StoryCameraMotionSchema = z.enum([
  "static",
  "slow-push",
  "dolly-in",
  "dolly-out",
  "pan-left",
  "pan-right",
  "shake",
  "handheld",
]);
export const StoryTransitionInSchema = z.enum([
  "hard-cut",
  "blackout-dip",
  "whip-left",
  "flash-white",
  "fade-in",
]);

export const StoryPaletteSchema = z.object({
  bg: z.string().min(1),
  bgDeep: z.string().min(1).default("#06080A"),
  mid: z.string().min(1),
  fg: z.string().min(1).default("#1F2933"),
  primary: z.string().min(1),
  secondary: z.string().min(1),
  danger: z.string().min(1).default("#EF4444"),
  alert: z.string().min(1).default("#F59E0B"),
  text: z.string().min(1).default("#E5E7EB"),
  textMuted: z.string().min(1).default("#94A3B8"),
});

export const StoryMetaSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().min(1),
  storyMode: StoryModeSchema.default("standalone"),
  seriesId: z.string().min(1).optional(),
  format: StoryFormatSchema,
  aspectRatio: StoryAspectRatioSchema,
  fps: z.union([z.literal(30), z.literal(60)]).default(30),
  durationFrames: z.number().int().min(30),
});

export const StoryAudioInputsSchema = z.object({
  telemetryPath: z.string().min(1).optional(),
  voicePath: z.string().min(1).optional(),
  ambientBedPath: z.string().min(1).optional(),
  ambientBedVolume: z.number().min(0).max(1).default(0.07),
  musicPath: z.string().min(1).optional(),
  musicVolume: z.number().min(0).max(1).default(0.08),
});

export const StoryCaptionOverrideSchema = z.object({
  showCaptions: z.boolean().optional(),
});

export const StoryCaptionsConfigSchema = z.object({
  enabled: z.boolean().default(true),
  style: z
    .enum(["studio-clean", "kinetic-pop", "terminal-mono", "editorial-bold"])
    .default("studio-clean"),
  maxWordsPerBeat: z.number().int().min(1).max(8).default(4),
});

export const StoryTriggerSchema = z.union([
  z.number().int().min(0),
  z.string().min(1),
  z.object({
    frameOffset: z.number().int().min(0).optional(),
    wordId: z.union([z.string().min(1), z.number().int().min(0)]).optional(),
    token: z.string().min(1).optional(),
    occurrence: z.number().int().min(1).optional(),
    offsetMs: z.number().finite().optional(),
  }),
]);

export const StoryLightConeSchema = z.object({
  x: z.number().min(-0.5).max(1.5),
  y: z.number().min(-0.5).max(1.5),
  width: z.number().positive().max(2),
  height: z.number().positive().max(2),
  color: z.string().min(1).optional(),
  opacity: z.number().min(0).max(1).default(0.28),
  flicker: z.boolean().default(false),
});

export const StoryLightingSchema = z.object({
  mood: StoryLightingMoodSchema.default("normal"),
  cones: z.array(StoryLightConeSchema).default([]),
  cctv: z.boolean().default(false),
  scanlineOpacity: z.number().min(0).max(0.6).default(0.12),
  vignette: z.number().min(0).max(1).default(0.68),
  grainOpacity: z.number().min(0).max(0.25).default(0.065),
  flickerIntensity: z.number().min(0).max(1).default(0),
  blackoutAt: StoryTriggerSchema.optional(),
  blackoutDurationFrames: z.number().int().min(1).max(120).default(10),
});

export const StoryWeatherSchema = z.object({
  kind: StoryWeatherKindSchema.default("none"),
  intensity: z.number().min(0).max(1).default(0.45),
  color: z.string().min(1).optional(),
});

export const StoryCameraSchema = z.object({
  motion: StoryCameraMotionSchema.default("slow-push"),
  intensity: z.number().min(0).max(2).default(1),
  zoomFrom: z.number().min(0.8).max(2).optional(),
  zoomTo: z.number().min(0.8).max(2).optional(),
  panXFrom: z.number().finite().optional(),
  panXTo: z.number().finite().optional(),
  panYFrom: z.number().finite().optional(),
  panYTo: z.number().finite().optional(),
  shakeIntensity: z.number().min(0).max(1).default(0),
});

export const StoryActorInstanceSchema = z.object({
  id: z.string().min(1),
  componentId: z.string().min(1),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  scale: z.number().positive().max(4).default(1),
  flipX: z.boolean().default(false),
  pose: z.string().min(1).default("idle"),
  gaze: z.enum(["left", "right", "center", "down", "up"]).default("center"),
  opacity: z.number().min(0).max(1).default(1),
  props: z.record(z.string(), z.unknown()).optional(),
});

export const StoryPropInstanceSchema = z.object({
  id: z.string().min(1),
  componentId: z.string().min(1),
  layer: z.enum(["bg", "mid", "fg"]).default("mid"),
  x: z.number().min(-0.2).max(1.2),
  y: z.number().min(-0.2).max(1.2),
  width: z.number().positive().max(1.5).optional(),
  height: z.number().positive().max(1.5).optional(),
  opacity: z.number().min(0).max(1).default(1),
  props: z.record(z.string(), z.unknown()).optional(),
});

export const StoryCalloutSchema = z.object({
  eyebrow: z.string().min(1).optional(),
  title: z.string().min(1),
  body: z.string().min(1).optional(),
  tone: z.enum(["neutral", "info", "warning", "danger"]).default("neutral"),
  align: z.enum(["left", "center", "right"]).default("left"),
  position: z.enum(["top", "center", "bottom"]).default("top"),
});

export const StorySfxCueSchema = z.object({
  frameOffset: z.number().int().min(0),
  assetId: z.string().min(1),
  volume: z.number().min(0).max(1.5).default(0.85),
});

export const StoryEventActionSchema = z.enum([
  "sfx",
  "hud-patch",
  "camera-shake",
  "blackout",
  "light-flicker",
  "flash",
  "callout",
  "actor-pose",
]);

export const StoryEventSchema = z.object({
  id: z.string().min(1),
  trigger: StoryTriggerSchema,
  action: StoryEventActionSchema,
  payload: z.record(z.string(), z.unknown()).default({}),
});

export const StoryBeatSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1).optional(),
    startFrame: z.number().int().min(0),
    endFrame: z.number().int().min(1),
    sceneComponentId: z.string().min(1),
    sceneProps: z.record(z.string(), z.unknown()).optional(),
    actors: z.array(StoryActorInstanceSchema).default([]),
    props: z.array(StoryPropInstanceSchema).default([]),
    weather: StoryWeatherSchema.optional(),
    lighting: StoryLightingSchema.optional(),
    camera: StoryCameraSchema.optional(),
    transitionIn: StoryTransitionInSchema.default("hard-cut"),
    blackoutFrames: z.number().int().min(2).max(120).optional(),
    captionOverride: StoryCaptionOverrideSchema.optional(),
    hudPatch: z.record(z.string(), z.unknown()).optional(),
    callout: StoryCalloutSchema.optional(),
    sfxCues: z.array(StorySfxCueSchema).default([]),
    events: z.array(StoryEventSchema).default([]),
  })
  .refine((beat) => beat.endFrame > beat.startFrame, {
    message: "Beat endFrame must be greater than startFrame",
  });

export const SeriesManifestSchema = z.object({
  schemaVersion: z.literal("1.0.0"),
  seriesId: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1),
  palette: StoryPaletteSchema,
  hudSkin: z.string().min(1),
  defaultAmbientBed: z.string().min(1).optional(),
  lockedComponents: z.object({
    scenes: z.array(z.string().min(1)),
    actors: z.array(z.string().min(1)),
    props: z.array(z.string().min(1)),
  }),
  worlds: z.array(
    z.object({
      id: z.string().min(1),
      label: z.string().min(1),
      sceneComponentId: z.string().min(1),
    })
  ),
  cast: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      actorComponentId: z.string().min(1),
    })
  ),
});

export const ShotSheetSchema = z
  .object({
    schemaVersion: z.literal(SHOT_SHEET_SCHEMA_VERSION),
    meta: StoryMetaSchema,
    inputs: StoryAudioInputsSchema.default({
      ambientBedVolume: 0.07,
      musicVolume: 0.08,
    }),
    palette: StoryPaletteSchema,
    captions: StoryCaptionsConfigSchema.default({
      enabled: true,
      style: "studio-clean",
      maxWordsPerBeat: 4,
    }),
    hudSkin: z.string().min(1).optional(),
    hudInit: z.record(z.string(), z.unknown()).default({}),
    localAssets: z.array(z.string().min(1)).default([]),
    beats: z.array(StoryBeatSchema).min(1),
  })
  .refine(
    (sheet) =>
      sheet.beats.every((beat) => beat.endFrame <= sheet.meta.durationFrames),
    {
      message: "All beats must have endFrame <= meta.durationFrames",
    }
  );

export type StoryFormat = z.infer<typeof StoryFormatSchema>;
export type StoryAspectRatio = z.infer<typeof StoryAspectRatioSchema>;
export type StoryMode = z.infer<typeof StoryModeSchema>;
export type StoryLightingMood = z.infer<typeof StoryLightingMoodSchema>;
export type StoryWeatherKind = z.infer<typeof StoryWeatherKindSchema>;
export type StoryCameraMotion = z.infer<typeof StoryCameraMotionSchema>;
export type StoryTransitionIn = z.infer<typeof StoryTransitionInSchema>;
export type StoryPalette = z.infer<typeof StoryPaletteSchema>;
export type StoryTrigger = z.infer<typeof StoryTriggerSchema>;
export type StoryLighting = z.infer<typeof StoryLightingSchema>;
export type StoryLightCone = z.infer<typeof StoryLightConeSchema>;
export type StoryWeather = z.infer<typeof StoryWeatherSchema>;
export type StoryCamera = z.infer<typeof StoryCameraSchema>;
export type StoryActorInstance = z.infer<typeof StoryActorInstanceSchema>;
export type StoryPropInstance = z.infer<typeof StoryPropInstanceSchema>;
export type StoryCallout = z.infer<typeof StoryCalloutSchema>;
export type StoryCaptionOverride = z.infer<typeof StoryCaptionOverrideSchema>;
export type StoryEvent = z.infer<typeof StoryEventSchema>;
export type StoryBeat = z.infer<typeof StoryBeatSchema>;
export type SeriesManifest = z.infer<typeof SeriesManifestSchema>;
export type ShotSheet = z.infer<typeof ShotSheetSchema>;

export function getStoryDimensions(aspectRatio: StoryAspectRatio): {
  width: number;
  height: number;
} {
  return aspectRatio === "9:16"
    ? { width: 1080, height: 1920 }
    : { width: 1920, height: 1080 };
}
