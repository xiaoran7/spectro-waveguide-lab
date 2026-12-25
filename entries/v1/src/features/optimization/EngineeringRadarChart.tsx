import { Camera } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibleCanvas } from "../../components/AccessibleCanvas";
import { exportReportCanvasPng } from "../../physics/validation";
import type { EngineeringComparisonRow } from "../../physics/types";

interface EngineeringRadarChartProps {
  rows: EngineeringComparisonRow[];
}

interface RadarSeries {
  id: string;
  name: string;
  color: string;
  scores: [number, number, number, number]; // [coverage, resolution, throughput, compactness] in 0..100
  raw: EngineeringComparisonRow;
}

const PALETTE = [
  "#38bdf8", // Balanced sky
  "#34d399", // High-res sodium emerald
  "#fbbf24", // High-throughput amber
  "#c084fc", // Compact teaching violet
  "#fafafa"  // Live custom config bright white
];

const AXES = [
  { label: "可见波段覆盖", sub: "380–780 nm", angleDeg: -90 },
  { label: "分辨能力", sub: "1 / FWHM", angleDeg: 0 },
  { label: "相对光通量", sub: "狭缝进光", angleDeg: 90 },
  { label: "结构紧凑度", sub: "整机尺寸", angleDeg: 180 }
] as const;

function computeAxisScores(row: EngineeringComparisonRow): [number, number, number, number] {
  // 1. Visible 380-780 nm coverage percentage (0..100)
  let coverageScore = 0;
  if (row.coverageMinNm !== null && row.coverageMaxNm !== null) {
    const overlapStart = Math.max(380, row.coverageMinNm);
    const overlapEnd = Math.min(780, row.coverageMaxNm);
    coverageScore = Math.max(0, Math.min(100, ((overlapEnd - overlapStart) / 400) * 100));
  }

  // 2. Effective resolution score derived strictly from physical FWHM at 589 nm
  const resScore = Math.max(8, Math.min(100, 100 / (1 + row.effectiveFwhmAt589Nm / 0.55)));

  // 3. Relative optical throughput (normalized against 2.4x max bench envelope)
  const tpScore = Math.max(8, Math.min(100, (row.relativeThroughput / 2.2) * 100));

  // 4. Compactness score inversely proportional to physical footprint (100..340 mm)
  const compScore = Math.max(12, Math.min(100, ((360 - row.footprintMm) / 240) * 100));

  return [coverageScore, resScore, tpScore, compScore];
}

