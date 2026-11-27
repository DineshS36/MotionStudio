# Motion Studio Harness (Eval CLI & MCP Server)

Local deterministic verification suite and Model Context Protocol (MCP) server for `C:/MotionStudio/motion-engine`.

## MCP Client Configuration (`mcpServers`)

Paste into your Antigravity / Claude Desktop MCP config file:

```json
{
  "mcpServers": {
    "motion-studio-harness": {
      "command": "node",
      "args": [
        "C:/MotionStudio/motion-engine/tools/studio-harness/mcp-server.mjs"
      ],
      "cwd": "C:/MotionStudio/motion-engine"
    }
  }
}
```

## Available MCP Tools

| Tool | Purpose |
| :--- | :--- |
| `studio_audit` | Static determinism, sanitized `useId()`, `backdropFilter`, `src/studio` isolation, and timeline frame math gate. |
| `studio_generate_sfx` | Synthesizes deterministic 16-bit PCM WAV files (`public/sfx/*.wav`) with 4ms fade envelopes. |
| `studio_contact_sheet` | Renders 9 strategic keyframes at `scale=0.5` and stitches a 3x3 PNG via FFmpeg (zero `sharp`/`canvas` deps). |
| `studio_profile_render` | Bundles once and measures pure `renderMs` per scene across all scenes (`1500ms` budget flag). |
| `studio_render_slice` | Renders `--frames=start-end` at `--concurrency=3` and returns `{ outPath, durationMs, fileSizeBytes }`. |

## CLI Commands

```powershell
npm run audit
npm run profile
npm run contact-sheet -- --comp=GeminiCarbonVsClaudeOpus
npm run sfx
```
