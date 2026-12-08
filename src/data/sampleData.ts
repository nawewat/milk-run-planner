import type { BoxItem, SamplePreset } from '../types/milkrun';

/**
 * Sample Preset 1 (Default): Under-Utilized Truck (< 90%)
 * - Includes all 7 authentic container types (TP-Box/BLACK, CB1, FB1, FC1, FV1, FZ1, SN1)
 *   using real factory dimensions.
 * - Current cycle uses ~13 pallets (~74% overall utilization < 90%), triggering Smart
 *   Recommendation to pull next-cycle items and lift utilization to ~94–98% within 1 truck.
 */
const UNDER_UTILIZED_ITEMS: BoxItem[] = [
  // Current Cycle - TP-Box (BLACK load-bearing stackable base)
  {
    id: 'u-tp-01',
    sku: 'TP-A101',
    name: 'อะไหล่เครื่องยนต์มาตรฐาน (TP-Box)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 150, // 25 layers (6/layer) -> 7 mixed pallets x 3 layers + 1 SN1 mixed pallet x 4 layers
    cycle: 'current',
  },
  {
    id: 'u-tp-02',
    sku: 'TP-B204',
    name: 'ชุดประกอบแชสซีเหล็ก (TP-Box ใหญ่)',
    category: 'BLACK',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 48, // 12 layers (4/layer) -> 2 mixed pallets x 2 layers + 2 full BLACK_ONLY + 1 partial BLACK_ONLY
    cycle: 'current',
  },
  // Current Cycle - 6 Top-Only Container Types (Max 1 layer, strictly top-most)
  {
    id: 'u-cb1-01',
    sku: 'CB1-301',
    name: 'ชุดสายไฟและเซ็นเซอร์ (CB1)',
    category: 'CB1',
    width: 0.55,
    length: 0.40,
    height: 0.32,
    quantity: 12, // 2 top layers (6/layer)
    cycle: 'current',
  },
  {
    id: 'u-fb1-01',
    sku: 'FB1-402',
    name: 'โมดูลอิเล็กทรอนิกส์ควบคุม (FB1)',
    category: 'FB1',
    width: 0.27,
    length: 0.35,
    height: 0.21,
    quantity: 20, // 2 top layers (10/layer)
    cycle: 'current',
  },
  {
    id: 'u-fc1-01',
    sku: 'FC1-503',
    name: 'โคมไฟหน้า LED ประกอบ (FC1)',
    category: 'FC1',
    width: 0.54,
    length: 0.35,
    height: 0.21,
    quantity: 12, // 2 top layers (6/layer)
    cycle: 'current',
  },
  {
    id: 'u-fv1-01',
    sku: 'FV1-604',
    name: 'ชุดกระจกมองข้างและเลนส์ (FV1)',
    category: 'FV1',
    width: 0.35,
    length: 0.27,
    height: 0.21,
    quantity: 10, // 1 top layer (10/layer)
    cycle: 'current',
  },
  {
    id: 'u-fz1-01',
    sku: 'FZ1-705',
    name: 'ชุดคอนโซลและแผงควบคุม (FZ1)',
    category: 'FZ1',
    width: 0.35,
    length: 0.54,
    height: 0.21,
    quantity: 12, // 2 top layers (6/layer)
    cycle: 'current',
  },
  {
    id: 'u-sn1-01',
    sku: 'SN1-806',
    name: 'ชุดพินและชิ้นส่วนย่อย (SN1)',
    category: 'SN1',
    width: 0.35,
    length: 0.28,
    height: 0.09,
    quantity: 10, // 1 top layer (10/layer)
    cycle: 'current',
  },

  // Next Cycle - Candidate orders for Smart Recommendation Engine
  {
    id: 'u-next-cb1',
    sku: 'CB1-309',
    name: 'ชุดฟิวส์และรีเลย์รอบถัดไป (CB1)',
    category: 'CB1',
    width: 0.55,
    length: 0.40,
    height: 0.32,
    quantity: 18, // 3 top layers
    cycle: 'next',
  },
  {
    id: 'u-next-fb1',
    sku: 'FB1-415',
    name: 'โมดูลหน้าปัดดิจิทัลรอบถัดไป (FB1)',
    category: 'FB1',
    width: 0.27,
    length: 0.35,
    height: 0.21,
    quantity: 20, // 2 top layers
    cycle: 'next',
  },
  {
    id: 'u-next-fz1',
    sku: 'FZ1-718',
    name: 'ชิ้นส่วนคิ้วขอบประตูรอบถัดไป (FZ1)',
    category: 'FZ1',
    width: 0.35,
    length: 0.54,
    height: 0.21,
    quantity: 12, // 2 top layers
    cycle: 'next',
  },
  {
    id: 'u-next-sn1',
    sku: 'SN1-819',
    name: 'ชุดคลิปยึดรอบถัดไป (SN1)',
    category: 'SN1',
    width: 0.35,
    length: 0.28,
    height: 0.09,
    quantity: 10, // 1 top layer
    cycle: 'next',
  },
  {
    id: 'u-next-tp1',
    sku: 'TP-A110',
    name: 'น็อตและขายึดโครงสร้างรอบถัดไป (TP-Box)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 120, // 20 layers
    cycle: 'next',
  },
  {
    id: 'u-next-tp2',
    sku: 'TP-B212',
    name: 'ชุดเพลาและบูชยางรอบถัดไป (TP-Box ใหญ่)',
    category: 'BLACK',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 24, // 6 layers
    cycle: 'next',
  },
];

