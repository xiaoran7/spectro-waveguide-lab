// scripts/capture-spectrolab.mjs
// Captures real 2x full-page textures, 4x hi-res hero cutouts, and exact layout.json
// coordinates from the local SpectroLab v0.8.0 preview server (dark & light themes).
// Set CHROME_PATH / CHROME_USER_DATA_DIR / PREVIEW_URL via env vars if needed.

import puppeteer from 'puppeteer-core';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.PREVIEW_URL || 'http://127.0.0.1:4173';
const OUT_DIR = path.resolve(here, '../public/textures/live');
const LAYOUT_PATH = path.resolve(here, '../src/live-layout.json');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.dirname(LAYOUT_PATH), { recursive: true });

const resolveChromePath = () => {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
          path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
        ]
      : process.platform === 'darwin'
        ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error('Chrome executable not found; please set CHROME_PATH.');
  return found;
};

const CHROME_PATH = resolveChromePath();
const USER_DATA_DIR =
  process.env.CHROME_USER_DATA_DIR || path.join(os.tmpdir(), 'spectrolab-capture-profile');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME_PATH,
  userDataDir: USER_DATA_DIR,
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--window-size=1920,1080',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
  ],
});

const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 2 });

const consoleErrors = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(String(err)));

const settle = async (ms = 1100) => {
  await page.evaluate(() => document.fonts.ready);
  await sleep(ms);
};

const setThemeAndReload = async (scheme) => {
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate((s) => {
    localStorage.setItem('color-scheme', s);
  }, scheme);
  await page.reload({ waitUntil: 'networkidle0' });
  await settle(1500);
};

const clickByText = async (selector, textSubstr) => {
  const clicked = await page.evaluate(
    (sel, sub) => {
      const els = [...document.querySelectorAll(sel)];
      const match = els.find((e) => (e.textContent || '').trim().includes(sub));
      if (match) {
        match.click();
        return (match.textContent || '').trim();
      }
      return null;
    },
    selector,
    textSubstr,
  );
  if (!clicked) {
    console.warn(`[WARN] clickByText miss: ${selector} ~ "${textSubstr}"`);
  } else {
    console.log(`  clicked: "${clicked}"`);
  }
  return Boolean(clicked);
};

const setExpandedLayout = async (expanded) => {
  await page.evaluate((on) => {
    const id = '__capture_expand_style';
    const existing = document.getElementById(id);
    if (!on) {
      existing?.remove();
      return;
    }
    if (!existing) {
      const style = document.createElement('style');
      style.id = id;
      style.textContent = `
        .studio-shell { height: auto !important; overflow: visible !important; min-height: 1080px !important; }
        .studio-main { overflow: visible !important; height: auto !important; }
      `;
      document.head.appendChild(style);
    }
  }, expanded);
  await sleep(300);
};

const getBox = async (selector, index = 0) => {
  return page.evaluate(
    (sel, idx) => {
      const el = document.querySelectorAll(sel)[idx];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.x + window.scrollX),
        y: Math.round(r.y + window.scrollY),
        w: Math.round(r.width),
        h: Math.round(r.height),
      };
    },
    selector,
    index,
  );
};

const getAllBoxes = async (selector) => {
  return page.evaluate((sel) => {
    return [...document.querySelectorAll(sel)].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        x: Math.round(r.x + window.scrollX),
        y: Math.round(r.y + window.scrollY),
        w: Math.round(r.width),
        h: Math.round(r.height),
      };
    });
  }, selector);
};

const captureElement = async (selector, filename, { index = 0, scale = 2, omitBackground = false } = {}) => {
  const handles = await page.$$(selector);
  const el = handles[index];
  if (!el) {
    console.warn(`[WARN] element miss: ${selector}[${index}] for ${filename}`);
    return null;
  }
  if (scale !== 2) {
    await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: scale });
    await sleep(600);
  }
  const box = await getBox(selector, index);
  await el.screenshot({ path: path.join(OUT_DIR, filename), omitBackground });
  console.log(`  captured ${filename} (@${scale}x)`, box);
  if (scale !== 2) {
    await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 2 });
    await sleep(400);
  }
  return { file: filename, ...box };
};

const captureFullPage = async (filename) => {
  await setExpandedLayout(true);
  await sleep(450);
  const pageH = await page.evaluate(() => Math.max(1080, document.documentElement.scrollHeight));
  await page.screenshot({ path: path.join(OUT_DIR, filename), fullPage: true });
  console.log(`captured ${filename} (1920x${pageH} @2x)`);
  return pageH;
};

