/**
 * Phase 6 Milk Run Load Planning & 3D Palletization Core Types
 */

export type VehicleType = '6w' | '4w';
export type PalletStyle = 'wood' | 'plastic';

export interface PalletScreenSides {
  front: string;
  back: string;
  left: string;
  right: string;
}

export interface PalletPreset {
  id: string;
  name: string;
  style: PalletStyle;
  width: number;
  length: number;
  baseHeight: number;
  maxTotalHeight: number;
  bgColor: string;
  textColor: string;
  screenBgColor?: string; // 'transparent' or hex color
  screen: PalletScreenSides;
}

/** Matte black of the plastic grid pallets used on site. */
export const PLASTIC_PALLET_COLOR = '#222326';
/** Navy default of earlier versions; saved settings still holding it move to the matte black. */
export const LEGACY_PLASTIC_PALLET_COLOR = '#1e293b';

export const DEFAULT_PALLET_PRESETS: PalletPreset[] = [
  {
    id: 'preset-wood-std',
    name: 'พาเลทไม้มาตรฐาน (Wood)',
    style: 'wood',
    width: 1.10,
    length: 1.20,
    baseHeight: 0.13,
    maxTotalHeight: 1.23,
    bgColor: '#c48f52',
    textColor: '#ffffff',
    screenBgColor: 'transparent',
    screen: { front: '', back: '', left: '', right: '' },
  },
  {
    id: 'preset-plastic-tgt',
    name: 'พาเลทพลาสติก (Plastic TGT1-G)',
    style: 'plastic',
    width: 1.10,
    length: 1.20,
    baseHeight: 0.13,
    maxTotalHeight: 1.23,
    bgColor: PLASTIC_PALLET_COLOR,
    textColor: '#ffffff',
    screenBgColor: 'transparent',
    screen: { front: 'TGT1-G', back: 'TGT1-G', left: 'TGT1-G', right: 'TGT1-G' },
  },
];

export interface Truck4WSettings {
  width: number; // meters (default 1.70)
  length: number; // meters (default 3.00)
  height: number; // meters (default 1.70)
}

export interface Truck6WSettings {
  width: number; // meters (default 2.30)
  length: number; // meters (default 7.50)
  height: number; // meters (default 2.30)
}

export const DEFAULT_4W_SETTINGS: Truck4WSettings = {
  width: 1.70,
  length: 3.00,
  height: 1.70,
};

export const DEFAULT_6W_SETTINGS: Truck6WSettings = {
  width: 2.30,
  length: 7.50,
  height: 2.30,
};

export const VEHICLE_CATEGORIES = ['4-wheel', '6-wheel', '10-wheel', 'trailer', 'other'] as const;
export type VehicleCategory = typeof VEHICLE_CATEGORIES[number];

export interface VehicleProfile {
  id: string;
  name: string;
  category: VehicleCategory;
  loadingMode: 'floor' | 'pallet';
  width: number;
  length: number;
  height: number;
  floorBays?: number;
  palletTiers?: number;
}

export interface PalletSettings {
  vehicleProfiles?: VehicleProfile[];
  selectedVehicleId?: string;
  vehicleName?: string;
  floorWheelArches?: boolean;
  vehicleType: VehicleType; // '6w' = 6W Pallet Truck, '4w' = 4W Closed Box Truck (Floor Load)
  truck4W: Truck4WSettings;
  truck6W: Truck6WSettings;
  floorBays: number; // Floor bay positions per truck (auto-calculated from truck6W or manual)
  palletTiers: number; // Vertical stacking tiers inside truck (auto-calculated from truck6W or manual)
  palletWidth: number; // meters (X-axis, default 1.10)
  palletLength: number; // meters (Y-axis, default 1.20)
  palletMaxTotalHeight: number; // meters including base (default 1.23)
  usePalletBase: boolean; // Whether physical pallet base height is deducted (default true)
  palletBaseHeight: number; // meters (default 0.13)
  palletStyle?: PalletStyle; // 'wood' | 'plastic'
  palletColor?: string; // background/body color of pallet base
  palletScreenTextColor?: string; // screen text color
  palletScreenBgColor?: string; // 'transparent' or hex color for screen plate background
  palletScreen?: PalletScreenSides; // centered text on front/back/left/right
  palletPresets?: PalletPreset[];
  selectedPalletPresetId?: string;
}

export const DEFAULT_TRUCK_SETTINGS: PalletSettings = {
  vehicleType: '6w',
  truck4W: { ...DEFAULT_4W_SETTINGS },
  truck6W: { ...DEFAULT_6W_SETTINGS },
  floorBays: 10,
  palletTiers: 2,
  palletWidth: 1.10,
  palletLength: 1.20,
  palletMaxTotalHeight: 1.23,
  usePalletBase: true,
  palletBaseHeight: 0.13,
  palletStyle: 'plastic',
  palletColor: PLASTIC_PALLET_COLOR,
  palletScreenTextColor: '#ffffff',
  palletScreenBgColor: 'transparent',
  palletScreen: { front: 'TGT1-G', back: 'TGT1-G', left: 'TGT1-G', right: 'TGT1-G' },
  palletPresets: DEFAULT_PALLET_PRESETS,
  selectedPalletPresetId: 'preset-plastic-tgt',
};

