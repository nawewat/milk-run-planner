import { readVehicleProfiles } from '../types/vehicleMaster';
import {
  DEFAULT_4W_SETTINGS,
  DEFAULT_6W_SETTINGS,
  DEFAULT_TRUCK_SETTINGS,
  type OrderRow,
  type PalletSettings,
  type Truck4WSettings,
  type Truck6WSettings,
  type VehicleType,
  LEGACY_PLASTIC_PALLET_COLOR,
  PLASTIC_PALLET_COLOR,
} from '../types/milkrun';

export const ORDER_STORAGE_KEY = 'milkrun-orders-v2';
export const SETTINGS_STORAGE_KEY = 'milkrun-settings-v2';

/**
 * Default realistic Milk Run orders across 3 Bin Time rounds (08:00, 10:00, 13:00):
 * - 08:00: Under-full (~13 pallets: 8 TP-Box + 5 CB1/Color) -> pulls orders forward from 10:00
 * - 10:00: Heavy (~28 pallets: 16 TP-Box + 12 CB1/Color) -> supplies pull to 08:00 & spills excess to 13:00
 * - 13:00: Moderate (~15 pallets: 10 TP-Box + 5 CB1/Color) -> receives spill cleanly across 3 balanced trucks
 */
export const DEFAULT_SAMPLE_ORDERS: OrderRow[] = [
  // Bin Time 08:00 (~13 pallets)
  { id: 'ord-08-01', fgCode: 'FG-1001', partName: 'Engine Bracket Assembly', qtyBox: 120, binTime: '08:00', deliveryPoint: '7D' },
  { id: 'ord-08-02', fgCode: 'FG-1002', partName: 'Chassis Cross Member', qtyBox: 36, binTime: '08:00', deliveryPoint: '7D' },
  { id: 'ord-08-03', fgCode: 'FG-1004', partName: 'Main Wire Harness Set', qtyBox: 24, binTime: '08:00', deliveryPoint: '7E' },
  { id: 'ord-08-04', fgCode: 'FG-1006', partName: 'ECU Sensor Unit', qtyBox: 50, binTime: '08:00', deliveryPoint: '7D' },
  { id: 'ord-08-05', fgCode: 'FG-1007', partName: 'LED Headlamp Housing', qtyBox: 30, binTime: '08:00', deliveryPoint: '7E' },
  { id: 'ord-08-06', fgCode: 'FG-1010', partName: 'Precision Pin & Fastener Kit', qtyBox: 120, binTime: '08:00', deliveryPoint: '7E' },

  // Bin Time 10:00 (~28 pallets: supplies pull to 08:00 + spills remainder to 13:00)
  { id: 'ord-10-01', fgCode: 'FG-1001', partName: 'Engine Bracket Assembly', qtyBox: 168, binTime: '10:00', deliveryPoint: '7D' },
  { id: 'ord-10-02', fgCode: 'FG-1002', partName: 'Chassis Cross Member', qtyBox: 60, binTime: '10:00', deliveryPoint: '7D' },
  { id: 'ord-10-03', fgCode: 'FG-1003', partName: 'Suspension Mounting Clip', qtyBox: 120, binTime: '10:00', deliveryPoint: '7E' },
  { id: 'ord-10-04', fgCode: 'FG-1004', partName: 'Main Wire Harness Set', qtyBox: 36, binTime: '10:00', deliveryPoint: '7D' },
  { id: 'ord-10-05', fgCode: 'FG-1005', partName: 'Air Intake Duct Module', qtyBox: 24, binTime: '10:00', deliveryPoint: '7E' },
  { id: 'ord-10-06', fgCode: 'FG-1006', partName: 'ECU Sensor Unit', qtyBox: 100, binTime: '10:00', deliveryPoint: '7D' },
  { id: 'ord-10-07', fgCode: 'FG-1007', partName: 'LED Headlamp Housing', qtyBox: 60, binTime: '10:00', deliveryPoint: '7E' },
  { id: 'ord-10-08', fgCode: 'FG-1008', partName: 'Side Mirror Actuator', qtyBox: 50, binTime: '10:00', deliveryPoint: '7D' },
  { id: 'ord-10-09', fgCode: 'FG-1009', partName: 'Center Console Trim Panel', qtyBox: 60, binTime: '10:00', deliveryPoint: '7E' },

  // Bin Time 13:00 (~15 pallets: absorbs spill cleanly)
  { id: 'ord-13-01', fgCode: 'FG-1011', partName: 'Brake Caliper Carrier', qtyBox: 120, binTime: '13:00', deliveryPoint: '7D' },
  { id: 'ord-13-02', fgCode: 'FG-1012', partName: 'Drive Shaft Flange Set', qtyBox: 36, binTime: '13:00', deliveryPoint: '7D' },
  { id: 'ord-13-03', fgCode: 'FG-1013', partName: 'Door Hinge Sub-Assy', qtyBox: 60, binTime: '13:00', deliveryPoint: '7E' },
  { id: 'ord-13-04', fgCode: 'FG-1014', partName: 'Rear Lamp Harness Kit', qtyBox: 24, binTime: '13:00', deliveryPoint: '7E' },
  { id: 'ord-13-05', fgCode: 'FG-1008', partName: 'Side Mirror Actuator', qtyBox: 50, binTime: '13:00', deliveryPoint: '7D' },
  { id: 'ord-13-06', fgCode: 'FG-1009', partName: 'Center Console Trim Panel', qtyBox: 30, binTime: '13:00', deliveryPoint: '7E' },
  { id: 'ord-13-07', fgCode: 'FG-1010', partName: 'Precision Pin & Fastener Kit', qtyBox: 120, binTime: '13:00', deliveryPoint: '7D' },
];

