import React from 'react';
import {
  Download,
  FileSpreadsheet,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import type { SamplePreset } from '../../types/milkrun';

export interface PresetBarProps {
  presets: SamplePreset[];
  activePresetId: string;
  hasModifications: boolean;
  onSelectPreset: (presetId: string) => void;
  onResetPreset: () => void;
  onOpenExcelUpload: () => void;
  onDownloadExcelTemplate: () => void;
  onExportExcel: () => void;
  onExportCsv: () => void;
}

export const PresetBar: React.FC<PresetBarProps> = ({
  presets,
  activePresetId,
  hasModifications,
  onSelectPreset,
  onResetPreset,
  onOpenExcelUpload,
  onDownloadExcelTemplate,
  onExportExcel,
  onExportCsv,
}) => {
  return (
    <section
      aria-label="Scenario & Excel Toolbar"
      className="no-print erp-panel px-2.5 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Scenario Switcher */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11.5px] font-bold text-[#153e75]">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#1a5eb8]" />
            Scenario:
          </span>
          {presets.map((preset) => {
            const isActive = preset.id === activePresetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={isActive ? 'erp-btn-primary' : 'erp-btn'}
              >
                {preset.name}
              </button>
            );
          })}
          {activePresetId === 'custom' && (
            <span className="rounded-[2px] border border-[#b8cce4] bg-[#e9f1fa] px-2 py-0.5 font-mono text-[11px] font-bold text-[#153e75]">
              Imported Data
            </span>
          )}
        </div>

        {/* Excel / CSV & Reset Actions (No JSON) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenExcelUpload}
            className="erp-btn-primary"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Upload Excel/CSV</span>
          </button>

          <button
            type="button"
            onClick={onDownloadExcelTemplate}
            className="erp-btn"
            title="Download MilkRun_Upload_Template.xlsx"
          >
            <Download className="h-3.5 w-3.5 text-[#1a5eb8]" />
            <span>Template .xlsx</span>
          </button>

          <button
            type="button"
            onClick={onExportExcel}
            className="erp-btn"
            title="Export MilkRun_LoadPlan.xlsx"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            <span>Export .xlsx</span>
          </button>

          <button
            type="button"
            onClick={onExportCsv}
            className="erp-btn"
            title="Export MilkRun_OrderData.csv"
          >
            <Download className="h-3.5 w-3.5 text-slate-600" />
            <span>Export .csv</span>
          </button>

          <button
            type="button"
            onClick={onResetPreset}
            className={`erp-btn ${
              hasModifications ? 'border-amber-500 text-amber-900' : ''
            }`}
            title="Reset active scenario"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </section>
  );
};
