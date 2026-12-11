// src/cutA/CutAMain.tsx
// Cut A: "暗室光学发布会" (Darkroom Optical Keynote) — 1920x1080 @ 30fps
// Beat-locked to bgm-tech-house.mp3 (offset 12.0s, 123.994 BPM, max residual +-6.3ms).
// All SFX cues use relative `SHOTS.x.from + offset` expressions (sound-design §4.5).

import React from 'react';
import { AbsoluteFill, Sequence } from 'remotion';
import { AudioMix, SfxCue } from '../shared/AudioMix';
import { FlashCut } from '../shared/FlashCut';
import { StudioCaption } from '../shared/StudioCaption';
import { GRID_A, PALETTE } from '../shared/tokens';
import { SceneA1_Open } from './SceneA1_Open';
import { SceneA2_HeroBench } from './SceneA2_HeroBench';
import { SceneA3_Card1 } from './SceneA3_Card1';
import { SceneA4_ScrubDoublet } from './SceneA4_ScrubDoublet';
import { SceneA5_OdometerDenoise } from './SceneA5_OdometerDenoise';
import { SceneA6_Card2 } from './SceneA6_Card2';
import { SceneA7_ExplodedAR } from './SceneA7_ExplodedAR';
import { SceneA8_Outro } from './SceneA8_Outro';

const b = GRID_A.beatF;

export const CUT_A_SHOTS = {
  a1_open: { from: 0, to: b(8), duration: b(8) },
  a2_hero: { from: b(8), to: b(18), duration: b(18) - b(8) },
  a3_card1: { from: b(18), to: b(24), duration: b(24) - b(18) },
  a4_scrub: { from: b(24), to: b(34), duration: b(34) - b(24) },
  a5_odo: { from: b(34), to: b(44), duration: b(44) - b(34) },
  a6_card2: { from: b(44), to: b(50), duration: b(50) - b(44) },
  a7_explode: { from: b(50), to: b(62), duration: b(62) - b(50) },
  a8_outro: { from: b(62), to: b(75), duration: b(75) - b(62) },
};

export const CUT_A_DURATION = CUT_A_SHOTS.a8_outro.to;

