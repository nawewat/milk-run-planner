import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Layers,
  LayoutGrid,
  RotateCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { BoxAppearanceStore } from '../../types/appearance';
import { resolveBoxAppearance } from '../../types/appearance';
import {
  LabelEdge,
  PALLET_BASE_HEIGHT,
  PALLET_LENGTH,
  PALLET_WIDTH,
  PalletLayer,
  PalletPlan,
  PlacedBox,
} from '../../types/milkrun';

export interface Pallet2DLayerViewProps {
  pallet: PalletPlan;
  appearanceStore?: BoxAppearanceStore;
  activeLayerIndex?: number | 'all';
  onLayerChange?: (layer: number | 'all') => void;
  selectedBoxId?: string | null;
  onSelectBox?: (box: PlacedBox | null) => void;
}

function getContrastTextColor(hex: string): string {
  const cleaned = hex.replace('#', '').trim();
  let r = 30;
  let g = 41;
  let b = 59;
  if (cleaned.length === 3) {
    r = parseInt(cleaned[0] + cleaned[0], 16) || r;
    g = parseInt(cleaned[1] + cleaned[1], 16) || g;
    b = parseInt(cleaned[2] + cleaned[2], 16) || b;
  } else if (cleaned.length >= 6) {
    r = parseInt(cleaned.slice(0, 2), 16) || r;
    g = parseInt(cleaned.slice(2, 4), 16) || g;
    b = parseInt(cleaned.slice(4, 6), 16) || b;
  }
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum < 150 ? '#ffffff' : '#0f172a';
}

const PIXELS_PER_METER = 360;
const DRAW_W = PALLET_WIDTH * PIXELS_PER_METER; // 396
const DRAW_H = PALLET_LENGTH * PIXELS_PER_METER; // 432
const PAD_X = 76;
const PAD_Y = 64;
const SVG_W = DRAW_W + PAD_X * 2; // 548
const SVG_H = DRAW_H + PAD_Y * 2; // 560

function boxToSvgRect(
  box: PlacedBox,
  padX: number,
  padY: number,
  drawW: number,
  drawH: number,
) {
  const x = padX + (box.x / PALLET_WIDTH) * drawW;
  const w = (box.width / PALLET_WIDTH) * drawW;
  // y=0 (FRONT) at bottom, y=1.20 (BACK) at top
  const y =
    padY + ((PALLET_LENGTH - (box.y + box.length)) / PALLET_LENGTH) * drawH;
  const h = (box.length / PALLET_LENGTH) * drawH;
  return { x, y, w, h };
}

function getLabelArrowBadge(edge: LabelEdge): {
  text: string;
  shortArrow: string;
} {
  switch (edge) {
    case 'back':
      return { text: '▲ LABEL', shortArrow: '▲' };
    case 'front':
      return { text: '▼ LABEL', shortArrow: '▼' };
    case 'left':
      return { text: '◀ LABEL', shortArrow: '◀' };
    case 'right':
      return { text: '▶ LABEL', shortArrow: '▶' };
  }
}

