export interface DagNodeInput {
  id: string;
  label: string;
  sublabel?: string;
  icon?: string;
  accent?: string;
}

export interface DagEdgeInput {
  from: string;
  to: string;
  label?: string;
  animatedPacket?: boolean;
}

export interface CompiledDagNode {
  id: string;
  label: string;
  sublabel?: string;
  icon?: string;
  accent?: string;
  layer: number;
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface CompiledDagEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  animatedPacket: boolean;
  pathD: string;
  approxLength: number;
  p0: Point2D;
  p1: Point2D;
  p2: Point2D;
  p3: Point2D;
  labelPos: Point2D;
}

export interface CompiledDagLayout {
  width: number;
  height: number;
  nodes: CompiledDagNode[];
  edges: CompiledDagEdge[];
}

export interface ChartDatumInput {
  label: string;
  value: number;
  accent?: string;
}

export interface CompiledChartBar {
  label: string;
  value: number;
  accent?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
}

export interface CompiledChartLayout {
  width: number;
  height: number;
  plotArea: { x: number; y: number; width: number; height: number };
  maxValue: number;
  bars: CompiledChartBar[];
  linePathD: string;
  linePoints: Point2D[];
}

export function sampleCubicBezier(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  t: number
): Point2D {
  const u = Math.max(0, Math.min(1, t));
  const inv = 1 - u;
  const inv2 = inv * inv;
  const u2 = u * u;
  const b0 = inv2 * inv;
  const b1 = 3 * inv2 * u;
  const b2 = 3 * inv * u2;
  const b3 = u2 * u;
  return {
    x: b0 * p0.x + b1 * p1.x + b2 * p2.x + b3 * p3.x,
    y: b0 * p0.y + b1 * p1.y + b2 * p2.y + b3 * p3.y,
  };
}

function approximateCubicLength(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  p3: Point2D,
  steps = 12
): number {
  let total = 0;
  let prev = p0;
  for (let i = 1; i <= steps; i++) {
    const pt = sampleCubicBezier(p0, p1, p2, p3, i / steps);
    total += Math.hypot(pt.x - prev.x, pt.y - prev.y);
    prev = pt;
  }
  return Math.max(1, Math.round(total));
}

/**
 * Tier 2 Parametric DAG Topology Compiler using topological layering and cubic Bezier routing.
 */
