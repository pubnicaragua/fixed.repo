import ExcelJS from 'exceljs';
import { invoicesService, paymentsService } from '../services/ventas.service';
import { currencyName, ledgerPeriod, shortDate, statementMoney } from './customerStatementReport';
import { buildCustomerLedger, filterLedger, type LedgerGroup } from './customerLedger';
import { resolvePdfLogo } from './export-utils';

export type AllStatementsInput = { tenantName: string; tenantLogo?: string | null; from?: string; to?: string; onProgress?: (message: string) => void };
type Customer = { name: string; groups: LedgerGroup[] };

const normalizeName = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const round = (value: number) => Math.round(value * 100) / 100;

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

/** Todas las facturas y recibos de cada cliente (pagados incluidos), recortados a las fechas elegidas. */
async function loadCustomers(input: AllStatementsInput): Promise<Customer[]> {
  input.onProgress?.('Leyendo facturas…');
  const invoices = await fetchAll((page) => invoicesService.getAll({ page, pageSize: 200 } as any));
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
  // Una factura que todavía no tiene número se identifica por su pedido.
  invoices.forEach((invoice) => bucket(invoice).invoices.push(invoice.number ? invoice : { ...invoice, number: `Sin núm. ${invoice.salesOrder?.number || ''}`.trim() }));
  payments.forEach((payment) => bucket(payment).payments.push(payment));
  return [...byName.values()]
    .map((item) => ({ name: item.name, groups: filterLedger(buildCustomerLedger(item.invoices, item.payments), input.from || '', input.to || '') }))
    .filter((item) => item.groups.length)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

/** Saldo con el que arranca el periodo (lo anterior a la fecha inicial). */
const openingOf = (group: LedgerGroup) => (group.lines[0]?.detail === 'Saldo anterior' ? group.lines[0].balance : 0);
const balanceText = (value: number, currency: string) => value < -0.005 ? `${statementMoney(-value, currency)} a favor` : statementMoney(value, currency);
const summaryRows = (customers: Customer[]) => customers.flatMap((customer) => customer.groups.map((group) => ({ name: customer.name, currency: group.currency, opening: openingOf(group), charged: group.charged, credited: group.credited, balance: group.balance })));

const HEAD = ['Fecha', 'Referencia', 'Detalle', 'Total', 'Abono', 'Saldo'];
const SUMMARY_HEAD = ['Cliente', 'Moneda', 'Saldo anterior', 'Total', 'Abonos', 'Saldo final'];

export async function downloadAllStatementsPdf(input: AllStatementsInput) {
  const customers = await loadCustomers(input);
  if (!customers.length) return false;
  input.onProgress?.('Armando el PDF…');
  const [{ jsPDF }, autoTableModule, { downloadPdfBlob }, { buildDatedDownloadFileName }] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), import('./pdfBrowserPreview'), import('./exportFileNames'),
  ]);
  const autoTable: any = (autoTableModule as any).default || autoTableModule;
  const W = 320; const H = 180; const M = 8; const TOP = 28;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [W, H] });
  const logo = await resolvePdfLogo(input.tenantLogo).catch(() => '');
  const period = ledgerPeriod(input.from || '', input.to || '');

  const header = (title: string, subtitle: string) => {
    doc.setFillColor(255, 255, 255); doc.rect(0, 0, W, TOP - 2, 'F');
    let x = M;
    if (logo) {
      try {
        const size = doc.getImageProperties(logo);
        const scale = Math.min(34 / size.width, 16 / size.height);
        doc.addImage(logo, size.fileType, M, 4 + (16 - size.height * scale) / 2, size.width * scale, size.height * scale);
        x = M + size.width * scale + 5;
      } catch { /* logo ilegible: queda solo el nombre de la empresa */ }
    }
    doc.setTextColor(1, 66, 44); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(title, x, 11);
    doc.setTextColor(71, 85, 105); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(subtitle, x, 17);
    doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text(input.tenantName, W - M, 11, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(period, W - M, 17, { align: 'right' });
    doc.setFillColor(1, 66, 44); doc.rect(M, 22.5, W - M * 2, 0.8, 'F');
  };
  const base = {
    margin: { left: M, right: M, top: TOP, bottom: 11 },
    styles: { fontSize: 8, cellPadding: 1.3, textColor: [30, 41, 59], valign: 'middle' },
    headStyles: { fillColor: [1, 66, 44], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 248, 246] },
  };
  const bold = (data: any) => { data.cell.styles.fontStyle = 'bold'; data.cell.styles.fillColor = [226, 238, 229]; };

  const summary = summaryRows(customers);
  const currencies = [...new Set(summary.map((row) => row.currency))];
  const totals = currencies.map((currency) => {
    const rows = summary.filter((row) => row.currency === currency);
    const sum = (key: 'opening' | 'charged' | 'credited' | 'balance') => round(rows.reduce((acc, row) => acc + row[key], 0));
    return ['TOTAL', currencyName(currency), statementMoney(sum('opening'), currency), statementMoney(sum('charged'), currency), statementMoney(sum('credited'), currency), balanceText(sum('balance'), currency)];
  });
  autoTable(doc, {
    ...base, startY: TOP, head: [SUMMARY_HEAD],
    body: [...summary.map((row) => [row.name, currencyName(row.currency), balanceText(row.opening, row.currency), statementMoney(row.charged, row.currency), statementMoney(row.credited, row.currency), balanceText(row.balance, row.currency)]), ...totals],
    columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right', fontStyle: 'bold' } },
    didParseCell: (data: any) => { if (data.section === 'head' && data.column.index >= 2) data.cell.styles.halign = 'right'; if (data.section === 'body' && data.row.index >= summary.length) bold(data); },
    didDrawPage: () => header('Resumen de estados de cuenta', `${customers.length} clientes`),
  });

  customers.forEach((customer) => {
    doc.addPage([W, H], 'landscape');
    let drawn = 0;
    const draw = () => { header(`Estado de cuenta · ${customer.name}${drawn ? ' (continuación)' : ''}`, customer.groups.map((group) => `Saldo ${balanceText(group.balance, group.currency)}`).join('  ·  ')); drawn += 1; };
    const body: any[] = [];
    const totalRows = new Set<number>();
    customer.groups.forEach((group) => {
      group.lines.forEach((line) => body.push([shortDate(line.date), line.number, line.detail, line.charge ? statementMoney(line.charge, group.currency) : '', line.credit ? statementMoney(line.credit, group.currency) : '', balanceText(line.balance, group.currency)]));
      totalRows.add(body.length);
      body.push(['', '', `SUBTOTAL ${currencyName(group.currency).toUpperCase()}`, statementMoney(group.charged, group.currency), statementMoney(group.credited, group.currency), balanceText(group.balance, group.currency)]);
    });
    autoTable(doc, {
      ...base, startY: TOP, head: [HEAD], body,
      columnStyles: { 0: { cellWidth: 21 }, 1: { cellWidth: 32 }, 3: { halign: 'right', cellWidth: 34 }, 4: { halign: 'right', cellWidth: 34 }, 5: { halign: 'right', fontStyle: 'bold', cellWidth: 42 } },
      didParseCell: (data: any) => { if (data.section === 'head' && data.column.index >= 3) data.cell.styles.halign = 'right'; if (data.section === 'body' && totalRows.has(data.row.index)) bold(data); },
      // Un cliente con movimientos en dos monedas no vuelve a sumar página en el título.
      didDrawPage: draw,
    });
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139);
    doc.text(`Página ${page} de ${pages}`, W - M, H - 4, { align: 'right' }); doc.text('Generado con NovaHub', M, H - 4);
  }
  downloadPdfBlob(doc.output('blob'), buildDatedDownloadFileName(['estados_de_cuenta', 'todos_los_clientes'], 'pdf'));
  return true;
}

