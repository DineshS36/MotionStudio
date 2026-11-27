import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

/**
 * Resolves a full FFmpeg binary capable of `select` and `tile` video filters.
 * Prefers system `ffmpeg` on PATH (full build), falling back to Remotion's bundled binary.
 */
function resolveFfmpegPath() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return "ffmpeg";
  } catch {
    // System ffmpeg not found on PATH; try Remotion's bundled compositor binary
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
        if (fs.existsSync(full)) {
          return full;
        }
      }
    } catch {
      // Try next platform package
    }
  }

  throw new Error(
    "FFmpeg binary not found on PATH or inside @remotion/compositor-*."
  );
}

function main() {
  const args = process.argv.slice(2);
  if (args.length < 1) {
    console.error(
      "Usage: node scripts/contact-sheet.mjs <input.mp4> [output.png] [stepFrames]"
    );
    process.exit(1);
  }

  const inputPath = path.resolve(args[0]);
  if (!fs.existsSync(inputPath)) {
    console.error(`Input video not found: ${inputPath}`);
    process.exit(1);
  }

  const parsed = path.parse(inputPath);
  const outputPath = args[1]
    ? path.resolve(args[1])
    : path.join(parsed.dir, `${parsed.name}-contact-3x3.png`);

  const step = Number(args[2] ?? 8);
  const tileWidth = 640;
  const ffmpegBin = resolveFfmpegPath();

  // Sample frames spaced by `step` and tile into a 3x3 contact sheet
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
    { stdio: "inherit" }
  );

  console.log(`Generated 3x3 contact sheet: ${outputPath}`);
}

main();
