import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ENGINE_ROOT = path.resolve(__dirname, "..", "..");
export const REPO_ROOT = path.resolve(ENGINE_ROOT, "..");
export const PIPELINE_DIR = path.join(REPO_ROOT, "pipeline");
export const INGEST_ROOT = path.join(ENGINE_ROOT, "public", "ingest");
export const REMOTION_CLI_JS = path.join(
  ENGINE_ROOT,
  "node_modules",
  "@remotion",
  "cli",
  "remotion-cli.js"
);

export const PYTHON_EXE =
  process.platform === "win32"
    ? path.join(PIPELINE_DIR, ".venv", "Scripts", "python.exe")
    : path.join(PIPELINE_DIR, ".venv", "bin", "python");

const MAX_OUTPUT_CHARS = 65536;

export function logErr(msg) {
  process.stderr.write(`[motion-studio-mcp] ${msg}\n`);
}

function appendTail(buf, chunk) {
  const next = buf + chunk;
  if (next.length <= MAX_OUTPUT_CHARS) return next;
  return next.slice(next.length - MAX_OUTPUT_CHARS);
}

export function runProcessAsync(
  cmd,
  args,
  { cwd = ENGINE_ROOT, timeoutMs = 300_000, shell = false, env } = {}
) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      shell,
      env: env ? { ...process.env, ...env } : process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            timedOut = true;
            logErr(`Command timed out after ${timeoutMs}ms: ${cmd} ${args.join(" ")}`);
            try {
              child.kill("SIGKILL");
            } catch {
              try {
                child.kill();
              } catch {
                // Ignore kill error
              }
            }
          }, timeoutMs)
        : null;

    child.stdout.on("data", (d) => {
      stdout = appendTail(stdout, d.toString("utf8"));
    });
    child.stderr.on("data", (d) => {
      const text = d.toString("utf8");
      stderr = appendTail(stderr, text);
    });
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (timedOut) {
        reject(
          new Error(
            `Process timed out after ${Math.round(timeoutMs / 1000)}s: ${path.basename(cmd)}\n${stderr.slice(-1200)}`
          )
        );
        return;
      }
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const detail = (stderr || stdout || "").trim().slice(-1800);
        reject(new Error(`Exit ${code}: ${detail}`));
      }
    });
  });
}

export function runRemotionCli(args, { timeoutMs = 600_000 } = {}) {
  if (fs.existsSync(REMOTION_CLI_JS)) {
    return runProcessAsync(process.execPath, [REMOTION_CLI_JS, ...args], {
      cwd: ENGINE_ROOT,
      timeoutMs,
      shell: false,
    });
  }
  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  return runProcessAsync(npxCmd, ["remotion", ...args], {
    cwd: ENGINE_ROOT,
    timeoutMs,
    shell: process.platform === "win32",
  });
}

function assertPythonReady() {
  if (!fs.existsSync(PYTHON_EXE)) {
    throw new Error(`Pipeline Python venv executable not found at: ${PYTHON_EXE}`);
  }
}

export function validateSlug(slug) {
  if (typeof slug !== "string" || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(slug.trim())) {
    throw new Error(
      `Invalid project slug '${String(slug)}'. Use 1-64 alphanumeric, hyphen, or underscore characters.`
    );
  }
  return slug.trim();
}

export function resolveExistingPath(rawPath) {
  if (typeof rawPath !== "string" || !rawPath.trim()) {
    throw new Error("Expected a non-empty file path.");
  }
  const clean = rawPath.trim();
  if (path.isAbsolute(clean)) {
    return path.resolve(clean);
  }
  const fromEngine = path.resolve(ENGINE_ROOT, clean);
  if (fs.existsSync(fromEngine)) {
    return fromEngine;
  }
  return path.resolve(REPO_ROOT, clean);
}

export function resolveOutputPath(rawPath, defaultAbsPath) {
  if (typeof rawPath !== "string" || !rawPath.trim()) {
    return defaultAbsPath;
  }
  const clean = rawPath.trim();
  if (path.isAbsolute(clean)) {
    return path.resolve(clean);
  }
  const norm = clean.replace(/\\/g, "/");
  if (norm.startsWith("motion-engine/") || norm.startsWith("pipeline/")) {
    return path.resolve(REPO_ROOT, clean);
  }
  return path.resolve(ENGINE_ROOT, clean);
}

function resolveInsideDir(baseDir, relPath) {
  if (typeof relPath !== "string" || !relPath.trim()) {
    throw new Error("Expected a non-empty relative path.");
  }
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, relPath.trim());
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error(`Path traversal rejected: '${relPath}' escapes '${resolvedBase}'.`);
  }
  return resolvedTarget;
}

function toPublicRelPath(absPath) {
  const publicRoot = path.join(ENGINE_ROOT, "public");
  const rel = path.relative(publicRoot, absPath).replace(/\\/g, "/");
  return rel.startsWith("..") ? null : rel;
}

