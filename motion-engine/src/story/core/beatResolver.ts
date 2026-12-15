import {
  StudioTelemetry,
  resolveWordTriggerFrame,
} from "../../pipeline";
import type {
  ShotSheet,
  StoryBeat,
  StoryEvent,
  StoryTrigger,
} from "../schema/shotSheet.schema";

export interface ResolvedStoryEvent {
  id: string;
  beatId: string;
  trigger: StoryTrigger;
  resolved: boolean;
  frame: number;
  localOffset: number;
  action: StoryEvent["action"];
  payload: Record<string, unknown>;
}

export interface ResolvedStoryBeat {
  beat: StoryBeat;
  durationFrames: number;
  blackoutFrame: number | null;
  events: ResolvedStoryEvent[];
}

export interface ParsedWordShorthand {
  kind: "wordId" | "wordToken";
  wordId?: string;
  token?: string;
  occurrence: number;
  explicitOccurrence: boolean;
  offsetMs: number;
}

/**
 * ES2015-safe shallow merge for persistent HUD state records.
 */
export function mergeHudState(
  base: Record<string, unknown>,
  patch?: Record<string, unknown> | null
): Record<string, unknown> {
  if (!patch) {
    return base;
  }
  const next: Record<string, unknown> = {};
  const baseKeys = Object.keys(base);
  for (let i = 0; i < baseKeys.length; i++) {
    const key = baseKeys[i];
    next[key] = base[key];
  }
  const patchKeys = Object.keys(patch);
  for (let i = 0; i < patchKeys.length; i++) {
    const key = patchKeys[i];
    next[key] = patch[key];
  }
  return next;
}

/**
 * Parse string triggers:
 * - "word:<token>#<n>" (e.g. "word:amber#1", optional "+200ms" / "-120ms" suffix)
 * - "word:<token>" (defaults to occurrence #1)
 * - "w_0001" (exact wordId)
 */
export function parseWordTriggerString(raw: string): ParsedWordShorthand | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  let body = trimmed;
  let offsetMs = 0;
  const offsetMatch = trimmed.match(/^(.+?)\s*([+-]\d+)ms$/i);
  if (offsetMatch) {
    body = offsetMatch[1].trim();
    offsetMs = Number(offsetMatch[2]);
  }

  if (body.toLowerCase().indexOf("word:") === 0) {
    const spec = body.slice(5).trim();
    const hashIdx = spec.lastIndexOf("#");
    if (hashIdx !== -1) {
      const token = spec.slice(0, hashIdx).trim();
      const occ = Math.max(1, parseInt(spec.slice(hashIdx + 1), 10) || 1);
      if (!token) return null;
      return {
        kind: "wordToken",
        token,
        occurrence: occ,
        explicitOccurrence: true,
        offsetMs,
      };
    }
    if (!spec) return null;
    return {
      kind: "wordToken",
      token: spec,
      occurrence: 1,
      explicitOccurrence: false,
      offsetMs,
    };
  }

  if (/^w_\d+$/i.test(body)) {
    return {
      kind: "wordId",
      wordId: body,
      occurrence: 1,
      explicitOccurrence: true,
      offsetMs,
    };
  }

  return null;
}

/**
 * Count token matches within a beat window using the same exact-then-normalized
 * rules as resolveWordTriggerFrame, so validators can flag ambiguous omitted `#<n>`.
 */
export function countTokenMatchesInWindow(
  telemetry: StudioTelemetry,
  token: string,
  windowStartFrame: number,
  windowEndFrame: number
): number {
  const rawNeedle = token.trim().toLowerCase();
  const normNeedle = rawNeedle.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");
  const winStart = Math.floor(windowStartFrame);
  const winEnd = Math.floor(windowEndFrame);
  let exactCount = 0;
  let normCount = 0;

  for (let i = 0; i < telemetry.words.length; i++) {
    const w = telemetry.words[i];
    if (w.startFrame < winStart || w.startFrame > winEnd) {
      continue;
    }
    const wRaw = w.text.trim().toLowerCase();
    if (wRaw === rawNeedle) {
      exactCount += 1;
    }
    if (normNeedle && wRaw.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "") === normNeedle) {
      normCount += 1;
    }
  }
  return normCount > 0 ? normCount : exactCount;
}

/**
 * Resolve a beat-local frame offset, wordId, or "word:<token>#<n>" trigger
 * against studio_telemetry.json into an absolute frame index.
 */
