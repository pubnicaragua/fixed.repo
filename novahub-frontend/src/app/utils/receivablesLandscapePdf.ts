import { loadDebitNoteDocuments } from './debitNoteDocuments';
import { resolvePdfLogo } from './export-utils';
import { oldestFirst } from './reportOrder';
import { freeAdvanceBase } from './advances';
import { invoicesService, paymentsService } from '../services/ventas.service';
import { shortDate, statementMoney } from './customerStatementReport';

const OPEN = new Set(['PENDING', 'PARTIAL', 'OVERDUE', 'CREDIT']);
const DAY = 86_400_000;
const GREEN: [number, number, number] = [1, 66, 44];
const ACCENT: [number, number, number] = [116, 192, 68];
const dayOnly = (value?: string | null) => String(value || '').slice(0, 10);
const normalizeName = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

async function fetchAll(loader: (page: number) => Promise<any>, max = 60) {
  const all: any[] = [];
  for (let page = 1; page <= max; page += 1) {
    const res: any = await loader(page);
    const batch: any[] = res?.data || [];
    all.push(...batch);
    if (batch.length < 200) break;
  }
  return all;
}

/** Logo de la empresa sobre un recuadro blanco, sin deformarlo. */
function drawCompanyLogo(doc: any, logo: string, x: number) {
  if (!logo) return;
  try {
    const size = doc.getImageProperties(logo);
    const scale = Math.min(13 / size.width, 13 / size.height);
    doc.setFillColor(255, 255, 255); doc.roundedRect(x, 3.5, 13, 13, 1.5, 1.5, 'F');
    doc.addImage(logo, size.fileType, x + (13 - size.width * scale) / 2, 3.5 + (13 - size.height * scale) / 2, size.width * scale, size.height * scale);
  } catch { /* logo ilegible: queda el nombre de la empresa */ }
}

type Line = { date: string; number: string; remision: string; due: string; late: number; total: number; paid: number; balance: number; currency: string; receipts: string };
type Group = { name: string; doc: string; lines: Line[] };

/**
 * Cuentas por cobrar de TODOS los clientes en un solo PDF 16:9: por cliente, cada factura con su remisión,
 * lo abonado, el saldo y los recibos que se le aplicaron.
 */