const captureViewport = async (filename) => {
  await setExpandedLayout(false);
  await sleep(300);
  await page.screenshot({ path: path.join(OUT_DIR, filename) });
  console.log(`captured ${filename} (1920x1080 @2x)`);
};

const layout = { pageW: 1920, dark: {}, light: {} };

// ============================================================================
// PART 1: DARK MODE CAPTURES (Cut A, Cut B theme target, Cut C)
// ============================================================================
console.log('\n=== DARK MODE ===');
await setThemeAndReload('dark');

// Tab 1: Default Mercury 3D Optical Bench
await captureViewport('dark-tab1-viewport.png');
const darkTab1Box = await getBox('section.panel', 0);
const darkNavCutout = await captureElement('header.studio-header', 'dark-nav.png', { scale: 2 });
const darkTab1Bench4x = await captureElement('section.panel', 'dark-tab1-bench-4x.png', { index: 0, scale: 4 });
const darkTab1FullH = await captureFullPage('dark-tab1-full.png');
const darkTab1BenchBoxFull = await getBox('section.panel', 0);
const darkTab1SpecCutout = await captureElement('section.panel', 'dark-tab1-spectrum.png', { index: 1, scale: 2 });
layout.dark.tab1 = {
  pageH: darkTab1FullH,
  viewportBench: darkTab1Box,
  benchFull: darkTab1BenchBoxFull,
  nav: darkNavCutout,
  bench4x: darkTab1Bench4x,
  spectrum: darkTab1SpecCutout,
};

// Tab 1 alternate cameras & modes (viewport locked)
await setExpandedLayout(false);
await clickByText('button', '俯视光路');
await settle(1500);
await captureViewport('dark-tab1-top.png');

await clickByText('button', '狭缝与光栅特写');
await settle(1500);
await captureViewport('dark-tab1-grating.png');

await clickByText('button', '3D 全景');
await settle(1200);
await clickByText('button.seg-btn', '吸收暗线');
await settle(1500);
await captureViewport('dark-tab1-absorb.png');

await clickByText('button.seg-btn', '多波长发射');
await settle(1000);
await clickByText('button.seg-btn', '2D 拖拽');
await settle(900);
await captureViewport('dark-tab1-2d.png');

// Tab 2: Resolution — BEFORE (unresolved default 600 lines/mm) vs AFTER (high-res Sodium D resolved)
await clickByText('nav button', '分辨能力');
await settle(1100);
await captureViewport('dark-tab2-before.png');

await clickByText('button', '钠双线高分辨预设');
await settle(1100);
await captureViewport('dark-tab2-after.png');
const darkTab2FullH = await captureFullPage('dark-tab2-full.png');
const darkTab2DoubletBox = await getBox('section.panel', 0);
const darkTab2PhaseCutout = await captureElement('section.panel', 'dark-tab2-phase.png', { index: 1, scale: 2 });
layout.dark.tab2 = {
  pageH: darkTab2FullH,
  doubletPanel: darkTab2DoubletBox,
  phasePanel: darkTab2PhaseCutout,
};

// Tab 3: Unknown Light Source Identifier (12% high noise + SG denoising)
await setExpandedLayout(false);
await clickByText('nav button', '未知识别');
await settle(1100);
// Click Reveal button so true vs predicted comparison shows cleanly
await clickByText('button', '揭晓真实标签');
await settle(700);
await captureViewport('dark-tab3-viewport.png');
const darkTab3FullH = await captureFullPage('dark-tab3-full.png');
const darkTab3SingleCutout = await captureElement('section.panel', 'dark-tab3-single.png', { index: 0, scale: 2 });
const darkTab3MatrixCutout = await captureElement('section.panel', 'dark-tab3-matrix.png', { index: 1, scale: 2 });
layout.dark.tab3 = {
  pageH: darkTab3FullH,
  singlePanel: darkTab3SingleCutout,
  matrixPanel: darkTab3MatrixCutout,
};

