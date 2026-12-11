// src/cutB/CutBMain.tsx
// Cut B: "瓷白精密实验台" (Studio Precision Lab) — 1920x1080 @ 30fps
// Beat-locked to house-vibez.mp3 (offset 4.0s, 122.012 BPM, max residual +-8.0ms).
// Clean porcelain light Studio aesthetic + real theme sweep + straight-on 8-row analytical validation.

import React from 'react';
import { AbsoluteFill, Sequence } from 'remotion';
import { AudioMix, SfxCue } from '../shared/AudioMix';
import { FlashCut } from '../shared/FlashCut';
import { StudioCaption } from '../shared/StudioCaption';
import { GRID_B, PALETTE } from '../shared/tokens';
import { SceneB1_DemoteOpen } from './SceneB1_DemoteOpen';
import { SceneB2_GrazeTour } from './SceneB2_GrazeTour';
import { SceneB3_ThemeSweep } from './SceneB3_ThemeSweep';
import { SceneB4_RowEmbed } from './SceneB4_RowEmbed';
import { SceneB5_CardFlip } from './SceneB5_CardFlip';
import { SceneB6_CraneAR } from './SceneB6_CraneAR';
import { SceneB7_MorphOutro } from './SceneB7_MorphOutro';

const b = GRID_B.beatF;

export const CUT_B_SHOTS = {
  b1_demote: { from: 0, to: b(8), duration: b(8) },
  b2_graze: { from: b(8), to: b(18), duration: b(18) - b(8) },
  b3_theme: { from: b(18), to: b(26), duration: b(26) - b(18) },
  b4_rows: { from: b(26), to: b(36), duration: b(36) - b(26) },
  b5_flip: { from: b(36), to: b(46), duration: b(46) - b(36) },
  b6_crane: { from: b(46), to: b(58), duration: b(58) - b(46) },
  b7_morph: { from: b(58), to: b(72), duration: b(72) - b(58) },
};

export const CUT_B_DURATION = CUT_B_SHOTS.b7_morph.to;

const CUT_B_SFX: SfxCue[] = [
  // B1: Centered brand reveal -> demote to corner label -> workspace grow
  { from: CUT_B_SHOTS.b1_demote.from + 2, src: 'audio/sfx/transition-soft.mp3', volume: 0.40, note: 'B1: porcelain title reveal' },
  { from: CUT_B_SHOTS.b1_demote.from + 46, src: 'audio/sfx/swoosh-quick.mp3', volume: 0.44, note: 'B1: title demote glide to top-left' },

  // B2: Oblique graze tour + formula popover landing
  { from: CUT_B_SHOTS.b2_graze.from + 4, src: 'audio/sfx/air-woosh-deep.mp3', volume: 0.36, durationInFrames: 52, note: 'B2: oblique 2.5D graze pass' },
  { from: CUT_B_SHOTS.b2_graze.from + 54, src: 'audio/sfx/lock-quick.mp3', volume: 0.42, note: 'B2: live formula popover touchdown' },
  { from: CUT_B_SHOTS.b2_graze.from + 72, src: 'audio/sfx/transition-soft.mp3', volume: 0.38, note: 'B2: crossfade to spectrum waterfall graze' },

  // B3: Porcelain -> Darkroom oblique blade theme sweep
  { from: CUT_B_SHOTS.b3_theme.from + 14, src: 'audio/sfx/switch-light.mp3', volume: 0.46, note: 'B3: theme switch click' },
  { from: CUT_B_SHOTS.b3_theme.from + 16, src: 'audio/sfx/sweep-fast.mp3', volume: 0.54, note: 'B3: 15-deg light blade sweep' },
  { from: CUT_B_SHOTS.b3_theme.from + 54, src: 'audio/sfx/transition-snap.mp3', volume: 0.46, note: 'B3: darkroom settle lock' },

  // B4: Analytical validation 8 rows embed (per card: single soft entry, visual emerald seams carry beat!)
  { from: CUT_B_SHOTS.b4_rows.from + 2, src: 'audio/sfx/transition-soft.mp3', volume: 0.42, note: 'B4: enter 8-row analytical validation table' },
  { from: CUT_B_SHOTS.b4_rows.from + 85, src: 'audio/sfx/click-camera.mp3', volume: 0.48, note: 'B4: final 8th validation row confirmed' },

  // B5: 3-card 3D Y-flip reveal (trimmed lead-in so swirl peak lands cleanly across cascade!)
  { from: CUT_B_SHOTS.b5_flip.from + 20, src: 'audio/sfx/whoosh-swirl.mp3', startFrom: 34, volume: 0.64, durationInFrames: 42, note: 'B5: 3D flip cascade swoosh (trimmed lead-in)' },
  { from: CUT_B_SHOTS.b5_flip.from + 38, src: 'audio/sfx/switch-tap.mp3', volume: 0.46, note: 'B5: card 1 R=10800 snap' },
  { from: CUT_B_SHOTS.b5_flip.from + 50, src: 'audio/sfx/switch-click-quick.mp3', volume: 0.44, note: 'B5: card 2 81.3% snap' },
  { from: CUT_B_SHOTS.b5_flip.from + 62, src: 'audio/sfx/click-camera.mp3', volume: 0.50, note: 'B5: card 3 <0.5% snap' },

  // B6: Crane rise reveal from Eye-Box HUD up to full 3D AR Smart Glasses
  { from: CUT_B_SHOTS.b6_crane.from + 22, src: 'audio/sfx/air-woosh-deep.mp3', volume: 0.46, durationInFrames: 75, note: 'B6: crane rise pullback sweep' },
  { from: CUT_B_SHOTS.b6_crane.from + 120, src: 'audio/sfx/lock-quick.mp3', volume: 0.40, note: 'B6: full AR waveguide overview settle' },

  // B7: Icon flip bloom brand morph — riser -> impact -> sparkle!
  { from: CUT_B_SHOTS.b7_morph.from + 10, src: 'audio/sfx/riser-cine.mp3', volume: 0.42, durationInFrames: 44, note: 'B7: anticipation wobble & morph riser' },
  { from: CUT_B_SHOTS.b7_morph.from + 44, src: 'audio/sfx/impact-deep-whoosh.mp3', volume: 0.60, note: 'B7: prism brand mark bloom peak impact' },
  { from: CUT_B_SHOTS.b7_morph.from + 68, src: 'audio/sfx/sparkle.mp3', startFrom: 20, volume: 0.52, durationInFrames: 72, note: 'B7: wordmark & spectral rule sparkle' },
];