function statArtifact(absPath) {
  if (!fs.existsSync(absPath)) {
    return { exists: false, path: absPath, relPath: toPublicRelPath(absPath), sizeBytes: 0, mtimeIso: null };
  }
  const st = fs.statSync(absPath);
  return {
    exists: st.isFile(),
    path: absPath,
    relPath: toPublicRelPath(absPath),
    sizeBytes: st.size,
    mtimeIso: st.mtime.toISOString(),
  };
}

function parseTrailingJson(stdoutText) {
  const trimmed = stdoutText.trim();
  if (!trimmed) {
    throw new Error("Subprocess produced empty stdout; expected JSON.");
  }
  const firstBrace = trimmed.indexOf("{");
  const firstBracket = trimmed.indexOf("[");
  let startIdx = -1;
  if (firstBrace !== -1 && firstBracket !== -1) {
    startIdx = Math.min(firstBrace, firstBracket);
  } else {
    startIdx = Math.max(firstBrace, firstBracket);
  }
  const candidate = startIdx > 0 ? trimmed.slice(startIdx) : trimmed;
  return JSON.parse(candidate);
}

async function ffprobeStreamsAndFormat(filePath, { vp9Decoder = false } = {}) {
  const args = ["-v", "error"];
  if (vp9Decoder) {
    args.push("-c:v", "libvpx-vp9");
  }
  args.push("-show_format", "-show_streams", "-of", "json", filePath);
  const { stdout } = await runProcessAsync("ffprobe", args, { timeoutMs: 30_000 });
  return JSON.parse(stdout);
}

function parseFrameRate(rateStr) {
  if (!rateStr || rateStr === "0/0" || rateStr === "N/A") return null;
  const parts = String(rateStr).split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    return den > 0 ? Number((num / den).toFixed(3)) : null;
  }
  const val = Number(rateStr);
  return Number.isFinite(val) ? val : null;
}

