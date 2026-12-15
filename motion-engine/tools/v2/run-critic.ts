import fs from "node:fs";
import path from "node:path";
import { safeValidateTelemetry } from "../../src/pipeline";
import { validateShotSheet } from "../../src/story/validator/storyValidator";
import { DEMO_MANIFEST_16X9 } from "../../src/v2/examples/demoManifest.16x9";
import { DEMO_MANIFEST_9X16 } from "../../src/v2/examples/demoManifest.9x16";
import {
  VisionTelemetry,
  VisionTelemetrySchema,
} from "../../src/v2/schema/sceneManifest.schema";
import {
  CriticProfile,
  evaluateMotionCritic,
} from "../../src/v2/critic/motionCritic";

interface NamedTarget {
  name: string;
  manifest: unknown;
}

function collectPublicSfxAssets(engineRoot: string): string[] {
  const sfxDir = path.join(engineRoot, "public", "sfx");
  if (!fs.existsSync(sfxDir)) {
    return [];
  }
  return fs
    .readdirSync(sfxDir)
    .filter((f) => f.endsWith(".wav") || f.endsWith(".mp3"))
    .map((f) => `sfx/${f}`);
}

function getArgValue(args: string[], flag: string): string | undefined {
  const eq = args.find((a) => a.startsWith(`${flag}=`));
  if (eq) return eq.slice(flag.length + 1);
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

interface PrintableReport {
  verdict: "PASS" | "FAIL";
  score: number;
  metrics: {
    hookFirstBeatSec: number;
    maxFlatStretchSec: number;
    bigMomentsPerSec: number;
    collisionCount: number;
    sfxCoveragePct: number;
  };
  fixList: Array<{
    severity: string;
    ruleId: string;
    startSec: number;
    endSec: number;
    message: string;
    suggestedAction: string;
  }>;
}

function printHumanReport(label: string, report: PrintableReport): void {
  console.log(`\n=== MotionCritic: ${label} ===`);
  console.log(
    `Verdict: ${report.verdict} | Score: ${report.score}/100 | Hook: ${report.metrics.hookFirstBeatSec}s | MaxFlat: ${report.metrics.maxFlatStretchSec}s | Beats/s: ${report.metrics.bigMomentsPerSec} | Collisions: ${report.metrics.collisionCount} | SFX: ${report.metrics.sfxCoveragePct}%`
  );
  if (report.fixList.length === 0) {
    console.log("  fixList: [] (0 issues)");
    return;
  }
  for (const item of report.fixList) {
    console.log(
      `  [${item.severity}] ${item.ruleId} (${item.startSec}s - ${item.endSec}s): ${item.message}\n    -> Fix: ${item.suggestedAction}`
    );
  }
}

function isShotSheetObject(manifest: unknown): boolean {
  return Boolean(
    manifest &&
      typeof manifest === "object" &&
      Array.isArray((manifest as { beats?: unknown }).beats)
  );
}

function main(): void {
  const args = process.argv.slice(2);
  const engineRoot = fs.existsSync(path.join(process.cwd(), "package.json"))
    ? process.cwd()
    : path.resolve(__dirname, "..", "..");
  const knownSfx = collectPublicSfxAssets(engineRoot);

  const manifestArg = getArgValue(args, "--manifest");
  const telemetryArg = getArgValue(args, "--telemetry");
  const visionArg = getArgValue(args, "--vision");
  const profileArg = getArgValue(args, "--profile");
  const allowOrange = args.indexOf("--allow-orange") !== -1;
  const asJson = args.indexOf("--json") !== -1;

  const profile: CriticProfile =
    profileArg === "story" ? "story" : "creator";

  const zodErrors: string[] = [];
  let telemetry = null;
  let telemetryValid: boolean | null = null;
  if (telemetryArg) {
    const absTel = path.resolve(engineRoot, telemetryArg);
    const parsedTel = safeValidateTelemetry(
      JSON.parse(fs.readFileSync(absTel, "utf8"))
    );
    telemetryValid = parsedTel.success;
    if (parsedTel.success) {
      telemetry = parsedTel.data;
    } else {
      for (const issue of parsedTel.error.issues) {
        zodErrors.push(
          `telemetry.${issue.path.join(".") || "root"}: ${issue.message}`
        );
      }
    }
  }

  let visionTelemetry: VisionTelemetry | null = null;
  let visionValid: boolean | null = null;
  if (visionArg) {
    const absVis = path.resolve(engineRoot, visionArg);
    const parsedVis = VisionTelemetrySchema.safeParse(
      JSON.parse(fs.readFileSync(absVis, "utf8"))
    );
    visionValid = parsedVis.success;
    if (parsedVis.success) {
      visionTelemetry = parsedVis.data;
    } else {
      for (const issue of parsedVis.error.issues) {
        zodErrors.push(
          `vision.${issue.path.join(".") || "root"}: ${issue.message}`
        );
      }
    }
  }

  const targets: NamedTarget[] = manifestArg
    ? [
        {
          name: path.basename(manifestArg),
          manifest: JSON.parse(
            fs.readFileSync(path.resolve(engineRoot, manifestArg), "utf8")
          ),
        },
      ]
    : [
        { name: "demoManifest.9x16", manifest: DEMO_MANIFEST_9X16 },
        { name: "demoManifest.16x9", manifest: DEMO_MANIFEST_16X9 },
      ];

  const results = targets.map((t) => {
    if (profile === "story" && isShotSheetObject(t.manifest)) {
      const sReport = validateShotSheet(t.manifest, {
        telemetry,
        knownSfxAssets: knownSfx,
      });
      return {
        target: t.name,
        report: {
          verdict: sReport.verdict,
          score: sReport.score,
          metrics: {
            hookFirstBeatSec: 0,
            maxFlatStretchSec: sReport.metrics.maxBeatDurationSec,
            bigMomentsPerSec: 0,
            collisionCount: 0,
            sfxCoveragePct: 100,
          },
          storyMetrics: sReport.metrics,
          fixList: sReport.issues,
        },
      };
    }
    return {
      target: t.name,
      report: evaluateMotionCritic(t.manifest, {
        telemetry,
        visionTelemetry,
        knownSfxAssets: knownSfx,
        profile,
        enforceNoOrange: allowOrange ? false : undefined,
      }),
    };
  });

  if (asJson) {
    if (manifestArg || telemetryArg || visionArg || profileArg) {
      console.log(
        JSON.stringify(
          {
            profile,
            telemetryValid,
            visionValid,
            zodErrors,
            results,
          },
          null,
          2
        )
      );
    } else {
      console.log(JSON.stringify(results, null, 2));
    }
  } else {
    if (zodErrors.length > 0) {
      console.error("Schema errors:\n  " + zodErrors.join("\n  "));
    }
    for (const r of results) {
      printHumanReport(r.target, r.report);
    }
  }

  const failed =
    zodErrors.length > 0 || results.some((r) => r.report.verdict !== "PASS");
  process.exit(failed ? 1 : 0);
}

main();
