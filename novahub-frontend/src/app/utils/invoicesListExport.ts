import { previewExcelFile } from './filePreview';
import type { Invoice } from '../types';

export interface InvoiceExportRow {
  number: string;
  date: string;
  dueDate: string;
  customer: string;
  customerDoc: string;
  status: string;
  currency: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  balance: number;
  notes: string;
  units: number;
  /** Remisión, origen y destino; con varios viajes van un renglón por viaje, alineados. */
  remission: string;
  origin: string;
  destination: string;
  /** Nombres de los productos de la factura, uno por renglón y sin repetir. */
  products: string;
  items: Array<{ code: string; description: string; quantity: number; unitPrice: number; taxRate: number; discount: number; total: number }>;
}

export interface InvoiceExportOptions {
  /** Texto con los filtros aplicados (estado, fechas, búsqueda). */
  filtersSummary?: string;
  companyName?: string;
  /** Un renglón por cada filtro aplicado; se imprimen antes de la tabla. */
  filterLines?: string[];
  /** Agrega las columnas Producto, Remisión, Origen y Destino. */
  showReportColumns?: boolean;
  title?: string;
  fileName?: string;
}

const dateText = (value?: string | null) => {
  if (!value) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
};
const fileStamp = () => new Date().toISOString().slice(0, 10);
const generatedAt = () => new Date().toLocaleString('es-NI', { dateStyle: 'short', timeStyle: 'short' });
const money = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Convierte facturas a filas de exportación: solo datos de la factura, sin pagos. */
export function buildInvoiceExportRows(
  invoices: Invoice[],
  statusLabel: (invoice: Invoice) => string,
  balanceOf: (invoice: Invoice) => number,
): InvoiceExportRow[] {
  return invoices.map((invoice) => ({
    number: invoice.number || 'Borrador',
    date: dateText(invoice.date),
    dueDate: dateText(invoice.dueDate),
    customer: invoice.customer?.name || 'Varios',
    customerDoc: String((invoice.customer as { taxId?: string; documentNumber?: string } | undefined)?.taxId
      || (invoice.customer as { documentNumber?: string } | undefined)?.documentNumber
      || (invoice.customer as { ruc?: string } | undefined)?.ruc || ''),
    status: statusLabel(invoice),
    currency: String(invoice.currency || ''),
    subtotal: Number(invoice.subtotal || 0),
    discount: Number(invoice.discountAmount || 0),
    tax: Number(invoice.taxAmount || 0),
    total: Number(invoice.total || 0),
    balance: balanceOf(invoice),
    notes: String(invoice.notes || ''),
    units: (invoice.items || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0),
    remission: (invoice.remisionNumbers || []).join(', '),
    origin: (invoice.routes || []).map((route) => route.origin || '—').join('\n'),
    destination: (invoice.routes || []).map((route) => route.destination || '—').join('\n'),
    products: [...new Set((invoice.items || []).map((item) => String((item as { product?: { name?: string } }).product?.name || item.description || '').trim()).filter(Boolean))].join('\n'),
    items: (invoice.items || []).map((item) => ({
      code: String(item.productCode || item.variantSku || (item as { product?: { code?: string } }).product?.code || ''),
      description: String((item as { product?: { name?: string } }).product?.name || item.description || ''),
      quantity: Number(item.quantity || 0),
      unitPrice: Number(item.unitPrice || 0),
      taxRate: Number(item.taxRate || 0),
      discount: Number(item.discount || 0),
      total: Number(item.total || 0),
    })),
  }));
}

/** Totales por moneda: sumar córdobas con dólares daría una cifra sin sentido. */
function totalsByCurrency(rows: InvoiceExportRow[]) {
  const groups = new Map<string, { currency: string; count: number; products: number; units: number; subtotal: number; discount: number; tax: number; total: number; balance: number }>();
  for (const row of rows) {
    const key = row.currency || '—';
    const group = groups.get(key) || { currency: key, count: 0, products: 0, units: 0, subtotal: 0, discount: 0, tax: 0, total: 0, balance: 0 };
    group.count += 1; group.products += row.items.length; group.units += row.units;
    group.subtotal += row.subtotal; group.discount += row.discount; group.tax += row.tax; group.total += row.total; group.balance += row.balance;
    groups.set(key, group);
  }
  return [...groups.values()];
}

const HEADERS = ['Factura', 'Fecha', 'Vencimiento', 'Cliente', 'Documento', 'Estado', 'Moneda', 'Productos', 'Unidades', 'Subtotal', 'Descuento', 'Impuesto', 'Total', 'Saldo', 'Notas'];