export async function msProjectStatus({ slug }) {
  const cleanSlug = validateSlug(slug);
  const slugDir = path.join(INGEST_ROOT, cleanSlug);
  const dirExists = fs.existsSync(slugDir) && fs.statSync(slugDir).isDirectory();
  const entries = dirExists ? fs.readdirSync(slugDir) : [];

  const beforeAfterFiles = entries
    .filter((f) => /^before_after.*\.(jpg|jpeg|png)$/i.test(f))
    .map((f) => statArtifact(path.join(slugDir, f)));
  const depthPreviewFiles = entries
    .filter((f) => /^depth_preview.*\.(jpg|jpeg|png)$/i.test(f))
    .map((f) => statArtifact(path.join(slugDir, f)));

  const previewDir = path.join(slugDir, "previews");
  const previewDirFiles =
    fs.existsSync(previewDir) && fs.statSync(previewDir).isDirectory()
      ? fs
          .readdirSync(previewDir)
          .filter((f) => /\.(png|jpg|jpeg)$/i.test(f))
          .map((f) => statArtifact(path.join(previewDir, f)))
      : [];
  const rootPreviews = entries
    .filter((f) => /^(contact[-_]sheet|preview|frame-\d+).*\.(png|jpg|jpeg)$/i.test(f))
    .map((f) => statArtifact(path.join(slugDir, f)));
  const previewStills = [...previewDirFiles, ...rootPreviews];

  const outDir = path.join(ENGINE_ROOT, "out");
  const outMp4s =
    fs.existsSync(outDir) && fs.statSync(outDir).isDirectory()
      ? fs
          .readdirSync(outDir)
          .filter((f) => f.toLowerCase().includes(cleanSlug.toLowerCase()) && f.endsWith(".mp4"))
          .map((f) => statArtifact(path.join(outDir, f)))
      : [];
  const slugFinalMp4s = entries
    .filter((f) => /^(final|render).*\.mp4$/i.test(f))
    .map((f) => statArtifact(path.join(slugDir, f)));
  const finalMp4s = [...slugFinalMp4s, ...outMp4s];

  const artifacts = {
    cleanVoice: statArtifact(path.join(slugDir, "clean_voice.wav")),
    masterVoice: statArtifact(path.join(slugDir, "master_voice.wav")),
    cutVideo: statArtifact(path.join(slugDir, "master_video.mp4")),
    gradedVideo: statArtifact(path.join(slugDir, "master_video_graded.mp4")),
    beforeAfterImages: beforeAfterFiles,
    cuts: statArtifact(path.join(slugDir, "cuts.json")),
    telemetry: statArtifact(path.join(slugDir, "studio_telemetry.json")),
    fgAlpha: statArtifact(path.join(slugDir, "fg_alpha.webm")),
    visionTelemetry: statArtifact(path.join(slugDir, "vision_telemetry.json")),
    depthPreviewImages: depthPreviewFiles,
    manifest: statArtifact(path.join(slugDir, "manifest.json")),
    previewStills,
    finalMp4s,
  };

  let telemetrySummary = null;
  if (artifacts.telemetry.exists) {
    try {
      const tel = JSON.parse(fs.readFileSync(artifacts.telemetry.path, "utf8"));
      telemetrySummary = {
        profile: tel.processingMeta?.profile ?? "creator-cam",
        mediaType: tel.source?.mediaType ?? null,
        fps: tel.source?.fps ?? null,
        width: tel.source?.width ?? null,
        height: tel.source?.height ?? null,
        originalDurationMs: tel.source?.originalDurationMs ?? null,
        cutDurationMs: tel.source?.cutDurationMs ?? null,
        postLufs: tel.processingMeta?.postLufs ?? null,
        wordCount: Array.isArray(tel.words) ? tel.words.length : 0,
        captionCount: Array.isArray(tel.captions) ? tel.captions.length : 0,
      };
    } catch {
      telemetrySummary = { error: "Failed to parse studio_telemetry.json" };
    }
  }

  let visionSummary = null;
  if (artifacts.visionTelemetry.exists) {
    try {
      const vis = JSON.parse(fs.readFileSync(artifacts.visionTelemetry.path, "utf8"));
      const frames = Array.isArray(vis.frames) ? vis.frames : [];
      const detected = frames.filter((f) => f?.faceBBox != null).length;
      visionSummary = {
        fps: vis.fps ?? null,
        frameCount: frames.length,
        facePresentFrames: detected,
        foregroundAlphaVideoPath: vis.foregroundAlphaVideoPath ?? null,
      };
    } catch {
      visionSummary = { error: "Failed to parse vision_telemetry.json" };
    }
  }

  let manifestSummary = null;
  if (artifacts.manifest.exists) {
    try {
      const man = JSON.parse(fs.readFileSync(artifacts.manifest.path, "utf8"));
      manifestSummary = {
        schemaVersion: man.schemaVersion ?? null,
        projectId: man.meta?.projectId ?? null,
        mode: man.meta?.mode ?? null,
        aspectRatio: man.meta?.aspectRatio ?? null,
        fps: man.meta?.fps ?? null,
        durationFrames: man.meta?.durationFrames ?? null,
        sceneCount: Array.isArray(man.scenes) ? man.scenes.length : 0,
      };
    } catch {
      manifestSummary = { error: "Failed to parse manifest.json" };
    }
  }

  const isAudioOnly = telemetrySummary?.mediaType === "audio" || telemetrySummary?.profile === "narrative-vo";
  const stage1Ready =
    artifacts.masterVoice.exists &&
    artifacts.telemetry.exists &&
    (isAudioOnly || artifacts.cutVideo.exists);
  const stage2Ready = isAudioOnly
    ? "not_applicable"
    : artifacts.gradedVideo.exists
      ? "ready"
      : "missing";
  const stage3Ready = isAudioOnly
    ? "not_applicable"
    : artifacts.fgAlpha.exists && artifacts.visionTelemetry.exists
      ? "ready"
      : "missing";

  const stages = {
    stage1_ingest: stage1Ready ? "ready" : "missing",
    stage2_grade: stage2Ready,
    stage3_depth: stage3Ready,
    stage4_manifest: artifacts.manifest.exists ? "ready" : "missing",
    stage4_preview: previewStills.length > 0 ? "ready" : "missing",
    stage4_final: finalMp4s.length > 0 ? "ready" : "missing",
  };

  let nextRecommendedStep = "ms_ingest_media";
  if (!stage1Ready) nextRecommendedStep = "ms_ingest_media";
  else if (stage2Ready === "missing") nextRecommendedStep = "ms_grade_and_scopes";
  else if (stage3Ready === "missing") nextRecommendedStep = "ms_extract_depth (or skip to Stage 4 if full-frame)";
  else if (!artifacts.manifest.exists) nextRecommendedStep = "author manifest.json -> ms_validate";
  else if (previewStills.length === 0) nextRecommendedStep = "ms_render_preview";
  else if (finalMp4s.length === 0) nextRecommendedStep = "ms_render_final";
  else nextRecommendedStep = "complete";

  return {
    slug: cleanSlug,
    ingestDir: slugDir,
    exists: dirExists,
    stages,
    artifacts,
    telemetrySummary,
    visionSummary,
    manifestSummary,
    nextRecommendedStep,
  };
}