/**
 * Sample Preset 2: Balanced Full Load (~19–20 pallets, >= 90%, optimal)
 * - Uses all 7 container types cleanly within 1 truck (20 pallets = 10 bays x 2 tiers).
 */
const BALANCED_FULL_ITEMS: BoxItem[] = [
  {
    id: 'b-tp-01',
    sku: 'TP-A101',
    name: 'อะไหล่เครื่องยนต์มาตรฐาน (TP-Box)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 264, // 44 layers
    cycle: 'current',
  },
  {
    id: 'b-tp-02',
    sku: 'TP-B204',
    name: 'ชุดประกอบแชสซีเหล็ก (TP-Box ใหญ่)',
    category: 'BLACK',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 44, // 11 layers
    cycle: 'current',
  },
  {
    id: 'b-cb1-01',
    sku: 'CB1-301',
    name: 'ชุดสายไฟและเซ็นเซอร์ (CB1)',
    category: 'CB1',
    width: 0.55,
    length: 0.40,
    height: 0.32,
    quantity: 24, // 4 top layers
    cycle: 'current',
  },
  {
    id: 'b-fb1-01',
    sku: 'FB1-402',
    name: 'โมดูลอิเล็กทรอนิกส์ควบคุม (FB1)',
    category: 'FB1',
    width: 0.27,
    length: 0.35,
    height: 0.21,
    quantity: 30, // 3 top layers
    cycle: 'current',
  },
  {
    id: 'b-fc1-01',
    sku: 'FC1-503',
    name: 'โคมไฟหน้า LED ประกอบ (FC1)',
    category: 'FC1',
    width: 0.54,
    length: 0.35,
    height: 0.21,
    quantity: 18, // 3 top layers
    cycle: 'current',
  },
  {
    id: 'b-fv1-01',
    sku: 'FV1-604',
    name: 'ชุดกระจกมองข้างและเลนส์ (FV1)',
    category: 'FV1',
    width: 0.35,
    length: 0.27,
    height: 0.21,
    quantity: 30, // 3 top layers
    cycle: 'current',
  },
  {
    id: 'b-fz1-01',
    sku: 'FZ1-705',
    name: 'ชุดคอนโซลและแผงควบคุม (FZ1)',
    category: 'FZ1',
    width: 0.35,
    length: 0.54,
    height: 0.21,
    quantity: 18, // 3 top layers
    cycle: 'current',
  },
  {
    id: 'b-sn1-01',
    sku: 'SN1-806',
    name: 'ชุดพินและชิ้นส่วนย่อย (SN1)',
    category: 'SN1',
    width: 0.35,
    length: 0.28,
    height: 0.09,
    quantity: 20, // 2 top layers
    cycle: 'current',
  },
  // Next cycle standby items
  {
    id: 'b-next-tp',
    sku: 'TP-A199',
    name: 'อะไหล่สำรองรอบถัดไป (TP-Box)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 36,
    cycle: 'next',
  },
  {
    id: 'b-next-cb1',
    sku: 'CB1-399',
    name: 'กล่องอะไหล่เบาสำรองรอบถัดไป (CB1)',
    category: 'CB1',
    width: 0.55,
    length: 0.40,
    height: 0.32,
    quantity: 12,
    cycle: 'next',
  },
];

/**
 * Sample Preset 3: Overflow Multi-Truck (~25 pallets = 2 Trucks)
 * - Exceeds 20-pallet capacity per truck (10 bays x 2 tiers) across all 7 container types.
 */
