import React, { useLayoutEffect, useRef } from "react";
import { random } from "remotion";

export interface CanvasDrawInfo {
  width: number;
  height: number;
  frame: number;
  localFrame: number;
  progress: number;
  fps: number;
  timeSec: number;
  seed: string;
  rng: (subSeed?: string | number) => number;
}

export interface CanvasSceneLayerProps {
  width: number;
  height: number;
  frame: number;
  localFrame?: number;
  durationFrames?: number;
  fps: number;
  seed: string;
  draw: (ctx: CanvasRenderingContext2D, info: CanvasDrawInfo) => void;
  style?: React.CSSProperties;
}

/**
 * Pure deterministic HTML5 Canvas 2D renderer.
 * Draws synchronously inside useLayoutEffect keyed to `frame` (zero rAF, zero WebGL2).
 */
export const CanvasSceneLayer: React.FC<CanvasSceneLayerProps> = ({
  width,
  height,
  frame,
  localFrame,
  durationFrames = 0,
  fps,
  seed,
  draw,
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const safeW = Math.max(1, Math.round(width));
    const safeH = Math.max(1, Math.round(height));
    if (canvas.width !== safeW) {
      canvas.width = safeW;
    }
    if (canvas.height !== safeH) {
      canvas.height = safeH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return;
    }
    const resolvedLocalFrame = localFrame !== undefined ? localFrame : frame;
    const progress =
      durationFrames > 1
        ? Math.max(0, Math.min(1, resolvedLocalFrame / (durationFrames - 1)))
        : durationFrames === 1
          ? 1
          : 0;
    const rng = (subSeed: string | number = "default"): number =>
      random(`${seed}-${String(subSeed)}`);

    ctx.save();
    ctx.clearRect(0, 0, safeW, safeH);
    draw(ctx, {
      width: safeW,
      height: safeH,
      frame,
      localFrame: resolvedLocalFrame,
      progress,
      fps,
      timeSec: fps > 0 ? frame / fps : 0,
      seed,
      rng,
    });
    ctx.restore();
  }, [width, height, frame, localFrame, durationFrames, fps, seed, draw]);

  return (
    <canvas
      ref={canvasRef}
      width={Math.max(1, Math.round(width))}
      height={Math.max(1, Math.round(height))}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        display: "block",
        pointerEvents: "none",
        ...style,
      }}
    />
  );
};
