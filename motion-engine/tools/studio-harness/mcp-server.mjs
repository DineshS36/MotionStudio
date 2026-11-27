import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { runAudit } from "./audit.mjs";
import {
  generateContactSheet,
  renderKeyframesContactSheet,
} from "./contact-sheet.mjs";
import { profileRender } from "./profile-render.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..", "..");

function logErr(msg) {
  process.stderr.write(`[motion-studio-mcp] ${msg}\n`);
}

function runProcessAsync(cmd, args, cwd = ENGINE_ROOT) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      shell: process.platform === "win32",
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += d.toString();
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`Exit ${code}: ${stderr || stdout}`));
      }
    });
  });
}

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
      },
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
        serverInfo: { name: "motion-studio-harness", version: "1.5.0" },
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
        if (args.inputVideo) {
          const outPng = generateContactSheet({
            inputVideo: args.inputVideo,
            outputPng: args.outputPng,
            step: args.step ?? 8,
          });
          payload = { outputPng: outPng };
        } else {
          payload = await renderKeyframesContactSheet({
            compositionId: args.comp ?? "GeminiCarbonVsClaudeOpus",
            outputPng: args.outputPng,
            scale: args.scale ?? 0.5,
          });
        }
      } else if (name === "studio_profile_render") {
        payload = await profileRender({
          compositionId: args.comp ?? "GeminiCarbonVsClaudeOpus",
          scale: args.scale ?? 1,
          budgetMs: args.budgetMs ?? 1500,
        });
      } else if (name === "studio_render_slice") {
        const comp = args.comp ?? "GeminiCarbonVsClaudeOpus";
        const startFrame = Number(args.startFrame);
        const endFrame = Number(args.endFrame);
        const scale = Number(args.scale ?? 0.75);
        const concurrency = Number(args.concurrency ?? 3);
        const outPath = path.resolve(
          ENGINE_ROOT,
          args.outPath ?? `out/slice-${comp}-${startFrame}-${endFrame}.mp4`
        );
        fs.mkdirSync(path.dirname(outPath), { recursive: true });

        const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
        const t0 = performance.now();
        await runProcessAsync(npxCmd, [
          "remotion",
          "render",
          comp,
          outPath,
          `--frames=${startFrame}-${endFrame}`,
          `--scale=${scale}`,
          `--concurrency=${concurrency}`,
        ]);
        const durationMs = Math.round(performance.now() - t0);
        const fileSizeBytes = fs.statSync(outPath).size;
        payload = { outPath, durationMs, fileSizeBytes };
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
