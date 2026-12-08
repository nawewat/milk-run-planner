import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createT, type Lang } from '../../i18n/translations';
import type { BoxMasterRecord } from '../../types/boxMaster';
import {
  downloadBoxMasterExcelTemplate,
  exportBoxMastersToExcel,
  parseBoxMasterExcelOrCsv,
} from '../../utils/excelIO';
import { Box3DPreview } from '../visualizer';

export interface BoxMasterManagerProps {
  boxMasters: BoxMasterRecord[];
  lang: Lang;
  onAddBox: (record: Omit<BoxMasterRecord, 'id'>) => void;
  onUpdateBox: (record: BoxMasterRecord) => void;
  onDeleteBox: (id: string) => void;
  onImportBox: (records: BoxMasterRecord[], mode: 'replace' | 'append') => void;
  onResetBox: () => void;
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
  '#0891b2',
];

interface BoxFormState {
  id: string | null;
  boxNo: string;
  boxType: string;
  width: string;
  length: string;
  height: string;
  color: string;
  noPalletStack: boolean;
  boxStackable: boolean;
}

const DEFAULT_BOX_FORM: BoxFormState = {
  id: null,
  boxNo: '',
  boxType: 'TP-Box',
  width: '0.55',
  length: '0.40',
  height: '0.25',
  color: '#3f434a',
  noPalletStack: false,
  boxStackable: true,
};

