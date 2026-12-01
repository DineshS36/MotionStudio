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
  safeValidateTelemetry,
  validateTelemetry,
} from "./telemetry.loader";
