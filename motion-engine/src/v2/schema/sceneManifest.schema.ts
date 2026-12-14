import { z } from "zod";
import { STUDIO_VIDEO_FPS } from "../../studio/tokens";

export const SCENE_MANIFEST_SCHEMA_VERSION = "2.0.0" as const;

export const V2ModeSchema = z.enum(["talking-head", "hybrid", "pure-motion"]);
export const V2AspectRatioSchema = z.enum(["9:16", "16:9"]);
export const V2PlatformTargetSchema = z.enum([
  "ig-reels",
  "yt-shorts",
  "yt-long",
]);
export const V2ZPlaneSchema = z.enum(["BG_PLANE", "MID_PLANE", "HUD_PLANE"]);
export const V2PlacementIntentSchema = z.enum([
  "auto-avoid-face",
  "top-stage",
  "bottom-stage",
  "left-split",
  "right-split",
  "center-stage",
  "floating-tl",
  "floating-tr",
  "full-bleed",
]);

export const NormalizedRectSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().min(0).max(1),
  height: z.number().min(0).max(1),
});

/**
 * Forward-compatible Phase 3 computer-vision telemetry contract (OpenVINO face tracking + alpha matte).
 */
export const VisionTelemetryFrameSchema = z.object({
  frame: z.number().int().min(0),
  faceBBox: NormalizedRectSchema.nullable(),
  alphaMaskPath: z.string().min(1).nullable().optional(),
});

export const VisionTelemetrySchema = z.object({
  schemaVersion: z.literal("1.0.0"),
  fps: z.number().positive(),
  alphaMaskVideoPath: z.string().min(1).nullable().optional(),
  foregroundAlphaVideoPath: z.string().nullable().optional(),
  frames: z.array(VisionTelemetryFrameSchema),
});

export const SceneManifestMetaSchema = z.object({
  projectId: z.string().min(1),
  title: z.string().min(1),
  mode: V2ModeSchema,
  aspectRatio: V2AspectRatioSchema,
  platformTarget: V2PlatformTargetSchema,
  fps: z.union([z.literal(30), z.literal(60)]).default(STUDIO_VIDEO_FPS as 30),
  durationFrames: z.number().int().min(30),
});

export const SceneManifestInputsSchema = z.object({
  telemetryPath: z.string().min(1).optional(),
  masterVideoPath: z.string().min(1).optional(),
  sourceVideoPath: z.string().min(1).optional(),
  masterAudioPath: z.string().min(1).optional(),
  ambientBedPath: z.string().min(1).optional(),
  ambientBedVolume: z.number().min(0).max(1).default(0.07),
  visionTelemetryPath: z.string().min(1).nullable().optional(),
  alphaMaskVideoPath: z.string().min(1).nullable().optional(),
  foregroundAlphaVideoPath: z.string().optional(),
  fgAlphaPath: z.string().min(1).nullable().optional(),
  defaultFaceBBox: NormalizedRectSchema.optional(),
});

export const SceneManifestThemeSchema = z.object({
  preset: z
    .enum(["cyber-obsidian", "slate-contrast", "obsidian-cobalt"])
    .default("cyber-obsidian"),
  accentOverride: z.string().optional(),
  enforceNoOrange: z.boolean().optional(),
});

export const SceneManifestCaptionsSchema = z.object({
  enabled: z.boolean().default(true),
  style: z
    .enum(["kinetic-pop", "terminal-mono", "editorial-bold", "studio-clean"])
    .default("kinetic-pop"),
  maxWordsPerBeat: z.number().int().min(1).max(8).default(4),
});

const BaseFxLayerFields = {
  id: z.string().min(1),
  zPlane: V2ZPlaneSchema,
  placementIntent: V2PlacementIntentSchema,
  customRect: NormalizedRectSchema.optional(),
  enterFrameOffset: z.number().int().min(0),
  exitFrameOffset: z.number().int().min(1).optional(),
};

export const FxCodeFocusPropsSchema = z.object({
  title: z.string().min(1),
  language: z.string().default("typescript"),
  code: z.string().min(1),
  highlightLines: z.array(z.number().int().min(1)).default([]),
  dimUnfocused: z.boolean().default(true),
  typingReveal: z.boolean().default(false),
});