export function applyPalletPreset(preset: PalletPreset): Partial<PalletSettings> {
  return {
    selectedPalletPresetId: preset.id,
    palletStyle: preset.style,
    palletWidth: preset.width,
    palletLength: preset.length,
    palletBaseHeight: preset.baseHeight,
    palletMaxTotalHeight: preset.maxTotalHeight,
    palletColor: preset.bgColor,
    palletScreenTextColor: preset.textColor,
    palletScreenBgColor: preset.screenBgColor ?? 'transparent',
    palletScreen: { ...preset.screen },
  };
}

export function compute6WLayoutFromDims(
  truck6W: Truck6WSettings,
  palletW: number,
  palletL: number,
  palletMaxH: number
): { cols: number; rows: number; floorBays: number; palletTiers: number } {
  const deck = compute6WDeckGrid(truck6W, palletW, palletL);
  return {
    cols: Math.max(1, deck.columns),
    rows: Math.max(1, deck.rows),
    floorBays: Math.max(1, deck.columns * deck.rows),
    palletTiers: Math.max(1, Math.floor((truck6W.height + 1e-6) / Math.max(0.2, palletMaxH))),
  };
}

export function compute6WDeckGrid(truck: Truck6WSettings, palletWidth: number, palletLength: number) {
  const grid = (width: number, length: number, rotated: boolean) => ({
    rows: Math.max(0, Math.floor((truck.width + 1e-6) / width)),
    columns: Math.max(0, Math.floor((truck.length + 1e-6) / length)),
    width,
    length,
    rotated,
  });
  const width = Math.max(0.2, palletWidth);
  const length = Math.max(0.2, palletLength);
  const normal = grid(width, length, false);
  const rotated = grid(length, width, true);
  return rotated.rows * rotated.columns > normal.rows * normal.columns ? rotated : normal;
}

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
  date?: string;
  id: string;
  fgCode: string;
  partName: string;
  qtyBox: number;
  binTime: string;
  deliveryPoint?: string; // e.g. '7D', '7E'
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
  date?: string;
  id: string;
  fgCode: string;
  partName: string;
  supplier: string;
  qtyBox: number;
  binTime: string;
  originalBinTime: string;
  deliveryPoint: string;
  boxNo: string;
  boxType: string;
  width: number;
  length: number;
  height: number;
  color: string;
  rimColor?: string;
  baseColor?: string;
  tagSide?: LabelEdge;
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
  deliveryPoint: string;
  boxNo: string;
  boxType: string;
  color: string;
  rimColor?: string;
  baseColor?: string;
  noPalletStack: boolean;
  /** false: nothing may rest on this box (another layer or a pallet). */
  boxStackable?: boolean;
  x: number;
  y: number;
  z: number;
  width: number; // placed X-span after optional 2D 90-deg rotation
  length: number; // placed Y-span after optional 2D 90-deg rotation
  height: number; // upright Z-span (never rotated)
  rotated: boolean;
  labelEdge: LabelEdge;
  movedFromBinTime?: string;
  isOverflow?: boolean;
}

export interface PalletLayer {
  unevenSupport?: boolean;
  layerIndex: number; // 0-based (0 = bottom layer resting on pallet deck)
  zStart: number; // meters above pallet deck
  height: number; // uniform layer height in meters
  boxType: string;
  boxes: PlacedBox[];
  areaUtilizationPct: number;
}

export type PalletStackBlockReason = 'uneven-top' | 'uneven-support' | 'box-rule' | 'limited-surface';

export interface PalletPlan {
  palletNumber: number; // 1-based pallet number within its Bin Time round
  truckNumber: number; // 1-based truck number within its Bin Time round
  bayNumber: number; // 1..settings.floorBays (or 1 for 4W floor zone)
  tier: number; // 1..settings.palletTiers (1 = Lower/Floor, 2 = Upper)
  binTime: string;
  deliveryPoint: string;
  primaryBoxType: string;
  isMixedRemainder: boolean;
  stackBlockReason?: PalletStackBlockReason;
  noPalletStack: boolean; // true => cannot support another pallet on top (Tier 2 / top-only)
  isFloorZone?: boolean; // true => load placed directly on the vehicle deck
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
  date?: string;
  binTime: string;
  vehicleType: VehicleType;
  suppliers: string[]; // unique sorted suppliers across this Bin Time round
  deliveryPoints: string[]; // unique sorted delivery points (e.g. ['7D', '7E'])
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

export function roundKey(round: Pick<BinTimeRoundPlan, 'date' | 'binTime'>): string {
  return round.date ? `${round.date} ${round.binTime}` : round.binTime;
}

export function getVehicleFloorSettings(settings: PalletSettings): PalletSettings {
  const deck = settings.vehicleType === '4w' ? settings.truck4W : settings.truck6W;
  return {
    ...settings, palletWidth: deck.width, palletLength: deck.length,
    palletMaxTotalHeight: deck.height, usePalletBase: false, palletBaseHeight: 0,
    floorBays: 1, palletTiers: 1,
  };
}
