import React, { useId } from "react";
import { Easing, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { SceneBlock } from "../schema/sceneManifest.schema";

interface CameraRigProps {
  sceneId: string;
  camera: SceneBlock["camera"];
  durationFrames: number;
  audioEnergy?: number;
  isEmphasis?: boolean;
  children: React.ReactNode;
}

export const CameraRig: React.FC<CameraRigProps> = ({
  sceneId,
  camera,
  durationFrames,
  audioEnergy = 0,
  isEmphasis = false,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const blurFilterId = `v2cam-${useId().replace(/:/g, "")}`;

  const safeDur = Math.max(1, durationFrames);
  const progress = interpolate(frame, [0, safeDur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const k = camera.intensity ?? 1;
  const phase = random(`v2-cam-${sceneId}`) * Math.PI * 2;

  let zoom = 1;
  let panX = 0;
  let panY = 0;
  let rotateX = 0;
  let rotateY = 0;
  let whipBlurX = 0;

  switch (camera.motion) {
    case "static":
      break;
    case "slow-push":
      zoom = interpolate(progress, [0, 1], [1.0, 1.0 + 0.055 * k]);
      panY = Math.sin(frame * 0.03 + phase) * 2.5 * k;
      break;
    case "punch-zoom": {
      const punch = spring({
        frame,
        fps,
        config: { damping: 12, mass: 0.55, stiffness: 220 },
      });
      zoom =
        interpolate(punch, [0, 1], [1.0 + 0.08 * k, 1.0]) +
        interpolate(progress, [0, 1], [0, 0.03 * k]);
      break;
    }
    case "tilt-25d":
      zoom = 1.02;
      rotateY = Math.sin(frame * 0.035 + phase) * 2.2 * k;
      rotateX = Math.cos(frame * 0.028 + phase) * 1.4 * k;
      break;
    case "whip-pan": {
      const settle = interpolate(frame, [0, 14], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.bezier(0.16, 1, 0.3, 1),
      });
      panX = interpolate(settle, [0, 1], [-52 * k, 0]);
      zoom = interpolate(settle, [0, 1], [1.04 * k, 1.0]);
      whipBlurX = settle < 0.75 ? interpolate(settle, [0, 0.75], [8 * k, 0]) : 0;
      break;
    }
  }

  if (camera.reactToAudioEnergy && audioEnergy > 0) {
    zoom += audioEnergy * 0.014 * k;
  }
  if (camera.reactToAudioEnergy && isEmphasis) {
    zoom += 0.012 * k;
  }

  const applyBlur = whipBlurX > 0.35;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        perspective: 1200,
        overflow: "hidden",
        position: "relative",
      }}
    >
      {applyBlur && (
        <svg width="0" height="0" style={{ position: "absolute", pointerEvents: "none" }}>
          <defs>
            <filter id={blurFilterId}>
              <feGaussianBlur stdDeviation={`${whipBlurX.toFixed(2)} 0`} />
            </filter>
          </defs>
        </svg>
      )}
      <div
        style={{
          width: "100%",
          height: "100%",
          transformOrigin: "center center",
          transform: `scale(${zoom.toFixed(4)}) translate3d(${panX.toFixed(2)}px, ${panY.toFixed(2)}px, 0px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`,
          filter: applyBlur ? `url(#${blurFilterId})` : undefined,
        }}
      >
        {children}
      </div>
    </div>
  );
};
