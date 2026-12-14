export {
  STUDIO_TELEMETRY_SCHEMA_VERSION,
  StudioTelemetrySchema,
  TelemetryAssetsSchema,
  TelemetryAudioEnvelopeSchema,
  TelemetryCaptionSchema,
  TelemetryCutConfigSchema,
  TelemetryCutReasonSchema,
  TelemetryCutSchema,
  TelemetryMediaTypeSchema,
  TelemetryProcessingMetaSchema,
  TelemetryProfileSchema,
  TelemetrySourceSchema,
  TelemetryWordSchema,
} from "./telemetry.schema";

export type {
  StudioTelemetry,
  TelemetryAssets,
  TelemetryAudioEnvelope,
  TelemetryCaption,
  TelemetryCut,
  TelemetryCutConfig,
  TelemetryProcessingMeta,
  TelemetryProfile,
  TelemetrySource,
  TelemetryWord,
} from "./telemetry.schema";

export {
  frameToMs,
  getActiveCaptionAtFrame,
  getActiveWordAtFrame,
  getEnergyAtFrame,
  isEmphasisFrame,
  msToFrame,
  resolveWordTriggerFrame,
  safeValidateTelemetry,
  validateTelemetry,
} from "./telemetry.loader";
export type { WordTriggerSelector } from "./telemetry.loader";
