import * as XLSX from 'xlsx';
import type { BoxCategory, BoxItem, DeliveryCycle, LoadPlanResult } from '../types/milkrun';
import {
  DEFAULT_CATEGORY_APPEARANCES,
  type BoxVisualModel,
} from '../types/appearance';
import { DEFAULT_BOX_MASTERS, type BoxMasterRecord } from '../types/boxMaster';

export interface ExcelColumnSpec {
  column: string;
  headerAliases: readonly string[];
  labelTh: string;
  required: boolean;
  allowedValues: string;
  example: string;
}

export const EXCEL_UPLOAD_SPEC: readonly ExcelColumnSpec[] = [
  {
    column: 'SKU',
    headerAliases: ['SKU', 'รหัสสินค้า', 'PartNo', 'ItemCode', 'Code'],
    labelTh: 'รหัสสินค้า / Part No.',
    required: true,
    allowedValues: 'ข้อความ (เช่น TP-A101, CB1-301)',
    example: 'TP-A101',
  },
  {
    column: 'Name',
    headerAliases: ['Name', 'ชื่อสินค้า', 'Description', 'ItemName'],
    labelTh: 'ชื่อสินค้า / รายละเอียด',
    required: false,
    allowedValues: 'ข้อความ (หากเว้นว่างจะใช้ SKU)',
    example: 'อะไหล่เครื่องยนต์มาตรฐาน',
  },
  {
    column: 'ContainerType',
    headerAliases: ['ContainerType', 'ประเภทกล่อง', 'Category', 'BoxType', 'Type'],
    labelTh: 'ประเภทกล่องบรรจุภัณฑ์',
    required: true,
    allowedValues: 'TP-Box (หรือ BLACK), CB1, FB1, FC1, FV1, FZ1, SN1 (เว้นได้หากระบุ BoxCode)',
    example: 'TP-Box',
  },
  {
    column: 'Width_m',
    headerAliases: ['Width_m', 'Width', 'กว้าง', 'W'],
    labelTh: 'ความกว้าง (เมตร)',
    required: true,
    allowedValues: 'ตัวเลข 0.05 – 2.00 เมตร (เว้นได้หากระบุ BoxCode ที่ตรง Master กล่อง)',
    example: '0.55',
  },
  {
    column: 'Length_m',
    headerAliases: ['Length_m', 'Length', 'ยาว', 'L'],
    labelTh: 'ความยาว (เมตร)',
    required: true,
    allowedValues: 'ตัวเลข 0.05 – 2.00 เมตร (เว้นได้หากระบุ BoxCode ที่ตรง Master กล่อง)',
    example: '0.40',
  },
  {
    column: 'Height_m',
    headerAliases: ['Height_m', 'Height', 'สูง', 'H'],
    labelTh: 'ความสูง (เมตร)',
    required: true,
    allowedValues: 'ตัวเลข 0.05 – 2.00 เมตร (แนวตั้ง ไม่หมุนแกน)',
    example: '0.25',
  },
  {
    column: 'Quantity',
    headerAliases: ['Quantity', 'Qty', 'จำนวน', 'จำนวนกล่อง'],
    labelTh: 'จำนวนกล่อง (ใบ)',
    required: true,
    allowedValues: 'จำนวนเต็มบวก >= 1',
    example: '24',
  },
  {
    column: 'Cycle',
    headerAliases: ['Cycle', 'รอบจัดส่ง', 'DeliveryCycle', 'รอบ'],
    labelTh: 'รอบจัดส่ง Milk Run',
    required: false,
    allowedValues: 'current (รอบปัจจุบัน/1) หรือ next (รอบถัดไป/2)',
    example: 'current',
  },
  {
    column: 'BoxCode',
    headerAliases: ['BoxCode', 'รหัสกล่อง', 'ContainerCode'],
    labelTh: 'รหัส Master กล่อง (เติมขนาดอัตโนมัติ)',
    required: false,
    allowedValues: 'รหัสใน Master กล่อง เช่น TP-Box-M, FB1, FZ1, SN1',
    example: 'TP-Box-M',
  },
] as const;

