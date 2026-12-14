import { ledgerReceiptLabel } from './receiptNumber';
import { invoicesService, paymentsService } from '../services/ventas.service';
import { currencyName, shortDate, statementMoney } from './customerStatementReport';
import { paymentBank } from './customerLedger';

const OPEN = new Set(['PENDING', 'PARTIAL', 'OVERDUE', 'CREDIT']);
const DAY = 86_400_000;
/** Corte de los saldos cargados del sistema anterior: lo emitido hasta esta fecha está soportado por esa carga. */
const BALANCE_LOAD_CUTOFF = '2026-11-30';
const dayOnly = (value?: string | null) => String(value || '').slice(0, 10);
const normalizeName = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

type Line = { date: string; number: string; order: string; terms: number; due: string; total: number; paid: number; balance: number; late: number; currency: string; receipts: string[]; support: string };
type Group = { name: string; doc: string; lines: Line[]; advance: number };

async function fetchAll(loader: (page: number) => Promise<any>) {
  const all: any[] = [];
  for (let page = 1; page <= 100; page += 1) {
    // Un corte momentáneo del servidor no debe tumbar todo el reporte: se reintenta la página una vez.
    const res: any = await loader(page).catch(async () => { await new Promise((resolve) => setTimeout(resolve, 2500)); return loader(page); });
    const batch: any[] = res?.data || [];
    all.push(...batch);
    if (batch.length < 200) break;
  }
  return all;
}

async function loadGroups(onProgress?: (message: string) => void): Promise<Group[]> {
  onProgress?.('Leyendo facturas…');
  const invoices = (await fetchAll((page) => invoicesService.getAll({ page, pageSize: 200 } as any)))
    .filter((invoice) => OPEN.has(String(invoice.status).toUpperCase()) && Number(invoice.balance) > 0.01);
  onProgress?.('Leyendo recibos de caja…');
  const receipts = new Map<string, string[]>();
  // Anticipos (saldo a favor) que todavía no se aplican a ninguna factura: se restan del saldo del cliente.
  const advances = new Map<string, number>();
  for (const payment of await fetchAll((page) => paymentsService.getAll({ page, pageSize: 200, light: true } as any))) {
    if (payment.isCustomerAdvance && !(payment.invoiceId || payment.invoice?.id) && payment.isActive !== false && !/^ANULADA/i.test(String(payment.number || ''))) {
      const key = normalizeName(String(payment.customer?.name || payment.customerName || ''));
      const free = Math.max(0, Number(payment.baseAmount ?? payment.amount ?? 0) - Number(payment.advanceAppliedAmount || 0));
      if (key && free > 0) advances.set(key, (advances.get(key) || 0) + free);
    }
    const invoiceId = payment.invoiceId || payment.invoice?.id;
    if (!invoiceId || /^ANULADA/i.test(String(payment.number || '')) || Number(payment.amount) <= 0 || payment.isActive === false) continue;
    const text = `RC ${ledgerReceiptLabel(payment.number).replace(/^0+/, '')} · ${shortDate(dayOnly(payment.date))} · ${statementMoney(Number(payment.amount), String(payment.currency || 'NIO'))}${paymentBank(payment) ? ` · ${paymentBank(payment)}` : ''}${payment.reference ? ` ref. ${payment.reference}` : ''}`;
    receipts.set(invoiceId, [...(receipts.get(invoiceId) || []), text]);
  }
  const today = Date.now();
  const groups = new Map<string, Group>();
  for (const invoice of invoices) {
    const name = String(invoice.customer?.name || invoice.customerName || 'Sin cliente');
    const group = groups.get(normalizeName(name)) || { name, doc: String(invoice.customer?.taxId || invoice.customer?.ruc || ''), lines: [], advance: advances.get(normalizeName(name)) || 0 };
    const date = dayOnly(invoice.date); const due = dayOnly(invoice.dueDate) || date;
    const total = Number(invoice.total || 0); const balance = Number(invoice.balance || 0);
    group.lines.push({
      date, due, total, balance, number: String(invoice.number || ''), order: String(invoice.salesOrder?.number || invoice.orderNumber || '—'),
      terms: Math.max(0, Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY)),
      late: Math.max(0, Math.floor((today - Date.parse(`${due}T23:59:59`)) / DAY)), paid: Math.max(0, total - balance),
      currency: String(invoice.currency || 'NIO'), receipts: receipts.get(invoice.id) || [],
      support: date <= BALANCE_LOAD_CUTOFF ? 'Saldo cargado al 30/11' : 'Factura de diciembre',
    });
    groups.set(normalizeName(name), group);
  }
  const list = [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  list.forEach((group) => group.lines.sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'es', { numeric: true })));
  return list;
}

