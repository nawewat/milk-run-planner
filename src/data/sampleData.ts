import { BoxItem, SamplePreset } from '../types/milkrun';

/**
 * Sample Preset 1 (Default): Under-Utilized Truck (< 90%)
 * - Current cycle packs into ~13–14 pallets (~70–78% overall utilization < 90%)
 *   using mixed BLACK base layers + CB1/FB1/SN1/FC1/FV1 top layers.
 * - Next cycle provides rich BLACK + fragile items so the Smart Recommendation
 *   Engine triggers immediately and lifts utilization to ~94–98% within 1 truck (20 pallets).
 */
const UNDER_UTILIZED_ITEMS: BoxItem[] = [
  // Current Cycle - BLACK (Load-bearing stackable base boxes)
  {
    id: 'u-blk-01',
    sku: 'BLK-A101',
    name: 'อะไหล่เครื่องยนต์มาตรฐาน (กล่องดำมาตรฐาน)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 144, // 24 layers (6/layer) -> 8 mixed pallets x 3 layers (0.75m base)
    cycle: 'current',
  },
  {
    id: 'u-blk-02',
    sku: 'BLK-B204',
    name: 'ชุดประกอบแชสซีเหล็ก (กล่องดำใหญ่)',
    category: 'BLACK',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 48, // 12 layers (4/layer) -> 2 mixed pallets x 2 layers (0.70m) + 2 full BLACK_ONLY (1.05m) + 1 partial BLACK_ONLY (0.70m)
    cycle: 'current',
  },
  // Current Cycle - Fragile / Top-Only (Max 1 layer, strictly on top)
  {
    id: 'u-cb1-01',
    sku: 'CB1-301',
    name: 'ชุดสายไฟและเซ็นเซอร์ (กล่องกระดาษ CB1)',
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
    name: 'ชิ้นส่วนอิเล็กทรอนิกส์ควบคุม (กล่องสี FB1)',
    category: 'FB1',
    width: 0.50,
    length: 0.40,
    height: 0.28,
    quantity: 12, // 2 top layers (6/layer)
    cycle: 'current',
  },
  {
    id: 'u-sn1-01',
    sku: 'SN1-505',
    name: 'หน้ากากคอนโซลพลาสติก (กล่องสี SN1)',
    category: 'SN1',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 8, // 2 top layers (4/layer)
    cycle: 'current',
  },
  {
    id: 'u-fc1-01',
    sku: 'FC1-608',
    name: 'โคมไฟหน้า LED ประกอบ (กล่องสี FC1)',
    category: 'FC1',
    width: 0.52,
    length: 0.40,
    height: 0.30,
    quantity: 12, // 2 top layers (6/layer)
    cycle: 'current',
  },
  {
    id: 'u-fv1-01',
    sku: 'FV1-710',
    name: 'กระจกมองข้างและเลนส์ (กล่องสี FV1)',
    category: 'FV1',
    width: 0.52,
    length: 0.58,
    height: 0.34,
    quantity: 8, // 2 top layers (4/layer)
    cycle: 'current',
  },

  // Next Cycle - Candidate orders for Smart Recommendation Engine
  {
    id: 'u-next-cb1',
    sku: 'CB1-309',
    name: 'ชุดฟิวส์และรีเลย์รอบถัดไป (กล่องกระดาษ CB1)',
    category: 'CB1',
    width: 0.55,
    length: 0.40,
    height: 0.32,
    quantity: 24, // 4 top layers (can cap partial BLACK_ONLY + build new mixed pallets)
    cycle: 'next',
  },
  {
    id: 'u-next-fb1',
    sku: 'FB1-415',
    name: 'โมดูลหน้าปัดดิจิทัลรอบถัดไป (กล่องสี FB1)',
    category: 'FB1',
    width: 0.50,
    length: 0.40,
    height: 0.28,
    quantity: 18, // 3 top layers
    cycle: 'next',
  },
  {
    id: 'u-next-sn1',
    sku: 'SN1-518',
    name: 'ชิ้นส่วนคิ้วขอบประตูรอบถัดไป (กล่องสี SN1)',
    category: 'SN1',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 8, // 2 top layers
    cycle: 'next',
  },
  {
    id: 'u-next-blk1',
    sku: 'BLK-A110',
    name: 'น็อตและขายึดโครงสร้างรอบถัดไป (กล่องดำมาตรฐาน)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 108, // 18 layers -> 6 pallets x 3 layers base
    cycle: 'next',
  },
  {
    id: 'u-next-blk2',
    sku: 'BLK-B212',
    name: 'ชุดเพลาและบูชยางรอบถัดไป (กล่องดำใหญ่)',
    category: 'BLACK',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 24, // 6 layers -> 2 full BLACK_ONLY or 3 mixed bases
    cycle: 'next',
  },
];

