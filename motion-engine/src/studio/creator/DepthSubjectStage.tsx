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
import { ParallaxLayer } from "../camera/ParallaxLayer";

interface DepthSubjectStageProps {
  /** Optional background A-roll talking-head video path (relative to public/ or URL) */
  aRollSrc?: string;
  /** Optional foreground alpha/matte video path sitting over Layer 1 */
  matteVideoSrc?: string;
  /** Optional static cutout PNG/SVG subject matte sitting over Layer 1 */
  subjectImageSrc?: string;
  /** Frame numbers where the A-roll executes a subtle emphasis punch-in */
  punchInBeats?: number[];
  /** Layer 1 content rendered genuinely BEHIND the speaker subject */
  behindSubject?: React.ReactNode;
  /** Layer 3 HUD content rendered in front of the speaker subject */
  inFrontOfSubject?: React.ReactNode;
  /** Renders a deterministic stylized studio presenter silhouette when no raw video is attached */
  showStylizedPresenterFallback?: boolean;
  accentColor?: string;
}

const resolveMediaSrc = (src: string): string =>
  src.startsWith("http://") || src.startsWith("https://")
    ? src
    : staticFile(src);

/**
 * 4-layer deterministic 9:16 depth compositor:
 * Layer 0: Background A-Roll (or stylized studio keylight backdrop) with beat punch-ins
 * Layer 1: Midground motion graphics BEHIND the speaker
 * Layer 2: Foreground subject matte (alpha video / cutout image / stylized silhouette)
 * Layer 3: Foreground HUD (captions, pills, KPI cards, device mockups)
 */
export const DepthSubjectStage: React.FC<DepthSubjectStageProps> = ({
  aRollSrc,
  matteVideoSrc,
  subjectImageSrc,
  punchInBeats = [],
  behindSubject,
  inFrontOfSubject,
  showStylizedPresenterFallback = true,
  accentColor = "#38BDF8",
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  // Compute cumulative punch-in scale pulse across emphasis beats
  let punchScale = 1.0;
  for (const beatFrame of punchInBeats) {
    if (frame >= beatFrame) {
      const s = spring({
        frame: frame - beatFrame,
        fps,
        config: { damping: 14, mass: 0.7, stiffness: 160 },
      });
      const impulse = interpolate(s, [0, 0.35, 1], [0, 0.045, 0.015], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      punchScale += impulse;
    }
  }

  const hasExternalSubject = Boolean(matteVideoSrc || subjectImageSrc);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
      }}
    >
      {/* LAYER 0: Background A-Roll or Studio Keylight Backdrop */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          transform: `scale(${punchScale.toFixed(4)}) translate3d(0px, 0px, 0px)`,
          transformOrigin: "50% 42%",
          zIndex: 0,
        }}
      >
        {aRollSrc ? (
          <OffthreadVideo
            src={resolveMediaSrc(aRollSrc)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        ) : (
          <div
            style={{
              width: "100%",
              height: "100%",
              background: `radial-gradient(circle at 50% 34%, rgba(56, 189, 248, 0.16) 0%, rgba(129, 140, 248, 0.1) 35%, rgba(7, 9, 14, 0.96) 76%)`,
            }}
          />
        )}
      </div>

      {/* LAYER 1: Midground Motion Graphics BEHIND the Speaker */}
      {behindSubject && (
        <ParallaxLayer
          depth={-0.18}
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 10,
            pointerEvents: "none",
          }}
        >
          {behindSubject}
        </ParallaxLayer>
      )}

      {/* LAYER 2: Foreground Subject Matte */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 20,
          pointerEvents: "none",
          transform: `scale(${punchScale.toFixed(4)}) translate3d(0px, 0px, 0px)`,
          transformOrigin: "50% 42%",
        }}
      >
        {matteVideoSrc ? (
          <OffthreadVideo
            src={resolveMediaSrc(matteVideoSrc)}
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        ) : subjectImageSrc ? (
          <Img
            src={resolveMediaSrc(subjectImageSrc)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        ) : showStylizedPresenterFallback && !aRollSrc ? (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "center",
            }}
          >
            {/* Deterministic Studio Presenter Silhouette Cutout with Rim Lighting */}
            <svg
              width="760"
              height="1120"
              viewBox="0 0 760 1120"
              fill="none"
              style={{ marginBottom: 40 }}
            >
              <defs>
                <linearGradient id="presenterFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#161E31" />
                  <stop offset="45%" stopColor="#0E1422" />
                  <stop offset="100%" stopColor="#07090E" />
                </linearGradient>
                <linearGradient id="rimStroke" x1="0" y1="0" x2="1" y2="0.4">
                  <stop offset="0%" stopColor={accentColor} stopOpacity="0.85" />
                  <stop offset="50%" stopColor="#818CF8" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#34D399" stopOpacity="0.7" />
                </linearGradient>
              </defs>
              {/* Torso & Shoulders */}
              <path
                d="M70 1120 C82 820 158 680 282 632 L322 575 L438 575 L478 632 C602 680 678 820 690 1120 Z"
                fill="url(#presenterFill)"
                stroke="url(#rimStroke)"
                strokeWidth="3.5"
              />
              {/* Head & Neck Silhouette */}
              <path
                d="M326 490 C326 420 278 360 278 265 C278 168 326 105 380 105 C434 105 482 168 482 265 C482 360 434 420 434 490 L446 588 L314 588 Z"
                fill="url(#presenterFill)"
                stroke="url(#rimStroke)"
                strokeWidth="3.5"
              />
              {/* Subtle Studio Mic Arm Detail */}
              <path
                d="M110 920 L292 678"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="7"
                strokeLinecap="round"
              />
              <rect
                x="284"
                y="632"
                width="36"
                height="62"
                rx="16"
                transform="rotate(24 284 632)"
                fill="#1E293B"
                stroke={accentColor}
                strokeWidth="2"
              />
            </svg>
          </div>
        ) : null}

        {hasExternalSubject && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, transparent 72%, rgba(7, 9, 14, 0.72) 100%)",
            }}
          />
        )}
      </div>

      {/* LAYER 3: Foreground HUD (Captions, Pills, KPI Cards, Device Mockups) */}
      {inFrontOfSubject && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 30,
            pointerEvents: "none",
          }}
        >
          {inFrontOfSubject}
        </div>
      )}
    </div>
  );
};
