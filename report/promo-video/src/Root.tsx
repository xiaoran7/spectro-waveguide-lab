// src/Root.tsx
import React from 'react';
import { Composition } from 'remotion';
import { CutAMain, CUT_A_DURATION } from './cutA/CutAMain';
import { CutBMain, CUT_B_DURATION } from './cutB/CutBMain';
import { CutCMain, CUT_C_DURATION } from './cutC/CutCMain';
import { CutDMain, CUT_D_DURATION } from './cutD/CutDMain';
import { FPS, HEIGHT, WIDTH } from './shared/tokens';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="CutA-DarkroomKeynote"
        component={CutAMain}
        durationInFrames={CUT_A_DURATION}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ bgm: true }}
      />
      <Composition
        id="CutB-StudioPrecision"
        component={CutBMain}
        durationInFrames={CUT_B_DURATION}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ bgm: true }}
      />
      <Composition
        id="CutC-BeatSyncShowcase"
        component={CutCMain}
        durationInFrames={CUT_C_DURATION}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ bgm: true }}
      />
      <Composition
        id="CutD-LiveDemo"
        component={CutDMain}
        durationInFrames={CUT_D_DURATION}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ bgm: true }}
      />
    </>
  );
};