function cloneOrders(orders: readonly OrderRow[]): OrderRow[] {
  return orders.map((o) => ({ ...o }));
}

function cloneDefaultSettings(): PalletSettings {
  return {
    ...DEFAULT_TRUCK_SETTINGS,
    truck4W: { ...DEFAULT_4W_SETTINGS },
    truck6W: { ...DEFAULT_6W_SETTINGS },
  };
}

export function loadOrders(): OrderRow[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return cloneOrders(DEFAULT_SAMPLE_ORDERS);
  }
  try {
    const raw = window.localStorage.getItem(ORDER_STORAGE_KEY);
    if (!raw) return cloneOrders(DEFAULT_SAMPLE_ORDERS);
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return cloneOrders(DEFAULT_SAMPLE_ORDERS);
    const valid = parsed.filter((entry): entry is OrderRow => {
      if (!entry || typeof entry !== 'object') return false;
      const r = entry as Partial<OrderRow>;
      return (
        typeof r.id === 'string' &&
        typeof r.fgCode === 'string' &&
        typeof r.qtyBox === 'number' &&
        typeof r.binTime === 'string'
      );
    });
    return valid.length > 0 || parsed.length === 0 ? cloneOrders(valid) : cloneOrders(DEFAULT_SAMPLE_ORDERS);
  } catch {
    return cloneOrders(DEFAULT_SAMPLE_ORDERS);
  }
}

export function saveOrders(orders: OrderRow[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(ORDER_STORAGE_KEY, JSON.stringify(orders));
  } catch {
    // Ignore storage errors
  }
}

