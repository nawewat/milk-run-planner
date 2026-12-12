import { MAX_DIM_M, MIN_DIM_M, validBinTime, validBoxQuantity, validOrderDate } from './orderValidation';
import * as XLSX from 'xlsx';
import { DEFAULT_BOX_MASTERS, type BoxMasterRecord } from '../types/boxMaster';
import { DEFAULT_FG_MASTERS, type FgMasterRecord } from '../types/fgMaster';
import type { LabelEdge, MilkRunPlanResult, OrderRow } from '../types/milkrun';

function normalizeTagSide(raw: unknown): LabelEdge | undefined {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'front' || s === 'หน้า') return 'front';
  if (s === 'back' || s === 'หลัง') return 'back';
  if (s === 'left' || s === 'ซ้าย') return 'left';
  if (s === 'right' || s === 'ขวา') return 'right';
  return undefined;
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_\-()/.[\]]+/g, '');
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || String(value).trim() === '';
}

function parseNumber(raw: unknown): number {
  if (typeof raw === 'number') {
    return raw;
  }
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (text.includes(',') && !/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text)) {
      return Number.NaN;
    }
    return text ? Number(text.replace(/,/g, '')) : Number.NaN;
  }
  return Number.NaN;
}

function parseBooleanCell(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  const text = String(raw ?? '').trim().toLowerCase();
  if (!text) return fallback;
  if (['true', 'yes', 'y', '1', 'ใช่', 'ห้าม', 'no-stack', 'nostack'].includes(text)) {
    return true;
  }
  if (['false', 'no', 'n', '0', 'ไม่', 'ได้', 'stackable'].includes(text)) {
    return false;
  }
  return fallback;
}

/**
 * Normalize Excel Bin Time cells: supports "08:00", "8:00", Excel time serial fractions
 * (e.g. 0.333333 -> "08:00"), and general string labels.
 */
function parseBinTimeCell(raw: unknown): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw >= 0 && raw < 1) {
      const totalMinutes = Math.round(raw * 24 * 60);
      const hh = Math.floor(totalMinutes / 60) % 24;
      const mm = totalMinutes % 60;
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
    return String(raw).trim();
  }
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const match = text.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?$/);
  if (match) {
    const hh = String(Number(match[1])).padStart(2, '0');
    const mm = match[2];
    return `${hh}:${mm}`;
  }
  return text;
}

function validateDimensionMeters(
  val: number,
  label: string,
  rowNum: number,
): string | null {
  if (!Number.isFinite(val) || val <= 0) {
    return `Row ${rowNum}: ${label} must be > 0 (meters)`;
  }
  if (val > 5) {
    return `Row ${rowNum}: ${label} = ${val} looks like cm; please enter meters (e.g. ${(val / 100).toFixed(2)})`;
  }
  if (val < MIN_DIM_M || val > MAX_DIM_M) {
    return `Row ${rowNum}: ${label} = ${val} m out of range (${MIN_DIM_M}–${MAX_DIM_M} m)`;
  }
  return null;
}

