import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Move, RotateCw, Trash2 } from 'lucide-react';
import type { Lang } from '../../i18n/translations';
import type { LabelEdge, PalletSettings, PlacedBox } from '../../types/milkrun';

export function computeOutwardLabelEdge(
  x: number,
  y: number,
  width: number,
  length: number,
  palletW: number,
  palletL: number
): LabelEdge {
  const distFront = Math.abs(y);
  const distBack = Math.abs(palletL - (y + length));
  const distLeft = Math.abs(x);
  const distRight = Math.abs(palletW - (x + width));

  const min = Math.min(distFront, distBack, distLeft, distRight);
  if (min === distFront) return 'front';
  if (min === distBack) return 'back';
  if (min === distLeft) return 'left';
  return 'right';
}

export interface InteractivePalletDeckProps {
  boxes: PlacedBox[];
  layerIndex: number;
  settings: PalletSettings;
  selectedBoxId: string | null;
  lang: Lang;
  darkMode?: boolean;
  onSelectBox: (boxId: string | null) => void;
  onDropNewBox: (boxNo: string, x: number, y: number, rotated: boolean) => void;
  onMoveBox: (boxId: string, x: number, y: number) => void;
  onRotateBox: (boxId: string) => void;
  onDeleteBox: (boxId: string) => void;
  onBeginBoxDrag?: () => void;
  onEndBoxDrag?: (boxId: string) => void;
}

const MARGIN_M = 0.22; // extra visual margin around pallet so overflow boxes are visible
const SCALE = 260; // px per meter inside SVG viewBox

function snapCm(v: number): number {
  return Math.round(v * 100) / 100;
}

