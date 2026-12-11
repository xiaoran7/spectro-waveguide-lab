// src/cutD/CutDMain.tsx
// Cut D: "全模块实操演示版" (Live Interactive Product Walkthrough) — 1920x1080 @ 30fps
// 100% real live browser recordings (deterministic 30fps WebGL + React DOM + smooth cursor)
// wrapped in restrained Screen-Studio polish: straight-on clarity, subtle focus zooms only
// where helpful, calm crossfades, exact click-synced soft mechanical feedback, and serene
// ambient studio bed (plus zero-BGM `_nobgm` output for classroom live-speaking PPT slides).

import React from 'react';
import {
  AbsoluteFill,
  Easing,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { AudioMix, SfxCue } from '../shared/AudioMix';
import { BrandMarkSvg } from '../shared/BrandMark';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';
import { DemoCaption } from './DemoCaption';
import manifest from './live-demo-events.json';

const XFADE = 10; // Calm 10f (0.33s) soft crossfade between chapters
const INTRO_DUR = 84; // 2.8s calm intro card
const OUTRO_DUR = 112; // 3.7s calm closing card

const CH = {
  ch1: manifest.chapters[0], // 620f
  ch2: manifest.chapters[1], // 428f
  ch3: manifest.chapters[2], // 506f
  ch4: manifest.chapters[3], // 468f
  ch5: manifest.chapters[4], // 726f
};

const T_CH1 = INTRO_DUR - XFADE; // 74
const T_CH2 = T_CH1 + CH.ch1.frames - XFADE; // 684
const T_CH3 = T_CH2 + CH.ch2.frames - XFADE; // 1102
const T_CH4 = T_CH3 + CH.ch3.frames - XFADE; // 1598
const T_CH5 = T_CH4 + CH.ch4.frames - XFADE; // 2056
const T_OUTRO = T_CH5 + CH.ch5.frames - XFADE; // 2772

export const CUT_D_DURATION = T_OUTRO + OUTRO_DUR; // 2884f (96.13s)

type ZoomWindow = {
  inStart: number;
  inEnd: number;
  outStart: number;
  outEnd: number;
  scale: number;
  focusX: number; // px in 1920
  focusY: number; // px in 1080
};

type CaptionCue = {
  from: number;
  to: number;
  step: string;
  text: string;
  accent: string;
};

const evalZoom = (frame: number, windows: ZoomWindow[]) => {
  let scale = 1;
  let fx = 960;
  let fy = 540;
  for (const w of windows) {
    if (frame < w.inStart || frame > w.outEnd) continue;
    const tIn = interpolate(frame, [w.inStart, w.inEnd], [0, 1], {
      ...CLAMP,
      easing: Easing.inOut(Easing.cubic),
    });
    const tOut = interpolate(frame, [w.outStart, w.outEnd], [1, 0], {
      ...CLAMP,
      easing: Easing.inOut(Easing.cubic),
    });
    const p = Math.min(tIn, tOut);
    if (p > 0.001) {
      scale = 1 + (w.scale - 1) * p;
      fx = 960 + (w.focusX - 960) * p;
      fy = 540 + (w.focusY - 540) * p;
    }
  }
  // Clamp translation so the video edges NEVER expose blank bars when zoomed!
  const rawTx = 960 - fx * scale;
  const rawTy = 540 - fy * scale;
  const minTx = 1920 * (1 - scale);
  const minTy = 1080 * (1 - scale);
  const tx = Math.max(minTx, Math.min(0, rawTx));
  const ty = Math.max(minTy, Math.min(0, rawTy));
  return { scale, tx, ty };
};

const LiveChapterClip: React.FC<{
  src: string;
  duration: number;
  zooms: ZoomWindow[];
  captions: CaptionCue[];
}> = ({ src, duration, zooms, captions }) => {
  const frame = useCurrentFrame();
  const fadeIn = interpolate(frame, [0, XFADE], [0, 1], CLAMP);
  const fadeOut = interpolate(frame, [duration - XFADE, duration], [1, 0], CLAMP);
  const { scale, tx, ty } = evalZoom(frame, zooms);

  return (
    <AbsoluteFill style={{ background: '#09090b', opacity: fadeIn * fadeOut, overflow: 'hidden' }}>
      <div
        style={{
          width: 1920,
          height: 1080,
          transformOrigin: '0 0',
          transform: scale > 1.0005 ? `translate(${tx}px, ${ty}px) scale(${scale})` : undefined,
        }}
      >
        <OffthreadVideo
          src={staticFile(src)}
          style={{ width: 1920, height: 1080, display: 'block' }}
        />
      </div>

      {captions.map((c, idx) => (
        <Sequence key={idx} from={c.from} durationInFrames={c.to - c.from}>
          <DemoCaption step={c.step} text={c.text} accent={c.accent} duration={c.to - c.from} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

const CalmIntro: React.FC = () => {
  const frame = useCurrentFrame();
  const op =
    interpolate(frame, [0, 16], [0, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) }) *
    interpolate(frame, [INTRO_DUR - XFADE, INTRO_DUR], [1, 0], CLAMP);
  const y = interpolate(frame, [0, 18], [16, 0], { ...CLAMP, easing: Easing.out(Easing.cubic) });

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 72% 62% at 50% 46%, #12151e 0%, ${PALETTE.dark.bg} 76%)`,
        justifyContent: 'center',
        alignItems: 'center',
        fontFamily: FONT_SANS,
        opacity: op,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          transform: `translateY(${y}px)`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 26 }}>
          <BrandMarkSvg size={102} idSuffix="d-in" />
          <span
            style={{
              fontSize: 112,
              fontWeight: 800,
              color: '#fafafa',
              letterSpacing: '-0.03em',
              lineHeight: 1,
            }}
          >
            SpectroLab
          </span>
        </div>

        <div
          style={{
            width: 340,
            height: 4,
            borderRadius: 2,
            marginTop: 28,
            background: PALETTE.spectrum.gradient,
          }}
        />

        <div
          style={{
            marginTop: 28,
            fontSize: 42,
            fontWeight: 600,
            color: '#e4e4e7',
            letterSpacing: '0.03em',
          }}
        >
          智能光谱分析仪与 AR 衍射光波导 · 全模块实操演示
        </div>

        <div
          style={{
            marginTop: 22,
            fontSize: 32,
            fontWeight: 500,
            color: '#a1a1aa',
            letterSpacing: '0.04em',
          }}
        >
          01 光谱实验台 · 02 钠双线分辨 · 03 强噪盲测 · 04 理论验证 · 05 AR 光波导
        </div>
      </div>
    </AbsoluteFill>
  );
};

const CalmOutro: React.FC = () => {
  const frame = useCurrentFrame();
  const op =
    interpolate(frame, [0, 16], [0, 1], { ...CLAMP, easing: Easing.out(Easing.cubic) }) *
    interpolate(frame, [OUTRO_DUR - 16, OUTRO_DUR], [1, 0], CLAMP);

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 72% 62% at 50% 48%, #12151e 0%, ${PALETTE.dark.bg} 76%)`,
        justifyContent: 'center',
        alignItems: 'center',
        fontFamily: FONT_SANS,
        opacity: op,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 26 }}>
          <BrandMarkSvg size={104} idSuffix="d-out" />
          <span
            style={{
              fontSize: 116,
              fontWeight: 800,
              color: '#fafafa',
              letterSpacing: '-0.03em',
              lineHeight: 1,
            }}
          >
            SpectroLab
          </span>
        </div>

        <div
          style={{
            width: 360,
            height: 4,
            borderRadius: 2,
            marginTop: 28,
            background: PALETTE.spectrum.gradient,
          }}
        />

        <div
          style={{
            marginTop: 28,
            fontSize: 38,
            fontWeight: 600,
            color: '#e4e4e7',
            letterSpacing: '0.05em',
          }}
        >
          纯物理方程驱动 · 实时交互仿真 · 单文件离线运行
        </div>

        <div
          style={{
            marginTop: 18,
            fontSize: 32,
            fontWeight: 500,
            color: '#a1a1aa',
            letterSpacing: '0.08em',
          }}
        >
          v0.8.0 · 21 项物理单测通过 · TANNER
        </div>
      </div>
    </AbsoluteFill>
  );
};

