import type { CashMovementCategory, CashMovementRow } from '../services/caja.service';
import { formatCurrencyAmount } from './currency';
import type { PdfDownloadFormat } from './pdfDownloadFormats';

export const NO_CATEGORY = 'NONE';
/** Las ventas no llevan categoría de movimiento: se agrupan aparte. */
export const SALES_CATEGORY = 'SALES';
export type CashMovementContent = 'full' | 'summary' | 'list';
export type CashMovementType = 'ALL' | CashMovementRow['type'];

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Efectivo', CARD: 'Tarjeta', TRANSFER: 'Transferencia', CHECK: 'Cheque', OTHER: 'Otro',
};
/** Sin forma de pago registrada cuenta como efectivo, igual que en el arqueo. */
export const paymentKey = (row: CashMovementRow) => String(row.paymentMethod || 'CASH').toUpperCase();
export const paymentLabel = (method: string) => PAYMENT_METHOD_LABELS[method] || method;

/** Cifra del arqueo de un turno; no depende de los filtros. */
export interface CashTurnFigure {
  concept: string;
  nio: number;
  usd: number;
}

export interface CashMovementTotals {
  count: number;
  salesNIO: number;
  salesUSD: number;
  entriesNIO: number;
  exitsNIO: number;
  entriesUSD: number;
  exitsUSD: number;
}

export interface CashMovementGroup extends CashMovementTotals {
  category: string;
  option: string;
}

const categoryKey = (row: CashMovementRow) => (row.type === 'SALE' ? SALES_CATEGORY : row.categoryId || NO_CATEGORY);
const optionKey = (row: CashMovementRow) => row.optionId || '';

/**
 * Nombres vigentes de categorías y opciones. Lo que ya se borró de la
 * configuración conserva el nombre con el que quedó registrado.
 */
export function movementCatalog(categories: CashMovementCategory[], rows: CashMovementRow[]) {
  const names = new Map<string, string>([[SALES_CATEGORY, 'Ventas'], [NO_CATEGORY, 'Sin categoría']]);
  const options = new Map<string, { name: string; categoryId: string }>();
  for (const row of rows) {
    if (row.categoryId) names.set(row.categoryId, row.category || 'Categoría');
    if (row.optionId) options.set(row.optionId, { name: row.option || 'Opción', categoryId: categoryKey(row) });
  }
  for (const category of categories) {
    names.set(category.id, category.name);
    for (const option of category.options) options.set(option.id, { name: option.name, categoryId: category.id });
  }
  return { names, options };
}

/**
 * Sin selección entra todo. Elegir opciones recorta su categoría a esas
 * opciones; las categorías elegidas sin opciones marcadas entran completas.
 */
export function filterMovements(
  rows: CashMovementRow[],
  { categoryIds, optionIds, type, paymentMethods = [] }: { categoryIds: string[]; optionIds: string[]; type: CashMovementType; paymentMethods?: string[] },
  options: Map<string, { categoryId: string }>,
) {
  const narrowed = new Set(optionIds.map((id) => options.get(id)?.categoryId).filter(Boolean));
  return rows.filter((row) => {
    if (type !== 'ALL' && row.type !== type) return false;
    if (paymentMethods.length && !paymentMethods.includes(paymentKey(row))) return false;
    if (!categoryIds.length && !optionIds.length) return true;
    if (optionIds.includes(optionKey(row))) return true;
    return categoryIds.includes(categoryKey(row)) && !narrowed.has(categoryKey(row));
  });
}

const emptyTotals = (): CashMovementTotals => ({ count: 0, salesNIO: 0, salesUSD: 0, entriesNIO: 0, exitsNIO: 0, entriesUSD: 0, exitsUSD: 0 });
const cents = (value: number) => Math.round(value * 1e6) / 1e6;

