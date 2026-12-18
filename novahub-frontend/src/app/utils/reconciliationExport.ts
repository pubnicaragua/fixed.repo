import ExcelJS from 'exceljs';
import { exportToCsv } from './exportUtils';
import { buildDownloadFileName } from './exportFileNames';
import { DEFAULT_RECONCILIATION_PRINT_CONFIG, type Reconciliation, type ReconciliationPrintConfig } from '../services/ventas.service';

const STATUS_LABEL: Record<string, string> = { ACTIVE: 'Vigente', VOIDED: 'Anulada', VOIDING: 'Anulando' };
const MODE_LABEL: Record<string, string> = { CANCEL: 'Cancela', PARTIAL: 'Abona' };

export const reconciliationStatusLabel = (status: string) => STATUS_LABEL[status] || status;
export const reconciliationModeLabel = (mode: string) => MODE_LABEL[mode] || mode;

const HEADERS = ['N° Conciliación', 'Fecha', 'Cliente', 'Estado', 'Origen', 'Factura', 'Aplicación', 'Monto', 'Moneda', 'Tasa', 'Equivalente base', 'Cobro generado', 'Notas'];

/** Una fila por cada par origen → factura, para que el archivo se pueda filtrar y sumar. */
export function reconciliationRows(items: Reconciliation[]): Array<Array<string | number>> {
  return items.flatMap((item) => (item.lines.length ? item.lines : [null]).map((line) => [
    item.number,
    String(item.date || '').slice(0, 10),
    item.customer?.name || '',
    reconciliationStatusLabel(item.status),
    line ? (line.sourceNumber || (line.sourceType === 'OTHER_FAVOR' ? 'Devoluciones / saldo de apertura' : '')) : '',
    line?.invoiceNumber || '',
    line ? reconciliationModeLabel(line.mode) : '',
    line ? line.amount : '',
    line?.currency || '',
    line ? line.exchangeRate : '',
    line ? line.baseAmount : '',
    line?.paymentNumber || '',
    item.notes || '',
  ]));
}

export function exportReconciliationsCsv(items: Reconciliation[]) {
  exportToCsv(buildDownloadFileName(['conciliaciones'], 'csv', true), [HEADERS, ...reconciliationRows(items)]);
}

export async function exportReconciliationsXlsx(items: Reconciliation[]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Conciliaciones');
  sheet.addRow(HEADERS);
  sheet.getRow(1).font = { bold: true };
  for (const row of reconciliationRows(items)) sheet.addRow(row);
  sheet.columns.forEach((column, index) => { column.width = [16, 12, 30, 12, 24, 16, 12, 14, 9, 10, 16, 16, 30][index] || 14; });
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  const buffer = await workbook.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = buildDownloadFileName(['conciliaciones'], 'xlsx', true);
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string));

/** Comprobante imprimible (guardable como PDF desde el diálogo de impresión del navegador). */
const PAPER_CSS: Record<string, string> = { A4: 'A4', LETTER: 'Letter', HALF_LETTER: '8.5in 5.5in' };

/** Comprobante imprimible. Lo que muestra lo decide la configuración de ventas de toda la empresa. */
export function printReconciliation(
  item: Reconciliation,
  formatAmount: (amount: number, currency: string) => string,
  config: ReconciliationPrintConfig = DEFAULT_RECONCILIATION_PRINT_CONFIG,
  companyName = '',
) {
  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) return false;
  type PrintColumn = { show: boolean; head: string; cell: (line: Reconciliation['lines'][number]) => string; right?: boolean };
  const columns: PrintColumn[] = ([
    { show: config.showOrigin, head: 'Origen', cell: (line) => escapeHtml(line.sourceNumber || 'Devoluciones / apertura') },
    { show: true, head: 'Factura', cell: (line) => escapeHtml(line.invoiceNumber) },
    { show: true, head: 'Aplicación', cell: (line) => escapeHtml(reconciliationModeLabel(line.mode)) },
    { show: true, head: 'Monto', right: true, cell: (line) => escapeHtml(formatAmount(line.amount, line.currency)) },
    { show: config.showOriginalAmounts, head: 'Equivalente base', right: true, cell: (line) => escapeHtml(formatAmount(line.baseAmount, item.currency)) },
    { show: config.showExchangeRate, head: 'Tasa', right: true, cell: (line) => escapeHtml(line.exchangeRate) },
    { show: config.showPaymentNumber, head: 'Cobro', cell: (line) => escapeHtml(line.paymentNumber || '') },
  ] as PrintColumn[]).filter((column) => column.show);
  const rows = item.lines.map((line) => `<tr>${columns.map((column) => `<td${column.right ? ' style="text-align:right"' : ''}>${column.cell(line)}</td>`).join('')}</tr>`).join('');
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(item.number)}</title><style>
    @page{size:${PAPER_CSS[config.paperSize] || 'A4'};margin:14mm}
    body{font-family:Arial,sans-serif;margin:0;color:#111}h1{font-size:20px;margin:0 0 4px}p{margin:2px 0;font-size:13px}
    table{width:100%;border-collapse:collapse;margin-top:18px;font-size:12px}th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}th{background:#f3f4f6}
    .void{color:#b91c1c;font-weight:700}.company{font-size:15px;font-weight:700}.muted{color:#555}
    .sign{display:flex;gap:48px;margin-top:56px}.sign div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center;font-size:12px}</style></head><body>
    ${config.showCompanyName && companyName ? `<p class="company">${escapeHtml(companyName)}</p>` : ''}
    ${config.headerText ? `<p class="muted">${escapeHtml(config.headerText)}</p>` : ''}
    <h1>Conciliación ${escapeHtml(item.number)}</h1>
    ${config.showCustomer ? `<p>Cliente: <b>${escapeHtml(item.customer?.name || '')}</b></p>` : ''}
    <p>Fecha: ${escapeHtml(String(item.date || '').slice(0, 10))}${config.showStatus ? ` · Estado: ${escapeHtml(reconciliationStatusLabel(item.status))}` : ''}</p>
    ${item.status === 'VOIDED' ? `<p class="void">Anulada${item.voidReason ? `: ${escapeHtml(item.voidReason)}` : ''}</p>` : ''}
    ${config.showNotes && item.notes ? `<p>Notas: ${escapeHtml(item.notes)}</p>` : ''}
    <table><thead><tr>${columns.map((column) => `<th>${column.head}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
    <p style="margin-top:14px"><b>Total aplicado:</b> ${escapeHtml(formatAmount(item.totalBase, item.currency))}</p>
    ${config.showSignatures ? '<div class="sign"><div>Elaborado por</div><div>Recibido por (cliente)</div></div>' : ''}
    ${config.footerText ? `<p class="muted" style="margin-top:24px">${escapeHtml(config.footerText)}</p>` : ''}
    <script>window.onload=function(){window.print();}</script></body></html>`);
  win.document.close();
  return true;
}
