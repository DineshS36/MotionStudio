import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { validateTelemetry } from "../../pipeline";
import {
  parseWordTriggerString,
  resolveBeatTimeline,
  resolveHudStateAtFrame,
  resolveStoryTriggerFrame,
} from "../core/beatResolver";
import {
  BUNKER_MOCK_TELEMETRY,
  BUNKER_SLICE_16X9,
  BUNKER_SLICE_9X16,
} from "../episodes/bunker-slice-01";
import {
  SeriesManifestSchema,
  ShotSheet,
  ShotSheetSchema,
} from "../schema/shotSheet.schema";
import { validateShotSheet } from "./storyValidator";

function testSeriesManifestAndBunkerSlicesPass(): void {
  const seriesPath = path.resolve(
    __dirname,
    "../series/bunker-rules/series-manifest.json"
  );
  const seriesRaw = JSON.parse(fs.readFileSync(seriesPath, "utf8"));
  const seriesParsed = SeriesManifestSchema.safeParse(seriesRaw);
  assert.strictEqual(
    seriesParsed.success,
    true,
    "bunker-rules series-manifest.json must pass SeriesManifestSchema"
  );

  assert.strictEqual(ShotSheetSchema.safeParse(BUNKER_SLICE_9X16).success, true);
  assert.strictEqual(ShotSheetSchema.safeParse(BUNKER_SLICE_16X9).success, true);

  const report9 = validateShotSheet(BUNKER_SLICE_9X16, {
    telemetry: BUNKER_MOCK_TELEMETRY,
  });
  assert.strictEqual(
    report9.verdict,
    "PASS",
    `9:16 bunker slice failed: ${JSON.stringify(report9.issues)}`
  );
  assert.strictEqual(report9.score, 100);
  assert.strictEqual(report9.metrics.beatCount, 3);
  assert.strictEqual(report9.metrics.eventCount, report9.metrics.resolvedEventCount);
  assert.ok(report9.metrics.maxBeatDurationSec >= 5.0);

  const report16 = validateShotSheet(BUNKER_SLICE_16X9, {
    telemetry: BUNKER_MOCK_TELEMETRY,
  });
  assert.strictEqual(
    report16.verdict,
    "PASS",
    `16:9 bunker slice failed: ${JSON.stringify(report16.issues)}`
  );
  assert.strictEqual(report16.score, 100);
}

function testNoOrangeBanAndNoFlatStretchLimitInEngine2(): void {
  const tenseHorrorSheet: ShotSheet = {
    ...BUNKER_SLICE_16X9,
    palette: {
      ...BUNKER_SLICE_16X9.palette,
      primary: "#FF6B00", // Horror/sodium orange explicitly allowed in Engine 2
      alert: "#F97316",
      danger: "#EF4444",
    },
    meta: {
      ...BUNKER_SLICE_16X9.meta,
      projectId: "tension-hold-10s",
      durationFrames: 300,
    },
    beats: [
      {
        ...BUNKER_SLICE_16X9.beats[0],
        id: "ten-sec-hold",
        startFrame: 0,
        endFrame: 300, // 10.0s uninterrupted dread hold
        events: [],
        lighting: {
          mood: "amber-alert",
          cones: [],
          cctv: true,
          scanlineOpacity: 0.12,
          vignette: 0.75,
          grainOpacity: 0.08,
          flickerIntensity: 0.35,
          blackoutDurationFrames: 10,
        },
      },
    ],
  };

  const report = validateShotSheet(tenseHorrorSheet);
  assert.strictEqual(
    report.verdict,
    "PASS",
    `Horror orange + 10s hold must pass Engine 2 validator: ${JSON.stringify(report.issues)}`
  );
  assert.strictEqual(report.metrics.maxBeatDurationSec, 10);
}

