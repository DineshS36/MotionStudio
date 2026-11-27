import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..", "..");

export function profileRender({
  compositionId = "GeminiCarbonVsClaudeOpus",
  slices = [
    { name: "Scene3-BarCounter", frames: "370-390" },
    { name: "Scene7-Overtake", frames: "1510-1530" },
  ],
  concurrency = 3,
  scale = 0.75,
}) {
  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  const results = [];

  for (const slice of slices) {
    const [startStr, endStr] = slice.frames.split("-");
    const frameCount = Math.max(1, Number(endStr) - Number(startStr) + 1);
    const outFile = path.join(ENGINE_ROOT, "out", `_prof-${slice.name}.mp4`);
    fs.mkdirSync(path.dirname(outFile), { recursive: true });

    const t0 = performance.now();
    execFileSync(
      npxCmd,
      [
        "remotion",
        "render",
        compositionId,
        outFile,
        `--frames=${slice.frames}`,
        `--scale=${scale}`,
        `--concurrency=${concurrency}`,
      ],
      { cwd: ENGINE_ROOT, stdio: "pipe", shell: process.platform === "win32" }
    );
    const elapsedMs = performance.now() - t0;
    const msPerFrame = elapsedMs / frameCount;

    fs.rmSync(outFile, { force: true });

    results.push({
      name: slice.name,
      frames: slice.frames,
      frameCount,
      concurrency,
      totalMs: Math.round(elapsedMs),
      msPerFrame: Math.round(msPerFrame),
    });
  }

  return results;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const getFlag = (name, def) => {
    const found = args.find((a) => a.startsWith(`--${name}=`));
    return found ? found.split("=")[1] : def;
  };
  const customFrames = getFlag("frames", null);
  const slices = customFrames
    ? [{ name: "CustomSlice", frames: customFrames }]
    : undefined;

  const report = profileRender({
    compositionId: getFlag("composition", "GeminiCarbonVsClaudeOpus"),
    slices,
    concurrency: Number(getFlag("concurrency", "3")),
    scale: Number(getFlag("scale", "0.75")),
  });

  if (args.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const r of report) {
      console.log(
        `[PROFILE] ${r.name} (${r.frames}, ${r.frameCount}f @ concurrency=${r.concurrency}): ${r.totalMs}ms total (${r.msPerFrame} ms/frame)`
      );
    }
  }
}
