import React from "react";
import { useCurrentFrame } from "remotion";
import { STUDIO_FONTS } from "../tokens";

export interface SocialCommentItem {
  handle: string;
  text: string;
  likes?: string;
  accent?: string;
}

interface CommentWallBackdropProps {
  comments: SocialCommentItem[];
  scrollSpeed?: number;
  startFrame?: number;
  opacity?: number;
}

/**
 * Deterministic 2-column scrolling social comment wall designed for Layer 1
 * (behind the subject) of DepthSubjectStage.
 */
export const CommentWallBackdrop: React.FC<CommentWallBackdropProps> = ({
  comments,
  scrollSpeed = 2.6,
  startFrame = 0,
  opacity = 0.72,
}) => {
  const frame = useCurrentFrame();
  const activeFrames = Math.max(0, frame - startFrame);

  const leftCol = comments.filter((_, idx) => idx % 2 === 0);
  const rightCol = comments.filter((_, idx) => idx % 2 === 1);

  const offsetLeft = (activeFrames * scrollSpeed) % 900;
  const offsetRight = (activeFrames * (scrollSpeed * 1.18) + 120) % 900;

  const renderColumn = (items: SocialCommentItem[], offset: number) => (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        gap: 18,
        transform: `translate3d(0px, ${(-offset).toFixed(2)}px, 0px)`,
      }}
    >
      {[...items, ...items].map((c, i) => (
        <div
          key={`${c.handle}-${i}`}
          style={{
            backgroundColor: "rgba(13, 18, 30, 0.88)",
            border: `1px solid ${c.accent ?? "rgba(56, 189, 248, 0.25)"}`,
            borderRadius: 16,
            padding: "16px 20px",
            boxShadow: "0 10px 26px rgba(0, 0, 0, 0.45)",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              marginBottom: 6,
            }}
          >
            <span
              style={{
                fontFamily: STUDIO_FONTS.mono,
                fontSize: 15,
                fontWeight: 700,
                color: c.accent ?? "#38BDF8",
              }}
            >
              {c.handle}
            </span>
            {c.likes && (
              <span
                style={{
                  fontFamily: STUDIO_FONTS.mono,
                  fontSize: 13,
                  color: "#94A3B8",
                }}
              >
                ♥ {c.likes}
              </span>
            )}
          </div>
          <div
            style={{
              fontFamily: STUDIO_FONTS.body,
              fontSize: 19,
              color: "#E2E8F0",
              lineHeight: 1.35,
            }}
          >
            {c.text}
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div
      style={{
        position: "absolute",
        inset: "320px 44px 360px 44px",
        overflow: "hidden",
        opacity,
        display: "flex",
        gap: 20,
        pointerEvents: "none",
      }}
    >
      {renderColumn(leftCol, offsetLeft)}
      {renderColumn(rightCol.length > 0 ? rightCol : leftCol, offsetRight)}
    </div>
  );
};