function add(totals: CashMovementTotals, row: CashMovementRow) {
  totals.count += 1;
  if (row.type === 'SALE') {
    totals.salesNIO = cents(totals.salesNIO + row.amountNIO);
    totals.salesUSD = cents(totals.salesUSD + row.amountUSD);
  } else if (row.type === 'ENTRY') {
    totals.entriesNIO = cents(totals.entriesNIO + row.amountNIO);
    totals.entriesUSD = cents(totals.entriesUSD + row.amountUSD);
  } else {
    totals.exitsNIO = cents(totals.exitsNIO + row.amountNIO);
    totals.exitsUSD = cents(totals.exitsUSD + row.amountUSD);
  }
}

/** Indicadores por categoría y por opción (córdobas y dólares nunca se suman). */
export function summarizeMovements(rows: CashMovementRow[], catalog: ReturnType<typeof movementCatalog>) {
  const totals = emptyTotals();
  const byCategory = new Map<string, CashMovementGroup>();
  const byOption = new Map<string, CashMovementGroup>();
  const byPayment = new Map<string, CashMovementGroup>();
  for (const row of rows) {
    const category = catalog.names.get(categoryKey(row)) || 'Sin categoría';
    const group = byCategory.get(categoryKey(row)) || { category, option: '', ...emptyTotals() };
    add(group, row);
    byCategory.set(categoryKey(row), group);
    add(totals, row);
    const method = paymentKey(row);
    const paymentGroup = byPayment.get(method) || { category: paymentLabel(method), option: '', ...emptyTotals() };
    add(paymentGroup, row);
    byPayment.set(method, paymentGroup);
    if (!row.optionId) continue;
    const optionGroup = byOption.get(row.optionId) || { category, option: catalog.options.get(row.optionId)?.name || 'Opción', ...emptyTotals() };
    add(optionGroup, row);
    byOption.set(row.optionId, optionGroup);
  }
  const sorted = (map: Map<string, CashMovementGroup>) => [...map.values()]
    .sort((a, b) => a.category.localeCompare(b.category, 'es') || a.option.localeCompare(b.option, 'es'));
  return { totals, categories: sorted(byCategory), options: sorted(byOption), payments: sorted(byPayment) };
}

const dateTime = (value: string) => new Date(value).toLocaleString('es-NI', { dateStyle: 'short', timeStyle: 'short' });
const typeLabel = (type: string) => (type === 'SALE' ? 'Venta' : type === 'ENTRY' ? 'Entrada' : 'Salida');

