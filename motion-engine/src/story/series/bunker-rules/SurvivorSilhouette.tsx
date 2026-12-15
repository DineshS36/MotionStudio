import React from "react";
import type { StoryLightingMood, StoryPalette } from "../../schema/shotSheet.schema";

export interface SurvivorSilhouetteProps {
  frame: number;
  fps: number;
  pose: string;
  gaze: "left" | "right" | "center" | "down" | "up";
  flipX?: boolean;
  scale?: number;
  opacity?: number;
  palette: StoryPalette;
  mood: StoryLightingMood;
}

function getRimColor(mood: StoryLightingMood, palette: StoryPalette): string {
  switch (mood) {
    case "amber-alert":
      return palette.alert;
    case "red-emergency":
      return palette.danger;
    case "cold-fluorescent":
      return "#CBD5E1";
    case "blackout":
      return "#475569";
    default:
      return palette.primary;
  }
}

export const SurvivorSilhouette: React.FC<SurvivorSilhouetteProps> = ({
  frame,
  fps,
  pose,
  gaze,
  flipX = false,
  scale = 1,
  opacity = 1,
  palette,
  mood,
}) => {
  const timeSec = fps > 0 ? frame / fps : 0;
  const isFrozen = pose === "freeze";
  const breath = isFrozen ? 0 : Math.sin(timeSec * 2.1) * 0.012;
  const headTilt =
    pose === "alert"
      ? -4
      : pose === "turn"
        ? 6
        : pose === "freeze"
          ? -1
          : Math.sin(timeSec * 1.1) * 1.2;
  const shoulderLift = pose === "alert" || pose === "freeze" ? -5 : 0;
  const rightArmRot =
    pose === "reach"
      ? -52
      : pose === "alert"
        ? -14
        : 4;
  const gazeDx = gaze === "left" ? -5 : gaze === "right" ? 5 : 0;
  const gazeDy = gaze === "up" ? -3 : gaze === "down" ? 3 : 0;
  // Deterministic blink every ~4.2 seconds for 4 frames
  const blinkCycle = Math.floor(frame) % Math.max(1, Math.round(fps * 4.2));
  const eyesOpen = blinkCycle > 3;
  const rim = getRimColor(mood, palette);

  const svgW = 260 * scale;
  const svgH = 540 * scale;

  return (
    <div
      style={{
        width: svgW,
        height: svgH,
        opacity,
        transform: `translate(-50%, -100%) scaleX(${flipX ? -1 : 1})`,
        transformOrigin: "center bottom",
        pointerEvents: "none",
      }}
    >
      <svg
        width={svgW}
        height={svgH}
        viewBox="0 0 260 540"
        style={{ overflow: "visible" }}
      >
        {/* Ground contact shadow */}
        <ellipse cx="130" cy="526" rx="84" ry="14" fill="rgba(0,0,0,0.62)" />

        <g
          transform={`translate(130, 520) scale(1, ${(1 + breath).toFixed(4)}) translate(-130, -520)`}
        >
          {/* Legs */}
          <path
            d="M96 322 L84 514 L112 514 L126 356 L134 356 L148 514 L176 514 L164 322 Z"
            fill="#090D10"
            stroke={rim}
            strokeOpacity="0.28"
            strokeWidth="2.5"
          />

          {/* Torso / hooded utility jacket */}
          <g transform={`translate(0, ${shoulderLift})`}>
            <path
              d="M66 176 Q74 146 106 142 L154 142 Q186 146 194 176 L184 334 L76 334 Z"
              fill="#0B1014"
              stroke={rim}
              strokeOpacity="0.52"
              strokeWidth="3"
            />
            {/* Rim shoulder highlight */}
            <path
              d="M72 174 Q82 148 112 144 L148 144 Q178 148 188 174"
              fill="none"
              stroke={rim}
              strokeOpacity="0.72"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            {/* Backpack / harness strap */}
            <path
              d="M104 144 L96 292 M156 144 L164 292"
              stroke="#1E293B"
              strokeWidth="6"
              strokeLinecap="round"
            />

            {/* Left arm */}
            <path
              d="M74 166 L52 292 L76 296 L94 202 Z"
              fill="#0A0F13"
              stroke={rim}
              strokeOpacity="0.32"
              strokeWidth="2.5"
            />

            {/* Right arm (articulated for reach/alert poses) */}
            <g transform={`rotate(${rightArmRot} 184 174)`}>
              <path
                d="M186 166 L210 292 L186 296 L166 202 Z"
                fill="#0A0F13"
                stroke={rim}
                strokeOpacity="0.46"
                strokeWidth="2.5"
              />
            </g>

            {/* Hood & Head */}
            <g transform={`rotate(${headTilt.toFixed(2)} 130 132)`}>
              <path
                d="M90 124 Q88 64 130 58 Q172 64 170 124 Q168 150 130 152 Q92 150 90 124 Z"
                fill="#090D10"
                stroke={rim}
                strokeOpacity="0.68"
                strokeWidth="3"
              />
              {/* Face shadow recess */}
              <ellipse cx="130" cy="108" rx="25" ry="28" fill="#050709" />
              {/* Subtle eye glints */}
              {eyesOpen && (
                <g opacity="0.88">
                  <ellipse
                    cx={120 + gazeDx}
                    cy={105 + gazeDy}
                    rx="3.2"
                    ry="2.2"
                    fill={rim}
                  />
                  <ellipse
                    cx={140 + gazeDx}
                    cy={105 + gazeDy}
                    rx="3.2"
                    ry="2.2"
                    fill={rim}
                  />
                </g>
              )}
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
};