function testBeatResolverAndPersistentHudStateMachine(): void {
  const parsed = parseWordTriggerString("word:amber#1");
  assert.ok(
    parsed &&
      parsed.kind === "wordToken" &&
      parsed.token === "amber" &&
      parsed.occurrence === 1 &&
      parsed.explicitOccurrence === true
  );
  const parsedNoOcc = parseWordTriggerString("word:amber");
  assert.ok(parsedNoOcc && parsedNoOcc.explicitOccurrence === false);
  const parsedOffset = parseWordTriggerString("word:red#1+100ms");
  assert.ok(parsedOffset && parsedOffset.offsetMs === 100);
  const parsedId = parseWordTriggerString("w_0013");
  assert.ok(parsedId && parsedId.kind === "wordId" && parsedId.wordId === "w_0013");

  const tel = validateTelemetry(BUNKER_MOCK_TELEMETRY);
  const resolved = resolveBeatTimeline(BUNKER_SLICE_9X16, tel);
  assert.strictEqual(resolved.length, 3);

  // "amber," starts at frame 212 in mockTelemetry.json
  const amberEvent = resolved[1].events.find((e) => e.id === "amber-hit-sfx");
  assert.ok(amberEvent && amberEvent.resolved && amberEvent.frame === 212);

  // "stops," starts at frame 372 -> blackoutAt resolves to 372
  assert.strictEqual(resolved[2].blackoutFrame, 372);

  // Verify wordId lookup directly
  const byId = resolveStoryTriggerFrame("w_0020", resolved[2].beat, tel, 450);
  assert.strictEqual(byId.resolved, true);
  assert.strictEqual(byId.frame, 336); // "red"

  // Persistent HUD state across scrubs (non-sequential random access)
  const hudStart = resolveHudStateAtFrame(BUNKER_SLICE_9X16, resolved, 10);
  assert.strictEqual(hudStart.alert, "NOMINAL");
  assert.strictEqual(hudStart.power, "82%");

  const hudBeat2 = resolveHudStateAtFrame(BUNKER_SLICE_9X16, resolved, 150);
  assert.strictEqual(hudBeat2.alert, "AMBER ALERT");
  assert.strictEqual(hudBeat2.power, "41%");
  assert.strictEqual(hudBeat2.sector, "SECTOR 04"); // preserved from hudInit

  const hudEnd = resolveHudStateAtFrame(BUNKER_SLICE_9X16, resolved, 430);
  assert.strictEqual(hudEnd.alert, "LOCKDOWN");
  assert.strictEqual(hudEnd.power, "06%"); // patched on word:run#1 (frame 420)
  assert.strictEqual(hudEnd.rule, "RUN → SURFACE EXIT");

  // Re-scrubbing back to beat 1 must still yield NOMINAL (pure deterministic state)
  const hudRewind = resolveHudStateAtFrame(BUNKER_SLICE_9X16, resolved, 20);
  assert.strictEqual(hudRewind.alert, "NOMINAL");
  assert.strictEqual(hudRewind.power, "82%");
}

function testValidatorCatchesEngineeringErrors(): void {
  const broken: ShotSheet = {
    ...BUNKER_SLICE_9X16,
    meta: {
      ...BUNKER_SLICE_9X16.meta,
      durationFrames: 6000, // 200s > 180s limit
    },
    hudSkin: "nonexistent-hud",
    beats: [
      {
        ...BUNKER_SLICE_9X16.beats[0],
        startFrame: 10, // start gap
        endFrame: 120,
        sceneComponentId: "missing/scene",
        actors: [
          {
            id: "a1",
            componentId: "missing/actor",
            x: 0.5,
            y: 0.7,
            scale: 1,
            flipX: false,
            pose: "idle",
            gaze: "center",
            opacity: 1,
          },
        ],
        events: [
          {
            id: "bad-token",
            trigger: "word:ghosttoken#1",
            action: "sfx",
            payload: { assetId: "unknown-sfx-file" },
          },
        ],
      },
    ],
  };

  const report = validateShotSheet(broken, { telemetry: BUNKER_MOCK_TELEMETRY });
  assert.strictEqual(report.verdict, "FAIL");
  const ruleIds = new Set(report.issues.map((i) => i.ruleId));
  assert.ok(ruleIds.has("DURATION_LIMIT"), "Expected DURATION_LIMIT");
  assert.ok(ruleIds.has("TIMELINE_COVERAGE"), "Expected TIMELINE_COVERAGE");
  assert.ok(ruleIds.has("ASSET_REGISTRY_MISSING"), "Expected ASSET_REGISTRY_MISSING");
  assert.ok(ruleIds.has("TRIGGER_UNRESOLVED"), "Expected TRIGGER_UNRESOLVED");
  assert.ok(ruleIds.has("SFX_ASSET_UNKNOWN"), "Expected SFX_ASSET_UNKNOWN");
}

