import assert from "node:assert";
import { STUDIO_TELEMETRY_SCHEMA_VERSION, StudioTelemetry } from "../../pipeline";
import { compileDagLayout } from "../assets/diagramCompiler";
import { sanitizeSvg } from "../assets/svgSanitizer";
import { evaluateMotionCritic } from "./motionCritic";
import { DEMO_MANIFEST_16X9 } from "../examples/demoManifest.16x9";
import { DEMO_MANIFEST_9X16 } from "../examples/demoManifest.9x16";
import {
  SCENE_MANIFEST_SCHEMA_VERSION,
  SceneManifest,
  SceneManifestSchema,
} from "../schema/sceneManifest.schema";
import { checkRectCollisions, resolveLayout } from "../spatial/layoutSolver";

function testSchemaValidation(): void {
  const res9 = SceneManifestSchema.safeParse(DEMO_MANIFEST_9X16);
  assert.strictEqual(res9.success, true, "DEMO_MANIFEST_9X16 must pass Zod v4 schema");

  const res16 = SceneManifestSchema.safeParse(DEMO_MANIFEST_16X9);
  assert.strictEqual(res16.success, true, "DEMO_MANIFEST_16X9 must pass Zod v4 schema");
}

function testSpatialSolverDualAspect(): void {
  const layout9 = resolveLayout({
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    platformTarget: "ig-reels",
    mode: "hybrid",
    captionsEnabled: true,
  });

  const layout16 = resolveLayout({
    width: 1920,
    height: 1080,
    aspectRatio: "16:9",
    platformTarget: "yt-long",
    mode: "hybrid",
    captionsEnabled: true,
  });

  // In 9:16 left-split flips to vertical top stage, right-split stacks below
  assert.ok(layout9.slots["left-split"].y < layout9.slots["right-split"].y);
  // In 16:9 left-split sits left of right-split
  assert.ok(
    layout16.slots["left-split"].x + layout16.slots["left-split"].width <=
      layout16.slots["right-split"].x
  );

  // Verify solved slots never collide with platform exclusions or caption safe zone
  const blockers9 = [
    ...layout9.exclusions.map((e) => ({ id: e.id, rect: e.rect })),
    { id: "caption-safe", rect: layout9.captionRect },
  ];
  const cols9 = checkRectCollisions(
    [
      { id: "top-stage", rect: layout9.slots["top-stage"] },
      { id: "bottom-stage", rect: layout9.slots["bottom-stage"] },
      { id: "left-split", rect: layout9.slots["left-split"] },
      { id: "right-split", rect: layout9.slots["right-split"] },
      { id: "center-stage", rect: layout9.slots["center-stage"] },
      { id: "floating-tl", rect: layout9.slots["floating-tl"] },
      { id: "floating-tr", rect: layout9.slots["floating-tr"] },
      { id: "auto-avoid-face", rect: layout9.slots["auto-avoid-face"] },
    ],
    blockers9
  );
  assert.strictEqual(cols9.length, 0, `Unexpected 9:16 collisions: ${JSON.stringify(cols9)}`);

  // Verify 9:16 horizontal symmetry (dead-centered at width / 2 = 540px)
  const centerX = (r: { x: number; width: number }) => r.x + r.width / 2;
  assert.strictEqual(centerX(layout9.slots["top-stage"]), 540);
  assert.strictEqual(centerX(layout9.slots["bottom-stage"]), 540);
  assert.strictEqual(centerX(layout9.slots["center-stage"]), 540);
  assert.strictEqual(centerX(layout9.captionRect), 540);
  assert.strictEqual(layout9.slots["center-stage"].x, 130);
  assert.strictEqual(layout9.slots["center-stage"].width, 820);
  assert.strictEqual(layout9.captionRect.x, 130);
  assert.strictEqual(layout9.captionRect.width, 820);

  // Verify yt-shorts 9:16 symmetry & zero collisions
  const layoutYts = resolveLayout({
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    platformTarget: "yt-shorts",
    mode: "hybrid",
    captionsEnabled: true,
  });
  const colsYts = checkRectCollisions(
    [
      { id: "top-stage", rect: layoutYts.slots["top-stage"] },
      { id: "bottom-stage", rect: layoutYts.slots["bottom-stage"] },
      { id: "center-stage", rect: layoutYts.slots["center-stage"] },
    ],
    [
      ...layoutYts.exclusions.map((e) => ({ id: e.id, rect: e.rect })),
      { id: "caption-safe", rect: layoutYts.captionRect },
    ]
  );
  assert.strictEqual(colsYts.length, 0, `Unexpected yt-shorts collisions: ${JSON.stringify(colsYts)}`);
  assert.strictEqual(centerX(layoutYts.slots["bottom-stage"]), 540);
  assert.strictEqual(centerX(layoutYts.slots["center-stage"]), 540);
  assert.strictEqual(centerX(layoutYts.captionRect), 540);
}

