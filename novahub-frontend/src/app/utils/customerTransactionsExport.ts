import ExcelJS from 'exceljs';
import { oldestFirst } from './reportOrder';
import { generateConfiguredHistoryPDF } from './pdfGenerator';
import type { PdfDownloadFormat } from './pdfDownloadFormats';
import { formatCurrencyAmount, getCurrencySymbol } from './currency';
import { buildDownloadFileName, sanitizeDownloadPart } from './exportFileNames';
import type { CurrencyDisplayMode } from '../contexts/CurrencyContext';
import { pdfStatusLabel } from './pdfStatus';
import { resolveManagerPdfRender } from './managerPdfRender';
import { paymentMethodLabel } from './paymentMethods';

export interface CustomerTransactionExportRow {
  id?: string;
  kind?: string | null;
  number?: string | null;
  date?: string | null;
  status?: string | null;
  amount?: number | null;
  currency?: string | null;
  reportAmount?: number | null;
  reportCurrency?: string | null;
  reportRateLabel?: string | null;
  reportRateEffectiveAt?: string | null;
  description?: string | null;
  paymentMethods?: string[] | null;
  paymentReference?: string | null;
  movementNote?: string | null;
  branchName?: string | null;
}

interface CustomerTransactionsExportOptions {
  groupId?: string;
  targetKey?: string;
  rows: CustomerTransactionExportRow[];
  customerName: string;
  customerData?: Record<string, unknown>;
  tenantName: string;
  tenantLogo?: string | null;
  primaryColor?: string | null;
  branchName?: string | null;
  pdfDesign?: { settings?: Record<string, any> } | Record<string, any> | null;
  pdfFormat?: PdfDownloadFormat;
  outputCurrency?: string | null;
  displayMode?: CurrencyDisplayMode;
}

const formatDate = (value: unknown) => {
  if (!value) return '—';
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString('es-NI');
};

const formatMoney = (value: unknown, currency?: string | null, includeCode = false) => formatCurrencyAmount(value, currency || 'NIO', includeCode);
const paymentMethodText = (row: CustomerTransactionExportRow) =>
  (row.paymentMethods || []).map(paymentMethodLabel).filter((label) => label !== '—').join(' + ') || '—';

function transactionContextText(row: CustomerTransactionExportRow, fallbackBranchName?: string | null) {
  const description = row.kind === 'Pago recibido' && row.description === row.paymentReference ? '' : row.description;
  const parts = [
    description,
    row.branchName || fallbackBranchName,
    row.reportRateLabel ? `Tasa: ${row.reportRateLabel}` : '',
  ].map((value) => String(value || '').trim()).filter(Boolean);
  return [...new Set(parts)].join(' · ') || '—';
}

function transactionDetailText(row: CustomerTransactionExportRow, fallbackBranchName?: string | null) {
  const parts = [
    row.paymentReference ? `Referencia: ${row.paymentReference}` : '',
    row.movementNote ? `Nota: ${row.movementNote}` : '',
    transactionContextText(row, fallbackBranchName),
  ].filter((part) => part && part !== '—');
  return [...new Set(parts)].join(' · ') || '—';
}

function safeHex(value: string | null | undefined, fallback = '#10b981') {
  return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value) : fallback;
}

