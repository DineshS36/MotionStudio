import React from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import {
  compileChartLayout,
  compileDagLayout,
  sampleCubicBezier,
} from "../assets/diagramCompiler";
import { renderTechIcon } from "../assets/iconBank";
import { sanitizeSvg } from "../assets/svgSanitizer";
import type { FxLayer } from "../schema/sceneManifest.schema";
import type { PixelRect } from "../spatial/safeZones";
import { V2_FONTS, V2ThemePalette, isBannedOrangeColor } from "../theme/theme.tokens";

export type FxSvgDiagramProps = Extract<
  FxLayer,
  { skill: "fx-svg-diagram" }
>["props"];

interface SkillRenderProps<P> {
  props: P;
  rect: PixelRect;
  theme: V2ThemePalette;
  localFrame: number;
  durationFrames: number;
  aspectRatio: "9:16" | "16:9";
}

export const FxSvgDiagram: React.FC<SkillRenderProps<FxSvgDiagramProps>> = ({
  props,
  rect,
  theme,
  localFrame,
  aspectRatio,
}) => {
  const { fps } = useVideoConfig();

  const enter = spring({
    frame: localFrame,
    fps,
    config: { damping: 16, mass: 0.7, stiffness: 170 },
  });
  const containerOpacity = interpolate(enter, [0, 0.35, 1], [0, 1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const headerH = props.title ? 46 : 16;
  const canvasW = Math.max(180, rect.width - 28);
  const canvasH = Math.max(160, rect.height - headerH - 22);

  const effectiveDirection =
    aspectRatio === "9:16" && rect.height > rect.width
      ? "vertical"
      : props.direction;

  const dag =
    props.kind === "dag"
      ? compileDagLayout({
          nodes: props.nodes,
          edges: props.edges,
          direction: effectiveDirection,
          width: canvasW,
          height: canvasH,
        })
      : null;

  const chart =
    props.kind === "bar-chart" || props.kind === "line-chart"
      ? compileChartLayout({
          data: props.chartData,
          width: canvasW,
          height: canvasH,
        })
      : null;

  const enforceNoOrange = theme.enforceNoOrange !== false;
  const sanitizedCustom =
    props.kind === "custom-svg" && props.customSvg
      ? sanitizeSvg(props.customSvg, { enforceNoOrange })
      : null;

  return (
    <div
      style={{
        width: rect.width,
        height: rect.height,
        borderRadius: 22,
        padding: "14px 14px 12px",
        backgroundColor: theme.surfaceGlass,
        border: `1.5px solid ${theme.border}`,
        boxShadow: `0 24px 58px rgba(0, 0, 0, 0.62), 0 0 28px ${theme.primary}18`,
        display: "flex",
        flexDirection: "column",
        gap: 8,
        opacity: containerOpacity,
      }}
    >
      {props.title && (
        <div
          style={{
            height: 28,
            padding: "0 8px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span
            style={{
              fontFamily: V2_FONTS.mono,
              fontSize: 13,
              fontWeight: 700,
              letterSpacing: "0.12em",
              textTransform: "uppercase",
              color: theme.primary,
            }}
          >
            {props.title}
          </span>
          <span
            style={{
              fontFamily: V2_FONTS.mono,
              fontSize: 11,
              color: theme.emerald,
            }}
          >
            {props.kind.toUpperCase()}
          </span>
        </div>
      )}

      {dag && (
        <div style={{ position: "relative", width: canvasW, height: canvasH }}>
          <svg
            width={canvasW}
            height={canvasH}
            viewBox={`0 0 ${canvasW} ${canvasH}`}
            style={{ position: "absolute", inset: 0, overflow: "visible" }}
          >
            {dag.edges.map((edge, idx) => {
              const drawStart = 6 + idx * 4;
              const drawProgress = interpolate(
                localFrame,
                [drawStart, drawStart + 18],
                [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
              );
              const dashOffset = edge.approxLength * (1 - drawProgress);
              const packetT = ((localFrame - drawStart) / 34) % 1;
              const packetVisible =
                edge.animatedPacket && drawProgress >= 0.85 && localFrame >= drawStart;
              const packetPt = packetVisible
                ? sampleCubicBezier(edge.p0, edge.p1, edge.p2, edge.p3, packetT)
                : null;

              return (
                <g key={edge.id}>
                  <path
                    d={edge.pathD}
                    fill="none"
                    stroke={`${theme.primary}30`}
                    strokeWidth={2.5}
                  />
                  <path
                    d={edge.pathD}
                    fill="none"
                    stroke={theme.primary}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeDasharray={edge.approxLength}
                    strokeDashoffset={dashOffset}
                  />
                  {packetPt && (
                    <circle
                      cx={packetPt.x}
                      cy={packetPt.y}
                      r={5}
                      fill={theme.emerald}
                    />
                  )}
                  {edge.label && drawProgress > 0.6 && (
                    <text
                      x={edge.labelPos.x}
                      y={edge.labelPos.y - 8}
                      textAnchor="middle"
                      fill={theme.textMuted}
                      fontSize={11}
                      fontFamily={V2_FONTS.mono}
                    >
                      {edge.label}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>

          {dag.nodes.map((node, idx) => {
            const nodeSpring = spring({
              frame: Math.max(0, localFrame - idx * 4),
              fps,
              config: { damping: 14, mass: 0.55, stiffness: 190 },
            });
            const scale = interpolate(nodeSpring, [0, 1], [0.85, 1]);
            const nodeOpacity = interpolate(nodeSpring, [0, 0.35, 1], [0, 1, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const accent =
              node.accent && (!enforceNoOrange || !isBannedOrangeColor(node.accent))
                ? node.accent
                : idx % 2 === 0
                  ? theme.primary
                  : theme.emerald;

            return (
              <div
                key={node.id}
                style={{
                  position: "absolute",
                  left: node.x,
                  top: node.y,
                  width: node.width,
                  height: node.height,
                  borderRadius: 14,
                  padding: "10px 12px",
                  backgroundColor: theme.surface,
                  border: `1.5px solid ${accent}88`,
                  boxShadow: `0 12px 28px rgba(0, 0, 0, 0.5), 0 0 18px ${accent}22`,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  gap: 4,
                  opacity: nodeOpacity,
                  transform: `scale(${scale.toFixed(4)})`,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  {node.icon &&
                    renderTechIcon({
                      name: node.icon,
                      size: 18,
                      color: accent,
                    })}
                  <span
                    style={{
                      fontFamily: V2_FONTS.headline,
                      fontSize: 15,
                      fontWeight: 700,
                      color: theme.text,
                    }}
                  >
                    {node.label}
                  </span>
                </div>
                {node.sublabel && (
                  <span
                    style={{
                      fontFamily: V2_FONTS.mono,
                      fontSize: 11,
                      color: theme.textMuted,
                    }}
                  >
                    {node.sublabel}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {chart && (
        <svg
          width={canvasW}
          height={canvasH}
          viewBox={`0 0 ${canvasW} ${canvasH}`}
        >
          <line
            x1={chart.plotArea.x}
            y1={chart.plotArea.y + chart.plotArea.height}
            x2={chart.plotArea.x + chart.plotArea.width}
            y2={chart.plotArea.y + chart.plotArea.height}
            stroke={theme.borderSubtle}
            strokeWidth={1.5}
          />
          {props.kind === "bar-chart" &&
            chart.bars.map((bar, idx) => {
              const barSpring = spring({
                frame: Math.max(0, localFrame - idx * 4),
                fps,
                config: { damping: 15, mass: 0.6, stiffness: 170 },
              });
              const curH = bar.height * barSpring;
              const curY = chart.plotArea.y + chart.plotArea.height - curH;
              const accent =
                bar.accent && (!enforceNoOrange || !isBannedOrangeColor(bar.accent))
                  ? bar.accent
                  : idx % 2 === 0
                    ? theme.primary
                    : theme.emerald;

              return (
                <g key={bar.label}>
                  <rect
                    x={bar.x}
                    y={curY}
                    width={bar.width}
                    height={curH}
                    rx={8}
                    fill={accent}
                  />
                  <text
                    x={bar.centerX}
                    y={curY - 8}
                    textAnchor="middle"
                    fill={theme.text}
                    fontSize={13}
                    fontWeight={700}
                    fontFamily={V2_FONTS.mono}
                  >
                    {bar.value}
                  </text>
                  <text
                    x={bar.centerX}
                    y={chart.plotArea.y + chart.plotArea.height + 22}
                    textAnchor="middle"
                    fill={theme.textMuted}
                    fontSize={12}
                    fontFamily={V2_FONTS.mono}
                  >
                    {bar.label}
                  </text>
                </g>
              );
            })}

          {props.kind === "line-chart" && chart.linePathD && (
            <g>
              <path
                d={chart.linePathD}
                fill="none"
                stroke={theme.primary}
                strokeWidth={3.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={canvasW * 2}
                strokeDashoffset={
                  canvasW *
                  2 *
                  (1 -
                    interpolate(localFrame, [0, 28], [0, 1], {
                      extrapolateLeft: "clamp",
                      extrapolateRight: "clamp",
                    }))
                }
              />
              {chart.linePoints.map((pt, idx) => (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={6}
                  fill={theme.emerald}
                  stroke={theme.bg}
                  strokeWidth={2}
                />
              ))}
            </g>
          )}
        </svg>
      )}

      {sanitizedCustom && (
        <div
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {sanitizedCustom.valid ? (
            <div
              style={{ width: "100%", height: "100%" }}
              dangerouslySetInnerHTML={{ __html: sanitizedCustom.sanitizedSvg }}
            />
          ) : (
            <div
              style={{
                fontFamily: V2_FONTS.mono,
                fontSize: 13,
                color: theme.danger,
                padding: 16,
              }}
            >
              SVG Blocked: {sanitizedCustom.errors[0]}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
