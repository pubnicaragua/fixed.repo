import logoUrl from '../components/ventas/dinico/dinico-logo.png';

export interface ConsumptionExportRow {
  number: string; date: string; equipment: string; driverName: string; warehouse: string; product: string; quantity: string; notes: string; status: string;
}

const YELLOW = 'F7EC3E';
const STATUS: Record<string, string> = { PENDING: 'Pendiente', PROCESSED: 'Procesada', CANCELLED: 'Cancelada' };
export const consumptionStatusLabel = (status: string) => STATUS[status] || status;

const shortDate = (value: string) => (/^\d{4}-\d{2}-\d{2}/.test(value) ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : value);
const stamp = () => { const now = new Date(); return `${shortDate(now.toISOString().slice(0, 10))} ${now.toLocaleTimeString('es-NI', { hour: '2-digit', minute: '2-digit' })}`; };
const fileDate = () => new Date().toISOString().slice(0, 10);

async function logoBase64() {
  const blob = await (await fetch(logoUrl)).blob();
  const dataUrl: string = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob); });
  return dataUrl;
}

/** Órdenes de consumo en Excel con el logo y los colores de DINICO. */
export async function exportConsumptionOrdersExcel(rows: ConsumptionExportRow[]) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Órdenes de consumo', { views: [{ state: 'frozen', ySplit: 5 }] });
  const columns = [
    { header: 'N.° orden', key: 'number', width: 14 }, { header: 'Fecha', key: 'date', width: 12 }, { header: 'Equipo', key: 'equipment', width: 18 },
    { header: 'Conductor', key: 'driverName', width: 28 }, { header: 'Bodega', key: 'warehouse', width: 22 }, { header: 'Producto', key: 'product', width: 30 },
    { header: 'Cantidad', key: 'quantity', width: 12 }, { header: 'Observaciones', key: 'notes', width: 38 }, { header: 'Estado', key: 'status', width: 12 },
  ];
  sheet.columns = columns.map(({ key, width }) => ({ key, width }));
  const logoId = workbook.addImage({ base64: await logoBase64(), extension: 'png' });
  sheet.addImage(logoId, { tl: { col: 0, row: 0.2 }, ext: { width: 170, height: 40 } });
  sheet.mergeCells('C1:I1'); sheet.getCell('C1').value = 'ÓRDENES DE CONSUMO'; sheet.getCell('C1').font = { name: 'Arial', size: 16, bold: true }; sheet.getCell('C1').alignment = { vertical: 'middle', horizontal: 'right' };
  sheet.mergeCells('C2:I2'); sheet.getCell('C2').value = `DINICO · ${rows.length} orden${rows.length === 1 ? '' : 'es'} · Generado ${stamp()}`; sheet.getCell('C2').font = { name: 'Arial', size: 9, color: { argb: 'FF555555' } }; sheet.getCell('C2').alignment = { horizontal: 'right' };
  sheet.getRow(1).height = 32; sheet.getRow(2).height = 16;
  for (let col = 1; col <= 9; col += 1) sheet.getRow(3).getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${YELLOW}` } };
  sheet.getRow(3).height = 5;
  const head = sheet.getRow(5);
  columns.forEach((column, index) => {
    const cell = head.getCell(index + 1);
    cell.value = column.header; cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF111111' } }; cell.alignment = { vertical: 'middle', horizontal: index === 6 ? 'right' : 'left' };
  });
  head.height = 22;
  rows.forEach((row, i) => {
    const line = sheet.addRow({ ...row, date: shortDate(row.date), quantity: row.quantity === '' ? null : Number(row.quantity), status: consumptionStatusLabel(row.status) });
    line.font = { name: 'Arial', size: 10, ...(row.status === 'CANCELLED' ? { color: { argb: 'FF888888' }, strike: true } : {}) };
    line.getCell(7).numFmt = '#,##0.000'; line.getCell(7).alignment = { horizontal: 'right' };
    if (i % 2 === 1) for (let col = 1; col <= 9; col += 1) line.getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F4F4' } };
    for (let col = 1; col <= 9; col += 1) line.getCell(col).border = { bottom: { style: 'hair', color: { argb: 'FFCCCCCC' } } };
  });
  const total = sheet.addRow({ number: 'TOTAL', quantity: rows.filter((r) => r.status !== 'CANCELLED').reduce((a, r) => a + (Number(r.quantity) || 0), 0) });
  total.font = { name: 'Arial', size: 10, bold: true }; total.getCell(7).numFmt = '#,##0.000'; total.getCell(7).alignment = { horizontal: 'right' };
  for (let col = 1; col <= 9; col += 1) total.getCell(col).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${YELLOW}` } };
  sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  const url = URL.createObjectURL(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a'); link.href = url; link.download = `ordenes_de_consumo_dinico_${fileDate()}.xlsx`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Órdenes de consumo en PDF horizontal con el logo y los colores de DINICO. */
export async function exportConsumptionOrdersPdf(rows: ConsumptionExportRow[]) {
  const [{ jsPDF }, autoTableModule, { downloadPdfBlob }] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./pdfBrowserPreview')]);
  const autoTable: any = (autoTableModule as any).default || autoTableModule;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth(); const H = doc.internal.pageSize.getHeight(); const M = 10;
  const logo = await logoBase64();
  const header = () => {
    try { doc.addImage(logo, 'PNG', M, 7, 42, 9.9); } catch { /* sin logo */ }
    doc.setTextColor(17, 17, 17); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('ÓRDENES DE CONSUMO', W - M, 11, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(90, 90, 90);
    doc.text(`${rows.length} orden${rows.length === 1 ? '' : 'es'} · Generado ${stamp()}`, W - M, 16, { align: 'right' });
    doc.setFillColor(247, 236, 62); doc.rect(M, 19, W - 2 * M, 1.4, 'F');
  };
  const totalQty = rows.filter((r) => r.status !== 'CANCELLED').reduce((a, r) => a + (Number(r.quantity) || 0), 0);
  autoTable(doc, {
    startY: 24, margin: { left: M, right: M, top: 24, bottom: 12 },
    head: [['N.° orden', 'Fecha', 'Equipo', 'Conductor', 'Bodega', 'Producto', 'Cantidad', 'Observaciones', 'Estado']],
    body: [...rows.map((r) => [r.number, shortDate(r.date), r.equipment, r.driverName, r.warehouse, r.product, r.quantity === '' ? '' : Number(r.quantity).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }), r.notes, consumptionStatusLabel(r.status)]),
      ['TOTAL', '', '', '', '', '', totalQty.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 }), '', '']],
    styles: { fontSize: 8, cellPadding: 1.5, textColor: [30, 30, 30] },
    headStyles: { fillColor: [17, 17, 17], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 245] },
    columnStyles: { 6: { halign: 'right' } },
    didParseCell: (data: any) => {
      if (data.section !== 'body') return;
      if (data.row.index === rows.length) { data.cell.styles.fontStyle = 'bold'; data.cell.styles.fillColor = [247, 236, 62]; }
      else if (rows[data.row.index]?.status === 'CANCELLED') data.cell.styles.textColor = [140, 140, 140];
    },
    didDrawPage: header,
  });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) { doc.setPage(page); doc.setFontSize(7.5); doc.setTextColor(110, 110, 110); doc.text(`Página ${page} de ${pages}`, W - M, H - 5, { align: 'right' }); }
  downloadPdfBlob(doc.output('blob'), `ordenes_de_consumo_dinico_${fileDate()}.pdf`);
}
