import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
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
import {
  DEFAULT_CATEGORY_APPEARANCES,
  type BoxAppearanceConfig,
  type BoxVisualModel,
} from '../../types/appearance';
import type { BoxMasterRecord } from '../../types/boxMaster';
import {
  BOX_CATEGORIES,
  BOX_CATEGORY_META,
  PALLET_LENGTH,
  PALLET_NET_HEIGHT,
  PALLET_WIDTH,
  isStackableBase,
  type BoxCategory,
} from '../../types/milkrun';
import {
  downloadBoxMasterCsvTemplate,
  downloadBoxMasterExcelTemplate,
  exportBoxMastersToCsv,
  exportBoxMastersToExcel,
  parseBoxMasterExcelOrCsv,
  type BoxMasterParseResult,
} from '../../utils/excelIO';
import { Box3DPreview } from '../visualizer';

export interface BoxMasterManagerProps {
  boxMasters: BoxMasterRecord[];
  onAddMaster: (record: Omit<BoxMasterRecord, 'id'>) => void;
  onUpdateMaster: (record: BoxMasterRecord) => void;
  onDeleteMaster: (id: string) => void;
  onImportMasters: (records: BoxMasterRecord[], mode: 'replace' | 'append') => void;
  onResetMasters: () => void;
}

const VISUAL_MODEL_OPTIONS: readonly { value: BoxVisualModel; label: string }[] = [
  { value: 'tp-box', label: 'TP-Box (Ribbed Returnable)' },
  { value: 'cb1-carton', label: 'CB1 (Corrugated Carton)' },
  { value: 'folding-crate', label: 'Folding Crate (FB1/FC1/FV1/FZ1)' },
  { value: 'sn1-tray', label: 'SN1 (Two-Tone Tray)' },
];

interface MasterFormState {
  id: string | null;
  code: string;
  name: string;
  category: BoxCategory;
  width: string;
  length: string;
  height: string;
  visualModel: BoxVisualModel;
  primaryColor: string;
  rimColor: string;
  sideRimColor: string;
  baseColor: string;
  secondaryColor: string;
  note: string;
}

function buildDefaultForm(cat: BoxCategory = 'BLACK'): MasterFormState {
  const def = DEFAULT_CATEGORY_APPEARANCES[cat];
  return {
    id: null,
    code: '',
    name: '',
    category: cat,
    width: '0.55',
    length: '0.40',
    height: '0.25',
    visualModel: def.visualModel ?? 'tp-box',
    primaryColor: def.primaryColor,
    rimColor: def.rimColor ?? '',
    sideRimColor: def.sideRimColor ?? '',
    baseColor: def.baseColor ?? '',
    secondaryColor: def.secondaryColor ?? '',
    note: '',
  };
}

function masterToAppearance(master: BoxMasterRecord): BoxAppearanceConfig {
  const base = DEFAULT_CATEGORY_APPEARANCES[master.category];
  return {
    ...base,
    visualModel: master.visualModel,
    primaryColor: master.primaryColor,
    accentColor: master.rimColor ?? base.accentColor,
    rimColor: master.rimColor ?? base.rimColor,
    sideRimColor: master.sideRimColor ?? base.sideRimColor,
    baseColor: master.baseColor ?? base.baseColor,
    secondaryColor: master.secondaryColor ?? base.secondaryColor,
  };
}

