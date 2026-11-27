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
 * Respects `enableAudio` from MotionConfigContext and triggers deterministic
 * PCM WAV assets from `public/sfx/`.
 */
export const StudioAudioTrack: React.FC<StudioAudioTrackProps> = ({
  cues,
  masterVolume = 0.85,
}) => {
  const { enableAudio } = useMotionConfig();

  if (!enableAudio || cues.length === 0) {
    return null;
  }

  return (
    <>
      {cues.map((cue) => {
        const srcPath = cue.sfxPath ?? `/sfx/${cue.type}.wav`;
        const duration = cue.durationInFrames ?? 18;
        const vol = Math.max(0, Math.min(1, (cue.volume ?? 0.6) * masterVolume));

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
