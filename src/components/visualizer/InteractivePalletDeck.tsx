import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Move, RotateCw, Trash2 } from 'lucide-react';
import { edgeName, tagSideLabel, type Lang } from '../../i18n/translations';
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
  /** Boxes of the layer below, drawn as outlines so upper boxes can be lined up on them. */
  belowBoxes?: PlacedBox[];
  layerIndex: number;
  settings: PalletSettings;
  selectedBoxId: string | null;
  lang: Lang;
  darkMode?: boolean;
  onSelectBox: (boxId: string | null) => void;
  onDropNewBox: (boxNo: string, x: number, y: number, rotated: boolean) => void;
  /** `exact` skips snapping to nearby edges (keyboard nudges). */
  onMoveBox: (boxId: string, x: number, y: number, exact?: boolean) => void;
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
  belowBoxes = [],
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
      const matrix = svg.getScreenCTM();
      if (!matrix) return { mx: pw / 2, my: pl / 2 };
      const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
      return { mx: point.x / SCALE - MARGIN_M, my: pl - (point.y / SCALE - MARGIN_M) };
    },
    [pw, pl]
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
      <div className="panel-header flex-wrap gap-1">
        <span className="inline-flex items-center gap-1.5">
          <Move className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
          <span>
            {lang === 'th'
              ? `ผังจัดกล่อง · ชั้นกล่อง ${layerIndex + 1}`
              : `Layout · Box layer ${layerIndex + 1}`}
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
                className="btn-flat min-h-9 py-1 text-[11px]"
                title={lang === 'th' ? 'หมุนกล่อง 90°' : 'Rotate 90°'}
              >
                <RotateCw className="h-3 w-3" />
                <span>90°</span>
              </button>
              <button
                type="button"
                onClick={() => onDeleteBox(selectedBox.id)}
                className="btn-flat min-h-9 py-1 text-[11px] text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                title={lang === 'th' ? 'ลบกล่องที่เลือก' : 'Delete Selected'}
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 p-1.5">
        <div
          className={`h-full w-full rounded-xl border border-dashed transition ${
            isDragOver
              ? 'border-teal-500 bg-teal-50/40 dark:bg-teal-950/30'
              : 'border-slate-200 bg-slate-50/60 dark:border-slate-700 dark:bg-slate-900/50'
          }`}
        >
          <svg
            ref={svgRef}
            viewBox={`0 0 ${vbW} ${vbH}`}
            className="h-full w-full select-none touch-none"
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
              {edgeName('back', lang)} ({pw.toFixed(2)}m)
            </text>
            <text
              x={toSvgX(pw / 2)}
              y={toSvgY(0, 0) + 16}
              textAnchor="middle"
              fontSize={11}
              fontWeight={700}
              fill={darkMode ? '#818cf8' : '#4f46e5'}
            >
              {edgeName('front', lang)} (y=0)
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
              {edgeName('left', lang)} ({pl.toFixed(2)}m)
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
              {edgeName('right', lang)}
            </text>

            {/* Layer below: outlines only, so boxes on this layer can be lined up on them */}
            {belowBoxes.map((box) => (
              <rect key={`below-${box.id}`} x={toSvgX(box.x)} y={toSvgY(box.y, box.length)}
                width={box.width * SCALE} height={box.length * SCALE} rx={4}
                fill={box.color} fillOpacity={0.12} stroke={darkMode ? '#94a3b8' : '#64748b'}
                strokeWidth={1.2} strokeDasharray="5 4" pointerEvents="none" />
            ))}

            {/* Empty drop hint */}
            {boxes.length === 0 && belowBoxes.length === 0 && (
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

              const horizontal = box.labelEdge === 'front' || box.labelEdge === 'back';
              const edgeX = bx + (box.labelEdge === 'right' ? bw : 0);
              const edgeY = by + (box.labelEdge === 'front' ? bh : 0);
              const showSize = bw >= 74 && bh >= 48;
              const code = box.boxNo;
              const codeWidth = code.length * 6 > bw - 4 ? Math.max(1, bw - 4) : undefined;
              const dimensions = [box.width, box.length, box.height].map((size) => size.toFixed(2)).join(' × ');
              const tagLabel = tagSideLabel(box.labelEdge, lang);
              const boxName = `${code} · ${dimensions} m · ${tagLabel}`;

              return (
                <g
                  key={box.id}
                  className="cursor-grab outline-none focus-visible:opacity-75 active:cursor-grabbing"
                  role="button" tabIndex={0} aria-label={boxName}
                  onKeyDown={(event) => {
                    const step = event.shiftKey ? 0.1 : 0.01;
                    const nudge = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[event.key];
                    if (event.key === 'Enter' || event.key === ' ') onSelectBox(box.id);
                    else if (nudge) {
                      onSelectBox(box.id);
                      onBeginBoxDrag?.();
                      onMoveBox(box.id, snapCm(box.x + nudge[0]), snapCm(box.y + nudge[1]), true);
                      onEndBoxDrag?.(box.id);
                    } else if (event.key === 'r' || event.key === 'R') onRotateBox(box.id);
                    else if (event.key === 'Delete' || event.key === 'Backspace') onDeleteBox(box.id);
                    else return;
                    event.preventDefault();
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.focus();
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

                  <title>{boxName}</title>
                  <text x={bx + bw * 0.5} y={by + bh * 0.5 - (showSize ? 5 : 0)}
                    textAnchor="middle" dominantBaseline="central" fontSize={Math.min(11, bh * 0.43)}
                    textLength={codeWidth} lengthAdjust="spacingAndGlyphs"
                    fontWeight={800} fill="#ffffff" stroke="#0f172a" strokeWidth={1.2}
                    paintOrder="stroke" pointerEvents="none">
                    {code}
                  </text>
                  {showSize && <text x={bx + bw * 0.5} y={by + bh * 0.5 + 9}
                    textAnchor="middle" fontSize={8} fontWeight={600} fill="#f8fafc"
                    stroke="#0f172a" strokeWidth={1} paintOrder="stroke" pointerEvents="none">
                    {box.width.toFixed(2)}×{box.length.toFixed(2)}{box.rotated ? ' 90°' : ''}
                  </text>}
                  <line
                    x1={horizontal ? bx + bw * 0.36 : edgeX} x2={horizontal ? bx + bw * 0.64 : edgeX}
                    y1={horizontal ? edgeY : by + bh * 0.36} y2={horizontal ? edgeY : by + bh * 0.64}
                    stroke="#f8fafc" strokeWidth={3} strokeLinecap="round" pointerEvents="none">
                    <title>{tagLabel}</title>
                  </line>
                </g>
              );
            })}
          </svg>
        </div>


      </div>
      {!selectedBox && boxes.length > 0 && <p className="shrink-0 border-t border-slate-200 px-2 py-1.5 text-[11px] text-slate-500 dark:border-slate-700">
        {lang === 'th'
          ? 'ลากเพื่อย้าย (ดูดติดขอบกล่องข้างเคียง) · ดับเบิลคลิกหรือกด R หมุน · ลูกศรขยับ 1 ซม. (Shift = 10 ซม.) · Delete ลบ · Ctrl+Z ย้อนกลับ'
          : 'Drag to move (snaps to nearby edges) · Double-click or R to rotate · Arrows move 1 cm (Shift = 10 cm) · Delete removes · Ctrl+Z undoes'}
      </p>}
      {selectedBox && <output aria-label={lang === 'th' ? 'รายละเอียดกล่องที่เลือก' : 'Selected box details'}
        className="shrink-0 break-words border-t border-slate-200 px-2 py-1.5 text-xs dark:border-slate-700">
        <strong className="font-mono">{selectedBox.boxNo}</strong>
        {' · '}{[selectedBox.width, selectedBox.length, selectedBox.height].map((size) => size.toFixed(2)).join(' × ')} m
        {' · '}{tagSideLabel(selectedBox.labelEdge, lang)}
      </output>}
    </div>
  );
});