export const BOX_MASTER_EXCEL_SPEC: readonly ExcelColumnSpec[] = [
  {
    column: 'BoxCode',
    headerAliases: ['BoxCode', 'รหัสกล่อง', 'Code', 'ContainerCode'],
    labelTh: 'รหัสกล่อง (Box Code)',
    required: true,
    allowedValues: 'ข้อความไม่ซ้ำ เช่น TP-Box-M, CB1-M, FB1, FZ1, SN1',
    example: 'TP-Box-M',
  },
  {
    column: 'Category',
    headerAliases: ['Category', 'ContainerType', 'ประเภทกล่อง', 'Type'],
    labelTh: 'ประเภทกล่อง',
    required: true,
    allowedValues: 'TP-Box (หรือ BLACK), CB1, FB1, FC1, FV1, FZ1, SN1',
    example: 'TP-Box',
  },
  {
    column: 'Name',
    headerAliases: ['Name', 'ชื่อกล่อง', 'Description', 'ชื่อ'],
    labelTh: 'ชื่อกล่อง / รายละเอียด',
    required: false,
    allowedValues: 'ข้อความ (เว้นว่างจะใช้ BoxCode)',
    example: 'TP-Box ขนาดกลาง',
  },
  {
    column: 'Width_m',
    headerAliases: ['Width_m', 'Width', 'กว้าง', 'W'],
    labelTh: 'ความกว้าง (เมตร)',
    required: true,
    allowedValues: 'ตัวเลข 0.05 – 2.00 เมตร',
    example: '0.55',
  },
  {
    column: 'Length_m',
    headerAliases: ['Length_m', 'Length', 'ยาว', 'L'],
    labelTh: 'ความยาว (เมตร)',
    required: true,
    allowedValues: 'ตัวเลข 0.05 – 2.00 เมตร',
    example: '0.40',
  },
  {
    column: 'Height_m',
    headerAliases: ['Height_m', 'Height', 'สูง', 'H'],
    labelTh: 'ความสูง (เมตร)',
    required: true,
    allowedValues: 'ตัวเลข 0.05 – 2.00 เมตร',
    example: '0.25',
  },
  {
    column: 'VisualModel',
    headerAliases: ['VisualModel', 'Model', 'รูปแบบ3D', 'BoxModel'],
    labelTh: 'โมเดล 3D',
    required: false,
    allowedValues: 'tp-box, cb1-carton, folding-crate, sn1-tray (เว้นว่างใช้ค่ามาตรฐานตามประเภท)',
    example: 'tp-box',
  },
  {
    column: 'PrimaryColor',
    headerAliases: ['PrimaryColor', 'Color', 'สีหลัก'],
    labelTh: 'สีหลัก (Hex)',
    required: false,
    allowedValues: 'รหัสสี Hex เช่น #3f434a, #5b1a7a, #e62e9c',
    example: '#3f434a',
  },
  {
    column: 'RimColor',
    headerAliases: ['RimColor', 'สีขอบ', 'AccentColor'],
    labelTh: 'สีขอบบน (Hex)',
    required: false,
    allowedValues: 'รหัสสี Hex เช่น #f2d01e',
    example: '#4c5159',
  },
] as const;

export const CONTAINER_CODE_ALIASES: Record<string, BoxCategory> = {
  'TP-BOX': 'BLACK',
  TPBOX: 'BLACK',
  TP_BOX: 'BLACK',
  'TP BOX': 'BLACK',
  BLACK: 'BLACK',
  BLK: 'BLACK',
  'กล่องดำ': 'BLACK',
  'กล่องพลาสติกดำ': 'BLACK',
  CB1: 'CB1',
  FB1: 'FB1',
  FC1: 'FC1',
  FV1: 'FV1',
  FZ1: 'FZ1',
  SN1: 'SN1',
};

export interface ExcelParseResult {
  items: BoxItem[];
  errors: string[];
  warnings: string[];
  fileName: string;
  rowCount: number;
}

export interface BoxMasterParseResult {
  masters: BoxMasterRecord[];
  errors: string[];
  warnings: string[];
  fileName: string;
  rowCount: number;
}

const MIN_DIMENSION_M = 0.05;
const MAX_DIMENSION_M = 2.0;

const VALID_VISUAL_MODELS = new Set<BoxVisualModel>([
  'tp-box',
  'cb1-carton',
  'folding-crate',
  'sn1-tray',
]);

function normalizeHeaderKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_\-()/.[\]]+/g, '');
}

const CANONICAL_ORDER_HEADER_MAP: Record<string, string> = {
  sku: 'SKU',
  'รหัสสินค้า': 'SKU',
  partno: 'SKU',
  itemcode: 'SKU',
  code: 'SKU',
  name: 'Name',
  'ชื่อสินค้า': 'Name',
  description: 'Name',
  itemname: 'Name',
  productname: 'Name',
  containertype: 'ContainerType',
  'ประเภทกล่อง': 'ContainerType',
  'ประเภท': 'ContainerType',
  category: 'ContainerType',
  boxtype: 'ContainerType',
  type: 'ContainerType',
  widthm: 'Width_m',
  width: 'Width_m',
  'กว้าง': 'Width_m',
  'กว้างm': 'Width_m',
  'กว้างเมตร': 'Width_m',
  w: 'Width_m',
  lengthm: 'Length_m',
  length: 'Length_m',
  'ยาว': 'Length_m',
  'ยาวm': 'Length_m',
  'ยาวเมตร': 'Length_m',
  l: 'Length_m',
  heightm: 'Height_m',
  height: 'Height_m',
  'สูง': 'Height_m',
  'สูงm': 'Height_m',
  'สูงเมตร': 'Height_m',
  h: 'Height_m',
  quantity: 'Quantity',
  qty: 'Quantity',
  'จำนวน': 'Quantity',
  'จำนวนกล่อง': 'Quantity',
  boxes: 'Quantity',
  cycle: 'Cycle',
  'รอบจัดส่ง': 'Cycle',
  deliverycycle: 'Cycle',
  'รอบ': 'Cycle',
  boxcode: 'BoxCode',
  'รหัสกล่อง': 'BoxCode',
  containercode: 'BoxCode',
};

