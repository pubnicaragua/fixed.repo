import { previewExcelFile } from './filePreview';
import { formatDateOnly } from './dateFormat';
import { favorTerms } from './favorTerminology';
import { paymentMethodLabel } from './paymentMethods';
import { getCurrencyDecimalPlaces } from './currency';
import { displayReceiptNumber } from './receiptNumber';
import { isReceiptAdvance, receiptApplications } from './paymentReceiptDocuments';
import { getAdvanceAvailable } from '../components/ventas/ApplyAdvanceDialog';
import type { PaymentReceived } from '../types';

export interface PaymentExportRow {
  date: string;
  number: string;
  customer: string;
  currency: string;
  /** Monto del recibo; un recibo anulado va en cero. */
  amount: number;
  /** Parte del recibo pagada con saldo a favor: no es dinero nuevo. */
  favorUsed: number;
  withheld: number;
  type: string;
  appliedTo: string;
  method: string;
  bank: string;
  reference: string;
  status: string;
}

export interface PaymentExportOptions {
  filtersSummary?: string;
  companyName?: string;
}

const money = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round = (value: number) => Number(value.toFixed(getCurrencyDecimalPlaces()));
const fileStamp = () => new Date().toISOString().slice(0, 10);
const generatedAt = () => new Date().toLocaleString('es-NI', { dateStyle: 'short', timeStyle: 'short' });
const unique = (values: string[]) => [...new Set(values.filter(Boolean))].join(', ');
const methodOf = (payment: PaymentReceived) => String(payment.method || '').toUpperCase();

/** Convierte los recibos ya agrupados (uno por recibo) a filas de exportación. */
export function buildPaymentExportRows(receipts: PaymentReceived[], baseCurrency: string): PaymentExportRow[] {
  return receipts.map((receipt) => {
    const parts = receipt.payments?.length ? receipt.payments : [receipt];
    const voided = parts.every((part) => Number(part.amount || 0) === 0 && String(part.notes || '').includes('Anulado:'));
    const live = voided ? parts : parts.filter((part) => part.isActive !== false && Number(part.amount || 0) !== 0);
    const currency = String(receipt.currency || baseCurrency);
    const sameCurrency = new Set(parts.map((part) => part.currency)).size <= 1;
    const amountOf = (part: PaymentReceived) => {
      const original = Number((voided ? part.cancelledAmount : part.amount) || 0);
      if (sameCurrency) return original;
      return voided ? original * Number(part.exchangeRate || 1) : Number(part.baseAmount ?? original * Number(part.exchangeRate || 1));
    };
    const sum = (list: PaymentReceived[]) => round(list.reduce((total, part) => total + amountOf(part), 0));
    const withholding = live.filter((part) => methodOf(part) === 'WITHHOLDING');
    const received = live.filter((part) => methodOf(part) !== 'WITHHOLDING');
    const text = (value: number) => `${currency} ${money(value)}`;

    const applications = receiptApplications(received, (part) =>
      live.some((other) => other.settlesInvoice === true && (other.invoiceId || other.creditNoteId) === (part.invoiceId || part.creditNoteId)) || (parts.length === 1 && (receipt as any).concept === 'CANCELA') ? 'CANCELA' : 'ABONA', amountOf);
    const advanceParts = received.filter(isReceiptAdvance);
    const advance = sum(advanceParts);
    const generalBalance = sum(received.filter((part) => part.balanceApplicationType === 'GENERAL_BALANCE' && !part.invoiceId && !part.creditNoteId));
    const available = round(advanceParts.reduce((total, part) => total + getAdvanceAvailable(part), 0));
    const loanNumber = receipt.invoice?.customerLoan?.number;

    const lines = loanNumber
      ? [`Préstamo ${loanNumber}: ${text(sum(received))}`]
      : applications.map((item) => `${item.number} (${item.concept === 'CANCELA' ? 'Cancela' : 'Abona'}) ${text(round(item.amount))}`);
    if (generalBalance > 0) lines.push(`Saldo general ${text(generalBalance)}`);
    if (advance > 0) lines.push(`${favorTerms().Term} ${text(advance)}${!voided && receipt.isActive !== false && available < advance ? ` (disponible ${money(available)})` : ''}`);

    const types: string[] = [];
    if (loanNumber) types.push('Préstamo');
    else if (applications.length) types.push(applications.some((item) => item.kind === 'CREDIT') ? 'Crédito' : applications.length > 1 ? 'Varias facturas' : 'Factura');
    if (generalBalance > 0) types.push('Saldo general');
    if (advance > 0) types.push(applications.length ? favorTerms().Term : `Solo ${favorTerms().term}`);

    const moneyParts = received.length ? received : parts;
    const notes = parts.map((part) => String(part.notes || '').split('\n').find((line) => line.includes('Anulado:')) || '')
      .map((line) => line.slice(line.indexOf('Anulado:')).trim());

    return {
      date: formatDateOnly(receipt.date),
      number: displayReceiptNumber(String(receipt.number || '')),
      customer: receipt.customer?.name || (voided ? '' : 'Cliente'),
      currency,
      amount: voided ? 0 : sum(received),
      favorUsed: voided ? 0 : sum(received.filter((part) => methodOf(part) === 'CUSTOMER_BALANCE')),
      withheld: voided ? 0 : sum(withholding),
      type: types.join(' + ') || 'Sin documento',
      appliedTo: lines.join('\n'),
      method: unique(moneyParts.map((part) => paymentMethodLabel(methodOf(part)))),
      bank: unique(moneyParts.map((part) => part.bankAccount
        ? `${part.bankAccount.bankName || ''} ${part.bankAccount.accountNumber || ''}`.trim()
        : '')),
      reference: unique(moneyParts.map((part) => String(part.reference || '').trim())),
      status: voided ? [`Anulado (${text(sum(received))})`, unique(notes)].filter(Boolean).join(' · ') : 'Vigente',
    };
  });
}

