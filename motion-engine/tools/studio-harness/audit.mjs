import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..", "..");
const SRC_ROOT = path.join(ENGINE_ROOT, "src");

export function checkMediaAudio(mp4Path) {
  const absPath = path.resolve(ENGINE_ROOT, mp4Path);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Media file not found: ${absPath}`);
  }
  const probeOut = execFileSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "a",
      "-show_entries",
      "stream=codec_type,codec_name,sample_rate,channels",
      "-of",
      "json",
      absPath,
    ],
    { encoding: "utf8" }
  );
  const parsed = JSON.parse(probeOut);
  const streams = parsed.streams ?? [];
  if (streams.length === 0) {
    throw new Error(`No audio stream found in ${absPath}`);
  }

  const volOut = execFileSync(
    "ffmpeg",
    ["-hide_banner", "-i", absPath, "-af", "volumedetect", "-f", "null", "-"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }
  );
  // ffmpeg writes volumedetect to stderr, capture via merged check if empty
  return { absPath, streams, volOut };
}

function walkFiles(dir, exts = [".ts", ".tsx"]) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function parseNumericObject(source, constName) {
  const regex = new RegExp(
    `export\\s+const\\s+${constName}\\s*=\\s*\\{([\\s\\S]*?)\\}\\s*as\\s+const`,
    "m"
  );
  const match = source.match(regex);
  if (!match) return null;
  const cleaned = match[1].replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  const entries = {};
  const lineRegex = /(\w+)\s*:\s*(\d+)/g;
  let m;
  while ((m = lineRegex.exec(cleaned)) !== null) {
    entries[m[1]] = Number(m[2]);
  }
  return entries;
}

export function runAudit() {
  const files = walkFiles(SRC_ROOT);
  const errors = [];
  const warnings = [];
  const checks = [];

  for (const file of files) {
    const rel = path.relative(ENGINE_ROOT, file).replace(/\\/g, "/");
    const content = fs.readFileSync(file, "utf8");
    const lines = content.split(/\r?\n/);

    // 1. Determinism checks
    lines.forEach((line, i) => {
      const lineNo = i + 1;
      if (/transition\s*:/.test(line) && !/TransitionSeries/.test(line)) {
        errors.push(`${rel}:${lineNo} CSS transition detected (non-pure animation)`);
      }
      if (/@keyframes/.test(line)) {
        errors.push(`${rel}:${lineNo} CSS @keyframes detected`);
      }
      if (/requestAnimationFrame/.test(line)) {
        errors.push(`${rel}:${lineNo} requestAnimationFrame detected`);
      }
      if (/Math\.random\s*\(/.test(line)) {
        errors.push(`${rel}:${lineNo} Math.random() detected (use remotion random())`);
      }
      if (/backdropFilter\s*:/.test(line)) {
        errors.push(`${rel}:${lineNo} backdropFilter detected (Chromium render perf hazard)`);
      }
      if (/@import\s+url\(['"]https:\/\/fonts\.googleapis\.com/.test(line)) {
        errors.push(`${rel}:${lineNo} Duplicate Google Fonts @import detected`);
      }
      if (/<filter\s+id=["'][^"']+["']/.test(line)) {
        errors.push(`${rel}:${lineNo} Hardcoded SVG <filter id="..."> detected`);
      }
    });

    // 2. Sanitized useId() check for SVG filter urls
    if (content.includes("useId(") && content.includes("url(#")) {
      if (!/useId\(\)\.replace\(\s*\/:\/g\s*,\s*["']["']\s*\)/.test(content)) {
        errors.push(
          `${rel}: useId() paired with url(#...) must sanitize colons via .replace(/:/g, "")`
        );
      }
    }

    // 3. Layer 2 Studio Core isolation check
    if (rel.startsWith("src/studio/")) {
      if (/from\s+["'][^"']*projects\//.test(content)) {
        errors.push(`${rel}: Studio Core must never import from src/projects/`);
      }
    }
  }

  // 4. Project TOTAL_FRAMES arithmetic gate (TSX projects + Storyboard IR JSONs)
  const projectsDir = path.join(SRC_ROOT, "projects");
  if (fs.existsSync(projectsDir)) {
    for (const proj of fs.readdirSync(projectsDir, { withFileTypes: true })) {
      if (!proj.isDirectory()) continue;
      const projDir = path.join(projectsDir, proj.name);
      const constFile = path.join(projDir, "constants.ts");
      if (fs.existsSync(constFile)) {
        const src = fs.readFileSync(constFile, "utf8");
        const scenes = parseNumericObject(src, "SCENE_DURATIONS");
        const transitions = parseNumericObject(src, "SCENE_TRANSITION_DURATIONS");
        if (scenes && transitions) {
          const sceneSum = Object.values(scenes).reduce((a, b) => a + b, 0);
          const transSum = Object.values(transitions).reduce((a, b) => a + b, 0);
          const expectedTotal = sceneSum - transSum;
          checks.push({
            project: proj.name,
            kind: "tsx",
            sceneCount: Object.keys(scenes).length,
            transitionCount: Object.keys(transitions).length,
            sceneSum,
            transitionSum: transSum,
            expectedTotalFrames: expectedTotal,
          });
          if (Object.keys(transitions).length !== Object.keys(scenes).length - 1) {
            warnings.push(
              `projects/${proj.name}/constants.ts: transition count (${Object.keys(transitions).length}) != scene count - 1`
            );
          }
        }
      }

      const storyboardFile = path.join(projDir, "storyboard.json");
      if (fs.existsSync(storyboardFile)) {
        try {
          const sb = JSON.parse(fs.readFileSync(storyboardFile, "utf8"));
          const sbScenes = Array.isArray(sb.scenes) ? sb.scenes : [];
          if (sbScenes.length === 0) {
            errors.push(`projects/${proj.name}/storyboard.json: scenes array must not be empty`);
          } else {
            let sceneSum = 0;
            let transSum = 0;
            let transCount = 0;
            sbScenes.forEach((sc, idx) => {
              if (!Number.isInteger(sc.durationInFrames) || sc.durationInFrames < 30) {
                errors.push(
                  `projects/${proj.name}/storyboard.json: scene '${sc.id}' durationInFrames must be >= 30`
                );
              }
              sceneSum += Number(sc.durationInFrames || 0);
              if (
                idx < sbScenes.length - 1 &&
                sc.transitionOut &&
                sc.transitionOut.type !== "none" &&
                sc.transitionOut.durationInFrames > 0
              ) {
                transSum += Number(sc.transitionOut.durationInFrames);
                transCount += 1;
              }
            });
            checks.push({
              project: sb.id || proj.name,
              kind: "storyboard-ir",
              sceneCount: sbScenes.length,
              transitionCount: transCount,
              sceneSum,
              transitionSum: transSum,
              expectedTotalFrames: sceneSum - transSum,
            });
          }
        } catch (err) {
          errors.push(`projects/${proj.name}/storyboard.json: invalid JSON (${String(err)})`);
        }
      }

      const reelFile = path.join(projDir, "reel.json");
      if (fs.existsSync(reelFile)) {
        try {
          const reel = JSON.parse(fs.readFileSync(reelFile, "utf8"));
          if (!Number.isInteger(reel.durationInFrames) || reel.durationInFrames < 60) {
            errors.push(`projects/${proj.name}/reel.json: durationInFrames must be >= 60`);
          }
          if (reel.width !== 1080 || reel.height !== 1920) {
            warnings.push(
              `projects/${proj.name}/reel.json: expected 1080x1920 vertical dimensions (got ${reel.width}x${reel.height})`
            );
          }
          checks.push({
            project: reel.id || proj.name,
            kind: "creator-reel",
            sceneCount: 1,
            transitionCount: 0,
            sceneSum: reel.durationInFrames,
            transitionSum: 0,
            expectedTotalFrames: reel.durationInFrames,
          });
        } catch (err) {
          errors.push(`projects/${proj.name}/reel.json: invalid JSON (${String(err)})`);
        }
      }
    }
  }

  return {
    passed: errors.length === 0,
    filesScanned: files.length,
    errors,
    warnings,
    projects: checks,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const checkAudioIdx = process.argv.indexOf("--check-audio");
  if (checkAudioIdx !== -1) {
    const targetMp4 = process.argv[checkAudioIdx + 1];
    if (!targetMp4) {
      console.error("Usage: node tools/studio-harness/audit.mjs --check-audio <file.mp4>");
      process.exit(1);
    }
    const absPath = path.resolve(ENGINE_ROOT, targetMp4);
    if (!fs.existsSync(absPath)) {
      console.error(`Media file not found: ${absPath}`);
      process.exit(1);
    }
    const probe = execFileSync(
      "ffprobe",
      ["-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type,codec_name,sample_rate,channels", "-of", "json", absPath],
      { encoding: "utf8" }
    );
    const streams = JSON.parse(probe).streams ?? [];
    if (streams.length === 0) {
      console.error(`FAIL: No audio stream detected in ${absPath}`);
      process.exit(1);
    }
    let volLog = "";
    try {
      execFileSync(
        "ffmpeg",
        ["-hide_banner", "-i", absPath, "-af", "volumedetect", "-f", "null", "-"],
        { stdio: ["ignore", "pipe", "pipe"] }
      );
    } catch (e) {
      volLog = String(e.stderr || "");
    }
    if (!volLog) {
      const { spawnSync } = await import("node:child_process");
      const res = spawnSync("ffmpeg", ["-hide_banner", "-i", absPath, "-af", "volumedetect", "-f", "null", "-"], { encoding: "utf8" });
      volLog = `${res.stdout ?? ""}\n${res.stderr ?? ""}`;
    }
    const meanMatch = volLog.match(/mean_volume:\s*([-\d.]+)\s*dB/);
    const maxMatch = volLog.match(/max_volume:\s*([-\d.]+)\s*dB/);
    const meanDb = meanMatch ? Number(meanMatch[1]) : -Infinity;
    const maxDb = maxMatch ? Number(maxMatch[1]) : -Infinity;
    console.log(`Audio Audit (${path.basename(absPath)}): codec=${streams[0].codec_name} ${streams[0].sample_rate}Hz ch=${streams[0].channels}, mean_volume=${meanDb} dB, max_volume=${maxDb} dB`);
    const pass = meanDb > -24.0 && maxDb > -6.0;
    console.log(pass ? "Result: PASS (audible broadcast range)" : "Result: FAIL (audio below loudness threshold)");
    process.exit(pass ? 0 : 1);
  }

  const report = runAudit();
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Studio Audit: scanned ${report.filesScanned} files`);
    for (const p of report.projects) {
      console.log(
        `  Project '${p.project}': ${p.sceneCount} scenes (${p.sceneSum}f) - ${p.transitionCount} transitions (${p.transitionSum}f) = ${p.expectedTotalFrames} frames`
      );
    }
    if (report.warnings.length > 0) {
      console.log("Warnings:");
      report.warnings.forEach((w) => console.log(`  [WARN] ${w}`));
    }
    if (report.errors.length > 0) {
      console.error("Errors:");
      report.errors.forEach((e) => console.error(`  [ERR] ${e}`));
    } else {
      console.log("Result: PASS (0 errors)");
    }
  }
  process.exit(report.passed ? 0 : 1);
}
