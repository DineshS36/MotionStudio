import fs from "node:fs";
import path from "node:path";
import { validateTelemetry } from "../../src/pipeline";
import { DEMO_MANIFEST_16X9 } from "../../src/v2/examples/demoManifest.16x9";
import { DEMO_MANIFEST_9X16 } from "../../src/v2/examples/demoManifest.9x16";
import { CriticReport, evaluateMotionCritic } from "../../src/v2/critic/motionCritic";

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

function printHumanReport(label: string, report: CriticReport): void {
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

function main(): void {
  const args = process.argv.slice(2);
  const engineRoot = fs.existsSync(path.join(process.cwd(), "package.json"))
    ? process.cwd()
    : path.resolve(__dirname, "..", "..");
  const knownSfx = collectPublicSfxAssets(engineRoot);

  const manifestArg = getArgValue(args, "--manifest");
  const telemetryArg = getArgValue(args, "--telemetry");
  const asJson = args.indexOf("--json") !== -1;

  const telemetry = telemetryArg
    ? validateTelemetry(
        JSON.parse(fs.readFileSync(path.resolve(engineRoot, telemetryArg), "utf8"))
      )
    : null;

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

  const results = targets.map((t) => ({
    target: t.name,
    report: evaluateMotionCritic(t.manifest, {
      telemetry,
      knownSfxAssets: knownSfx,
    }),
  }));

  if (asJson) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) {
      printHumanReport(r.target, r.report);
    }
  }

  const failed = results.some((r) => r.report.verdict !== "PASS");
  process.exit(failed ? 1 : 0);
}

main();
