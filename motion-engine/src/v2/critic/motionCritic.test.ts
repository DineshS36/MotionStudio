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
  VisionTelemetrySchema,
} from "../schema/sceneManifest.schema";
import { resolveV2Theme } from "../theme/theme.tokens";
import {
  checkRectCollisions,
  resolveCrownOverlapRect,
  resolveLayout,
} from "../spatial/layoutSolver";

function testSchemaValidation(): void {
  const res9 = SceneManifestSchema.safeParse(DEMO_MANIFEST_9X16);
  assert.strictEqual(res9.success, true, "DEMO_MANIFEST_9X16 must pass Zod v4 schema");

  const res16 = SceneManifestSchema.safeParse(DEMO_MANIFEST_16X9);
  assert.strictEqual(res16.success, true, "DEMO_MANIFEST_16X9 must pass Zod v4 schema");

  const visionSample = VisionTelemetrySchema.safeParse({
    schemaVersion: "1.0.0",
    fps: 30,
    foregroundAlphaVideoPath: "ingest/phase3-proof/fg_alpha.webm",
    alphaMaskVideoPath: "ingest/phase3-proof/fg_alpha.webm",
    frames: [
      {
        frame: 0,
        faceBBox: { x: 0.3, y: 0.2, width: 0.3, height: 0.25 },
      },
    ],
  });
  assert.strictEqual(visionSample.success, true, "VisionTelemetrySchema must accept foregroundAlphaVideoPath");

  const cutoutSceneParse = SceneManifestSchema.safeParse({
    ...DEMO_MANIFEST_9X16,
    inputs: {
      ...DEMO_MANIFEST_9X16.inputs,
      foregroundAlphaVideoPath: "ingest/phase3-proof/fg_alpha.webm",
    },
    scenes: [
      {
        ...DEMO_MANIFEST_9X16.scenes[0],
        subjectMode: "cutout",
      },
    ],
  });
  assert.strictEqual(cutoutSceneParse.success, true, "SceneManifestSchema must accept Phase 3 subjectMode & foregroundAlphaVideoPath");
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
  const talkingHeadHudManifest: SceneManifest = {
    schemaVersion: SCENE_MANIFEST_SCHEMA_VERSION,
    meta: {
      projectId: "hybrid-mouth-safe-test",
      title: "Hybrid Mouth-Safe Caption Manifest",
      mode: "hybrid",
      aspectRatio: "9:16",
      platformTarget: "ig-reels",
      fps: 30,
      durationFrames: 90,
    },
    inputs: {
      defaultFaceBBox: { x: 0.2562, y: 0.4668, width: 0.401, height: 0.3436 },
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
        id: "scene-hybrid-mouth-safe",
        startFrame: 0,
        endFrame: 90,
        subjectMode: "cutout",
        background: { mode: "blur-bokeh", blurPx: 10, vignette: 0.65 },
        camera: { motion: "slow-push", intensity: 0.8, reactToAudioEnergy: true },
        transitionIn: "hard-cut",
        sfxCues: [{ frameOffset: 0, assetId: "impact-sub", volume: 0.8 }],
        layers: [
          {
            id: "top-hud-cards",
            skill: "fx-glass-widgets",
            zPlane: "HUD_PLANE",
            placementIntent: "top-stage",
            enterFrameOffset: 6,
            exitFrameOffset: 45,
            props: {
              layout: "row",
              widgets: [
                {
                  label: "MATTE ENGINE",
                  value: 100,
                  prefix: "",
                  suffix: "%",
                  decimals: 0,
                  accent: "#00F0FF",
                },
              ],
            },
          },
          {
            id: "auto-avoid-pill",
            skill: "fx-glass-widgets",
            zPlane: "HUD_PLANE",
            placementIntent: "auto-avoid-face",
            enterFrameOffset: 45,
            props: {
              layout: "row",
              widgets: [
                {
                  label: "SYNC LOCK",
                  value: 30,
                  prefix: "",
                  suffix: " FPS",
                  decimals: 0,
                  accent: "#00FF9D",
                },
              ],
            },
          },
        ],
      },
    ],
  };

  const reportWithSpeechAndHud = evaluateMotionCritic(talkingHeadHudManifest);
  assert.strictEqual(
    reportWithSpeechAndHud.verdict,
    "PASS",
    `Expected PASS on hybrid mouth-safe manifest: ${JSON.stringify(reportWithSpeechAndHud.fixList)}`
  );
  assert.strictEqual(
    reportWithSpeechAndHud.metrics.collisionCount,
    0,
    `Expected 0 collisions with mouth-aware captionRect: ${JSON.stringify(reportWithSpeechAndHud.fixList)}`
  );
}