export function resolveStoryTriggerFrame(
  trigger: StoryTrigger,
  beat: StoryBeat,
  telemetry: StudioTelemetry | null,
  fallbackFrameCount: number
): { frame: number; resolved: boolean } {
  const clampFrame = (f: number): number =>
    Math.max(0, Math.min(Math.max(0, fallbackFrameCount - 1), Math.round(f)));

  if (typeof trigger === "number") {
    return { frame: clampFrame(beat.startFrame + trigger), resolved: true };
  }

  if (typeof trigger === "string") {
    const parsed = parseWordTriggerString(trigger);
    if (!parsed) {
      const numeric = Number(trigger.trim());
      if (Number.isFinite(numeric) && numeric >= 0) {
        return { frame: clampFrame(beat.startFrame + numeric), resolved: true };
      }
      return { frame: beat.startFrame, resolved: false };
    }
    if (!telemetry) {
      return { frame: beat.startFrame, resolved: false };
    }
    const found =
      parsed.kind === "wordId"
        ? resolveWordTriggerFrame(telemetry, {
            wordId: parsed.wordId,
            offsetMs: parsed.offsetMs,
          })
        : resolveWordTriggerFrame(telemetry, {
            token: parsed.token,
            occurrence: parsed.occurrence,
            windowStartFrame: beat.startFrame,
            windowEndFrame: beat.endFrame,
            offsetMs: parsed.offsetMs,
          });
    if (found === null) {
      return { frame: beat.startFrame, resolved: false };
    }
    return { frame: clampFrame(found), resolved: true };
  }

  if (trigger.wordId !== undefined || trigger.token !== undefined) {
    if (!telemetry) {
      return { frame: beat.startFrame, resolved: false };
    }
    const found = resolveWordTriggerFrame(telemetry, {
      wordId: trigger.wordId,
      token: trigger.token,
      occurrence: trigger.occurrence,
      windowStartFrame: beat.startFrame,
      windowEndFrame: beat.endFrame,
      offsetMs: trigger.offsetMs,
    });
    if (found === null) {
      return { frame: beat.startFrame, resolved: false };
    }
    return { frame: clampFrame(found), resolved: true };
  }

  return {
    frame: clampFrame(beat.startFrame + (trigger.frameOffset ?? 0)),
    resolved: true,
  };
}

/**
 * Resolve all beats and intra-beat triggers into deterministic absolute timeline entries.
 */
export function resolveBeatTimeline(
  sheet: ShotSheet,
  telemetry: StudioTelemetry | null
): ResolvedStoryBeat[] {
  const sortedBeats = [...sheet.beats].sort(
    (a, b) => a.startFrame - b.startFrame
  );
  const totalFrames = sheet.meta.durationFrames;

  return sortedBeats.map((beat) => {
    const blackoutInfo =
      beat.lighting && beat.lighting.blackoutAt !== undefined
        ? resolveStoryTriggerFrame(
            beat.lighting.blackoutAt,
            beat,
            telemetry,
            totalFrames
          )
        : null;

    const events: ResolvedStoryEvent[] = beat.events.map((evt) => {
      const target = resolveStoryTriggerFrame(
        evt.trigger,
        beat,
        telemetry,
        totalFrames
      );
      return {
        id: evt.id,
        beatId: beat.id,
        trigger: evt.trigger,
        resolved: target.resolved,
        frame: target.frame,
        localOffset: Math.max(0, target.frame - beat.startFrame),
        action: evt.action,
        payload: evt.payload,
      };
    });

    events.sort((a, b) => a.frame - b.frame);

    return {
      beat,
      durationFrames: Math.max(1, beat.endFrame - beat.startFrame),
      blackoutFrame: blackoutInfo && blackoutInfo.resolved ? blackoutInfo.frame : null,
      events,
    };
  });
}

/**
 * Deterministically compute the persistent Diegetic HUD state at any frame
 * (hudInit + prior beats' hudPatch + current beat's hudPatch + triggered hud-patch events).
 */
export function resolveHudStateAtFrame(
  sheet: ShotSheet,
  resolvedBeats: readonly ResolvedStoryBeat[],
  frame: number
): Record<string, unknown> {
  let state = mergeHudState({}, sheet.hudInit);
  const f = Math.floor(frame);

  for (let i = 0; i < resolvedBeats.length; i++) {
    const rb = resolvedBeats[i];
    if (rb.beat.startFrame > f) {
      break;
    }
    if (rb.beat.hudPatch) {
      state = mergeHudState(state, rb.beat.hudPatch);
    }
    for (let j = 0; j < rb.events.length; j++) {
      const ev = rb.events[j];
      if (ev.action === "hud-patch" && ev.resolved && ev.frame <= f) {
        state = mergeHudState(state, ev.payload);
      }
    }
  }

  return state;
}

/**
 * Deterministically compute actor pose overrides triggered by actor-pose events at frame.
 */
export function resolveActorPoseOverridesAtFrame(
  resolvedBeat: ResolvedStoryBeat,
  frame: number
): Record<string, string> {
  const overrides: Record<string, string> = {};
  const f = Math.floor(frame);
  for (let i = 0; i < resolvedBeat.events.length; i++) {
    const ev = resolvedBeat.events[i];
    if (ev.action === "actor-pose" && ev.resolved && ev.frame <= f) {
      const actorId = typeof ev.payload.actorId === "string" ? ev.payload.actorId : "";
      const pose = typeof ev.payload.pose === "string" ? ev.payload.pose : "";
      if (actorId && pose) {
        overrides[actorId] = pose;
      }
    }
  }
  return overrides;
}
