import assert from "node:assert";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..", "..");
const INGEST_ROOT = path.join(ENGINE_ROOT, "public", "ingest");

function findExistingSlug() {
  if (!fs.existsSync(INGEST_ROOT)) return null;
  const dirs = fs
    .readdirSync(INGEST_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
  return dirs[0] ?? null;
}

async function runSmokeTest() {
  const serverPath = path.join(__dirname, "mcp-server.mjs");
  const child = spawn(process.execPath, [serverPath], {
    cwd: ENGINE_ROOT,
    stdio: ["pipe", "pipe", "pipe"],
  });

  const stderrLines = [];
  child.stderr.on("data", (chunk) => {
    stderrLines.push(chunk.toString("utf8"));
  });

  const pending = new Map();
  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    let msg;
    try {
      msg = JSON.parse(trimmed);
    } catch (err) {
      throw new Error(`Non-JSON line leaked to MCP stdout: ${trimmed} (${err})`);
    }
    if (msg.id !== undefined && pending.has(msg.id)) {
      const { resolve } = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg);
    }
  });

  let nextId = 1;
  const callRpc = (method, params = {}, timeoutMs = 45_000) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`RPC timeout on ${method}`));
      }, timeoutMs);
      pending.set(id, {
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
      });
      child.stdin.write(
        `${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`
      );
    });

  let createdTempSlug = null;
  try {
    const initResp = await callRpc("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "ms-stdio-smoke", version: "1.0.0" },
    });
    assert.strictEqual(initResp.result.serverInfo.name, "motion-studio-harness");
    child.stdin.write(
      `${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`
    );

    const listResp = await callRpc("tools/list");
    const toolNames = listResp.result.tools.map((t) => t.name);
    const expectedTools = [
      "studio_audit",
      "studio_generate_sfx",
      "studio_contact_sheet",
      "studio_profile_render",
      "studio_render_slice",
      "ms_project_status",
      "ms_ingest_media",
      "ms_grade_and_scopes",
      "ms_extract_depth",
      "ms_validate",
      "ms_render_preview",
      "ms_render_final",
    ];
    for (const t of expectedTools) {
      assert.ok(toolNames.includes(t), `Missing MCP tool: ${t}`);
    }

    let slug = findExistingSlug();
    if (!slug) {
      slug = "mcp-smoke-check";
      createdTempSlug = path.join(INGEST_ROOT, slug);
      fs.mkdirSync(createdTempSlug, { recursive: true });
      fs.writeFileSync(
        path.join(createdTempSlug, "manifest.json"),
        JSON.stringify({ schemaVersion: "2.0.0", meta: { projectId: slug, aspectRatio: "9:16", fps: 30, durationFrames: 30 } }),
        "utf8"
      );
    }

    const statusResp = await callRpc("tools/call", {
      name: "ms_project_status",
      arguments: { slug },
    });
    assert.notStrictEqual(statusResp.result.isError, true);
    const statusJson = JSON.parse(statusResp.result.content[0].text);
    assert.strictEqual(statusJson.slug, slug);
    assert.strictEqual(statusJson.exists, true);
    assert.ok(statusJson.stages && typeof statusJson.stages.stage1_ingest === "string");

    const validateResp = await callRpc("tools/call", {
      name: "ms_validate",
      arguments: { engine: "creator" },
    });
    assert.notStrictEqual(validateResp.result.isError, true);
    const validateJson = JSON.parse(validateResp.result.content[0].text);
    assert.strictEqual(validateJson.passed, true);
    assert.strictEqual(validateJson.score, 100);

    const storyValidateResp = await callRpc("tools/call", {
      name: "ms_validate",
      arguments: {
        engine: "story",
        manifest_path: "src/story/episodes/bunker-slice-01/shotSheet.9x16.json",
        telemetry_path: "src/story/episodes/bunker-slice-01/mockTelemetry.json",
      },
    });
    assert.notStrictEqual(storyValidateResp.result.isError, true);
    const storyValidateJson = JSON.parse(storyValidateResp.result.content[0].text);
    assert.strictEqual(storyValidateJson.engine, "story");
    assert.strictEqual(storyValidateJson.passed, true);
    assert.strictEqual(storyValidateJson.score, 100);

    console.log(
      JSON.stringify(
        {
          ok: true,
          toolCount: toolNames.length,
          tools: toolNames,
          checkedSlug: slug,
          statusStages: statusJson.stages,
          validateScore: validateJson.score,
          storyValidateScore: storyValidateJson.score,
        },
        null,
        2
      )
    );
  } finally {
    if (createdTempSlug && fs.existsSync(createdTempSlug)) {
      fs.rmSync(createdTempSlug, { recursive: true, force: true });
      if (fs.existsSync(INGEST_ROOT) && fs.readdirSync(INGEST_ROOT).length === 0) {
        fs.rmdirSync(INGEST_ROOT);
      }
    }
    rl.close();
    child.kill();
    if (stderrLines.length > 0) {
      process.stderr.write(stderrLines.join(""));
    }
  }
}

runSmokeTest().catch((err) => {
  console.error(err);
  process.exit(1);
});