function testMouthAwareCaptionsAndCrownOverlap(): void {
  // 1. Low close-up face (chin inside ig-bottom-overlay) moves captions cleanly above forehead
  const lowFaceBBox = { x: 0.2562, y: 0.4668, width: 0.401, height: 0.3436 };
  const layoutLow = resolveLayout({
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    platformTarget: "ig-reels",
    mode: "hybrid",
    faceBBox: lowFaceBBox,
    captionsEnabled: true,
    hasTopHudCard: true,
  });
  const mouthTopPx = Math.round((lowFaceBBox.y + lowFaceBBox.height * 0.45) * 1920);
  assert.ok(
    layoutLow.captionRect.y + layoutLow.captionRect.height < mouthTopPx,
    `Expected caption bottom (${layoutLow.captionRect.y + layoutLow.captionRect.height}) above mouth (${mouthTopPx})`
  );
  assert.ok(
    layoutLow.captionRect.y >= Math.round(1920 * 0.13) + 180,
    `Expected moved caption (${layoutLow.captionRect.y}) to clear top header & HUD reserve`
  );
  const lowCols = checkRectCollisions(
    [
      { id: "top-stage", rect: layoutLow.slots["top-stage"] },
      { id: "bottom-stage", rect: layoutLow.slots["bottom-stage"] },
      { id: "auto-avoid-face", rect: layoutLow.slots["auto-avoid-face"] },
    ],
    [
      ...layoutLow.exclusions.map((e) => ({ id: e.id, rect: e.rect })),
      { id: "caption-safe", rect: layoutLow.captionRect },
    ]
  );
  assert.strictEqual(lowCols.length, 0, `Moved caption caused collisions: ${JSON.stringify(lowCols)}`);

  // 2. Medium face overlapping caption band with space below chin places caption below chin cleanly
  const midFaceBBox = { x: 0.28, y: 0.36, width: 0.40, height: 0.30 }; // chin=0.66
  const layoutMid = resolveLayout({
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    platformTarget: "ig-reels",
    mode: "hybrid",
    faceBBox: midFaceBBox,
    captionsEnabled: true,
  });
  const chinPx = Math.round((midFaceBBox.y + midFaceBBox.height) * 1920);
  const igBottomPx = Math.round(0.78 * 1920);
  assert.ok(
    layoutMid.captionRect.y > chinPx &&
      layoutMid.captionRect.y + layoutMid.captionRect.height <= igBottomPx - 8,
    `Expected below-chin caption (${layoutMid.captionRect.y}..${layoutMid.captionRect.y + layoutMid.captionRect.height}) between chin (${chinPx}) and IG bottom (${igBottomPx})`
  );

  // 3. Crown-overlap MID_PLANE typography places bottom edge at ~22% down from face top
  const waistUpFace = { x: 0.2674, y: 0.3555, width: 0.368, height: 0.3028 };
  const layoutCrown = resolveLayout({
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    platformTarget: "ig-reels",
    mode: "hybrid",
    faceBBox: waistUpFace,
    captionsEnabled: true,
  });
  assert.ok(layoutCrown.faceRect !== null);
  const crownRect = resolveCrownOverlapRect({
    faceRect: layoutCrown.faceRect!,
    exclusions: layoutCrown.exclusions,
    width: 1080,
    height: 1920,
    aspectRatio: "9:16",
    minTopY: 476,
  });
  const expectedBottom = Math.round(
    layoutCrown.faceRect!.y + layoutCrown.faceRect!.height * 0.19
  );
  assert.strictEqual(crownRect.y + crownRect.height, expectedBottom);
  assert.strictEqual(crownRect.x + crownRect.width / 2, 540);
}

