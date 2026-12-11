import type { FgMasterRecord } from './fgMaster';
import type { LabelEdge } from './milkrun';

export interface PalletPatternItem {
  boxNo: string;
  qty: number;
  forceRotation?: 'auto' | '0' | '90';
}

export interface PalletPatternBox {
  boxNo: string;
  boxName?: string;
  boxType: string;
  width: number;
  length: number;
  height: number;
  color: string;
  rimColor?: string;
  baseColor?: string;
  noPalletStack: boolean;
  boxStackable: boolean;
  tagSide?: LabelEdge;
  x: number;
  y: number;
  z: number;
  rotated: boolean;
  labelEdge: LabelEdge;
  layerIndex: number;
}

export interface PalletPatternTemplate {
  id: string;
  supplier: string;
  deliveryPoint: string;
  items: PalletPatternItem[];
  boxes: PalletPatternBox[];
  usedHeight: number;
  noPalletStack: boolean;
  updatedAt: string;
}

export function palletPatternKey(supplier: string, deliveryPoint: string): string {
  return JSON.stringify([supplier.trim().toUpperCase(), deliveryPoint.trim().toUpperCase()]);
}

export function getSupplierBoxCodes(fgMasters: readonly FgMasterRecord[], supplier: string): Set<string> {
  const key = supplier.trim().toUpperCase();
  return new Set(fgMasters
    .filter((record) => record.supplier.trim().toUpperCase() === key)
    .map((record) => record.boxNo.trim().toUpperCase())
    .filter(Boolean));
}

export const PALLET_PATTERN_STORAGE_KEY = 'milkrun-pallet-patterns-v1';

export function loadPalletPatterns(): PalletPatternTemplate[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(PALLET_PATTERN_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is PalletPatternTemplate =>
        Boolean(p) &&
        typeof (p as PalletPatternTemplate).id === 'string' &&
        typeof (p as PalletPatternTemplate).supplier === 'string' &&
        typeof (p as PalletPatternTemplate).deliveryPoint === 'string' &&
        Array.isArray((p as PalletPatternTemplate).boxes)
    );
  } catch {
    return [];
  }
}

export function savePalletPatterns(patterns: PalletPatternTemplate[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(
      PALLET_PATTERN_STORAGE_KEY,
      JSON.stringify(patterns)
    );
    return true;
  } catch {
    return false;
  }
}
