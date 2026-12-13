import { ChoiceField } from '../shared/ChoiceField';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import type { BoxMasterRecord } from '../../types/boxMaster';
import type { LabelEdge } from '../../types/milkrun';
import {
  downloadBoxMasterExcelTemplate,
  exportBoxMastersToExcel,
  parseBoxMasterExcelOrCsv,
} from '../../utils/excelIO';
import { Box3DPreview } from '../visualizer';

export interface BoxMasterManagerProps {
  boxMasters: BoxMasterRecord[];
  lang: Lang;
  darkMode: boolean;
  onAddBox: (record: Omit<BoxMasterRecord, 'id'>) => void;
  onUpdateBox: (record: BoxMasterRecord) => void;
  onDeleteBox: (id: string) => void;
  onDeleteAllBoxes: () => void;
  onImportBox: (records: BoxMasterRecord[], mode: 'replace' | 'append') => void;
}

const COLOR_SWATCHES = [
  '#3f434a',
  '#2d3138',
  '#b98b4f',
  '#5b1a7a',
  '#c978cc',
  '#b842b4',
  '#e62e9c',
  '#eab308',
  '#2563eb',
  '#16a34a',
  '#dc2626',
  '#1a1b1f',
];

interface BoxFormState {
  id: string | null;
  boxNo: string;
  boxName: string;
  boxType: string;
  width: string;
  length: string;
  height: string;
  color: string;
  rimColor: string;
  baseColor: string;
  tagSide: LabelEdge;
  noPalletStack: boolean;
  boxStackable: boolean;
}

const DEFAULT_BOX_FORM: BoxFormState = {
  id: null,
  boxNo: '',
  boxName: '',
  boxType: 'TP-Box',
  width: '0.55',
  length: '0.40',
  height: '0.25',
  color: '#3f434a',
  rimColor: '#2b2e33',
  baseColor: '#1a1b1f',
  tagSide: 'front',
  noPalletStack: false,
  boxStackable: true,
};