const CANONICAL_BOX_MASTER_HEADER_MAP: Record<string, string> = {
  boxcode: 'BoxCode',
  'รหัสกล่อง': 'BoxCode',
  code: 'BoxCode',
  containercode: 'BoxCode',
  category: 'Category',
  containertype: 'Category',
  'ประเภทกล่อง': 'Category',
  'ประเภท': 'Category',
  type: 'Category',
  name: 'Name',
  'ชื่อกล่อง': 'Name',
  'ชื่อ': 'Name',
  description: 'Name',
  widthm: 'Width_m',
  width: 'Width_m',
  'กว้าง': 'Width_m',
  w: 'Width_m',
  lengthm: 'Length_m',
  length: 'Length_m',
  'ยาว': 'Length_m',
  l: 'Length_m',
  heightm: 'Height_m',
  height: 'Height_m',
  'สูง': 'Height_m',
  h: 'Height_m',
  visualmodel: 'VisualModel',
  model: 'VisualModel',
  'รูปแบบ3d': 'VisualModel',
  boxmodel: 'VisualModel',
  primarycolor: 'PrimaryColor',
  color: 'PrimaryColor',
  'สีหลัก': 'PrimaryColor',
  rimcolor: 'RimColor',
  accentcolor: 'RimColor',
  'สีขอบ': 'RimColor',
  siderimcolor: 'SideRimColor',
  'สีขอบข้าง': 'SideRimColor',
  basecolor: 'BaseColor',
  'สีฐาน': 'BaseColor',
  secondarycolor: 'SecondaryColor',
  'สีรอง': 'SecondaryColor',
  note: 'Note',
  'หมายเหตุ': 'Note',
};

function resolveContainerCategory(raw: string): BoxCategory | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const upper = trimmed.toUpperCase();
  if (upper in CONTAINER_CODE_ALIASES) {
    return CONTAINER_CODE_ALIASES[upper];
  }
  const compact = upper.replace(/[\s_-]+/g, '');
  if (compact in CONTAINER_CODE_ALIASES) {
    return CONTAINER_CODE_ALIASES[compact];
  }
  if (trimmed in CONTAINER_CODE_ALIASES) {
    return CONTAINER_CODE_ALIASES[trimmed];
  }
  return null;
}

function resolveCycle(raw: string): { cycle: DeliveryCycle; warned: boolean } {
  const val = raw.trim().toLowerCase();
  if (!val || val === 'current' || val === '1' || val === 'รอบปัจจุบัน' || val === 'ปัจจุบัน') {
    return { cycle: 'current', warned: false };
  }
  if (val === 'next' || val === '2' || val === 'รอบถัดไป' || val === 'ถัดไป') {
    return { cycle: 'next', warned: false };
  }
  return { cycle: 'current', warned: true };
}

function parseNumberCell(raw: unknown): number {
  if (typeof raw === 'number') {
    return raw;
  }
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/,/g, '');
    if (!cleaned) {
      return Number.NaN;
    }
    return Number(cleaned);
  }
  return Number.NaN;
}

function isBlankCell(raw: unknown): boolean {
  return raw === null || raw === undefined || String(raw).trim() === '';
}

function validateDimensionMeters(
  value: number,
  labelTh: string,
  rowNum: number,
): string | null {
  if (!Number.isFinite(value) || value <= 0) {
    return `แถว ${rowNum}: ${labelTh} ต้องเป็นตัวเลขมากกว่า 0 (หน่วยเมตร)`;
  }
  if (value > 5) {
    return `แถว ${rowNum}: ${labelTh} = ${value} ดูเหมือนหน่วยเซนติเมตร กรุณาระบุเป็นเมตร (${MIN_DIMENSION_M}–${MAX_DIMENSION_M} ม. เช่น ${(value / 100).toFixed(2)})`;
  }
  if (value < MIN_DIMENSION_M || value > MAX_DIMENSION_M) {
    return `แถว ${rowNum}: ${labelTh} = ${value} ม. อยู่นอกช่วงที่รองรับ (${MIN_DIMENSION_M}–${MAX_DIMENSION_M} ม.)`;
  }
  return null;
}

function formatCategoryForExport(category: BoxCategory): string {
  return category === 'BLACK' ? 'TP-Box' : category;
}

