import { describe, expect, it } from "vitest";
import {
  computeGratingLinePosition,
  computeWaveguideCoupling,
  doubleSlitFringeSpacingMm,
  theoreticalResolvingPower
} from "../src/physics/grating";

describe("Core Spectrometer & Diffractive Waveguide Physics", () => {
  it("computes double-slit fringe spacing accurately (Delta x = lambda * L / d)", () => {
    // lambda = 500 nm, d = 0.5 mm, L = 1000 mm => Delta x = 1.0 mm
    const spacing = doubleSlitFringeSpacingMm(500, 0.5, 1000);
    expect(spacing).toBeCloseTo(1.0, 6);
  });

  it("computes normal-incidence grating diffraction angle and screen position", () => {
    // 600 lines/mm => d = 1666.6667 nm; lambda = 500 nm, m = 1 => sin(theta) = 0.3
    const res = computeGratingLinePosition(500, 1, 600, 200);
    expect(res.valid).toBe(true);
    expect(res.sinTheta).toBeCloseTo(0.3, 6);
    expect(res.thetaDeg).toBeCloseTo(17.457603, 5);
    expect(res.screenPositionMm).toBeCloseTo(200 * Math.tan(Math.asin(0.3)), 6);
  });

  it("rejects evanescent orders where |m * lambda / d| >= 1", () => {
    // 1000 lines/mm => d = 1000 nm; lambda = 600 nm, m = 2 => sin(theta) = 1.2
    const res = computeGratingLinePosition(600, 2, 1000, 200);
    expect(res.valid).toBe(false);
    expect(res.screenPositionMm).toBeNull();
  });

  it("computes theoretical resolving power R = |m| * N for sodium D-line check", () => {
    // Sodium D doublet ~589.0 / 589.6 nm needs R >= 589.3 / 0.6 ~= 982.2
    // 600 lines/mm * 2 mm = 1200 grooves => R(m=1) = 1200 > 982.2
    const R = theoreticalResolvingPower(1, 600, 2);
    expect(R).toBe(1200);
  });

  it("checks AR diffractive waveguide TIR trapping condition", () => {
    // n2 = 1.8 (critical angle ~33.75 deg), period d = 420 nm, lambda = 532 nm (green), m = 1, normal incidence
    // sin(theta_out) = (532 / 420) / 1.8 = 0.7037 > 1/1.8 (0.5556) => trapped by TIR
    const res = computeWaveguideCoupling(532, 1, 420, 1.8, 0);
    expect(res.diffracted).toBe(true);
    expect(res.trappedByTir).toBe(true);
    expect(res.thetaDeg).toBeCloseTo(44.725, 2);
  });
});
