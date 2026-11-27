import React from "react";
import { useCameraContext } from "./VirtualCamera";

interface ParallaxLayerProps {
  /**
   * Depth relative to focal plane:
   * - depth < 0: background plane (recedes)
   * - depth = 0: focal plane (locked)
   * - depth > 0: foreground HUD/overlay plane
   */
  depth?: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
}

export const ParallaxLayer: React.FC<ParallaxLayerProps> = ({
  depth = 0,
  children,
  style,
}) => {
  const { panX, panY, tiltX, tiltY, zoom } = useCameraContext();

  // Differential 2.5D spatial parallax computed from CameraContext
  const tx = depth === 0 ? 0 : panX * depth * 0.75 - tiltY * depth * 7;
  const ty = depth === 0 ? 0 : panY * depth * 0.75 + tiltX * depth * 7;
  const layerScale =
    depth === 0 ? 1 : Math.max(0.92, Math.min(1.08, 1 + depth * (zoom - 1) * 0.45));

  return (
    <div
      style={{
        transform:
          depth === 0
            ? undefined
            : `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0px) scale(${layerScale.toFixed(4)})`,
        transformOrigin: "center center",
        willChange: depth === 0 ? undefined : "transform",
        ...style,
      }}
    >
      {children}
    </div>
  );
};