export const BoxMasterManager: React.FC<BoxMasterManagerProps> = ({
  boxMasters,
  onAddMaster,
  onUpdateMaster,
  onDeleteMaster,
  onImportMasters,
  onResetMasters,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | BoxCategory>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    boxMasters[0]?.id ?? null
  );
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [parseResult, setParseResult] = useState<BoxMasterParseResult | null>(
    null
  );
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<MasterFormState>(() => buildDefaultForm());
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (boxMasters.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!boxMasters.some((m) => m.id === selectedId)) {
      setSelectedId(boxMasters[0].id);
    }
  }, [boxMasters, selectedId]);

  const filteredMasters = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return boxMasters.filter((m) => {
      if (categoryFilter !== 'ALL' && m.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const meta = BOX_CATEGORY_META[m.category];
        const hay =
          `${m.code} ${m.name} ${m.category} ${meta.shortLabel} ${m.note ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [boxMasters, categoryFilter, searchQuery]);

  const selectedMaster = useMemo(
    () =>
      boxMasters.find((m) => m.id === selectedId) ??
      filteredMasters[0] ??
      boxMasters[0] ??
      null,
    [boxMasters, filteredMasters, selectedId]
  );

  const openAddModal = () => {
    setForm(buildDefaultForm('BLACK'));
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (m: BoxMasterRecord) => {
    setForm({
      id: m.id,
      code: m.code,
      name: m.name,
      category: m.category,
      width: m.width.toFixed(2),
      length: m.length.toFixed(2),
      height: m.height.toFixed(2),
      visualModel: m.visualModel,
      primaryColor: m.primaryColor,
      rimColor: m.rimColor ?? '',
      sideRimColor: m.sideRimColor ?? '',
      baseColor: m.baseColor ?? '',
      secondaryColor: m.secondaryColor ?? '',
      note: m.note ?? '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleCategoryPick = (cat: BoxCategory) => {
    const def = DEFAULT_CATEGORY_APPEARANCES[cat];
    setForm((prev) => ({
      ...prev,
      category: cat,
      visualModel: def.visualModel ?? 'tp-box',
      primaryColor: def.primaryColor,
      rimColor: def.rimColor ?? '',
      sideRimColor: def.sideRimColor ?? '',
      baseColor: def.baseColor ?? '',
      secondaryColor: def.secondaryColor ?? '',
    }));
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const code = form.code.trim();
    const name = form.name.trim();
    const w = Number(form.width);
    const l = Number(form.length);
    const h = Number(form.height);

    if (!code) {
      setFormError('กรุณาระบุ BoxCode');
      return;
    }
    if (!name) {
      setFormError('กรุณาระบุชื่อกล่อง');
      return;
    }
    if (
      !Number.isFinite(w) ||
      w < 0.05 ||
      w > 2.0 ||
      !Number.isFinite(l) ||
      l < 0.05 ||
      l > 2.0 ||
      !Number.isFinite(h) ||
      h < 0.05 ||
      h > 2.0
    ) {
      setFormError('W, L, H ต้องอยู่ในช่วง 0.05 – 2.00 m');
      return;
    }

    const payload: Omit<BoxMasterRecord, 'id'> = {
      code,
      name,
      category: form.category,
      width: Math.round(w * 1000) / 1000,
      length: Math.round(l * 1000) / 1000,
      height: Math.round(h * 1000) / 1000,
      visualModel: form.visualModel,
      primaryColor: form.primaryColor || DEFAULT_CATEGORY_APPEARANCES[form.category].primaryColor,
      rimColor: form.rimColor.trim() || undefined,
      sideRimColor: form.sideRimColor.trim() || undefined,
      baseColor: form.baseColor.trim() || undefined,
      secondaryColor: form.secondaryColor.trim() || undefined,
      note: form.note.trim() || undefined,
    };

    if (form.id) {
      onUpdateMaster({ id: form.id, ...payload });
      setSelectedId(form.id);
    } else {
      onAddMaster(payload);
    }
    setModalOpen(false);
  };

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    const res = await parseBoxMasterExcelOrCsv(file);
    setParseResult(res);
  };

  const handleConfirmImport = () => {
    if (!parseResult || parseResult.masters.length === 0) return;
    onImportMasters(parseResult.masters, importMode);
    setParseResult(null);
  };

  return (
    <section aria-label="Container Box Master" className="space-y-2.5">
      {/* ERP Search & Excel/CSV Action Panel */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
          <span>[MM0201] Master กล่อง (Container / Box Master)</span>
          <div className="no-print flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={openAddModal}
              className="erp-btn-primary"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Box Master</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="erp-btn-primary"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload Excel/CSV</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                void handleFilePicked(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
              aria-label="Upload Box Master Excel or CSV"
            />

            <button
              type="button"
              onClick={downloadBoxMasterExcelTemplate}
              className="erp-btn"
            >
              <Download className="h-3.5 w-3.5 text-[#1a5eb8]" />
              <span>Template .xlsx</span>
            </button>

            <button
              type="button"
              onClick={downloadBoxMasterCsvTemplate}
              className="erp-btn"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" />
              <span>Template .csv</span>
            </button>

            <button
              type="button"
              onClick={() => exportBoxMastersToExcel(boxMasters)}
              className="erp-btn"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              <span>Export .xlsx</span>
            </button>

            <button
              type="button"
              onClick={() => exportBoxMastersToCsv(boxMasters)}
              className="erp-btn"
            >
              <Download className="h-3.5 w-3.5 text-slate-600" />
              <span>Export .csv</span>
            </button>

            <button
              type="button"
              onClick={onResetMasters}
              className="erp-btn"
              title="Reset to 10 default Box Masters"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {/* ERP Criteria Grid */}
        <div className="no-print overflow-x-auto p-2">
          <table className="w-full min-w-[740px] border-collapse text-xs">
            <tbody>
              <tr>
                <td className="erp-label-cell w-[125px]">Category</td>
                <td className="border border-[#b8cce4] bg-white p-1.5">
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter('ALL')}
                      className={
                        categoryFilter === 'ALL' ? 'erp-btn-primary' : 'erp-btn'
                      }
                    >
                      ALL ({boxMasters.length})
                    </button>
                    {BOX_CATEGORIES.map((cat) => {
                      const meta = BOX_CATEGORY_META[cat];
                      const active = categoryFilter === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoryFilter(cat)}
                          className={`rounded-[2px] border px-2 py-0.5 font-mono text-[11px] font-bold ${
                            active
                              ? `${meta.badgeClass} ring-1 ring-[#1a5eb8]`
                              : 'border-[#b8cce4] bg-white text-slate-700 hover:bg-[#eef5fd]'
                          }`}
                        >
                          {meta.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </td>
                <td className="erp-label-cell w-[110px]">Search</td>
                <td className="border border-[#b8cce4] bg-white p-1.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="BoxCode / Name..."
                      className="w-full rounded-[2px] border border-[#9ab6d8] py-1 pr-2 pl-7 text-xs focus:border-[#1a5eb8] focus:outline-none"
                    />
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Upload Preview / Validation Result Panel */}
      {parseResult && (
        <div className="erp-panel overflow-hidden border-[#1a5eb8]">
          <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
            <span>
              Import Preview: {parseResult.fileName} ({parseResult.masters.length}{' '}
              valid / {parseResult.rowCount} rows)
            </span>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="inline-flex items-center gap-1 font-normal">
                <input
                  type="radio"
                  name="bm-import-mode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                />
                <span>Replace All</span>
              </label>
              <label className="inline-flex items-center gap-1 font-normal">
                <input
                  type="radio"
                  name="bm-import-mode"
                  checked={importMode === 'append'}
                  onChange={() => setImportMode('append')}
                />
                <span>Append</span>
              </label>
              <button
                type="button"
                disabled={parseResult.masters.length === 0}
                onClick={handleConfirmImport}
                className="erp-btn-primary"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Confirm Import ({parseResult.masters.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setParseResult(null)}
                className="erp-btn"
              >
                Cancel
              </button>
            </div>
          </div>

          <div className="space-y-2 p-2.5 text-xs">
            {parseResult.errors.length > 0 && (
              <div className="rounded-[2px] border border-rose-400 bg-rose-50 p-2 text-rose-900">
                <div className="flex items-center gap-1 font-bold">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Errors ({parseResult.errors.length})</span>
                </div>
                <ul className="mt-1 list-disc pl-4">
                  {parseResult.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}
            {parseResult.warnings.length > 0 && (
              <div className="erp-info-box">
                <ul className="list-disc pl-4">
                  {parseResult.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Split: Left Dense ERP Table + Right Live Proportional 3D Box Preview */}
      <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-12">
        <div className="erp-panel overflow-hidden xl:col-span-8">
          <div className="erp-panel-header flex items-center justify-between">
            <span>Box Master Records ({filteredMasters.length})</span>
            <span className="font-mono text-[11px] font-normal text-[#2c4e7a]">
              Max {PALLET_WIDTH.toFixed(2)}×{PALLET_LENGTH.toFixed(2)}×
              {PALLET_NET_HEIGHT.toFixed(2)}m
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="erp-table min-w-[740px]">
              <thead>
                <tr>
                  <th>BoxCode</th>
                  <th>Category</th>
                  <th>Name</th>
                  <th>W × L × H (m)</th>
                  <th>Stack Rule</th>
                  <th>3D Model / Color</th>
                  <th className="no-print text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredMasters.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-8 text-center text-xs text-slate-400"
                    >
                      ไม่พบข้อมูล Master กล่อง
                    </td>
                  </tr>
                ) : (
                  filteredMasters.map((m) => {
                    const meta = BOX_CATEGORY_META[m.category];
                    const isBase = isStackableBase(m.category);
                    const isSelected = selectedMaster?.id === m.id;
                    return (
                      <tr
                        key={m.id}
                        onClick={() => setSelectedId(m.id)}
                        className={`cursor-pointer ${
                          isSelected ? '!bg-[#dce9f9] font-semibold' : ''
                        }`}
                      >
                        <td className="font-mono font-bold text-[#103463]">
                          {m.code}
                        </td>
                        <td>
                          <span
                            className={`inline-block rounded-[2px] border px-1.5 py-0.5 font-mono text-[10.5px] font-bold ${meta.badgeClass}`}
                          >
                            {meta.shortLabel}
                          </span>
                        </td>
                        <td className="text-slate-800">{m.name}</td>
                        <td className="font-mono font-semibold text-slate-900">
                          {m.width.toFixed(2)}×{m.length.toFixed(2)}×
                          {m.height.toFixed(2)}
                        </td>
                        <td>
                          <span
                            className={`rounded-[2px] px-1.5 py-0.5 text-[10.5px] font-semibold ${
                              isBase
                                ? 'bg-slate-200 text-slate-800'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {isBase ? 'Base (Multi)' : 'Top-Only (1L)'}
                          </span>
                        </td>
                        <td>
                          <div className="flex items-center gap-1.5 font-mono text-[11px]">
                            <span
                              className="inline-block h-4 w-4 rounded-[2px] border border-black/25"
                              style={{ backgroundColor: m.primaryColor }}
                            />
                            {m.rimColor && (
                              <span
                                className="inline-block h-4 w-2 rounded-[1px] border border-black/25"
                                style={{ backgroundColor: m.rimColor }}
                                title={`Rim: ${m.rimColor}`}
                              />
                            )}
                            <span className="text-slate-600">
                              {m.visualModel}
                            </span>
                          </div>
                        </td>
                        <td
                          className="no-print text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(m)}
                              className="erp-btn px-1.5 py-0.5"
                              title="Edit"
                            >
                              <Pencil className="h-3 w-3 text-[#1a5eb8]" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMaster(m.id)}
                              className="erp-btn px-1.5 py-0.5 text-rose-700"
                              title="Delete"
                              aria-label={`Delete ${m.code}`}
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

        {/* Right: Live Proportional 3D Box Preview */}
        <div className="erp-panel overflow-hidden xl:col-span-4">
          <div className="erp-panel-header flex items-center justify-between">
            <span>3D Container Preview</span>
            {selectedMaster && (
              <span className="font-mono text-[11px]">
                {selectedMaster.code}
              </span>
            )}
          </div>
          <div className="space-y-2 p-2.5">
            {selectedMaster ? (
              <>
                <Box3DPreview
                  appearance={masterToAppearance(selectedMaster)}
                  category={selectedMaster.category}
                  sku={selectedMaster.code}
                  width={selectedMaster.width}
                  length={selectedMaster.length}
                  height={selectedMaster.height}
                  heightClassName="h-[310px]"
                />
                <table className="erp-table text-[11.5px]">
                  <tbody>
                    <tr>
                      <td className="erp-label-cell w-[95px]">BoxCode</td>
                      <td className="font-mono font-bold">
                        {selectedMaster.code}
                      </td>
                    </tr>
                    <tr>
                      <td className="erp-label-cell">Type</td>
                      <td>
                        {BOX_CATEGORY_META[selectedMaster.category].labelTh}
                      </td>
                    </tr>
                    <tr>
                      <td className="erp-label-cell">Size (m)</td>
                      <td className="font-mono font-bold">
                        {selectedMaster.width.toFixed(2)} ×{' '}
                        {selectedMaster.length.toFixed(2)} ×{' '}
                        {selectedMaster.height.toFixed(2)} m
                      </td>
                    </tr>
                    <tr>
                      <td className="erp-label-cell">Model</td>
                      <td className="font-mono">{selectedMaster.visualModel}</td>
                    </tr>
                    {selectedMaster.note && (
                      <tr>
                        <td className="erp-label-cell">Note</td>
                        <td>{selectedMaster.note}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </>
            ) : (
              <div className="py-12 text-center text-xs text-slate-400">
                เลือกแถวเพื่อดูกล่อง 3D
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Box Master Modal */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bm-modal-title"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="erp-panel max-h-[92vh] w-full max-w-lg overflow-y-auto shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="erp-panel-header flex items-center justify-between">
              <span id="bm-modal-title">
                {form.id ? 'Edit Box Master' : 'Add Box Master'}
              </span>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-[2px] p-0.5 hover:bg-[#b8d3f0]"
                aria-label="ปิด"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="space-y-3 p-3.5 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label
                    htmlFor="bm-code"
                    className="mb-0.5 block font-bold text-[#153e75]"
                  >
                    BoxCode *
                  </label>
                  <input
                    id="bm-code"
                    type="text"
                    required
                    value={form.code}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, code: e.target.value }))
                    }
                    placeholder="TP-Box-XL"
                    className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1 font-mono font-bold"
                  />
                </div>
                <div className="col-span-2">
                  <label
                    htmlFor="bm-name"
                    className="mb-0.5 block font-bold text-[#153e75]"
                  >
                    Name *
                  </label>
                  <input
                    id="bm-name"
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, name: e.target.value }))
                    }
                    placeholder="ชื่อกล่องมาตรฐาน"
                    className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="bm-cat"
                    className="mb-0.5 block font-bold text-[#153e75]"
                  >
                    Category *
                  </label>
                  <select
                    id="bm-cat"
                    value={form.category}
                    onChange={(e) =>
                      handleCategoryPick(e.target.value as BoxCategory)
                    }
                    className="w-full rounded-[2px] border border-[#9ab6d8] bg-white px-2 py-1"
                  >
                    {BOX_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {BOX_CATEGORY_META[cat].shortLabel} —{' '}
                        {BOX_CATEGORY_META[cat].labelTh}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="bm-model"
                    className="mb-0.5 block font-bold text-[#153e75]"
                  >
                    3D Visual Model
                  </label>
                  <select
                    id="bm-model"
                    value={form.visualModel}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        visualModel: e.target.value as BoxVisualModel,
                      }))
                    }
                    className="w-full rounded-[2px] border border-[#9ab6d8] bg-white px-2 py-1"
                  >
                    {VISUAL_MODEL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label
                    htmlFor="bm-w"
                    className="mb-0.5 block font-bold text-[#153e75]"
                  >
                    Width (m) *
                  </label>
                  <input
                    id="bm-w"
                    type="number"
                    step="0.01"
                    min="0.05"
                    max="2.00"
                    required
                    value={form.width}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, width: e.target.value }))
                    }
                    className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1 font-mono font-bold"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bm-l"
                    className="mb-0.5 block font-bold text-[#153e75]"
                  >
                    Length (m) *
                  </label>
                  <input
                    id="bm-l"
                    type="number"
                    step="0.01"
                    min="0.05"
                    max="2.00"
                    required
                    value={form.length}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, length: e.target.value }))
                    }
                    className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1 font-mono font-bold"
                  />
                </div>
                <div>
                  <label
                    htmlFor="bm-h"
                    className="mb-0.5 block font-bold text-[#153e75]"
                  >
                    Height (m) *
                  </label>
                  <input
                    id="bm-h"
                    type="number"
                    step="0.01"
                    min="0.05"
                    max="2.00"
                    required
                    value={form.height}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, height: e.target.value }))
                    }
                    className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="bm-pcolor"
                    className="mb-0.5 block font-bold text-[#153e75]"
                  >
                    Primary Color
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="bm-pcolor"
                      type="color"
                      value={form.primaryColor}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          primaryColor: e.target.value,
                        }))
                      }
                      className="h-7 w-9 cursor-pointer rounded-[2px] border border-[#9ab6d8]"
                    />
                    <span className="font-mono text-[11px] uppercase">
                      {form.primaryColor}
                    </span>
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="bm-rcolor"
                    className="mb-0.5 block font-bold text-[#153e75]"
                  >
                    Rim Color (Optional)
                  </label>
                  <input
                    id="bm-rcolor"
                    type="text"
                    value={form.rimColor}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, rimColor: e.target.value }))
                    }
                    placeholder="#f2d01e"
                    className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1 font-mono"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="bm-note"
                  className="mb-0.5 block font-bold text-[#153e75]"
                >
                  Note
                </label>
                <input
                  id="bm-note"
                  type="text"
                  value={form.note}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, note: e.target.value }))
                  }
                  placeholder="หมายเหตุ"
                  className="w-full rounded-[2px] border border-[#9ab6d8] px-2 py-1"
                />
              </div>

              {formError && (
                <div className="rounded-[2px] border border-rose-400 bg-rose-50 px-2.5 py-1.5 font-bold text-rose-800">
                  {formError}
                </div>
              )}

              <div className="flex justify-end gap-1.5 border-t border-[#b8cce4] pt-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="erp-btn"
                >
                  Cancel
                </button>
                <button type="submit" className="erp-btn-primary">
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
