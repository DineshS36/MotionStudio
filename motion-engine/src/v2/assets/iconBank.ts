import React from "react";

export type TechIconName =
  | "server"
  | "database"
  | "cpu"
  | "terminal"
  | "cloud"
  | "shield"
  | "lock"
  | "git-branch"
  | "container"
  | "workflow"
  | "spark"
  | "layers"
  | "zap"
  | "code"
  | "bug"
  | "check";

type IconNodeSpec =
  | { tag: "path"; d: string }
  | { tag: "rect"; x: number; y: number; width: number; height: number; rx?: number }
  | { tag: "circle"; cx: number; cy: number; r: number }
  | { tag: "line"; x1: number; y1: number; x2: number; y2: number }
  | { tag: "polyline"; points: string }
  | { tag: "polygon"; points: string };

export const TECH_ICON_BANK: Record<TechIconName, readonly IconNodeSpec[]> = {
  server: [
    { tag: "rect", x: 3, y: 3, width: 18, height: 7, rx: 2 },
    { tag: "rect", x: 3, y: 14, width: 18, height: 7, rx: 2 },
    { tag: "line", x1: 7, y1: 6.5, x2: 7.01, y2: 6.5 },
    { tag: "line", x1: 7, y1: 17.5, x2: 7.01, y2: 17.5 },
  ],
  database: [
    { tag: "path", d: "M4 6c0 1.66 3.58 3 8 3s8-1.34 8-3-3.58-3-8-3-8 1.34-8 3Z" },
    { tag: "path", d: "M4 6v6c0 1.66 3.58 3 8 3s8-1.34 8-3V6" },
    { tag: "path", d: "M4 12v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" },
  ],
  cpu: [
    { tag: "rect", x: 6, y: 6, width: 12, height: 12, rx: 2 },
    { tag: "rect", x: 9.5, y: 9.5, width: 5, height: 5, rx: 1 },
    { tag: "path", d: "M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" },
  ],
  terminal: [
    { tag: "rect", x: 2.5, y: 4, width: 19, height: 16, rx: 2.5 },
    { tag: "polyline", points: "7 10 10.5 13 7 16" },
    { tag: "line", x1: 12.5, y1: 16, x2: 17, y2: 16 },
  ],
  cloud: [
    {
      tag: "path",
      d: "M17.5 19H7a4.5 4.5 0 0 1-.4-8.98 6 6 0 0 1 11.58 1.48A3.8 3.8 0 0 1 17.5 19Z",
    },
  ],
  shield: [
    {
      tag: "path",
      d: "M12 3 4.5 6.2v5.4c0 4.6 3.2 8.5 7.5 9.6 4.3-1.1 7.5-5 7.5-9.6V6.2L12 3Z",
    },
    { tag: "polyline", points: "9.2 12.2 11.2 14.2 15 10.2" },
  ],
  lock: [
    { tag: "rect", x: 4, y: 11, width: 16, height: 10, rx: 2 },
    { tag: "path", d: "M8 11V7.5a4 4 0 0 1 8 0V11" },
    { tag: "circle", cx: 12, cy: 16, r: 1.2 },
  ],
  "git-branch": [
    { tag: "circle", cx: 6, cy: 6, r: 2.5 },
    { tag: "circle", cx: 18, cy: 7, r: 2.5 },
    { tag: "circle", cx: 6, cy: 18, r: 2.5 },
    { tag: "path", d: "M6 8.5v7M18 9.5a5 5 0 0 1-5 5H8.5" },
  ],
  container: [
    { tag: "path", d: "M12 2.8 20 7.2v9.6L12 21.2 4 16.8V7.2L12 2.8Z" },
    { tag: "path", d: "M12 21.2V12M20 7.2 12 12 4 7.2" },
  ],
  workflow: [
    { tag: "rect", x: 3, y: 4, width: 6, height: 5, rx: 1.5 },
    { tag: "rect", x: 15, y: 4, width: 6, height: 5, rx: 1.5 },
    { tag: "rect", x: 9, y: 15, width: 6, height: 5, rx: 1.5 },
    { tag: "path", d: "M6 9v2.5h12V9M12 11.5V15" },
  ],
  spark: [
    {
      tag: "path",
      d: "M12 2.5 14.4 9.6 21.5 12l-7.1 2.4L12 21.5l-2.4-7.1L2.5 12l7.1-2.4L12 2.5Z",
    },
  ],
  layers: [
    { tag: "polygon", points: "12 3 3 8 12 13 21 8 12 3" },
    { tag: "polyline", points: "3 12.5 12 17.5 21 12.5" },
    { tag: "polyline", points: "3 16.5 12 21.5 21 16.5" },
  ],
  zap: [
    { tag: "polygon", points: "13 2.5 4.5 13.5 11.5 13.5 10.5 21.5 19.5 10.5 12.5 10.5 13 2.5" },
  ],
  code: [
    { tag: "polyline", points: "8.5 7 3.5 12 8.5 17" },
    { tag: "polyline", points: "15.5 7 20.5 12 15.5 17" },
    { tag: "line", x1: 13.5, y1: 5.5, x2: 10.5, y2: 18.5 },
  ],
  bug: [
    { tag: "rect", x: 7.5, y: 8, width: 9, height: 11, rx: 4.5 },
    { tag: "path", d: "M9.5 8V6a2.5 2.5 0 0 1 5 0v2M3.5 12h4M16.5 12h4M4.5 17l3-1.5M19.5 17l-3-1.5M4.5 7.5l3 1.5M19.5 7.5l-3 1.5" },
  ],
  check: [
    { tag: "circle", cx: 12, cy: 12, r: 9 },
    { tag: "polyline", points: "8.5 12.3 11 14.8 16 9.5" },
  ],
};

export const TECH_ICON_NAMES = Object.keys(TECH_ICON_BANK) as TechIconName[];

export function hasTechIcon(name?: string | null): name is TechIconName {
  if (!name) return false;
  return Object.prototype.hasOwnProperty.call(TECH_ICON_BANK, name);
}

export interface TechIconProps {
  name?: string;
  size?: number;
  color?: string;
  strokeWidth?: number;
  style?: React.CSSProperties;
}

/**
 * Tier 1 Curated Vector Icon renderer (pure React.createElement so module stays .ts).
 */
export function renderTechIcon({
  name,
  size = 24,
  color = "#00F0FF",
  strokeWidth = 1.85,
  style,
}: TechIconProps): React.ReactElement {
  const key: TechIconName = hasTechIcon(name) ? name : "spark";
  const nodes = TECH_ICON_BANK[key];

  return React.createElement(
    "svg",
    {
      width: size,
      height: size,
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: color,
      strokeWidth,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      style,
    },
    nodes.map((node, idx) => {
      if (node.tag === "path") {
        return React.createElement("path", { key: idx, d: node.d });
      }
      if (node.tag === "rect") {
        return React.createElement("rect", {
          key: idx,
          x: node.x,
          y: node.y,
          width: node.width,
          height: node.height,
          rx: node.rx,
        });
      }
      if (node.tag === "circle") {
        return React.createElement("circle", {
          key: idx,
          cx: node.cx,
          cy: node.cy,
          r: node.r,
        });
      }
      if (node.tag === "line") {
        return React.createElement("line", {
          key: idx,
          x1: node.x1,
          y1: node.y1,
          x2: node.x2,
          y2: node.y2,
        });
      }
      if (node.tag === "polyline") {
        return React.createElement("polyline", { key: idx, points: node.points });
      }
      return React.createElement("polygon", { key: idx, points: node.points });
    })
  );
}
