import { z } from "zod";
import { STUDIO_VIDEO_FPS, STUDIO_VIDEO_HEIGHT, STUDIO_VIDEO_WIDTH } from "../tokens";

export const StoryboardCameraPresetSchema = z.enum([
  "push-in",
  "whip-settle",
  "orbital-tilt",
  "impact-punch",
]);

export const StoryboardTransitionOutSchema = z.object({
  type: z
    .enum(["whipPan", "depthZoom", "kineticMaskWipe", "none"])
    .default("whipPan"),
  durationInFrames: z.number().int().min(0).max(60).default(14),
  direction: z
    .enum(["from-right", "from-left", "from-top", "from-bottom"])
    .optional(),
});

const BaseSceneFields = {
  id: z.string().min(1),
  durationInFrames: z.number().int().min(30),
  cameraPreset: StoryboardCameraPresetSchema.default("push-in"),
  caption: z.string().optional(),
  transitionOut: StoryboardTransitionOutSchema.default({
    type: "whipPan",
    durationInFrames: 14,
  }),
};

export const HeroHookSceneSchema = z.object({
  ...BaseSceneFields,
  type: z.literal("hero-hook"),
  eyebrow: z.string(),
  headline: z.string(),
  highlightWords: z.record(z.string(), z.string()).optional(),
  subtitle: z.string(),
  source: z.string(),
  impactBeatFrame: z.number().int().min(0).default(18),
  accentColor: z.string().default("#38BDF8"),
});

export const BarItemSchema = z.object({
  label: z.string(),
  sublabel: z.string().optional(),
  value: z.number(),
  unit: z.string().default(""),
  accent: z.string(),
  highlight: z.boolean().default(false),
});

export const BarRaceSceneSchema = z.object({
  ...BaseSceneFields,
  type: z.literal("bar-race"),
  eyebrow: z.string(),
  title: z.string(),
  source: z.string(),
  maxValue: z.number().positive(),
  decimals: z.number().int().min(0).max(3).default(0),
  bars: z.array(BarItemSchema).min(1),
});

export const RankOvertakeItemSchema = z.object({
  name: z.string(),
  subtitle: z.string(),
  color: z.string(),
  scoreBefore: z.number(),
  scoreAfter: z.number(),
});

export const RankOvertakeSceneSchema = z.object({
  ...BaseSceneFields,
  type: z.literal("rank-overtake"),
  eyebrow: z.string(),
  title: z.string(),
  source: z.string(),
  swapFrame: z.number().int().min(10).default(36),
  modeBeforeLabel: z.string(),
  modeAfterLabel: z.string(),
  noteTitle: z.string(),
  noteBody: z.string(),
  items: z.array(RankOvertakeItemSchema).min(2),
});

export const VerdictKpiCardSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  badge: z.string(),
  accentColor: z.string(),
  metrics: z
    .array(
      z.object({
        label: z.string(),
        value: z.string(),
      })
    )
    .min(1),
});

export const VerdictCardSceneSchema = z.object({
  ...BaseSceneFields,
  type: z.literal("verdict-card"),
  eyebrow: z.string(),
  headline: z.string(),
  source: z.string(),
  cards: z.array(VerdictKpiCardSchema).min(2).max(3),
  closingTagline: z.string(),
  highlightWords: z.record(z.string(), z.string()).optional(),
  impactBeatFrame: z.number().int().min(0).default(24),
});

export const StoryboardSceneSchema = z.discriminatedUnion("type", [
  HeroHookSceneSchema,
  BarRaceSceneSchema,
  RankOvertakeSceneSchema,
  VerdictCardSceneSchema,
]);

export const StoryboardSchema = z.object({
  id: z.string().min(1),
  fps: z.number().int().positive().default(STUDIO_VIDEO_FPS),
  width: z.number().int().positive().default(STUDIO_VIDEO_WIDTH),
  height: z.number().int().positive().default(STUDIO_VIDEO_HEIGHT),
  bgColor: z.string().default("#07090E"),
  leftGlowColor: z.string().optional(),
  rightGlowColor: z.string().optional(),
  accentTheme: z.enum(["default", "cyber-cyan", "gold-noir"]).default("cyber-cyan"),
  cameraIntensity: z.number().min(0).max(2).default(1),
  enableMotionBlur: z.boolean().default(true),
  audio: z
    .object({
      enableAudio: z.boolean().default(true),
      masterVolume: z.number().min(0).max(1.5).default(0.75),
    })
    .default({ enableAudio: true, masterVolume: 0.75 }),
  scenes: z.array(StoryboardSceneSchema).min(1),
});

export type Storyboard = z.infer<typeof StoryboardSchema>;
export type StoryboardScene = z.infer<typeof StoryboardSceneSchema>;
export type HeroHookScene = z.infer<typeof HeroHookSceneSchema>;
export type BarRaceScene = z.infer<typeof BarRaceSceneSchema>;
export type RankOvertakeScene = z.infer<typeof RankOvertakeSceneSchema>;
export type VerdictCardScene = z.infer<typeof VerdictCardSceneSchema>;