export function resetOrders(): OrderRow[] {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(ORDER_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return cloneOrders(DEFAULT_SAMPLE_ORDERS);
}

export function loadSettings(): PalletSettings {
  if (typeof window === 'undefined' || !window.localStorage) {
    return cloneDefaultSettings();
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return cloneDefaultSettings();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return cloneDefaultSettings();
    const s = parsed as Partial<PalletSettings>;
    const raw4W = s.truck4W as Partial<Truck4WSettings> | undefined;
    const raw6W = s.truck6W as Partial<Truck6WSettings> | undefined;
    const vehicleType: VehicleType =
      s.vehicleType === '4w' || s.vehicleType === '6w' ? s.vehicleType : '6w';

    return {
      vehicleProfiles: readVehicleProfiles(s.vehicleProfiles),
      selectedVehicleId: typeof s.selectedVehicleId === 'string' ? s.selectedVehicleId : undefined,
      vehicleType,
      truck4W: {
        width:
          typeof raw4W?.width === 'number' && raw4W.width > 0.2
            ? raw4W.width
            : DEFAULT_4W_SETTINGS.width,
        length:
          typeof raw4W?.length === 'number' && raw4W.length > 0.2
            ? raw4W.length
            : DEFAULT_4W_SETTINGS.length,
        height:
          typeof raw4W?.height === 'number' && raw4W.height > 0.2
            ? raw4W.height
            : DEFAULT_4W_SETTINGS.height,
      },
      truck6W: {
        width:
          typeof raw6W?.width === 'number' && raw6W.width > 0.5
            ? raw6W.width
            : DEFAULT_6W_SETTINGS.width,
        length:
          typeof raw6W?.length === 'number' && raw6W.length > 0.5
            ? raw6W.length
            : DEFAULT_6W_SETTINGS.length,
        height:
          typeof raw6W?.height === 'number' && raw6W.height > 0.5
            ? raw6W.height
            : DEFAULT_6W_SETTINGS.height,
      },
      floorBays:
        typeof s.floorBays === 'number' && s.floorBays >= 1
          ? Math.floor(s.floorBays)
          : DEFAULT_TRUCK_SETTINGS.floorBays,
      palletTiers:
        typeof s.palletTiers === 'number' && s.palletTiers >= 1
          ? Math.floor(s.palletTiers)
          : DEFAULT_TRUCK_SETTINGS.palletTiers,
      palletWidth:
        typeof s.palletWidth === 'number' && s.palletWidth > 0.2
          ? s.palletWidth
          : DEFAULT_TRUCK_SETTINGS.palletWidth,
      palletLength:
        typeof s.palletLength === 'number' && s.palletLength > 0.2
          ? s.palletLength
          : DEFAULT_TRUCK_SETTINGS.palletLength,
      palletMaxTotalHeight:
        typeof s.palletMaxTotalHeight === 'number' && s.palletMaxTotalHeight > 0.2
          ? s.palletMaxTotalHeight
          : DEFAULT_TRUCK_SETTINGS.palletMaxTotalHeight,
      usePalletBase:
        typeof s.usePalletBase === 'boolean'
          ? s.usePalletBase
          : DEFAULT_TRUCK_SETTINGS.usePalletBase,
      palletBaseHeight:
        typeof s.palletBaseHeight === 'number' && s.palletBaseHeight >= 0
          ? s.palletBaseHeight
          : DEFAULT_TRUCK_SETTINGS.palletBaseHeight,
      palletStyle:
        s.palletStyle === 'wood' || s.palletStyle === 'plastic'
          ? s.palletStyle
          : DEFAULT_TRUCK_SETTINGS.palletStyle,
      palletColor:
        typeof s.palletColor === 'string' && s.palletColor.trim() &&
        s.palletColor.toLowerCase() !== LEGACY_PLASTIC_PALLET_COLOR
          ? s.palletColor
          : DEFAULT_TRUCK_SETTINGS.palletColor,
      palletScreenTextColor:
        typeof s.palletScreenTextColor === 'string' && s.palletScreenTextColor.trim()
          ? s.palletScreenTextColor
          : DEFAULT_TRUCK_SETTINGS.palletScreenTextColor,
      palletScreenBgColor:
        typeof s.palletScreenBgColor === 'string' && s.palletScreenBgColor.trim()
          ? s.palletScreenBgColor
          : DEFAULT_TRUCK_SETTINGS.palletScreenBgColor,
      palletScreen:
        s.palletScreen && typeof s.palletScreen === 'object'
          ? s.palletScreen
          : DEFAULT_TRUCK_SETTINGS.palletScreen,
      palletPresets:
        Array.isArray(s.palletPresets) && s.palletPresets.length > 0
          ? s.palletPresets.map((preset) => preset.bgColor?.toLowerCase() === LEGACY_PLASTIC_PALLET_COLOR
            ? { ...preset, bgColor: PLASTIC_PALLET_COLOR } : preset)
          : DEFAULT_TRUCK_SETTINGS.palletPresets,
      selectedPalletPresetId:
        typeof s.selectedPalletPresetId === 'string' && s.selectedPalletPresetId.trim()
          ? s.selectedPalletPresetId
          : DEFAULT_TRUCK_SETTINGS.selectedPalletPresetId,
    };
  } catch {
    return cloneDefaultSettings();
  }
}

export function saveSettings(settings: PalletSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}