function hexToArgb(value: string) {
  return `FF${value.replace('#', '').toUpperCase()}`;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function fileStem(customerName: string) {
  return `historial_transacciones_cliente_${sanitizeDownloadPart(customerName, 'cliente').toLowerCase()}`;
}

export async function exportCustomerTransactionsExcel(options: CustomerTransactionsExportOptions) {
  const primary = safeHex(options.primaryColor);
  const originalOnly = options.displayMode === 'ORIGINAL';
  const amountHeader = originalOnly ? 'Monto original' : options.outputCurrency ? `Monto (${getCurrencySymbol(options.outputCurrency)})` : 'Monto';
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NovaHub';
  workbook.created = new Date();
  const worksheet = workbook.addWorksheet('Historial', { views: [{ state: 'frozen', ySplit: 4 }] });
  worksheet.mergeCells('A1:H1');
  const title = worksheet.getCell('A1');
  title.value = 'HISTORIAL DE TRANSACCIONES DEL CLIENTE';
  title.font = { bold: true, size: 15, color: { argb: 'FFFFFFFF' } };
  title.alignment = { horizontal: 'center', vertical: 'middle' };
  title.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hexToArgb(primary) } };
  worksheet.getRow(1).height = 28;
  worksheet.mergeCells('A2:H2');
  worksheet.getCell('A2').value = `${options.customerName} · ${options.branchName || 'Sucursal no identificada'} · ${options.tenantName}`;
  worksheet.getCell('A2').font = { italic: true, color: { argb: 'FF64748B' } };
  worksheet.mergeCells('A3:H3');
  worksheet.getCell('A3').value = `Registros: ${options.rows.length} · Generado: ${new Date().toLocaleString('es-NI')}`;
  worksheet.getCell('A3').font = { bold: true, color: { argb: hexToArgb(primary) } };
  worksheet.addRow(['Tipo', 'Número', 'Fecha', 'Estado', amountHeader, 'Método(s) de pago', 'Referencia / nota', 'Descripción / sucursal']);
  const header = worksheet.getRow(4);
  header.height = 22;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: hexToArgb(primary) } };
  });
  oldestFirst(options.rows).forEach((row, index) => {
    const excelRow = worksheet.addRow([
      row.kind || 'Transacción', row.number || '—', formatDate(row.date), pdfStatusLabel(row.status),
      originalOnly || row.reportAmount == null
        ? formatMoney(row.amount, row.currency, originalOnly || !options.outputCurrency)
        : formatMoney(row.reportAmount, row.reportCurrency, !options.outputCurrency),
      paymentMethodText(row),
      [row.paymentReference ? `Referencia: ${row.paymentReference}` : '', row.movementNote ? `Nota: ${row.movementNote}` : ''].filter(Boolean).join(' · ') || '—',
      transactionContextText(row, options.branchName || 'Sucursal'),
    ]);
    excelRow.eachCell((cell) => {
      cell.alignment = { vertical: 'middle', wrapText: true };
      if (index % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    });
    excelRow.getCell(1).font = { bold: true, color: { argb: hexToArgb(primary) } };
    excelRow.getCell(5).font = { bold: true };
  });
  worksheet.columns = [{ width: 22 }, { width: 18 }, { width: 15 }, { width: 16 }, { width: 28 }, { width: 22 }, { width: 36 }, { width: 48 }];
  worksheet.autoFilter = { from: 'A4', to: 'H4' };
  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), buildDownloadFileName([fileStem(options.customerName)], 'xlsx'));
}

export async function exportCustomerTransactionsPdf(options: CustomerTransactionsExportOptions) {
  const managerPdf = options.groupId && options.targetKey
    ? await resolveManagerPdfRender(options.groupId, options.targetKey)
    : null;
  const rows = oldestFirst(Array.isArray(options.rows) ? options.rows : []);
  const outputCurrency = options.outputCurrency ? String(options.outputCurrency).toUpperCase() : null;
  const originalOnly = options.displayMode === 'ORIGINAL';
  const amountHeader = originalOnly ? 'Monto original' : outputCurrency ? `Monto (${getCurrencySymbol(outputCurrency)})` : 'Monto';
  await generateConfiguredHistoryPDF({
    targetKey: options.targetKey || 'ventas.customer-history',
    title: 'HISTORIAL DEL CLIENTE',
    subtitle: [options.branchName, outputCurrency ? `Moneda: ${outputCurrency}` : ''].filter(Boolean).join(' · '),
    subjectLabel: 'Cliente',
    subjectName: options.customerName || '',
    subjectData: options.customerData,
    tenantName: managerPdf?.tenantName || options.tenantName || '',
    tenantLogo: managerPdf?.tenantLogo || options.tenantLogo,
    format: options.pdfFormat || 'configured',
    designOverride: managerPdf?.design || options.pdfDesign || undefined,
    rows,
    fileName: fileStem(options.customerName),
    columns: [
      { header: 'Documento', width: 17, value: (row) => [row.kind || 'Transacción', row.number].filter(Boolean).join(' ') },
      { header: 'Fecha', width: 12, align: 'left', value: (row) => formatDate(row.date) },
      { header: 'Estado', width: 11, value: (row) => pdfStatusLabel(row.status) },
      { header: amountHeader, width: 14, align: 'right', value: (row) => originalOnly || row.reportAmount == null
        ? formatMoney(row.amount, row.currency, originalOnly || !outputCurrency)
        : formatMoney(row.reportAmount, row.reportCurrency, !outputCurrency) },
      { header: 'Métodos de pago', width: 12, value: paymentMethodText },
      { header: 'Referencia / nota / sucursal', width: 34, value: (row) => transactionDetailText(row, options.branchName) },
    ],
  });
}