function normalizeOptionalHex(raw: unknown): string | undefined {
  const text = String(raw ?? '').trim();
  if (!text) {
    return undefined;
  }
  return /^#[0-9a-fA-F]{3,8}$/.test(text) ? text : undefined;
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

function escapeCsvCell(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export async function parseExcelOrCsvFile(
  file: File,
  boxMasters?: BoxMasterRecord[],
): Promise<ExcelParseResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const items: BoxItem[] = [];

  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return {
        items: [],
        errors: ['ไม่พบชีตข้อมูลในไฟล์ (No worksheets found)'],
        warnings: [],
        fileName: file.name,
        rowCount: 0,
      };
    }

    const sheet = workbook.Sheets[firstSheetName];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
    });

    if (rawRows.length === 0) {
      return {
        items: [],
        errors: ['ไฟล์ไม่มีแถวข้อมูล (Empty sheet)'],
        warnings: [],
        fileName: file.name,
        rowCount: 0,
      };
    }

    const headerKeyMap = new Map<string, string>();
    for (const rawKey of Object.keys(rawRows[0])) {
      const canonical = CANONICAL_ORDER_HEADER_MAP[normalizeHeaderKey(rawKey)];
      if (canonical && !headerKeyMap.has(canonical)) {
        headerKeyMap.set(canonical, rawKey);
      }
    }

    const masterLookup = new Map<string, BoxMasterRecord>();
    if (boxMasters && boxMasters.length > 0) {
      for (const m of boxMasters) {
        masterLookup.set(m.code.trim().toUpperCase(), m);
      }
    }

    const hasBoxCodeCol = headerKeyMap.has('BoxCode') && masterLookup.size > 0;
    const requiredColumns = hasBoxCodeCol
      ? ['SKU', 'Quantity']
      : ['SKU', 'ContainerType', 'Width_m', 'Length_m', 'Height_m', 'Quantity'];
    const missingColumns = requiredColumns.filter((col) => !headerKeyMap.has(col));
    if (missingColumns.length > 0) {
      return {
        items: [],
        errors: [
          `ไม่พบคอลัมน์จำเป็น: ${missingColumns.join(', ')} (ดาวน์โหลดไฟล์เทมเพลตเพื่อดูรูปแบบคอลัมน์ที่ถูกต้อง)`,
        ],
        warnings: [],
        fileName: file.name,
        rowCount: rawRows.length,
      };
    }

    const getCell = (row: Record<string, unknown>, canonical: string): unknown => {
      const key = headerKeyMap.get(canonical);
      return key !== undefined ? row[key] : '';
    };

    const timestamp = Date.now();
    let nonEmptyRows = 0;

    rawRows.forEach((row, index) => {
      const excelRowNum = index + 2;
      const allValuesEmpty = Object.values(row).every((v) => isBlankCell(v));
      if (allValuesEmpty) {
        return;
      }
      nonEmptyRows += 1;

      const sku = String(getCell(row, 'SKU') ?? '').trim();
      const rawName = String(getCell(row, 'Name') ?? '').trim();
      const rawBoxCode = String(getCell(row, 'BoxCode') ?? '').trim();
      const matchedMaster = rawBoxCode
        ? masterLookup.get(rawBoxCode.toUpperCase())
        : undefined;

      if (rawBoxCode && !matchedMaster && masterLookup.size > 0) {
        warnings.push(
          `แถว ${excelRowNum} (${sku || '-'}): ไม่พบรหัส BoxCode "${rawBoxCode}" ใน Master กล่อง — ใช้ค่าที่ระบุในแถวแทน`,
        );
      }

      const rawCat = String(getCell(row, 'ContainerType') ?? '').trim();
      const rawW = getCell(row, 'Width_m');
      const rawL = getCell(row, 'Length_m');
      const rawH = getCell(row, 'Height_m');

      const category = rawCat
        ? resolveContainerCategory(rawCat)
        : matchedMaster?.category ?? null;

      const width =
        !isBlankCell(rawW) ? parseNumberCell(rawW) : (matchedMaster?.width ?? Number.NaN);
      const length =
        !isBlankCell(rawL) ? parseNumberCell(rawL) : (matchedMaster?.length ?? Number.NaN);
      const height =
        !isBlankCell(rawH) ? parseNumberCell(rawH) : (matchedMaster?.height ?? Number.NaN);

      const qtyRaw = parseNumberCell(getCell(row, 'Quantity'));
      const rawCycle = String(getCell(row, 'Cycle') ?? '').trim();

      const rowErrors: string[] = [];

      if (!sku) {
        rowErrors.push(`แถว ${excelRowNum}: ไม่ได้ระบุ SKU`);
      }

      if (!category) {
        rowErrors.push(
          `แถว ${excelRowNum}: ประเภทกล่อง "${rawCat || '(ว่าง)'}" ไม่ถูกต้อง (รองรับ TP-Box/BLACK, CB1, FB1, FC1, FV1, FZ1, SN1 หรือระบุ BoxCode)`,
        );
      }

      const wErr = validateDimensionMeters(width, 'ความกว้าง (Width_m)', excelRowNum);
      if (wErr) rowErrors.push(wErr);

      const lErr = validateDimensionMeters(length, 'ความยาว (Length_m)', excelRowNum);
      if (lErr) rowErrors.push(lErr);

      const hErr = validateDimensionMeters(height, 'ความสูง (Height_m)', excelRowNum);
      if (hErr) rowErrors.push(hErr);

      if (!Number.isFinite(qtyRaw) || qtyRaw < 1 || !Number.isInteger(qtyRaw)) {
        rowErrors.push(`แถว ${excelRowNum}: จำนวน (Quantity) ต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป`);
      }

      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
        return;
      }

      const { cycle, warned } = resolveCycle(rawCycle);
      if (warned) {
        warnings.push(
          `แถว ${excelRowNum} (${sku}): ค่ารอบจัดส่ง "${rawCycle}" ไม่รู้จัก — กำหนดเป็นรอบปัจจุบัน (current)`,
        );
      }

      items.push({
        id: `imp-${timestamp}-${index + 1}`,
        sku,
        name: rawName || sku,
        category: category as BoxCategory,
        width: Math.round(width * 1000) / 1000,
        length: Math.round(length * 1000) / 1000,
        height: Math.round(height * 1000) / 1000,
        quantity: qtyRaw,
        cycle,
      });
    });

    if (nonEmptyRows === 0) {
      errors.push('ไม่พบแถวข้อมูลสินค้าในไฟล์');
    }

    return {
      items,
      errors,
      warnings,
      fileName: file.name,
      rowCount: nonEmptyRows,
    };
  } catch (err: unknown) {
    return {
      items: [],
      errors: [
        err instanceof Error
          ? `ไม่สามารถอ่านไฟล์ Excel/CSV ได้: ${err.message}`
          : 'ไม่สามารถอ่านไฟล์ Excel/CSV ได้',
      ],
      warnings: [],
      fileName: file.name,
      rowCount: 0,
    };
  }
}