/** Lo mismo en Excel: hoja de resumen y hoja de detalle con saldo corrido por fórmulas. */
export async function downloadAllStatementsExcel(input: AllStatementsInput) {
  const customers = await loadCustomers(input);
  if (!customers.length) return false;
  input.onProgress?.('Armando el Excel…');
  const workbook = new ExcelJS.Workbook();
  const summary = workbook.addWorksheet('Resumen', { views: [{ state: 'frozen', ySplit: 5 }] });
  const detail = workbook.addWorksheet('Detalle');
  summary.columns = [46, 16, 18, 18, 18, 18].map((width) => ({ width }));
  detail.columns = [12, 18, 62, 17, 17, 18].map((width) => ({ width }));
  const logo = await resolvePdfLogo(input.tenantLogo).catch(() => '');
  const extension = /^data:image\/(png|jpe?g)/i.exec(logo)?.[1].toLowerCase().replace('jpg', 'jpeg');
  if (extension) summary.addImage(workbook.addImage({ base64: logo, extension: extension as 'png' | 'jpeg' }), { tl: { col: 5, row: 0 }, ext: { width: 110, height: 48 } });
  const period = ledgerPeriod(input.from || '', input.to || '');
  const style = (row: ExcelJS.Row, bold = false) => { row.font = { name: 'Arial', size: 10, bold }; };
  const headRow = (row: ExcelJS.Row) => row.eachCell((cell) => { cell.font = { name: 'Arial', bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF01422C' } }; });
  summary.addRow([`${input.tenantName} · Estados de cuenta`]).font = { name: 'Arial', bold: true, size: 14 };
  style(summary.addRow([period]));
  style(summary.addRow([`${customers.length} clientes`]));
  summary.addRow([]);
  headRow(summary.addRow(SUMMARY_HEAD));

  const summaryCells = new Map<string, number[]>();
  customers.forEach((customer) => {
    customer.groups.forEach((group) => {
      detail.addRow([`${customer.name} · ${currencyName(group.currency)} · ${period}`]).font = { name: 'Arial', bold: true, size: 11 };
      headRow(detail.addRow(HEAD));
      const first = detail.rowCount + 1;
      group.lines.forEach((line, index) => {
        const r = first + index;
        const carried = line.detail === 'Saldo anterior';
        style(detail.addRow([shortDate(line.date), line.number, line.detail, line.charge || null, line.credit || null,
          carried ? line.balance : { formula: index ? `F${r - 1}+D${r}-E${r}` : `D${r}-E${r}`, result: line.balance }]));
      });
      const last = detail.rowCount;
      const total = detail.addRow(['', '', `SUBTOTAL ${customer.name}`, { formula: `SUM(D${first}:D${last})`, result: group.charged }, { formula: `SUM(E${first}:E${last})`, result: group.credited }, { formula: `F${last}`, result: group.balance }]);
      style(total, true);
      for (let r = first; r <= total.number; r += 1) [4, 5, 6].forEach((c) => { detail.getRow(r).getCell(c).numFmt = '#,##0.00'; });
      detail.addRow([]);
      const opening = openingOf(group);
      const row = summary.addRow([customer.name, currencyName(group.currency), opening,
        { formula: `Detalle!D${total.number}`, result: group.charged }, { formula: `Detalle!E${total.number}`, result: group.credited }, { formula: `Detalle!F${total.number}`, result: group.balance }]);
      style(row);
      [3, 4, 5, 6].forEach((c) => { row.getCell(c).numFmt = '#,##0.00'; });
      summaryCells.set(group.currency, [...(summaryCells.get(group.currency) || []), row.number]);
    });
  });
  summaryCells.forEach((rows, currency) => {
    // SUM admite hasta 255 argumentos: se agrupa para cualquier cantidad de clientes.
    const sum = (column: string) => ({ formula: Array.from({ length: Math.ceil(rows.length / 200) }, (_, i) => `SUM(${rows.slice(i * 200, (i + 1) * 200).map((r) => column + r).join(',')})`).join('+') });
    const row = summary.addRow(['TOTAL', currencyName(currency), sum('C'), sum('D'), sum('E'), sum('F')]);
    style(row, true);
    [3, 4, 5, 6].forEach((c) => { row.getCell(c).numFmt = '#,##0.00'; });
  });
  const url = URL.createObjectURL(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a'); link.href = url; link.download = `estados_de_cuenta_${new Date().toISOString().slice(0, 10)}.xlsx`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
