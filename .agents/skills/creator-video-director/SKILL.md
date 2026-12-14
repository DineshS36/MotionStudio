---
name: creator-video-director
description: Strict 4-stage gated director playbook for producing Purpose 1 Talking-Head videos (9:16 Reels/Shorts or 16:9 YouTube, <= 3 min) using MotionStudio v2 and the local ms_* MCP harness.
---

# Creator Video Director (Purpose 1: Talking-Head + Motion Graphics)

Use this playbook **ONLY** when producing a **Purpose 1 talking-head / face-camera video** (`9:16` Instagram Reels / YouTube Shorts or `16:9` YouTube, `<= 3 min`) layered with deterministic MotionStudio v2 motion graphics.

## Trigger, Routing & Boundary Rules

1. **Purpose Check (Disambiguate First):**
   - If the user's request is clearly talking-head / face-camera footage (e.g., raw `.mp4`/`.mov` of a speaker, "edit my talking-head reel", "grade + cut + add motion graphics to my video"), proceed with Stage 0.
   - If the user's intent is **ambiguous** between a **talking-head camera video** (Purpose 1) and a **faceless 2D/2.5D story or explainer** (Purpose 2), **STOP and ask 1 direct question** before calling any tool.
   - Do **NOT** use this skill for faceless audio-only voiceover explainers (`--profile narrative-vo`).
2. **Legacy Isolation:**
   - **NEVER** import from or author against legacy `motion-engine/src/studio/` (v1 `StoryboardComposition`, `CreatorReelComposition`, etc.). All Purpose 1 projects target `MotionStudioV2-9x16` or `MotionStudioV2-16x9` using `SceneManifest` schema `2.0.0`.
   - Legacy docs in `motion-engine/.agents/skills/motion-studio/` (`05-storyboard-ir.md`, `06-creator-reels.md`) are historical v1 references only and must not be mixed into v2 manifests.
3. **Zero-Bypass Gate Policy:**
   - Execute Stages **0 -> 1 -> 2 -> 3 -> 4** in order. **NEVER** skip a human approval gate (`Stage 1 transcript/takes`, `Stage 2 before_after.jpg`, `Stage 4 visual contact sheet/stills`) unless the user explicitly instructs you to reuse a verified cached artifact.

---

## Strict 4-Stage Gated Workflow

### Stage 0 — Inspect & Resume Cached Artifacts
1. Derive a clean `slug` (`[a-z0-9_-]+`) for `motion-engine/public/ingest/<slug>/`.
2. Call `ms_project_status({ slug })` first.
3. Inspect `stages` (`stage1_ingest`, `stage2_grade`, `stage3_depth`, `stage4_manifest`, `stage4_preview`, `stage4_final`).
   - Resume from the earliest missing or invalidated stage instead of redoing cached work (e.g., skip Stage 1 if `master_voice.wav`, `master_video.mp4`, and `studio_telemetry.json` are already ready and approved).

---

### Stage 1 — Audio Mastering, Smart Cuts & Transcript Check
1. Call `ms_ingest_media` with `profile: "creator-cam"`:
   - `input_path`: raw `.mp4` / `.mov`
   - `slug`: project slug
   - `profile`: `"creator-cam"`
   - `denoise_mix`: default `0.88` (DPDFNet2 48kHz wet/dry blend)
   - `hflip`: `true` only if front/selfie camera is horizontally mirrored
   - `exclude_ranges`: omit on first pass unless user already gave bad-take timestamps
   - `extract_vision`: `false` (keep Stage 1 fast; run Stage 3 separately after grade approval!)
2. **Verify Stage 1 Gate Metrics:**
   - `postLufs` is `-14.0 ± 0.6 LUFS` (`truePeakDb <= -1.0 dBTP`).
   - `avDriftMs <= 33 ms`.
   - `wordCount > 0` and clean transcript alignment.