function testSvgSanitizerAndDagCompiler(): void {
  const safeSvg = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="32" stroke="#00F0FF" fill="none" /></svg>`;
  const safeRes = sanitizeSvg(safeSvg);
  assert.strictEqual(safeRes.valid, true);
  assert.strictEqual(safeRes.primitiveCount, 1);

  const unsafeScript = `<svg viewBox="0 0 100 100"><script>alert(1)</script><rect x="0" y="0" width="10" height="10" fill="#FF6B00" /></svg>`;
  const unsafeRes = sanitizeSvg(unsafeScript);
  assert.strictEqual(unsafeRes.valid, false);
  assert.ok(unsafeRes.errors.some((e) => e.indexOf("<script>") !== -1));
  assert.ok(unsafeRes.errors.some((e) => e.indexOf("Banned orange") !== -1));

  const dag = compileDagLayout({
    nodes: [
      { id: "a", label: "In" },
      { id: "b", label: "Mid" },
      { id: "c", label: "Out" },
    ],
    edges: [
      { from: "a", to: "b" },
      { from: "b", to: "c" },
    ],
    direction: "horizontal",
    width: 800,
    height: 400,
  });
  assert.strictEqual(dag.nodes.length, 3);
  assert.strictEqual(dag.edges.length, 2);
  assert.ok(dag.nodes[0].x < dag.nodes[1].x && dag.nodes[1].x < dag.nodes[2].x);
}

function testCriticPassesDemoManifests(): void {
  const r9 = evaluateMotionCritic(DEMO_MANIFEST_9X16);
  assert.strictEqual(r9.verdict, "PASS", `9:16 failed: ${JSON.stringify(r9.fixList)}`);
  assert.strictEqual(r9.metrics.collisionCount, 0);
  assert.ok(r9.score >= 95, `Expected score >= 95, got ${r9.score}`);

  const r16 = evaluateMotionCritic(DEMO_MANIFEST_16X9);
  assert.strictEqual(r16.verdict, "PASS", `16:9 failed: ${JSON.stringify(r16.fixList)}`);
  assert.strictEqual(r16.metrics.collisionCount, 0);
  assert.ok(r16.score >= 95, `Expected score >= 95, got ${r16.score}`);
}

function testCriticCatchesFlawedManifest(): void {
  const flawedManifest: SceneManifest = {
    schemaVersion: SCENE_MANIFEST_SCHEMA_VERSION,
    meta: {
      projectId: "flawed-test",
      title: "Deliberately Broken Manifest",
      mode: "hybrid",
      aspectRatio: "9:16",
      platformTarget: "ig-reels",
      fps: 30,
      durationFrames: 180,
    },
    inputs: {
      ambientBedVolume: 0.2,
    },
    theme: {
      preset: "cyber-obsidian",
      accentOverride: "#FF6B00", // Banned orange hex
    },
    captions: {
      enabled: true,
      style: "kinetic-pop",
      maxWordsPerBeat: 4,
    },
    scenes: [
      {
        id: "broken-scene",
        startFrame: 0,
        endFrame: 180,
        background: { mode: "cyber-grid", blurPx: 14, vignette: 0.6 },
        camera: { motion: "static", intensity: 1, reactToAudioEnergy: false },
        transitionIn: "hard-cut",
        sfxCues: [{ frameOffset: 0, assetId: "impact-sub", volume: 0.85 }],
        layers: [
          {
            id: "delayed-ig-rail-widget",
            skill: "fx-glass-widgets",
            zPlane: "HUD_PLANE",
            placementIntent: "floating-tr",
            // Collides directly with IG right rail (x: 0.84..1.0, y: 0.45..0.85)
            customRect: { x: 0.82, y: 0.5, width: 0.16, height: 0.22 },
            enterFrameOffset: 60, // 2.0s delayed hook -> triggers HOOK_VELOCITY (> 1.2s) AND leaves a 3.4s+ flat stretch after!
            props: {
              layout: "column",
              widgets: [
                {
                  label: "BAD ACCENT",
                  value: 99,
                  prefix: "",
                  suffix: "%",
                  decimals: 0,
                  accent: "#F97316",
                },
              ],
            },
          },
          {
            id: "unsafe-svg-layer",
            skill: "fx-svg-diagram",
            zPlane: "MID_PLANE",
            placementIntent: "center-stage",
            enterFrameOffset: 162, // 162 - 60 = 102 frames = 3.4s flat stretch!
            props: {
              kind: "custom-svg",
              direction: "horizontal",
              nodes: [],
              edges: [],
              chartData: [],
              customSvg: `<svg viewBox="0 0 100 100"><script>evil()</script><circle cx="50" cy="50" r="20" fill="#00F0FF" /></svg>`,
            },
          },
        ],
      },
    ],
  };

  const report = evaluateMotionCritic(flawedManifest);
  assert.strictEqual(report.verdict, "FAIL");
  assert.ok(report.metrics.hookFirstBeatSec === 2.0);
  assert.ok(report.metrics.maxFlatStretchSec >= 3.4);
  assert.ok(report.metrics.collisionCount >= 1);

  const rules = new Set(report.fixList.map((f) => f.ruleId));
  assert.ok(rules.has("HOOK_VELOCITY"), "Missing HOOK_VELOCITY failure");
  assert.ok(rules.has("FLAT_STRETCH"), "Missing FLAT_STRETCH failure");
  assert.ok(rules.has("SPATIAL_COLLISION"), "Missing SPATIAL_COLLISION failure");
  assert.ok(rules.has("BRAND_AND_SVG_GUARD"), "Missing BRAND_AND_SVG_GUARD failure");
  assert.ok(
    report.fixList.some(
      (f) => f.ruleId === "SPATIAL_COLLISION" && f.message.indexOf("ig-right-rail") !== -1
    ),
    "Expected explicit ig-right-rail collision message"
  );
}

function testBgPlaneDoesNotSatisfyFlatStretch(): void {
  const bgFillerManifest: SceneManifest = {
    schemaVersion: SCENE_MANIFEST_SCHEMA_VERSION,
    meta: {
      projectId: "bg-plane-loophole-test",
      title: "BG_PLANE Flat Stretch Loophole Regression",
      mode: "pure-motion",
      aspectRatio: "9:16",
      platformTarget: "ig-reels",
      fps: 30,
      durationFrames: 135,
    },
    inputs: {
      ambientBedVolume: 0.07,
    },
    theme: {
      preset: "cyber-obsidian",
    },
    captions: {
      enabled: true,
      style: "kinetic-pop",
      maxWordsPerBeat: 4,
    },
    scenes: [
      {
        id: "scene-with-bg-fillers",
        startFrame: 0,
        endFrame: 135,
        background: { mode: "cyber-grid", blurPx: 14, vignette: 0.6 },
        camera: { motion: "slow-push", intensity: 1, reactToAudioEnergy: false },
        transitionIn: "hard-cut",
        sfxCues: [{ frameOffset: 0, assetId: "riser-swoosh", volume: 0.8 }],
        layers: [
          {
            id: "real-hud-start",
            skill: "fx-glass-widgets",
            zPlane: "HUD_PLANE",
            placementIntent: "top-stage",
            enterFrameOffset: 0,
            props: {
              layout: "row",
              widgets: [
                {
                  label: "REAL BEAT",
                  value: 1,
                  prefix: "",
                  suffix: "",
                  decimals: 0,
                  accent: "#00F0FF",
                },
              ],
            },
          },
          {
            id: "fake-bg-filler-1",
            skill: "fx-svg-diagram",
            zPlane: "BG_PLANE",
            placementIntent: "full-bleed",
            enterFrameOffset: 45,
            props: {
              kind: "custom-svg",
              direction: "horizontal",
              nodes: [],
              edges: [],
              chartData: [],
              customSvg: `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" stroke="#00F0FF" fill="none" /></svg>`,
            },
          },
          {
            id: "fake-bg-filler-2",
            skill: "fx-svg-diagram",
            zPlane: "BG_PLANE",
            placementIntent: "full-bleed",
            enterFrameOffset: 90,
            props: {
              kind: "custom-svg",
              direction: "horizontal",
              nodes: [],
              edges: [],
              chartData: [],
              customSvg: `<svg viewBox="0 0 100 100"><rect x="10" y="10" width="80" height="80" stroke="#00FF9D" fill="none" /></svg>`,
            },
          },
        ],
      },
    ],
  };

  const report = evaluateMotionCritic(bgFillerManifest);
  assert.strictEqual(report.verdict, "FAIL", "BG_PLANE-only entrances must not pass FLAT_STRETCH");
  assert.ok(
    report.metrics.maxFlatStretchSec >= 4.0,
    `Expected maxFlatStretchSec >= 4.0, got ${report.metrics.maxFlatStretchSec}`
  );
  assert.ok(
    report.fixList.some((f) => f.ruleId === "FLAT_STRETCH" && f.severity === "ERROR"),
    "Expected FLAT_STRETCH ERROR when only BG_PLANE layers stagger across a 4.5s span"
  );
}