export async function parseBoxMasterExcelOrCsv(file: File): Promise<BoxMasterParseResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const masters: BoxMasterRecord[] = [];

  try {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) {
      return {
        masters: [],
        errors: ['ไม่พบชีตข้อมูลในไฟล์ (No worksheets found)'],
        warnings: [],
        fileName: file.name,
        rowCount: 0,
      };
    }

    const sheet = workbook.Sheets[firstSheetName];
    const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
      defval: '',
    });

    if (rawRows.length === 0) {
      return {
        masters: [],
        errors: ['ไฟล์ไม่มีแถวข้อมูล (Empty sheet)'],
        warnings: [],
        fileName: file.name,
        rowCount: 0,
      };
    }

    const headerKeyMap = new Map<string, string>();
    for (const rawKey of Object.keys(rawRows[0])) {
      const canonical = CANONICAL_BOX_MASTER_HEADER_MAP[normalizeHeaderKey(rawKey)];
      if (canonical && !headerKeyMap.has(canonical)) {
        headerKeyMap.set(canonical, rawKey);
      }
    }

    const requiredColumns = ['BoxCode', 'Category', 'Width_m', 'Length_m', 'Height_m'];
    const missingColumns = requiredColumns.filter((col) => !headerKeyMap.has(col));
    if (missingColumns.length > 0) {
      return {
        masters: [],
        errors: [
          `ไม่พบคอลัมน์จำเป็นของ Master กล่อง: ${missingColumns.join(', ')}`,
        ],
        warnings: [],
        fileName: file.name,
        rowCount: rawRows.length,
      };
    }

    const getCell = (row: Record<string, unknown>, canonical: string): unknown => {
      const key = headerKeyMap.get(canonical);
      return key !== undefined ? row[key] : '';
    };

    const timestamp = Date.now();
    let nonEmptyRows = 0;

    rawRows.forEach((row, index) => {
      const excelRowNum = index + 2;
      if (Object.values(row).every((v) => isBlankCell(v))) {
        return;
      }
      nonEmptyRows += 1;

      const code = String(getCell(row, 'BoxCode') ?? '').trim();
      const rawCat = String(getCell(row, 'Category') ?? '').trim();
      const rawName = String(getCell(row, 'Name') ?? '').trim();
      const width = parseNumberCell(getCell(row, 'Width_m'));
      const length = parseNumberCell(getCell(row, 'Length_m'));
      const height = parseNumberCell(getCell(row, 'Height_m'));
      const rawModel = String(getCell(row, 'VisualModel') ?? '').trim().toLowerCase();
      const rawNote = String(getCell(row, 'Note') ?? '').trim();

      const rowErrors: string[] = [];

      if (!code) {
        rowErrors.push(`แถว ${excelRowNum}: ไม่ได้ระบุ BoxCode`);
      }

      const category = resolveContainerCategory(rawCat);
      if (!category) {
        rowErrors.push(
          `แถว ${excelRowNum}: ประเภทกล่อง "${rawCat || '(ว่าง)'}" ไม่ถูกต้อง (รองรับ TP-Box/BLACK, CB1, FB1, FC1, FV1, FZ1, SN1)`,
        );
      }

      const wErr = validateDimensionMeters(width, 'ความกว้าง (Width_m)', excelRowNum);
      if (wErr) rowErrors.push(wErr);

      const lErr = validateDimensionMeters(length, 'ความยาว (Length_m)', excelRowNum);
      if (lErr) rowErrors.push(lErr);

      const hErr = validateDimensionMeters(height, 'ความสูง (Height_m)', excelRowNum);
      if (hErr) rowErrors.push(hErr);

      if (rowErrors.length > 0) {
        errors.push(...rowErrors);
        return;
      }

      const resolvedCat = category as BoxCategory;
      const defaultApp = DEFAULT_CATEGORY_APPEARANCES[resolvedCat];
      let visualModel: BoxVisualModel = defaultApp.visualModel ?? 'tp-box';
      if (rawModel) {
        if (VALID_VISUAL_MODELS.has(rawModel as BoxVisualModel)) {
          visualModel = rawModel as BoxVisualModel;
        } else {
          warnings.push(
            `แถว ${excelRowNum} (${code}): VisualModel "${rawModel}" ไม่รู้จัก — ใช้ค่ามาตรฐาน "${visualModel}"`,
          );
        }
      }

      const primaryColor =
        normalizeOptionalHex(getCell(row, 'PrimaryColor')) ?? defaultApp.primaryColor;
      const rimColor =
        normalizeOptionalHex(getCell(row, 'RimColor')) ?? defaultApp.rimColor;
      const sideRimColor =
        normalizeOptionalHex(getCell(row, 'SideRimColor')) ?? defaultApp.sideRimColor;
      const baseColor =
        normalizeOptionalHex(getCell(row, 'BaseColor')) ?? defaultApp.baseColor;
      const secondaryColor =
        normalizeOptionalHex(getCell(row, 'SecondaryColor')) ?? defaultApp.secondaryColor;

      masters.push({
        id: `bm-imp-${timestamp}-${index + 1}`,
        code,
        name: rawName || code,
        category: resolvedCat,
        width: Math.round(width * 1000) / 1000,
        length: Math.round(length * 1000) / 1000,
        height: Math.round(height * 1000) / 1000,
        visualModel,
        primaryColor,
        rimColor,
        sideRimColor,
        baseColor,
        secondaryColor,
        note: rawNote || undefined,
      });
    });

    if (nonEmptyRows === 0) {
      errors.push('ไม่พบแถวข้อมูล Master กล่องในไฟล์');
    }

    return {
      masters,
      errors,
      warnings,
      fileName: file.name,
      rowCount: nonEmptyRows,
    };
  } catch (err: unknown) {
    return {
      masters: [],
      errors: [
        err instanceof Error
          ? `ไม่สามารถอ่านไฟล์ Master กล่องได้: ${err.message}`
          : 'ไม่สามารถอ่านไฟล์ Master กล่องได้',
      ],
      warnings: [],
      fileName: file.name,
      rowCount: 0,
    };
  }
}