// Build ultra-restrained subtle click SFX automatically from exact logged click events
const buildRestrainedClicks = (): SfxCue[] => {
  const chapterStarts = [T_CH1, T_CH2, T_CH3, T_CH4, T_CH5];
  const cues: SfxCue[] = [];
  manifest.chapters.forEach((ch, ci) => {
    const base = chapterStarts[ci];
    ch.events.forEach((ev, ei) => {
      if (ev.type === 'click') {
        cues.push({
          from: base + ev.frame,
          src: ei % 2 === 0 ? 'audio/sfx/switch-tap.mp3' : 'audio/sfx/switch-click-quick.mp3',
          volume: 0.28,
          durationInFrames: 24,
          note: `${ch.name}: ${ev.note}`,
        });
      } else if (ev.type === 'drag_start') {
        cues.push({
          from: base + ev.frame,
          src: 'audio/sfx/switch-light.mp3',
          volume: 0.24,
          durationInFrames: 14,
          note: `${ch.name}: ${ev.note}`,
        });
      }
    });
  });
  return cues;
};

const CUT_D_SFX = buildRestrainedClicks();

// Restrained focus zooms (gentle <= 1.18x, always returning to 1.0x for full context!)
const CH1_ZOOMS: ZoomWindow[] = [
  // Gentle focus on live formula popover + KPI strip (f390..462)
  { inStart: 390, inEnd: 408, outStart: 446, outEnd: 464, scale: 1.18, focusX: 680, focusY: 320 },
];

