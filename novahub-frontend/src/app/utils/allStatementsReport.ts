import { loadDebitNoteDocuments } from './debitNoteDocuments';
import { previewExcelFile } from './filePreview';
import ExcelJS from 'exceljs';
import { invoicesService, paymentsService } from '../services/ventas.service';
import { buildPendingRows, currencyName, groupStatementByCurrency, shortDate, statementMoney, type StatementRow } from './customerStatementReport';
import { resolvePdfLogo } from './export-utils';

export type AllStatementsInput = { tenantName: string; tenantLogo?: string | null; userName?: string; onProgress?: (message: string) => void; customerFilter?: (row: any) => boolean };
type Customer = { name: string; rows: StatementRow[] };

const normalizeName = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const today = () => new Date().toISOString().slice(0, 10);
const stamp = (userName?: string) => `${userName ? `${userName} · ` : ''}${new Date().toLocaleString('es-NI')}`;
const sum = (list: StatementRow[], key: 'total' | 'paid' | 'balance') => Math.round(list.reduce((acc, row) => acc + row[key], 0) * 100) / 100;

async function fetchAll(loader: (page: number) => Promise<any>) {
  const all: any[] = [];
  for (let page = 1; page <= 200; page += 1) {
    // Un corte momentáneo del servidor no debe tumbar todo el reporte: se reintenta la página una vez.
    const res: any = await loader(page).catch(async () => { await new Promise((resolve) => setTimeout(resolve, 2500)); return loader(page); });
    const batch: any[] = res?.data || [];
    all.push(...batch);
    if (batch.length < 200) break;
  }
  return all;
}

/** Cliente por cliente, solo lo pendiente: facturas con saldo y saldo a favor (sin historial). */
async function loadCustomers(input: AllStatementsInput): Promise<Customer[]> {
  input.onProgress?.('Leyendo facturas…');
  const invoices = await fetchAll((page) => invoicesService.getAll({ page, pageSize: 200 } as any));
  invoices.push(...await loadDebitNoteDocuments());
  input.onProgress?.('Leyendo recibos de caja…');
  const payments = await fetchAll((page) => paymentsService.getAll({ page, pageSize: 200, light: true } as any));
  const byName = new Map<string, { name: string; invoices: any[]; payments: any[] }>();
  // Un mismo cliente puede tener varias fichas con el mismo nombre: su estado de cuenta es uno solo.
  const bucket = (row: any) => {
    const name = String(row.customer?.name || row.customerName || 'Sin cliente');
    const key = normalizeName(name);
    const found = byName.get(key) || { name, invoices: [], payments: [] };
    byName.set(key, found);
    return found;
  };
  const allowed = input.customerFilter || (() => true);
  invoices.filter(allowed).forEach((invoice) => bucket(invoice).invoices.push(invoice));
  payments.filter(allowed).forEach((payment) => bucket(payment).payments.push(payment));
  return [...byName.values()]
    .map((item) => ({ name: item.name, rows: buildPendingRows(item.invoices, item.payments) }))
    .filter((item) => item.rows.length)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

const HEAD = ['Fecha', 'Factura', 'Pedido', 'Plazo', 'Vencimiento', 'Total', 'Pagos', 'Saldo', 'Atraso'];

export async function downloadAllStatementsPdf(input: AllStatementsInput) {
  const customers = await loadCustomers(input);
  if (!customers.length) return false;
  input.onProgress?.('Armando el PDF…');
  const [{ jsPDF }, autoTableModule, { previewPdfFile }, { buildDatedDownloadFileName }] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), import('./filePreview'), import('./exportFileNames'),
  ]);
  const autoTable: any = (autoTableModule as any).default || autoTableModule;
  const W = 216; const H = 279; const M = 12; const TOP = 30;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [W, H] });
  const logo = await resolvePdfLogo(input.tenantLogo).catch(() => '');

  const header = () => {
    let x = M;
    if (logo) {
      try {
        const size = doc.getImageProperties(logo);
        const scale = Math.min(34 / size.width, 16 / size.height);
        doc.addImage(logo, size.fileType, M, 6 + (16 - size.height * scale) / 2, size.width * scale, size.height * scale);
        x = M + size.width * scale + 5;
      } catch { /* logo ilegible: queda solo el nombre de la empresa */ }
    }
    doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(input.tenantName, W / 2 + 10, 12, { align: 'center' });
    doc.setFontSize(10); doc.text(`SALDOS DE CARTERA AL ${shortDate(today())}`, W / 2 + 10, 18, { align: 'center' });
    if (x > M) doc.setDrawColor(200); // el logo queda a la izquierda del título
  };

  let y = TOP;
  const ensureSpace = (needed: number) => { if (y + needed > H - 16) { doc.addPage([W, H], 'portrait'); header(); y = TOP; } };
  header();
  customers.forEach((customer) => {
    ensureSpace(34);
    doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(customer.name, M, y); y += 4;
    groupStatementByCurrency(customer.rows).forEach(([currency, list]) => {
      ensureSpace(24);
      doc.setFontSize(9); doc.text(currencyName(currency), M, y + 1); y += 2.5;
      autoTable(doc, {
        startY: y, margin: { left: M, right: M, top: TOP, bottom: 16 },
        head: [HEAD],
        body: [
          ...list.map((row) => [shortDate(row.date), row.number, row.order, row.terms, shortDate(row.due), statementMoney(row.total, currency), statementMoney(row.paid, currency), statementMoney(row.balance, currency), row.late || '']),
          ['', '', '', '', 'Totales', statementMoney(sum(list, 'total'), currency), statementMoney(sum(list, 'paid'), currency), statementMoney(sum(list, 'balance'), currency), ''],
        ],
        theme: 'plain',
        styles: { fontSize: 8, cellPadding: { top: 1, bottom: 1, left: 1.5, right: 1.5 }, textColor: [30, 41, 59] },
        headStyles: { fontStyle: 'bold', lineWidth: { bottom: 0.3 }, lineColor: [30, 41, 59] },
        columnStyles: { 5: { halign: 'right' }, 6: { halign: 'right' }, 7: { halign: 'right', fontStyle: 'bold' }, 8: { halign: 'right' } },
        didParseCell: (data: any) => {
          if (data.section === 'head' && data.column.index >= 5) data.cell.styles.halign = 'right';
          if (data.section === 'body' && data.row.index === list.length) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.lineWidth = { top: 0.3 }; data.cell.styles.lineColor = [30, 41, 59]; }
        },
        didDrawPage: () => header(),
      });
      y = (doc as any).lastAutoTable.finalY + 5;
    });
    y += 2;
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139);
    doc.text(stamp(input.userName), M, H - 8); doc.text(`Página ${page} de ${pages}`, W - M, H - 8, { align: 'right' });
  }
  previewPdfFile(doc.output('blob'), buildDatedDownloadFileName(['estados_de_cuenta', 'todos_los_clientes'], 'pdf'));
  return true;
}

