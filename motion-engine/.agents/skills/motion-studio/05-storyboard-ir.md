# 05 — Declarative Storyboard IR Authoring (`src/studio/storyboard/`)

## Default Rule: JSON Before Custom TSX
When creating a new comparison, benchmark, or explainer video, author `src/projects/<slug>/storyboard.json` validated against `StoryboardSchema` instead of writing bespoke React scene files.

## Supported Scene Block Types
1. `hero-hook`: `eyebrow`, `headline`, `highlightWords`, `subtitle`, `source`, `cameraPreset`, `impactBeatFrame`.
2. `bar-race`: `eyebrow`, `title`, `source`, `maxValue`, `decimals`, `bars[]`, automatic rival delta pill & rolling `Counter`.
3. `rank-overtake`: `eyebrow`, `title`, `source`, `swapFrame`, `modeBeforeLabel`, `modeAfterLabel`, `noteTitle`, `noteBody`, `items[]` with dynamic overtake arc & `ImpactFX`.
4. `verdict-card`: `eyebrow`, `headline`, `source`, `cards[]` (2–3 KPI cards), `closingTagline`, `impactBeatFrame`.

## Zero-Drift Timeline Calculation
- Register in `src/Root.tsx` using `StoryboardComposition`, `schema={StoryboardSchema}`, and `calculateMetadata={calculateStoryboardMetadata}`.
- `computeStoryboardTimeline(storyboard)` automatically derives exact `totalFrames` and frame-locked `StudioAudioCue[]`.
