import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..", "..");

export function resolveFfmpegPath() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return "ffmpeg";
  } catch {
    // Fallback to Remotion compositor bundle
  }

  const candidates = [
    "@remotion/compositor-win32-x64-msvc",
    "@remotion/compositor-darwin-arm64",
    "@remotion/compositor-darwin-x64",
    "@remotion/compositor-linux-x64-gnu",
    "@remotion/compositor-linux-arm64-gnu",
  ];

  for (const pkg of candidates) {
    try {
      const mod = require(pkg);
      if (mod && mod.dir) {
        const exe = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
        const full = path.join(mod.dir, exe);
        if (fs.existsSync(full)) return full;
      }
    } catch {
      // Try next
    }
  }

  throw new Error("FFmpeg binary not found on PATH or in @remotion/compositor-*.");
}

export function generateContactSheet({
  inputVideo,
  outputPng,
  step = 8,
  tileWidth = 640,
}) {
  const inputPath = path.resolve(ENGINE_ROOT, inputVideo);
  if (!fs.existsSync(inputPath)) {
    throw new Error(`Input video not found: ${inputPath}`);
  }

  const parsed = path.parse(inputPath);
  const outputPath = outputPng
    ? path.resolve(ENGINE_ROOT, outputPng)
    : path.join(parsed.dir, `${parsed.name}-contact-3x3.png`);

  const ffmpegBin = resolveFfmpegPath();
  const filterGraph = `select=not(mod(n\\,${step})),scale=${tileWidth}:-1,tile=3x3:padding=8:margin=8:color=0x0B0D12`;

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  execFileSync(
    ffmpegBin,
    [
      "-y",
      "-i",
      inputPath,
      "-vf",
      filterGraph,
      "-frames:v",
      "1",
      "-update",
      "1",
      outputPath,
    ],
    { stdio: "pipe" }
  );

  return outputPath;
}

export function renderSliceAndContactSheet({
  compositionId = "GeminiCarbonVsClaudeOpus",
  frames,
  outputPng,
  step = 8,
  scale = 0.75,
  concurrency = 3,
}) {
  const tmpMp4 = path.join(ENGINE_ROOT, "out", `_tmp-${frames.replace(/[^0-9-]/g, "")}.mp4`);
  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  fs.mkdirSync(path.dirname(tmpMp4), { recursive: true });

  execFileSync(
    npxCmd,
    [
      "remotion",
      "render",
      compositionId,
      tmpMp4,
      `--frames=${frames}`,
      `--scale=${scale}`,
      `--concurrency=${concurrency}`,
    ],
    { cwd: ENGINE_ROOT, stdio: "inherit", shell: process.platform === "win32" }
  );

  const outSheet = generateContactSheet({
    inputVideo: tmpMp4,
    outputPng:
      outputPng ?? path.join("out", `contact-${frames.replace(/[^0-9-]/g, "")}.png`),
    step,
  });

  fs.rmSync(tmpMp4, { force: true });
  return outSheet;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes("--render")) {
    const getFlag = (name, def) => {
      const found = args.find((a) => a.startsWith(`--${name}=`));
      return found ? found.split("=")[1] : def;
    };
    const out = renderSliceAndContactSheet({
      compositionId: getFlag("composition", "GeminiCarbonVsClaudeOpus"),
      frames: getFlag("frames", "320-410"),
      outputPng: getFlag("out", undefined),
      step: Number(getFlag("step", "10")),
      scale: Number(getFlag("scale", "0.75")),
      concurrency: Number(getFlag("concurrency", "3")),
    });
    console.log(`Generated 3x3 contact sheet: ${out}`);
  } else if (args.length >= 1) {
    const out = generateContactSheet({
      inputVideo: args[0],
      outputPng: args[1],
      step: Number(args[2] ?? 8),
    });
    console.log(`Generated 3x3 contact sheet: ${out}`);
  } else {
    console.error(
      "Usage:\n  node tools/studio-harness/contact-sheet.mjs <input.mp4> [output.png] [stepFrames]\n  node tools/studio-harness/contact-sheet.mjs --render --frames=320-410 [--composition=...] [--out=...] [--step=10]"
    );
    process.exit(1);
  }
}
