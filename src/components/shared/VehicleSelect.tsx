import { ChoiceField } from './ChoiceField';
import { Truck } from 'lucide-react';
import type { Lang } from '../../i18n/translations';
import type { PalletSettings } from '../../types/milkrun';
import { selectedVehicleForSettings, vehicleCategoryLabel, vehiclesForSettings } from '../../types/vehicleMaster';

interface VehicleSelectProps {
  settings: PalletSettings;
  lang: Lang;
  onChange: (id: string) => void;
}

export function VehicleSelect({ settings, lang, onChange }: VehicleSelectProps) {
  const label = lang === 'th' ? 'รถที่ใช้วางแผน' : 'Planning vehicle';
  const selected = selectedVehicleForSettings(settings);
  return <label className="vehicle-choice inline-flex max-w-full min-w-0 flex-wrap items-center gap-2 text-xs font-semibold">
    <Truck className="h-4 w-4 text-teal-600 dark:text-teal-300" aria-hidden="true" />
    <span>{label}</span>
    <ChoiceField aria-label={label} className="input-compact w-auto max-w-52" value={selected.id}
      onValueChange={onChange}>
      {vehiclesForSettings(settings).map((vehicle) => (
        <option key={vehicle.id} value={vehicle.id}>{vehicle.name} · {vehicleCategoryLabel(vehicle.category, lang)}</option>
      ))}
    </ChoiceField>
  </label>;
}