function escapeCsvCell(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function triggerCsvDownload(csvText: string, fileName: string): void {
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function normalizeOptionalHexColor(raw: unknown): string | undefined {
  const text = String(raw ?? '').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(text)) {
    return text;
  }
  return undefined;
}

function normalizeHexColor(raw: unknown, fallback: string): string {
  return normalizeOptionalHexColor(raw) ?? fallback;
}

function defaultColorForType(boxType: string): string {
  const upper = boxType.trim().toUpperCase();
  if (upper === 'TP-BOX' || upper === 'TPBOX' || upper === 'BLACK') return '#3f434a';
  if (upper === 'CB1') return '#b98b4f';
  return '#6366f1';
}

// ---------------------------------------------------------------------------
// 1. Order Excel / CSV Import & Export
// ---------------------------------------------------------------------------

const ORDER_HEADER_MAP: Record<string, string> = {
  orderid: 'Order ID',
  templaterow: 'Template Row',
  supplier: 'Supplier',
  date: 'Date',
  'วันที่': 'Date',
  fgcode: 'FG Code',
  fg: 'FG Code',
  partno: 'FG Code',
  sku: 'FG Code',
  'รหัสfg': 'FG Code',
  'รหัสสินค้า': 'FG Code',
  partname: 'Part Name',
  name: 'Part Name',
  description: 'Part Name',
  'ชื่อชิ้นส่วน': 'Part Name',
  'ชื่อสินค้า': 'Part Name',
  qtybox: 'Qty_Box',
  qty: 'Qty_Box',
  quantity: 'Qty_Box',
  boxes: 'Qty_Box',
  'จำนวน': 'Qty_Box',
  'จำนวนกล่อง': 'Qty_Box',
  bintime: 'Bin Time',
  round: 'Bin Time',
  time: 'Bin Time',
  'รอบเวลา': 'Bin Time',
  'รอบจัดส่ง': 'Bin Time',
  deliverypoint: 'Delivery Point',
  delivery: 'Delivery Point',
  dock: 'Delivery Point',
  drop: 'Delivery Point',
  point: 'Delivery Point',
  'จุดส่ง': 'Delivery Point',
  boxno: 'Box No.',
  boxcode: 'Box No.',
  'รหัสกล่อง': 'Box No.',
  boxtype: 'Box Type',
  containertype: 'Box Type',
  category: 'Box Type',
  'ประเภทกล่อง': 'Box Type',
  widthm: 'Width_m',
  width: 'Width_m',
  w: 'Width_m',
  'กว้าง': 'Width_m',
  lengthm: 'Length_m',
  length: 'Length_m',
  l: 'Length_m',
  'ยาว': 'Length_m',
  heightm: 'Height_m',
  height: 'Height_m',
  h: 'Height_m',
  'สูง': 'Height_m',
};

export async function parseOrderExcelOrCsv(
  file: File,
): Promise<{ orders: OrderRow[]; errors: string[]; fileName: string; suppliers?: Record<string, string> }> {
  const errors: string[] = [];
  const orders: OrderRow[] = [];

  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array', raw: true });
    const firstSheet = workbook.Sheets.Orders ? 'Orders' : workbook.SheetNames[0];
    if (!firstSheet) {
      return { orders: [], errors: ['No worksheet found in file'], fileName: file.name };
    }

    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[firstSheet],
      { defval: '' },
    );

    if (rawRows.length === 0) {
      return { orders: [], errors: ['Empty worksheet'], fileName: file.name };
    }

    const keyMap = new Map<string, string>();
    for (const rawKey of Object.keys(rawRows[0])) {
      const canonical = ORDER_HEADER_MAP[normalizeHeaderKey(rawKey)];
      if (canonical && !keyMap.has(canonical)) {
        keyMap.set(canonical, rawKey);
      }
    }

    const missing = ['FG Code', 'Qty_Box', 'Bin Time'].filter((c) => !keyMap.has(c));
    if (missing.length > 0) {
      return {
        orders: [],
        errors: [`Missing required columns: ${missing.join(', ')}`],
        fileName: file.name,
      };
    }

    const getCell = (row: Record<string, unknown>, col: string): unknown => {
      const k = keyMap.get(col);
      return k !== undefined ? row[k] : '';
    };

    const ids = new Set<string>();
    const suppliers: Record<string, string> = Object.create(null);
    rawRows.forEach((row, idx) => {
      const rowNum = Number(row.__rowNum__ ?? idx + 1) + 1;
      if (Object.values(row).every((v) => isBlank(v))) return;

      if (String(getCell(row, 'Template Row')).trim().toUpperCase() === 'YES' &&
        ['Qty_Box', 'Date', 'Bin Time', 'Order ID', 'Box No.', 'Box Type', 'Width_m', 'Length_m', 'Height_m']
          .every((column) => isBlank(getCell(row, column)))) return;

      const id = String(getCell(row, 'Order ID') ?? '').trim() || crypto.randomUUID();
      const dateCell = getCell(row, 'Date');
      const excelDate = typeof dateCell === 'number'
        ? XLSX.SSF.parse_date_code(dateCell, { date1904: workbook.Workbook?.WBProps?.date1904 })
        : null;
      const date = excelDate
        ? [String(excelDate.y).padStart(4, '0'), String(excelDate.m).padStart(2, '0'), String(excelDate.d).padStart(2, '0')].join('-')
        : String(dateCell ?? '').trim();
      const fgCode = String(getCell(row, 'FG Code') ?? '').trim();
      const partName = String(getCell(row, 'Part Name') ?? '').trim();
      const qtyRaw = parseNumber(getCell(row, 'Qty_Box'));
      const binTime = parseBinTimeCell(getCell(row, 'Bin Time'));
      const deliveryPoint =
        String(getCell(row, 'Delivery Point') ?? '').trim();

      const boxNoOverride = String(getCell(row, 'Box No.') ?? '').trim() || undefined;
      const boxTypeOverride = String(getCell(row, 'Box Type') ?? '').trim() || undefined;

      const rawW = getCell(row, 'Width_m');
      const rawL = getCell(row, 'Length_m');
      const rawH = getCell(row, 'Height_m');

      const rowErrors: string[] = [];

      if (!fgCode) rowErrors.push(`Row ${rowNum}: FG Code is required`);
      if (!validBoxQuantity(qtyRaw)) {
        rowErrors.push(`Row ${rowNum}: Qty_Box must be an integer >= 1`);
      }
      if (!validBinTime(binTime)) rowErrors.push(`Row ${rowNum}: Bin Time must be HH:mm (00:00–23:59)`);
      if (date && !validOrderDate(date)) rowErrors.push(`Row ${rowNum}: Date must be a valid YYYY-MM-DD`);
      if (!deliveryPoint) rowErrors.push(`Row ${rowNum}: Delivery Point is required`);
      if (ids.has(id)) rowErrors.push(`Row ${rowNum}: Order ID "${id}" is duplicated`);
      ids.add(id);

      let widthOverride: number | undefined;
      let lengthOverride: number | undefined;
      let heightOverride: number | undefined;

      if (!isBlank(rawW)) {
        const w = parseNumber(rawW);
        const err = validateDimensionMeters(w, 'Width_m', rowNum);
        if (err) rowErrors.push(err);
        else widthOverride = w;
      }
      if (!isBlank(rawL)) {
        const l = parseNumber(rawL);
        const err = validateDimensionMeters(l, 'Length_m', rowNum);
        if (err) rowErrors.push(err);
        else lengthOverride = l;
      }
      if (!isBlank(rawH)) {
        const h = parseNumber(rawH);
        const err = validateDimensionMeters(h, 'Height_m', rowNum);
        if (err) rowErrors.push(err);
        else heightOverride = h;
      }

      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
        return;
      }

      const supplier = String(getCell(row, 'Supplier') ?? '').trim();
      if (supplier) suppliers[id] = supplier;
      orders.push({
        id,
        date: date || undefined,
        fgCode,
        partName,
        qtyBox: qtyRaw,
        binTime,
        deliveryPoint,
        boxNoOverride,
        boxTypeOverride,
        widthOverride,
        lengthOverride,
        heightOverride,
      });
    });

    if (orders.length === 0 && errors.length === 0) {
      errors.push('No valid order rows found');
    }

    return { orders, errors, fileName: file.name, suppliers };
  } catch (err: unknown) {
    return {
      orders: [],
      errors: [err instanceof Error ? err.message : 'Failed to read Excel/CSV file'],
      fileName: file.name,
    };
  }
}