export async function exportInvoicesExcel(rows: InvoiceExportRow[], options: InvoiceExportOptions = {}) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const filterLines = options.filterLines || [];
  const headerRow = filterLines.length ? filterLines.length + 4 : 4;
  const extra = options.showReportColumns ? 4 : 0;
  // «Productos» es el conteo; junto a la columna «Producto» se llama «Ítems».
  const headers = options.showReportColumns ? [...HEADERS.slice(0, 7), 'Producto', 'Remisión', 'Origen', 'Destino', 'Ítems', ...HEADERS.slice(8)] : HEADERS;
  const sheet = workbook.addWorksheet('Facturas', { views: [{ state: 'frozen', ySplit: headerRow }] });
  sheet.mergeCells(1, 1, 1, headers.length);
  sheet.getCell(1, 1).value = `${options.companyName ? `${options.companyName} · ` : ''}${options.title || 'FACTURAS'}`;
  sheet.getCell(1, 1).font = { name: 'Arial', size: 14, bold: true };
  sheet.mergeCells(2, 1, 2, headers.length);
  sheet.getCell(2, 1).value = `${rows.length} factura${rows.length === 1 ? '' : 's'} · Generado ${generatedAt()}${options.filtersSummary ? ` · ${options.filtersSummary}` : ''}`;
  sheet.getCell(2, 1).font = { name: 'Arial', size: 9, color: { argb: 'FF555555' } };
  filterLines.forEach((text, index) => {
    const rowNumber = index + 3;
    sheet.mergeCells(rowNumber, 1, rowNumber, headers.length);
    const cell = sheet.getCell(rowNumber, 1);
    cell.value = text;
    cell.font = { name: 'Arial', size: 9, bold: true };
    cell.alignment = { wrapText: true, vertical: 'top' };
    // Las celdas unidas no ajustan su alto solas.
    sheet.getRow(rowNumber).height = 13 * Math.max(1, Math.ceil(text.length / 180));
  });
  const head = sheet.getRow(headerRow);
  headers.forEach((header, index) => {
    const cell = head.getCell(index + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
    cell.alignment = { vertical: 'middle', horizontal: index >= 7 + extra && index <= 13 + extra ? 'right' : 'left' };
  });
  const widths = [14, 12, 12, 30, 16, 20, 9, 10, 10, 14, 14, 14, 14, 14, 36];
  if (options.showReportColumns) widths.splice(7, 0, 32, 18, 22, 22);
  widths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  rows.forEach((row) => {
    const route = options.showReportColumns ? [row.products, row.remission, row.origin, row.destination] : [];
    const line = sheet.addRow([row.number, row.date, row.dueDate, row.customer, row.customerDoc, row.status, row.currency, ...route, row.items.length, row.units, row.subtotal, row.discount, row.tax, row.total, row.balance, row.notes]);
    line.font = { name: 'Arial', size: 10 };
    if (options.showReportColumns) [8, 9, 10, 11].forEach((col) => { line.getCell(col).alignment = { wrapText: true, vertical: 'top' }; });
    for (let col = 10 + extra; col <= 14 + extra; col += 1) line.getCell(col).numFmt = '#,##0.00';
    line.getCell(9 + extra).numFmt = '#,##0.###';
  });

  totalsByCurrency(rows).forEach((group, index, all) => {
    const line = sheet.addRow([all.length > 1 ? `TOTAL ${group.currency}` : 'TOTAL', `${group.count} factura${group.count === 1 ? '' : 's'}`, '', '', '', '', group.currency, ...(options.showReportColumns ? ['', '', '', ''] : []), group.products, group.units, group.subtotal, group.discount, group.tax, group.total, group.balance, '']);
    line.font = { name: 'Arial', size: 10, bold: true };
    for (let col = 1; col <= headers.length; col += 1) {
      line.getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
      line.getCell(col).border = { top: index === 0 ? { style: 'thin' } : undefined };
    }
    for (let col = 10 + extra; col <= 14 + extra; col += 1) line.getCell(col).numFmt = '#,##0.00';
    line.getCell(9 + extra).numFmt = '#,##0.###';
  });

  const withItems = rows.filter((row) => row.items.length > 0);
  if (withItems.length > 0) {
    const detail = workbook.addWorksheet('Detalle', { views: [{ state: 'frozen', ySplit: 1 }] });
    const detailHeaders = ['Factura', 'Cliente', 'Código', 'Descripción', 'Cantidad', 'Precio unitario', 'Impuesto %', 'Descuento', 'Total'];
    const detailHead = detail.addRow(detailHeaders);
    detailHead.eachCell((cell) => {
      cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
    });
    [14, 28, 14, 44, 10, 14, 11, 12, 14].forEach((width, index) => { detail.getColumn(index + 1).width = width; });
    withItems.forEach((row) => row.items.forEach((item) => {
      const line = detail.addRow([row.number, row.customer, item.code, item.description, item.quantity, item.unitPrice, item.taxRate, item.discount, item.total]);
      line.font = { name: 'Arial', size: 10 };
      [6, 8, 9].forEach((col) => { line.getCell(col).numFmt = '#,##0.00'; });
    }));
    const detailTotal = detail.addRow(['TOTAL', '', '', '', withItems.reduce((sum, row) => sum + row.units, 0)]);
    detailTotal.font = { name: 'Arial', size: 10, bold: true };
    detailTotal.getCell(5).numFmt = '#,##0.###';
    for (let col = 1; col <= 9; col += 1) detailTotal.getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
  }

  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  await previewExcelFile(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${options.fileName || 'facturas'}_${fileStamp()}.xlsx`);
}

export async function exportInvoicesPdf(rows: InvoiceExportRow[], options: InvoiceExportOptions = {}) {
  const [{ jsPDF }, autoTableModule, { previewPdfFile }] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./filePreview')]);
  const autoTable = ((autoTableModule as { default?: unknown }).default || autoTableModule) as (doc: unknown, config: unknown) => void;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 10;
  const header = () => {
    doc.setTextColor(17, 17, 17); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
    doc.text(`${options.companyName ? `${options.companyName} · ` : ''}${options.title || 'FACTURAS'}`, margin, 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(90, 90, 90);
    doc.text(`${rows.length} factura${rows.length === 1 ? '' : 's'} · Generado ${generatedAt()}`, width - margin, 12, { align: 'right' });
    if (options.filtersSummary && !filterText.length) doc.text(options.filtersSummary, margin, 17, { maxWidth: width - 2 * margin });
  };
  const extra = options.showReportColumns ? 4 : 0;
  const withRoutes = <T,>(cells: T[], route: T[]) => (options.showReportColumns ? [...cells.slice(0, 6), ...route, ...cells.slice(6)] : cells);
  // Los filtros van completos en la primera página, aunque ocupen varios renglones.
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  const filterText: string[] = (options.filterLines || []).flatMap((line) => doc.splitTextToSize(line, width - 2 * margin) as string[]);
  const filterHeight = 4;
  let startY = 22;
  if (filterText.length) {
    let y = 18;
    doc.setTextColor(30, 30, 30);
    for (const line of filterText) {
      if (y > height - 14) { doc.addPage(); y = 22; }
      doc.text(line, margin, y);
      y += filterHeight;
    }
    startY = y + 1;
  }
  autoTable(doc, {
    startY,
    margin: { left: margin, right: margin, top: 22, bottom: 12 },
    head: [withRoutes(['Factura', 'Fecha', 'Vence', 'Cliente', 'Estado', 'Mon.', options.showReportColumns ? 'Ítems' : 'Prod.', 'Unid.', 'Subtotal', 'Desc.', 'Impuesto', 'Total', 'Saldo'], ['Producto', 'Remisión', 'Origen', 'Destino'])],
    body: [...rows.map((r) => withRoutes([r.number, r.date, r.dueDate, r.customer, r.status, r.currency, String(r.items.length), r.units.toLocaleString('en-US', { maximumFractionDigits: 3 }), money(r.subtotal), money(r.discount), money(r.tax), money(r.total), money(r.balance)], [r.products, r.remission, r.origin, r.destination])),
      ...totalsByCurrency(rows).map((group, _index, all) => withRoutes([all.length > 1 ? `TOTAL ${group.currency}` : 'TOTAL', `${group.count} fact.`, '', '', '', group.currency, String(group.products), group.units.toLocaleString('en-US', { maximumFractionDigits: 3 }), money(group.subtotal), money(group.discount), money(group.tax), money(group.total), money(group.balance)], ['', '', '', '']))],
    styles: { fontSize: options.showReportColumns ? 6.5 : 8, cellPadding: options.showReportColumns ? 1 : 1.5, textColor: [30, 30, 30] },
    headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 245] },
    columnStyles: {
      // En el reporte las cifras no se parten en dos renglones, y origen y destino quedan parejos.
      ...Object.fromEntries([6, 7, 8, 9, 10, 11, 12].map((col) => [col + extra, { halign: 'right', ...(options.showReportColumns ? { cellWidth: 'wrap' } : {}) }])),
      ...(options.showReportColumns ? { 3: { cellWidth: 34 }, 6: { cellWidth: 28 }, 8: { cellWidth: 24 }, 9: { cellWidth: 28 } } : {}),
    },
    rowPageBreak: 'avoid',
    didParseCell: (data: { section: string; row: { index: number }; cell: { styles: { fontStyle: string; fillColor: number[] } } }) => {
      if (data.section === 'body' && data.row.index >= rows.length) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.fillColor = [229, 231, 235]; }
    },
    didDrawPage: header,
  });
  // Si los filtros llenaron páginas antes de la tabla, esas también llevan encabezado.
  doc.setPage(1); header();
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFontSize(7.5); doc.setTextColor(110, 110, 110);
    doc.text(`Página ${page} de ${pages}`, width - margin, height - 5, { align: 'right' });
  }
  previewPdfFile(doc.output('blob'), `${options.fileName || 'facturas'}_${fileStamp()}.pdf`);
}
