/**
 * Box Master (unlimited user-defined Box No. & Box Type records with 3-color customization)
 */

import type { LabelEdge } from './milkrun';

export interface BoxMasterRecord {
  id: string;
  boxNo: string;
  boxName?: string; // Optional model/name e.g. TP-464, Paper Box, TP-Box
  boxType: string;
  width: number; // meters
  length: number; // meters
  height: number; // meters
  color: string; // Body hex color
  rimColor?: string; // Top rim/edge hex color
  baseColor?: string; // Bottom base hex color
  tagSide?: LabelEdge; // Preferred barcode/tag side ('front' | 'back' | 'left' | 'right')
  noPalletStack: boolean; // true => cannot have another pallet stacked on top (must sit on Upper Tier / top)
  boxStackable: boolean; // true => can stack multiple box layers within a pallet; false => max 1 layer
}

export const BOX_MASTER_STORAGE_KEY = 'milkrun-box-master-v2';

export const DEFAULT_BOX_MASTERS: BoxMasterRecord[] = [
  {
    id: 'bm-tp-01',
    boxNo: 'TP-01',
    boxType: 'TP-Box',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    color: '#3f434a',
    rimColor: '#2b2e33',
    baseColor: '#1a1b1f',
    noPalletStack: false,
    boxStackable: true,
  },
  {
    id: 'bm-tp-02',
    boxNo: 'TP-02',
    boxType: 'TP-Box',
    width: 0.55,
    length: 0.60,
    height: 0.30,
    color: '#2d3138',
    rimColor: '#2b2e33',
    baseColor: '#1a1b1f',
    noPalletStack: false,
    boxStackable: true,
  },
  {
    id: 'bm-tp-03',
    boxNo: 'TP-03',
    boxType: 'TP-Box',
    width: 0.36,
    length: 0.55,
    height: 0.22,
    color: '#4b5059',
    rimColor: '#2b2e33',
    baseColor: '#1a1b1f',
    noPalletStack: false,
    boxStackable: true,
  },
  {
    id: 'bm-cb1-m',
    boxNo: 'CB1-M',
    boxType: 'CB1',
    width: 0.45,
    length: 0.55,
    height: 0.30,
    color: '#b98b4f',
    rimColor: '#9a6f39',
    baseColor: '#8c6230',
    noPalletStack: true,
    boxStackable: true,
  },
  {
    id: 'bm-cb1-l',
    boxNo: 'CB1-L',
    boxType: 'CB1',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    color: '#a87c42',
    rimColor: '#9a6f39',
    baseColor: '#8c6230',
    noPalletStack: true,
    boxStackable: true,
  },
  {
    id: 'bm-fb1',
    boxNo: 'FB1',
    boxType: 'Color Box',
    width: 0.27,
    length: 0.35,
    height: 0.21,
    color: '#5b1a7a',
    rimColor: '#f2d01e',
    baseColor: '#1a1b1f',
    noPalletStack: true,
    boxStackable: true,
  },
  {
    id: 'bm-fc1',
    boxNo: 'FC1',
    boxType: 'Color Box',
    width: 0.54,
    length: 0.35,
    height: 0.21,
    color: '#c978cc',
    rimColor: '#f2d01e',
    baseColor: '#1a1b1f',
    noPalletStack: true,
    boxStackable: true,
  },
  {
    id: 'bm-fv1',
    boxNo: 'FV1',
    boxType: 'Color Box',
    width: 0.35,
    length: 0.27,
    height: 0.21,
    color: '#b842b4',
    rimColor: '#f2d01e',
    baseColor: '#1a1b1f',
    noPalletStack: true,
    boxStackable: true,
  },
  {
    id: 'bm-fz1',
    boxNo: 'FZ1',
    boxType: 'Color Box',
    width: 0.35,
    length: 0.54,
    height: 0.21,
    color: '#e62e9c',
    rimColor: '#f2d01e',
    baseColor: '#1a1b1f',
    noPalletStack: true,
    boxStackable: true,
  },
  {
    // Wheeled steel rack, loaded straight on the truck floor: 2 rows × 5 fill a 6W truck (2.30 × 7.50 m).
    id: 'bm-rack-1',
    boxNo: 'RACK-1',
    boxType: 'Rack',
    width: 1.10,
    length: 1.45,
    height: 1.80,
    color: '#e8dcae',
    rimColor: '#e8dcae',
    baseColor: '#d6c896',
    noPalletStack: true,
    boxStackable: false,
  },
  {
    id: 'bm-sn1',
    boxNo: 'SN1',
    boxType: 'Color Box',
    width: 0.35,
    length: 0.28,
    height: 0.09,
    color: '#eab308',
    rimColor: '#eab308',
    baseColor: '#1c1d20',
    noPalletStack: true,
    boxStackable: true,
  },
];

function cloneRecords(records: readonly BoxMasterRecord[]): BoxMasterRecord[] {
  return records.map((r) => ({ ...r }));
}

export function loadBoxMasters(): BoxMasterRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return cloneRecords(DEFAULT_BOX_MASTERS);
  }

  try {
    const raw = window.localStorage.getItem(BOX_MASTER_STORAGE_KEY);
    if (!raw) {
      return cloneRecords(DEFAULT_BOX_MASTERS);
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return cloneRecords(DEFAULT_BOX_MASTERS);
    }
    const defaultByBoxNo = new Map(
      DEFAULT_BOX_MASTERS.map((d) => [d.boxNo.toUpperCase(), d]),
    );
    const valid = parsed
      .filter((entry): entry is BoxMasterRecord => {
        if (!entry || typeof entry !== 'object') return false;
        const r = entry as Partial<BoxMasterRecord>;
        return (
          typeof r.id === 'string' &&
          typeof r.boxNo === 'string' &&
          r.boxNo.trim().length > 0 &&
          typeof r.boxType === 'string' &&
          typeof r.width === 'number' &&
          typeof r.length === 'number' &&
          typeof r.height === 'number' &&
          typeof r.color === 'string' &&
          typeof r.noPalletStack === 'boolean' &&
          typeof r.boxStackable === 'boolean'
        );
      })
      .map((r) => {
        const def = defaultByBoxNo.get(r.boxNo.trim().toUpperCase());
        return {
          ...r,
          rimColor: r.rimColor ?? def?.rimColor,
          baseColor: r.baseColor ?? def?.baseColor,
        };
      });
    return valid.length > 0 || parsed.length === 0 ? cloneRecords(valid) : cloneRecords(DEFAULT_BOX_MASTERS);
  } catch {
    return cloneRecords(DEFAULT_BOX_MASTERS);
  }
}

export function saveBoxMasters(records: BoxMasterRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(BOX_MASTER_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota/access errors
  }
}

export function resetBoxMasters(): BoxMasterRecord[] {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(BOX_MASTER_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }
  return cloneRecords(DEFAULT_BOX_MASTERS);
}