3. **Present Transcript, Pre-Record Capture Checklist & Flag Capture Issues:**
   - Show `transcriptSummary` with `[startMs - endMs]` timestamps to the user.
   - Ask the user if any false starts, retakes, or bad spans should be cut via `exclude_ranges` (e.g. `"1200-3400,15000-17500"`). If yes, re-run `ms_ingest_media` with `exclude_ranges` before proceeding to Stage 2.
   - **Pre-Record Capture Checklist (Show / Verify at Stage 1):**
     - Shoot **1080p 30 fps on the rear camera** (do **NOT** pass `--hflip` for rear camera; only use `--hflip` for mirrored selfie clips).
     - **Overhead ceiling light OFF**; single **front / 45° key light ON** facing the speaker.
     - **Plain solid mid-tone shirt** (heather gray, muted steel blue, olive, off-white) — avoid dark navy/black shirts and chest graphic text.
   - **Capture-Quality Reminder:** If raw resolution is `< 720p`, heavily compressed, blurry, or severely underexposed, tell the user plainly right away (recommend re-shooting if fixable, or proceed with explicit warning).

---

### Stage 2 — Color Grade, Rec.709 Scopes & Visual Sign-Off
1. Call `ms_grade_and_scopes`:
   - `slug`: project slug
   - `preset`: **default `"obsidian-studio"`** (indoor fluorescent/mint-wall compensation with lightness-preserving `colorbalance` `pl=1`, conservative luma-only `unsharp=5:5:0.420:5:5:0.0`, and legible darks). Alternatives: `"clean-neutral"`, `"cyber-studio"`, `"warm-editorial"`, `"high-contrast-mono"`, or `"none"` + `grade_json` overrides.
   - `grade_json`: optional overrides (`exposure`, `contrast`, `saturation`, `gamma`, `shadows`, `midtones`, `highlights`, `curves`, `lut_path`, `denoise_strength`, `sharpen`, `vignette`, `hflip`)
   - `sample_time_sec`: representative talking-head frame (default `1.0`)
2. **Verify Stage 2 Numeric Scopes:**
   - Check `scopes`:
     - `highlight_clip_pct <= 2.0` (no clipped highlights)
     - `shadow_clip_pct <= 5.0` (no crushed blacks)
     - `luma_p05` (`<= 0.12` for non-washed blacks) & `dynamic_range` (`>= 0.55`)
     - `subject_bg_delta` (prefer `> 0.0` so speaker separates cleanly from wall)
     - `neutral_rgb_cast` & `warnings` (`WARM_CAST`, `COOL_CAST`, `UNDEREXPOSED`, `OVEREXPOSED`, `FLAT_CONTRAST`, `WASHED_BLACKS`, `SUBJECT_DARKER_THAN_BG`)
   - If scopes show clipping or wall color cast, adjust `grade_json` and re-run `ms_grade_and_scopes` until numeric scopes are clean.
3. **MANDATORY HUMAN STOP:**
   - Present `before_after.jpg` (path returned by `ms_grade_and_scopes`) and the scope summary to the user.
   - **STOP and wait for user approval** of the graded look before running Stage 3 or Stage 4.

---

### Stage 3 — Computer Vision Depth Matting & Face Tracking
*(Skip Stage 3 ONLY if the user explicitly wants full-frame talking-head A-roll with zero cutouts and zero behind-head FX.)*

1. Call `ms_extract_depth({ slug })` (automatically picks `master_video_graded.mp4` if present, else `master_video.mp4`).
2. **Verify Stage 3 Gate Metrics:**
   - `alphaVerification.passed === true` (`fg_alpha.webm` VP9 `yuva420p` alpha plane verified via `-c:v libvpx-vp9 -i`, non-zero transparent and opaque regions).
   - `ffprobeAlphaPixFmt === "yuva420p"`.
   - `faceSummary.faceDetectionCoveragePct` is high (check `meanFaceBBox` `{ x, y, width, height }` and visually inspect `depth_preview.jpg` if edge halo or framing looks tight).
   - Remember: if `faceDetectionCoveragePct` is low or hair edges spill heavily onto the wall, flag the footage lighting/contrast limitation plainly to the user.

---

### Stage 4 — Direct Manifest, Validate, Visual Proof & Final Render

