import React, { createContext, useContext } from "react";
import {
  Easing,
  interpolate,
  random,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { useMotionConfig } from "../context/MotionConfigContext";
import { useSceneContext } from "../context/SceneContext";

export type CameraPreset =
  | "push-in"
  | "whip-settle"
  | "orbital-tilt"
  | "impact-punch";

export interface CameraContextValue {
  progress: number;
  panX: number;
  panY: number;
  tiltX: number;
  tiltY: number;
  zoom: number;
  cameraVelocity: number;
}

const CameraContext = createContext<CameraContextValue>({
  progress: 0,
  panX: 0,
  panY: 0,
  tiltX: 0,
  tiltY: 0,
  zoom: 1,
  cameraVelocity: 0,
});

export const useCameraContext = (): CameraContextValue => {
  return useContext(CameraContext);
};

interface VirtualCameraProps {
  children: React.ReactNode;
  preset?: CameraPreset;
  tiltX?: number;
  tiltY?: number;
  panX?: number;
  panY?: number;
  scaleEnd?: number;
  customDuration?: number;
  impactFrame?: number;
  impactStrength?: number;
  enableDrift?: boolean;
}

interface RawCameraState {
  progress: number;
  panX: number;
  panY: number;
  tiltX: number;
  tiltY: number;
  zoom: number;
}

const computeCameraState = ({
  frame,
  fps,
  duration,
  preset,
  tiltX,
  tiltY,
  panX,
  panY,
  scaleEnd,
  cameraIntensity,
  seedPhase,
  impactFrame,
  impactStrength,
  enableDrift,
}: {
  frame: number;
  fps: number;
  duration: number;
  preset: CameraPreset;
  tiltX: number;
  tiltY: number;
  panX: number;
  panY: number;
  scaleEnd: number;
  cameraIntensity: number;
  seedPhase: number;
  impactFrame?: number;
  impactStrength: number;
  enableDrift: boolean;
}): RawCameraState => {
  const safeDuration = Math.max(1, duration);
  const progress = interpolate(frame, [0, safeDuration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Base push-in zoom curve
  let zoom = interpolate(
    progress,
    [0, 1],
    [1.0, 1.0 + (scaleEnd - 1.0) * cameraIntensity]
  );
  let currentPanX = interpolate(progress, [0, 1], [0, panX * cameraIntensity]);
  let currentPanY = interpolate(progress, [0, 1], [0, panY * cameraIntensity]);
  let currentTiltX = interpolate(
    progress,
    [0, 1],
    [0, tiltX * cameraIntensity]
  );
  let currentTiltY = interpolate(
    progress,
    [0, 1],
    [0, tiltY * cameraIntensity]
  );

  // Choreography presets
  if (preset === "whip-settle") {
    const settleProgress = interpolate(frame, [0, 24], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    });
    currentPanX += interpolate(settleProgress, [0, 1], [-28 * cameraIntensity, 0]);
    zoom += interpolate(settleProgress, [0, 1], [0.035 * cameraIntensity, 0]);
  } else if (preset === "orbital-tilt") {
    const orbit = Math.sin(frame * 0.038 + seedPhase) * 1.4 * cameraIntensity;
    const pitch = Math.cos(frame * 0.028 + seedPhase) * 0.9 * cameraIntensity;
    currentTiltY += orbit;
    currentTiltX += pitch;
  }

  // Damped spring recoil + micro-shake on major beat impactFrame
  if (impactFrame !== undefined && frame >= impactFrame) {
    const dt = frame - impactFrame;
    const recoilSpring = spring({
      frame: dt,
      fps,
      config: { damping: 11, mass: 0.55, stiffness: 210 },
    });
    const impulseEnvelope = Math.exp(-dt * 0.22);
    const punch = (1 - recoilSpring) * 0.028 * impactStrength * cameraIntensity;
    zoom += punch;

    if (dt < 14) {
      const shakeX =
        Math.sin(dt * 2.9 + seedPhase) *
        5.5 *
        impulseEnvelope *
        impactStrength *
        cameraIntensity;
      const shakeY =
        Math.cos(dt * 3.4 + seedPhase * 1.3) *
        4.0 *
        impulseEnvelope *
        impactStrength *
        cameraIntensity;
      currentPanX += shakeX;
      currentPanY += shakeY;
    }
  }

  // Procedural organic camera micro-drift (multi-harmonic deterministic curves)
  if (enableDrift && cameraIntensity > 0) {
    const driftX =
      (Math.sin(frame * 0.029 + seedPhase) * 3.2 +
        Math.sin(frame * 0.067 + seedPhase * 1.7) * 1.4) *
      cameraIntensity;
    const driftY =
      (Math.cos(frame * 0.024 + seedPhase * 0.8) * 2.6 +
        Math.cos(frame * 0.059 + seedPhase * 2.1) * 1.1) *
      cameraIntensity;
    const driftTiltY =
      Math.sin(frame * 0.021 + seedPhase * 1.2) * 0.35 * cameraIntensity;

    currentPanX += driftX;
    currentPanY += driftY;
    currentTiltY += driftTiltY;
  }

  return {
    progress,
    panX: currentPanX,
    panY: currentPanY,
    tiltX: currentTiltX,
    tiltY: currentTiltY,
    zoom,
  };
};

export const VirtualCamera: React.FC<VirtualCameraProps> = ({
  children,
  preset = "push-in",
  tiltX = 0,
  tiltY = 0,
  panX = 0,
  panY = 0,
  scaleEnd = 1.06,
  customDuration,
  impactFrame,
  impactStrength = 1,
  enableDrift = true,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { sceneDuration, sceneId } = useSceneContext();
  const { cameraIntensity } = useMotionConfig();

  // Uses SceneContext duration so camera travel spans the actual scene length
  const duration = customDuration ?? sceneDuration;
  const seedPhase = random(`cam-${sceneId}`) * Math.PI * 2;

  const current = computeCameraState({
    frame,
    fps,
    duration,
    preset,
    tiltX,
    tiltY,
    panX,
    panY,
    scaleEnd,
    cameraIntensity,
    seedPhase,
    impactFrame,
    impactStrength,
    enableDrift,
  });

  const previous = computeCameraState({
    frame: Math.max(0, frame - 1),
    fps,
    duration,
    preset,
    tiltX,
    tiltY,
    panX,
    panY,
    scaleEnd,
    cameraIntensity,
    seedPhase,
    impactFrame,
    impactStrength,
    enableDrift,
  });

  const cameraVelocity = Math.hypot(
    current.panX - previous.panX,
    current.panY - previous.panY,
    (current.zoom - previous.zoom) * 800,
    (current.tiltY - previous.tiltY) * 12
  );

  const contextValue: CameraContextValue = {
    ...current,
    cameraVelocity,
  };

  return (
    <CameraContext.Provider value={contextValue}>
      <div
        style={{
          width: "100%",
          height: "100%",
          perspective: 1200,
          overflow: "hidden",
          position: "relative",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            transformOrigin: "center center",
            transform: `scale(${current.zoom}) translate3d(${current.panX}px, ${current.panY}px, 0px) rotateX(${current.tiltX}deg) rotateY(${current.tiltY}deg)`,
            transformStyle: "preserve-3d",
            willChange: "transform",
          }}
        >
          {children}
        </div>
      </div>
    </CameraContext.Provider>
  );
};
