import type { BoxMasterRecord } from './boxMaster';
import type { LookupStatus, OrderRow, ResolvedOrderItem } from './milkrun';

export interface FgMasterRecord {
  id: string;
  fgCode: string;
  partName: string;
  supplier: string;
  boxNo: string;
}

export const FG_MASTER_STORAGE_KEY = 'milkrun-fg-master-v2';

export const DEFAULT_FG_MASTERS: FgMasterRecord[] = [
  { id: 'fg-1001', fgCode: 'FG-1001', partName: 'Engine Bracket Assembly', supplier: 'SUP-A', boxNo: 'TP-01' },
  { id: 'fg-1002', fgCode: 'FG-1002', partName: 'Chassis Cross Member', supplier: 'SUP-A', boxNo: 'TP-02' },
  { id: 'fg-1003', fgCode: 'FG-1003', partName: 'Suspension Mounting Clip', supplier: 'SUP-B', boxNo: 'TP-03' },
  { id: 'fg-1004', fgCode: 'FG-1004', partName: 'Main Wire Harness Set', supplier: 'SUP-B', boxNo: 'CB1-M' },
  { id: 'fg-1005', fgCode: 'FG-1005', partName: 'Air Intake Duct Module', supplier: 'SUP-B', boxNo: 'CB1-L' },
  { id: 'fg-1006', fgCode: 'FG-1006', partName: 'ECU Sensor Unit', supplier: 'SUP-C', boxNo: 'FB1' },
  { id: 'fg-1007', fgCode: 'FG-1007', partName: 'LED Headlamp Housing', supplier: 'SUP-C', boxNo: 'FC1' },
  { id: 'fg-1008', fgCode: 'FG-1008', partName: 'Side Mirror Actuator', supplier: 'SUP-C', boxNo: 'FV1' },
  { id: 'fg-1009', fgCode: 'FG-1009', partName: 'Center Console Trim Panel', supplier: 'SUP-B', boxNo: 'FZ1' },
  { id: 'fg-1010', fgCode: 'FG-1010', partName: 'Precision Pin & Fastener Kit', supplier: 'SUP-A', boxNo: 'SN1' },
  { id: 'fg-1011', fgCode: 'FG-1011', partName: 'Brake Caliper Carrier', supplier: 'SUP-A', boxNo: 'TP-01' },
  { id: 'fg-1012', fgCode: 'FG-1012', partName: 'Drive Shaft Flange Set', supplier: 'SUP-B', boxNo: 'TP-02' },
  { id: 'fg-1013', fgCode: 'FG-1013', partName: 'Door Hinge Sub-Assy', supplier: 'SUP-C', boxNo: 'TP-03' },
  { id: 'fg-1014', fgCode: 'FG-1014', partName: 'Rear Lamp Harness Kit', supplier: 'SUP-C', boxNo: 'CB1-M' },
];

function cloneRecords(records: readonly FgMasterRecord[]): FgMasterRecord[] {
  return records.map((r) => ({ ...r }));
}

export function loadFgMasters(): FgMasterRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return cloneRecords(DEFAULT_FG_MASTERS);
  }

  try {
    const raw = window.localStorage.getItem(FG_MASTER_STORAGE_KEY);
    if (!raw) {
      return cloneRecords(DEFAULT_FG_MASTERS);
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return cloneRecords(DEFAULT_FG_MASTERS);
    }
    const valid = parsed
      .filter((entry): entry is Partial<FgMasterRecord> & { id: string; fgCode: string; partName: string; boxNo: string } => {
        if (!entry || typeof entry !== 'object') return false;
        const r = entry as Partial<FgMasterRecord>;
        return (
          typeof r.id === 'string' &&
          typeof r.fgCode === 'string' &&
          r.fgCode.trim().length > 0 &&
          typeof r.partName === 'string' &&
          typeof r.boxNo === 'string'
        );
      })
      .map((r) => ({
        id: r.id,
        fgCode: r.fgCode,
        partName: r.partName,
        supplier: typeof r.supplier === 'string' && r.supplier.trim() ? r.supplier.trim() : 'General',
        boxNo: r.boxNo,
      }));
    return valid.length > 0 || parsed.length === 0 ? cloneRecords(valid) : cloneRecords(DEFAULT_FG_MASTERS);
  } catch {
    return cloneRecords(DEFAULT_FG_MASTERS);
  }
}

export function saveFgMasters(records: FgMasterRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(FG_MASTER_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota/access errors
  }
}

export function resetFgMasters(): FgMasterRecord[] {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(FG_MASTER_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }
  return cloneRecords(DEFAULT_FG_MASTERS);
}