export async function msIngestMedia(args) {
  assertPythonReady();
  const slug = validateSlug(args.slug);
  const profile = args.profile ?? "creator-cam";
  const outDir = path.join(INGEST_ROOT, slug);

  const ttsPrompt = args.scratch_tts ?? args.tts_text ?? null;
  if (!args.input_path && !ttsPrompt) {
    throw new Error("Provide 'input_path' (or 'tts_text' / 'scratch_tts' for narrative-vo).");
  }

  const pyArgs = [
    path.join(PIPELINE_DIR, "ingest.py"),
    "--out-dir",
    outDir,
    "--slug",
    slug,
    "--profile",
    profile,
  ];

  if (args.input_path) {
    const absInput = resolveExistingPath(args.input_path);
    if (!fs.existsSync(absInput)) {
      throw new Error(`Input media file not found: ${absInput}`);
    }
    pyArgs.push("--input", absInput);
  } else if (ttsPrompt) {
    pyArgs.push("--scratch-tts", String(ttsPrompt));
    if (args.tts_backend) pyArgs.push("--tts-backend", String(args.tts_backend));
    if (args.tts_voice) pyArgs.push("--tts-voice", String(args.tts_voice));
  }

  if (args.exclude_ranges) pyArgs.push("--exclude-ranges", String(args.exclude_ranges));
  if (args.denoise_mix !== undefined) pyArgs.push("--denoise-mix", String(args.denoise_mix));
  if (args.hflip) pyArgs.push("--hflip");
  if (args.grade_preset) pyArgs.push("--grade-preset", String(args.grade_preset));
  if (args.extract_vision !== undefined) {
    pyArgs.push("--extract-vision", args.extract_vision ? "true" : "false");
  }
  if (args.max_pause_ms !== undefined) pyArgs.push("--max-pause-ms", String(args.max_pause_ms));
  if (args.no_auto_cut) pyArgs.push("--no-auto-cut");
  if (args.whisper_model) pyArgs.push("--whisper-model", String(args.whisper_model));
  if (args.mode) pyArgs.push("--mode", String(args.mode));
  if (args.fps !== undefined) pyArgs.push("--fps", String(args.fps));
  if (args.max_caption_words !== undefined) {
    pyArgs.push("--max-caption-words", String(args.max_caption_words));
  }
  if (args.denoise) pyArgs.push("--denoise", String(args.denoise));
  if (args.target_lufs !== undefined) pyArgs.push("--target-lufs", String(args.target_lufs));

  const { stdout, stderr } = await runProcessAsync(PYTHON_EXE, pyArgs, {
    cwd: REPO_ROOT,
    timeoutMs: 600_000,
  });

  const summary = parseTrailingJson(stdout);
  const telPath = path.join(outDir, "studio_telemetry.json");
  const tel = JSON.parse(fs.readFileSync(telPath, "utf8"));
  const masterVoicePath = path.join(outDir, "master_voice.wav");
  const masterVideoPath = path.join(outDir, "master_video.mp4");

  let avDriftMs = 0;
  if (fs.existsSync(masterVideoPath) && fs.existsSync(masterVoicePath)) {
    const vProbe = await ffprobeStreamsAndFormat(masterVideoPath);
    const aProbe = await ffprobeStreamsAndFormat(masterVoicePath);
    const vDurMs = Math.round(Number(vProbe.format?.duration ?? 0) * 1000);
    const aDurMs = Math.round(Number(aProbe.format?.duration ?? 0) * 1000);
    avDriftMs = Math.abs(vDurMs - aDurMs);
  }

  const cuts = Array.isArray(tel.cuts) ? tel.cuts : [];
  const captions = Array.isArray(tel.captions) ? tel.captions : [];
  const words = Array.isArray(tel.words) ? tel.words : [];
  const transcriptSummary = captions.map((c) => ({
    id: c.id,
    startMs: c.startMs,
    endMs: c.endMs,
    text: c.text,
  }));

  const targetLufs = Number(tel.processingMeta?.cutConfig?.targetLufs ?? -14);
  const postLufs = Number(tel.processingMeta?.postLufs ?? -99);
  const lufsOk = Math.abs(postLufs - targetLufs) <= 0.8;
  const avOk = avDriftMs <= 34;

  return {
    passed: lufsOk && avOk,
    slug,
    profile: tel.processingMeta?.profile ?? profile,
    outDir,
    postLufs,
    preLufs: tel.processingMeta?.preLufs ?? null,
    truePeakDb: tel.processingMeta?.truePeakDb ?? null,
    denoiseEngine: tel.processingMeta?.denoiseEngine ?? summary.denoiseEngine,
    avDriftMs,
    cutStats: {
      originalDurationMs: tel.source?.originalDurationMs ?? 0,
      cutDurationMs: tel.source?.cutDurationMs ?? 0,
      timeSavedMs: tel.source?.timeSavedMs ?? 0,
      keptSegments: cuts.filter((c) => c.kept).length,
      removedSegments: cuts.filter((c) => !c.kept).length,
      excludedSegments: cuts.filter((c) => c.reason === "excluded").length,
    },
    wordCount: words.length,
    captionCount: captions.length,
    transcriptSummary,
    fullTranscript: words.map((w) => w.text).join(" "),
    artifacts: {
      cleanVoicePath: path.join(outDir, "clean_voice.wav"),
      masterVoicePath,
      masterVideoPath: fs.existsSync(masterVideoPath) ? masterVideoPath : null,
      cutsPath: path.join(outDir, "cuts.json"),
      telemetryPath: telPath,
      fgAlphaPath: fs.existsSync(path.join(outDir, "fg_alpha.webm"))
        ? path.join(outDir, "fg_alpha.webm")
        : null,
      visionTelemetryPath: fs.existsSync(path.join(outDir, "vision_telemetry.json"))
        ? path.join(outDir, "vision_telemetry.json")
        : null,
      relAssets: tel.assets,
    },
    stderrTail: stderr.trim().slice(-800) || null,
  };
}

