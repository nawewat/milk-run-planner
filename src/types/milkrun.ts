// Physical & Business Constants for Milk Run Load Planning & 3D Palletization
export const TRUCK_MAX_PALLETS = 20;
export const PALLET_WIDTH = 1.10; // meters (X-axis)
export const PALLET_LENGTH = 1.20; // meters (Y-axis)
export const PALLET_MAX_TOTAL_HEIGHT = 1.23; // meters (including pallet base)
export const PALLET_BASE_HEIGHT = 0.13; // meters (wooden/plastic pallet deck)
export const PALLET_NET_HEIGHT = 1.10; // meters (1.23 - 0.13 max stackable box height)
export const UTILIZATION_THRESHOLD = 90; // percent (%)

export type BoxCategory = 'BLACK' | 'CB1' | 'FB1' | 'SN1' | 'FC1' | 'FV1';

export interface BoxCategoryMeta {
  code: BoxCategory;
  nameEn: string;
  nameTh: string;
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
  'SN1',
  'FC1',
  'FV1',
] as const;

export const BOX_CATEGORY_META: Record<BoxCategory, BoxCategoryMeta> = {
  BLACK: {
    code: 'BLACK',
    nameEn: 'Black Returnable Box',
    nameTh: 'กล่องดำหมุนเวียน (รับน้ำหนัก)',
    shortLabel: 'กล่องดำ (BLACK)',
    stackingRuleTh: 'ซ้อนได้หลายชั้น / เป็นฐานรับน้ำหนัก',
    stackingRuleEn: 'Multi-layer stackable / Load-bearing base',
    color: '#1e293b',
    topFaceColor: '#334155',
    sideFaceColor: '#0f172a',
    borderColor: '#475569',
    textColor: '#f8fafc',
    badgeClass: 'bg-slate-800 text-slate-50 border-slate-700',
    canStackMultiple: true,
    canSupportOthers: true,
    isTopOnly: false,
  },
  CB1: {
    code: 'CB1',
    nameEn: 'Carton Box (CB1)',
    nameTh: 'กล่องกระดาษ CB1',
    shortLabel: 'กล่องกระดาษ CB1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only (fragile)',
    color: '#c68b59',
    topFaceColor: '#d9a06c',
    sideFaceColor: '#a66f40',
    borderColor: '#8c5830',
    textColor: '#ffffff',
    badgeClass: 'bg-amber-700 text-white border-amber-800',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
  FB1: {
    code: 'FB1',
    nameEn: 'Colored Box FB1 (Blue)',
    nameTh: 'กล่องสี FB1 (น้ำเงิน)',
    shortLabel: 'กล่องสี FB1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only',
    color: '#2563eb',
    topFaceColor: '#3b82f6',
    sideFaceColor: '#1d4ed8',
    borderColor: '#1e40af',
    textColor: '#ffffff',
    badgeClass: 'bg-blue-600 text-white border-blue-700',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
  SN1: {
    code: 'SN1',
    nameEn: 'Colored Box SN1 (Green)',
    nameTh: 'กล่องสี SN1 (เขียว)',
    shortLabel: 'กล่องสี SN1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only',
    color: '#16a34a',
    topFaceColor: '#22c55e',
    sideFaceColor: '#15803d',
    borderColor: '#166534',
    textColor: '#ffffff',
    badgeClass: 'bg-emerald-600 text-white border-emerald-700',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
  FC1: {
    code: 'FC1',
    nameEn: 'Colored Box FC1 (Red)',
    nameTh: 'กล่องสี FC1 (แดง)',
    shortLabel: 'กล่องสี FC1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only',
    color: '#dc2626',
    topFaceColor: '#ef4444',
    sideFaceColor: '#b91c1c',
    borderColor: '#991b1b',
    textColor: '#ffffff',
    badgeClass: 'bg-red-600 text-white border-red-700',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
  FV1: {
    code: 'FV1',
    nameEn: 'Colored Box FV1 (Purple)',
    nameTh: 'กล่องสี FV1 (ม่วง)',
    shortLabel: 'กล่องสี FV1',
    stackingRuleTh: 'ห้ามซ้อน 2 ชั้น / ชั้นบนสุดเท่านั้น',
    stackingRuleEn: 'Max 1 layer / Top-only',
    color: '#9333ea',
    topFaceColor: '#a855f7',
    sideFaceColor: '#7e22ce',
    borderColor: '#6b21a8',
    textColor: '#ffffff',
    badgeClass: 'bg-purple-600 text-white border-purple-700',
    canStackMultiple: false,
    canSupportOthers: false,
    isTopOnly: true,
  },
};

export function isStackableBase(category: BoxCategory): boolean {
  return BOX_CATEGORY_META[category].canStackMultiple && BOX_CATEGORY_META[category].canSupportOthers;
}

export function isTopOnlyCategory(category: BoxCategory): boolean {
  return !isStackableBase(category);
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