const totals = (lines: Line[], key: 'total' | 'paid' | 'balance') => {
  const map = new Map<string, number>();
  lines.forEach((line) => map.set(line.currency, (map.get(line.currency) || 0) + line[key]));
  return [...map.entries()].map(([currency, amount]) => statementMoney(amount, currency)).join(' · ') || '—';
};
/** Saldo en córdobas menos los anticipos sin aplicar. */
const netBalance = (group: Group) => group.lines.filter((l) => l.currency === 'NIO').reduce((acc, l) => acc + l.balance, 0) - group.advance;
const HEAD = ['Fecha', 'Factura', 'Pedido', 'Plazo', 'Vence', 'Total', 'Pagos', 'Saldo', 'Atraso', 'Recibos de caja aplicados', 'Soporte'];

/** Estado de cuenta de todos los clientes en un solo PDF: cada cliente con sus facturas con saldo y sus recibos. */
export async function downloadAllStatementsPdf(input: { tenantName: string; onProgress?: (message: string) => void }) {
  const groups = await loadGroups(input.onProgress);
  if (!groups.length) return false;
  input.onProgress?.('Armando el PDF…');
  const [{ jsPDF }, autoTableModule, { downloadPdfBlob }, { buildDatedDownloadFileName }, { getNovaHubLogoPng }] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), import('./pdfBrowserPreview'), import('./exportFileNames'), import('./novahubBrand'),
  ]);
  const autoTable: any = (autoTableModule as any).default || autoTableModule;
  const W = 320; const H = 180; const M = 8;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [W, H] });
  let logo = '';
  try { logo = await getNovaHubLogoPng(); } catch { logo = ''; }
  const cut = shortDate(new Date().toISOString().slice(0, 10));
  groups.forEach((group, index) => {
    if (index) doc.addPage([W, H], 'landscape');
    const header = () => {
      doc.setFillColor(1, 66, 44); doc.rect(0, 0, W, 20, 'F'); doc.setFillColor(116, 192, 68); doc.rect(0, 20, W, 1.2, 'F');
      if (logo) { try { doc.addImage(logo, 'PNG', M, 3.5, 13, 13); } catch { /* sin logo */ } }
      doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(`Estado de cuenta · ${group.name}`, M + 17, 10);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.text(`${group.doc ? `${group.doc} · ` : ''}${group.advance > 0.01 ? `Saldo neto ${statementMoney(netBalance(group))}` : `Saldo pendiente ${totals(group.lines, 'balance')}`}`, M + 17, 15.5);
      doc.text(`Corte al ${cut}`, W - M, 10, { align: 'right' }); doc.text(input.tenantName, W - M, 15.5, { align: 'right' });
    };
    autoTable(doc, {
      startY: 26, margin: { left: M, right: M, top: 26, bottom: 11 }, head: [HEAD],
      body: [
        ...group.lines.map((l) => [shortDate(l.date), l.number, l.order, String(l.terms), shortDate(l.due), statementMoney(l.total, l.currency), statementMoney(l.paid, l.currency), statementMoney(l.balance, l.currency), l.late ? `${l.late} d` : '—', l.receipts.join('\n') || 'Sin abonos', l.support]),
        ['', '', '', '', 'TOTAL', totals(group.lines, 'total'), totals(group.lines, 'paid'), totals(group.lines, 'balance'), '', '', ''],
        ...(group.advance > 0.01 ? [['', '', '', '', 'Anticipos sin aplicar', '', '', `- ${statementMoney(group.advance)}`, '', '', ''], ['', '', '', '', 'SALDO NETO', '', '', statementMoney(netBalance(group)), '', '', '']] : []),
      ],
      styles: { fontSize: 7.5, cellPadding: 1.3, textColor: [30, 41, 59], valign: 'middle' },
      headStyles: { fillColor: [1, 66, 44], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [244, 248, 245] },
      columnStyles: { 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right', fontStyle: 'bold' }, 9: { cellWidth: 62 }, 10: { cellWidth: 26 } },
      didParseCell: (data: any) => { if (data.section === 'body' && data.row.index >= group.lines.length) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.fillColor = [226, 238, 229]; } },
      didDrawPage: header,
    });
  });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139);
    doc.text(`Página ${page} de ${pages}`, W - M, H - 4, { align: 'right' }); doc.text('Generado con NovaHub', M, H - 4);
  }
  downloadPdfBlob(doc.output('blob'), buildDatedDownloadFileName(['estados_de_cuenta', 'todos_los_clientes'], 'pdf'));
  return true;
}

