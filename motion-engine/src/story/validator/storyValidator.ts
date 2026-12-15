import type { StudioTelemetry } from "../../pipeline";
import { isKnownStoryAssetId } from "../assets/global/registry";
import {
  countTokenMatchesInWindow,
  parseWordTriggerString,
  resolveStoryTriggerFrame,
} from "../core/beatResolver";
import {
  ShotSheet,
  ShotSheetSchema,
  StoryBeat,
  StoryTrigger,
} from "../schema/shotSheet.schema";

export type StoryIssueSeverity = "ERROR" | "WARN";

export interface StoryValidationIssue {
  severity: StoryIssueSeverity;
  ruleId:
    | "SCHEMA_INVALID"
    | "DURATION_LIMIT"
    | "TIMELINE_COVERAGE"
    | "TIMELINE_OVERLAP"
    | "ASSET_REGISTRY_MISSING"
    | "TRIGGER_UNRESOLVED"
    | "TRIGGER_AMBIGUOUS"
    | "TELEMETRY_BOUNDS"
    | "SFX_ASSET_UNKNOWN"
    | "HUD_PATCH_INVALID";
  startSec: number;
  endSec: number;
  message: string;
  suggestedAction: string;
}

export interface StoryValidationReport {
  verdict: "PASS" | "FAIL";
  score: number;
  metrics: {
    beatCount: number;
    durationSec: number;
    eventCount: number;
    resolvedEventCount: number;
    maxBeatDurationSec: number;
  };
  issues: StoryValidationIssue[];
}

export interface StoryValidatorOptions {
  telemetry?: StudioTelemetry | null;
  knownSfxAssets?: readonly string[];
  maxDurationSec?: number;
}

const BUILTIN_SFX_ASSET_IDS: readonly string[] = [
  "ambient-pulse-bed",
  "counter-tick",
  "impact-sub",
  "riser-swoosh",
  "ui-pop",
  "whip-whoosh",
  "wipe-shimmer",
];

function roundSec(frame: number, fps: number): number {
  return Number((frame / fps).toFixed(2));
}