export async function msGradeAndScopes(args) {
  assertPythonReady();
  const slug = validateSlug(args.slug);
  const slugDir = path.join(INGEST_ROOT, slug);
  const inputPath = args.input_rel_path
    ? resolveInsideDir(slugDir, args.input_rel_path)
    : path.join(slugDir, "master_video.mp4");

  if (!fs.existsSync(inputPath)) {
    throw new Error(`Stage 2 input video not found: ${inputPath}`);
  }

  const gradedVideoPath = path.join(slugDir, "master_video_graded.mp4");
  const beforeAfterPath = path.join(slugDir, "before_after.jpg");
  const preset =
    args.preset ?? (args.grade_json ? "none" : "clean-neutral");
  const sampleTimeSec =
    args.sample_time_sec !== undefined ? Number(args.sample_time_sec) : 1.0;

  const gradeArgs = [
    path.join(PIPELINE_DIR, "color_grade.py"),
    "--input",
    inputPath,
    "--output",
    gradedVideoPath,
    "--preset",
    preset,
    "--compare-out",
    beforeAfterPath,
    "--compare-at",
    String(sampleTimeSec),
  ];

  if (args.grade_json) {
    const serialized =
      typeof args.grade_json === "string"
        ? args.grade_json
        : JSON.stringify(args.grade_json);
    gradeArgs.push("--grade-json", serialized);
  }
  if (args.hflip) {
    gradeArgs.push("--hflip");
  }

  const gradeRes = await runProcessAsync(PYTHON_EXE, gradeArgs, {
    cwd: REPO_ROOT,
    timeoutMs: 300_000,
  });
  const gradeJson = parseTrailingJson(gradeRes.stdout);

  const scopesArgs = [
    path.join(PIPELINE_DIR, "visual_qa.py"),
    "scopes",
    "--input",
    gradedVideoPath,
    "--num-samples",
    "5",
  ];
  const scopesRes = await runProcessAsync(PYTHON_EXE, scopesArgs, {
    cwd: REPO_ROOT,
    timeoutMs: 120_000,
  });
  const scopes = parseTrailingJson(scopesRes.stdout);

  const warnings = Array.isArray(scopes.warnings) ? scopes.warnings : [];
  const clippingBad =
    Number(scopes.highlight_clip_pct ?? 0) > 2.0 ||
    Number(scopes.shadow_clip_pct ?? 0) > 5.0;

  return {
    passed: !clippingBad && warnings.length === 0,
    clippingPassed: !clippingBad,
    slug,
    inputVideoPath: inputPath,
    gradedVideoPath,
    gradedVideoRelPath: toPublicRelPath(gradedVideoPath),
    beforeAfterPath,
    preset,
    filtergraph: gradeJson.filtergraph ?? "",
    spec: gradeJson.spec ?? {},
    scopes,
    warnings,
    stderrTail: (gradeRes.stderr + "\n" + scopesRes.stderr).trim().slice(-800) || null,
  };
}

