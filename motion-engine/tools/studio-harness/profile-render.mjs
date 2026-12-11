import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..", "..");

const DEFAULT_SCENE_SAMPLES = {
  "MotionStudioV2-9x16": [
    { scene: "Scene 1: Hook", frame: 30 },
    { scene: "Scene 2: Split + Code", frame: 112 },
    { scene: "Scene 3: Pipeline DAG", frame: 190 },
    { scene: "Scene 4: Critic UI Proof", frame: 260 },
  ],
  "MotionStudioV2-16x9": [
    { scene: "Scene 1: Hook", frame: 30 },
    { scene: "Scene 2: Split + Code", frame: 112 },
    { scene: "Scene 3: Pipeline DAG", frame: 190 },
    { scene: "Scene 4: Critic UI Proof", frame: 260 },
  ],
};

export async function profileRender({
  compositionId = "MotionStudioV2-9x16",
  scale = 1,
  budgetMs = 1500,
} = {}) {
  const entryPoint = path.join(ENGINE_ROOT, "src", "index.ts");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "motion-prof-"));

  const tBundle0 = performance.now();
  const serveUrl = await bundle({
    entryPoint,
    rspack: true,
    onProgress: () => {},
  });
  const bundleTimeMs = Math.round(performance.now() - tBundle0);

  const browser = await openBrowser("chrome");
  try {
    const composition = await selectComposition({
      serveUrl,
      id: compositionId,
      puppeteerInstance: browser,
    });

    const samples =
      DEFAULT_SCENE_SAMPLES[compositionId] ??
      Array.from({ length: 8 }).map((_, i) => ({
        scene: `Sample ${i + 1}`,
        frame: Math.min(
          composition.durationInFrames - 1,
          Math.round(((i + 0.5) / 8) * composition.durationInFrames)
        ),
      }));

    const scenes = [];
    for (const sample of samples) {
      const outPng = path.join(tmpDir, `prof-${sample.frame}.png`);
      const t0 = performance.now();
      await renderStill({
        composition,
        serveUrl,
        frame: sample.frame,
        output: outPng,
        puppeteerInstance: browser,
        scale,
        overwrite: true,
      });
      const renderMs = Math.round(performance.now() - t0);
      scenes.push({
        scene: sample.scene,
        frame: sample.frame,
        renderMs,
        overBudget: renderMs > budgetMs,
      });
    }

    const avgRenderMs = Math.round(
      scenes.reduce((acc, s) => acc + s.renderMs, 0) / Math.max(1, scenes.length)
    );

    return {
      compositionId,
      scale,
      budgetMs,
      bundleTimeMs,
      avgRenderMs,
      flaggedCount: scenes.filter((s) => s.overBudget).length,
      scenes,
    };
  } finally {
    await browser.close({ silent: true });
    fs.rmSync(tmpDir, { recursive: true, force: true });
    fs.rmSync(serveUrl, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const args = process.argv.slice(2);
  const getFlag = (name, def) => {
    const found = args.find((a) => a.startsWith(`--${name}=`));
    return found ? found.split("=")[1] : def;
  };

  const report = await profileRender({
    compositionId: getFlag("comp", getFlag("composition", "MotionStudioV2-9x16")),
    scale: Number(getFlag("scale", "1")),
    budgetMs: Number(getFlag("budget", "1500")),
  });

  if (args.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      `\n### Render Profile: \`${report.compositionId}\` (scale=${report.scale})\n`
    );
    console.log(`- **Bundle Time (one-time):** \`${report.bundleTimeMs} ms\``);
    console.log(`- **Pure Avg Render Time:** \`${report.avgRenderMs} ms/frame\` (budget: \`${report.budgetMs} ms\`)\n`);
    console.log("| Scene | Frame | Pure Render (ms) | Status |");
    console.log("| :--- | ---: | ---: | :--- |");
    for (const s of report.scenes) {
      const status = s.overBudget ? "FLAG (>1500ms)" : "OK";
      console.log(`| ${s.scene} | ${s.frame} | ${s.renderMs} ms | ${status} |`);
    }
    console.log("\n```json\n" + JSON.stringify(report, null, 2) + "\n```");
  }
}
