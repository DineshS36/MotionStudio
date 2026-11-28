import { z } from "zod";
import { STUDIO_VIDEO_FPS } from "../tokens";
import { StudioAudioCue } from "../types";

export const ViralCaptionWordSchema = z.object({
  word: z.string().min(1),
  startMs: z.number().min(0),
  endMs: z.number().min(0),
  highlight: z.enum(["accent", "glow", "red"]).optional(),
});

export const CreatorCommentSchema = z.object({
  handle: z.string(),
  text: z.string(),
  likes: z.string().optional(),
  accent: z.string().optional(),
});

export const CreatorReelSchema = z.object({
  id: z.string().min(1),
  fps: z.number().int().positive().default(STUDIO_VIDEO_FPS),
  width: z.number().int().positive().default(1080),
  height: z.number().int().positive().default(1920),
  durationInFrames: z.number().int().min(60).default(360),
  accentTheme: z
    .enum(["default", "cyber-cyan", "gold-noir"])
    .default("cyber-cyan"),
  accentColor: z.string().default("#38BDF8"),
  aRollSrc: z.string().optional(),
  matteSrc: z.string().optional(),
  subjectImageSrc: z.string().optional(),
  cameraIntensity: z.number().min(0).max(2).default(1),
  enableMotionBlur: z.boolean().default(true),
  audio: z
    .object({
      enableAudio: z.boolean().default(true),
      masterVolume: z.number().min(0).max(1.5).default(1.0),
      bedVolume: z.number().min(0).max(1.0).default(0.32),
    })
    .default({ enableAudio: true, masterVolume: 1.0, bedVolume: 0.32 }),
  punchInBeats: z.array(z.number().int().min(0)).default([0, 90, 210]),
  behindHeadline: z.object({
    text: z.string(),
    startFrame: z.number().int().min(0).default(8),
    endFrame: z.number().int().min(1).default(195),
  }),
  hookPill: z.object({
    number: z.union([z.number(), z.string()]),
    label: z.string(),
    startFrame: z.number().int().min(0).default(16),
  }),
  viewBadge: z.object({
    value: z.string(),
    label: z.string().default("VIEWS"),
    startFrame: z.number().int().min(0).default(34),
  }),
  kpiCard: z.object({
    title: z.string().default("Views"),
    value: z.number(),
    deltaText: z.string(),
    startFrame: z.number().int().min(0).default(110),
  }),
  phoneMockup: z.object({
    label: z.string(),
    startFrame: z.number().int().min(0).default(155),
    tiltDeg: z.number().default(-6),
  }),
  splitInsert: z
    .object({
      startFrame: z.number().int().min(0).default(250),
      endFrame: z.number().int().min(1).default(330),
      topTitle: z.string(),
      bottomTitle: z.string(),
    })
    .optional(),
  comments: z.array(CreatorCommentSchema).default([]),
  words: z.array(ViralCaptionWordSchema).default([]),
});

export type CreatorReel = z.infer<typeof CreatorReelSchema>;

export function computeCreatorReelTimeline(reel: CreatorReel): {
  durationInFrames: number;
  audioCues: StudioAudioCue[];
} {
  const cues: StudioAudioCue[] = [
    {
      id: "reel-open-riser",
      frame: 0,
      type: "riser-swoosh",
      volume: 0.72,
      durationInFrames: 24,
    },
    {
      id: "reel-hook-pill-pop",
      frame: reel.hookPill.startFrame,
      type: "ui-pop",
      volume: 0.88,
      durationInFrames: 24,
    },
    {
      id: "reel-view-badge-pop",
      frame: reel.viewBadge.startFrame,
      type: "ui-pop",
      volume: 0.85,
      playbackRate: 1.08,
      durationInFrames: 24,
    },
    {
      id: "reel-kpi-pop",
      frame: reel.kpiCard.startFrame,
      type: "ui-pop",
      volume: 0.88,
      durationInFrames: 24,
    },
    {
      id: "reel-phone-whoosh",
      frame: reel.phoneMockup.startFrame,
      type: "whip-whoosh",
      volume: 0.82,
      durationInFrames: 24,
    },
  ];

  reel.punchInBeats.forEach((beat, idx) => {
    if (beat > 0) {
      cues.push({
        id: `reel-punch-${idx}`,
        frame: beat,
        type: "impact-sub",
        volume: 0.9,
        durationInFrames: 24,
      });
    }
  });

  if (reel.splitInsert) {
    cues.push({
      id: "reel-split-wipe",
      frame: reel.splitInsert.startFrame,
      type: "wipe-shimmer",
      volume: 0.82,
      durationInFrames: 24,
    });
  }

  return {
    durationInFrames: reel.durationInFrames,
    audioCues: cues,
  };
}
