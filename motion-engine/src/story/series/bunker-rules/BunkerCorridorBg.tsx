import React, { useCallback } from "react";
import { random } from "remotion";
import {
  StoryAspectRatio,
  StoryLightingMood,
  StoryPalette,
} from "../../schema/shotSheet.schema";
import { CanvasDrawInfo, CanvasSceneLayer } from "../../core/CanvasSceneLayer";

export interface BunkerCorridorBgProps {
  width: number;
  height: number;
  frame: number;
  fps: number;
  beatId: string;
  aspectRatio: StoryAspectRatio;
  palette: StoryPalette;
  mood: StoryLightingMood;
  sceneProps?: Record<string, unknown>;
}

function getLampColor(mood: StoryLightingMood, palette: StoryPalette): string {
  switch (mood) {
    case "amber-alert":
      return palette.alert;
    case "red-emergency":
      return palette.danger;
    case "cold-fluorescent":
      return "#CBD5E1";
    case "blackout":
      return "#334155";
    default:
      return palette.secondary;
  }
}

function drawCorridor(
  ctx: CanvasRenderingContext2D,
  info: CanvasDrawInfo,
  aspectRatio: StoryAspectRatio,
  palette: StoryPalette,
  mood: StoryLightingMood,
  doorLabel: string
): void {
  const { width: w, height: h, frame, fps, seed } = info;
  const isVertical = aspectRatio === "9:16";
  const vpX = w * 0.5;
  const vpY = h * (isVertical ? 0.44 : 0.46);
  const doorW = w * (isVertical ? 0.36 : 0.21);
  const doorH = h * (isVertical ? 0.25 : 0.42);
  const doorLeft = vpX - doorW * 0.5;
  const doorTop = vpY - doorH * 0.46;
  const doorRight = doorLeft + doorW;
  const doorBottom = doorTop + doorH;

  const flickerStep = Math.floor(frame / Math.max(1, Math.round(fps * 0.08)));
  const flickerVal =
    mood === "blackout"
      ? 0.08
      : mood === "amber-alert" || mood === "red-emergency"
        ? 0.65 + random(`${seed}-lamp-${flickerStep}`) * 0.35
        : 0.9 + random(`${seed}-lamp-${flickerStep}`) * 0.1;
  const lampCol = getLampColor(mood, palette);

  // Base deep wall gradient
  const bgGrad = ctx.createRadialGradient(vpX, vpY, w * 0.04, vpX, vpY, Math.max(w, h) * 0.78);
  bgGrad.addColorStop(0, palette.mid);
  bgGrad.addColorStop(0.55, palette.bg);
  bgGrad.addColorStop(1, palette.bgDeep);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Ceiling plane
  ctx.fillStyle = "#0E1317";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(doorRight, doorTop);
  ctx.lineTo(doorLeft, doorTop);
  ctx.closePath();
  ctx.fill();

  // Floor plane with wet concrete sheen
  const floorGrad = ctx.createLinearGradient(0, doorBottom, 0, h);
  floorGrad.addColorStop(0, "#12181D");
  floorGrad.addColorStop(0.45, "#0B1014");
  floorGrad.addColorStop(1, palette.bgDeep);
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(w, h);
  ctx.lineTo(doorRight, doorBottom);
  ctx.lineTo(doorLeft, doorBottom);
  ctx.closePath();
  ctx.fill();

  // Left & Right perspective walls
  const leftGrad = ctx.createLinearGradient(0, vpY, doorLeft, vpY);
  leftGrad.addColorStop(0, "#0A0E11");
  leftGrad.addColorStop(1, palette.mid);
  ctx.fillStyle = leftGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(doorLeft, doorTop);
  ctx.lineTo(doorLeft, doorBottom);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  const rightGrad = ctx.createLinearGradient(w, vpY, doorRight, vpY);
  rightGrad.addColorStop(0, "#0A0E11");
  rightGrad.addColorStop(1, palette.mid);
  ctx.fillStyle = rightGrad;
  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(doorRight, doorTop);
  ctx.lineTo(doorRight, doorBottom);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Concrete structural ribs receding toward bulkhead
  const ribDepths = [0.16, 0.34, 0.56, 0.78];
  for (let i = 0; i < ribDepths.length; i++) {
    const t = ribDepths[i];
    const rxL = doorLeft * t;
    const rxR = w - (w - doorRight) * t;
    const ryT = doorTop * t;
    const ryB = h - (h - doorBottom) * t;
    const thickness = Math.max(4, (1 - t) * (isVertical ? 26 : 30));

    ctx.strokeStyle = "rgba(7, 10, 13, 0.92)";
    ctx.lineWidth = thickness;
    ctx.strokeRect(rxL, ryT, rxR - rxL, ryB - ryT);

    ctx.strokeStyle =
      mood === "amber-alert"
        ? `rgba(245, 158, 11, ${(0.08 + (1 - t) * 0.14) * flickerVal})`
        : mood === "red-emergency"
          ? `rgba(239, 68, 68, ${(0.08 + (1 - t) * 0.16) * flickerVal})`
          : `rgba(148, 163, 184, ${(0.05 + (1 - t) * 0.08) * flickerVal})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(rxL + thickness * 0.45, ryT + thickness * 0.45, rxR - rxL - thickness * 0.9, ryB - ryT - thickness * 0.9);
  }

  // Hazard floor edge stripes along corridor walls
  ctx.strokeStyle =
    mood === "red-emergency"
      ? `rgba(239, 68, 68, ${0.42 * flickerVal})`
      : `rgba(245, 158, 11, ${0.30 * flickerVal})`;
  ctx.lineWidth = isVertical ? 4 : 3.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.04, h);
  ctx.lineTo(doorLeft + 6, doorBottom);
  ctx.moveTo(w * 0.96, h);
  ctx.lineTo(doorRight - 6, doorBottom);
  ctx.stroke();

  // Floor puddle reflection pool beneath overhead lamp
  ctx.save();
  ctx.globalAlpha = 0.22 * flickerVal;
  const puddleGrad = ctx.createRadialGradient(
    vpX,
    doorBottom + (h - doorBottom) * 0.28,
    doorW * 0.08,
    vpX,
    doorBottom + (h - doorBottom) * 0.28,
    doorW * 0.95
  );
  puddleGrad.addColorStop(0, lampCol);
  puddleGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = puddleGrad;
  ctx.beginPath();
  ctx.ellipse(
    vpX,
    doorBottom + (h - doorBottom) * 0.28,
    doorW * 0.95,
    (h - doorBottom) * 0.26,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.restore();

  // Recessed steel blast door at vanishing point
  ctx.fillStyle = "#161E24";
  ctx.fillRect(doorLeft, doorTop, doorW, doorH);
  ctx.strokeStyle = "#080B0E";
  ctx.lineWidth = 6;
  ctx.strokeRect(doorLeft, doorTop, doorW, doorH);

  // Inner door bevel & split seam
  const pad = Math.max(8, doorW * 0.06);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
  ctx.lineWidth = 2;
  ctx.strokeRect(doorLeft + pad, doorTop + pad, doorW - pad * 2, doorH - pad * 2);

  // Narrow vertical slit window / backlit seam
  ctx.fillStyle = lampCol;
  ctx.globalAlpha = 0.16 * flickerVal;
  ctx.fillRect(vpX - doorW * 0.12, doorTop + doorH * 0.16, doorW * 0.24, doorH * 0.14);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "rgba(5, 7, 9, 0.85)";
  ctx.lineWidth = 3;
  ctx.strokeRect(vpX - doorW * 0.12, doorTop + doorH * 0.16, doorW * 0.24, doorH * 0.14);

  // Stenciled sector placard mounted on bulkhead lintel above door (clear of silhouette)
  const labelFontPx = Math.round(doorW * (isVertical ? 0.082 : 0.064));
  const plateH = isVertical ? 52 : 36;
  const plateY = doorTop - plateH - (isVertical ? 14 : 8);
  ctx.save();
  ctx.font = `700 ${labelFontPx}px "JetBrains Mono", monospace`;
  const textW = ctx.measureText(doorLabel).width;
  const plateW = Math.max(doorW * 0.56, textW + 34);
  const plateX = vpX - plateW * 0.5;
  ctx.fillStyle = "rgba(6, 9, 12, 0.92)";
  ctx.fillRect(plateX, plateY, plateW, plateH);
  ctx.strokeStyle =
    mood === "red-emergency"
      ? `rgba(239, 68, 68, ${0.72 * Math.max(0.45, flickerVal)})`
      : mood === "amber-alert"
        ? `rgba(245, 158, 11, ${0.68 * Math.max(0.45, flickerVal)})`
        : "rgba(148, 163, 184, 0.42)";
  ctx.lineWidth = 2;
  ctx.strokeRect(plateX, plateY, plateW, plateH);
  ctx.fillStyle = palette.text;
  ctx.globalAlpha = 0.95 * Math.max(0.65, flickerVal);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(doorLabel, vpX, plateY + plateH * 0.5 + 1);
  ctx.restore();

  // Overhead conduit pipes
  ctx.strokeStyle = "#243038";
  ctx.lineWidth = isVertical ? 6 : 5;
  ctx.beginPath();
  ctx.moveTo(w * 0.18, 0);
  ctx.lineTo(doorLeft + doorW * 0.15, doorTop);
  ctx.moveTo(w * 0.82, 0);
  ctx.lineTo(doorRight - doorW * 0.15, doorTop);
  ctx.stroke();

  // Perspective overhead ceiling light bars
  const lamps = [0.22, 0.52, 0.78];
  for (let i = 0; i < lamps.length; i++) {
    const t = lamps[i];
    const barW = (w * (isVertical ? 0.26 : 0.18)) * (1 - t * 0.62);
    const barH = Math.max(5, (isVertical ? 14 : 11) * (1 - t * 0.55));
    const barY = doorTop * t + 6;
    const localFlick =
      i === 1
        ? flickerVal
        : Math.max(0.25, flickerVal * (0.85 + random(`${seed}-b-${i}-${flickerStep}`) * 0.15));

    ctx.save();
    ctx.globalAlpha = localFlick;
    const glow = ctx.createRadialGradient(vpX, barY + barH * 0.5, 4, vpX, barY + barH * 0.5, barW * 1.4);
    glow.addColorStop(0, lampCol);
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(vpX - barW * 1.5, barY - barW * 0.5, barW * 3, barW * 1.5);

    ctx.fillStyle = "#F8FAFC";
    ctx.globalAlpha = 0.85 * localFlick;
    ctx.fillRect(vpX - barW * 0.5, barY, barW, barH);
    ctx.restore();
  }
}

export const BunkerCorridorBg: React.FC<BunkerCorridorBgProps> = ({
  width,
  height,
  frame,
  fps,
  beatId,
  aspectRatio,
  palette,
  mood,
  sceneProps,
}) => {
  const doorLabel =
    typeof sceneProps?.doorLabel === "string" ? sceneProps.doorLabel : "SECTOR 04";

  const draw = useCallback(
    (ctx: CanvasRenderingContext2D, info: CanvasDrawInfo) => {
      drawCorridor(ctx, info, aspectRatio, palette, mood, doorLabel);
    },
    [aspectRatio, palette, mood, doorLabel]
  );

  return (
    <CanvasSceneLayer
      width={width}
      height={height}
      frame={frame}
      fps={fps}
      seed={`bunker-corridor-${beatId}`}
      draw={draw}
    />
  );
};
