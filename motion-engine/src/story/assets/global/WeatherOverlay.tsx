import React, { useCallback } from "react";
import { random } from "remotion";
import type { StoryPalette, StoryWeather } from "../../schema/shotSheet.schema";
import { CanvasDrawInfo, CanvasSceneLayer } from "../../core/CanvasSceneLayer";

interface WeatherOverlayProps {
  width: number;
  height: number;
  frame: number;
  fps: number;
  beatId: string;
  weather?: StoryWeather;
  palette: StoryPalette;
}

export const WeatherOverlay: React.FC<WeatherOverlayProps> = ({
  width,
  height,
  frame,
  fps,
  beatId,
  weather,
  palette,
}) => {
  const kind = weather?.kind ?? "none";
  const intensity = weather?.intensity ?? 0.45;
  const color = weather?.color;

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, info: CanvasDrawInfo) => {
      if (kind === "none" || intensity <= 0.01) {
        return;
      }
      const { width: w, height: h, timeSec, seed } = info;

      if (kind === "dust") {
        const count = Math.max(12, Math.round(48 * intensity));
        ctx.fillStyle = color ?? palette.text;
        for (let i = 0; i < count; i++) {
          const bx = random(`${seed}-dx-${i}`);
          const by = random(`${seed}-dy-${i}`);
          const r = 1.1 + random(`${seed}-dr-${i}`) * 2.4;
          const speedY = 0.014 + random(`${seed}-dv-${i}`) * 0.025;
          const driftX = Math.sin(timeSec * (0.4 + random(`${seed}-df-${i}`) * 0.5) + i) * 18;
          const x = bx * w + driftX;
          const y = (((by - timeSec * speedY) % 1) + 1) % 1 * h;
          const alpha = (0.12 + random(`${seed}-da-${i}`) * 0.28) * intensity;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        return;
      }

      if (kind === "rain") {
        const count = Math.max(30, Math.round(130 * intensity));
        ctx.strokeStyle = color ?? "#CBD5E1";
        ctx.lineWidth = 1.25;
        for (let i = 0; i < count; i++) {
          const bx = random(`${seed}-rx-${i}`);
          const by = random(`${seed}-ry-${i}`);
          const speed = 1.15 + random(`${seed}-rv-${i}`) * 0.7;
          const len = 24 + random(`${seed}-rl-${i}`) * 34;
          const x = (((bx + timeSec * 0.08) % 1) + 1) % 1 * w;
          const y = (((by + timeSec * speed) % 1) + 1) % 1 * (h + len) - len;
          ctx.globalAlpha = (0.16 + random(`${seed}-ra-${i}`) * 0.26) * intensity;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + len * 0.14, y + len);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        return;
      }

      if (kind === "ash") {
        const count = Math.max(18, Math.round(64 * intensity));
        ctx.fillStyle = color ?? "#D6D3D1";
        for (let i = 0; i < count; i++) {
          const bx = random(`${seed}-ax-${i}`);
          const by = random(`${seed}-ay-${i}`);
          const s = 1.8 + random(`${seed}-as-${i}`) * 3.0;
          const speed = 0.06 + random(`${seed}-av-${i}`) * 0.09;
          const sway = Math.sin(timeSec * 0.9 + i * 1.7) * 28;
          const x = bx * w + sway;
          const y = (((by + timeSec * speed) % 1) + 1) % 1 * h;
          ctx.globalAlpha = (0.18 + random(`${seed}-aa-${i}`) * 0.34) * intensity;
          ctx.beginPath();
          ctx.ellipse(x, y, s, s * 0.55, timeSec * 0.8 + i, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        return;
      }

      if (kind === "fog") {
        const bands = 5;
        for (let i = 0; i < bands; i++) {
          const baseY = h * (0.58 + i * 0.095);
          const shift = Math.sin(timeSec * (0.18 + i * 0.05) + i * 2.1) * (w * 0.12);
          const grad = ctx.createRadialGradient(
            w * 0.5 + shift,
            baseY,
            w * 0.06,
            w * 0.5 + shift,
            baseY,
            w * 0.65
          );
          grad.addColorStop(0, color ?? "rgba(148, 163, 184, 0.20)");
          grad.addColorStop(1, "rgba(148, 163, 184, 0)");
          ctx.globalAlpha = Math.max(0.08, Math.min(0.85, intensity * (0.45 + i * 0.08)));
          ctx.fillStyle = grad;
          ctx.fillRect(0, baseY - h * 0.25, w, h * 0.5);
        }
        ctx.globalAlpha = 1;
      }
    },
    [kind, intensity, color, palette.text]
  );

  if (kind === "none") {
    return null;
  }

  return (
    <CanvasSceneLayer
      width={width}
      height={height}
      frame={frame}
      fps={fps}
      seed={`weather-${beatId}-${kind}`}
      draw={draw}
    />
  );
};
