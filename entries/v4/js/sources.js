/* ============================================================
   光谱数据库与颜色工具
   数据说明：
   - 氢、钠、汞的特征谱线波长参考 NIST Atomic Spectra Database
     (https://physics.nist.gov/asd)，取常用可见谱线并作四舍五入。
   - 白炽灯为 2856 K 普朗克黑体辐射近似。
   - 白光 LED、荧光灯为教学近似模型（非实测光谱）。
   - 相对强度为归一化示意值，任意单位。
   ============================================================ */
(function (global) {
  'use strict';

  const S = global.SPEC = global.SPEC || {};

  const VIS_MIN = 380;
  const VIS_MAX = 780;

  function gaussianPeak(nm, center, fwhm, amp) {
    const s = fwhm / 2.354820045;
    const d = (nm - center) / s;
    return amp * Math.exp(-0.5 * d * d);
  }

  function planckRaw(lambdaNm, T) {
    const c2 = 1.438776877e7; // nm·K
    const x = c2 / (lambdaNm * T);
    return 1 / (Math.pow(lambdaNm, 5) * Math.expm1(x));
  }

  function normalizedContinuum(fn) {
    let max = 0;
    for (let l = VIS_MIN; l <= VIS_MAX; l += 0.5) max = Math.max(max, fn(l));
    const m = max > 0 ? max : 1;
    return function (l) { return fn(l) / m; };
  }

  const planck2856 = normalizedContinuum(function (l) { return planckRaw(l, 2856); });

  const SOURCES = [
    {
      id: 'hydrogen',
      name: '氢放电管',
      kind: 'line',
      note: '巴尔末系特征谱线（NIST ASD）',
      lines: [
        { nm: 656.28, I: 100 },
        { nm: 486.13, I: 38 },
        { nm: 434.05, I: 18 },
        { nm: 410.17, I: 10 },
        { nm: 397.01, I: 6 }
      ]
    },
    {
      id: 'sodium',
      name: '钠蒸气灯',
      kind: 'line',
      note: '钠 D 双线 589.0 / 589.6 nm（NIST ASD）',
      lines: [
        { nm: 589.00, I: 100 },
        { nm: 589.59, I: 95 },
        { nm: 568.82, I: 8 },
        { nm: 615.42, I: 6 }
      ]
    },
    {
      id: 'mercury',
      name: '汞灯',
      kind: 'line',
      note: '汞特征谱线（NIST ASD）',
      lines: [
        { nm: 404.66, I: 38 },
        { nm: 435.84, I: 85 },
        { nm: 546.07, I: 100 },
        { nm: 576.96, I: 58 },
        { nm: 579.07, I: 52 }
      ]
    },
    {
      id: 'incandescent',
      name: '白炽灯（2856 K）',
      kind: 'continuum',
      note: '普朗克黑体辐射近似',
      lines: [],
      continuum: planck2856
    },
    {
      id: 'white_led',
      name: '白光 LED',
      kind: 'mixed',
      note: '蓝光泵浦 + 荧光粉宽带（教学近似）',
      lines: [
        { nm: 452.0, I: 55 }
      ],
      continuum: function (l) {
        return 0.34 * gaussianPeak(l, 560, 130, 1) + 0.04;
      }
    },
    {
      id: 'fluorescent',
      name: '荧光灯',
      kind: 'mixed',
      note: '汞谱线 + 荧光粉发射带（教学近似）',
      lines: [
        { nm: 404.66, I: 55 },
        { nm: 435.84, I: 75 },
        { nm: 546.07, I: 100 },
        { nm: 576.96, I: 40 },
        { nm: 579.07, I: 36 }
      ],
      continuum: function (l) {
        return 0.10 * gaussianPeak(l, 485, 28, 1) + 0.16 * gaussianPeak(l, 611, 34, 1);
      }
    }
  ];

  const SOURCE_MAP = {};
  SOURCES.forEach(function (s) { SOURCE_MAP[s.id] = s; });

  function getSource(id) {
    return SOURCE_MAP[id] || null;
  }

  function cloneSource(src) {
    const out = {
      id: src.id,
      name: src.name,
      kind: src.kind,
      note: src.note,
      lines: (src.lines || []).map(function (l) {
        return { nm: l.nm, I: l.I };
      })
    };
    if (typeof src.continuum === 'function') out.continuum = src.continuum;
    return out;
  }

  function makeCustom(lines) {
    return {
      id: 'custom',
      name: '自定义光源',
      kind: 'mixed',
      note: '用户自定义谱线',
      lines: (lines || []).map(function (l) {
        return { nm: Number(l.nm), I: Number(l.I) };
      }).filter(function (l) {
        return l.nm >= 350 && l.nm <= 1100 && l.I > 0 && l.I <= 1000;
      })
    };
  }

  /* 可见光波长近似 RGB（gamma 校正后） */
  function wavelengthToRGB(nm) {
    let r = 0, g = 0, b = 0;
    if (nm >= 380 && nm < 440) {
      r = -(nm - 440) / 60; b = 1;
    } else if (nm >= 440 && nm < 490) {
      g = (nm - 440) / 50; b = 1;
    } else if (nm >= 490 && nm < 510) {
      g = 1; b = -(nm - 510) / 20;
    } else if (nm >= 510 && nm < 580) {
      r = (nm - 510) / 70; g = 1;
    } else if (nm >= 580 && nm < 645) {
      r = 1; g = -(nm - 645) / 65;
    } else if (nm >= 645 && nm <= 780) {
      r = 1;
    }
    let f = 1;
    if (nm >= 380 && nm < 420) f = 0.3 + 0.7 * (nm - 380) / 40;
    else if (nm > 700 && nm <= 780) f = 0.3 + 0.7 * (780 - nm) / 80;
    const gamma = 0.85;
    return {
      r: Math.round(255 * Math.pow(Math.max(0, r * f), gamma)),
      g: Math.round(255 * Math.pow(Math.max(0, g * f), gamma)),
      b: Math.round(255 * Math.pow(Math.max(0, b * f), gamma))
    };
  }

  S.sources = {
    VIS_MIN: VIS_MIN,
    VIS_MAX: VIS_MAX,
    ALL: SOURCES,
    get: getSource,
    clone: cloneSource,
    makeCustom: makeCustom,
    planck: planck2856,
    gaussianPeak: gaussianPeak,
    wavelengthToRGB: wavelengthToRGB
  };
})(typeof window !== 'undefined' ? window : globalThis);