export async function downloadAllReceivablesPdf(input: { tenantName: string; tenantLogo?: string | null; onProgress?: (message: string) => void; customerFilter?: (row: any) => boolean }) {
  const [{ jsPDF }, autoTableModule, { previewPdfFile }, { buildDatedDownloadFileName }] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), import('./filePreview'), import('./exportFileNames'),
  ]);
  const autoTable: any = (autoTableModule as any).default || autoTableModule;
  input.onProgress?.('Leyendo facturas…');
  const invoices = [...await fetchAll((page) => invoicesService.getAll({ page, pageSize: 200 } as any)), ...await loadDebitNoteDocuments()]
    .filter((invoice) => OPEN.has(String(invoice.status).toUpperCase()) && Number(invoice.balance) > 0.01 && (!input.customerFilter || input.customerFilter(invoice)));
  if (!invoices.length) return false;
  input.onProgress?.('Leyendo recibos…');
  const payments = await fetchAll((page) => paymentsService.getAll({ page, pageSize: 200 } as any));
  const receiptsByInvoice = new Map<string, string[]>();
  for (const payment of oldestFirst<any>(payments)) {
    const invoiceId = payment.invoiceId || payment.invoice?.id;
    if (!invoiceId || /^ANULADA/i.test(String(payment.number || '')) || Number(payment.amount) <= 0) continue;
    const text = `${String(payment.number || '').replace(/^0+/, 'RC ')} · ${shortDate(dayOnly(payment.date))} · ${statementMoney(Number(payment.amount), String(payment.currency || 'NIO'))}`;
    receiptsByInvoice.set(invoiceId, [...(receiptsByInvoice.get(invoiceId) || []), text]);
  }
  const today = Date.now();
  const groups = new Map<string, Group>();
  for (const invoice of invoices) {
    const name = String(invoice.customer?.name || invoice.customerName || 'Sin cliente');
    const key = normalizeName(name);
    const group = groups.get(key) || { name, doc: String(invoice.customer?.taxId || invoice.customer?.ruc || ''), lines: [] };
    const date = dayOnly(invoice.date); const due = dayOnly(invoice.dueDate) || date;
    const total = Number(invoice.total || 0); const balance = Number(invoice.balance || 0);
    const list = receiptsByInvoice.get(invoice.id) || [];
    group.lines.push({
      date, number: String(invoice.number || ''), remision: (invoice.remisionNumbers || []).join(', ') || '—', due,
      late: Math.max(0, Math.floor((today - Date.parse(`${due}T23:59:59`)) / DAY)), total, paid: Math.max(0, total - balance), balance,
      currency: String(invoice.currency || 'NIO'),
      receipts: list.length ? (list.length > 3 ? [`+${list.length - 3} recibos anteriores`, ...list.slice(-3)] : list).join('\n') : 'Sin abonos',
    });
    groups.set(key, group);
  }
  const customers = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  customers.forEach((group) => group.lines.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'es', { numeric: true })));
  const sumBy = (lines: Line[], key: 'total' | 'paid' | 'balance') => {
    const map = new Map<string, number>();
    lines.forEach((line) => map.set(line.currency, (map.get(line.currency) || 0) + line[key]));
    return [...map.entries()].map(([currency, amount]) => statementMoney(amount, currency)).join(' · ') || '—';
  };
  const allLines = customers.flatMap((group) => group.lines);

  input.onProgress?.('Armando el PDF…');
  const W = 320; const H = 180; const M = 10;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [W, H] });
  let logo = '';
  try { logo = await resolvePdfLogo(input.tenantLogo); } catch { logo = ''; }
  const generated = new Date();
  const stamp = `${shortDate(generated.toISOString().slice(0, 10))} ${generated.toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit' })}`;
  const band = (title: string, subtitle: string) => {
    doc.setFillColor(...GREEN); doc.rect(0, 0, W, 20, 'F');
    doc.setFillColor(...ACCENT); doc.rect(0, 20, W, 1.2, 'F');
    drawCompanyLogo(doc, logo, M);
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
    doc.text(title, M + 17, 10);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    doc.text(subtitle, M + 17, 15.5);
    doc.text(`Corte al ${stamp}`, W - M, 10, { align: 'right' });
    doc.text(input.tenantName, W - M, 15.5, { align: 'right' });
  };

  band('Cuentas por cobrar de todos los clientes', `${customers.length} clientes · ${allLines.length} facturas con saldo · Pendiente ${sumBy(allLines, 'balance')}`);
  autoTable(doc, {
    startY: 27, margin: { left: M, right: M, top: 27 },
    head: [['Cliente', 'Facturas', 'Facturado', 'Pagado', 'Pendiente', 'Vencido']],
    body: [
      ...customers.map((group) => [group.name, String(group.lines.length), sumBy(group.lines, 'total'), sumBy(group.lines, 'paid'), sumBy(group.lines, 'balance'), sumBy(group.lines.filter((line) => line.late > 0), 'balance')]),
      ['TOTAL', String(allLines.length), sumBy(allLines, 'total'), sumBy(allLines, 'paid'), sumBy(allLines, 'balance'), sumBy(allLines.filter((line) => line.late > 0), 'balance')],
    ],
    styles: { fontSize: 8, cellPadding: 1.6, textColor: [30, 41, 59] },
    headStyles: { fillColor: GREEN, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [244, 248, 245] },
    columnStyles: { 1: { halign: 'center', cellWidth: 20 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right', fontStyle: 'bold' }, 5: { halign: 'right' } },
    didParseCell: (data: any) => { if (data.row.index === customers.length) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.fillColor = [226, 238, 229]; } },
  });

  for (const group of customers) {
    doc.addPage([W, H], 'landscape');
    band(group.name, `${group.doc ? `${group.doc} · ` : ''}${group.lines.length} factura${group.lines.length === 1 ? '' : 's'} con saldo · Pendiente ${sumBy(group.lines, 'balance')}`);
    autoTable(doc, {
      startY: 27, margin: { left: M, right: M, top: 27, bottom: 12 },
      head: [['Fecha', 'Factura', 'Remisión', 'Vence', 'Atraso', 'Facturado', 'Pagado', 'Saldo', 'Recibos aplicados']],
      body: [
        ...group.lines.map((line) => [shortDate(line.date), line.number, line.remision, shortDate(line.due), line.late > 0 ? `${line.late} d` : '—', statementMoney(line.total, line.currency), statementMoney(line.paid, line.currency), statementMoney(line.balance, line.currency), line.receipts]),
        ['', '', '', '', 'TOTAL', sumBy(group.lines, 'total'), sumBy(group.lines, 'paid'), sumBy(group.lines, 'balance'), ''],
      ],
      styles: { fontSize: 8, cellPadding: 1.5, textColor: [30, 41, 59], valign: 'middle' },
      headStyles: { fillColor: GREEN, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [244, 248, 245] },
      columnStyles: { 0: { cellWidth: 20 }, 1: { cellWidth: 38 }, 2: { cellWidth: 36 }, 3: { cellWidth: 20 }, 4: { cellWidth: 16, halign: 'center' }, 5: { halign: 'right', cellWidth: 30 }, 6: { halign: 'right', cellWidth: 30 }, 7: { halign: 'right', fontStyle: 'bold', cellWidth: 30 }, 8: { cellWidth: 'auto', fontSize: 7 } },
      didParseCell: (data: any) => {
        if (data.row.index === group.lines.length) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.fillColor = [226, 238, 229]; }
        else if (data.section === 'body' && data.column.index === 4 && group.lines[data.row.index]?.late > 0) data.cell.styles.textColor = [190, 18, 60];
      },
    });
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139); doc.setFont('helvetica', 'normal');
    doc.text(`Página ${page} de ${pages}`, W - M, H - 5, { align: 'right' });
    doc.text('Generado con NovaHub', M, H - 5);
  }
  const fileName = buildDatedDownloadFileName(['cuentas_por_cobrar', 'todos_los_clientes'], 'pdf');
  previewPdfFile(doc.output('blob'), fileName);
  return true;
}