export const FxKallawaySplitPropsSchema = z.object({
  topOrLeftLabel: z.string().optional(),
  visualKind: z.enum(["code", "metric", "diagram", "card"]).default("metric"),
  headline: z.string().min(1),
  subheadline: z.string().optional(),
  codeSnippet: z.string().optional(),
  highlightLines: z.array(z.number().int().min(1)).default([]),
  metricValue: z.string().optional(),
  metricDelta: z.string().optional(),
  subjectLabel: z.string().optional(),
  showDividerPulse: z.boolean().default(true),
});

export const FxGlassWidgetItemSchema = z.object({
  label: z.string().min(1),
  value: z.number(),
  prefix: z.string().default(""),
  suffix: z.string().default(""),
  decimals: z.number().int().min(0).max(3).default(0),
  delta: z.string().optional(),
  icon: z.string().optional(),
  accent: z.string().optional(),
});

export const FxGlassWidgetsPropsSchema = z.object({
  widgets: z.array(FxGlassWidgetItemSchema).min(1).max(4),
  layout: z.enum(["row", "column"]).default("row"),
});

export const FxBentoCardSchema = z.object({
  title: z.string().min(1),
  value: z.string().min(1),
  subtitle: z.string().optional(),
  icon: z.string().optional(),
  badge: z.string().optional(),
  accent: z.string().optional(),
  span: z.number().int().min(1).max(2).default(1),
});

export const FxBentoGridPropsSchema = z.object({
  title: z.string().optional(),
  columns: z.number().int().min(1).max(3).default(2),
  cards: z.array(FxBentoCardSchema).min(2).max(6),
});

export const DiagramNodeSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  sublabel: z.string().optional(),
  icon: z.string().optional(),
  accent: z.string().optional(),
});

export const DiagramEdgeSchema = z.object({
  from: z.string().min(1),
  to: z.string().min(1),
  label: z.string().optional(),
  animatedPacket: z.boolean().default(true),
});

export const ChartDatumSchema = z.object({
  label: z.string().min(1),
  value: z.number(),
  accent: z.string().optional(),
});

export const FxSvgDiagramPropsSchema = z.object({
  title: z.string().optional(),
  kind: z.enum(["dag", "bar-chart", "line-chart", "custom-svg"]).default("dag"),
  direction: z.enum(["horizontal", "vertical"]).default("horizontal"),
  nodes: z.array(DiagramNodeSchema).default([]),
  edges: z.array(DiagramEdgeSchema).default([]),
  chartData: z.array(ChartDatumSchema).default([]),
  customSvg: z.string().optional(),
});

export const FxUiShowcaseItemSchema = z.object({
  title: z.string().min(1),
  meta: z.string().min(1),
  status: z.string().optional(),
  active: z.boolean().default(false),
});

export const FxUiShowcasePropsSchema = z.object({
  windowTitle: z.string().min(1),
  urlOrPath: z.string().default("studio.motion.local"),
  items: z.array(FxUiShowcaseItemSchema).min(1).max(6),
  cursorStart: z
    .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
    .default({ x: 0.22, y: 0.72 }),
  cursorTarget: z
    .object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })
    .default({ x: 0.64, y: 0.45 }),
  clickFrameOffset: z.number().int().min(4).default(24),
  toastMessage: z.string().optional(),
});

export const FxSpotlightTypePropsSchema = z.object({
  text: z.string().min(1),
  eyebrow: z.string().optional(),
  subtext: z.string().optional(),
  accentWords: z.array(z.string()).default([]),
  fontSize: z.number().positive().optional(),
  align: z.enum(["left", "center", "right"]).default("center"),
  glow: z.boolean().default(true),
});

export const FxLayerSchema = z.discriminatedUnion("skill", [
  z.object({
    ...BaseFxLayerFields,
    skill: z.literal("fx-code-focus"),
    props: FxCodeFocusPropsSchema,
  }),
  z.object({
    ...BaseFxLayerFields,
    skill: z.literal("fx-kallaway-split"),
    props: FxKallawaySplitPropsSchema,
  }),
  z.object({
    ...BaseFxLayerFields,
    skill: z.literal("fx-glass-widgets"),
    props: FxGlassWidgetsPropsSchema,
  }),
  z.object({
    ...BaseFxLayerFields,
    skill: z.literal("fx-bento-grid"),
    props: FxBentoGridPropsSchema,
  }),
  z.object({
    ...BaseFxLayerFields,
    skill: z.literal("fx-svg-diagram"),
    props: FxSvgDiagramPropsSchema,
  }),
  z.object({
    ...BaseFxLayerFields,
    skill: z.literal("fx-ui-showcase"),
    props: FxUiShowcasePropsSchema,
  }),
  z.object({
    ...BaseFxLayerFields,
    skill: z.literal("fx-spotlight-type"),
    props: FxSpotlightTypePropsSchema,
  }),
]);

