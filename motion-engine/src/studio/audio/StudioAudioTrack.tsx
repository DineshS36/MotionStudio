import React from "react";
import { Html5Audio, Sequence, staticFile } from "remotion";
import { useMotionConfig } from "../context/MotionConfigContext";
import { StudioAudioCue } from "../types";

interface StudioAudioTrackProps {
  cues: StudioAudioCue[];
  masterVolume?: number;
}

/**
 * Frame-locked audio cue engine powered by Remotion <Sequence> + <Html5Audio>.
 * Respects `enableAudio` and `masterVolume` from MotionConfigContext.
 */
export const StudioAudioTrack: React.FC<StudioAudioTrackProps> = ({
  cues,
  masterVolume,
}) => {
  const { enableAudio, masterVolume: ctxVolume } = useMotionConfig();
  const effectiveMaster = masterVolume ?? ctxVolume;

  if (!enableAudio || effectiveMaster <= 0 || cues.length === 0) {
    return null;
  }

  return (
    <>
      {cues.map((cue) => {
        const srcPath = cue.sfxPath ?? `/sfx/${cue.type}.wav`;
        const duration = cue.durationInFrames ?? 18;
        const vol = Math.max(
          0,
          Math.min(1.5, (cue.volume ?? 0.6) * effectiveMaster)
        );

        return (
          <Sequence
            key={cue.id}
            from={Math.max(0, Math.round(cue.frame))}
            durationInFrames={duration}
            layout="none"
          >
            <Html5Audio
              src={staticFile(srcPath)}
              volume={vol}
              playbackRate={cue.playbackRate ?? 1}
            />
          </Sequence>
        );
      })}
    </>
  );
};
