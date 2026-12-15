import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENGINE_ROOT = path.resolve(__dirname, "..", "..");
const ts = require(path.join(ENGINE_ROOT, "node_modules", "typescript"));

const [, , entryRel, ...forwardArgs] = process.argv;
if (!entryRel) {
  console.error("Usage: node tools/v2/ts-exec.mjs <relative-entry.ts> [...args]");
  process.exit(1);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "motionstudio_v2_ts_"));

function transpileTree(srcDir) {
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const full = path.join(srcDir, entry.name);
    if (entry.isDirectory()) {
      transpileTree(full);
    } else if (entry.name.endsWith(".json")) {
      const rel = path.relative(ENGINE_ROOT, full);
      const dest = path.join(tmpDir, rel);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(full, dest);
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      const rel = path.relative(ENGINE_ROOT, full);
      const sourceText = fs.readFileSync(full, "utf8");
      const out = ts.transpileModule(sourceText, {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2020,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
          strict: true,
        },
        fileName: full,
      });
      const dest = path.join(tmpDir, rel.replace(/\.tsx?$/, ".js"));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, out.outputText, "utf8");
    }
  }
}

try {
  transpileTree(path.join(ENGINE_ROOT, "src", "studio"));
  transpileTree(path.join(ENGINE_ROOT, "src", "pipeline"));
  transpileTree(path.join(ENGINE_ROOT, "src", "v2"));
  transpileTree(path.join(ENGINE_ROOT, "src", "story"));
  transpileTree(path.join(ENGINE_ROOT, "tools", "v2"));

  const compiledEntry = path.join(
    tmpDir,
    entryRel.replace(/\//g, path.sep).replace(/\.tsx?$/, ".js")
  );
  execFileSync(process.execPath, [compiledEntry, ...forwardArgs], {
    cwd: ENGINE_ROOT,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_PATH: path.join(ENGINE_ROOT, "node_modules"),
    },
  });
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