export const SceneBackgroundSchema = z.object({
  mode: z.enum([
    "original",
    "blur-bokeh",
    "studio-dark",
    "cyber-grid",
    "contrast-cut",
  ]),
  blurPx: z.number().min(0).max(40).default(14),
  vignette: z.number().min(0).max(1).default(0.65),
});

export const SceneCameraSchema = z.object({
  motion: z.enum(["static", "slow-push", "punch-zoom", "tilt-25d", "whip-pan"]),
  intensity: z.number().min(0).max(2).default(1),
  reactToAudioEnergy: z.boolean().default(true),
});

export const SceneTransitionInSchema = z.enum([
  "hard-cut",
  "contrast-flash",
  "whip-left",
  "zoom-through",
]);

export const SceneSfxCueSchema = z.object({
  frameOffset: z.number().int().min(0),
  assetId: z.string().min(1),
  volume: z.number().min(0).max(1.5).default(0.85),
});

export const SceneSubjectModeSchema = z.enum([
  "auto",
  "full",
  "cutout",
  "hidden",
]);

export const SceneBlockSchema = z
  .object({
    id: z.string().min(1),
    startFrame: z.number().int().min(0),
    endFrame: z.number().int().min(1),
    subjectMode: SceneSubjectModeSchema.optional(),
    background: SceneBackgroundSchema,
    camera: SceneCameraSchema,
    transitionIn: SceneTransitionInSchema.default("hard-cut"),
    sfxCues: z.array(SceneSfxCueSchema).default([]),
    layers: z.array(FxLayerSchema),
  })
  .refine((scene) => scene.endFrame > scene.startFrame, {
    message: "Scene endFrame must be greater than startFrame",
  });

export const SceneManifestSchema = z
  .object({
    schemaVersion: z.literal(SCENE_MANIFEST_SCHEMA_VERSION),
    meta: SceneManifestMetaSchema,
    inputs: SceneManifestInputsSchema.default({ ambientBedVolume: 0.07 }),
    theme: SceneManifestThemeSchema.default({ preset: "cyber-obsidian" }),
    captions: SceneManifestCaptionsSchema.default({
      enabled: true,
      style: "kinetic-pop",
      maxWordsPerBeat: 4,
    }),
    scenes: z.array(SceneBlockSchema).min(1),
  })
  .refine(
    (manifest) =>
      manifest.scenes.every(
        (scene) => scene.endFrame <= manifest.meta.durationFrames
      ),
    {
      message: "All scenes must have endFrame <= meta.durationFrames",
    }
  );

export type V2Mode = z.infer<typeof V2ModeSchema>;
export type V2AspectRatio = z.infer<typeof V2AspectRatioSchema>;
export type V2PlatformTarget = z.infer<typeof V2PlatformTargetSchema>;
export type V2ZPlane = z.infer<typeof V2ZPlaneSchema>;
export type V2PlacementIntent = z.infer<typeof V2PlacementIntentSchema>;
export type NormalizedRect = z.infer<typeof NormalizedRectSchema>;
export type VisionTelemetryFrame = z.infer<typeof VisionTelemetryFrameSchema>;
export type VisionTelemetry = z.infer<typeof VisionTelemetrySchema>;
export type FxLayer = z.infer<typeof FxLayerSchema>;
export type FxSkillName = FxLayer["skill"];
export type SceneSubjectMode = z.infer<typeof SceneSubjectModeSchema>;
export type SceneBlock = z.infer<typeof SceneBlockSchema>;
export type SceneManifest = z.infer<typeof SceneManifestSchema>;

export function getManifestDimensions(aspectRatio: V2AspectRatio): {
  width: number;
  height: number;
} {
  return aspectRatio === "9:16"
    ? { width: 1080, height: 1920 }
    : { width: 1920, height: 1080 };
}
