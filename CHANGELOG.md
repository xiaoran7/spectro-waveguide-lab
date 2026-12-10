# Changelog

All notable changes to this project will be documented in this file.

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