export const CutBMain: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.light.bg }}>
      <Sequence from={CUT_B_SHOTS.b1_demote.from} durationInFrames={CUT_B_SHOTS.b1_demote.duration} name="B1_DemoteOpen">
        <SceneB1_DemoteOpen />
      </Sequence>

      <Sequence from={CUT_B_SHOTS.b2_graze.from} durationInFrames={CUT_B_SHOTS.b2_graze.duration} name="B2_GrazeTour">
        <SceneB2_GrazeTour duration={CUT_B_SHOTS.b2_graze.duration} />
      </Sequence>

      <Sequence from={CUT_B_SHOTS.b3_theme.from} durationInFrames={CUT_B_SHOTS.b3_theme.duration} name="B3_ThemeSweep">
        <SceneB3_ThemeSweep />
      </Sequence>

      <Sequence from={CUT_B_SHOTS.b4_rows.from} durationInFrames={CUT_B_SHOTS.b4_rows.duration} name="B4_RowEmbed">
        <SceneB4_RowEmbed />
      </Sequence>

      <Sequence from={CUT_B_SHOTS.b5_flip.from} durationInFrames={CUT_B_SHOTS.b5_flip.duration} name="B5_CardFlip">
        <SceneB5_CardFlip />
      </Sequence>

      <Sequence from={CUT_B_SHOTS.b6_crane.from} durationInFrames={CUT_B_SHOTS.b6_crane.duration} name="B6_CraneAR">
        <SceneB6_CraneAR />
      </Sequence>

      <Sequence from={CUT_B_SHOTS.b7_morph.from} durationInFrames={CUT_B_SHOTS.b7_morph.duration} name="B7_MorphOutro">
        <SceneB7_MorphOutro duration={CUT_B_SHOTS.b7_morph.duration} />
      </Sequence>

      {/* Clean optical flash seams */}
      <Sequence from={CUT_B_SHOTS.b3_theme.from - 5} durationInFrames={10} name="flash:b2->b3">
        <FlashCut tint="optical" />
      </Sequence>
      <Sequence from={CUT_B_SHOTS.b5_flip.from - 5} durationInFrames={10} name="flash:b4->b5">
        <FlashCut tint="optical" />
      </Sequence>

      {/* Q11 high-legibility captions (>= 58px, strictly synced with every visual segment!) */}
      <Sequence from={CUT_B_SHOTS.b2_graze.from + 8} durationInFrames={68}>
        <StudioCaption
          text="公式浮窗随点随看"
          sub="实时数值代入 · 适用边界透明"
          duration={68}
          tone="light"
          accent="#18181b"
        />
      </Sequence>
      <Sequence from={CUT_B_SHOTS.b2_graze.from + 78} durationInFrames={CUT_B_SHOTS.b2_graze.duration - 82}>
        <StudioCaption
          text="暗室光谱带与光强曲线"
          sub="高压汞灯特征谱线 · 实时双联映射"
          duration={CUT_B_SHOTS.b2_graze.duration - 82}
          tone="light"
          accent={PALETTE.spectrum.emeraldDark}
        />
      </Sequence>
      <Sequence from={CUT_B_SHOTS.b3_theme.from + 18} durationInFrames={CUT_B_SHOTS.b3_theme.duration - 20}>
        <StudioCaption
          text="瓷白 / 暗室无缝切换"
          sub="3D 连续彩虹光幕与夫琅禾费暗线"
          duration={CUT_B_SHOTS.b3_theme.duration - 20}
          tone="dark"
          accent={PALETTE.spectrum.amber}
        />
      </Sequence>
      <Sequence from={CUT_B_SHOTS.b4_rows.from + 10} durationInFrames={CUT_B_SHOTS.b4_rows.duration - 10}>
        <StudioCaption
          text="8 组理论解析对照验证"
          sub="相对误差全线 < 0.5%"
          duration={CUT_B_SHOTS.b4_rows.duration - 10}
          tone="light"
          accent={PALETTE.spectrum.emeraldDark}
        />
      </Sequence>
      <Sequence from={CUT_B_SHOTS.b6_crane.from + 14} durationInFrames={CUT_B_SHOTS.b6_crane.duration - 14}>
        <StudioCaption
          text="AR 视网膜实景到三层波导全景"
          sub="FOV 46.2° · 综合视效 98 / 100"
          duration={CUT_B_SHOTS.b6_crane.duration - 14}
          tone="light"
          accent="#2563eb"
        />
      </Sequence>

      <AudioMix
        bgmEnabled={bgm}
        bgmSrc={GRID_B.bgmFile}
        bgmStartFrom={GRID_B.bgmStartFromFrames}
        bgmVolume={0.32}
        totalDuration={CUT_B_DURATION}
        sfx={CUT_B_SFX}
      />
    </AbsoluteFill>
  );
};
