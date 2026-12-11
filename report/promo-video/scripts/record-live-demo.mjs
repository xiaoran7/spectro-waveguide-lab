// scripts/record-live-demo.mjs
// Records 5 genuine, butter-smooth 1920x1080 @ 30fps live interactive chapters of SpectroLab v0.8.0
// using deterministic rAF stepping (2x 16.67ms ticks per 30fps video frame = true 60Hz physics feel!)
// piped straight into ffmpeg H.264 (CRF 15).
// Also emits src/cutD/live-demo-events.json with exact frame counts & click/drag markers.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(import.meta.dirname, '..');
const VIDEO_DIR = path.join(ROOT, 'public', 'video');
const EVENTS_PATH = path.join(ROOT, 'src', 'cutD', 'live-demo-events.json');
fs.mkdirSync(VIDEO_DIR, { recursive: true });
fs.mkdirSync(path.dirname(EVENTS_PATH), { recursive: true });

const BASE = process.env.PREVIEW_URL || 'http://127.0.0.1:4177';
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
const CHROME = resolveChromePath();
const USER_DATA_DIR =
  process.env.CHROME_USER_DATA_DIR || path.join(os.tmpdir(), 'spectrolab-live-demo-profile');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

class ChapterRecorder {
  constructor(page, cdp, outMp4, name) {
    this.page = page;
    this.cdp = cdp;
    this.name = name;
    this.outMp4 = outMp4;
    this.frameCount = 0;
    this.events = [];
    this.cursor = { x: 960, y: 540 };
    this.ff = spawn(
      'ffmpeg',
      [
        '-y',
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'image2pipe',
        '-framerate',
        '30',
        '-c:v',
        'mjpeg',
        '-i',
        'pipe:0',
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-crf',
        '15',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        outMp4,
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    );
    this.ffDone = new Promise((resolve, reject) => {
      this.ff.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
      this.ff.on('error', reject);
    });
  }

  logEvent(type, note, extra = {}) {
    this.events.push({ frame: this.frameCount, type, note, ...extra });
  }

  async stepAndCapture(count = 1) {
    for (let i = 0; i < count; i++) {
      await this.page.evaluate(() => {
        if (window.__tick) window.__tick(2);
      });
      const { data } = await this.cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 92,
      });
      const buf = Buffer.from(data, 'base64');
      if (!this.ff.stdin.write(buf)) {
        await new Promise((r) => this.ff.stdin.once('drain', r));
      }
      this.frameCount++;
    }
  }

  async setCursor(x, y, visible = true) {
    this.cursor = { x, y };
    await this.page.evaluate(
      (cx, cy, vis) => {
        if (window.__setCursor) window.__setCursor(cx, cy, vis);
      },
      x,
      y,
      visible,
    );
  }

  async moveTo(tx, ty, frames = 18) {
    const sx = this.cursor.x;
    const sy = this.cursor.y;
    for (let i = 1; i <= frames; i++) {
      const e = easeInOutCubic(i / frames);
      const nx = sx + (tx - sx) * e;
      const ny = sy + (ty - sy) * e;
      await this.setCursor(nx, ny, true);
      await this.page.mouse.move(nx, ny);
      await this.stepAndCapture(1);
    }
  }

  async clickAt(x, y, note, moveFrames = 16, holdAfter = 10) {
    await this.moveTo(x, y, moveFrames);
    await this.page.evaluate((cx, cy) => {
      if (window.__pulseClick) window.__pulseClick(cx, cy);
    }, x, y);
    this.logEvent('click', note, { x: Math.round(x), y: Math.round(y) });
    await this.page.mouse.down();
    await this.stepAndCapture(2);
    await this.page.mouse.up();
    await this.stepAndCapture(holdAfter);
  }

  async findButtonCenter(selector, textSubstr, exact = false) {
    const pt = await this.page.evaluate(
      (sel, sub, isExact) => {
        const els = [...document.querySelectorAll(sel)];
        const match = els.find((el) => {
          const txt = (el.textContent || '').trim();
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          return isExact ? txt === sub : txt.includes(sub);
        });
        if (!match) return null;
        const r = match.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, text: (match.textContent || '').trim() };
      },
      selector,
      textSubstr,
      exact,
    );
    if (!pt) throw new Error(`[${this.name}] Button not found: ${selector} ~ "${textSubstr}"`);
    return pt;
  }

  async clickButton(selector, textSubstr, note, moveFrames = 16, holdAfter = 14, exact = false) {
    const pt = await this.findButtonCenter(selector, textSubstr, exact);
    await this.clickAt(pt.x, pt.y, note || pt.text, moveFrames, holdAfter);
    return pt;
  }

  async clickSwitch(labelSubstr, note, moveFrames = 16, holdAfter = 14) {
    const pt = await this.page.evaluate((sub) => {
      const sws = [...document.querySelectorAll('button[role="switch"]')];
      const sw = sws.find((s) => {
        const box = s.closest('label, .switch-row, .row-between, div');
        return box && (box.textContent || '').includes(sub);
      });
      if (!sw) return null;
      const r = sw.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, checked: sw.getAttribute('aria-checked') };
    }, labelSubstr);
    if (!pt) throw new Error(`[${this.name}] Switch not found: "${labelSubstr}"`);
    await this.clickAt(pt.x, pt.y, note || labelSubstr, moveFrames, holdAfter);
    return pt;
  }

  async dragSlider(labelSubstr, targetVal, dragFrames = 60, note = '') {
    const info = await this.page.evaluate((sub) => {
      const fields = [...document.querySelectorAll('.slider-field')];
      const field = fields.find((f) => (f.querySelector('.slider-label')?.textContent || '').includes(sub));
      if (!field) return null;
      const track = field.querySelector('.rx-slider-track');
      const thumb = field.querySelector('[role="slider"]');
      if (!track || !thumb) return null;
      const tr = track.getBoundingClientRect();
      const thr = thumb.getBoundingClientRect();
      return {
        trackLeft: tr.left,
        trackWidth: tr.width,
        trackY: tr.top + tr.height / 2,
        thumbX: thr.left + thr.width / 2,
        thumbY: thr.top + thr.height / 2,
        min: parseFloat(thumb.getAttribute('aria-valuemin') || '0'),
        max: parseFloat(thumb.getAttribute('aria-valuemax') || '100'),
        now: parseFloat(thumb.getAttribute('aria-valuenow') || '0'),
      };
    }, labelSubstr);
    if (!info) throw new Error(`[${this.name}] Slider not found: "${labelSubstr}"`);

    const frac = Math.max(0, Math.min(1, (targetVal - info.min) / (info.max - info.min)));
    const targetX = info.trackLeft + frac * info.trackWidth;
    const y = info.trackY;

    await this.moveTo(info.thumbX, info.thumbY, 16);
    await this.page.evaluate((cx, cy) => {
      if (window.__pulseClick) window.__pulseClick(cx, cy);
    }, info.thumbX, info.thumbY);
    this.logEvent('drag_start', note || `${labelSubstr} -> ${targetVal}`, {
      from: info.now,
      to: targetVal,
    });
    await this.page.mouse.down();
    await this.stepAndCapture(2);
    for (let i = 1; i <= dragFrames; i++) {
      const e = easeInOutCubic(i / dragFrames);
      const nx = info.thumbX + (targetX - info.thumbX) * e;
      await this.setCursor(nx, y, true);
      await this.page.mouse.move(nx, y);
      await this.stepAndCapture(1);
    }
    await this.page.mouse.up();
    this.logEvent('drag_end', note || `${labelSubstr} = ${targetVal}`);
    await this.stepAndCapture(6);
  }

  async smoothScroll(targetY, frames = 32, note = '') {
    const startY = await this.page.evaluate(() => {
      const el = document.querySelector('.studio-main') || document.scrollingElement;
      return el ? el.scrollTop : 0;
    });
    this.logEvent('scroll', note || `scroll -> ${targetY}`);
    for (let i = 1; i <= frames; i++) {
      const e = easeInOutCubic(i / frames);
      const y = startY + (targetY - startY) * e;
      await this.page.evaluate((ny) => {
        const el = document.querySelector('.studio-main') || document.scrollingElement;
        if (el) el.scrollTop = ny;
      }, y);
      await this.stepAndCapture(1);
    }
  }

  async finish() {
    this.ff.stdin.end();
    await this.ffDone;
    console.log(`  [${this.name}] recorded ${this.frameCount} frames (${(this.frameCount / 30).toFixed(2)}s) -> ${path.basename(this.outMp4)}`);
    return {
      name: this.name,
      file: `video/${path.basename(this.outMp4)}`,
      frames: this.frameCount,
      durationSec: Number((this.frameCount / 30).toFixed(3)),
      events: this.events,
    };
  }
}

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  userDataDir: USER_DATA_DIR,
  defaultViewport: { width: 1920, height: 1080, deviceScaleFactor: 1 },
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

