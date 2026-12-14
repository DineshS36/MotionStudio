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

export interface WordTriggerSelector {
  /** Exact telemetry word id (e.g. "w_0001" or numeric word index). */
  wordId?: string | number;
  /** Alias for wordId. */
  id?: string | number;
  /** Spoken token text to match within the optional frame window. */
  token?: string;
  /** 1-based match index when resolving by token (default: 1). */
  occurrence?: number;
  /** Optional inclusive start frame bound for token matching. */
  windowStartFrame?: number;
  /** Optional inclusive end frame bound for token matching. */
  windowEndFrame?: number;
  /** Signed timing offset in milliseconds applied to matched word startFrame. */
  offsetMs?: number;
}

function formatCanonicalWordId(numericId: number): string {
  const raw = String(numericId + 1);
  if (raw.length >= 4) {
    return `w_${raw}`;
  }
  return `w_${"0000".slice(raw.length)}${raw}`;
}

function normalizeTokenText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
}

/**
 * Resolve either a stable word id ("w_0001" / numeric id) or a windowed token occurrence
 * plus optional millisecond offset into a deterministic timeline frame number.
 */
export function resolveWordTriggerFrame(
  telemetry: StudioTelemetry,
  selector: WordTriggerSelector
): number | null {
  const words = telemetry.words;
  if (words.length === 0) {
    return null;
  }

  const fps = telemetry.source.fps > 0 ? telemetry.source.fps : 30;
  const maxFrame = telemetry.audioEnvelope.frameCount;
  const offsetFrames =
    selector.offsetMs !== undefined && Number.isFinite(selector.offsetMs)
      ? Math.round((selector.offsetMs / 1000) * fps)
      : 0;

  let matched: TelemetryWord | null = null;
  const targetId = selector.wordId !== undefined ? selector.wordId : selector.id;

  if (targetId !== undefined) {
    if (typeof targetId === "number") {
      for (let i = 0; i < words.length; i++) {
        if (words[i].id === targetId) {
          matched = words[i];
          break;
        }
      }
    } else {
      const cleanId = targetId.trim();
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (
          w.wordId === cleanId ||
          formatCanonicalWordId(w.id) === cleanId ||
          String(w.id) === cleanId
        ) {
          matched = w;
          break;
        }
      }
    }
  } else if (selector.token) {
    const rawNeedle = selector.token.trim().toLowerCase();
    const normNeedle = normalizeTokenText(selector.token);
    const winStart =
      selector.windowStartFrame !== undefined
        ? Math.floor(selector.windowStartFrame)
        : 0;
    const winEnd =
      selector.windowEndFrame !== undefined
        ? Math.floor(selector.windowEndFrame)
        : maxFrame;

    const exactMatches: TelemetryWord[] = [];
    const normMatches: TelemetryWord[] = [];

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (w.startFrame < winStart || w.startFrame > winEnd) {
        continue;
      }
      if (w.text.trim().toLowerCase() === rawNeedle) {
        exactMatches.push(w);
      }
      if (normNeedle && normalizeTokenText(w.text) === normNeedle) {
        normMatches.push(w);
      }
    }

    const pool = exactMatches.length > 0 ? exactMatches : normMatches;
    const occIdx =
      selector.occurrence !== undefined && selector.occurrence > 1
        ? Math.floor(selector.occurrence) - 1
        : 0;
    matched = pool[occIdx] ?? null;
  }

  if (!matched) {
    return null;
  }

  return Math.max(0, Math.min(maxFrame, matched.startFrame + offsetFrames));
}
