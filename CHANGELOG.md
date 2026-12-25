# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Fixed & Improved (2026-12-25 Round 6 PR Review Integration: `#47`)
- **`entries/v2` 持久 3D 场景与 RAF 导出原子性 (`#47`)**：将 `entries/v2/index.html` 的 3D 光具座与 AR 光波导改为持久化场景对象与 `InstancedMesh`/光束对象池复用，输入滑块经 `requestAnimationFrame` 合批渲染；补齐 `flushRender()`、`renderedParams` 不可变参数快照与按钮重委派，彻底消除 RAF 间隔内导出陈旧采样或盲测 `rows=null` 异常，新增 2 组无浏览器 RAF 间隔回归测试（`physics.test.cjs` 12/12 通过）。

### Fixed & Improved (2026-12-25 Round 5 PR Review Integration: `#41`, `#42`, `#43`, `#44`)
- **`entries/v1` 物理输入守卫 (`#41`)**：为 `grating.ts`、`spectrometer.ts`、`waveguide.ts` 及 Eye-Box HUD 派生指标补齐非有限/非正/溢出参数校验（`RangeError` 与安全边界回退），同步补齐物理单元测试。
- **`entries/v1` 3D 视口隐藏标注无障碍同步 (`#42`)**：为 3D 场景 `.scene-pin` 隐藏态同步设置 `hidden`/`disabled`/`tabIndex=-1`/`aria-hidden="true"` 与 CSS `display: none`，隐藏聚焦标注时将焦点恢复至 `.accessible-canvas-interactive` 并补齐单测。
- **`entries/v1` 切换按钮与选项卡语义统一 (`#43`)**：抽取共享 `ChoiceTileButton` / `OptionCardButton` 补齐 `aria-pressed` 语义，为 3D 工具栏、雷达图系列锁定按钮与场景标注补齐 `aria-pressed`/`aria-expanded` 并新增回归测试。
- **`entries/v4` 底部引导栏防遮挡与焦点保持 (`#44`)**：新增 `--guide-bar-clearance` 底部留白与 `scroll-padding-bottom` 避免底部引导栏遮挡控件，修复主页面按 `Escape` 关闭引导栏时的焦点偏移，同步更新单文件产物与回归验证。

- **v3 CI & 文档同步**：将 `#33` 新增的 `node entries/v3/checks/check_web_state.mjs` 接入 `.github/workflows/ci.yml`（`verify-v3`）并同步 `AGENTS.md` 本地验证命令。

### Fixed & Improved (2026-12-25 Round 4 PR Review Integration: `#36`, `#37`, `#38`)
- **`entries/v2` 光学辅助域保护 (`#38`)**：为 `coupling`、`traceWaveguide`、`gratingScan`、`orderRows`、`visibleCoverage` 补齐零厚度、反射步数上限（`maxWaveguideSteps=2000`）与非正/非有限定义域守卫，修复波导结果表 `null` 角度隐式转换与降序 `resolve` 像素间隔并补充回归测试。
- **`entries/v3` 接口载荷校验与几何波长保留 (`#37`)**：为 `server.py`、`physics.py`、`advanced.py`、`research.py` 补齐 `parameters`/`options`/标定结构类型校验与严格 `custom` 自定义谱线校验，拒绝小数 `degree`/`seed` 截断，重复标定时保留并校验元素级 `geometric_wavelength_nm`，补齐单元与 HTTP 回归校验。
- **`entries/v4` 负级次反演与输入范围守卫 (`#36`)**：修复 `lambdaAtY` 负级次波长反演与符号错配负波长问题，为 `doubleSlit`/`gratingScreen` 补齐非正/非有限参数 `RangeError` 守卫，同步重建 `entries/v4/光栅光谱分析虚拟实验室-单文件.html` 并新增第 18 组验证用例。

### Fixed & Improved (2026-12-25 PR Review Integration)
- **CI & Engineering**: 新增四条目并行 CI 工作流（`entries/v1`–`v4`）并同步 `AGENTS.md` 本地验证命令（`#30`）；修复 `entries/v1` 与 `entries/v4` 可达性对比度、导航与控件语义（`#31`）。
- **`entries/v1` 3D 与界面重构**: 抽离共享 `CanvasOverlayToolbar`、`ScenePopoverCloseButton`、`useSyncedCanvasTexture` 与 `useWebGLViewportResize` 清理重复代码（`#29`、`#34`）；清理 3D 视口标题与图例重复冗余（`#25`）；修复 Tab 2/Tab 3 控件溢出与移动端表格横向滚动提示（`#28`）。
- **`entries/v3` Python 光谱仪**: 隔离未知样本盲测真值避免静态网页侧泄露、修复控件可见性与结果刷新状态并新增 `entries/v3/checks/check_web_state.mjs` 状态验证（`#33`）；收口单文件脚本结构并补齐可滚动表格辅助属性（`#28`）。
- **`entries/v4` 单文件实验室**: 修复主画布高 DPI 缩放、暗盒图例与窄屏布局（`#27`）；统一重构 `entries/v4/src/app.js` 重复 UI/图表辅助逻辑并重新生成 `entries/v4/光栅光谱分析虚拟实验室-单文件.html`（`#32`，完整涵盖 `#26`）。

