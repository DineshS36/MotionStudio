import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { runAudit } from "./audit.mjs";
import {
  ENGINE_ROOT,
  logErr,
  msExtractDepth,
  msGradeAndScopes,
  msIngestMedia,
  msProjectStatus,
  msRenderFinal,
  msRenderPreview,
  msValidate,
  runProcessAsync,
  runRemotionCli,
} from "./ms-tools.mjs";

const TOOLS = [
  {
    name: "studio_audit",
    description:
      "Run static determinism, SVG filter id sanitization, backdropFilter, Studio Core isolation, and timeline arithmetic checks across src/.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "studio_generate_sfx",
    description:
      "Synthesize deterministic 16-bit PCM WAV SFX assets with 4ms fade envelopes into public/sfx/.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "studio_contact_sheet",
    description:
      "Generate a 3x3 FFmpeg contact sheet PNG from an existing MP4 or by rendering 9 strategic keyframes via @remotion/bundler + renderStill.",
    inputSchema: {
      type: "object",
      properties: {
        inputVideo: { type: "string" },
        comp: { type: "string" },
        outputPng: { type: "string" },
        props: { type: "string" },
        step: { type: "number" },
        scale: { type: "number" },
      },
    },
  },
  {
    name: "studio_profile_render",
    description:
      "Measure one-time bundleTimeMs and pure renderMs per scene across all scenes of a composition.",
    inputSchema: {
      type: "object",
      properties: {
        comp: { type: "string" },
        scale: { type: "number" },
        budgetMs: { type: "number" },
      },
    },
  },
  {
    name: "studio_render_slice",
    description:
      "Render a frame range slice to MP4 at safe concurrency (default 3) and return { outPath, durationMs, fileSizeBytes }.",
    inputSchema: {
      type: "object",
      required: ["startFrame", "endFrame"],
      properties: {
        comp: { type: "string" },
        startFrame: { type: "number" },
        endFrame: { type: "number" },
        scale: { type: "number" },
        concurrency: { type: "number" },
        outPath: { type: "string" },
        props: { type: "string" },
      },
    },
  },
  {
    name: "ms_project_status",
    description:
      "Inspect motion-engine/public/ingest/<slug>/ artifacts, sizes, timestamps, and Stage 1-4 readiness so runs can resume cleanly from cached artifacts.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: { type: "string", description: "Project slug under motion-engine/public/ingest/<slug>/." },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ms_ingest_media",
    description:
      "Stage 1 ingest: DPDFNet2/FFmpeg denoise, -14 LUFS mastering, Silero VAD + faster-whisper word alignment, and smart-cut EDL into motion-engine/public/ingest/<slug>/.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        input_path: { type: "string", description: "Path to raw talking-head video or voiceover audio." },
        slug: { type: "string", description: "Target project slug under motion-engine/public/ingest/<slug>/." },
        profile: { type: "string", enum: ["creator-cam", "narrative-vo"], default: "creator-cam" },
        exclude_ranges: { type: "string", description: "Comma-separated raw ms ranges to drop, e.g. '1200-3400,15000-17500'." },
        denoise_mix: { type: "number", minimum: 0, maximum: 1 },
        hflip: { type: "boolean" },
        grade_preset: {
          type: "string",
          enum: [
            "none",
            "clean-neutral",
            "cyber-studio",
            "obsidian-studio",
            "warm-editorial",
            "high-contrast-mono",
          ],
        },
        extract_vision: { type: "boolean" },
        max_pause_ms: { type: "number", minimum: 0 },
        no_auto_cut: { type: "boolean" },
        whisper_model: { type: "string", enum: ["base.en", "small.en", "tiny.en"] },
        mode: { type: "string", enum: ["talking-head", "voiceover"] },
        fps: { type: "number" },
        max_caption_words: { type: "number" },
        denoise: { type: "string", enum: ["auto", "onnx", "ffmpeg", "off", "deepfilter"] },
        target_lufs: { type: "number" },
        tts_text: { type: "string" },
        scratch_tts: { type: "string" },
        tts_backend: { type: "string", enum: ["auto", "kokoro", "edge-tts", "windows-sapi"] },
        tts_voice: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ms_grade_and_scopes",
    description:
      "Stage 2 color grade & QA: run color_grade.py, generate before_after.jpg, and compute numeric Rec.709 scopes via visual_qa.py.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: { type: "string" },
        input_rel_path: { type: "string", description: "Optional relative path inside ingest/<slug>/ (defaults to master_video.mp4)." },
        preset: {
          type: "string",
          enum: [
            "none",
            "clean-neutral",
            "cyber-studio",
            "obsidian-studio",
            "warm-editorial",
            "high-contrast-mono",
          ],
        },
        grade_json: {
          oneOf: [{ type: "string" }, { type: "object" }],
          description: "Grade override JSON string, file path, or object.",
        },
        hflip: { type: "boolean" },
        sample_time_sec: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ms_extract_depth",
    description:
      "Stage 3 CV depth & face tracking: run pure-ONNX RVM VP9 alpha matting (fg_alpha.webm) and 10Hz UltraFace tracking (vision_telemetry.json) with alpha verification.",
    inputSchema: {
      type: "object",
      required: ["slug"],
      properties: {
        slug: { type: "string" },
        input_rel_path: {
          type: "string",
          description: "Optional relative path inside ingest/<slug>/ (defaults to master_video_graded.mp4 or master_video.mp4).",
        },
        max_side: { type: "number" },
        fps: { type: "number" },
        downsample_ratio: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ms_validate",
    description:
      "Stage 4 pre-render QA gate: run audit.mjs, Zod schema validation, and MotionCritic (engine='creator') or StoryValidator (engine='story' for ShotSheet v2.0.0).",
    inputSchema: {
      type: "object",
      properties: {
        engine: { type: "string", enum: ["creator", "story"], default: "creator" },
        manifest_path: { type: "string" },
        telemetry_path: { type: "string" },
        vision_telemetry_path: { type: "string" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ms_render_preview",
    description:
      "Stage 4 visual proof: render specific keyframe stills and/or a 3x3 contact sheet PNG via Remotion --props=<manifest_path>.",
    inputSchema: {
      type: "object",
      properties: {
        composition_id: { type: "string", description: "Defaults to MotionStory-9x16/16x9 for ShotSheets or MotionStudioV2-9x16/16x9 for SceneManifests." },
        manifest_path: { type: "string" },
        frames: { type: "array", items: { type: "number" } },
        contact_sheet: { type: "boolean" },
        out_dir: { type: "string" },
        scale: { type: "number" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "ms_render_final",
    description:
      "Stage 4 final render: export full MP4 with --concurrency=3 and --props=<manifest_path>, then verify codec/duration/resolution via ffprobe.",
    inputSchema: {
      type: "object",
      properties: {
        composition_id: { type: "string" },
        manifest_path: { type: "string" },
        out_path: { type: "string" },
        concurrency: { type: "number" },
      },
      additionalProperties: false,
    },
  },
];

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

async function handleRequest(req) {
  const { id, method, params } = req;

  if (method === "initialize") {
    send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "motion-studio-harness", version: "2.0.0" },
      },
    });
    return;
  }

  if (method === "notifications/initialized") {
    return;
  }

  if (method === "ping") {
    send({ jsonrpc: "2.0", id, result: {} });
    return;
  }

  if (method === "tools/list") {
    send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    return;
  }

  if (method === "tools/call") {
    const name = params?.name;
    const args = params?.arguments ?? {};
    try {
      let payload;
      if (name === "studio_audit") {
        payload = runAudit();
      } else if (name === "studio_generate_sfx") {
        const res = await runProcessAsync(process.execPath, [
          path.join(ENGINE_ROOT, "tools", "generate-sfx.mjs"),
        ]);
        payload = { output: res.stdout.trim() };
      } else if (name === "studio_contact_sheet") {
        const csArgs = [
          path.join(ENGINE_ROOT, "tools", "studio-harness", "contact-sheet.mjs"),
        ];
        if (args.inputVideo) {
          csArgs.push(String(args.inputVideo));
          if (args.outputPng) csArgs.push(String(args.outputPng));
          if (args.step !== undefined) csArgs.push(String(args.step));
          const res = await runProcessAsync(process.execPath, csArgs, {
            timeoutMs: 120_000,
          });
          payload = { output: res.stdout.trim() };
        } else {
          csArgs.push(
            `--comp=${args.comp ?? "MotionStudioV2-9x16"}`,
            `--scale=${args.scale ?? 0.5}`,
            "--json"
          );
          if (args.outputPng) csArgs.push(`--out=${args.outputPng}`);
          if (args.props) csArgs.push(`--props=${args.props}`);
          const res = await runProcessAsync(process.execPath, csArgs, {
            timeoutMs: 300_000,
          });
          payload = JSON.parse(res.stdout.trim());
        }
      } else if (name === "studio_profile_render") {
        const profArgs = [
          path.join(ENGINE_ROOT, "tools", "studio-harness", "profile-render.mjs"),
          `--comp=${args.comp ?? "MotionStudioV2-9x16"}`,
          `--scale=${args.scale ?? 1}`,
          `--budget=${args.budgetMs ?? 1500}`,
          "--json",
        ];
        const res = await runProcessAsync(process.execPath, profArgs, {
          timeoutMs: 300_000,
        });
        payload = JSON.parse(res.stdout.trim());
      } else if (name === "studio_render_slice") {
        const comp = args.comp ?? "MotionStudioV2-9x16";
        const startFrame = Number(args.startFrame);
        const endFrame = Number(args.endFrame);
        const scale = Number(args.scale ?? 0.75);
        const concurrency = Number(args.concurrency ?? 3);
        const outPath = path.resolve(
          ENGINE_ROOT,
          args.outPath ?? `out/slice-${comp}-${startFrame}-${endFrame}.mp4`
        );
        fs.mkdirSync(path.dirname(outPath), { recursive: true });

        const cliArgs = [
          "render",
          comp,
          outPath,
          `--frames=${startFrame}-${endFrame}`,
          `--scale=${scale}`,
          `--concurrency=${concurrency}`,
        ];
        if (args.props) {
          cliArgs.push(`--props=${path.resolve(ENGINE_ROOT, String(args.props))}`);
        }
        const t0 = performance.now();
        await runRemotionCli(cliArgs, { timeoutMs: 600_000 });
        const durationMs = Math.round(performance.now() - t0);
        const fileSizeBytes = fs.statSync(outPath).size;
        payload = { outPath, durationMs, fileSizeBytes };
      } else if (name === "ms_project_status") {
        payload = await msProjectStatus(args);
      } else if (name === "ms_ingest_media") {
        payload = await msIngestMedia(args);
      } else if (name === "ms_grade_and_scopes") {
        payload = await msGradeAndScopes(args);
      } else if (name === "ms_extract_depth") {
        payload = await msExtractDepth(args);
      } else if (name === "ms_validate") {
        payload = await msValidate(args);
      } else if (name === "ms_render_preview") {
        payload = await msRenderPreview(args);
      } else if (name === "ms_render_final") {
        payload = await msRenderFinal(args);
      } else {
        throw new Error(`Unknown tool: ${name}`);
      }

      send({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        },
      });
    } catch (err) {
      logErr(`Tool ${name} failed: ${String(err)}`);
      send({
        jsonrpc: "2.0",
        id,
        result: {
          isError: true,
          content: [{ type: "text", text: String(err) }],
        },
      });
    }
    return;
  }

  if (id !== undefined) {
    send({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    });
  }
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    void handleRequest(JSON.parse(trimmed));
  } catch (err) {
    logErr(`JSON parse error: ${String(err)}`);
    send({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: `Parse error: ${String(err)}` },
    });
  }
});
