import { isRackType } from '../../types/rack';
import { ChoiceField } from '../shared/ChoiceField';
import { FixedBoxThumbnail } from '../visualizer/Box3DPreview';
import { findPalletStackBlock, resolveBoxStack, type StackInputBox } from '../../engine/palletStacking';
import { getSupplierBoxCodes, palletPatternKey } from '../../types/palletPattern';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Layers,
  Plus,
  Save,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import { boxesOverlap2D, chooseOutwardLabelEdge, isBoxOutwardFacing } from '../../engine';
import type { BoxMasterRecord } from '../../types/boxMaster';
import type { FgMasterRecord } from '../../types/fgMaster';
import {
  getNetStackableHeight,
  type PalletLayer,
  type PalletPlan,
  type PalletSettings,
  type PlacedBox,
} from '../../types/milkrun';
import type {
  PalletPatternBox,
  PalletPatternTemplate,
} from '../../types/palletPattern';
import {
  InteractivePalletDeck,
  Pallet3DView,
  drawIsometricBoxOnCanvas,
} from '../visualizer';

export interface PalletSimulatorViewProps {
  boxMasters: BoxMasterRecord[];
  fgMasters: FgMasterRecord[];
  settings: PalletSettings;
  savedPatterns: PalletPatternTemplate[];
  lang: Lang;
  darkMode: boolean;
  onSavePattern: (pattern: PalletPatternTemplate) => boolean;
  onDeletePattern: (id: string) => boolean;
}

interface SimPlacedBox {
  id: string;
  boxNo: string;
  layerIndex: number;
  x: number;
  y: number;
  rotated: boolean;
}

const SNAP_DISTANCE_M = 0.03;

