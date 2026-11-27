import { execFileSync } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { runAudit } from "./audit.mjs";
import { generateContactSheet, renderSliceAndContactSheet } from "./contact-sheet.mjs";
import { profileRender } from "./profile-render.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..", "..");

const TOOLS = [
  {
    name: "studio_audit",
    description:
      "Run static determinism, SVG filter id sanitization, backdropFilter, Studio Core isolation, and TOTAL_FRAMES gate across src/.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "studio_generate_sfx",
    description:
      "Synthesize deterministic 16-bit PCM WAV SFX assets into public/sfx/ using pure Node.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "studio_contact_sheet",
    description:
      "Generate a 3x3 FFmpeg contact sheet PNG from an existing MP4 or by rendering a Remotion frame slice.",
    inputSchema: {
      type: "object",
      properties: {
        inputVideo: { type: "string" },
        frames: { type: "string" },
        compositionId: { type: "string" },
        outputPng: { type: "string" },
        step: { type: "number" },
        concurrency: { type: "number" },
      },
    },
  },
  {
    name: "studio_profile_render",
    description:
      "Measure ms/frame render performance across scene slices at safe concurrency=3.",
    inputSchema: {
      type: "object",
      properties: {
        compositionId: { type: "string" },
        frames: { type: "string" },
        concurrency: { type: "number" },
      },
    },
  },
];

function send(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function handleRequest(req) {
  const { id, method, params } = req;

  if (method === "initialize") {
    send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "motion-studio-harness", version: "1.0.0" },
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
        const out = execFileSync(
          process.execPath,
          [path.join(ENGINE_ROOT, "tools", "generate-sfx.mjs")],
          { cwd: ENGINE_ROOT, encoding: "utf8" }
        );
        payload = { output: out.trim() };
      } else if (name === "studio_contact_sheet") {
        if (args.inputVideo) {
          const outPng = generateContactSheet({
            inputVideo: args.inputVideo,
            outputPng: args.outputPng,
            step: args.step ?? 8,
          });
          payload = { outputPng: outPng };
        } else {
          const outPng = renderSliceAndContactSheet({
            compositionId: args.compositionId ?? "GeminiCarbonVsClaudeOpus",
            frames: args.frames ?? "320-410",
            outputPng: args.outputPng,
            step: args.step ?? 10,
            concurrency: args.concurrency ?? 3,
          });
          payload = { outputPng: outPng };
        }
      } else if (name === "studio_profile_render") {
        const slices = args.frames
          ? [{ name: "CustomSlice", frames: args.frames }]
          : undefined;
        payload = profileRender({
          compositionId: args.compositionId ?? "GeminiCarbonVsClaudeOpus",
          slices,
          concurrency: args.concurrency ?? 3,
        });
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
    handleRequest(JSON.parse(trimmed));
  } catch (err) {
    send({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: `Parse error: ${String(err)}` },
    });
  }
});
