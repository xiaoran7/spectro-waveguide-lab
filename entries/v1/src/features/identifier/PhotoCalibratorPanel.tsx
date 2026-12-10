import { useEffect, useMemo, useRef, useState } from "react";
import { HelpTip } from "../../components/HelpTip";
import { DownloadIcon } from "../../components/LabIcons";
import { REFERENCE_SOURCES } from "../../data/spectraDb";
import {
  calibratedStripToDetectorSamples,
  calibratePixelStripToSamples,
  generateSimulatedPhotoStrip
} from "../../physics/absorptionAndPhoto";
import { identifyUnknownSpectrum } from "../../physics/identifier";
import { downloadCsv } from "../../physics/validation";
import { wavelengthToCss } from "../../physics/wavelengthColor";
import type { SpectrometerConfig } from "../../physics/types";

interface PhotoCalibratorPanelProps {
  idConfig: SpectrometerConfig;
}

const DEMO_PHOTO_SOURCES = [
  { id: "mercury", label: "模拟实拍：高压汞灯 (Hg)" },
  { id: "hydrogen", label: "模拟实拍：氢灯巴尔末系 (H)" },
  { id: "neon", label: "模拟实拍：氖气放电灯 (Ne)" }
] as const;

export function PhotoCalibratorPanel({ idConfig }: PhotoCalibratorPanelProps) {
  const [demoSourceId, setDemoSourceId] = useState<string>("mercury");
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [photoWidth, setPhotoWidth] = useState<number>(600);
  const [rowLuminance, setRowLuminance] = useState<number[]>([]);

  // Two draggable pixel-to-wavelength calibration markers
  const [calAx, setCalAx] = useState<number>(121);
  const [calAWl, setCalAWl] = useState<number>(435.83);
  const [calBx, setCalBx] = useState<number>(280);
  const [calBWl, setCalBWl] = useState<number>(546.07);
  const [dragMarker, setDragMarker] = useState<"A" | "B" | null>(null);

  const photoCanvasRef = useRef<HTMLCanvasElement>(null);
  const curveCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load built-in simulated smartphone+CD strip photo when uploadedUrl is null
  useEffect(() => {
    if (uploadedUrl) {
      return;
    }
    const src = REFERENCE_SOURCES.find((s) => s.id === demoSourceId) ?? REFERENCE_SOURCES[2];
    const sim = generateSimulatedPhotoStrip(src, 600, 120, 2026);
    setPhotoWidth(sim.width);
    setCalAx(sim.trueCalA.pixelX);
    setCalAWl(Number(sim.trueCalA.wavelengthNm.toFixed(2)));
    setCalBx(sim.trueCalB.pixelX);
    setCalBWl(Number(sim.trueCalB.wavelengthNm.toFixed(2)));

    // Extract central 40% luminance profile
    const lum = new Array<number>(sim.width).fill(0);
    const y0 = Math.floor(sim.height * 0.3);
    const y1 = Math.floor(sim.height * 0.7);
    for (let x = 0; x < sim.width; x++) {
      let sum = 0;
      for (let y = y0; y < y1; y++) {
        const off = (y * sim.width + x) * 4;
        sum += 0.299 * sim.rgba[off] + 0.587 * sim.rgba[off + 1] + 0.114 * sim.rgba[off + 2];
      }
      lum[x] = sum / Math.max(1, y1 - y0);
    }
    setRowLuminance(lum);

    const canvas = photoCanvasRef.current;
    if (canvas) {
      canvas.width = sim.width;
      canvas.height = sim.height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        const imgData = ctx.createImageData(sim.width, sim.height);
        imgData.data.set(sim.rgba);
        ctx.putImageData(imgData, 0, 0);
      }
    }
  }, [demoSourceId, uploadedUrl]);

  // Load user-uploaded smartphone spectral photo
  const handleUploadFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const targetW = 600;
      const targetH = 120;
      const offscreen = document.createElement("canvas");
      offscreen.width = targetW;
      offscreen.height = targetH;
      const octx = offscreen.getContext("2d");
      if (octx) {
        octx.drawImage(img, 0, 0, targetW, targetH);
        const data = octx.getImageData(0, 0, targetW, targetH).data;
        const lum = new Array<number>(targetW).fill(0);
        const y0 = Math.floor(targetH * 0.3);
        const y1 = Math.floor(targetH * 0.7);
        for (let x = 0; x < targetW; x++) {
          let sum = 0;
          for (let y = y0; y < y1; y++) {
            const off = (y * targetW + x) * 4;
            sum += 0.299 * data[off] + 0.587 * data[off + 1] + 0.114 * data[off + 2];
          }
          lum[x] = sum / Math.max(1, y1 - y0);
        }
        setPhotoWidth(targetW);
        setRowLuminance(lum);
        setCalAx(140);
        setCalBx(380);
        setUploadedUrl(url);

        const viewCanvas = photoCanvasRef.current;
        if (viewCanvas) {
          viewCanvas.width = targetW;
          viewCanvas.height = targetH;
          const vctx = viewCanvas.getContext("2d");
          vctx?.drawImage(offscreen, 0, 0);
        }
      }
    };
    img.src = url;
  };

  // Compute calibrated spectrum & run real identification engine
  const calibrationOutput = useMemo(() => {
    if (rowLuminance.length < 16 || Math.abs(calBx - calAx) < 5) {
      return null;
    }
    const { samples, nmPerPixel } = calibratePixelStripToSamples(
      rowLuminance,
      { pixelX: calAx, wavelengthNm: calAWl },
      { pixelX: calBx, wavelengthNm: calBWl }
    );
    const detSamples = calibratedStripToDetectorSamples(
      samples,
      idConfig.grooveDensityPerMm,
      idConfig.screenDistanceMm
    );
    const prediction = identifyUnknownSpectrum(detSamples, idConfig, REFERENCE_SOURCES, 0.52);
    return { samples, nmPerPixel, prediction };
  }, [rowLuminance, calAx, calAWl, calBx, calBWl, idConfig]);

  // Draw extracted calibrated intensity curve
  useEffect(() => {
    const canvas = curveCanvasRef.current;
    if (!canvas || !calibrationOutput) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 860;
    const cssH = 210;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#060b14";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 52;
    const padR = 24;
    const padT = 20;
    const plotH = 148;
    const plotW = cssW - padL - padR;

    const wlToX = (wl: number) => padL + ((wl - 380) / 400) * plotW;

    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    for (let g = 0; g <= 4; g++) {
      const y = padT + (plotH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = "#94a3b8";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText((1 - g * 0.25).toFixed(2), padL - 8, y + 4);
    }

    const visiblePts = calibrationOutput.samples.filter(
      (s) => s.wavelengthNm >= 380 && s.wavelengthNm <= 780
    );

    if (visiblePts.length > 1) {
      ctx.beginPath();
      visiblePts.forEach((p, idx) => {
        const x = wlToX(p.wavelengthNm);
        const y = padT + plotH - Math.min(1, p.intensity) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Highlight detected peaks
    for (const pk of calibrationOutput.prediction.detectedPeaks) {
      const x = wlToX(pk.wavelengthNm);
      const y = padT + plotH - Math.min(1, pk.intensity) * plotH;
      const col = wavelengthToCss(pk.wavelengthNm);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${pk.wavelengthNm.toFixed(1)}`, x, Math.max(13, y - 8));
    }

    [380, 460, 540, 620, 700, 780].forEach((wl, idx, arr) => {
      const x = wlToX(wl);
      ctx.fillStyle = "#94a3b8";
      ctx.textAlign = idx === 0 ? "left" : idx === arr.length - 1 ? "right" : "center";
      ctx.fillText(`${wl} nm`, x, padT + plotH + 20);
    });
  }, [calibrationOutput]);

  const handleMarkerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragMarker) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
    const px = Math.round(frac * photoWidth);
    if (dragMarker === "A") setCalAx(px);
    else setCalBx(px);
  };

  const handleExportCalibratedCsv = () => {
    if (!calibrationOutput) return;
    downloadCsv(
      "calibrated_photo_spectrum.csv",
      ["pixel_x", "calibrated_wavelength_nm", "normalized_intensity"],
      calibrationOutput.samples
        .filter((s) => s.wavelengthNm >= 360 && s.wavelengthNm <= 800)
        .map((s) => [s.pixelX, s.wavelengthNm.toFixed(3), s.intensity.toFixed(5)])
    );
  };

  return (
    <div className="control-stack" style={{ gap: 20 }}>
      <section className="card">
        <div className="card-header">
          <div className="card-title-group">
            <h3 className="card-title">实物照片光谱提取与两点波长标定（支持手机 + CD 简易光谱仪）</h3>
            <HelpTip
              title="两点标定原理"
              body="拍摄已知光源（如日光灯/汞灯）光谱后，将蓝/绿两条标定游标分别拖到 435.8 nm 与 546.1 nm 亮线中心，建立线性标尺 λ(x) = λ₁ + (x − x₁)·Δλ/Δx，即可反演任意实拍谱线并自动识别元素。"
            />
          </div>
          <div className="row-wrap">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: "none" }}
              onChange={handleUploadFile}
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => fileInputRef.current?.click()}
            >
              上传本地实拍光谱照片
            </button>
            <button type="button" className="btn" onClick={handleExportCalibratedCsv}>
              <DownloadIcon />
              <span>导出标定曲线 CSV</span>
            </button>
          </div>
        </div>

        <div className="row-wrap" style={{ marginBottom: 14 }}>
          {DEMO_PHOTO_SOURCES.map((d) => (
            <button
              key={d.id}
              type="button"
              className={`choice-btn ${!uploadedUrl && demoSourceId === d.id ? "active" : ""}`}
              style={{ padding: "0 14px" }}
              onClick={() => {
                setUploadedUrl(null);
                setDemoSourceId(d.id);
              }}
            >
              {d.label}
            </button>
          ))}
        </div>

        {/* Interactive photo strip with draggable A / B calibration cursors */}
        <div className="canvas-stage" style={{ userSelect: "none", marginBottom: 16 }}>
          <div
            style={{ position: "relative" }}
            onPointerMove={handleMarkerPointerMove}
            onPointerUp={() => setDragMarker(null)}
            onPointerLeave={() => setDragMarker(null)}
          >
            <canvas ref={photoCanvasRef} style={{ height: 132, objectFit: "fill" }} />

            {/* Calibration Marker A */}
            <div
              role="slider"
              aria-label="标定游标 A 像素位置"
              aria-valuemin={0}
              aria-valuemax={photoWidth}
              aria-valuenow={calAx}
              tabIndex={0}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragMarker("A");
              }}
              style={{
                position: "absolute",
                left: `${(calAx / photoWidth) * 100}%`,
                top: 0,
                bottom: 0,
                width: 20,
                transform: "translateX(-50%)",
                cursor: "ew-resize",
                display: "flex",
                flexDirection: "column",
                alignItems: "center"
              }}
            >
              <span
                style={{
                  marginTop: 4,
                  padding: "2px 7px",
                  borderRadius: 6,
                  background: "#0284c7",
                  color: "#fff",
                  fontSize: 11,
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.45)"
                }}
              >
                A: {calAWl} nm
              </span>
              <div style={{ width: 2, flex: 1, background: "#38bdf8" }} />
            </div>

            {/* Calibration Marker B */}
            <div
              role="slider"
              aria-label="标定游标 B 像素位置"
              aria-valuemin={0}
              aria-valuemax={photoWidth}
              aria-valuenow={calBx}
              tabIndex={0}
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                setDragMarker("B");
              }}
              style={{
                position: "absolute",
                left: `${(calBx / photoWidth) * 100}%`,
                top: 0,
                bottom: 0,
                width: 20,
                transform: "translateX(-50%)",
                cursor: "ew-resize",
                display: "flex",
                flexDirection: "column",
                alignItems: "center"
              }}
            >
              <span
                style={{
                  marginTop: 4,
                  padding: "2px 7px",
                  borderRadius: 6,
                  background: "#059669",
                  color: "#fff",
                  fontSize: 11,
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                  boxShadow: "0 2px 6px rgba(0,0,0,0.45)"
                }}
              >
                B: {calBWl} nm
              </span>
              <div style={{ width: 2, flex: 1, background: "#34d399" }} />
            </div>
          </div>

          <div className="canvas-readout">
            <span>左右拖动照片上的蓝/绿游标 A、B 对准两条已知谱线完成标定</span>
            <span>
              标定色散率：{calibrationOutput ? `${calibrationOutput.nmPerPixel.toFixed(3)} nm/px` : "—"}
            </span>
          </div>
        </div>

        <div className="two-col-grid" style={{ marginBottom: 16 }}>
          <div className="field-group">
            <label htmlFor="cal-a-wl" className="field-label-row">
              <span>标定点 A 已知波长（像素 x = {calAx}）</span>
            </label>
            <input
              id="cal-a-wl"
              className="text-input"
              type="number"
              min={380}
              max={780}
              step={0.1}
              value={calAWl}
              onChange={(e) => setCalAWl(Number(e.target.value))}
            />
          </div>
          <div className="field-group">
            <label htmlFor="cal-b-wl" className="field-label-row">
              <span>标定点 B 已知波长（像素 x = {calBx}）</span>
            </label>
            <input
              id="cal-b-wl"
              className="text-input"
              type="number"
              min={380}
              max={780}
              step={0.1}
              value={calBWl}
              onChange={(e) => setCalBWl(Number(e.target.value))}
            />
          </div>
        </div>

        {calibrationOutput ? (
          <>
            <div className="card-header" style={{ marginBottom: 10 }}>
              <h4 className="card-title">从照片提取的标定光强曲线与自动元素识别</h4>
              <span
                className={`pill ${calibrationOutput.prediction.rejected ? "pill-warn" : "pill-ok"}`}
              >
                识别结果：{calibrationOutput.prediction.predictedName}（
                {(calibrationOutput.prediction.confidence * 100).toFixed(1)}%）
              </span>
            </div>
            <div className="canvas-stage">
              <canvas ref={curveCanvasRef} />
              <div className="canvas-readout">
                <span>
                  提取主峰：
                  {calibrationOutput.prediction.detectedPeaks
                    .map((p) => `${p.wavelengthNm.toFixed(1)} nm`)
                    .join(" · ") || "无明显尖峰"}
                </span>
                <span>{calibrationOutput.prediction.reason}</span>
              </div>
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}