export const Pallet2DLayerView: React.FC<Pallet2DLayerViewProps> = ({
  pallet,
  appearanceStore,
  activeLayerIndex,
  onLayerChange,
  selectedBoxId = null,
  onSelectBox,
}) => {
  const [internalTab, setInternalTab] = useState<number | 'all'>(0);

  const currentTab = activeLayerIndex !== undefined ? activeLayerIndex : internalTab;

  // Reset to layer 0 if pallet changes and selected layer index is out of bounds
  useEffect(() => {
    if (
      typeof currentTab === 'number' &&
      currentTab >= pallet.layers.length &&
      pallet.layers.length > 0
    ) {
      if (onLayerChange) {
        onLayerChange(0);
      } else {
        setInternalTab(0);
      }
    }
  }, [pallet.palletNumber, pallet.layers.length, currentTab, onLayerChange]);

  const setTab = (next: number | 'all') => {
    if (onLayerChange) {
      onLayerChange(next);
    } else {
      setInternalTab(next);
    }
  };

  const selectedLayer: PalletLayer | null =
    typeof currentTab === 'number'
      ? pallet.layers[currentTab] ?? pallet.layers[0] ?? null
      : null;

  const renderSingleLayerBlueprint = (layer: PalletLayer) => {
    const isFragile = layer.categoryGroup === 'FRAGILE';
    const xTicks = [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.1];
    const yTicks = [0, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2];
    const gridCols = Array.from({ length: 12 }, (_, i) => i * 0.1);
    const gridRows = Array.from({ length: 13 }, (_, i) => i * 0.1);

    return (
      <div className="flex flex-col items-center p-3 sm:p-4">
        {/* Layer Role Banner */}
        <div
          className={`mb-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
            isFragile
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-slate-300 bg-slate-100 text-slate-800'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {isFragile ? (
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            ) : (
              <ShieldCheck className="h-4 w-4 text-slate-700 shrink-0" />
            )}
            <span>
              Layer {layer.layerIndex + 1}:{' '}
              {isFragile
                ? 'ชั้นบนสุด (ห้ามวางซ้อนทับ: CB1/กล่องสี)'
                : 'ชั้นกล่องดำ (ฐานรับน้ำหนัก)'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
            <span>
              Z: {layer.zStart.toFixed(2)}–
              {(layer.zStart + layer.height).toFixed(2)}m (จากพื้น{' '}
              {(PALLET_BASE_HEIGHT + layer.zStart).toFixed(2)}–
              {(PALLET_BASE_HEIGHT + layer.zStart + layer.height).toFixed(2)}m)
            </span>
            <span className="rounded bg-white/80 px-1.5 py-0.5 font-semibold text-slate-800 border border-slate-200">
              {layer.boxes.length} กล่อง • Area {layer.areaUtilizationPct.toFixed(0)}%
            </span>
          </div>
        </div>

        {/* Exact Proportional 1.10m x 1.20m Blueprint SVG */}
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="w-full max-w-[560px] h-auto select-none"
          role="img"
          aria-label={`2D Top-Down Blueprint for Pallet ${pallet.palletNumber} Layer ${layer.layerIndex + 1}`}
        >
          {/* Outer Canvas Background */}
          <rect
            x={0}
            y={0}
            width={SVG_W}
            height={SVG_H}
            rx={10}
            fill="#f8fafc"
            stroke="#e2e8f0"
          />

          {/* Edge Side Labels */}
          <text
            x={PAD_X + DRAW_W / 2}
            y={18}
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="#0f172a"
          >
            BACK EDGE (ด้านหลัง • y = 1.20m) — 1.10m Width
          </text>
          <text
            x={PAD_X + DRAW_W / 2}
            y={SVG_H - 10}
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="#0f172a"
          >
            FRONT EDGE (ด้านหน้า • y = 0.00m) — 1.10m Width
          </text>
          <text
            x={16}
            y={PAD_Y + DRAW_H / 2}
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="#334155"
            transform={`rotate(-90 16 ${PAD_Y + DRAW_H / 2})`}
          >
            LEFT (ด้านซ้าย • x = 0.00m) — 1.20m Length
          </text>
          <text
            x={SVG_W - 16}
            y={PAD_Y + DRAW_H / 2}
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            fill="#334155"
            transform={`rotate(90 ${SVG_W - 16} ${PAD_Y + DRAW_H / 2})`}
          >
            RIGHT (ด้านขวา • x = 1.10m) — 1.20m Length
          </text>

          {/* Pallet Deck Surface */}
          <rect
            x={PAD_X}
            y={PAD_Y}
            width={DRAW_W}
            height={DRAW_H}
            fill="#ffffff"
            stroke="#0f172a"
            strokeWidth={2}
          />

          {/* 0.10m Architectural Gridlines */}
          <g stroke="#e2e8f0" strokeWidth={0.8}>
            {gridCols.map((m) => {
              const gx = PAD_X + (m / PALLET_WIDTH) * DRAW_W;
              return (
                <line
                  key={`gx-${m.toFixed(1)}`}
                  x1={gx}
                  y1={PAD_Y}
                  x2={gx}
                  y2={PAD_Y + DRAW_H}
                />
              );
            })}
            {gridRows.map((m) => {
              const gy = PAD_Y + ((PALLET_LENGTH - m) / PALLET_LENGTH) * DRAW_H;
              return (
                <line
                  key={`gy-${m.toFixed(1)}`}
                  x1={PAD_X}
                  y1={gy}
                  x2={PAD_X + DRAW_W}
                  y2={gy}
                />
              );
            })}
          </g>

          {/* Meter Rulers Along All 4 Sides */}
          <g fontSize="9.5" fontFamily="monospace" fill="#475569">
            {/* Top & Bottom X-Rulers (0.00m -> 1.10m) */}
            {xTicks.map((m) => {
              const tx = PAD_X + (m / PALLET_WIDTH) * DRAW_W;
              return (
                <g key={`xt-${m}`}>
                  {/* Top ruler */}
                  <line
                    x1={tx}
                    y1={PAD_Y - 7}
                    x2={tx}
                    y2={PAD_Y}
                    stroke="#64748b"
                    strokeWidth={1}
                  />
                  <text x={tx} y={PAD_Y - 11} textAnchor="middle">
                    {m.toFixed(1)}
                  </text>
                  {/* Bottom ruler */}
                  <line
                    x1={tx}
                    y1={PAD_Y + DRAW_H}
                    x2={tx}
                    y2={PAD_Y + DRAW_H + 7}
                    stroke="#64748b"
                    strokeWidth={1}
                  />
                  <text x={tx} y={PAD_Y + DRAW_H + 18} textAnchor="middle">
                    {m.toFixed(1)}
                  </text>
                </g>
              );
            })}

            {/* Left & Right Y-Rulers (0.00m -> 1.20m) */}
            {yTicks.map((m) => {
              const ty = PAD_Y + ((PALLET_LENGTH - m) / PALLET_LENGTH) * DRAW_H;
              return (
                <g key={`yt-${m}`}>
                  {/* Left ruler */}
                  <line
                    x1={PAD_X - 7}
                    y1={ty}
                    x2={PAD_X}
                    y2={ty}
                    stroke="#64748b"
                    strokeWidth={1}
                  />
                  <text x={PAD_X - 11} y={ty + 3} textAnchor="end">
                    {m.toFixed(1)}
                  </text>
                  {/* Right ruler */}
                  <line
                    x1={PAD_X + DRAW_W}
                    y1={ty}
                    x2={PAD_X + DRAW_W + 7}
                    y2={ty}
                    stroke="#64748b"
                    strokeWidth={1}
                  />
                  <text x={PAD_X + DRAW_W + 11} y={ty + 3} textAnchor="start">
                    {m.toFixed(1)}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Strict Perimeter Boundary Highlight (Zero Overhang) */}
          <rect
            x={PAD_X - 2}
            y={PAD_Y - 2}
            width={DRAW_W + 4}
            height={DRAW_H + 4}
            fill="none"
            stroke="#dc2626"
            strokeWidth={1.4}
            strokeDasharray="6 4"
            opacity={0.75}
          />

          {/* Placed Boxes */}
          {layer.boxes.map((box) => {
            const { x, y, w, h } = boxToSvgRect(box, PAD_X, PAD_Y, DRAW_W, DRAW_H);
            const app = resolveBoxAppearance(
              box.category,
              box.sku,
              appearanceStore,
            );
            const boxFill = app.primaryColor;
            const boxTextColor = getContrastTextColor(boxFill);
            const hasPhoto = Boolean(app.frontImageUrl || app.sideImageUrl);
            const isSelected = selectedBoxId === box.id;
            const isNext = Boolean(box.fromNextCycle);
            const isCompactBox = w < 105 || h < 90;
            const labelInfo = getLabelArrowBadge(box.labelEdge);

            // Calculate outward label sticker strip position inside the box flush with labelEdge
            const renderOutwardLabelStrip = () => {
              const stripThickness = 17;
              const margin = 4;

              if (box.labelEdge === 'back') {
                const stripW = Math.min(w - 8, 78);
                const sx = x + (w - stripW) / 2;
                const sy = y + margin;
                return (
                  <g>
                    <rect
                      x={sx}
                      y={sy}
                      width={stripW}
                      height={stripThickness}
                      rx={3}
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth={1.1}
                    />
                    <text
                      x={sx + stripW / 2}
                      y={sy + 12}
                      textAnchor="middle"
                      fontSize={stripW < 58 ? '8.5' : '9.5'}
                      fontWeight="800"
                      fill="#0f172a"
                    >
                      {stripW < 54 ? labelInfo.shortArrow : labelInfo.text}
                    </text>
                  </g>
                );
              }

              if (box.labelEdge === 'front') {
                const stripW = Math.min(w - 8, 78);
                const sx = x + (w - stripW) / 2;
                const sy = y + h - stripThickness - margin;
                return (
                  <g>
                    <rect
                      x={sx}
                      y={sy}
                      width={stripW}
                      height={stripThickness}
                      rx={3}
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth={1.1}
                    />
                    <text
                      x={sx + stripW / 2}
                      y={sy + 12}
                      textAnchor="middle"
                      fontSize={stripW < 58 ? '8.5' : '9.5'}
                      fontWeight="800"
                      fill="#0f172a"
                    >
                      {stripW < 54 ? labelInfo.shortArrow : labelInfo.text}
                    </text>
                  </g>
                );
              }

              if (box.labelEdge === 'left') {
                const stripH = Math.min(h - 8, 72);
                const sx = x + margin;
                const sy = y + (h - stripH) / 2;
                return (
                  <g>
                    <rect
                      x={sx}
                      y={sy}
                      width={stripThickness}
                      height={stripH}
                      rx={3}
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth={1.1}
                    />
                    <text
                      x={sx + stripThickness / 2}
                      y={sy + stripH / 2 + 3}
                      textAnchor="middle"
                      fontSize={stripH < 56 ? '8.5' : '9.5'}
                      fontWeight="800"
                      fill="#0f172a"
                      transform={`rotate(-90 ${sx + stripThickness / 2} ${sy + stripH / 2})`}
                    >
                      {stripH < 52 ? labelInfo.shortArrow : labelInfo.text}
                    </text>
                  </g>
                );
              }

              // right
              const stripH = Math.min(h - 8, 72);
              const sx = x + w - stripThickness - margin;
              const sy = y + (h - stripH) / 2;
              return (
                <g>
                  <rect
                    x={sx}
                    y={sy}
                    width={stripThickness}
                    height={stripH}
                    rx={3}
                    fill="#ffffff"
                    stroke="#0f172a"
                    strokeWidth={1.1}
                  />
                  <text
                    x={sx + stripThickness / 2}
                    y={sy + stripH / 2 + 3}
                    textAnchor="middle"
                    fontSize={stripH < 56 ? '8.5' : '9.5'}
                    fontWeight="800"
                    fill="#0f172a"
                    transform={`rotate(90 ${sx + stripThickness / 2} ${sy + stripH / 2})`}
                  >
                    {stripH < 52 ? labelInfo.shortArrow : labelInfo.text}
                  </text>
                </g>
              );
            };

            // Center text offset slightly away from label strip so nothing overlaps
            const centerX =
              x +
              w / 2 +
              (box.labelEdge === 'left' ? 8 : box.labelEdge === 'right' ? -8 : 0);
            const centerY =
              y +
              h / 2 +
              (box.labelEdge === 'back' ? 8 : box.labelEdge === 'front' ? -8 : 0);

            return (
              <g
                key={box.id}
                className="cursor-pointer"
                onClick={() => onSelectBox?.(isSelected ? null : box)}
              >
                {/* Box Body */}
                <rect
                  x={x + 1.5}
                  y={y + 1.5}
                  width={Math.max(2, w - 3)}
                  height={Math.max(2, h - 3)}
                  rx={4}
                  fill={boxFill}
                  stroke={
                    isSelected
                      ? '#38bdf8'
                      : isNext
                        ? '#fbbf24'
                        : '#0f172a'
                  }
                  strokeWidth={isSelected ? 3 : isNext ? 2.4 : 1.5}
                  strokeDasharray={isNext && !isSelected ? '5 3' : undefined}
                />

                {/* Inner subtle frame */}
                <rect
                  x={x + 4}
                  y={y + 4}
                  width={Math.max(2, w - 8)}
                  height={Math.max(2, h - 8)}
                  rx={2.5}
                  fill="none"
                  stroke="#ffffff"
                  strokeOpacity={0.18}
                  strokeWidth={1}
                />

                {/* Custom Photo Texture Corner Indicator */}
                {hasPhoto && (
                  <g>
                    <rect
                      x={x + w - 22}
                      y={y + 5}
                      width={16}
                      height={13}
                      rx={3}
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth={0.9}
                    />
                    <circle
                      cx={x + w - 14}
                      cy={y + 11.5}
                      r={2.8}
                      fill="#0284c7"
                    />
                  </g>
                )}

                {/* Outward Barcode Label Strip + Arrow */}
                {renderOutwardLabelStrip()}

                {/* SKU Code */}
                <text
                  x={centerX}
                  y={centerY - (isCompactBox ? 7 : 12)}
                  textAnchor="middle"
                  fontSize={isCompactBox ? '10' : '12'}
                  fontWeight="800"
                  fontFamily="monospace"
                  fill={boxTextColor}
                >
                  {box.sku.length > 13 ? `${box.sku.slice(0, 12)}…` : box.sku}
                </text>

                {/* Category + Rotation Pill Row */}
                <text
                  x={centerX}
                  y={centerY + (isCompactBox ? 5 : 4)}
                  textAnchor="middle"
                  fontSize={isCompactBox ? '8.5' : '10'}
                  fontWeight="700"
                  fill={boxTextColor}
                  opacity={0.95}
                >
                  [{box.category}] • {box.rotated ? '90°' : '0°'}
                </text>

                {/* Placed Dimensions */}
                <text
                  x={centerX}
                  y={centerY + (isCompactBox ? 16 : 19)}
                  textAnchor="middle"
                  fontSize={isCompactBox ? '8' : '9.5'}
                  fontFamily="monospace"
                  fill={boxTextColor}
                  opacity={0.85}
                >
                  {box.width.toFixed(2)}×{box.length.toFixed(2)}×
                  {box.height.toFixed(2)}m
                </text>

                {/* Next Cycle Badge */}
                {isNext && (
                  <g>
                    <rect
                      x={centerX - 30}
                      y={centerY + (isCompactBox ? 20 : 25)}
                      width={60}
                      height={14}
                      rx={7}
                      fill="#fef3c7"
                      stroke="#d97706"
                      strokeWidth={1}
                    />
                    <text
                      x={centerX}
                      y={centerY + (isCompactBox ? 30 : 35)}
                      textAnchor="middle"
                      fontSize="8"
                      fontWeight="800"
                      fill="#92400e"
                    >
                      ★ NEXT CYCLE
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>

        {/* Operator Checklist Strip */}
        <div className="mt-3 flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <RotateCw className="h-3.5 w-3.5 text-slate-700" />
            หมุนแนวราบ 2D เท่านั้น (0° / 90°) — ห้ามตะแคงความสูง (H)
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
            ป้ายบาร์โค้ดหันออกขอบนอกครบ 100% ({layer.boxes.length}/
            {layer.boxes.length} กล่อง)
          </span>
        </div>
      </div>
    );
  };

  const renderAllLayersSummary = () => {
    const miniW = 165;
    const miniH = 180;
    const mPad = 14;

    return (
      <div className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <h5 className="text-xs font-bold uppercase tracking-wide text-slate-700">
            ภาพรวมการจัดเรียงทุกชั้น (Layer 1 ล่างสุด → Layer{' '}
            {pallet.layers.length} บนสุด)
          </h5>
          <span className="text-[11px] text-slate-500">
            คลิกที่ชั้นเพื่อเปิดแบบขยาย 2D
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {pallet.layers.map((layer) => {
            const isFragile = layer.categoryGroup === 'FRAGILE';
            const hasNext = layer.boxes.some((b) => b.fromNextCycle);

            return (
              <button
                key={layer.layerIndex}
                type="button"
                onClick={() => setTab(layer.layerIndex)}
                className="group flex flex-col rounded-xl border border-slate-200 bg-white p-3 text-left transition-all hover:border-slate-400 hover:shadow-md"
              >
                <div className="mb-2 flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-900">
                    Layer {layer.layerIndex + 1}
                    {layer.layerIndex === 0 ? ' (ล่างสุด)' : ''}
                    {layer.layerIndex === pallet.layers.length - 1
                      ? ' (บนสุด)'
                      : ''}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      isFragile
                        ? 'bg-amber-100 text-amber-800 border border-amber-300'
                        : 'bg-slate-800 text-white'
                    }`}
                  >
                    {isFragile ? 'Top ห้ามซ้อน' : 'BLACK Base'}
                  </span>
                </div>

                <div className="mx-auto w-full max-w-[195px]">
                  <svg
                    viewBox={`0 0 ${miniW + mPad * 2} ${miniH + mPad * 2}`}
                    className="w-full h-auto"
                  >
                    <rect
                      x={mPad}
                      y={mPad}
                      width={miniW}
                      height={miniH}
                      fill="#f8fafc"
                      stroke="#334155"
                      strokeWidth={1.5}
                    />
                    {layer.boxes.map((box) => {
                      const rect = boxToSvgRect(box, mPad, mPad, miniW, miniH);
                      const app = resolveBoxAppearance(
                        box.category,
                        box.sku,
                        appearanceStore,
                      );
                      const textCol = getContrastTextColor(app.primaryColor);
                      const arrow = getLabelArrowBadge(box.labelEdge).shortArrow;
                      return (
                        <g key={box.id}>
                          <rect
                            x={rect.x + 1}
                            y={rect.y + 1}
                            width={Math.max(2, rect.w - 2)}
                            height={Math.max(2, rect.h - 2)}
                            rx={2}
                            fill={app.primaryColor}
                            stroke={box.fromNextCycle ? '#fbbf24' : '#0f172a'}
                            strokeWidth={box.fromNextCycle ? 1.8 : 1}
                          />
                          <text
                            x={rect.x + rect.w / 2}
                            y={rect.y + rect.h / 2 + 3}
                            textAnchor="middle"
                            fontSize="8.5"
                            fontWeight="700"
                            fill={textCol}
                          >
                            {arrow} {box.category}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                  <span>
                    {layer.boxes.length} กล่อง • H {layer.height.toFixed(2)}m
                  </span>
                  <span className="font-mono font-semibold text-slate-800">
                    {layer.areaUtilizationPct.toFixed(0)}%
                  </span>
                </div>
                {hasNext && (
                  <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700">
                    <Sparkles className="h-3 w-3" />
                    มีสินค้าดึงจากรอบถัดไป
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-700 text-white">
            <LayoutGrid className="h-4 w-4" />
          </span>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-800">
              2D Operator Layer Blueprint (1.10 × 1.20m)
            </h4>
            <p className="text-[11px] text-slate-500">
              แบบผังจัดเรียงรายชั้นสำหรับพนักงานคลังสินค้าพร้อมลูกศรทิศทางป้ายบาร์โค้ด
            </p>
          </div>
        </div>
      </div>

      {/* Layer Switcher Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2">
        {pallet.layers.map((layer) => {
          const isActive = currentTab === layer.layerIndex;
          const isFragile = layer.categoryGroup === 'FRAGILE';
          return (
            <button
              key={layer.layerIndex}
              type="button"
              onClick={() => setTab(layer.layerIndex)}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all ${
                isActive
                  ? isFragile
                    ? 'border-amber-600 bg-amber-600 text-white shadow-xs'
                    : 'border-slate-900 bg-slate-900 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Layer {layer.layerIndex + 1}</span>
              <span
                className={`rounded px-1 py-0.5 text-[10px] font-bold ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : isFragile
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200 text-slate-800'
                }`}
              >
                {isFragile ? 'บนสุด: CB1/สี' : 'กล่องดำ (ฐาน)'}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setTab('all')}
          className={`ml-auto flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-all ${
            currentTab === 'all'
              ? 'border-indigo-700 bg-indigo-700 text-white shadow-xs'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          <span>All Layers Summary</span>
        </button>
      </div>

      {/* Content */}
      {pallet.layers.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 text-sm text-slate-400">
          ไม่มีชั้นสินค้าบนพาเลทนี้
        </div>
      ) : currentTab === 'all' ? (
        renderAllLayersSummary()
      ) : (
        selectedLayer && renderSingleLayerBlueprint(selectedLayer)
      )}
    </div>
  );
};
