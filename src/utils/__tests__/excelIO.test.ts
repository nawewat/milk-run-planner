import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { createMasterOrderTemplate, parseOrderExcelOrCsv } from '../excelIO';
import { DEFAULT_FG_MASTERS } from '../../types/fgMaster';
import { DEFAULT_BOX_MASTERS } from '../../types/boxMaster';

describe('order workbook import', () => {
  const row = ['0001', '2026-12-11', '00007', 'ชิ้นส่วน', 'MITH', 12, '08:00', '7D', '0005', '', 0.125, '', ''];
  const headers = ['Order ID', 'Date', 'FG Code', 'Part Name', 'Supplier', 'Qty_Box', 'Bin Time',
    'Delivery Point', 'Box No.', 'Box Type', 'Width_m', 'Length_m', 'Height_m'];

  it.each(['csv', 'xlsx'])('preserves codes, date, Thai text and fractional dimensions from %s', async (format) => {
    let contents: BlobPart;
    if (format === 'csv') {
      contents = '\uFEFF' + [headers, row].map((cells) => cells.join(',')).join('\r\n');
    } else {
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['other sheet']]), 'Trips');
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([headers, row]), 'Orders');
      contents = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
    }
    const result = await parseOrderExcelOrCsv(new File([contents], 'orders.' + format));
    expect(result.errors).toEqual([]);
    expect(result.orders).toEqual([expect.objectContaining({
      id: '0001', date: '2026-12-11', fgCode: '00007', partName: 'ชิ้นส่วน',
      qtyBox: 12, binTime: '08:00', deliveryPoint: '7D', boxNoOverride: '0005', widthOverride: 0.125,
    })]);
    expect(result.suppliers?.['0001']).toBe('MITH');
  });

  it.each(['7D', '7E'] as const)('fills a %s template from Master and imports only completed rows', async (dock) => {
    const workbook = createMasterOrderTemplate(DEFAULT_FG_MASTERS, DEFAULT_BOX_MASTERS, dock);
    const sheet = workbook.Sheets.Orders;
    const rows = XLSX.utils.sheet_to_json(sheet);
    expect(rows).toHaveLength(DEFAULT_FG_MASTERS.length);
    expect(rows[0]).toMatchObject({
      'FG Code': DEFAULT_FG_MASTERS[0].fgCode,
      'Master Box No.': DEFAULT_FG_MASTERS[0].boxNo,
      'Delivery Point': dock,
    });
    sheet.B2 = { t: 's', v: '2026-12-11' };
    sheet.F2 = { t: 'n', v: 12 };
    sheet.G2 = { t: 's', v: '08:00' };
    const contents = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
    const result = await parseOrderExcelOrCsv(new File([contents], dock + '.xlsx'));
    expect(result.errors).toEqual([]);
    expect(result.orders).toEqual([expect.objectContaining({
      date: '2026-12-11', fgCode: DEFAULT_FG_MASTERS[0].fgCode,
      qtyBox: 12, binTime: '08:00', deliveryPoint: dock,
    })]);
  });

  it('reports the row and fields for invalid dates, times and counts', async () => {
    const file = new File([
      'FG Code,Date,Qty_Box,Bin Time,Delivery Point\n00007,2026-02-30,"1,2",25:99,7D',
    ], 'orders.csv');
    const result = await parseOrderExcelOrCsv(file);
    expect(result.orders).toEqual([]);
    expect(result.errors).toEqual([
      expect.stringContaining('Row 2: Qty_Box'),
      expect.stringContaining('Row 2: Bin Time'),
      expect.stringContaining('Row 2: Date'),
    ]);
  });
});
