import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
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
  onImportFg: (records: FgMasterRecord[], mode: 'replace' | 'append') => void;
  onResetFg: () => void;
}

interface FgFormState {
  id: string | null;
  fgCode: string;
  partName: string;
  boxNo: string;
}

export const FgMasterManager: React.FC<FgMasterManagerProps> = ({
  fgMasters,
  boxMasters,
  lang,
  onAddFg,
  onUpdateFg,
  onDeleteFg,
  onImportFg,
  onResetFg,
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return fgMasters;
    return fgMasters.filter((r) => {
      const box = boxByCode.get(r.boxNo.trim().toUpperCase());
      const hay = `${r.fgCode} ${r.partName} ${r.boxNo} ${box?.boxType ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [fgMasters, search, boxByCode]);

  const openAdd = () => {
    setForm({
      id: null,
      fgCode: '',
      partName: '',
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
      boxNo: rec.boxNo,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const fgCode = form.fgCode.trim();
    const partName = form.partName.trim();
    const boxNo = form.boxNo.trim();
    if (!fgCode) {
      setFormError('FG Code is required');
      return;
    }
    if (!boxNo) {
      setFormError('Box No. is required');
      return;
    }

    const payload = {
      fgCode,
      partName: partName || fgCode,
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
    setUploadErrors(res.errors);
    if (res.records.length > 0) {
      onImportFg(res.records, importMode);
    }
  };

  return (
    <section className="space-y-3">
      {/* Toolbar */}
      <div className="panel-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-bold text-slate-900">
              {t('fgMasterTitle')} ({fgMasters.length})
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
              onClick={downloadFgMasterExcelTemplate}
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
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              <span>{t('exportExcel')}</span>
            </button>

            <button type="button" onClick={onResetFg} className="btn-flat">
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

      {/* Dense FG Table */}
      <div className="panel-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="data-table min-w-[740px]">
            <thead>
              <tr>
                <th>{t('colFgCode')}</th>
                <th>{t('colPartName')}</th>
                <th>{t('colBoxNo')}</th>
                <th>{t('colBoxType')}</th>
                <th>{t('colSize')}</th>
                <th className="w-[64px] text-center">{t('colColor')}</th>
                <th className="no-print w-[120px] text-right">
                  {t('colAction')}
                </th>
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
                filtered.map((rec) => {
                  const box = boxByCode.get(rec.boxNo.trim().toUpperCase());
                  return (
                    <tr key={rec.id}>
                      <td className="font-mono font-bold text-slate-900">
                        {rec.fgCode}
                      </td>
                      <td className="text-slate-800">{rec.partName}</td>
                      <td className="font-mono font-semibold text-indigo-600">
                        {rec.boxNo}
                      </td>
                      <td>
                        {box ? (
                          <span className="rounded-[2px] border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-800">
                            {box.boxType}
                          </span>
                        ) : (
                          <span className="rounded-[2px] border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[11px] font-bold text-rose-700">
                            {t('statusMissingBox')}
                          </span>
                        )}
                      </td>
                      <td className="font-mono text-slate-700">
                        {box
                          ? `${box.width.toFixed(2)}×${box.length.toFixed(2)}×${box.height.toFixed(2)}`
                          : '—'}
                      </td>
                      <td className="text-center">
                        {box ? (
                          <span
                            className="inline-block h-4 w-6 rounded-[2px] border border-black/20"
                            style={{ backgroundColor: box.color }}
                            title={box.color}
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="no-print text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(rec)}
                            className="btn-flat px-1.5 py-0.5"
                            title={t('edit')}
                          >
                            <Pencil className="h-3 w-3 text-indigo-600" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteFg(rec.id)}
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

      {/* Add / Edit FG Modal */}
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
              <span>{form.id ? t('edit') : t('addRow')} — FG Master</span>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-slate-500 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 p-3.5 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">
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
                  className="input-compact w-full font-mono font-bold"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  {t('colPartName')}
                </label>
                <input
                  type="text"
                  value={form.partName}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, partName: e.target.value }))
                  }
                  placeholder="Part Name"
                  className="input-compact w-full"
                />
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  {t('colBoxNo')} *
                </label>
                <select
                  value={form.boxNo}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, boxNo: e.target.value }))
                  }
                  className="input-compact w-full"
                >
                  <option value="">-- Select Box No. --</option>
                  {boxMasters.map((b) => (
                    <option key={b.id} value={b.boxNo}>
                      {b.boxNo} — {b.boxType} ({b.width.toFixed(2)}×
                      {b.length.toFixed(2)}×{b.height.toFixed(2)}m)
                    </option>
                  ))}
                </select>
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