export function EngineeringRadarChart({ rows }: EngineeringRadarChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [lockedId, setLockedId] = useState<string | null>(null);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const focusId = hoverId ?? lockedId;

  const series: RadarSeries[] = useMemo(
    () =>
      rows.map((row, idx) => ({
        id: row.id,
        name: row.name,
        color: PALETTE[idx % PALETTE.length],
        scores: computeAxisScores(row),
        raw: row
      })),
    [rows]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cssW = 500;
    const cssH = 310;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, cssW, cssH);

    const cx = cssW / 2;
    const cy = cssH / 2 + 4;
    const maxR = 104;

    const pointAt = (axisIdx: number, pct: number) => {
      const rad = (AXES[axisIdx].angleDeg * Math.PI) / 180;
      const r = (pct / 100) * maxR;
      return { x: cx + Math.cos(rad) * r, y: cy + Math.sin(rad) * r };
    };

    // Concentric reference diamonds (25%, 50%, 75%, 100%)
    for (const ring of [25, 50, 75, 100]) {
      ctx.beginPath();
      AXES.forEach((_, i) => {
        const pt = pointAt(i, ring);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      ctx.strokeStyle = ring === 100 ? "rgba(255,255,255,0.18)" : "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#71717a";
      ctx.font = "10px Inter, sans-serif";
      ctx.textAlign = "left";
      const diagOffset = ((ring / 100) * maxR) * 0.5;
      ctx.fillText(`${ring}`, cx + diagOffset + 3, cy - diagOffset + 3);
    }

    // Spoke axes & labels
    AXES.forEach((ax, i) => {
      const end = pointAt(i, 100);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();

      const lblPt = pointAt(i, 122);
      ctx.font = '600 12px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.fillStyle = "#e4e4e7";
      ctx.textAlign = i === 1 ? "left" : i === 3 ? "right" : "center";
      const ly = i === 0 ? lblPt.y - 4 : i === 2 ? lblPt.y + 8 : lblPt.y - 2;
      ctx.fillText(ax.label, lblPt.x, ly);

      ctx.font = '400 10.5px Inter, "HarmonyOS Sans SC", sans-serif';
      ctx.fillStyle = "#71717a";
      ctx.fillText(ax.sub, lblPt.x, ly + 14);
    });

    // Draw polygons (unfocused first, focused on top)
    const ordered = [...series].sort((a, b) =>
      a.id === focusId ? 1 : b.id === focusId ? -1 : 0
    );

    for (const s of ordered) {
      const isFocused = focusId === null || focusId === s.id;
      const isActive = focusId === s.id;
      const fillAlpha = isActive ? 0.24 : isFocused ? 0.11 : 0.03;
      const strokeAlpha = isActive ? 0.98 : isFocused ? 0.85 : 0.2;

      ctx.beginPath();
      s.scores.forEach((sc, i) => {
        const pt = pointAt(i, sc);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();

      ctx.save();
      ctx.globalAlpha = fillAlpha;
      ctx.fillStyle = s.color;
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = strokeAlpha;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = isActive ? 2.6 : s.id === "current-live" ? 2.1 : 1.7;
      if (s.id === "current-live") ctx.setLineDash([5, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Vertices
      for (let i = 0; i < 4; i++) {
        const pt = pointAt(i, s.scores[i]);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, isActive ? 4.2 : 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }, [series, focusId]);

  const focusedItem = series.find((s) => s.id === focusId) ?? series[series.length - 1];

  const handleExportRadarPng = () => {
    exportReportCanvasPng(
      canvasRef.current,
      "report_engineering_tradeoff_radar.png",
      "光谱仪多方案工程性能四维权衡雷达图",
      "维度：可见波段覆盖 (380–780 nm)、589 nm 分辨能力 (1/FWHM)、相对光通量与结构紧凑度"
    );
  };

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
        gap: 16,
        alignItems: "center",
        marginBottom: 16
      }}
    >
      <div className="viewport-frame">
        <AccessibleCanvas
          ref={canvasRef}
          label={`光谱仪多方案工程性能四维权衡雷达图（当前高亮：${focusedItem?.name ?? "默认方案"}）`}
          description={`四维对比维度：可见波段覆盖、分辨能力、相对光通量与结构紧凑度。当前高亮方案 ${focusedItem?.name ?? "默认方案"}，覆盖得分 ${focusedItem ? Math.round(focusedItem.scores[0]) : 0}，分辨得分 ${focusedItem ? Math.round(focusedItem.scores[1]) : 0}，通量得分 ${focusedItem ? Math.round(focusedItem.scores[2]) : 0}，紧凑度得分 ${focusedItem ? Math.round(focusedItem.scores[3]) : 0}。`}
        />
      </div>

      <div className="stack-sm">
        <div className="panel-header" style={{ marginBottom: 4 }}>
          <span className="inspector-heading">点击方案高亮多维权衡</span>
          <button type="button" className="btn btn-sm" onClick={handleExportRadarPng}>
            <Camera size={15} weight="duotone" />
            <span>导出雷达图</span>
          </button>
        </div>

        {series.map((s) => {
          const active = focusId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={lockedId === s.id}
              onClick={() => setLockedId((cur) => (cur === s.id ? null : s.id))}
              onMouseEnter={() => setHoverId(s.id)}
              onMouseLeave={() => setHoverId(null)}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                width: "100%",
                padding: "9px 12px",
                borderRadius: 10,
                border: `1px solid ${active ? s.color : "var(--border-subtle)"}`,
                background: active ? "var(--bg-subtle)" : "transparent",
                color: "var(--text-primary)",
                cursor: "pointer",
                textAlign: "left",
                transition: "border-color 140ms ease, background 140ms ease"
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 500 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    background: s.color,
                    flexShrink: 0
                  }}
                />
                <span>{s.name}</span>
              </span>
              <span
                style={{
                  fontSize: 12,
                  color: "var(--text-muted)",
                  fontVariantNumeric: "tabular-nums"
                }}
              >
                FWHM {s.raw.effectiveFwhmAt589Nm.toFixed(2)} nm · {s.raw.relativeThroughput.toFixed(2)}×
              </span>
            </button>
          );
        })}

        {focusedItem ? (
          <div className="callout" style={{ marginTop: 4 }}>
            <strong>{focusedItem.name}：</strong>
            覆盖 {Math.round(focusedItem.scores[0])}% · 分辨分 {Math.round(focusedItem.scores[1])} · 通量分{" "}
            {Math.round(focusedItem.scores[2])} · 紧凑分 {Math.round(focusedItem.scores[3])}
          </div>
        ) : null}
      </div>
    </div>
  );
}
