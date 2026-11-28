---
name: motion-studio
description: Lightweight router for MotionStudio programmatic video engineering specs (determinism, 2.5D camera rig, transitions/audio, storyboard IR, and verification harness).
---

# Motion Studio Core Router

Architecture invariant:
- **Layer 2 (`src/studio/`)**: Project-agnostic reusable motion primitives, camera rig, transitions, audio track, surfaces, and declarative Storyboard IR compiler. **Never** import `src/projects/*` from `src/studio/*`.
- **Layer 3 (`src/projects/<slug>/`)**: Prefer authoring new videos purely as declarative `storyboard.json` compiled via `StoryboardComposition` + `calculateStoryboardMetadata`. Only create custom scene TSX files when introducing brand-new visual mechanics.

## Routed Specs (Read Only What Your Task Touches)

1. **Determinism, CSS & Chromium Render Perf** → [01-determinism-and-perf.md](./01-determinism-and-perf.md)
2. **2.5D Multi-Plane Camera & Parallax** → [02-camera-and-parallax.md](./02-camera-and-parallax.md)
3. **Non-Linear Transitions & Frame-Locked Audio** → [03-transitions-and-audio.md](./03-transitions-and-audio.md)
4. **Eval Harness, Contact Sheets & Profiling** → [04-eval-and-verification.md](./04-eval-and-verification.md)
5. **Declarative Storyboard IR Authoring** → [05-storyboard-ir.md](./05-storyboard-ir.md)
6. **9:16 Creator A-Roll & Viral Reels** → [06-creator-reels.md](./06-creator-reels.md)
