import { ChoiceField } from '../shared/ChoiceField';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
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
import type { FgMasterRecord } from '../../types/fgMaster';
import {
  downloadFgMasterExcelTemplate,
  exportFgMastersToExcel,
  parseFgMasterExcelOrCsv,
} from '../../utils/excelIO';

export interface FgMasterManagerProps {
  fgMasters: FgMasterRecord[];
  boxMasters: BoxMasterRecord[];
  lang: Lang;
  onAddFg: (record: Omit<FgMasterRecord, 'id'>) => void;
  onUpdateFg: (record: FgMasterRecord) => void;
  onDeleteFg: (id: string) => void;
  onDeleteAllFg: () => void;
  onImportFg: (records: FgMasterRecord[], mode: 'replace' | 'append') => void;
}

interface FgFormState {
  id: string | null;
  fgCode: string;
  partName: string;
  supplier: string;
  boxNo: string;
}

export const FgMasterManager: React.FC<FgMasterManagerProps> = ({
  fgMasters,
  boxMasters,
  lang,
  onAddFg,
  onUpdateFg,
  onDeleteFg,
  onDeleteAllFg,
  onImportFg,
}) => {
  const t = createT(lang);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FgFormState>({
    id: null,
    fgCode: '',
    partName: '',
    supplier: 'SUP-A',
    boxNo: boxMasters[0]?.boxNo ?? '',
  });
  const [formError, setFormError] = useState<string | null>(null);

  const boxByCode = useMemo(() => {
    const map = new Map<string, BoxMasterRecord>();
    for (const b of boxMasters) {
      map.set(b.boxNo.trim().toUpperCase(), b);
    }
    return map;
  }, [boxMasters]);

  const supplierSuggestions = useMemo(() => {
    const set = new Set<string>(['SUP-A', 'SUP-B', 'SUP-C']);
    for (const r of fgMasters) {
      if (r.supplier.trim()) set.add(r.supplier.trim());
    }
    return Array.from(set).sort();
  }, [fgMasters]);

  // Long lists (thousands of rows) are shown a page at a time so the screen stays quick.
  const PAGE_ROWS = 200;
  const [rowLimit, setRowLimit] = useState(PAGE_ROWS);
  useEffect(() => setRowLimit(PAGE_ROWS), [search]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return fgMasters;
    return fgMasters.filter((r) => {
      const box = boxByCode.get(r.boxNo.trim().toUpperCase());
      const hay =
        `${r.fgCode} ${r.partName} ${r.supplier} ${r.boxNo} ${box?.boxType ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [fgMasters, search, boxByCode]);

  const openAdd = () => {
    setForm({
      id: null,
      fgCode: '',
      partName: '',
      supplier: 'SUP-A',
      boxNo: boxMasters[0]?.boxNo ?? '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (rec: FgMasterRecord) => {
    setForm({
      id: rec.id,
      fgCode: rec.fgCode,
      partName: rec.partName,
      supplier: rec.supplier,
      boxNo: rec.boxNo,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fgCode = form.fgCode.trim();
    const partName = form.partName.trim();
    const supplier = form.supplier.trim() || 'General';
    const boxNo = form.boxNo.trim();
    if (!fgCode) {
      setFormError('FG Code is required');
      return;
    }
    if (!boxNo) {
      setFormError('Box No. is required');
      return;
    }

    if (fgMasters.some((record) =>
      record.id !== form.id && record.fgCode.trim().toUpperCase() === fgCode.toUpperCase()
    )) {
      setFormError(`FG Code: "${fgCode}" already exists. Enter a unique code.`);
      return;
    }

    if (!boxMasters.some((box) => box.boxNo.trim().toUpperCase() === boxNo.toUpperCase())) {
      setFormError(`Box No.: "${boxNo}" is missing from Box Master. Select an existing box.`);
      return;
    }

    const payload = {
      fgCode,
      partName: partName || fgCode,
      supplier,
      boxNo,
    };

    if (form.id) {
      onUpdateFg({ id: form.id, ...payload });
    } else {
      onAddFg(payload);
    }
    setModalOpen(false);
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    const res = await parseFgMasterExcelOrCsv(file);
    const seen = new Set(importMode === 'append'
      ? fgMasters.map((record) => record.fgCode.trim().toUpperCase()) : []);
    const errors = [...res.errors];
    res.records.forEach((record, index) => {
      const key = record.fgCode.trim().toUpperCase();
      if (seen.has(key)) errors.push(`Row ${index + 2}: FG Code "${record.fgCode}" is duplicated. Enter a unique code.`);
      seen.add(key);
    });
    setUploadErrors(errors);
    if (res.records.length > 0 && errors.length === 0) {
      onImportFg(res.records, importMode);
    }
  };

  return (
    <section className="space-y-4">
      {/* Toolbar */}
      <div className="panel-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {t('fgMasterTitle')} ({fgMasters.length})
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
              onClick={() => downloadFgMasterExcelTemplate(fgMasters)}
              className="btn-flat"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              <span>{t('downloadTemplate')}</span>
            </button>

            <button
              type="button"
              onClick={() => exportFgMastersToExcel(fgMasters)}
              className="btn-flat"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t('exportExcel')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (fgMasters.length > 0 && window.confirm(t('confirmDeleteAll'))) {
                  onDeleteAllFg();
                }
              }}
              disabled={fgMasters.length === 0}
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

      {/* Dense FG Table */}
      <div className="panel-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table record-table min-w-[820px]">
            <thead>
              <tr>
                <th>{t('colFgCode')}</th>
                <th>{t('colPartName')}</th>
                <th>{t('supplier')}</th>
                <th>{t('colBoxNo')}</th>
                <th>{t('colBoxType')}</th>
                <th>{t('colSize')}</th>
                <th className="w-[64px] text-center">{t('colColor')}</th>
                <th className="no-print w-[100px] text-right">
                  {t('colAction')}
                </th>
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
                filtered.slice(0, rowLimit).map((rec) => {
                  const box = boxByCode.get(rec.boxNo.trim().toUpperCase());
                  return (
                    <tr key={rec.id}>
                      <td data-label={t('colFgCode')} className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {rec.fgCode}
                      </td>
                      <td data-label={t('colPartName')} className="text-slate-800 dark:text-slate-200">
                        {rec.partName}
                      </td>
                      <td data-label={t('supplier')}>
                        <input
                          type="text"
                          value={rec.supplier}
                          onChange={(e) =>
                            onUpdateFg({ ...rec, supplier: e.target.value })
                          }
                          aria-label={t('supplier')} placeholder="Supplier..."
                          className="input-compact w-40 font-mono text-[11px]"
                        />
                        {rec.supplier.length > 12 && <div className="col-start-2 mt-1 max-w-48 wrap-anywhere">{rec.supplier}</div>}
                      </td>
                      <td data-label={t('colBoxNo')} className="font-mono font-semibold text-teal-600 dark:text-teal-400">
                        {rec.boxNo}
                      </td>
                      <td data-label={t('colBoxType')}>
                        {box ? (
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {box.boxType}
                          </span>
                        ) : (
                          <span className="rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800">
                            {t('statusMissingBox')}
                          </span>
                        )}
                      </td>
                      <td data-label={t('colSize')} className="font-mono text-slate-700 dark:text-slate-300">
                        {box
                          ? `${box.width.toFixed(2)}×${box.length.toFixed(2)}×${box.height.toFixed(2)}`
                          : '—'}
                      </td>
                      <td data-label={t('colColor')} className="text-center">
                        {box ? (
                          <span
                            className="inline-block h-4 w-6 rounded-xs border border-black/20"
                            style={{ backgroundColor: box.color }}
                            title={box.color}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td data-label={t('colAction')} className="no-print text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(rec)}
                            className="btn-flat px-2 py-1"
                            title={t('edit')}
                          >
                            <Pencil className="h-3 w-3 text-teal-600 dark:text-teal-400" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteFg(rec.id)}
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

      {/* Add / Edit FG Modal */}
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
                {form.id ? t('edit') : t('addRow')} — {t('fgMasterTitle')}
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
              <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('colFgCode')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.fgCode}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, fgCode: e.target.value }))
                    }
                    placeholder="FG-1015"
                    className="input-compact font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                    {t('supplier')}
                  </label>
                  <ChoiceField editable aria-label={t('supplier')}
                    value={form.supplier}
                    onValueChange={(nextValue) =>
                      setForm((prev) => ({ ...prev, supplier: nextValue }))
                    }
                    placeholder="SUP-A"
                    className="input-compact font-mono font-semibold">
                    {supplierSuggestions.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </ChoiceField>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                  {t('colPartName')}
                </label>
                <input
                  type="text"
                  value={form.partName}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, partName: e.target.value }))
                  }
                  placeholder="Part Name"
                  className="input-compact"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700 dark:text-slate-300">
                  {t('colBoxNo')} *
                </label>
                <ChoiceField
                  aria-label={t('colBoxNo')} value={form.boxNo}
                  onValueChange={(nextValue) =>
                    setForm((prev) => ({ ...prev, boxNo: nextValue }))
                  }
                  className="input-compact"
                >
                  <option value="">-- Select Box No. --</option>
                  {boxMasters.map((b) => (
                    <option key={b.id} value={b.boxNo}>
                      {b.boxNo} — {b.boxType} ({b.width.toFixed(2)}×
                      {b.length.toFixed(2)}×{b.height.toFixed(2)}m)
                    </option>
                  ))}
                </ChoiceField>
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
