// src/cutC/CutCMain.tsx
// Cut C: "高燃节拍卡点秀" (Beat-Sync Showcase) — 1920x1080 @ 30fps
// Strictly beat-locked to cat-walk.mp3 (offset 30.0s, 130.012 BPM, max residual +-7.1ms).
// Every single cut boundary and peak impact is computed via GRID_C.beatF(n)!

import React from 'react';
import { AbsoluteFill, Sequence } from 'remotion';
import { AudioMix, SfxCue } from '../shared/AudioMix';
import { StudioCaption } from '../shared/StudioCaption';
import { GRID_C, PALETTE } from '../shared/tokens';
import { SceneC1_BumperDecode } from './SceneC1_BumperDecode';
import { SceneC2_BeatStepList } from './SceneC2_BeatStepList';
import { SceneC3_BeatCutAccel } from './SceneC3_BeatCutAccel';
import { SceneC4_ComicSplit } from './SceneC4_ComicSplit';
import { SceneC5_IrisCrashAR } from './SceneC5_IrisCrashAR';
import { SceneC6_BeatOutro } from './SceneC6_BeatOutro';

const b = GRID_C.beatF;

export const CUT_C_SHOTS = {
  c1_bumper: { from: 0, to: b(10), duration: b(10) },
  c2_cycle: { from: b(10), to: b(22), duration: b(22) - b(10) },
  c3_accel: { from: b(22), to: b(32), duration: b(32) - b(22) },
  c4_split: { from: b(32), to: b(44), duration: b(44) - b(32) },
  c5_iris: { from: b(44), to: b(56), duration: b(56) - b(44) },
  c6_outro: { from: b(56), to: b(69), duration: b(69) - b(56) },
};

export const CUT_C_DURATION = CUT_C_SHOTS.c6_outro.to;

// Beat-locked cinema SFX table (restrained against dense 130 BPM kick; peak hits on key visual moments!)
const CUT_C_SFX: SfxCue[] = [
  // C1: 3-cut bumper ticks + silence + scramble lock ticks
  { from: CUT_C_SHOTS.c1_bumper.from + 0, src: 'audio/sfx/hit-blow.mp3', volume: 0.44, note: 'C1: bumper cut 1 hit' },
  { from: CUT_C_SHOTS.c1_bumper.from + 10, src: 'audio/sfx/hit-blow.mp3', volume: 0.46, note: 'C1: bumper cut 2 hit' },
  { from: CUT_C_SHOTS.c1_bumper.from + 20, src: 'audio/sfx/hit-fast-exciting.mp3', volume: 0.78, note: 'C1: bumper cut 3 AR close-up hit (escalating punch)' },
  { from: CUT_C_SHOTS.c1_bumper.from + 50, src: 'audio/sfx/typewriter-hit-hard.mp3', volume: 0.36, note: 'C1: scramble lock start' },
  { from: CUT_C_SHOTS.c1_bumper.from + 65, src: 'audio/sfx/typewriter-hit-soft.mp3', volume: 0.34, note: 'C1: scramble lock mid' },
  { from: CUT_C_SHOTS.c1_bumper.from + 80, src: 'audio/sfx/typewriter-hit-hard.mp3', volume: 0.36, note: 'C1: scramble lock mid 2' },
  { from: CUT_C_SHOTS.c1_bumper.from + 96, src: 'audio/sfx/click-camera.mp3', volume: 0.54, note: 'C1: SPECTROLAB fully decoded' },

  // C2: Beat-step 3-channel list (4 stepped locks every 28f, alternating crisp mechanical clicks)
  { from: CUT_C_SHOTS.c2_cycle.from + 26, src: 'audio/sfx/switch-click-quick.mp3', volume: 0.44, note: 'C2: beat step 1 (Rayleigh)' },
  { from: CUT_C_SHOTS.c2_cycle.from + 54, src: 'audio/sfx/switch-tap.mp3', volume: 0.44, note: 'C2: beat step 2 (Denoise)' },
  { from: CUT_C_SHOTS.c2_cycle.from + 82, src: 'audio/sfx/switch-click-quick.mp3', volume: 0.44, note: 'C2: beat step 3 (Validation)' },
  { from: CUT_C_SHOTS.c2_cycle.from + 110, src: 'audio/sfx/click-camera.mp3', volume: 0.52, note: 'C2: beat step 4 (AR Waveguide)' },

  // C3: Accelerando hard cuts (42/58/70/78/84/88 — alternating hits + final slam!)
  { from: CUT_C_SHOTS.c3_accel.from + 42, src: 'audio/sfx/sweep-short.mp3', volume: 0.42, note: 'C3: accel cut 1' },
  { from: CUT_C_SHOTS.c3_accel.from + 58, src: 'audio/sfx/clap-single.mp3', volume: 0.42, note: 'C3: accel cut 2' },
  { from: CUT_C_SHOTS.c3_accel.from + 70, src: 'audio/sfx/sweep-short.mp3', volume: 0.44, note: 'C3: accel cut 3' },
  { from: CUT_C_SHOTS.c3_accel.from + 78, src: 'audio/sfx/clap-single.mp3', volume: 0.46, note: 'C3: accel cut 4' },
  { from: CUT_C_SHOTS.c3_accel.from + 84, src: 'audio/sfx/sweep-short.mp3', volume: 0.48, note: 'C3: accel cut 5' },
  { from: CUT_C_SHOTS.c3_accel.from + 88, src: 'audio/sfx/stomp-apocalyptic.mp3', volume: 0.56, note: 'C3: dead-stop final curtain lock' },

  // C4: Comic 3-panel split (3 rapid pops + sweep expansion)
  { from: CUT_C_SHOTS.c4_split.from + 20, src: 'audio/sfx/pop.mp3', volume: 0.42, note: 'C4: panel 1 pop' },
  { from: CUT_C_SHOTS.c4_split.from + 23, src: 'audio/sfx/switch-tap.mp3', volume: 0.40, note: 'C4: panel 2 pop' },
  { from: CUT_C_SHOTS.c4_split.from + 26, src: 'audio/sfx/pop.mp3', volume: 0.36, note: 'C4: panel 3 pop' },
  { from: CUT_C_SHOTS.c4_split.from + 52, src: 'audio/sfx/whoosh-fast.mp3', volume: 0.48, note: 'C4: panel 3 oblique expansion' },

  // C5: Radar iris match-cut + 6f Crash Impact Zoom! (trimmed lead-in so swirl peak hits mid-iris!)
  { from: CUT_C_SHOTS.c5_iris.from + 28, src: 'audio/sfx/whoosh-swirl.mp3', startFrom: 32, volume: 0.72, durationInFrames: 45, note: 'C5: concentric iris blast open (trimmed lead-in)' },
  { from: CUT_C_SHOTS.c5_iris.from + 98, src: 'audio/sfx/zoom-air-fast.mp3', volume: 0.52, note: 'C5: 6f crash zoom rush' },
  { from: CUT_C_SHOTS.c5_iris.from + 106, src: 'audio/sfx/glass-hit-cine.mp3', volume: 0.58, durationInFrames: 60, note: 'C5: AR waveguide lens impact stop' },

  // C6: Peak kick outro — riser -> impact -> sparkle!
  { from: CUT_C_SHOTS.c6_outro.from + 4, src: 'audio/sfx/riser-cine.mp3', volume: 0.44, durationInFrames: 42, note: 'C6: beat outro riser' },
  { from: CUT_C_SHOTS.c6_outro.from + 42, src: 'audio/sfx/impact-deep-whoosh.mp3', volume: 0.64, note: 'C6: SpectroLab peak kick stamp' },
  { from: CUT_C_SHOTS.c6_outro.from + 58, src: 'audio/sfx/sparkle.mp3', startFrom: 20, volume: 0.54, durationInFrames: 75, note: 'C6: spectral sparkle tail' },
];

