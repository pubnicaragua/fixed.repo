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
const QUANTITY_FORMAT = 'QUANTITY';

/** Sin decimales cuando la cantidad es entera, para que no salga «1.00». */
const quantityFormat = (value: number) => (Number.isInteger(value) ? '#,##0' : Number.isInteger(Math.round(value * 100000) / 1000) ? '#,##0.00' : '#,##0.000');

/**
 * La celda guarda el total como número (para poder sumarla) y, con varios ítems,
 * el formato le antepone el desglose: «1,200 + 2,500 = 3,700».
 */
function breakdownFormat(quantities: number[], total: number) {
  const base = quantityFormat(total);
  if (quantities.length < 2) return base;
  const format = `"${quantities.map(formatQuantity).join(' + ')} = "${base}`;
  return format.length <= 255 ? format : base; // límite de Excel para un formato
}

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
    columns.forEach((column, index) => {
      const cell = row.getCell(index + 1);
      if (column.format) cell.numFmt = column.format === QUANTITY_FORMAT ? quantityFormat(Number(cell.value)) : column.format;
      cell.alignment = { vertical: 'top', wrapText: true };
    });
  });
  if (!rows.length) sheet.addRow(['Sin registros para el alcance seleccionado']);
  columns.forEach((column, index) => { sheet.getColumn(index + 1).width = column.width; });
}

/** Un renglón por producto: si la orden repite uno, se suman sus cantidades. */
export function quantitiesByProduct(lines: Array<{ product: string; quantity: number }>): Array<[string, number]> {
  const totals = new Map<string, number>();
  lines.forEach((line) => totals.set(line.product, (totals.get(line.product) || 0) + line.quantity));
  return [...totals];
}

const formatQuantity = (value: number) => value.toLocaleString('es-NI', { maximumFractionDigits: 3 });

/** «1,200 + 2,500 = 3,700» cuando hay más de un ítem; con uno solo, la cantidad. */
export function quantitySum(quantities: number[]) {
  const total = formatQuantity(quantities.reduce((sum, value) => sum + value, 0));
  return quantities.length > 1 ? `${quantities.map(formatQuantity).join(' + ')} = ${total}` : total;
}

/** Filas de total al final de la tabla, una por moneda para no mezclar córdobas con dólares. */
function addTotals(sheet: ExcelJS.Worksheet, columns: Column[], rows: Array<Array<string | number | Date>>, summed: string[]) {
  if (!rows.length) return;
  const currencyIndex = columns.findIndex((column) => column.header === 'Moneda');
  const last = sheet.rowCount;
  const first = last - rows.length + 1;
  const currencies = [...new Set(rows.map((row) => String(row[currencyIndex])))];
  const currencyLetter = sheet.getColumn(currencyIndex + 1).letter;
  currencies.forEach((currency) => {
    const total = sheet.addRow([currencies.length > 1 ? `TOTAL ${currency}` : 'TOTAL']);
    columns.forEach((column, index) => {
      const cell = total.getCell(index + 1);
      if (summed.includes(column.header)) {
        const letter = sheet.getColumn(index + 1).letter;
        const range = `${letter}${first}:${letter}${last}`;
        const result = rows.filter((row) => String(row[currencyIndex]) === currency).reduce((sum, row) => sum + Number(row[index] || 0), 0);
        cell.value = {
          formula: currencies.length > 1 ? `SUMIF(${currencyLetter}${first}:${currencyLetter}${last},"${currency}",${range})` : `SUM(${range})`,
          result,
        };
        if (column.format) cell.numFmt = column.format === QUANTITY_FORMAT ? quantityFormat(result) : column.format;
      }
      if (index === currencyIndex) cell.value = currency;
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF5F1' } };
      cell.border = { top: { style: 'thin' } };
    });
  });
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
  const mainColumns: Column[] = [
    { header: 'Fecha', width: 14, format: DATE_FORMAT },
    { header: 'Número de orden', width: 20 },
    { header: 'Pedido', width: 20 },
    { header: 'Proveedor', width: 34 },
    { header: 'Productos', width: 44 },
    { header: 'Ítems', width: 8 },
    { header: 'Cantidad', width: 30, format: QUANTITY_FORMAT },
    ...(withProduct ? [{ header: 'Cantidad del producto filtrado', width: 30, format: QUANTITY_FORMAT }] : []),
    { header: 'Total', width: 18, format: MONEY_FORMAT },
    { header: 'Moneda', width: 10 },
    { header: 'Estado', width: 14 },
  ];
  const mainRows = orders.map((order) => {
    return [
      civilDate(order.date), order.number, order.supplierOrderCode, order.supplier,
      order.lines.map((line) => line.product).join('\n') || '—',
      order.itemCount, order.quantity,
      ...(withProduct ? [order.filteredQuantity ?? 0] : []),
      order.total, order.currency, order.status,
    ];
  });
  addTable(main, mainColumns, mainRows);
  const quantityColumn = mainColumns.findIndex((column) => column.header === 'Cantidad') + 1;
  const firstRow = main.rowCount - mainRows.length + 1;
  orders.forEach((order, index) => {
    // Con filtro por producto las líneas no cubren toda la orden: ahí va solo el total.
    const quantities = order.lines.map((line) => line.quantity);
    if (quantities.length !== order.itemCount) return;
    main.getRow(firstRow + index).getCell(quantityColumn).numFmt = breakdownFormat(quantities, order.quantity);
  });
  addTotals(main, mainColumns, mainRows, ['Ítems', 'Cantidad', 'Cantidad del producto filtrado', 'Total']);

  const detail = workbook.addWorksheet('Detalle', { views: [{ state: 'frozen', ySplit: 1 }], pageSetup: { fitToPage: true, fitToWidth: 1, fitToHeight: 0, orientation: 'landscape' } });
  const detailColumns: Column[] = [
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
  ];
  const detailRows = orders.flatMap((order) => order.lines.map((line) => [
    civilDate(order.date), order.number, order.supplierOrderCode, order.supplier,
    line.code, line.product, line.quantity, line.price, line.total, order.currency, order.status,
  ]));
  addTable(detail, detailColumns, detailRows);
  addTotals(detail, detailColumns, detailRows, ['Cantidad', 'Total']);

  const byProduct = new Map<string, { product: string; currency: string; quantity: number; total: number }>();
  orders.forEach((order) => order.lines.forEach((line) => {
    const key = JSON.stringify([line.product, order.currency]);
    const entry = byProduct.get(key) || { product: line.product, currency: order.currency, quantity: 0, total: 0 };
    entry.quantity += line.quantity;
    entry.total += line.total;
    byProduct.set(key, entry);
  }));
  if (byProduct.size) {
    detail.addRow([]);
    detail.addRow(['Totales por producto']).font = { bold: true, size: 12, color: { argb: 'FF173B63' } };
    detail.addRow(['', '', '', '', '', 'Producto', 'Cantidad', '', 'Total', 'Moneda']).font = { bold: true };
    [...byProduct.values()].sort((a, b) => a.product.localeCompare(b.product, 'es')).forEach((entry) => {
      const row = detail.addRow(['', '', '', '', '', entry.product, entry.quantity, '', entry.total, entry.currency]);
      row.getCell(7).numFmt = quantityFormat(entry.quantity);
      row.getCell(9).numFmt = MONEY_FORMAT;
    });
  }

  await downloadExcelWorkbook(workbook, fileName);
}
