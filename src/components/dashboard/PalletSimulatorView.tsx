import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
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
  PalletPatternItem,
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
  onSavePattern: (pattern: PalletPatternTemplate) => void;
  onDeletePattern: (id: string) => void;
}

interface SimPlacedBox {
  id: string;
  boxNo: string;
  layerIndex: number;
  x: number;
  y: number;
  rotated: boolean;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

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

  const [supplier, setSupplier] = useState<string>(
    supplierOptions[0] ?? 'General'
  );
  const [deliveryPoint, setDeliveryPoint] = useState<string>('7D');
  const [activeLayerIndex, setActiveLayerIndex] = useState<number>(0);
  const [layerCount, setLayerCount] = useState<number>(1);
  const [simBoxes, setSimBoxes] = useState<SimPlacedBox[]>([]);
  const [undoStack, setUndoStack] = useState<SimPlacedBox[][]>([]);
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(null);
  const [catalogRotMap, setCatalogRotMap] = useState<Record<string, boolean>>({});
  const [boxSearch, setBoxSearch] = useState<string>('');
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [placementNotice, setPlacementNotice] = useState(false);
  const dragOrigin = useRef<SimPlacedBox[]>([]);

  useEffect(() => {
    if (!supplierOptions.includes(supplier) && supplierOptions.length > 0) {
      setSupplier(supplierOptions[0]);
    }
  }, [supplierOptions, supplier]);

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

  const activeSavedPattern = useMemo(() => {
    const sk = supplier.trim().toUpperCase();
    const dk = deliveryPoint.trim().toUpperCase();
    return (
      savedPatterns.find(
        (p) =>
          p.supplier.trim().toUpperCase() === sk &&
          p.deliveryPoint.trim().toUpperCase() === dk
      ) ?? null
    );
  }, [savedPatterns, supplier, deliveryPoint]);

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
    let anyNoPalletStack = false;
    let totalOverflow = 0;
    let blockedTags = 0;

    let prevLayerPlaced: PlacedBox[] = [];