function isKnownSfx(
  assetId: string,
  knownAssets?: readonly string[]
): boolean {
  const clean = assetId
    .trim()
    .replace(/^\/+/, "")
    .replace(/^sfx\//, "")
    .replace(/\.wav$/i, "");
  if (BUILTIN_SFX_ASSET_IDS.indexOf(clean) !== -1) {
    return true;
  }
  if (knownAssets) {
    const normalized = assetId.trim().replace(/^\/+/, "");
    return knownAssets.indexOf(normalized) !== -1 || knownAssets.indexOf(clean) !== -1;
  }
  return false;
}

function checkAmbiguousTokenTrigger(
  trigger: StoryTrigger,
  beat: StoryBeat,
  telemetry: StudioTelemetry
): { token: string; matchCount: number } | null {
  if (typeof trigger === "string") {
    const parsed = parseWordTriggerString(trigger);
    if (
      parsed &&
      parsed.kind === "wordToken" &&
      !parsed.explicitOccurrence &&
      parsed.token
    ) {
      const matchCount = countTokenMatchesInWindow(
        telemetry,
        parsed.token,
        beat.startFrame,
        beat.endFrame
      );
      if (matchCount > 1) {
        return { token: parsed.token, matchCount };
      }
    }
    return null;
  }
  if (
    typeof trigger === "object" &&
    trigger !== null &&
    trigger.wordId === undefined &&
    trigger.token &&
    trigger.occurrence === undefined
  ) {
    const matchCount = countTokenMatchesInWindow(
      telemetry,
      trigger.token,
      beat.startFrame,
      beat.endFrame
    );
    if (matchCount > 1) {
      return { token: trigger.token, matchCount };
    }
  }
  return null;
}

/**
 * Engineering-only validator for Engine 2 ShotSheet v2.0.0.
 * Intentionally imposes ZERO orange/amber/red color bans and ZERO 2.2s flat-stretch limits.
 */
export function validateShotSheet(
  rawSheet: unknown,
  options: StoryValidatorOptions = {}
): StoryValidationReport {
  const parsed = ShotSheetSchema.safeParse(rawSheet);
  if (!parsed.success) {
    return {
      verdict: "FAIL",
      score: 0,
      metrics: {
        beatCount: 0,
        durationSec: 0,
        eventCount: 0,
        resolvedEventCount: 0,
        maxBeatDurationSec: 0,
      },
      issues: parsed.error.issues.map((issue) => ({
        severity: "ERROR",
        ruleId: "SCHEMA_INVALID",
        startSec: 0,
        endSec: 0,
        message: `${issue.path.join(".") || "shotSheet"}: ${issue.message}`,
        suggestedAction: "Fix ShotSheet field to conform to ShotSheetSchema v2.0.0.",
      })),
    };
  }

  const sheet: ShotSheet = parsed.data;
  const fps = sheet.meta.fps;
  const totalFrames = sheet.meta.durationFrames;
  const durationSec = Number((totalFrames / fps).toFixed(2));
  const maxDurationSec = options.maxDurationSec ?? 180;
  const issues: StoryValidationIssue[] = [];

  // 1. Duration scope guard (Engine 2 targets <= 3 min by default)
  if (durationSec > maxDurationSec) {
    issues.push({
      severity: "ERROR",
      ruleId: "DURATION_LIMIT",
      startSec: 0,
      endSec: durationSec,
      message: `ShotSheet duration ${durationSec}s exceeds Engine 2 limit of ${maxDurationSec}s.`,
      suggestedAction: `Split story into episodes <= ${maxDurationSec}s or raise maxDurationSec explicitly.`,
    });
  }

  // 2. Continuous timeline coverage [0, totalFrames)
  const sortedBeats = [...sheet.beats].sort((a, b) => a.startFrame - b.startFrame);
  let maxBeatDurationSec = 0;
  let coveredEnd = 0;
  if (sortedBeats[0].startFrame > 0) {
    issues.push({
      severity: "ERROR",
      ruleId: "TIMELINE_COVERAGE",
      startSec: 0,
      endSec: roundSec(sortedBeats[0].startFrame, fps),
      message: `Uncovered gap at start of story timeline: frames [0, ${sortedBeats[0].startFrame}).`,
      suggestedAction: "Set the first beat startFrame to 0.",
    });
  }

  for (let i = 0; i < sortedBeats.length; i++) {
    const beat = sortedBeats[i];
    const beatDurSec = Number(((beat.endFrame - beat.startFrame) / fps).toFixed(2));
    if (beatDurSec > maxBeatDurationSec) {
      maxBeatDurationSec = beatDurSec;
    }
    if (i > 0 && beat.startFrame > coveredEnd) {
      issues.push({
        severity: "ERROR",
        ruleId: "TIMELINE_COVERAGE",
        startSec: roundSec(coveredEnd, fps),
        endSec: roundSec(beat.startFrame, fps),
        message: `Uncovered gap [${coveredEnd}, ${beat.startFrame}) between '${sortedBeats[i - 1].id}' and '${beat.id}'.`,
        suggestedAction: `Align '${beat.id}'.startFrame to ${coveredEnd} or extend '${sortedBeats[i - 1].id}'.endFrame to ${beat.startFrame}.`,
      });
    } else if (i > 0 && beat.startFrame < coveredEnd) {
      issues.push({
        severity: "ERROR",
        ruleId: "TIMELINE_OVERLAP",
        startSec: roundSec(beat.startFrame, fps),
        endSec: roundSec(Math.min(coveredEnd, beat.endFrame), fps),
        message: `Overlapping beats [${beat.startFrame}, ${Math.min(coveredEnd, beat.endFrame)}) between '${sortedBeats[i - 1].id}' and '${beat.id}'.`,
        suggestedAction: `Align '${beat.id}'.startFrame to ${coveredEnd} or shorten '${sortedBeats[i - 1].id}'.endFrame to ${beat.startFrame}.`,
      });
    }
    if (beat.endFrame > coveredEnd) {
      coveredEnd = beat.endFrame;
    }
  }

  if (coveredEnd < totalFrames) {
    issues.push({
      severity: "ERROR",
      ruleId: "TIMELINE_COVERAGE",
      startSec: roundSec(coveredEnd, fps),
      endSec: roundSec(totalFrames, fps),
      message: `Uncovered gap at end of story timeline: frames [${coveredEnd}, ${totalFrames}).`,
      suggestedAction: `Extend final beat endFrame to ${totalFrames}.`,
    });
  }

  // 3. Asset registry verification (global / series / localAssets)
  const localAssets = sheet.localAssets;
  if (sheet.hudSkin && !isKnownStoryAssetId("hud", sheet.hudSkin, localAssets)) {
    issues.push({
      severity: "ERROR",
      ruleId: "ASSET_REGISTRY_MISSING",
      startSec: 0,
      endSec: durationSec,
      message: `HUD skin '${sheet.hudSkin}' is not registered in the Story asset registry.`,
      suggestedAction: "Use a registered HUD skin ('bunker-hud', 'explainer-hud', 'none') or add it to localAssets.",
    });
  }

  let eventCount = 0;
  let resolvedEventCount = 0;

  for (let i = 0; i < sortedBeats.length; i++) {
    const beat = sortedBeats[i];
    const bStart = roundSec(beat.startFrame, fps);
    const bEnd = roundSec(beat.endFrame, fps);

    if (!isKnownStoryAssetId("scene", beat.sceneComponentId, localAssets)) {
      issues.push({
        severity: "ERROR",
        ruleId: "ASSET_REGISTRY_MISSING",
        startSec: bStart,
        endSec: bEnd,
        message: `Scene component '${beat.sceneComponentId}' in beat '${beat.id}' is not registered.`,
        suggestedAction: "Register the scene in registry.ts or list it in shotSheet.localAssets.",
      });
    }

    for (let a = 0; a < beat.actors.length; a++) {
      const actor = beat.actors[a];
      if (!isKnownStoryAssetId("actor", actor.componentId, localAssets)) {
        issues.push({
          severity: "ERROR",
          ruleId: "ASSET_REGISTRY_MISSING",
          startSec: bStart,
          endSec: bEnd,
          message: `Actor component '${actor.componentId}' ('${actor.id}') in beat '${beat.id}' is not registered.`,
          suggestedAction: "Register the actor component or add it to shotSheet.localAssets.",
        });
      }
    }

    for (let p = 0; p < beat.props.length; p++) {
      const prop = beat.props[p];
      if (!isKnownStoryAssetId("prop", prop.componentId, localAssets)) {
        issues.push({
          severity: "ERROR",
          ruleId: "ASSET_REGISTRY_MISSING",
          startSec: bStart,
          endSec: bEnd,
          message: `Prop component '${prop.componentId}' ('${prop.id}') in beat '${beat.id}' is not registered.`,
          suggestedAction: "Register the prop component or add it to shotSheet.localAssets.",
        });
      }
    }

    // 4. Verify HUD patch shape
    if (beat.hudPatch !== undefined) {
      if (beat.hudPatch === null || Array.isArray(beat.hudPatch) || typeof beat.hudPatch !== "object") {
        issues.push({
          severity: "ERROR",
          ruleId: "HUD_PATCH_INVALID",
          startSec: bStart,
          endSec: bEnd,
          message: `Beat '${beat.id}' hudPatch must be a plain key-value object.`,
          suggestedAction: "Use { power: '41%', alert: 'AMBER' } shape.",
        });
      }
    }

    // 5. Verify SFX assets (static cues + event sfx)
    for (let s = 0; s < beat.sfxCues.length; s++) {
      const cue = beat.sfxCues[s];
      if (!isKnownSfx(cue.assetId, options.knownSfxAssets)) {
        issues.push({
          severity: "ERROR",
          ruleId: "SFX_ASSET_UNKNOWN",
          startSec: roundSec(beat.startFrame + cue.frameOffset, fps),
          endSec: roundSec(beat.startFrame + cue.frameOffset, fps),
          message: `Unknown SFX assetId '${cue.assetId}' in beat '${beat.id}'.`,
          suggestedAction: `Use one of: ${BUILTIN_SFX_ASSET_IDS.join(", ")}.`,
        });
      }
    }

    // 6. Verify lighting.blackoutAt and intra-beat events resolve cleanly and unambiguously
    if (beat.lighting && beat.lighting.blackoutAt !== undefined && options.telemetry) {
      const amb = checkAmbiguousTokenTrigger(
        beat.lighting.blackoutAt,
        beat,
        options.telemetry
      );
      if (amb) {
        issues.push({
          severity: "ERROR",
          ruleId: "TRIGGER_AMBIGUOUS",
          startSec: bStart,
          endSec: bEnd,
          message: `Beat '${beat.id}' lighting.blackoutAt token '${amb.token}' matches ${amb.matchCount} words without an explicit #<n> occurrence.`,
          suggestedAction: `Use 'word:${amb.token}#1'..'word:${amb.token}#${amb.matchCount}' or an exact wordId.`,
        });
      }
      const bRes = resolveStoryTriggerFrame(
        beat.lighting.blackoutAt,
        beat,
        options.telemetry,
        totalFrames
      );
      if (!bRes.resolved) {
        issues.push({
          severity: "ERROR",
          ruleId: "TRIGGER_UNRESOLVED",
          startSec: bStart,
          endSec: bEnd,
          message: `Beat '${beat.id}' lighting.blackoutAt trigger could not resolve against telemetry.`,
          suggestedAction: "Verify wordId or word:<token>#<n> exists within this beat's frame window.",
        });
      }
    }

    for (let e = 0; e < beat.events.length; e++) {
      const ev = beat.events[e];
      eventCount += 1;
      if (options.telemetry) {
        const amb = checkAmbiguousTokenTrigger(
          ev.trigger,
          beat,
          options.telemetry
        );
        if (amb) {
          issues.push({
            severity: "ERROR",
            ruleId: "TRIGGER_AMBIGUOUS",
            startSec: bStart,
            endSec: bEnd,
            message: `Event '${ev.id}' in beat '${beat.id}' uses ambiguous token '${amb.token}' (${amb.matchCount} matches) without #<n>.`,
            suggestedAction: `Use 'word:${amb.token}#1'..'word:${amb.token}#${amb.matchCount}' or an exact wordId.`,
          });
        }
        const res = resolveStoryTriggerFrame(
          ev.trigger,
          beat,
          options.telemetry,
          totalFrames
        );
        if (res.resolved) {
          resolvedEventCount += 1;
        } else {
          issues.push({
            severity: "ERROR",
            ruleId: "TRIGGER_UNRESOLVED",
            startSec: bStart,
            endSec: bEnd,
            message: `Event '${ev.id}' in beat '${beat.id}' failed to resolve trigger ${JSON.stringify(ev.trigger)}.`,
            suggestedAction: "Check token spelling, occurrence index, or wordId in studio_telemetry.json.",
          });
        }
      } else if (typeof ev.trigger === "number") {
        resolvedEventCount += 1;
      }

      if (ev.action === "sfx" && typeof ev.payload.assetId === "string") {
        if (!isKnownSfx(ev.payload.assetId, options.knownSfxAssets)) {
          issues.push({
            severity: "ERROR",
            ruleId: "SFX_ASSET_UNKNOWN",
            startSec: bStart,
            endSec: bEnd,
            message: `Event '${ev.id}' references unknown SFX assetId '${ev.payload.assetId}'.`,
            suggestedAction: `Use one of: ${BUILTIN_SFX_ASSET_IDS.join(", ")}.`,
          });
        }
      }
    }
  }

  // 7. Optional telemetry bounds check
  if (options.telemetry) {
    const tel = options.telemetry;
    if (Math.round(tel.source.fps) !== fps) {
      issues.push({
        severity: "WARN",
        ruleId: "TELEMETRY_BOUNDS",
        startSec: 0,
        endSec: durationSec,
        message: `Telemetry FPS (${tel.source.fps}) differs from ShotSheet FPS (${fps}).`,
        suggestedAction: "Align meta.fps with telemetry.source.fps.",
      });
    }
    for (let c = 0; c < tel.captions.length; c++) {
      const cap = tel.captions[c];
      if (cap.endFrame > totalFrames || cap.startFrame < 0) {
        issues.push({
          severity: "ERROR",
          ruleId: "TELEMETRY_BOUNDS",
          startSec: roundSec(Math.max(0, cap.startFrame), fps),
          endSec: roundSec(Math.max(0, cap.endFrame), fps),
          message: `Caption #${cap.id} frame span [${cap.startFrame}, ${cap.endFrame}] exceeds ShotSheet duration ${totalFrames}.`,
          suggestedAction: "Align meta.durationFrames to telemetry.audioEnvelope.frameCount.",
        });
      }
    }
  }

  const errorCount = issues.filter((i) => i.severity === "ERROR").length;
  const warnCount = issues.filter((i) => i.severity === "WARN").length;
  const score = Math.max(0, Math.min(100, 100 - errorCount * 25 - warnCount * 5));

  return {
    verdict: errorCount === 0 ? "PASS" : "FAIL",
    score,
    metrics: {
      beatCount: sortedBeats.length,
      durationSec,
      eventCount,
      resolvedEventCount,
      maxBeatDurationSec,
    },
    issues,
  };
}