/** Los mismos estados de cuenta en Excel: una hoja con un bloque por cliente. */
export async function downloadAllStatementsExcel(input: { tenantName: string; onProgress?: (message: string) => void }) {
  const groups = await loadGroups(input.onProgress);
  if (!groups.length) return false;
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Estados de cuenta');
  sheet.columns = [12, 18, 12, 7, 12, 16, 16, 16, 8, 44, 24].map((width) => ({ width }));
  sheet.addRow([`${input.tenantName} · Estados de cuenta`]).font = { name: 'Arial', bold: true, size: 14 };
  sheet.addRow([`Corte al ${shortDate(new Date().toISOString().slice(0, 10))}`]).font = { name: 'Arial', size: 9 };
  const subtotalCells: string[] = [];
  groups.forEach((group) => {
    for (const currency of [...new Set(group.lines.map((l) => l.currency))]) {
      const lines = group.lines.filter((l) => l.currency === currency);
      sheet.addRow([]);
      sheet.addRow([`${group.name}${group.doc ? `  ${group.doc}` : ''} · ${currencyName(currency)}`]).font = { name: 'Arial', bold: true, size: 11 };
      const head = sheet.addRow(HEAD);
      head.eachCell((cell) => { cell.font = { name: 'Arial', bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF01422C' } }; });
      lines.forEach((l) => {
        const row = sheet.addRow([shortDate(l.date), l.number, l.order, l.terms, shortDate(l.due), l.total, l.paid, l.balance, l.late, l.receipts.join('\n') || 'Sin abonos', l.support]);
        row.font = { name: 'Arial', size: 10 }; row.alignment = { vertical: 'top', wrapText: true };
      });
      const first = head.number + 1; const last = head.number + lines.length;
      const total = sheet.addRow(['', '', '', '', 'TOTAL', { formula: `SUM(F${first}:F${last})` }, { formula: `SUM(G${first}:G${last})` }, { formula: `SUM(H${first}:H${last})` }]);
      total.font = { name: 'Arial', bold: true };
      if (currency === 'NIO' && group.advance > 0.01) {
        const advance = sheet.addRow(['', '', '', '', 'Anticipos sin aplicar', '', '', -group.advance]);
        const net = sheet.addRow(['', '', '', '', 'SALDO NETO', '', '', { formula: `H${total.number}+H${advance.number}` }]);
        advance.font = { name: 'Arial' }; net.font = { name: 'Arial', bold: true };
        [advance, net].forEach((row) => { row.getCell(8).numFmt = '#,##0.00'; });
        subtotalCells.push(`H${net.number}`);
      } else if (currency === 'NIO') subtotalCells.push(`H${total.number}`);
      for (let r = first; r <= total.number; r += 1) [6, 7, 8].forEach((c) => { sheet.getRow(r).getCell(c).numFmt = '#,##0.00'; });
    }
  });
  if (subtotalCells.length) {
    sheet.addRow([]);
    // SUM admite hasta 255 argumentos: se agrupa para cualquier cantidad de clientes.
    const chunks = Array.from({ length: Math.ceil(subtotalCells.length / 200) }, (_, i) => `SUM(${subtotalCells.slice(i * 200, (i + 1) * 200).join(',')})`);
    const grand = sheet.addRow(['', '', '', '', 'TOTAL C$', '', '', { formula: chunks.join('+') }]);
    grand.font = { name: 'Arial', bold: true, size: 12 }; grand.getCell(8).numFmt = '#,##0.00';
  }
  const url = URL.createObjectURL(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a'); link.href = url; link.download = `estados_de_cuenta_${new Date().toISOString().slice(0, 10)}.xlsx`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
