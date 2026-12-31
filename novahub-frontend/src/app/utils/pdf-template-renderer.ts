import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import JsBarcode from 'jsbarcode';
import { canEditPdfTemplate, getPdfTemplateTarget, isPdfTemplateFixed } from '../services/pdf-document-catalog';
import { applyPdfHeaderComposition, applyStandardPdfLayoutSettings, createDefaultTemplateDefinition, createSystemDefaultPdfSettings, ensureDashboardChartNodes, formatPdfPageNumber, hasCurrentStandardPdfLayout, isPurchasePdfLayoutTarget, isStandardPdfLayoutTarget, isSalesPdfLayoutTarget, normalizePdfCompanySettings, normalizePdfPaperSettings, PDF_DEFAULT_FONT_SCALE, pdfTemplateImageShapeStyles, resolveTemplateToken, type PdfHeaderComposition, type PdfHeaderContentSpacing, type PdfTemplateColumn, type PdfTemplateData, type PdfTemplateDefinition, type PdfTemplateNode, type PdfTemplateReportSection } from '../services/pdf-template-definition';
import { pdfDocumentDesignService } from '../services/pdf-document-design.service';
import { applyPdfStyleToDefinition, createDefaultPdfStyleConfig, getPdfTableCellBorders, getPdfTablePresentation, isPdfFrameFooterNode, isPdfFrameHeaderNode, normalizePdfFrameGeometry, normalizePdfFontFamily, normalizePdfStyleConfig, resolvePdfHtmlTokens, resolvePdfTableRowBackground, sanitizePdfHtmlFragment, sanitizePdfTemplateCss, type PdfTableStyle } from '../services/pdf-document-style';
import { PDF_APPEARANCE_FONT_GROUPS, PDF_APPEARANCE_FONTS, PDF_DOCUMENT_TEMPLATES, pdfFontFacesSupportWeight, pdfFontUsesSystemFallback } from '../services/pdf-appearance';
import { normalizePdfHeaderContentSpacing, PDF_HEADER_CONTENT_SPACING_DEFAULT_MM } from '../services/pdf-header-spacing';
import { resolvePdfLogo, safeHtml2CanvasColor } from './export-utils';
import { inlinePdfFontFaceRules } from './pdf-font-embedding';
import { pdfStatusLabel } from './pdfStatus';
import { ensurePdfBrowserPreview, showPdfInBrowserPreview } from './pdfBrowserPreview';
import { formatCurrencyNumber, getCurrencyDecimalPlaces, getCurrencySymbol } from './currency';

export interface PdfTemplateRenderSettings {
  paperSize: 'LETTER' | 'A4' | 'OFICIO' | 'LEGAL' | string;
  orientation: 'portrait' | 'landscape';
  headerComposition?: PdfHeaderComposition;
  headerContentSpacing?: PdfHeaderContentSpacing;
  backgroundColor?: string;
  primaryColor?: string;
  secondaryColor?: string;
  textColor?: string;
  lineColor?: string;
  fontFamily?: string;
  fontSize?: number;
  margins?: number;
  tableLayout?: string;
  pdfTableStyle?: PdfTableStyle;
  pdfDocumentTemplateId?: string;
  footerText?: string;
  showPageNumber?: boolean;
  pageNumberFormat?: 'page-of' | 'number-only' | 'custom';
  pageNumberCustom?: string;
  watermark?: string;
  watermarkOpacity?: number;
}

export interface PdfTemplateRenderOptions {
  definition: PdfTemplateDefinition;
  settings: PdfTemplateRenderSettings;
  targetKey: string;
  data?: PdfTemplateData;
  fileName?: string;
  save?: boolean;
  onProgress?: (progress: PdfTemplateRenderProgress) => void;
}

export interface PdfTemplateRenderProgress {
  page: number;
  totalPages: number;
}

const SINGLE_PAGE_PDF_INFO_NODE_IDS = new Set([
  'company-name', 'company-summary', 'document-title', 'document-number', 'document-date',
  'document-status', 'document-generated', 'document-extra', 'report-meta', 'ticket-meta',
  'history-customer-name',
]);

export function isPdfFirstPageOnlyInfoNode(nodeId: string) {
  return SINGLE_PAGE_PDF_INFO_NODE_IDS.has(nodeId);
}

/** El logo es la única pieza del encabezado que debe sobrevivir a una continuación. */
export function shouldRenderPdfNodeOnPage(nodeId: string, firstPageOnly: boolean | undefined, pageNumber: number) {
  if (nodeId === 'company-logo') return true;
  return !firstPageOnly || pageNumber === 1;
}

/** Reduce la altura ocupada por el interlineado y el padding vertical del encabezado de tabla. */
export function getPdfTableHeaderCellLayout(compact: boolean, standard: boolean, rollPaper = false) {
  const verticalPadding = rollPaper ? 1 : compact || standard ? 2 : 4;
  const horizontalPadding = rollPaper ? 4 : compact ? 5 : 8;
  return {
    padding: `${verticalPadding}px ${horizontalPadding}px`,
    lineHeight: rollPaper ? '1.15' : '1.25',
    contentDisplay: 'flex',
    contentAlignItems: 'center',
    contentMinHeight: rollPaper ? '1.15em' : '1.25em',
  };
}

function createPdfTableHeaderLabel(label: unknown, layout: ReturnType<typeof getPdfTableHeaderCellLayout>, whiteSpace: 'normal' | 'nowrap' = 'normal') {
  const content = document.createElement('span');
  Object.assign(content.style, {
    display: layout.contentDisplay,
    alignItems: layout.contentAlignItems,
    width: '100%',
    minWidth: '0',
    minHeight: layout.contentMinHeight,
  });
  const text = document.createElement('span');
  text.textContent = label === null || label === undefined ? '' : String(label);
  Object.assign(text.style, {
    display: 'block',
    width: '100%',
    minWidth: '0',
    lineHeight: layout.lineHeight,
    whiteSpace,
    overflowWrap: whiteSpace === 'nowrap' ? 'normal' : 'anywhere',
    wordBreak: whiteSpace === 'nowrap' ? 'normal' : 'break-word',
  });
  content.appendChild(text);
  return content;
}

/** Give React and the browser a paint opportunity between expensive canvas jobs. */
export function yieldToBrowser() {
  return new Promise<void>(resolve => {
    if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
      setTimeout(resolve, 0);
      return;
    }
    let settled = false;
    let fallbackTimer = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallbackTimer);
      resolve();
    };
    fallbackTimer = window.setTimeout(finish, 100);
    window.requestAnimationFrame(() => window.requestAnimationFrame(finish));
  });
}

function pageDimensions(paperSize: string) {
  if (paperSize === 'LABEL') return [70, 38];
  if (paperSize === 'ROLL-80') return [80, 200];
  if (paperSize === 'A4') return [210, 297];
  if (paperSize === 'OFICIO') return [216, 330];
  if (paperSize === 'LEGAL') return [216, 356];
  return [216, 279];
}

function escapeValue(value: unknown) {
  return value === null || value === undefined ? '' : String(value);
}

function asRows(data: PdfTemplateData) {
  return data.items || data.rows || data.history || [];
}

export function getPdfTableCellVerticalAlignment(_region: 'header' | 'body' | 'footer') {
  return 'middle' as const;
}

export function getPdfReportSectionTableGap(targetKey: string) {
  return isStandardPdfLayoutTarget(targetKey) ? 6 : 0;
}

const PDF_CSS_PIXELS_PER_MM = 96 / 25.4;

export function resolvePdfHeaderAnchoredTop(headerContentBottom: number, preferredTop: number, gap: number, preservePreferredTop: boolean) {
  const preferred = Number.isFinite(Number(preferredTop)) ? Math.max(0, Number(preferredTop)) : 0;
  const headerBottom = Number.isFinite(Number(headerContentBottom)) ? Math.max(0, Number(headerContentBottom)) : 0;
  const safeGap = Number.isFinite(Number(gap)) ? Math.max(0, Number(gap)) : 0;
  const measuredTop = headerBottom > 0 ? headerBottom + safeGap : preferred;
  return preservePreferredTop ? Math.max(preferred, measuredTop) : measuredTop;
}

/** Distancia física común después del encabezado, independiente del tamaño u orientación de la hoja. */
export function resolvePdfHeaderContentGap(_currentGap: number, _pageHeight: number, spacing: unknown) {
  const millimeters = normalizePdfHeaderContentSpacing(spacing, PDF_HEADER_CONTENT_SPACING_DEFAULT_MM);
  return millimeters * PDF_CSS_PIXELS_PER_MM;
}

/** Alinea el inicio del contenido al encabezado medido y mantiene el incremento en diseños personalizados. */
export function resolvePdfHeaderContentTop(headerBottom: number, preferredTop: number, currentGap: number, pageHeight: number, spacing: unknown, preservePreferredTop: boolean) {
  const smallGap = resolvePdfHeaderContentGap(currentGap, pageHeight, 'small');
  const selectedGap = resolvePdfHeaderContentGap(currentGap, pageHeight, spacing);
  if (!preservePreferredTop) return resolvePdfHeaderAnchoredTop(headerBottom, preferredTop, selectedGap, false);
  const currentTop = resolvePdfHeaderAnchoredTop(headerBottom, preferredTop, smallGap, true);
  return currentTop + Math.max(0, selectedGap - smallGap);
}

/** Separación compacta entre los datos visibles de un listado y su tabla. */
export function resolvePdfCompactTableTop(contentBottom: number) {
  const bottom = Number.isFinite(Number(contentBottom)) ? Math.max(0, Number(contentBottom)) : 0;
  return bottom + 5 * PDF_CSS_PIXELS_PER_MM;
}

/** Calcula la posición común de la tabla usando solo bloques visibles del cuerpo. */
export function resolvePdfPrimaryTableTop(candidates: Array<{ bottom: number; visible: boolean; layoutOnly?: boolean }>) {
  const contentBottom = candidates
    .filter(candidate => candidate.visible && !candidate.layoutOnly && Number.isFinite(Number(candidate.bottom)))
    .reduce((bottom, candidate) => Math.max(bottom, Number(candidate.bottom)), 0);
  return contentBottom > 0 ? resolvePdfCompactTableTop(contentBottom) : null;
}

/** Selecciona la primera tabla activa para anclar el flujo del contenido. */
export function resolvePdfPrimaryTableNode(nodes: Array<Pick<PdfTemplateNode, 'id' | 'type' | 'enabled' | 'y'>>) {
  return nodes
    .filter(node => node.enabled !== false && (node.type === 'table' || node.type === 'report-sections'))
    .sort((left, right) => {
      const leftTop = Number(left.y);
      const rightTop = Number(right.y);
      return (Number.isFinite(leftTop) ? leftTop : 0) - (Number.isFinite(rightTop) ? rightTop : 0);
    })[0] || null;
}

function getPdfVisibleTextBottom(element: HTMLElement, pageTop: number) {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  const textBottom = Array.from(range.getClientRects())
    .filter(rect => rect.width > 0 && rect.height > 0)
    .reduce((bottom, rect) => Math.max(bottom, rect.bottom - pageTop), 0);
  range.detach();
  return textBottom || element.getBoundingClientRect().bottom - pageTop;
}

export function resolvePdfHistoryInfoTop(documentHeaderBottom: number, entityHeadingBottom: number, gap: number) {
  const documentBottom = Number.isFinite(Number(documentHeaderBottom)) ? Math.max(0, Number(documentHeaderBottom)) : 0;
  const entityBottom = Number.isFinite(Number(entityHeadingBottom)) ? Math.max(0, Number(entityHeadingBottom)) : 0;
  const safeGap = Number.isFinite(Number(gap)) ? Math.max(0, Number(gap)) : 0;
  return Math.max(documentBottom, entityBottom) + safeGap;
}

export function resolvePdfReportTableBorderColor(targetKey: string, nodeBorderColor: string | undefined, configuredLineColor: string) {
  const configuredBorder = String(nodeBorderColor || '').trim();
  const lineColor = String(configuredLineColor || '').trim() || '#e2e8f0';
  if (targetKey === 'ventas.customers' && (!configuredBorder || configuredBorder.toLowerCase() === 'transparent')) return lineColor;
  return configuredBorder || lineColor;
}

/** Place continuation content just below the header elements that actually repeat. */
export function getPdfStandardContinuationY(repeatedHeaderBottom: number) {
  const headerBottom = Number.isFinite(Number(repeatedHeaderBottom)) ? Math.max(0, Number(repeatedHeaderBottom)) : 13.5;
  return Math.min(82, Math.max(10, headerBottom + 2.5));
}

function generatedMetadataParts(value: unknown) {
  return String(value || '').split('·').map(part => part.trim()).filter(part => part && !/^generado\s*:/i.test(part));
}

export function normalizeReportDocumentMetadata(document: Record<string, unknown>, pageNumber: number) {
  const generated = String(document.generated || '').trim();
  const generationInMeta = String(document.meta || '').split('·').map(part => part.trim()).find(part => /^generado\s*:/i.test(part)) || '';
  const generatedInMetaFallback = document.generatedInMetaFallback === true;
  const metaParts = pageNumber === 1 ? generatedMetadataParts(document.meta) : [];
  if (pageNumber === 1 && generatedInMetaFallback) metaParts.push(generated || generationInMeta);
  return {
    ...document,
    period: pageNumber === 1 ? document.period : '',
    // Cuando el generador mueve este dato a la fila meta, el nodo separado se
    // retira del diseño y no debe recibirlo también como token independiente.
    generated: pageNumber === 1 && !generatedInMetaFallback ? generated || generationInMeta : '',
    meta: [...new Set(metaParts.filter(Boolean))].join(' · '),
  };
}