const TEMPLATE_SAMPLE_ROWS = [
  {
    SKU: 'TP-A101',
    Name: 'อะไหล่เครื่องยนต์มาตรฐาน (TP-Box)',
    ContainerType: 'TP-Box',
    Width_m: 0.55,
    Length_m: 0.40,
    Height_m: 0.25,
    Quantity: 72,
    Cycle: 'current',
    BoxCode: 'TP-Box-M',
  },
  {
    SKU: 'CB1-301',
    Name: 'ชุดสายไฟและเซ็นเซอร์ (CB1)',
    ContainerType: 'CB1',
    Width_m: 0.45,
    Length_m: 0.55,
    Height_m: 0.30,
    Quantity: 12,
    Cycle: 'current',
    BoxCode: 'CB1-M',
  },
  {
    SKU: 'FB1-402',
    Name: 'ชิ้นส่วนอิเล็กทรอนิกส์ (FB1)',
    ContainerType: 'FB1',
    Width_m: 0.27,
    Length_m: 0.35,
    Height_m: 0.21,
    Quantity: 20,
    Cycle: 'current',
    BoxCode: 'FB1',
  },
  {
    SKU: 'FC1-503',
    Name: 'ชุดโคมไฟประกอบ (FC1)',
    ContainerType: 'FC1',
    Width_m: 0.54,
    Length_m: 0.35,
    Height_m: 0.21,
    Quantity: 12,
    Cycle: 'current',
    BoxCode: 'FC1',
  },
  {
    SKU: 'FV1-604',
    Name: 'ชิ้นส่วนกระจกและเลนส์ (FV1)',
    ContainerType: 'FV1',
    Width_m: 0.35,
    Length_m: 0.27,
    Height_m: 0.21,
    Quantity: 10,
    Cycle: 'current',
    BoxCode: 'FV1',
  },
  {
    SKU: 'FZ1-705',
    Name: 'ชิ้นส่วนตกแต่งภายใน (FZ1)',
    ContainerType: 'FZ1',
    Width_m: 0.35,
    Length_m: 0.54,
    Height_m: 0.21,
    Quantity: 12,
    Cycle: 'current',
    BoxCode: 'FZ1',
  },
  {
    SKU: 'SN1-806',
    Name: 'ชุดพินและชิ้นส่วนย่อย (SN1)',
    ContainerType: 'SN1',
    Width_m: 0.35,
    Length_m: 0.28,
    Height_m: 0.09,
    Quantity: 10,
    Cycle: 'current',
    BoxCode: 'SN1',
  },
  {
    SKU: 'TP-N101',
    Name: 'อะไหล่รอบจัดส่งถัดไป (TP-Box)',
    ContainerType: 'TP-Box',
    Width_m: 0.55,
    Length_m: 0.40,
    Height_m: 0.25,
    Quantity: 54,
    Cycle: 'next',
    BoxCode: 'TP-Box-M',
  },
  {
    SKU: 'FZ1-N709',
    Name: 'ชิ้นส่วนรอบจัดส่งถัดไป (FZ1)',
    ContainerType: 'FZ1',
    Width_m: 0.35,
    Length_m: 0.54,
    Height_m: 0.21,
    Quantity: 12,
    Cycle: 'next',
    BoxCode: 'FZ1',
  },
];

