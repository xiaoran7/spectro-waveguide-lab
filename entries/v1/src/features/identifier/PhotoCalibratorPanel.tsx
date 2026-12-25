import { DownloadSimple, UploadSimple } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibleCanvas } from "../../components/AccessibleCanvas";
import { ChoiceTileButton } from "../../components/ChoiceTileButton";
import { Frac, MathEq, Var } from "../../components/FormulaMath";
import { HelpTip } from "../../components/HelpTip";
import { LiveStatusRegion } from "../../components/LiveStatusRegion";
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
  { id: "mercury", label: "模拟实拍：汞灯 (Hg)" },
  { id: "hydrogen", label: "模拟实拍：氢灯 (H)" },
  { id: "neon", label: "模拟实拍：氖灯 (Ne)" }
] as const;

export function PhotoCalibratorPanel({ idConfig }: PhotoCalibratorPanelProps) {
  const [demoSourceId, setDemoSourceId] = useState<string>("mercury");
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [photoWidth, setPhotoWidth] = useState<number>(600);
  const [rowLuminance, setRowLuminance] = useState<number[]>([]);

  const [calAx, setCalAx] = useState<number>(121);
  const [calAxInput, setCalAxInput] = useState<string>("121");
  const [calAWl, setCalAWl] = useState<number>(435.83);
  const [calBx, setCalBx] = useState<number>(280);
  const [calBxInput, setCalBxInput] = useState<string>("280");
  const [calBWl, setCalBWl] = useState<number>(546.07);
  const [dragMarker, setDragMarker] = useState<"A" | "B" | null>(null);

  const photoCanvasRef = useRef<HTMLCanvasElement>(null);
  const curveCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (uploadedUrl) return;
    const src = REFERENCE_SOURCES.find((s) => s.id === demoSourceId) ?? REFERENCE_SOURCES[2];
    const sim = generateSimulatedPhotoStrip(src, 600, 120, 2026);
    setPhotoWidth(sim.width);
    setCalAx(sim.trueCalA.pixelX);
    setCalAxInput(String(sim.trueCalA.pixelX));
    setCalAWl(Number(sim.trueCalA.wavelengthNm.toFixed(2)));
    setCalBx(sim.trueCalB.pixelX);
    setCalBxInput(String(sim.trueCalB.pixelX));
    setCalBWl(Number(sim.trueCalB.wavelengthNm.toFixed(2)));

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
        setCalAxInput("140");
        setCalBx(380);
        setCalBxInput("380");
        setUploadedUrl(url);

        const viewCanvas = photoCanvasRef.current;
        if (viewCanvas) {
          viewCanvas.width = targetW;
          viewCanvas.height = targetH;
          viewCanvas.getContext("2d")?.drawImage(offscreen, 0, 0);
        }
      }
    };
    img.src = url;
  };

  const calibrationOutput = useMemo(() => {
    if (rowLuminance.length < 16 || Math.abs(calBx - calAx) < 5) return null;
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

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 50;
    const padR = 24;
    const padT = 22;
    const plotH = 146;
    const plotW = cssW - padL - padR;

    const wlToX = (wl: number) => padL + ((wl - 380) / 400) * plotW;

    ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
    for (let g = 0; g <= 4; g++) {
      const y = padT + (plotH * g) / 4;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = "#a1a1aa";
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
      ctx.strokeStyle = "#f4f4f5";
      ctx.lineWidth = 1.9;
      ctx.stroke();
    }

    for (const pk of calibrationOutput.prediction.detectedPeaks) {
      const x = wlToX(pk.wavelengthNm);
      const y = padT + plotH - Math.min(1, pk.intensity) * plotH;
      const col = wavelengthToCss(pk.wavelengthNm);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(x, y, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fafafa";
      ctx.font = "11px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${pk.wavelengthNm.toFixed(1)}`, x, Math.max(13, y - 8));
    }

    [380, 460, 540, 620, 700, 780].forEach((wl, idx, arr) => {
      const x = wlToX(wl);
      ctx.fillStyle = "#a1a1aa";
      ctx.textAlign = idx === 0 ? "left" : idx === arr.length - 1 ? "right" : "center";
      ctx.fillText(`${wl} nm`, x, padT + plotH + 20);
    });
  }, [calibrationOutput]);

  useEffect(() => {
    setCalAxInput(String(calAx));
  }, [calAx]);

  useEffect(() => {
    setCalBxInput(String(calBx));
  }, [calBx]);

  const minCalPx = Math.round(photoWidth * 0.02);
  const maxCalPx = Math.round(photoWidth * 0.98);
  const clampCalPx = (value: number) =>
    Math.max(minCalPx, Math.min(maxCalPx, Math.round(value)));

  const commitMarkerPxInput = (marker: "A" | "B", rawValue: string) => {
    const trimmed = rawValue.trim();
    const currentCommitted = marker === "A" ? calAx : calBx;
    if (trimmed === "") {
      if (marker === "A") setCalAxInput(String(currentCommitted));
      else setCalBxInput(String(currentCommitted));
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      if (marker === "A") setCalAxInput(String(currentCommitted));
      else setCalBxInput(String(currentCommitted));
      return;
    }
    const next = clampCalPx(parsed);
    if (marker === "A") {
      setCalAx(next);
      setCalAxInput(String(next));
    } else {
      setCalBx(next);
      setCalBxInput(String(next));
    }
  };

  const updateMarkerPx = (marker: "A" | "B", updater: (prev: number) => number) => {
    if (marker === "A") {
      setCalAx((prev) => clampCalPx(updater(prev)));
    } else {
      setCalBx((prev) => clampCalPx(updater(prev)));
    }
  };

  const handleMarkerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragMarker) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
    const px = clampCalPx(frac * photoWidth);
    if (dragMarker === "A") setCalAx(px);
    else setCalBx(px);
  };

  const handleMarkerKeyDown = (marker: "A" | "B", e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 1;
    switch (e.key) {
      case "ArrowLeft":
      case "ArrowDown":
        e.preventDefault();
        updateMarkerPx(marker, (prev) => prev - step);
        break;
      case "ArrowRight":
      case "ArrowUp":
        e.preventDefault();
        updateMarkerPx(marker, (prev) => prev + step);
        break;
      case "PageDown":
        e.preventDefault();
        updateMarkerPx(marker, (prev) => prev - 10);
        break;
      case "PageUp":
        e.preventDefault();
        updateMarkerPx(marker, (prev) => prev + 10);
        break;
      case "Home":
        e.preventDefault();
        updateMarkerPx(marker, () => minCalPx);
        break;
      case "End":
        e.preventDefault();
        updateMarkerPx(marker, () => maxCalPx);
        break;
      default:
        break;
    }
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
    <section className="panel">
      <div className="panel-header">
        <div className="panel-title-wrap">
          <h2 className="panel-title">实物照片两点波长标定（手机 + CD 简易光谱仪）</h2>
          <HelpTip
            title="手机 + CD 光盘实拍两点标定原理"
            body="将照片上的蓝/绿游标 A、B 分别拖到两条已知参考亮线中心，建立像素—波长标定方程并自动送入识别引擎。"
            formula={
              <MathEq>
                λ(<Var>x</Var>) = <Var sub="A">λ</Var> +{" "}
                <Frac
                  num={<><Var sub="B">λ</Var> − <Var sub="A">λ</Var></>}
                  den={<><Var sub="B">x</Var> − <Var sub="A">x</Var></>}
                />
                (<Var>x</Var> − <Var sub="A">x</Var>)
              </MathEq>
            }
            liveCalc={`A(${calAx} px → ${calAWl} nm)，B(${calBx} px → ${calBWl} nm) → 标定斜率 ${((calBWl - calAWl) / Math.max(1, calBx - calAx)).toFixed(3)} nm/px`}
            condition="小视场角近似线性色散；广角畸变较大时可用多点二次拟合修正。"
          />
        </div>
        <div className="row-inline">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            style={{ display: "none" }}
            onChange={handleUploadFile}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <UploadSimple size={15} weight="duotone" />
            <span>上传实拍光谱照片</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleExportCalibratedCsv}>
            <DownloadSimple size={15} weight="duotone" />
            <span>导出标定 CSV</span>
          </button>
        </div>
      </div>

      <div className="row-inline" style={{ marginBottom: 14 }}>
        {DEMO_PHOTO_SOURCES.map((d) => (
          <ChoiceTileButton
            key={d.id}
            active={!uploadedUrl && demoSourceId === d.id}
            style={{ padding: "0 13px" }}
            onClick={() => {
              setUploadedUrl(null);
              setDemoSourceId(d.id);
            }}
          >
            {d.label}
          </ChoiceTileButton>
        ))}
      </div>

      <div className="viewport-frame" style={{ userSelect: "none", marginBottom: 14 }}>
        <div
          style={{ position: "relative" }}
          onPointerMove={handleMarkerPointerMove}
          onPointerUp={() => setDragMarker(null)}
          onPointerLeave={() => setDragMarker(null)}
        >
          <AccessibleCanvas
            ref={photoCanvasRef}
            label={`光谱照片标定条带（游标 A 位于 x = ${calAx} px / ${calAWl} nm，游标 B 位于 x = ${calBx} px / ${calBWl} nm）`}
            description={`标定光源：${uploadedUrl ? "用户上传实拍照片" : (DEMO_PHOTO_SOURCES.find((d) => d.id === demoSourceId)?.label ?? demoSourceId)}，当前标定色散率 ${calibrationOutput ? `${calibrationOutput.nmPerPixel.toFixed(3)} nm/px` : "待标定"}。`}
            style={{ height: 132, objectFit: "fill" }}
          />

          <div
            role="slider"
            aria-label="标定游标 A"
            aria-orientation="horizontal"
            aria-valuemin={minCalPx}
            aria-valuemax={maxCalPx}
            aria-valuenow={calAx}
            aria-valuetext={`x = ${calAx} px，对应 ${calAWl} nm`}
            tabIndex={0}
            onKeyDown={(e) => handleMarkerKeyDown("A", e)}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.focus();
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragMarker("A");
            }}
            style={{
              position: "absolute",
              left: `${(calAx / photoWidth) * 100}%`,
              top: 0,
              bottom: 0,
              width: "var(--a11y-target-min)",
              minWidth: "var(--a11y-target-min)",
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
                whiteSpace: "nowrap"
              }}
            >
              A: {calAWl} nm
            </span>
            <div style={{ width: 2, flex: 1, background: "#38bdf8" }} />
          </div>

          <div
            role="slider"
            aria-label="标定游标 B"
            aria-orientation="horizontal"
            aria-valuemin={minCalPx}
            aria-valuemax={maxCalPx}
            aria-valuenow={calBx}
            aria-valuetext={`x = ${calBx} px，对应 ${calBWl} nm`}
            tabIndex={0}
            onKeyDown={(e) => handleMarkerKeyDown("B", e)}
            onPointerDown={(e) => {
              e.preventDefault();
              e.currentTarget.focus();
              e.currentTarget.setPointerCapture(e.pointerId);
              setDragMarker("B");
            }}
            style={{
              position: "absolute",
              left: `${(calBx / photoWidth) * 100}%`,
              top: 0,
              bottom: 0,
              width: "var(--a11y-target-min)",
              minWidth: "var(--a11y-target-min)",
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
                whiteSpace: "nowrap"
              }}
            >
              B: {calBWl} nm
            </span>
            <div style={{ width: 2, flex: 1, background: "#34d399" }} />
          </div>
        </div>

        <div className="viewport-footer">
          <span>
            左右拖动游标 A、B，或聚焦游标后用方向键（Shift/PageUp/PageDown 步进 10 px）与下方像素输入对准两条已知特征亮线
          </span>
          <span>
            标定色散率：
            <strong>
              {calibrationOutput ? `${calibrationOutput.nmPerPixel.toFixed(3)} nm/px` : "—"}
            </strong>
          </span>
        </div>
      </div>

      <div className="two-col" style={{ marginBottom: 16 }}>
        <div className="cal-point-row">
          <div className="slider-field">
            <label htmlFor="cal-a-wl" className="slider-label">
              标定点 A 已知波长 (nm)
            </label>
            <input
              id="cal-a-wl"
              className="num-input"
              type="number"
              min={380}
              max={780}
              step={0.1}
              value={calAWl}
              onChange={(e) => setCalAWl(Number(e.target.value))}
            />
          </div>
          <div className="slider-field">
            <label htmlFor="cal-a-px" className="slider-label">
              标定点 A 像素坐标 (px)
            </label>
            <div className="cal-px-control">
              <button
                type="button"
                className="btn btn-sm cal-step-btn"
                aria-label="标定点 A 像素 -1 px"
                disabled={calAx <= minCalPx}
                onClick={() => updateMarkerPx("A", (prev) => prev - 1)}
              >
                -1 px
              </button>
              <input
                id="cal-a-px"
                className="num-input"
                type="number"
                min={minCalPx}
                max={maxCalPx}
                step={1}
                value={calAxInput}
                onChange={(e) => setCalAxInput(e.target.value)}
                onBlur={(e) => commitMarkerPxInput("A", e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitMarkerPxInput("A", e.currentTarget.value);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setCalAxInput(String(calAx));
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-sm cal-step-btn"
                aria-label="标定点 A 像素 +1 px"
                disabled={calAx >= maxCalPx}
                onClick={() => updateMarkerPx("A", (prev) => prev + 1)}
              >
                +1 px
              </button>
            </div>
          </div>
        </div>

        <div className="cal-point-row">
          <div className="slider-field">
            <label htmlFor="cal-b-wl" className="slider-label">
              标定点 B 已知波长 (nm)
            </label>
            <input
              id="cal-b-wl"
              className="num-input"
              type="number"
              min={380}
              max={780}
              step={0.1}
              value={calBWl}
              onChange={(e) => setCalBWl(Number(e.target.value))}
            />
          </div>
          <div className="slider-field">
            <label htmlFor="cal-b-px" className="slider-label">
              标定点 B 像素坐标 (px)
            </label>
            <div className="cal-px-control">
              <button
                type="button"
                className="btn btn-sm cal-step-btn"
                aria-label="标定点 B 像素 -1 px"
                disabled={calBx <= minCalPx}
                onClick={() => updateMarkerPx("B", (prev) => prev - 1)}
              >
                -1 px
              </button>
              <input
                id="cal-b-px"
                className="num-input"
                type="number"
                min={minCalPx}
                max={maxCalPx}
                step={1}
                value={calBxInput}
                onChange={(e) => setCalBxInput(e.target.value)}
                onBlur={(e) => commitMarkerPxInput("B", e.currentTarget.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    commitMarkerPxInput("B", e.currentTarget.value);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setCalBxInput(String(calBx));
                  }
                }}
              />
              <button
                type="button"
                className="btn btn-sm cal-step-btn"
                aria-label="标定点 B 像素 +1 px"
                disabled={calBx >= maxCalPx}
                onClick={() => updateMarkerPx("B", (prev) => prev + 1)}
              >
                +1 px
              </button>
            </div>
          </div>
        </div>
      </div>

      {calibrationOutput ? (
        <>
          <div className="panel-header" style={{ marginBottom: 10 }}>
            <h3 className="panel-title">提取光强曲线与自动元素识别</h3>
            <span
              className={`status-chip ${calibrationOutput.prediction.rejected ? "warn" : "ok"}`}
            >
              <span className="status-dot" />
              {calibrationOutput.prediction.predictedName}（
              {(calibrationOutput.prediction.confidence * 100).toFixed(1)}%）
            </span>
          </div>
          <div className="viewport-frame">
            <AccessibleCanvas
              ref={curveCanvasRef}
              label={`实拍光谱提取光强曲线（自动识别：${calibrationOutput.prediction.predictedName}，置信度 ${(calibrationOutput.prediction.confidence * 100).toFixed(1)}%）`}
              description={`提取主峰：${calibrationOutput.prediction.detectedPeaks.map((p) => `${p.wavelengthNm.toFixed(1)} nm`).join("、") || "无孤立尖峰"}。判定依据：${calibrationOutput.prediction.reason}。`}
            />
            <LiveStatusRegion
              message={`照片标定识别结果：${calibrationOutput.prediction.predictedName}，置信度 ${(calibrationOutput.prediction.confidence * 100).toFixed(1)}%，色散率 ${calibrationOutput.nmPerPixel.toFixed(3)} nm/px`}
              throttleMs={320}
            />
            <div className="viewport-footer">
              <span>
                主峰：
                <strong>
                  {calibrationOutput.prediction.detectedPeaks
                    .map((p) => `${p.wavelengthNm.toFixed(1)} nm`)
                    .join(" · ") || "无孤立尖峰"}
                </strong>
              </span>
              <span>{calibrationOutput.prediction.reason}</span>
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