const CH2_ZOOMS: ZoomWindow[] = [
  // Gentle focus on resolved Sodium D twin peaks & KPIs right after preset click (f188..252)
  { inStart: 188, inEnd: 206, outStart: 238, outEnd: 256, scale: 1.16, focusX: 760, focusY: 420 },
];

const CH3_ZOOMS: ZoomWindow[] = [
  // Gentle focus across batch accuracy + spectrum curve during SG OFF -> ON comparison (f168..318)
  { inStart: 168, inEnd: 186, outStart: 304, outEnd: 322, scale: 1.12, focusX: 980, focusY: 380 },
];

const CH4_ZOOMS: ZoomWindow[] = []; // Data tables & radar stay 100% straight-on 1.0x!

const CH5_ZOOMS: ZoomWindow[] = [
  // Gentle focus on 3D AR Smart Glasses spring explosion & top-down TIR rays (f206..386)
  { inStart: 206, inEnd: 224, outStart: 368, outEnd: 388, scale: 1.16, focusX: 780, focusY: 500 },
];

// Frame-synced factual Chinese functional explanations (zero buzzwords!)
const CH1_CAPTIONS: CaptionCue[] = [
  { from: 8, to: 68, step: '01 光谱实验台', text: '3D 精密光学实验台与暗室光谱曲线实时联动', accent: PALETTE.spectrum.cyan },
  { from: 70, to: 178, step: '01 光谱实验台', text: '拖动刻线密度 600 → 960 条/mm，3D 色散角与峰距实时增大', accent: PALETTE.spectrum.cyan },
  { from: 180, to: 274, step: '01 光谱实验台', text: '拉远观测屏 200 → 260 mm，3D 导轨滑块同步位移', accent: PALETTE.spectrum.cyan },
  { from: 276, to: 388, step: '01 光谱实验台', text: '支持俯视 / 全景多机位自由切换，直观看清衍射光路', accent: PALETTE.spectrum.cyan },
  { from: 390, to: 478, step: '01 光谱实验台', text: '点击指标问号可随时查看公式推导与当前实时数值代入', accent: PALETTE.spectrum.cyan },
  { from: 480, to: 612, step: '01 光谱实验台', text: '切换吸收暗线：实时生成夫琅禾费连续彩虹光幕与吸收透射谱', accent: PALETTE.spectrum.amber },
];

const CH2_CAPTIONS: CaptionCue[] = [
  { from: 8, to: 70, step: '02 分辨能力', text: '初始 600 条/mm 下，钠 D 双线（589.0 / 589.6 nm）混叠不可分', accent: PALETTE.spectrum.emerald },
  { from: 72, to: 182, step: '02 分辨能力', text: '提高刻线密度至 900 条/mm，两独立高斯展宽分量开始分离', accent: PALETTE.spectrum.emerald },
  { from: 184, to: 260, step: '02 分辨能力', text: '应用高分辨预设：R 达 10800，波谷下陷 100%，清晰分辨', accent: PALETTE.spectrum.emerald },
  { from: 262, to: 420, step: '02 分辨能力', text: '在二维瑞利相图直接拖拽白点，跨越瑞利界线实时观察合峰与分峰', accent: PALETTE.spectrum.emerald },
];

const CH3_CAPTIONS: CaptionCue[] = [
  { from: 8, to: 62, step: '03 未知识别', text: '隐藏标签盲测：仅由像素坐标反演波长并与标准库匹配', accent: PALETTE.spectrum.blue },
  { from: 64, to: 160, step: '03 未知识别', text: '施加 9.5% 强高斯白噪声，观察背景噪声对光谱特征的干扰', accent: PALETTE.spectrum.blue },
  { from: 162, to: 238, step: '03 未知识别', text: '关闭降噪：大量伪峰干扰识别，批量盲测准确率降至 60.0%', accent: PALETTE.spectrum.red },
  { from: 240, to: 322, step: '03 未知识别', text: '开启 5 点 Savitzky-Golay 降噪：曲线平滑，批量准确率升至 100%', accent: PALETTE.spectrum.emerald },
  { from: 324, to: 498, step: '03 未知识别', text: '支持一键揭晓真实光源与随机抽取新盲盒，并自动拒识库外未知源', accent: PALETTE.spectrum.blue },
];

