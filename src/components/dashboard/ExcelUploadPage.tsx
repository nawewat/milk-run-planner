import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import type { BoxMasterRecord } from '../../types/boxMaster';
import {
  BOX_CATEGORY_META,
  type BoxItem,
  type LoadPlanResult,
} from '../../types/milkrun';
import {
  BOX_MASTER_EXCEL_SPEC,
  EXCEL_UPLOAD_SPEC,
  downloadBoxMasterCsvTemplate,
  downloadBoxMasterExcelTemplate,
  downloadCsvTemplate,
  downloadExcelTemplate,
  exportBoxMastersToCsv,
  exportBoxMastersToExcel,
  exportToCsv,
  exportToExcel,
  parseBoxMasterExcelOrCsv,
  parseExcelOrCsvFile,
  type BoxMasterParseResult,
  type ExcelParseResult,
} from '../../utils/excelIO';

export interface ExcelUploadPageProps {
  items: BoxItem[];
  boxMasters: BoxMasterRecord[];
  plan: LoadPlanResult;
  onImportOrderItems: (items: BoxItem[], mode: 'replace' | 'append') => void;
  onImportBoxMasters: (
    masters: BoxMasterRecord[],
    mode: 'replace' | 'append'
  ) => void;
}

type TransferTab = 'orders' | 'boxmaster';

