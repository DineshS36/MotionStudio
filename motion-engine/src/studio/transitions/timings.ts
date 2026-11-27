import { TransitionTiming } from "@remotion/transitions";
import { Easing, spring } from "remotion";

export const expoOutTiming = ({
  durationInFrames,
}: {
  durationInFrames: number;
}): TransitionTiming => {
  const ease = Easing.bezier(0.16, 1, 0.3, 1);

  return {
    getDurationInFrames: () => durationInFrames,
    getProgress: ({ frame }) => {
      if (durationInFrames <= 0) return 1;
      const t = Math.max(0, Math.min(1, frame / durationInFrames));
      return ease(t);
    },
  };
};

export const snappySpringTiming = ({
  durationInFrames,
}: {
  durationInFrames: number;
}): TransitionTiming => {
  return {
    getDurationInFrames: () => durationInFrames,
    getProgress: ({ frame, fps }) => {
      if (durationInFrames <= 0) return 1;
      if (frame <= 0) return 0;
      if (frame >= durationInFrames) return 1;
      return Math.min(
        1,
        Math.max(
          0,
          spring({
            frame,
            fps,
            durationInFrames,
            config: {
              damping: 16,
              mass: 0.72,
              stiffness: 165,
            },
          })
        )
      );
    },
  };
};
