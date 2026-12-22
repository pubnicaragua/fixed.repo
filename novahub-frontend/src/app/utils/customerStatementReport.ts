import { loadDebitNoteDocuments } from './debitNoteDocuments';
import { previewExcelFile } from './filePreview';
import { oldestFirst } from './reportOrder';
import { ledgerReceiptLabel } from './receiptNumber';
import ExcelJS from 'exceljs';
import { toast } from '@/app/services/toast';
import { invoicesService, paymentsService, salesReturnsService } from '../services/ventas.service';
import { inventoryService } from '../services/inventario.service';
import type { Invoice } from '../types';
import { formatCurrencyAmount, getCurrencySymbol } from './currency';
import { buildCustomerLedger, paymentBank, type ClosingDetail, type LedgerGroup } from './customerLedger';

const OPEN = new Set(['PENDING', 'PARTIAL', 'OVERDUE', 'CREDIT', 'ISSUED', 'SENT', 'UNPAID']);
const DAY = 86_400_000;

export type StatementRow = { id: string; date: string; number: string; order: string; terms: number; due: string; total: number; paid: number; balance: number; late: number; currency: string; receipts?: string[]; kind?: 'invoice' | 'advance' };

const dayOnly = (value?: string | null) => String(value || '').slice(0, 10);
export const shortDate = (value: string) => { const [y, m, d] = value.split('-'); return d && m && y ? `${d}/${m}/${y}` : value; };
export const statementMoney = (value: number, currency = 'NIO') => formatCurrencyAmount(value, currency);
export const currencyName = (code: string) => getCurrencySymbol(code);

/**
 * Lo pendiente de un cliente: facturas con saldo y anticipos sin aplicar (saldo a favor, en negativo).
 * Sirve igual para un cliente que para todos: se le pasan sus facturas y sus recibos.
 */
export function buildPendingRows(invoices: any[], payments: any[]): StatementRow[] {
  const receiptsByInvoice = new Map<string, string[]>();
  const advances: StatementRow[] = [];
  for (const payment of oldestFirst<any>(payments)) {
    if (/^ANULADA/i.test(String(payment.number || '')) || Number(payment.amount) <= 0 || payment.isActive === false) continue;
    const invoiceId = payment.invoiceId || payment.invoice?.id;
    const currency = String(payment.currency || 'NIO');
    if (!invoiceId) {
      const free = Math.round((Number(payment.amount) - Number(payment.advanceAppliedAmount || 0)) * 100) / 100;
      if (payment.isCustomerAdvance && free > 0.005) {
        const label = ledgerReceiptLabel(payment.number).replace(/^0+/, '');
        const date = dayOnly(payment.date);
        advances.push({ id: String(payment.id), kind: 'advance', date, number: `ANT-${label}`, order: '', terms: 0, due: date, total: -free, paid: 0, balance: -free, late: 0, currency });
      }
      continue;
    }
    const text = `RC ${ledgerReceiptLabel(payment.number).replace(/^0+/, '')} · ${shortDate(dayOnly(payment.date))} · ${statementMoney(Number(payment.amount), currency)}${paymentBank(payment) ? ` · ${paymentBank(payment)}` : ''}${payment.reference ? ` ref. ${payment.reference}` : ''}`;
    receiptsByInvoice.set(invoiceId, [...(receiptsByInvoice.get(invoiceId) || []), text]);
  }
  const today = Date.now();
  const open = invoices
    .filter((invoice: any) => Number(invoice.balance) > 0.01 && OPEN.has(String(invoice.status).toUpperCase()))
    .map((invoice: any): StatementRow => {
      const date = dayOnly(invoice.date); const due = dayOnly(invoice.dueDate) || date;
      const terms = Math.max(0, Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY));
      const late = Math.max(0, Math.floor((today - Date.parse(`${due}T23:59:59`)) / DAY));
      const total = Number(invoice.total || 0); const balance = Number(invoice.balance || 0);
      return { kind: 'invoice', receipts: receiptsByInvoice.get(invoice.id) || [], id: invoice.id, date, number: String(invoice.number || `Sin núm. ${invoice.salesOrder?.number || ''}`.trim()), order: String(invoice.salesOrder?.number || invoice.orderNumber || '0'), terms, due, total, paid: Math.max(0, total - balance), balance, late, currency: String(invoice.currency || 'NIO') };
    });
  return [...open, ...advances].sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'es', { numeric: true }));
}

