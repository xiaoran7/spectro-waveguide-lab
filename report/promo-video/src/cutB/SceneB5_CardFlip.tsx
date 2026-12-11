// src/cutB/SceneB5_CardFlip.tsx
// Shot Card: transition/card-flip-reveal (faithful to CardFlipReveal.tsx)
// 3 real light-mode feature cards flip staggered (10f) along Y-axis 0->192° (12° overshoot) -> 180°,
// with angle-linked darkening sheen (peaking 0.32 at 90° edge on light cards!) revealing crisp
// big numerical conclusions (R = 10800 / 81.3% / < 0.5%) + >= 60f true static hold.

import React from 'react';
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame } from 'remotion';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';

const CW = 520;
const CH = 430;
const GAP = 56;
const X0 = (1920 - (CW * 3 + GAP * 2)) / 2; // 124
const Y = 330;
const FLIP_START = 20;
const STAGGER = 12;
const FLIP_DUR = 18;
const SETTLE = 8;
const OVERSHOOT = 12;

type CardItem = {
  frontFile: string;
  frontTitle: string;
  backMetric: string;
  backLabel: string;
  backSub: string;
  accent: string;
};

const CARDS: CardItem[] = [
  {
    frontFile: 'dark-tab2-phase.png',
    frontTitle: '二维瑞利分辨相图',
    backMetric: '10,800',
    backLabel: '理论分辨本领 R',
    backSub: '589.0 / 589.6 nm 清晰分离',
    accent: PALETTE.spectrum.emeraldDark,
  },
  {
    frontFile: 'dark-tab4-robust-box.png',
    frontTitle: 'SG 降噪强噪盲测识别',
    backMetric: '81.3%',
    backLabel: '12% 强噪盲测准确率',
    backSub: '43.8% → 降噪跃升 +37.5%',
    accent: '#2563eb',
  },
  {
    frontFile: 'dark-tab4-radar-box.png',
    frontTitle: '四维权衡与解析验证',
    backMetric: '< 0.5%',
    backLabel: '8 组理论解析相对误差',
    backSub: '远优于任务书 ≤ 5% 门槛',
    accent: '#09090b',
  },
];

const angleAt = (f: number, i: number): number => {
  const s = FLIP_START + i * STAGGER;
  if (f < s + FLIP_DUR) {
    return interpolate(f, [s, s + FLIP_DUR], [0, 180 + OVERSHOOT], {
      ...CLAMP,
      easing: Easing.bezier(0.55, 0, 0.3, 1),
    });
  }
  return interpolate(f, [s + FLIP_DUR, s + FLIP_DUR + SETTLE], [180 + OVERSHOOT, 180], {
    ...CLAMP,
    easing: Easing.out(Easing.poly(5)),
  });
};

// White-card darkening sheen peaking at 90° thinnest edge
const Sheen: React.FC<{ angle: number }> = ({ angle }) => {
  const pos = interpolate(angle, [35, 145], [-25, 115], CLAMP);
  const op = Math.max(0, 1 - Math.abs(angle - 90) / 55);
  if (op <= 0.004) return null;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: 20,
        pointerEvents: 'none',
        opacity: op,
        background: `linear-gradient(105deg, rgba(0,0,0,0) ${pos - 14}%, rgba(0,0,0,0.32) ${pos}%, rgba(0,0,0,0) ${pos + 14}%)`,
      }}
    />
  );
};

export const SceneB5_CardFlip: React.FC = () => {
  const frame = useCurrentFrame();

  return (
    <AbsoluteFill
      style={{
        background: PALETTE.light.bg,
        overflow: 'hidden',
        fontFamily: FONT_SANS,
      }}
    >
      {/* Top header (>= 56px title + >= 34px subtitle) */}
      <div style={{ position: 'absolute', left: 124, top: 86 }}>
        <div
          style={{
            fontSize: 64,
            fontWeight: 800,
            color: PALETTE.light.text,
            letterSpacing: '-0.03em',
            lineHeight: 1.1,
          }}
        >
          每一项仿真，都有定量物理实证
        </div>
        <div
          style={{
            marginTop: 14,
            fontSize: 34,
            fontWeight: 500,
            color: PALETTE.light.secondary,
          }}
        >
          完整覆盖课题四全量考核指标 · 支持原始 CSV 与报告级 PNG 导出
        </div>
      </div>

      {/* 3 Flipping Feature -> Result Cards */}
      {CARDS.map((card, i) => {
        const angle = angleAt(frame, i);
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: X0 + i * (CW + GAP),
              top: Y,
              width: CW,
              height: CH,
              perspective: 1200,
            }}
          >
            <div
              style={{
                width: '100%',
                height: '100%',
                position: 'relative',
                transformStyle: 'preserve-3d',
                transform: `rotateY(${angle}deg)`,
              }}
            >
              {/* FRONT: Real SpectroLab UI capture */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  backfaceVisibility: 'hidden',
                  borderRadius: 20,
                  overflow: 'hidden',
                  background: '#ffffff',
                  border: '1.5px solid rgba(24,24,27,0.14)',
                  boxShadow: '0 14px 36px rgba(9,9,11,0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <div
                  style={{
                    padding: '16px 24px',
                    borderBottom: '1px solid rgba(24,24,27,0.08)',
                    fontSize: 34,
                    fontWeight: 700,
                    color: PALETTE.light.text,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {card.frontTitle}
                </div>
                <div style={{ flex: 1, padding: 14, background: '#0c0c0e', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <div style={{ width: '100%', height: '100%', borderRadius: 10, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <Img
                      src={staticFile(`textures/live/${card.frontFile}`)}
                      style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                    />
                  </div>
                </div>
                <Sheen angle={angle} />
              </div>

              {/* BACK: Bold Quantitative Result */}
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  backfaceVisibility: 'hidden',
                  transform: 'rotateY(180deg)',
                  borderRadius: 20,
                  overflow: 'hidden',
                  background: '#ffffff',
                  border: '2px solid rgba(24,24,27,0.16)',
                  boxShadow: '0 20px 50px rgba(9,9,11,0.10)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '32px 28px',
                  textAlign: 'center',
                }}
              >
                <div
                  style={{
                    width: 68,
                    height: 6,
                    borderRadius: 3,
                    background: card.accent,
                    marginBottom: 28,
                  }}
                />
                <div
                  style={{
                    fontSize: 108,
                    fontWeight: 800,
                    color: card.accent,
                    letterSpacing: '-0.03em',
                    lineHeight: 1.0,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {card.backMetric}
                </div>
                <div
                  style={{
                    marginTop: 24,
                    fontSize: 36,
                    fontWeight: 700,
                    color: PALETTE.light.text,
                  }}
                >
                  {card.backLabel}
                </div>
                <div
                  style={{
                    marginTop: 14,
                    fontSize: 32,
                    fontWeight: 500,
                    color: PALETTE.light.secondary,
                    lineHeight: 1.32,
                  }}
                >
                  {card.backSub}
                </div>
                <Sheen angle={angle} />
              </div>
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
