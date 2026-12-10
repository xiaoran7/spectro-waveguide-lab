# Changelog

All notable changes to this project will be documented in this file.

## [0.6.0] - 2026-12-10

### Added
- Built real-time **Three.js WebGL 3D Virtual Laboratories** with 360° OrbitControls, preset cameras, and instant 3D/2D switching:
  - **3D Optical Bench (`Spectrometer3DCanvas.tsx`)**: anodized optical breadboard, variable 3D entrance slit jaws, biconvex glass collimator, diffraction grating, quartz absorption cell, movable rail observation screen with live physical spectrum CanvasTexture, and additive 3D colored diffraction beams.
  - **3D AR Smart Glasses Waveguide (`Waveguide3DCanvas.tsx`)**: 3D titanium glasses frame, single-layer vs 3-layer stacked transparent glass waveguide plates, surface relief grating patches, tilting micro-projector, 3D internal TIR zigzag beams, multi-point EPE out-coupling rays, and schematic human eyeball.
- Centralized optical constants and real glass **Cauchy wavelength dispersion $n(\lambda)$** in `src/data/opticalCatalog.ts`.
- Replaced static oral-defense questions with dynamic live-config perturbation generator (`buildDefenseChallengeSet`).
- Added dynamic add/remove spectral lines (wavelength + intensity) in custom mixed spectrum mode and fixed 2D double-slit rays to follow exact physical $\Delta x = \lambda L/d$ spacing.

## [0.5.0] - 2026-12-10

### Changed
- Modernized the entire `entries/v1/` component stack and visual design language:
  - Replaced legacy native `<input type="range">`, `<select>`, `<input type="checkbox">`, and ad-hoc tooltips with **Radix UI Primitives** (`@radix-ui/react-slider`, `select`, `switch`, `popover`) and **`lucide-react`** iconography.
  - Redesigned into a cohesive **Neutral Zinc Studio** aesthetic (monochrome high-contrast surfaces paired with `#0c0c0e` neutral darkroom optical viewports so physical 380–780 nm spectra and lasers remain the sole color focus).
  - Replaced the left sidebar + multi-box KPI cards with a **centered studio top segmented bar**, **frameless hairline metric ribbon**, and **right-hand Figma/Spline-style Inspector** across all 5 labs.
  - Lifted AR waveguide state to `App.tsx` so user adjustments persist across tab switches.

## [0.4.0] - 2026-12-10

### Added
- Upgraded `entries/v1/` (`SpectroLab`) to full delivery-grade interactive quality:
  - **Direct-manipulation 2D Optical Bench (`OpticalBenchCanvas.tsx`)**: drag entrance slit width, movable observation screen rail ($L$), and blue detector window directly on canvas, with subtle toggleable photon stream motion and bidirectional spectrum-to-ray hover highlighting.
  - **Absorption Spectroscopy (`absorptionAndPhoto.ts`)**: Kirchhoff dark-line spectra (Solar Fraunhofer, Sodium vapor, Hydrogen cloud, Chlorophyll) plus dual-source overlay comparison on the main bench.
  - **2D Interactive Resolution Phase Map (`ResolutionView.tsx`)**: click/drag working point across groove density $g$ × slit width $w_s$ to cross resolved/marginal/unresolved boundaries live.
  - **Smartphone + CD Photo Spectrum Calibrator (`PhotoCalibratorPanel.tsx`)**: upload real spectrometer strip photos or load simulated Mercury/Hydrogen/Neon captures, drag A/B wavelength calibration cursors, and feed extracted spectra straight into the identification engine.
  - **AR Eye-Box Retinal HUD Preview (`EyeBoxHudCanvas.tsx`)**: physics-driven first-person AR smart-glasses view clipping R/G/B channels to true TIR FOV windows with chromatic dispersion shift, linewidth blur, rainbow glare, draggable $\theta_i$ handle, and multi-point EPE out-coupling rays.
  - **Oral-Defense Predict-and-Verify Drill (`predictChallenge.ts`)** & **Report-Ready PNG Export** (with title, units, and exact conditions).
- Expanded Vitest physics verification suite to 16 automated tests covering absorption dips, photo calibration identification, Eye-Box HUD quality delta, and defense drills.

### Fixed
- Fixed 4-column KPI layout wrap (`3+1`), tab-switch scroll reset, canvas drag text selection, waveguide refractive-index slider step alignment (`1.46–2.66`, step `0.02`), duplicate peak label in evidence strings, photo marker pill overlap, and narrow-viewport nav scrollbar polish.

## [0.3.0] - 2026-12-10

### Added
- Built complete Entry v1 prototype in `entries/v1/` (Tanner):
  - Pure physics engine (`grating.ts`, `spectrometer.ts`, `identifier.ts`, `validation.ts`, `waveguide.ts`, `wavelengthColor.ts`) and 7-source NIST-curated + analytical reference library (`spectraDb.ts`) plus unknown-class Cd/Li rejection sources.
  - 5 full interactive lab views: Spectrometer Bench (multi-wavelength, finite-N monochromatic, double-slit), Resolution Lab (4 doublets + L-distance trap comparison), Unknown Spectrum Blind Identifier (single + batch trials + CSV), Analytical Validation & Engineering Optimization (8 theory checks + 4 engineering presets), and AR Diffractive Waveguide Lab (TIR zigzag tracing, RGB FOV windows, rainbow effect, single vs 3-layer architecture).
  - 12-test Vitest verification suite and `vite-plugin-singlefile` offline HTML build.
- Logged end-to-end QA findings and fixes (detector window alignment across tabs, 3-layer waveguide visual separation, narrow-viewport table caption layout) in `docs/AI_USAGE_LOG.md`.

## [0.2.0] - 2026-12-10

### Changed
- Reorganized repository into a 4-way parallel prototype ("horse-race") layout:
  - Added independent prototype folders `entries/v1/` through `entries/v4/` (tech-stack agnostic).
  - Moved the preconfigured Vite + React + TypeScript + Vitest scaffold into `starter/` as an optional template.
  - Added `final/` for the selected/merged submission build.
  - Updated `docs/TEAM_PLAN.md`, `README.md`, `AGENTS.md`, and `.gitignore` (with Python ignore rules).

## [0.1.1] - 2026-12-10

### Added
- Added a clean blank team assignment template (`docs/TEAM_PLAN.md`).
- Structured modular directories across `src/physics/{waveguide,identifier}`, `src/data`, `src/features/{spectrometer,resolution,identifier,optimization,waveguide}`, `src/components`, `src/utils`, `experiments/{data,charts,physical}`, and `report/`.
- Extracted shared cross-module physics contracts into `src/physics/types.ts`.

### Changed
- Simplified `AGENTS.md` and directory READMEs to remove preset role assignments and excess rules.

## [0.1.0] - 2026-12-10

### Added
- Initialized Vite + React 19 + TypeScript + Vitest repository scaffold with `vite-plugin-singlefile` offline delivery build mode.
- Added initial pure physics solver (`src/physics/grating.ts`) covering double-slit fringe spacing, normal-incidence grating diffraction, theoretical resolving power $R = |m|N$, and AR diffractive waveguide oblique coupling / TIR trapping criteria.
- Added automated analytical verification tests (`tests/grating.test.ts`).
- Added project specification (`docs/PHYSICS_SPEC.md`), AI verification log template (`docs/AI_USAGE_LOG.md`), and repository engineering rules (`AGENTS.md`).
