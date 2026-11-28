# 06 — 9:16 Creator A-Roll & Viral Reels (`src/studio/creator/`)

## Architecture (`1080×1920 @ 30fps`)
`DepthSubjectStage` renders a 4-layer vertical stack:
- **Layer 0:** Raw A-roll (`<OffthreadVideo>`) or studio keylight backdrop with beat-synced punch-in scale pulses.
- **Layer 1 (`behindSubject`):** Giant kinetic background headlines & `CommentWallBackdrop` rendered genuinely behind the speaker.
- **Layer 2:** Foreground subject matte (`matteVideoSrc` alpha WebM, `subjectImageSrc` cutout, or stylized studio presenter fallback).
- **Layer 3 (`inFrontOfSubject`):** `ViralCaptions`, `HookCategoryPill`, `ViewCountBadge`, `AnalyticsKpiCard`, `PhoneMockup`, and `SplitScreenInsert`.

## Ingest Pipeline
Run the 1-command preparation helper for any talking-head `.mp4`:
```powershell
node tools/prep-creator-footage.mjs --input=path/to/raw.mp4 --slug=my-reel
```
This extracts 16kHz PCM audio, consumes local Whisper word-level timestamps (if available), and generates `src/projects/<slug>/reel.json` compiled via `CreatorReelComposition` + `calculateCreatorReelMetadata`.