export function downloadExcelTemplate(): void {
  const workbook = XLSX.utils.book_new();

  const orderSheet = XLSX.utils.json_to_sheet(TEMPLATE_SAMPLE_ROWS);
  orderSheet['!cols'] = [
    { wch: 14 },
    { wch: 36 },
    { wch: 15 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 11 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(workbook, orderSheet, 'Order_Data');

  const guideRows = [
    ...EXCEL_UPLOAD_SPEC.map((spec) => ({
      Column: spec.column,
      Thai_Label: spec.labelTh,
      Required: spec.required ? 'จำเป็น (Yes)' : 'ไม่บังคับ (Optional)',
      Allowed_Values: spec.allowedValues,
      Example: spec.example,
    })),
    {
      Column: '',
      Thai_Label: '--- รหัสประเภทกล่อง ---',
      Required: '',
      Allowed_Values:
        'TP-Box / BLACK = ซ้อนได้หลายชั้น (ฐาน) | CB1, FB1, FC1, FV1, FZ1, SN1 = ห้ามซ้อน 2 ชั้น (ชั้นบนสุดเท่านั้น)',
      Example: 'TP-Box, FZ1',
    },
  ];
  const guideSheet = XLSX.utils.json_to_sheet(guideRows);
  guideSheet['!cols'] = [
    { wch: 16 },
    { wch: 28 },
    { wch: 18 },
    { wch: 58 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(workbook, guideSheet, 'Format_Guide');

  XLSX.writeFile(workbook, 'MilkRun_Upload_Template.xlsx');
}

export function downloadCsvTemplate(): void {
  const headers = [
    'SKU',
    'Name',
    'ContainerType',
    'Width_m',
    'Length_m',
    'Height_m',
    'Quantity',
    'Cycle',
    'BoxCode',
  ];
  const lines = [
    headers.join(','),
    ...TEMPLATE_SAMPLE_ROWS.map((r) =>
      [
        r.SKU,
        r.Name,
        r.ContainerType,
        r.Width_m,
        r.Length_m,
        r.Height_m,
        r.Quantity,
        r.Cycle,
        r.BoxCode,
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];
  triggerCsvDownload(lines.join('\r\n'), 'MilkRun_Upload_Template.csv');
}

function mapBoxMasterToRow(m: BoxMasterRecord) {
  return {
    BoxCode: m.code,
    Category: formatCategoryForExport(m.category),
    Name: m.name,
    Width_m: m.width,
    Length_m: m.length,
    Height_m: m.height,
    VisualModel: m.visualModel,
    PrimaryColor: m.primaryColor,
    RimColor: m.rimColor ?? '',
    SideRimColor: m.sideRimColor ?? '',
    BaseColor: m.baseColor ?? '',
    SecondaryColor: m.secondaryColor ?? '',
    Note: m.note ?? '',
  };
}

export function downloadBoxMasterExcelTemplate(): void {
  const workbook = XLSX.utils.book_new();

  const masterSheet = XLSX.utils.json_to_sheet(DEFAULT_BOX_MASTERS.map(mapBoxMasterToRow));
  masterSheet['!cols'] = [
    { wch: 13 },
    { wch: 12 },
    { wch: 36 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 15 },
    { wch: 13 },
    { wch: 11 },
    { wch: 13 },
    { wch: 11 },
    { wch: 15 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(workbook, masterSheet, 'Box_Master');

  const guideRows = BOX_MASTER_EXCEL_SPEC.map((spec) => ({
    Column: spec.column,
    Thai_Label: spec.labelTh,
    Required: spec.required ? 'จำเป็น (Yes)' : 'ไม่บังคับ (Optional)',
    Allowed_Values: spec.allowedValues,
    Example: spec.example,
  }));
  const guideSheet = XLSX.utils.json_to_sheet(guideRows);
  guideSheet['!cols'] = [
    { wch: 15 },
    { wch: 24 },
    { wch: 18 },
    { wch: 58 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(workbook, guideSheet, 'Format_Guide');

  XLSX.writeFile(workbook, 'MilkRun_BoxMaster_Template.xlsx');
}

export function downloadBoxMasterCsvTemplate(): void {
  const headers = [
    'BoxCode',
    'Category',
    'Name',
    'Width_m',
    'Length_m',
    'Height_m',
    'VisualModel',
    'PrimaryColor',
    'RimColor',
  ];
  const lines = [
    headers.join(','),
    ...DEFAULT_BOX_MASTERS.map((m) =>
      [
        m.code,
        formatCategoryForExport(m.category),
        m.name,
        m.width,
        m.length,
        m.height,
        m.visualModel,
        m.primaryColor,
        m.rimColor ?? '',
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];
  triggerCsvDownload(lines.join('\r\n'), 'MilkRun_BoxMaster_Template.csv');
}

export function exportBoxMastersToExcel(masters: BoxMasterRecord[]): void {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(masters.map(mapBoxMasterToRow));
  sheet['!cols'] = [
    { wch: 13 },
    { wch: 12 },
    { wch: 36 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 15 },
    { wch: 13 },
    { wch: 11 },
    { wch: 13 },
    { wch: 11 },
    { wch: 15 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(workbook, sheet, 'Box_Master');
  XLSX.writeFile(workbook, 'MilkRun_BoxMaster.xlsx');
}

export function exportBoxMastersToCsv(masters: BoxMasterRecord[]): void {
  const headers = [
    'BoxCode',
    'Category',
    'Name',
    'Width_m',
    'Length_m',
    'Height_m',
    'VisualModel',
    'PrimaryColor',
    'RimColor',
  ];
  const lines = [
    headers.join(','),
    ...masters.map((m) =>
      [
        m.code,
        formatCategoryForExport(m.category),
        m.name,
        m.width,
        m.length,
        m.height,
        m.visualModel,
        m.primaryColor,
        m.rimColor ?? '',
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];
  triggerCsvDownload(lines.join('\r\n'), 'MilkRun_BoxMaster.csv');
}

export function exportToExcel(items: BoxItem[], plan?: LoadPlanResult): void {
  const workbook = XLSX.utils.book_new();

  const orderRows = items.map((item) => ({
    SKU: item.sku,
    Name: item.name,
    ContainerType: formatCategoryForExport(item.category),
    Width_m: item.width,
    Length_m: item.length,
    Height_m: item.height,
    Quantity: item.quantity,
    Cycle: item.cycle,
  }));
  const orderSheet = XLSX.utils.json_to_sheet(orderRows);
  orderSheet['!cols'] = [
    { wch: 14 },
    { wch: 36 },
    { wch: 15 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 10 },
    { wch: 11 },
  ];
  XLSX.utils.book_append_sheet(workbook, orderSheet, 'Order_Data');

  if (plan) {
    const palletRows = plan.pallets.map((p) => ({
      'Pallet #': p.palletNumber,
      'Truck #': p.truckNumber,
      'Bay (1-10)': p.bayNumber,
      'Tier (1/2)': p.tier,
      Type: p.palletType,
      Layers: p.layers.length,
      Boxes: p.boxCount,
      'Used Height (m)': Number(p.usedHeight.toFixed(2)),
      'Total Height (m)': Number(p.totalHeightWithBase.toFixed(2)),
      'Height %': Number(p.heightUtilizationPct.toFixed(1)),
      'Volume %': Number(p.volumeUtilizationPct.toFixed(1)),
      'Next Cycle': p.hasNextCycleItems ? 'Yes' : 'No',
    }));
    const palletSheet = XLSX.utils.json_to_sheet(palletRows);
    palletSheet['!cols'] = [
      { wch: 10 },
      { wch: 10 },
      { wch: 12 },
      { wch: 11 },
      { wch: 13 },
      { wch: 9 },
      { wch: 9 },
      { wch: 16 },
      { wch: 16 },
      { wch: 11 },
      { wch: 11 },
      { wch: 12 },
    ];
    XLSX.utils.book_append_sheet(workbook, palletSheet, 'Pallet_Summary');

    const rec = plan.recommendation;
    const recRows =
      rec.recommendedItems.length > 0
        ? rec.recommendedItems.map((r) => ({
            SKU: r.sku,
            Name: r.name,
            ContainerType: formatCategoryForExport(r.category),
            Pull_Qty: r.pullQuantity,
            Available_Next_Qty: r.availableNextQuantity,
            Reason: r.reason,
          }))
        : [
            {
              SKU: '-',
              Name: rec.summaryMessage,
              ContainerType: '-',
              Pull_Qty: 0,
              Available_Next_Qty: 0,
              Reason: rec.triggered
                ? 'ไม่มีสินค้ารอบถัดไปที่ดึงเพิ่มได้'
                : 'อัตราการใช้พื้นที่ถึงเกณฑ์แล้ว (>= 90%)',
            },
          ];
    const recSheet = XLSX.utils.json_to_sheet(recRows);
    recSheet['!cols'] = [
      { wch: 14 },
      { wch: 36 },
      { wch: 15 },
      { wch: 11 },
      { wch: 18 },
      { wch: 44 },
    ];
    XLSX.utils.book_append_sheet(workbook, recSheet, 'Recommendations');
  }

  XLSX.writeFile(workbook, 'MilkRun_LoadPlan.xlsx');
}

export function exportToCsv(items: BoxItem[]): void {
  const headers = [
    'SKU',
    'Name',
    'ContainerType',
    'Width_m',
    'Length_m',
    'Height_m',
    'Quantity',
    'Cycle',
  ];
  const lines = [
    headers.join(','),
    ...items.map((item) =>
      [
        item.sku,
        item.name,
        formatCategoryForExport(item.category),
        item.width,
        item.length,
        item.height,
        item.quantity,
        item.cycle,
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];
  triggerCsvDownload(lines.join('\r\n'), 'MilkRun_OrderData.csv');
}