// Tab 4: Validation & Engineering Optimization (Radar Chart + Noise Robustness)
await setExpandedLayout(false);
await clickByText('nav button', '验证与优化');
await settle(1100);
// Scroll .studio-main to Section 2 Radar Chart for crisp 1920x1080 viewport & record exact radar circle center!
const radarCenter = await page.evaluate(() => {
  const main = document.querySelector('.studio-main');
  const canvases = [...document.querySelectorAll('canvas')];
  const radarCanvas = canvases[0];
  if (main && radarCanvas) {
    const rect = radarCanvas.getBoundingClientRect();
    const targetScroll = main.scrollTop + rect.top - 180;
    main.scrollTo({ top: Math.max(0, targetScroll), behavior: 'instant' });
  }
  return true;
});
await sleep(500);
const darkRadarCenter = await page.evaluate(() => {
  const radarCanvas = document.querySelectorAll('canvas')[0];
  if (!radarCanvas) return { cx: 480, cy: 500 };
  const r = radarCanvas.getBoundingClientRect();
  return {
    cx: Math.round(r.x + r.width / 2),
    cy: Math.round(r.y + r.height / 2),
    w: Math.round(r.width),
    h: Math.round(r.height),
  };
});
await captureViewport('dark-tab4-radar.png');
const darkTab4FullH = await captureFullPage('dark-tab4-full.png');
const darkTab4RadarCutout = await captureElement('section.panel', 'dark-tab4-radar-panel.png', { index: 1, scale: 2 });
// Capture noise robustness chart canvas wrapper
const darkRobustCutout = await page.evaluate(() => {
  const headings = [...document.querySelectorAll('h4, h3')];
  const h = headings.find((el) => (el.textContent || '').includes('噪声鲁棒性'));
  if (!h) return false;
  const card = h.closest('.panel, .card, div[style*="border"]') || h.parentElement?.parentElement;
  if (card) card.setAttribute('data-capture-robust', '1');
  return Boolean(card);
});
let darkTab4RobustCutout = null;
if (darkRobustCutout) {
  darkTab4RobustCutout = await captureElement('[data-capture-robust="1"]', 'dark-tab4-robust.png', { scale: 2 });
}
layout.dark.tab4 = {
  pageH: darkTab4FullH,
  radarCenter: darkRadarCenter,
  radarPanel: darkTab4RadarCutout,
  robustPanel: darkTab4RobustCutout,
};

// Tab 5: AR Smart Glasses Waveguide — Single Layer vs 3-Layer Exploded + RGB Laser (score 98/100!)
await setExpandedLayout(false);
await clickByText('nav button', 'AR 光波导');
await settle(1500);
// First capture single-layer BK7 1.52 + broadband LED (dramatic Before state: FOV 4.1°, score 32)
await clickByText('button', 'BK7 (1.52)');
await settle(1200);
await captureViewport('dark-tab5-single.png');

// Now upgrade to High-Index 1.80 + 3-Layer R/G/B + RGB Laser + 3-Layer Exploded View!
await clickByText('button', '高折 (1.80)');
await sleep(300);
await clickByText('button', '三层 R/G/B 分色');
await sleep(400);
await clickByText('button.choice-tile', 'RGB 激光');
await sleep(400);
await clickByText('button', '三层爆炸');
await settle(1800); // wait for 60fps spring explosion animation to settle completely!

await captureViewport('dark-tab5-exploded.png');
const darkTab53d4x = await captureElement('section.panel', 'dark-tab5-3d-4x.png', { index: 0, scale: 4 });
const darkTab5Metrics = await captureElement('.metric-strip', 'dark-tab5-metrics.png', { index: 0, scale: 2 });
const darkTab5Inspector = await captureElement('aside.inspector', 'dark-tab5-inspector.png', { index: 0, scale: 2 });
const darkTab5FullH = await captureFullPage('dark-tab5-exploded-full.png');
const darkTab5Hud4x = await captureElement('section.panel', 'dark-tab5-hud-4x.png', { index: 1, scale: 4 });
const darkTab5FullBoxes = {
  header: await getBox('header.studio-header', 0),
  metrics: await getBox('.metric-strip', 0),
  ar3dPanel: await getBox('section.panel', 0),
  hudPanel: await getBox('section.panel', 1),
  inspector: await getBox('aside.inspector', 0),
};
layout.dark.tab5 = {
  pageH: darkTab5FullH,
  ar3d4x: darkTab53d4x,
  hud4x: darkTab5Hud4x,
  metrics: darkTab5Metrics,
  inspector: darkTab5Inspector,
  fullBoxes: darkTab5FullBoxes,
};

// ============================================================================
// PART 2: LIGHT MODE CAPTURES (Cut B — Porcelain Studio Precision)
// ============================================================================
console.log('\n=== LIGHT MODE ===');
await setThemeAndReload('light');