/** Facturas con saldo de un cliente, con plazo, vencimiento y días de atraso. */
export async function loadCustomerStatementRows(customerId: string): Promise<StatementRow[]> {
  const all: Invoice[] = [];
  for (let page = 1; page <= 20; page += 1) {
    const res: any = await invoicesService.getAll({ customerId, page, pageSize: 200 } as any);
    const batch: Invoice[] = res?.data || [];
    all.push(...batch);
    if (batch.length < 200) break;
  }
  // Recibos oficiales de caja aplicados a cada factura, con su fecha.
  const receiptsByInvoice = new Map<string, string[]>();
  try {
    const paid: any[] = [];
    for (let page = 1; page <= 20; page += 1) {
      const res: any = await paymentsService.getAll({ customerId, page, pageSize: 200, light: true } as any);
      const batch: any[] = res?.data || [];
      paid.push(...batch);
      if (batch.length < 200) break;
    }
    // Se ordenan ya juntas todas las páginas.
    for (const payment of oldestFirst(paid)) {
        const invoiceId = payment.invoiceId || payment.invoice?.id;
        if (!invoiceId || /^ANULADA/i.test(String(payment.number || '')) || Number(payment.amount) <= 0 || payment.isActive === false) continue;
        const text = `RC ${ledgerReceiptLabel(payment.number).replace(/^0+/, '')} · ${shortDate(dayOnly(payment.date))} · ${statementMoney(Number(payment.amount), String(payment.currency || 'NIO'))}${paymentBank(payment) ? ` · ${paymentBank(payment)}` : ''}${payment.reference ? ` ref. ${payment.reference}` : ''}`;
        receiptsByInvoice.set(invoiceId, [...(receiptsByInvoice.get(invoiceId) || []), text]);
    }
  } catch { /* el estado de cuenta se muestra aunque no carguen los recibos */ }
  all.push(...await loadDebitNoteDocuments(customerId));
  const today = Date.now();
  return all
    .filter((invoice: any) => Number(invoice.balance) > 0.01 && OPEN.has(String(invoice.status).toUpperCase()))
    .map((invoice: any): StatementRow => {
      const date = dayOnly(invoice.date); const due = dayOnly(invoice.dueDate) || date;
      const terms = Math.max(0, Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY));
      const late = Math.max(0, Math.floor((today - Date.parse(`${due}T23:59:59`)) / DAY));
      const total = Number(invoice.total || 0); const balance = Number(invoice.balance || 0);
      return { receipts: receiptsByInvoice.get(invoice.id) || [], id: invoice.id, date, number: String(invoice.number || ''), order: String(invoice.salesOrder?.number || invoice.orderNumber || '0'), terms, due, total, paid: Math.max(0, total - balance), balance, late, currency: String(invoice.currency || 'NIO') };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
}

export const groupStatementByCurrency = (rows: StatementRow[]) => {
  const map = new Map<string, StatementRow[]>();
  rows.forEach((row) => map.set(row.currency, [...(map.get(row.currency) || []), row]));
  return [...map.entries()];
};

const sum = (list: StatementRow[], key: 'total' | 'paid' | 'balance') => list.reduce((acc, row) => acc + row[key], 0);
export const statementTitle = (customerName: string, customerDoc?: string | null) => `${customerName}${customerDoc ? `  ${customerDoc}` : ''}`;

export async function downloadStatementExcel(customerName: string, customerDoc: string | null | undefined, rows: StatementRow[], branding?: StatementBranding) {
  const title = statementTitle(customerName, customerDoc);
  const groups = groupStatementByCurrency(rows);
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Estado de cuenta');
    if (branding?.tenantName) sheet.addRow([branding.tenantName]).font = { bold: true, size: 12, name: 'Arial' };
    if (branding?.branchName) sheet.addRow([`Sucursal: ${branding.branchName}`]);
    sheet.addRow([title]).font = { bold: true, size: 14, name: 'Arial' };
    sheet.addRow([`Corte al ${shortDate(new Date().toISOString().slice(0, 10))}`]);
    groups.forEach(([currency, list]) => {
      sheet.addRow([]);
      sheet.addRow([currencyName(currency)]).font = { bold: true, name: 'Arial' };
      const head = sheet.addRow(['Fecha', 'Factura', 'Pedido', 'Plazo', 'Vencimiento', 'Total', 'Pagos', 'Saldo', 'Atraso']);
      head.font = { bold: true, name: 'Arial' };
      list.forEach((row) => sheet.addRow([shortDate(row.date), row.number, row.order, row.terms, shortDate(row.due), row.total, row.paid, row.balance, row.late]));
      const first = head.number + 1; const last = head.number + list.length;
      const totals = sheet.addRow(['', '', '', '', 'Totales', { formula: `SUM(F${first}:F${last})` }, { formula: `SUM(G${first}:G${last})` }, { formula: `SUM(H${first}:H${last})` }, '']);
      totals.font = { bold: true, name: 'Arial' };
      for (let r = first; r <= totals.number; r += 1) [6, 7, 8].forEach((c) => { sheet.getRow(r).getCell(c).numFmt = '#,##0.00'; });
    });
    sheet.columns = [{ width: 12 }, { width: 18 }, { width: 10 }, { width: 8 }, { width: 14 }, { width: 16 }, { width: 14 }, { width: 16 }, { width: 8 }];
    const buffer = await workbook.xlsx.writeBuffer();
    await previewExcelFile(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Estado de cuenta - ${customerName.replace(/[\\/:*?"<>|]/g, ' ').trim()}.xlsx`);
  } catch { toast.error('No se pudo generar el Excel.'); }
}

export function printStatementPdf(customerName: string, customerDoc: string | null | undefined, rows: StatementRow[], branding?: StatementBranding) {
  const title = statementTitle(customerName, customerDoc);
  const groups = groupStatementByCurrency(rows);
  const money = statementMoney;
  const esc = (value: string) => value.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
  const body = groups.map(([currency, list]) => `<h3>${esc(currencyName(currency))}</h3><table><thead><tr><th>Fecha</th><th>Factura</th><th>Pedido</th><th>Plazo</th><th>Vencimiento</th><th class="n">Total</th><th class="n">Pagos</th><th class="n">Saldo</th><th class="n">Atraso</th></tr></thead><tbody>${list.map((row) => `<tr><td>${shortDate(row.date)}</td><td>${esc(row.number)}</td><td>${esc(row.order)}</td><td>${row.terms}</td><td>${shortDate(row.due)}</td><td class="n">${money(row.total, currency)}</td><td class="n">${money(row.paid, currency)}</td><td class="n">${money(row.balance, currency)}</td><td class="n">${row.late}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="5"></td><td class="n">${money(sum(list, 'total'), currency)}</td><td class="n">${money(sum(list, 'paid'), currency)}</td><td class="n">${money(sum(list, 'balance'), currency)}</td><td></td></tr></tfoot></table>`).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title> </title><style>@page{size:auto;margin:0}body{font-family:Arial,sans-serif;font-size:11px;margin:0;padding:14mm}h2{margin:0}h3{margin:18px 0 6px}table{width:100%;border-collapse:collapse}th,td{padding:3px 6px;text-align:left}th{border-bottom:1px solid #000}.n{text-align:right}tfoot td{border-top:1px solid #000;font-weight:bold}tr{page-break-inside:avoid}</style></head><body>${brandingHeader(branding, esc)}<h2>${esc(title)}</h2><div>Corte al ${shortDate(new Date().toISOString().slice(0, 10))}</div>${body}</body></html>`;
  printHtmlFrame(html);
}

/* ───────── Reporte PDF de cuentas por cobrar (uno o varios clientes) ───────── */

export type BillingRow = StatementRow & { status: string; remisions: string };
export type ReceivablesCustomer = { id: string; name: string; doc?: string | null };

const STATUS_LABEL: Record<string, string> = { PAID: 'Pagada', PENDING: 'Pendiente', PARTIAL: 'Abono parcial', OVERDUE: 'Vencida', CREDIT: 'Crédito', ISSUED: 'Emitida', SENT: 'Enviada', UNPAID: 'Pendiente' };

/** Todo lo facturado a un cliente (sin borradores ni anuladas) con su remisión y saldo. */
export async function loadCustomerBilling(customerId: string): Promise<BillingRow[]> {
  const all: any[] = [];
  for (let page = 1; page <= 30; page += 1) {
    const res: any = await invoicesService.getAll({ customerId, page, pageSize: 200 } as any);
    const batch: any[] = res?.data || [];
    all.push(...batch);
    if (batch.length < 200) break;
  }
  all.push(...await loadDebitNoteDocuments(customerId));
  const today = Date.now();
  return all
    .filter((invoice) => !['DRAFT', 'CANCELLED', 'VOIDED'].includes(String(invoice.status).toUpperCase()))
    .map((invoice): BillingRow => {
      const date = dayOnly(invoice.date); const due = dayOnly(invoice.dueDate) || date;
      const total = Number(invoice.total || 0); const balance = Math.max(0, Number(invoice.balance || 0));
      const late = balance > 0.01 ? Math.max(0, Math.floor((today - Date.parse(`${due}T23:59:59`)) / DAY)) : 0;
      const status = String(invoice.status || '').toUpperCase();
      return {
        id: invoice.id, date, number: String(invoice.number || ''), order: String(invoice.salesOrder?.number || invoice.orderNumber || '—'),
        terms: Math.max(0, Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY)), due, total,
        paid: Math.max(0, total - balance), balance, late, currency: String(invoice.currency || 'NIO'),
        status: balance <= 0.01 ? 'Pagada' : STATUS_LABEL[status] || status, remisions: (invoice.remisionNumbers || []).join(', ') || '—',
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number));
}

const totalsText = (rows: BillingRow[], key: 'total' | 'paid' | 'balance') => {
  const byCurrency = new Map<string, number>();
  rows.forEach((row) => byCurrency.set(row.currency, (byCurrency.get(row.currency) || 0) + row[key]));
  return [...byCurrency.entries()].map(([currency, amount]) => statementMoney(amount, currency)).join(' · ') || '—';
};

/** PDF profesional: por cliente, lo facturado, lo pagado y lo pendiente con su factura y remisión. */
export async function downloadReceivablesPdf(input: { customers: ReceivablesCustomer[]; tenantName: string; tenantLogo?: string | null; onProgress?: (done: number, total: number) => void }) {
  const [{ generateConfiguredReportSectionsPDF }, { previewPdfFile }, { buildDatedDownloadFileName }] = await Promise.all([
    import('./pdfGenerator'), import('./filePreview'), import('./exportFileNames'),
  ]);
  const loaded: Array<{ customer: ReceivablesCustomer; rows: BillingRow[] }> = [];
  for (const customer of input.customers) {
    loaded.push({ customer, rows: await loadCustomerBilling(customer.id) });
    input.onProgress?.(loaded.length, input.customers.length);
  }
  const withData = loaded.filter((item) => item.rows.length);
  if (!withData.length) return false;
  const everything = withData.flatMap((item) => item.rows);
  const pending = everything.filter((row) => row.balance > 0.01);
  const overdue = pending.filter((row) => row.late > 0);
  const sections = withData.flatMap(({ customer, rows }) => groupStatementByCurrency(rows).map(([currency, list]) => ({
    id: `${customer.id}-${currency}`,
    title: `${customer.name}${customer.doc ? ` · ${customer.doc}` : ''} — ${currencyName(currency)} · Facturado ${statementMoney(sum(list, 'total'), currency)} · Pendiente ${statementMoney(sum(list, 'balance'), currency)}`,
    headers: ['Fecha', 'Factura', 'Remisión', 'Pedido', 'Vence', 'Estado', 'Facturado', 'Pagado', 'Saldo', 'Atraso (días)'],
    widths: [8, 15, 13, 8, 8, 10, 11, 11, 11, 5],
    rows: [
      ...list.map((row) => [shortDate(row.date), row.number, row.remisions, row.order, shortDate(row.due), row.status, statementMoney(row.total, currency), statementMoney(row.paid, currency), statementMoney(row.balance, currency), row.late || '']),
      ['', '', '', '', '', 'TOTAL', statementMoney(sum(list, 'total'), currency), statementMoney(sum(list, 'paid'), currency), statementMoney(sum(list, 'balance'), currency), ''],
    ],
  })));
  const customerName = withData.length === 1 ? withData[0].customer.name : 'clientes';
  const fileName = buildDatedDownloadFileName(['cuentas_por_cobrar', customerName], 'pdf');
  const report = await generateConfiguredReportSectionsPDF({
    targetKey: 'ventas.customers',
    title: withData.length === 1 ? `Cuentas por cobrar · ${withData[0].customer.name}` : 'Cuentas por cobrar por cliente',
    tenantName: input.tenantName,
    tenantLogo: input.tenantLogo || '',
    periodLabel: `Corte al ${shortDate(new Date().toISOString().slice(0, 10))}`,
    kpis: [
      { label: 'CLIENTES', value: String(withData.length), detail: 'En este reporte' },
      { label: 'FACTURADO', value: totalsText(everything, 'total'), detail: `${everything.length} facturas` },
      { label: 'PAGADO', value: totalsText(everything, 'paid'), detail: 'Abonos aplicados' },
      { label: 'PENDIENTE', value: totalsText(everything, 'balance'), detail: `${pending.length} facturas con saldo` },
      { label: 'VENCIDO', value: totalsText(overdue, 'balance'), detail: `${overdue.length} facturas atrasadas` },
    ],
    sections,
    fileName,
    format: 'letter',
    forceNative: true,
    useVectorTables: everything.length > 400,
    save: false,
  });
  previewPdfFile(report.output('blob'), fileName);
  return true;
}

/** Todas las facturas y recibos del cliente, pagados incluidos. */
export async function loadCustomerLedger(customerId: string): Promise<LedgerGroup[]> {
  const fetchAll = async (loader: (page: number) => Promise<any>) => {
    const all: any[] = [];
    for (let page = 1; page <= 50; page += 1) {
      const res: any = await loader(page);
      const batch: any[] = res?.data || [];
      all.push(...batch);
      if (batch.length < 200) break;
    }
    return all;
  };
  const [invoices, payments, returns, debitNotes] = await Promise.all([
    fetchAll((page) => invoicesService.getAll({ customerId, page, pageSize: 200 } as any)),
    fetchAll((page) => paymentsService.getAll({ customerId, page, pageSize: 200, light: true } as any)),
    // Sin permiso de notas de crédito (o sin el módulo) el historial se arma sin cupones.
    fetchAll((page) => salesReturnsService.getAll({ customerId, status: 'APPLIED', report: true, page, pageSize: 200 } as any)).catch(() => []),
    loadDebitNoteDocuments(customerId),
  ]);
  // Las facturas traen solo el id del producto; el nombre (Diésel, Bunker, Gasolina) sale del catálogo.
  const fuelByProductId = new Map<string, string>();
  await Promise.all([['diesel', 'diesel'], ['bunker', 'bunker'], ['gasolina', 'gasolina']].map(async ([key, term]) => {
    try {
      const res: any = await inventoryService.getProducts({ search: term, page: 1, pageSize: 100, includeInactive: true } as any);
      for (const product of (Array.isArray(res) ? res : res?.data || [])) if (product?.id && new RegExp(term, 'i').test(String(product.name || ''))) fuelByProductId.set(String(product.id), key);
    } catch { /* si el catálogo no responde, se clasifica por el texto de la factura */ }
  }));
  return buildCustomerLedger([...invoices, ...debitNotes], payments, fuelByProductId, returns);
}

const LEDGER_HEAD = ['Fecha', 'Documento', 'Detalle', 'Total', 'Abono', 'Saldo'];

export const ledgerPeriod = (from: string, to: string) => from && to ? `Del ${shortDate(from)} al ${shortDate(to)}` : from ? `Desde el ${shortDate(from)}` : `Corte al ${shortDate(to || new Date().toISOString().slice(0, 10))}`;

export type Closing = ClosingDetail & { currency: string; to: string };
const closingTitle = (to: string) => `Cierre al ${shortDate(to)}`;

export async function downloadLedgerExcel(customerName: string, customerDoc: string | null | undefined, groups: LedgerGroup[], period = ledgerPeriod('', ''), closings: Closing[] = [], branding?: StatementBranding) {
  try {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Historial');
    if (branding?.tenantName) sheet.addRow([branding.tenantName]).font = { bold: true, size: 12, name: 'Arial' };
    if (branding?.branchName) sheet.addRow([`Sucursal: ${branding.branchName}`]);
    sheet.addRow([statementTitle(customerName, customerDoc)]).font = { bold: true, size: 14, name: 'Arial' };
    sheet.addRow([period]);
    groups.forEach((group) => {
      sheet.addRow([]);
      sheet.addRow([currencyName(group.currency)]).font = { bold: true, name: 'Arial' };
      const head = sheet.addRow(LEDGER_HEAD);
      head.font = { bold: true, name: 'Arial' };
      group.lines.forEach((line, index) => {
        const r = head.number + index + 1;
        const carried = line.detail === 'Saldo anterior';
        sheet.addRow([shortDate(line.date), line.number, line.detail, line.charge || null, line.credit || null, carried ? line.balance : { formula: index ? `F${r - 1}+D${r}-E${r}` : `D${r}-E${r}` }]);
      });
      const first = head.number + 1; const last = head.number + group.lines.length;
      const totals = sheet.addRow(['', '', 'Totales', { formula: `SUM(D${first}:D${last})` }, { formula: `SUM(E${first}:E${last})` }, { formula: `F${last}` }]);
      totals.font = { bold: true, name: 'Arial' };
      for (let r = first; r <= totals.number; r += 1) [4, 5, 6].forEach((c) => { sheet.getRow(r).getCell(c).numFmt = '#,##0.00'; });
    });
    closings.forEach((closing) => {
      sheet.addRow([]);
      sheet.addRow([`${closingTitle(closing.to)} · ${currencyName(closing.currency)}`]).font = { bold: true, name: 'Arial' };
      sheet.addRow(['Fecha', 'Factura', '', 'Total', 'Abonado', 'Pendiente']).font = { bold: true, name: 'Arial' };
      const first = sheet.rowCount + 1;
      closing.pending.forEach((item) => { const r = sheet.rowCount + 1; sheet.addRow([shortDate(item.date), item.number, '', item.total, item.paid, { formula: `D${r}-E${r}` }]); });
      const last = sheet.rowCount;
      const totals = sheet.addRow(['', '', 'Facturas pendientes', '', '', closing.pending.length ? { formula: `SUM(F${first}:F${last})` } : 0]).number;
      sheet.addRow(['', '', 'Menos saldo a favor (anticipos)', '', '', closing.advances]);
      sheet.addRow(['', '', 'Saldo al cierre', '', '', { formula: `F${totals}-F${totals + 1}` }]).font = { bold: true, name: 'Arial' };
      for (let r = first; r <= totals + 2; r += 1) [4, 5, 6].forEach((c) => { sheet.getRow(r).getCell(c).numFmt = '#,##0.00'; });
    });
    sheet.columns = [{ width: 12 }, { width: 18 }, { width: 46 }, { width: 16 }, { width: 16 }, { width: 16 }];
    await previewExcelFile(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `Historial - ${customerName.replace(/[\\/:*?"<>|]/g, ' ').trim()}.xlsx`);
  } catch { toast.error('No se pudo generar el Excel.'); }
}

export type StatementBranding = { tenantName?: string; tenantLogo?: string | null; branchName?: string | null };

/** Encabezado con logo, empresa y sucursal. */
const brandingHeader = (branding: StatementBranding | undefined, esc: (value: string) => string) => {
  if (!branding || (!branding.tenantLogo && !branding.tenantName && !branding.branchName)) return '';
  const logo = branding.tenantLogo ? `<img src="${esc(branding.tenantLogo)}" alt="" style="max-height:48px;max-width:140px;object-fit:contain">` : '';
  const text = `<div>${branding.tenantName ? `<div style="font-size:14px;font-weight:bold">${esc(branding.tenantName)}</div>` : ''}${branding.branchName ? `<div>Sucursal: ${esc(branding.branchName)}</div>` : ''}</div>`;
  return `<div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">${logo}${text}</div>`;
};

/** Imprime sin el encabezado/pie del navegador (URL, fecha): @page sin márgenes y el margen va en el cuerpo. */
function printHtmlFrame(html: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.appendChild(frame);
  const view = frame.contentWindow; const doc = frame.contentDocument;
  if (!doc || !view) { frame.remove(); toast.error('No se pudo abrir la impresión.'); return; }
  doc.open(); doc.write(html); doc.close();
  const images = [...doc.images];
  const ready = Promise.race([
    Promise.all(images.map((img) => img.complete ? null : new Promise((resolve) => { img.onload = img.onerror = () => resolve(null); }))),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  void ready.then(() => { view.focus(); view.print(); setTimeout(() => frame.remove(), 60000); });
}

export function printLedgerPdf(customerName: string, customerDoc: string | null | undefined, groups: LedgerGroup[], period = ledgerPeriod('', ''), closings: Closing[] = [], branding?: StatementBranding) {
  const esc = (value: string) => value.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));
  const title = esc(statementTitle(customerName, customerDoc));
  const body = groups.map((group) => {
    const money = (value: number) => esc(statementMoney(value, group.currency));
    const rows = group.lines.map((line) => `<tr><td>${shortDate(line.date)}</td><td>${esc(line.number)}</td><td>${esc(line.detail)}</td><td class="n">${line.charge ? money(line.charge) : ''}</td><td class="n">${line.credit ? money(line.credit) : ''}</td><td class="n">${money(line.balance)}</td></tr>`).join('');
    return `<h3>${esc(currencyName(group.currency))}</h3><table><thead><tr>${LEDGER_HEAD.map((h, i) => `<th${i > 2 ? ' class="n"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows}<tr class="t"><td colspan="3">Totales y saldo</td><td class="n">${money(group.charged)}</td><td class="n">${money(group.credited)}</td><td class="n">${money(group.balance)}</td></tr></tbody></table>`;
  }).join('');
  const closingHtml = closings.map((closing) => {
    const money = (value: number) => esc(statementMoney(value, closing.currency));
    const rows = closing.pending.map((item) => `<tr><td>${shortDate(item.date)}</td><td>${esc(item.number)}</td><td class="n">${money(item.total)}</td><td class="n">${money(item.paid)}</td><td class="n">${money(item.open)}</td></tr>`).join('');
    const total = (label: string, value: number) => `<tr class="t"><td colspan="4">${label}</td><td class="n">${money(value)}</td></tr>`;
    return `<h3>${closingTitle(closing.to)} · ${esc(currencyName(closing.currency))}</h3><table><thead><tr><th>Fecha</th><th>Factura</th><th class="n">Total</th><th class="n">Abonado</th><th class="n">Pendiente</th></tr></thead><tbody>${rows}${total('Facturas pendientes', closing.invoices)}${total('Menos saldo a favor (anticipos)', closing.advances)}${total('Saldo al cierre', closing.balance)}</tbody></table>`;
  }).join('');
  const html = `<!doctype html><html><head><meta charset="utf-8"><title> </title><style>@page{size:auto;margin:0}body{font-family:Arial,sans-serif;font-size:11px;margin:0;padding:14mm}h2{margin:0}h3{margin:18px 0 6px}table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #ddd;padding:3px 6px;text-align:left}thead{display:table-header-group}tr{page-break-inside:avoid}.n{text-align:right}.t td{font-weight:bold;border-top:1px solid #000}</style></head><body>${brandingHeader(branding, esc)}<h2>${title}</h2><p>Estado de cuenta · ${esc(period)}</p>${body}${closingHtml}</body></html>`;
  printHtmlFrame(html);
}