    for (let li = 0; li <= maxLayerIdx; li++) {
      const layerItems = simBoxes.filter((b) => b.layerIndex === li);
      if (layerItems.length === 0 && li > 0 && li >= layerCount) continue;

      const resolvedInLayer = layerItems
        .map((item) => {
          const bm = boxMap.get(item.boxNo.trim().toUpperCase());
          if (!bm) return null;
          const w = item.rotated ? bm.length : bm.width;
          const l = item.rotated ? bm.width : bm.length;
          return { item, bm, w, l, h: bm.height, x: item.x, y: item.y, width: w, length: l };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const layerHeight = resolvedInLayer.reduce(
        (m, r) => Math.max(m, r.h),
        0
      );
      const zStart = round3(zCursor);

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

        let unsupported = false;
        const boxZ = li > 0 ? zStart : 0;
        if (li > 0) {
          const stackable = prevLayerPlaced.every((box) =>
            boxMap.get(box.boxNo.trim().toUpperCase())?.boxStackable);
          const supportedArea = prevLayerPlaced.reduce((area, below) => {
            if (below.isOverflow || Math.abs(below.z + below.height - zStart) > 0.02) return area;
            const ix = Math.max(0, Math.min(r.x + r.w, below.x + below.width) - Math.max(r.x, below.x));
            const iy = Math.max(0, Math.min(r.y + r.l, below.y + below.length) - Math.max(r.y, below.y));
            return area + ix * iy;
          }, 0);
          unsupported = !stackable || supportedArea + 1e-4 < r.w * r.l * 0.85;
        }

        const outOfBounds =
          r.item.x < -1e-4 ||
          r.item.y < -1e-4 ||
          r.item.x + r.w > pw + 1e-4 ||
          r.item.y + r.l > pl + 1e-4 ||
          boxZ + r.h > netH + 1e-4;

        const isOverflow = outOfBounds || overlaps || unsupported || !visibleEdge;
        if (isOverflow) totalOverflow++;
        if (r.bm.noPalletStack) anyNoPalletStack = true;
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
      prevLayerPlaced = placedBoxes;
      if (placedBoxes.length > 0 || li === 0) {
        layers.push({
          layerIndex: li,
          zStart,
          height: round3(layerHeight),
          boxType: 'Mixed',
          boxes: placedBoxes,
          areaUtilizationPct: Math.min(100, round1((areaUsed / deckArea) * 100)),
        });
      }
      zCursor = round3(zCursor + layerHeight);
    }

    const usedHeight = round3(maxBoxTop);
    const builtPallet: PalletPlan = {
      palletNumber: 1,
      truckNumber: 1,
      bayNumber: 1,
      tier: 1,
      binTime: 'SIM',
      deliveryPoint,
      primaryBoxType: 'Mixed',
      isMixedRemainder: true,
      noPalletStack: anyNoPalletStack,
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
  }, [simBoxes, layerCount, boxMap, settings, supplier, deliveryPoint]);

  const pushUndoSnapshot = useCallback((snapshot: SimPlacedBox[]) => {
    setUndoStack((prev) => [...prev.slice(-29), snapshot]);
  }, []);

  const handleBeginBoxDrag = useCallback(() => {
    setSimBoxes((cur) => {
      dragOrigin.current = cur;
      setUndoStack((u) => [...u.slice(-29), cur]);
      return cur;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setSimBoxes(last);
      setSelectedBoxId(null);
      return prev.slice(0, -1);
    });
  }, []);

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

      const footprints = footprintsForLayer(otherBoxes, layerIdx);
      const lower = otherBoxes.filter((box) => box.layerIndex === layerIdx - 1);
      if (layerIdx > 0 && lower.some((box) => !boxMap.get(box.boxNo.trim().toUpperCase())?.boxStackable)) return null;
      const layerTop = Math.max(0, ...lower.map((box) => boxMap.get(box.boxNo.trim().toUpperCase())?.height ?? 0));
      const heights = new Map<number, number>();
      for (const box of otherBoxes) {
        const height = boxMap.get(box.boxNo.trim().toUpperCase())?.height ?? 0;
        heights.set(box.layerIndex, Math.max(heights.get(box.layerIndex) ?? 0, height));
      }
      heights.set(layerIdx, Math.max(heights.get(layerIdx) ?? 0, bm.height));
      if ([...heights.values()].reduce((sum, height) => sum + height, 0) > getNetStackableHeight(settings) + 1e-4) return null;

      const isPlacementValid = (
        cx: number,
        cy: number,
        cw: number,
        cl: number
      ): boolean => {
        if (cx < -1e-4 || cy < -1e-4 || cx + cw > pw + 1e-4 || cy + cl > pl + 1e-4) {
          return false;
        }
        for (const existing of otherBoxes) {
          if (existing.layerIndex !== layerIdx) continue;
          const ebm = boxMap.get(existing.boxNo.trim().toUpperCase());
          if (!ebm) continue;
          const ew = existing.rotated ? ebm.length : ebm.width;
          const el = existing.rotated ? ebm.width : ebm.length;
          if (boxesOverlap2D(cx, cy, cw, cl, existing.x, existing.y, ew, el)) {
            return false;
          }
        }
        if (layerIdx > 0) {
          let supported = 0;
          for (const below of otherBoxes) {
            if (below.layerIndex !== layerIdx - 1) continue;
            const bbm = boxMap.get(below.boxNo.trim().toUpperCase());
            if (!bbm?.boxStackable || Math.abs(bbm.height - layerTop) > 0.02) continue;
            const bw = below.rotated ? bbm.length : bbm.width;
            const bl = below.rotated ? bbm.width : bbm.length;
            const ix = Math.max(0, Math.min(cx + cw, below.x + bw) - Math.max(cx, below.x));
            const iy = Math.max(0, Math.min(cy + cl, below.y + bl) - Math.max(cy, below.y));
            supported += ix * iy;
          }
          if (cw * cl > 1e-6 && supported < cw * cl * 0.85 - 1e-4) {
            return false;
          }
        }
        const layer = [...footprints, { x: cx, y: cy, width: cw, length: cl }];
        return layer.every((box) => isBoxOutwardFacing(box, layer));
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
            if (isPlacementValid(rx, ry, cand.cw, cand.cl)) {
              const dist = Math.hypot(
                rx + cand.cw * 0.5 - targetCx,
                ry + cand.cl * 0.5 - targetCy
              );
              if (dist < bestDist) {
                bestDist = dist;
                bestSpot = { x: rx, y: ry, rotated: cand.rot };
              }
            }
          }
        }
        if (bestSpot) return bestSpot;
      }

      return null;
    },
    [boxMap, footprintsForLayer, settings]
  );

  const handleDropNewBox = useCallback(
    (boxNo: string, mx: number, my: number, rotated: boolean) => {
      const bm = boxMap.get(boxNo.trim().toUpperCase());
      if (!bm) return;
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

  const handleMoveBox = useCallback((boxId: string, x: number, y: number) => {
    setSimBoxes((prev) => {
      const target = prev.find((b) => b.id === boxId);
      if (!target) return prev;
      let nx = x;
      let ny = y;
      if (target.layerIndex > 0) {
        const belowBoxes = prev.filter(
          (b) => b.layerIndex === target.layerIndex - 1
        );
        for (const below of belowBoxes) {
          if (Math.abs(nx - below.x) <= 0.03) nx = below.x;
          if (Math.abs(ny - below.y) <= 0.03) ny = below.y;
        }
      }
      const next = prev.map((b) => b.id === boxId ? { ...b, x: nx, y: ny } : b);
      const footprints = footprintsForLayer(next, target.layerIndex);
      if (footprints.some((box) => !isBoxOutwardFacing(box, footprints))) {
        setPlacementNotice(true);
        return prev;
      }
      setPlacementNotice(false);
      return next;
    });
  }, [footprintsForLayer]);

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
      setSimBoxes((prev) => {
        pushUndoSnapshot(prev);
        return prev.filter((b) => b.id !== boxId);
      });
      setSelectedBoxId((cur) => (cur === boxId ? null : cur));
    },
    [pushUndoSnapshot]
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

  const handleSave = () => {
    const sup = supplier.trim() || 'General';
    const dp = deliveryPoint.trim() || '7D';
    if (patternBoxes.length === 0 || overflowCount > 0) return;

    const itemCounts = new Map<string, number>();
    for (const pb of patternBoxes) {
      itemCounts.set(pb.boxNo, (itemCounts.get(pb.boxNo) ?? 0) + 1);
    }
    const items: PalletPatternItem[] = Array.from(itemCounts.entries()).map(
      ([boxNo, qty]) => ({ boxNo, qty, forceRotation: 'auto' })
    );

    const pattern: PalletPatternTemplate = {
      id:
        activeSavedPattern?.id ??
        `pat-${sup.replace(/\W+/g, '')}-${dp.replace(/\W+/g, '')}-${Date.now()}`,
      supplier: sup,
      deliveryPoint: dp,
      items,
      boxes: patternBoxes,
      usedHeight: pallet.usedHeight,
      noPalletStack: pallet.noPalletStack,
      updatedAt: new Date().toISOString(),
    };
    onSavePattern(pattern);
    setSaveToast(`${sup} • ${dp}`);
    window.setTimeout(() => setSaveToast(null), 2500);
  };

  const handleLoadPattern = (pat: PalletPatternTemplate) => {
    setSupplier(pat.supplier);
    setDeliveryPoint(pat.deliveryPoint);
    let maxLayer = 0;
    const loaded: SimPlacedBox[] = pat.boxes.map((pb, idx) => {
      if (pb.layerIndex > maxLayer) maxLayer = pb.layerIndex;
      return {
        id: `sim-load-${idx}-${Date.now()}`,
        boxNo: pb.boxNo,
        layerIndex: pb.layerIndex,
        x: pb.x,
        y: pb.y,
        rotated: pb.rotated,
      };
    });
    setLayerCount(maxLayer + 1);
    setActiveLayerIndex(0);
    setSimBoxes(loaded);
    setPlacementNotice(false);
    setSelectedBoxId(null);
  };

  const activeLayerPlacedBoxes =
    pallet.layers.find((l) => l.layerIndex === activeLayerIndex)?.boxes ?? [];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {/* Top Bar: Real Supplier Dropdown + Delivery Point + Save Pattern */}
      <div className="panel-card shrink-0 p-2">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="w-28 sm:w-40">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                {t('supplier')}
              </label>
              <select
                value={supplier}
                onChange={(e) => {
                  setSupplier(e.target.value);
                  setCatalogPage(0);
                  setSelectedBoxId(null);
                }}
                className="input-compact font-mono font-semibold"
              >
                {supplierOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-20 sm:w-28">
              <label className="mb-1 block text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                {t('colDeliveryPoint')}
              </label>
              <select
                value={deliveryPoint}
                onChange={(e) => setDeliveryPoint(e.target.value)}
                className="input-compact font-mono font-bold"
              >
                <option value="7D">7D</option>
                <option value="7E">7E</option>
              </select>
            </div>

            <div className="pb-0.5">
              {activeSavedPattern ? (
                <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t('patternSavedBadge')}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                  {t('patternNotSavedBadge')}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {saveToast && (
              <span className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white">
                ✓ {t('savedOk')} ({saveToast})
              </span>
            )}

            {activeSavedPattern && (
              <button
                type="button"
                onClick={() => onDeletePattern(activeSavedPattern.id)}
                className="btn-flat text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('deletePattern')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={patternBoxes.length === 0 || overflowCount > 0}
              className="btn-primary disabled:opacity-40"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{t('savePattern')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main 2-Column Simulator: Left Supplier 3D Box Catalog (Drag Source) | Right Live 3D + Interactive 2D Deck */}
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-2 lg:grid-cols-[minmax(11rem,15rem)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        {/* Left Panel: Show ALL 3D Box Models belonging to the selected Supplier */}
        <div className="panel-card flex min-h-0 flex-col overflow-hidden">
          <div className="panel-header">
            <span className="inline-flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span>
                {lang === 'th'
                  ? `โมเดลกล่องของ ${supplier} (${supplierBoxes.length})`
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
                  lang === 'th' ? 'ค้นหากล่อง (เช่น T-513, CB1)...' : 'Search box no...'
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

          <div className="grid grid-cols-2 content-start gap-1 p-1.5 lg:grid-cols-1">
            {filteredSupplierBoxes.length === 0 ? (
              <div className="col-span-full rounded-lg border border-dashed border-slate-200 py-2 text-center text-xs text-slate-400 dark:border-slate-700">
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
                const isRot = Boolean(catalogRotMap[bm.boxNo]);
                const width = isRot ? bm.length : bm.width;
                const length = isRot ? bm.width : bm.length;
                const scale = 19 / Math.max(width, length);
                const footprint = [width * scale, length * scale];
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
                    className="flex h-9 min-w-0 cursor-grab items-center gap-1.5 rounded-md border border-slate-200 px-1.5 hover:border-indigo-400 active:cursor-grabbing dark:border-slate-700"
                    title={`${bm.boxNo} · ${bm.boxType} · ${bm.width} × ${bm.length} × ${bm.height} m`}
                  >
                    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true">
                      <rect x={(24 - footprint[0]) / 2} y={(24 - footprint[1]) / 2}
                        width={footprint[0]} height={footprint[1]} rx="1.5"
                        fill={bm.color} stroke={bm.rimColor ?? '#64748b'} />
                      <rect x={(24 - footprint[0]) / 2 + 2} y={(24 + footprint[1]) / 2 - 4}
                        width={Math.max(0, footprint[0] - 4)} height="2" rx="0.5" fill="#f8fafc" />
                    </svg>
                    <span className="min-w-0 flex-1 font-mono leading-tight">
                      <span className="block truncate text-[11px] font-semibold">{bm.boxNo}</span>
                      <span className="block truncate text-[9px] text-slate-500 dark:text-slate-400">{dimensions} m</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setCatalogRotMap((prev) => ({ ...prev, [bm.boxNo]: !prev[bm.boxNo] }))}
                      className="shrink-0 rounded border border-slate-200 px-1 py-0.5 font-mono text-[10px] dark:border-slate-700"
                      aria-label={`${lang === 'th' ? 'หมุน' : 'Rotate'} ${bm.boxNo}`}
                    >{isRot ? '90°' : '0°'}</button>
                    <button
                      type="button"
                      onClick={() => handleDropNewBox(bm.boxNo, settings.palletWidth / 2, settings.palletLength / 2, isRot)}
                      className="rounded bg-indigo-600 p-0.5 text-white"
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
              <select className="input-compact w-auto"
                aria-label={t('simpleLayer')} value={activeLayerIndex}
                onChange={(event) => setActiveLayerIndex(Number(event.target.value))}>
                {Array.from({ length: layerCount }, (_, index) => (
                  <option key={index} value={index}>{t('simpleLayer')} {index + 1}</option>
                ))}
              </select>
              <button type="button" className="btn-flat lg:hidden"
                onClick={() => setMobileView((view) => view === '2d' ? '3d' : '2d')}>
                {mobileView === '2d' ? '3D' : '2D'}
              </button>
              <button
                type="button"
                onClick={handleAddLayer}
                className="btn-flat py-1 text-xs"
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

      {/* Saved Patterns Table */}
      <details className="panel-card relative shrink-0">
        <summary className="cursor-pointer px-3 py-2 text-xs font-semibold">
          <span>
            {t('savedPatternsTitle')} ({savedPatterns.length})
          </span>
        </summary>
        <div className="absolute inset-x-0 bottom-full z-20 max-h-[35dvh] overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
          <table className="data-table min-w-[640px]">
            <thead>
              <tr>
                <th>{t('supplier')}</th>
                <th>{t('colDeliveryPoint')}</th>
                <th>{t('simMixedBuilder')}</th>
                <th className="text-center">{t('simpleHeight')}</th>
                <th className="text-center">{t('colNoPalletStack')}</th>
                <th className="text-right">{t('colAction')}</th>
              </tr>
            </thead>
            <tbody>
              {savedPatterns.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-xs text-slate-400"
                  >
                    —
                  </td>
                </tr>
              ) : (
                savedPatterns.map((pat) => (
                  <tr key={pat.id}>
                    <td className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {pat.supplier}
                    </td>
                    <td>
                      <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {pat.deliveryPoint}
                      </span>
                    </td>
                    <td className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                      {pat.items.map((it) => `${it.boxNo} ×${it.qty}`).join(', ')}
                    </td>
                    <td className="text-center font-mono text-slate-800 dark:text-slate-200">
                      {pat.usedHeight.toFixed(2)} m
                    </td>
                    <td className="text-center font-mono">
                      {pat.noPalletStack ? '✓' : '—'}
                    </td>
                    <td className="text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => handleLoadPattern(pat)}
                          className="btn-flat py-1 text-[11px]"
                        >
                          {t('loadPattern')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePattern(pat.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
};
