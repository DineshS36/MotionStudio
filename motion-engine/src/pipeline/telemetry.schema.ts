import { z } from "zod";
import { STUDIO_VIDEO_FPS } from "../studio/tokens";

export const STUDIO_TELEMETRY_SCHEMA_VERSION = "1.0.0" as const;

export const TelemetryMediaTypeSchema = z.enum(["video", "audio"]);

export const TelemetrySourceSchema = z.object({
  inputFile: z.string().min(1),
  mediaType: TelemetryMediaTypeSchema,
  originalDurationMs: z.number().int().min(1),
  cutDurationMs: z.number().int().min(1),
  timeSavedMs: z.number().int().min(0),
  fps: z.number().positive().default(STUDIO_VIDEO_FPS),
  width: z.number().int().positive().nullable(),
  height: z.number().int().positive().nullable(),
});

export const TelemetryCutConfigSchema = z.object({
  mode: z.enum(["talking-head", "voiceover"]),
  denoise: z.enum(["auto", "onnx", "deepfilter", "ffmpeg", "off"]),
  cutSilence: z.boolean(),
  cutFillers: z.boolean(),
  maxPauseMs: z.number().int().min(0),
  padLeadMs: z.number().int().min(0),
  padTailMs: z.number().int().min(0),
  crossfadeMs: z.number().int().min(0),
  maxCaptionWords: z.number().int().min(1),
  targetLufs: z.number().finite(),
  excludeRanges: z.array(z.tuple([z.number().int().min(0), z.number().int().min(0)])).optional(),
  gradePreset: z.string().min(1).optional(),
});

export const TelemetryProfileSchema = z.enum(["creator-cam", "narrative-vo"]);

export const TelemetryProcessingMetaSchema = z.object({
  profile: TelemetryProfileSchema.optional(),
  denoiseEngine: z.string().min(1),
  vadEngine: z.string().min(1),
  asrModel: z.string().min(1),
  preLufs: z.number().finite(),
  postLufs: z.number().finite(),
  truePeakDb: z.number().finite(),
  cutConfig: TelemetryCutConfigSchema,
});

export const TelemetryAssetsSchema = z.object({
  cleanVoicePath: z.string().min(1),
  masterVoicePath: z.string().min(1),
  masterVideoPath: z.string().min(1).nullable(),
  cutsPath: z.string().min(1),
});

export const TelemetryCutReasonSchema = z.enum(["speech", "silence", "filler", "excluded"]);

export const TelemetryCutSchema = z
  .object({
    index: z.number().int().min(0),
    rawStartMs: z.number().min(0),
    rawEndMs: z.number().min(0),
    cutStartMs: z.number().min(0).nullable(),
    cutEndMs: z.number().min(0).nullable(),
    kept: z.boolean(),
    reason: TelemetryCutReasonSchema.optional(),
    kind: z.string().min(1).optional(),
  })
  .refine((cut) => cut.rawEndMs >= cut.rawStartMs, {
    message: "Cut rawEndMs must be >= rawStartMs",
  });

export const TelemetryWordSchema = z
  .object({
    id: z.number().int().min(0),
    wordId: z.string().min(1).optional(),
    text: z.string().min(1),
    startMs: z.number().min(0),
    endMs: z.number().min(0),
    startFrame: z.number().int().min(0),
    endFrame: z.number().int().min(0),
    confidence: z.number().min(0).max(1),
    isEmphasis: z.boolean(),
  })
  .refine((w) => w.endMs >= w.startMs && w.endFrame >= w.startFrame, {
    message: "Word endMs/endFrame must be >= startMs/startFrame",
  });

export const TelemetryCaptionSchema = z
  .object({
    id: z.number().int().min(0),
    text: z.string().min(1),
    startMs: z.number().min(0),
    endMs: z.number().min(0),
    startFrame: z.number().int().min(0),
    endFrame: z.number().int().min(0),
    wordIds: z.array(z.number().int().min(0)).min(1),
  })
  .refine((c) => c.endMs >= c.startMs && c.endFrame >= c.startFrame, {
    message: "Caption endMs/endFrame must be >= startMs/startFrame",
  });

export const TelemetryAudioEnvelopeSchema = z
  .object({
    fps: z.number().positive(),
    frameCount: z.number().int().min(1),
    rmsPerFrame: z.array(z.number().min(0).max(1)),
    emphasisFrames: z.array(z.number().int().min(0)),
    pauseFrames: z.array(z.number().int().min(0)),
  })
  .refine((env) => env.rmsPerFrame.length === env.frameCount, {
    message: "audioEnvelope.rmsPerFrame.length must equal audioEnvelope.frameCount",
  });

export const StudioTelemetrySchema = z.object({
  schemaVersion: z.literal(STUDIO_TELEMETRY_SCHEMA_VERSION),
  source: TelemetrySourceSchema,
  processingMeta: TelemetryProcessingMetaSchema,
  assets: TelemetryAssetsSchema,
  cuts: z.array(TelemetryCutSchema),
  words: z.array(TelemetryWordSchema),
  captions: z.array(TelemetryCaptionSchema),
  audioEnvelope: TelemetryAudioEnvelopeSchema,
});

export type TelemetryProfile = z.infer<typeof TelemetryProfileSchema>;
export type TelemetrySource = z.infer<typeof TelemetrySourceSchema>;
export type TelemetryCutConfig = z.infer<typeof TelemetryCutConfigSchema>;
export type TelemetryProcessingMeta = z.infer<typeof TelemetryProcessingMetaSchema>;
export type TelemetryAssets = z.infer<typeof TelemetryAssetsSchema>;
export type TelemetryCut = z.infer<typeof TelemetryCutSchema>;
export type TelemetryWord = z.infer<typeof TelemetryWordSchema>;
export type TelemetryCaption = z.infer<typeof TelemetryCaptionSchema>;
export type TelemetryAudioEnvelope = z.infer<typeof TelemetryAudioEnvelopeSchema>;
export type StudioTelemetry = z.infer<typeof StudioTelemetrySchema>;