export async function msExtractDepth(args) {
  assertPythonReady();
  const slug = validateSlug(args.slug);
  const slugDir = path.join(INGEST_ROOT, slug);

  let inputPath;
  if (args.input_rel_path) {
    inputPath = resolveInsideDir(slugDir, args.input_rel_path);
  } else {
    const graded = path.join(slugDir, "master_video_graded.mp4");
    const rawCut = path.join(slugDir, "master_video.mp4");
    inputPath = fs.existsSync(graded) ? graded : rawCut;
  }

  if (!fs.existsSync(inputPath)) {
    throw new Error(`Stage 3 input video not found: ${inputPath}`);
  }

  const previewOut = path.join(slugDir, "depth_preview.jpg");
  const visArgs = [
    path.join(PIPELINE_DIR, "vision.py"),
    "--input",
    inputPath,
    "--out-dir",
    slugDir,
    "--preview-out",
    previewOut,
  ];
  if (args.fps !== undefined) visArgs.push("--fps", String(args.fps));
  if (args.max_side !== undefined) visArgs.push("--max-side", String(args.max_side));
  if (args.downsample_ratio !== undefined) {
    visArgs.push("--downsample-ratio", String(args.downsample_ratio));
  }

  const { stdout, stderr } = await runProcessAsync(PYTHON_EXE, visArgs, {
    cwd: REPO_ROOT,
    timeoutMs: 600_000,
  });
  const visSummary = parseTrailingJson(stdout);

  const fgAlphaPath = path.join(slugDir, "fg_alpha.webm");
  const visionTelPath = path.join(slugDir, "vision_telemetry.json");
  const vp9Probe = await ffprobeStreamsAndFormat(fgAlphaPath, { vp9Decoder: true });
  const vStream = (vp9Probe.streams ?? []).find((s) => s.codec_type === "video") ?? {};

  const visionTel = JSON.parse(fs.readFileSync(visionTelPath, "utf8"));
  const frames = Array.isArray(visionTel.frames) ? visionTel.frames : [];
  const boxes = frames.map((f) => f?.faceBBox).filter(Boolean);
  let meanFaceBBox = null;
  if (boxes.length > 0) {
    const sum = boxes.reduce(
      (acc, b) => ({
        x: acc.x + b.x,
        y: acc.y + b.y,
        width: acc.width + b.width,
        height: acc.height + b.height,
      }),
      { x: 0, y: 0, width: 0, height: 0 }
    );
    meanFaceBBox = {
      x: Number((sum.x / boxes.length).toFixed(4)),
      y: Number((sum.y / boxes.length).toFixed(4)),
      width: Number((sum.width / boxes.length).toFixed(4)),
      height: Number((sum.height / boxes.length).toFixed(4)),
    };
  }

  const alphaPassed = Boolean(visSummary.alphaVerification?.passed);

  return {
    passed: alphaPassed,
    slug,
    inputVideoPath: inputPath,
    fgAlphaPath,
    fgAlphaRelPath: toPublicRelPath(fgAlphaPath),
    fgAlphaSizeBytes: visSummary.fgAlphaSizeBytes ?? fs.statSync(fgAlphaPath).size,
    visionTelemetryPath: visionTelPath,
    visionTelemetryRelPath: toPublicRelPath(visionTelPath),
    depthPreviewPath: fs.existsSync(previewOut) ? previewOut : null,
    alphaVerification: visSummary.alphaVerification ?? null,
    ffprobeAlphaPixFmt: vStream.pix_fmt ?? null,
    faceSummary: {
      totalFrames: visSummary.totalFrames ?? frames.length,
      faceDetectionCoveragePct: visSummary.faceDetectionCoveragePct ?? 0,
      meanFaceBBox,
    },
    timings: {
      elapsedSec: visSummary.elapsedSec ?? null,
      faceTrackSec: visSummary.faceTrackSec ?? null,
      mattingSec: visSummary.mattingSec ?? null,
    },
    stderrTail: stderr.trim().slice(-800) || null,
  };
}