const OVERFLOW_MULTI_TRUCK_ITEMS: BoxItem[] = [
  {
    id: 'o-tp-01',
    sku: 'TP-A101',
    name: 'อะไหล่เครื่องยนต์มาตรฐาน (TP-Box)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 342, // 57 layers
    cycle: 'current',
  },
  {
    id: 'o-tp-02',
    sku: 'TP-B204',
    name: 'ชุดประกอบแชสซีเหล็ก (TP-Box ใหญ่)',
    category: 'BLACK',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 64, // 16 layers
    cycle: 'current',
  },
  {
    id: 'o-cb1-01',
    sku: 'CB1-301',
    name: 'ชุดสายไฟและเซ็นเซอร์ (CB1)',
    category: 'CB1',
    width: 0.55,
    length: 0.40,
    height: 0.32,
    quantity: 30, // 5 top layers
    cycle: 'current',
  },
  {
    id: 'o-fb1-01',
    sku: 'FB1-402',
    name: 'โมดูลอิเล็กทรอนิกส์ควบคุม (FB1)',
    category: 'FB1',
    width: 0.27,
    length: 0.35,
    height: 0.21,
    quantity: 40, // 4 top layers
    cycle: 'current',
  },
  {
    id: 'o-fc1-01',
    sku: 'FC1-503',
    name: 'โคมไฟหน้า LED ประกอบ (FC1)',
    category: 'FC1',
    width: 0.54,
    length: 0.35,
    height: 0.21,
    quantity: 24, // 4 top layers
    cycle: 'current',
  },
  {
    id: 'o-fv1-01',
    sku: 'FV1-604',
    name: 'ชุดกระจกมองข้างและเลนส์ (FV1)',
    category: 'FV1',
    width: 0.35,
    length: 0.27,
    height: 0.21,
    quantity: 30, // 3 top layers
    cycle: 'current',
  },
  {
    id: 'o-fz1-01',
    sku: 'FZ1-705',
    name: 'ชุดคอนโซลและแผงควบคุม (FZ1)',
    category: 'FZ1',
    width: 0.35,
    length: 0.54,
    height: 0.21,
    quantity: 24, // 4 top layers
    cycle: 'current',
  },
  {
    id: 'o-sn1-01',
    sku: 'SN1-806',
    name: 'ชุดพินและชิ้นส่วนย่อย (SN1)',
    category: 'SN1',
    width: 0.35,
    length: 0.28,
    height: 0.09,
    quantity: 30, // 3 top layers
    cycle: 'current',
  },
  // Next cycle items for optional Truck 2 fill-up
  {
    id: 'o-next-tp',
    sku: 'TP-A120',
    name: 'อะไหล่เครื่องยนต์รอบถัดไป (TP-Box)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 144, // 24 layers
    cycle: 'next',
  },
  {
    id: 'o-next-cb1',
    sku: 'CB1-320',
    name: 'ชุดสายไฟรอบถัดไป (CB1)',
    category: 'CB1',
    width: 0.55,
    length: 0.40,
    height: 0.32,
    quantity: 30, // 5 top layers
    cycle: 'next',
  },
  {
    id: 'o-next-fz1',
    sku: 'FZ1-720',
    name: 'ชุดแผงควบคุมรอบถัดไป (FZ1)',
    category: 'FZ1',
    width: 0.35,
    length: 0.54,
    height: 0.21,
    quantity: 24, // 4 top layers
    cycle: 'next',
  },
];

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'under-utilized',
    name: 'พื้นที่เหลือ (< 90%) — แนะนำดึงรอบถัดไป',
    description: '~13 Pallets (< 90%) พร้อมรอบถัดไปสำหรับ Smart Recommendation',
    items: UNDER_UTILIZED_ITEMS,
  },
  {
    id: 'balanced-full',
    name: 'เต็มคันสมดุล (19 Pallets / ≥ 90%)',
    description: 'จัดเรียงผสมครบ 7 ประเภทกล่องเต็มรถ 1 คัน (~95%)',
    items: BALANCED_FULL_ITEMS,
  },
  {
    id: 'overflow-multi-truck',
    name: 'เกิน 1 คัน — แบ่งรถ 2 คัน (25 Pallets)',
    description: 'เกินความจุ 20 Pallets/คัน แบ่งจัดสรรรถ 2 คัน',
    items: OVERFLOW_MULTI_TRUCK_ITEMS,
  },
];

export const DEFAULT_PRESET_ID = 'under-utilized';

export function getSamplePresetById(id: string): SamplePreset {
  return SAMPLE_PRESETS.find((p) => p.id === id) ?? SAMPLE_PRESETS[0];
}

export function clonePresetItems(preset: SamplePreset): BoxItem[] {
  return preset.items.map((item) => ({ ...item }));
}