function testOverlapAmbiguousTokenAndAdditiveFeatures(): void {
  // 1. Default ambientBedVolume should be calibrated to 0.07
  const defaultsParsed = ShotSheetSchema.parse({
    schemaVersion: "2.0.0",
    meta: {
      projectId: "defaults-check",
      title: "Defaults",
      format: "shorts-9x16",
      aspectRatio: "9:16",
      durationFrames: 90,
    },
    palette: BUNKER_SLICE_9X16.palette,
    beats: [
      {
        id: "b1",
        startFrame: 0,
        endFrame: 90,
        sceneComponentId: "global/void-stage",
        blackoutFrames: 6,
        captionOverride: { showCaptions: false },
        events: [
          {
            id: "flicker-1",
            trigger: 15,
            action: "light-flicker",
            payload: { intensity: 0.7, durationFrames: 12 },
          },
        ],
      },
    ],
  });
  assert.strictEqual(defaultsParsed.inputs.ambientBedVolume, 0.07);
  assert.strictEqual(defaultsParsed.beats[0].blackoutFrames, 6);
  assert.strictEqual(defaultsParsed.beats[0].captionOverride?.showCaptions, false);

  // 2. Beat overlap check
  const overlapped: ShotSheet = {
    ...BUNKER_SLICE_9X16,
    beats: [
      { ...BUNKER_SLICE_9X16.beats[0], startFrame: 0, endFrame: 160 },
      { ...BUNKER_SLICE_9X16.beats[1], startFrame: 135, endFrame: 285 },
      { ...BUNKER_SLICE_9X16.beats[2], startFrame: 285, endFrame: 450 },
    ],
  };
  const overlapReport = validateShotSheet(overlapped);
  assert.strictEqual(overlapReport.verdict, "FAIL");
  assert.ok(
    overlapReport.issues.some((i) => i.ruleId === "TIMELINE_OVERLAP"),
    "Expected TIMELINE_OVERLAP for overlapping beats"
  );

  // 3. Ambiguous repeated token without #<n> fails (even across punctuation), explicit #2 passes
  const dupTelemetry = validateTelemetry({
    ...BUNKER_MOCK_TELEMETRY,
    words: [
      ...BUNKER_MOCK_TELEMETRY.words,
      {
        ...BUNKER_MOCK_TELEMETRY.words[11], // duplicate "amber," inside beat 2 [135, 285]
        id: BUNKER_MOCK_TELEMETRY.words.length,
        wordId: "w_0099",
        text: "amber,",
        startMs: 8200,
        endMs: 8500,
        startFrame: 246,
        endFrame: 255,
      },
    ],
  });
  const mixedPunctTelemetry = validateTelemetry({
    ...BUNKER_MOCK_TELEMETRY,
    words: [
      ...BUNKER_MOCK_TELEMETRY.words,
      {
        ...BUNKER_MOCK_TELEMETRY.words[11],
        id: BUNKER_MOCK_TELEMETRY.words.length,
        wordId: "w_0100",
        text: "amber",
        startMs: 8200,
        endMs: 8500,
        startFrame: 246,
        endFrame: 255,
      },
    ],
  });
  const ambiguousSheet: ShotSheet = {
    ...BUNKER_SLICE_9X16,
    beats: [
      BUNKER_SLICE_9X16.beats[0],
      {
        ...BUNKER_SLICE_9X16.beats[1],
        events: [
          {
            id: "amb-ev",
            trigger: "word:amber", // omitted #<n>
            action: "light-flicker",
            payload: { intensity: 0.7 },
          },
        ],
      },
      BUNKER_SLICE_9X16.beats[2],
    ],
  };
  const ambReport = validateShotSheet(ambiguousSheet, { telemetry: dupTelemetry });
  assert.strictEqual(ambReport.verdict, "FAIL");
  assert.ok(
    ambReport.issues.some((i) => i.ruleId === "TRIGGER_AMBIGUOUS"),
    "Expected TRIGGER_AMBIGUOUS when repeated token omits #<n>"
  );
  const ambPunctReport = validateShotSheet(ambiguousSheet, { telemetry: mixedPunctTelemetry });
  assert.strictEqual(ambPunctReport.verdict, "FAIL");
  assert.ok(
    ambPunctReport.issues.some((i) => i.ruleId === "TRIGGER_AMBIGUOUS"),
    "Expected TRIGGER_AMBIGUOUS even when punctuation differs ('amber,' vs 'amber')"
  );

  const disambiguatedSheet: ShotSheet = {
    ...ambiguousSheet,
    beats: [
      ambiguousSheet.beats[0],
      {
        ...ambiguousSheet.beats[1],
        events: [
          {
            id: "ok-ev",
            trigger: "word:amber#2",
            action: "light-flicker",
            payload: { intensity: 0.7 },
          },
        ],
      },
      ambiguousSheet.beats[2],
    ],
  };
  const okReport = validateShotSheet(disambiguatedSheet, { telemetry: dupTelemetry });
  assert.strictEqual(
    okReport.verdict,
    "PASS",
    `Expected explicit #2 to pass, got: ${JSON.stringify(okReport.issues)}`
  );
}

export function runStoryTests(): void {
  const tests: Array<[string, () => void]> = [
    ["testSeriesManifestAndBunkerSlicesPass", testSeriesManifestAndBunkerSlicesPass],
    ["testNoOrangeBanAndNoFlatStretchLimitInEngine2", testNoOrangeBanAndNoFlatStretchLimitInEngine2],
    ["testBeatResolverAndPersistentHudStateMachine", testBeatResolverAndPersistentHudStateMachine],
    ["testValidatorCatchesEngineeringErrors", testValidatorCatchesEngineeringErrors],
    ["testOverlapAmbiguousTokenAndAdditiveFeatures", testOverlapAmbiguousTokenAndAdditiveFeatures],
  ];

  for (const [name, fn] of tests) {
    fn();
    console.log(`  PASS ${name}`);
  }
  console.log(`Engine 2 Story Test Suite: ${tests.length}/${tests.length} passed.`);
}

runStoryTests();
