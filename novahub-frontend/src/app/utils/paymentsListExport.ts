import { previewExcelFile } from './filePreview';
import { resolvePdfLogo } from './export-utils';
import { currencyName, shortDate, statementMoney } from './customerStatementReport';
import { favorTerms } from './favorTerminology';
import { paymentMethodLabel } from './paymentMethods';
import { getCurrencyDecimalPlaces } from './currency';
import { displayReceiptNumber } from './receiptNumber';
import { isReceiptAdvance, receiptApplications } from './paymentReceiptDocuments';
import { getAdvanceAvailable } from '../components/ventas/ApplyAdvanceDialog';
import type { PaymentReceived } from '../types';

export interface PaymentExportRow {
  /** Fecha civil AAAA-MM-DD: ordena y se imprime como dd/mm/aaaa. */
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
  tenantName: string;
  tenantLogo?: string | null;
  userName?: string;
  dateFrom?: string;
  dateTo?: string;
  filtersSummary?: string;
}

const round = (value: number) => Number(value.toFixed(getCurrencyDecimalPlaces()));
const today = () => new Date().toISOString().slice(0, 10);
const stamp = (userName?: string) => `${userName ? `${userName} · ` : ''}${new Date().toLocaleString('es-NI')}`;
const normalizeName = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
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
    const text = (value: number) => statementMoney(value, currency);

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
    if (advance > 0) lines.push(`${favorTerms().Term} ${text(advance)}${!voided && receipt.isActive !== false && available < advance ? ` (disponible ${text(available)})` : ''}`);

    const types: string[] = [];
    if (loanNumber) types.push('Préstamo');
    else if (applications.length) types.push(applications.some((item) => item.kind === 'CREDIT') ? 'Crédito' : applications.length > 1 ? 'Varias facturas' : 'Factura');
    if (generalBalance > 0) types.push('Saldo general');
    if (advance > 0) types.push(applications.length ? favorTerms().Term : `Solo ${favorTerms().term}`);

    const moneyParts = received.length ? received : parts;
    const notes = parts.map((part) => String(part.notes || '').split('\n').find((line) => line.includes('Anulado:')) || '')
      .map((line) => line.slice(line.indexOf('Anulado:')).trim());

    return {
      date: String(receipt.date || '').slice(0, 10),
      number: displayReceiptNumber(String(receipt.number || '')),
      customer: receipt.customer?.name || (voided ? 'Números anulados' : 'Sin cliente'),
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

type Currency = { currency: string; rows: PaymentExportRow[]; amount: number; favorUsed: number };
type CustomerGroup = { name: string; currencies: Currency[] };

function currenciesOf(rows: PaymentExportRow[]): Currency[] {
  const groups = new Map<string, PaymentExportRow[]>();
  rows.forEach((row) => groups.set(row.currency, [...(groups.get(row.currency) || []), row]));
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([currency, list]) => ({
    currency,
    rows: [...list].sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'es', { numeric: true })),
    amount: round(list.reduce((total, row) => total + row.amount, 0)),
    favorUsed: round(list.reduce((total, row) => total + row.favorUsed, 0)),
  }));
}

/** Cliente por cliente, como el estado de cuenta: fichas con el mismo nombre son un solo cliente. */
export function groupPaymentRows(rows: PaymentExportRow[]): CustomerGroup[] {
  const byName = new Map<string, { name: string; rows: PaymentExportRow[] }>();
  rows.forEach((row) => {
    const key = normalizeName(row.customer);
    const found = byName.get(key) || { name: row.customer, rows: [] };
    found.rows.push(row);
    byName.set(key, found);
  });
  // Los números anulados sin cliente van al final.
  const last = (name: string) => Number(name === 'Números anulados');
  return [...byName.values()].sort((a, b) => last(a.name) - last(b.name) || a.name.localeCompare(b.name, 'es'))
    .map((item) => ({ name: item.name, currencies: currenciesOf(item.rows) }));
}

/** «Aplicado a» junta los documentos, el anticipo, la retención y, si se anuló, el motivo. */
const detailOf = (row: PaymentExportRow) => [
  row.status === 'Vigente' ? '' : row.status,
  row.appliedTo,
  row.withheld > 0 ? `Retención ${statementMoney(row.withheld, row.currency)}` : '',
].filter(Boolean).join('\n') || row.type;