export const BoxMasterManager: React.FC<BoxMasterManagerProps> = ({
  boxMasters,
  lang,
  darkMode,
  onAddBox,
  onUpdateBox,
  onDeleteBox,
  onDeleteAllBoxes,
  onImportBox,
}) => {
  const t = createT(lang);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    boxMasters[0]?.id ?? null
  );
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<BoxFormState>(DEFAULT_BOX_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [activeColorTarget, setActiveColorTarget] = useState<
    'color' | 'rimColor' | 'baseColor'
  >('color');

  useEffect(() => {
    if (boxMasters.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!boxMasters.some((b) => b.id === selectedId)) {
      setSelectedId(boxMasters[0].id);
    }
  }, [boxMasters, selectedId]);

  const boxTypeSuggestions = useMemo(() => {
    const set = new Set<string>(['TP-Box', 'CB1', 'Color Box', 'Rack']);
    for (const b of boxMasters) {
      if (b.boxType.trim()) set.add(b.boxType.trim());
    }
    return Array.from(set);
  }, [boxMasters]);

  // Long lists (thousands of rows) are shown a page at a time so the screen stays quick.
  const PAGE_ROWS = 200;
  const [rowLimit, setRowLimit] = useState(PAGE_ROWS);
  useEffect(() => setRowLimit(PAGE_ROWS), [search]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return boxMasters;
    return boxMasters.filter((b) =>
      `${b.boxNo} ${b.boxName ?? ''} ${b.boxType}`.toLowerCase().includes(q)
    );
  }, [boxMasters, search]);

  const selectedBox = useMemo(
    () =>
      boxMasters.find((b) => b.id === selectedId) ??
      filtered[0] ??
      boxMasters[0] ??
      null,
    [boxMasters, filtered, selectedId]
  );

  const openAdd = () => {
    setForm(DEFAULT_BOX_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (b: BoxMasterRecord) => {
    setForm({
      id: b.id,
      boxNo: b.boxNo,
      boxName: b.boxName ?? '',
      boxType: b.boxType,
      width: b.width.toFixed(2),
      length: b.length.toFixed(2),
      height: b.height.toFixed(2),
      color: b.color,
      rimColor: b.rimColor ?? '#f2d01e',
      baseColor: b.baseColor ?? '#1a1b1f',
      tagSide: b.tagSide ?? 'front',
      noPalletStack: b.noPalletStack,
      boxStackable: b.boxStackable,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const boxNo = form.boxNo.trim();
    const boxName = form.boxName.trim();
    const boxType = form.boxType.trim();
    const width = Number(form.width);
    const length = Number(form.length);
    const height = Number(form.height);

    if (!boxNo) {
      setFormError('Box No. is required');
      return;
    }
    if (!boxType) {
      setFormError('Box Type is required');
      return;
    }
    if (
      !Number.isFinite(width) ||
      width < 0.05 ||
      width > 2.5 ||
      !Number.isFinite(length) ||
      length < 0.05 ||
      length > 2.5 ||
      !Number.isFinite(height) ||
      height < 0.05 ||
      height > 2.5
    ) {
      setFormError('W, L, H must be 0.05 – 2.50 m');
      return;
    }

    if (boxMasters.some((record) =>
      record.id !== form.id && record.boxNo.trim().toUpperCase() === boxNo.toUpperCase()
    )) {
      setFormError(`Box No.: "${boxNo}" already exists. Enter a unique code.`);
      return;
    }

    const payload: Omit<BoxMasterRecord, 'id'> = {
      boxNo,
      ...(boxName ? { boxName } : {}),
      boxType,
      width: Math.round(width * 1000) / 1000,
      length: Math.round(length * 1000) / 1000,
      height: Math.round(height * 1000) / 1000,
      color: form.color || '#3f434a',
      rimColor: form.rimColor || undefined,
      baseColor: form.baseColor || undefined,
      tagSide: form.tagSide,
      noPalletStack: form.noPalletStack,
      boxStackable: form.boxStackable,
    };

    if (form.id) {
      onUpdateBox({ id: form.id, ...payload });
      setSelectedId(form.id);
    } else {
      onAddBox(payload);
    }
    setModalOpen(false);
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const res = await parseBoxMasterExcelOrCsv(file);
    const seen = new Set(importMode === 'append'
      ? boxMasters.map((record) => record.boxNo.trim().toUpperCase()) : []);
    const errors = [...res.errors];
    res.records.forEach((record, index) => {
      const key = record.boxNo.trim().toUpperCase();
      if (seen.has(key)) errors.push(`Row ${index + 2}: Box No. "${record.boxNo}" is duplicated. Enter a unique code.`);
      seen.add(key);
    });
    setUploadErrors(errors);
    if (res.records.length > 0 && errors.length === 0) {
      onImportBox(res.records, importMode);
    }
  };

  return (
    <section className="space-y-4">
      {/* Toolbar */}
      <div className="panel-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t('boxMasterTitle')} ({boxMasters.length})
            </span>
            <div className="relative w-52">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('search')}
                className="input-compact pl-9"
              />
            </div>
          </div>

          <div className="master-actions no-print flex flex-wrap items-center gap-2">
            <div className="w-32">
              <ChoiceField
                value={importMode}
                onValueChange={(nextValue) =>
                  setImportMode(nextValue as 'replace' | 'append')
                }
                aria-label="Import Mode"
                className="input-compact"
              >
                <option value="replace">{t('replaceMode')}</option>
                <option value="append">{t('appendMode')}</option>
              </ChoiceField>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-flat"
            >
              <Upload className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              <span>{t('uploadExcel')}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                void handleFileUpload(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => downloadBoxMasterExcelTemplate(boxMasters)}
              className="btn-flat"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>{t('downloadTemplate')}</span>
            </button>

            <button
              type="button"
              onClick={() => exportBoxMastersToExcel(boxMasters)}
              className="btn-flat"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t('exportExcel')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (boxMasters.length > 0 && window.confirm(t('confirmDeleteAll'))) {
                  onDeleteAllBoxes();
                }
              }}
              disabled={boxMasters.length === 0}
              className="btn-flat text-rose-600 hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>{t('deleteAll')}</span>
            </button>

            <button type="button" onClick={openAdd} className="btn-primary">
              <Plus className="h-3.5 w-3.5" />
              <span>{t('addRow')}</span>
            </button>
          </div>
        </div>

        {uploadErrors.length > 0 && (
          <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 font-bold">
                <AlertTriangle className="h-3.5 w-3.5" />
                {uploadErrors.length} error(s)
              </span>
              <button
                type="button"
                onClick={() => setUploadErrors([])}
                className="text-rose-600 hover:text-rose-900 dark:text-rose-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <ul className="mt-1 list-disc pl-4">
              {uploadErrors.slice(0, 6).map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 2-Column Layout: Table Left + Live 3D Box Preview Right */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="panel-card overflow-hidden xl:col-span-8">
          <div className="overflow-x-auto">
            <table className="data-table record-table min-w-[700px]">
              <thead>
                <tr>
                  <th>{t('colBoxNo')}</th>
                  <th>{t('colBoxName')}</th>
                  <th>{t('colBoxType')}</th>
                  <th>{t('colSize')}</th>
                  <th className="text-center">{t('colColor')}</th>
                  <th className="text-center">{t('colNoPalletStack')}</th>
                  <th className="text-center">{t('colBoxStackable')}</th>
                  <th className="no-print text-right">{t('colAction')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="py-10 text-center text-xs text-slate-400"
                    >
                      —
                    </td>
                  </tr>
                ) : (
                  filtered.slice(0, rowLimit).map((b) => {
                    const isSelected = selectedBox?.id === b.id;
                    return (
                      <tr
                        key={b.id}
                        onClick={() => setSelectedId(b.id)}
                        className={`cursor-pointer ${
                          isSelected
                            ? 'bg-teal-50/60 font-semibold dark:bg-teal-950/30'
                            : ''
                        }`}
                      >
                        <td data-label={t('colBoxNo')} className="font-mono font-bold text-slate-900 dark:text-slate-100">
                          {b.boxNo}
                        </td>
                        <td data-label={lang === 'th' ? 'ชื่อกล่อง' : 'Box name'} className="font-mono text-xs text-slate-700 dark:text-slate-300">
                          {b.boxName ? b.boxName : <span className="text-slate-400">—</span>}
                        </td>
                        <td data-label={t('colBoxType')}>
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {b.boxType}
                          </span>
                        </td>
                        <td data-label={t('colSize')} className="font-mono text-slate-800 dark:text-slate-300">
                          {b.width.toFixed(2)}×{b.length.toFixed(2)}×
                          {b.height.toFixed(2)}
                        </td>
                        <td data-label={t('colColor')} className="text-center">
                          <div className="inline-flex items-center gap-1">
                            <span
                              className="inline-block h-4 w-4 rounded-xs border border-black/20"
                              style={{ backgroundColor: b.color }}
                              title={`${t('bodyColor')}: ${b.color}`}
                            />
                            {b.rimColor && (
                              <span
                                className="inline-block h-4 w-2.5 rounded-xs border border-black/20"
                                style={{ backgroundColor: b.rimColor }}
                                title={`${t('rimColor')}: ${b.rimColor}`}
                              />
                            )}
                            {b.baseColor && (
                              <span
                                className="inline-block h-4 w-2.5 rounded-xs border border-black/20"
                                style={{ backgroundColor: b.baseColor }}
                                title={`${t('baseColor')}: ${b.baseColor}`}
                              />
                            )}
                          </div>
                        </td>
                        <td data-label={t('colNoPalletStack')} className="text-center">
                          {b.noPalletStack ? (
                            <span className="inline-flex items-center justify-center rounded-md bg-amber-100 px-1.5 py-0.5 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td data-label={t('colBoxStackable')} className="text-center">
                          {b.boxStackable ? (
                            <span className="inline-flex items-center justify-center rounded-md bg-emerald-100 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td data-label={t('colAction')}
                          className="no-print text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(b)}
                              className="btn-flat px-2 py-1"
                              title={t('edit')}
                            >
                              <Pencil className="h-3 w-3 text-teal-600 dark:text-teal-400" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteBox(b.id)}
                              className="btn-flat px-2 py-1 text-rose-600 dark:text-rose-400"
                              title={t('delete')}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            {filtered.length > rowLimit && (
              <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-100 p-3 text-xs text-slate-500 dark:border-slate-800">
                <span>{lang === 'th' ? `แสดง ${rowLimit.toLocaleString()} จาก ${filtered.length.toLocaleString()} รายการ` : `Showing ${rowLimit.toLocaleString()} of ${filtered.length.toLocaleString()}`}</span>
                <button type="button" className="btn-flat" onClick={() => setRowLimit((n) => n + PAGE_ROWS * 5)}>{lang === 'th' ? 'แสดงเพิ่ม' : 'Show more'}</button>
                <button type="button" className="btn-flat" onClick={() => setRowLimit(filtered.length)}>{lang === 'th' ? 'แสดงทั้งหมด' : 'Show all'}</button>
              </div>
            )}
          </div>
        </div>

        {/* Live 3D Box Preview */}
        <div className="panel-card overflow-hidden xl:col-span-4">
          <div className="panel-header">
            <span>3D Preview</span>
            {selectedBox && (
              <span className="font-mono text-xs text-teal-600 dark:text-teal-400">
                {selectedBox.boxNo} ({selectedBox.width.toFixed(2)}×
                {selectedBox.length.toFixed(2)}×{selectedBox.height.toFixed(2)}m)
              </span>
            )}
          </div>
          <div className="p-3">
            {selectedBox ? (
              <Box3DPreview
                color={selectedBox.color}
                rimColor={selectedBox.rimColor}
                baseColor={selectedBox.baseColor}
                tagSide={selectedBox.tagSide}
                boxNo={selectedBox.boxNo}
                boxType={selectedBox.boxType}
                width={selectedBox.width}
                length={selectedBox.length}
                height={selectedBox.height}
                noPalletStack={selectedBox.noPalletStack}
                darkMode={darkMode}
                heightClassName="h-[320px]"
              />
            ) : (
              <div className="py-16 text-center text-xs text-slate-400">—</div>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Box Modal with 3-Color Pickers */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="panel-card w-full max-w-md overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <span>
                {form.id ? t('edit') : t('addRow')} — {t('boxMasterTitle')}
              </span>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 p-4 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colBoxNo')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.boxNo}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, boxNo: e.target.value }))
                    }
                    placeholder="T-516"
                    className="input-compact font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colBoxName')}
                  </label>
                  <input
                    type="text"
                    value={form.boxName}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, boxName: e.target.value }))
                    }
                    placeholder="TP-464 / Paper Box"
                    className="input-compact font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colBoxType')} *
                  </label>
                  <ChoiceField editable aria-label={t('colBoxType')}
                    required
                    value={form.boxType}
                    onValueChange={(nextValue) =>
                      setForm((prev) => ({ ...prev, boxType: nextValue }))
                    }
                    placeholder="TP-Box / CB1 / Rack"
                    className="input-compact">
                    {boxTypeSuggestions.map((bt) => (
                      <option key={bt} value={bt} />
                    ))}
                  </ChoiceField>
                  <button type="button" className="btn-flat mt-1.5" onClick={() =>
                    setForm(previous => ({
                      ...previous, boxType: 'Rack',
                      ...(!previous.id && previous.boxType !== 'Rack' ? { width: '', length: '', height: '' } : {}),
                      rimColor: '#ad9462', baseColor: '#82714f',
                      noPalletStack: true, boxStackable: false,
                    }))
                  }>{lang === 'th' ? 'ใช้โมเดล Rack' : 'Use Rack model'}</button>

                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colWidth')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    max="2.50"
                    required
                    value={form.width}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, width: e.target.value }))
                    }
                    className="input-compact font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colLength')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    max="2.50"
                    required
                    value={form.length}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, length: e.target.value }))
                    }
                    className="input-compact font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colHeight')}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.05"
                    max="2.50"
                    required
                    value={form.height}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, height: e.target.value }))
                    }
                    className="input-compact font-mono font-bold"
                  />
                </div>
              </div>

              {/* Tag Side Selector */}
              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                  {t('tagSide')}
                </label>
                <div className="grid grid-cols-2 gap-1.5 min-[420px]:grid-cols-4">
                  {(
                    [
                      ['front', 'tagFront'],
                      ['back', 'tagBack'],
                      ['left', 'tagLeft'],
                      ['right', 'tagRight'],
                    ] as const
                  ).map(([side, labelKey]) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, tagSide: side }))
                      }
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        form.tagSide === side
                          ? 'border-teal-600 bg-teal-700 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {t(labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3-Color Customization: Body, Rim, Base (click any target + swatch!) */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                <div className="grid grid-cols-1 gap-2 min-[450px]:grid-cols-3">
                  {(
                    [
                      ['color', 'bodyColor'],
                      ['rimColor', 'rimColor'],
                      ['baseColor', 'baseColor'],
                    ] as const
                  ).map(([field, labelKey]) => {
                    const isActive = activeColorTarget === field;
                    return (
                      <div
                        key={field}
                        onClick={() => setActiveColorTarget(field)}
                        className={`cursor-pointer rounded-lg border p-2 transition-colors ${
                          isActive
                            ? 'border-teal-500 bg-teal-50/60 dark:border-teal-400 dark:bg-teal-950/40'
                            : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                        }`}
                      >
                        <label className="mb-1 block cursor-pointer text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          {t(labelKey)}
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <input
                            type="color"
                            value={form[field]}
                            onFocus={() => setActiveColorTarget(field)}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                [field]: e.target.value,
                              }))
                            }
                            className="h-7 w-8 cursor-pointer rounded border border-slate-300 dark:border-slate-600"
                          />
                          <span className="font-mono text-[10px] uppercase text-slate-500 dark:text-slate-400">
                            {form[field]}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Clickable Swatches applied to whichever color target is selected */}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          [activeColorTarget]: hex,
                        }))
                      }
                      className={`h-6 w-6 rounded-md border transition-transform hover:scale-110 ${
                        form[activeColorTarget].toLowerCase() === hex.toLowerCase()
                          ? 'border-teal-500 ring-2 ring-teal-500/40'
                          : 'border-black/20'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={hex}
                    />
                  ))}
                </div>
              </div>

              {/* Stacking Rules Checkboxes */}
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
                <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={form.noPalletStack}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        noPalletStack: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded accent-teal-600"
                  />
                  <span>{t('colNoPalletStack')}</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={form.boxStackable}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        boxStackable: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded accent-teal-600"
                  />
                  <span>{t('colBoxStackable')}</span>
                </label>
              </div>

              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                  {formError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="btn-flat"
                >
                  {t('cancel')}
                </button>
                <button type="submit" className="btn-primary">
                  {t('save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