export async function msValidate(args) {
  const engine = args.engine === "story" ? "story" : "creator";

  const auditRes = await runProcessAsync(
    process.execPath,
    [path.join(ENGINE_ROOT, "tools", "studio-harness", "audit.mjs"), "--json"],
    { cwd: ENGINE_ROOT, timeoutMs: 60_000 }
  );
  const auditReport = parseTrailingJson(auditRes.stdout);

  const criticArgs = [
    path.join(ENGINE_ROOT, "tools", "v2", "ts-exec.mjs"),
    "tools/v2/run-critic.ts",
    "--json",
    "--profile",
    engine,
  ];

  let resolvedManifest = null;
  let manifestJson = null;
  if (args.manifest_path) {
    resolvedManifest = resolveExistingPath(args.manifest_path);
    if (!fs.existsSync(resolvedManifest)) {
      throw new Error(`Manifest file not found: ${resolvedManifest}`);
    }
    manifestJson = JSON.parse(fs.readFileSync(resolvedManifest, "utf8"));
    criticArgs.push("--manifest", resolvedManifest);
  }

  let resolvedTelemetry = null;
  if (args.telemetry_path) {
    resolvedTelemetry = resolveExistingPath(args.telemetry_path);
    if (!fs.existsSync(resolvedTelemetry)) {
      throw new Error(`Telemetry file not found: ${resolvedTelemetry}`);
    }
    criticArgs.push("--telemetry", resolvedTelemetry);
  } else if (manifestJson?.inputs?.telemetryPath) {
    const candidate = path.join(
      ENGINE_ROOT,
      "public",
      String(manifestJson.inputs.telemetryPath).replace(/\\/g, "/").replace(/^\/+/, "")
    );
    if (fs.existsSync(candidate)) {
      resolvedTelemetry = candidate;
      criticArgs.push("--telemetry", candidate);
    }
  }

  let resolvedVision = null;
  if (args.vision_telemetry_path) {
    resolvedVision = resolveExistingPath(args.vision_telemetry_path);
    if (!fs.existsSync(resolvedVision)) {
      throw new Error(`Vision telemetry file not found: ${resolvedVision}`);
    }
    criticArgs.push("--vision", resolvedVision);
  } else if (manifestJson?.inputs?.visionTelemetryPath) {
    const candidate = path.join(
      ENGINE_ROOT,
      "public",
      String(manifestJson.inputs.visionTelemetryPath).replace(/\\/g, "/").replace(/^\/+/, "")
    );
    if (fs.existsSync(candidate)) {
      resolvedVision = candidate;
      criticArgs.push("--vision", candidate);
    }
  }

  let criticRaw = "";
  let criticStderr = "";
  let criticExitCode = 0;
  try {
    const cRes = await runProcessAsync(process.execPath, criticArgs, {
      cwd: ENGINE_ROOT,
      timeoutMs: 60_000,
    });
    criticRaw = cRes.stdout;
    criticStderr = cRes.stderr;
  } catch (err) {
    criticExitCode = 1;
    // run-critic.ts exits 1 on FAIL while still printing JSON to stdout; re-run via spawn-capture fallback if needed
    const fallback = await new Promise((resolve) => {
      const child = spawn(process.execPath, criticArgs, {
        cwd: ENGINE_ROOT,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let out = "";
      let errText = "";
      child.stdout.on("data", (d) => (out += d.toString("utf8")));
      child.stderr.on("data", (d) => (errText += d.toString("utf8")));
      child.on("close", (code) => resolve({ out, errText, code }));
    });
    criticRaw = fallback.out;
    criticStderr = fallback.errText;
    criticExitCode = fallback.code ?? 1;
  }

  const parsedCritic = parseTrailingJson(criticRaw);
  const results = Array.isArray(parsedCritic)
    ? parsedCritic
    : parsedCritic.results ?? [];
  const zodErrors = Array.isArray(parsedCritic.zodErrors)
    ? parsedCritic.zodErrors
    : [];

  const allFixItems = results.flatMap((r) => r.report?.fixList ?? []);
  const errors = [
    ...(auditReport.errors ?? []),
    ...zodErrors,
    ...allFixItems
      .filter((f) => f.severity === "ERROR")
      .map((f) => `[${f.ruleId}] (${f.startSec}s-${f.endSec}s) ${f.message} -> ${f.suggestedAction}`),
  ];
  const warnings = [
    ...(auditReport.warnings ?? []),
    ...allFixItems
      .filter((f) => f.severity === "WARN")
      .map((f) => `[${f.ruleId}] (${f.startSec}s-${f.endSec}s) ${f.message}`),
  ];

  const scores = results.map((r) => Number(r.report?.score ?? 0));
  const minScore = scores.length > 0 ? Math.min(...scores) : 0;
  const criticPassed =
    criticExitCode === 0 &&
    zodErrors.length === 0 &&
    results.every((r) => r.report?.verdict === "PASS");

  return {
    passed: Boolean(auditReport.passed) && criticPassed,
    engine,
    manifestPath: resolvedManifest,
    telemetryPath: resolvedTelemetry,
    visionTelemetryPath: resolvedVision,
    score: minScore,
    audit: auditReport,
    zod: {
      telemetryValid: parsedCritic.telemetryValid ?? null,
      visionValid: parsedCritic.visionValid ?? null,
      errors: zodErrors,
    },
    critic: results,
    errors,
    warnings,
    stderrTail: criticStderr.trim().slice(-600) || null,
  };
}

function inferCompositionId(manifestPath, explicitCompId) {
  if (explicitCompId) return explicitCompId;
  if (manifestPath && fs.existsSync(manifestPath)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (Array.isArray(m?.beats)) {
        return m?.meta?.aspectRatio === "16:9"
          ? "MotionStory-16x9"
          : "MotionStory-9x16";
      }
      if (m?.meta?.aspectRatio === "16:9") return "MotionStudioV2-16x9";
    } catch {
      // Fall back to 9x16
    }
  }
  return "MotionStudioV2-9x16";
}

export async function msRenderPreview(args) {
  const absManifest = args.manifest_path
    ? resolveExistingPath(args.manifest_path)
    : null;
  if (absManifest && !fs.existsSync(absManifest)) {
    throw new Error(`Manifest file not found: ${absManifest}`);
  }

  const compositionId = inferCompositionId(absManifest, args.composition_id);
  const defaultOutDir = absManifest
    ? path.join(path.dirname(absManifest), "previews")
    : path.join(ENGINE_ROOT, "out", "previews");
  const outDir = resolveOutputPath(args.out_dir, defaultOutDir);
  fs.mkdirSync(outDir, { recursive: true });

  const requestedFrames = Array.isArray(args.frames)
    ? args.frames.map((n) => Math.max(0, Math.round(Number(n)))).filter(Number.isFinite)
    : [];
  const wantContactSheet =
    args.contact_sheet !== undefined
      ? Boolean(args.contact_sheet)
      : requestedFrames.length === 0;

  const stillPaths = [];
  let stderrAgg = "";

  if (requestedFrames.length > 0 && !wantContactSheet) {
    const stillScale = args.scale !== undefined ? Number(args.scale) : 0.75;
    for (const f of requestedFrames) {
      const outPng = path.join(outDir, `frame-${f}.png`);
      const cliArgs = [
        "still",
        compositionId,
        outPng,
        `--frame=${f}`,
        `--scale=${stillScale}`,
        "--overwrite",
      ];
      if (absManifest) cliArgs.push(`--props=${absManifest}`);
      const res = await runRemotionCli(cliArgs, { timeoutMs: 300_000 });
      stderrAgg += res.stderr;
      stillPaths.push(outPng);
    }
  }

  let contactSheetPath = null;
  let renderedFrames = requestedFrames;

  if (wantContactSheet) {
    const csOut = path.join(outDir, "contact-sheet.png");
    const csScale = args.scale !== undefined ? Number(args.scale) : 0.5;
    const csArgs = [
      path.join(ENGINE_ROOT, "tools", "studio-harness", "contact-sheet.mjs"),
      `--comp=${compositionId}`,
      `--out=${csOut}`,
      `--scale=${csScale}`,
      "--json",
    ];
    if (absManifest) csArgs.push(`--props=${absManifest}`);
    if (requestedFrames.length > 0) csArgs.push(`--frames=${requestedFrames.join(",")}`);

    const csRes = await runProcessAsync(process.execPath, csArgs, {
      cwd: ENGINE_ROOT,
      timeoutMs: 300_000,
    });
    stderrAgg += csRes.stderr;
    const csJson = parseTrailingJson(csRes.stdout);
    contactSheetPath = csJson.outPath ?? csOut;
    renderedFrames = csJson.frames ?? requestedFrames;

    // Also render individual stills if frames were explicitly listed alongside contact_sheet=true
    if (requestedFrames.length > 0) {
      const stillScale = args.scale !== undefined ? Number(args.scale) : 0.75;
      for (const f of requestedFrames) {
        const outPng = path.join(outDir, `frame-${f}.png`);
        const cliArgs = [
          "still",
          compositionId,
          outPng,
          `--frame=${f}`,
          `--scale=${stillScale}`,
          "--overwrite",
        ];
        if (absManifest) cliArgs.push(`--props=${absManifest}`);
        const res = await runRemotionCli(cliArgs, { timeoutMs: 300_000 });
        stderrAgg += res.stderr;
        stillPaths.push(outPng);
      }
    }
  }

  return {
    passed: true,
    compositionId,
    manifestPath: absManifest,
    outDir,
    contactSheetPath,
    stillPaths,
    renderedFrames,
    stderrTail: stderrAgg.trim().slice(-800) || null,
  };
}

export async function msRenderFinal(args) {
  const absManifest = args.manifest_path
    ? resolveExistingPath(args.manifest_path)
    : null;
  if (absManifest && !fs.existsSync(absManifest)) {
    throw new Error(`Manifest file not found: ${absManifest}`);
  }

  const compositionId = inferCompositionId(absManifest, args.composition_id);
  const defaultOutPath = absManifest
    ? path.join(path.dirname(absManifest), "final.mp4")
    : path.join(ENGINE_ROOT, "out", `${compositionId}.mp4`);
  const absOutPath = resolveOutputPath(args.out_path, defaultOutPath);
  fs.mkdirSync(path.dirname(absOutPath), { recursive: true });

  const concurrency = Math.max(1, Math.min(4, Number(args.concurrency ?? 3)));
  const cliArgs = [
    "render",
    compositionId,
    absOutPath,
    `--concurrency=${concurrency}`,
    "--overwrite",
  ];
  if (absManifest) cliArgs.push(`--props=${absManifest}`);

  const t0 = performance.now();
  const res = await runRemotionCli(cliArgs, { timeoutMs: 1_200_000 });
  const renderTimeMs = Math.round(performance.now() - t0);

  if (!fs.existsSync(absOutPath) || fs.statSync(absOutPath).size === 0) {
    throw new Error(`Render finished without producing a valid MP4 at: ${absOutPath}`);
  }

  const probe = await ffprobeStreamsAndFormat(absOutPath);
  const streams = probe.streams ?? [];
  const vStream = streams.find((s) => s.codec_type === "video") ?? null;
  const aStream = streams.find((s) => s.codec_type === "audio") ?? null;
  const durationSec = Number(probe.format?.duration ?? 0);
  const durationMs = Math.round(durationSec * 1000);
  const fileSizeBytes = fs.statSync(absOutPath).size;

  return {
    passed: Boolean(vStream) && Boolean(aStream) && durationMs > 0 && fileSizeBytes > 0,
    compositionId,
    manifestPath: absManifest,
    outPath: absOutPath,
    fileSizeBytes,
    durationMs,
    durationSec: Number(durationSec.toFixed(3)),
    width: vStream?.width ?? null,
    height: vStream?.height ?? null,
    fps: parseFrameRate(vStream?.r_frame_rate),
    videoCodec: vStream?.codec_name ?? null,
    audioCodec: aStream?.codec_name ?? null,
    audioSampleRate: aStream?.sample_rate ? Number(aStream.sample_rate) : null,
    renderTimeMs,
    stderrTail: res.stderr.trim().slice(-800) || null,
  };
}