export type TemplateDock = '7D' | '7E';

export function createMasterOrderTemplate(
  fgMasters: FgMasterRecord[],
  boxMasters: BoxMasterRecord[],
  dock: TemplateDock,
) {
  const workbook = XLSX.utils.book_new();
  const rows = masterOrderRows(fgMasters, boxMasters, dock);
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows, {
    header: Object.keys(masterOrderRows([], [], dock)[0]),
  }), 'Orders');
  appendMasterSheets(workbook, fgMasters, boxMasters);
  return workbook;
}

export function downloadOrderExcelTemplate(
  fgMasters: FgMasterRecord[],
  boxMasters: BoxMasterRecord[],
  dock: TemplateDock,
): void {
  XLSX.writeFile(createMasterOrderTemplate(fgMasters, boxMasters, dock), `MilkRun_Order_Template_${dock}.xlsx`);
}

function appendMasterSheets(wb: XLSX.WorkBook, fgMasters: FgMasterRecord[], boxMasters: BoxMasterRecord[]) {
  const fgRows = fgMasters.map((f) => ({
    'FG Code': f.fgCode,
    'Part Name': f.partName,
    Supplier: f.supplier,
    'Box No.': f.boxNo,
  }));
  const fgSheet = XLSX.utils.json_to_sheet(fgRows);
  fgSheet['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 14 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, fgSheet, 'FG_Master');

  const boxRows = boxMasters.map((b) => ({
    'Box No.': b.boxNo,
    'Box Name': b.boxName ?? '',
    'Box Type': b.boxType,
    Width_m: b.width,
    Length_m: b.length,
    Height_m: b.height,
    Color: b.color,
    Rim_Color: b.rimColor ?? '',
    Base_Color: b.baseColor ?? '',
    Tag_Side: b.tagSide ?? 'front',
    No_Pallet_Stack: b.noPalletStack ? 'TRUE' : 'FALSE',
    Box_Stackable: b.boxStackable ? 'TRUE' : 'FALSE',
  }));
  const boxSheet = XLSX.utils.json_to_sheet(boxRows);
  boxSheet['!cols'] = [
    { wch: 11 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 11 },
    { wch: 11 },
    { wch: 16 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, boxSheet, 'Box_Master');

}

function orderFileRow(order: OrderRow, supplier = '') {
  return {
    'Order ID': order.id,
    Date: order.date ?? '',
    'FG Code': order.fgCode,
    'Part Name': order.partName,
    Supplier: supplier,
    Qty_Box: order.qtyBox,
    'Bin Time': order.binTime,
    'Delivery Point': order.deliveryPoint ?? '7D',
    'Box No.': order.boxNoOverride ?? '',
    'Box Type': order.boxTypeOverride ?? '',
    Width_m: order.widthOverride ?? '',
    Length_m: order.lengthOverride ?? '',
    Height_m: order.heightOverride ?? '',
  };
}

function masterOrderRows(
  fgMasters: FgMasterRecord[],
  boxMasters: BoxMasterRecord[],
  dock: TemplateDock,
) {
  const boxes = new Map(boxMasters.map((box) => [box.boxNo.trim().toUpperCase(), box]));
  const source = fgMasters.length ? fgMasters : [{ fgCode: '', partName: '', supplier: '', boxNo: '' }];
  return source.map((fg) => {
    const box = boxes.get(fg.boxNo.trim().toUpperCase());
    return {
      ...orderFileRow({ id: '', fgCode: fg.fgCode, partName: fg.partName, qtyBox: 0, binTime: '', deliveryPoint: dock }, fg.supplier),
      Qty_Box: '',
      'Master Box No.': fg.boxNo,
      'Master Box Type': box?.boxType ?? '',
      'Master Width_m': box?.width ?? '',
      'Master Length_m': box?.length ?? '',
      'Master Height_m': box?.height ?? '',
      'Template Row': 'YES',
    };
  });
}

function downloadOrderRowsCsv(rows: Array<Record<string, string | number>>, filename: string) {
  const headers = Object.keys(rows[0] ?? orderFileRow({ id: '', fgCode: '', partName: '', qtyBox: 0, binTime: '' }));
  const body = rows.map((row) => headers.map((header) => escapeCsvCell(row[header])).join(','));
  triggerCsvDownload([headers.join(','), ...body].join('\r\n'), filename);
}

export function downloadOrderCsvTemplate(
  fgMasters: FgMasterRecord[],
  boxMasters: BoxMasterRecord[],
  dock: TemplateDock,
): void {
  downloadOrderRowsCsv(masterOrderRows(fgMasters, boxMasters, dock), `MilkRun_Order_Template_${dock}.csv`);
}

export function exportOrdersToCsv(orders: OrderRow[], suppliers: Map<string, string>): void {
  downloadOrderRowsCsv(orders.map((order) => orderFileRow(order, suppliers.get(order.id))), 'MilkRun_Orders.csv');
}

export function exportPlanToExcel(
  orders: OrderRow[],
  plan: MilkRunPlanResult,
  fgMasters: FgMasterRecord[],
  boxMasters: BoxMasterRecord[],
): void {
  const wb = XLSX.utils.book_new();

  // Build supplier lookup from placed boxes and unplaced orders
  const supplierByOrderId = new Map<string, string>();
  const supplierByFgCode = new Map<string, string>();
  for (const round of plan.rounds) {
    for (const pallet of round.pallets) {
      for (const layer of pallet.layers) {
        for (const box of layer.boxes) {
          if (box.supplier) {
            supplierByOrderId.set(box.orderId, box.supplier);
            supplierByFgCode.set(box.fgCode.toUpperCase(), box.supplier);
          }
        }
      }
    }
  }
  for (const u of plan.unplacedOrders) {
    if (u.order.supplier) {
      supplierByOrderId.set(u.order.id, u.order.supplier);
      supplierByFgCode.set(u.order.fgCode.toUpperCase(), u.order.supplier);
    }
  }

  const orderRows = orders.map((order) => orderFileRow(order,
    supplierByOrderId.get(order.id) ?? supplierByFgCode.get(order.fgCode.trim().toUpperCase())));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(orderRows), 'Orders');

  const roundRows = plan.rounds.map((r) => ({
    Date: r.date ?? '',
    'Bin Time': r.binTime,
    Vehicle: plan.settings.vehicleName ?? r.vehicleType.toUpperCase(),
    Suppliers: r.suppliers.join(', '),
    'Trucks Used': r.trucksUsed,
    'Extra Truck': r.extraTruckRecommended ? 'YES' : 'NO',
    Pallets: r.vehicleType === '4w' ? r.totalPallets : r.pallets.filter(load => !load.isFloorZone).length,
    Capacity: r.truckCapacityPallets,
    'Slot %': Number(r.palletSlotUtilizationPct.toFixed(1)),
    'Avg Height %': Number(r.avgPalletHeightUtilizationPct.toFixed(1)),
    'Overall %': Number(r.overallUtilizationPct.toFixed(1)),
    'Pulled From Next': r.pulledFromNext.reduce((sum, m) => sum + m.qtyBox, 0),
    'Spilled To Next': r.spilledToNext.reduce((sum, m) => sum + m.qtyBox, 0),
    ...(r.pallets.some(load => load.isFloorZone && load.primaryBoxType === 'Rack')
      ? { 'Rack Floor Loads': r.pallets.filter(load => load.isFloorZone && load.primaryBoxType === 'Rack').length }
      : {}),
  }));
  const roundSheet = XLSX.utils.json_to_sheet(roundRows);
  roundSheet['!cols'] = [
    { wch: 11 },
    { wch: 9 },
    { wch: 22 },
    { wch: 12 },
    { wch: 12 },
    { wch: 9 },
    { wch: 10 },
    { wch: 9 },
    { wch: 13 },
    { wch: 11 },
    { wch: 16 },
    { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, roundSheet, 'BinTime_Summary');

  const palletRows = plan.rounds.flatMap((round) =>
    round.pallets.map((p) => ({
      Date: round.date ?? '',
      'Bin Time': p.binTime,
      'Delivery Point': p.deliveryPoint,
      'Truck #': p.truckNumber,
      'Pallet #': p.isFloorZone && p.primaryBoxType === 'Rack' ? '' : p.palletNumber,
      Bay: p.bayNumber,
      Tier: p.tier,
      Supplier: p.suppliers.join(', '),
      'Primary Type': p.primaryBoxType,
      'Mixed Remainder': p.isMixedRemainder ? 'YES' : 'NO',
      'No Pallet Stack': p.noPalletStack ? 'YES' : 'NO',
      Layers: p.layers.length,
      Boxes: p.boxCount,
      'Used H (m)': Number(p.usedHeight.toFixed(2)),
      'Total H (m)': Number(p.totalHeightWithBase.toFixed(2)),
      'Height %': Number(p.heightUtilizationPct.toFixed(1)),
      'Volume %': Number(p.volumeUtilizationPct.toFixed(1)),
      'Moved Items': p.hasMovedItems ? 'YES' : 'NO',
      'Uneven Support Layers': p.layers.filter((layer) => layer.unevenSupport).map((layer) => layer.layerIndex + 1).join(', '),
    })),
  );
  const palletSheet = XLSX.utils.json_to_sheet(palletRows);
  palletSheet['!cols'] = [
    { wch: 11 },
    { wch: 9 },
    { wch: 9 },
    { wch: 7 },
    { wch: 7 },
    { wch: 20 },
    { wch: 14 },
    { wch: 15 },
    { wch: 15 },
    { wch: 8 },
    { wch: 8 },
    { wch: 11 },
    { wch: 11 },
    { wch: 10 },
    { wch: 10 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, palletSheet, 'Pallet_Detail');

  appendMasterSheets(wb, fgMasters, boxMasters);
  XLSX.writeFile(wb, 'MilkRun_LoadPlan.xlsx');
}

// ---------------------------------------------------------------------------
// 2. FG Master Excel / CSV Import & Export
// ---------------------------------------------------------------------------

const FG_HEADER_MAP: Record<string, string> = {
  fgcode: 'FG Code',
  fg: 'FG Code',
  partno: 'FG Code',
  sku: 'FG Code',
  'รหัสfg': 'FG Code',
  'รหัสสินค้า': 'FG Code',
  partname: 'Part Name',
  name: 'Part Name',
  description: 'Part Name',
  'ชื่อชิ้นส่วน': 'Part Name',
  'ชื่อสินค้า': 'Part Name',
  supplier: 'Supplier',
  vendor: 'Supplier',
  suppliercode: 'Supplier',
  'ซัพพลายเออร์': 'Supplier',
  'ผู้ขาย': 'Supplier',
  'ผู้ผลิต': 'Supplier',
  boxno: 'Box No.',
  boxcode: 'Box No.',
  'รหัสกล่อง': 'Box No.',
};

export async function parseFgMasterExcelOrCsv(
  file: File,
): Promise<{ records: FgMasterRecord[]; errors: string[]; fileName: string }> {
  const errors: string[] = [];
  const records: FgMasterRecord[] = [];

  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array', raw: true });
    const firstSheet = workbook.Sheets.FG_Master ? 'FG_Master'
      : workbook.Sheets.FG_Reference ? 'FG_Reference' : workbook.SheetNames[0];
    if (!firstSheet) {
      return { records: [], errors: ['No worksheet found'], fileName: file.name };
    }

    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[firstSheet],
      { defval: '' },
    );

    if (rawRows.length === 0) {
      return { records: [], errors: ['Empty worksheet'], fileName: file.name };
    }

    const keyMap = new Map<string, string>();
    for (const rawKey of Object.keys(rawRows[0])) {
      const canonical = FG_HEADER_MAP[normalizeHeaderKey(rawKey)];
      if (canonical && !keyMap.has(canonical)) {
        keyMap.set(canonical, rawKey);
      }
    }

    const missing = ['FG Code', 'Box No.'].filter((c) => !keyMap.has(c));
    if (missing.length > 0) {
      return {
        records: [],
        errors: [`Missing required columns: ${missing.join(', ')}`],
        fileName: file.name,
      };
    }

    const getCell = (row: Record<string, unknown>, col: string): unknown => {
      const k = keyMap.get(col);
      return k !== undefined ? row[k] : '';
    };

    const ts = Date.now();
    rawRows.forEach((row, idx) => {
      const rowNum = idx + 2;
      if (Object.values(row).every((v) => isBlank(v))) return;

      const fgCode = String(getCell(row, 'FG Code') ?? '').trim();
      const partName = String(getCell(row, 'Part Name') ?? '').trim();
      const supplier = String(getCell(row, 'Supplier') ?? '').trim() || 'General';
      const boxNo = String(getCell(row, 'Box No.') ?? '').trim();

      if (!fgCode) {
        errors.push(`Row ${rowNum}: FG Code is required`);
        return;
      }
      if (!boxNo) {
        errors.push(`Row ${rowNum}: Box No. is required`);
        return;
      }

      records.push({
        id: `fg-imp-${ts}-${idx + 1}`,
        fgCode,
        partName: partName || fgCode,
        supplier,
        boxNo,
      });
    });

    if (records.length === 0 && errors.length === 0) {
      errors.push('No valid FG Master rows found');
    }

    return { records, errors, fileName: file.name };
  } catch (err: unknown) {
    return {
      records: [],
      errors: [err instanceof Error ? err.message : 'Failed to read FG Master file'],
      fileName: file.name,
    };
  }
}

export function downloadFgMasterExcelTemplate(
  currentRecords?: FgMasterRecord[],
): void {
  const wb = XLSX.utils.book_new();
  const source =
    currentRecords && currentRecords.length > 0
      ? currentRecords
      : DEFAULT_FG_MASTERS;
  const rows = source.map((r) => ({
    'FG Code': r.fgCode,
    'Part Name': r.partName,
    Supplier: r.supplier,
    'Box No.': r.boxNo,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 30 }, { wch: 14 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, ws, 'FG_Master');
  XLSX.writeFile(wb, 'MilkRun_FG_Master_Template.xlsx');
}

export function exportFgMastersToExcel(records: FgMasterRecord[]): void {
  const wb = XLSX.utils.book_new();
  const rows = records.map((r) => ({
    'FG Code': r.fgCode,
    'Part Name': r.partName,
    Supplier: r.supplier,
    'Box No.': r.boxNo,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [{ wch: 12 }, { wch: 30 }, { wch: 14 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, ws, 'FG_Master');
  XLSX.writeFile(wb, 'MilkRun_FG_Master.xlsx');
}

// ---------------------------------------------------------------------------
// 3. Box Master Excel / CSV Import & Export
// ---------------------------------------------------------------------------

const BOX_HEADER_MAP: Record<string, string> = {
  boxno: 'Box No.',
  boxcode: 'Box No.',
  code: 'Box No.',
  'รหัสกล่อง': 'Box No.',
  boxname: 'Box Name',
  name: 'Box Name',
  model: 'Box Name',
  tpbox: 'Box Name',
  'ชื่อกล่อง': 'Box Name',
  'รุ่น': 'Box Name',
  boxtype: 'Box Type',
  containertype: 'Box Type',
  category: 'Box Type',
  type: 'Type',
  'ประเภทกล่อง': 'Box Type',
  'ประเภท': 'Type',
  widthm: 'Width_m',
  width: 'Width_m',
  w: 'Width_m',
  'กว้าง': 'Width_m',
  lengthm: 'Length_m',
  length: 'Length_m',
  l: 'Length_m',
  'ยาว': 'Length_m',
  heightm: 'Height_m',
  height: 'Height_m',
  h: 'Height_m',
  'สูง': 'Height_m',
  color: 'Color',
  primarycolor: 'Color',
  bodycolor: 'Color',
  'สี': 'Color',
  'สีตัวกล่อง': 'Color',
  rimcolor: 'Rim_Color',
  edgecolor: 'Rim_Color',
  'สีขอบ': 'Rim_Color',
  'สีขอบบน': 'Rim_Color',
  basecolor: 'Base_Color',
  'สีฐาน': 'Base_Color',
  'สีฐานล่าง': 'Base_Color',
  tagside: 'Tag_Side',
  labelside: 'Tag_Side',
  tag: 'Tag_Side',
  'ด้านติดtag': 'Tag_Side',
  'จุดติดtag': 'Tag_Side',
  nopalletstack: 'No_Pallet_Stack',
  nostack: 'No_Pallet_Stack',
  'ห้ามวางพาเลททับ': 'No_Pallet_Stack',
  boxstackable: 'Box_Stackable',
  stackable: 'Box_Stackable',
  'กล่องซ้อนชั้นได้': 'Box_Stackable',
};

export async function parseBoxMasterExcelOrCsv(
  file: File,
): Promise<{ records: BoxMasterRecord[]; errors: string[]; fileName: string }> {
  const errors: string[] = [];
  const records: BoxMasterRecord[] = [];

  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array', raw: true });
    const firstSheet = workbook.Sheets.Box_Master ? 'Box_Master'
      : workbook.Sheets.Box_Reference ? 'Box_Reference' : workbook.SheetNames[0];
    if (!firstSheet) {
      return { records: [], errors: ['No worksheet found'], fileName: file.name };
    }

    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      workbook.Sheets[firstSheet],
      { defval: '' },
    );

    if (rawRows.length === 0) {
      return { records: [], errors: ['Empty worksheet'], fileName: file.name };
    }

    const keyMap = new Map<string, string>();
    for (const rawKey of Object.keys(rawRows[0])) {
      const canonical = BOX_HEADER_MAP[normalizeHeaderKey(rawKey)];
      if (canonical && !keyMap.has(canonical)) {
        keyMap.set(canonical, rawKey);
      }
    }

    const missing = ['Box No.', 'Width_m', 'Length_m', 'Height_m'].filter(
      (c) => !keyMap.has(c),
    );
    if (!keyMap.has('Box Type') && !keyMap.has('Type')) {
      missing.push('Box Type');
    }
    if (missing.length > 0) {
      return {
        records: [],
        errors: [`Missing required columns: ${missing.join(', ')}`],
        fileName: file.name,
      };
    }

    const getCell = (row: Record<string, unknown>, col: string): unknown => {
      const k = keyMap.get(col);
      return k !== undefined ? row[k] : '';
    };

    const ts = Date.now();
    rawRows.forEach((row, idx) => {
      const rowNum = idx + 2;
      if (Object.values(row).every((v) => isBlank(v))) return;

      const boxNo = String(getCell(row, 'Box No.') ?? '').trim();
      const rawBoxName = String(getCell(row, 'Box Name') ?? '').trim();
      const rawBoxType = String(getCell(row, 'Box Type') ?? '').trim();
      const rawType = String(getCell(row, 'Type') ?? '').trim();
      // Support both:
      // A) Box No. | Box Name | Box Type (e.g. T-516 | TP-464 | TP-Box)
      // B) Box No. | Box Type | Type (e.g. T-516 | TP-464 | TP-Box)
      const boxType = rawType || rawBoxType;
      const boxName = rawBoxName || (rawType && rawBoxType ? rawBoxType : undefined);
      const w = parseNumber(getCell(row, 'Width_m'));
      const l = parseNumber(getCell(row, 'Length_m'));
      const h = parseNumber(getCell(row, 'Height_m'));

      const rowErrors: string[] = [];
      if (!boxNo) rowErrors.push(`Row ${rowNum}: Box No. is required`);
      if (!boxType) rowErrors.push(`Row ${rowNum}: Box Type is required`);

      const wErr = validateDimensionMeters(w, 'Width_m', rowNum);
      if (wErr) rowErrors.push(wErr);
      const lErr = validateDimensionMeters(l, 'Length_m', rowNum);
      if (lErr) rowErrors.push(lErr);
      const hErr = validateDimensionMeters(h, 'Height_m', rowNum);
      if (hErr) rowErrors.push(hErr);

      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
        return;
      }

      const defaultNoStack = boxType.toUpperCase() !== 'TP-BOX';
      const noPalletStack = parseBooleanCell(
        getCell(row, 'No_Pallet_Stack'),
        defaultNoStack,
      );
      const boxStackable = parseBooleanCell(getCell(row, 'Box_Stackable'), true);
      const color = normalizeHexColor(
        getCell(row, 'Color'),
        defaultColorForType(boxType),
      );
      const rimColor = normalizeOptionalHexColor(getCell(row, 'Rim_Color'));
      const baseColor = normalizeOptionalHexColor(getCell(row, 'Base_Color'));
      const tagSide = normalizeTagSide(getCell(row, 'Tag_Side'));

      records.push({
        id: `bm-imp-${ts}-${idx + 1}`,
        boxNo,
        ...(boxName ? { boxName } : {}),
        boxType,
        width: Math.round(w * 1000) / 1000,
        length: Math.round(l * 1000) / 1000,
        height: Math.round(h * 1000) / 1000,
        color,
        rimColor,
        baseColor,
        ...(tagSide ? { tagSide } : {}),
        noPalletStack,
        boxStackable,
      });
    });

    if (records.length === 0 && errors.length === 0) {
      errors.push('No valid Box Master rows found');
    }

    return { records, errors, fileName: file.name };
  } catch (err: unknown) {
    return {
      records: [],
      errors: [err instanceof Error ? err.message : 'Failed to read Box Master file'],
      fileName: file.name,
    };
  }
}

export function downloadBoxMasterExcelTemplate(
  currentRecords?: BoxMasterRecord[],
): void {
  const wb = XLSX.utils.book_new();
  const source =
    currentRecords && currentRecords.length > 0
      ? currentRecords
      : DEFAULT_BOX_MASTERS;
  const rows = source.map((b) => ({
    'Box No.': b.boxNo,
    'Box Name': b.boxName ?? '',
    'Box Type': b.boxType,
    Width_m: b.width,
    Length_m: b.length,
    Height_m: b.height,
    Color: b.color,
    Rim_Color: b.rimColor ?? '',
    Base_Color: b.baseColor ?? '',
    Tag_Side: b.tagSide ?? 'front',
    No_Pallet_Stack: b.noPalletStack ? 'TRUE' : 'FALSE',
    Box_Stackable: b.boxStackable ? 'TRUE' : 'FALSE',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 15 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 11 },
    { wch: 11 },
    { wch: 16 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Box_Master');
  XLSX.writeFile(wb, 'MilkRun_Box_Master_Template.xlsx');
}

export function exportBoxMastersToExcel(records: BoxMasterRecord[]): void {
  const wb = XLSX.utils.book_new();
  const rows = records.map((b) => ({
    'Box No.': b.boxNo,
    'Box Name': b.boxName ?? '',
    'Box Type': b.boxType,
    Width_m: b.width,
    Length_m: b.length,
    Height_m: b.height,
    Color: b.color,
    Rim_Color: b.rimColor ?? '',
    Base_Color: b.baseColor ?? '',
    Tag_Side: b.tagSide ?? 'front',
    No_Pallet_Stack: b.noPalletStack ? 'TRUE' : 'FALSE',
    Box_Stackable: b.boxStackable ? 'TRUE' : 'FALSE',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 15 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 11 },
    { wch: 11 },
    { wch: 16 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Box_Master');
  XLSX.writeFile(wb, 'MilkRun_Box_Master.xlsx');
}