/** Totales por moneda. El saldo a favor aplicado se descuenta del dinero recibido para no contarlo dos veces. */
function totalsByCurrency(rows: PaymentExportRow[]) {
  const groups = new Map<string, { currency: string; count: number; amount: number; favorUsed: number; withheld: number }>();
  for (const row of rows) {
    const group = groups.get(row.currency) || { currency: row.currency, count: 0, amount: 0, favorUsed: 0, withheld: 0 };
    group.count += 1; group.amount += row.amount; group.favorUsed += row.favorUsed; group.withheld += row.withheld;
    groups.set(row.currency, group);
  }
  return [...groups.values()].map((group) => ({ ...group, received: group.amount - group.favorUsed }));
}

const totalNote = (group: ReturnType<typeof totalsByCurrency>[number]) => group.favorUsed > 0
  ? `Sin contar ${money(group.favorUsed)} aplicados desde ${favorTerms().term}`
  : '';

const HEADERS = ['Fecha', 'Recibo', 'Cliente', 'Moneda', 'Monto', 'Retención', 'Tipo', 'Aplicado a', 'Método', 'Banco', 'Referencia', 'Estado'];

export async function exportPaymentsExcel(rows: PaymentExportRow[], options: PaymentExportOptions = {}) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Pagos recibidos', { views: [{ state: 'frozen', ySplit: 4 }] });
  sheet.mergeCells(1, 1, 1, HEADERS.length);
  sheet.getCell(1, 1).value = `${options.companyName ? `${options.companyName} · ` : ''}PAGOS RECIBIDOS`;
  sheet.getCell(1, 1).font = { name: 'Arial', size: 14, bold: true };
  sheet.mergeCells(2, 1, 2, HEADERS.length);
  sheet.getCell(2, 1).value = `${rows.length} recibo${rows.length === 1 ? '' : 's'} · Generado ${generatedAt()}${options.filtersSummary ? ` · ${options.filtersSummary}` : ''}`;
  sheet.getCell(2, 1).font = { name: 'Arial', size: 9, color: { argb: 'FF555555' } };
  const head = sheet.getRow(4);
  HEADERS.forEach((header, index) => {
    const cell = head.getCell(index + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
    cell.alignment = { vertical: 'middle', horizontal: index === 4 || index === 5 ? 'right' : 'left' };
  });
  [12, 14, 32, 9, 15, 12, 20, 46, 16, 28, 18, 24].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  rows.forEach((row) => {
    const line = sheet.addRow([row.date, row.number, row.customer, row.currency, row.amount, row.withheld, row.type, row.appliedTo, row.method, row.bank, row.reference, row.status]);
    line.font = { name: 'Arial', size: 10 };
    line.alignment = { vertical: 'top', wrapText: true };
    [5, 6].forEach((col) => { line.getCell(col).numFmt = '#,##0.00'; });
  });
  totalsByCurrency(rows).forEach((group) => {
    const line = sheet.addRow([`TOTAL ${group.currency}`, `${group.count} recibo${group.count === 1 ? '' : 's'}`, '', group.currency, group.received, group.withheld, '', totalNote(group)]);
    line.font = { name: 'Arial', size: 10, bold: true };
    for (let col = 1; col <= HEADERS.length; col += 1) line.getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE5E7EB' } };
    [5, 6].forEach((col) => { line.getCell(col).numFmt = '#,##0.00'; });
  });
  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  await previewExcelFile(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `pagos_recibidos_${fileStamp()}.xlsx`);
}

