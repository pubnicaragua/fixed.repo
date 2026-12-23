/** Exportación del detalle «Por cobrar a clientes» a Excel y PDF. */
export interface ReceivableExportRow { customer: string; number: string; dueDate: string; daysLate: number; original: number; balance: number }
interface Options { currency: string; companyName?: string; logo?: string | null }

const HEADERS = ['Cliente', 'Factura', 'Vence', 'Días de atraso', 'Monto original', 'Saldo'];
const money = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round = (value: number) => Math.round(value * 100) / 100;
const title = (options: Options) => `${options.companyName ? `${options.companyName} · ` : ''}POR COBRAR A CLIENTES (${options.currency})`;
const stamp = () => new Date().toLocaleDateString('en-CA');
const totals = (rows: ReceivableExportRow[]) => rows.reduce((sum, row) => ({ original: sum.original + row.original, balance: sum.balance + row.balance }), { original: 0, balance: 0 });

export async function exportReceivablesExcel(rows: ReceivableExportRow[], options: Options) {
  const [ExcelJS, { previewExcelFile }] = await Promise.all([import('exceljs').then((module) => module.default), import('./filePreview')]);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Por cobrar', { views: [{ state: 'frozen', ySplit: 3 }] });
  sheet.mergeCells(1, 1, 1, HEADERS.length);
  sheet.getCell(1, 1).value = title(options);
  sheet.getCell(1, 1).font = { name: 'Arial', size: 14, bold: true };
  const head = sheet.getRow(3);
  HEADERS.forEach((header, index) => {
    const cell = head.getCell(index + 1);
    cell.value = header;
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
  });
  [36, 22, 14, 16, 18, 18].forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
  rows.forEach((row) => sheet.addRow([row.customer, row.number, row.dueDate, row.daysLate, round(row.original), round(row.balance)]));
  const total = totals(rows);
  sheet.addRow(['TOTAL', `${rows.length} factura${rows.length === 1 ? '' : 's'}`, '', '', round(total.original), round(total.balance)]).font = { bold: true };
  [5, 6].forEach((column) => { sheet.getColumn(column).numFmt = '#,##0.00'; });
  await previewExcelFile(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `por-cobrar-clientes_${stamp()}.xlsx`);
}

export async function exportReceivablesPdf(rows: ReceivableExportRow[], options: Options) {
  const [{ jsPDF }, autoTableModule, { previewPdfFile }, { resolvePdfLogo }, { pdfDocumentDesignService }] = await Promise.all([import('jspdf'), import('jspdf-autotable'), import('./filePreview'), import('./export-utils'), import('../services/pdf-document-design.service')]);
  // El mismo logo que sale en las facturas: el de la empresa y, si no hay, el de la sesión.
  const profile: any = await pdfDocumentDesignService.getCompanyProfile().catch(() => null);
  // Sin logo propio se usa el de NovaHub, como en las facturas.
  const { getNovaHubLogoPng } = await import('./novahubBrand');
  const { getPdfDesign, getPdfTemplateLogo } = await import('./pdfGenerator');
  const design: any = await getPdfDesign('invoice').catch(() => null);
  const logo = await resolvePdfLogo(profile?.logo, getPdfTemplateLogo(design?.settings, options.logo, 'invoice'), await getNovaHubLogoPng());
  const autoTable = ((autoTableModule as { default?: unknown }).default || autoTableModule) as (doc: unknown, config: unknown) => void;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const total = totals(rows);
  // Ajustado a un recuadro de 42 × 16 mm sin deformarlo.
  const image = logo ? doc.getImageProperties(logo) : null;
  const scale = image ? Math.min(42 / image.width, 16 / image.height) : 0;
  const logoWidth = image ? image.width * scale : 0;
  autoTable(doc, {
    startY: 30,
    margin: { left: 10, right: 10, top: 30 },
    head: [HEADERS],
    body: [...rows.map((row) => [row.customer, row.number, row.dueDate, String(row.daysLate), money(row.original), money(row.balance)]),
      ['TOTAL', `${rows.length} fact.`, '', '', money(total.original), money(total.balance)]],
    styles: { fontSize: 8.5, cellPadding: 1.8, textColor: [30, 30, 30] },
    headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold' },
    columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
    didParseCell: (data: { section: string; row: { index: number }; cell: { styles: { fontStyle: string } } }) => {
      if (data.section === 'body' && data.row.index === rows.length) data.cell.styles.fontStyle = 'bold';
    },
    didDrawPage: () => {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(17, 17, 17);
      doc.text(title(options), 10, 18, { maxWidth: doc.internal.pageSize.getWidth() - 26 - logoWidth });
      if (image) doc.addImage(logo, 'PNG', doc.internal.pageSize.getWidth() - 10 - logoWidth, 8, logoWidth, image.height * scale, 'logo', 'FAST');
    },
  });
  previewPdfFile(doc.output('blob'), `por-cobrar-clientes_${stamp()}.pdf`);
}