// Declarative SFX table — all relative to shot start, cinema vocabulary only (S1-S4)
const CUT_A_SFX: SfxCue[] = [
  // A1: Crystallization open
  { from: CUT_A_SHOTS.a1_open.from + 12, src: 'audio/sfx/transition-soft.mp3', volume: 0.44, note: 'A1: prism emblem & wordmark draw-on' },
  { from: CUT_A_SHOTS.a1_open.from + 58, src: 'audio/sfx/sparkle.mp3', startFrom: 30, volume: 0.62, durationInFrames: 55, note: 'A1: wordmark crystallization shimmer (trimmed lead-in)' },

  // A2: Hero 3D Optical Bench spotlight + levitation + 2-lap scan + reseat
  { from: CUT_A_SHOTS.a2_hero.from + 2, src: 'audio/sfx/transition-soft.mp3', volume: 0.38, note: 'A2: enter darkroom optical bench' },
  { from: CUT_A_SHOTS.a2_hero.from + 42, src: 'audio/sfx/whoosh-big.mp3', volume: 0.48, note: 'A2: push-in & hero card pop-up' },
  { from: CUT_A_SHOTS.a2_hero.from + 56, src: 'audio/sfx/light-sweep-magic.mp3', volume: 0.38, durationInFrames: 48, note: 'A2: perimeter spectral scan beam' },
  { from: CUT_A_SHOTS.a2_hero.from + 124, src: 'audio/sfx/transition-snap.mp3', volume: 0.50, note: 'A2: hero bench crisp reseat' },

  // A3: Breather title card 1
  { from: CUT_A_SHOTS.a3_card1.from + 2, src: 'audio/sfx/swoosh-quick.mp3', volume: 0.42, note: 'A3: tracking expand title card' },

  // A4: Sodium D doublet before/after slider scrub
  { from: CUT_A_SHOTS.a4_scrub.from + 14, src: 'audio/sfx/whoosh-fast.mp3', volume: 0.52, note: 'A4: slider fast fling 8%->76%' },
  { from: CUT_A_SHOTS.a4_scrub.from + 36, src: 'audio/sfx/lock-quick.mp3', volume: 0.36, note: 'A4: slider bounce settle at 70%' },
  { from: CUT_A_SHOTS.a4_scrub.from + 56, src: 'audio/sfx/glass-plate-slide.mp3', volume: 0.42, durationInFrames: 34, note: 'A4: slow precision scrub glide' },

  // A5: Odometer digit roll 81.3% (staggered lock ticks + confirm impact)
  { from: CUT_A_SHOTS.a5_odo.from + 2, src: 'audio/sfx/swoosh-quick.mp3', volume: 0.56, note: 'A5: enter noise robustness & analytical validation' },
  { from: CUT_A_SHOTS.a5_odo.from + 40, src: 'audio/sfx/switch-click-quick.mp3', volume: 0.42, note: 'A5: digit 8 lock tick' },
  { from: CUT_A_SHOTS.a5_odo.from + 48, src: 'audio/sfx/switch-tap.mp3', volume: 0.44, note: 'A5: digit 1 lock tick' },
  { from: CUT_A_SHOTS.a5_odo.from + 56, src: 'audio/sfx/click-camera.mp3', volume: 0.56, note: 'A5: final digit 3 lock & emerald pulse' },

  // A6: AR Waveguide energized keyword sweep
  { from: CUT_A_SHOTS.a6_card2.from + 12, src: 'audio/sfx/sweep-digital.mp3', volume: 0.48, note: 'A6: prism gradient word sweep charge' },
  { from: CUT_A_SHOTS.a6_card2.from + 30, src: 'audio/sfx/stardust-swish.mp3', volume: 0.34, durationInFrames: 48, note: 'A6: energized shimmer' },

  // A7: 3D AR Smart Glasses exploded view + reassembly impact
  { from: CUT_A_SHOTS.a7_explode.from + 20, src: 'audio/sfx/door-open-futuristic.mp3', volume: 0.48, note: 'A7: Z-axis modular explosion' },
  { from: CUT_A_SHOTS.a7_explode.from + 114, src: 'audio/sfx/whoosh-fast.mp3', volume: 0.46, note: 'A7: reverse reassembly inward pull' },
  { from: CUT_A_SHOTS.a7_explode.from + 142, src: 'audio/sfx/metal-spring-hit.mp3', volume: 0.55, note: 'A7: assembly touchdown shake impact' },

  // A8: Group photo launch outro — classic riser -> impact -> sparkle cadence!
  { from: CUT_A_SHOTS.a8_outro.from + 4, src: 'audio/sfx/riser-cine.mp3', volume: 0.44, durationInFrames: 48, note: 'A8: group photo fly-in riser' },
  { from: CUT_A_SHOTS.a8_outro.from + 44, src: 'audio/sfx/impact-deep-whoosh.mp3', volume: 0.62, note: 'A8: SpectroLab wordmark peak impact' },
  { from: CUT_A_SHOTS.a8_outro.from + 64, src: 'audio/sfx/sparkle.mp3', startFrom: 20, volume: 0.52, durationInFrames: 72, note: 'A8: spectral rule sparkle tail' },
];

