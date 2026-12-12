import { ChoiceField } from '../shared/ChoiceField';
import { useState, type FormEvent } from 'react';
import { Pencil, Plus, Search, Trash2, Truck, X } from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import {
  compute6WDeckGrid,
  compute6WLayoutFromDims,
  VEHICLE_CATEGORIES,
  type PalletSettings,
  type VehicleProfile,
} from '../../types/milkrun';
import { selectedVehicleForSettings, vehicleCategoryLabel, vehiclesForSettings } from '../../types/vehicleMaster';

interface VehicleMasterSettingsProps {
  settings: PalletSettings;
  lang: Lang;
  onUpdateSettings: (patch: Partial<PalletSettings>) => void;
}

type VehicleForm = Omit<VehicleProfile, 'width' | 'length' | 'height' | 'floorBays' | 'palletTiers'> &
  Record<'width' | 'length' | 'height' | 'floorBays' | 'palletTiers', string>;

const newVehicle: VehicleForm = {
  id: '', name: '', category: '6-wheel', loadingMode: 'pallet',
  width: '', length: '', height: '', floorBays: '', palletTiers: '',
};

export function VehicleMasterSettings({ settings, lang, onUpdateSettings }: VehicleMasterSettingsProps) {
  const t = createT(lang);
  const text = (th: string, en: string) => lang === 'th' ? th : en;
  const loadingLabel = (mode: VehicleProfile['loadingMode']) =>
    mode === 'pallet' ? text('วางพาเลท', 'Pallet load') : text('วางพื้น', 'Floor load');
  const records = vehiclesForSettings(settings);
  const active = selectedVehicleForSettings(settings);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<VehicleForm>();
  const [error, setError] = useState('');
  const visible = records.filter((record) =>
    `${record.name} ${vehicleCategoryLabel(record.category, lang)}`.toLowerCase().includes(search.toLowerCase().trim()));
  const updateForm = (patch: Partial<VehicleForm>) => {
    setForm((previous) => previous ? { ...previous, ...patch } : previous);
    setError('');
  };

  const openEditor = (record?: VehicleProfile) => {
    setError('');
    setForm(record ? {
      ...record,
      width: String(record.width), length: String(record.length), height: String(record.height),
      floorBays: record.floorBays?.toString() ?? '', palletTiers: record.palletTiers?.toString() ?? '',
    } : { ...newVehicle });
  };

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    const name = form.name.trim();
    if (!name || records.some((record) => record.id !== form.id && record.name.toLowerCase() === name.toLowerCase())) {
      setError(text('กรอกชื่อรถที่ยังไม่ซ้ำใน Master', 'Enter a unique vehicle name.'));
      return;
    }
    const dimension = (value: string, max: number) => {
      const n = Number(value.trim().replace(',', '.'));
      return Number.isFinite(n) && n >= 0.5 && n <= max ? n : undefined;
    };
    const width = dimension(form.width, 5);
    const length = dimension(form.length, 30);
    const height = dimension(form.height, 6);
    if (width === undefined || length === undefined || height === undefined) {
      setError(text('กรอกขนาดภายในเป็นเมตร กว้าง 0.5–5 ยาว 0.5–30 สูง 0.5–6',
        'Enter internal dimensions in meters. Width 0.5–5, length 0.5–30, height 0.5–6.'));
      return;
    }
    const floorBays = form.loadingMode === 'pallet' && form.floorBays.trim() ? Number(form.floorBays) : undefined;
    const palletTiers = form.loadingMode === 'pallet' && form.palletTiers.trim() ? Number(form.palletTiers) : undefined;
    const validCount = (value: number | undefined, max: number) =>
      value === undefined || (Number.isInteger(value) && value >= 1 && value <= max);
    if (!validCount(floorBays, 120) || !validCount(palletTiers, 8)) {
      setError(text('Bay ต้องเป็นจำนวนเต็ม 1–120 และ Tier เป็นจำนวนเต็ม 1–8 หรือเว้นให้คำนวณอัตโนมัติ',
        'Enter whole numbers. Bays 1–120 and tiers 1–8, or leave blank for automatic sizing.'));
      return;
    }
    const record: VehicleProfile = {
      id: form.id || crypto.randomUUID(), name, category: form.category, loadingMode: form.loadingMode,
      width, length, height, floorBays, palletTiers,
    };
    onUpdateSettings({ vehicleProfiles: form.id
      ? records.map((entry) => entry.id === form.id ? record : entry)
      : [...records, record],
      selectedVehicleId: active.id,
    });
    setForm(undefined);
  };

  const remove = (record: VehicleProfile) => {
    if (records.length <= 1 || !window.confirm(text(`ลบรถ “${record.name}” จาก Master หรือไม่`,
      `Remove “${record.name}” from the vehicle master?`))) return;
    const next = records.filter((entry) => entry.id !== record.id);
    onUpdateSettings({ vehicleProfiles: next, selectedVehicleId: active.id === record.id ? next[0].id : active.id });
    if (form?.id === record.id) setForm(undefined);
  };

  return <div className={`grid gap-4 ${form ? 'xl:grid-cols-[minmax(0,1.5fr)_minmax(20rem,1fr)]' : ''}`}>
    <section className="panel-card min-w-0 overflow-hidden">
      <div className="panel-header">
        <span className="flex items-center gap-2"><Truck className="h-4 w-4 text-teal-600 dark:text-teal-400" />{text('รถ Master', 'Vehicle master')}</span>
        <button type="button" className="btn-primary" onClick={() => openEditor()}>
          <Plus className="h-4 w-4" />{text('เพิ่มรถ', 'Add vehicle')}
        </button>
      </div>
      <div className="border-b border-slate-100 p-3 dark:border-slate-800">
        <label className="relative block max-w-sm">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-slate-400" aria-hidden="true" />
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
            aria-label={text('ค้นหารถ', 'Search vehicles')} placeholder={text('ค้นหารถ', 'Search vehicles')}
            className="input-compact pl-8" />
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="data-table record-table min-w-[670px]">
          <thead><tr>
            <th>{text('ชื่อรถ', 'Vehicle name')}</th>
            <th>{t('vehicleType')}</th>
            <th>{text('วิธีบรรทุก', 'Loading mode')}</th>
            <th>{text('กว้าง × ยาว × สูง (ม.)', 'W × L × H (m)')}</th>
            <th>Bay × Tier</th>
            <th>{t('colAction')}</th>
          </tr></thead>
          <tbody>
            {visible.length === 0 && <tr><td colSpan={6} className="text-center text-slate-500">{text('ไม่พบรถ', 'No vehicles found')}</td></tr>}
            {visible.map((record) => {
              const isActive = record.id === active.id;
              const automatic = compute6WLayoutFromDims(record, settings.palletWidth, settings.palletLength, settings.palletMaxTotalHeight);
              const grid = compute6WDeckGrid(record, settings.palletWidth, settings.palletLength);
              const bays = Math.min(grid.rows * grid.columns, record.floorBays ?? automatic.floorBays);
              return <tr key={record.id}>
                <td data-label={text('ชื่อรถ', 'Vehicle name')} className="font-semibold">{record.name}</td>
                <td data-label={t('vehicleType')}>{vehicleCategoryLabel(record.category, lang)}</td>
                <td data-label={text('วิธีบรรทุก', 'Loading mode')}>{loadingLabel(record.loadingMode)}</td>
                <td data-label={text('กว้าง × ยาว × สูง (ม.)', 'W × L × H (m)')} className="whitespace-nowrap font-mono">{record.width} × {record.length} × {record.height}</td>
                <td data-label="Bay × Tier" className="whitespace-nowrap font-mono">{record.loadingMode === 'pallet' ? `${bays} × ${record.palletTiers ?? automatic.palletTiers}` : '—'}</td>
                <td data-label={t('colAction')}><div className="flex flex-wrap items-center gap-1 whitespace-nowrap">
                  <button type="button" className={isActive ? 'btn-primary' : 'btn-flat'} aria-pressed={isActive}
                    onClick={() => onUpdateSettings({ vehicleProfiles: records, selectedVehicleId: record.id })}>
                    {isActive ? text('ใช้อยู่', 'In use') : text('ใช้วางแผน', 'Use for planning')}
                  </button>
                  <button type="button" className="btn-flat p-1.5" aria-label={`${t('edit')} ${record.name}`}
                    onClick={() => openEditor(record)}><Pencil className="h-3.5 w-3.5" /></button>
                  <button type="button" className="btn-flat p-1.5 text-rose-600 disabled:opacity-40"
                    aria-label={`${t('delete')} ${record.name}`} disabled={records.length <= 1}
                    onClick={() => remove(record)}><Trash2 className="h-3.5 w-3.5" /></button>
                </div></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
    </section>

    {form && <form className="panel-card min-w-0 self-start" onSubmit={save}>
      <div className="panel-header">
        <span>{form.id ? text('แก้ไขรถ', 'Edit vehicle') : text('เพิ่มรถ', 'Add vehicle')}</span>
        <button type="button" className="btn-flat p-1.5" aria-label={t('cancel')} onClick={() => setForm(undefined)}><X className="h-4 w-4" /></button>
      </div>
      <div className="space-y-3 p-4 text-xs">
        <label className="block font-semibold">{text('ชื่อรถ', 'Vehicle name')}
          <input required value={form.name} maxLength={80} onChange={(event) => updateForm({ name: event.target.value })} className="input-compact mt-1" />
        </label>
        <div className="grid grid-cols-1 gap-2 min-[440px]:grid-cols-2">
          <label className="font-semibold">{t('vehicleType')}
            <ChoiceField value={form.category} className="input-compact mt-1"
              onValueChange={(nextValue) => updateForm({ category: nextValue as VehicleProfile['category'] })}>
              {VEHICLE_CATEGORIES.map((category) => <option key={category} value={category}>{vehicleCategoryLabel(category, lang)}</option>)}
            </ChoiceField>
          </label>
          <label className="font-semibold">{text('วิธีบรรทุก', 'Loading mode')}
            <ChoiceField value={form.loadingMode} className="input-compact mt-1"
              onValueChange={(nextValue) => updateForm({ loadingMode: nextValue as VehicleProfile['loadingMode'] })}>
              <option value="pallet">{loadingLabel('pallet')}</option>
              <option value="floor">{loadingLabel('floor')}</option>
            </ChoiceField>
          </label>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {([['width', t('colWidth')], ['length', t('colLength')], ['height', t('colHeight')]] as const)
            .map(([key, label]) => <label key={key} className="font-semibold">{label}
              <input required type="text" inputMode="decimal" value={form[key]} className="input-compact mt-1"
                onChange={(event) => updateForm({ [key]: event.target.value })} />
            </label>)}
        </div>
        {form.loadingMode === 'pallet' && <div className="grid grid-cols-1 gap-2 min-[440px]:grid-cols-2">
          {([['floorBays', t('floorBays')], ['palletTiers', t('palletTiers')]] as const)
            .map(([key, label]) => <label key={key} className="font-semibold">{label}
              <input type="text" inputMode="numeric" value={form[key]} className="input-compact mt-1"
                placeholder={text('อัตโนมัติ', 'Automatic')} onChange={(event) => updateForm({ [key]: event.target.value })} />
            </label>)}
        </div>}
        {error && <p role="alert" className="text-rose-600 dark:text-rose-400">{error}</p>}
        <button type="submit" className="btn-primary">{text('บันทึกรถ', 'Save vehicle')}</button>
      </div>
    </form>}
  </div>;
}
