// Physical & Business Constants for Milk Run Load Planning & 3D Palletization
export const TRUCK_FLOOR_BAYS = 10; // 2 rows x 5 columns on truck floor
export const TRUCK_PALLET_TIERS = 2; // Tier 1 = ชั้นล่าง (Lower), Tier 2 = ชั้นบน (Upper)
export const TRUCK_MAX_PALLETS = TRUCK_FLOOR_BAYS * TRUCK_PALLET_TIERS; // 20 pallets per truck
export const PALLET_WIDTH = 1.10; // meters (X-axis)
export const PALLET_LENGTH = 1.20; // meters (Y-axis)
export const PALLET_MAX_TOTAL_HEIGHT = 1.23; // meters (including pallet base)
export const PALLET_BASE_HEIGHT = 0.13; // meters (wooden/plastic pallet deck)
export const PALLET_NET_HEIGHT = 1.10; // meters (1.23 - 0.13 max stackable box height)
export const UTILIZATION_THRESHOLD = 90; // percent (%)

export type BoxCategory = 'BLACK' | 'CB1' | 'FB1' | 'FC1' | 'FV1' | 'FZ1' | 'SN1';

export interface BoxCategoryMeta {
  code: BoxCategory;
  nameEn: string;
  nameTh: string;
  labelEn: string;
  labelTh: string;
  shortLabel: string;
  stackingRuleTh: string;
  stackingRuleEn: string;
  color: string;
  topFaceColor: string;
  sideFaceColor: string;
  borderColor: string;
  textColor: string;
  badgeClass: string;
  canStackMultiple: boolean;
  canSupportOthers: boolean;
  isTopOnly: boolean;
}

export const BOX_CATEGORIES: readonly BoxCategory[] = [
  'BLACK',
  'CB1',
  'FB1',
  'FC1',
  'FV1',
  'FZ1',
  'SN1',
] as const;