export const ExcelUploadPage: React.FC<ExcelUploadPageProps> = ({
  items,
  boxMasters,
  plan,
  onImportOrderItems,
  onImportBoxMasters,
}) => {
  const orderInputRef = useRef<HTMLInputElement>(null);
  const masterInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<TransferTab>('orders');
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const [orderResult, setOrderResult] = useState<ExcelParseResult | null>(null);
  const [masterResult, setMasterResult] = useState<BoxMasterParseResult | null>(
    null
  );
  const [isDragging, setIsDragging] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleOrderFile = async (file: File | undefined) => {
    if (!file) return;
    setSuccessMsg(null);
    const res = await parseExcelOrCsvFile(file, boxMasters);
    setOrderResult(res);
  };

  const handleMasterFile = async (file: File | undefined) => {
    if (!file) return;
    setSuccessMsg(null);
    const res = await parseBoxMasterExcelOrCsv(file);
    setMasterResult(res);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (tab === 'orders') {
      void handleOrderFile(file);
    } else {
      void handleMasterFile(file);
    }
  };

  return (
    <section aria-label="Upload and Export Excel CSV" className="space-y-3">
      {/* Transfer Mode Tabs + Action Toolbar */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
          <span>[IO0301] Upload / Export Excel (.xlsx, .xls) &amp; CSV</span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTab('orders');
                setSuccessMsg(null);
              }}
              className={tab === 'orders' ? 'erp-btn-primary' : 'erp-btn'}
            >
              Order / SKU Data ({items.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('boxmaster');
                setSuccessMsg(null);
              }}
              className={tab === 'boxmaster' ? 'erp-btn-primary' : 'erp-btn'}
            >
              Master กล่อง / Box Master ({boxMasters.length})
            </button>
          </div>
        </div>

        <div className="space-y-3 p-3 text-xs">
          {/* Templates & Exports Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#b8cce4] bg-[#f3f7fc] p-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-bold text-[#153e75]">Import Mode:</span>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-[2px] border border-[#b8cce4] bg-white px-2 py-1">
                <input
                  type="radio"
                  name="io-import-mode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                />
                <span>Replace All (แทนที่ทั้งหมด)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-[2px] border border-[#b8cce4] bg-white px-2 py-1">
                <input
                  type="radio"
                  name="io-import-mode"
                  checked={importMode === 'append'}
                  onChange={() => setImportMode('append')}
                />
                <span>Append (เพิ่มต่อท้าย)</span>
              </label>
            </div>

            {tab === 'orders' ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadExcelTemplate}
                  className="erp-btn"
                >
                  <Download className="h-3.5 w-3.5 text-[#1a5eb8]" />
                  <span>Template .xlsx</span>
                </button>
                <button
                  type="button"
                  onClick={downloadCsvTemplate}
                  className="erp-btn"
                >
                  <Download className="h-3.5 w-3.5 text-slate-600" />
                  <span>Template .csv</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportToExcel(items, plan)}
                  className="erp-btn"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Export Load Plan .xlsx</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportToCsv(items)}
                  className="erp-btn"
                >
                  <Download className="h-3.5 w-3.5 text-slate-600" />
                  <span>Export Orders .csv</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={downloadBoxMasterExcelTemplate}
                  className="erp-btn"
                >
                  <Download className="h-3.5 w-3.5 text-[#1a5eb8]" />
                  <span>Box Master Template .xlsx</span>
                </button>
                <button
                  type="button"
                  onClick={downloadBoxMasterCsvTemplate}
                  className="erp-btn"
                >
                  <Download className="h-3.5 w-3.5 text-slate-600" />
                  <span>Box Master Template .csv</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportBoxMastersToExcel(boxMasters)}
                  className="erp-btn"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  <span>Export Box Master .xlsx</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportBoxMastersToCsv(boxMasters)}
                  className="erp-btn"
                >
                  <Download className="h-3.5 w-3.5 text-slate-600" />
                  <span>Export Box Master .csv</span>
                </button>
              </div>
            )}
          </div>

          {/* Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center gap-2 rounded-[2px] border-2 border-dashed p-6 text-center ${
              isDragging
                ? 'border-[#1a5eb8] bg-[#e5effa]'
                : 'border-[#9ab6d8] bg-[#fafcff]'
            }`}
          >
            <FileSpreadsheet className="h-8 w-8 text-[#1a5eb8]" />
            <div className="font-bold text-[#153e75]">
              {tab === 'orders'
                ? 'Upload Order / SKU File (.xlsx, .xls, .csv)'
                : 'Upload Master กล่อง File (.xlsx, .xls, .csv)'}
            </div>
            <button
              type="button"
              onClick={() =>
                tab === 'orders'
                  ? orderInputRef.current?.click()
                  : masterInputRef.current?.click()
              }
              className="erp-btn-primary"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>เลือกไฟล์ Excel / CSV</span>
            </button>

            <input
              ref={orderInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                void handleOrderFile(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />
            <input
              ref={masterInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => {
                void handleMasterFile(e.target.files?.[0]);
                e.target.value = '';
              }}
              className="hidden"
            />
          </div>

          {successMsg && (
            <div className="flex items-center gap-2 rounded-[2px] border border-emerald-400 bg-emerald-50 px-3 py-2 font-bold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Order Validation Results */}
          {tab === 'orders' && orderResult && (
            <div className="erp-panel overflow-hidden border-[#1a5eb8]">
              <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
                <span>
                  Validation: {orderResult.fileName} — Valid:{' '}
                  {orderResult.items.length} / {orderResult.rowCount} rows
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={orderResult.items.length === 0}
                    onClick={() => {
                      onImportOrderItems(orderResult.items, importMode);
                      setSuccessMsg(
                        `นำเข้า Order สำเร็จ ${orderResult.items.length} รายการ (${importMode === 'replace' ? 'Replace' : 'Append'})`
                      );
                      setOrderResult(null);
                    }}
                    className="erp-btn-primary"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Confirm Import ({orderResult.items.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderResult(null)}
                    className="erp-btn"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="space-y-2 p-2.5">
                {orderResult.errors.length > 0 && (
                  <div className="rounded-[2px] border border-rose-400 bg-rose-50 p-2 text-rose-900">
                    <div className="flex items-center gap-1 font-bold">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Errors ({orderResult.errors.length})</span>
                    </div>
                    <ul className="mt-1 list-disc pl-4">
                      {orderResult.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {orderResult.warnings.length > 0 && (
                  <div className="erp-info-box">
                    <ul className="list-disc pl-4">
                      {orderResult.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {orderResult.items.length > 0 && (
                  <div className="max-h-56 overflow-auto">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>SKU</th>
                          <th>Name</th>
                          <th>Type</th>
                          <th>W × L × H (m)</th>
                          <th className="text-right">Qty</th>
                          <th>Cycle</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orderResult.items.map((it) => (
                          <tr key={it.id}>
                            <td className="font-mono font-bold">{it.sku}</td>
                            <td>{it.name}</td>
                            <td className="font-mono">
                              {BOX_CATEGORY_META[it.category].shortLabel}
                            </td>
                            <td className="font-mono">
                              {it.width.toFixed(2)}×{it.length.toFixed(2)}×
                              {it.height.toFixed(2)}
                            </td>
                            <td className="text-right font-mono font-bold">
                              {it.quantity}
                            </td>
                            <td>{it.cycle}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Box Master Validation Results */}
          {tab === 'boxmaster' && masterResult && (
            <div className="erp-panel overflow-hidden border-[#1a5eb8]">
              <div className="erp-panel-header flex flex-wrap items-center justify-between gap-2">
                <span>
                  Validation: {masterResult.fileName} — Valid:{' '}
                  {masterResult.masters.length} / {masterResult.rowCount} rows
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={masterResult.masters.length === 0}
                    onClick={() => {
                      onImportBoxMasters(masterResult.masters, importMode);
                      setSuccessMsg(
                        `นำเข้า Master กล่องสำเร็จ ${masterResult.masters.length} รายการ (${importMode === 'replace' ? 'Replace' : 'Append'})`
                      );
                      setMasterResult(null);
                    }}
                    className="erp-btn-primary"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Confirm Import ({masterResult.masters.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMasterResult(null)}
                    className="erp-btn"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="space-y-2 p-2.5">
                {masterResult.errors.length > 0 && (
                  <div className="rounded-[2px] border border-rose-400 bg-rose-50 p-2 text-rose-900">
                    <div className="flex items-center gap-1 font-bold">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Errors ({masterResult.errors.length})</span>
                    </div>
                    <ul className="mt-1 list-disc pl-4">
                      {masterResult.errors.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {masterResult.warnings.length > 0 && (
                  <div className="erp-info-box">
                    <ul className="list-disc pl-4">
                      {masterResult.warnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {masterResult.masters.length > 0 && (
                  <div className="max-h-56 overflow-auto">
                    <table className="erp-table">
                      <thead>
                        <tr>
                          <th>BoxCode</th>
                          <th>Category</th>
                          <th>Name</th>
                          <th>W × L × H (m)</th>
                          <th>Model</th>
                        </tr>
                      </thead>
                      <tbody>
                        {masterResult.masters.map((m) => (
                          <tr key={m.id}>
                            <td className="font-mono font-bold">{m.code}</td>
                            <td className="font-mono">
                              {BOX_CATEGORY_META[m.category].shortLabel}
                            </td>
                            <td>{m.name}</td>
                            <td className="font-mono">
                              {m.width.toFixed(2)}×{m.length.toFixed(2)}×
                              {m.height.toFixed(2)}
                            </td>
                            <td className="font-mono">{m.visualModel}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Format Specification Table */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header">
          {tab === 'orders'
            ? 'Excel / CSV Column Specification — Order_Data'
            : 'Excel / CSV Column Specification — Box_Master'}
        </div>
        <div className="overflow-x-auto">
          <table className="erp-table min-w-[720px]">
            <thead>
              <tr>
                <th>Column</th>
                <th>ชื่อคอลัมน์</th>
                <th>Required</th>
                <th>Allowed Values</th>
                <th>Example</th>
              </tr>
            </thead>
            <tbody>
              {(tab === 'orders' ? EXCEL_UPLOAD_SPEC : BOX_MASTER_EXCEL_SPEC).map(
                (spec) => (
                  <tr key={spec.column}>
                    <td className="font-mono font-bold text-[#103463]">
                      {spec.column}
                    </td>
                    <td>{spec.labelTh}</td>
                    <td>
                      <span
                        className={`rounded-[2px] px-1.5 py-0.5 text-[10.5px] font-bold ${
                          spec.required
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {spec.required ? 'Required' : 'Optional'}
                      </span>
                    </td>
                    <td className="text-slate-700">{spec.allowedValues}</td>
                    <td className="font-mono text-[#153e75]">{spec.example}</td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