function buildSections(rows: CashMovementRow[], catalog: ReturnType<typeof movementCatalog>, content: CashMovementContent, turnSummary: CashTurnFigure[] = []) {
  const { totals, categories, options, payments } = summarizeMovements(rows, catalog);
  const sections: { title: string; headers: string[]; widths: number[]; rows: (string | number)[][] }[] = [];
  const hasUSD = rows.some((row) => row.amountUSD) || turnSummary.some((figure) => figure.usd);
  const money = (value: number) => formatCurrencyAmount(value, 'NIO');
  const usd = (value: number) => formatCurrencyAmount(value, 'USD');
  const figureHeaders = ['Cantidad', 'Total ventas C$', 'Total entradas C$', 'Total salidas C$', ...(hasUSD ? ['Total ventas $', 'Total entradas $', 'Total salidas $'] : [])];
  const figures = (group: CashMovementTotals) => [
    group.count, money(group.salesNIO), money(group.entriesNIO), money(group.exitsNIO),
    ...(hasUSD ? [usd(group.salesUSD), usd(group.entriesUSD), usd(group.exitsUSD)] : []),
  ];

  if (content !== 'list') {
    if (turnSummary.length) {
      sections.push({
        title: 'Arqueo del turno',
        headers: ['Concepto', 'Monto C$', ...(hasUSD ? ['Monto $'] : [])],
        widths: hasUSD ? [50, 25, 25] : [65, 35],
        rows: turnSummary.map((figure) => [figure.concept, money(figure.nio), ...(hasUSD ? [usd(figure.usd)] : [])]),
      });
    }
    sections.push({
      title: 'Resumen por categoría',
      headers: ['Categoría', ...figureHeaders],
      widths: hasUSD ? [16, 12, 12, 12, 12, 12, 12, 12] : [34, 15, 17, 17, 17],
      rows: [...categories.map((group) => [group.category, ...figures(group)]), ['TOTAL', ...figures(totals)]],
    });
    if (options.length) {
      sections.push({
        title: 'Resumen por opción',
        headers: ['Categoría', 'Opción', ...figureHeaders],
        widths: hasUSD ? [13, 12, 9, 11, 11, 11, 11, 11, 11] : [22, 21, 12, 15, 15, 15],
        rows: options.map((group) => [group.category, group.option, ...figures(group)]),
      });
    }
    sections.push({
      title: 'Resumen por forma de pago',
      headers: ['Forma de pago', ...figureHeaders],
      widths: hasUSD ? [16, 12, 12, 12, 12, 12, 12, 12] : [34, 15, 17, 17, 17],
      rows: payments.map((group) => [group.category, ...figures(group)]),
    });
  }
  if (content !== 'summary') {
    sections.push({
      title: 'Listado de transacciones',
      headers: ['Fecha', 'Caja', 'Categoría', 'Descripción', 'Tipo', 'Forma de pago', 'Monto C$', ...(hasUSD ? ['Monto $'] : [])],
      widths: hasUSD ? [11, 9, 13, 20, 9, 15, 12, 11] : [13, 9, 15, 23, 11, 16, 13],
      rows: rows.map((row) => [
        dateTime(row.createdAt),
        row.register,
        [catalog.names.get(categoryKey(row)), row.optionId ? catalog.options.get(row.optionId)?.name : ''].filter(Boolean).join(' · '),
        row.reference ? `${row.description} (Ref. ${row.reference})` : row.description,
        typeLabel(row.type),
        paymentLabel(paymentKey(row)),
        money(row.amountNIO),
        ...(hasUSD ? [usd(row.amountUSD)] : []),
      ]),
    });
  }
  return sections;
}

export interface CashMovementExportInput {
  rows: CashMovementRow[];
  catalog: ReturnType<typeof movementCatalog>;
  content: CashMovementContent;
  periodLabel: string;
  tenantName: string;
  tenantLogo?: string | null;
  turnSummary?: CashTurnFigure[];
}

const TITLE = 'REPORTE DE TRANSACCIONES DE CAJA';
const fileStamp = () => new Date().toISOString().slice(0, 10);

export async function exportCashMovementsPdf({ rows, catalog, content, periodLabel, tenantName, tenantLogo, turnSummary }: CashMovementExportInput, format?: PdfDownloadFormat) {
  const { generateConfiguredReportSectionsPDF } = await import('./pdfGenerator');
  await generateConfiguredReportSectionsPDF({
    targetKey: 'ventas.cash-historical-report',
    title: TITLE,
    tenantName,
    tenantLogo,
    periodLabel,
    sections: buildSections(rows, catalog, content, turnSummary),
    fileName: `transacciones_de_caja_${fileStamp()}.pdf`,
    format,
  });
}

export async function exportCashMovementsExcel({ rows, catalog, content, periodLabel, tenantName, turnSummary }: CashMovementExportInput) {
  const [ExcelJS, { previewExcelFile }] = await Promise.all([import('exceljs').then((module) => module.default), import('./filePreview')]);
  const workbook = new ExcelJS.Workbook();
  for (const section of buildSections(rows, catalog, content, turnSummary)) {
    const sheet = workbook.addWorksheet(section.title);
    sheet.addRow([`${tenantName} · ${TITLE}`]).font = { bold: true, size: 14 };
    sheet.addRow([periodLabel]);
    const head = sheet.addRow(section.headers);
    head.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
    });
    section.rows.forEach((row) => {
      const line = sheet.addRow(row);
      line.alignment = { vertical: 'top', wrapText: true };
      if (row[0] === 'TOTAL') line.font = { bold: true };
    });
    section.widths.forEach((width, index) => { sheet.getColumn(index + 1).width = Math.max(12, width * 1.3); });
    sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }
  await previewExcelFile(
    new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `transacciones_de_caja_${fileStamp()}.xlsx`,
  );
}
