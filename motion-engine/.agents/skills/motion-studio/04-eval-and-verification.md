# 04 — Eval Harness, Contact Sheets & Profiling

## Zero Native Addon Policy (Windows Safe)
- Never install `sharp` or `canvas` (`node-gyp` failures on Windows). Use FFmpeg `select` + `scale` + `tile=3x3` via `tools/studio-harness/contact-sheet.mjs`.

## Standard Verification Gate
1. `node tools/studio-harness/audit.mjs` — checks determinism, sanitized `useId()`, `backdropFilter`, `src/studio` project isolation, and `TOTAL_FRAMES` arithmetic.
2. `npm run lint` (`eslint src && tsc`) — 0 errors, 0 warnings.
3. `node tools/studio-harness/contact-sheet.mjs <slice.mp4>` — generates 3x3 visual contact sheet PNG.
4. `node tools/studio-harness/profile-render.mjs` — measures `ms/frame` budget per scene sample at `--concurrency=3`.

## Local MCP Server
- `tools/studio-harness/mcp-server.mjs` exposes `studio_audit`, `studio_contact_sheet`, `studio_profile_render`, and `studio_generate_sfx` over JSON-RPC stdio.
