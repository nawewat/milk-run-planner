import { ChoiceField } from '../shared/ChoiceField';
import { VehicleMasterSettings } from './VehicleMasterSettings';
import React, { useEffect, useRef, useState } from 'react';
import { Box, Check, Palette, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import {
  applyPalletPreset,
  DEFAULT_PALLET_PRESETS,
  getNetStackableHeight,
  type PalletPreset,
  type PalletScreenSides,
  type PalletSettings,
  type PalletStyle,
} from '../../types/milkrun';

interface DimensionFieldProps {
  label: string;
  lang: Lang;
  value: number;
  min: number;
  max: number;
  whole?: boolean;
  disabled?: boolean;
  onPreview: (value?: number) => void;
  onCommit: (value: number) => void;
}

function DimensionField({ label, lang, value, min, max, whole, disabled, onPreview, onCommit }: DimensionFieldProps) {
  const field = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  const parse = (raw: string) => {
    if (!(whole ? /^\d+$/ : /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/).test(raw.trim())) return undefined;
    const parsed = Number(raw.trim().replace(',', '.'));
    return parsed >= min && parsed <= max ? parsed : undefined;
  };
  useEffect(() => {
    const input = field.current;
    if (input && document.activeElement !== input) {
      input.value = String(value);
      setInvalid(false);
    }
  }, [value]);

  return (
    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
      {label}
      <input ref={field} type="text" inputMode={whole ? 'numeric' : 'decimal'}
        className="input-compact mt-1 font-mono font-bold"
        disabled={disabled} aria-invalid={invalid}
        defaultValue={String(value)}
        onChange={(event) => {
          const next = event.target.value;
          const parsed = parse(next);

          setInvalid(parsed === undefined);
          onPreview(parsed);
        }}
        onBlur={(event) => {
          const parsed = parse(event.currentTarget.value);
          setInvalid(parsed === undefined);
          if (parsed !== undefined) {
            if (parsed !== value) onCommit(parsed);
            event.currentTarget.value = String(parsed);
          }
          onPreview(undefined);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === 'Escape') {
            event.currentTarget.value = String(value);
            setInvalid(false);
            onPreview(undefined);
          }
        }}
      />
      {invalid && <span role="alert" className="mt-1 block text-rose-600 dark:text-rose-400">
        {lang === 'th' ? 'กรอกค่าในช่วง' : 'Enter a value from'} {min}–{max}
        {whole && (lang === 'th' ? ' เป็นจำนวนเต็ม' : ' as a whole number')}
      </span>}
    </label>
  );
}