### Added
- Add an independent standard-library Python + HTML/Canvas spectrometer under `entries/v3/`.
- Include isolated theory checks, finite-aperture local response, pixel integration, curve-based doublet analysis, convergence studies, constrained design, CSV calibration and reproducible synthetic recognition studies.
- Add unified experiment history and CSV/JSON/PNG/ZIP exports, runnable checks and explicit model/validation limits.
- Keep AR waveguide extension out of this entry's current scope; do not replace other entries or the final selection.

### Changed
- Remove the privileged auto-merge workflow. Team changes now go through native GitHub review before a maintainer merges them.

## [0.9.0] - 2026-12-11

### Added
- **Remotion Demo & Promo Video Production Suite (`report/promo-video/`)**:
  - Added deterministic 30fps live browser interaction recorder (`scripts/record-live-demo.mjs`), 2x/4x UI asset capture pipeline (`scripts/capture-spectrolab.mjs`), and procedural serene ambient audio generator (`scripts/make-ambient-bed.py`) with cross-platform environment-variable Chrome resolution.
  - Added **`CutD-LiveDemo`** (`src/cutD/CutDMain.tsx`): 96-second restrained live-interaction walkthrough covering all 5 SpectroLab tabs (3D optical bench slider & absorption curtain, sodium D doublet & 2D Rayleigh phase-map live drag, 9.5% noise Savitzky-Golay `60% → 100%` blind-test toggle, 8-row `< 0.5%` validation + 4-axis radar + inverse solver, and single-layer BK7 LED → 3-layer RGB exploded AR waveguide & Eye-Box HUD live $\theta_i$ control).
  - Added 3 stylized promo compositions (**`CutA-DarkroomKeynote`**, **`CutB-StudioPrecision`**, **`CutC-BeatSyncShowcase`**) with dual BGM / SFX-only (`props-nobgm.json`) rendering support and clean `.gitignore` rules keeping large media binaries out of Git.

## [0.8.0] - 2026-12-10

### Added
- **Bespoke Optical SVG Emblem & Phosphor Duotone Iconography**:
  - Created custom optical prism-dispersion SVG brand emblem (`BrandMark.tsx`) and migrated 100% of icons across the app from `lucide-react` to `@phosphor-icons/react` (`duotone` weight), removing unused `lucide-react`.
  - Added spring-animated top navigation indicator (`layoutId="studio-nav-pill"`) and snappy view/popover transitions via `motion/react` (`MotionConfig reducedMotion="user"`).
- **Physics Principle & Live-Formula Popover System (`HelpTip.tsx`, `FormulaMath.tsx`)**:
  - Upgraded `?` tooltips into textbook-grade floating physics cards displaying formatted equations (stacked fractions, square roots, subscripts/superscripts with zero external font dependencies for offline singlefile builds), live substituted numerical evaluations (`实时数值代入`), and physical applicability boundaries (`适用条件与边界`) right beside every KPI metric, chart, and 3D hardware control.
- **Direct In-Scene 3D Manipulation & Spring Animations**:
  - **3D Optical Bench (`Spectrometer3DCanvas.tsx`)**: Added WebGL raycasting direct drag on the 3D observation screen rail ($L$) and entrance slit micrometer ($w_s$), world-projected floating hardware pins (`光源 / 狭缝 / 光栅 / 观测屏`), anchored in-scene glass quick-controllers right beside clicked 3D devices, and smooth damped camera preset transitions.
  - **3D AR Waveguide (`Waveguide3DCanvas.tsx`)**: Added direct 3D drag on the Micro-LED projector ($\theta_i$), world-projected pins (`微光机 / 波导镜片 / 全息虚像`), anchored in-scene quick-controllers, and smooth spring-animated Z separation for `三层爆炸展开` moving each R/G/B glass slab together with its internal TIR rays.