/** The closest target within the snap distance, or the value itself. */
function snapToNearest(value: number, targets: number[]): number {
  let best = value;
  let distance = SNAP_DISTANCE_M;
  for (const target of targets) {
    const gap = Math.abs(target - value);
    if (gap <= distance) {
      distance = gap;
      best = Math.round(target * 1000) / 1000;
    }
  }
  return best;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function boxesFromPattern(pattern?: PalletPatternTemplate): SimPlacedBox[] {
  return pattern?.boxes.map((box, index) => ({
    id: `${pattern.id}-${index}`, boxNo: box.boxNo, x: box.x, y: box.y,
    layerIndex: box.layerIndex, rotated: box.rotated,
  })) ?? [];
}

function layoutSignature(boxes: readonly Omit<SimPlacedBox, 'id'>[]) {
  return JSON.stringify(boxes.map(({ boxNo, x, y, layerIndex, rotated }) =>
    [boxNo.trim().toUpperCase(), round3(x), round3(y), layerIndex, rotated]).sort());
}

type DraftSnapshot = { boxes: SimPlacedBox[]; layers: number; undo: SimPlacedBox[][]; saveError: string };

export const PalletSimulatorView: React.FC<PalletSimulatorViewProps> = ({
  boxMasters,
  fgMasters,
  settings: vehicleSettings,
  savedPatterns,
  lang,
  darkMode,
  onSavePattern,
  onDeletePattern,
}) => {
  const t = createT(lang);
  const settings = useMemo<PalletSettings>(() => ({
    ...vehicleSettings,
    vehicleType: '6w',
  }), [vehicleSettings]);
  const [catalogPage, setCatalogPage] = useState(0);
  const [mobileView, setMobileView] = useState<'2d' | '3d'>('2d');

  // 1. Real Supplier dropdown list from FG Master
  const supplierOptions = useMemo(() => {
    const set = new Set<string>();
    for (const fg of fgMasters) {
      if (fg.supplier.trim()) set.add(fg.supplier.trim());
    }
    if (set.size === 0) set.add('General');
    return Array.from(set).sort();
  }, [fgMasters]);

  const [supplier, setSupplier] = useState(supplierOptions[0] ?? 'General');
  const [deliveryPoint, setDeliveryPoint] = useState('7D');
  const contextKey = palletPatternKey(supplier, deliveryPoint);
  const activeSavedPattern = savedPatterns.find((pattern) =>
    palletPatternKey(pattern.supplier, pattern.deliveryPoint) === contextKey);
  const [activeLayerIndex, setActiveLayerIndex] = useState(0);
  const isRackCode = (code: string) => boxMasters.some(box =>
    box.boxNo.trim().toUpperCase() === code.trim().toUpperCase() && isRackType(box.boxType));
  const canUsePattern = (pattern?: PalletPatternTemplate) =>
    pattern && !pattern.boxes.some(box => isRackCode(box.boxNo));
  const rackFloorNotice = lang === 'th'
    ? 'Rack วางบนพื้นรถโดยตรง ดูผังได้ในหน้าภาพรวมรถ 3D'
    : 'Racks load directly on the truck floor. View them in the 3D truck plan.';
  const [simBoxes, setSimBoxes] = useState(() =>
    boxesFromPattern(canUsePattern(activeSavedPattern) ? activeSavedPattern : undefined));
  const [layerCount, setLayerCount] = useState(() => 1 + Math.max(0, ...simBoxes.map((box) => box.layerIndex)));
  const [undoStack, setUndoStack] = useState<SimPlacedBox[][]>([]);
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);
  const [catalogRotMap, setCatalogRotMap] = useState<Record<string, boolean>>({});
  const [boxSearch, setBoxSearch] = useState('');
  const [saveError, setSaveError] = useState('');
  const [placementNotice, setPlacementNotice] = useState(false);
  const dragOrigin = useRef<SimPlacedBox[]>([]);
  const drafts = useRef(new Map<string, DraftSnapshot>());

  const switchContext = (nextSupplier: string, nextPoint: string, pattern?: PalletPatternTemplate) => {
    const nextKey = palletPatternKey(nextSupplier, nextPoint);
    if (nextKey === contextKey && !pattern) return;
    drafts.current.set(contextKey, { boxes: simBoxes, layers: layerCount, undo: undoStack, saveError });
    const remembered = pattern ? undefined : drafts.current.get(nextKey);
    const saved = pattern ?? savedPatterns.find((entry) => palletPatternKey(entry.supplier, entry.deliveryPoint) === nextKey);
    const next = remembered?.boxes ?? boxesFromPattern(canUsePattern(saved) ? saved : undefined);
    setSupplier(nextSupplier);
    setDeliveryPoint(nextPoint);
    setSimBoxes(next);
    setLayerCount(remembered?.layers ?? 1 + Math.max(0, ...next.map((box) => box.layerIndex)));
    setUndoStack(remembered?.undo ?? []);
    setSaveError(remembered?.saveError ?? '');
    setActiveLayerIndex(0);
    setSelectedBoxId(null);
    setPlacementNotice(false);
    setBoxSearch('');
    setCatalogPage(0);
    dragOrigin.current = [];
  };

  const boxMap = useMemo(() => {
    const m = new Map<string, BoxMasterRecord>();
    for (const b of boxMasters) {
      m.set(b.boxNo.trim().toUpperCase(), b);
    }
    return m;
  }, [boxMasters]);

  const footprintsForLayer = useCallback((boxes: SimPlacedBox[], layerIndex: number) =>
    boxes.filter((box) => box.layerIndex === layerIndex).flatMap((box) => {
      const master = boxMap.get(box.boxNo.trim().toUpperCase());
      return master ? [{
        id: box.id, x: box.x, y: box.y,
        width: box.rotated ? master.length : master.width,
        length: box.rotated ? master.width : master.length,
      }] : [];
    }), [boxMap]);

  const toStackInput = useCallback((box: SimPlacedBox): StackInputBox | null => {
    const master = boxMap.get(box.boxNo.trim().toUpperCase());
    return master ? {
      x: box.x, y: box.y, layerIndex: box.layerIndex,
      width: box.rotated ? master.length : master.width,
      length: box.rotated ? master.width : master.length,
      height: master.height, boxStackable: master.boxStackable,
    } : null;
  }, [boxMap]);

  // Filter boxes strictly to the ones mapped to the selected Supplier in FG Master
  const supplierBoxes = useMemo(() => {
    const supKey = supplier.trim().toUpperCase();
    const boxNos = new Set<string>();
    for (const fg of fgMasters) {
      if (fg.supplier.trim().toUpperCase() === supKey && fg.boxNo.trim()) {
        boxNos.add(fg.boxNo.trim().toUpperCase());
      }
    }
    if (boxNos.size === 0) return [];
    const seen = new Set<string>();
    const list: BoxMasterRecord[] = [];
    for (const b of boxMasters) {
      const k = b.boxNo.trim().toUpperCase();
      if (boxNos.has(k) && !seen.has(k)) {
        seen.add(k);
        list.push(b);
      }
    }
    return list;
  }, [fgMasters, boxMasters, supplier]);

  const filteredSupplierBoxes = useMemo(() => {
    const q = boxSearch.trim().toLowerCase();
    if (!q) return supplierBoxes;
    return supplierBoxes.filter(
      (b) =>
        b.boxNo.toLowerCase().includes(q) ||
        b.boxType.toLowerCase().includes(q) ||
        (b.boxName ?? '').toLowerCase().includes(q)
    );
  }, [supplierBoxes, boxSearch]);

  const catalogPageSize = 6;
  const catalogPageCount = Math.max(1, Math.ceil(filteredSupplierBoxes.length / catalogPageSize));
  const visibleCatalogPage = Math.min(catalogPage, catalogPageCount - 1);
  const visibleBoxes = filteredSupplierBoxes.slice(
    visibleCatalogPage * catalogPageSize, (visibleCatalogPage + 1) * catalogPageSize
  );

  // Compute live PalletPlan + PatternBoxes + Overflow flags from simBoxes
  const { pallet, patternBoxes, overflowCount, blockedTagCount } = useMemo(() => {
    const pw = settings.palletWidth;
    const pl = settings.palletLength;
    const netH = getNetStackableHeight(settings);
    const baseH = settings.usePalletBase ? settings.palletBaseHeight : 0;
    const deckArea = Math.max(0.01, pw * pl);
    const deckNetVol = Math.max(0.001, deckArea * Math.max(0.1, netH));

    const maxLayerIdx = Math.max(
      layerCount - 1,
      simBoxes.reduce((m, b) => Math.max(m, b.layerIndex), 0)
    );

    const layers: PalletLayer[] = [];
    const outPatternBoxes: PalletPatternBox[] = [];
    let zCursor = 0;
    let maxBoxTop = 0;
    let totalVol = 0;
    let totalCount = 0;
    let totalOverflow = 0;
    let blockedTags = 0;

    // Box-on-box: each box sits on the box tops directly beneath it, not on a shared layer plane.
    const known = simBoxes.filter((box) => boxMap.has(box.boxNo.trim().toUpperCase()));
    const stack = resolveBoxStack(known.map((box) => toStackInput(box) as StackInputBox));
    const stackById = new Map(known.map((box, index) => [box.id, stack[index]]));

    for (let li = 0; li <= maxLayerIdx; li++) {
      const layerItems = simBoxes.filter((b) => b.layerIndex === li);
      if (layerItems.length === 0 && li > 0 && li >= layerCount) continue;

      const resolvedInLayer = layerItems
        .map((item) => {
          const bm = boxMap.get(item.boxNo.trim().toUpperCase());
          const resolved = stackById.get(item.id);
          if (!bm || !resolved) return null;
          const w = item.rotated ? bm.length : bm.width;
          const l = item.rotated ? bm.width : bm.length;
          return { item, bm, w, l, h: bm.height, x: item.x, y: item.y, width: w, length: l, z: resolved.z, supported: resolved.supported };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const zStart = resolvedInLayer.length
        ? round3(Math.min(...resolvedInLayer.map((r) => r.z)))
        : round3(zCursor);
      const layerTop = resolvedInLayer.reduce((m, r) => Math.max(m, r.z + r.h), zStart);

      const placedBoxes: PlacedBox[] = resolvedInLayer.map((r, idx) => {
        const visibleEdge = chooseOutwardLabelEdge(r, resolvedInLayer, r.bm.tagSide);
        const labelEdge = visibleEdge ?? r.bm.tagSide ?? 'front';
        if (!visibleEdge) blockedTags++;
        const overlaps = resolvedInLayer.some(
          (other, oIdx) =>
            oIdx !== idx &&
            boxesOverlap2D(
              r.item.x,
              r.item.y,
              r.w,
              r.l,
              other.item.x,
              other.item.y,
              other.w,
              other.l
            )
        );

        const unsupported = !r.supported;
        const boxZ = r.z;
        const outOfBounds =
          r.item.x < -1e-4 ||
          r.item.y < -1e-4 ||
          r.item.x + r.w > pw + 1e-4 ||
          r.item.y + r.l > pl + 1e-4 ||
          boxZ + r.h > netH + 1e-4;

        const isOverflow = outOfBounds || overlaps || unsupported || !visibleEdge;
        if (isOverflow) totalOverflow++;
        maxBoxTop = Math.max(maxBoxTop, boxZ + r.h);

        totalVol += r.w * r.l * r.h;
        totalCount++;

        outPatternBoxes.push({
          boxNo: r.bm.boxNo,
          boxName: r.bm.boxName,
          boxType: r.bm.boxType,
          width: r.w,
          length: r.l,
          height: r.h,
          color: r.bm.color,
          rimColor: r.bm.rimColor,
          baseColor: r.bm.baseColor,
          noPalletStack: r.bm.noPalletStack,
          boxStackable: r.bm.boxStackable,
          tagSide: labelEdge,
          x: round3(r.item.x),
          y: round3(r.item.y),
          z: boxZ,
          rotated: r.item.rotated,
          labelEdge: labelEdge,
          layerIndex: li,
        });

        return {
          id: r.item.id,
          orderId: r.item.id,
          fgCode: r.bm.boxNo,
          partName: r.bm.boxName || r.bm.boxType,
          supplier,
          deliveryPoint,
          boxNo: r.bm.boxNo,
          boxType: r.bm.boxType,
          color: r.bm.color,
          rimColor: r.bm.rimColor,
          baseColor: r.bm.baseColor,
          noPalletStack: r.bm.noPalletStack,
          x: round3(r.item.x),
          y: round3(r.item.y),
          z: boxZ,
          width: r.w,
          length: r.l,
          height: r.h,
          rotated: r.item.rotated,
          labelEdge: labelEdge,
          isOverflow,
        };
      });

      const areaUsed = resolvedInLayer.reduce((s, r) => s + r.w * r.l, 0);
      if (placedBoxes.length > 0 || li === 0) {
        layers.push({
          layerIndex: li,
          zStart,
          height: round3(layerTop - zStart),
          boxType: 'Mixed',
          boxes: placedBoxes,
          areaUtilizationPct: Math.min(100, round1((areaUsed / deckArea) * 100)),
        });
      }
      zCursor = round3(Math.max(zCursor, layerTop));
    }

    const usedHeight = round3(maxBoxTop);
    const stackBlockReason = findPalletStackBlock(layers);
    const builtPallet: PalletPlan = {
      palletNumber: 1,
      truckNumber: 1,
      bayNumber: 1,
      tier: 1,
      binTime: 'SIM',
      deliveryPoint,
      primaryBoxType: 'Mixed',
      isMixedRemainder: true,
      noPalletStack: Boolean(stackBlockReason),
      stackBlockReason,
      suppliers: [supplier],
      layers,
      usedHeight,
      totalHeightWithBase: round3(usedHeight + baseH),
      heightUtilizationPct:
        netH > 0 ? Math.min(100, round1((usedHeight / netH) * 100)) : 0,
      volumeUtilizationPct: Math.min(100, round1((totalVol / deckNetVol) * 100)),
      boxCount: totalCount,
      hasMovedItems: false,
    };

    return {
      pallet: builtPallet,
      patternBoxes: outPatternBoxes,
      overflowCount: totalOverflow,
      blockedTagCount: blockedTags,
    };
  }, [simBoxes, layerCount, boxMap, toStackInput, settings, supplier, deliveryPoint]);

  const isDirty = layoutSignature(simBoxes) !== layoutSignature(activeSavedPattern?.boxes ?? []) ||
    (Boolean(activeSavedPattern) && activeSavedPattern?.noPalletStack !== pallet.noPalletStack);

  const pushUndoSnapshot = useCallback((snapshot: SimPlacedBox[]) => {
    setUndoStack((prev) => [...prev.slice(-29), snapshot]);
  }, []);

  const handleBeginBoxDrag = useCallback(() => {
    dragOrigin.current = simBoxes;
    pushUndoSnapshot(simBoxes);
  }, [simBoxes, pushUndoSnapshot]);

  const handleUndo = useCallback(() => {
    const last = undoStack.at(-1);
    if (!last) return;
    setSimBoxes(last);
    setSelectedBoxId(null);
    setUndoStack(undoStack.slice(0, -1));
  }, [undoStack]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable="true"]');
      if (typing || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return;
      event.preventDefault();
      handleUndo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo]);

  const findBestValidSpot = useCallback(
    (
      boxNo: string,
      targetCx: number,
      targetCy: number,
      preferRot: boolean,
      layerIdx: number,
      otherBoxes: SimPlacedBox[],
      allowAlternate = true,
    ): { x: number; y: number; rotated: boolean } | null => {
      const bm = boxMap.get(boxNo.trim().toUpperCase());
      if (!bm) return null;
      const pw = settings.palletWidth;
      const pl = settings.palletLength;

      const netH = getNetStackableHeight(settings);
      const footprints = footprintsForLayer(otherBoxes, layerIdx);
      const inputs = otherBoxes.flatMap((box) => toStackInput(box) ?? []);
      const baseStack = resolveBoxStack(inputs);
      // Boxes already flagged stay flagged; a placement must not break any box that was fine.
      const wasValid = baseStack.map((box, index) => box.supported && box.z + inputs[index].height <= netH + 1e-4);
      const hasUpperBoxes = inputs.some((box) => box.layerIndex > layerIdx);
      const lowerInputs = inputs.filter((box) => box.layerIndex < layerIdx);

      const isPlacementValid = (
        cx: number,
        cy: number,
        cw: number,
        cl: number
      ): boolean => {
        if (cx < -1e-4 || cy < -1e-4 || cx + cw > pw + 1e-4 || cy + cl > pl + 1e-4) {
          return false;
        }
        for (const existing of footprints) {
          if (boxesOverlap2D(cx, cy, cw, cl, existing.x, existing.y, existing.width, existing.length)) {
            return false;
          }
        }
        const layer = [...footprints, { x: cx, y: cy, width: cw, length: cl }];
        if (!layer.every((box) => isBoxOutwardFacing(box, layer))) return false;
        const candidate: StackInputBox = {
          x: cx, y: cy, width: cw, length: cl, height: bm.height,
          layerIndex: layerIdx, boxStackable: bm.boxStackable,
        };
        if (!hasUpperBoxes) {
          // Nothing above this layer: only the new box's own resting height and support can change.
          const placed = resolveBoxStack([...lowerInputs, candidate]).at(-1)!;
          return placed.supported && placed.z + bm.height <= netH + 1e-4;
        }
        const next = resolveBoxStack([...inputs, candidate]);
        const placed = next[inputs.length];
        if (!placed.supported || placed.z + bm.height > netH + 1e-4) return false;
        return next.slice(0, inputs.length).every((box, index) =>
          !wasValid[index] || (box.supported && box.z + inputs[index].height <= netH + 1e-4));
      };

      const w0 = preferRot ? bm.length : bm.width;
      const l0 = preferRot ? bm.width : bm.length;
      const x0 = Math.round((targetCx - w0 / 2) * 100) / 100;
      const y0 = Math.round((targetCy - l0 / 2) * 100) / 100;
      if (isPlacementValid(x0, y0, w0, l0)) {
        return { x: x0, y: y0, rotated: preferRot };
      }

      const w1 = preferRot ? bm.width : bm.length;
      const l1 = preferRot ? bm.length : bm.width;
      const altRot = !preferRot;

      // Try same orientation first, then alternate orientation
      for (const cand of [
        { rot: preferRot, cw: w0, cl: l0 },
        { rot: altRot, cw: w1, cl: l1 },
      ].slice(0, allowAlternate ? 2 : 1)) {
        if (cand.cw > pw + 1e-4 || cand.cl > pl + 1e-4) continue;
        let bestDist = Infinity;
        let bestSpot: { x: number; y: number; rotated: boolean } | null = null;
        for (let gx = 0; gx <= pw - cand.cw + 1e-4; gx += 0.02) {
          const rx = Math.round(gx * 100) / 100;
          for (let gy = 0; gy <= pl - cand.cl + 1e-4; gy += 0.02) {
            const ry = Math.round(gy * 100) / 100;
            const dx = rx + cand.cw * 0.5 - targetCx;
            const dy = ry + cand.cl * 0.5 - targetCy;
            const distanceSquared = dx * dx + dy * dy;
            if (distanceSquared < bestDist && isPlacementValid(rx, ry, cand.cw, cand.cl)) {
              bestDist = distanceSquared;
              bestSpot = { x: rx, y: ry, rotated: cand.rot };
            }
          }
        }
        // Also try spots flush with the pallet edges, the boxes beneath and the boxes beside it:
        // the 2 cm grid can miss them (odd-cm edges), and flush spots keep rows tidy and avoid
        // an overhang that blocks the next stack.
        const lowerBoxes = inputs.filter((box) => box.layerIndex < layerIdx);
        const xs = new Set([0, pw - cand.cw,
          ...lowerBoxes.flatMap((box) => [box.x, box.x + box.width - cand.cw]),
          ...footprints.flatMap((box) => [box.x, box.x + box.width, box.x - cand.cw, box.x + box.width - cand.cw])]);
        const ys = new Set([0, pl - cand.cl,
          ...lowerBoxes.flatMap((box) => [box.y, box.y + box.length - cand.cl]),
          ...footprints.flatMap((box) => [box.y, box.y + box.length, box.y - cand.cl, box.y + box.length - cand.cl])]);
        let alignedDist = Infinity;
        let alignedSpot: { x: number; y: number; rotated: boolean } | null = null;
        for (const ax of xs) {
          for (const ay of ys) {
            const rx = round3(ax);
            const ry = round3(ay);
            const dx = rx + cand.cw * 0.5 - targetCx;
            const dy = ry + cand.cl * 0.5 - targetCy;
            const distanceSquared = dx * dx + dy * dy;
            if (distanceSquared < alignedDist && isPlacementValid(rx, ry, cand.cw, cand.cl)) {
              alignedDist = distanceSquared;
              alignedSpot = { x: rx, y: ry, rotated: cand.rot };
            }
          }
        }
        if (alignedSpot && (!bestSpot || Math.sqrt(alignedDist) <= Math.sqrt(bestDist) + 0.1)) return alignedSpot;
        if (bestSpot) return bestSpot;
      }

      return null;
    },
    [boxMap, footprintsForLayer, toStackInput, settings]
  );

  const handleDropNewBox = useCallback(
    (boxNo: string, mx: number, my: number, rotated: boolean) => {
      const bm = boxMap.get(boxNo.trim().toUpperCase());
      if (!bm || isRackType(bm.boxType)) return;
      const best = findBestValidSpot(boxNo, mx, my, rotated, activeLayerIndex, simBoxes);
      setPlacementNotice(!best);
      if (!best) return;
      const newId = `sim-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      pushUndoSnapshot(simBoxes);
      setSimBoxes([...simBoxes, { ...best, id: newId, boxNo: bm.boxNo, layerIndex: activeLayerIndex }]);
      setSelectedBoxId(newId);
    },
    [boxMap, activeLayerIndex, pushUndoSnapshot, findBestValidSpot, simBoxes]
  );

  const handleEndBoxDrag = useCallback(
    (boxId: string) => {
      setSimBoxes((prev) => {
        const target = prev.find((b) => b.id === boxId);
        if (!target) return prev;
        const bm = boxMap.get(target.boxNo.trim().toUpperCase());
        if (!bm) return prev;
        const w = target.rotated ? bm.length : bm.width;
        const l = target.rotated ? bm.width : bm.length;
        const others = prev.filter((b) => b.id !== boxId);
        const best = findBestValidSpot(
          target.boxNo,
          target.x + w * 0.5,
          target.y + l * 0.5,
          target.rotated,
          target.layerIndex,
          others
        );
        if (!best) {
          setPlacementNotice(true);
          const original = dragOrigin.current.find((box) => box.id === boxId);
          return original ? prev.map((box) => box.id === boxId ? original : box) : prev;
        }
        if (
          Math.abs(best.x - target.x) < 1e-4 &&
          Math.abs(best.y - target.y) < 1e-4 &&
          best.rotated === target.rotated
        ) {
          return prev;
        }
        return prev.map((b) =>
          b.id === boxId
            ? { ...b, x: best.x, y: best.y, rotated: best.rotated }
            : b
        );
      });
    },
    [boxMap, findBestValidSpot]
  );

  const handleMoveBox = useCallback((boxId: string, x: number, y: number, exact = false) => {
    setSimBoxes((prev) => {
      const target = prev.find((b) => b.id === boxId);
      if (!target) return prev;
      const self = footprintsForLayer([target], target.layerIndex)[0];
      if (!self) return prev;
      // Pull the box onto nearby pallet edges and the edges of boxes beside and below it.
      const near = [
        ...footprintsForLayer(prev, target.layerIndex).filter((box) => box.id !== boxId),
        ...(target.layerIndex > 0 ? footprintsForLayer(prev, target.layerIndex - 1) : []),
      ];
      const nx = exact ? x : snapToNearest(x, [0, settings.palletWidth - self.width, ...near.flatMap((box) =>
        [box.x, box.x + box.width, box.x - self.width, box.x + box.width - self.width])]);
      const ny = exact ? y : snapToNearest(y, [0, settings.palletLength - self.length, ...near.flatMap((box) =>
        [box.y, box.y + box.length, box.y - self.length, box.y + box.length - self.length])]);
      const next = prev.map((b) => b.id === boxId ? { ...b, x: nx, y: ny } : b);
      const footprints = footprintsForLayer(next, target.layerIndex);
      if (footprints.some((box) => !isBoxOutwardFacing(box, footprints))) {
        setPlacementNotice(true);
        return prev;
      }
      setPlacementNotice(false);
      return next;
    });
  }, [footprintsForLayer, settings.palletWidth, settings.palletLength]);

  const handleRotateBox = (boxId: string) => {
    const target = simBoxes.find((box) => box.id === boxId);
    const master = target && boxMap.get(target.boxNo.trim().toUpperCase());
    if (!target || !master) return;
    const width = target.rotated ? master.length : master.width;
    const length = target.rotated ? master.width : master.length;
    const best = findBestValidSpot(target.boxNo, target.x + width / 2, target.y + length / 2,
      !target.rotated, target.layerIndex, simBoxes.filter((box) => box.id !== boxId), false);
    setPlacementNotice(!best);
    if (!best) return;
    pushUndoSnapshot(simBoxes);
    setSimBoxes(simBoxes.map((box) => box.id === boxId ? { ...box, ...best } : box));
  };

  const handleSelectBoxObj = useCallback((b: PlacedBox | null) => {
    setSelectedBoxId(b?.id ?? null);
  }, []);

  const handleDeleteBox = useCallback(
    (boxId: string) => {
      pushUndoSnapshot(simBoxes);
      setSimBoxes(simBoxes.filter((b) => b.id !== boxId));
      setSelectedBoxId((cur) => (cur === boxId ? null : cur));
    },
    [simBoxes, pushUndoSnapshot]
  );

  const handleChangeBoxLayer = (boxId: string, deltaLayer: number) => {
    const target = simBoxes.find((box) => box.id === boxId);
    const master = target && boxMap.get(target.boxNo.trim().toUpperCase());
    if (!target || !master) return;
    const targetLayer = Math.max(0, target.layerIndex + deltaLayer);
    if (targetLayer === target.layerIndex) return;
    const width = target.rotated ? master.length : master.width;
    const length = target.rotated ? master.width : master.length;
    const best = findBestValidSpot(target.boxNo, target.x + width / 2, target.y + length / 2,
      target.rotated, targetLayer, simBoxes.filter((box) => box.id !== boxId));
    setPlacementNotice(!best);
    if (!best) return;
    pushUndoSnapshot(simBoxes);
    setSimBoxes(simBoxes.map((box) => box.id === boxId ? { ...box, ...best, layerIndex: targetLayer } : box));
    setLayerCount((count) => Math.max(count, targetLayer + 1));
    setActiveLayerIndex(targetLayer);
  };

  const handleAddLayer = () => {
    setLayerCount((c) => {
      const next = c + 1;
      setActiveLayerIndex(next - 1);
      return next;
    });
  };

  const handleClearAll = () => {
    if (simBoxes.length > 0) pushUndoSnapshot(simBoxes);
    setSimBoxes([]);
    setPlacementNotice(false);
    setSelectedBoxId(null);
    setLayerCount(1);
    setActiveLayerIndex(0);
  };

  const contextLabel = `${supplier} · ${lang === 'th' ? 'จุดส่ง' : 'Delivery point'} ${deliveryPoint}`;
  const allowedBoxCodes = getSupplierBoxCodes(fgMasters, supplier);
  const wrongBoxes = [...new Set(simBoxes.filter((box) =>
    !allowedBoxCodes.has(box.boxNo.trim().toUpperCase()) || !boxMap.has(box.boxNo.trim().toUpperCase())
  ).map((box) => box.boxNo))];

  const handleSave = () => {
    if (simBoxes.some(box => isRackCode(box.boxNo))) {
      setSaveError(rackFloorNotice);
      return;
    }
    if (wrongBoxes.length || patternBoxes.length !== simBoxes.length) {
      setSaveError(lang === 'th' ? `กล่องไม่ตรงกับ ${supplier} · ${wrongBoxes.join(', ')}`
        : `Boxes do not match ${supplier} · ${wrongBoxes.join(', ')}`);
      return;
    }
    if (patternBoxes.length === 0 || overflowCount > 0 || !isDirty) return;
    if (activeSavedPattern && !window.confirm(lang === 'th'
      ? `บันทึกแทนที่รูปแบบเดิมของ ${contextLabel} หรือไม่`
      : `Replace the saved pattern for ${contextLabel}?`)) return;
    const items = new Map<string, number>();
    for (const box of patternBoxes) items.set(box.boxNo, (items.get(box.boxNo) ?? 0) + 1);
    const saved = onSavePattern({
      id: activeSavedPattern?.id ?? crypto.randomUUID(),
      supplier: supplier.trim(),
      deliveryPoint: deliveryPoint.trim(),
      items: Array.from(items, ([boxNo, qty]) => ({ boxNo, qty, forceRotation: 'auto' })),
      boxes: patternBoxes,
      usedHeight: pallet.usedHeight,
      noPalletStack: pallet.noPalletStack,
      updatedAt: new Date().toISOString(),
    });
    setSaveError(saved ? '' : (lang === 'th' ? 'จัดเก็บไม่ได้ ร่างยังอยู่ในผัง' : 'Storage unavailable. Your layout is kept.'));
  };

  const handleLoadPattern = (pattern: PalletPatternTemplate) => {
    if (!canUsePattern(pattern)) {
      setSaveError(rackFloorNotice);
      return;
    }
    const key = palletPatternKey(pattern.supplier, pattern.deliveryPoint);
    const draft = key === contextKey ? simBoxes : drafts.current.get(key)?.boxes;
    if (draft && layoutSignature(draft) !== layoutSignature(pattern.boxes) && !window.confirm(lang === 'th'
      ? `ใช้รูปแบบที่บันทึกกับ ${pattern.supplier} · จุดส่ง ${pattern.deliveryPoint} แล้วแทนที่ร่างหรือไม่`
      : `Use the saved pattern and replace the draft for ${pattern.supplier} · ${pattern.deliveryPoint}?`)) return;
    switchContext(pattern.supplier, pattern.deliveryPoint, pattern);
  };

  const handleDeletePattern = (pattern: PalletPatternTemplate) => {
    if (!window.confirm(lang === 'th'
      ? `ลบรูปแบบของ ${pattern.supplier} · จุดส่ง ${pattern.deliveryPoint} หรือไม่`
      : `Delete the pattern for ${pattern.supplier} · ${pattern.deliveryPoint}?`)) return;
    if (!onDeletePattern(pattern.id)) {
      setSaveError(lang === 'th' ? 'ลบรูปแบบจากที่จัดเก็บไม่ได้ ร่างยังอยู่ในผัง' : 'Unable to remove the saved pattern. Your layout is kept.');
    }
  };

  const reasonLabels = {
    'uneven-top': lang === 'th' ? 'ผิวบนต่างระดับ' : 'Uneven top',
    'uneven-support': lang === 'th' ? 'รองรับบนผิวต่างระดับ' : 'Uneven support',
    'box-rule': lang === 'th' ? 'ข้อกำหนดของกล่อง' : 'Box stacking rule',
    'limited-surface': lang === 'th' ? 'พื้นที่รองรับไม่พอ' : 'Insufficient support area',
  };
  const stackNotice = pallet.stackBlockReason
    ? `${lang === 'th' ? 'ห้ามวางพาเลตทับ' : 'Do not stack on top'} · ${reasonLabels[pallet.stackBlockReason]}`
    : '';
  const activeLayerPlacedBoxes =
    pallet.layers.find((l) => l.layerIndex === activeLayerIndex)?.boxes ?? [];
  const belowLayerPlacedBoxes =
    pallet.layers.find((l) => l.layerIndex === activeLayerIndex - 1)?.boxes ?? [];

  return (
    <div className="flex min-h-0 flex-col gap-2 lg:h-full">
      <div className="panel-card grid shrink-0 grid-cols-[minmax(0,1fr)_6.75rem] gap-2 p-2 sm:grid-cols-[minmax(0,24rem)_minmax(0,9rem)]">
        <label className="min-w-0 text-xs font-semibold">
          {t('supplier')}
          <ChoiceField value={supplier} onValueChange={(nextValue) => switchContext(nextValue, deliveryPoint)}
            className="input-compact mt-1 min-h-10 w-full font-sans">
            {supplierOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          </ChoiceField>
        </label>
        <label className="min-w-0 text-xs font-semibold">
          {t('colDeliveryPoint')}
          <ChoiceField value={deliveryPoint} onValueChange={(nextValue) => switchContext(supplier, nextValue)}
            className="input-compact mt-1 min-h-10 w-full font-mono">
            <option value="7D">7D</option><option value="7E">7E</option>
          </ChoiceField>
        </label>
      </div>

      {/* Main 2-Column Simulator: Left Supplier 3D Box Catalog (Drag Source) | Right Live 3D + Interactive 2D Deck */}
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(20rem,1fr)] gap-2 lg:grid-cols-[minmax(11rem,16rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        {/* Left Panel: Show ALL 3D Box Models belonging to the selected Supplier */}
        <div className="panel-card flex min-h-0 flex-col overflow-hidden">
          <div className="panel-header flex-wrap gap-1">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <Layers className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-400" />
              <span className="min-w-0 break-words">
                {lang === 'th'
                  ? `กล่องของ ${supplier} (${supplierBoxes.length})`
                  : `${supplier} Box Models (${supplierBoxes.length})`}
              </span>
            </span>
            {simBoxes.length > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-400"
              >
                {t('clearAll')}
              </button>
            )}
          </div>

          <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={boxSearch}
                onChange={(e) => { setBoxSearch(e.target.value); setCatalogPage(0); }}
                placeholder={
                  lang === 'th' ? 'ค้นหากล่อง' : 'Search boxes'
                }
                className="input-compact pr-7 pl-8 text-xs"
              />
              {boxSearch && (
                <button
                  type="button"
                  onClick={() => { setBoxSearch(''); setCatalogPage(0); }}
                  className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:overflow-y-auto content-start gap-1 p-1.5 min-[560px]:grid-cols-2 lg:grid-cols-1">
            {filteredSupplierBoxes.length === 0 ? (
              <div className="col-span-full wrap-anywhere rounded-lg border border-dashed border-slate-200 py-2 text-center text-xs text-slate-400 dark:border-slate-700">
                {supplierBoxes.length === 0
                  ? lang === 'th'
                    ? `ยังไม่มีข้อมูลกล่องสำหรับ Supplier "${supplier}" ใน FG Master`
                    : `No boxes mapped to "${supplier}" in FG Master`
                  : lang === 'th'
                    ? `ไม่พบกล่องที่ตรงกับ "${boxSearch}"`
                    : `No boxes matching "${boxSearch}"`}
              </div>
            ) : (
              visibleBoxes.map((bm) => {
                if (isRackType(bm.boxType)) return (
                  <div key={bm.id} className="flex min-w-0 items-center gap-1.5 rounded-md border border-slate-200 px-1.5 py-1 dark:border-slate-700">
                    <FixedBoxThumbnail box={bm} />
                    <div className="min-w-0 wrap-anywhere text-xs">
                      <strong>{bm.boxNo}</strong>
                      <p>{rackFloorNotice}</p>
                    </div>
                  </div>
                );
                const isRot = Boolean(catalogRotMap[bm.boxNo]);
                const width = isRot ? bm.length : bm.width;
                const length = isRot ? bm.width : bm.length;
                const dimensions = [width, length, bm.height].map((value) => value.toFixed(2)).join('×');
                return (
                  <div
                    key={bm.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/json',
                        JSON.stringify({ boxNo: bm.boxNo, rotated: isRot })
                      );
                      e.dataTransfer.effectAllowed = 'copy';

                      // Render a transparent-background 3D box-only drag ghost image
                      const dragCanvas = document.createElement('canvas');
                      drawIsometricBoxOnCanvas(
                        dragCanvas,
                        {
                          width: isRot ? bm.length : bm.width,
                          length: isRot ? bm.width : bm.length,
                          height: bm.height,
                          color: bm.color,
                          rimColor: bm.rimColor,
                          baseColor: bm.baseColor,
                          boxNo: bm.boxNo,
                          boxType: bm.boxType,
                        },
                        110,
                        84
                      );
                      dragCanvas.style.position = 'fixed';
                      dragCanvas.style.left = '-9999px';
                      dragCanvas.style.top = '-9999px';
                      dragCanvas.style.width = '110px';
                      dragCanvas.style.height = '84px';
                      dragCanvas.style.pointerEvents = 'none';
                      document.body.appendChild(dragCanvas);
                      e.dataTransfer.setDragImage(dragCanvas, 55, 42);
                      window.setTimeout(() => dragCanvas.remove(), 0);
                    }}
                    className="flex min-h-11 min-w-0 cursor-grab items-center gap-1.5 rounded-md border border-slate-200 px-1.5 hover:border-teal-400 active:cursor-grabbing dark:border-slate-700"
                    title={`${bm.boxNo} · ${bm.boxType} · ${bm.width} × ${bm.length} × ${bm.height} m`}
                  >
                    <FixedBoxThumbnail box={bm} />
                    <span className="min-w-0 flex-1 font-mono leading-tight">
                      <span className="block wrap-anywhere text-xs font-semibold">{bm.boxNo}</span>
                      <span className="block whitespace-nowrap text-[10px] text-slate-500 dark:text-slate-400 lg:text-[9px]">{dimensions} m</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setCatalogRotMap((prev) => ({ ...prev, [bm.boxNo]: !prev[bm.boxNo] }))}
                      className="min-h-9 min-w-8 shrink-0 whitespace-nowrap rounded border border-slate-200 px-1 py-0.5 font-mono text-[10px] dark:border-slate-700"
                      aria-label={`${lang === 'th' ? 'หมุน 90°' : 'Rotate 90°'} · ${bm.boxNo}`}
                    >{isRot ? '90°' : '0°'}</button>
                    <button
                      type="button"
                      onClick={() => handleDropNewBox(bm.boxNo, 0, 0, isRot)}
                      className="grid min-h-9 min-w-8 place-items-center rounded bg-teal-700 text-white"
                      aria-label={`${t('addToPallet')} ${bm.boxNo}`}
                    ><Plus className="h-3.5 w-3.5" /></button>
                  </div>
                );
              })
            )}
          </div>
          {catalogPageCount > 1 && (
            <nav className="flex items-center justify-center gap-2 border-t border-slate-100 p-1 text-xs dark:border-slate-800"
              aria-label={lang === 'th' ? 'หน้ารายการกล่อง' : 'Box catalog pages'}>
              <button type="button" className="btn-flat p-1 disabled:opacity-40"
                aria-label={lang === 'th' ? 'หน้าก่อน' : 'Previous boxes'} disabled={visibleCatalogPage === 0}
                onClick={() => setCatalogPage(visibleCatalogPage - 1)}><ChevronLeft className="h-3.5 w-3.5" /></button>
              <span>{visibleCatalogPage + 1} / {catalogPageCount}</span>
              <button type="button" className="btn-flat p-1 disabled:opacity-40"
                aria-label={lang === 'th' ? 'หน้าถัดไป' : 'Next boxes'} disabled={visibleCatalogPage + 1 === catalogPageCount}
                onClick={() => setCatalogPage(visibleCatalogPage + 1)}><ChevronRight className="h-3.5 w-3.5" /></button>
            </nav>
          )}
        </div>

        {/* Right Panel: Layer Selector + Live 3D View + Drag-and-Drop 2D Deck */}
        <div className="flex min-h-0 min-w-0 flex-col gap-2">
          {/* Layer Tabs & Status Strip */}
          <div className="panel-card flex shrink-0 flex-wrap items-center justify-between gap-1 px-2 py-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <ChoiceField className="input-compact min-h-9 w-auto"
                aria-label={t('simpleLayer')} value={activeLayerIndex}
                onValueChange={(nextValue) => setActiveLayerIndex(Number(nextValue))}>
                {Array.from({ length: layerCount }, (_, index) => (
                  <option key={index} value={index}>{t('simpleLayer')} {index + 1}</option>
                ))}
              </ChoiceField>
              <button type="button" className="btn-flat lg:hidden"
                onClick={() => setMobileView((view) => view === '2d' ? '3d' : '2d')}>
                {mobileView === '2d' ? '3D' : '2D'}
              </button>
              <button
                type="button"
                onClick={handleAddLayer}
                className="btn-flat min-h-9 py-1 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{lang === 'th' ? 'เพิ่มชั้น' : 'Add Layer'}</span>
              </button>

              <button
                type="button"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                className="btn-flat py-1 text-xs disabled:opacity-40"
                title={lang === 'th' ? 'ย้อนกลับตำแหน่งก่อนหน้า' : 'Undo Last Move'}
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>{lang === 'th' ? 'ย้อนกลับ' : 'Undo'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-mono text-slate-600 dark:text-slate-300">
                {t('simpleBoxes')}:{' '}
                <strong className="text-slate-900 dark:text-slate-100">
                  {pallet.boxCount}
                </strong>
              </span>
              <span className="font-mono text-slate-600 dark:text-slate-300">
                {t('simpleHeight')}:{' '}
                <strong
                  className={
                    pallet.usedHeight > getNetStackableHeight(settings) + 1e-4
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }
                >
                  {pallet.usedHeight.toFixed(2)}m
                </strong>{' '}
                / {getNetStackableHeight(settings).toFixed(2)}m
              </span>
              {(overflowCount > 0 || placementNotice) && (
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-950/70 dark:text-rose-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {blockedTagCount > 0
                    ? (lang === 'th' ? `Tag ถูกบัง ${blockedTagCount} กล่อง` : `${blockedTagCount} blocked tags`)
                    : placementNotice
                      ? (lang === 'th' ? 'วางไม่ได้ ต้องเห็น Tag และมีพื้นที่รองรับ' : 'Cannot place. Check tag visibility and support.')
                      : (lang === 'th' ? `ตรวจตำแหน่ง ${overflowCount} กล่องก่อนบันทึก` : `Check ${overflowCount} boxes before saving`)}
                </span>
              )}
            </div>
          </div>

          {/* Equal-height 3D + Interactive 2D Deck */}
          <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] gap-2 lg:grid-cols-2">
            <div className={`min-h-0 min-w-0 ${mobileView === '3d' ? '' : 'hidden lg:block'}`}>
            <Pallet3DView
              pallet={pallet}
              settings={settings}
              selectedBoxId={selectedBoxId}
              onSelectBox={handleSelectBoxObj}
              lang={lang}
              darkMode={darkMode}
              interactiveMode
              activeLayerZ={
                pallet.layers.find((l) => l.layerIndex === activeLayerIndex)
                  ?.zStart ?? pallet.usedHeight
              }
              onDropNewBox={handleDropNewBox}
              onMoveBox={handleMoveBox}
              onChangeBoxLayer={handleChangeBoxLayer}
              onRotateBox={handleRotateBox}
              onDeleteBox={handleDeleteBox}
              onBeginBoxDrag={handleBeginBoxDrag}
              onEndBoxDrag={handleEndBoxDrag}
            />

            </div>
            <div className={`min-h-0 min-w-0 ${mobileView === '2d' ? '' : 'hidden lg:block'}`}>
            <InteractivePalletDeck
              boxes={activeLayerPlacedBoxes}
              belowBoxes={belowLayerPlacedBoxes}
              layerIndex={activeLayerIndex}
              settings={settings}
              selectedBoxId={selectedBoxId}
              lang={lang}
              darkMode={darkMode}
              onSelectBox={setSelectedBoxId}
              onDropNewBox={handleDropNewBox}
              onMoveBox={handleMoveBox}
              onRotateBox={handleRotateBox}
              onDeleteBox={handleDeleteBox}
              onBeginBoxDrag={handleBeginBoxDrag}
              onEndBoxDrag={handleEndBoxDrag}
            />
            </div>
          </div>
        </div>
      </div>

      <div className="panel-card flex shrink-0 flex-wrap items-center justify-between gap-2 p-2">
        <div className="min-w-0 flex-1 basis-44 wrap-anywhere text-xs">
          <p className="font-semibold" role="status">{saveError
            ? (lang === 'th' ? 'บันทึกไม่สำเร็จ' : 'Save failed')
            : isDirty ? (lang === 'th' ? 'ยังไม่บันทึกการแก้ไข' : 'Unsaved changes')
              : activeSavedPattern ? (lang === 'th' ? 'บันทึกรูปแบบแล้ว' : 'Pattern saved')
                : (lang === 'th' ? 'ยังไม่บันทึก' : 'Not saved')}</p>
          <p>{contextLabel}</p>
          {stackNotice && <p className="font-semibold text-amber-800 dark:text-amber-300">{stackNotice}</p>}
          {saveError && <p role="alert" className="text-rose-700 dark:text-rose-300">{saveError}</p>}
          {wrongBoxes.length > 0 && <p className="text-rose-700 dark:text-rose-300">
            {lang === 'th' ? 'กล่องนอก Supplier' : 'Boxes outside supplier'} · {wrongBoxes.join(', ')}
          </p>}
        </div>
        <button type="button" onClick={handleSave} className="btn-primary min-h-10 disabled:opacity-50"
          disabled={!isDirty || !patternBoxes.length || overflowCount > 0}>
          <Save className="h-4 w-4" />{t('savePattern')}
        </button>
      </div>

      <details className="panel-card relative shrink-0">
        <summary className="min-h-10 cursor-pointer px-3 py-2 text-sm font-semibold">
          {t('savedPatternsTitle')} ({savedPatterns.length})
        </summary>
        <div className="space-y-2 border-t border-slate-200 p-2 dark:border-slate-700 lg:absolute lg:inset-x-0 lg:bottom-full lg:z-20 lg:max-h-[40vh] lg:overflow-y-auto lg:rounded-lg lg:border lg:bg-white lg:shadow-lg lg:dark:bg-slate-900">
          {savedPatterns.map((pattern) => (
            <article key={pattern.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
              <div className="min-w-0 basis-full break-words text-xs sm:flex-1">
                <p className="font-semibold">{pattern.supplier} · {lang === 'th' ? 'จุดส่ง' : 'Delivery point'} {pattern.deliveryPoint}</p>
                <p className="font-mono">{pattern.items.map((item) => `${item.boxNo} ×${item.qty}`).join(', ')}</p>
                {pattern.noPalletStack && <p className="text-amber-800 dark:text-amber-300">{lang === 'th' ? 'ห้ามวางพาเลตทับ' : 'Do not stack on top'}</p>}
              </div>
              <button type="button" onClick={() => handleLoadPattern(pattern)} className="btn-flat min-h-10">{t('loadPattern')}</button>
              <button type="button" onClick={() => handleDeletePattern(pattern)}
                className="btn-flat min-h-10 text-rose-700 dark:text-rose-300" aria-label={t('deletePattern')}>
                <Trash2 className="h-4 w-4" />
              </button>
            </article>
          ))}
        </div>
      </details>
    </div>
  );
};
