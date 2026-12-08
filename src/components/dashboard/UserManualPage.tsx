import React from 'react';
import {
  BookOpen,
  FileSpreadsheet,
  Layers,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import { DEFAULT_CATEGORY_APPEARANCES } from '../../types/appearance';
import {
  BOX_CATEGORIES,
  BOX_CATEGORY_META,
  PALLET_BASE_HEIGHT,
  PALLET_LENGTH,
  PALLET_MAX_TOTAL_HEIGHT,
  PALLET_NET_HEIGHT,
  PALLET_WIDTH,
  TRUCK_FLOOR_BAYS,
  TRUCK_MAX_PALLETS,
  TRUCK_PALLET_TIERS,
  UTILIZATION_THRESHOLD,
  isStackableBase,
  type BoxCategory,
} from '../../types/milkrun';
import { BOX_MASTER_EXCEL_SPEC, EXCEL_UPLOAD_SPEC } from '../../utils/excelIO';

const STANDARD_DIMS_LABEL: Record<BoxCategory, string> = {
  BLACK: '0.36×0.55×0.22 / 0.55×0.40×0.25 / 0.55×0.60×0.30 m',
  CB1: '0.40×0.50×0.28 / 0.45×0.55×0.30 m',
  FB1: '0.27 × 0.35 × 0.21 m',
  FC1: '0.54 × 0.35 × 0.21 m',
  FV1: '0.35 × 0.27 × 0.21 m',
  FZ1: '0.35 × 0.54 × 0.21 m',
  SN1: '0.35 × 0.28 × 0.09 m',
};

export const UserManualPage: React.FC = () => {
  return (
    <section aria-label="คู่มือการใช้งานระบบ Milk Run ERP" className="space-y-3">
      {/* Header Banner */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#1a5eb8]" />
          <span>[HP0401] คู่มือการใช้งานและเงื่อนไขทางกายภาพ (User Manual &amp; Rules)</span>
        </div>
        <div className="erp-info-box m-2.5">
          คู่มือฉบับนี้รวบรวมกฎการจัดเรียงทางกายภาพ ประเภทกล่องทั้ง 7 ชนิด สูตรคำนวณ % การใช้พื้นที่รถ และรูปแบบไฟล์ Excel/CSV เพื่อให้หน้าจอทำงานหลักกระชับและพร้อมใช้งานจริง
        </div>
      </div>

      {/* 1. Truck & Pallet Physical Constraints */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header flex items-center gap-2">
          <Truck className="h-4 w-4 text-[#1a5eb8]" />
          <span>1. ข้อจำกัดขนาดรถบรรทุกและพาเลท (Truck &amp; Pallet Envelope)</span>
        </div>
        <div className="p-3">
          <table className="erp-table">
            <thead>
              <tr>
                <th className="w-[220px]">รายการ (Parameter)</th>
                <th className="w-[220px]">ค่ามาตรฐาน (Spec)</th>
                <th>รายละเอียดการทำงาน (Rule)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="erp-label-cell">ความจุรถบรรทุก 1 คัน</td>
                <td className="font-mono font-bold">
                  {TRUCK_FLOOR_BAYS} Bays × {TRUCK_PALLET_TIERS} Tiers ={' '}
                  {TRUCK_MAX_PALLETS} Pallets
                </td>
                <td>
                  จัดวางบนพื้นรถ 2 แถว × 5 ตำแหน่ง (10 Bays) ซ้อนพาเลทได้ 2 ชั้น (Tier 1 ชั้นล่าง, Tier 2 ชั้นบน) โดย Tier 1 จะวางพาเลทฐานแข็งแรง (TP-Box / Mixed) ก่อนเสมอ และ Tier 2 จะไม่วางลอยเหนือช่องว่าง
                </td>
              </tr>
              <tr>
                <td className="erp-label-cell">พื้นที่หน้าตัดพาเลท (W × L)</td>
                <td className="font-mono font-bold">
                  {PALLET_WIDTH.toFixed(2)} m × {PALLET_LENGTH.toFixed(2)} m
                </td>
                <td>
                  Strict Boundary — กล่องทุกใบต้องอยู่ภายในขอบ 1.10 × 1.20 ม. ห้ามวางล้นขอบพาเลทและห้ามซ้อนทับกันในชั้นเดียวกัน
                </td>
              </tr>
              <tr>
                <td className="erp-label-cell">ความสูงรวมและฐานพาเลท</td>
                <td className="font-mono font-bold">
                  Max {PALLET_MAX_TOTAL_HEIGHT.toFixed(2)} m (Base{' '}
                  {PALLET_BASE_HEIGHT.toFixed(2)} m / Net{' '}
                  {PALLET_NET_HEIGHT.toFixed(2)} m)
                </td>
                <td>
                  หักความสูงฐานพาเลท 0.13 ม. เหลือความสูงจัดเรียงสินค้าสุทธิสูงสุดไม่เกิน 1.10 ม.
                </td>
              </tr>
              <tr>
                <td className="erp-label-cell">การหมุนกล่อง &amp; ทิศทางป้าย</td>
                <td className="font-mono font-bold">
                  2D Rotation (0° / 90°) + Outward Label
                </td>
                <td>
                  อนุญาตให้หมุนเฉพาะแนวระนาบ X–Y เพื่อเพิ่มจำนวนต่อชั้น <strong>ห้ามหมุนแกนความสูง (H)</strong> และกล่องทุกใบต้องวางชิดขอบด้านนอกของพาเลท (front/back/left/right) เพื่อให้สแกนบาร์โค้ดได้จากภายนอก 100%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. All 7 Standard Container Types (Pure 3D Swatches — No Factory Photos) */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header flex items-center gap-2">
          <Layers className="h-4 w-4 text-[#1a5eb8]" />
          <span>2. ประเภทกล่องมาตรฐาน 7 ชนิดและกฎการซ้อนทับ (7 Container Types)</span>
        </div>
        <div className="overflow-x-auto p-3">
          <table className="erp-table min-w-[780px]">
            <thead>
              <tr>
                <th>รหัส (Code)</th>
                <th>สีและโมเดล 3D</th>
                <th>ชื่อประเภทกล่อง</th>
                <th>ขนาดมาตรฐาน (m)</th>
                <th>กฎการซ้อนทับ (Stacking Rule)</th>
              </tr>
            </thead>
            <tbody>
              {BOX_CATEGORIES.map((cat) => {
                const meta = BOX_CATEGORY_META[cat];
                const app = DEFAULT_CATEGORY_APPEARANCES[cat];
                const isBase = isStackableBase(cat);
                return (
                  <tr key={cat}>
                    <td>
                      <span
                        className={`inline-block rounded-[2px] border px-2 py-0.5 font-mono text-[11px] font-bold ${meta.badgeClass}`}
                      >
                        {meta.shortLabel}
                      </span>
                    </td>
                    <td>
                      <div className="flex items-center gap-1.5 font-mono text-[11px]">
                        <span
                          className="inline-block h-4 w-4 rounded-[2px] border border-black/25"
                          style={{ backgroundColor: app.primaryColor }}
                        />
                        {app.rimColor && (
                          <span
                            className="inline-block h-4 w-2 rounded-[1px] border border-black/25"
                            style={{ backgroundColor: app.rimColor }}
                          />
                        )}
                        {app.secondaryColor && (
                          <span
                            className="inline-block h-4 w-2 rounded-[1px] border border-black/25"
                            style={{ backgroundColor: app.secondaryColor }}
                          />
                        )}
                        <span className="text-slate-600">{app.visualModel}</span>
                      </div>
                    </td>
                    <td className="font-semibold text-slate-900">
                      {meta.labelTh}
                    </td>
                    <td className="font-mono text-[11.5px]">
                      {STANDARD_DIMS_LABEL[cat]}
                    </td>
                    <td>
                      <span
                        className={`inline-block rounded-[2px] px-2 py-0.5 text-[11px] font-bold ${
                          isBase
                            ? 'bg-slate-200 text-slate-900'
                            : 'bg-amber-100 text-amber-950'
                        }`}
                      >
                        {meta.stackingRuleTh}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Utilization Formula & <90% Smart Recommendation Engine */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-700" />
          <span>
            3. สูตรคำนวณการใช้พื้นที่และระบบแนะนำอัตโนมัติ (&lt;{' '}
            {UTILIZATION_THRESHOLD}% Smart Alert)
          </span>
        </div>
        <div className="space-y-2 p-3 text-xs text-slate-700">
          <div className="rounded-[2px] border border-[#b8cce4] bg-[#f8fbff] p-2.5 font-mono text-[11.5px] text-[#103463]">
            Overall Utilization (%) = (Pallet Slot Fill % × 0.65) + (Avg Pallet
            Height Fill % × 0.35)
          </div>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              เมื่อค่าการใช้พื้นที่ต่ำกว่า <strong>{UTILIZATION_THRESHOLD}%</strong>{' '}
              ระบบจะแจ้งเตือนที่หน้า <strong>[MR0101] Load Summary &amp; Alert</strong>{' '}
              พร้อมจำลองการดึงออเดอร์จาก <strong>รอบจัดส่งถัดไป (Next Cycle)</strong>{' '}
              มาปิดช่องว่างโดย <strong>ไม่เพิ่มจำนวนรถบรรทุก</strong>
            </li>
            <li>
              ผู้ใช้งานสามารถกด <strong>Preview</strong> เพื่อดูผลลัพธ์ 3D/2D ล่วงหน้า, กด{' '}
              <strong>Apply Recommendations</strong> เพื่อดึงสินค้าจริง (กล่องที่ถูกดึงจะถูกไฮไลต์เป็น Next Cycle), และกด{' '}
              <strong>Undo</strong> เพื่อคืนค่าได้ทันที
            </li>
          </ul>
        </div>
      </div>

      {/* 4. Menu Map & Excel/CSV Guide */}
      <div className="erp-panel overflow-hidden">
        <div className="erp-panel-header flex items-center gap-2">
          <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
          <span>4. เมนูระบบและรูปแบบไฟล์ Excel / CSV (Order Data &amp; Box Master)</span>
        </div>
        <div className="space-y-3 p-3 text-xs">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <div className="rounded-[2px] border border-[#b8cce4] bg-[#f8fbff] p-2.5">
              <div className="flex items-center gap-1.5 font-bold text-[#153e75]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#1a5eb8]" />
                <span>เมนูหลัก (ERP Navigation)</span>
              </div>
              <ul className="mt-1.5 space-y-1 text-slate-700">
                <li>
                  <strong className="font-mono">[MR0101]</strong> สรุป KPI, Smart
                  Alert &lt;90% และสลับสถานการณ์ตัวอย่าง
                </li>
                <li>
                  <strong className="font-mono">[MR0102]</strong> จำลองรถ 3 มิติ
                  (10 Bays × 2 Tiers) + ผัง 2 มิติ + ตรวจสอบชั้นวางพาเลท 3D/2D
                </li>
                <li>
                  <strong className="font-mono">[MM0201]</strong> จัดการ Master
                  กล่อง (เพิ่ม/แก้ไข/อัปโหลด Excel-CSV/ดูกล่อง 3D ตามสัดส่วนจริง)
                </li>
                <li>
                  <strong className="font-mono">[MM0202]</strong> จัดการรายการ
                  Order / SKU (เลือกขนาดอัตโนมัติจาก Master กล่องได้)
                </li>
                <li>
                  <strong className="font-mono">[MM0203]</strong> ปรับแต่งสี รูปทรง
                  พื้นผิว 3D และอัปโหลดรูปภาพส่วนตัว
                </li>
                <li>
                  <strong className="font-mono">[IO0301]</strong> นำเข้า/ส่งออกไฟล์
                  Excel (.xlsx/.xls) และ CSV สำหรับ Order และ Master กล่อง
                </li>
              </ul>
            </div>

            <div className="rounded-[2px] border border-[#b8cce4] bg-[#f8fbff] p-2.5">
              <div className="font-bold text-[#153e75]">
                ข้อควรรู้สำหรับการอัปโหลด Excel / CSV
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700">
                <li>
                  ขนาดกว้าง × ยาว × สูง ต้องระบุเป็น <strong>เมตร (m)</strong>{' '}
                  ในช่วง 0.05 – 2.00 ม. (ห้ามระบุเป็นเซนติเมตร)
                </li>
                <li>
                  รหัสประเภทกล่องรองรับทั้ง <code>TP-Box</code> /{' '}
                  <code>BLACK</code> และ <code>CB1</code>, <code>FB1</code>,{' '}
                  <code>FC1</code>, <code>FV1</code>, <code>FZ1</code>,{' '}
                  <code>SN1</code>
                </li>
                <li>
                  ในไฟล์ Order หากใส่คอลัมน์ <code>BoxCode</code> ที่ตรงกับ{' '}
                  <strong>[MM0201] Master กล่อง</strong> ระบบสามารถดึงประเภทและขนาด{' '}
                  W×L×H ให้อัตโนมัติแม้เว้นว่าง
                </li>
              </ul>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <div>
              <div className="mb-1 font-bold text-[#153e75]">
                Order_Data Columns ({EXCEL_UPLOAD_SPEC.length})
              </div>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Column</th>
                    <th>Required</th>
                    <th>Example</th>
                  </tr>
                </thead>
                <tbody>
                  {EXCEL_UPLOAD_SPEC.map((s) => (
                    <tr key={s.column}>
                      <td className="font-mono font-bold">{s.column}</td>
                      <td>{s.required ? 'Yes' : 'Optional'}</td>
                      <td className="font-mono">{s.example}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <div className="mb-1 font-bold text-[#153e75]">
                Box_Master Columns ({BOX_MASTER_EXCEL_SPEC.length})
              </div>
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Column</th>
                    <th>Required</th>
                    <th>Example</th>
                  </tr>
                </thead>
                <tbody>
                  {BOX_MASTER_EXCEL_SPEC.map((s) => (
                    <tr key={s.column}>
                      <td className="font-mono font-bold">{s.column}</td>
                      <td>{s.required ? 'Yes' : 'Optional'}</td>
                      <td className="font-mono">{s.example}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