function testAudioDefaultsAndSoftSpeechSfxRules(): void {
  const parsedDefaults = SceneManifestSchema.parse({
    schemaVersion: SCENE_MANIFEST_SCHEMA_VERSION,
    meta: {
      projectId: "defaults-check",
      title: "Defaults Check",
      mode: "hybrid",
      aspectRatio: "9:16",
      platformTarget: "ig-reels",
      fps: 30,
      durationFrames: 120,
    },
    scenes: [
      {
        id: "s1",
        startFrame: 0,
        endFrame: 60,
        background: { mode: "studio-dark", blurPx: 10, vignette: 0.5 },
        camera: { motion: "slow-push", intensity: 1, reactToAudioEnergy: true },
        transitionIn: "hard-cut",
        sfxCues: [],
        layers: [
          {
            id: "l1",
            skill: "fx-spotlight-type",
            zPlane: "MID_PLANE",
            placementIntent: "top-stage",
            enterFrameOffset: 0,
            props: {
              text: "TEST",
              accentWords: [],
              align: "center",
              glow: true,
            },
          },
        ],
      },
      {
        id: "s2",
        startFrame: 60,
        endFrame: 120,
        background: { mode: "studio-dark", blurPx: 10, vignette: 0.5 },
        camera: { motion: "slow-push", intensity: 1, reactToAudioEnergy: true },
        transitionIn: "whip-left",
        sfxCues: [],
        layers: [
          {
            id: "l2",
            skill: "fx-spotlight-type",
            zPlane: "MID_PLANE",
            placementIntent: "top-stage",
            enterFrameOffset: 0,
            props: {
              text: "SPEECH",
              accentWords: [],
              align: "center",
              glow: true,
            },
          },
        ],
      },
    ],
  });
  assert.strictEqual(parsedDefaults.inputs.ambientBedVolume, 0.07);

  const speechTelemetry: StudioTelemetry = {
    schemaVersion: STUDIO_TELEMETRY_SCHEMA_VERSION,
    source: {
      inputFile: "mock.mp4",
      mediaType: "video",
      originalDurationMs: 4000,
      cutDurationMs: 4000,
      timeSavedMs: 0,
      fps: 30,
      width: 1080,
      height: 1920,
    },
    processingMeta: {
      denoiseEngine: "none",
      vadEngine: "silero",
      asrModel: "mock",
      preLufs: -24,
      postLufs: -14,
      truePeakDb: -1,
      cutConfig: {
        mode: "talking-head",
        denoise: "off",
        cutSilence: false,
        cutFillers: false,
        maxPauseMs: 350,
        padLeadMs: 90,
        padTailMs: 110,
        crossfadeMs: 15,
        maxCaptionWords: 4,
        targetLufs: -14,
      },
    },
    assets: {
      cleanVoicePath: "clean.wav",
      masterVoicePath: "master.wav",
      masterVideoPath: "master.mp4",
      cutsPath: "cuts.json",
    },
    cuts: [],
    words: [
      {
        id: 0,
        text: "Hello",
        startMs: 2000,
        endMs: 2400,
        startFrame: 60,
        endFrame: 72,
        confidence: 0.99,
        isEmphasis: true,
      },
    ],
    captions: [
      {
        id: 0,
        text: "Hello",
        startMs: 2000,
        endMs: 2400,
        startFrame: 60,
        endFrame: 72,
        wordIds: [0],
      },
    ],
    audioEnvelope: {
      fps: 30,
      frameCount: 120,
      rmsPerFrame: new Array(120).fill(0.25),
      emphasisFrames: [60],
      pauseFrames: [],
    },
  };

  const speechReport = evaluateMotionCritic(parsedDefaults, {
    telemetry: speechTelemetry,
  });
  assert.strictEqual(speechReport.verdict, "PASS");
  assert.strictEqual(
    speechReport.score,
    100,
    `Expected score 100 on active speech transition without SFX, got ${speechReport.score}: ${JSON.stringify(speechReport.fixList)}`
  );
}

export function runPhase2Tests(): void {
  const tests: Array<[string, () => void]> = [
    ["testSchemaValidation", testSchemaValidation],
    ["testSpatialSolverDualAspect", testSpatialSolverDualAspect],
    ["testSvgSanitizerAndDagCompiler", testSvgSanitizerAndDagCompiler],
    ["testCriticPassesDemoManifests", testCriticPassesDemoManifests],
    ["testCriticCatchesFlawedManifest", testCriticCatchesFlawedManifest],
    ["testBgPlaneDoesNotSatisfyFlatStretch", testBgPlaneDoesNotSatisfyFlatStretch],
    ["testAudioDefaultsAndSoftSpeechSfxRules", testAudioDefaultsAndSoftSpeechSfxRules],
  ];

  for (const [name, fn] of tests) {
    fn();
    console.log(`  PASS ${name}`);
  }
  console.log(`Phase 2 Test Suite: ${tests.length}/${tests.length} passed.`);
}

runPhase2Tests();
