// src/cutA/SceneA5_OdometerDenoise.tsx
// Shot Card: data/odometer-digit-roll (faithful to OdometerDigitRoll.tsx)
// Giant mechanical odometer rolling to 81.3% (12% high-noise blind-test accuracy with 5-pt Savitzky-Golay
// denoising, up from 43.8%), with 2 velocity-gated ghost trails, +0.5 row overshoot + 6f lock bounce,
// lock pulse + 1.035 scale, paired with real Tab 3 / Tab 4 noise robustness evidence strip.

import React from 'react';
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  interpolateColors,
  staticFile,
  useCurrentFrame,
} from 'remotion';
import { CLAMP, FONT_SANS, PALETTE } from '../shared/tokens';

const ROW = 200;
const DW = 122;
const FS = 186;
const SPIN = 0.85;
const DIGITS = [8, 1, 3]; // 81.3%

const posAt = (f: number, i: number): number => {
  const d = DIGITS[i];
  const s = 18 + i * 8; // staggered left-to-right lock: 18, 26, 34 -> locks at 40, 48, 56
  const p0 = SPIN * s;
  const T = Math.ceil((p0 + 6 - d) / 10) * 10 + d;
  if (f < s) return SPIN * Math.max(f, 0);
  if (f < s + 16) {
    return interpolate(f, [s, s + 16], [p0, T + 0.5], {
      ...CLAMP,
      easing: Easing.out(Easing.cubic),
    });
  }
  if (f < s + 22) {
    return interpolate(f, [s + 16, s + 22], [T + 0.5, T], {
      ...CLAMP,
      easing: Easing.out(Easing.cubic),
    });
  }
  return T;
};

const Strip: React.FC<{ pos: number; color: string; opacity?: number; dy?: number }> = ({
  pos,
  color,
  opacity = 1,
  dy = 0,
}) => (
  <div
    style={{
      position: 'absolute',
      left: 0,
      top: 0,
      width: DW,
      transform: `translateY(${-(pos % 10) * ROW + dy}px)`,
      opacity,
    }}
  >
    {Array.from({ length: 20 }).map((_, k) => (
      <div
        key={k}
        style={{
          width: DW,
          height: ROW,
          lineHeight: `${ROW}px`,
          textAlign: 'center',
          fontSize: FS,
          fontWeight: 800,
          fontVariantNumeric: 'tabular-nums',
          color,
        }}
      >
        {k % 10}
      </div>
    ))}
  </div>
);

const DigitReel: React.FC<{ frame: number; i: number; color: string }> = ({ frame, i, color }) => {
  const pos = posAt(frame, i);
  const speed = Math.abs(pos - posAt(frame - 1, i));
  const gate = interpolate(speed, [0.06, 0.5], [0, 1], CLAMP);
  return (
    <div style={{ position: 'relative', width: DW, height: ROW, overflow: 'hidden' }}>
      {gate > 0.001 && (
        <>
          <Strip pos={pos} color={color} opacity={0.25 * gate} dy={ROW * 0.5} />
          <Strip pos={pos} color={color} opacity={0.12 * gate} dy={-ROW * 0.5} />
        </>
      )}
      <Strip pos={pos} color={color} />
    </div>
  );
};

const StaticGlyph: React.FC<{ ch: string; color: string; w?: number }> = ({ ch, color, w }) => (
  <div
    style={{
      width: w,
      height: ROW,
      lineHeight: `${ROW}px`,
      textAlign: 'center',
      fontSize: FS,
      fontWeight: 800,
      fontVariantNumeric: 'tabular-nums',
      color,
    }}
  >
    {ch}
  </div>
);

export const SceneA5_OdometerDenoise: React.FC = () => {
  const frame = useCurrentFrame();

  // All 3 digits locked at f=56 -> 8f lock pulse (56..64) with 1.035 scale
  const colorNow = interpolateColors(frame, [56, 60, 64], ['#fafafa', '#34d399', '#fafafa']);
  const pulseScale = interpolate(frame, [56, 60, 64], [1, 1.035, 1], {
    ...CLAMP,
    easing: Easing.inOut(Easing.quad),
  });

  // Evidence cards fade up cleanly after lock (f58..76), then full static hold f76..145 (69f >= 45f!)
  const cardsOp = interpolate(frame, [58, 76], [0, 1], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });
  const cardsY = interpolate(frame, [58, 76], [28, 0], {
    ...CLAMP,
    easing: Easing.out(Easing.cubic),
  });

  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 85% 65% at 50% 34%, #111b18 0%, ${PALETTE.dark.bg} 72%)`,
        overflow: 'hidden',
        fontFamily: FONT_SANS,
      }}
    >
      {/* Top kicker (>= 36px, Q11) */}
      <div
        style={{
          position: 'absolute',
          top: 66,
          left: 0,
          right: 0,
          textAlign: 'center',
          fontSize: 36,
          fontWeight: 600,
          letterSpacing: '0.10em',
          color: '#34d399',
        }}
      >
        未知光源盲测识别 · 12% 强高斯白噪声实测
      </div>

      {/* Center giant odometer: 81.3% */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 148,
          display: 'flex',
          justifyContent: 'center',
          transform: `scale(${pulseScale})`,
          transformOrigin: 'center center',
        }}
      >
        <DigitReel frame={frame} i={0} color={colorNow} />
        <DigitReel frame={frame} i={1} color={colorNow} />
        <StaticGlyph ch="." color={colorNow} w={62} />
        <DigitReel frame={frame} i={2} color={colorNow} />
        <StaticGlyph ch="%" color={colorNow} w={164} />
      </div>

      {/* Sub-label comparing raw vs SG-denoised + Tab 4 < 0.5% Analytical Validation proof */}
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 370,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 20,
          opacity: cardsOp,
          fontSize: 34,
          fontWeight: 600,
          color: '#e4e4e7',
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span style={{ color: '#a1a1aa' }}>含噪 43.8%</span>
        <span style={{ color: '#34d399' }}>→</span>
        <span style={{ color: '#34d399' }}>SG 降噪 81.3%</span>
        <span style={{ color: '#71717a' }}>·</span>
        <span style={{ color: '#38bdf8' }}>8 组解析理论验证误差 &lt; 0.5%</span>
      </div>

      {/* Real product evidence pair: Tab 4 Noise Robustness Chart + Tab 4 8-Row Analytical Validation Card */}
      <div
        style={{
          position: 'absolute',
          left: 84,
          right: 84,
          top: 446,
          display: 'grid',
          gridTemplateColumns: '0.88fr 1.12fr',
          gap: 26,
          opacity: cardsOp,
          transform: `translateY(${cardsY}px)`,
        }}
      >
        <div
          style={{
            borderRadius: 16,
            overflow: 'hidden',
            border: '1.5px solid rgba(255,255,255,0.14)',
            background: '#0c0c0e',
            boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
            height: 452,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 12,
          }}
        >
          <Img
            src={staticFile('textures/live/dark-tab4-robust-box.png')}
            style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
          />
        </div>
        <div
          style={{
            borderRadius: 16,
            overflow: 'hidden',
            border: '1.5px solid rgba(52,211,153,0.28)',
            background: '#111113',
            boxShadow: '0 24px 60px rgba(0,0,0,0.65)',
            height: 452,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 10,
          }}
        >
          <Img
            src={staticFile('textures/live/dark-tab4-validation-card.png')}
            style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
          />
        </div>
      </div>
    </AbsoluteFill>
  );
};