// Tab 1: Light Porcelain clean viewport + formula popover open + absorption mode
await captureViewport('light-tab1-clean.png');
const lightTab1Bench4x = await captureElement('section.panel', 'light-tab1-bench-4x.png', { index: 0, scale: 4 });

// Click `?` help button on "理论分辨本领 R" to capture real live formula popover!
await page.evaluate(() => {
  const btns = [...document.querySelectorAll('.help-trigger')];
  if (btns[1]) btns[1].click();
});
await sleep(500);
await captureViewport('light-tab1-formula-view.png');
const lightFormulaCutout = await captureElement('.rx-popover-content', 'light-tab1-formula.png', { scale: 2, omitBackground: true });
// Close popover
await page.keyboard.press('Escape');
await sleep(250);

// Switch to Absorption Dark Lines (exact same layout as dark-tab1-absorb.png for ThemeSweepToggle!)
await clickByText('button.seg-btn', '吸收暗线');
await settle(1500);
await captureViewport('light-tab1-absorb.png');

const lightTab1FullH = await captureFullPage('light-tab1-full.png');
layout.light.tab1 = {
  pageH: lightTab1FullH,
  bench4x: lightTab1Bench4x,
  formula: lightFormulaCutout,
};

// Tab 2: Light Porcelain Resolution Phase Map cutout (for CardFlipReveal Card 1)
await setExpandedLayout(false);
await clickByText('nav button', '分辨能力');
await settle(900);
await clickByText('button', '钠双线高分辨预设');
await settle(900);
await setExpandedLayout(true);
await sleep(400);
const lightTab2Phase = await captureElement('section.panel', 'light-tab2-phase.png', { index: 1, scale: 2 });
layout.light.tab2 = { phasePanel: lightTab2Phase };

// Tab 4: Light Porcelain Analytical Validation full page + 8 table row bboxes (for RowEmbed) + Radar & Robust cutouts
await setExpandedLayout(false);
await clickByText('nav button', '验证与优化');
await settle(1100);
const lightTab4FullH = await captureFullPage('light-tab4-validation-full.png');
const lightValRows = await getAllBoxes('table.data-table tbody tr');
// First 8 rows belong to Section 1 Analytical Validation table!
const valRows8 = lightValRows.slice(0, 8);
const lightRadarCard = await captureElement('section.panel', 'light-tab4-radar-card.png', { index: 1, scale: 2 });
const lightRobustFlag = await page.evaluate(() => {
  const headings = [...document.querySelectorAll('h4, h3')];
  const h = headings.find((el) => (el.textContent || '').includes('噪声鲁棒性'));
  if (!h) return false;
  const card = h.closest('.panel, .card, div[style*="border"]') || h.parentElement?.parentElement;
  if (card) card.setAttribute('data-capture-robust-light', '1');
  return Boolean(card);
});
let lightRobustCard = null;
if (lightRobustFlag) {
  lightRobustCard = await captureElement('[data-capture-robust-light="1"]', 'light-tab4-robust-card.png', { scale: 2 });
}
layout.light.tab4 = {
  pageH: lightTab4FullH,
  validationRows: valRows8,
  radarCard: lightRadarCard,
  robustCard: lightRobustCard,
};

// Tab 5: Light Porcelain AR Waveguide 3-Layer Exploded + Eye-Box HUD (for CraneRiseReveal)
await setExpandedLayout(false);
await clickByText('nav button', 'AR 光波导');
await settle(1400);
await clickByText('button', '高折 (1.80)');
await sleep(300);
await clickByText('button', '三层 R/G/B 分色');
await sleep(400);
await clickByText('button.choice-tile', 'RGB 激光');
await sleep(400);
await clickByText('button', '三层爆炸');
await settle(1800);

const lightTab5FullH = await captureFullPage('light-tab5-exploded-full.png');
const lightTab5Hud4x = await captureElement('section.panel', 'light-tab5-hud-4x.png', { index: 1, scale: 4 });
const lightTab5ArBox = await getBox('section.panel', 0);
const lightTab5HudBox = await getBox('section.panel', 1);
layout.light.tab5 = {
  pageH: lightTab5FullH,
  ar3dBox: lightTab5ArBox,
  hudBox: lightTab5HudBox,
  hud4x: lightTab5Hud4x,
};

fs.writeFileSync(LAYOUT_PATH, JSON.stringify(layout, null, 2));
console.log('\nWrote layout JSON to:', LAYOUT_PATH);
console.log('Console/Page errors during capture:', consoleErrors.length);
if (consoleErrors.length) console.log(consoleErrors);

await browser.close();
