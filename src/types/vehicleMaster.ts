import {
  compute6WLayoutFromDims,
  VEHICLE_CATEGORIES,
  type PalletSettings,
  type VehicleCategory,
  type VehicleProfile,
} from './milkrun';

export function readVehicleProfiles(input: unknown): VehicleProfile[] | undefined {
  if (!Array.isArray(input)) return;
  const ids = new Set<string>();
  const profiles = input.filter((profile): profile is VehicleProfile => {
    if (!profile || typeof profile !== 'object' || typeof profile.id !== 'string' ||
      !profile.id || ids.has(profile.id) || typeof profile.name !== 'string' || !profile.name.trim() ||
      !VEHICLE_CATEGORIES.includes(profile.category) ||
      (profile.loadingMode !== 'floor' && profile.loadingMode !== 'pallet') ||
      ![profile.width, profile.length, profile.height].every((value) => Number.isFinite(value) && value >= 0.5) ||
      ![profile.floorBays, profile.palletTiers].every((value) => value === undefined || (Number.isSafeInteger(value) && value > 0))) {
      return false;
    }
    ids.add(profile.id);
    return true;
  });
  return profiles.length ? profiles : undefined;
}

export function vehiclesForSettings(settings: PalletSettings): VehicleProfile[] {
  return settings.vehicleProfiles?.length ? settings.vehicleProfiles : [
    {
      id: 'default-6w', name: '6W', category: '6-wheel', loadingMode: 'pallet',
      ...settings.truck6W, floorBays: settings.floorBays, palletTiers: settings.palletTiers,
    },
    { id: 'default-4w', name: '4W', category: '4-wheel', loadingMode: 'floor', ...settings.truck4W },
  ];
}

export function selectedVehicleForSettings(settings: PalletSettings): VehicleProfile {
  const vehicles = vehiclesForSettings(settings);
  return vehicles.find((vehicle) => vehicle.id === settings.selectedVehicleId) ??
    vehicles.find((vehicle) => vehicle.id === 'default-' + settings.vehicleType) ??
    vehicles[0];
}

export function planningSettingsForVehicle(settings: PalletSettings): PalletSettings {
  const vehicle = selectedVehicleForSettings(settings);
  const { width, length, height } = vehicle;
  const dimensions = { width, length, height };
  const fields = { ...settings, selectedVehicleId: vehicle.id, vehicleName: vehicle.name };
  if (vehicle.loadingMode === 'floor') {
    return { ...fields, vehicleType: '4w', truck4W: dimensions, floorWheelArches: vehicle.category === '4-wheel' };
  }
  const automatic = compute6WLayoutFromDims(dimensions, settings.palletWidth, settings.palletLength, settings.palletMaxTotalHeight);
  return {
    ...fields,
    vehicleType: '6w',
    truck6W: dimensions,
    floorBays: vehicle.floorBays ?? automatic.floorBays,
    palletTiers: vehicle.palletTiers ?? automatic.palletTiers,
  };
}

const categories: Record<VehicleCategory, { th: string; en: string }> = {
  '4-wheel': { th: 'รถ 4 ล้อ', en: '4-wheel truck' },
  '6-wheel': { th: 'รถ 6 ล้อ', en: '6-wheel truck' },
  '10-wheel': { th: 'รถ 10 ล้อ', en: '10-wheel truck' },
  trailer: { th: 'รถพ่วง', en: 'Trailer' },
  other: { th: 'ประเภทอื่น', en: 'Other' },
};

export const vehicleCategoryLabel = (category: VehicleCategory, lang: 'th' | 'en') => categories[category][lang];
