# 01 — Determinism & Chromium Render Performance

## Zero Non-Pure Animations
- **Forbidden**: CSS `transition`, `@keyframes`, `requestAnimationFrame`, `Math.random()`.
- Drive every property from `useCurrentFrame()` via `interpolate()`, `interpolateColors()`, or `spring()`.
- Use `random(seed)` with stable string seeds (`cam-${sceneId}`, `dust-x-${i}`), never per-frame random jitter.

## SVG Filter Hygiene
- Every inline SVG `<filter id={...}>` **must** use `useId().replace(/:/g, "")` (un-escaped colons like `:r4:` silently break `url(#...)` in Chromium).
- Gate expensive SVG filters (`<feGaussianBlur>`, `<feColorMatrix>`) so they mount **only** when active (`stdDeviation > 0.2` or `splitPx > 0.2`).

## GPU Compositing & Concurrency
- **Forbidden on animating elements**: `backdropFilter: blur(...)` and large `filter: blur(60px+)` radial blobs. Use pre-composed multi-stop radial gradients and `translate3d(...)` / `scale(...)`.
- Default full renders on 16GB RAM / Intel Iris machines to `--concurrency=3` (configured in `remotion.config.ts`).