#### 4.1 Read Telemetry & Author `manifest.json`
1. Read `motion-engine/public/ingest/<slug>/studio_telemetry.json` and (if Stage 3 ran) `vision_telemetry.json`.
2. Author `motion-engine/public/ingest/<slug>/manifest.json` conforming strictly to `SceneManifestSchema` v2.0.0:
   - Anchor scene boundaries (`startFrame`, `endFrame`), kinetic FX entrances (`enterFrameOffset`), and `sfxCues` to real spoken beats (`words[].startFrame`, `captions[]`, and `audioEnvelope.emphasisFrames`).
   - Keep `meta.durationFrames === telemetry.audioEnvelope.frameCount` and `meta.fps === telemetry.source.fps`.
   - Keep **hook velocity <= 1.2s** (first non-`BG_PLANE` visual FX beat enters `<= 36` frames at 30fps) and **no flat stretch > 2.2s** without a kinetic FX beat, scene cut, or vocal emphasis peak.
   - Use **mouth-safe studio captions**: `captions.enabled: true`, **default `captions.style: "studio-clean"`** (no heavy black pill box over dark studio walls, `#F1F5F9` + single accent `#38BDF8` active word), target **1–3 words per beat** (`maxWordsPerBeat: 3`, never `> 5` for `9:16`). Let `layoutSolver.ts` place captions automatically via `vision_telemetry.json` `faceBBox`.
   - **Default Theme & Grade Lock:** Default `theme.preset: "obsidian-cobalt"` (`#0E1117` -> `#182030` wide studio backdrop, `#131A26` cards, `#3B82F6` primary, `#38BDF8` highlight/caption accent, `#E0F2FE` ice white, `#F1F5F9` text); default `captions.style: "studio-clean"`; default `color_grade.py` preset `"obsidian-studio"`.
   - **Permanent Background & Subject Mode Policy (`scene.subjectMode`):**
     - **Talking-head scenes** MUST use `subjectMode: "cutout"` on `"obsidian-cobalt"` `"studio-dark"` / `"cyber-grid"` (wide elliptical torso backdrop glow) OR darkened/desaturated `"blur-bokeh"` (`blur(14px) brightness(0.38) saturate(0.35)` + cool charcoal tint).
     - **BANNED:** Raw unblurred room (`subjectMode: "full"` with `background.mode: "original"`) and light backgrounds (`"slate-contrast"` / `background.mode: "contrast-cut"`) behind `"cutout"` subjects (enforced by `MotionCritic` rule `CUTOUT_LIGHT_BG_MISMATCH`).
     - `"hidden"`: use for full-screen B-roll / UI / code / diagram takeovers (`fx-ui-showcase`, `fx-code-focus`, `fx-svg-diagram`). Light `"contrast-cut"` (`"slate-contrast"`) beats are valid **ONLY** when `subjectMode === "hidden"`.
   - **Manifest Anti-Bug Rules:**
     - **Continuous scene coverage:** `scenes` must cover `0..meta.durationFrames` with zero uncovered frame gaps (`SCENE_TIMELINE_COVERAGE`).
     - **No empty hidden frames:** every `subjectMode: "hidden"` scene must have at least one non-`BG_PLANE` visual layer active at `enterFrameOffset: 0`.
     - **1–3 words per caption beat** (`maxWordsPerBeat: 3` default; never `> 5` on 9:16).
     - **Use Unicode arrows (`→`, `←`, `⇒`)** in display headlines instead of ASCII `->`, `<-`, `=>`.
   - **Audio Calibration:**
     - `inputs.masterAudioPath`: `"ingest/<slug>/master_voice.wav"`
     - `inputs.ambientBedPath`: `"sfx/ambient-pulse-bed.wav"`
     - `inputs.ambientBedVolume`: `0.07` (`MotionStudioV2` ducks bed automatically under speech)
     - Scene `sfxCues`: use built-in IDs (`"impact-sub"`, `"riser-swoosh"`, `"whip-whoosh"`, `"wipe-shimmer"`, `"ui-pop"`, `"counter-tick"`), `volume` ~`0.75–0.90` (engine applies `SFX_MASTER_GAIN = 0.28`), spaced `>= ceil(0.15 * fps)` frames apart (5 frames at 30fps). Never stack harsh SFX on top of mid-sentence speech cuts without intent.
   - **Brand & Safe-Zone Guard (Creator Mode):**
     - Default preset: `"obsidian-cobalt"` (`#3B82F6`, `#38BDF8`, `#E0F2FE`). Legacy/alternate presets: `"cyber-obsidian"` (`#00F0FF`, `#00FF9D`, `#9D4EDD`) or `"slate-contrast"` (light `hidden` beats only). **Do NOT use banned orange/terracotta hues** (`#FF6B00`, `#F97316`, `#D97757`, etc.).
     - Prefer solved `placementIntent` (`"top-stage"`, `"bottom-stage"`, `"auto-avoid-face"`, `"left-split"`, `"right-split"`, `"center-stage"`) instead of raw `customRect` so IG Reels / YT Shorts / YT Long exclusion zones never collide.