export const CutCMain: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: '#060608' }}>
      <Sequence from={CUT_C_SHOTS.c1_bumper.from} durationInFrames={CUT_C_SHOTS.c1_bumper.duration} name="C1_BumperDecode">
        <SceneC1_BumperDecode />
      </Sequence>

      <Sequence from={CUT_C_SHOTS.c2_cycle.from} durationInFrames={CUT_C_SHOTS.c2_cycle.duration} name="C2_BeatStepList">
        <SceneC2_BeatStepList />
      </Sequence>

      <Sequence from={CUT_C_SHOTS.c3_accel.from} durationInFrames={CUT_C_SHOTS.c3_accel.duration} name="C3_BeatCutAccel">
        <SceneC3_BeatCutAccel />
      </Sequence>

      <Sequence from={CUT_C_SHOTS.c4_split.from} durationInFrames={CUT_C_SHOTS.c4_split.duration} name="C4_ComicSplit">
        <SceneC4_ComicSplit />
      </Sequence>

      <Sequence from={CUT_C_SHOTS.c5_iris.from} durationInFrames={CUT_C_SHOTS.c5_iris.duration} name="C5_IrisCrashAR">
        <SceneC5_IrisCrashAR />
      </Sequence>

      <Sequence from={CUT_C_SHOTS.c6_outro.from} durationInFrames={CUT_C_SHOTS.c6_outro.duration} name="C6_BeatOutro">
        <SceneC6_BeatOutro duration={CUT_C_SHOTS.c6_outro.duration} />
      </Sequence>

      {/* High-legibility Q11 captions (>= 58px) on visual montage & demo segments */}
      <Sequence from={CUT_C_SHOTS.c3_accel.from + 12} durationInFrames={CUT_C_SHOTS.c3_accel.duration - 12}>
        <StudioCaption
          text="多机位 3D / 2D 光谱实验台"
          sub="多波长发射 · 夫琅禾费吸收暗线"
          duration={CUT_C_SHOTS.c3_accel.duration - 12}
          tone="dark"
          accent={PALETTE.spectrum.cyan}
        />
      </Sequence>
      <Sequence from={CUT_C_SHOTS.c4_split.from + 10} durationInFrames={CUT_C_SHOTS.c4_split.duration - 10}>
        <StudioCaption
          text="钠 D 双线 2D 瑞利分辨相图"
          sub="R = 10800 · 波谷下陷 100%"
          duration={CUT_C_SHOTS.c4_split.duration - 10}
          tone="dark"
          accent={PALETTE.spectrum.emerald}
        />
      </Sequence>
      <Sequence from={CUT_C_SHOTS.c5_iris.from + 10} durationInFrames={CUT_C_SHOTS.c5_iris.duration - 10}>
        <StudioCaption
          text="四维权衡 → AR 三层衍射光波导"
          sub="全内反射 · Eye-Box 视效 98 分"
          duration={CUT_C_SHOTS.c5_iris.duration - 10}
          tone="dark"
          accent={PALETTE.spectrum.red}
        />
      </Sequence>

      <AudioMix
        bgmEnabled={bgm}
        bgmSrc={GRID_C.bgmFile}
        bgmStartFrom={GRID_C.bgmStartFromFrames}
        bgmVolume={0.34}
        totalDuration={CUT_C_DURATION}
        sfx={CUT_C_SFX}
      />
    </AbsoluteFill>
  );
};