/**
 * Antigüedad de saldos de TODOS los clientes en un solo PDF: una fila por cliente con su saldo repartido por días de atraso
 * (corriente, 1-5, 6-10, 11-15 y más de 15), el porcentaje de participación y el total vencido. Una sección por moneda.
 */
export async function downloadAgingBalancesPdf(input: { tenantName: string; tenantLogo?: string | null; onProgress?: (message: string) => void; customerFilter?: (row: any) => boolean }) {
  const [{ jsPDF }, autoTableModule, { previewPdfFile }, { buildDatedDownloadFileName }] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), import('./filePreview'), import('./exportFileNames'),
  ]);
  const autoTable: any = (autoTableModule as any).default || autoTableModule;
  input.onProgress?.('Leyendo facturas…');
  const invoices = [...await fetchAll((page) => invoicesService.getAll({ page, pageSize: 200 } as any)), ...await loadDebitNoteDocuments()]
    .filter((invoice) => OPEN.has(String(invoice.status).toUpperCase()) && Number(invoice.balance) > 0.01 && (!input.customerFilter || input.customerFilter(invoice)));
  if (!invoices.length) return false;
  const today = Date.now();
  // Anticipos sin aplicar por cliente: se muestran aparte y se restan en «Saldo neto».
  input.onProgress?.('Leyendo anticipos…');
  const advances = new Map<string, number>();
  for (const payment of await fetchAll((page) => paymentsService.getAll({ page, pageSize: 200 } as any))) {
    if (input.customerFilter && !input.customerFilter(payment)) continue;
    if (!payment.isCustomerAdvance || payment.invoiceId || payment.invoice?.id || payment.isActive === false || /^ANULADA/i.test(String(payment.number || ''))) continue;
    const key = normalizeName(String(payment.customer?.name || payment.customerName || ''));
    const free = freeAdvanceBase(payment);
    if (key && free > 0) advances.set(key, (advances.get(key) || 0) + free);
  }
  type Row = { name: string; buckets: number[] };
  const byCurrency = new Map<string, Map<string, Row>>();
  for (const invoice of invoices) {
    const currency = String(invoice.currency || 'NIO');
    const name = String(invoice.customer?.name || invoice.customerName || 'Sin cliente');
    const key = normalizeName(name);
    const rows = byCurrency.get(currency) || new Map<string, Row>();
    const row = rows.get(key) || { name, buckets: [0, 0, 0, 0, 0] };
    const due = dayOnly(invoice.dueDate) || dayOnly(invoice.date);
    const late = Math.floor((today - Date.parse(`${due}T23:59:59`)) / DAY);
    const index = late <= 0 ? 0 : late <= 5 ? 1 : late <= 10 ? 2 : late <= 15 ? 3 : 4;
    row.buckets[index] += Number(invoice.balance || 0);
    rows.set(key, row); byCurrency.set(currency, rows);
  }
  input.onProgress?.('Armando el PDF…');
  const W = 320; const H = 180; const M = 10;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [W, H] });
  let logo = '';
  try { logo = await resolvePdfLogo(input.tenantLogo); } catch { logo = ''; }
  const generated = new Date();
  const stamp = `${shortDate(generated.toISOString().slice(0, 10))} ${generated.toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit' })}`;
  const band = (currency: string, count: number) => {
    doc.setFillColor(...GREEN); doc.rect(0, 0, W, 20, 'F');
    doc.setFillColor(...ACCENT); doc.rect(0, 20, W, 1.2, 'F');
    drawCompanyLogo(doc, logo, M);
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
    doc.text(`Antigüedad de saldos al ${shortDate(generated.toISOString().slice(0, 10))}`, M + 17, 10);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    doc.text(`${count} clientes · Moneda: ${currency === 'NIO' ? 'Córdobas' : currency}`, M + 17, 15.5);
    doc.text(`Generado ${stamp}`, W - M, 10, { align: 'right' });
    doc.text(input.tenantName, W - M, 15.5, { align: 'right' });
  };
  let first = true;
  for (const [currency, rowsMap] of byCurrency) {
    const rows = [...rowsMap.entries()].map(([key, row]) => ({ ...row, total: row.buckets.reduce((a, b) => a + b, 0), advance: currency === 'NIO' ? advances.get(key) || 0 : 0 })).sort((a, b) => b.total - a.total);
    const grand = rows.reduce((a, row) => a + row.total, 0) || 1;
    const sums = [0, 0, 0, 0, 0];
    rows.forEach((row) => row.buckets.forEach((value, i) => { sums[i] += value; }));
    const money = (value: number) => (Math.abs(value) < 0.005 ? '0.00' : statementMoney(value, currency));
    if (!first) doc.addPage([W, H], 'landscape');
    first = false;
    band(currency, rows.length);
    autoTable(doc, {
      startY: 27, margin: { left: M, right: M, top: 27, bottom: 12 },
      head: [['Cliente', 'Part. %', 'Saldo', 'Corriente', '1 - 5', '6 - 10', '11 - 15', 'Más de 15', 'Saldo vencido', 'Anticipos sin aplicar', 'Saldo neto']],
      body: [
        ...rows.map((row) => [row.name, `${((row.total / grand) * 100).toFixed(2)}`, money(row.total), ...row.buckets.map(money), money(row.total - row.buckets[0]), money(row.advance), money(row.total - row.advance)]),
        ['TOTAL', '100.00', money(grand === 1 && !rows.length ? 0 : rows.reduce((a, row) => a + row.total, 0)), ...sums.map(money), money(sums.slice(1).reduce((a, b) => a + b, 0)), money(rows.reduce((a, row) => a + row.advance, 0)), money(rows.reduce((a, row) => a + row.total - row.advance, 0))],
      ],
      styles: { fontSize: 7.5, cellPadding: 1.3, textColor: [30, 41, 59] },
      headStyles: { fillColor: GREEN, textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [244, 248, 245] },
      columnStyles: { 9: { halign: 'right' }, 10: { halign: 'right', fontStyle: 'bold' }, 0: { cellWidth: 62 }, 1: { halign: 'right', cellWidth: 13 }, 2: { halign: 'right', fontStyle: 'bold' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right', fontStyle: 'bold' } },
      didParseCell: (data: any) => { if (data.section === 'body' && data.row.index === rows.length) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.fillColor = [226, 238, 229]; } },
    });
  }
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139); doc.setFont('helvetica', 'normal');
    doc.text(`Página ${page} de ${pages}`, W - M, H - 5, { align: 'right' });
    doc.text('Atraso medido contra la fecha de vencimiento de cada factura · Generado con NovaHub', M, H - 5);
  }
  previewPdfFile(doc.output('blob'), buildDatedDownloadFileName(['antiguedad_de_saldos', 'todos_los_clientes'], 'pdf'));
  return true;
}
