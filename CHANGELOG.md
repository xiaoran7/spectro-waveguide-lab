# Changelog

All notable changes to this project will be documented in this file.

## [0.1.1] - 2026-12-10

### Added
- Added 5-person team collaboration plan (`docs/TEAM_PLAN.md`) with relaxed guidelines and clear folder ownership.
- Structured modular directories across `src/physics/{waveguide,identifier}`, `src/data`, `src/features/{spectrometer,resolution,identifier,optimization,waveguide}`, `src/components`, `src/utils`, `experiments/{data,charts,physical}`, and `report/`.
- Extracted shared cross-module physics contracts into `src/physics/types.ts`.

### Changed
- Relaxed `AGENTS.md` to lightweight team-friendly guidelines focused on core physics fidelity, public repo privacy, and green builds.

## [0.1.0] - 2026-12-10

### Added
- Initialized Vite + React 19 + TypeScript + Vitest repository scaffold with `vite-plugin-singlefile` offline delivery build mode.
- Added initial pure physics solver (`src/physics/grating.ts`) covering double-slit fringe spacing, normal-incidence grating diffraction, theoretical resolving power $R = |m|N$, and AR diffractive waveguide oblique coupling / TIR trapping criteria.
- Added automated analytical verification tests (`tests/grating.test.ts`).
- Added project specification (`docs/PHYSICS_SPEC.md`), AI verification log template (`docs/AI_USAGE_LOG.md`), and repository engineering rules (`AGENTS.md`).
