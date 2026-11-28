import React from "react";
import {
  Img,
  OffthreadVideo,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { STUDIO_FONTS } from "../tokens";

interface PhoneMockupProps {
  label: string;
  accentColor?: string;
  delay?: number;
  tiltDeg?: number;
  width?: number;
  height?: number;
  previewImageSrc?: string;
  previewVideoSrc?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
}

const resolveMediaSrc = (src: string): string =>
  src.startsWith("http://") || src.startsWith("https://")
    ? src
    : staticFile(src);

/**
 * Crisp vector iPhone device mockup with animated top label pill, dynamic island,
 * and 2.5D spring tilt-in.
 */
export const PhoneMockup: React.FC<PhoneMockupProps> = ({
  label,
  accentColor = "#38BDF8",
  delay = 0,
  tiltDeg = -5,
  width = 300,
  height = 560,
  previewImageSrc,
  previewVideoSrc,
  children,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const s = spring({
    frame: frame - delay,
    fps,
    config: { damping: 13, mass: 0.75, stiffness: 150 },
  });

  const translateY = interpolate(s, [0, 1], [70, 0]);
  const rotateY = interpolate(s, [0, 1], [tiltDeg * 2.5, tiltDeg]);
  const scale = interpolate(s, [0, 1], [0.86, 1]);
  const opacity = interpolate(s, [0, 0.25, 1], [0, 1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 14,
        perspective: 1000,
        transform: `translate3d(0px, ${translateY.toFixed(2)}px, 0px) scale(${scale.toFixed(4)})`,
        opacity,
        ...style,
      }}
    >
      {/* Animated Label Pill */}
      <div
        style={{
          padding: "7px 18px",
          borderRadius: 999,
          backgroundColor: "rgba(11, 15, 25, 0.94)",
          border: `1.5px solid ${accentColor}`,
          color: accentColor,
          fontFamily: STUDIO_FONTS.mono,
          fontSize: 15,
          fontWeight: 800,
          letterSpacing: "0.1em",
          boxShadow: `0 0 18px ${accentColor}44`,
        }}
      >
        {label}
      </div>

      {/* Vector iPhone Frame */}
      <div
        style={{
          width,
          height,
          borderRadius: 44,
          backgroundColor: "#0B0F19",
          border: "4px solid rgba(148, 163, 184, 0.38)",
          boxShadow: `0 24px 60px rgba(0, 0, 0, 0.85), 0 0 32px ${accentColor}2A`,
          padding: 12,
          boxSizing: "border-box",
          position: "relative",
          transform: `rotateY(${rotateY.toFixed(2)}deg)`,
          transformStyle: "preserve-3d",
        }}
      >
        {/* Inner Screen */}
        <div
          style={{
            width: "100%",
            height: "100%",
            borderRadius: 34,
            overflow: "hidden",
            position: "relative",
            backgroundColor: "#07090E",
            border: "1px solid rgba(255, 255, 255, 0.08)",
          }}
        >
          {/* Dynamic Island Notch */}
          <div
            style={{
              position: "absolute",
              top: 12,
              left: "50%",
              transform: "translateX(-50%)",
              width: 92,
              height: 24,
              borderRadius: 999,
              backgroundColor: "#020408",
              border: "1px solid rgba(255,255,255,0.08)",
              zIndex: 10,
            }}
          />

          {previewVideoSrc ? (
            <OffthreadVideo
              src={resolveMediaSrc(previewVideoSrc)}
              muted
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : previewImageSrc ? (
            <Img
              src={resolveMediaSrc(previewImageSrc)}
              style={{ width: "100%", height: "100%", objectFit: "cover" }}
            />
          ) : (
            children ?? (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  padding: "56px 20px 28px 20px",
                  boxSizing: "border-box",
                  background: `radial-gradient(circle at 50% 28%, ${accentColor}26 0%, #07090E 70%)`,
                }}
              >
                <div
                  style={{
                    fontFamily: STUDIO_FONTS.mono,
                    fontSize: 13,
                    color: accentColor,
                    letterSpacing: "0.1em",
                  }}
                >
                  TIMELINE // 9:16
                </div>
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 10,
                  }}
                >
                  {[0.88, 0.65, 0.78].map((w, i) => (
                    <div
                      key={i}
                      style={{
                        height: 18,
                        width: `${w * 100}%`,
                        borderRadius: 6,
                        backgroundColor:
                          i === 0 ? `${accentColor}66` : "rgba(255,255,255,0.1)",
                      }}
                    />
                  ))}
                </div>
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: 12,
                    backgroundColor: "rgba(56, 189, 248, 0.14)",
                    border: `1px solid ${accentColor}66`,
                    fontFamily: STUDIO_FONTS.headline,
                    fontSize: 16,
                    fontWeight: 700,
                    color: "#FFFFFF",
                    textAlign: "center",
                  }}
                >
                  60FPS EXPORT READY
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