const CH4_CAPTIONS: CaptionCue[] = [
  { from: 8, to: 102, step: '04 理论验证', text: '8 组典型物理工况解析理论值与程序仿真值自动核对（误差 < 0.5%）', accent: PALETTE.spectrum.emerald },
  { from: 104, to: 294, step: '04 理论验证', text: '四维工程权衡雷达图：点击不同设计方案直观对比波段、分辨与通量', accent: PALETTE.spectrum.cyan },
  { from: 296, to: 460, step: '04 理论验证', text: '任务一逆向尺寸求解器：拖动腔体屏距，实时反求最优刻线密度', accent: PALETTE.spectrum.cyan },
];

const CH5_CAPTIONS: CaptionCue[] = [
  { from: 8, to: 78, step: '05 AR 光波导', text: '单层 BK7 + 宽带 LED 基线：公共 FOV 仅 4.0°，彩虹色散严重（24 分）', accent: PALETTE.spectrum.red },
  { from: 80, to: 204, step: '05 AR 光波导', text: '切换三层 R/G/B 分色 + 高折基底 + RGB 激光，FOV 跃升至 46.2°', accent: PALETTE.spectrum.emerald },
  { from: 206, to: 278, step: '05 AR 光波导', text: '开启三层爆炸展开，直观透视红绿蓝三层独立周期波导镜片结构', accent: PALETTE.spectrum.emerald },
  { from: 280, to: 394, step: '05 AR 光波导', text: '切换俯视全内反射机位，观察镜片内部多级折返导通光束', accent: PALETTE.spectrum.cyan },
  { from: 396, to: 718, step: '05 AR 光波导', text: '拖动入射视场角 θᵢ，3D 光路弹跳与下方 Eye-Box 视网膜实景实时联动（98 分）', accent: PALETTE.spectrum.emerald },
];

export const CutDMain: React.FC<{ bgm?: boolean }> = ({ bgm = true }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.dark.bg }}>
      <Sequence from={0} durationInFrames={INTRO_DUR} name="D0_Intro">
        <CalmIntro />
      </Sequence>

      <Sequence from={T_CH1} durationInFrames={CH.ch1.frames} name="D1_LiveBench">
        <LiveChapterClip
          src={CH.ch1.file}
          duration={CH.ch1.frames}
          zooms={CH1_ZOOMS}
          captions={CH1_CAPTIONS}
        />
      </Sequence>

      <Sequence from={T_CH2} durationInFrames={CH.ch2.frames} name="D2_LiveResolution">
        <LiveChapterClip
          src={CH.ch2.file}
          duration={CH.ch2.frames}
          zooms={CH2_ZOOMS}
          captions={CH2_CAPTIONS}
        />
      </Sequence>

      <Sequence from={T_CH3} durationInFrames={CH.ch3.frames} name="D3_LiveIdentifier">
        <LiveChapterClip
          src={CH.ch3.file}
          duration={CH.ch3.frames}
          zooms={CH3_ZOOMS}
          captions={CH3_CAPTIONS}
        />
      </Sequence>

      <Sequence from={T_CH4} durationInFrames={CH.ch4.frames} name="D4_LiveValidation">
        <LiveChapterClip
          src={CH.ch4.file}
          duration={CH.ch4.frames}
          zooms={CH4_ZOOMS}
          captions={CH4_CAPTIONS}
        />
      </Sequence>

      <Sequence from={T_CH5} durationInFrames={CH.ch5.frames} name="D5_LiveWaveguide">
        <LiveChapterClip
          src={CH.ch5.file}
          duration={CH.ch5.frames}
          zooms={CH5_ZOOMS}
          captions={CH5_CAPTIONS}
        />
      </Sequence>

      <Sequence from={T_OUTRO} durationInFrames={OUTRO_DUR} name="D6_Outro">
        <CalmOutro />
      </Sequence>

      <AudioMix
        bgmEnabled={bgm}
        bgmSrc="audio/bgm/demo-ambient-pad.mp3"
        bgmStartFrom={0}
        bgmVolume={0.24}
        totalDuration={CUT_D_DURATION}
        sfx={CUT_D_SFX}
      />
    </AbsoluteFill>
  );
};
