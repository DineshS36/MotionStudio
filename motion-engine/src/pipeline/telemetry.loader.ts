import {
  StudioTelemetry,
  StudioTelemetrySchema,
  TelemetryCaption,
  TelemetryWord,
} from "./telemetry.schema";

interface FrameTimedItem {
  startFrame: number;
  endFrame: number;
}

/**
 * Strictly validate raw parsed JSON against StudioTelemetrySchema v1.0.0.
 */
export function validateTelemetry(raw: unknown): StudioTelemetry {
  return StudioTelemetrySchema.parse(raw);
}

/**
 * Non-throwing validation helper returning Zod SafeParseResult.
 */
export function safeValidateTelemetry(raw: unknown) {
  return StudioTelemetrySchema.safeParse(raw);
}

/**
 * Deterministically convert milliseconds to nearest non-negative frame index at fps.
 */
export function msToFrame(ms: number, fps: number): number {
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new RangeError(`fps must be a finite positive number, got ${fps}`);
  }
  if (!Number.isFinite(ms) || ms <= 0) {
    return 0;
  }
  return Math.round((ms / 1000) * fps);
}

/**
 * Deterministically convert frame index to milliseconds at fps.
 */
export function frameToMs(frame: number, fps: number): number {
  if (!Number.isFinite(fps) || fps <= 0) {
    throw new RangeError(`fps must be a finite positive number, got ${fps}`);
  }
  if (!Number.isFinite(frame) || frame <= 0) {
    return 0;
  }
  return Math.round((frame / fps) * 1000);
}

function findActiveByFrame<T extends FrameTimedItem>(
  items: readonly T[],
  frame: number
): T | null {
  if (!Number.isFinite(frame) || frame < 0 || items.length === 0) {
    return null;
  }
  const f = Math.floor(frame);
  let lo = 0;
  let hi = items.length - 1;
  let candidate: T | null = null;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const item = items[mid];
    if (item.startFrame <= f) {
      candidate = item;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (!candidate) {
    return null;
  }
  return f < candidate.endFrame ? candidate : null;
}

/**
 * Return the active caption chunk covering the given frame [startFrame, endFrame), or null.
 */
export function getActiveCaptionAtFrame(
  telemetry: StudioTelemetry,
  frame: number
): TelemetryCaption | null {
  return findActiveByFrame(telemetry.captions, frame);
}

/**
 * Return the active spoken word covering the given frame [startFrame, endFrame), or null.
 */
export function getActiveWordAtFrame(
  telemetry: StudioTelemetry,
  frame: number
): TelemetryWord | null {
  return findActiveByFrame(telemetry.words, frame);
}

/**
 * Return normalized RMS speech energy (0..1) at the given Remotion frame index.
 */
export function getEnergyAtFrame(
  telemetry: StudioTelemetry,
  frame: number
): number {
  const rms = telemetry.audioEnvelope.rmsPerFrame;
  if (rms.length === 0 || !Number.isFinite(frame)) {
    return 0;
  }
  const idx = Math.max(0, Math.min(rms.length - 1, Math.floor(frame)));
  return rms[idx] ?? 0;
}

/**
 * Return true if the given frame index is flagged as a vocal emphasis peak.
 */
export function isEmphasisFrame(
  telemetry: StudioTelemetry,
  frame: number
): boolean {
  if (!Number.isFinite(frame) || frame < 0) {
    return false;
  }
  const f = Math.floor(frame);
  return telemetry.audioEnvelope.emphasisFrames.includes(f);
}
