---
name: story-motion-director
description: Unified director playbook for producing Purpose 2 deterministic 2D/2.5D Narrative & Explainer videos (<= 3 min, 9:16 Shorts or 16:9 Long-Form, Series or Standalone) using MotionStudio Engine 2 (`src/story/`) and the local `ms_*` MCP harness.
---

# Story Motion Director (Purpose 2: 2D/2.5D Narrative & Explainer Studio)

Use this playbook **ONLY** when producing a **Purpose 2 faceless 2D/2.5D narrative, horror/survival rules, or explainer video** (`<= 3 min`, `9:16` Shorts or `16:9` Long-Form, recurring Series or Standalone) rendered by `MotionStoryEngine` (`MotionStory-9x16` / `MotionStory-16x9`).

## Routing & Format Profile Selection

1. **Disambiguate Purpose First:**
   - Talking-head / face-camera footage → use `creator-video-director` (Engine 1, `src/v2/`).
   - Faceless 2D/2.5D story, anthology, rules-horror, or narrated explainer → proceed here (Engine 2, `src/story/`).
   - **If user intent is ambiguous, ask exactly 1 clarifying question before invoking any tools.**
2. **Load Exactly One Format Profile:**
   - Vertical Reels/Shorts (`1080x1920`, `format: "shorts-9x16"`) → follow [profiles/shorts-9x16.md](profiles/shorts-9x16.md).
   - Widescreen YouTube (`1920x1080`, `format: "longform-16x9"`) → follow [profiles/longform-16x9.md](profiles/longform-16x9.md).
3. **Engine 2 Isolation & Creative Freedom:**
   - **NEVER** import from `src/studio/`.
   - Pure deterministic **HTML5 Canvas 2D** + SVG/React only (NO WebGL2, NO `requestAnimationFrame`, NO `Math.random()`, NO `backdropFilter:`, NO CSS `transition:` / `@keyframes`).
   - Do **NOT** apply Engine 1's orange ban or `2.2s` `FLAT_STRETCH` cap to Engine 2 — sodium amber (`#F59E0B`), emergency crimson (`#EF4444`), and `4–12s` tension holds are intentional storytelling tools.
   - Single timing clock: reuse `studio_telemetry.json` (never invent a separate `timeline_clock.json`).

---

## Strict 4-Stage Workflow

### Stage 0 — Inspect Vault & Project State
1. Pick a clean slug (`[a-z0-9_-]+`) and check `ms_project_status({ slug })`.
2. Decide `storyMode`:
   - **`"series"`**: load the recurring vault under `motion-engine/src/story/series/<seriesId>/series-manifest.json` (locked palette, cast, worlds, `hudSkin`, and reusable component IDs).
   - **`"standalone"`**: reuse global primitives (`global/void-stage`, `WeatherOverlay`, `explainer-hud`) and register any one-off episode assets in `localAssets`.

### Stage 1 — Audio Voiceover & Telemetry Clock (`narrative-vo`)
1. Run `ms_ingest_media` with:
   - `profile: "narrative-vo"` (preserves dramatic pauses! skips CV face tracking!)
   - `slug`: episode slug
   - `input_path`: recorded VO `.wav`/`.mp3` **OR** `tts_text` + `tts_backend` (`"auto"`, `"kokoro"`, `"edge-tts"`, `"windows-sapi"`).
2. Verify `studio_telemetry.json` (`postLufs: -14.0 ± 0.6`, clean `words[]` with `wordId: "w_0001"`, `captions[]`, `audioEnvelope.frameCount`).
3. Present script & word timing to the user for approval before locking beats.

### Stage 2 — Interrogate & 3-Tier Asset Gap Audit (MANDATORY STOP)
1. Inspect `motion-engine/src/story/assets/global/registry.ts` and, when `storyMode === "series"`, `motion-engine/src/story/series/<seriesId>/series-manifest.json`.
2. Ask **at most 5 crisp questions** ONLY for genuinely missing essentials (tone, hook, target runtime, missing assets, or ending/CTA).
3. Present:
   - A **Beat Table** (frame/time window, mood, camera, actor poses, word-locked events)
   - An explicit **Component Gap Audit** marking every environment, actor, prop, and HUD skin as **`REUSE`** vs. **`NEW DELTA`**
   - A **HUD state progression plan** (`hudInit` → per-beat `hudPatch` / `hud-patch` events)
4. **MANDATORY STOP:** Wait for user approval or edits before writing any TSX or `shotSheet.json`.

### Stage 3 — Delta Compile & Validate (`engine: "story"`)
1. Emit `shotSheet.json` conforming to `ShotSheetSchema` (`motion-engine/src/story/schema/shotSheet.schema.ts`) and [templates/shot-sheet.reference.json](templates/shot-sheet.reference.json):
   - Keep calibrated default `inputs.ambientBedVolume: 0.07`.
   - `beats[]` cover `[0, meta.durationFrames)` continuously with zero gaps or overlaps.
   - Reuse registered `sceneComponentId`, `actor.componentId`, `prop.componentId`, and `hudSkin`. Author **only net-new delta components** in `series/<seriesId>/` (reusable) or `episodes/<epId>/local_assets/` (one-off).
   - Use **persistent diegetic state**: initialize `hudInit`, mutate across beats via `hudPatch`, and trigger exact intra-beat reactions via `events[]` (`"wordId"` `"w_0013"` or explicit `"word:<token>#<n>"` shorthand, e.g. `"word:amber#1"` -> `sfx` / `hud-patch` / `camera-shake` / `blackout` / `light-flicker` / `flash` / `callout` / `actor-pose`).
   - Use optional `blackoutFrames` on `transitionIn: "blackout-dip"` and optional `captionOverride: { showCaptions: false }` on wordless tension beats.
   - Leverage the 6-layer `Stage25D` stack: `BG_WORLD` (`0.35x`) → `MID_PROPS` (`0.7x`) → `ACTORS` (`1.0x`) → `FG_WEATHER_PROPS` (`1.2x` + `WeatherOverlay`) → `LIGHTING_FX` (cones, blackout shutter, CCTV scanlines, vignette, 12fps seeded grain) → `DIEGETIC_HUD_CAPTIONS`.
2. Call `ms_validate({ engine: "story", manifest_path: "<path>/shotSheet.json", telemetry_path: "<path>/studio_telemetry.json" })` (or `npm run story:validate -- --manifest ... --telemetry ...`):
   - `storyValidator.ts` enforces engineering integrity only: Zod schema, `<= 180s` duration guard, contiguous non-overlapping timeline coverage, registered component IDs, resolved & unambiguous `wordId` / `word:<token>#<n>` triggers, known SFX assets, and telemetry frame bounds.
   - Fix all errors until `passed === true` (`score === 100`).

### Stage 4 — Visual Proof & Final Render
1. **Preview (MANDATORY HUMAN STOP):** Call `ms_render_preview({ manifest_path: "<path>/shotSheet.json", frames: [...] })` (or `contact_sheet: true`). Inspect rendered PNGs visually for mood lighting, silhouette readability, HUD clearance, and caption contrast; wait for user sign-off.
2. **Final Render:** Call `ms_render_final({ manifest_path: "<path>/shotSheet.json" })` (`--concurrency=3`, automatically selects `MotionStory-9x16` or `MotionStory-16x9`).
