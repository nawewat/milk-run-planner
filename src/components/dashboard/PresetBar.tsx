import React, { useRef, useState } from 'react';
import {
  Sparkles,
  RotateCcw,
  Download,
  Upload,
  CheckCircle2,
  AlertCircle,
  SlidersHorizontal,
} from 'lucide-react';
import {
  BOX_CATEGORIES,
  type BoxCategory,
  type BoxItem,
  type SamplePreset,
} from '../../types/milkrun';

export interface PresetBarProps {
  presets: SamplePreset[];
  activePresetId: string;
  hasModifications: boolean;
  onSelectPreset: (presetId: string) => void;
  onResetPreset: () => void;
  onExportJson: () => void;
  onImportItems: (items: BoxItem[]) => void;
}

function isValidBoxCategory(value: unknown): value is BoxCategory {
  return (
    typeof value === 'string' &&
    (BOX_CATEGORIES as readonly string[]).includes(value)
  );
}

function validateImportedItems(raw: unknown): BoxItem[] | null {
  const arr = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
      ? (raw as { items: unknown[] }).items
      : null;

  if (!arr || arr.length === 0) return null;

  const validated: BoxItem[] = [];
  for (let i = 0; i < arr.length; i++) {
    const entry = arr[i];
    if (!entry || typeof entry !== 'object') return null;
    const obj = entry as Record<string, unknown>;

    const sku = typeof obj.sku === 'string' ? obj.sku.trim() : '';
    const name = typeof obj.name === 'string' ? obj.name.trim() : sku;
    const category = obj.category;
    const width = Number(obj.width);
    const length = Number(obj.length);
    const height = Number(obj.height);
    const quantity = Math.floor(Number(obj.quantity));
    const cycle = obj.cycle === 'next' ? 'next' : 'current';

    if (
      !sku ||
      !isValidBoxCategory(category) ||
      !Number.isFinite(width) ||
      width <= 0 ||
      !Number.isFinite(length) ||
      length <= 0 ||
      !Number.isFinite(height) ||
      height <= 0 ||
      !Number.isFinite(quantity) ||
      quantity < 1
    ) {
      return null;
    }

    validated.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim()
          : `imp-${Date.now()}-${i}`,
      sku,
      name: name || sku,
      category,
      width: Math.round(width * 1000) / 1000,
      length: Math.round(length * 1000) / 1000,
      height: Math.round(height * 1000) / 1000,
      quantity,
      cycle,
    });
  }

  return validated;
}

export const PresetBar: React.FC<PresetBarProps> = ({
  presets,
  activePresetId,
  hasModifications,
  onSelectPreset,
  onResetPreset,
  onExportJson,
  onImportItems,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const activePreset = presets.find((p) => p.id === activePresetId);

  const showTimedFeedback = (type: 'success' | 'error', message: string) => {
    setFeedback({ type, message });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result ?? ''));
        const validated = validateImportedItems(parsed);
        if (!validated) {
          showTimedFeedback(
            'error',
            'ไฟล์ JSON ไม่ถูกต้อง (ต้องเป็นรายการสินค้าที่มี sku, category, width, length, height, quantity)'
          );
          return;
        }
        onImportItems(validated);
        showTimedFeedback(
          'success',
          `นำเข้าข้อมูลสำเร็จ ${validated.length} รายการ SKU`
        );
      } catch {
        showTimedFeedback('error', 'ไม่สามารถอ่านไฟล์ JSON ได้ กรุณาตรวจสอบรูปแบบไฟล์');
      } finally {
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    };
    reader.readAsText(file);
  };

  return (
    <section
      aria-label="ชุดข้อมูลจำลองและเครื่องมือนำเข้าส่งออก"
      className="no-print rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {/* Scenario Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="mr-1 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600" />
            <span>Sample Scenarios:</span>
          </div>
          {presets.map((preset) => {
            const isActive = preset.id === activePresetId;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                  isActive
                    ? 'border-blue-600 bg-blue-600 text-white shadow-sm shadow-blue-600/20'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700'
                }`}
              >
                {isActive && <Sparkles className="h-3.5 w-3.5 shrink-0" />}
                <span>{preset.name}</span>
              </button>
            );
          })}
        </div>

        {/* Reset / Export / Import Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onResetPreset}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
              hasModifications
                ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
            }`}
            title="รีเซ็ตข้อมูลกลับเป็นค่าเริ่มต้นของสถานการณ์นี้"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>รีเซ็ต (Reset)</span>
          </button>

          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
            title="ส่งออกรายการสินค้าเป็นไฟล์ JSON"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
            title="นำเข้ารายการสินค้าจากไฟล์ JSON"
          >
            <Upload className="h-3.5 w-3.5 text-slate-500" />
            <span>Import JSON</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Import JSON file"
          />
        </div>
      </div>

      {/* Active Preset Description & Feedback */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
        <p className="text-slate-600">
          {activePreset ? (
            <>
              <span className="font-semibold text-slate-800">สถานการณ์ปัจจุบัน:</span>{' '}
              {activePreset.description}
            </>
          ) : (
            <>
              <span className="font-semibold text-slate-800">โหมดข้อมูลกำหนดเอง:</span>{' '}
              นำเข้าจากไฟล์ JSON ภายนอก
            </>
          )}
        </p>

        {feedback && (
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
        )}
      </div>
    </section>
  );
};
