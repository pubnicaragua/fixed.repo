import ExcelJS from 'exceljs';
import { formatDateEs } from './dateFormat';
import { downloadExcelWorkbook } from './reportExportUtils';

export interface PurchaseOrderExcelLine {
  code: string;
  product: string;
  quantity: number;
  price: number;
  total: number;
}

export interface PurchaseOrderExcelRow {
  date?: string | null;
  number: string;
  supplierOrderCode: string;
  supplier: string;
  status: string;
  currency: string;
  total: number;
  lines: PurchaseOrderExcelLine[];
  /** Todas las líneas de la orden, aunque el detalle esté filtrado por producto. */
  itemCount: number;
  quantity: number;
  filteredQuantity?: number;
}

type Column = { header: string; width: number; format?: string };

const DATE_FORMAT = 'dd/mm/yyyy';
const MONEY_FORMAT = '#,##0.00';
const QUANTITY_FORMAT = '#,##0.###';

/** Mismo día que se ve en pantalla, como fecha real de Excel (sin hora). */
function civilDate(value?: string | null): Date | string {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(formatDateEs(value));
  return match ? new Date(Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]))) : '—';
}

function addTable(sheet: ExcelJS.Worksheet, columns: Column[], rows: Array<Array<string | number | Date>>) {
  const header = sheet.addRow(columns.map((column) => column.header));
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF39AD85' } };
  });
  rows.forEach((values) => {
    const row = sheet.addRow(values);
    columns.forEach((column, index) => { if (column.format) row.getCell(index + 1).numFmt = column.format; });
  });
  if (!rows.length) sheet.addRow(['Sin registros para el alcance seleccionado']);
  columns.forEach((column, index) => { sheet.getColumn(index + 1).width = column.width; });
}

function addTitle(sheet: ExcelJS.Worksheet, title: string) {
  sheet.addRow([title]).font = { bold: true, size: 14, color: { argb: 'FF173B63' } };
}

export async function exportPurchaseOrdersExcel(orders: PurchaseOrderExcelRow[], filters: Record<string, string>, fileName = 'ordenes_de_compra.xlsx') {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NovaHub ERP';
  const withProduct = orders.some((order) => order.filteredQuantity !== undefined);

  const main = workbook.addWorksheet('Órdenes', { pageSetup: { fitToPage: true, fitToWidth: 1, fitToHeight: 0, orientation: 'landscape' } });
  addTitle(main, 'Órdenes de compra');
  Object.entries(filters).forEach(([label, value]) => { main.addRow([label, value || '—']).getCell(1).font = { bold: true }; });
  main.addRow([]);
  addTable(main, [
    { header: 'Fecha', width: 14, format: DATE_FORMAT },
    { header: 'Número de orden', width: 20 },
    { header: 'Pedido', width: 20 },
    { header: 'Proveedor', width: 34 },
    { header: 'Ítems', width: 8 },
    { header: 'Cantidad de productos', width: 22, format: QUANTITY_FORMAT },
    ...(withProduct ? [{ header: 'Cantidad del producto filtrado', width: 30, format: QUANTITY_FORMAT }] : []),
    { header: 'Total', width: 18, format: MONEY_FORMAT },
    { header: 'Moneda', width: 10 },
    { header: 'Estado', width: 14 },
  ], orders.map((order) => [
    civilDate(order.date), order.number, order.supplierOrderCode, order.supplier, order.itemCount, order.quantity,
    ...(withProduct ? [order.filteredQuantity ?? 0] : []),
    order.total, order.currency, order.status,
  ]));

  const detail = workbook.addWorksheet('Detalle', { views: [{ state: 'frozen', ySplit: 1 }], pageSetup: { fitToPage: true, fitToWidth: 1, fitToHeight: 0, orientation: 'landscape' } });
  addTable(detail, [
    { header: 'Fecha', width: 14, format: DATE_FORMAT },
    { header: 'Número de orden', width: 20 },
    { header: 'Pedido', width: 20 },
    { header: 'Proveedor', width: 34 },
    { header: 'Código', width: 16 },
    { header: 'Producto', width: 44 },
    { header: 'Cantidad', width: 14, format: QUANTITY_FORMAT },
    { header: 'Precio', width: 16, format: MONEY_FORMAT },
    { header: 'Total', width: 18, format: MONEY_FORMAT },
    { header: 'Moneda', width: 10 },
    { header: 'Estado', width: 14 },
  ], orders.flatMap((order) => order.lines.map((line) => [
    civilDate(order.date), order.number, order.supplierOrderCode, order.supplier,
    line.code, line.product, line.quantity, line.price, line.total, order.currency, order.status,
  ])));

  await downloadExcelWorkbook(workbook, fileName);
}