#### 4.2 Pre-Render Validation Gate
Call:
`ms_validate({ engine: "creator", manifest_path: "motion-engine/public/ingest/<slug>/manifest.json", telemetry_path: "motion-engine/public/ingest/<slug>/studio_telemetry.json" })`
- Fix **all** `audit.mjs`, Zod schema, and `MotionCritic` errors until `passed === true` (`score >= 95` recommended, `0` collisions, `0` errors).

#### 4.3 Visual Proof Gate (MANDATORY HUMAN STOP)
Call `ms_render_preview`:
- Render either a 3x3 contact sheet (`contact_sheet: true`) and/or targeted keyframe stills (`frames: [...]`) with `manifest_path`.
- Visually inspect the generated PNG(s) yourself first (check caption legibility vs mouth/face, cutout edge haloing, behind-head typography alignment, HUD card clipping/overlap, contrast).
- Present the contact sheet / stills path to the user and **STOP for explicit user visual sign-off** before running the full render.

#### 4.4 Final MP4 Render
Only **after** the user signs off on the preview:
1. Call `ms_render_final({ manifest_path: "motion-engine/public/ingest/<slug>/manifest.json" })` (uses `--concurrency=3` and `--props`).
2. Confirm `passed === true`, verify `durationSec`, `width`x`height`, `fps`, `videoCodec`, `audioCodec`, `audioSampleRate`, and report the final MP4 path to the user.

---

## Exact `SceneManifest v2.0.0` Schema Reference

Derived strictly from `motion-engine/src/v2/schema/sceneManifest.schema.ts`:

```jsonc
{
  "schemaVersion": "2.0.0",
  "meta": {
    "projectId": "<slug>",
    "title": "Human Title",
    "mode": "hybrid",                    // "talking-head" | "hybrid" | "pure-motion"
    "aspectRatio": "9:16",               // "9:16" (1080x1920) | "16:9" (1920x1080)
    "platformTarget": "ig-reels",        // "ig-reels" | "yt-shorts" | "yt-long"
    "fps": 30,                           // 30 | 60
    "durationFrames": 900                // int >= 30 (== telemetry.audioEnvelope.frameCount)
  },
  "inputs": {
    "telemetryPath": "ingest/<slug>/studio_telemetry.json",
    "masterVideoPath": "ingest/<slug>/master_video_graded.mp4",
    "masterAudioPath": "ingest/<slug>/master_voice.wav",
    "ambientBedPath": "sfx/ambient-pulse-bed.wav",
    "ambientBedVolume": 0.07,
    "visionTelemetryPath": "ingest/<slug>/vision_telemetry.json",
    "foregroundAlphaVideoPath": "ingest/<slug>/fg_alpha.webm",
    "defaultFaceBBox": { "x": 0.28, "y": 0.26, "width": 0.44, "height": 0.34 }
  },
  "theme": {
    "preset": "obsidian-cobalt"          // default "obsidian-cobalt" | "cyber-obsidian" | "slate-contrast" (hidden scenes only)
  },
  "captions": {
    "enabled": true,
    "style": "studio-clean",             // default "studio-clean" | "kinetic-pop" | "terminal-mono" | "editorial-bold"
    "maxWordsPerBeat": 3                 // target 1..3 (1..8 schema, <= 5 enforced by critic on 9:16)
  },
  "scenes": [
    {
      "id": "scene-1-hook",
      "startFrame": 0,
      "endFrame": 120,
      "subjectMode": "cutout",           // talking-head: "cutout"; full-screen graphic: "hidden" ("full" + "original" banned)
      "background": {
        "mode": "studio-dark",           // cutout: "studio-dark" | "cyber-grid" | "blur-bokeh"; hidden only: "contrast-cut"
        "blurPx": 14,                    // 0..40 (cutout blur-bokeh applies 14px dark desaturated matte blur)
        "vignette": 0.55                 // 0..1
      },
      "camera": {
        "motion": "punch-zoom",          // "static" | "slow-push" | "punch-zoom" | "tilt-25d" | "whip-pan"
        "intensity": 1.0,                // 0..2
        "reactToAudioEnergy": true
      },
      "transitionIn": "hard-cut",        // "hard-cut" | "contrast-flash" | "whip-left" | "zoom-through"
      "sfxCues": [
        { "frameOffset": 0, "assetId": "riser-swoosh", "volume": 0.8 }
      ],
      "layers": [
        {
          "id": "hook-title",
          "skill": "fx-spotlight-type",
          "zPlane": "MID_PLANE",         // "BG_PLANE" | "MID_PLANE" | "HUD_PLANE"
          "placementIntent": "top-stage",// "auto-avoid-face"|"top-stage"|"bottom-stage"|"left-split"|"right-split"|"center-stage"|"floating-tl"|"floating-tr"|"full-bleed"
          "enterFrameOffset": 4,
          "exitFrameOffset": 90,         // optional
          "props": {}
        }
      ]
    }
  ]
}
```

