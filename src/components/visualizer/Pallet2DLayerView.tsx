import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Layers,
  LayoutGrid,
  Lock,
} from 'lucide-react';
import type { Lang } from '../../i18n/translations';
import { createT, edgeName, tagSideLabel } from '../../i18n/translations';
import type {
  LabelEdge,
  PalletLayer,
  PalletPlan,
  PalletSettings,
  PlacedBox,
} from '../../types/milkrun';
import {
  getContrastTextColor,
  getEffectiveSettingsForPlan,
} from './textureFactory';

export interface Pallet2DLayerViewProps {
  pallet: PalletPlan;
  settings: PalletSettings;
  activeLayerIndex?: number | 'all';
  onLayerChange?: (layer: number | 'all') => void;
  selectedBoxId?: string | null;
  onSelectBox?: (box: PlacedBox | null) => void;
  lang: Lang;
  darkMode?: boolean;
}

const PIXELS_PER_METER = 340;
const PAD_X = 72;
const PAD_Y = 58;

function boxToSvgRect(
  box: PlacedBox,
  palletWidth: number,
  palletLength: number,
  padX: number,
  padY: number,
  drawW: number,
  drawH: number,
) {
  const x = padX + (box.x / palletWidth) * drawW;
  const w = (box.width / palletWidth) * drawW;
  // y = 0 (FRONT) at bottom, y = palletLength (BACK) at top
  const y =
    padY + ((palletLength - (box.y + box.length)) / palletLength) * drawH;
  const h = (box.length / palletLength) * drawH;
  return { x, y, w, h };
}

const LABEL_ARROWS: Record<LabelEdge, string> = {
  back: '▲',
  front: '▼',
  left: '◀',
  right: '▶',
};

function getLabelArrowBadge(edge: LabelEdge, lang: Lang): {
  text: string;
  shortArrow: string;
} {
  const shortArrow = LABEL_ARROWS[edge];
  return { text: `${shortArrow} ${lang === 'th' ? 'ป้าย' : 'Tag'}`, shortArrow };
}

function buildTicks(maxMeters: number): number[] {
  const ticks: number[] = [];
  for (let m = 0; m < maxMeters - 0.05; m += 0.2) {
    ticks.push(Math.round(m * 100) / 100);
  }
  ticks.push(Math.round(maxMeters * 100) / 100);
  return ticks;
}