export async function exportPaymentsPdf(rows: PaymentExportRow[], options: PaymentExportOptions = {}) {
  const [{ jsPDF }, autoTableModule, { previewPdfFile }] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./filePreview')]);
  const autoTable = ((autoTableModule as { default?: unknown }).default || autoTableModule) as (doc: unknown, config: unknown) => void;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();
  const margin = 8;
  const header = () => {
    doc.setTextColor(17, 17, 17); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
    doc.text(`${options.companyName ? `${options.companyName} · ` : ''}PAGOS RECIBIDOS`, margin, 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(90, 90, 90);
    doc.text(`${rows.length} recibo${rows.length === 1 ? '' : 's'} · Generado ${generatedAt()}`, width - margin, 12, { align: 'right' });
    if (options.filtersSummary) doc.text(options.filtersSummary, margin, 17, { maxWidth: width - 2 * margin });
  };
  autoTable(doc, {
    startY: 22,
    margin: { left: margin, right: margin, top: 22, bottom: 12 },
    head: [['Fecha', 'Recibo', 'Cliente', 'Mon.', 'Monto', 'Retención', 'Aplicado a', 'Método', 'Banco', 'Referencia']],
    body: [
      ...rows.map((r) => [r.date, r.number, r.customer, r.currency, money(r.amount), r.withheld ? money(r.withheld) : '',
        r.status === 'Vigente' ? r.appliedTo : `${r.status}\n${r.appliedTo}`, r.method, r.bank, r.reference]),
      ...totalsByCurrency(rows).map((group) => [`TOTAL ${group.currency}`, `${group.count} rec.`, '', group.currency, money(group.received), group.withheld ? money(group.withheld) : '', totalNote(group), '', '', '']),
    ],
    styles: { fontSize: 7.5, cellPadding: 1.4, textColor: [30, 30, 30], overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 245] },
    columnStyles: { 0: { cellWidth: 17 }, 1: { cellWidth: 19 }, 2: { cellWidth: 40 }, 3: { cellWidth: 10 }, 4: { cellWidth: 23, halign: 'right' }, 5: { cellWidth: 17, halign: 'right' }, 6: { cellWidth: 70 }, 7: { cellWidth: 22 }, 8: { cellWidth: 35 } },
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
  previewPdfFile(doc.output('blob'), `pagos_recibidos_${fileStamp()}.pdf`);
}