/** Lo mismo en Excel: una hoja, cliente por cliente y moneda por moneda, con totales por fórmula. */
export async function downloadAllStatementsExcel(input: AllStatementsInput) {
  const customers = await loadCustomers(input);
  if (!customers.length) return false;
  input.onProgress?.('Armando el Excel…');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Saldos de cartera');
  sheet.columns = [12, 18, 10, 8, 14, 17, 17, 17, 8].map((width) => ({ width }));
  const logo = await resolvePdfLogo(input.tenantLogo).catch(() => '');
  const extension = /^data:image\/(png|jpe?g)/i.exec(logo)?.[1].toLowerCase().replace('jpg', 'jpeg');
  if (extension) sheet.addImage(workbook.addImage({ base64: logo, extension: extension as 'png' | 'jpeg' }), { tl: { col: 7, row: 0 }, ext: { width: 110, height: 48 } });
  const font = (row: ExcelJS.Row, bold = false) => { row.font = { name: 'Arial', size: 10, bold }; };
  sheet.addRow([input.tenantName]).font = { name: 'Arial', bold: true, size: 14 };
  font(sheet.addRow([`SALDOS DE CARTERA AL ${shortDate(today())}`]), true);
  font(sheet.addRow([stamp(input.userName)]));
  customers.forEach((customer) => {
    sheet.addRow([]);
    sheet.addRow([customer.name]).font = { name: 'Arial', bold: true, size: 11 };
    groupStatementByCurrency(customer.rows).forEach(([currency, list]) => {
      font(sheet.addRow([currencyName(currency)]), true);
      const head = sheet.addRow(HEAD);
      head.eachCell((cell) => { cell.font = { name: 'Arial', bold: true }; cell.border = { bottom: { style: 'thin' } }; });
      const first = head.number + 1;
      list.forEach((row) => font(sheet.addRow([shortDate(row.date), row.number, row.order, row.terms, shortDate(row.due), row.total, row.paid, row.balance, row.late || null])));
      const last = head.number + list.length;
      const totals = sheet.addRow(['', '', '', '', 'Totales', { formula: `SUM(F${first}:F${last})`, result: sum(list, 'total') }, { formula: `SUM(G${first}:G${last})`, result: sum(list, 'paid') }, { formula: `SUM(H${first}:H${last})`, result: sum(list, 'balance') }, '']);
      font(totals, true);
      for (let r = first; r <= totals.number; r += 1) [6, 7, 8].forEach((c) => { sheet.getRow(r).getCell(c).numFmt = '#,##0.00'; });
    });
  });
  await previewExcelFile(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `estados_de_cuenta_${today()}.xlsx`);
  return true;
}
