/**
 * Physically motivated 380–780 nm visible spectrum to sRGB color converter.
 * Based on Dan Bruton's piecewise spectral approximation with visual edge roll-off
 * and sRGB gamma compression (gamma = 0.80 for clear optical-bench rendering).
 */

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export function wavelengthToRgb(wavelengthNm: number, intensity = 1): RgbColor {
  const wl = wavelengthNm;
  let r = 0;
  let g = 0;
  let b = 0;

  if (wl >= 380 && wl < 440) {
    r = -(wl - 440) / (440 - 380);
    g = 0;
    b = 1;
  } else if (wl >= 440 && wl < 490) {
    r = 0;
    g = (wl - 440) / (490 - 440);
    b = 1;
  } else if (wl >= 490 && wl < 510) {
    r = 0;
    g = 1;
    b = -(wl - 510) / (510 - 490);
  } else if (wl >= 510 && wl < 580) {
    r = (wl - 510) / (580 - 510);
    g = 1;
    b = 0;
  } else if (wl >= 580 && wl < 645) {
    r = 1;
    g = -(wl - 645) / (645 - 580);
    b = 0;
  } else if (wl >= 645 && wl <= 780) {
    r = 1;
    g = 0;
    b = 0;
  }

  let factor = 0;
  if (wl >= 380 && wl < 420) {
    factor = 0.3 + (0.7 * (wl - 380)) / (420 - 380);
  } else if (wl >= 420 && wl <= 700) {
    factor = 1.0;
  } else if (wl > 700 && wl <= 780) {
    factor = 0.3 + (0.7 * (780 - wl)) / (780 - 700);
  }

  const clampedIntensity = Math.max(0, Math.min(1, intensity));
  const gamma = 0.8;
  const scale = (channel: number) =>
    channel <= 0 ? 0 : Math.round(255 * Math.pow(channel * factor * clampedIntensity, gamma));

  return {
    r: scale(r),
    g: scale(g),
    b: scale(b)
  };
}

export function wavelengthToCss(wavelengthNm: number, alpha = 1, intensity = 1): string {
  const { r, g, b } = wavelengthToRgb(wavelengthNm, intensity);
  if (alpha >= 0.999) {
    return `rgb(${r}, ${g}, ${b})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}