const installShimsAndCursor = async (page) => {
  await page.evaluateOnNewDocument(() => {
    const nativeRaf = window.requestAnimationFrame.bind(window);
    const nativeCancel = window.cancelAnimationFrame.bind(window);
    let nextId = 1;
    let manual = false;
    let virtualNow = performance.now();
    const queue = new Map();

    window.__setManualRaf = (on) => {
      manual = on;
      if (on) {
        virtualNow = performance.now();
      } else {
        const entries = [...queue.entries()];
        queue.clear();
        for (const [, cb] of entries) nativeRaf(cb);
      }
    };

    window.requestAnimationFrame = (cb) => {
      if (!manual) return nativeRaf(cb);
      const id = nextId++;
      queue.set(id, cb);
      return id;
    };

    window.cancelAnimationFrame = (id) => {
      if (queue.has(id)) queue.delete(id);
      else nativeCancel(id);
    };

    window.__tick = (steps = 2) => {
      for (let s = 0; s < steps; s++) {
        virtualNow += 1000 / 60;
        const entries = [...queue.entries()];
        queue.clear();
        for (const [, cb] of entries) {
          try {
            cb(virtualNow);
          } catch (_) {
            // ignore cancelled callbacks
          }
        }
      }
    };
  });
};

const injectVisualCursor = async (page) => {
  await page.evaluate(() => {
    if (document.getElementById('__demo_cursor_root')) return;
    const style = document.createElement('style');
    style.textContent = `
      * { cursor: none !important; }
      #__demo_cursor_root {
        position: fixed; left: 0; top: 0; width: 0; height: 0;
        z-index: 2147483647; pointer-events: none;
      }
      #__demo_cursor_arrow {
        position: fixed; left: 0; top: 0; width: 30px; height: 30px;
        transform: translate(-3px, -2px);
        filter: drop-shadow(0 3px 6px rgba(0,0,0,0.65));
        transition: opacity 0.15s ease;
      }
      .__demo_ripple {
        position: fixed; width: 38px; height: 38px; margin-left: -19px; margin-top: -19px;
        border-radius: 50%; border: 2.5px solid rgba(56, 189, 248, 0.95);
        background: rgba(56, 189, 248, 0.18);
        pointer-events: none;
        animation: __demoRippleAnim 0.42s cubic-bezier(0.2, 0.8, 0.2, 1) forwards;
      }
      @keyframes __demoRippleAnim {
        0%   { transform: scale(0.35); opacity: 0.95; }
        100% { transform: scale(1.65); opacity: 0; }
      }
    `;
    document.head.appendChild(style);
    const root = document.createElement('div');
    root.id = '__demo_cursor_root';
    root.innerHTML = `
      <svg id="__demo_cursor_arrow" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M4.5 2.5L22.5 14.2L14.2 15.8L10.3 23.8L4.5 2.5Z" fill="#ffffff" stroke="#09090b" stroke-width="2.1" stroke-linejoin="round"/>
      </svg>
    `;
    document.body.appendChild(root);

    const arrow = document.getElementById('__demo_cursor_arrow');
    window.__setCursor = (x, y, vis = true) => {
      if (!arrow) return;
      arrow.style.left = `${x}px`;
      arrow.style.top = `${y}px`;
      arrow.style.opacity = vis ? '1' : '0';
    };
    window.__pulseClick = (x, y) => {
      const r = document.createElement('div');
      r.className = '__demo_ripple';
      r.style.left = `${x}px`;
      r.style.top = `${y}px`;
      root.appendChild(r);
      setTimeout(() => r.remove(), 500);
    };
  });
};