### Validated `Fx*` Skills & Exact Props

1. **`fx-code-focus`** (`FxCodeFocus`):
   - `title` (string), `language` (default `"typescript"`), `code` (string), `highlightLines` (`number[]`), `dimUnfocused` (`boolean`), `typingReveal` (`boolean`).
2. **`fx-kallaway-split`** (`FxKallawaySplit`):
   - `headline` (string), `visualKind` (`"code" | "metric" | "diagram" | "card"`), `topOrLeftLabel?`, `subheadline?`, `codeSnippet?`, `highlightLines` (`number[]`), `metricValue?`, `metricDelta?`, `subjectLabel?`, `showDividerPulse` (`boolean`).
3. **`fx-glass-widgets`** (`FxGlassWidgets`):
   - `layout` (`"row" | "column"`), `widgets` (1–4 items: `{ label, value, prefix?, suffix?, decimals?, delta?, icon?, accent? }`).
4. **`fx-bento-grid`** (`FxBentoGrid`):
   - `title?`, `columns` (`1..3`), `cards` (2–6 items: `{ title, value, subtitle?, icon?, badge?, accent?, span? }`).
5. **`fx-svg-diagram`** (`FxSvgDiagram`):
   - `title?`, `kind` (`"dag" | "bar-chart" | "line-chart" | "custom-svg"`), `direction` (`"horizontal" | "vertical"`), `nodes` (`[{ id, label, sublabel?, icon?, accent? }]`), `edges` (`[{ from, to, label?, animatedPacket? }]`), `chartData` (`[{ label, value, accent? }]`), `customSvg?` (must have `viewBox`, `<= 24` primitives, zero scripts/styles/banned colors).
6. **`fx-ui-showcase`** (`FxUiShowcase`):
   - `windowTitle`, `urlOrPath`, `items` (1–6 items: `{ title, meta, status?, active? }`), `cursorStart` (`{ x, y }`), `cursorTarget` (`{ x, y }`), `clickFrameOffset` (`>= 4`), `toastMessage?`.
7. **`fx-spotlight-type`** (`FxSpotlightType`):
   - `text` (use Unicode arrows `→`, `←`, `⇒`), `eyebrow?` (min 24px on 9:16), `subtext?`, `accentWords` (`string[]`), `fontSize?`, `align` (`"left" | "center" | "right"`), `glow` (`boolean`).

**Valid `icon` strings (`iconBank.ts`):**
`"server"`, `"database"`, `"cpu"`, `"terminal"`, `"cloud"`, `"shield"`, `"lock"`, `"git-branch"`, `"container"`, `"workflow"`, `"spark"`, `"layers"`, `"zap"`, `"code"`, `"bug"`, `"check"`.