export const BoxMasterManager: React.FC<BoxMasterManagerProps> = ({
  boxMasters,
  lang,
  onAddBox,
  onUpdateBox,
  onDeleteBox,
  onImportBox,
  onResetBox,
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
    const set = new Set<string>(['TP-Box', 'CB1', 'Color Box']);
    for (const b of boxMasters) {
      if (b.boxType.trim()) set.add(b.boxType.trim());
    }
    return Array.from(set);
  }, [boxMasters]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return boxMasters;
    return boxMasters.filter((b) =>
      `${b.boxNo} ${b.boxType}`.toLowerCase().includes(q)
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
      boxType: b.boxType,
      width: b.width.toFixed(2),
      length: b.length.toFixed(2),
      height: b.height.toFixed(2),
      color: b.color,
      noPalletStack: b.noPalletStack,
      boxStackable: b.boxStackable,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const boxNo = form.boxNo.trim();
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

    const payload: Omit<BoxMasterRecord, 'id'> = {
      boxNo,
      boxType,
      width: Math.round(width * 1000) / 1000,
      length: Math.round(length * 1000) / 1000,
      height: Math.round(height * 1000) / 1000,
      color: form.color || '#3f434a',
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
    setUploadErrors(res.errors);
    if (res.records.length > 0) {
      onImportBox(res.records, importMode);
    }
  };

  return (
    <section className="space-y-3">
      {/* Toolbar */}
      <div className="panel-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-bold text-slate-900">
              {t('boxMasterTitle')} ({boxMasters.length})
            </span>
            <div className="relative w-52">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('search')}
                className="input-compact pl-8"
              />
            </div>
          </div>

          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="w-32">
              <select
                value={importMode}
                onChange={(e) =>
                  setImportMode(e.target.value as 'replace' | 'append')
                }
                aria-label="Import Mode"
                className="input-compact"
              >
                <option value="replace">{t('replaceMode')}</option>
                <option value="append">{t('appendMode')}</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-flat"
            >
              <Upload className="h-3.5 w-3.5 text-indigo-600" />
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
              onClick={downloadBoxMasterExcelTemplate}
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
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              <span>{t('exportExcel')}</span>
            </button>

            <button type="button" onClick={onResetBox} className="btn-flat">
              <RotateCcw className="h-3.5 w-3.5 text-slate-500" />
              <span>{t('resetDefault')}</span>
            </button>

            <button type="button" onClick={openAdd} className="btn-primary">
              <Plus className="h-3.5 w-3.5" />
              <span>{t('addRow')}</span>
            </button>
          </div>
        </div>

        {uploadErrors.length > 0 && (
          <div className="mt-2 rounded-[3px] border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 font-bold">
                <AlertTriangle className="h-3.5 w-3.5" />
                {uploadErrors.length} error(s)
              </span>
              <button
                type="button"
                onClick={() => setUploadErrors([])}
                className="text-rose-600 hover:text-rose-900"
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
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-12">
        <div className="panel-card overflow-hidden xl:col-span-8">
          <div className="overflow-x-auto">
            <table className="data-table min-w-[680px]">
              <thead>
                <tr>
                  <th>{t('colBoxNo')}</th>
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
                      colSpan={7}
                      className="py-8 text-center text-xs text-slate-400"
                    >
                      —
                    </td>
                  </tr>
                ) : (
                  filtered.map((b) => {
                    const isSelected = selectedBox?.id === b.id;
                    return (
                      <tr
                        key={b.id}
                        onClick={() => setSelectedId(b.id)}
                        className={`cursor-pointer ${
                          isSelected ? 'bg-indigo-50/70 font-semibold' : ''
                        }`}
                      >
                        <td className="font-mono font-bold text-slate-900">
                          {b.boxNo}
                        </td>
                        <td>
                          <span className="rounded-[2px] border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                            {b.boxType}
                          </span>
                        </td>
                        <td className="font-mono text-slate-800">
                          {b.width.toFixed(2)}×{b.length.toFixed(2)}×
                          {b.height.toFixed(2)}
                        </td>
                        <td className="text-center">
                          <span
                            className="inline-block h-4 w-6 rounded-[2px] border border-black/20"
                            style={{ backgroundColor: b.color }}
                            title={b.color}
                          />
                        </td>
                        <td className="text-center">
                          {b.noPalletStack ? (
                            <span className="inline-flex items-center justify-center rounded-[2px] bg-amber-100 px-1.5 py-0.5 text-amber-800">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="text-center">
                          {b.boxStackable ? (
                            <span className="inline-flex items-center justify-center rounded-[2px] bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td
                          className="no-print text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(b)}
                              className="btn-flat px-1.5 py-0.5"
                              title={t('edit')}
                            >
                              <Pencil className="h-3 w-3 text-indigo-600" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteBox(b.id)}
                              className="btn-flat px-1.5 py-0.5 text-rose-600"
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
          </div>
        </div>

        {/* Live 3D Box Preview */}
        <div className="panel-card overflow-hidden xl:col-span-4">
          <div className="panel-header">
            <span>3D Preview</span>
            {selectedBox && (
              <span className="font-mono text-xs text-indigo-600">
                {selectedBox.boxNo} ({selectedBox.width.toFixed(2)}×
                {selectedBox.length.toFixed(2)}×{selectedBox.height.toFixed(2)}m)
              </span>
            )}
          </div>
          <div className="p-2.5">
            {selectedBox ? (
              <Box3DPreview
                color={selectedBox.color}
                boxNo={selectedBox.boxNo}
                boxType={selectedBox.boxType}
                width={selectedBox.width}
                length={selectedBox.length}
                height={selectedBox.height}
                noPalletStack={selectedBox.noPalletStack}
                heightClassName="h-[320px]"
              />
            ) : (
              <div className="py-16 text-center text-xs text-slate-400">—</div>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Box Modal */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="panel-card w-full max-w-md overflow-hidden shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panel-header">
              <span>{form.id ? t('edit') : t('addRow')} — Box Master</span>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 p-3.5 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    {t('colBoxNo')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.boxNo}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, boxNo: e.target.value }))
                    }
                    placeholder="TP-04 / CUSTOM-01"
                    className="input-compact w-full font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
                    {t('colBoxType')} *
                  </label>
                  <input
                    type="text"
                    list="box-type-suggestions"
                    required
                    value={form.boxType}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, boxType: e.target.value }))
                    }
                    placeholder="TP-Box / CB1 / Custom"
                    className="input-compact w-full"
                  />
                  <datalist id="box-type-suggestions">
                    {boxTypeSuggestions.map((bt) => (
                      <option key={bt} value={bt} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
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
                    className="input-compact w-full font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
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
                    className="input-compact w-full font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">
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
                    className="input-compact w-full font-mono font-bold"
                  />
                </div>
              </div>

              {/* Color Picker */}
              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  {t('colColor')}
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="color"
                    value={form.color}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, color: e.target.value }))
                    }
                    className="h-7 w-9 cursor-pointer rounded-[3px] border border-slate-300"
                  />
                  <span className="font-mono text-[11px] uppercase text-slate-600">
                    {form.color}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {COLOR_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({ ...prev, color: hex }))
                        }
                        className="h-5 w-5 rounded-[2px] border border-black/20"
                        style={{ backgroundColor: hex }}
                        aria-label={hex}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Stacking Rules Checkboxes */}
              <div className="space-y-1.5 rounded-[3px] border border-slate-200 bg-slate-50 p-2.5">
                <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.noPalletStack}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        noPalletStack: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded accent-indigo-600"
                  />
                  <span>{t('colNoPalletStack')} (No Pallet Stack)</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={form.boxStackable}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        boxStackable: e.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded accent-indigo-600"
                  />
                  <span>{t('colBoxStackable')} (Box Stackable)</span>
                </label>
              </div>

              {formError && (
                <div className="rounded-[3px] border border-rose-300 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-700">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-1.5 border-t border-slate-200 pt-2.5">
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
