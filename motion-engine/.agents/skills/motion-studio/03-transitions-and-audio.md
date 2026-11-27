# 03 — Non-Linear Transitions & Frame-Locked Audio

## Transitions (`src/studio/transitions/`)
- Use `expoOutTiming` (`Easing.bezier(0.16, 1, 0.3, 1)`) or `snappySpringTiming` with explicit `durationInFrames` matching `SCENE_TRANSITION_DURATIONS`.
- Always verify `TOTAL_FRAMES = sum(SCENE_DURATIONS) - sum(SCENE_TRANSITION_DURATIONS)`.
- Available presentations:
  - `whipPanTransition({ direction, maxBlur })` — directional slide + gated velocity `<feGaussianBlur>`.
  - `depthZoomTransition({ exitScale, enterScale })` — Z-axis fly-through.
  - `kineticMaskWipe({ slantPercent, accentColor })` — angled polygon clip-path + `non-scaling-stroke` edge line.

## Frame-Locked Audio (`src/studio/audio/StudioAudioTrack.tsx`)
- Synthesize deterministic WAVs via `node tools/generate-sfx.mjs` into `public/sfx/`.
- Define project beat maps in `src/projects/<slug>/audioCues.ts` bound to transition overlap frames, `ImpactFX` `triggerFrame`s, and `Counter` odometer roll bursts.
- `StudioAudioTrack` uses `<Sequence layout="none">` + `<Html5Audio>` and respects `enableAudio` from `MotionConfigContext`.
