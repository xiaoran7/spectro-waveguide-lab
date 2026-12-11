// src/shared/AudioMix.tsx
// Centralized declarative BGM + SFX timeline renderer.
// Supports `bgm` boolean inputProp (A8 dual delivery: BGM+SFX vs SFX-only from identical timeline).

import React from 'react';
import { Audio, Sequence, interpolate, staticFile } from 'remotion';
import { CLAMP } from './tokens';

export type SfxCue = {
  from: number;
  src: string; // relative to public/, e.g. 'audio/sfx/whoosh-big.mp3'
  volume: number;
  startFrom?: number; // optional trim start frame (e.g. skip silent lead-in ramp)
  durationInFrames?: number; // mandatory for long samples (>5s) or trimmed actions
  note: string; // descriptive comment of matched visual action
};

export const AudioMix: React.FC<{
  bgmEnabled: boolean;
  bgmSrc: string;
  bgmStartFrom: number;
  bgmVolume?: number;
  totalDuration: number;
  sfx: SfxCue[];
}> = ({
  bgmEnabled,
  bgmSrc,
  bgmStartFrom,
  bgmVolume = 0.34,
  totalDuration,
  sfx,
}) => {
  return (
    <>
      {bgmEnabled ? (
        <Audio
          src={staticFile(bgmSrc)}
          startFrom={bgmStartFrom}
          volume={(f) =>
            interpolate(
              f,
              [0, 24, totalDuration - 45, totalDuration],
              [0, bgmVolume, bgmVolume, 0],
              CLAMP,
            )
          }
        />
      ) : null}

      {sfx.map((cue, idx) => {
        const safeFrom = Math.max(0, Math.min(totalDuration - 2, Math.round(cue.from)));
        const maxDur = totalDuration - safeFrom;
        const dur = Math.min(maxDur, cue.durationInFrames ?? 90);
        if (dur <= 1) return null;
        return (
          <Sequence
            key={`${idx}-${safeFrom}-${cue.src}`}
            from={safeFrom}
            durationInFrames={dur}
            name={`sfx:${cue.note}`}
          >
            <Audio src={staticFile(cue.src)} startFrom={cue.startFrom ?? 0} volume={cue.volume} />
          </Sequence>
        );
      })}
    </>
  );
};
