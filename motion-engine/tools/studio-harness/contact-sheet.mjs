import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..", "..");

const STRATEGIC_FRAMES = {
  "MotionStudioV2-9x16": [15, 45, 90, 125, 165, 200, 235, 260, 285],
  "MotionStudioV2-16x9": [15, 45, 90, 125, 165, 200, 235, 260, 285],
  "MotionStory-9x16": [20, 75, 120, 165, 215, 265, 315, 365, 420],
  "MotionStory-16x9": [20, 75, 120, 165, 215, 265, 315, 365, 420],
};

function findWinGetFfmpeg() {
  if (process.platform !== "win32") return null;
  const localAppData = process.env.LOCALAPPDATA;
  if (!localAppData) return null;
  const pkgRoot = path.join(localAppData, "Microsoft", "WinGet", "Packages");
  if (!fs.existsSync(pkgRoot)) return null;
  for (const dir of fs.readdirSync(pkgRoot)) {
    if (!dir.toLowerCase().includes("ffmpeg")) continue;
    const base = path.join(pkgRoot, dir);
    for (const sub of fs.readdirSync(base)) {
      const exe = path.join(base, sub, "bin", "ffmpeg.exe");
      if (fs.existsSync(exe)) return exe;
    }
  }
  return null;
}

export function resolveFfmpegPath({ requireTile = true } = {}) {
  const candidates = ["ffmpeg"];
  const wingetFfmpeg = findWinGetFfmpeg();
  if (wingetFfmpeg) candidates.push(wingetFfmpeg);

  const compositorPkgs = [
    "@remotion/compositor-win32-x64-msvc",
    "@remotion/compositor-darwin-arm64",
    "@remotion/compositor-darwin-x64",
    "@remotion/compositor-linux-x64-gnu",
    "@remotion/compositor-linux-arm64-gnu",
  ];
  for (const pkg of compositorPkgs) {
    try {
      const mod = require(pkg);
      if (mod?.dir) {
        const exe = process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg";
        const full = path.join(mod.dir, exe);
        if (fs.existsSync(full)) candidates.push(full);
      }
    } catch {
      // Ignore missing platform pkg
    }
  }

  for (const bin of candidates) {
    try {
      const filtersOut = execFileSync(bin, ["-hide_banner", "-filters"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      });
      if (!requireTile || /\btile\b/.test(filtersOut)) {
        return { bin, hasDrawtext: /\bdrawtext\b/.test(filtersOut) };
      }
    } catch {
      // Try next binary
    }
  }

  throw new Error(
    "No FFmpeg binary with `tile` filter support found on PATH, WinGet, or @remotion/compositor-*."
  );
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

  const { bin } = resolveFfmpegPath({ requireTile: true });
  const filterGraph = `select=not(mod(n\\,${step})),scale=${tileWidth}:-1,tile=3x3:padding=8:margin=8:color=0x0B0D12`;

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  execFileSync(
    bin,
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

export async function renderKeyframesContactSheet({
  compositionId = "MotionStudioV2-9x16",
  outputPng,
  propsPath,
  inputProps,
  frames: requestedFrames,
  scale = 0.5,
  tileWidth = 640,
} = {}) {
  const entryPoint = path.join(ENGINE_ROOT, "src", "index.ts");
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "motion-cs-"));
  const outPath = path.resolve(
    ENGINE_ROOT,
    outputPng ?? path.join("out", `contact-sheet-${compositionId}.png`)
  );
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  let resolvedInputProps = inputProps;
  if (!resolvedInputProps && propsPath) {
    const absProps = path.resolve(ENGINE_ROOT, propsPath);
    if (!fs.existsSync(absProps)) {
      throw new Error(`Props manifest file not found: ${absProps}`);
    }
    resolvedInputProps = JSON.parse(fs.readFileSync(absProps, "utf8"));
  }

  const serveUrl = await bundle({
    entryPoint,
    rspack: true,
    onProgress: () => {},
  });
  const browser = await openBrowser("chrome");

  try {
    const composition = await selectComposition({
      serveUrl,
      id: compositionId,
      ...(resolvedInputProps ? { inputProps: resolvedInputProps } : {}),
      puppeteerInstance: browser,
    });

    const maxFrame = Math.max(0, composition.durationInFrames - 1);
    const frames =
      Array.isArray(requestedFrames) && requestedFrames.length > 0
        ? requestedFrames.map((f) =>
            Math.max(0, Math.min(maxFrame, Math.round(Number(f))))
          )
        : !resolvedInputProps && STRATEGIC_FRAMES[compositionId]
          ? STRATEGIC_FRAMES[compositionId]
          : Array.from({ length: 9 }).map((_, i) =>
              Math.min(maxFrame, Math.round((i / 8) * Math.max(1, maxFrame)))
            );

    // Use slimmer tile width for portrait 9:16 compositions so 3x3 PNG stays crisp & readable
    const effectiveTileWidth =
      composition.height > composition.width ? Math.min(420, tileWidth) : tileWidth;

    const { bin, hasDrawtext } = resolveFfmpegPath({ requireTile: true });
    const winFont =
      process.platform === "win32" &&
      fs.existsSync("C:/Windows/Fonts/consola.ttf")
        ? "C\\\\:/Windows/Fonts/consola.ttf"
        : null;

    for (let i = 0; i < frames.length; i++) {
      const frameNum = frames[i];
      const rawPng = path.join(tmpDir, `raw-${i}.png`);
      const tilePng = path.join(tmpDir, `tile-${i}.png`);

      await renderStill({
        composition,
        serveUrl,
        frame: frameNum,
        output: rawPng,
        ...(resolvedInputProps ? { inputProps: resolvedInputProps } : {}),
        puppeteerInstance: browser,
        scale,
        overwrite: true,
      });

      let labeled = false;
      if (hasDrawtext) {
        try {
          const fontArg = winFont ? `:fontfile='${winFont}'` : "";
          execFileSync(
            bin,
            [
              "-y",
              "-i",
              rawPng,
              "-vf",
              `scale=${effectiveTileWidth}:-1,drawtext=text='FR ${frameNum}'${fontArg}:x=14:y=14:fontsize=20:fontcolor=0xF2F2F2:box=1:boxcolor=0x0B0D12@0.8:boxborderw=6`,
              "-frames:v",
              "1",
              "-update",
              "1",
              tilePng,
            ],
            { stdio: "pipe" }
          );
          labeled = true;
        } catch {
          labeled = false;
        }
      }
      if (!labeled) {
        fs.copyFileSync(rawPng, tilePng);
      }
    }

    execFileSync(
      bin,
      [
        "-y",
        "-framerate",
        "1",
        "-i",
        path.join(tmpDir, "tile-%d.png"),
        "-vf",
        `scale=${effectiveTileWidth}:-1,tile=3x3:padding=8:margin=8:color=0x0B0D12`,
        "-frames:v",
        "1",
        "-update",
        "1",
        outPath,
      ],
      { stdio: "pipe" }
    );

    return { outPath, frames, compositionId };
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
    return found ? found.slice(name.length + 3) : def;
  };

  if (args.length > 0 && !args[0].startsWith("--") && args[0].endsWith(".mp4")) {
    const out = generateContactSheet({
      inputVideo: args[0],
      outputPng: args[1],
      step: Number(args[2] ?? 8),
    });
    console.log(`Generated 3x3 contact sheet: ${out}`);
  } else {
    const comp = getFlag("comp", getFlag("composition", "MotionStudioV2-9x16"));
    const out = getFlag("out", undefined);
    const propsPath = getFlag("props", undefined);
    const framesRaw = getFlag("frames", undefined);
    const frames = framesRaw
      ? framesRaw
          .split(",")
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n))
      : undefined;
    const scale = Number(getFlag("scale", "0.5"));
    const asJson = args.includes("--json");
    const res = await renderKeyframesContactSheet({
      compositionId: comp,
      outputPng: out,
      propsPath,
      frames,
      scale,
    });
    if (asJson) {
      console.log(JSON.stringify(res));
    } else {
      console.log(
        `Generated 3x3 contact sheet for ${res.compositionId} (frames: ${res.frames.join(",")}): ${res.outPath}`
      );
    }
  }
}