function testStoryProfileDecoupledRules(): void {
  const warmSvg = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="30" fill="#FF6B00" /></svg>`;
  assert.strictEqual(sanitizeSvg(warmSvg).valid, false, "Default creator sanitizer must reject orange");
  assert.strictEqual(
    sanitizeSvg(warmSvg, { enforceNoOrange: false }).valid,
    true,
    "Story sanitizer with enforceNoOrange:false must allow warm accents"
  );
  const stillRejectsScript = `<svg viewBox="0 0 100 100"><script>alert(1)</script><circle cx="50" cy="50" r="30" fill="#FF6B00" /></svg>`;
  assert.strictEqual(
    sanitizeSvg(stillRejectsScript, { enforceNoOrange: false }).valid,
    false,
    "XSS <script> must stay blocked even when enforceNoOrange is false"
  );

  const creatorTheme = resolveV2Theme("cyber-obsidian", "#FF6B00");
  assert.strictEqual(creatorTheme.primary, "#00F0FF");
  const storyTheme = resolveV2Theme("cyber-obsidian", "#FF6B00", { enforceNoOrange: false });
  assert.strictEqual(storyTheme.primary, "#FF6B00");

  const storyManifest: SceneManifest = {
    schemaVersion: SCENE_MANIFEST_SCHEMA_VERSION,
    meta: {
      projectId: "story-mode-decouple-test",
      title: "Narrative Story Test",
      mode: "pure-motion",
      aspectRatio: "16:9",
      platformTarget: "yt-long",
      fps: 30,
      durationFrames: 240,
    },
    inputs: {
      ambientBedVolume: 0.07,
    },
    theme: {
      preset: "cyber-obsidian",
      accentOverride: "#F97316",
    },
    captions: {
      enabled: true,
      style: "editorial-bold",
      maxWordsPerBeat: 4,
    },
    scenes: [
      {
        id: "slow-story-scene",
        startFrame: 0,
        endFrame: 240,
        background: { mode: "studio-dark", blurPx: 10, vignette: 0.5 },
        camera: { motion: "slow-push", intensity: 0.8, reactToAudioEnergy: false },
        transitionIn: "hard-cut",
        sfxCues: [{ frameOffset: 0, assetId: "riser-swoosh", volume: 0.7 }],
        layers: [
          {
            id: "delayed-story-diagram",
            skill: "fx-svg-diagram",
            zPlane: "HUD_PLANE",
            placementIntent: "center-stage",
            enterFrameOffset: 60, // 2.0s slow intro + 6.0s hold after
            props: {
              kind: "custom-svg",
              direction: "horizontal",
              nodes: [],
              edges: [],
              chartData: [],
              customSvg: warmSvg,
            },
          },
        ],
      },
    ],
  };

  const creatorEval = evaluateMotionCritic(storyManifest);
  assert.strictEqual(creatorEval.verdict, "FAIL");
  const creatorRules = new Set(creatorEval.fixList.map((f) => f.ruleId));
  assert.ok(creatorRules.has("HOOK_VELOCITY"));
  assert.ok(creatorRules.has("FLAT_STRETCH"));
  assert.ok(creatorRules.has("BRAND_AND_SVG_GUARD"));

  const storyEval = evaluateMotionCritic(storyManifest, { profile: "story" });
  assert.strictEqual(
    storyEval.verdict,
    "PASS",
    `Story profile should pass relaxed color/pacing: ${JSON.stringify(storyEval.fixList)}`
  );
  assert.strictEqual(storyEval.metrics.hookFirstBeatSec, 2);
  assert.strictEqual(storyEval.metrics.maxFlatStretchSec, 6);
}

function testObsidianCobaltThemeAndEngine1Rules(): void {
  // 1. Validate obsidian-cobalt tokens & schema + studio-clean caption style
  const cobaltTheme = resolveV2Theme("obsidian-cobalt");
  assert.strictEqual(cobaltTheme.bg, "#0E1117");
  assert.strictEqual(cobaltTheme.studioMid, "#182030");
  assert.strictEqual(cobaltTheme.surface, "#131A26");
  assert.strictEqual(cobaltTheme.primary, "#3B82F6");
  assert.strictEqual(cobaltTheme.secondary, "#38BDF8");
  assert.strictEqual(cobaltTheme.ice, "#E0F2FE");
  assert.strictEqual(cobaltTheme.text, "#F1F5F9");
  assert.strictEqual(cobaltTheme.textMuted, "#94A3B8");
  assert.strictEqual(cobaltTheme.isLight, false);

  const cobaltManifest: SceneManifest = {
    schemaVersion: SCENE_MANIFEST_SCHEMA_VERSION,
    meta: {
      projectId: "obsidian-cobalt-valid",
      title: "Obsidian Cobalt Studio Proof",
      mode: "hybrid",
      aspectRatio: "9:16",
      platformTarget: "ig-reels",
      fps: 30,
      durationFrames: 120,
    },
    inputs: {
      defaultFaceBBox: { x: 0.36, y: 0.32, width: 0.24, height: 0.18 },
      ambientBedVolume: 0.07,
    },
    theme: { preset: "obsidian-cobalt" },
    captions: { enabled: true, style: "studio-clean", maxWordsPerBeat: 3 },
    scenes: [
      {
        id: "s1-cutout",
        startFrame: 0,
        endFrame: 60,
        subjectMode: "cutout",
        background: { mode: "studio-dark", blurPx: 14, vignette: 0.5 },
        camera: { motion: "slow-push", intensity: 0.8, reactToAudioEnergy: false },
        transitionIn: "hard-cut",
        sfxCues: [{ frameOffset: 0, assetId: "riser-swoosh", volume: 0.75 }],
        layers: [
          {
            id: "s1-title",
            skill: "fx-spotlight-type",
            zPlane: "MID_PLANE",
            placementIntent: "top-stage",
            enterFrameOffset: 0,
            props: {
              eyebrow: "OBSIDIAN COBALT",
              text: "TALK → ACTION",
              accentWords: ["ACTION"],
              align: "center",
              glow: true,
            },
          },
        ],
      },
      {
        id: "s2-hidden-contrast",
        startFrame: 60,
        endFrame: 120,
        subjectMode: "hidden",
        background: { mode: "contrast-cut", blurPx: 0, vignette: 0.1 },
        camera: { motion: "static", intensity: 1, reactToAudioEnergy: false },
        transitionIn: "hard-cut",
        sfxCues: [{ frameOffset: 0, assetId: "impact-sub", volume: 0.8 }],
        layers: [
          {
            id: "s2-bento",
            skill: "fx-bento-grid",
            zPlane: "MID_PLANE",
            placementIntent: "center-stage",
            enterFrameOffset: 0,
            props: {
              columns: 2,
              cards: [
                { title: "THEME", value: "COBALT", span: 1 },
                { title: "STYLE", value: "CLEAN", span: 1 },
              ],
            },
          },
        ],
      },
    ],
  };

  assert.strictEqual(SceneManifestSchema.safeParse(cobaltManifest).success, true);
  const passReport = evaluateMotionCritic(cobaltManifest);
  assert.strictEqual(
    passReport.verdict,
    "PASS",
    `Expected obsidian-cobalt manifest to pass: ${JSON.stringify(passReport.fixList)}`
  );

  // 2. CUTOUT_LIGHT_BG_MISMATCH catches contrast-cut and slate-contrast cutouts in creator profile
  const contrastCutoutManifest: SceneManifest = {
    ...cobaltManifest,
    scenes: [
      {
        ...cobaltManifest.scenes[0],
        background: { mode: "contrast-cut", blurPx: 0, vignette: 0.1 },
      },
      cobaltManifest.scenes[1],
    ],
  };
  const contrastCutoutReport = evaluateMotionCritic(contrastCutoutManifest);
  assert.strictEqual(contrastCutoutReport.verdict, "FAIL");
  assert.ok(
    contrastCutoutReport.fixList.some(
      (f) => f.ruleId === "CUTOUT_LIGHT_BG_MISMATCH" && f.severity === "ERROR"
    ),
    "Expected CUTOUT_LIGHT_BG_MISMATCH ERROR on contrast-cut + cutout"
  );

  const slateThemeCutoutManifest: SceneManifest = {
    ...cobaltManifest,
    theme: { preset: "slate-contrast" },
  };
  const slateCutoutReport = evaluateMotionCritic(slateThemeCutoutManifest);
  assert.strictEqual(slateCutoutReport.verdict, "FAIL");
  assert.ok(
    slateCutoutReport.fixList.some(
      (f) => f.ruleId === "CUTOUT_LIGHT_BG_MISMATCH" && f.severity === "ERROR"
    ),
    "Expected CUTOUT_LIGHT_BG_MISMATCH ERROR on slate-contrast theme + cutout"
  );

  // 3. SCENE_TIMELINE_COVERAGE catches uncovered frame gaps (start, middle, end) and delayed hidden scenes
  const gapAndEmptyHiddenManifest: SceneManifest = {
    ...cobaltManifest,
    scenes: [
      {
        ...cobaltManifest.scenes[0],
        startFrame: 5, // start gap [0, 5)
        endFrame: 50,
      },
      {
        ...cobaltManifest.scenes[1],
        startFrame: 60, // middle gap [50, 60)
        endFrame: 110, // end gap [110, 120)
        layers: [
          {
            ...cobaltManifest.scenes[1].layers[0],
            enterFrameOffset: 4, // empty hidden frame risk
          },
        ],
      },
    ],
  };
  const coverageReport = evaluateMotionCritic(gapAndEmptyHiddenManifest);
  assert.strictEqual(coverageReport.verdict, "FAIL");
  const covIssues = coverageReport.fixList.filter(
    (f) => f.ruleId === "SCENE_TIMELINE_COVERAGE" && f.severity === "ERROR"
  );
  assert.strictEqual(
    covIssues.length,
    4,
    `Expected 4 SCENE_TIMELINE_COVERAGE errors (start, mid, end, empty hidden), got ${JSON.stringify(covIssues)}`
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
    ["testMouthAwareCaptionsAndCrownOverlap", testMouthAwareCaptionsAndCrownOverlap],
    ["testStoryProfileDecoupledRules", testStoryProfileDecoupledRules],
    ["testObsidianCobaltThemeAndEngine1Rules", testObsidianCobaltThemeAndEngine1Rules],
  ];

  for (const [name, fn] of tests) {
    fn();
    console.log(`  PASS ${name}`);
  }
  console.log(`Phase 2 Test Suite: ${tests.length}/${tests.length} passed.`);
}

runPhase2Tests();
