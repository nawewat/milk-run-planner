/**
 * Phase 6 Milk Run Load Planning & 3D Palletization Core Types
 */

export type VehicleType = '6w' | '4w';

export interface Truck4WSettings {
  width: number; // meters (default 1.70)
  length: number; // meters (default 3.00)
  height: number; // meters (default 1.70)
}

export const DEFAULT_4W_SETTINGS: Truck4WSettings = {
  width: 1.70,
  length: 3.00,
  height: 1.70,
};

export interface PalletSettings {
  vehicleType: VehicleType; // '6w' = 6W Pallet Truck, '4w' = 4W Closed Box Truck (Floor Load)
  truck4W: Truck4WSettings;
  floorBays: number; // Floor bay positions per truck (default 10 = 2 rows x 5 cols)
  palletTiers: number; // Vertical stacking tiers inside truck (default 2 = Tier 1 lower + Tier 2 upper)
  palletWidth: number; // meters (X-axis, default 1.10)
  palletLength: number; // meters (Y-axis, default 1.20)
  palletMaxTotalHeight: number; // meters including base (default 1.23)
  usePalletBase: boolean; // Whether physical pallet base height is deducted (default true)
  palletBaseHeight: number; // meters (default 0.13)
}

export const DEFAULT_TRUCK_SETTINGS: PalletSettings = {
  vehicleType: '6w',
  truck4W: { ...DEFAULT_4W_SETTINGS },
  floorBays: 10,
  palletTiers: 2,
  palletWidth: 1.10,
  palletLength: 1.20,
  palletMaxTotalHeight: 1.23,
  usePalletBase: true,
  palletBaseHeight: 0.13,
};

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function getNetStackableHeight(s: PalletSettings): number {
  const raw = s.usePalletBase
    ? s.palletMaxTotalHeight - s.palletBaseHeight
    : s.palletMaxTotalHeight;
  return Math.max(0, round3(raw));
}

export function getMaxPalletsPerTruck(s: PalletSettings): number {
  const bays = Math.max(1, Math.floor(s.floorBays));
  const tiers = Math.max(1, Math.floor(s.palletTiers));
  return bays * tiers;
}

/**
 * Raw order input row (matches Order Excel/CSV: FG Code, Part Name, Qty_Box, Bin Time
 * plus optional yellow override columns: Box No., Box Type, Width_m, Length_m, Height_m).
 */
export interface OrderRow {
  id: string;
  fgCode: string;
  partName: string;
  qtyBox: number;
  binTime: string;
  boxNoOverride?: string;
  boxTypeOverride?: string;
  widthOverride?: number;
  lengthOverride?: number;
  heightOverride?: number;
}

export type LookupStatus = 'ok' | 'missing_fg' | 'missing_box';

/**
 * Order row after FG Master -> Box Master lookup and optional override merge.
 */
export interface ResolvedOrderItem {
  id: string;
  fgCode: string;
  partName: string;
  supplier: string;
  qtyBox: number;
  binTime: string;
  originalBinTime: string;
  boxNo: string;
  boxType: string;
  width: number;
  length: number;
  height: number;
  color: string;
  rimColor?: string;
  baseColor?: string;
  noPalletStack: boolean;
  boxStackable: boolean;
  lookupStatus: LookupStatus;
  lookupError?: string;
  movedFromBinTime?: string;
}

/**
 * Outward-facing perimeter edge for barcode/label scanning:
 * - front: y = 0
 * - back:  y = palletLength
 * - left:  x = 0
 * - right: x = palletWidth
 */
export type LabelEdge = 'front' | 'back' | 'left' | 'right';

export interface PlacedBox {
  id: string;
  orderId: string;
  fgCode: string;
  partName: string;
  supplier: string;
  boxNo: string;
  boxType: string;
  color: string;
  rimColor?: string;
  baseColor?: string;
  noPalletStack: boolean;
  x: number;
  y: number;
  z: number;
  width: number; // placed X-span after optional 2D 90-deg rotation
  length: number; // placed Y-span after optional 2D 90-deg rotation
  height: number; // upright Z-span (never rotated)
  rotated: boolean;
  labelEdge: LabelEdge;
  movedFromBinTime?: string;
}

export interface PalletLayer {
  layerIndex: number; // 0-based (0 = bottom layer resting on pallet deck)
  zStart: number; // meters above pallet deck
  height: number; // uniform layer height in meters
  boxType: string;
  boxes: PlacedBox[];
  areaUtilizationPct: number;
}

export interface PalletPlan {
  palletNumber: number; // 1-based pallet number within its Bin Time round
  truckNumber: number; // 1-based truck number within its Bin Time round
  bayNumber: number; // 1..settings.floorBays (or 1 for 4W floor zone)
  tier: number; // 1..settings.palletTiers (1 = Lower/Floor, 2 = Upper)
  binTime: string;
  primaryBoxType: string;
  isMixedRemainder: boolean;
  noPalletStack: boolean; // true => cannot support another pallet on top (Tier 2 / top-only)
  isFloorZone?: boolean; // true => 4W closed box truck direct floor load (no pallet)
  suppliers: string[]; // unique sorted suppliers present on this pallet/zone
  layers: PalletLayer[];
  usedHeight: number;
  totalHeightWithBase: number;
  heightUtilizationPct: number;
  volumeUtilizationPct: number;
  boxCount: number;
  hasMovedItems: boolean;
}

export interface MovedOrderSummary {
  fgCode: string;
  partName: string;
  boxNo: string;
  boxType: string;
  qtyBox: number;
  fromBinTime: string;
  toBinTime: string;
}

export interface BinTimeRoundPlan {
  binTime: string;
  vehicleType: VehicleType;
  suppliers: string[]; // unique sorted suppliers across this Bin Time round
  trucksUsed: number;
  extraTruckRecommended: boolean;
  totalPallets: number;
  truckCapacityPallets: number;
  availableLowerSlots: number;
  palletSlotUtilizationPct: number;
  avgPalletHeightUtilizationPct: number;
  overallUtilizationPct: number;
  pallets: PalletPlan[];
  pulledFromNext: MovedOrderSummary[];
  spilledToNext: MovedOrderSummary[];
}

export interface UnplacedOrder {
  order: ResolvedOrderItem;
  unplacedQty: number;
  reason: string;
}

export interface MilkRunPlanResult {
  rounds: BinTimeRoundPlan[];
  totalTrucks: number;
  totalPallets: number;
  totalBoxes: number;
  avgUtilizationPct: number;
  extraTrucksNeeded: number;
  unplacedOrders: UnplacedOrder[];
  settings: PalletSettings;
}
