# 02 — 2.5D Multi-Plane Camera & Parallax

## SceneContext Requirement
- Every `<TransitionSeries.Sequence>` **must** wrap its scene in `<SceneProvider sceneId="..." sceneIndex={n} sceneDuration={SCENE_DURATIONS.sceneX}>`.
- `VirtualCamera` reads `useSceneContext().sceneDuration`—never root `useVideoConfig().durationInFrames`—so push-ins travel their full curve per scene.

## Camera Rig & Depth Planes
- `VirtualCamera` exports `CameraContext` (`progress`, `panX`, `panY`, `tiltX`, `tiltY`, `zoom`, `cameraVelocity`) and supports presets: `"push-in"`, `"whip-settle"`, `"orbital-tilt"`, `"impact-punch"` + `impactFrame` beat recoil.
- Separate depth planes with `<ParallaxLayer depth={number}>`:
  - `depth < 0`: background glows/sparks (`-0.35` to `-0.6`).
  - `depth = 0`: focal cards/charts.
  - `depth > 0`: HUD headers, `SourceBadge`, `CaptionOverlay` (`+0.14` to `+0.32`).
- Keep `BackgroundGrid` grid plane overscanned (`inset: "-22%"`, `scale(1.12)`) so `rotateX(8deg)` + camera pan/tilt never exposes black corners.