export interface SettingsViewProps {
  settings: PalletSettings;
  lang: Lang;
  onUpdateSettings: (patch: Partial<PalletSettings>) => void;
  /** The user approval page; given only to administrators. */
  usersPage?: React.ReactNode;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  lang,
  onUpdateSettings,
  usersPage,
}) => {
  const t = createT(lang);
  const [dimensionPreview, setDimensionPreview] = useState<Partial<PalletSettings>>();
  const displaySettings = { ...settings, ...dimensionPreview };
  const [section, setSection] = useState<'vehicles' | 'pallets' | 'users'>('vehicles');
  const netHeight = getNetStackableHeight(displaySettings);

  const presets =
    settings.palletPresets && settings.palletPresets.length > 0
      ? settings.palletPresets
      : DEFAULT_PALLET_PRESETS;
  const activeStyle: PalletStyle = settings.palletStyle ?? 'wood';
  const activeBg = settings.palletColor ?? (activeStyle === 'plastic' ? '#1e293b' : '#c48f52');
  const activeTextColor = settings.palletScreenTextColor ?? '#ffffff';
  const activeScreenBg = settings.palletScreenBgColor ?? 'transparent';
  const activeScreen: PalletScreenSides = settings.palletScreen ?? {
    front: '',
    back: '',
    left: '',
    right: '',
  };

  // Separate Add New Pallet Type form state
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [addName, setAddName] = useState<string>('');
  const [addStyle, setAddStyle] = useState<PalletStyle>('plastic');
  const [addW, setAddW] = useState<string>('1.10');
  const [addL, setAddL] = useState<string>('1.20');
  const [addBaseH, setAddBaseH] = useState<string>('0.13');
  const [addMaxH, setAddMaxH] = useState<string>('1.23');
  const [addBgColor, setAddBgColor] = useState<string>('#1e293b');
  const [addTextColor, setAddTextColor] = useState<string>('#ffffff');
  const [addScreenBgColor, setAddScreenBgColor] = useState<string>('transparent');
  const [addScreenText, setAddScreenText] = useState<string>('TGT1-G');
  const [savedNotice, setSavedNotice] = useState<boolean>(false);

  const updateScreenSide = (side: keyof PalletScreenSides, val: string) => {
    onUpdateSettings({
      palletScreen: { ...activeScreen, [side]: val },
    });
  };

  const handleApplyAllSides = () => {
    const val =
      activeScreen.front ||
      activeScreen.back ||
      activeScreen.left ||
      activeScreen.right ||
      'TGT1-G';
    onUpdateSettings({
      palletScreen: { front: val, back: val, left: val, right: val },
    });
  };

  const handleUpdateSelectedPreset = () => {
    const selId = settings.selectedPalletPresetId ?? presets[0]?.id;
    if (!selId) return;
    const nextPresets = presets.map((p) =>
      p.id === selId
        ? {
            ...p,
            style: activeStyle,
            width: settings.palletWidth,
            length: settings.palletLength,
            baseHeight: settings.palletBaseHeight,
            maxTotalHeight: settings.palletMaxTotalHeight,
            bgColor: activeBg,
            textColor: activeTextColor,
            screenBgColor: activeScreenBg,
            screen: { ...activeScreen },
          }
        : p
    );
    onUpdateSettings({ palletPresets: nextPresets });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleCreateNewPreset = (e: React.FormEvent) => {
    e.preventDefault();
    const name = addName.trim();
    if (!name) return;
    const w = Math.max(0.4, Math.min(2.4, Number(addW) || 1.1));
    const l = Math.max(0.4, Math.min(2.4, Number(addL) || 1.2));
    const baseH = Math.max(0, Math.min(0.3, Number(addBaseH) || 0.13));
    const maxH = Math.max(0.5, Math.min(2.5, Number(addMaxH) || 1.23));
    const txt = addScreenText.trim();
    const newPreset: PalletPreset = {
      id: `preset-${Date.now()}`,
      name,
      style: addStyle,
      width: Math.round(w * 100) / 100,
      length: Math.round(l * 100) / 100,
      baseHeight: Math.round(baseH * 100) / 100,
      maxTotalHeight: Math.round(maxH * 100) / 100,
      bgColor: addBgColor,
      textColor: addTextColor,
      screenBgColor: addScreenBgColor,
      screen: { front: txt, back: txt, left: txt, right: txt },
    };
    const nextPresets = [...presets, newPreset];
    onUpdateSettings({
      palletPresets: nextPresets,
      ...applyPalletPreset(newPreset),
    });
    setAddName('');
    setShowAddForm(false);
  };

  const handleDeletePreset = (id: string) => {
    const nextPresets = presets.filter((p) => p.id !== id);
    if (nextPresets.length === 0) return;
    const nextSelected =
      settings.selectedPalletPresetId === id
        ? nextPresets[0].id
        : settings.selectedPalletPresetId;
    onUpdateSettings({
      palletPresets: nextPresets,
      selectedPalletPresetId: nextSelected,
    });
  };

  return (
    <div className="w-full space-y-4">
      <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
        role="group" aria-label={t('navSettings')}>
        <button type="button" aria-pressed={section === 'vehicles'} className={section === 'vehicles' ? 'btn-primary' : 'btn-flat'}
          onClick={() => setSection('vehicles')}>{lang === 'th' ? 'รถ Master' : 'Vehicle master'}</button>
        <button type="button" aria-pressed={section === 'pallets'} className={section === 'pallets' ? 'btn-primary' : 'btn-flat'}
          onClick={() => setSection('pallets')}>{lang === 'th' ? 'พาเลท' : 'Pallets'}</button>
        {usersPage && (
          <button type="button" aria-pressed={section === 'users'} className={section === 'users' ? 'btn-primary' : 'btn-flat'}
            onClick={() => setSection('users')}>{lang === 'th' ? 'ผู้ใช้งาน' : 'Users'}</button>
        )}
      </div>

      {section === 'users' && usersPage ? usersPage : section === 'vehicles' ? <VehicleMasterSettings settings={settings} lang={lang} onUpdateSettings={onUpdateSettings} /> :
      <section className="panel-card overflow-hidden">
        <div className="panel-header">
          <span>{lang === 'th' ? 'ตั้งค่าพาเลท' : 'Pallet settings'}</span>
          <button type="button" className="btn-flat" onClick={() => {
            const preset = DEFAULT_PALLET_PRESETS[1];
            const previous = presets.filter((entry) => entry.id !== preset.id);
            onUpdateSettings({ ...applyPalletPreset(preset), palletPresets: [preset, ...previous], usePalletBase: true });
          }}><RotateCcw className="h-3.5 w-3.5" />{t('resetDefaults')}</button>
        </div>
        <div className="grid grid-cols-1 divide-y divide-slate-100 dark:divide-slate-800 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] xl:divide-x xl:divide-y-0">
          <div className="space-y-3.5 p-5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
                <Box className="h-3.5 w-3.5" />
              </span>
              <span>{t('palletDimensions')}</span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
              <div>
                <DimensionField label={t('palletWidth')} lang={lang} value={settings.palletWidth}
                  min={0.4} max={2.4}
                  onPreview={(value) => setDimensionPreview(value === undefined ? undefined : { palletWidth: value })}
                  onCommit={(value) => onUpdateSettings({ palletWidth: value })}
                />
              </div>

              <div>
                <DimensionField label={t('palletLength')} lang={lang} value={settings.palletLength}
                  min={0.4} max={2.4}
                  onPreview={(value) => setDimensionPreview(value === undefined ? undefined : { palletLength: value })}
                  onCommit={(value) => onUpdateSettings({ palletLength: value })}
                />
              </div>

              <div>
                <DimensionField label={t('palletMaxHeight')} lang={lang} value={settings.palletMaxTotalHeight}
                  min={0.5} max={2.5}
                  onPreview={(value) => setDimensionPreview(value === undefined ? undefined : { palletMaxTotalHeight: value })}
                  onCommit={(value) => onUpdateSettings({ palletMaxTotalHeight: value })}
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="grid grid-cols-1 items-center gap-3.5 sm:grid-cols-3 xl:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 xl:col-span-2">
                  <input
                    type="checkbox"
                    checked={settings.usePalletBase}
                    onChange={(e) =>
                      onUpdateSettings({ usePalletBase: e.target.checked })
                    }
                    className="h-4 w-4 rounded accent-teal-600"
                  />
                  <span>
                    {settings.usePalletBase
                      ? t('usePalletBase')
                      : t('floorLoadMode')}
                  </span>
                </label>

                <div>
                  <DimensionField label={t('palletBaseHeight')} lang={lang} value={settings.palletBaseHeight}
                  min={0} max={Math.min(0.3, settings.palletMaxTotalHeight - 0.001)} disabled={!settings.usePalletBase}
                  onPreview={(value) => setDimensionPreview(value === undefined ? undefined : { palletBaseHeight: value })}
                  onCommit={(value) => onUpdateSettings({ palletBaseHeight: value })}
                />
                </div>

                <div>
                  <div className="mb-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {t('netStackHeight')}
                  </div>
                  <div className="flex h-[30px] items-center rounded-lg border border-emerald-200 bg-emerald-50 px-3 font-mono text-xs font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {netHeight.toFixed(2)} m
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Pallet Type, Color & Side Screen Config (Separated Edit vs Add) */}
          <div className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                <span className="flex h-6 w-6 items-center justify-center rounded-md bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-400">
                  <Palette className="h-3.5 w-3.5" />
                </span>
                <span>
                  {lang === 'th'
                    ? 'ประเภทพาเลท, สี และ Screen ด้านข้าง'
                    : 'Pallet Type, Colors & Side Screen'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {savedNotice && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <Check className="h-3 w-3" />
                    {lang === 'th' ? 'อัปเดตแล้ว' : 'Updated'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setShowAddForm((v) => !v)}
                  className="btn-flat py-1 text-xs font-semibold text-teal-600 dark:text-teal-400"
                >
                  {showAddForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                  <span>
                    {showAddForm
                      ? lang === 'th'
                        ? 'ปิดหน้าเพิ่มใหม่'
                        : 'Close Add Form'
                      : lang === 'th'
                        ? 'เพิ่มประเภทพาเลทใหม่'
                        : 'Add New Pallet Type'}
                  </span>
                </button>
              </div>
            </div>

            {/* Separate ADD NEW PALLET TYPE panel (with full dimensions, style, colors & screen) */}
            {showAddForm && (
              <form
                onSubmit={handleCreateNewPreset}
                className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/40 p-4 dark:border-teal-900 dark:bg-teal-950/20"
              >
                <div className="text-xs font-bold text-teal-700 dark:text-teal-300">
                  {lang === 'th'
                    ? '+ เพิ่มประเภทพาเลทใหม่ (กำหนดขนาด, สี และ Screen แยกต่างหาก)'
                    : '+ Add New Pallet Type (Custom Dimensions, Colors & Screen)'}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {lang === 'th' ? 'ชื่อประเภทพาเลท' : 'Pallet Type Name'}
                    </label>
                    <input
                      type="text"
                      required
                      value={addName}
                      onChange={(e) => setAddName(e.target.value)}
                      placeholder={lang === 'th' ? 'เช่น พาเลทพลาสติก TGT1-G' : 'e.g. Plastic TGT1-G'}
                      className="input-compact"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {lang === 'th' ? 'รูปแบบพาเลท' : 'Pallet Style'}
                    </label>
                    <ChoiceField
                      aria-label={lang === 'th' ? 'วัสดุพาเลต' : 'Pallet material'} value={addStyle}
                      onValueChange={(nextValue) => {
                        const st = nextValue as PalletStyle;
                        setAddStyle(st);
                        setAddBgColor(st === 'plastic' ? '#1e293b' : '#c48f52');
                      }}
                      className="input-compact"
                    >
                      <option value="wood">{lang === 'th' ? 'พาเลตไม้' : 'Wooden Pallet'}</option>
                      <option value="plastic">{lang === 'th' ? 'พาเลตพลาสติก' : 'Plastic Pallet'}</option>
                    </ChoiceField>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {t('palletWidth')}
                    </label>
                    <input
                      type="text" inputMode="decimal"
                      step="0.01"
                      min="0.40"
                      max="2.40"
                      value={addW}
                      onChange={(e) => setAddW(e.target.value)}
                      className="input-compact font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {t('palletLength')}
                    </label>
                    <input
                      type="text" inputMode="decimal"
                      step="0.01"
                      min="0.40"
                      max="2.40"
                      value={addL}
                      onChange={(e) => setAddL(e.target.value)}
                      className="input-compact font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {t('palletBaseHeight')}
                    </label>
                    <input
                      type="text" inputMode="decimal"
                      step="0.01"
                      min="0.00"
                      max="0.30"
                      value={addBaseH}
                      onChange={(e) => setAddBaseH(e.target.value)}
                      className="input-compact font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {t('palletMaxHeight')}
                    </label>
                    <input
                      type="text" inputMode="decimal"
                      step="0.01"
                      min="0.50"
                      max="2.50"
                      value={addMaxH}
                      onChange={(e) => setAddMaxH(e.target.value)}
                      className="input-compact font-mono font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {lang === 'th' ? 'ข้อความ Screen' : 'Screen Text'}
                    </label>
                    <input
                      type="text"
                      maxLength={14}
                      value={addScreenText}
                      onChange={(e) => setAddScreenText(e.target.value)}
                      placeholder="TGT1-G"
                      className="input-compact font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {lang === 'th' ? 'สีตัวพาเลท' : 'Pallet Color'}
                    </label>
                    <input
                      type="color"
                      value={addBgColor}
                      onChange={(e) => setAddBgColor(e.target.value)}
                      className="h-[30px] w-full cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {lang === 'th' ? 'สีตัวอักษร Screen' : 'Text Color'}
                    </label>
                    <input
                      type="color"
                      value={addTextColor}
                      onChange={(e) => setAddTextColor(e.target.value)}
                      className="h-[30px] w-full cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      {lang === 'th' ? 'สีพื้นหลัง Screen' : 'Screen Bg'}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setAddScreenBgColor('transparent')}
                        className={`rounded border px-2 py-1 text-[10.5px] font-semibold ${
                          addScreenBgColor === 'transparent'
                            ? 'border-teal-600 bg-teal-700 text-white'
                            : 'border-slate-300 bg-white text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {lang === 'th' ? 'ไม่มีพื้นหลัง' : 'None'}
                      </button>
                      <input
                        type="color"
                        value={addScreenBgColor === 'transparent' ? '#0f172a' : addScreenBgColor}
                        onChange={(e) => setAddScreenBgColor(e.target.value)}
                        className="h-[28px] w-8 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="btn-flat py-1 text-xs"
                  >
                    {t('cancel')}
                  </button>
                  <button type="submit" className="btn-primary py-1 text-xs">
                    <Plus className="h-3.5 w-3.5" />
                    <span>{lang === 'th' ? 'เพิ่มประเภทพาเลท' : 'Create Pallet Type'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* EDIT SELECTED PALLET TYPE */}
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 basis-56">
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                  {lang === 'th' ? 'เลือกแก้ไขประเภทพาเลท' : 'Select & Edit Pallet Type'}
                </label>
                <div className="flex gap-1.5">
                  <ChoiceField
                    aria-label={lang === 'th' ? 'ประเภทพาเลต' : 'Pallet type'} value={settings.selectedPalletPresetId ?? presets[0]?.id}
                    onValueChange={(nextValue) => {
                      const found = presets.find((p) => p.id === nextValue);
                      if (found) {
                        onUpdateSettings(applyPalletPreset(found));
                      }
                    }}
                    className="input-compact flex-1 font-medium"
                  >
                    {presets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.width.toFixed(2)}×{p.length.toFixed(2)}m)
                      </option>
                    ))}
                  </ChoiceField>
                  {presets.length > 1 && settings.selectedPalletPresetId && (
                    <button
                      type="button"
                      onClick={() => handleDeletePreset(settings.selectedPalletPresetId!)}
                      className="rounded-lg border border-slate-200 px-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:hover:bg-rose-950/40"
                      title={lang === 'th' ? 'ลบประเภทพาเลทนี้' : 'Delete Preset'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={handleUpdateSelectedPreset}
                className="btn-primary py-1.5 text-xs"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{lang === 'th' ? 'บันทึกการแก้ไขประเภทนี้' : 'Save Edits'}</span>
              </button>
            </div>

            {/* Style Toggle: Wood vs Plastic */}
            <div className="grid grid-cols-1 gap-2.5 min-[400px]:grid-cols-2">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    palletStyle: 'wood',
                  })
                }
                className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                  activeStyle === 'wood'
                    ? 'border-teal-600 bg-teal-50/70 text-teal-800 ring-1 ring-teal-600 dark:bg-teal-950/50 dark:text-teal-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                🪵 {lang === 'th' ? 'พาเลตไม้' : 'Wooden Pallet'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    palletStyle: 'plastic',
                  })
                }
                className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                  activeStyle === 'plastic'
                    ? 'border-teal-600 bg-teal-50/70 text-teal-800 ring-1 ring-teal-600 dark:bg-teal-950/50 dark:text-teal-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                🧱 {lang === 'th' ? 'พาเลตพลาสติก' : 'Plastic Pallet'}
              </button>
            </div>

            {/* Pallet Body Color, Screen Text Color, and Screen Background Color (or Transparent) */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'th' ? 'สีตัวพาเลท' : 'Pallet Body Color'}
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="สีตัวพาเลท / Pallet body"
                    value={activeBg}
                    onChange={(e) => onUpdateSettings({ palletColor: e.target.value })}
                    className="h-7 w-8 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
                  />
                  {['#1e293b', '#0f172a', '#c48f52', '#1d4ed8', '#15803d', '#b91c1c', '#ec4899'].map(
                    (c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdateSettings({ palletColor: c })}
                        className={`h-5 w-5 rounded border transition ${
                          activeBg.toLowerCase() === c
                            ? 'ring-2 ring-teal-500 ring-offset-1'
                            : 'border-slate-300'
                        }`}
                        aria-label={c}
                        style={{ backgroundColor: c }}
                      />
                    )
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'th' ? 'สีตัวอักษร Screen' : 'Screen Text Color'}
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="color"
                    aria-label="สีตัวอักษร / Screen text"
                    value={activeTextColor}
                    onChange={(e) =>
                      onUpdateSettings({ palletScreenTextColor: e.target.value })
                    }
                    className="h-7 w-8 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
                  />
                  {['#ffffff', '#facc15', '#38bdf8', '#4ade80', '#f87171', '#0f172a'].map(
                    (c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => onUpdateSettings({ palletScreenTextColor: c })}
                        className={`h-5 w-5 rounded border transition ${
                          activeTextColor.toLowerCase() === c
                            ? 'ring-2 ring-teal-500 ring-offset-1'
                            : 'border-slate-300'
                        }`}
                        aria-label={c}
                        style={{ backgroundColor: c }}
                      />
                    )
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'th' ? 'สีพื้นหลัง Screen' : 'Screen Background'}
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ palletScreenBgColor: 'transparent' })}
                    className={`rounded border px-2 py-1 text-[10.5px] font-semibold transition ${
                      activeScreenBg === 'transparent'
                        ? 'border-teal-600 bg-teal-700 text-white'
                        : 'border-slate-300 bg-white text-slate-600 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {lang === 'th' ? 'ไม่มีสีพื้นหลัง' : 'None'}
                  </button>
                  <input
                    type="color"
                    aria-label="สีพื้นหลัง / Screen background"
                    value={activeScreenBg === 'transparent' ? '#0f172a' : activeScreenBg}
                    onChange={(e) =>
                      onUpdateSettings({ palletScreenBgColor: e.target.value })
                    }
                    className="h-7 w-8 cursor-pointer rounded border border-slate-300 bg-transparent p-0.5"
                  />
                  {['#0f172a', '#1d4ed8', '#dc2626', '#ec4899', '#ffffff'].map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onUpdateSettings({ palletScreenBgColor: c })}
                      className={`h-5 w-5 rounded border transition ${
                        activeScreenBg.toLowerCase() === c
                          ? 'ring-2 ring-teal-500 ring-offset-1'
                          : 'border-slate-300'
                      }`}
                      aria-label={c}
                        style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <figure className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <figcaption className="mb-2 text-xs font-semibold">
                {lang === 'th' ? 'ตัวอย่างสีพาเลทและป้าย' : 'Pallet and label preview'}
              </figcaption>
              <div data-testid="pallet-color-preview" className="flex min-h-12 items-center justify-center rounded px-3 py-2"
                style={{ backgroundColor: activeBg }}>
                <span className="px-2 py-1 font-mono text-sm font-bold"
                  style={{ backgroundColor: activeScreenBg, color: activeTextColor }}>
                  {activeScreen.front || activeScreen.back || activeScreen.left || activeScreen.right || 'TGT1-G'}
                </span>
              </div>
            </figure>

            {/* Centered Side Screen Text Inputs */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {lang === 'th'
                    ? 'ข้อความ Screen ตรงกลางแต่ละด้าน (เช่น TGT1-G)'
                    : 'Centered Side Screen Text (e.g. TGT1-G)'}
                </span>
                <button
                  type="button"
                  onClick={handleApplyAllSides}
                  className="btn-flat py-0.5 text-[11px]"
                >
                  {lang === 'th' ? 'ใช้ข้อความนี้ทุกด้าน' : 'Apply to All Sides'}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(
                  [
                    ['front', 'Front'],
                    ['back', 'Back'],
                    ['left', 'Left'],
                    ['right', 'Right'],
                  ] as const
                ).map(([side, label]) => (
                  <div key={side}>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {label}
                    </label>
                    <input
                      type="text"
                      maxLength={14}
                      value={activeScreen[side]}
                      onChange={(e) => updateScreenSide(side, e.target.value)}
                      placeholder="TGT1-G"
                      className="input-compact font-mono font-bold"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>}
    </div>
  );
};