export const InteractivePalletDeck: React.FC<InteractivePalletDeckProps> = React.memo(({
  boxes,
  layerIndex,
  settings,
  selectedBoxId,
  lang,
  darkMode = false,
  onSelectBox,
  onDropNewBox,
  onMoveBox,
  onRotateBox,
  onDeleteBox,
  onBeginBoxDrag,
  onEndBoxDrag,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });

  const pw = settings.palletWidth;
  const pl = settings.palletLength;

  const totalW = pw + MARGIN_M * 2;
  const totalL = pl + MARGIN_M * 2;
  const vbW = totalW * SCALE;
  const vbH = totalL * SCALE;

  // Convert pallet (x, y) in meters (y=0 front bottom, y=pl back top) to SVG coords
  const toSvgX = (x: number) => (x + MARGIN_M) * SCALE;
  const toSvgY = (y: number, hM = 0) => (pl - (y + hM) + MARGIN_M) * SCALE;

  const clientToPalletMeters = useCallback(
    (clientX: number, clientY: number): { mx: number; my: number } => {
      const svg = svgRef.current;
      if (!svg) return { mx: pw / 2, my: pl / 2 };
      const rect = svg.getBoundingClientRect();
      const normX = (clientX - rect.left) / Math.max(1, rect.width);
      const normY = (clientY - rect.top) / Math.max(1, rect.height);
      const svgX = normX * totalW;
      const svgY = normY * totalL;
      const mx = svgX - MARGIN_M;
      const my = pl - (svgY - MARGIN_M);
      return { mx, my };
    },
    [pw, pl, totalW, totalL]
  );

  // Pointer move / up listeners while dragging an existing box
  useEffect(() => {
    if (!draggingId) return;

    const handleMove = (e: PointerEvent) => {
      const { mx, my } = clientToPalletMeters(e.clientX, e.clientY);
      const nextX = snapCm(
        Math.max(-MARGIN_M, Math.min(pw + MARGIN_M - 0.1, mx - dragOffsetRef.current.dx))
      );
      const nextY = snapCm(
        Math.max(-MARGIN_M, Math.min(pl + MARGIN_M - 0.1, my - dragOffsetRef.current.dy))
      );
      onMoveBox(draggingId, nextX, nextY);
    };

    const handleUp = () => {
      const finishedId = draggingId;
      setDraggingId(null);
      if (finishedId) onEndBoxDrag?.(finishedId);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [draggingId, clientToPalletMeters, onMoveBox, onEndBoxDrag, pw, pl]);

  const handleDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const raw =
      e.dataTransfer.getData('application/json') ||
      e.dataTransfer.getData('text/plain');
    if (!raw) return;

    try {
      const payload = JSON.parse(raw) as { boxNo?: string; rotated?: boolean };
      if (!payload.boxNo) return;
      const { mx, my } = clientToPalletMeters(e.clientX, e.clientY);
      onDropNewBox(payload.boxNo, snapCm(mx), snapCm(my), Boolean(payload.rotated));
    } catch {
      onDropNewBox(raw, snapCm(pw / 2), snapCm(pl / 2), false);
    }
  };

  const selectedBox = boxes.find((b) => b.id === selectedBoxId) ?? null;
  const overflowCount = boxes.filter((b) => b.isOverflow).length;

  // Grid lines every 0.10m across the pallet
  const xGrid: number[] = [];
  for (let gx = 0; gx <= pw + 1e-6; gx += 0.1) xGrid.push(Math.round(gx * 10) / 10);
  const yGrid: number[] = [];
  for (let gy = 0; gy <= pl + 1e-6; gy += 0.1) yGrid.push(Math.round(gy * 10) / 10);

  return (
    <div className="panel-card flex h-full flex-col overflow-hidden">
      <div className="panel-header">
        <span className="inline-flex items-center gap-1.5">
          <Move className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>
            {lang === 'th'
              ? `พื้นที่วางพาเลท (Layer ${layerIndex + 1})`
              : `Interactive Deck (Layer ${layerIndex + 1})`}
          </span>
        </span>

        <div className="flex items-center gap-1.5">
          {overflowCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
              <AlertTriangle className="h-3 w-3" />
              {lang === 'th'
                ? `ล้น/ซ้อนทับ ${overflowCount} ใบ`
                : `Overflow ${overflowCount}`}
            </span>
          )}

          {selectedBox && (
            <>
              <button
                type="button"
                onClick={() => onRotateBox(selectedBox.id)}
                className="btn-flat py-1 text-[11px]"
                title={lang === 'th' ? 'หมุนกล่อง 90°' : 'Rotate 90°'}
              >
                <RotateCw className="h-3 w-3" />
                <span>90°</span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteBox(selectedBox.id)}
                className="btn-flat py-1 text-[11px] text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                title={lang === 'th' ? 'ลบกล่องที่เลือก' : 'Delete Selected'}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center p-3">
        <div
          className={`w-full max-w-[440px] rounded-xl border-2 border-dashed p-2 transition ${
            isDragOver
              ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
              : 'border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-900/50'
          }`}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${vbW} ${vbH}`}
            className="h-auto w-full select-none touch-none"
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={(e) => {
              if (e.target === svgRef.current) onSelectBox(null);
            }}
          >
            {/* Outer overflow zone background */}
            <rect
              x={0}
              y={0}
              width={vbW}
              height={vbH}
              fill={darkMode ? '#0f172a' : '#f8fafc'}
              rx={8}
            />

            {/* Pallet Deck Surface */}
            <rect
              x={toSvgX(0)}
              y={toSvgY(0, pl)}
              width={pw * SCALE}
              height={pl * SCALE}
              fill={darkMode ? '#1e293b' : '#ffffff'}
              stroke={darkMode ? '#475569' : '#94a3b8'}
              strokeWidth={2}
            />

            {/* 0.10m Grid lines */}
            {xGrid.map((gx) => (
              <line
                key={`gx-${gx}`}
                x1={toSvgX(gx)}
                y1={toSvgY(0, pl)}
                x2={toSvgX(gx)}
                y2={toSvgY(0, 0)}
                stroke={darkMode ? '#334155' : '#e2e8f0'}
                strokeWidth={0.8}
              />
            ))}
            {yGrid.map((gy) => (
              <line
                key={`gy-${gy}`}
                x1={toSvgX(0)}
                y1={toSvgY(gy)}
                x2={toSvgX(pw)}
                y2={toSvgY(gy)}
                stroke={darkMode ? '#334155' : '#e2e8f0'}
                strokeWidth={0.8}
              />
            ))}

            {/* Edge labels */}
            <text
              x={toSvgX(pw / 2)}
              y={toSvgY(0, pl) - 10}
              textAnchor="middle"
              fontSize={11}
              fontWeight={700}
              fill={darkMode ? '#94a3b8' : '#64748b'}
            >
              BACK ({pw.toFixed(2)}m)
            </text>
            <text
              x={toSvgX(pw / 2)}
              y={toSvgY(0, 0) + 16}
              textAnchor="middle"
              fontSize={11}
              fontWeight={700}
              fill={darkMode ? '#818cf8' : '#4f46e5'}
            >
              FRONT (y=0)
            </text>
            <text
              x={toSvgX(0) - 10}
              y={toSvgY(pl / 2)}
              textAnchor="middle"
              fontSize={10}
              fontWeight={700}
              fill={darkMode ? '#94a3b8' : '#64748b'}
              transform={`rotate(-90 ${toSvgX(0) - 10} ${toSvgY(pl / 2)})`}
            >
              LEFT ({pl.toFixed(2)}m)
            </text>
            <text
              x={toSvgX(pw) + 14}
              y={toSvgY(pl / 2)}
              textAnchor="middle"
              fontSize={10}
              fontWeight={700}
              fill={darkMode ? '#94a3b8' : '#64748b'}
              transform={`rotate(90 ${toSvgX(pw) + 14} ${toSvgY(pl / 2)})`}
            >
              RIGHT
            </text>

            {/* Empty drop hint */}
            {boxes.length === 0 && (
              <text
                x={toSvgX(pw / 2)}
                y={toSvgY(pl / 2)}
                textAnchor="middle"
                fontSize={13}
                fontWeight={600}
                fill={darkMode ? '#64748b' : '#94a3b8'}
              >
                {lang === 'th'
                  ? 'ลากกล่องจากด้านซ้ายมาวางที่นี่'
                  : 'Drag & drop boxes here'}
              </text>
            )}

            {/* Placed Boxes */}
            {boxes.map((box) => {
              const bx = toSvgX(box.x);
              const by = toSvgY(box.y, box.length);
              const bw = box.width * SCALE;
              const bh = box.length * SCALE;
              const isSelected = box.id === selectedBoxId;
              const isOverflow = Boolean(box.isOverflow);

              // Outward-facing Tag badge coordinates
              let tagX = bx + bw / 2;
              let tagY = by + bh - 8;
              let tagText = '▼ TAG';
              if (box.labelEdge === 'back') {
                tagX = bx + bw / 2;
                tagY = by + 11;
                tagText = '▲ TAG';
              } else if (box.labelEdge === 'left') {
                tagX = bx + 18;
                tagY = by + bh / 2 + 3;
                tagText = '◀ TAG';
              } else if (box.labelEdge === 'right') {
                tagX = bx + bw - 18;
                tagY = by + bh / 2 + 3;
                tagText = 'TAG ▶';
              }

              return (
                <g
                  key={box.id}
                  className="cursor-grab active:cursor-grabbing"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onSelectBox(box.id);
                    onBeginBoxDrag?.();
                    const { mx, my } = clientToPalletMeters(e.clientX, e.clientY);
                    dragOffsetRef.current = {
                      dx: mx - box.x,
                      dy: my - box.y,
                    };
                    setDraggingId(box.id);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onRotateBox(box.id);
                  }}
                >
                  <rect
                    x={bx}
                    y={by}
                    width={bw}
                    height={bh}
                    rx={4}
                    fill={isOverflow ? '#ef4444' : box.color}
                    fillOpacity={isOverflow ? 0.55 : 0.88}
                    stroke={
                      isOverflow
                        ? '#b91c1c'
                        : isSelected
                          ? '#4f46e5'
                          : '#0f172a'
                    }
                    strokeWidth={isSelected || isOverflow ? 2.8 : 1.2}
                  />

                  {/* Box No */}
                  <text
                    x={bx + bw / 2}
                    y={by + bh / 2 - 2}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={800}
                    fill="#ffffff"
                    pointerEvents="none"
                  >
                    {box.boxNo}
                  </text>
                  <text
                    x={bx + bw / 2}
                    y={by + bh / 2 + 10}
                    textAnchor="middle"
                    fontSize={9}
                    fontWeight={600}
                    fill="#f8fafc"
                    pointerEvents="none"
                  >
                    {box.width.toFixed(2)}×{box.length.toFixed(2)}
                    {box.rotated ? ' 90°' : ''}
                  </text>

                  {/* Outward TAG pill */}
                  <rect
                    x={tagX - 20}
                    y={tagY - 8}
                    width={40}
                    height={12}
                    rx={3}
                    fill="#ffffff"
                    fillOpacity={0.92}
                    pointerEvents="none"
                  />
                  <text
                    x={tagX}
                    y={tagY + 1}
                    textAnchor="middle"
                    fontSize={7.5}
                    fontWeight={800}
                    fill={isOverflow ? '#b91c1c' : '#0f172a'}
                    pointerEvents="none"
                  >
                    {tagText}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {lang === 'th'
              ? '• ลากกล่องเพื่อย้ายตำแหน่งอิสระ'
              : '• Drag boxes freely anywhere'}
          </span>
          <span>
            {lang === 'th'
              ? '• ดับเบิลคลิกที่กล่องเพื่อหมุน 90°'
              : '• Double-click a box to rotate 90°'}
          </span>
          <span>
            {lang === 'th'
              ? '• Tag หันออกด้านนอกอัตโนมัติ'
              : '• Tag faces outward automatically'}
          </span>
        </div>
      </div>
    </div>
  );
});