- **Performance Optimizations**:
  - Reused shared unit cylinder/sphere geometries in `threeStudio.ts` (`sharedGeo`) to eliminate GC stutter during live 3D/slider dragging, added on-demand idle WebGL rendering when paused, and offscreen-cached the `56 × 28` 2D resolution phase map + Rayleigh contour in `ResolutionView.tsx`.
- **Beyond-Spec Task 4 Enhancements**:
  - Added adaptive **5-point quadratic Savitzky-Golay polynomial denoising + soft noise gating** (`smoothSpectrumSavitzkyGolay` & `computeSnrDb`) in Tab 3 with live SNR dB readout and dashed raw vs colored denoised overlay.
  - Added **Task 1 Analytical 380–780 nm Inverse Spectrometer Geometry Solver** (`solveVisibleSpectrometerGeometry`), **5-Level Noise Robustness Sweep Chart** (`NoiseRobustnessChart.tsx`), and **One-Click Markdown Experiment Summary Export** (`downloadMarkdownFile`) in Tab 4.
- Expanded Vitest physics verification suite to **21 automated tests**.

## [0.7.0] - 2026-12-10

### Added
- **Cinema-Grade 3D Optical Rendering (`src/features/three/threeStudio.ts`)**:
  - Added studio IBL reflections (`RoomEnvironment` + `PMREMGenerator`) and HDR selective laser glow (`EffectComposer` with `HalfFloatType` render target + `UnrealBloomPass` threshold `> 1.0`, so only optical laser cores & emitters glow while brushed steel rails and glass slabs stay crisp).
  - Added procedural PBR textures: anodized M6 optical breadboard with engraved millimeter ruler, iridescent holographic diffraction grating, and detailed radial-fiber human iris.
- **Industrial-Grade 3D Optical Bench (`Spectrometer3DCanvas.tsx`)**:
  - Upgraded to Thorlabs-style optical hardware: twin dovetail stainless rails, 7-fin cooling lamp house, rotating knurled micrometer entrance slit, lathe-turned biconvex glass collimator with brass retaining ring, rotary holographic grating stage, and high-resolution movable observation screen.
  - Added a toggleable **128-slice exact radiating 3D volumetric dispersion curtain** (`色散光幕：开/关`) following the exact grating equation, carving straight dark Fraunhofer absorption corridors in 3D space during absorption mode.
- **Ergonomic 3D AR Smart Glasses (`Waveguide3DCanvas.tsx`)**:
  - Modeled beveled dual-lens ergonomic AR smart glasses with curved `TubeGeometry` temple arms, metal hinges, silicone nose pads, brushed-titanium micro-LED projector, detailed radial-iris eyeball, and a live **3D floating holographic AR HUD plane + FOV frustum cone** (`空间虚像屏`).
  - Added **3-Layer Exploded View** (`三层爆炸展开`) separating R/G/B glass waveguide plates along Z with color-coded edges and independent per-layer TIR zigzag beams.
- **Publication-Grade 2D Scientific Visualizations**:
  - **Tab 1 (`SpectrometerView.tsx`)**: Per-column true 380–780 nm spectral gradient waterfall fill, two-tier anti-overlap auto peak callout tags, explicit physical axis titles, and interactive floating dark-glass probe cards across all 4 modes.
  - **Tab 2 (`ResolutionView.tsx`)**: Exact physical linear-superposition decomposition of doublet components ($\lambda_1$ and $\lambda_2$ dashed profiles summing strictly to total intensity), valley-dip contrast callout, and crisp white Rayleigh critical contour curve ($\text{FWHM} = \Delta\lambda$) + live hover readout on the 2D `g × wₛ` phase map.
  - **Tab 3 (`IdentifierView.tsx`)**: Top unknown darkroom spectral fingerprint strip, spectral waterfall fill, and interactive color-coded batch blind-test matrix tiles (known hit / unknown rejection / miss).
  - **Tab 4 (`EngineeringRadarChart.tsx`)**: Interactive 4-axis engineering trade-off radar chart (Visible Coverage, Resolution, Throughput, Compactness) with click-to-lock highlighting and PNG export.
- Expanded Vitest physics verification suite to **18 automated tests** (added exact doublet component linear superposition check).

### Fixed
- Fixed `clearThreeGroup` texture disposal to protect persistent shared textures (`srgTex`) from premature disposal on parameter updates.
- Fixed `WaveguideView.tsx` duplicate `wgViewportRef` assignment so 3D PNG export captures the waveguide viewport accurately.
- Fixed micro-LED projector `lookAt` nozzle orientation and 3D absorption screen grating-equation mapping alignment.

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