/**
 * Sample Preset 2: Balanced Full Load (~19–20 pallets, ~92–96% utilization, >= 90%)
 * - Demonstrates heavy mixed-pallet stacking with optimal truck fill and no alert triggered.
 */
const BALANCED_FULL_ITEMS: BoxItem[] = [
  {
    id: 'b-blk-01',
    sku: 'BLK-A101',
    name: 'อะไหล่เครื่องยนต์มาตรฐาน (กล่องดำมาตรฐาน)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 252, // 42 layers -> 14 mixed pallets x 3 layers (0.75m base)
    cycle: 'current',
  },
  {
    id: 'b-blk-02',
    sku: 'BLK-B204',
    name: 'ชุดประกอบแชสซีเหล็ก (กล่องดำใหญ่)',
    category: 'BLACK',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 44, // 11 layers -> 4 mixed pallets x 2 layers (0.70m) + 1 BLACK_ONLY pallet x 3 layers (1.05m)
    cycle: 'current',
  },
  {
    id: 'b-cb1-01',
    sku: 'CB1-301',
    name: 'ชุดสายไฟและเซ็นเซอร์ (กล่องกระดาษ CB1)',
    category: 'CB1',
    width: 0.55,
    length: 0.40,
    height: 0.32,
    quantity: 30, // 5 top layers
    cycle: 'current',
  },
  {
    id: 'b-fb1-01',
    sku: 'FB1-402',
    name: 'ชิ้นส่วนอิเล็กทรอนิกส์ควบคุม (กล่องสี FB1)',
    category: 'FB1',
    width: 0.50,
    length: 0.40,
    height: 0.28,
    quantity: 24, // 4 top layers
    cycle: 'current',
  },
  {
    id: 'b-sn1-01',
    sku: 'SN1-505',
    name: 'หน้ากากคอนโซลพลาสติก (กล่องสี SN1)',
    category: 'SN1',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 12, // 3 top layers
    cycle: 'current',
  },
  {
    id: 'b-fc1-01',
    sku: 'FC1-608',
    name: 'โคมไฟหน้า LED ประกอบ (กล่องสี FC1)',
    category: 'FC1',
    width: 0.52,
    length: 0.40,
    height: 0.30,
    quantity: 18, // 3 top layers
    cycle: 'current',
  },
  {
    id: 'b-fv1-01',
    sku: 'FV1-710',
    name: 'กระจกมองข้างและเลนส์ (กล่องสี FV1)',
    category: 'FV1',
    width: 0.52,
    length: 0.58,
    height: 0.34,
    quantity: 12, // 3 top layers
    cycle: 'current',
  },
  // Next cycle standby items (not needed when >= 90%)
  {
    id: 'b-next-blk',
    sku: 'BLK-A199',
    name: 'อะไหล่สำรองรอบถัดไป (กล่องดำมาตรฐาน)',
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
 * Sample Preset 3: Overflow Multi-Truck (~24–26 pallets = 2 Trucks)
 * - Exceeds single truck 20-pallet capacity to demonstrate multi-truck allocation.
 */
const OVERFLOW_MULTI_TRUCK_ITEMS: BoxItem[] = [
  {
    id: 'o-blk-01',
    sku: 'BLK-A101',
    name: 'อะไหล่เครื่องยนต์มาตรฐาน (กล่องดำมาตรฐาน)',
    category: 'BLACK',
    width: 0.55,
    length: 0.40,
    height: 0.25,
    quantity: 324, // 54 layers -> 18 mixed pallets x 3 layers
    cycle: 'current',
  },
  {
    id: 'o-blk-02',
    sku: 'BLK-B204',
    name: 'ชุดประกอบแชสซีเหล็ก (กล่องดำใหญ่)',
    category: 'BLACK',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 64, // 16 layers -> 5 mixed pallets x 2 layers + 2 BLACK_ONLY pallets x 3 layers
    cycle: 'current',
  },
  {
    id: 'o-cb1-01',
    sku: 'CB1-301',
    name: 'ชุดสายไฟและเซ็นเซอร์ (กล่องกระดาษ CB1)',
    category: 'CB1',
    width: 0.55,
    length: 0.40,
    height: 0.32,
    quantity: 42, // 7 top layers
    cycle: 'current',
  },
  {
    id: 'o-fb1-01',
    sku: 'FB1-402',
    name: 'ชิ้นส่วนอิเล็กทรอนิกส์ควบคุม (กล่องสี FB1)',
    category: 'FB1',
    width: 0.50,
    length: 0.40,
    height: 0.28,
    quantity: 30, // 5 top layers
    cycle: 'current',
  },
  {
    id: 'o-sn1-01',
    sku: 'SN1-505',
    name: 'หน้ากากคอนโซลพลาสติก (กล่องสี SN1)',
    category: 'SN1',
    width: 0.55,
    length: 0.60,
    height: 0.35,
    quantity: 16, // 4 top layers
    cycle: 'current',
  },
  {
    id: 'o-fc1-01',
    sku: 'FC1-608',
    name: 'โคมไฟหน้า LED ประกอบ (กล่องสี FC1)',
    category: 'FC1',
    width: 0.52,
    length: 0.40,
    height: 0.30,
    quantity: 24, // 4 top layers
    cycle: 'current',
  },
  {
    id: 'o-fv1-01',
    sku: 'FV1-710',
    name: 'กระจกมองข้างและเลนส์ (กล่องสี FV1)',
    category: 'FV1',
    width: 0.52,
    length: 0.58,
    height: 0.34,
    quantity: 12, // 3 top layers
    cycle: 'current',
  },
  // Next cycle items for optional Truck 2 fill-up
  {
    id: 'o-next-blk',
    sku: 'BLK-A120',
    name: 'อะไหล่เครื่องยนต์รอบถัดไป (กล่องดำมาตรฐาน)',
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
    name: 'ชุดสายไฟรอบถัดไป (กล่องกระดาษ CB1)',
    category: 'CB1',
    width: 0.55,
    length: 0.40,
    height: 0.32,
    quantity: 36, // 6 top layers
    cycle: 'next',
  },
  {
    id: 'o-next-fc1',
    sku: 'FC1-620',
    name: 'ชุดไฟท้าย LED รอบถัดไป (กล่องสี FC1)',
    category: 'FC1',
    width: 0.52,
    length: 0.40,
    height: 0.30,
    quantity: 24, // 4 top layers
    cycle: 'next',
  },
];

export const SAMPLE_PRESETS: SamplePreset[] = [
  {
    id: 'under-utilized',
    name: 'รอบจัดส่งพื้นที่เหลือ (< 90%) — แนะนำดึงรอบถัดไป',
    description:
      'ใช้พื้นที่ประมาณ 13–14 Pallet (~72–78%) พร้อมรายการสินค้า Milk Run รอบถัดไป เพื่อให้ระบบ Smart Recommendation แนะนำดึงสินค้าเพิ่มจนเต็มรถ 1 คัน (~95–98%)',
    items: UNDER_UTILIZED_ITEMS,
  },
  {
    id: 'balanced-full',
    name: 'จัดเรียงเต็มคันสมดุล (19–20 Pallets / ≥ 90%)',
    description:
      'ออเดอร์รอบปัจจุบันจัดเรียงผสมกล่องดำและกล่องกระดาษ/กล่องสีได้อย่างสมดุลเต็มพื้นที่ 1 คันรถ (~95%) ไม่ต้องแจ้งเตือนดึงสินค้าเพิ่ม',
    items: BALANCED_FULL_ITEMS,
  },
  {
    id: 'overflow-multi-truck',
    name: 'เกินความจุ 1 คัน — แบ่งรถ 2 คัน (25 Pallets)',
    description:
      'ปริมาณออเดอร์เกินความจุรถ 1 คัน (20 Pallets) แสดงการจัดสรรรถ Milk Run 2 คันพร้อมแผนการจัดเรียงแยกตามคัน',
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