export function compileDagLayout({
  nodes,
  edges,
  direction = "horizontal",
  width,
  height,
}: {
  nodes: readonly DagNodeInput[];
  edges: readonly DagEdgeInput[];
  direction?: "horizontal" | "vertical";
  width: number;
  height: number;
}): CompiledDagLayout {
  if (nodes.length === 0) {
    return { width, height, nodes: [], edges: [] };
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const inDegree: Record<string, number> = {};
  const adj: Record<string, string[]> = {};
  const depth: Record<string, number> = {};

  for (const n of nodes) {
    inDegree[n.id] = 0;
    adj[n.id] = [];
    depth[n.id] = 0;
  }

  for (const e of edges) {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to) || e.from === e.to) {
      continue;
    }
    adj[e.from].push(e.to);
    inDegree[e.to] += 1;
  }

  const queue: string[] = nodes
    .filter((n) => inDegree[n.id] === 0)
    .map((n) => n.id);
  const visited = new Set<string>();

  while (queue.length > 0) {
    const cur = queue.shift()!;
    visited.add(cur);
    for (const nxt of adj[cur]) {
      depth[nxt] = Math.max(depth[nxt], depth[cur] + 1);
      inDegree[nxt] -= 1;
      if (inDegree[nxt] <= 0 && !visited.has(nxt)) {
        queue.push(nxt);
      }
    }
  }

  // Fallback assignment if cyclic edges exist
  for (let idx = 0; idx < nodes.length; idx++) {
    const id = nodes[idx].id;
    if (!visited.has(id)) {
      depth[id] = idx;
    }
  }

  const layersMap: Record<number, DagNodeInput[]> = {};
  let maxLayer = 0;
  for (const n of nodes) {
    const l = depth[n.id];
    maxLayer = Math.max(maxLayer, l);
    if (!layersMap[l]) layersMap[l] = [];
    layersMap[l].push(n);
  }

  const layerCount = maxLayer + 1;
  const maxNodesInLayer = Math.max(
    1,
    ...Object.keys(layersMap).map((k) => layersMap[Number(k)].length)
  );

  const padX = Math.max(24, Math.round(width * 0.04));
  const padY = Math.max(24, Math.round(height * 0.06));
  const usableW = Math.max(120, width - padX * 2);
  const usableH = Math.max(120, height - padY * 2);

  const nodeW =
    direction === "horizontal"
      ? Math.min(240, Math.max(115, Math.floor((usableW / layerCount) * 0.68)))
      : Math.min(280, Math.max(140, Math.floor((usableW / maxNodesInLayer) * 0.78)));

  const nodeH =
    direction === "horizontal"
      ? Math.min(112, Math.max(66, Math.floor((usableH / maxNodesInLayer) * 0.66)))
      : Math.min(104, Math.max(62, Math.floor((usableH / layerCount) * 0.62)));

  const compiledNodes: CompiledDagNode[] = [];
  const nodeLookup: Record<string, CompiledDagNode> = {};

  for (let l = 0; l < layerCount; l++) {
    const group = layersMap[l] ?? [];
    for (let j = 0; j < group.length; j++) {
      const item = group[j];
      let cx: number;
      let cy: number;

      if (direction === "horizontal") {
        const colStep = layerCount > 1 ? usableW / layerCount : usableW;
        const rowStep = usableH / Math.max(1, group.length);
        cx =
          layerCount === 1
            ? width / 2
            : padX + colStep * (l + 0.5);
        cy = padY + rowStep * (j + 0.5);
      } else {
        const rowStep = layerCount > 1 ? usableH / layerCount : usableH;
        const colStep = usableW / Math.max(1, group.length);
        cx = padX + colStep * (j + 0.5);
        cy =
          layerCount === 1
            ? height / 2
            : padY + rowStep * (l + 0.5);
      }

      const compiled: CompiledDagNode = {
        id: item.id,
        label: item.label,
        sublabel: item.sublabel,
        icon: item.icon,
        accent: item.accent,
        layer: l,
        x: Math.round(cx - nodeW / 2),
        y: Math.round(cy - nodeH / 2),
        width: nodeW,
        height: nodeH,
        cx: Math.round(cx),
        cy: Math.round(cy),
      };
      compiledNodes.push(compiled);
      nodeLookup[item.id] = compiled;
    }
  }

  const compiledEdges: CompiledDagEdge[] = [];
  edges.forEach((edge, idx) => {
    const src = nodeLookup[edge.from];
    const dst = nodeLookup[edge.to];
    if (!src || !dst) return;

    let p0: Point2D;
    let p1: Point2D;
    let p2: Point2D;
    let p3: Point2D;

    if (direction === "horizontal") {
      p0 = { x: src.x + src.width, y: src.cy };
      p3 = { x: dst.x, y: dst.cy };
      const dx = Math.max(28, Math.abs(p3.x - p0.x) * 0.5);
      p1 = { x: p0.x + dx, y: p0.y };
      p2 = { x: p3.x - dx, y: p3.y };
    } else {
      p0 = { x: src.cx, y: src.y + src.height };
      p3 = { x: dst.cx, y: dst.y };
      const dy = Math.max(24, Math.abs(p3.y - p0.y) * 0.5);
      p1 = { x: p0.x, y: p0.y + dy };
      p2 = { x: p3.x, y: p3.y - dy };
    }

    const pathD = `M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`;
    const approxLength = approximateCubicLength(p0, p1, p2, p3);
    const labelPos = sampleCubicBezier(p0, p1, p2, p3, 0.5);

    compiledEdges.push({
      id: `${edge.from}->${edge.to}-${idx}`,
      from: edge.from,
      to: edge.to,
      label: edge.label,
      animatedPacket: edge.animatedPacket !== false,
      pathD,
      approxLength,
      p0,
      p1,
      p2,
      p3,
      labelPos: { x: Math.round(labelPos.x), y: Math.round(labelPos.y) },
    });
  });

  return {
    width,
    height,
    nodes: compiledNodes,
    edges: compiledEdges,
  };
}

/**
 * Tier 2 Parametric Bar / Line Chart Compiler.
 */
export function compileChartLayout({
  data,
  width,
  height,
}: {
  data: readonly ChartDatumInput[];
  width: number;
  height: number;
}): CompiledChartLayout {
  const padX = Math.max(36, Math.round(width * 0.08));
  const padTop = Math.max(28, Math.round(height * 0.1));
  const padBottom = Math.max(44, Math.round(height * 0.16));
  const plotArea = {
    x: padX,
    y: padTop,
    width: Math.max(80, width - padX * 2),
    height: Math.max(80, height - padTop - padBottom),
  };

  if (data.length === 0) {
    return {
      width,
      height,
      plotArea,
      maxValue: 1,
      bars: [],
      linePathD: "",
      linePoints: [],
    };
  }

  const maxValue = Math.max(
    1,
    ...data.map((d) => (Number.isFinite(d.value) && d.value > 0 ? d.value : 0))
  );
  const slotW = plotArea.width / data.length;
  const barW = Math.max(18, Math.min(72, Math.round(slotW * 0.56)));

  const bars: CompiledChartBar[] = [];
  const linePoints: Point2D[] = [];

  data.forEach((d, idx) => {
    const ratio = Math.max(0, Math.min(1, d.value / maxValue));
    const h = Math.max(4, Math.round(ratio * plotArea.height));
    const centerX = Math.round(plotArea.x + slotW * (idx + 0.5));
    const x = Math.round(centerX - barW / 2);
    const y = Math.round(plotArea.y + plotArea.height - h);

    bars.push({
      label: d.label,
      value: d.value,
      accent: d.accent,
      x,
      y,
      width: barW,
      height: h,
      centerX,
    });
    linePoints.push({ x: centerX, y });
  });

  let linePathD = "";
  if (linePoints.length > 0) {
    linePathD = linePoints
      .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
      .join(" ");
  }

  return {
    width,
    height,
    plotArea,
    maxValue,
    bars,
    linePathD,
    linePoints,
  };
}
