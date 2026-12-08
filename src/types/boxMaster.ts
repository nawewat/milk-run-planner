import type { BoxCategory } from './milkrun';
import type { BoxVisualModel } from './appearance';

export interface BoxMasterRecord {
  id: string;
  code: string;
  name: string;
  category: BoxCategory;
  width: number; // meters
  length: number; // meters
  height: number; // meters
  visualModel: BoxVisualModel;
  primaryColor: string;
  rimColor?: string;
  sideRimColor?: string;
  baseColor?: string;
  secondaryColor?: string;
  note?: string;
}

export const BOX_MASTER_STORAGE_KEY = 'milk-run-box-master-v1';

/**
 * 10 standard factory Container / Box Master records covering all 7 container types.
 */
export const DEFAULT_BOX_MASTERS: BoxMasterRecord[] = [
  {
    id: 'bm-tp-s',
    code: 'TP-Box-S',
    name: 'TP-Box ขนาดเล็ก (กล่องดำหมุนเวียน S)',
    category: 'BLACK',
    width: 0.36,
    length: 0.55,
    height: 0.22,
    visualModel: 'tp-box',
    primaryColor: '#3f434a',
    baseColor: '#2a2d33',
    rimColor: '#4c5159',
    sideRimColor: '#4c5159',
    note: 'ฐานรับน้ำหนัก ซ้อนได้หลายชั้น',
  },
  {
    id: 'bm-tp-m',
    code: 'TP-Box-M',
    name: 'TP-Box ขนาดกลาง (กล่องดำมาตรฐาน M)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    visualModel: 'tp-box',
    primaryColor: '#3f434a',
    baseColor: '#2a2d33',
    rimColor: '#4c5159',
    sideRimColor: '#4c5159',
    note: 'ฐานรับน้ำหนัก 6 ใบ/ชั้น',
  },
  {
    id: 'bm-tp-l',
    code: 'TP-Box-L',
    name: 'TP-Box ขนาดใหญ่ (กล่องดำใหญ่ L)',
    category: 'BLACK',
    width: 0.55,
    length: 0.60,
    height: 0.30,
    visualModel: 'tp-box',
    primaryColor: '#3f434a',
    baseColor: '#2a2d33',
    rimColor: '#4c5159',
    sideRimColor: '#4c5159',
    note: 'ฐานรับน้ำหนัก 4 ใบ/ชั้น',
  },
  {
    id: 'bm-cb1-m',
    code: 'CB1-M',
    name: 'กล่องกระดาษ CB1 ขนาดกลาง',
    category: 'CB1',
    width: 0.45,
    length: 0.55,
    height: 0.30,
    visualModel: 'cb1-carton',
    primaryColor: '#b98b4f',
    note: 'ชั้นบนสุดเท่านั้น ห้ามซ้อน 2 ชั้น',
  },
  {
    id: 'bm-cb1-s',
    code: 'CB1-S',
    name: 'กล่องกระดาษ CB1 ขนาดเล็ก',
    category: 'CB1',
    width: 0.40,
    length: 0.50,
    height: 0.28,
    visualModel: 'cb1-carton',
    primaryColor: '#b98b4f',
    note: 'ชั้นบนสุดเท่านั้น ห้ามซ้อน 2 ชั้น',
  },
  {
    id: 'bm-fb1',
    code: 'FB1',
    name: 'ลังพับ FB1 (ม่วงเข้ม-ขอบเหลือง)',
    category: 'FB1',
    width: 0.27,
    length: 0.35,
    height: 0.21,
    visualModel: 'folding-crate',
    primaryColor: '#5b1a7a',
    baseColor: '#1a1b1f',
    rimColor: '#f2d01e',
    sideRimColor: '#f2d01e',
    note: '27×35×21 ซม. ชั้นบนสุดเท่านั้น',
  },
  {
    id: 'bm-fc1',
    code: 'FC1',
    name: 'ลังพับ FC1 (ม่วงอ่อน-ขอบเหลือง)',
    category: 'FC1',
    width: 0.54,
    length: 0.35,
    height: 0.21,
    visualModel: 'folding-crate',
    primaryColor: '#c978cc',
    baseColor: '#1a1b1f',
    rimColor: '#f2d01e',
    sideRimColor: '#f2d01e',
    note: '54×35×21 ซม. ชั้นบนสุดเท่านั้น',
  },
  {
    id: 'bm-fv1',
    code: 'FV1',
    name: 'ลังพับ FV1 (ม่วงออร์คิด-ขอบเหลือง)',
    category: 'FV1',
    width: 0.35,
    length: 0.27,
    height: 0.21,
    visualModel: 'folding-crate',
    primaryColor: '#b842b4',
    baseColor: '#1a1b1f',
    rimColor: '#f2d01e',
    sideRimColor: '#f2d01e',
    note: '35×27×21 ซม. ชั้นบนสุดเท่านั้น',
  },
  {
    id: 'bm-fz1',
    code: 'FZ1',
    name: 'ลังพับ FZ1 (ชมพูเข้ม-เหลือง/ขอบข้างดำ)',
    category: 'FZ1',
    width: 0.35,
    length: 0.54,
    height: 0.21,
    visualModel: 'folding-crate',
    primaryColor: '#e62e9c',
    baseColor: '#1a1b1f',
    rimColor: '#f2d01e',
    sideRimColor: '#1e1f24',
    note: '35×54×21 ซม. ชั้นบนสุดเท่านั้น',
  },
  {
    id: 'bm-sn1',
    code: 'SN1',
    name: 'ถาด 2 สี SN1 (ดำ-เหลือง)',
    category: 'SN1',
    width: 0.35,
    length: 0.28,
    height: 0.09,
    visualModel: 'sn1-tray',
    primaryColor: '#eab308',
    secondaryColor: '#1c1d20',
    baseColor: '#1c1d20',
    rimColor: '#eab308',
    note: '35×28×9 ซม. ชั้นบนสุดเท่านั้น',
  },
];

function cloneBoxMasters(records: readonly BoxMasterRecord[]): BoxMasterRecord[] {
  return records.map((r) => ({ ...r }));
}

export function loadBoxMasters(): BoxMasterRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return cloneBoxMasters(DEFAULT_BOX_MASTERS);
  }

  try {
    const raw = window.localStorage.getItem(BOX_MASTER_STORAGE_KEY);
    if (!raw) {
      return cloneBoxMasters(DEFAULT_BOX_MASTERS);
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return cloneBoxMasters(DEFAULT_BOX_MASTERS);
    }
    const valid = parsed.filter(
      (entry): entry is BoxMasterRecord =>
        Boolean(entry) &&
        typeof entry === 'object' &&
        typeof (entry as Partial<BoxMasterRecord>).code === 'string' &&
        typeof (entry as Partial<BoxMasterRecord>).category === 'string' &&
        typeof (entry as Partial<BoxMasterRecord>).width === 'number' &&
        typeof (entry as Partial<BoxMasterRecord>).length === 'number' &&
        typeof (entry as Partial<BoxMasterRecord>).height === 'number',
    );
    return valid.length > 0 ? cloneBoxMasters(valid) : cloneBoxMasters(DEFAULT_BOX_MASTERS);
  } catch {
    return cloneBoxMasters(DEFAULT_BOX_MASTERS);
  }
}

export function saveBoxMasters(masters: BoxMasterRecord[]): void {
  if (typeof window === 'undefined' || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(BOX_MASTER_STORAGE_KEY, JSON.stringify(masters));
  } catch {
    // Ignore storage quota / access errors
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
  return cloneBoxMasters(DEFAULT_BOX_MASTERS);
}