const titleOf = ({ dateFrom, dateTo }: PaymentExportOptions) => {
  if (dateFrom && dateTo) return dateFrom === dateTo ? `PAGOS RECIBIDOS DEL ${shortDate(dateFrom)}` : `PAGOS RECIBIDOS DEL ${shortDate(dateFrom)} AL ${shortDate(dateTo)}`;
  if (dateFrom) return `PAGOS RECIBIDOS DESDE ${shortDate(dateFrom)}`;
  return `PAGOS RECIBIDOS AL ${shortDate(dateTo || today())}`;
};

/** Filas de cierre: el saldo a favor aplicado se resta para no contar dos veces el mismo dinero. */
const totalLines = (group: Currency, label = 'Totales'): Array<[string, number]> => group.favorUsed > 0
  ? [[label, group.amount], [`Menos ${favorTerms().term} aplicado`, -group.favorUsed], ['Dinero recibido', round(group.amount - group.favorUsed)]]
  : [[label, group.amount]];

const HEAD = ['Fecha', 'Recibo', 'Aplicado a', 'Método', 'Banco', 'Referencia', 'Monto'];

export async function exportPaymentsPdf(rows: PaymentExportRow[], options: PaymentExportOptions) {
  const [{ jsPDF }, autoTableModule, { previewPdfFile }] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./filePreview')]);
  const autoTable: any = (autoTableModule as any).default || autoTableModule;
  const W = 216; const H = 279; const M = 12; const TOP = 30;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [W, H] });
  const logo = await resolvePdfLogo(options.tenantLogo).catch(() => '');

  const header = () => {
    if (logo) {
      try {
        const size = doc.getImageProperties(logo);
        const scale = Math.min(34 / size.width, 16 / size.height);
        doc.addImage(logo, size.fileType, M, 6 + (16 - size.height * scale) / 2, size.width * scale, size.height * scale);
      } catch { /* logo ilegible: queda solo el nombre de la empresa */ }
    }
    doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(options.tenantName, W / 2 + 10, 12, { align: 'center' });
    doc.setFontSize(10); doc.text(titleOf(options), W / 2 + 10, 18, { align: 'center' });
    if (options.filtersSummary) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text(options.filtersSummary, W / 2 + 10, 23, { align: 'center', maxWidth: 140 }); }
  };

  let y = TOP;
  const ensureSpace = (needed: number) => { if (y + needed > H - 16) { doc.addPage([W, H], 'portrait'); header(); y = TOP; } };
  const table = (body: any[][], totals: number, head = true) => {
    autoTable(doc, {
      startY: y, margin: { left: M, right: M, top: TOP, bottom: 16 },
      head: head ? [HEAD] : undefined,
      body,
      theme: 'plain',
      rowPageBreak: 'avoid',
      styles: { fontSize: 7.5, cellPadding: { top: 1, bottom: 1, left: 1.2, right: 1.2 }, textColor: [30, 41, 59], overflow: 'linebreak', valign: 'top' },
      headStyles: { fontStyle: 'bold', lineWidth: { bottom: 0.3 }, lineColor: [30, 41, 59] },
      columnStyles: { 0: { cellWidth: 17 }, 1: { cellWidth: 18 }, 2: { cellWidth: 61 }, 3: { cellWidth: 21 }, 4: { cellWidth: 29 }, 5: { cellWidth: 23 }, 6: { cellWidth: 23, halign: 'right', fontStyle: 'bold' } },
      didParseCell: (data: any) => {
        if (data.section === 'head' && data.column.index === 6) data.cell.styles.halign = 'right';
        const first = body.length - totals;
        if (data.section === 'body' && data.row.index >= first) {
          data.cell.styles.fontStyle = 'bold';
          if (data.row.index === first) { data.cell.styles.lineWidth = { top: 0.3 }; data.cell.styles.lineColor = [30, 41, 59]; }
        }
      },
      didDrawPage: () => header(),
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  };
  const totalRows = (group: Currency, label?: string) => totalLines(group, label).map(([text, value]) => [
    { content: text, colSpan: 6, styles: { halign: 'right' } }, statementMoney(value, group.currency),
  ]);

  header();
  groupPaymentRows(rows).forEach((customer) => {
    ensureSpace(34);
    doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(customer.name, M, y); y += 4;
    customer.currencies.forEach((group) => {
      ensureSpace(24);
      doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text(currencyName(group.currency), M, y + 1); y += 2.5;
      const totals = totalRows(group);
      table([...group.rows.map((row) => [shortDate(row.date), row.number, detailOf(row), row.method, row.bank, row.reference, statementMoney(row.amount, row.currency)]), ...totals], totals.length);
    });
    y += 2;
  });
  currenciesOf(rows).forEach((group) => {
    ensureSpace(24);
    const totals = totalRows(group, `TOTAL GENERAL ${currencyName(group.currency)}`);
    table(totals, totals.length, false);
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139);
    doc.text(stamp(options.userName), M, H - 8); doc.text(`Página ${page} de ${pages}`, W - M, H - 8, { align: 'right' });
  }
  previewPdfFile(doc.output('blob'), `pagos_recibidos_${today()}.pdf`);
}

/** Lo mismo en Excel: una hoja, cliente por cliente y moneda por moneda, con totales por fórmula. */
export async function exportPaymentsExcel(rows: PaymentExportRow[], options: PaymentExportOptions) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Pagos recibidos');
  sheet.columns = [12, 14, 52, 18, 28, 18, 18].map((width) => ({ width }));
  const logo = await resolvePdfLogo(options.tenantLogo).catch(() => '');
  const extension = /^data:image\/(png|jpe?g)/i.exec(logo)?.[1].toLowerCase().replace('jpg', 'jpeg');
  if (extension) sheet.addImage(workbook.addImage({ base64: logo, extension: extension as 'png' | 'jpeg' }), { tl: { col: 5, row: 0 }, ext: { width: 110, height: 48 } });
  const add = (values: unknown[], bold = false, size = 10) => {
    const line = sheet.addRow(values);
    line.font = { name: 'Arial', size, bold };
    line.alignment = { vertical: 'top', wrapText: values.length > 1 };
    return line;
  };
  add([options.tenantName], true, 14);
  add([titleOf(options)], true);
  if (options.filtersSummary) add([options.filtersSummary]);
  add([stamp(options.userName)]);

  const grand = new Map<string, string[]>();
  groupPaymentRows(rows).forEach((customer) => {
    sheet.addRow([]);
    add([customer.name], true, 11);
    customer.currencies.forEach((group) => {
      add([currencyName(group.currency)], true);
      const head = add(HEAD, true);
      head.eachCell((cell) => { cell.border = { bottom: { style: 'thin' } }; });
      const first = head.number + 1;
      group.rows.forEach((row) => add([shortDate(row.date), row.number, detailOf(row), row.method, row.bank, row.reference, row.amount]).getCell(7).numFmt = '#,##0.00');
      const last = head.number + group.rows.length;
      totalLines(group).forEach(([label, value], index, all) => {
        const formula = index === 0 ? `SUM(G${first}:G${last})` : index === all.length - 1 ? `G${last + 1}+G${last + 2}` : null;
        const line = add(['', '', '', '', '', label, formula ? { formula, result: value } : value], true);
        line.getCell(7).numFmt = '#,##0.00';
        if (index === 0) grand.set(group.currency, [...(grand.get(group.currency) || []), `G${line.number}`]);
      });
    });
  });
  sheet.addRow([]);
  currenciesOf(rows).forEach((group) => {
    const cells = grand.get(group.currency) || [];
    totalLines(group, 'TOTAL GENERAL').forEach(([label, value], index, all) => {
      const at = sheet.rowCount + 1;
      // Excel admite hasta 255 argumentos por SUM: con muchos clientes la suma va en cadena.
      const formula = index === 0 ? cells.join('+') : index === all.length - 1 ? `G${at - 2}+G${at - 1}` : '';
      add(['', '', '', '', currencyName(group.currency), label, formula && formula.length < 8000 ? { formula, result: value } : value], true).getCell(7).numFmt = '#,##0.00';
    });
  });
  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  await previewExcelFile(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `pagos_recibidos_${today()}.xlsx`);
}
