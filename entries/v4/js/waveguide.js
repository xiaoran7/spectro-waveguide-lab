/* 单层平面波导，空气侧 n=1；角度从法线起算，波长与周期均用 nm。 */
(function (global) {
  'use strict';
  const S = global.SPEC = global.SPEC || {};
  const rad = Math.PI / 180;
  const channels = [{ name: '蓝', nm: 450 }, { name: '绿', nm: 532 }, { name: '红', nm: 635 }];
  const angle = s => Math.asin(Math.max(-1, Math.min(1, s))) / rad;
  function solve({ period, index, order, incidence, ambient }) {
    if (![period, index, incidence, ambient].every(Number.isFinite) || period <= 0 || index <= 1 || ![1, -1].includes(order) || Math.max(Math.abs(incidence), Math.abs(ambient)) > 90) throw new RangeError('波导参数超出范围');
    const rows = channels.map(({ name, nm }) => {
      const shift = order * nm / period;
      const q = Math.sin(incidence * rad) + shift;
      const state = Math.abs(q) >= index ? '截止' : Math.abs(q) <= 1 ? '漏出' : '导通';
      // ±1 级的反向分支不可能满足全反射：导通时 q 与级次同号。
      const limits = [order - shift, order * index - shift].sort((a, b) => a - b);
      const lo = angle(limits[0]), hi = angle(limits[1]);
      // 环境光从空气入射，直接透射衍射到空气，与波导内传播是两条独立光路。
      const air = Math.sin(ambient * rad) + shift;
      return { name, nm, state, theta: state === '截止' ? null : angle(q / index), lo, hi,
        exit: Math.abs(air) < 1 ? angle(air) : null };
    });
    const lo = Math.max(...rows.map(r => r.lo)), hi = Math.min(...rows.map(r => r.hi));
    return { rows, lo, hi, fov: Math.max(0, hi - lo), critical: angle(1 / index) };
  }
  S.waveguide = { solve };
})(typeof window !== 'undefined' ? window : globalThis);
