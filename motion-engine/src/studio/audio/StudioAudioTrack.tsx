import React from "react";
import { Audio, Loop, Sequence, interpolate, staticFile } from "remotion";
import { useMotionConfig } from "../context/MotionConfigContext";
import { StudioAudioCue, StudioMusicBedConfig } from "../types";

interface StudioAudioTrackProps {
  cues: StudioAudioCue[];
  musicBed?: StudioMusicBedConfig;
  masterVolume?: number;
}

const DEFAULT_MUSIC_BED: StudioMusicBedConfig = {
  src: "/sfx/ambient-pulse-bed.wav",
  volume: 0.34,
  loop: true,
  loopDurationInFrames: 480,
  duckDuringSpeech: true,
};

/**
 * Frame-locked audio engine using Remotion <Audio> + <Loop> + <Sequence>.
 * Combines a continuous looping ambient music bed (with automatic cue/speech ducking)
 * and frame-accurate SFX triggers calibrated for broadcast loudness.
 */
export const StudioAudioTrack: React.FC<StudioAudioTrackProps> = ({
  cues,
  musicBed = DEFAULT_MUSIC_BED,
  masterVolume,
}) => {
  const { enableAudio, masterVolume: ctxVolume } = useMotionConfig();
  const effectiveMaster = masterVolume ?? ctxVolume;

  if (!enableAudio || effectiveMaster <= 0) {
    return null;
  }

  const bedEnabled = Boolean(musicBed && musicBed.volume > 0);
  const bedBaseVolume = Math.max(
    0,
    Math.min(1.5, (musicBed?.volume ?? 0.34) * effectiveMaster)
  );
  const bedLoopFrames = musicBed?.loopDurationInFrames ?? 480;

  // Build deterministic ducking windows from explicit speech ranges or impact/transition cues
  const duckWindows = [
    ...(musicBed?.duckRanges ?? []),
    ...(musicBed?.duckDuringSpeech
      ? cues
          .filter((c) => c.type !== "counter-tick")
          .map((c) => ({
            startFrame: Math.max(0, c.frame - 2),
            endFrame: c.frame + (c.durationInFrames ?? 18) + 4,
          }))
      : []),
  ];

  const getBedVolumeAtFrame = (frame: number): number => {
    if (!musicBed?.duckDuringSpeech || duckWindows.length === 0) {
      return bedBaseVolume;
    }

    let minMult = 1.0;
    for (const w of duckWindows) {
      if (frame >= w.startFrame && frame <= w.endFrame) {
        const duckIn = interpolate(
          frame,
          [w.startFrame, w.startFrame + 4],
          [1.0, 0.68],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
        );
        const duckOut = interpolate(
          frame,
          [w.endFrame - 6, w.endFrame],
          [0.68, 1.0],
          { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
        );
        const m = Math.max(duckIn, duckOut);
        if (m < minMult) minMult = m;
      }
    }
    return bedBaseVolume * minMult;
  };

  return (
    <>
      {/* Continuous Ambient Pulse Bed */}
      {bedEnabled &&
        (musicBed.loop !== false ? (
          <Loop durationInFrames={bedLoopFrames}>
            <Audio
              src={staticFile(musicBed.src)}
              volume={getBedVolumeAtFrame}
            />
          </Loop>
        ) : (
          <Audio
            src={staticFile(musicBed.src)}
            volume={getBedVolumeAtFrame}
          />
        ))}

      {/* Frame-Locked SFX Cues */}
      {cues.map((cue) => {
        const srcPath = cue.sfxPath ?? `/sfx/${cue.type}.wav`;
        const duration = Math.max(24, cue.durationInFrames ?? 24);
        const vol = Math.max(
          0,
          Math.min(1.5, (cue.volume ?? 0.85) * effectiveMaster)
        );

        return (
          <Sequence
            key={cue.id}
            from={Math.max(0, Math.round(cue.frame))}
            durationInFrames={duration}
            layout="none"
          >
            <Audio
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