export const Pallet2DLayerView: React.FC<Pallet2DLayerViewProps> = ({
  pallet,
  settings: rawSettings,
  activeLayerIndex,
  onLayerChange,
  selectedBoxId = null,
  onSelectBox,
  lang,
}) => {
  const settings = useMemo(
    () => getEffectiveSettingsForPlan(pallet, rawSettings),
    [pallet, rawSettings],
  );
  const t = useMemo(() => createT(lang), [lang]);
  const [internalTab, setInternalTab] = useState<number | 'all'>(0);
  const currentTab =
    activeLayerIndex !== undefined ? activeLayerIndex : internalTab;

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

  const pW = Math.max(0.4, settings.palletWidth);
  const pL = Math.max(0.4, settings.palletLength);
  const drawW = Math.round(pW * PIXELS_PER_METER);
  const drawH = Math.round(pL * PIXELS_PER_METER);
  const svgW = drawW + PAD_X * 2;
  const svgH = drawH + PAD_Y * 2;

  const selectedLayer: PalletLayer | null =
    typeof currentTab === 'number'
      ? pallet.layers[currentTab] ?? pallet.layers[0] ?? null
      : null;

  const renderSingleLayerBlueprint = (layer: PalletLayer) => {
    const xTicks = buildTicks(pW);
    const yTicks = buildTicks(pL);
    const hasNoStack = layer.boxes.some((b) => b.noPalletStack);

    const gridCols: number[] = [];
    for (let m = 0.1; m < pW - 0.01; m += 0.1) gridCols.push(m);
    const gridRows: number[] = [];
    for (let m = 0.1; m < pL - 0.01; m += 0.1) gridRows.push(m);

    return (
      <div className="flex flex-1 flex-col items-center justify-center p-3">
        <div className="mb-2.5 flex w-full flex-wrap items-center justify-between gap-2 border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-1.5 text-xs rounded-lg">
          <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
            <span>
              {t('simpleLayer')} {layer.layerIndex + 1} • {layer.boxType}
              {layer.unevenSupport && <strong className="ml-2 text-amber-700 dark:text-amber-300">
                {lang === 'th' ? 'รองรับต่างระดับ' : 'Uneven support'}
              </strong>}
            </span>
            {hasNoStack && (
              <span className="inline-flex items-center gap-0.5 border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 rounded-md">
                <Lock className="h-2.5 w-2.5" />
                {t('noStackBadge')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
            <span>
              {t('simpleHeight')} {layer.height.toFixed(2)}m
            </span>
            <span className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 font-bold text-slate-800 dark:text-slate-100 rounded-md">
              {layer.boxes.length} {t('simpleBoxes')} •{' '}
              {layer.areaUtilizationPct.toFixed(0)}%
            </span>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full max-w-[540px] h-auto select-none"
          role="img"
          aria-label={lang === 'th'
            ? `ผัง 2D พาเลต ${pallet.palletNumber} ชั้น ${layer.layerIndex + 1}`
            : `2D plan · Pallet ${pallet.palletNumber} · Layer ${layer.layerIndex + 1}`}
        >
          <rect
            x={0}
            y={0}
            width={svgW}
            height={svgH}
            rx={4}
            fill="#f8fafc"
            stroke="#e2e8f0"
          />

          <text
            x={PAD_X + drawW / 2}
            y={17}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="700"
            fill="#334155"
          >
            {edgeName('back', lang)} (y = {pL.toFixed(2)}m) — {pW.toFixed(2)}m
          </text>
          <text
            x={PAD_X + drawW / 2}
            y={svgH - 10}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="700"
            fill="#0f172a"
          >
            {edgeName('front', lang)} (y = 0.00m) — {pW.toFixed(2)}m
          </text>
          <text
            x={16}
            y={PAD_Y + drawH / 2}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="700"
            fill="#334155"
            transform={`rotate(-90 16 ${PAD_Y + drawH / 2})`}
          >
            {edgeName('left', lang)} (x = 0) — {pL.toFixed(2)}m
          </text>
          <text
            x={svgW - 16}
            y={PAD_Y + drawH / 2}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="700"
            fill="#334155"
            transform={`rotate(90 ${svgW - 16} ${PAD_Y + drawH / 2})`}
          >
            {edgeName('right', lang)} (x = {pW.toFixed(2)}m)
          </text>

          {/* Pallet Footprint */}
          <rect
            x={PAD_X}
            y={PAD_Y}
            width={drawW}
            height={drawH}
            fill="#ffffff"
            stroke="#0f172a"
            strokeWidth={2}
          />

          {/* 0.10m Grid */}
          <g stroke="#e2e8f0" strokeWidth={0.8}>
            {gridCols.map((m) => {
              const gx = PAD_X + (m / pW) * drawW;
              return (
                <line
                  key={`gx-${m.toFixed(2)}`}
                  x1={gx}
                  y1={PAD_Y}
                  x2={gx}
                  y2={PAD_Y + drawH}
                />
              );
            })}
            {gridRows.map((m) => {
              const gy = PAD_Y + ((pL - m) / pL) * drawH;
              return (
                <line
                  key={`gy-${m.toFixed(2)}`}
                  x1={PAD_X}
                  y1={gy}
                  x2={PAD_X + drawW}
                  y2={gy}
                />
              );
            })}
          </g>

          {/* 4-Side Meter Rulers */}
          <g fontSize="9" fontFamily="monospace" fill="#475569">
            {xTicks.map((m) => {
              const tx = PAD_X + (m / pW) * drawW;
              return (
                <g key={`xt-${m}`}>
                  <line
                    x1={tx}
                    y1={PAD_Y - 6}
                    x2={tx}
                    y2={PAD_Y}
                    stroke="#64748b"
                  />
                  <text x={tx} y={PAD_Y - 10} textAnchor="middle">
                    {m.toFixed(1)}
                  </text>
                  <line
                    x1={tx}
                    y1={PAD_Y + drawH}
                    x2={tx}
                    y2={PAD_Y + drawH + 6}
                    stroke="#64748b"
                  />
                  <text x={tx} y={PAD_Y + drawH + 17} textAnchor="middle">
                    {m.toFixed(1)}
                  </text>
                </g>
              );
            })}
            {yTicks.map((m) => {
              const ty = PAD_Y + ((pL - m) / pL) * drawH;
              return (
                <g key={`yt-${m}`}>
                  <line
                    x1={PAD_X - 6}
                    y1={ty}
                    x2={PAD_X}
                    y2={ty}
                    stroke="#64748b"
                  />
                  <text x={PAD_X - 10} y={ty + 3} textAnchor="end">
                    {m.toFixed(1)}
                  </text>
                  <line
                    x1={PAD_X + drawW}
                    y1={ty}
                    x2={PAD_X + drawW + 6}
                    y2={ty}
                    stroke="#64748b"
                  />
                  <text x={PAD_X + drawW + 10} y={ty + 3} textAnchor="start">
                    {m.toFixed(1)}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Strict Perimeter Line */}
          <rect
            x={PAD_X - 2}
            y={PAD_Y - 2}
            width={drawW + 4}
            height={drawH + 4}
            fill="none"
            stroke="#dc2626"
            strokeWidth={1.3}
            strokeDasharray="6 4"
            opacity={0.7}
          />

          {/* Placed Boxes */}
          {layer.boxes.map((box) => {
            const { x, y, w, h } = boxToSvgRect(
              box,
              pW,
              pL,
              PAD_X,
              PAD_Y,
              drawW,
              drawH,
            );
            const textColor = getContrastTextColor(box.color);
            const isSelected = selectedBoxId === box.id;
            const isMoved = Boolean(box.movedFromBinTime);
            const isCompact = w < 100 || h < 86;
            const labelInfo = getLabelArrowBadge(box.labelEdge, lang);

            const renderOutwardLabelStrip = () => {
              const stripT = 16;
              const margin = 4;

              if (box.labelEdge === 'back' || box.labelEdge === 'front') {
                const stripW = Math.min(w - 8, 72);
                const sx = x + (w - stripW) / 2;
                const sy =
                  box.labelEdge === 'back'
                    ? y + margin
                    : y + h - stripT - margin;
                return (
                  <g>
                    <rect
                      x={sx}
                      y={sy}
                      width={stripW}
                      height={stripT}
                      rx={2}
                      fill="#ffffff"
                      stroke="#0f172a"
                      strokeWidth={1}
                    />
                    <text
                      x={sx + stripW / 2}
                      y={sy + 11.5}
                      textAnchor="middle"
                      fontSize={stripW < 54 ? '8.5' : '9'}
                      fontWeight="800"
                      fill="#0f172a"
                    >
                      {stripW < 50 ? labelInfo.shortArrow : labelInfo.text}
                    </text>
                  </g>
                );
              }

              const stripH = Math.min(h - 8, 68);
              const sx =
                box.labelEdge === 'left'
                  ? x + margin
                  : x + w - stripT - margin;
              const sy = y + (h - stripH) / 2;
              const rot = box.labelEdge === 'left' ? -90 : 90;
              return (
                <g>
                  <rect
                    x={sx}
                    y={sy}
                    width={stripT}
                    height={stripH}
                    rx={2}
                    fill="#ffffff"
                    stroke="#0f172a"
                    strokeWidth={1}
                  />
                  <text
                    x={sx + stripT / 2}
                    y={sy + stripH / 2 + 3}
                    textAnchor="middle"
                    fontSize={stripH < 54 ? '8.5' : '9'}
                    fontWeight="800"
                    fill="#0f172a"
                    transform={`rotate(${rot} ${sx + stripT / 2} ${sy + stripH / 2})`}
                  >
                    {stripH < 50 ? labelInfo.shortArrow : labelInfo.text}
                  </text>
                </g>
              );
            };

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
                <title>{`${box.fgCode} · ${box.boxNo} · ${tagSideLabel(box.labelEdge, lang)}`}</title>
                <rect
                  x={x + 1.5}
                  y={y + 1.5}
                  width={Math.max(2, w - 3)}
                  height={Math.max(2, h - 3)}
                  rx={3}
                  fill={box.color}
                  stroke={
                    isSelected
                      ? '#1d4ed8'
                      : isMoved
                        ? '#f59e0b'
                        : '#0f172a'
                  }
                  strokeWidth={isSelected ? 3 : isMoved ? 2.4 : 1.4}
                  strokeDasharray={isMoved && !isSelected ? '5 3' : undefined}
                />

                {renderOutwardLabelStrip()}

                <text
                  x={centerX}
                  y={centerY - (isCompact ? 6 : 11)}
                  textAnchor="middle"
                  fontSize={isCompact ? '9.5' : '11.5'}
                  fontWeight="800"
                  fontFamily="monospace"
                  fill={textColor}
                >
                  {box.fgCode.length > 12
                    ? `${box.fgCode.slice(0, 11)}…`
                    : box.fgCode}
                </text>

                <text
                  x={centerX}
                  y={centerY + (isCompact ? 5 : 4)}
                  textAnchor="middle"
                  fontSize={isCompact ? '8' : '9.5'}
                  fontWeight="700"
                  fill={textColor}
                  opacity={0.95}
                >
                  {box.boxNo} • {box.rotated ? '90°' : '0°'}
                </text>

                <text
                  x={centerX}
                  y={centerY + (isCompact ? 15 : 18)}
                  textAnchor="middle"
                  fontSize={isCompact ? '7.5' : '9'}
                  fontFamily="monospace"
                  fill={textColor}
                  opacity={0.85}
                >
                  {box.width.toFixed(2)}×{box.length.toFixed(2)}×
                  {box.height.toFixed(2)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  };

  const renderAllLayersSummary = () => {
    const miniW = 160;
    const miniH = Math.round((miniW * pL) / pW);
    const mPad = 12;

    return (
      <div className="p-3">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {pallet.layers.map((layer) => {
            const hasMoved = layer.boxes.some((b) => Boolean(b.movedFromBinTime));
            return (
              <button
                key={layer.layerIndex}
                type="button"
                onClick={() => setTab(layer.layerIndex)}
                className="flex flex-col border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-left hover:border-teal-500 rounded-xl cursor-pointer"
              >
                <div className="mb-1.5 flex items-center justify-between gap-1 text-xs">
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {t('simpleLayer')} {layer.layerIndex + 1}
                  </span>
                  <span className="border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:text-slate-300 rounded-md">
                    {layer.boxType}
                  </span>
                </div>

                <div className="mx-auto w-full max-w-[180px]">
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
                      const rect = boxToSvgRect(
                        box,
                        pW,
                        pL,
                        mPad,
                        mPad,
                        miniW,
                        miniH,
                      );
                      const textCol = getContrastTextColor(box.color);
                      const arrow = LABEL_ARROWS[box.labelEdge];
                      return (
                        <g key={box.id}>
                          <rect
                            x={rect.x + 1}
                            y={rect.y + 1}
                            width={Math.max(2, rect.w - 2)}
                            height={Math.max(2, rect.h - 2)}
                            rx={2}
                            fill={box.color}
                            stroke={box.movedFromBinTime ? '#f59e0b' : '#0f172a'}
                            strokeWidth={box.movedFromBinTime ? 1.8 : 1}
                          />
                          <text
                            x={rect.x + rect.w / 2}
                            y={rect.y + rect.h / 2 + 3}
                            textAnchor="middle"
                            fontSize="8.5"
                            fontWeight="700"
                            fill={textCol}
                          >
                            {arrow} {box.boxNo}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div className="mt-1.5 flex items-center justify-between border-t border-slate-100 pt-1.5 font-mono text-[11px] text-slate-600">
                  <span>
                    {layer.boxes.length} • H {layer.height.toFixed(2)}m
                  </span>
                  <span className="font-bold text-slate-800">
                    {layer.areaUtilizationPct.toFixed(0)}%
                  </span>
                </div>
                {hasMoved && (
                  <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700">
                    <ArrowRightLeft className="h-3 w-3" />
                    {t('movedBadge')}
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
    <div className="panel-card flex h-full flex-col overflow-hidden">
      <div className="panel-header">
        <div className="flex items-center gap-1.5">
          <LayoutGrid className="h-4 w-4 text-teal-600 dark:text-teal-400" />
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            2D ({pW.toFixed(2)} × {pL.toFixed(2)}m)
          </span>
        </div>
      </div>

      {/* Layer Switcher Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-2.5 py-1.5">
        {pallet.layers.map((layer) => {
          const isActive = currentTab === layer.layerIndex;
          return (
            <button
              key={layer.layerIndex}
              type="button"
              onClick={() => setTab(layer.layerIndex)}
              className={`flex items-center gap-1 whitespace-nowrap border px-2.5 py-1 text-[11px] font-bold rounded-lg cursor-pointer transition-colors ${
                isActive
                  ? 'border-teal-600 bg-teal-700 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>
                {t('simpleLayer')} {layer.layerIndex + 1}
              </span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setTab('all')}
          className={`ml-auto flex items-center gap-1 whitespace-nowrap px-2 py-1 text-[11px] font-bold rounded-[3px] cursor-pointer ${
            currentTab === 'all' ? 'btn-primary py-1' : 'btn-flat py-1'
          }`}
        >
          <LayoutGrid className="h-3 w-3" />
          <span>{t('allLayers')}</span>
        </button>
      </div>

      {pallet.layers.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400">—</div>
      ) : currentTab === 'all' ? (
        renderAllLayersSummary()
      ) : (
        selectedLayer && renderSingleLayerBlueprint(selectedLayer)
      )}
    </div>
  );
};