export const CutAMain: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.dark.bg }}>
      <Sequence from={CUT_A_SHOTS.a1_open.from} durationInFrames={CUT_A_SHOTS.a1_open.duration} name="A1_Open">
        <SceneA1_Open duration={CUT_A_SHOTS.a1_open.duration} />
      </Sequence>

      <Sequence from={CUT_A_SHOTS.a2_hero.from} durationInFrames={CUT_A_SHOTS.a2_hero.duration} name="A2_HeroBench">
        <SceneA2_HeroBench duration={CUT_A_SHOTS.a2_hero.duration} />
      </Sequence>

      <Sequence from={CUT_A_SHOTS.a3_card1.from} durationInFrames={CUT_A_SHOTS.a3_card1.duration} name="A3_Card1">
        <SceneA3_Card1 />
      </Sequence>

      <Sequence from={CUT_A_SHOTS.a4_scrub.from} durationInFrames={CUT_A_SHOTS.a4_scrub.duration} name="A4_ScrubDoublet">
        <SceneA4_ScrubDoublet />
      </Sequence>

      <Sequence from={CUT_A_SHOTS.a5_odo.from} durationInFrames={CUT_A_SHOTS.a5_odo.duration} name="A5_OdometerDenoise">
        <SceneA5_OdometerDenoise />
      </Sequence>

      <Sequence from={CUT_A_SHOTS.a6_card2.from} durationInFrames={CUT_A_SHOTS.a6_card2.duration} name="A6_Card2">
        <SceneA6_Card2 />
      </Sequence>

      <Sequence from={CUT_A_SHOTS.a7_explode.from} durationInFrames={CUT_A_SHOTS.a7_explode.duration} name="A7_ExplodedAR">
        <SceneA7_ExplodedAR />
      </Sequence>

      <Sequence from={CUT_A_SHOTS.a8_outro.from} durationInFrames={CUT_A_SHOTS.a8_outro.duration} name="A8_Outro">
        <SceneA8_Outro duration={CUT_A_SHOTS.a8_outro.duration} />
      </Sequence>

      {/* Optical FlashCut seams (straddling hard cuts by +-5 frames) */}
      <Sequence from={CUT_A_SHOTS.a4_scrub.from - 5} durationInFrames={10} name="flash:a3->a4">
        <FlashCut tint="prism" />
      </Sequence>
      <Sequence from={CUT_A_SHOTS.a7_explode.from - 5} durationInFrames={10} name="flash:a6->a7">
        <FlashCut tint="prism" />
      </Sequence>

      {/* Q11 high-legibility narrative captions (>= 58px, stay crisp through hold frames!) */}
      <Sequence from={CUT_A_SHOTS.a2_hero.from + 12} durationInFrames={CUT_A_SHOTS.a2_hero.duration - 12}>
        <StudioCaption
          text="Three.js PBR 光学实验台"
          sub="就近直操 · 实时色散光路"
          duration={CUT_A_SHOTS.a2_hero.duration - 12}
          tone="dark"
          accent={PALETTE.spectrum.cyan}
        />
      </Sequence>
      <Sequence from={CUT_A_SHOTS.a4_scrub.from + 10} durationInFrames={CUT_A_SHOTS.a4_scrub.duration - 10}>
        <StudioCaption
          text="钠 D 双线清晰分辨"
          sub="独立分量分解 · 2D 瑞利相图"
          duration={CUT_A_SHOTS.a4_scrub.duration - 10}
          tone="dark"
          accent={PALETTE.spectrum.emerald}
        />
      </Sequence>
      <Sequence from={CUT_A_SHOTS.a7_explode.from + 12} durationInFrames={CUT_A_SHOTS.a7_explode.duration - 12}>
        <StudioCaption
          text="三层 R/G/B 衍射光波导爆炸透视"
          sub="全内反射 · Eye-Box 视网膜实景"
          duration={CUT_A_SHOTS.a7_explode.duration - 12}
          tone="dark"
          accent={PALETTE.spectrum.amber}
        />
      </Sequence>

      <AudioMix
        bgmEnabled={bgm}
        bgmSrc={GRID_A.bgmFile}
        bgmStartFrom={GRID_A.bgmStartFromFrames}
        bgmVolume={0.34}
        totalDuration={CUT_A_DURATION}
        sfx={CUT_A_SFX}
      />
    </AbsoluteFill>
  );
};