export async function capturePdfChartSnapshot(element: HTMLElement, scale = 2.5) {
  if (typeof document === 'undefined') throw new Error('La captura de gráficas requiere un navegador.');
  await document.fonts?.ready;
  await yieldToBrowser();
  const bounds = element.getBoundingClientRect();
  const capturePath = new Set<Element>();
  for (let parent: Element | null = element; parent; parent = parent.parentElement) {
    capturePath.add(parent);
  }
  const snapshotId = `pdf-chart-${Math.random().toString(36).slice(2)}`;
  element.dataset.pdfChartSnapshot = snapshotId;
  let canvas: HTMLCanvasElement;
  try {
    canvas = await html2canvas(element, {
      scale: Math.max(1, Math.min(3, scale)),
      backgroundColor: null,
      useCORS: true,
      logging: false,
      imageTimeout: 5000,
      ignoreElements: node => !capturePath.has(node)
        && !element.contains(node)
        && !document.head.contains(node),
      scrollX: 0,
      scrollY: 0,
      onclone: clonedDocument => {
        // html2canvas analiza ambos fondos aunque se capture solo una tarjeta.
        clonedDocument.documentElement.style.setProperty('background-color', 'transparent', 'important');
        clonedDocument.body.style.setProperty('background-color', 'transparent', 'important');
        const clonedRoot = clonedDocument.querySelector<HTMLElement>(`[data-pdf-chart-snapshot="${snapshotId}"]`);
        if (!clonedRoot) return;
        clonedRoot.style.setProperty('width', `${bounds.width}px`, 'important');
        clonedRoot.style.setProperty('max-width', 'none', 'important');
        const sourceNodes = [element, ...Array.from(element.querySelectorAll<HTMLElement | SVGElement>('*'))];
        const clonedNodes = [clonedRoot, ...Array.from(clonedRoot.querySelectorAll<HTMLElement | SVGElement>('*'))];
        const colorContext = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const normalizedColorCache = new Map<string, string>();
        const normalizeColor = (value: string, fallback: string) => {
          if (!colorContext || !value || value === 'none' || value.startsWith('url(')) return value || fallback;
          const cacheKey = `${value}\u0000${fallback}`;
          const cachedColor = normalizedColorCache.get(cacheKey);
          if (cachedColor) return cachedColor;
          const rememberColor = (color: string) => {
            normalizedColorCache.set(cacheKey, color);
            return color;
          };
          try {
            if (window.CSS?.supports && !window.CSS.supports('color', value)) return rememberColor(fallback);
            colorContext.fillStyle = 'rgb(1, 2, 3)';
            const sentinel = colorContext.fillStyle;
            colorContext.fillStyle = value;
            if (colorContext.fillStyle === sentinel && value !== sentinel) return rememberColor(fallback);
            colorContext.clearRect(0, 0, 1, 1);
            colorContext.fillRect(0, 0, 1, 1);
            const [red, green, blue, alpha] = colorContext.getImageData(0, 0, 1, 1).data;
            if (!alpha) return rememberColor('rgba(0, 0, 0, 0)');
            if (alpha === 255) return rememberColor(`rgb(${red}, ${green}, ${blue})`);
            return rememberColor(`rgba(${red}, ${green}, ${blue}, ${Number((alpha / 255).toFixed(3))})`);
          } catch {
            return rememberColor(fallback);
          }
        };
        const unsupportedColorSyntax = /(?:var\(|oklch|oklab|color-mix|color\(|lch\(|lab\(|currentcolor)/i;
        sourceNodes.forEach((sourceNode, index) => {
          const cloneNode = clonedNodes[index] as HTMLElement | SVGElement | undefined;
          if (!cloneNode) return;
          const computed = window.getComputedStyle(sourceNode);
          const cloneStyle = (cloneNode as HTMLElement).style;
          cloneStyle.setProperty('color', '#111827', 'important');
          if (computed.backgroundColor && computed.backgroundColor !== 'transparent') {
            const background = normalizeColor(computed.backgroundColor, '#ffffff');
            const [red, green, blue] = background.match(/[\d.]+/g)?.map(Number) ?? [];
            const darkSurface = 0.2126 * red + 0.7152 * green + 0.0722 * blue < 128;
            cloneStyle.setProperty('background-color', darkSurface && sourceNode.textContent?.trim() ? '#f3f4f6' : background, 'important');
          }
          ['border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'].forEach(property => {
            const color = computed.getPropertyValue(property);
            if (color) cloneStyle.setProperty(property, normalizeColor(color, '#e2e8f0'), 'important');
          });
          ['outline-color', 'text-decoration-color', 'column-rule-color', '-webkit-text-stroke-color', '-webkit-text-fill-color', 'caret-color'].forEach(property => {
            const color = computed.getPropertyValue(property);
            if (unsupportedColorSyntax.test(color)) cloneStyle.setProperty(property, normalizeColor(color, '#334155'), 'important');
          });
          if (unsupportedColorSyntax.test(computed.backgroundImage)) cloneStyle.setProperty('background-image', 'none', 'important');
          if (unsupportedColorSyntax.test(computed.boxShadow)) cloneStyle.setProperty('box-shadow', 'none', 'important');
          if (unsupportedColorSyntax.test(computed.textShadow)) cloneStyle.setProperty('text-shadow', 'none', 'important');
          if (unsupportedColorSyntax.test(computed.filter)) cloneStyle.setProperty('filter', 'none', 'important');
          if (!(sourceNode instanceof SVGElement)) return;
          const svgStyle = window.getComputedStyle(sourceNode);
          const fill = sourceNode.getAttribute('fill');
          const stroke = sourceNode.getAttribute('stroke');
          const stopColor = sourceNode.getAttribute('stop-color');
          if (fill && !fill.startsWith('url(')) cloneNode.setAttribute('fill', normalizeColor(unsupportedColorSyntax.test(fill) ? svgStyle.fill : fill, '#334155'));
          if (stroke && !stroke.startsWith('url(')) cloneNode.setAttribute('stroke', normalizeColor(unsupportedColorSyntax.test(stroke) ? svgStyle.stroke : stroke, '#94a3b8'));
          if (stopColor) cloneNode.setAttribute('stop-color', normalizeColor(unsupportedColorSyntax.test(stopColor) ? svgStyle.getPropertyValue('stop-color') : stopColor, '#10b981'));
        });
        clonedRoot.style.setProperty('background-color', '#fff', 'important');
        clonedRoot.style.setProperty('color', '#000', 'important');
        clonedRoot.querySelectorAll<SVGElement>('.recharts-cartesian-axis-tick-value, .recharts-polar-angle-axis-tick-value').forEach(node => {
          node.style.setProperty('fill', '#000', 'important');
          node.style.setProperty('color', '#000', 'important');
        });
        clonedRoot.querySelectorAll<HTMLElement>('.recharts-legend-item-text').forEach(node => {
          node.style.setProperty('color', '#000', 'important');
        });
        clonedRoot.querySelectorAll<SVGElement>('.recharts-cartesian-grid line, .recharts-cartesian-axis-line, .recharts-cartesian-axis-tick-line').forEach(node => {
          node.style.setProperty('stroke', '#d7dee7', 'important');
        });
      },
    });
  } finally {
    delete element.dataset.pdfChartSnapshot;
  }
  const imageAspectRatio = canvas.width / Math.max(1, canvas.height);
  const imageDataUrl = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  return { imageDataUrl, imageAspectRatio };
}

/**
 * Los listados y reportes conocen su esquema real en el momento de exportar.
 * La definición visual sigue siendo reutilizable, pero no debe reducir una
 * tabla de 6 o 7 columnas a las 4 columnas de la plantilla de transacciones.
 */
export function shouldAdaptReportWidths(targetKey: string) {
  return targetKey.startsWith('compras.')
    || targetKey.startsWith('reportes.')
    || targetKey.startsWith('inventario.')
    || targetKey.startsWith('finanzas.')
    || targetKey.startsWith('contabilidad.');
}

function reportColumnWeight(label: string) {
  const normalized = label.toLocaleLowerCase('es-NI');
  if (/descrip|detalle|concepto/.test(normalized)) return 2.4;
  if (/notas?|observaciones?|motivo/.test(normalized)) return 1.6;
  if (/proveedor|cliente|producto|nombre|cuenta|responsable|direcci[oó]n/.test(normalized)) return 1.55;
  if (/categor[ií]a|segmento/.test(normalized)) return 0.8;
  if (/referencia|recibo|orden|solicitud|factura|c[oó]digo|documento|identificador|n[uú]mero/.test(normalized)) return 1.15;
  if (/total|monto|pagado|comprometido|saldo|precio|ventas|diferencia|costo|debe|haber|d[eé]bito|cr[eé]dito/.test(normalized)) return 1;
  if (/fecha/.test(normalized)) return 0.85;
  if (/estado|status/.test(normalized)) return 0.6;
  if (/unidad|moneda|m[eé]todo|tipo|[íi]tems?|cantidad|stock|frecuencia|operaciones/.test(normalized)) return 0.7;
  if (/sucursal|cajero|caja/.test(normalized)) return 1.1;
  return 0.9;
}

/**
 * Las plantillas guardadas pueden conservar anchos antiguos. Los listados
 * globales necesitan que el ancho se calcule a partir del contenido real,
 * especialmente para descripción/proveedor, que son las columnas que más se
 * cortan cuando el diseño fue creado para un reporte individual.
 */
export function adaptReportColumnWidths(columns: PdfTemplateColumn[], enabled: boolean) {
  if (!enabled || columns.length < 5) return columns;
  const weights = columns.map(column => reportColumnWeight(column.label));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  return columns.map((column, index) => ({ ...column, width: (weights[index] / total) * 100 }));
}

/** Completa anchos omitidos sin sustituir los que definió explícitamente una vista. */
export function ensureReportColumnWidths(columns: PdfTemplateColumn[]) {
  const missingIndexes = columns.flatMap((column, index) => Number(column.width) > 0 ? [] : [index]);
  if (!missingIndexes.length || (columns.length < 5 && missingIndexes.length === columns.length)) return columns;

  const inferred = adaptReportColumnWidths(columns, true);
  const explicitTotal = columns.reduce((sum, column) => sum + (Number(column.width) > 0 ? Number(column.width) : 0), 0);
  const remainingWidth = Math.max(0, 100 - explicitTotal);
  const missingWeightTotal = missingIndexes.reduce((sum, index) => sum + (Number(inferred[index]?.width) || 1), 0) || missingIndexes.length;
  return columns.map((column, index) => Number(column.width) > 0
    ? column
    : { ...column, width: remainingWidth * (Number(inferred[index]?.width) || 1) / missingWeightTotal });
}

function runtimeTableColumns(data: PdfTemplateData | undefined, adaptWidths = false): PdfTemplateColumn[] {
  if (!Array.isArray(data?.tableColumns)) return [];
  const source = data.tableColumns as Array<Partial<PdfTemplateColumn>>;
  const usable = source.filter(column => column && typeof column.label === 'string' && (column.token || column.id));
  if (!usable.length) return [];
  const defaultWidth = 100 / usable.length;
  const columns = usable.slice(0, 10).map((column, index) => ({
    id: String(column.id || `column-${index}`),
    label: String(column.label),
    token: String(column.token || column.id || `column-${index}`),
    width: Number.isFinite(Number(column.width)) && Number(column.width) > 0 ? Number(column.width) : defaultWidth,
    align: (column.align === 'center' || column.align === 'right' ? column.align : 'left') as PdfTemplateColumn['align'],
  }));
  return adaptReportColumnWidths(columns, adaptWidths);
}

function applyRuntimeTableColumns(definition: PdfTemplateDefinition, data: PdfTemplateData | undefined, adaptWidths = false) {
  const columns = runtimeTableColumns(data, adaptWidths);
  if (!columns.length) return definition;
  return {
    ...definition,
    nodes: definition.nodes.map(node => node.type === 'table' ? { ...node, columns } : node),
  };
}

function reportRowLineCount(section: PdfTemplateReportSection, row: Record<string, unknown>) {
  const fallbackWidth = 100 / Math.max(1, section.columns.length);
  return section.columns.reduce((maxLines, column) => {
    const rawValue = row[column.token] ?? row[column.id];
    const width = Math.max(8, Number(column.width) || fallbackWidth);
    const charactersPerLine = Math.max(8, Math.floor(width * 0.9));
    const lines = String(rawValue ?? '—').split('\n').reduce((total, line) => total + Math.max(1, Math.ceil(line.length / charactersPerLine)), 0);
    return Math.max(maxLines, lines);
  }, 1);
}

function reportRowUnits(section: PdfTemplateReportSection, row: Record<string, unknown>) {
  const lineCount = reportRowLineCount(section, row);
  return Math.max(1.15, 0.35 + lineCount * 0.8);
}

function customerDirectoryRowHeightUnits(section: PdfTemplateReportSection, row: Record<string, unknown>) {
  // La tabla usa padding fijo; cada línea envuelta agrega altura, pero menos
  // que una fila completa. Este modelo aproxima esa altura para llenar la hoja
  // sin rebasar el pie cuando una fila tiene varias líneas.
  return 1 + Math.max(0, reportRowLineCount(section, row) - 1) * 0.45;
}

export function paginatePdfTableRows(rows: Array<Record<string, unknown>>, columns: PdfTemplateColumn[], firstPageCapacity: number, continuationPageCapacity = firstPageCapacity) {
  const section = { id: 'table', title: '', columns, rows };
  const chunks: Array<Array<Record<string, unknown>>> = [];
  let current: Array<Record<string, unknown>> = [];
  let used = 0;
  let pageIndex = 0;
  // Las páginas siguientes ya no cargan el título ni los metadatos del
  // documento, por lo que no deben quedar con menos filas que la primera.
  const effectiveContinuationCapacity = Math.max(firstPageCapacity, continuationPageCapacity);
  const capacity = () => pageIndex === 0 ? firstPageCapacity : effectiveContinuationCapacity;
  const flush = () => {
    if (!current.length) return;
    chunks.push(current);
    current = [];
    used = 0;
    pageIndex += 1;
  };
  rows.forEach(row => {
    const units = reportRowUnits(section, row);
    if (current.length && used + units > capacity()) {
      flush();
    }
    current.push(row);
    used += units;
    if (used >= capacity() - 0.8) flush();
  });
  flush();
  return chunks;
}

export function paginatePdfReportSections(sections: PdfTemplateReportSection[], options: { firstPageCapacity?: number; continuationPageCapacity?: number; rowHeightModel?: 'customer-directory' } = {}) {
  const groups: PdfTemplateReportSection[][] = [];
  let current: PdfTemplateReportSection[] = [];
  let used = 0;
  let pageIndex = 0;
  const firstPageCapacity = Math.max(1, Number(options.firstPageCapacity) || 11);
  // La continuación omite la identidad completa, título y metadatos; mantener
  // una capacidad menor producía páginas posteriores con tablas demasiado cortas.
  const continuationPageCapacity = Math.max(
    firstPageCapacity,
    Number(options.continuationPageCapacity) || 20,
  );
  const capacity = () => pageIndex === 0 ? firstPageCapacity : continuationPageCapacity;
  const rowUnits = (section: PdfTemplateReportSection, row: Record<string, unknown>) => options.rowHeightModel === 'customer-directory'
    ? customerDirectoryRowHeightUnits(section, row)
    : reportRowUnits(section, row);
  const flush = () => {
    if (!current.length) return;
    groups.push(current);
    current = [];
    used = 0;
    pageIndex += 1;
  };

  sections.forEach(section => {
    const rows = Array.isArray(section.rows) ? section.rows : [];
    let offset = 0;
    if (!rows.length) {
      if (current.length && used + 2.5 > capacity()) flush();
      current.push({ ...section, rows: [] });
      used += 2.5;
      return;
    }
    while (offset < rows.length) {
      if (current.length && used + 2.5 > capacity()) flush();
      const available = Math.max(1.15, capacity() - used - 2.5);
      let take = 0;
      let sectionUnits = 0;
      while (offset + take < rows.length) {
        const nextUnits = rowUnits(section, rows[offset + take]);
        if (take > 0 && sectionUnits + nextUnits > available) break;
        sectionUnits += nextUnits;
        take += 1;
        if (sectionUnits >= available) break;
      }
      if (!take) {
        if (current.length) {
          flush();
          continue;
        }
        take = 1;
        sectionUnits = rowUnits(section, rows[offset]);
      }
      current.push({ ...section, rows: rows.slice(offset, offset + take) });
      offset += take;
      used += 2.5 + sectionUnits;
      if (offset < rows.length || used >= capacity() - 1) flush();
    }
  });
  flush();
  return groups;
}

export function getPdfReportPagination(targetKey: string, pageHeightMm?: number) {
  if (targetKey === 'ventas.cash-session') return { firstPageCapacity: 16, continuationPageCapacity: 24 };
  if (targetKey === 'ventas.cash-historical-report') return { firstPageCapacity: 20, continuationPageCapacity: 24 };
  if (targetKey === 'ventas.customers' || targetKey === 'ventas.customer-history') {
    // El presupuesto basado solo en líneas dejaba media página vacía en este
    // listado o historial. Estimamos el alto de las filas por líneas envueltas
    // y escalamos la capacidad con el alto de la hoja configurada.
    const pageScale = Math.max(0.65, Math.min(1.5, (Number(pageHeightMm) || 279.4) / 279.4));
    return {
      firstPageCapacity: Math.round(19 * pageScale),
      continuationPageCapacity: Math.round(30 * pageScale),
      rowHeightModel: 'customer-directory' as const,
    };
  }
  const target = getPdfTemplateTarget(targetKey);
  if (target.structure === 'report' && ['inventario', 'finanzas', 'contabilidad'].includes(target.module)) {
    // Las filas de estos reportes suelen envolver descripción, fecha y notas.
    // La primera página conserva los metadatos; las continuaciones aprovechan
    // el espacio liberado y mantienen margen para las celdas multilínea.
    return { firstPageCapacity: 27, continuationPageCapacity: 28 };
  }
  return undefined;
}

export function getPdfTableCellWrapping(isRollPaper: boolean, isDescription: boolean) {
  // En rollo solo la descripción baja de línea: un nombre largo se montaba sobre cantidad y precio.
  if (isRollPaper && !isDescription) return { whiteSpace: 'nowrap' as const, overflowWrap: 'normal' as const, wordBreak: 'normal' as const };
  return {
    whiteSpace: isDescription ? 'pre-wrap' as const : 'normal' as const,
    overflowWrap: 'anywhere' as const,
    wordBreak: 'break-word' as const,
  };
}

function normalizeData(data: PdfTemplateData | undefined, settings: PdfTemplateRenderSettings, targetKey: string, pageNumber: number, pageCount: number): PdfTemplateData {
  const target = getPdfTemplateTarget(targetKey);
  const source = data || {};
  const firstRow = asRows(source)[0];
  const sourceCompany = source.company || {};
  const globalCompanyProfile = source.pdfCompanyProfile && typeof source.pdfCompanyProfile === 'object'
    ? source.pdfCompanyProfile as Record<string, unknown>
    : null;
  const configuredSettings = normalizePdfCompanySettings(settings as PdfTemplateRenderSettings & Record<string, unknown>);
  const company = {
    ...sourceCompany,
    name: globalCompanyProfile ? String(globalCompanyProfile.name || '') : configuredSettings.companyName || sourceCompany.name,
    slogan: globalCompanyProfile ? String(globalCompanyProfile.slogan || '') : configuredSettings.slogan || sourceCompany.slogan,
    fiscalInfo: globalCompanyProfile ? String(globalCompanyProfile.fiscalInfo || '') : configuredSettings.fiscalInfo || sourceCompany.fiscalInfo,
    address: globalCompanyProfile ? String(globalCompanyProfile.address || '') : configuredSettings.address || sourceCompany.address,
    phone: globalCompanyProfile ? String(globalCompanyProfile.phone || '') : configuredSettings.phone || sourceCompany.phone,
    email: globalCompanyProfile ? String(globalCompanyProfile.email || '') : configuredSettings.email || sourceCompany.email,
    website: globalCompanyProfile ? String(globalCompanyProfile.website || '') : configuredSettings.website || sourceCompany.website,
    footerText: typeof configuredSettings.footerText === 'string' ? configuredSettings.footerText : sourceCompany.footerText,
  };
  const sourceDocument: Record<string, unknown> = { title: target.label.toUpperCase(), notes: '', terms: '', ...(source.document || {}) };
  const isBranchReportOutput = (target.structure === 'report' || target.structure === 'history' || target.structure === 'dashboard' || target.module === 'reportes' || target.key === 'compras.supplier')
    && !['manager', 'platform', 'portal'].includes(target.module);
  const document = isBranchReportOutput ? normalizeReportDocumentMetadata(sourceDocument, pageNumber) : sourceDocument;
  const formattedPageNumber = formatPdfPageNumber(settings.pageNumberFormat, settings.pageNumberCustom, pageNumber, pageCount);
  return {
    ...source,
    company,
    document: { ...document, status: document.status ? pdfStatusLabel(document.status) : '', notes: document.notes || (source.defaultNotes as string) || '', page: formattedPageNumber, pages: pageCount },
    page: { number: formattedPageNumber, index: pageNumber, pages: pageCount },
    ...(target.key === 'inventario.product-labels' && firstRow && typeof firstRow === 'object' ? { product: { ...firstRow, ...((source.product || {}) as Record<string, unknown>) } } : {}),
  };
}

function tokenValue(node: PdfTemplateNode, data: PdfTemplateData) {
  if (node.id === 'footer-contact' && typeof data.company?.footerText === 'string') return data.company.footerText;
  const fallback = node.token?.startsWith('company.') ? '' : node.sample || node.text || '';
  return resolveTemplateToken(node.token, data, fallback);
}

function partyField(node: PdfTemplateNode) {
  return node.type === 'field' && node.id.startsWith('party-');
}

function companyInitials(data: PdfTemplateData) {
  const name = String(data.company?.name || 'NovaHub').trim();
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'NH';
}

function createLogoFallback(data: PdfTemplateData, settings: PdfTemplateRenderSettings) {
  const fallback = document.createElement('div');
  const primary = safeHtml2CanvasColor(settings.primaryColor, '#10b981');
  const secondary = safeHtml2CanvasColor(settings.secondaryColor, '#0f3b65');
  Object.assign(fallback.style, {
    display: 'flex', width: '100%', height: '100%', minWidth: '0', minHeight: '0',
    alignItems: 'center', justifyContent: 'center', borderRadius: '22%', background: `linear-gradient(135deg, ${primary}, ${secondary})`,
    color: '#ffffff', fontFamily: 'Arial, Helvetica, sans-serif', fontSize: `${Math.round(11 * PDF_DEFAULT_FONT_SCALE)}px`, fontWeight: '800', letterSpacing: '0.3px',
  });
  fallback.textContent = companyInitials(data);
  return fallback;
}

function rememberedSessionLogo() {
  if (typeof window === 'undefined') return '';
  try {
    const value = JSON.parse(window.localStorage.getItem('nh-session-branding') || 'null');
    return typeof value?.logo === 'string' ? value.logo : '';
  } catch {
    return '';
  }
}

export async function waitForPdfImageDecode(image: Pick<HTMLImageElement, 'decode'>) {
  if (typeof image.decode !== 'function') return;
  try {
    await image.decode();
  } catch {
    // Una imagen rota no debe bloquear la exportación; el nodo ya tiene fallback.
  }
}

export function fitPdfImageInsideSlot(slot: { x: number; y: number; width: number; height: number }, sourceWidth: number, sourceHeight: number) {
  const width = Math.max(0, Number(slot.width) || 0);
  const height = Math.max(0, Number(slot.height) || 0);
  const imageWidth = Math.max(0, Number(sourceWidth) || 0);
  const imageHeight = Math.max(0, Number(sourceHeight) || 0);
  if (!width || !height || !imageWidth || !imageHeight) return { x: Number(slot.x) || 0, y: Number(slot.y) || 0, width: 0, height: 0 };
  const scale = Math.min(width / imageWidth, height / imageHeight);
  const fittedWidth = imageWidth * scale;
  const fittedHeight = imageHeight * scale;
  return {
    x: (Number(slot.x) || 0) + (width - fittedWidth) / 2,
    y: (Number(slot.y) || 0) + (height - fittedHeight) / 2,
    width: fittedWidth,
    height: fittedHeight,
  };
}

function getPdfCompanyLogoOverlayRect(page: HTMLElement, definition: PdfTemplateDefinition, widthMm: number, heightMm: number) {
  const logoDefinition = definition.nodes.find(node => node.id === 'company-logo' && node.enabled !== false && node.type === 'image');
  if (!logoDefinition || logoDefinition.rotation || Number(logoDefinition.opacity ?? 1) < 1 || logoDefinition.shape === 'angled') return null;
  const logoNode = page.querySelector<HTMLElement>('[data-pdf-node-id="company-logo"]');
  const frame = logoNode?.firstElementChild as HTMLElement | null;
  const image = logoNode?.querySelector<HTMLImageElement>('img');
  if (!logoNode || !frame || !image?.naturalWidth || !image.naturalHeight) return null;
  const pageBounds = page.getBoundingClientRect();
  const frameBounds = frame.getBoundingClientRect();
  if (!pageBounds.width || !pageBounds.height || !frameBounds.width || !frameBounds.height) return null;
  const slot = {
    x: (frameBounds.left - pageBounds.left) / pageBounds.width * widthMm,
    y: (frameBounds.top - pageBounds.top) / pageBounds.height * heightMm,
    width: frameBounds.width / pageBounds.width * widthMm,
    height: frameBounds.height / pageBounds.height * heightMm,
  };
  const rect = fitPdfImageInsideSlot(slot, image.naturalWidth, image.naturalHeight);
  if (!rect.width || !rect.height) return null;
  image.style.visibility = 'hidden';
  return rect;
}

async function waitForImages(root: HTMLElement) {
  const images = Array.from(root.querySelectorAll('img'));
  const svgImages = Array.from(root.querySelectorAll('svg image'));
  await Promise.all([...images.map(async image => {
    await new Promise<void>(resolve => {
    let settled = false;
    const finish = () => { if (settled) return; settled = true; resolve(); };
    image.addEventListener('load', finish, { once: true });
    image.addEventListener('error', finish, { once: true });
    if (image.complete) {
      finish();
      return;
    }
    // Solo las imágenes externas que todavía no terminaron de cargar usan un
    // pequeño margen de seguridad. La espera fija anterior se repetía por
    // cada página y podía sumar varios segundos en un reporte individual.
    window.setTimeout(finish, 750);
    });
    await waitForPdfImageDecode(image);
  }), ...svgImages.map(image => new Promise<void>(resolve => {
    if (image.hasAttribute('data-pdf-image-ready')) {
      resolve();
      return;
    }
    let settled = false;
    const finish = () => { if (settled) return; settled = true; image.setAttribute('data-pdf-image-ready', 'true'); resolve(); };
    image.addEventListener('load', finish, { once: true });
    image.addEventListener('error', finish, { once: true });
    window.setTimeout(finish, 750);
  }))]);
}

export function browserFontFamily(value?: string) {
  const family = normalizePdfFontFamily(value || 'Arial');
  const normalized = family.toLowerCase();
  const serifFonts = PDF_APPEARANCE_FONT_GROUPS.find(group => group.label === 'Serif')?.families || [];
  const monospaceFonts = PDF_APPEARANCE_FONT_GROUPS.find(group => group.label === 'Monoespaciadas')?.families || [];
  const cursiveFonts = PDF_APPEARANCE_FONT_GROUPS.find(group => group.label === 'Cursivas y manuscritas')?.families || [];
  const decorativeFonts = PDF_APPEARANCE_FONT_GROUPS.find(group => group.label === 'Decorativas')?.families || [];
  const generic = serifFonts.some(font => font.toLowerCase() === normalized)
    || ['times new roman', 'georgia', 'garamond', 'cambria', 'palatino linotype', 'bookman'].includes(normalized)
    ? 'serif'
    : monospaceFonts.some(font => font.toLowerCase() === normalized)
      || ['courier new', 'consolas', 'monaco'].includes(normalized)
      ? 'monospace'
      : cursiveFonts.some(font => font.toLowerCase() === normalized)
        ? 'cursive'
        : decorativeFonts.some(font => font.toLowerCase() === normalized)
          ? 'fantasy'
      : 'sans-serif';
  return `"${family.replace(/"/g, '\\"')}", ${generic}`;
}

/** Replaces node-level families while preserving all semantic text styling. */
export function applyPdfDocumentFontFamily<T extends { nodes: any[]; metadata?: Record<string, any> }>(definition: T, fontFamily?: string): T {
  const family = normalizePdfFontFamily(fontFamily || 'Arial');
  return { ...definition, nodes: definition.nodes.map(node => ({ ...node, fontFamily: family })) };
}

function collectPdfFontFaceRules(family: string) {
  if (typeof document === 'undefined') return [];
  const expected = family.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
  const found: Array<{ cssText: string; baseUrl: string; weight: string }> = [];
  const visit = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (isPdfFontFaceRule(rule)) {
        const match = rule.style.getPropertyValue('font-family').replace(/^['"]|['"]$/g, '').toLowerCase();
        if (match === expected) found.push({ cssText: rule.cssText, baseUrl: rule.parentStyleSheet?.href || document.baseURI, weight: rule.style.getPropertyValue('font-weight') || 'normal' });
      } else if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) {
        try { visit((rule as CSSGroupingRule).cssRules); } catch { /* la hoja puede estar protegida por CORS */ }
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try { if (sheet.cssRules) visit(sheet.cssRules); } catch { /* omite hojas externas no accesibles */ }
  }
  return [...new Map(found.map(rule => [`${rule.baseUrl}\n${rule.cssText}`, rule])).values()];
}

/** CSSFontFaceRule no está expuesta como constructor en todos los webviews; CSSRule.type es estable. */
export function isPdfFontFaceRule(rule: CSSRule): rule is CSSFontFaceRule {
  return rule.type === 5;
}

export async function preparePdfDocumentFonts(renderDocument: Document, family?: string) {
  const selected = normalizePdfFontFamily(family || 'Arial');
  const rules = collectPdfFontFaceRules(selected);
  const isCatalogFont = PDF_APPEARANCE_FONTS.some(font => font.toLowerCase() === selected.toLowerCase());
  const requiresBundledFont = isCatalogFont && !pdfFontUsesSystemFallback(selected);
  if (requiresBundledFont && !rules.length) {
    throw new Error(`No se encontraron los archivos de la fuente ${selected} para generar el PDF.`);
  }
  let embeddedFontCss = '';
  try {
    embeddedFontCss = rules.length
      ? await inlinePdfFontFaceRules(rules.map(({ cssText, baseUrl }) => ({ cssText, baseUrl })))
      : '';
  } catch (error) {
    if (requiresBundledFont) throw new Error(`No se pudo preparar la fuente ${selected} para generar el PDF.`, { cause: error });
  }
  if (requiresBundledFont && !embeddedFontCss) {
    throw new Error(`No se pudieron preparar los archivos de la fuente ${selected} para generar el PDF.`);
  }
  if (embeddedFontCss && renderDocument.head) {
    const style = renderDocument.createElement('style');
    style.dataset.pdfFontFaces = selected;
    style.textContent = embeddedFontCss;
    renderDocument.head.appendChild(style);
  }
  const fontSet = renderDocument.fonts;
  if (!fontSet && requiresBundledFont) {
    throw new Error(`El navegador no permite comprobar la carga de la fuente ${selected} para el PDF.`);
  }
  if (fontSet) {
    const cssFamily = browserFontFamily(selected).split(',')[0];
    try {
      const regularFaces = await fontSet.load(`400 12px ${cssFamily}`);
      if (requiresBundledFont && !regularFaces.length) throw new Error('El navegador no registró ninguna variante regular de la fuente.');
      await fontSet.load(`700 12px ${cssFamily}`);
      await fontSet.ready;
    } catch (error) {
      if (requiresBundledFont) throw new Error(`El navegador no pudo cargar la fuente ${selected} para el PDF.`, { cause: error });
    }
  }
  return {
    cssText: embeddedFontCss,
    hasRealBoldFace: rules.length ? pdfFontFacesSupportWeight(rules.map(rule => rule.weight), 700) : undefined,
  };
}

function enforcePdfDocumentFont(root: HTMLElement, family?: string) {
  const cssFamily = browserFontFamily(family);
  root.style.setProperty('font-family', cssFamily, 'important');
  root.querySelectorAll<HTMLElement>('*').forEach(element => element.style.setProperty('font-family', cssFamily, 'important'));
}

function preventSyntheticPdfBold(root: HTMLElement, hasRealBoldFace: boolean | undefined) {
  if (hasRealBoldFace === false) root.style.setProperty('font-synthesis-weight', 'none', 'important');
}

export function resolvePdfStyleConfigForRender(value: unknown, settings: Record<string, unknown>) {
  const stored = normalizePdfStyleConfig(value);
  const requestedPalette = settings.pdfAppearancePalette;
  if (!stored && (!requestedPalette || typeof requestedPalette !== 'object')) return undefined;
  const palette = requestedPalette && typeof requestedPalette === 'object' ? requestedPalette as Record<string, unknown> : {};
  const base = stored || createDefaultPdfStyleConfig();
  return normalizePdfStyleConfig({
    ...base,
    fontFamily: settings.fontFamily || base.fontFamily,
    fontSize: settings.fontSize || base.fontSize,
    presetId: settings.pdfStylePreset || base.presetId,
    tableStyle: settings.pdfTableStyle || base.tableStyle,
    palette: {
      ...base.palette,
      primary: palette.primary || settings.primaryColor || base.palette.primary,
      secondary: palette.secondary || settings.secondaryColor || base.palette.secondary,
      text: palette.text || settings.textColor || base.palette.text,
      line: palette.line || settings.lineColor || base.palette.line,
      tableHeader: palette.tableHeader || settings.tableHeaderColor || base.palette.tableHeader,
      tableHeaderText: palette.tableHeaderText || settings.tableHeaderTextColor || base.palette.tableHeaderText,
      tableRow: palette.tableRow || settings.tableRowColor || base.palette.tableRow,
      tableStripe: palette.tableStripe || settings.tableStripeColor || base.palette.tableStripe,
      tableBorder: palette.tableBorder || settings.tableBorderColor || base.palette.tableBorder,
    },
  });
}

function applyPdfDocumentTemplateFrame<T extends PdfTemplateDefinition>(definition: T, targetKey: string, settings: Record<string, unknown>): T {
  const templateId = String(settings.pdfDocumentTemplateId || 'default-v1');
  const template = PDF_DOCUMENT_TEMPLATES.find(item => item.id === templateId);
  if (!template || template.id === 'default-v1' || isPdfTemplateFixed(targetKey)) return definition;

  const existingFrameNodes = new Map(definition.nodes
    .filter(node => isPdfFrameHeaderNode(node) || isPdfFrameFooterNode(node))
    .map(node => [node.id, node] as const));
  const frameDefinition = createDefaultTemplateDefinition(targetKey, {
    ...settings,
    logoUrl: existingFrameNodes.has('company-logo') ? 'configured-logo' : settings.logoUrl,
    headerLayout: template.headerLayout,
    footerLayout: template.footerLayout,
  });
  const replacementFrameNodes = frameDefinition.nodes
    .filter(node => isPdfFrameHeaderNode(node) || isPdfFrameFooterNode(node))
    .map(frameNode => {
      const existing = existingFrameNodes.get(frameNode.id);
      if (!existing) return frameNode;
      return {
        ...frameNode,
        ...(existing.token !== undefined ? { token: existing.token } : {}),
        ...(existing.text !== undefined ? { text: existing.text } : {}),
        ...(existing.sample !== undefined ? { sample: existing.sample } : {}),
        ...(existing.enabled !== undefined ? { enabled: existing.enabled } : {}),
        ...(existing.firstPageOnly !== undefined ? { firstPageOnly: existing.firstPageOnly } : {}),
        ...(existing.subsequentY !== undefined ? { subsequentY: existing.subsequentY } : {}),
        ...(existing.subsequentHeight !== undefined ? { subsequentHeight: existing.subsequentHeight } : {}),
      };
    });
  return {
    ...definition,
    nodes: [
      ...definition.nodes.filter(node => !isPdfFrameHeaderNode(node) && !isPdfFrameFooterNode(node)),
      ...replacementFrameNodes,
    ],
    metadata: {
      ...(definition.metadata || {}),
      pdfDocumentTemplateId: template.id,
      pdfDocumentTemplateHeaderLayout: template.headerLayout,
      pdfDocumentTemplateFooterLayout: template.footerLayout,
      pdfDocumentTemplateCompactFrame: isStandardPdfLayoutTarget(targetKey),
    },
  };
}

/**
 * Las plantillas decorativas se diseñaron para facturas con cabeceras amplias.
 * En los reportes/historiales esa geometría ocupa el área de datos y el estilo
 * PDF volvía a agrandar los pies al final del pipeline. Normalizamos solo esas
 * plantillas y solo para páginas estándar; Predeterminada y formatos físicos
 * especiales conservan su composición.
 */
function normalizeDecorativeTemplateFrame<T extends PdfTemplateDefinition>(
  definition: T,
  targetKey: string,
  settings: Record<string, unknown>,
): T {
  const templateId = String(definition.metadata?.pdfDocumentTemplateId || 'default-v1');
  if (templateId === 'default-v1' || !isStandardPdfLayoutTarget(targetKey)) return definition;

  const template = PDF_DOCUMENT_TEMPLATES.find(item => item.id === templateId);
  if (!template) return definition;

  const style = normalizePdfStyleConfig(definition.metadata?.pdfStyleConfig);
  const primary = style?.palette.primary || String(settings.primaryColor || '#01422c');
  const secondary = style?.palette.secondary || String(settings.secondaryColor || primary);
  const line = style?.palette.line || String(settings.lineColor || '#d7dee7');
  const sourceDecorations = definition.nodes.filter(node =>
    (node.type === 'section' || node.type === 'divider')
    && (/^header(?:-|$)/.test(node.id) || /^footer-/.test(node.id))
    && !['footer-contact', 'footer-page'].includes(node.id),
  );
  const sourceById = new Map(sourceDecorations.map(node => [node.id, node] as const));
  const makeSection = (
    id: string,
    label: string,
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
    options: Pick<PdfTemplateNode, 'shape' | 'clipPath' | 'opacity'> = {},
  ): PdfTemplateNode => ({
    ...(sourceById.get(id) || {} as PdfTemplateNode),
    id,
    type: 'section',
    label,
    x,
    y,
    width,
    height,
    backgroundColor: color,
    borderColor: color,
    borderStyle: 'none',
    borderRadius: 0,
    padding: 0,
    shape: options.shape,
    clipPath: options.clipPath,
    opacity: options.opacity ?? 1,
    enabled: true,
    text: '',
  });
  const makeDivider = (id: string, label: string, color: string, width = 90, x = 5): PdfTemplateNode => ({
    ...(sourceById.get(id) || {} as PdfTemplateNode),
    id,
    type: 'divider',
    label,
    x,
    y: 95.35,
    width,
    height: 0.2,
    borderColor: color,
    borderStyle: 'solid',
    enabled: true,
  });

  let headerDecorations: PdfTemplateNode[];
  switch (template.headerLayout) {
    case 'sidebar':
      headerDecorations = [makeSection('header-accent', 'Acento lateral', 1.4, 6.5, 0.8, 8, primary)];
      break;
    case 'fluid':
      headerDecorations = [
        makeSection('header', 'Onda superior', 5, 3.8, 90, 1.7, primary, { shape: 'wave-bottom' }),
        makeSection('header-band', 'Onda secundaria', 5, 4.2, 90, 0.9, secondary, { shape: 'wave-bottom', opacity: 0.55 }),
      ];
      break;
    case 'ribbon':
      headerDecorations = [
        makeSection('header', 'Cinta superior', 5, 3.8, 36, 1.7, primary, { shape: 'angled' }),
        makeSection('header-ribbon-accent', 'Acento de cinta', 33, 3.8, 13, 1.7, secondary, { shape: 'angled', opacity: 0.75 }),
      ];
      break;
    case 'diagonal':
      headerDecorations = [
        makeSection('header', 'Franja diagonal', 5, 3.8, 90, 1.7, primary, { clipPath: 'polygon(0 0,100% 0,100% 58%,0 100%)' }),
        makeSection('header-band', 'Acento diagonal', 5, 3.8, 90, 1.7, secondary, { clipPath: 'polygon(44% 0,100% 0,100% 100%,58% 100%)', opacity: 0.62 }),
      ];
      break;
    case 'editorial':
      headerDecorations = [makeDivider('header-accent', 'Regla editorial', primary, 90, 5)];
      headerDecorations[0] = { ...headerDecorations[0], y: 4.2, height: 0.2 };
      break;
    default:
      headerDecorations = [];
  }

  const footerAccent = template.footerLayout === 'layers' || template.footerLayout === 'band'
    ? makeSection('footer-accent', 'Acento del pie', 5, 95.25, 25, 0.3, secondary)
    : template.footerLayout === 'notch'
      ? makeSection('footer-accent', 'Remate del pie', 75, 95.25, 20, 0.3, secondary)
      : template.footerLayout === 'split'
        ? makeSection('footer-accent', 'Acento editorial', 5, 95.25, 30, 0.3, primary)
        : makeSection('footer-accent', 'Acento mínimo', 5, 95.25, 12, 0.3, primary);
  const footerDecorations = [
    makeDivider('footer-divider', 'Línea inferior', line),
    footerAccent,
  ];
  const allDecorationIds = new Set(sourceDecorations.map(node => node.id));
  const contentAndLabels = definition.nodes.filter(node =>
    !allDecorationIds.has(node.id)
    && !((node.type === 'section' || node.type === 'divider') && (/^header(?:-|$)/.test(node.id) || /^footer-/.test(node.id)) && !['footer-contact', 'footer-page'].includes(node.id)),
  );
  const footerTextNodes = contentAndLabels.filter(node => ['footer-contact', 'footer-page'].includes(node.id));
  const contentNodes = contentAndLabels.filter(node => !['footer-contact', 'footer-page'].includes(node.id));

  return {
    ...definition,
    nodes: [...headerDecorations, ...contentNodes, ...footerDecorations, ...footerTextNodes],
    metadata: { ...(definition.metadata || {}), pdfDocumentTemplateCompactFrame: true },
  };
}

/**
 * Los tamaños guardados en la definición representan puntos PDF. El renderer
 * anterior los aplicaba como píxeles CSS, dejando tipografías de 5–9 px en el
 * PDF final. 96 dpi equivalen aproximadamente a 1.333 px por punto y la
 * salida nativa aplica una escala de lectura del 40%.
 */
function pdfPointsToCss(value: unknown, minimum = 1) {
  const points = Number(value);
  if (!Number.isFinite(points)) return `${minimum * 1.333 * PDF_DEFAULT_FONT_SCALE}px`;
  return `${Math.max(minimum, Math.min(96, points * 1.333 * PDF_DEFAULT_FONT_SCALE))}px`;
}

function pdfFontRatio(settings: PdfTemplateRenderSettings) {
  return (Number(settings.fontSize) || 9) / 9;
}

function pdfRelativePointsToCss(points: number, settings: PdfTemplateRenderSettings) {
  return pdfPointsToCss(points * pdfFontRatio(settings));
}

function isDecorativeSection(node: PdfTemplateNode) {
  return node.type === 'section' && /^(header|footer)(-|$)/i.test(node.id);
}

function isStatusColumn(column: PdfTemplateColumn) {
  return /estado|status/i.test(`${column.id || ''} ${column.label || ''} ${column.token || ''}`);
}

function hasRenderablePartyValue(node: PdfTemplateNode, data: PdfTemplateData) {
  if (!partyField(node)) return true;
  const value = tokenValue(node, data).trim();
  return Boolean(value) && value !== '—' && !/^\{\{.+\}\}$/.test(value);
}

function svgElement<T extends keyof SVGElementTagNameMap>(name: T, attributes: Record<string, string | number> = {}) {
  const element = document.createElementNS('http://www.w3.org/2000/svg', name);
  Object.entries(attributes).forEach(([key, value]) => element.setAttribute(key, String(value)));
  return element;
}

function percentageCoordinate(value: string) {
  const parsed = Number.parseFloat(value.replace('%', '').trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * html2canvas no siempre interpreta clip-path. Para headers y footers con
 * ondas, diagonales y recortes se dibuja una forma SVG detrás del contenido;
 * SVG sí se rasteriza de forma estable en el canvas que termina en jsPDF.
 */
function appendVectorShapeBackground(element: HTMLDivElement, node: PdfTemplateNode, settings: PdfTemplateRenderSettings) {
  const clipPath = String(node.clipPath || '').trim();
  const shape = node.shape;
  const vectorShape = ['wave', 'wave-bottom', 'angled', 'blob', 'arc'].includes(String(shape));
  if (!clipPath || clipPath === 'none') {
    if (!vectorShape) return;
  }
  const svg = svgElement('svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  Object.assign(svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: '0', pointerEvents: 'none' });
  const fill = safeHtml2CanvasColor(node.backgroundColor, 'transparent');
  const stroke = safeHtml2CanvasColor(node.borderColor || settings.lineColor, 'transparent');
  let graphic: SVGElement | null = null;

  const polygonMatch = clipPath.match(/^polygon\((.+)\)$/i);
  if (polygonMatch) {
    const points = polygonMatch[1].split(',').map(pair => {
      const [x = '0', y = '0'] = pair.trim().split(/\s+/);
      return `${percentageCoordinate(x)},${percentageCoordinate(y)}`;
    }).join(' ');
    const polygon = svgElement('polygon');
    polygon.setAttribute('points', points);
    graphic = polygon;
  }

  const ellipseMatch = clipPath.match(/^ellipse\(\s*([\d.]+)%?\s+([\d.]+)%?\s+at\s+([\d.]+)%?\s+([\d.]+)%?\s*\)$/i);
  if (!graphic && ellipseMatch) {
    const ellipse = svgElement('ellipse');
    ellipse.setAttribute('cx', ellipseMatch[3]);
    ellipse.setAttribute('cy', ellipseMatch[4]);
    ellipse.setAttribute('rx', ellipseMatch[1]);
    ellipse.setAttribute('ry', ellipseMatch[2]);
    graphic = ellipse;
  }

  if (!graphic) {
    if (shape === 'wave-bottom') {
      const path = svgElement('path');
      path.setAttribute('d', 'M 0 0 H 100 V 68 C 78 102 24 102 0 68 Z');
      graphic = path;
    } else if (shape === 'wave') {
      const path = svgElement('path');
      path.setAttribute('d', 'M 0 36 C 24 0 76 0 100 36 V 100 H 0 Z');
      graphic = path;
    } else if (shape === 'angled') {
      const polygon = svgElement('polygon');
      polygon.setAttribute('points', '0,0 100,0 88,100 0,100');
      graphic = polygon;
    } else if (shape === 'blob') {
      const path = svgElement('path');
      path.setAttribute('d', 'M 0 36 C 8 8 34 0 58 8 C 84 16 100 32 94 58 C 88 86 58 100 30 92 C 6 86 -8 62 0 36 Z');
      graphic = path;
    } else if (shape === 'arc') {
      const path = svgElement('path');
      path.setAttribute('d', 'M 0 100 A 50 82 0 0 1 100 100 V 0 H 0 Z');
      graphic = path;
    }
  }

  if (!graphic) return;
  graphic.setAttribute('fill', fill);
  if (node.borderStyle && node.borderStyle !== 'none' && stroke !== 'transparent') {
    graphic.setAttribute('stroke', stroke);
    graphic.setAttribute('stroke-width', '0.8');
    if (node.borderStyle === 'dashed') graphic.setAttribute('stroke-dasharray', '3 2');
  }
  svg.appendChild(graphic);
  element.style.backgroundColor = 'transparent';
  element.style.border = '0';
  element.style.borderRadius = '0';
  element.style.clipPath = 'none';
  element.appendChild(svg);
}

function setBaseNodeStyle(element: HTMLDivElement, node: PdfTemplateNode, settings: PdfTemplateRenderSettings) {
  const imageShape = node.type === 'image' ? pdfTemplateImageShapeStyles(node.shape, node.borderRadius) : undefined;
  const borderRadius = imageShape?.borderRadius || (node.shape === 'pill' ? '999px' : node.shape === 'circle' ? '50%' : node.shape === 'blob' ? '42% 58% 62% 38% / 45% 35% 65% 55%' : node.shape === 'arc' ? '50% 50% 0 0 / 60% 60% 0 0' : node.shape === 'wave' ? '50% 50% 0 0 / 42% 42% 0 0' : node.shape === 'wave-bottom' ? '0 0 50% 50% / 0 0 42% 42%' : `${node.borderRadius || 0}px`);
  const clipPath = imageShape?.clipPath || (node.type === 'image' ? 'none' : node.clipPath || (node.shape === 'angled' ? 'polygon(0 0,100% 0,88% 100%,0 100%)' : 'none'));
  const padding = Math.max(0, Number(node.padding ?? 1.5) || 0);
  const verticalPadding = Math.min(1.25, padding * 0.45);
  const horizontalPadding = Math.min(2.2, padding);
  const textualNode = node.type === 'text' || node.type === 'field' || node.type === 'section';
  const imageNode = node.type === 'image';
  const borderStyle = node.borderStyle || (node.type === 'table' || node.type === 'report-sections' || node.type === 'divider' ? 'solid' : 'none');
  const isSplitFooterAccent = node.id === 'footer-accent' && node.type === 'section' && node.shape !== 'pill' && Number(node.width || 0) <= 30 && Number(node.height || 0) >= 3;
  const nodeX = node.id === 'footer-contact' ? 8 : Number(node.x || 0);
  const nodeWidth = node.id === 'footer-contact' ? Math.max(60, Number(node.width || 0)) : isSplitFooterAccent ? 65 : Number(node.width || 0);
  Object.assign(element.style, {
    position: 'absolute', left: `${nodeX}%`, top: `${node.y}%`, width: `${nodeWidth}%`, height: `${node.height}%`, boxSizing: 'border-box',
    padding: `${verticalPadding}% ${horizontalPadding}%`, color: safeHtml2CanvasColor(node.color || settings.textColor, '#334155'), backgroundColor: imageNode ? 'transparent' : safeHtml2CanvasColor(node.backgroundColor, 'transparent'),
    borderColor: safeHtml2CanvasColor(node.borderColor || settings.lineColor, '#e2e8f0'), borderStyle: imageNode ? 'none' : borderStyle, borderWidth: imageNode ? '0' : node.type === 'divider' ? '1px' : borderStyle === 'none' ? '0' : borderStyle === 'double' ? '3px' : '1px', borderRadius: imageNode ? '0' : borderRadius, clipPath: imageNode ? 'none' : clipPath, opacity: String(node.opacity ?? 1), transform: node.rotation ? `rotateZ(${node.rotation}deg)` : '', transformOrigin: 'center center', fontSize: pdfPointsToCss(node.fontSize || settings.fontSize || 9),
    fontFamily: browserFontFamily(settings.fontFamily), fontWeight: String(node.fontWeight || (node.bold ? 700 : 400)), fontStyle: node.italic ? 'italic' : 'normal', textAlign: node.align || 'left',
    textDecorationLine: [node.underline ? 'underline' : '', node.strikethrough ? 'line-through' : ''].filter(Boolean).join(' ') || 'none',
    textTransform: node.textTransform || 'none', letterSpacing: `${node.letterSpacing || 0}px`,
    overflow: imageNode ? 'visible' : 'hidden', lineHeight: String(node.lineHeight || 1.25), display: textualNode ? 'flex' : 'block', alignItems: node.id === 'company-summary' || (node.type === 'section' && node.id === 'party-section') ? 'flex-start' : 'center',
    WebkitFontSmoothing: 'antialiased', textRendering: 'geometricPrecision', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
  });
}

function createTextNode(node: PdfTemplateNode, data: PdfTemplateData, settings: PdfTemplateRenderSettings) {
  const element = document.createElement('div');
  setBaseNodeStyle(element, node, settings);
  appendVectorShapeBackground(element, node, settings);
  const rawContent = node.type === 'section' && isDecorativeSection(node) ? '' : node.type === 'field' ? tokenValue(node, data) : node.text || node.sample || node.label;
  const isStatusField = node.type === 'field' && (node.id === 'document-status' || /estado|status/i.test(`${node.label || ''} ${node.token || ''}`));
  const isHeaderText = ['company-name', 'document-title', 'document-number', 'document-status', 'company-summary', 'document-date', 'report-meta'].includes(node.id)
    || (node.type === 'field' && /^(company\.(name|summary)|document\.(title|number|status|date|meta))$/.test(String(node.token || '')));
  const isReportKpiLabel = node.type === 'field' && /^report-kpi-label-\d+$/.test(node.id);
  const isProductLabelName = node.id === 'label-name';
  const isProductLabelPrice = node.id === 'label-price';
  const isProductLabelValue = node.id === 'label-price' || node.id === 'label-company' || node.id === 'label-date';
  const isProductLabelText = isProductLabelName || isProductLabelValue;
  const content = isStatusField && rawContent ? `Estado: ${pdfStatusLabel(rawContent)}` : rawContent;
  // El canvas deja que el contenido del encabezado y de etiquetas respire dentro de su caja;
  // el exportador debe conservar ese mismo comportamiento para no recortar letras descendentes
  // (como g, j, p, q, y) ni desplazar textos importantes.
  if (isHeaderText || isProductLabelText) element.style.overflow = 'visible';
  if (node.id === 'company-name' || node.id === 'company-summary') {
    Object.assign(element.style, { alignItems: 'flex-start', justifyContent: 'flex-start', padding: '0' });
  }
  if (node.id === 'document-title') Object.assign(element.style, { overflow: 'visible', whiteSpace: 'normal', textOverflow: 'clip', overflowWrap: 'anywhere', alignItems: 'flex-start', lineHeight: '1.15' });
  if (isProductLabelPrice) {
    element.style.height = `${Math.max(5, Number(node.height) || 0)}%`;
    element.style.padding = '0';
  }
  if (['party-balance-due', 'party-balance-favor'].includes(node.id) && !String(rawContent || '').trim()) {
    element.style.display = 'none';
    return element;
  }
  if (partyField(node)) {
    Object.assign(element.style, { height: 'auto', minHeight: '0', overflow: 'visible', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center', gap: '1px', padding: '0.2% 0.4%' });
    const fieldLabel = document.createElement('span');
    fieldLabel.textContent = node.label;
    Object.assign(fieldLabel.style, { display: 'block', width: '100%', color: '#64748b', fontSize: pdfRelativePointsToCss(5.8, settings), fontWeight: '700', letterSpacing: '0.35px', textTransform: 'uppercase', lineHeight: '1' });
    const fieldValue = document.createElement('span');
    fieldValue.textContent = content || '—';
    Object.assign(fieldValue.style, { position: 'relative', zIndex: '1', display: 'block', width: '100%', color: safeHtml2CanvasColor(node.color || settings.textColor, '#334155'), fontSize: pdfPointsToCss(node.fontSize || 8), fontWeight: String(node.fontWeight || (node.bold ? 700 : 400)), lineHeight: '1.15', textAlign: node.align || 'left', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' });
    element.append(fieldLabel, fieldValue);
  } else if (content) {
    const text = document.createElement('span');
    text.textContent = content;
    if (node.id === 'company-name' || node.id === 'company-summary') {
      Object.assign(text.style, { display: 'block', width: '100%', textAlign: node.align || 'left', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' });
    }
    if (node.id === 'document-title') Object.assign(text.style, { display: 'block', width: '100%', whiteSpace: 'normal', overflow: 'visible', textOverflow: 'clip', overflowWrap: 'anywhere', lineHeight: '1.15' });
    const contentLength = String(content).trim().length;
    const productLabelFontSize = isProductLabelName
      ? Math.max(5.8, Math.min(Number(node.fontSize) || 7.5, 8.6 - Math.max(0, contentLength - 18) * 0.11))
      : isProductLabelValue
        ? Math.max(4.2, Math.min(Number(node.fontSize) || 8, 8.6 - Math.max(0, contentLength - 22) * 0.08))
        : undefined;
    const [labelPageWidthMm, labelPageHeightMm] = pageDimensions(settings.paperSize);
    const labelPageWidthCss = labelPageWidthMm * 96 / 25.4;
    const labelPageHeightCss = labelPageHeightMm * 96 / 25.4;
    const labelNodeWidthCss = labelPageWidthCss * Math.max(0, Number(node.width) || 0) / 100;
    const effectiveLabelNodeHeightPercent = isProductLabelPrice
      ? Math.max(5, Number(node.height) || 0)
      : Math.max(0, Number(node.height) || 0);
    const labelNodeHeightCss = labelPageHeightCss * effectiveLabelNodeHeightPercent / 100;
    const nodeVerticalPaddingPercent = isProductLabelPrice
      ? 0
      : Math.min(1.25, Math.max(0, Number(node.padding ?? 1.5)) * 0.45);
    const labelVerticalPaddingCss = labelNodeWidthCss * nodeVerticalPaddingPercent / 100;
    const labelNodeContentHeightCss = Math.max(0, labelNodeHeightCss - labelVerticalPaddingCss * 2 - 1.5);
    const labelFontSizeThatFits = labelNodeContentHeightCss / (1.333 * PDF_DEFAULT_FONT_SCALE * 1.1);
    const fittedProductLabelFontSize = isProductLabelValue && productLabelFontSize !== undefined
      ? Math.max(2.5, Math.min(productLabelFontSize, labelFontSizeThatFits))
      : productLabelFontSize;
    Object.assign(text.style, {
      position: 'relative', zIndex: '1', display: 'block', width: '100%', height: 'auto', minWidth: '0', minHeight: '0',
      justifyContent: isReportKpiLabel ? 'center' : 'flex-start', textAlign: isReportKpiLabel ? 'center' : node.align || 'left',
      whiteSpace: 'pre-wrap', overflowWrap: 'break-word', wordBreak: 'normal', overflow: 'visible',
      ...(isReportKpiLabel ? { lineHeight: '1.05', padding: '0 2px' } : {}),
      ...(isProductLabelName ? { fontSize: pdfPointsToCss(fittedProductLabelFontSize, 5.5), lineHeight: '1.25', whiteSpace: 'normal', wordBreak: 'break-word' } : {}),
      ...(isProductLabelValue ? { fontSize: pdfPointsToCss(fittedProductLabelFontSize, 2.5), lineHeight: '1.2', whiteSpace: 'nowrap', textOverflow: 'clip' } : {}),
    });
    if (node.type === 'section' && node.id === 'party-section') {
      Object.assign(text.style, { fontSize: pdfRelativePointsToCss(7, settings), fontWeight: '700', letterSpacing: '0.45px', textTransform: 'uppercase', color: safeHtml2CanvasColor(node.color || settings.textColor, '#334155') });
    }
    element.appendChild(text);
  }
  if (node.type === 'divider') {
    element.textContent = '';
    element.style.borderStyle = 'none';
    element.style.borderWidth = '0';
    element.style.borderTopStyle = 'solid';
    element.style.borderTopWidth = '1px';
    element.style.borderTopColor = safeHtml2CanvasColor(node.borderColor || node.color || settings.lineColor, '#e2e8f0');
    element.style.padding = '0';
  }
  if (node.type === 'spacer') element.style.backgroundColor = 'transparent';
  return element;
}

function createTableNode(node: PdfTemplateNode, data: PdfTemplateData, settings: PdfTemplateRenderSettings, targetKey?: string) {
  const element = document.createElement('div');
  setBaseNodeStyle(element, node, settings);
  // Una tabla con pocas filas no debe conservar la altura editorial del nodo:
  // el navegador estira sus filas para llenar una tabla con height: 100%,
  // dejando el contenido suspendido en medio de un gran espacio vacío.
  element.style.height = 'auto';
  element.style.minHeight = '0';
  element.style.overflow = 'visible';
  element.style.padding = '0';
  const isRollPaper = settings.paperSize === 'ROLL-80' || settings.paperSize === 'ROLL-58';
  const isTransactionTable = node.id === 'items-table' && !isRollPaper;
  const isStandardTable = Boolean(targetKey && isStandardPdfLayoutTarget(targetKey));
  const salesTableTextBoost = targetKey && isStandardPdfLayoutTarget(targetKey) ? 1.25 : 0;
  // Todas las tablas estándar comparten la retícula útil de Clientes (5%–95%),
  // también cuando el diseño guardado conserva una caja más angosta.
  if (isStandardTable) {
    element.style.left = '5%';
    element.style.width = '90%';
  }
  const pdfTableStyle = settings.pdfTableStyle || (['light', 'boxed', 'bold', 'striped', 'bubble', 'wave', 'folder'].includes(settings.tableLayout || '') ? settings.tableLayout as PdfTableStyle : 'light');
  const tablePresentation = getPdfTablePresentation(pdfTableStyle);
  element.style.borderStyle = tablePresentation.outerBorder || isTransactionTable ? 'solid' : 'none';
  element.style.borderWidth = `${isTransactionTable ? Math.max(1, tablePresentation.outerBorderWidth) : tablePresentation.outerBorderWidth}px`;
  element.style.borderRadius = tablePresentation.roundedRows ? '7px' : isTransactionTable ? '2px' : '0';
  const table = document.createElement('table');
  // Esta tabla vive en un lienzo de impresión; no debe ser transformada en
  // tarjetas por el hook responsive global mientras html2canvas la captura.
  table.setAttribute('data-responsive-cards', 'false');
  table.style.width = '100%'; table.style.height = 'auto'; table.style.borderCollapse = isTransactionTable ? 'collapse' : tablePresentation.rowGap ? 'separate' : 'collapse'; table.style.borderSpacing = isTransactionTable ? '0' : tablePresentation.rowGap ? `0 ${tablePresentation.rowGap}px` : '0';
  const columns = node.columns?.length ? node.columns : [{ id: 'description', label: 'Descripción', token: 'description', width: 70 }, { id: 'total', label: 'Total', token: 'total', width: 30, align: 'right' as const }];
  const compact = node.id === 'items-table' || columns.length >= 5 || isRollPaper;
  const fontRatio = isRollPaper ? 1 : pdfFontRatio(settings);
  const tableBaseFontSize = node.fontSize || settings.fontSize || 9;
  table.style.fontSize = pdfPointsToCss(Math.max((isRollPaper ? 6.5 : compact ? 7 : 7.5) * fontRatio, tableBaseFontSize + (salesTableTextBoost - (isRollPaper ? 1.2 : compact ? 1.8 : 1)) * fontRatio));
  table.style.fontFamily = browserFontFamily(settings.fontFamily); table.style.tableLayout = 'fixed'; table.style.lineHeight = compact ? '1.12' : '1.25';
  const head = table.createTHead().insertRow();
  const tableLayout = settings.tableLayout || 'standard';
  const primaryColor = safeHtml2CanvasColor(settings.primaryColor, '#10b981');
  const textColor = safeHtml2CanvasColor(settings.textColor, '#334155');
  const lineColor = safeHtml2CanvasColor(settings.lineColor, '#e2e8f0');
  const tableOuterBorderColor = safeHtml2CanvasColor(node.borderColor || lineColor, lineColor);
  const tableBorderColor = safeHtml2CanvasColor(resolvePdfReportTableBorderColor(targetKey || '', node.borderColor, lineColor), lineColor);
  element.style.borderColor = tablePresentation.outerBorderTone === 'accent' ? primaryColor : tableOuterBorderColor;
  const headerBackground = node.tableHeaderColor || (tableLayout === 'minimal' || tableLayout === 'ledger' ? '#ffffff' : primaryColor);
  const headerColor = node.tableHeaderTextColor || (tableLayout === 'minimal' || tableLayout === 'ledger' ? textColor : '#ffffff');
  const rowTextColor = node.tableTextColor || textColor;
  const rowBackground = node.tableStripeColor || (tableLayout === 'striped' || tableLayout === 'standard' || tableLayout === 'accent' ? '#f8fafc' : 'transparent');
  columns.forEach((column, columnIndex) => {
    const cell = document.createElement('th');
    const headerCellLayout = getPdfTableHeaderCellLayout(compact, isStandardTable || isTransactionTable, isRollPaper);
    cell.scope = 'col';
    cell.appendChild(createPdfTableHeaderLabel(column.label, headerCellLayout, isRollPaper ? 'nowrap' : 'normal'));
    head.appendChild(cell);
    cell.style.width = `${column.width || 25}%`;
    cell.style.minWidth = '0'; cell.style.maxWidth = '100%'; cell.style.boxSizing = 'border-box';
    cell.style.textAlign = column.align || 'left'; cell.style.verticalAlign = getPdfTableCellVerticalAlignment('header');
    cell.style.padding = headerCellLayout.padding;
    cell.style.backgroundColor = safeHtml2CanvasColor(column.backgroundColor || headerBackground, headerBackground);
    cell.style.color = safeHtml2CanvasColor(column.color || headerColor, headerColor);
    cell.style.fontWeight = pdfTableStyle === 'bold' ? '800' : '700';
    cell.style.fontSize = pdfPointsToCss(Math.max((isRollPaper ? 6.5 : compact ? 6.8 : 7.5) * fontRatio, tableBaseFontSize + (salesTableTextBoost - (isRollPaper ? 1.5 : compact ? 2 : 1.5)) * fontRatio));
    cell.style.lineHeight = headerCellLayout.lineHeight;
    cell.style.letterSpacing = isRollPaper || compact ? '0' : '0.15px';
    cell.style.textTransform = tablePresentation.headerTextTransform;
    const headerRuleColor = tablePresentation.headerRuleTone === 'accent' ? primaryColor : tableBorderColor;
    cell.style.borderBottom = `${tablePresentation.headerRuleWidth}px solid ${headerRuleColor}`;
    cell.style.whiteSpace = isRollPaper ? 'nowrap' : 'normal'; cell.style.overflow = 'visible';
    cell.style.overflowWrap = isRollPaper ? 'normal' : 'break-word'; cell.style.wordBreak = 'normal';
    if (tablePresentation.cellBorders === 'grid') {
      cell.style.borderLeft = `1px solid ${tableBorderColor}`;
      cell.style.borderRight = `1px solid ${tableBorderColor}`;
    }
    if (isTransactionTable) {
      cell.style.border = `1px solid ${tableBorderColor}`;
      cell.style.borderBottom = `2px solid ${tableBorderColor}`;
    }
    if (tablePresentation.rowAccentWidth && columnIndex === 0) cell.style.borderLeft = `${tablePresentation.rowAccentWidth}px solid ${primaryColor}`;
  });
  const body = table.createTBody();
  body.style.height = 'auto';
  // Las filas ya se dividen en trabajos por página antes de renderizar. No
  // volver a truncarlas aquí: ese límite ocultaba registros de exportaciones
  // globales cuando una plantilla recibía más de 30 filas.
  asRows(data).forEach((row, rowIndex) => {
    const tr = body.insertRow();
    tr.style.height = 'auto';
    columns.forEach((column, columnIndex) => {
      const cell = tr.insertCell();
      const rawValue = row[column.token] ?? row[column.id];
      const cellText = isStatusColumn(column) ? pdfStatusLabel(rawValue) : escapeValue(rawValue);
      cell.textContent = cellText;
      cell.style.padding = isRollPaper ? '3px 4px' : isStandardTable ? compact ? '5px 6px' : '7px 8px' : isTransactionTable ? '6px 8px' : compact ? '4px 5px' : tableLayout === 'compact' ? '5px 7px' : '7px 9px';
      cell.style.height = 'auto';
      cell.style.maxHeight = 'none';
      cell.style.minWidth = '0';
      cell.style.maxWidth = '100%';
      cell.style.textAlign = column.align || 'left';
      const isDescription = column.token === 'description' || column.id === 'description' || /descrip|concepto|detalle/i.test(`${column.label || ''} ${column.token || ''} ${column.id || ''}`) || String(rawValue ?? '').includes('\n');
      const wrapping = getPdfTableCellWrapping(isRollPaper, isDescription);
      cell.style.verticalAlign = getPdfTableCellVerticalAlignment('body');
      cell.style.lineHeight = compact ? '1.25' : '1.35';
      cell.style.whiteSpace = wrapping.whiteSpace;
      cell.style.overflow = 'visible';
      cell.style.overflowWrap = wrapping.overflowWrap;
      cell.style.wordBreak = wrapping.wordBreak;
      cell.style.color = rowTextColor;
      cell.style.backgroundColor = safeHtml2CanvasColor(resolvePdfTableRowBackground(pdfTableStyle, { tableRow: node.tableRowColor || '#ffffff', tableStripe: node.tableStripeColor || rowBackground }, rowIndex), '#ffffff');
      Object.assign(cell.style, getPdfTableCellBorders(pdfTableStyle, columnIndex, columns.length, tableBorderColor, primaryColor));
      if (isTransactionTable) cell.style.border = `1px solid ${tableBorderColor}`;
    });
  });
  const tableSummary = data.tableSummary && typeof data.tableSummary === 'object'
    ? data.tableSummary as Record<string, unknown>
    : null;
  if (tableSummary) {
    const footer = table.createTFoot().insertRow();
    columns.forEach((column, columnIndex) => {
      const cell = footer.insertCell();
      const rawValue = tableSummary[column.token] ?? tableSummary[column.id] ?? (columnIndex === 0 ? tableSummary.label : '');
      cell.textContent = escapeValue(rawValue);
      cell.style.padding = isTransactionTable ? '6px 8px' : compact ? '4px 4px' : '6px 8px';
      cell.style.borderTop = `${tablePresentation.summaryTone === 'plain' ? 1 : 2}px solid ${tablePresentation.summaryTone === 'plain' ? tableBorderColor : primaryColor}`;
      cell.style.backgroundColor = tablePresentation.summaryTone === 'accent' ? primaryColor : tablePresentation.summaryTone === 'header' ? headerBackground : tablePresentation.summaryTone === 'stripe' ? (node.tableStripeColor || '#f8fafc') : 'transparent';
      cell.style.color = tablePresentation.summaryTone === 'accent' ? headerColor : textColor;
      cell.style.fontWeight = '700';
      cell.style.textAlign = column.align || 'left';
      cell.style.verticalAlign = getPdfTableCellVerticalAlignment('footer');
      cell.style.whiteSpace = column.align === 'right' ? 'nowrap' : 'normal';
      cell.style.overflow = 'visible';
      cell.style.overflowWrap = column.align === 'right' ? 'normal' : 'anywhere';
      if (isTransactionTable) cell.style.border = `1px solid ${tableBorderColor}`;
    });
  }
  element.appendChild(table);
  return element;
}

function createReportSectionsNode(node: PdfTemplateNode, data: PdfTemplateData, settings: PdfTemplateRenderSettings, targetKey?: string) {
  const element = document.createElement('div');
  setBaseNodeStyle(element, node, settings);
  const fullWidthReportSections = Boolean(targetKey && isStandardPdfLayoutTarget(targetKey));
  if (fullWidthReportSections) {
    element.style.left = '5%';
    element.style.width = '90%';
  }
  const pageNumber = Number((data.page as Record<string, unknown> | undefined)?.index || (data.page as Record<string, unknown> | undefined)?.number || 1);
  if (pageNumber > 1) {
    if (Number.isFinite(Number(node.subsequentY))) element.style.top = `${Number(node.subsequentY)}%`;
    if (Number.isFinite(Number(node.subsequentHeight))) element.style.height = `${Number(node.subsequentHeight)}%`;
  }
  // Las secciones tienen una cantidad de filas variable. Mantener la altura
  // fija de la caja deja grandes espacios en blanco y puede recortar el título
  // de la siguiente sección. La caja debe crecer con sus tablas renderizadas.
  element.style.height = 'auto';
  element.style.minHeight = '0';
  element.style.padding = '0';
  // La altura de cada encabezado depende de cuánto envuelva el texto. Si el
  // contenedor recorta su contenido, los encabezados de las primeras tablas
  // (que suelen tener columnas más largas) quedan cortados en la captura.
  element.style.overflow = 'visible';

  const isCustomerList = targetKey === 'ventas.customers';
  const sectionTableGap = getPdfReportSectionTableGap(targetKey || '');
  const sections = Array.isArray(data.reportSections) ? data.reportSections : [];
  const content = document.createElement('div');
  Object.assign(content.style, { width: '100%', height: 'auto', minHeight: '0', overflow: 'visible', padding: fullWidthReportSections ? '0' : '6px 8px', boxSizing: 'border-box' });
  const tableLayout = settings.tableLayout || 'standard';
  const pdfTableStyle = settings.pdfTableStyle || (['light', 'boxed', 'bold', 'striped', 'bubble', 'wave', 'folder'].includes(tableLayout) ? tableLayout as PdfTableStyle : 'light');
  const tablePresentation = getPdfTablePresentation(pdfTableStyle);
  const primaryColor = safeHtml2CanvasColor(settings.primaryColor, '#10b981');
  const textColor = safeHtml2CanvasColor(settings.textColor, '#334155');
  const lineColor = safeHtml2CanvasColor(settings.lineColor, '#e2e8f0');
  const tableOuterBorderColor = safeHtml2CanvasColor(node.borderColor || lineColor, lineColor);
  const tableBorderColor = safeHtml2CanvasColor(resolvePdfReportTableBorderColor(targetKey || '', node.borderColor, lineColor), lineColor);
  element.style.borderStyle = tablePresentation.outerBorder && !fullWidthReportSections ? 'solid' : 'none';
  element.style.borderWidth = fullWidthReportSections ? '0' : `${tablePresentation.outerBorderWidth}px`;
  element.style.borderColor = tablePresentation.outerBorderTone === 'accent' ? primaryColor : tableOuterBorderColor;
  if (fullWidthReportSections) element.style.backgroundColor = 'transparent';
  const headerBackground = node.tableHeaderColor || (tableLayout === 'minimal' || tableLayout === 'ledger' ? '#ffffff' : primaryColor);
  const headerColor = node.tableHeaderTextColor || (tableLayout === 'minimal' || tableLayout === 'ledger' ? textColor : '#ffffff');
  const rowBackground = node.tableStripeColor || '#f8fafc';
  const compact = tableLayout === 'compact' || (settings.orientation !== 'landscape' && sections.some(section => section.columns.length >= 5));
  const isStandardReportTable = Boolean(targetKey && isStandardPdfLayoutTarget(targetKey));
  const standardTableTextBoost = fullWidthReportSections ? 1.25 : 0;
  const baseFontSize = (9 + standardTableTextBoost) * pdfFontRatio(settings);
  const tableFontSize = baseFontSize * (compact ? 7 / 9 : 7.5 / 9);
  const tableHeaderFontSize = baseFontSize * (compact ? 6.8 / 9 : 7.5 / 9);
  const tableTitleFontSize = baseFontSize * 10 / 9;

  sections.forEach((section, sectionIndex) => {
    const styleIndex = section.templateIndex ?? sectionIndex;
    const sectionStyle = node.reportSectionStyles?.[String(styleIndex)] || {};
    const sectionColor = section.color?.length === 3
      ? `#${section.color.map(channel => Math.max(0, Math.min(255, Math.round(Number(channel) || 0))).toString(16).padStart(2, '0')).join('')}`
      : undefined;
    const sectionHeaderBackground = sectionStyle.headerColor || node.tableHeaderColor || sectionColor || headerBackground;
    const sectionHeaderText = sectionStyle.headerTextColor || node.tableHeaderTextColor || headerColor;
    const rowTextColor = sectionStyle.rowTextColor || node.tableTextColor || textColor;
    const sectionElement = document.createElement('div');
    Object.assign(sectionElement.style, { width: '100%', marginBottom: sectionIndex === sections.length - 1 ? '0' : compact ? '6px' : '9px', overflow: 'visible' });
    if (section.variant) {
      sectionElement.appendChild(createPdfPlainSectionTable(section, {
        fontFamily: browserFontFamily(settings.fontFamily), fontSize: pdfPointsToCss(baseFontSize * 8 / 9),
        color: rowTextColor, lineColor: textColor, width: fullWidthReportSections ? '100%' : '96%',
      }));
      content.appendChild(sectionElement);
      return;
    }
    const title = document.createElement('div');
    title.textContent = section.title;
    Object.assign(title.style, { display: 'block', boxSizing: 'border-box', width: fullWidthReportSections ? '100%' : '96%', height: 'auto', minHeight: pdfPointsToCss(tableTitleFontSize), margin: fullWidthReportSections ? '0' : '0 auto 15px', color: textColor, fontFamily: browserFontFamily(settings.fontFamily), fontSize: pdfPointsToCss(tableTitleFontSize), fontWeight: '700', lineHeight: '1.25', padding: '2px 0 1px', borderBottom: 'none', whiteSpace: 'normal', overflow: 'visible', overflowWrap: 'anywhere' });
    if (section.title) sectionElement.appendChild(title);

    const table = document.createElement('table');
    Object.assign(table.style, { width: fullWidthReportSections ? '100%' : '96%', height: 'auto', margin: fullWidthReportSections ? `${sectionTableGap}px 0 0` : '0 auto', borderCollapse: tablePresentation.rowGap ? 'separate' : 'collapse', borderSpacing: tablePresentation.rowGap ? `0 ${tablePresentation.rowGap}px` : '0', tableLayout: 'fixed', fontFamily: browserFontFamily(settings.fontFamily), fontSize: pdfPointsToCss(tableFontSize), lineHeight: compact ? '1.25' : '1.3' });
    table.setAttribute('data-responsive-cards', 'false');
    const head = table.createTHead().insertRow();
    Object.assign(head.style, { backgroundColor: safeHtml2CanvasColor(sectionHeaderBackground, headerBackground), color: safeHtml2CanvasColor(sectionHeaderText, headerColor), height: 'auto', lineHeight: compact ? '1.15' : '1.2' });
    section.columns.forEach((column, columnIndex) => {
      const cell = document.createElement('th');
      const headerCellLayout = getPdfTableHeaderCellLayout(compact, isStandardReportTable);
      cell.scope = 'col';
      head.appendChild(cell);
      const keepSessionDateTogether = fullWidthReportSections && section.id === 'cash-sessions' && column.id === 'date';
      cell.appendChild(createPdfTableHeaderLabel(column.label, headerCellLayout, keepSessionDateTogether ? 'nowrap' : 'normal'));
      const configuredColumn = node.columns?.[columnIndex];
      const headerCellBackground = settings.pdfTableStyle ? sectionHeaderBackground : column.backgroundColor || sectionStyle.columnColors?.[String(columnIndex)] || configuredColumn?.backgroundColor || sectionHeaderBackground;
      const headerCellText = settings.pdfTableStyle ? sectionHeaderText : column.color || sectionStyle.columnTextColors?.[String(columnIndex)] || configuredColumn?.color || sectionHeaderText;
      const headerRuleColor = tablePresentation.headerRuleTone === 'accent' ? primaryColor : tableBorderColor;
      const rightAlignHistoricalHeaders = fullWidthReportSections && section.id === 'cash-sessions';
      Object.assign(cell.style, { width: `${column.width || 100 / Math.max(1, section.columns.length)}%`, minWidth: '0', maxWidth: '100%', boxSizing: 'border-box', textAlign: rightAlignHistoricalHeaders ? 'right' : column.align || 'left', verticalAlign: getPdfTableCellVerticalAlignment('header'), padding: headerCellLayout.padding, backgroundColor: safeHtml2CanvasColor(headerCellBackground, sectionHeaderBackground), color: safeHtml2CanvasColor(headerCellText, sectionHeaderText), fontWeight: '700', fontSize: pdfPointsToCss(tableHeaderFontSize), lineHeight: headerCellLayout.lineHeight, textTransform: tablePresentation.headerTextTransform, borderBottom: `${tablePresentation.headerRuleWidth}px solid ${headerRuleColor}`, whiteSpace: keepSessionDateTogether ? 'nowrap' : 'normal', overflow: 'visible', overflowWrap: keepSessionDateTogether ? 'normal' : 'anywhere', wordBreak: keepSessionDateTogether ? 'normal' : 'break-word', ...(tablePresentation.cellBorders === 'grid' ? { borderLeft: `1px solid ${tableBorderColor}`, borderRight: `1px solid ${tableBorderColor}` } : {}), ...(tablePresentation.rowAccentWidth && columnIndex === 0 ? { borderLeft: `${tablePresentation.rowAccentWidth}px solid ${primaryColor}` } : {}) });
    });
  const body = table.createTBody();
    body.style.height = 'auto';
    const rows = section.rows;
    rows.forEach((row, rowIndex) => {
      const tr = body.insertRow();
      tr.style.height = 'auto';
      section.columns.forEach((column, columnIndex) => {
        const cell = tr.insertCell();
        const keepSessionDateTogether = fullWidthReportSections && section.id === 'cash-sessions' && column.id === 'date';
        const rawValue = row[column.token] ?? row[column.id];
        const cellText = isStatusColumn(column) ? pdfStatusLabel(rawValue) : escapeValue(rawValue ?? '—');
        cell.textContent = cellText;
        const rowColor = sectionStyle.rowColor || resolvePdfTableRowBackground(pdfTableStyle, { tableRow: node.tableRowColor || '#ffffff', tableStripe: sectionStyle.stripeColor || rowBackground }, rowIndex);
        Object.assign(cell.style, { padding: isCustomerList ? '4px 6px' : isStandardReportTable ? compact ? '5px 6px' : '7px 8px' : compact ? '5px 6px' : '7px 8px', height: 'auto', maxHeight: 'none', minWidth: '0', maxWidth: '100%', color: rowTextColor, textAlign: column.align || 'left', verticalAlign: getPdfTableCellVerticalAlignment('body'), whiteSpace: keepSessionDateTogether ? 'nowrap' : 'pre-wrap', overflow: 'visible', overflowWrap: keepSessionDateTogether ? 'normal' : 'anywhere', wordBreak: keepSessionDateTogether ? 'normal' : 'break-word', lineHeight: compact || isCustomerList ? '1.2' : '1.35', backgroundColor: safeHtml2CanvasColor(rowColor, '#ffffff'), ...getPdfTableCellBorders(pdfTableStyle, columnIndex, section.columns.length, tableBorderColor, primaryColor) });
        if (row.__emphasis) cell.style.fontWeight = '700';
      });
    });
    sectionElement.appendChild(table);
    const tableSummary = data.tableSummary && typeof data.tableSummary === 'object'
      ? data.tableSummary as Record<string, unknown>
      : null;
    if (tableSummary && sectionIndex === sections.length - 1) {
      const footer = table.createTFoot().insertRow();
      section.columns.forEach((column, columnIndex) => {
        const cell = footer.insertCell();
        const rawValue = tableSummary[column.token] ?? tableSummary[column.id] ?? (columnIndex === 0 ? tableSummary.label : '');
        cell.textContent = escapeValue(rawValue);
        cell.style.padding = compact ? '4px 4px' : '5px 6px';
        cell.style.borderTop = `${tablePresentation.summaryTone === 'plain' ? 1 : 2}px solid ${tablePresentation.summaryTone === 'plain' ? tableBorderColor : primaryColor}`;
        cell.style.backgroundColor = tablePresentation.summaryTone === 'accent' ? primaryColor : tablePresentation.summaryTone === 'header' ? headerBackground : tablePresentation.summaryTone === 'stripe' ? (node.tableStripeColor || '#f8fafc') : 'transparent';
        cell.style.color = tablePresentation.summaryTone === 'accent' ? headerColor : textColor;
        cell.style.fontWeight = '700';
        cell.style.textAlign = column.align || 'left';
        cell.style.verticalAlign = getPdfTableCellVerticalAlignment('footer');
        cell.style.whiteSpace = column.align === 'right' ? 'nowrap' : 'normal';
        cell.style.overflow = 'visible';
        cell.style.overflowWrap = column.align === 'right' ? 'normal' : 'anywhere';
      });
    }
    content.appendChild(sectionElement);
  });
  if (!sections.length) {
    const empty = document.createElement('div');
    empty.textContent = 'Sin secciones para el período';
    Object.assign(empty.style, { padding: '10px', color: '#64748b', fontSize: pdfRelativePointsToCss(8, settings) });
    content.appendChild(empty);
  }
  element.appendChild(content);
  return element;
}

/** Datos del documento y firmas: texto sin cuadrícula, dentro de una tabla para que se pagine como el resto. */
function createPdfPlainSectionTable(
  section: PdfTemplateReportSection,
  style: { fontFamily: string; fontSize: string; color: string; lineColor: string; width: string },
) {
  const table = document.createElement('table');
  Object.assign(table.style, { width: style.width, margin: '0 auto', borderCollapse: 'collapse', tableLayout: 'fixed', fontFamily: style.fontFamily, fontSize: style.fontSize, lineHeight: '1.35', color: style.color });
  table.setAttribute('data-responsive-cards', 'false');
  const body = table.createTBody();
  section.rows.forEach(row => {
    const tr = body.insertRow();
    const values = section.columns.map(column => String(row[column.token] ?? row[column.id] ?? ''));
    values.forEach((value, columnIndex) => {
      // Un dato sin pareja (p. ej. el concepto) ocupa toda la fila.
      if (section.variant === 'fields' && !value) return;
      const cell = tr.insertCell();
      Object.assign(cell.style, { width: `${section.columns[columnIndex].width || 100 / section.columns.length}%`, verticalAlign: 'top', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', textAlign: section.columns[columnIndex].align || 'left' });
      if (section.variant === 'signatures') {
        cell.style.padding = '56px 16px 0';
        const line = document.createElement('div');
        Object.assign(line.style, { borderTop: `1px solid ${style.lineColor}`, paddingTop: '4px', fontWeight: '700', textAlign: 'center' });
        const [label, ...names] = value.split('\n');
        line.textContent = label;
        if (names.length) {
          const name = document.createElement('div');
          name.style.fontWeight = '400';
          name.textContent = names.join(' ');
          line.appendChild(name);
        }
        cell.appendChild(line);
        return;
      }
      cell.style.padding = '2px 8px 2px 0';
      if (values.filter(Boolean).length === 1) cell.colSpan = section.columns.length;
      const separator = value.indexOf(':');
      const label = document.createElement('strong');
      label.textContent = separator < 0 ? '' : `${value.slice(0, separator + 1)} `;
      cell.append(label, value.slice(separator + 1).trim());
    });
  });
  return table;
}

function createTotalsNode(node: PdfTemplateNode, data: PdfTemplateData, settings: PdfTemplateRenderSettings) {
  const element = document.createElement('div');
  setBaseNodeStyle(element, node, settings);
  element.style.height = 'auto';
  element.style.minHeight = '0';
  element.style.overflow = 'visible';
  element.style.borderStyle = 'none'; element.style.borderWidth = '0';
  element.style.backgroundColor = 'transparent';
  const isRollPaper = settings.paperSize === 'ROLL-80' || settings.paperSize === 'ROLL-58';
  element.style.padding = isRollPaper ? '4px 6px' : '0 10px';
  element.style.fontSize = pdfPointsToCss(Math.max(isRollPaper ? 7 : 8, (node.fontSize || settings.fontSize || 9) - 0.5));
  const totals = data.totals || {};
  const customRows = Array.isArray(totals.rows)
    ? totals.rows.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    : [];
  const rows = customRows.length
    ? customRows.map((item) => ({
      label: String(item.label || ''),
      value: item.value,
      emphasis: Boolean(item.emphasis),
      separatorBefore: Boolean(item.separatorBefore),
    }))
    : [['subtotal', 'Subtotal'], ['tax', 'Impuestos'], ['discount', 'Descuento'], ['total', 'Total']].map(([key, label]) => ({
      label,
      value: totals[key],
      emphasis: key === 'total',
      separatorBefore: key === 'total',
    }));
  rows.forEach((summaryRow, index) => {
    const isLast = index === rows.length - 1;
    const row = document.createElement('div'); row.style.display = 'flex'; row.style.justifyContent = 'space-between'; row.style.gap = '8px'; row.style.marginBottom = isLast ? '0' : isRollPaper ? '2px' : '3px'; row.style.lineHeight = '1.35';
    row.style.fontSize = isRollPaper
      ? pdfPointsToCss(summaryRow.emphasis ? 8.5 : 7.5)
      : pdfRelativePointsToCss(summaryRow.emphasis ? 9.5 : 8, settings);
    if (summaryRow.separatorBefore) { row.style.borderTop = `1px solid ${safeHtml2CanvasColor(settings.lineColor, '#cbd5e1')}`; row.style.marginTop = isRollPaper ? '4px' : '6px'; row.style.paddingTop = isRollPaper ? '4px' : '5px'; }
    const labelElement = document.createElement('span'); labelElement.textContent = summaryRow.label;
    const valueElement = document.createElement('span'); valueElement.textContent = escapeValue(summaryRow.value);
    valueElement.style.fontWeight = summaryRow.emphasis ? '800' : '600';
    if (summaryRow.emphasis) row.style.fontWeight = '700';
    row.append(labelElement, valueElement); element.appendChild(row);
  });
  return element;
}

function createBarcodeNode(node: PdfTemplateNode, data: PdfTemplateData, settings: PdfTemplateRenderSettings) {
  const element = document.createElement('div');
  setBaseNodeStyle(element, node, settings);
  const isProductLabelBarcode = node.id === 'label-barcode';
  Object.assign(element.style, {
    border: '0',
    padding: '0',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  });
  const canvas = document.createElement('canvas');
  const value = tokenValue(node, data) || node.sample || '000000000000';
  const barcodeMultiplier = isProductLabelBarcode ? 2.5 : 1;
  try {
    JsBarcode(canvas, value, {
      format: 'CODE128',
      width: (isProductLabelBarcode ? 1.8 : 1.5) * barcodeMultiplier,
      height: (isProductLabelBarcode ? 32 : 34) * barcodeMultiplier,
      displayValue: true,
      fontSize: Math.max(8, Math.min(22, Math.round((Number(node.fontSize) || 8) * 1.2 * PDF_DEFAULT_FONT_SCALE))) * barcodeMultiplier,
      margin: 0,
      textMargin: (isProductLabelBarcode ? 2 : 1) * barcodeMultiplier,
      background: 'transparent',
      lineColor: safeHtml2CanvasColor(node.color, '#111827'),
    });
    Object.assign(canvas.style, {
      display: 'block',
      maxWidth: '100%',
      maxHeight: '100%',
      width: 'auto',
      height: 'auto',
      objectFit: 'contain',
    });
    element.appendChild(canvas);
  } catch {
    element.textContent = value;
    Object.assign(element.style, {
      color: safeHtml2CanvasColor(node.color || settings.textColor, '#111827'),
      fontSize: pdfPointsToCss(Math.max(5, Number(node.fontSize) || 7), 5),
      fontWeight: '700',
      lineHeight: '1',
      textAlign: node.align || 'center',
      overflowWrap: 'anywhere',
      wordBreak: 'break-all',
    });
  }
  return element;
}

function createChartNode(node: PdfTemplateNode, data: PdfTemplateData, settings: PdfTemplateRenderSettings) {
  const element = document.createElement('div');
  setBaseNodeStyle(element, node, settings);
  Object.assign(element.style, { display: 'flex', flexDirection: 'column', alignItems: 'stretch', padding: '4px 6px', gap: '3px', overflow: 'hidden', borderWidth: '1px', boxSizing: 'border-box' });
  const chart = data.dashboardCharts?.find(item => item.id === node.token);
  if (!chart) return element;
  if (chart.imageDataUrl) {
    Object.assign(element.style, { display: 'flex', flexDirection: 'column', alignItems: 'stretch', padding: '0', gap: '3px', border: '0', backgroundColor: 'transparent' });
    const image = document.createElement('img');
    image.src = chart.imageDataUrl;
    image.dataset.pdfChartSnapshotImage = chart.id;
    image.alt = chart.title;
    Object.assign(image.style, { display: 'block', flex: '1 1 auto', minHeight: '0', width: '100%', height: '0', maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', objectPosition: data.dashboardChartsPage === 'report' ? 'center top' : 'center' });
    if (!chart.imageIncludesTitle) {
      const imageTitle = document.createElement('div');
      imageTitle.textContent = chart.title || node.label;
      Object.assign(imageTitle.style, {
        flex: '0 0 auto', minHeight: pdfRelativePointsToCss(8, settings), maxHeight: pdfRelativePointsToCss(18, settings),
        overflow: 'hidden', fontFamily: browserFontFamily(settings.fontFamily), fontSize: pdfRelativePointsToCss(8, settings),
        fontWeight: '700', color: safeHtml2CanvasColor(node.color || settings.textColor, '#334155'),
        lineHeight: '1.15', whiteSpace: 'normal', overflowWrap: 'anywhere',
      });
      element.appendChild(imageTitle);
    }
    element.appendChild(image);
    return element;
  }
  const chartType = node.chartType || chart.type;
  const title = document.createElement('div');
  title.textContent = chart.title || node.label;
  Object.assign(title.style, { flex: '0 0 auto', minHeight: pdfRelativePointsToCss(8, settings), maxHeight: pdfRelativePointsToCss(20, settings), fontFamily: browserFontFamily(settings.fontFamily), fontSize: pdfRelativePointsToCss(8, settings), fontWeight: '700', color: safeHtml2CanvasColor(node.color || settings.textColor, '#334155'), lineHeight: '1.15', whiteSpace: 'normal', overflow: 'hidden', textOverflow: 'ellipsis', overflowWrap: 'anywhere', position: 'relative', zIndex: '1' });
  element.appendChild(title);
  const viewBox = chartType === 'area' ? '0 0 420 230' : '0 0 360 220';
  const svg = svgElement('svg', { viewBox, preserveAspectRatio: 'xMidYMid meet', width: '100%', height: '100%' });
  // Mantiene la proporción del dibujo: los círculos permanecen circulares y
  // las etiquetas no se estiran al encajar en tarjetas de distinto tamaño.
  svg.style.flex = '1 1 auto';
  svg.style.minHeight = '0';
  svg.style.width = '100%';
  svg.style.height = '100%';
  const labels = chart.labels || [];
  const values = chart.values || chart.series?.[0]?.values || [];
  const palette = chart.colors?.length ? chart.colors : ['#10b981', '#2563eb', '#f59e0b', '#8b5cf6', '#ef4444'];
  const textColor = safeHtml2CanvasColor(node.color || settings.textColor, '#334155');
  const lineColor = safeHtml2CanvasColor(settings.lineColor, '#e2e8f0');
  const safeValues = values.map(value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0);
  const formatChartValue = (value: number, compact = false) => {
    if (data.dashboardChartsPage === 'report') compact = false;
    const isCurrency = chart.valueFormat === 'currency';
    const maximumFractionDigits = isCurrency ? getCurrencyDecimalPlaces() : chart.valueFormat === 'percent' ? 1 : 0;
    const formatted = new Intl.NumberFormat('es-NI', {
      maximumFractionDigits: compact ? 1 : chart.valueFormat === 'count' ? 6 : maximumFractionDigits,
      minimumFractionDigits: compact ? 0 : isCurrency ? getCurrencyDecimalPlaces() : 0,
      ...(compact ? { notation: 'compact' as const } : {}),
    }).format(value);
    if (isCurrency) return `${getCurrencySymbol(chart.unitLabel || 'NIO')} ${compact ? formatted : formatCurrencyNumber(value)}`;
    return chart.unitLabel && !compact ? `${formatted} ${chart.unitLabel}` : formatted;
  };
  const allChartValues = [...safeValues, ...(chart.series || []).flatMap(series => series.values.map(value => Math.max(0, Number(value) || 0)))];
  const hasChartData = allChartValues.some(value => value > 0)
    || (chartType !== 'donut' && [values, ...(chart.series || []).map(series => series.values)].some(series => series.some(value => value < 0)));
  if (!labels.length || !hasChartData) {
    const empty = svgElement('text', { x: chartType === 'area' ? 210 : 180, y: 112, fill: '#64748b', 'font-size': 13, 'text-anchor': 'middle' });
    empty.textContent = 'Sin datos para este período';
    svg.appendChild(empty);
  } else if (chartType === 'donut') {
    const total = safeValues.reduce((sum, value) => sum + value, 0) || 1;
    const displayValues = safeValues.length > 5
      ? [...safeValues.slice(0, 4), safeValues.slice(4).reduce((sum, value) => sum + value, 0)]
      : safeValues;
    const displayLabels = safeValues.length > 5 ? [...labels.slice(0, 4), 'Otros'] : labels.slice(0, 5);
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;
    displayValues.forEach((value, index) => {
      const length = circumference * value / total;
      svg.appendChild(svgElement('circle', { cx: 82, cy: 110, r: radius, fill: 'none', stroke: palette[index % palette.length], 'stroke-width': 22, 'stroke-dasharray': `${length} ${circumference - length}`, 'stroke-dashoffset': -offset, transform: 'rotate(-90 82 110)' }));
      offset += length;
    });
    const center = svgElement('text', { x: 82, y: 115, fill: textColor, 'font-size': 13, 'font-weight': '700', 'text-anchor': 'middle' });
    center.textContent = formatChartValue(total, true);
    svg.appendChild(center);
    if (chart.unitLabel) {
      const unit = svgElement('text', { x: 158, y: 15, fill: textColor, 'font-size': 8, 'font-weight': '700' });
      unit.textContent = chart.unitLabel;
      svg.appendChild(unit);
    }
    displayLabels.forEach((label, index) => {
      const y = 34 + index * 36;
      svg.appendChild(svgElement('rect', { x: 158, y: y - 8, width: 9, height: 9, rx: 2, fill: palette[index % palette.length] }));
      const itemLabel = svgElement('text', { x: 174, y, fill: textColor, 'font-size': 8.5 });
      itemLabel.textContent = String(label).length > 30 ? `${String(label).slice(0, 29)}…` : String(label);
      svg.appendChild(itemLabel);
      const itemValue = svgElement('text', { x: 352, y, fill: textColor, 'font-size': 10, 'text-anchor': 'end', 'font-weight': '700' });
      itemValue.textContent = formatChartValue(displayValues[index] ?? 0, true);
      svg.appendChild(itemValue);
    });
  } else if (chartType === 'bar') {
    const chartValues = values.slice(0, 5).map(value => Number.isFinite(value) ? value : 0);
    const magnitude = Math.max(1, ...chartValues.map(Math.abs));
    const signed = chartValues.some(value => value < 0);
    const baseline = signed ? 235 : 146;
    const chartLabels = labels.slice(0, chartValues.length);
    const rowHeight = Math.min(38, 188 / Math.max(1, chartValues.length));
    if (chart.unitLabel) {
      const unit = svgElement('text', { x: 4, y: 10, fill: textColor, 'font-size': 8, 'font-weight': '700' });
      unit.textContent = chart.unitLabel;
      svg.appendChild(unit);
    }
    chartValues.forEach((value, index) => {
      const y = 14 + index * rowHeight;
      const label = svgElement('text', { x: 3, y: y + 13, fill: textColor, 'font-size': 9 });
      const fullLabel = String(chartLabels[index] || '');
      const words = fullLabel.match(/.{1,28}(?:\s|$)|.{1,28}/g) ?? [];
      words.slice(0, 3).forEach((line, lineIndex) => {
        const part = svgElement('tspan', { x: 3, dy: lineIndex ? 9 : 0 });
        part.textContent = line;
        label.appendChild(part);
      });
      svg.appendChild(label);
      const barWidth = Math.abs(value) / magnitude * (signed ? 80 : 145);
      svg.appendChild(svgElement('rect', { x: value < 0 ? baseline - barWidth : baseline, y: y + 3, width: barWidth, height: Math.max(8, rowHeight - 8), rx: 3, fill: value < 0 ? '#b91c1c' : palette[index % palette.length], opacity: 0.88 }));
      const valueLabel = svgElement('text', { x: 356, y: y + 13, fill: textColor, 'font-size': 9, 'text-anchor': 'end', 'font-weight': '700' });
      valueLabel.textContent = formatChartValue(value, true);
      svg.appendChild(valueLabel);
    });
  } else {
    const series = chart.series?.length ? chart.series : [{ label: chart.title, values: safeValues, color: palette[0] }];
    const allValues = series.flatMap(item => item.values.filter(Number.isFinite));
    const chartMin = Math.min(0, ...allValues);
    const chartMax = Math.max(1, ...allValues);
    const plotTop = chart.unitLabel ? 52 : 43;
    const plotBottom = 178;
    const plotLeft = 64;
    const plotRight = 410;
    const toY = (value: number) => plotBottom - (value - chartMin) / (chartMax - chartMin) * (plotBottom - plotTop);
    if (chart.unitLabel) {
      const unit = svgElement('text', { x: plotLeft, y: 36, fill: textColor, 'font-size': 9, 'font-weight': '700' });
      unit.textContent = chart.unitLabel;
      svg.appendChild(unit);
    }
    const barSeries = series.slice(0, 3).filter(item => item.style === 'bar');
    series.slice(0, 3).forEach((item, seriesIndex) => {
      const legendStep = series.length > 2 ? 112 : 166;
      const legendX = 72 + seriesIndex * legendStep;
      const color = item.color || palette[seriesIndex % palette.length];
      svg.appendChild(svgElement('line', { x1: legendX, y1: 16, x2: legendX + 13, y2: 16, stroke: color, 'stroke-width': 3.5 }));
      const legend = svgElement('text', { x: legendX + 18, y: 19, fill: textColor, 'font-size': 8.5 });
      const legendLabel = String(item.label || '');
      const maxLegendLength = series.length > 2 ? 12 : 19;
      legend.textContent = legendLabel.length > maxLegendLength ? `${legendLabel.slice(0, maxLegendLength - 1)}…` : legendLabel;
      svg.appendChild(legend);
    });
    [0, 0.5, 1].forEach(fraction => {
      const y = plotBottom - fraction * (plotBottom - plotTop);
      svg.appendChild(svgElement('line', { x1: plotLeft, y1: y, x2: plotRight, y2: y, stroke: lineColor, 'stroke-width': 0.7 }));
      const axis = svgElement('text', { x: 57, y: y + 3, fill: textColor, 'font-size': 8, 'text-anchor': 'end' });
      axis.textContent = formatChartValue(chartMin + (chartMax - chartMin) * fraction, true);
      svg.appendChild(axis);
    });
    series.slice(0, 3).forEach((item, seriesIndex) => {
      const color = item.color || palette[seriesIndex % palette.length];
      const points = item.values.slice(0, labels.length).flatMap((value, index, source) => Number.isFinite(value) ? [{ x: source.length === 1 ? (plotLeft + plotRight) / 2 : plotLeft + index * ((plotRight - plotLeft) / (source.length - 1)), y: toY(value), value }] : []);
      if (!points.length) return;
      if (item.style === 'bar') {
        const barWidth = Math.min(18, (plotRight - plotLeft) / Math.max(1, labels.length) * 0.72 / barSeries.length);
        const offset = (barSeries.indexOf(item) - barSeries.length / 2) * barWidth;
        points.forEach(point => svg.appendChild(svgElement('rect', {
          x: point.x + offset, y: Math.min(point.y, toY(0)), width: barWidth,
          height: Math.abs(point.y - toY(0)), fill: color, rx: 1,
        })));
        return;
      }
      const linePath = points.map((point, index) => `${index ? 'L' : 'M'}${point.x},${point.y}`).join(' ');
      const areaPath = `${linePath} L${points[points.length - 1].x},${toY(0)} L${points[0].x},${toY(0)} Z`;
      svg.appendChild(svgElement('path', { d: areaPath, fill: color, opacity: 0.12 }));
      svg.appendChild(svgElement('path', { d: linePath, fill: 'none', stroke: color, 'stroke-width': 2.5 }));
      points.forEach(point => svg.appendChild(svgElement('circle', { cx: point.x, cy: point.y, r: 2.5, fill: color })));
      if (points.length === 1) {
        const callout = svgElement('text', { x: points[0].x, y: points[0].y - 9, fill: textColor, 'font-size': 9, 'font-weight': '700', 'text-anchor': 'middle' });
        callout.textContent = formatChartValue(points[0].value, true);
        svg.appendChild(callout);
      }
    });
    const slots = Math.min(labels.length, data.dashboardChartsPage === 'report' ? 8 : 3);
    Array.from({ length: slots }, (_, index) => Math.round(index * (labels.length - 1) / Math.max(1, slots - 1))).forEach(index => {
      const x = labels.length === 1 ? (plotLeft + plotRight) / 2 : plotLeft + index * (plotRight - plotLeft) / (labels.length - 1);
      const anchor = labels.length === 1 ? 'middle' : index === 0 ? 'start' : index === labels.length - 1 ? 'end' : 'middle';
      const label = svgElement('text', { x, y: 211, fill: textColor, 'font-size': 9, 'text-anchor': anchor });
      const timeLabel = String(labels[index] || '');
      label.textContent = timeLabel.length > 18 ? `${timeLabel.slice(0, 17)}…` : timeLabel;
      svg.appendChild(label);
    });
  }
  element.appendChild(svg);
  return element;
}

function createNode(node: PdfTemplateNode, data: PdfTemplateData, settings: PdfTemplateRenderSettings, targetKey?: string) {
  if (node.type === 'table') return createTableNode(node, data, settings, targetKey);
  if (node.type === 'report-sections') return createReportSectionsNode(node, data, settings, targetKey);
  if (node.type === 'chart') return createChartNode(node, data, settings);
  if (node.type === 'totals') return createTotalsNode(node, data, settings);
  if (node.type === 'barcode') return createBarcodeNode(node, data, settings);
  if (node.type === 'image') {
    const element = document.createElement('div');
    setBaseNodeStyle(element, node, settings);
    const isCompanyLogo = node.id === 'company-logo';
    if (isCompanyLogo) element.style.padding = '0';
    const shapeStyles = pdfTemplateImageShapeStyles(node.shape, node.borderRadius);
    const borderStyle = node.borderStyle || 'none';
    const borderColor = safeHtml2CanvasColor(node.borderColor || settings.lineColor, '#e2e8f0');
    const borderWidth = borderStyle === 'none' ? '0' : borderStyle === 'double' ? '3px' : '2px';
    const frame = document.createElement('div');
    Object.assign(frame.style, {
      position: 'relative', width: '100%', height: '100%', boxSizing: 'border-box', overflow: isCompanyLogo ? 'visible' : 'hidden',
      display: isCompanyLogo ? 'flex' : 'block', alignItems: isCompanyLogo ? 'center' : '', justifyContent: isCompanyLogo ? 'center' : '',
      backgroundColor: node.shape === 'angled' ? 'transparent' : safeHtml2CanvasColor(node.backgroundColor, 'transparent'), borderRadius: shapeStyles.borderRadius,
      clipPath: node.shape === 'angled' ? 'none' : shapeStyles.clipPath,
      border: node.shape === 'angled' ? '0' : `${borderWidth} ${borderStyle} ${borderColor}`,
    });
    const logo = typeof data.logo === 'string' ? data.logo : typeof data.company?.logo === 'string' ? data.company.logo : '';
    if (isCompanyLogo && !logo.trim()) {
      element.style.display = 'none';
      return element;
    }
    const fallback = createLogoFallback(data, settings);
    fallback.style.display = logo ? 'none' : 'flex';
    if (node.id === 'label-logo' && !logo) {
      fallback.style.display = 'none';
      element.style.display = 'none';
    }
    const hasRenderableLogo = Boolean(logo && /^(data:image\/|https?:\/\/|\/)/i.test(logo));
    if (node.shape === 'angled') {
      const svg = svgElement('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' });
      Object.assign(svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' });
      const clipId = `pdf-logo-clip-${String(node.id).replace(/[^a-zA-Z0-9_-]/g, '-')}-${Math.random().toString(36).slice(2)}`;
      const defs = svgElement('defs');
      const clipPath = svgElement('clipPath', { id: clipId });
      clipPath.appendChild(svgElement('polygon', { points: '0,0 100,0 88,100 0,100' }));
      defs.appendChild(clipPath);
      svg.appendChild(defs);
      const contentClip = `url(#${clipId})`;
      const background = svgElement('rect', { x: 0, y: 0, width: 100, height: 100, fill: safeHtml2CanvasColor(node.backgroundColor, 'transparent'), 'clip-path': contentClip });
      svg.appendChild(background);
      if (hasRenderableLogo) {
        const image = svgElement('image', { x: 0, y: 0, width: 100, height: 100, href: logo, preserveAspectRatio: 'xMidYMid meet', 'clip-path': contentClip });
        image.addEventListener('load', () => image.setAttribute('data-pdf-image-ready', 'true'), { once: true });
        image.addEventListener('error', () => image.setAttribute('data-pdf-image-ready', 'true'), { once: true });
        svg.appendChild(image);
      } else if (!(node.id === 'label-logo' && !logo)) {
        const gradientId = `${clipId}-gradient`;
        const gradient = svgElement('linearGradient', { id: gradientId, x1: '0%', y1: '0%', x2: '100%', y2: '100%' });
        gradient.appendChild(svgElement('stop', { offset: '0%', 'stop-color': safeHtml2CanvasColor(settings.primaryColor, '#10b981') }));
        gradient.appendChild(svgElement('stop', { offset: '100%', 'stop-color': safeHtml2CanvasColor(settings.secondaryColor, '#0f3b65') }));
        defs.appendChild(gradient);
        svg.appendChild(svgElement('rect', { x: 0, y: 0, width: 100, height: 100, fill: `url(#${gradientId})`, 'clip-path': contentClip }));
        svg.appendChild(svgElement('text', { x: 50, y: 54, fill: '#ffffff', 'font-family': 'Arial, Helvetica, sans-serif', 'font-size': 30, 'font-weight': 800, 'text-anchor': 'middle', 'letter-spacing': '1px' }));
        svg.lastElementChild!.textContent = companyInitials(data);
      }
      if (borderStyle !== 'none') {
        const dashArray = borderStyle === 'dashed' ? '5 3' : borderStyle === 'dotted' ? '0.1 3' : '';
        const addPolygon = (points: string, strokeWidth: number) => {
          const polygon = svgElement('polygon', { points, fill: 'none', stroke: borderColor, 'stroke-width': strokeWidth });
          if (dashArray) polygon.setAttribute('stroke-dasharray', dashArray);
          if (borderStyle === 'dotted') polygon.setAttribute('stroke-linecap', 'round');
          svg.appendChild(polygon);
        };
        if (borderStyle === 'double') {
          addPolygon('1.5,1.5 98.5,1.5 86.8,98.5 1.5,98.5', 1.2);
          addPolygon('5,5 94,5 83,95 5,95', 1.2);
        } else {
          addPolygon('1.5,1.5 98.5,1.5 86.8,98.5 1.5,98.5', 2);
        }
      }
      frame.appendChild(svg);
    } else if (hasRenderableLogo) {
      const image = document.createElement('img');
      image.src = logo;
      image.alt = 'Logo de la empresa';
      image.style.width = isCompanyLogo ? 'auto' : '100%';
      image.style.height = isCompanyLogo ? 'auto' : '100%';
      image.style.maxWidth = '100%'; image.style.maxHeight = '100%'; image.style.objectFit = 'contain'; image.style.objectPosition = 'center'; image.style.display = 'block';
      image.addEventListener('load', () => {
        fallback.style.display = 'none';
        if (!isCompanyLogo) return;
        const naturalWidth = image.naturalWidth;
        const naturalHeight = image.naturalHeight;
        const availableWidth = frame.getBoundingClientRect().width;
        const availableHeight = frame.getBoundingClientRect().height;
        if (!naturalWidth || !naturalHeight || !availableWidth || !availableHeight) return;
        // html2canvas no aplica object-fit de forma consistente. Dar dimensiones
        // explícitas calculadas desde el ratio real evita estirar o cortar el logo.
        const scale = Math.min(availableWidth / naturalWidth, availableHeight / naturalHeight);
        image.style.width = `${naturalWidth * scale}px`;
        image.style.height = `${naturalHeight * scale}px`;
        image.style.maxWidth = 'none';
        image.style.maxHeight = 'none';
        image.style.objectFit = 'fill';
        image.style.flex = '0 0 auto';
      }, { once: true });
      image.addEventListener('error', () => { image.remove(); fallback.style.display = 'flex'; }, { once: true });
      frame.appendChild(image);
    } else if (node.shape !== 'angled') {
      frame.appendChild(fallback);
    }
    element.appendChild(frame);
    return element;
  }
  return createTextNode(node, data, settings);
}

function isDashboardTrendNode(node: PdfTemplateNode) {
  return /(?:^|\.)trend$/i.test(String(node.token || ''));
}

function hasDefaultDashboardChartLayout(definition: PdfTemplateDefinition) {
  const charts = definition.nodes.filter(node => node.type === 'chart');
  if (!charts.length) return false;
  const standardOffset = Number(definition.metadata?.standardLayoutVersion) === 1 ? 5.3 : 0;
  const defaults: Record<string, { x: number; y: number; width: number; height: number }[]> = {
    'chart-trend': [{ x: 5, y: 46, width: 90, height: 14 }, { x: 5, y: 46, width: 90, height: 42 }],
    'chart-attention': [{ x: 5, y: 61, width: 28, height: 14 }],
    'chart-products-sales': [{ x: 35, y: 61, width: 28, height: 14 }],
    'chart-products-margin': [{ x: 65, y: 61, width: 30, height: 14 }],
    'chart-registers': [{ x: 5, y: 76, width: 90, height: 14 }],
  };
  return charts.every(chart => (defaults[chart.id] || []).some(position =>
    Math.abs(Number(chart.x) - position.x) < 0.01
    && Math.abs(Number(chart.y) - (position.y + standardOffset)) < 0.01
    && Math.abs(Number(chart.width) - position.width) < 0.01
    && Math.abs(Number(chart.height) - position.height) < 0.01));
}

function dashboardChartNodeForPage(
  node: PdfTemplateNode,
  pageMode: string,
  detailNodes: PdfTemplateNode[],
  defaultLayout: boolean,
  pageWidth: number,
  pageHeight: number,
  chartAspectRatios: Map<string, number>,
  standardModuleLayout: boolean,
): PdfTemplateNode {
  if (!defaultLayout) return node;
  const heightForImageRatio = (width: number, aspectRatio = chartAspectRatios.get(String(node.token || ''))) => aspectRatio && aspectRatio > 0
    ? width * (pageWidth / pageHeight) / aspectRatio
    : undefined;
  if (pageMode === 'overview' && isDashboardTrendNode(node)) {
    const y = standardModuleLayout ? 51.3 : 46;
    const availableHeight = 90 - y;
    return { ...node, x: 5, y, width: 90, height: Math.min(heightForImageRatio(90) || availableHeight, availableHeight), firstPageOnly: false };
  }
  if (pageMode !== 'detail' || isDashboardTrendNode(node)) return node;
  const index = detailNodes.findIndex(item => item.id === node.id);
  if (index < 0) return node;
  const columns = detailNodes.length === 1 ? 1 : 2;
  const rows = Math.ceil(detailNodes.length / columns);
  const row = Math.floor(index / columns);
  const column = index % columns;
  const gapX = columns === 1 ? 0 : 4;
  const width = (90 - gapX) / columns;
  const top = standardModuleLayout ? 36.3 : 31;
  const bottom = 90;
  const gapY = 3;
  const availableHeight = bottom - top - gapY * (rows - 1);
  const fallbackRowHeight = availableHeight / rows;
  const requestedRowHeights = Array.from({ length: rows }, (_, row) => Math.max(
    ...detailNodes.slice(row * columns, (row + 1) * columns).map(detailNode => heightForImageRatio(width, chartAspectRatios.get(String(detailNode.token || ''))) || fallbackRowHeight),
  ));
  const requestedHeight = requestedRowHeights.reduce((sum, height) => sum + height, 0);
  const rowScale = requestedHeight > availableHeight ? availableHeight / requestedHeight : 1;
  const rowHeights = requestedRowHeights.map(height => height * rowScale);
  const y = top + rowHeights.slice(0, row).reduce((sum, height) => sum + height + gapY, 0);
  return {
    ...node,
    x: columns === 1 ? 5 : 5 + column * (width + gapX),
    y,
    width,
    height: rowHeights[row] || fallbackRowHeight,
    firstPageOnly: false,
  };
}

function renderPage(definition: PdfTemplateDefinition, settings: PdfTemplateRenderSettings, data: PdfTemplateData, width: number, height: number, targetKey: string) {
  const page = document.createElement('div');
  Object.assign(page.style, { position: 'relative', width: `${width}mm`, height: `${height}mm`, overflow: 'hidden', background: safeHtml2CanvasColor(settings.backgroundColor || definition.page.background, '#ffffff'), color: safeHtml2CanvasColor(settings.textColor, '#334155'), boxSizing: 'border-box' });
  const pageMetadata = data.page as Record<string, unknown> | undefined;
  const pageNumber = Number(pageMetadata?.index || pageMetadata?.number || 1);
  const pageCount = Number(pageMetadata?.pages || 1);
  const dashboardPageMode = String((data as Record<string, unknown>).dashboardChartsPage || '');
  const defaultDashboardLayout = hasDefaultDashboardChartLayout(definition);
  const chartAspectRatios = new Map((data.dashboardCharts || []).map(chart => [chart.id, Number(chart.imageAspectRatio) || 0]));
  const activeChartIds = new Set((data.dashboardCharts || []).map(chart => chart.id));
  const detailChartNodes = definition.nodes.filter(node => node.type === 'chart' && !isDashboardTrendNode(node) && activeChartIds.has(String(node.token || '')));
  const styleConfig = normalizePdfStyleConfig(definition.metadata?.pdfStyleConfig);
  const hasSelectedDocumentTemplate = Boolean(definition.metadata?.pdfDocumentTemplateId)
    && definition.metadata?.pdfDocumentTemplateId !== 'default-v1';
  const useHtmlHeader = Boolean(styleConfig?.htmlTemplate?.headerHtml.trim()) && !hasSelectedDocumentTemplate;
  const useHtmlFooter = Boolean(styleConfig?.htmlTemplate?.footerHtml.trim()) && !hasSelectedDocumentTemplate;
  const isStandardLayout = isStandardPdfLayoutTarget(targetKey);
  const fallbackRepeatedHeaderBottom = useHtmlHeader ? 17 : 8;
  const repeatedHeaderBottom = definition.nodes
    .filter(node => node.enabled !== false && isPdfFrameHeaderNode(node) && !isPdfFirstPageOnlyInfoNode(node.id))
    .reduce((bottom, node) => Math.max(bottom, Number(node.y || 0) + Number(node.height || 0)), fallbackRepeatedHeaderBottom);
  const standardContinuationY = getPdfStandardContinuationY(repeatedHeaderBottom);
  const hasRepeatableReportHeader = pageNumber > 1 && definition.nodes.some(item => item.enabled !== false && item.type !== 'report-sections' && !item.firstPageOnly && Number(item.y || 0) < 30);
  const hasParty = definition.nodes.some(node => partyField(node) && hasRenderablePartyValue(node, data));
  definition.nodes
    .filter(node => node.enabled !== false && (node.page || 1) === 1)
    .filter(node => !(useHtmlHeader && isPdfFrameHeaderNode(node)))
    .filter(node => !(useHtmlFooter && isPdfFrameFooterNode(node)))
    .filter(node => !(data.dashboardCover === true && node.type === 'report-sections'))
    .filter(node => {
      const kpiNodeIndex = node.id.match(/^report-kpi-(?:card|label|value|detail)-(\d+)$/)?.[1];
      if (kpiNodeIndex === undefined) return true;
      return data.reportContentMode !== 'tables' && Number(kpiNodeIndex) < (data.reportKpis?.length || 0);
    })
    .filter(node => !(isStandardLayout && pageNumber > 1 && (isPdfFirstPageOnlyInfoNode(node.id) || node.id === 'party-section' || node.id.startsWith('party-') || node.id.startsWith('cashier-'))))
    .filter(node => !(isStandardLayout && ['notes', 'document-notes'].includes(node.id)))
    .filter(node => node.type !== 'chart' || Boolean(data.dashboardCharts?.some(chart => chart.id === node.token)))
    .filter(node => node.type !== 'chart' || !dashboardPageMode || dashboardPageMode === 'report' || (dashboardPageMode === 'overview' ? isDashboardTrendNode(node) : dashboardPageMode === 'detail' ? !isDashboardTrendNode(node) : false))
    .filter(node => node.type === 'chart' && dashboardPageMode === 'detail' ? true : shouldRenderPdfNodeOnPage(node.id, node.firstPageOnly, pageNumber))
    .filter(node => settings.showPageNumber !== false || node.token !== 'page.number')
    // En un reporte individual los totales y las notas pertenecen a la última
    // página. Dejarlos en cada página hace que ocupen el espacio de la tabla
    // aunque todavía existan filas pendientes por imprimir.
    .filter(node => pageNumber >= pageCount || (node.type !== 'totals' && node.id !== 'notes'))
    .filter(node => !(node.id === 'company-name' && (settings as PdfTemplateRenderSettings & Record<string, unknown>).showCompanyName === false))
    .filter(node => node.id !== 'party-section' || hasParty)
    .filter(node => !partyField(node) || hasRenderablePartyValue(node, data))
    .forEach(node => {
      const logoScale = node.id === 'company-logo' ? Math.max(0.53, Math.min(1.5, (Number(settings.logoSize) || 34) / 34)) : 1;
      const scaledLogoWidth = node.width * logoScale;
      const canCenterLogoInSlot = node.id === 'company-logo' && !useHtmlHeader;
      const logoX = canCenterLogoInSlot ? node.x + (node.width - scaledLogoWidth) / 2 : node.x;
      const scaledLogoHeight = node.height * logoScale;
      const logoY = canCenterLogoInSlot ? node.y + (node.height - scaledLogoHeight) / 2 : node.y;
      const sizedNode = logoScale === 1 ? node : { ...node, x: logoX, y: logoY, width: scaledLogoWidth, height: scaledLogoHeight };
      const positionedNode = sizedNode.type === 'chart' && ['overview', 'detail'].includes(dashboardPageMode)
        ? dashboardChartNodeForPage(sizedNode, dashboardPageMode, detailChartNodes, defaultDashboardLayout, width, height, chartAspectRatios, Number(definition.metadata?.standardLayoutVersion) === 1)
        : sizedNode;
      const continuationNode = isStandardLayout && pageNumber > 1 && (positionedNode.type === 'table' || positionedNode.type === 'report-sections')
        ? { ...positionedNode, y: standardContinuationY, ...(positionedNode.type === 'report-sections' ? { subsequentY: standardContinuationY, subsequentHeight: 100 - standardContinuationY } : {}) }
        : positionedNode.type === 'report-sections' && pageNumber > 1 && !hasRepeatableReportHeader
          ? { ...positionedNode, subsequentY: 24, subsequentHeight: 76 }
          : positionedNode;
      const renderedNode = createNode(continuationNode, data, settings, targetKey);
      renderedNode.dataset.pdfNodeId = positionedNode.id;
      renderedNode.dataset.pdfNodeType = positionedNode.type;
      page.appendChild(renderedNode);
    });
  if (styleConfig?.htmlTemplate && (useHtmlHeader || useHtmlFooter)) {
    const style = document.createElement('style');
    style.textContent = sanitizePdfTemplateCss(styleConfig.htmlTemplate.css, styleConfig.fontFamily);
    page.appendChild(style);
    const logo = typeof data.logo === 'string' ? data.logo : typeof data.company?.logo === 'string' ? data.company.logo : undefined;
    const appendRegion = (zone: 'header' | 'footer') => {
      if (zone === 'header' && !useHtmlHeader) return;
      if (zone === 'footer' && !useHtmlFooter) return;
      const source = styleConfig.htmlTemplate?.[zone === 'header' ? 'headerHtml' : 'footerHtml'] || '';
      if (!source) return;
      const region = document.createElement('div');
      region.className = `pdf-${zone}`;
      region.innerHTML = sanitizePdfHtmlFragment(source, zone, styleConfig.fontFamily);
      resolvePdfHtmlTokens(region, data as Record<string, any>, styleConfig.fontFamily, logo);
      Object.assign(region.style, {
        position: 'absolute', left: `${Number(settings.margins || 8)}mm`, right: `${Number(settings.margins || 8)}mm`,
        [zone === 'header' ? 'top' : 'bottom']: `${Math.max(2, Number(settings.margins || 8) / 2)}mm`,
        maxHeight: zone === 'header' ? '14%' : '8%', overflow: 'hidden', zIndex: '2',
        fontFamily: styleConfig.fontFamily, color: styleConfig.palette.text, fontSize: `${styleConfig.fontSize}pt`, boxSizing: 'border-box',
      });
      page.appendChild(region);
    };
    appendRegion('header');
    appendRegion('footer');
  }
  if (settings.watermark?.trim()) { const watermark = document.createElement('div'); Object.assign(watermark.style, { position: 'absolute', inset: '38% 0 auto', textAlign: 'center', transform: 'rotate(-28deg)', color: safeHtml2CanvasColor(settings.primaryColor, '#10b981'), opacity: String((settings.watermarkOpacity || 12) / 100), fontSize: '42px', fontWeight: '800' }); watermark.textContent = settings.watermark; page.appendChild(watermark); }
  return page;
}

/**
 * Las plantillas individuales posicionan totales, notas y pie de página con
 * coordenadas absolutas porque esas coordenadas también las usa el canvas de
 * edición. En la exportación, una tabla real puede crecer varias veces más
 * que la muestra del editor. Reacomodamos únicamente los elementos que están
 * después de la tabla, conservando sus anchos y posiciones horizontales.
 */
function reflowIndividualPage(page: HTMLElement, definition: PdfTemplateDefinition, hideDocumentNotes = false) {
  const tableNode = definition.nodes.find(node => node.enabled !== false && (node.type === 'table' || node.type === 'report-sections'));
  if (!tableNode) return;

  const pageRect = page.getBoundingClientRect();
  const renderedNodes = Array.from(page.querySelectorAll<HTMLElement>('[data-pdf-node-id]'));
  const tableElement = renderedNodes.find(element => element.dataset.pdfNodeId === tableNode.id);
  if (!tableElement || pageRect.height <= 0) return;

  const tableRect = tableElement.getBoundingClientRect();
  const tableBottom = tableRect.bottom - pageRect.top;
  const gap = tableNode.id === 'items-table' ? 12 : Math.max(4, pageRect.height * 0.012);
  const flowStart = tableBottom + gap;
  const tableY = Number(tableNode.y || 0);
  if (hideDocumentNotes) renderedNodes.find(element => element.dataset.pdfNodeId === 'notes')?.remove();
  const candidates = definition.nodes
    .filter(node => node.enabled !== false && node.type !== 'table' && node.type !== 'report-sections')
    .filter(node => !(hideDocumentNotes && node.id === 'notes'))
    .filter(node => !isPdfFrameHeaderNode(node) && !isPdfFrameFooterNode(node))
    .filter(node => Number(node.y || 0) > tableY || node.type === 'totals' || node.id === 'notes')
    .map(node => {
      const element = renderedNodes.find(item => item.dataset.pdfNodeId === node.id);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { node, element, originalTop: rect.top - pageRect.top, height: rect.height };
    })
    .filter((item): item is { node: PdfTemplateNode; element: HTMLElement; originalTop: number; height: number } => Boolean(item));

  if (!candidates.length) return;

  // Totales y notas suelen compartir la misma franja horizontal. Se agrupan
  // para que sigan lado a lado cuando la tabla empuja esa franja hacia abajo.
  const groups = new Map<string, typeof candidates>();
  candidates.forEach(item => {
    const isSummary = item.node.type === 'totals' || item.node.id === 'notes';
    const key = isSummary ? 'summary' : `top-${Math.round(item.originalTop / 2) * 2}`;
    const group = groups.get(key) || [];
    group.push(item);
    groups.set(key, group);
  });

  let flowTop = flowStart;
  Array.from(groups.values())
    .sort((left, right) => Math.min(...left.map(item => item.originalTop)) - Math.min(...right.map(item => item.originalTop)))
    .forEach(group => {
      const originalTop = Math.min(...group.map(item => item.originalTop));
    const isSummaryGroup = group.some(item => item.node.type === 'totals' || item.node.id === 'notes');
      const moveSummaryBelowItems = tableNode.id === 'items-table' && isSummaryGroup;
      const nextTop = moveSummaryBelowItems ? flowTop : Math.max(originalTop, flowTop);
      if (moveSummaryBelowItems) {
        group.filter(item => item.node.id === 'notes').forEach(item => {
          Object.assign(item.element.style, { height: 'auto', minHeight: '0', padding: '0', alignItems: 'flex-start' });
        });
      }
      group.forEach(item => { item.element.style.top = `${nextTop}px`; });
      const bottom = Math.max(...group.map(item => item.element.getBoundingClientRect().bottom - pageRect.top));
      flowTop = bottom + gap;
    });
}

/** Coloca el bloque principal de tablas después del último contenido visible. */
function reflowPrimaryTableAfterContent(page: HTMLElement, definition: PdfTemplateDefinition, data: PdfTemplateData, targetKey: string) {
  const pageNumber = Number((data.page as Record<string, unknown> | undefined)?.index || (data.page as Record<string, unknown> | undefined)?.number || 1);
  const target = getPdfTemplateTarget(targetKey);
  if (pageNumber > 1 || target.templateMode === 'fixed') return;

  const tableNode = resolvePdfPrimaryTableNode(definition.nodes);
  if (!tableNode) return;
  const pageRect = page.getBoundingClientRect();
  const renderedNodes = new Map(Array.from(page.querySelectorAll<HTMLElement>('[data-pdf-node-id]'))
    .map(element => [element.dataset.pdfNodeId || '', element] as const));
  const tableElement = renderedNodes.get(tableNode.id);
  if (!tableElement || pageRect.height <= 0) return;

  const tableTop = tableElement.getBoundingClientRect().top - pageRect.top;
  const documentInfoIds = new Set([
    'document-title', 'document-number', 'document-date', 'document-status',
    'document-generated', 'document-extra', 'report-meta', 'ticket-meta',
  ]);
  const companyIds = new Set(['company-logo', 'company-name', 'company-summary']);
  const candidates = definition.nodes
    .filter(node => node.enabled !== false && node.id !== tableNode.id)
    .filter(node => !companyIds.has(node.id) && !['notes', 'document-notes'].includes(node.id))
    .filter(node => !isPdfFrameFooterNode(node))
    .filter(node => !isPdfFrameHeaderNode(node) || documentInfoIds.has(node.id))
    .filter(node => !['header', 'header-accent'].includes(node.id) && !node.id.startsWith('header-'))
    .map(node => {
      const element = renderedNodes.get(node.id);
      if (!element) return { bottom: 0, visible: false };
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { bottom: 0, visible: false };
      const isSemanticPreTableContent = documentInfoIds.has(node.id) || node.id === 'party-section';
      if (!isSemanticPreTableContent && rect.top - pageRect.top >= tableTop) return { bottom: 0, visible: false };
      if (element.textContent?.trim()) {
        return { bottom: getPdfVisibleTextBottom(element, pageRect.top), visible: true };
      }
      const isVisibleGraphic = ['section', 'chart', 'image', 'divider', 'barcode'].includes(node.type);
      return { bottom: rect.bottom - pageRect.top, visible: isVisibleGraphic };
    })
    .concat(Array.from(page.querySelectorAll<HTMLElement>('[data-pdf-info-row], [data-pdf-history-party]'))
      .map(element => ({ bottom: element.getBoundingClientRect().bottom - pageRect.top, visible: true })));
  const desiredTop = resolvePdfPrimaryTableTop(candidates);
  if (desiredTop === null) return;
  tableElement.style.top = `${(desiredTop / pageRect.height) * 100}%`;
}

/**
 * La sección de proveedor/cliente también se renderiza con coordenadas del
 * canvas, pero los datos disponibles cambian entre documentos. Compactamos
 * los campos que sí existen y hacemos que la tabla empiece después del último
 * dato visible, evitando tanto el espacio vacío como los solapamientos.
 */
function singularDocumentTitle(value: string) {
  const normalized = value.trim().toLocaleUpperCase('es-NI').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
  const singularTitles: Record<string, string> = {
    COTIZACIONES: 'COTIZACIÓN',
    FACTURAS: 'FACTURA',
    'FACTURAS RECURRENTES': 'FACTURA RECURRENTE',
    'ORDENES DE VENTA': 'ORDEN DE VENTA',
    'NOTAS DE CREDITO': 'NOTA DE CRÉDITO',
    'NOTAS DE DEBITO': 'NOTA DE DÉBITO',
    CREDITOS: 'CRÉDITO',
    DEVOLUCIONES: 'NOTA DE CRÉDITO',
    'PAGOS RECIBIDOS': 'PAGO RECIBIDO',
    RECIBOS: 'RECIBO',
    'ORDENES DE COMPRA': 'ORDEN DE COMPRA',
    'FACTURAS DE PROVEEDOR': 'FACTURA DE PROVEEDOR',
    'FACTURA RECURRENTE DE PROVEEDOR': 'FACTURA RECURRENTE DE PROVEEDOR',
    'PAGOS REALIZADOS': 'PAGO REALIZADO',
    'CREDITOS DE PROVEEDOR': 'CRÉDITO DE PROVEEDOR',
    'RECEPCIONES DE COMPRA': 'RECEPCIÓN DE COMPRA',
  };
  return singularTitles[normalized] || value.trim();
}

function createPdfDocumentSummary(fields: Array<{ id: string; label: string; value: string }>, settings: PdfTemplateRenderSettings) {
  const text = safeHtml2CanvasColor(settings.textColor, '#334155');
  const primary = safeHtml2CanvasColor(settings.primaryColor, '#14532d');
  const muted = '#64748b';
  const summary = document.createElement('div');
  Object.assign(summary.style, {
    flex: '1 1 0', minWidth: '0', display: 'flex', justifyContent: 'flex-end',
    alignItems: 'flex-start', overflow: 'visible', fontFamily: browserFontFamily(settings.fontFamily),
    color: text, textAlign: 'right',
  });
  const content = document.createElement('div');
  Object.assign(content.style, { width: '100%', textAlign: 'right', overflow: 'visible' });
  const title = fields.find(field => field.id === 'document-title');
  if (title) {
    const heading = document.createElement('div');
    heading.textContent = singularDocumentTitle(title.value);
    Object.assign(heading.style, {
      color: primary, fontSize: pdfRelativePointsToCss(9, settings), fontWeight: '700', lineHeight: '1.2',
      overflowWrap: 'anywhere', marginBottom: '1.5mm',
    });
    content.appendChild(heading);
  }
  fields.filter(field => field.id !== 'document-title').forEach(field => {
    const row = document.createElement('div');
    Object.assign(row.style, {
      marginTop: '0.8mm', textAlign: 'right', lineHeight: '1.25',
      overflowWrap: 'anywhere', whiteSpace: 'normal',
    });
    const label = document.createElement('span');
    label.textContent = `${field.label}: `;
    Object.assign(label.style, {
      color: muted, fontSize: pdfRelativePointsToCss(5.7, settings), fontWeight: '700', textTransform: 'uppercase',
    });
    const value = document.createElement('span');
    value.textContent = field.value;
    Object.assign(value.style, {
      color: text, fontSize: pdfRelativePointsToCss(7.4, settings),
      fontWeight: field.id === 'document-number' ? '700' : '400',
    });
    row.append(label, value);
    content.appendChild(row);
  });
  summary.appendChild(content);
  return summary;
}

function createPdfPartySummary(fields: Array<{ id: string; label: string; value: string }>, settings: PdfTemplateRenderSettings) {
  const text = safeHtml2CanvasColor(settings.textColor, '#334155');
  const muted = '#64748b';
  const summary = document.createElement('div');
  Object.assign(summary.style, {
    flex: '1.1 1 0', minWidth: '0', display: 'flex', justifyContent: 'flex-start',
    alignItems: 'flex-start', overflow: 'visible', fontFamily: browserFontFamily(settings.fontFamily),
    color: text, textAlign: 'left',
  });
  const content = document.createElement('div');
  Object.assign(content.style, { width: '100%', textAlign: 'left', overflow: 'visible' });
  const name = fields.find(field => field.id === 'party-name');
  if (name) {
    const heading = document.createElement('div');
    heading.textContent = name.value;
    Object.assign(heading.style, {
      color: text, fontSize: pdfRelativePointsToCss(9, settings), fontWeight: '700', lineHeight: '1.2',
      overflowWrap: 'anywhere', marginBottom: '1.5mm',
    });
    content.appendChild(heading);
  }
  fields.filter(field => field.id !== 'party-name').forEach(field => {
    const row = document.createElement('div');
    Object.assign(row.style, {
      marginTop: '0.8mm', textAlign: 'left', lineHeight: '1.25',
      overflowWrap: 'anywhere', whiteSpace: 'normal',
    });
    const label = document.createElement('span');
    label.textContent = `${field.label}: `;
    Object.assign(label.style, {
      color: muted, fontSize: pdfRelativePointsToCss(5.7, settings), fontWeight: '700', textTransform: 'uppercase',
    });
    const value = document.createElement('span');
    value.textContent = field.value;
    Object.assign(value.style, {
      color: text, fontSize: pdfRelativePointsToCss(7.4, settings),
      fontWeight: field.id === 'party-tax-id' ? '700' : '400',
    });
    row.append(label, value);
    content.appendChild(row);
  });
  summary.appendChild(content);
  return summary;
}

/** Recompone historiales de una sola entidad en filas útiles y sin una columna vacía. */
function reflowSingleEntityHistory(page: HTMLElement, definition: PdfTemplateDefinition, settings: PdfTemplateRenderSettings, targetKey: string, pageNumber: number) {
  if (!['ventas.customer-history', 'compras.supplier-history'].includes(targetKey)) return;
  if (pageNumber > 1) return;

  const pageRect = page.getBoundingClientRect();
  if (pageRect.height <= 0) return;
  const renderedNodes = Array.from(page.querySelectorAll<HTMLElement>('[data-pdf-node-id]'));
  const byId = new Map(renderedNodes.map(element => [element.dataset.pdfNodeId || '', element]));
  const definitionNodes = new Map(definition.nodes.map(node => [node.id, node]));
  const documentHeaderIds = ['document-title', 'document-number', 'document-date', 'document-status', 'document-generated', 'report-meta'];
  const documentTitleElement = byId.get('document-title');
  const documentTitleRect = documentTitleElement?.getBoundingClientRect();
  const documentHeaderBottom = documentHeaderIds
    .map(id => byId.get(id))
    .filter((element): element is HTMLElement => Boolean(element?.textContent?.trim()))
    .reduce((bottom, element) => Math.max(bottom, element.getBoundingClientRect().bottom - pageRect.top), 0);
  if (!documentHeaderBottom) return;

  const readValue = (element: HTMLElement, id: string) => {
    if (id === 'history-customer-name') return element.querySelector('span')?.textContent?.trim() || element.textContent?.trim() || '';
    const children = Array.from(element.children).filter(child => child instanceof HTMLElement) as HTMLElement[];
    if (id === 'party-name') return children[1]?.textContent?.trim() || children[0]?.textContent?.trim() || '';
    return children[1]?.textContent?.trim() || '';
  };
  const partyNameId = targetKey === 'ventas.customer-history' ? 'history-customer-name' : 'party-name';
  const partyNameElement = byId.get(partyNameId);
  const partyName = partyNameElement ? readValue(partyNameElement, partyNameId) : '';
  partyNameElement?.remove();
  const titleStartsOnRightHalf = Boolean(documentTitleRect && documentTitleRect.left - pageRect.left >= pageRect.width * 0.5);
  const titleTop = documentTitleRect ? documentTitleRect.top - pageRect.top : documentHeaderBottom;
  const headingWidth = documentTitleRect
    ? Math.max(36, Math.min(56, ((documentTitleRect.left - pageRect.left) / pageRect.width) * 100 - 10))
    : 90;
  let entityHeadingBottom = 0;

  const orderedFieldIds = ['party-tax-id', 'party-address', 'party-phone', 'party-email', 'party-contact', 'party-balance-summary'];
  const fieldValues = orderedFieldIds.flatMap(id => {
    const element = byId.get(id);
    const node = definitionNodes.get(id);
    if (!element || !node) return [];
    const value = readValue(element, id);
    const label = (element.children.item(0) as HTMLElement | null)?.textContent?.trim() || node.label;
    element.remove();
    return value ? [{ id, label, value }] : [];
  });

  const block = document.createElement('section');
  block.dataset.pdfHistoryParty = 'true';
  Object.assign(block.style, {
    position: 'absolute', left: '5%', top: '0px',
    width: '90%', display: 'flex', flexDirection: 'column', gap: '2mm', minWidth: '0',
    overflow: 'visible', boxSizing: 'border-box', color: safeHtml2CanvasColor(settings.textColor, '#334155'),
    fontFamily: browserFontFamily(settings.fontFamily),
  });

  if (targetKey === 'ventas.customer-history' && titleStartsOnRightHalf) {
    Object.assign(block.style, {
      left: '5%', top: `${Math.max(0, titleTop)}px`, width: `${headingWidth}%`,
      display: 'block', gap: '0',
    });
    const partySummary = createPdfPartySummary([
      ...(partyName ? [{ id: 'party-name', label: 'Cliente', value: partyName }] : []),
      ...fieldValues,
    ], settings);
    Object.assign(partySummary.style, { flex: 'none', width: '100%' });
    block.appendChild(partySummary);
  } else if (partyName) {
    const heading = document.createElement('div');
    heading.textContent = partyName;
    Object.assign(heading.style, {
      ...(titleStartsOnRightHalf ? { position: 'absolute', left: '5%', top: `${titleTop}px`, width: `${headingWidth}%` } : {}),
      width: titleStartsOnRightHalf ? `${headingWidth}%` : '100%', minWidth: '0', fontSize: pdfRelativePointsToCss(9, settings), fontWeight: '700', lineHeight: '1.2',
      whiteSpace: 'pre-wrap', overflowWrap: 'anywhere',
    });
    if (titleStartsOnRightHalf) {
      page.appendChild(heading);
      entityHeadingBottom = heading.getBoundingClientRect().bottom - pageRect.top;
    } else block.appendChild(heading);
  }

  if (targetKey !== 'ventas.customer-history' || !titleStartsOnRightHalf) {
    block.style.top = `${resolvePdfHistoryInfoTop(documentHeaderBottom, entityHeadingBottom, Math.max(4, pageRect.height * 0.012))}px`;
  }

  if (targetKey !== 'ventas.customer-history' || !titleStartsOnRightHalf) {
    for (let index = 0; index < fieldValues.length; index += 2) {
      const fields = fieldValues.slice(index, index + 2);
      const row = document.createElement('div');
      Object.assign(row.style, {
        display: 'grid', gridTemplateColumns: fields.length > 1 ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)',
        gap: '2mm 5mm', width: '100%', minWidth: '0', alignItems: 'start',
      });
      fields.forEach(field => {
        const cell = document.createElement('div');
        Object.assign(cell.style, { minWidth: '0', display: 'flex', flexDirection: 'column', gap: '0.5mm', overflow: 'visible' });
        const label = document.createElement('span');
        label.textContent = field.label;
        Object.assign(label.style, { color: '#64748b', fontSize: pdfRelativePointsToCss(5.8, settings), fontWeight: '700', letterSpacing: '0.35px', textTransform: 'uppercase', lineHeight: '1.05' });
        const value = document.createElement('span');
        value.textContent = field.value;
        Object.assign(value.style, { color: safeHtml2CanvasColor(settings.textColor, '#334155'), fontSize: pdfRelativePointsToCss(7.4, settings), lineHeight: '1.2', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', wordBreak: 'normal' });
        cell.append(label, value);
        row.appendChild(cell);
      });
      block.appendChild(row);
    }
  }
  page.appendChild(block);

  const tableNode = definition.nodes.find(node => node.enabled !== false && (node.type === 'table' || node.type === 'report-sections'));
  const tableElement = tableNode ? byId.get(tableNode.id) : undefined;
  if (tableNode && tableElement) {
    const currentTop = tableElement.getBoundingClientRect().top - pageRect.top;
    const contentBottom = Math.max(block.getBoundingClientRect().bottom - pageRect.top, entityHeadingBottom, documentHeaderBottom);
    const desiredTop = contentBottom + Math.max(5, pageRect.height * 0.009);
    tableElement.style.top = `${(Math.max(0, desiredTop) / pageRect.height) * 100}%`;
    tableElement.dataset.pdfHistoryBaseTop = String(currentTop);
  }
}

/** Mantiene el resumen empresarial debajo del nombre real ya envuelto. */
function reflowCompanyIdentitySummary(page: HTMLElement, definition: PdfTemplateDefinition) {
  const nameNode = definition.nodes.find(node => node.enabled !== false && node.id === 'company-name');
  const summaryNode = definition.nodes.find(node => node.enabled !== false && node.id === 'company-summary');
  if (!nameNode || !summaryNode) return;

  const pageRect = page.getBoundingClientRect();
  if (pageRect.height <= 0) return;
  const renderedNodes = Array.from(page.querySelectorAll<HTMLElement>('[data-pdf-node-id]'));
  const nameElement = renderedNodes.find(element => element.dataset.pdfNodeId === nameNode.id);
  const summaryElement = renderedNodes.find(element => element.dataset.pdfNodeId === summaryNode.id);
  if (!nameElement || !summaryElement) return;

  if (!nameElement.textContent?.trim() || !summaryElement.textContent?.trim()) return;

  const preferredTop = summaryElement.getBoundingClientRect().top - pageRect.top;
  let contentBottom = getPdfVisibleTextBottom(nameElement, pageRect.top);
  const logoElement = renderedNodes.find(element => element.dataset.pdfNodeId === 'company-logo');
  if (logoElement) {
    const nameRect = nameElement.getBoundingClientRect();
    const summaryRect = summaryElement.getBoundingClientRect();
    const logoRect = logoElement.getBoundingClientRect();
    const overlapsName = nameRect.left < logoRect.right && nameRect.right > logoRect.left;
    const overlapsSummary = summaryRect.left < logoRect.right && summaryRect.right > logoRect.left;
    const sharesHorizontalSpace = overlapsName || overlapsSummary;
    if (sharesHorizontalSpace) contentBottom = Math.max(contentBottom, logoRect.bottom - pageRect.top);
  }

  const gap = Math.max(4, pageRect.height * 0.006);
  const top = resolvePdfHeaderAnchoredTop(contentBottom, preferredTop, gap, true);
  summaryElement.style.top = `${(top / pageRect.height) * 100}%`;
  summaryElement.style.height = 'auto';
  summaryElement.style.minHeight = '0';
  summaryElement.style.overflow = 'visible';
}

/** Alinea el primer bloque del contenido con el espacio guardado bajo el encabezado. */
function reflowFirstPageBelowCompanyHeader(page: HTMLElement, definition: PdfTemplateDefinition, settings: PdfTemplateRenderSettings, targetKey: string, pageNumber: number) {
  if (pageNumber !== 1 || !canEditPdfTemplate(targetKey)) return;
  const pageRect = page.getBoundingClientRect();
  if (pageRect.height <= 0) return;

  const renderedNodes = Array.from(page.querySelectorAll<HTMLElement>('[data-pdf-node-id]'));
  const identityIds = new Set(['company-logo', 'company-name', 'company-summary']);
  const headerBottom = Math.max(0, ...definition.nodes
    .filter(node => node.enabled !== false && (identityIds.has(node.id) || (isPdfFrameHeaderNode(node) && !['document-title', 'document-number', 'document-status', 'document-date', 'document-generated', 'report-meta', 'ticket-meta'].includes(node.id))))
    .map(node => renderedNodes.find(element => element.dataset.pdfNodeId === node.id))
    .filter((element): element is HTMLElement => Boolean(element))
    .map(element => {
      if (['company-name', 'company-summary'].includes(element.dataset.pdfNodeId || '')) {
        return element.textContent?.trim() ? getPdfVisibleTextBottom(element, pageRect.top) : 0;
      }
      return element.getBoundingClientRect().bottom - pageRect.top;
    }),
    ...Array.from(page.querySelectorAll<HTMLElement>('.pdf-header')).map(element => element.getBoundingClientRect().bottom - pageRect.top));
  if (!headerBottom) return;

  const bodyNodes = definition.nodes
    .filter(node => node.enabled !== false && !identityIds.has(node.id) && !isPdfFrameFooterNode(node))
    .filter(node => node.id !== 'header' && !node.id.startsWith('header-'))
    .map(node => ({ node, element: renderedNodes.find(element => element.dataset.pdfNodeId === node.id) }))
    .filter((item): item is { node: PdfTemplateNode; element: HTMLElement } => Boolean(item.element));
  const visibleBody = bodyNodes
    .map(item => ({ ...item, top: item.element.getBoundingClientRect().top - pageRect.top }))
    .filter(item => item.element.getBoundingClientRect().width > 0 && item.element.getBoundingClientRect().height > 0);
  if (!visibleBody.length) return;

  const bodyTop = Math.min(...visibleBody.map(item => item.top));
  const currentGap = resolvePdfHeaderContentGap(0, pageRect.height, 'small');
  const nextBodyTop = resolvePdfHeaderContentTop(headerBottom, bodyTop, currentGap, pageRect.height, settings.headerContentSpacing, false);
  const shift = nextBodyTop - bodyTop;
  if (Math.abs(shift) <= 0.5) return;

  visibleBody.forEach(({ element, top }) => {
    element.style.top = `${((top + shift) / pageRect.height) * 100}%`;
  });
}

/**
 * Convierte los campos semánticos ya renderizados en dos tablas compactas:
 * la persona/empresa relacionada y los datos del documento. Los valores se
 * leen del DOM generado por los tokens para mantener intactos los datos y sus
 * formatos; solo cambia su presentación en el PDF.
 */
function reflowPartySection(page: HTMLElement, definition: PdfTemplateDefinition, settings: PdfTemplateRenderSettings, targetKey: string, pageNumber: number) {
  const partySectionNode = definition.nodes.find(node => node.enabled !== false && node.id === 'party-section');
  const tableNode = definition.nodes.find(node => node.enabled !== false && (node.type === 'table' || node.type === 'report-sections'));
  if (!partySectionNode || !tableNode) return;

  const pageRect = page.getBoundingClientRect();
  if (pageRect.height <= 0) return;
  const renderedNodes = Array.from(page.querySelectorAll<HTMLElement>('[data-pdf-node-id]'));
  const sectionElement = renderedNodes.find(element => element.dataset.pdfNodeId === partySectionNode.id);
  const tableElement = renderedNodes.find(element => element.dataset.pdfNodeId === tableNode.id);
  if (!sectionElement || !tableElement) return;

  const sectionRect = sectionElement.getBoundingClientRect();
  const currentHeaderGap = resolvePdfHeaderContentGap(0, pageRect.height, 'small');
  const spacing = pageNumber === 1 ? settings.headerContentSpacing : PDF_HEADER_CONTENT_SPACING_DEFAULT_MM;
  const extraHeaderGap = resolvePdfHeaderContentGap(currentHeaderGap, pageRect.height, spacing) - currentHeaderGap;
  const sectionTableGap = currentHeaderGap;
  const documentNodeIds = new Set(['document-title', 'document-number', 'document-date', 'document-status', 'document-generated', 'document-extra', 'report-meta']);
  const headerBottom = Math.max(0, ...definition.nodes
    .filter(node => node.enabled !== false && isPdfFrameHeaderNode(node) && !documentNodeIds.has(node.id))
    .map(node => renderedNodes.find(element => element.dataset.pdfNodeId === node.id))
    .filter((element): element is HTMLElement => Boolean(element))
    .map(element => {
      if (['company-name', 'company-summary'].includes(element.dataset.pdfNodeId || '')) {
        return element.textContent?.trim() ? getPdfVisibleTextBottom(element, pageRect.top) : 0;
      }
      return element.getBoundingClientRect().bottom - pageRect.top;
    }),
    ...(Array.from(page.querySelectorAll<HTMLElement>('.pdf-header')).map(element => element.getBoundingClientRect().bottom - pageRect.top)));
  const preferredSectionTop = sectionRect.top - pageRect.top;
  const sectionTopAtSmall = preferredSectionTop - extraHeaderGap;
  const sectionTop = resolvePdfHeaderContentTop(headerBottom, sectionTopAtSmall, currentHeaderGap, pageRect.height, spacing, false);

  const partyFields = new Map<string, { node: PdfTemplateNode; label: string; value: string }>();
  definition.nodes
    .filter(node => node.enabled !== false && partyField(node))
    .forEach(node => {
      const element = renderedNodes.find(item => item.dataset.pdfNodeId === node.id);
      if (!element) return;
      const label = (element.children.item(0) as HTMLElement | null)?.textContent?.trim() || node.label;
      const value = (element.children.item(1) as HTMLElement | null)?.textContent?.trim() || '';
      element.remove();
      if (value) partyFields.set(node.id, { node, label, value });
    });
  if (!partyFields.size) return;

  const documentLabels: Record<string, string> = {
    'document-title': 'Tipo de documento',
    'document-number': 'Número',
    'document-date': 'Fecha',
    'document-status': 'Estado',
    'document-generated': 'Generado',
    'document-extra': 'Información',
    'report-meta': targetKey === 'compras.supplier-history' ? 'Detalle' : 'Período y filtros',
  };
  const documentFields = definition.nodes
    .filter(node => node.enabled !== false && documentNodeIds.has(node.id))
    .map(node => {
      const element = renderedNodes.find(item => item.dataset.pdfNodeId === node.id);
      if (!element) return null;
      const value = (element.querySelector('span')?.textContent || element.textContent || '').trim()
        .replace(/^Estado:\s*/i, '');
      element.remove();
      return value ? { id: node.id, label: documentLabels[node.id] || node.label, value } : null;
    })
    .filter((field): field is { id: string; label: string; value: string } => Boolean(field));

  const partyOrder = ['party-name', 'party-tax-id', 'party-address', 'party-phone', 'party-email', 'party-contact', 'party-balance-due', 'party-balance-favor'];
  const usedPartyIds = new Set(partyOrder);
  const partySummaryFields = partyOrder
    .map(id => partyFields.get(id))
    .filter((field): field is { node: PdfTemplateNode; label: string; value: string } => Boolean(field))
    .map(field => ({ id: field.node.id, label: field.label, value: field.value }));
  Array.from(partyFields.entries())
    .filter(([id]) => !usedPartyIds.has(id))
    .map(([id, field]) => ({ id, label: field.label, value: field.value }))
    .forEach(field => partySummaryFields.push(field));

  const documentOrder = ['document-title', 'document-number', 'document-date', 'document-status', 'document-extra', 'document-generated', 'report-meta'];
  const sortedDocumentFields = documentFields.sort((left, right) => documentOrder.indexOf(left.id) - documentOrder.indexOf(right.id));
  sectionElement.remove();
  const infoRow = document.createElement('div');
  infoRow.dataset.pdfInfoRow = 'true';
  Object.assign(infoRow.style, {
    position: 'absolute', left: '5%', top: `${sectionTop}px`, width: '90%',
    display: 'flex', alignItems: 'stretch', gap: `${Math.max(2, pageRect.width * 0.018)}px`,
    boxSizing: 'border-box', overflow: 'visible',
  });
  const partySummary = createPdfPartySummary(partySummaryFields, settings);
  if (sortedDocumentFields.length) {
    infoRow.append(partySummary, createPdfDocumentSummary(sortedDocumentFields, settings));
  } else {
    partySummary.style.flexGrow = '1';
    infoRow.appendChild(partySummary);
  }
  page.appendChild(infoRow);
  const infoBottom = infoRow.getBoundingClientRect().bottom - pageRect.top;
  tableElement.style.top = `${infoBottom + sectionTableGap + pageRect.height * 0.01}px`;
}

function pdfPageContentFits(page: HTMLElement) {
  const pageRect = page.getBoundingClientRect();
  const nodes = Array.from(page.querySelectorAll<HTMLElement>('[data-pdf-node-id]'));
  const tables = nodes.filter(element => ['table', 'report-sections'].includes(element.dataset.pdfNodeType || '') && element.querySelector('table'));
  if (!tables.length) return null;
  const tableTop = Math.min(...tables.map(element => element.getBoundingClientRect().top));
  const footerTop = Math.min(
    pageRect.top + pageRect.height * 0.95,
    ...Array.from(page.querySelectorAll<HTMLElement>('[data-pdf-node-id^="footer-"], .pdf-footer'))
      .map(element => element.getBoundingClientRect().top),
  );
  const contentBottom = Math.max(...nodes
    .filter(element => !isPdfFrameFooterNode({ id: element.dataset.pdfNodeId }) && !isPdfFrameHeaderNode({ id: element.dataset.pdfNodeId }))
    .map(element => element.getBoundingClientRect())
    .filter(rect => rect.top >= tableTop && rect.height > 0)
    .map(rect => rect.bottom));
  return contentBottom <= footerTop - 2 * PDF_CSS_PIXELS_PER_MM;
}

type PdfRenderJob = { definition: PdfTemplateDefinition; data: PdfTemplateData; paginationGroup?: string };
type PdfPageEntry = { row?: Record<string, unknown>; section?: PdfTemplateReportSection };

function pdfPageEntries(job: PdfRenderJob): PdfPageEntry[] {
  if (job.paginationGroup === 'sections') {
    return (job.data.reportSections || []).flatMap<PdfPageEntry>(section => section.rows.length
      ? section.rows.map(row => ({ section, row }))
      : [{ section }]);
  }
  return asRows(job.data).map(row => ({ row }));
}

function buildMeasuredPdfJob(job: PdfRenderJob, entries: PdfPageEntry[], summary?: PdfTemplateData['tableSummary']): PdfRenderJob {
  const { data, definition } = job;
  if (job.paginationGroup === 'sections') {
    const reportSections: PdfTemplateReportSection[] = [];
    let source: PdfTemplateReportSection | undefined;
    for (const { section, row } of entries) {
      if (!section) continue;
      if (!source || source.templateIndex !== section.templateIndex) {
        reportSections.push({ ...section, rows: [] });
        source = section;
      }
      if (row) reportSections[reportSections.length - 1].rows.push(row);
    }
    const rows = reportSections[0]?.rows || [];
    return { definition, data: { ...data, reportSections, items: rows, rows, tableColumns: reportSections[0]?.columns, tableSummary: summary } };
  }
  const rows = entries.flatMap(entry => entry.row ? [entry.row] : []);
  return { definition, data: { ...data, items: rows, rows, tableSummary: summary } };
}

async function paginateMeasuredPdfJobs(
  jobs: PdfRenderJob[],
  layoutPage: (job: PdfRenderJob, pageNumber: number, pageCount: number) => Promise<HTMLElement>,
) {
  const pages: PdfRenderJob[] = [];
  for (let index = 0; index < jobs.length;) {
    const base = jobs[index];
    if (!base.paginationGroup) {
      pages.push(base);
      index += 1;
      continue;
    }
    let next = index + 1;
    while (next < jobs.length && jobs[next].paginationGroup === base.paginationGroup) next += 1;
    const original = jobs.slice(index, next);
    const entries = original.flatMap(pdfPageEntries);
    const summary = original[original.length - 1].data.tableSummary;
    const groupPages: PdfRenderJob[] = [];
    let estimate = Math.max(1, pdfPageEntries(base).length);
    let start = 0;
    while (start < entries.length) {
      const pageNumber = pages.length + groupPages.length + 1;
      const remaining = entries.length - start;
      const makeJob = (count: number) => buildMeasuredPdfJob(base, entries.slice(start, start + count), count === remaining ? summary : undefined);
      const fits = async (count: number, firstPage = pageNumber) => {
        const isLastPage = next === jobs.length && count === remaining;
        const page = await layoutPage(makeJob(count), firstPage, isLastPage ? firstPage : firstPage + 1);
        try {
          return pdfPageContentFits(page);
        } finally {
          page.remove();
        }
      };
      let low = 0;
      let high = Math.min(remaining, estimate);
      let result = await fits(high);
      if (result === null) break;
      // Acota el número de filas antes de buscar el mayor bloque que cabe.
      while (result && high < remaining) {
        low = high;
        high = Math.min(remaining, high * 2);
        result = await fits(high);
      }
      if (result) low = high;
      while (high - low > 1) {
        const middle = Math.floor((low + high) / 2);
        if (await fits(middle)) low = middle;
        else high = middle;
      }
      if (low === 0 && pageNumber === 1 && await fits(1, 2)) {
        // Mantiene la ficha en la portada si solo falta espacio bajo sus datos.
        const cover = buildMeasuredPdfJob(base, []);
        groupPages.push({
          ...cover,
          definition: { ...cover.definition, nodes: cover.definition.nodes.filter(node => node.type !== 'table' && node.type !== 'report-sections') },
        });
        continue;
      }
      const count = Math.max(1, low);
      groupPages.push(makeJob(count));
      start += count;
      estimate = count;
      await yieldToBrowser();
    }
    pages.push(...(start === entries.length && groupPages.length ? groupPages : original));
    index = next;
  }
  return pages;
}

export async function renderPdfTemplateToPdf({ definition, settings: requestedSettings, targetKey, data, fileName, save = true, onProgress }: PdfTemplateRenderOptions) {
  if (typeof document === 'undefined') throw new Error('La plantilla PDF requiere un navegador.');
  if (save) ensurePdfBrowserPreview(fileName || getPdfTemplateTarget(targetKey).key);
  const target = getPdfTemplateTarget(targetKey);
  const isLegacyStandardDefinition = isStandardPdfLayoutTarget(target.key) && !hasCurrentStandardPdfLayout(target.key, definition);
  const standardSettings = isLegacyStandardDefinition
    ? createSystemDefaultPdfSettings({ ...requestedSettings })
    : requestedSettings as unknown as Record<string, unknown>;
  const baseSettings = normalizePdfPaperSettings(target.key, applyStandardPdfLayoutSettings(target.key, standardSettings)) as PdfTemplateRenderSettings & Record<string, unknown>;
  // El estándar fija la geometría base del ERP; una personalización guardada
  // puede seguir aplicando paleta y presentación de tabla. Los campos de
  // apariencia resueltos en settings tienen prioridad sobre el estilo legacy.
  const pdfStyleConfig = resolvePdfStyleConfigForRender(definition.metadata?.pdfStyleConfig, baseSettings);
  const tableLayoutByStyle: Record<string, string> = { light: 'minimal', boxed: 'boxed', bold: 'boxed', striped: 'striped', bubble: 'cards', wave: 'accent', folder: 'ledger' };
  const settings = applyStandardPdfLayoutSettings(target.key, pdfStyleConfig ? {
    ...baseSettings,
    fontFamily: pdfStyleConfig.fontFamily,
    fontSize: pdfStyleConfig.fontSize,
    primaryColor: pdfStyleConfig.palette.primary,
    secondaryColor: pdfStyleConfig.palette.secondary,
    textColor: pdfStyleConfig.palette.text,
    lineColor: pdfStyleConfig.palette.line,
    tableLayout: tableLayoutByStyle[pdfStyleConfig.tableStyle] || 'standard',
    pdfTableStyle: pdfStyleConfig.tableStyle,
  } : baseSettings) as PdfTemplateRenderSettings & Record<string, unknown>;
  const canonicalStandardDefinition = isLegacyStandardDefinition ? createDefaultTemplateDefinition(target.key, settings) : definition;
  const renderDefinition = isLegacyStandardDefinition
    ? { ...canonicalStandardDefinition, metadata: { ...(canonicalStandardDefinition.metadata || {}), preset: 'system-default' } }
    : definition;
  let globalCompanyProfile = data?.pdfCompanyProfile && typeof data.pdfCompanyProfile === 'object'
    ? data.pdfCompanyProfile as Record<string, unknown>
    : null;
  const managerScope = Boolean(settings.managerGroupId) || target.key.startsWith('manager.');
  if (!globalCompanyProfile && target.templateMode !== 'fixed' && !managerScope) {
    try {
      globalCompanyProfile = await pdfDocumentDesignService.getCompanyProfile() as Record<string, unknown> | null;
    } catch {
      globalCompanyProfile = null;
    }
  }
  const renderSourceData: PdfTemplateData = globalCompanyProfile
    ? { ...(data || {}), pdfCompanyProfile: globalCompanyProfile }
    : { ...(data || {}) };
  // Las vistas reciben el branding por distintas capas (ThemeContext,
  // sessionBranding o clientTenant). El almacenamiento de sesión es la fuente
  // común del contexto de sucursal y evita que un reporte pierda el logo solo
  // porque su componente no recibió themeConfig.logo en ese render.
  const safeLogo = await resolvePdfLogo(
    globalCompanyProfile?.logo,
    data?.logo,
    data?.company?.logo,
    settings.logoUrl,
    settings.templateLogoUrl,
    settings.templateLogoUri,
    managerScope ? undefined : rememberedSessionLogo(),
  );
  const renderData: PdfTemplateData = safeLogo
    ? { ...renderSourceData, logo: safeLogo, company: { ...(renderSourceData.company || {}), logo: safeLogo } }
    : { ...renderSourceData, logo: undefined, company: { ...(renderSourceData.company || {}), logo: undefined } };
  // El predeterminado virtual se construye inicialmente sin conocer el logo de
  // la sucursal. Regenerarlo aquí evita que el logo aparezca encima del nombre
  // y conserva las proporciones correctas de cada composición de biblioteca.
  const logoAdjustedDefinition = safeLogo && renderDefinition.metadata?.preset === 'system-default'
    ? createDefaultTemplateDefinition(target.key, { ...settings, logoUrl: safeLogo })
    : renderDefinition;
  const logoReadyDefinition = safeLogo && isStandardPdfLayoutTarget(target.key)
    ? (() => {
      const logoNode = logoAdjustedDefinition.nodes.find(node => node.id === 'company-logo')
        || createDefaultTemplateDefinition(target.key, { ...settings, logoUrl: safeLogo }).nodes.find(node => node.id === 'company-logo');
      if (!logoNode) return logoAdjustedDefinition;
      return {
        ...logoAdjustedDefinition,
        nodes: logoAdjustedDefinition.nodes.some(node => node.id === 'company-logo')
          ? logoAdjustedDefinition.nodes.map(node => node.id === 'company-logo' ? { ...node, enabled: true, firstPageOnly: false } : node)
          : [...logoAdjustedDefinition.nodes, { ...logoNode, enabled: true }],
      };
    })()
    : logoAdjustedDefinition;
  const ensuredDefinition = ensureDashboardChartNodes(normalizePdfFrameGeometry(logoReadyDefinition), targetKey, { ...settings });
  const hasCustomHtmlHeader = Boolean(pdfStyleConfig?.htmlTemplate?.headerHtml.trim())
    && String(settings.pdfDocumentTemplateId || 'default-v1') === 'default-v1';
  const templateDefinition = hasCustomHtmlHeader
    ? ensuredDefinition
    : applyPdfDocumentTemplateFrame(ensuredDefinition, targetKey, settings);
  const composedDefinition = hasCustomHtmlHeader
    ? templateDefinition
    : applyPdfHeaderComposition(templateDefinition, settings.headerComposition, targetKey);
  const fontRatio = canEditPdfTemplate(target) ? pdfFontRatio(settings) : 1;
  const initiallyStyledDefinition = pdfStyleConfig
    ? applyPdfStyleToDefinition(composedDefinition, pdfStyleConfig)
    : fontRatio === 1 ? composedDefinition : {
      ...composedDefinition,
      nodes: composedDefinition.nodes.map(node => ({ ...node, fontSize: (node.fontSize || 9) * fontRatio })),
    };
  const styledDefinition = normalizeDecorativeTemplateFrame(initiallyStyledDefinition, target.key, settings);
  const baseDefinition = target.templateMode === 'fixed'
    ? styledDefinition
    : applyPdfDocumentFontFamily(styledDefinition, settings.fontFamily);
  const isRepeatedLabel = getPdfTemplateTarget(targetKey).key === 'inventario.product-labels';
  // LABEL ya define sus dimensiones físicas como 70 × 38 mm. No se debe
  // volver a intercambiar ese par por la orientación, porque jsPDF terminaría
  // creando una hoja vertical y la captura quedaría comprimida en la parte
  // superior con espacio blanco debajo.
  const renderOrientation = isRepeatedLabel ? 'landscape' : settings.orientation;
  const [baseWidth, baseHeight] = pageDimensions(settings.paperSize);
  const width = isRepeatedLabel ? baseWidth : renderOrientation === 'landscape' ? baseHeight : baseWidth;
  const height = isRepeatedLabel ? baseHeight : renderOrientation === 'landscape' ? baseWidth : baseHeight;
  const adaptReportWidths = shouldAdaptReportWidths(targetKey);
  const reportSections = Array.isArray(renderData.reportSections)
    ? renderData.reportSections.filter(section => section && Array.isArray(section.columns) && Array.isArray(section.rows))
      .map(section => ({ ...section, columns: adaptReportColumnWidths(section.columns, adaptReportWidths) }))
    : [];
  const reportNode = baseDefinition.nodes.find(node => node.type === 'report-sections' && node.enabled !== false);
  const fallbackRows = asRows(renderData);
  const fallbackColumns = Array.isArray(renderData.tableColumns)
    ? adaptReportColumnWidths(renderData.tableColumns as PdfTemplateColumn[], adaptReportWidths)
    : [];
  // Algunos diseños globales guardados usan el nodo de secciones, mientras
  // que los exportadores sencillos entregan filas y columnas normales. En ese
  // caso convertimos el listado en una sección única para no perder la tabla.
  const effectiveReportSections = reportSections.length || !reportNode || !fallbackRows.length || !fallbackColumns.length
    ? reportSections
    : [{
      id: 'global-report',
      title: String(renderData.document?.title || getPdfTemplateTarget(targetKey).label),
      columns: fallbackColumns,
      rows: fallbackRows,
    }];
  const hasKpiTableSection = effectiveReportSections.some(section => section.id === 'report-kpis-summary');
  const indexedReportSections = effectiveReportSections.map((section, sectionIndex) => ({
    ...section,
    templateIndex: section.id === 'report-kpis-summary'
      ? Number.MAX_SAFE_INTEGER
      : sectionIndex - (hasKpiTableSection ? 1 : 0),
  }));
  const visibleReportSections = reportNode
    ? indexedReportSections.filter(section => reportNode.reportSectionVisibility?.[String(section.templateIndex)] !== false)
    : indexedReportSections;
  const firstPageSpaceRatio = canEditPdfTemplate(target)
    ? 1 - Math.max(0, normalizePdfHeaderContentSpacing(settings.headerContentSpacing) - PDF_HEADER_CONTENT_SPACING_DEFAULT_MM) / (height * 0.6)
    : 1;
  const fontSpaceRatio = Math.max(1, fontRatio);
  const firstPageCapacity = (base: number) => Math.max(3, Math.floor(base * firstPageSpaceRatio / fontSpaceRatio));
  const continuationPageCapacity = (base: number) => Math.max(3, Math.floor(base / fontSpaceRatio));
  const reportPagination = getPdfReportPagination(targetKey, height);
  const reportChartPage = String(renderData.dashboardChartsPage || '') === 'report';
  const sectionGroups: Array<PdfTemplateReportSection[] | null> = reportChartPage || (renderData.reportContentMode === 'charts' && !visibleReportSections.length)
    ? []
    : reportNode
    ? (visibleReportSections.length ? paginatePdfReportSections(visibleReportSections, {
      ...reportPagination,
      firstPageCapacity: firstPageCapacity(reportPagination?.firstPageCapacity ?? 11),
      continuationPageCapacity: continuationPageCapacity(reportPagination?.continuationPageCapacity ?? 20),
    }) : [[]])
    : visibleReportSections.length
      ? visibleReportSections.map(section => [section])
      : [null];
  let renderJobs: PdfRenderJob[] = [];
  const useMeasuredPagination = isStandardPdfLayoutTarget(target.key) && !isRepeatedLabel
    && !String(settings.paperSize).startsWith('ROLL-');

  const dashboardTarget = getPdfTemplateTarget(targetKey).structure === 'dashboard';
  const includeReportVisuals = !dashboardTarget && renderData.reportContentMode !== 'tables';
  if (includeReportVisuals && renderData.reportKpis?.length) {
    const kpiNodePattern = /^report-kpi-(?:card|label|value|detail)-(\d+)$/;
    const templateKpiNodes = baseDefinition.nodes.filter(node => kpiNodePattern.test(node.id));
    const visibleTemplateKpiNodes = templateKpiNodes.filter(node => {
      const index = Number(node.id.match(kpiNodePattern)?.[1]);
      return Number.isFinite(index) && index < (renderData.reportKpis?.length || 0);
    });
    const kpiPalette = ['#01422c', '#2563eb', '#0e7490', '#7c3aed', '#be123c'];
    const generatedKpiNodes: PdfTemplateNode[] = visibleTemplateKpiNodes.length ? [] : (renderData.reportKpis || []).flatMap((_, index) => {
      const columns = Math.min(4, renderData.reportKpis?.length || 1);
      const rows = Math.ceil((renderData.reportKpis?.length || 1) / columns);
      const column = index % columns;
      const row = Math.floor(index / columns);
      const itemsInRow = Math.min(columns, (renderData.reportKpis?.length || 1) - row * columns);
      const width = (90 - (columns - 1) * 2) / columns;
      const x = 5 + ((columns - itemsInRow) * (width + 2)) / 2 + column * (width + 2);
      const y = 32 + row * Math.min(21, 54 / rows);
      const height = Math.min(18, 52 / rows);
      const shared = { x, y, width, height, enabled: true, borderStyle: 'none' as const, padding: 0 };
      return [
        { ...shared, id: `report-kpi-card-${index}`, type: 'section', label: '', text: '', backgroundColor: kpiPalette[index % kpiPalette.length], borderColor: kpiPalette[index % kpiPalette.length] },
        { ...shared, id: `report-kpi-label-${index}`, type: 'field', label: 'Indicador', token: `reportKpis.${index}.label`, y: y + 1, height: 3, color: '#ffffff', fontSize: 6, align: 'center' as const, firstPageOnly: true },
        { ...shared, id: `report-kpi-value-${index}`, type: 'field', label: 'Valor', token: `reportKpis.${index}.value`, y: y + 4.5, height: 5, color: '#ffffff', fontSize: 9, bold: true, align: 'center' as const, firstPageOnly: true },
        { ...shared, id: `report-kpi-detail-${index}`, type: 'field', label: 'Detalle', token: `reportKpis.${index}.detail`, y: y + 10, height: 4, color: '#ffffff', fontSize: 5, align: 'center' as const, firstPageOnly: true },
      ];
    });
    const kpiNodes = visibleTemplateKpiNodes.length ? visibleTemplateKpiNodes : generatedKpiNodes;
    const reportHeaderIds = new Set(['company-logo', 'company-name', 'company-summary', 'document-title', 'report-meta', 'document-generated']);
    const visualHeaderNodes = baseDefinition.nodes.filter(node =>
      isPdfFrameHeaderNode(node) || isPdfFrameFooterNode(node) || reportHeaderIds.has(node.id),
    );
    renderJobs.push({
      definition: { ...baseDefinition, nodes: [...visualHeaderNodes, ...kpiNodes] },
      data: {
        ...renderData,
        dashboardCover: true,
        dashboardChartsPage: 'report',
        dashboardCharts: [],
        reportSections: [],
        renderScale: 2.5,
      },
    });
  }
  if (includeReportVisuals && renderData.dashboardCharts?.length) {
    const frameNodes = baseDefinition.nodes.filter(node => isPdfFrameHeaderNode(node) || isPdfFrameFooterNode(node));
    renderData.dashboardCharts.forEach((chart, chartIndex) => {
      const chartNode: PdfTemplateNode = {
        id: `report-export-chart-${chartIndex + 1}`,
        type: 'chart',
        label: chart.title,
        token: chart.id,
        chartType: chart.type,
        x: 5,
        y: 14,
        width: 90,
        height: 78,
        enabled: true,
        borderStyle: 'none',
      };
      renderJobs.push({
        definition: { ...baseDefinition, nodes: [...frameNodes, chartNode] },
        data: {
          ...renderData,
          dashboardCover: true,
          dashboardChartsPage: 'report',
          reportSections: [],
          reportKpis: [],
          page: { index: chartIndex + 1, number: chartIndex + 1, pages: renderData.dashboardCharts?.length || 1 },
          renderScale: 2.5,
        },
      });
    });
  }
  if (dashboardTarget) {
    const dashboardHasCover = Boolean(renderData.dashboardCharts?.length || renderData.reportKpis?.length);
    const chartNodes = baseDefinition.nodes.filter(node => node.enabled !== false && node.type === 'chart' && renderData.dashboardCharts?.some(chart => chart.id === node.token));
    const hasSupportingCharts = chartNodes.some(node => !isDashboardTrendNode(node));
    if (dashboardHasCover) renderJobs.push({ definition: baseDefinition, data: { ...renderData, reportSections: [], dashboardCover: true, dashboardChartsPage: 'overview', renderScale: 2.5 } });
    if (hasSupportingCharts) renderJobs.push({ definition: baseDefinition, data: { ...renderData, reportSections: [], dashboardCover: true, dashboardChartsPage: 'detail', renderScale: 2.5 } });
    sectionGroups.filter((group): group is PdfTemplateReportSection[] => Boolean(group?.length)).forEach(sectionGroup => {
      const firstSection = sectionGroup[0];
      renderJobs.push({
        definition: baseDefinition,
        paginationGroup: useMeasuredPagination && reportNode ? 'sections' : undefined,
        data: {
          ...renderData,
          dashboardCover: false,
          dashboardChartsPage: 'none',
          reportSections: sectionGroup,
          items: firstSection?.rows || [],
          rows: firstSection?.rows || [],
          tableColumns: firstSection?.columns,
        },
      });
    });
    if (!renderJobs.length) renderJobs.push({ definition: baseDefinition, data: { ...renderData, dashboardCover: true, dashboardChartsPage: 'overview', reportSections: [] } });
  }

  if (!dashboardTarget) sectionGroups.forEach((sectionGroup, groupIndex) => {
    const section = sectionGroup?.[0];
    const reportMode = Boolean(reportNode && sectionGroup);
    const sectionData: PdfTemplateData = sectionGroup
      ? {
        ...renderData,
        document: {
          ...(renderData.document || {}),
          title: (renderData.document?.title as string) || getPdfTemplateTarget(targetKey).label,
        },
        reportSections: reportMode ? sectionGroup : renderData.reportSections,
        items: section?.rows || [],
        rows: section?.rows || [],
        tableColumns: section?.columns,
      }
      : renderData;
    const useCompactTableLayout = reportMode
      && renderData.reportContentMode === 'tables'
      && renderData.reportTemplateCustom !== true;
    const effectiveDefinition = reportMode
      ? useCompactTableLayout
        ? {
          ...baseDefinition,
          nodes: baseDefinition.nodes.map(node => node.type === 'report-sections'
            ? {
              ...node,
              y: Math.min(Number(node.y) || 31, 31),
              height: Math.max(Number(node.height) || 0, 63),
              subsequentY: Math.min(Number(node.subsequentY) || 31, 31),
              subsequentHeight: Math.max(Number(node.subsequentHeight) || 0, 63),
            }
            : node),
        }
        : baseDefinition
      : applyRuntimeTableColumns(baseDefinition, sectionData, adaptReportWidths);
    const rows = asRows(sectionData);
    const tableNode = effectiveDefinition.nodes.find(node => node.type === 'table' && node.enabled !== false);
    if (reportMode && sectionGroup) {
      renderJobs.push({
        definition: effectiveDefinition,
        data: { ...sectionData, reportSections: sectionGroup, tableSummary: groupIndex === sectionGroups.length - 1 ? renderData.tableSummary : undefined },
        paginationGroup: useMeasuredPagination ? 'sections' : undefined,
      });
      return;
    }
    // La escala tipográfica hace que las tablas de reportes (normalmente con
    // seis o más columnas) necesiten menos filas por página para que correos,
    // direcciones e identificaciones no queden recortados por la caja fija.
    const denseTable = Boolean(tableNode && (tableNode.columns?.length || 0) >= 6);
    const purchaseDocument = isPurchasePdfLayoutTarget(target.key)
      && !['compras.list', 'compras.supplier', 'compras.supplier-history'].includes(target.key);
    const expandedReportCapacity = target.structure === 'report'
      && ['inventario', 'finanzas', 'contabilidad'].includes(target.module);
    // La tabla ya reacomoda el bloque de proveedor, los totales y el pie según
    // su altura real. Por eso puede usar el espacio disponible completo; el
    // límite reducido anterior dejaba páginas con solo dos filas y demasiado
    // espacio vacío aunque todavía cupieran más registros.
    const chunks = tableNode && rows.length
      ? paginatePdfTableRows(
        rows,
        tableNode.columns?.length ? tableNode.columns : [],
        firstPageCapacity(expandedReportCapacity ? 27 : purchaseDocument ? (denseTable ? 12 : 15) : denseTable ? 12 : 14),
        continuationPageCapacity(expandedReportCapacity ? 28 : purchaseDocument ? (denseTable ? 18 : 22) : denseTable ? 18 : 20),
      )
      : [[]];
    const renderChunks = isRepeatedLabel && rows.length ? rows.map(row => [row]) : chunks;
    renderChunks.forEach((currentChunk, chunkIndex) => renderJobs.push({
      definition: effectiveDefinition,
      paginationGroup: useMeasuredPagination && tableNode && rows.length ? `table-${groupIndex}` : undefined,
      data: { ...sectionData, ...(tableNode || isRepeatedLabel ? { items: currentChunk, rows: currentChunk } : {}), tableSummary: chunkIndex === renderChunks.length - 1 ? renderData.tableSummary : undefined },
    }));
  });
  const pdf = new jsPDF({ orientation: settings.orientation, unit: 'mm', format: [width, height], compress: true });
  // html2canvas clona el documento completo que contiene el elemento. En una
  // pantalla de detalle eso incluye tablas, paneles y listas que no forman
  // parte del PDF y puede bloquear el hilo principal durante decenas de
  // segundos. Un iframe del mismo origen deja al renderer únicamente la hoja
  // que debe capturar, sin cambiar el diseño ni los datos del reporte.
  const renderFrame = document.createElement('iframe');
  renderFrame.setAttribute('aria-hidden', 'true');
  Object.assign(renderFrame.style, {
    position: 'fixed', left: '-100000px', top: '0', width: `${width}mm`, height: `${height}mm`,
    border: '0', opacity: '0', pointerEvents: 'none',
  });
  document.body.appendChild(renderFrame);
  const renderDocument = renderFrame.contentDocument;
  if (!renderDocument) {
    renderFrame.remove();
    throw new Error('No se pudo preparar el renderizador del PDF.');
  }
  renderDocument.open();
  renderDocument.write('<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:visible;background:#fff}*{box-sizing:border-box}</style></head><body></body></html>');
  renderDocument.close();
  const wrapper = renderDocument.body;
  Object.assign(wrapper.style, { width: `${width}mm`, height: `${height}mm`, overflow: 'visible', background: '#fff' });
  const logoImageProperties = safeLogo
    ? (() => { try { return pdf.getImageProperties(safeLogo); } catch { return null; } })()
    : null;
  try {
    const fontSetup = await preparePdfDocumentFonts(renderDocument, settings.fontFamily);
    const getJobSize = (job: PdfRenderJob) => {
      const landscape = job.data.dashboardChartsPage === 'report'
        && job.definition.nodes.some(node => node.type === 'chart');
      return landscape
        ? { width: Math.max(width, height), height: Math.min(width, height), orientation: 'l' as const }
        : { width, height, orientation: settings.orientation === 'landscape' ? 'l' as const : 'p' as const };
    };
    const layoutPage = async (job: PdfRenderJob, pageNumber: number, pageCount: number) => {
      const size = getJobSize(job);
      const pageData = normalizeData(job.data, settings, targetKey, pageNumber, pageCount);
      const page = renderPage(job.definition, settings, pageData, size.width, size.height, targetKey);
      wrapper.appendChild(page);
      await waitForImages(page);
      reflowCompanyIdentitySummary(page, job.definition);
      reflowFirstPageBelowCompanyHeader(page, job.definition, settings, target.key, pageNumber);
      reflowSingleEntityHistory(page, job.definition, settings, target.key, pageNumber);
      reflowPartySection(page, job.definition, settings, target.key, pageNumber);
      reflowPrimaryTableAfterContent(page, job.definition, pageData, target.key);
      reflowIndividualPage(page, job.definition, isSalesPdfLayoutTarget(target.key) && target.structure === 'transaction');
      if (target.templateMode !== 'fixed') enforcePdfDocumentFont(page, settings.fontFamily);
      preventSyntheticPdfBold(page, fontSetup.hasRealBoldFace);
      return page;
    };
    if (useMeasuredPagination) renderJobs = await paginateMeasuredPdfJobs(renderJobs, layoutPage);
    for (let index = 0; index < renderJobs.length; index += 1) {
      onProgress?.({ page: index + 1, totalPages: renderJobs.length });
      await yieldToBrowser();
      const job = renderJobs[index];
      const { width, height, orientation } = getJobSize(job);
      const page = await layoutPage(job, index + 1, renderJobs.length);
      page.id = `pdf-template-page-${index}`;
      const logoOverlayRect = logoImageProperties?.width && logoImageProperties?.height
        ? getPdfCompanyLogoOverlayRect(page, job.definition, width, height)
        : null;
      const requestedRenderScale = Number((job.data as Record<string, unknown>).renderScale);
      const pageHasCharts = Boolean(page.querySelector('[data-pdf-node-type="chart"]'));
      const chartImage = job.data.dashboardChartsPage === 'report'
        ? page.querySelector<HTMLImageElement>('img[data-pdf-chart-snapshot-image]')
        : null;
      const chartSnapshot = job.data.dashboardCharts?.find(chart => chart.id === chartImage?.dataset.pdfChartSnapshotImage);
      const pageBounds = page.getBoundingClientRect();
      const chartBounds = chartImage?.getBoundingClientRect();
      const ratio = Number(chartSnapshot?.imageAspectRatio);
      const chartWidth = chartBounds && ratio > 0 ? Math.min(chartBounds.width, chartBounds.height * ratio) : 0;
      const renderScale = chartWidth > 0 ? 1.5 : Math.max(0.9, Math.min(2.5, requestedRenderScale || (pageHasCharts ? 2.5 : 1.5)));
      if (chartImage && chartWidth > 0) {
        chartImage.removeAttribute('src');
        chartImage.style.visibility = 'hidden';
      }
      const canvas = await html2canvas(page, {
        scale: renderScale,
        backgroundColor: safeHtml2CanvasColor(job.definition.page.background, '#ffffff'),
        logging: false,
        useCORS: true,
        allowTaint: false,
        foreignObjectRendering: true,
        onclone: (clonedDocument, clonedElement) => {
          if (!fontSetup.cssText) return;
          const fontStyle = clonedDocument.createElement('style');
          fontStyle.dataset.pdfFontFaces = settings.fontFamily || 'Arial';
          fontStyle.textContent = fontSetup.cssText;
          clonedElement.prepend(fontStyle);
        },
      });
      if (index > 0) pdf.addPage([width, height], orientation);
      try {
        pdf.addImage(canvas, 'PNG', 0, 0, width, height, undefined, 'FAST');
        if (chartSnapshot?.imageDataUrl && chartBounds && chartWidth > 0) {
          const x = (chartBounds.left - pageBounds.left + (chartBounds.width - chartWidth) / 2) * width / pageBounds.width;
          const y = (chartBounds.top - pageBounds.top) * height / pageBounds.height;
          pdf.addImage(chartSnapshot.imageDataUrl, 'PNG', x, y, chartWidth * width / pageBounds.width, chartWidth / ratio * height / pageBounds.height, undefined, 'FAST');
        }
        if (safeLogo && logoImageProperties?.fileType && logoOverlayRect) {
          pdf.addImage(safeLogo, logoImageProperties.fileType, logoOverlayRect.x, logoOverlayRect.y, logoOverlayRect.width, logoOverlayRect.height, undefined, 'FAST');
        }
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
      page.remove();
    }
    const blob = pdf.output('blob');
    if (save) showPdfInBrowserPreview(blob, fileName || `${getPdfTemplateTarget(targetKey).key.replace(/[^a-z0-9.-]+/gi, '-')}.pdf`);
    return { doc: pdf, blob };
  } finally { renderFrame.remove(); }
}
