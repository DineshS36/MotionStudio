import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..", "..");

function printUsage() {
  console.log(`Usage:
  node tools/prep-creator-footage.mjs --input=<raw.mp4> [--slug=my-reel] [--matte]

Pipeline:
  1. Copies raw A-roll MP4 into public/footage/<slug>/a-roll.mp4
  2. Extracts 16kHz mono WAV via FFmpeg -> public/footage/<slug>/audio.wav
  3. Runs local Whisper CLI (if installed) for word-level timestamps, or writes an editable template
  4. Optionally invokes Python rembg/mediapipe subject matte extraction (--matte)
  5. Generates src/projects/<slug>/reel.json ready for CreatorReelComposition`);
}

function getDurationFrames(mp4Path, fps = 30) {
  try {
    const out = execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        mp4Path,
      ],
      { encoding: "utf8" }
    ).trim();
    const sec = Number(out);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.max(60, Math.round(sec * fps));
    }
  } catch {
    // Fallback
  }
  return 360;
}

function tryWhisperTimestamps(wavPath, outDir) {
  const probe = spawnSync(
    "whisper",
    [wavPath, "--model", "base", "--word_timestamps", "True", "--output_format", "json", "--output_dir", outDir],
    { encoding: "utf8" }
  );
  if (probe.status !== 0) {
    return null;
  }
  const jsonPath = path.join(outDir, `${path.parse(wavPath).name}.json`);
  if (!fs.existsSync(jsonPath)) return null;
  const data = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  const words = [];
  for (const seg of data.segments ?? []) {
    for (const w of seg.words ?? []) {
      const clean = String(w.word ?? "").trim();
      if (!clean) continue;
      words.push({
        word: clean.toUpperCase(),
        startMs: Math.round((w.start ?? 0) * 1000),
        endMs: Math.round((w.end ?? 0) * 1000),
      });
    }
  }
  return words.length > 0 ? words : null;
}

function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes("--help")) {
    printUsage();
    process.exit(0);
  }

  const getFlag = (name, def) => {
    const found = args.find((a) => a.startsWith(`--${name}=`));
    return found ? found.split("=")[1] : def;
  };

  const inputArg = getFlag("input", null);
  if (!inputArg) {
    console.error("Missing --input=<raw.mp4>");
    process.exit(1);
  }

  const inputPath = path.resolve(inputArg);
  if (!fs.existsSync(inputPath)) {
    console.error(`Input footage not found: ${inputPath}`);
    process.exit(1);
  }

  const slug = getFlag("slug", path.parse(inputPath).name.toLowerCase().replace(/[^a-z0-9-]+/g, "-"));
  const withMatte = args.includes("--matte");

  const footageDir = path.join(ENGINE_ROOT, "public", "footage", slug);
  const projectDir = path.join(ENGINE_ROOT, "src", "projects", slug);
  fs.mkdirSync(footageDir, { recursive: true });
  fs.mkdirSync(projectDir, { recursive: true });

  const aRollDest = path.join(footageDir, "a-roll.mp4");
  const wavDest = path.join(footageDir, "audio.wav");
  fs.copyFileSync(inputPath, aRollDest);

  execFileSync(
    "ffmpeg",
    ["-y", "-i", aRollDest, "-vn", "-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1", wavDest],
    { stdio: "inherit" }
  );

  const durationInFrames = getDurationFrames(aRollDest, 30);
  const whisperWords = tryWhisperTimestamps(wavDest, footageDir);
  const words = whisperWords ?? [
    { word: "DROP", startMs: 150, endMs: 500, highlight: "accent" },
    { word: "YOUR", startMs: 500, endMs: 850 },
    { word: "HOOK", startMs: 850, endMs: 1400, highlight: "glow" },
  ];

  let mattePublicPath;
  if (withMatte) {
    console.log(
      "Note: --matte requested. Run your preferred rembg/mediapipe alpha-WebM pipeline into public/footage/" +
        slug +
        "/matte.webm and set matteSrc."
    );
    mattePublicPath = `/footage/${slug}/matte.webm`;
  }

  const reelJson = {
    id: slug.replace(/(^|-)([a-z])/g, (_, __, ch) => ch.toUpperCase()),
    fps: 30,
    width: 1080,
    height: 1920,
    durationInFrames,
    accentTheme: "cyber-cyan",
    accentColor: "#38BDF8",
    aRollSrc: `/footage/${slug}/a-roll.mp4`,
    ...(mattePublicPath ? { matteSrc: mattePublicPath } : {}),
    audio: {
      enableAudio: true,
      masterVolume: 1.0,
      bedVolume: 0.28,
    },
    punchInBeats: [0, Math.round(durationInFrames * 0.25), Math.round(durationInFrames * 0.6)],
    behindHeadline: {
      text: "CREATOR\nHOOK",
      startFrame: 8,
      endFrame: Math.min(durationInFrames - 30, 180),
    },
    hookPill: { number: 1, label: "Expertise Hook", startFrame: 16 },
    viewBadge: { value: "1.2M", label: "VIEWS", startFrame: 34 },
    kpiCard: { title: "Views", value: 990732, deltaText: "+122.0% vs 18 Oct", startFrame: 95 },
    phoneMockup: { label: "EDITED REEL", startFrame: 140, tiltDeg: -6 },
    words,
  };

  const reelPath = path.join(projectDir, "reel.json");
  fs.writeFileSync(reelPath, JSON.stringify(reelJson, null, 2));
  console.log(`Prepared creator reel project at: ${reelPath}`);
}

main();