function isPositiveFinite(val?: number): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

function inferDefaultColor(boxType: string): string {
  const upper = boxType.trim().toUpperCase();
  if (upper === 'TP-BOX' || upper === 'TPBOX' || upper === 'BLACK') return '#3f434a';
  if (upper === 'CB1' || upper.includes('CARTON')) return '#b98b4f';
  return '#6366f1';
}

function isTpBoxType(boxType: string): boolean {
  const upper = boxType.trim().toUpperCase();
  return upper === 'TP-BOX' || upper === 'TPBOX' || upper === 'TP_BOX' || upper === 'BLACK';
}

/**
 * Resolve raw OrderRows against FG Master -> Box Master, applying any non-empty
 * yellow-column overrides and copying supplier, rimColor, and baseColor.
 */
export function resolveOrderRows(
  orders: OrderRow[],
  fgMasters: FgMasterRecord[],
  boxMasters: BoxMasterRecord[],
): ResolvedOrderItem[] {
  const fgMap = new Map<string, FgMasterRecord>();
  for (const fg of fgMasters) {
    const key = fg.fgCode.trim().toUpperCase();
    if (key) fgMap.set(key, fg);
  }

  const boxMap = new Map<string, BoxMasterRecord>();
  for (const box of boxMasters) {
    const key = box.boxNo.trim().toUpperCase();
    if (key) boxMap.set(key, box);
  }

  return orders.map((order) => {
    const fgKey = order.fgCode.trim().toUpperCase();
    const fgMatch = fgKey ? fgMap.get(fgKey) : undefined;

    const partName = order.partName.trim() || fgMatch?.partName || order.fgCode.trim();
    const supplier = fgMatch?.supplier.trim() || 'General';
    const explicitBoxNo = order.boxNoOverride?.trim() ?? '';
    const boxNo = explicitBoxNo || fgMatch?.boxNo.trim() || '';
    const boxMatch = boxNo ? boxMap.get(boxNo.toUpperCase()) : undefined;

    const explicitBoxType = order.boxTypeOverride?.trim() ?? '';
    const boxType = explicitBoxType || boxMatch?.boxType || '';

    const width = isPositiveFinite(order.widthOverride)
      ? order.widthOverride
      : (boxMatch?.width ?? 0);
    const length = isPositiveFinite(order.lengthOverride)
      ? order.lengthOverride
      : (boxMatch?.length ?? 0);
    const height = isPositiveFinite(order.heightOverride)
      ? order.heightOverride
      : (boxMatch?.height ?? 0);

    const color = boxMatch?.color ?? inferDefaultColor(boxType);
    const rimColor = boxMatch?.rimColor;
    const baseColor = boxMatch?.baseColor;

    let noPalletStack: boolean;
    if (
      explicitBoxType &&
      (!boxMatch || boxMatch.boxType.trim().toUpperCase() !== explicitBoxType.toUpperCase())
    ) {
      noPalletStack = !isTpBoxType(explicitBoxType);
    } else if (boxMatch) {
      noPalletStack = boxMatch.noPalletStack;
    } else {
      noPalletStack = !isTpBoxType(boxType);
    }

    const boxStackable = boxMatch ? boxMatch.boxStackable : true;

    const hasCompleteDimensions = width > 0 && length > 0 && height > 0 && boxType.length > 0;

    let lookupStatus: LookupStatus = 'ok';
    let lookupError: string | undefined;

    if (!hasCompleteDimensions) {
      if (!explicitBoxNo && !fgMatch) {
        lookupStatus = 'missing_fg';
        lookupError = `FG "${order.fgCode}" not found in FG Master`;
      } else if (!boxMatch) {
        lookupStatus = 'missing_box';
        lookupError = boxNo
          ? `Box "${boxNo}" not found in Box Master`
          : 'Box No. missing';
      } else {
        lookupStatus = 'missing_box';
        lookupError = 'Incomplete box dimensions';
      }
    }

    const binTime = order.binTime.trim() || '08:00';
    const deliveryPoint = (order.deliveryPoint ?? '').trim() || '7D';

    return {
      id: order.id,
      date: order.date,
      fgCode: order.fgCode.trim(),
      partName,
      supplier,
      qtyBox: Math.max(0, Math.floor(order.qtyBox)),
      binTime,
      originalBinTime: binTime,
      deliveryPoint,
      boxNo: boxNo || '-',
      boxType: boxType || '-',
      width,
      length,
      height,
      color,
      rimColor,
      baseColor,
      tagSide: boxMatch?.tagSide ?? 'front',
      noPalletStack,
      boxStackable,
      lookupStatus,
      lookupError,
    };
  });
}
