---
name: motion-studio
description: Lightweight router for MotionStudio programmatic video engineering specs (determinism, 2.5D camera rig, transitions/audio, and verification harness).
---

# Motion Studio Core Router

Architecture invariant:
- **Layer 2 (`src/studio/`)**: Project-agnostic reusable motion primitives, camera rig, transitions, audio track, and surfaces. **Never** import `src/projects/*` from `src/studio/*`.
- **Layer 3 (`src/projects/<slug>/`)**: Video instances consuming **only** `../../studio` (or `../../../studio`) plus local `constants.ts`, `data.ts`, `audioCues.ts`, `Composition.tsx`, and `scenes/`.

## Routed Specs (Read Only What Your Task Touches)

1. **Determinism, CSS & Chromium Render Perf** → [01-determinism-and-perf.md](./01-determinism-and-perf.md)
2. **2.5D Multi-Plane Camera & Parallax** → [02-camera-and-parallax.md](./02-camera-and-parallax.md)
3. **Non-Linear Transitions & Frame-Locked Audio** → [03-transitions-and-audio.md](./03-transitions-and-audio.md)
4. **Eval Harness, Contact Sheets & Profiling** → [04-eval-and-verification.md](./04-eval-and-verification.md)
