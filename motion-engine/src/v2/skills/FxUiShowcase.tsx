import React from "react";
import { Easing, interpolate, spring, useVideoConfig } from "remotion";
import type { FxLayer } from "../schema/sceneManifest.schema";
import type { PixelRect } from "../spatial/safeZones";
import { V2_FONTS, V2ThemePalette } from "../theme/theme.tokens";

export type FxUiShowcaseProps = Extract<
  FxLayer,
  { skill: "fx-ui-showcase" }
>["props"];

interface SkillRenderProps<P> {
  props: P;
  rect: PixelRect;
  theme: V2ThemePalette;
  localFrame: number;
  durationFrames: number;
  aspectRatio: "9:16" | "16:9";
}

export const FxUiShowcase: React.FC<SkillRenderProps<FxUiShowcaseProps>> = ({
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
    config: { damping: 16, mass: 0.75, stiffness: 165 },
  });

  const tiltY = interpolate(enter, [0, 1], [-8, -2.5]);
  const tiltX = interpolate(enter, [0, 1], [6, 2]);
  const translateY = interpolate(enter, [0, 1], [28, 0]);
  const opacity = interpolate(enter, [0, 0.3, 1], [0, 1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const cardBorder = 1.5;
  const headerHeight = 48;
  const listPadY = aspectRatio === "9:16" ? 18 : 22;
  const listPadX = aspectRatio === "9:16" ? 18 : 24;
  const rowGap = 12;
  const itemCount = Math.max(1, props.items.length);
  const baseRowHeight = aspectRatio === "9:16" ? 82 : 86;
  const totalGapH = Math.max(0, itemCount - 1) * rowGap;
  const maxListRowsH = Math.max(
    64 * itemCount,
    rect.height - cardBorder * 2 - headerHeight - listPadY * 2 - totalGapH
  );
  const rowHeight = Math.min(baseRowHeight, Math.floor(maxListRowsH / itemCount));
  const listHeight = listPadY * 2 + itemCount * rowHeight + totalGapH;
  const cardHeight = cardBorder * 2 + headerHeight + listHeight;

  const activeIdx = props.items.findIndex((item) => item.active);
  const targetRowIdx = activeIdx !== -1 ? activeIdx : 0;
  const targetRowCenterY =
    cardBorder +
    headerHeight +
    listPadY +
    targetRowIdx * (rowHeight + rowGap) +
    rowHeight * 0.5;

  // Bezier cursor trajectory from cursorStart -> active item row before clickFrameOffset
  const travelProgress = interpolate(
    localFrame,
    [4, props.clickFrameOffset],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    }
  );

  const startX = props.cursorStart.x * rect.width;
  const startY = Math.min(
    cardHeight - 14,
    Math.max(cardBorder + headerHeight + 12, props.cursorStart.y * cardHeight)
  );
  const endX = Math.max(
    listPadX + 48,
    Math.min(rect.width - listPadX - 48, props.cursorTarget.x * rect.width)
  );
  const endY =
    activeIdx !== -1
      ? targetRowCenterY
      : cardBorder +
        headerHeight +
        listPadY +
        props.cursorTarget.y * Math.max(1, listHeight - listPadY * 2);
  const ctrlX = (startX + endX) * 0.5 - rect.width * 0.08;
  const ctrlY = Math.max(
    headerHeight + 8,
    Math.min(startY, endY) - cardHeight * 0.14
  );

  const inv = 1 - travelProgress;
  const cursorX =
    inv * inv * startX + 2 * inv * travelProgress * ctrlX + travelProgress * travelProgress * endX;
  const cursorY =
    inv * inv * startY + 2 * inv * travelProgress * ctrlY + travelProgress * travelProgress * endY;

  const dtClick = localFrame - props.clickFrameOffset;
  const hasClicked = dtClick >= 0;
  const clickSpring = hasClicked
    ? spring({
        frame: dtClick,
        fps,
        config: { damping: 11, mass: 0.45, stiffness: 260 },
      })
    : 0;
  const cursorScale = hasClicked
    ? interpolate(clickSpring, [0, 0.4, 1], [0.78, 1.12, 1])
    : 1;

  const rippleProgress = hasClicked
    ? interpolate(dtClick, [0, 18], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;
  const rippleOpacity = hasClicked
    ? interpolate(rippleProgress, [0, 0.2, 1], [0, 0.85, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;

  const toastSpring =
    hasClicked && props.toastMessage
      ? spring({
          frame: Math.max(0, dtClick - 3),
          fps,
          config: { damping: 14, mass: 0.55, stiffness: 210 },
        })
      : 0;

  return (
    <div
      style={{
        width: rect.width,
        height: rect.height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        perspective: 1100,
        position: "relative",
        opacity,
      }}
    >
      <div
        style={{
          width: "100%",
          height: cardHeight,
          position: "relative",
          transform: `translate3d(0px, ${translateY.toFixed(2)}px, 0px) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`,
        }}
      >
        <div
          style={{
            width: "100%",
            height: "auto",
            boxSizing: "border-box",
            borderRadius: 22,
            backgroundColor: theme.isLight ? theme.surface : "#0A0F19",
            border: `${cardBorder}px solid ${theme.border}`,
            boxShadow: `0 28px 66px rgba(0, 0, 0, 0.68), 0 0 34px ${theme.primary}20`,
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* App Chrome Bar */}
          <div
            style={{
              height: headerHeight,
              boxSizing: "border-box",
              padding: "0 18px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottom: `1px solid ${theme.borderSubtle}`,
              backgroundColor: theme.isLight
                ? "rgba(9, 13, 22, 0.04)"
                : "rgba(15, 20, 31, 0.96)",
            }}
          >
            <span
              style={{
                fontFamily: V2_FONTS.headline,
                fontSize: 15,
                fontWeight: 700,
                color: theme.text,
              }}
            >
              {props.windowTitle}
            </span>
            <div
              style={{
                fontFamily: V2_FONTS.mono,
                fontSize: 11,
                color: theme.textMuted,
                padding: "4px 12px",
                borderRadius: 999,
                border: `1px solid ${theme.borderSubtle}`,
                backgroundColor: theme.bg,
              }}
            >
              {props.urlOrPath}
            </div>
          </div>

          {/* Interactive Rows */}
          <div
            style={{
              padding: `${listPadY}px ${listPadX}px`,
              display: "flex",
              flexDirection: "column",
              gap: rowGap,
            }}
          >
            {props.items.map((item, idx) => {
              const rowSpring = spring({
                frame: Math.max(0, localFrame - idx * 3),
                fps,
                config: { damping: 16, mass: 0.6, stiffness: 185 },
              });
              const isTargetActive = item.active || (hasClicked && idx === 0);
              const rowPop =
                hasClicked && isTargetActive
                  ? interpolate(clickSpring, [0, 0.5, 1], [1, 1.025, 1])
                  : 1;

              return (
                <div
                  key={`${item.title}-${idx}`}
                  style={{
                    height: rowHeight,
                    boxSizing: "border-box",
                    padding: "12px 18px",
                    borderRadius: 14,
                    border: `1.5px solid ${isTargetActive ? theme.primary : theme.borderSubtle}`,
                    backgroundColor: isTargetActive
                      ? `${theme.primary}18`
                      : theme.surfaceGlass,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    opacity: rowSpring,
                    transform: `scale(${rowPop.toFixed(4)})`,
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                    <span
                      style={{
                        fontFamily: V2_FONTS.headline,
                        fontSize: aspectRatio === "9:16" ? 19 : 21,
                        fontWeight: 700,
                        lineHeight: 1.25,
                        color: theme.text,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {item.title}
                    </span>
                    <span
                      style={{
                        fontFamily: V2_FONTS.mono,
                        fontSize: 12,
                        lineHeight: 1.35,
                        color: theme.textMuted,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {item.meta}
                    </span>
                  </div>

                  {item.status && (
                    <span
                      style={{
                        flexShrink: 0,
                        fontFamily: V2_FONTS.mono,
                        fontSize: 12,
                        fontWeight: 700,
                        color: isTargetActive ? theme.emerald : theme.primary,
                        padding: "5px 12px",
                        borderRadius: 999,
                        border: `1px solid ${isTargetActive ? theme.emerald : theme.primary}55`,
                        backgroundColor: `${isTargetActive ? theme.emerald : theme.primary}18`,
                      }}
                    >
                      {hasClicked && isTargetActive ? "VERIFIED" : item.status}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Toast Notification */}
        {props.toastMessage && toastSpring > 0.05 && (
          <div
            style={{
              position: "absolute",
              right: 20,
              bottom: -22,
              padding: "10px 16px",
              borderRadius: 12,
              backgroundColor: theme.isLight ? "#090D16" : "#07090E",
              border: `1.5px solid ${theme.emerald}`,
              boxShadow: `0 12px 30px rgba(0, 0, 0, 0.7), 0 0 22px ${theme.emerald}33`,
              fontFamily: V2_FONTS.mono,
              fontSize: 13,
              fontWeight: 700,
              color: theme.emerald,
              opacity: toastSpring,
              transform: `translate3d(0px, ${interpolate(toastSpring, [0, 1], [14, 0]).toFixed(1)}px, 0px)`,
            }}
          >
            {props.toastMessage}
          </div>
        )}

        {/* Click Ripple */}
        {hasClicked && rippleOpacity > 0.01 && (
          <div
            style={{
              position: "absolute",
              left: endX,
              top: endY,
              width: interpolate(rippleProgress, [0, 1], [12, 74]),
              height: interpolate(rippleProgress, [0, 1], [12, 74]),
              borderRadius: "50%",
              border: `2.5px solid ${theme.emerald}`,
              transform: "translate(-50%, -50%)",
              opacity: rippleOpacity,
              pointerEvents: "none",
            }}
          />
        )}

        {/* Animated Pointer Cursor */}
        <svg
          width={28}
          height={28}
          viewBox="0 0 24 24"
          style={{
            position: "absolute",
            left: cursorX,
            top: cursorY,
            transform: `translate(-4px, -4px) scale(${cursorScale.toFixed(3)})`,
            pointerEvents: "none",
            filter: `drop-shadow(0 4px 10px rgba(0,0,0,0.65))`,
          }}
        >
          <path
            d="M4 2.5 19.5 11.2 12.2 13.4 9.5 20.5 4 2.5Z"
            fill={theme.text}
            stroke={theme.primary}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
        </svg>
      </div>
    </div>
  );
};