const openFreshDarkApp = async (page) => {
  await page.evaluate(() => window.__setManualRaf && window.__setManualRaf(false));
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate(() => localStorage.setItem('color-scheme', 'dark'));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.evaluate(() => document.fonts.ready);
  await sleep(1400);
  await injectVisualCursor(page);
};

const manifest = { fps: 30, width: 1920, height: 1080, chapters: [] };

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  await installShimsAndCursor(page);

  // =========================================================================
  // CHAPTER 1: Tab 1 光谱实验台 (Real 3D bench slider drag + camera + formula + absorption curtain)
  // =========================================================================
  console.log('Recording Chapter 1: Tab 1 Optical Bench...');
  await openFreshDarkApp(page);
  await page.evaluate(() => window.__setManualRaf(true));
  {
    const rec = new ChapterRecorder(page, await page.createCDPSession(), path.join(VIDEO_DIR, 'live_ch1_bench.mp4'), 'ch1_bench');
    await rec.setCursor(920, 480, false);
    // Establish full Mercury Lamp 3D bench + spectrum (54f = 1.8s)
    await rec.stepAndCapture(54);
    await rec.setCursor(920, 480, true);

    // Drag grating density g: 600 -> 960 lines/mm (live 3D beam fan-out & spectrum spread!)
    await rec.dragSlider('刻线密度 g', 960, 66, 'g: 600 -> 960 条/mm');
    await rec.stepAndCapture(24);

    // Drag screen distance L: 200 -> 260 mm (live 3D observation screen slides along rail!)
    await rec.dragSlider('观察屏距离 L', 260, 52, 'L: 200 -> 260 mm');
    await rec.stepAndCapture(20);

    // Switch 3D camera to 俯视光路 -> hold -> back to 3D 全景
    await rec.clickButton('main button', '俯视光路', '3D camera top view', 16, 48, true);
    await rec.clickButton('main button', '3D 全景', '3D camera orbit view', 14, 34, true);

    // Open live formula popover (?) next to 理论分辨本领 R -> read 48f -> close
    const helpPt = await page.evaluate(() => {
      const btn = document.querySelectorAll('.help-btn')[1];
      if (!btn) return null;
      const r = btn.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    if (helpPt) {
      await rec.clickAt(helpPt.x, helpPt.y, 'open formula popover', 14, 52);
      await rec.clickAt(helpPt.x, helpPt.y, 'close formula popover', 4, 12);
    }

    // Click 吸收暗线 -> live Fraunhofer continuous rainbow absorption curtain + dark dips!
    await rec.clickButton('main button', '吸收暗线', 'switch Fraunhofer absorption', 18, 72, true);

    // Smoothly hover across spectrum band to show interactive cursor tracking
    await rec.moveTo(560, 960, 18);
    await rec.moveTo(920, 960, 28);
    await rec.stepAndCapture(16);

    manifest.chapters.push(await rec.finish());
  }

  // =========================================================================
  // CHAPTER 2: Tab 2 分辨能力 (Real Sodium D Doublet splitting + 2D Rayleigh Phase Map drag!)
  // =========================================================================
  console.log('Recording Chapter 2: Tab 2 Sodium D Resolution & Phase Map...');
  await openFreshDarkApp(page);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('header button, nav button')].find((e) => (e.textContent || '').includes('分辨能力'));
    if (b) b.click();
  });
  await sleep(900);
  await page.evaluate(() => window.__setManualRaf(true));
  {
    const rec = new ChapterRecorder(page, await page.createCDPSession(), path.join(VIDEO_DIR, 'live_ch2_resolution.mp4'), 'ch2_resolution');
    await rec.setCursor(760, 460, false);
    // Establish initial unresolved sodium D doublet (600 lines/mm, dip 5.2%, red zone)
    await rec.stepAndCapture(56);
    await rec.setCursor(760, 460, true);

    // Drag grating density g: 600 -> 900 lines/mm -> watch lambda1 & lambda2 pull apart!
    await rec.dragSlider('刻线密度 g', 900, 64, 'g: 600 -> 900 条/mm');
    await rec.stepAndCapture(24);

    // Click 钠双线高分辨预设 -> snaps cleanly into green resolved zone (R=10800, dip 100%)
    await rec.clickButton('main button', '钠双线高分辨预设', 'apply sodium-D high-res preset', 18, 56, true);

    // Directly drag crosshair on 2D Rayleigh Phase Map: green -> red unresolved -> back into green resolved!
    const phaseBox = await page.evaluate(() => {
      const canvases = [...document.querySelectorAll('main canvas')];
      const ph = canvases[1];
      if (!ph) return null;
      const r = ph.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    });
    if (phaseBox) {
      // Current green resolved point: g=900 (~85.7% across plot), slit=0.05 (~top of plot)
      const plotL = phaseBox.left + phaseBox.width * (72 / 860);
      const plotW = phaseBox.width * ((860 - 96) / 860);
      const plotT = phaseBox.top + phaseBox.height * (16 / 238);
      const plotH = phaseBox.height * ((238 - 62) / 238);

      const xGreen = plotL + plotW * ((900 - 300) / 700);
      const yGreen = plotT + plotH * 0.03;
      const xRed = plotL + plotW * ((540 - 300) / 700);
      const yRed = plotT + plotH * 0.42;

      await rec.moveTo(xGreen, yGreen, 18);
      rec.logEvent('drag_start', '2D phase map live drag');
      await page.mouse.down();
      await rec.stepAndCapture(2);
      // Drag down-left into red unresolved zone (watch twin peaks merge live!)
      for (let i = 1; i <= 42; i++) {
        const e = easeInOutCubic(i / 42);
        const nx = xGreen + (xRed - xGreen) * e;
        const ny = yGreen + (yRed - yGreen) * e;
        await rec.setCursor(nx, ny, true);
        await page.mouse.move(nx, ny);
        await rec.stepAndCapture(1);
      }
      await rec.stepAndCapture(22); // pause briefly so audience sees merged peaks!
      // Drag back up-right across white Rayleigh boundary into green resolved zone!
      for (let i = 1; i <= 48; i++) {
        const e = easeInOutCubic(i / 48);
        const nx = xRed + (xGreen - xRed) * e;
        const ny = yRed + (yGreen - yRed) * e;
        await rec.setCursor(nx, ny, true);
        await page.mouse.move(nx, ny);
        await rec.stepAndCapture(1);
      }
      await page.mouse.up();
      rec.logEvent('drag_end', '2D phase map resolved');
    }

    // Crisp settled hold reading R=10800 & 波谷下陷 100%
    await rec.stepAndCapture(52);
    manifest.chapters.push(await rec.finish());
  }

  // =========================================================================
  // CHAPTER 3: Tab 3 未知光源识别 (12% noise -> SG OFF drop -> SG ON jump -> reveal ground truth!)
  // =========================================================================
  console.log('Recording Chapter 3: Tab 3 High-Noise Blind Test & SG Denoising...');
  await openFreshDarkApp(page);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('header button, nav button')].find((e) => (e.textContent || '').includes('未知识别'));
    if (b) b.click();
  });
  await sleep(900);
  // Pre-set 最大标定偏移 to 0.00 mm so noise sweep cleanly isolates Gaussian white noise
  const shiftPt = await page.evaluate(() => {
    const f = [...document.querySelectorAll('.slider-field')].find((el) =>
      (el.querySelector('.slider-label')?.textContent || '').includes('最大标定偏移'),
    );
    const tr = f?.querySelector('.rx-slider-track')?.getBoundingClientRect();
    return tr ? { x: tr.left + 1, y: tr.top + tr.height / 2 } : null;
  });
  if (shiftPt) {
    await page.mouse.click(shiftPt.x, shiftPt.y);
    await sleep(300);
  }
  await page.evaluate(() => window.__setManualRaf(true));
  {
    const rec = new ChapterRecorder(page, await page.createCDPSession(), path.join(VIDEO_DIR, 'live_ch3_identifier.mp4'), 'ch3_identifier');
    await rec.setCursor(760, 420, false);
    // Clean low-noise blind test initial establish (46f = 1.5s)
    await rec.stepAndCapture(46);
    await rec.setCursor(760, 420, true);

    // Drag 高斯白噪声 slider 2.0% -> 9.5% (0.02 -> 0.095, watch static noise flood the spectrum!)
    await rec.dragSlider('高斯白噪声', 0.095, 56, 'noise: 2% -> 9.5%');
    await rec.stepAndCapture(18);

    // Toggle 5点 Savitzky-Golay 降噪 OFF -> watch accuracy drop to 60.0% & curve turn jagged!
    await rec.clickSwitch('Savitzky-Golay', 'SG denoising OFF', 18, 66);

    // Toggle 5点 Savitzky-Golay 降噪 ON -> watch curve smooth out & accuracy jump to 100.0%!
    await rec.clickSwitch('Savitzky-Golay', 'SG denoising ON', 10, 62);

    // Click 揭晓真实标签 to show hidden ground truth match!
    await rec.clickButton('main button', '揭晓真实标签', 'reveal blind truth', 20, 56, false);

    // Click 抽取下一组盲盒 + reveal once more to prove live blind testing
    await rec.clickButton('main button', '抽取下一组盲盒', 'draw next blind sample', 18, 42, false);
    await rec.clickButton('main button', '揭晓真实标签', 'reveal 2nd blind truth', 16, 48, false);

    manifest.chapters.push(await rec.finish());
  }

  // =========================================================================
  // CHAPTER 4: Tab 4 理论验证与优化 (8-row <0.5% table -> 4-axis radar switch -> inverse solver drag!)
  // =========================================================================
  console.log('Recording Chapter 4: Tab 4 Validation, Radar & Inverse Solver...');
  await openFreshDarkApp(page);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('header button, nav button')].find((e) => (e.textContent || '').includes('验证与优化'));
    if (b) b.click();
  });
  await sleep(900);
  await page.evaluate(() => window.__setManualRaf(true));
  {
    const rec = new ChapterRecorder(page, await page.createCDPSession(), path.join(VIDEO_DIR, 'live_ch4_validation.mp4'), 'ch4_validation');
    await rec.setCursor(960, 380, false);
    // Clean steady reading view of 8-row analytical validation table (all 0.0000%, PASS!)
    await rec.stepAndCapture(96);
    await rec.setCursor(960, 380, true);

    // Smooth scroll down to Section 2: 4-Axis Engineering Radar Chart
    const radarScrollY = await page.evaluate(() => {
      const scroller = document.querySelector('.studio-main');
      const sec = [...document.querySelectorAll('section.panel')][1];
      if (!scroller || !sec) return 680;
      return Math.max(0, sec.offsetTop - 24);
    });
    await rec.smoothScroll(radarScrollY, 36, 'scroll to radar chart');
    await rec.stepAndCapture(24);

    // Click through 3 radar schemes beside the radar chart so polygon visibly highlights each trade-off!
    const radarBtns = await page.evaluate(() => {
      const sec = [...document.querySelectorAll('section.panel')][1];
      if (!sec) return [];
      const btns = [...sec.querySelectorAll('button')].filter((b) => (b.textContent || '').includes('方案'));
      return btns.slice(0, 3).map((b) => {
        const r = b.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, txt: (b.textContent || '').trim().slice(0, 16) };
      });
    });
    for (const rb of radarBtns) {
      await rec.clickAt(rb.x, rb.y, `radar ${rb.txt}`, 14, 30);
    }

    // Smooth scroll down to Task 1 Inverse Geometry Solver & Noise Robustness Chart
    const solverScrollY = await page.evaluate(() => {
      const h4 = [...document.querySelectorAll('h4')].find((el) => (el.textContent || '').includes('逆向求解器'));
      const card = h4?.closest('.two-col');
      if (!card) return 1480;
      return Math.max(0, card.offsetTop - 90);
    });
    await rec.smoothScroll(solverScrollY, 38, 'scroll to inverse solver & noise robustness');
    await rec.stepAndCapture(20);

    // Drag 限定腔体屏距 L: 180 -> 260 mm -> live recalculation of optimal g & dispersion!
    await rec.dragSlider('限定腔体屏距 L', 260, 56, 'inverse L: 180 -> 260 mm');
    await rec.stepAndCapture(36);

    manifest.chapters.push(await rec.finish());
  }

  // =========================================================================
  // CHAPTER 5: Tab 5 AR 衍射光波导 (Single-layer BK7 LED -> 3-Layer High-n RGB Laser Exploded -> TIR top view -> Eye-Box HUD live theta drag!)
  // =========================================================================
  console.log('Recording Chapter 5: Tab 5 AR Diffraction Waveguide & Eye-Box HUD...');
  await openFreshDarkApp(page);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('header button, nav button')].find((e) => (e.textContent || '').includes('AR 光波导'));
    if (b) b.click();
  });
  await sleep(1100);
  // Pre-set clean baseline: 单层固定周期 + BK7 (1.52) + 宽带 LED (FOV ~4.1°, score ~32/100) BEFORE recording starts!
  await page.evaluate(() => {
    const clickTxt = (t) => {
      const b = [...document.querySelectorAll('main button')].find((e) => (e.textContent || '').trim() === t);
      if (b) b.click();
    };
    clickTxt('单层固定周期');
    clickTxt('BK7 (1.52)');
    clickTxt('宽带 LED');
  });
  await sleep(900);
  await page.evaluate(() => window.__setManualRaf(true));
  {
    const rec = new ChapterRecorder(page, await page.createCDPSession(), path.join(VIDEO_DIR, 'live_ch5_waveguide.mp4'), 'ch5_waveguide');
    await rec.setCursor(920, 480, false);
    // Establish single-layer BK7 + broadband LED baseline (cramped FOV 4.1°, low score!)
    await rec.stepAndCapture(64);
    await rec.setCursor(920, 480, true);

    // Upgrade step by step: 三层 R/G/B 分色 -> 高折 (1.80) -> RGB 激光 -> 三层爆炸展开!
    await rec.clickButton('main button', '三层 R/G/B 分色', 'enable 3-layer RGB waveguide', 16, 26, true);
    await rec.clickButton('main button', '高折 (1.80)', 'high-index n2=1.80', 12, 24, true);
    await rec.clickButton('main button', 'RGB 激光', 'narrowband RGB laser', 14, 28, true);
    await rec.clickButton('main button', '三层爆炸展开', 'explode 3 waveguide layers', 18, 54, false);

    // Smooth 3D camera glide to 俯视全内反射 -> hold -> back to AR 眼镜全景
    await rec.clickButton('main button', '俯视全内反射', '3D top-down TIR view', 16, 58, true);
    await rec.clickButton('main button', 'AR 眼镜全景', '3D AR glasses overview', 14, 40, true);

    // Scroll down smoothly so BOTH 3D AR glasses & Eye-Box HUD (46.2°, 98/100) are framed together!
    await rec.smoothScroll(275, 34, 'scroll to show 3D AR + Eye-Box HUD');
    await rec.stepAndCapture(24);

    // Drag 入射视场角 θᵢ: 0° -> +16° -> -12° -> 0° (live 3D TIR bounces + Eye-Box HUD shift!)
    await rec.dragSlider('入射视场角 θᵢ', 16, 44, 'theta_i: 0 -> +16 deg');
    await rec.stepAndCapture(12);
    await rec.dragSlider('入射视场角 θᵢ', -12, 48, 'theta_i: +16 -> -12 deg');
    await rec.stepAndCapture(12);
    await rec.dragSlider('入射视场角 θᵢ', 0, 36, 'theta_i: -12 -> 0 deg');

    // Calm final settle hold on 46.2° & 98/100
    await rec.stepAndCapture(48);
    manifest.chapters.push(await rec.finish());
  }

  manifest.totalLiveFrames = manifest.chapters.reduce((a, c) => a + c.frames, 0);
  manifest.totalLiveSec = Number((manifest.totalLiveFrames / 30).toFixed(2));
  fs.writeFileSync(EVENTS_PATH, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`\nALL 5 LIVE CHAPTERS RECORDED: ${manifest.totalLiveFrames}f (${manifest.totalLiveSec}s) -> ${EVENTS_PATH}`);
} finally {
  await browser.close();
}
