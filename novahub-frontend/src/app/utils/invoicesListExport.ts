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
  items: Array<{ code: string; description: string; quantity: number; unitPrice: number; taxRate: number; discount: number; total: number }>;
}

export interface InvoiceExportOptions {
  /** Texto con los filtros aplicados (estado, fechas, búsqueda). */
  filtersSummary?: string;
  companyName?: string;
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
      || (invoice.customer as { documentNumber?: string } | undefined)?.documentNumber || ''),
    status: statusLabel(invoice),
    currency: String(invoice.currency || ''),
    subtotal: Number(invoice.subtotal || 0),
    discount: Number(invoice.discountAmount || 0),
    tax: Number(invoice.taxAmount || 0),
    total: Number(invoice.total || 0),
    balance: balanceOf(invoice),
    notes: String(invoice.notes || ''),
    units: (invoice.items || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0),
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
  const sheet = workbook.addWorksheet('Facturas', { views: [{ state: 'frozen', ySplit: 4 }] });
  sheet.mergeCells(1, 1, 1, HEADERS.length);
  sheet.getCell(1, 1).value = `${options.companyName ? `${options.companyName} · ` : ''}FACTURAS`;
  sheet.getCell(1, 1).font = { name: 'Arial', size: 14, bold: true };
  sheet.mergeCells(2, 1, 2, HEADERS.length);
  sheet.getCell(2, 1).value = `${rows.length} factura${rows.length === 1 ? '' : 's'} · Generado ${generatedAt()}${options.filtersSummary ? ` · ${options.filtersSummary}` : ''}`;
  sheet.getCell(2, 1).font = { name: 'Arial', size: 9, color: { argb: 'FF555555' } };
  const head = sheet.getRow(4);
  HEADERS.forEach((header, index) => {
    const cell = head.getCell(index + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
    cell.alignment = { vertical: 'middle', horizontal: index >= 7 && index <= 13 ? 'right' : 'left' };
  });
  [14, 12, 12, 30, 16, 20, 9, 10, 10, 14, 14, 14, 14, 14, 36].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  rows.forEach((row) => {
    const line = sheet.addRow([row.number, row.date, row.dueDate, row.customer, row.customerDoc, row.status, row.currency, row.items.length, row.units, row.subtotal, row.discount, row.tax, row.total, row.balance, row.notes]);
    line.font = { name: 'Arial', size: 10 };
    for (let col = 10; col <= 14; col += 1) line.getCell(col).numFmt = '#,##0.00';
    line.getCell(9).numFmt = '#,##0.###';
  });

  totalsByCurrency(rows).forEach((group, index, all) => {
    const line = sheet.addRow([all.length > 1 ? `TOTAL ${group.currency}` : 'TOTAL', `${group.count} factura${group.count === 1 ? '' : 's'}`, '', '', '', '', group.currency, group.products, group.units, group.subtotal, group.discount, group.tax, group.total, group.balance, '']);
    line.font = { name: 'Arial', size: 10, bold: true };
    for (let col = 1; col <= HEADERS.length; col += 1) {
      line.getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
      line.getCell(col).border = { top: index === 0 ? { style: 'thin' } : undefined };
    }
    for (let col = 10; col <= 14; col += 1) line.getCell(col).numFmt = '#,##0.00';
    line.getCell(9).numFmt = '#,##0.###';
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
  const url = URL.createObjectURL(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `facturas_${fileStamp()}.xlsx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function exportInvoicesPdf(rows: InvoiceExportRow[], options: InvoiceExportOptions = {}) {
  const [{ jsPDF }, autoTableModule, { downloadPdfBlob }] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./pdfBrowserPreview')]);
  const autoTable = ((autoTableModule as { default?: unknown }).default || autoTableModule) as (doc: unknown, config: unknown) => void;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 10;
  const header = () => {
    doc.setTextColor(17, 17, 17); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
    doc.text(`${options.companyName ? `${options.companyName} · ` : ''}FACTURAS`, margin, 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(90, 90, 90);
    doc.text(`${rows.length} factura${rows.length === 1 ? '' : 's'} · Generado ${generatedAt()}`, width - margin, 12, { align: 'right' });
    if (options.filtersSummary) doc.text(options.filtersSummary, margin, 17, { maxWidth: width - 2 * margin });
  };
  autoTable(doc, {
    startY: 22,
    margin: { left: margin, right: margin, top: 22, bottom: 12 },
    head: [['Factura', 'Fecha', 'Vence', 'Cliente', 'Estado', 'Mon.', 'Prod.', 'Unid.', 'Subtotal', 'Desc.', 'Impuesto', 'Total', 'Saldo']],
    body: [...rows.map((r) => [r.number, r.date, r.dueDate, r.customer, r.status, r.currency, String(r.items.length), r.units.toLocaleString('en-US', { maximumFractionDigits: 3 }), money(r.subtotal), money(r.discount), money(r.tax), money(r.total), money(r.balance)]),
      ...totalsByCurrency(rows).map((group, _index, all) => [all.length > 1 ? `TOTAL ${group.currency}` : 'TOTAL', `${group.count} fact.`, '', '', '', group.currency, String(group.products), group.units.toLocaleString('en-US', { maximumFractionDigits: 3 }), money(group.subtotal), money(group.discount), money(group.tax), money(group.total), money(group.balance)])],
    styles: { fontSize: 8, cellPadding: 1.5, textColor: [30, 30, 30] },
    headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 245] },
    columnStyles: { 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' }, 10: { halign: 'right' }, 11: { halign: 'right' }, 12: { halign: 'right' } },
    didParseCell: (data: { section: string; row: { index: number }; cell: { styles: { fontStyle: string; fillColor: number[] } } }) => {
      if (data.section === 'body' && data.row.index >= rows.length) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.fillColor = [229, 231, 235]; }
    },
    didDrawPage: header,
  });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFontSize(7.5); doc.setTextColor(110, 110, 110);
    doc.text(`Página ${page} de ${pages}`, width - margin, height - 5, { align: 'right' });
  }
  downloadPdfBlob(doc.output('blob'), `facturas_${fileStamp()}.pdf`);
}