export const BOX_CATEGORY_META: Record<BoxCategory, BoxCategoryMeta> = {
  BLACK: {
    code: 'BLACK',
    nameEn: 'TP-Box (Black Returnable)',
    nameTh: 'TP-Box (กล่องพลาสติกดำ)',
    labelEn: 'TP-Box (Black Returnable)',
    labelTh: 'TP-Box (กล่องพลาสติกดำ)',
    shortLabel: 'TP-Box',
    stackingRuleTh: 'ซ้อนได้หลายชั้น / ฐานรับน้ำหนัก',
    stackingRuleEn: 'Multi-layer stackable / Load-bearing base',
    color: '#3f434a',
    topFaceColor: '#525760',
    sideFaceColor: '#2c2f35',
    borderColor: '#1f2227',
    textColor: '#f8fafc',
    badgeClass: 'bg-slate-800 text-slate-50 border-slate-700',
    canStackMultiple: true,
    canSupportOthers: true,
    isTopOnly: false,
  },
  CB1: {
    code: 'CB1',
    nameEn: 'CB1 (Corrugated Carton)',
    nameTh: 'CB1 (กล่องกระดาษลูกฟูก)',
    labelEn: 'CB1 (Corrugated Carton)',
    labelTh: 'CB1 (กล่องกระดาษลูกฟูก)',
    shortLabel: 'CB1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only',
    color: '#b98b4f',
    topFaceColor: '#cfa266',
    sideFaceColor: '#996f3a',
    borderColor: '#7a562a',
    textColor: '#ffffff',
    badgeClass: 'bg-amber-700 text-white border-amber-800',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
  FB1: {
    code: 'FB1',
    nameEn: 'FB1 (Deep Purple Folding Crate)',
    nameTh: 'FB1 (ลังพับม่วงเข้ม-เหลือง)',
    labelEn: 'FB1 (Deep Purple Folding Crate)',
    labelTh: 'FB1 (ลังพับม่วงเข้ม-เหลือง)',
    shortLabel: 'FB1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only',
    color: '#5b1a7a',
    topFaceColor: '#722696',
    sideFaceColor: '#45125e',
    borderColor: '#360d4a',
    textColor: '#ffffff',
    badgeClass: 'bg-purple-900 text-white border-purple-950',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
  FC1: {
    code: 'FC1',
    nameEn: 'FC1 (Lavender-Pink Folding Crate)',
    nameTh: 'FC1 (ลังพับม่วงอ่อน-เหลือง)',
    labelEn: 'FC1 (Lavender-Pink Folding Crate)',
    labelTh: 'FC1 (ลังพับม่วงอ่อน-เหลือง)',
    shortLabel: 'FC1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only',
    color: '#c978cc',
    topFaceColor: '#d993dc',
    sideFaceColor: '#ad5eb0',
    borderColor: '#8d4590',
    textColor: '#ffffff',
    badgeClass: 'bg-fuchsia-400 text-white border-fuchsia-500',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
  FV1: {
    code: 'FV1',
    nameEn: 'FV1 (Orchid-Magenta Folding Crate)',
    nameTh: 'FV1 (ลังพับม่วงออร์คิด-เหลือง)',
    labelEn: 'FV1 (Orchid-Magenta Folding Crate)',
    labelTh: 'FV1 (ลังพับม่วงออร์คิด-เหลือง)',
    shortLabel: 'FV1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only',
    color: '#b842b4',
    topFaceColor: '#cc5ac8',
    sideFaceColor: '#963193',
    borderColor: '#782375',
    textColor: '#ffffff',
    badgeClass: 'bg-fuchsia-700 text-white border-fuchsia-800',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
  FZ1: {
    code: 'FZ1',
    nameEn: 'FZ1 (Hot-Pink Folding Crate)',
    nameTh: 'FZ1 (ลังพับชมพูเข้ม-เหลือง/ดำ)',
    labelEn: 'FZ1 (Hot-Pink Folding Crate)',
    labelTh: 'FZ1 (ลังพับชมพูเข้ม-เหลือง/ดำ)',
    shortLabel: 'FZ1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only',
    color: '#e62e9c',
    topFaceColor: '#f24db0',
    sideFaceColor: '#c21f81',
    borderColor: '#9c1666',
    textColor: '#ffffff',
    badgeClass: 'bg-pink-600 text-white border-pink-700',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
  SN1: {
    code: 'SN1',
    nameEn: 'SN1 (Two-Tone Black/Yellow Tray)',
    nameTh: 'SN1 (ถาด 2 สี ดำ-เหลือง)',
    labelEn: 'SN1 (Two-Tone Black/Yellow Tray)',
    labelTh: 'SN1 (ถาด 2 สี ดำ-เหลือง)',
    shortLabel: 'SN1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only',
    color: '#eab308',
    topFaceColor: '#facc15',
    sideFaceColor: '#ca8a04',
    borderColor: '#a16207',
    textColor: '#111827',
    badgeClass: 'bg-yellow-400 text-slate-900 border-yellow-600',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
};

export function isStackableBase(category: BoxCategory): boolean {
  return category === 'BLACK';
}

export function isTopOnlyCategory(category: BoxCategory): boolean {
  return category !== 'BLACK';
}

export type DeliveryCycle = 'current' | 'next';

export interface BoxItem {
  id: string;
  sku: string;
  name: string;
  category: BoxCategory;
  width: number; // meters
  length: number; // meters
  height: number; // meters (upright Z-axis; never rotated)
  quantity: number;
  cycle: DeliveryCycle;
}

/**
 * Outward-facing perimeter edge for barcode/label scanning:
 * - front: y = 0
 * - back:  y = PALLET_LENGTH (1.20 m)
 * - left:  x = 0
 * - right: x = PALLET_WIDTH (1.10 m)
 */
export type LabelEdge = 'front' | 'back' | 'left' | 'right';

export interface PlacedBox {
  id: string;
  itemId: string;
  sku: string;
  name: string;
  category: BoxCategory;
  x: number;
  y: number;
  z: number;
  width: number; // placed footprint along X after optional 90-deg 2D rotation
  length: number; // placed footprint along Y after optional 90-deg 2D rotation
  height: number; // upright Z height (never rotated)
  rotated: boolean;
  labelEdge: LabelEdge;
  fromNextCycle?: boolean;
}

export type LayerCategoryGroup = 'BLACK' | 'FRAGILE';

export interface PalletLayer {
  layerIndex: number; // 0-based (0 = bottom layer above pallet base)
  zStart: number; // meters above pallet deck (0 .. 1.10)
  height: number; // uniform layer height = max(box.height) in layer
  categoryGroup: LayerCategoryGroup;
  boxes: PlacedBox[];
  areaUtilizationPct: number;
}

export type PalletType = 'MIXED' | 'BLACK_ONLY' | 'TOP_ONLY';

export interface PalletPlan {
  palletNumber: number; // 1-based global pallet number
  truckNumber: number; // 1-based truck number (1..N)
  bayNumber: number; // 1..10 floor bay position on its truck (2 rows x 5 cols)
  tier: 1 | 2; // 1 = Lower/Floor Tier (ชั้นล่าง), 2 = Upper Tier (ชั้นบน)
  layers: PalletLayer[];
  usedHeight: number; // net stack height in meters (<= 1.10)
  totalHeightWithBase: number; // usedHeight + 0.13 (<= 1.23)
  heightUtilizationPct: number; // (usedHeight / 1.10) * 100
  volumeUtilizationPct: number; // (sum(box volume) / (1.10 * 1.20 * 1.10)) * 100
  palletType: PalletType;
  boxCount: number;
  hasNextCycleItems: boolean;
}

export interface UnplacedItem {
  item: BoxItem;
  unplacedQty: number;
  reason: string;
}

export interface RecommendationItem {
  itemId: string;
  sku: string;
  name: string;
  category: BoxCategory;
  pullQuantity: number;
  availableNextQuantity: number;
  reason: string;
}

export interface RecommendationResult {
  triggered: boolean;
  thresholdPct: number;
  currentUtilizationPct: number;
  projectedUtilizationPct: number;
  currentPalletsUsed: number;
  projectedPalletsUsed: number;
  recommendedItems: RecommendationItem[];
  projectedPlan?: LoadPlanResult;
  summaryMessage: string;
}

export interface LoadPlanResult {
  trucksUsed: number;
  totalPallets: number;
  truckCapacityPallets: number;
  palletSlotUtilizationPct: number;
  avgPalletVolumeUtilizationPct: number;
  avgPalletHeightUtilizationPct: number;
  overallUtilizationPct: number;
  pallets: PalletPlan[];
  unplacedItems: UnplacedItem[];
  recommendation: RecommendationResult;
  warnings: string[];
}

export interface SamplePreset {
  id: string;
  name: string;
  description: string;
  items: BoxItem[];
}
