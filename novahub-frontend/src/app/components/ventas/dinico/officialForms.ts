import { formatCurrencyNumber, getCurrencySymbol } from '../../../utils/currency';
// Factura y recibo oficial de caja de DINICO, sobre papel de formulario continuo (no es tamaño Carta).
// Todo se posiciona en milímetros. En modo «solo datos» se imprime únicamente lo variable sobre el formulario ya impreso.
import { amountInWords } from './amountInWords';

export interface FormSettings {
  /** Solo para el editor: dibuja el diseño original detrás de los datos, que siguen en la posición ajustada. */
  guide?: boolean;
  mode: 'DATA_ONLY' | 'FULL';
  widthMm: number;
  heightMm: number;
  offsetXMm: number;
  offsetYMm: number;
  /** El formulario continuo se alimenta en vertical y el controlador de la impresora lo toma de cabeza: se gira 180° el contenido. */
  rotate180: boolean;
  /** Giro del contenido en grados (0, 90, 180 o 270). Si no viene, se usa rotate180. */
  rotation?: 0 | 90 | 180 | 270;
  /** Alto de la hoja continua que el controlador espera (279 mm = 11 pulgadas, con dos formularios). Si no viene, la hoja mide lo mismo que el formulario. */
  pageHeightMm?: number;
  /** En una hoja de dos formularios: 0 imprime en el de arriba y 1 en el de abajo. */
  slot?: 0 | 1;
  /** No fija el tamaño ni la orientación del papel: los elige la persona en la ventana de impresión del navegador. */
  freePaper?: boolean;
  /** Corrimiento de cada parte de la factura, en mm (x: derecha; y: abajo). */
  adjust?: Partial<Record<InvoicePart, { x?: number; y?: number }>>;
  /** Corrimiento de cada dato del cheque, en mm; se define arrastrándolo con el mouse. */
  checkAdjust?: Record<string, { x?: number; y?: number }>;
  /** Corrimiento de cada dato del recibo de caja, en mm; se define arrastrándolo con el mouse. */
  receiptAdjust?: Record<string, { x?: number; y?: number }>;
  /** Corrimiento de cada dato de la nota de crédito o de débito, en mm; se define arrastrándolo con el mouse. */
  noteAdjust?: Record<string, { x?: number; y?: number }>;
  /** Textos del pie que solo se imprimen en el formato completo. */
  bankAccounts: string;
  promissoryNote: string;
}

export const INVOICE_PARTS = [
  { key: 'payment', label: 'X de contado / crédito' },
  { key: 'customer', label: 'Cliente' },
  { key: 'issueDate', label: 'Fecha de emisión' },
  { key: 'paymentDate', label: 'Fecha de pago' },
  { key: 'lines', label: 'Productos' },
  { key: 'subtotal', label: 'Sub-total' },
  { key: 'tax', label: 'I.V.A.' },
  { key: 'total', label: 'Total' },
  { key: 'remission', label: 'N.º de remisión' },
] as const;
export type InvoicePart = (typeof INVOICE_PARTS)[number]['key'];

export const DEFAULT_PROMISSORY_NOTE = 'PAGARÉ pagaré a DINICO, S.A. la cantidad de C$ {NIO} o $ {USD} que adeudamos por igual valor recibido a nuestra entera satisfacción. En caso de falta de pago en la fecha indicada incurriré en mora sin necesidad de requerimiento o intimación judicial o extrajudicial y desde esa fecha hasta el pago total reconoceré y pagaré al acreedor intereses de LEY. Me obligo a pagar todo gasto, honorario de cobranza judicial o extrajudicial ofrecidos a las promesas estimatorias de acreedor. Me obligo al mantenimiento al valor en córdobas asumiendo el riesgo cambiario con respecto al dólar americano al momento del pago. En caso de devoluciones al monto pactado en esta factura será pagado al valor equivalente del dólar americano.';

/** Calibración probada por DINICO sobre la factura preimpresa (mm): vale en cualquier computadora sin ajustar nada. */
export const DINICO_INVOICE_ADJUST: NonNullable<FormSettings['adjust']> = {
  payment: { y: -2.1 }, customer: { y: -4 }, issueDate: { y: -3 }, paymentDate: { y: -2.8 },
  lines: { x: -3.1, y: -2.5 }, subtotal: { y: -2.5 }, tax: { y: -2.5 }, total: { y: -2.5 },
};
/** Punto de partida del recibo, con la misma subida que la factura; falta confirmarlo en papel. */
export const DINICO_RECEIPT_OFFSET_Y_MM = -2.5;

export const DEFAULT_FORM_SETTINGS: FormSettings = {
  mode: 'DATA_ONLY', widthMm: 216, heightMm: 140, offsetXMm: 0, offsetYMm: 0, rotate180: false, bankAccounts: '', promissoryNote: DEFAULT_PROMISSORY_NOTE,
};

export interface InvoiceFormData {
  number: string;
  customer: string;
  issueDate: string;
  paymentDate: string;
  isCredit: boolean;
  currency: string;
  /** `unit` es la abreviatura que se imprime junto a la cantidad (p. ej. «Glns»); `unitPrice` el precio de venta de la lista. */
  lines: Array<{ quantity: number; unit?: string; description: string; unitPrice: number; subtotal: number }>;
  subtotal: number;
  tax: number;
  total: number;
  /** Remisión(es) de la venta; se imprime al pie de la tabla de productos. */
  remission?: string;
}

export interface ReceiptFormData {
  number: string;
  customer: string;
  /** AAAA-MM-DD */
  date: string;
  amount: number;
  currency: string;
  exchangeRate: number | null;
  concept: string;
  method: string;
  /** En un pago mixto, todos los métodos usados: se marca cada casilla. */
  methods?: string[];
  bankName: string;
  /** Cuentas bancarias del pago: si el pago no trajo el nombre del banco, se buscan por aquí. */
  bankAccountIds?: string[];
  reference: string;
  /** Va junto a la casilla «CK N°». */
  checkNumber?: string;
  /** Retención del cliente («Con retención de 2% = C$ 28,080.00»): se imprime en una línea aparte del concepto. */
  withholdingNote?: string;
}

const COMPANY = {
  ruc: 'RUC: J0310000297304',
  slogan: 'Energía en movimiento',
  address: ['Dirección: Carretera nueva a León km. 9,', 'entrada a Motastepe 300 mts. al sur.', 'Teléfono: (505) 7654-7548'],
  legalName: 'Distribuidora Nicaragüense de Combustibles S.A.',
};
const MAX_INVOICE_LINES = 7;
/** El diseño se dibuja sobre este lienzo y se ajusta al tamaño de papel elegido. */
const CANVAS = { width: 241, height: 140 };

export const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
export const formatNumber = (value: number) => formatCurrencyNumber(value);
export const symbol = (currency: string) => getCurrencySymbol(currency);

export function splitDate(value: string) {
  const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? { day: match[3], month: match[2], year: match[1] } : { day: '', month: '', year: '' };
}
export const shortDate = (value: string) => { const d = splitDate(value); return d.day ? `${d.day}/${d.month}/${d.year}` : ''; };

export type Box = { x: number; y: number; w?: number; h?: number; size?: number; align?: 'left' | 'center' | 'right'; bold?: boolean; wrap?: boolean };
export const at = (box: Box, html: string, extra = '') => `<div style="left:${box.x}mm;top:${box.y}mm;${box.w ? `width:${box.w}mm;` : ''}${box.h ? `height:${box.h}mm;` : ''}font-size:${box.size ?? 9}pt;text-align:${box.align ?? 'left'};${box.bold ? 'font-weight:700;' : ''}${box.wrap ? 'white-space:normal;' : ''}${extra}">${html}</div>`;
/** Dato variable. */
export const value = (box: Box, text: unknown) => at(box, escapeHtml(text));
/** Texto, líneas y cajas fijas del formulario. */
export const label = (box: Box, text: string) => at(box, escapeHtml(text));
export const rect = (x: number, y: number, w: number, h: number, radius = 2) => `<div style="left:${x}mm;top:${y}mm;width:${w}mm;height:${h}mm;border:0.25mm solid #222;border-radius:${radius}mm"></div>`;
export const line = (x: number, y: number, w: number) => `<div style="left:${x}mm;top:${y}mm;width:${w}mm;border-top:0.25mm solid #222"></div>`;
export const column = (x: number, y: number, h: number) => `<div style="left:${x}mm;top:${y}mm;height:${h}mm;border-left:0.25mm solid #222"></div>`;

function header(logo: string, subtitle: string) {
  return `<img src="${logo}" alt="DINICO" style="left:15mm;top:6mm;width:62mm">`
    + label({ x: 15, y: 22, w: 62, size: 11, align: 'center' }, COMPANY.slogan)
    + label({ x: 82, y: 6, w: 88, size: 11.5, bold: true, align: 'center' }, subtitle)
    + COMPANY.address.map((text, i) => label({ x: 82, y: 12 + i * 4.2, w: 88, size: 8.5, align: 'center' }, text)).join('');
}
const watermark = (logo: string) => `<img src="${logo}" alt="" style="left:70mm;top:62mm;width:100mm;opacity:0.1">`;

/** Letra más grande sobre el formulario preimpreso: sube la caja lo justo para que el renglón (la base de la letra) quede donde estaba. */
const bigger = (full: boolean, box: Box, size: number): Box => (full ? box : { ...box, size, y: box.y - (size - (box.size ?? 9)) * 0.34 });
const INVOICE_INK = '<style>.sheet div{font-weight:700!important;color:#000!important;-webkit-text-stroke:0.15pt #000}</style>';

export function buildInvoicePages(data: InvoiceFormData, full: boolean, settings: FormSettings, logo: string): string[] {
  const pages: InvoiceFormData['lines'][] = [];
  for (let i = 0; i < Math.max(1, data.lines.length); i += MAX_INVOICE_LINES) pages.push(data.lines.slice(i, i + MAX_INVOICE_LINES));
  const nio = String(data.currency).toUpperCase() !== 'USD';
  return pages.map((lines, index) => {
    const last = index === pages.length - 1;
    let fixed = '';
    if (full || settings.guide) {
      const note = settings.promissoryNote.replace('{NIO}', nio && last ? formatNumber(data.total) : '__________').replace('{USD}', !nio && last ? formatNumber(data.total) : '__________');
      fixed = watermark(logo) + header(logo, 'Venta de Combustibles y Lubricantes')
        + label({ x: 176, y: 6, w: 52, size: 13, bold: true, align: 'center' }, 'FACTURA A')
        + label({ x: 82, y: 25, w: 88, size: 10, bold: true, align: 'center' }, 'Serie A')
        + label({ x: 178, y: 12, size: 10, bold: true }, 'No.')
        + label({ x: 190, y: 20.5, size: 9 }, 'Contado') + rect(208, 19, 18, 6, 1)
        + label({ x: 190, y: 28.5, size: 9 }, 'Crédito') + rect(208, 27, 18, 6, 1)
        + label({ x: 15, y: 29, size: 10 }, COMPANY.ruc)
        + label({ x: 15, y: 36, size: 9.5 }, 'Cliente:') + line(30, 40, 196)
        + label({ x: 15, y: 42.5, size: 9.5 }, 'Fecha de Emisión:') + line(46, 46.5, 70)
        + label({ x: 128, y: 42.5, size: 9.5 }, 'Fecha de pago:') + line(155, 46.5, 71)
        + rect(15, 49, 211, 43) + line(15, 55, 211) + column(43, 49, 43) + column(153, 49, 43) + column(188, 49, 43)
        + label({ x: 15, y: 50, w: 28, size: 9, bold: true, align: 'center' }, 'CANT.')
        + label({ x: 43, y: 50, w: 110, size: 9, bold: true, align: 'center' }, 'DESCRIPCIÓN')
        + label({ x: 153, y: 50, w: 35, size: 9, bold: true, align: 'center' }, 'PRECIO')
        + label({ x: 188, y: 50, w: 38, size: 9, bold: true, align: 'center' }, 'SUB-TOTAL')
        + rect(15, 93.5, 211, 11)
        + label({ x: 15, y: 94.2, w: 211, size: 8, bold: true, align: 'center' }, `Emitir Ck a nombre de ${COMPANY.legalName}`)
        + at({ x: 17, y: 98, w: 207, size: 6.5, align: 'center', wrap: true }, escapeHtml(settings.bankAccounts ? `Cuentas Bancarias: ${settings.bankAccounts}` : ''))
        + rect(160, 106, 66, 21) + line(160, 113, 66) + line(160, 120, 66) + column(188, 106, 21)
        + label({ x: 162, y: 107.8, size: 9, bold: true }, 'SUB-TOTAL') + label({ x: 162, y: 114.8, size: 9, bold: true }, 'I.V.A.') + label({ x: 162, y: 121.8, size: 9, bold: true }, 'TOTAL')
        + at({ x: 15, y: 106, w: 142, size: 6.6, wrap: true }, escapeHtml(note), 'line-height:1.25;text-align:justify;')
        + line(30, 134, 55) + label({ x: 30, y: 135, w: 55, size: 8.5, align: 'center' }, 'Recibí Conforme')
        + line(130, 134, 55) + label({ x: 130, y: 135, w: 55, size: 8.5, align: 'center' }, 'Entregué Conforme');
    }
    // Ajuste sobre el formulario preimpreso de DINICO: los datos bajan 1 cm y los totales quedan en su sitio.
    const down = full ? 0 : 10;
    const dx = (part: InvoicePart) => (full ? 0 : Number(settings.adjust?.[part]?.x) || 0);
    const dy = (part: InvoicePart) => (full ? 0 : Number(settings.adjust?.[part]?.y) || 0);
    /** Marca el dato para poder arrastrarlo en el editor. */
    const part = (key: InvoicePart, html: string) => html.replace(/<div /g, `<div data-part="${key}" `);
    const rows = lines.map((row, i) => {
      const y = 57 + down + dy('lines') + i * 5;
      const x = dx('lines');
      return part('lines', value(bigger(full, { x: (full ? 15 : 10) + x, y, w: full ? 26 : 31, align: 'right', size: 8.5 }, 10.5), `${formatNumber(row.quantity)}${row.unit ? ` ${row.unit}` : ''}`)
        + at(bigger(full, { x: 45 + x, y, w: 106 }, 11), escapeHtml(row.description), 'overflow:hidden;text-overflow:ellipsis;')
        + value(bigger(full, { x: 153 + x, y, w: 33, align: 'right' }, 11), row.unitPrice ? formatNumber(row.unitPrice) : '')
        + value(bigger(full, { x: 188 + x, y, w: 36, align: 'right' }, 11), formatNumber(row.subtotal)));
    }).join('');
    const totals = last
      ? part('subtotal', value(bigger(full, { x: 188 + dx('subtotal'), y: 107.8 + dy('subtotal'), w: 36, align: 'right' }, 11), `${symbol(data.currency)} ${formatNumber(data.subtotal)}`))
        + part('tax', value(bigger(full, { x: 188 + dx('tax'), y: 114.8 + dy('tax'), w: 36, align: 'right' }, 11), formatNumber(data.tax)))
        + part('total', at(bigger(full, { x: 188 + dx('total'), y: 121.8 + dy('total'), w: 36, align: 'right', bold: true }, 11), escapeHtml(`${symbol(data.currency)} ${formatNumber(data.total)}`)))
      : part('total', value({ x: 188 + dx('total'), y: 121.8 + dy('total'), w: 36, align: 'right' }, 'Continúa…'));
    // La factura sale en negrita y negro puro: en el formulario preimpreso la letra normal se veía muy tenue.
    return INVOICE_INK + fixed
      + (full ? at({ x: 188, y: 12, w: 40, size: 11, bold: true }, escapeHtml(data.number), 'color:#b42318;') : '')
      + part('payment', at(bigger(full, { x: 208 + dx('payment'), y: (data.isCredit ? 27.6 : 19.6) + down + dy('payment'), w: 18, size: 11, bold: true, align: 'center' }, 12), 'X'))
      + part('customer', value(bigger(full, { x: 31 + dx('customer'), y: 35.8 + down + dy('customer'), w: 193, size: 10 }, 11.5), data.customer))
      + part('issueDate', value(bigger(full, { x: 48 + dx('issueDate'), y: 42.3 + down + dy('issueDate'), w: 66 }, 11), shortDate(data.issueDate)))
      + part('paymentDate', value(bigger(full, { x: 157 + dx('paymentDate'), y: 42.3 + down + dy('paymentDate'), w: 66 }, 11), shortDate(data.paymentDate)))
      + rows + totals
      + (last && data.remission ? part('remission', value(bigger(full, { x: 45 + dx('remission'), y: 87 + down + dy('remission'), w: 106, size: 8.5 }, 10), `Remisión: ${data.remission}`)) : '');
  });
}

const METHOD_BOXES = [
  { key: 'CASH', text: 'Efectivo', x: 18 },
  { key: 'TRANSFER', text: 'Transferencia', x: 70 },
  { key: 'CHECK', text: 'CK N°', x: 142 },
  { key: 'CARD', text: 'Tarjeta', x: 196 },
];
/** Datos del recibo sin ajuste propio que siguen el de otro dato de su misma fila: el TC va en la fila de Banco/Número. */
export const RECEIPT_PART_FOLLOWS: Record<string, string> = { rate: 'reference' };
export function methodGroup(method: string) {
  const code = String(method || '').toUpperCase();
  if (/CHECK|CHEQUE/.test(code)) return 'CHECK';
  if (/CARD|TARJETA|POS/.test(code)) return 'CARD';
  if (/TRANSFER|DEPOSIT|BANK/.test(code)) return 'TRANSFER';
  return /CASH|EFECTIVO/.test(code) ? 'CASH' : '';
}

export function buildReceiptPages(data: ReceiptFormData, full: boolean, settings: FormSettings, logo: string): string[] {
  const date = splitDate(data.date);
  const groups = new Set((data.methods?.length ? data.methods : [data.method]).map(methodGroup));
  const dollars = String(data.currency).toUpperCase() === 'USD';
  // El código central del talonario antiguo omite un cero del correlativo de siete dígitos (0031895 → RC 031895).
  const centralCode = String(data.number || '').trim().replace(/^0(?=0\d{5,}$)/, '');
  let fixed = '';
  if (full || settings.guide) {
    fixed = watermark(logo) + header(logo, 'Venta de Combustibles')
      + label({ x: 174, y: 6, w: 54, size: 11, bold: true, align: 'center' }, 'RECIBO OFICIAL DE CAJA')
      + label({ x: 178, y: 13, size: 9.5, bold: true }, 'SERIE A')
      + label({ x: 15, y: 29, size: 10 }, COMPANY.ruc)
      + rect(15, 35, 72, 14, 1) + line(15, 40.5, 72) + column(39, 35, 14) + column(63, 35, 14)
      + label({ x: 15, y: 36, w: 24, size: 9, bold: true, align: 'center' }, 'DÍA') + label({ x: 39, y: 36, w: 24, size: 9, bold: true, align: 'center' }, 'MES') + label({ x: 63, y: 36, w: 24, size: 9, bold: true, align: 'center' }, 'AÑO')
      + label({ x: 160, y: 29, size: 10, bold: true }, 'U$') + rect(170, 27, 56, 9)
      + label({ x: 160, y: 41, size: 10, bold: true }, 'C$') + rect(170, 39, 56, 9)
      + rect(15, 52, 211, 38, 3)
      + label({ x: 19, y: 56, size: 10.5 }, 'Recibí de:') + label({ x: 19, y: 66, size: 10.5 }, 'La suma de:') + label({ x: 19, y: 76, size: 10.5 }, 'En concepto de:')
      + METHOD_BOXES.map((box) => rect(box.x, 94, 4.2, 4.2, 0.4) + label({ x: box.x + 6, y: 94, size: 10 }, box.text)).join('')
      + label({ x: 19, y: 105, size: 10.5 }, 'Banco') + label({ x: 19, y: 115, size: 10.5 }, 'Número') + label({ x: 112, y: 108, size: 10.5, bold: true }, 'TC')
      + rect(132, 103, 94, 29, 3) + line(132, 118, 94) + column(179, 103, 29)
      + label({ x: 132, y: 126, w: 47, size: 9.5, align: 'center' }, 'Entregué conforme') + label({ x: 179, y: 126, w: 47, size: 9.5, align: 'center' }, 'Recibí conforme');
  }
  /** Marca el dato para arrastrarlo y le aplica lo que se haya movido (solo sobre el formulario preimpreso). */
  const part = (key: string, html: string) => {
    const move = full ? undefined : (settings.receiptAdjust?.[key] ?? settings.receiptAdjust?.[RECEIPT_PART_FOLLOWS[key]]);
    return html.replace(/<div style="left:(-?[\d.]+)mm;top:(-?[\d.]+)mm;/g, (_match, x, y) => `<div data-part="${key}" style="left:${Number(x) + (Number(move?.x) || 0)}mm;top:${Number(y) + (Number(move?.y) || 0)}mm;`);
  };
  return [(full ? '' : INVOICE_INK) + fixed
    + (full ? at({ x: 197, y: 13, w: 31, size: 11, bold: true }, escapeHtml(data.number), 'color:#b42318;') : '')
    + part('receiptCode', value(bigger(full, { x: 138, y: 34, w: 21, size: 9.5, bold: true, align: 'right' }, 11), `RC ${centralCode}`))
    + part('date', value(bigger(full, { x: 15, y: 42.5, w: 24, align: 'center', size: 11 }, 12.5), date.day) + value(bigger(full, { x: 39, y: 42.5, w: 24, align: 'center', size: 11 }, 12.5), date.month) + value(bigger(full, { x: 63, y: 42.5, w: 24, align: 'center', size: 11 }, 12.5), date.year))
    + part('amount', value(bigger(full, { x: 172, y: dollars ? 29 : 41, w: 52, align: 'right', size: 12 }, 13.5), formatNumber(data.amount)))
    + part('customer', value(bigger(full, { x: 48, y: 56, w: 174, size: 10.5 }, 12), data.customer))
    + part('words', value({ x: 48, y: 66, w: 174, size: 10 }, amountInWords(data.amount, data.currency).toLocaleUpperCase('es')))
    + part('concept', at(bigger(full, { x: 50, y: 76, w: 172, h: 15, size: 10, wrap: true }, 11), escapeHtml(data.concept) + (data.withholdingNote ? `<br>${escapeHtml(data.withholdingNote)}` : ''), 'overflow:hidden;'))
    + part('method', METHOD_BOXES.filter((box) => groups.has(box.key)).map((box) => at({ x: box.x, y: 93.8, w: 4.2, size: 11, bold: true, align: 'center' }, 'X')).join(''))
    // El número de cheque es la referencia del pago: sale en el campo «Número» (junto a la de una transferencia, si el recibo mezcla ambas), no en «CK N°».
    + part('checkNumber', value(bigger(full, { x: 161, y: 94, w: 33, size: 10 }, 11), ''))
    + part('bank', value(bigger(full, { x: 38, y: 105, w: 68, size: 10 }, 11), data.bankName))
    + part('reference', value(bigger(full, { x: 38, y: 115, w: 68, size: 10 }, 11), [data.reference, data.checkNumber].filter(Boolean).join(' / ')))
    + part('rate', value(bigger(full, { x: 112, y: 114, w: 18, size: 10 }, 11), data.exchangeRate ? data.exchangeRate.toFixed(4) : ''))];
}

export function buildPrintDocument(pages: string[], settings: FormSettings, title: string, canvas: { width: number; height: number } = CANVAS): string {
  const scaleX = settings.widthMm / canvas.width;
  const scaleY = settings.heightMm / canvas.height;
  const turn = settings.rotation ?? (settings.rotate180 ? 180 : 0);
  const quarter = turn === 90 || turn === 270;
  const fullH = settings.pageHeightMm && settings.pageHeightMm > settings.heightMm ? settings.pageHeightMm : settings.heightMm;
  const pageW = quarter ? fullH : settings.widthMm;
  const pageH = quarter ? settings.widthMm : fullH;
  const turnCss = turn === 90 ? `transform: translateX(${fullH}mm) rotate(90deg); transform-origin: top left;` : turn === 270 ? `transform: translateY(${settings.widthMm}mm) rotate(270deg); transform-origin: top left;` : turn === 180 ? 'transform: rotate(180deg); transform-origin: 50% 50%;' : '';
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
@page { ${settings.freePaper ? '' : `size: ${pageW}mm ${pageH}mm; `}margin: 0; }
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body { background: #fff; color: #111; font-family: Helvetica, Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.page { position: relative; width: ${pageW}mm; height: ${pageH}mm; overflow: hidden; break-after: page; }
.turn { position: absolute; left: 0; top: 0; width: ${settings.widthMm}mm; height: ${fullH}mm; ${turnCss} }
.page:last-child { break-after: auto; }
.sheet { position: absolute; left: ${settings.offsetXMm}mm; top: ${settings.offsetYMm + (settings.slot ? settings.heightMm : 0)}mm; width: ${canvas.width}mm; height: ${canvas.height}mm; transform: scale(${scaleX}, ${scaleY}); transform-origin: top left; }
.sheet > * { position: absolute; white-space: nowrap; line-height: 1.15; }
</style></head><body>${pages.map((page) => `<section class="page"><div class="turn"><div class="sheet">${page}</div></div></section>`).join('')}</body></html>`;
}

export interface NoteFormData {
  kind: 'credit' | 'debit';
  number: string;
  customer: string;
  address: string;
  phone: string;
  issueDate: string;
  invoiceNumber: string;
  invoiceDate: string;
  currency: string;
  lines: Array<{ description: string; quantity: number; unitPrice: number; total: number }>;
}

const NOTE_LINES_PER_PAGE = 9;

/** Nota de crédito o de débito de DINICO: datos del cliente, factura que afecta y detalle con cantidad, precio y valor. */
export function buildNotePages(data: NoteFormData, full: boolean, settings: FormSettings, logo: string): string[] {
  const credit = data.kind === 'credit';
  const pages: NoteFormData['lines'][] = [];
  for (let i = 0; i < Math.max(1, data.lines.length); i += NOTE_LINES_PER_PAGE) pages.push(data.lines.slice(i, i + NOTE_LINES_PER_PAGE));
  return pages.map((lines, index) => {
    const last = index === pages.length - 1;
    let fixed = '';
    if (full || settings.guide) {
      fixed = watermark(logo)
        + `<img src="${logo}" alt="DINICO" style="left:15mm;top:6mm;width:55mm">`
        + label({ x: 15, y: 21.5, w: 55, size: 10, align: 'center' }, COMPANY.slogan)
        + label({ x: 15, y: 27, size: 9.5 }, COMPANY.ruc)
        + label({ x: 78, y: 6, w: 100, size: 11.5, bold: true, align: 'center' }, 'Ventas de Combustible')
        + ['Dirección: Carretera nueva a león km9,', 'entrada a Mostastepe 300 mts, al sur,', 'Teléfono: (505) 7654-7548'].map((text, i) => label({ x: 78, y: 11.5 + i * 4, w: 100, size: 8.5, align: 'center' }, text)).join('')
        + label({ x: 78, y: 27, w: 70, size: 13, bold: true, align: 'center' }, credit ? 'NOTA DE CREDITO' : 'NOTA DE DEBITO')
        + label({ x: 172, y: 28, size: 11, bold: true }, 'Nº')
        + rect(15, 36, 211, 24, 3) + line(15, 41.5, 211)
        + label({ x: 15, y: 36.6, w: 211, size: 9.5, bold: true, align: 'center' }, 'DATOS DEL CLIENTE')
        + label({ x: 18, y: 43, size: 8.5 }, 'Nombre o Razon social:') + line(55, 47, 66)
        + label({ x: 18, y: 49, size: 8.5 }, 'Dirección:') + line(36, 53, 85)
        + label({ x: 18, y: 55, size: 8.5 }, 'Teléfono:') + line(33, 59, 88)
        + label({ x: 125, y: 43, size: 8.5 }, 'Fecha de elaboración') + line(158, 47, 65)
        + label({ x: 125, y: 49, size: 8.5 }, 'Numero de factura') + line(152, 53, 71)
        + label({ x: 125, y: 55, size: 8.5 }, 'Fecha de factura') + line(149, 59, 74)
        + label({ x: 15, y: 62, w: 211, size: 9.5, align: 'center' }, `Sirvase tomar nota de los siguientes ${credit ? 'abonos' : 'cargo'} hechos a su preciable cuenta`)
        + rect(15, 68, 211, 52, 3) + line(15, 74.5, 211) + column(150, 68, 52) + column(175, 68, 52) + column(200, 68, 52)
        + label({ x: 15, y: 69.3, w: 135, size: 8.5, bold: true, align: 'center' }, 'DESCRIPCIÓN')
        + label({ x: 150, y: 69.3, w: 25, size: 8.5, bold: true, align: 'center' }, 'CANTIDAD')
        + label({ x: 175, y: 69.3, w: 25, size: 8.5, bold: true, align: 'center' }, 'P.UNITARIO')
        + label({ x: 200, y: 69.3, w: 26, size: 8.5, bold: true, align: 'center' }, 'VALOR TOTAL')
        + line(20, 131, 50) + label({ x: 20, y: 132, w: 50, size: 8, align: 'center' }, 'REVISADO')
        + line(95, 131, 50) + label({ x: 95, y: 132, w: 50, size: 8, align: 'center' }, 'AUTORIZADO')
        + line(170, 131, 50) + label({ x: 170, y: 132, w: 50, size: 8, align: 'center' }, 'ELABORADO');
    }
    const rows = lines.map((row, i) => {
      const y = 76 + i * 4.9;
      return at({ x: 17, y, w: 131 }, escapeHtml(row.description), 'overflow:hidden;text-overflow:ellipsis;')
        + value({ x: 150, y, w: 23, align: 'right' }, formatNumber(row.quantity))
        + value({ x: 175, y, w: 23, align: 'right' }, formatNumber(row.unitPrice))
        + value({ x: 200, y, w: 24, align: 'right' }, formatNumber(row.total));
    }).join('');
    /** Marca el dato para arrastrarlo y le aplica lo que se haya movido (solo sobre el formulario preimpreso). */
    const part = (key: string, html: string) => {
      const move = full ? undefined : settings.noteAdjust?.[key];
      return html.replace(/<div style="left:(-?[\d.]+)mm;top:(-?[\d.]+)mm;/g, (_match, x, y) => `<div data-part="${key}" style="left:${Number(x) + (Number(move?.x) || 0)}mm;top:${Number(y) + (Number(move?.y) || 0)}mm;`);
    };
    const total = last
      ? at({ x: 150, y: 121.8, w: 74, size: 10, bold: true, align: 'right' }, escapeHtml(`Total ${symbol(data.currency)} ${formatNumber(data.lines.reduce((sum, row) => sum + row.total, 0))}`))
      : value({ x: 150, y: 121.8, w: 74, align: 'right' }, 'Continúa…');
    return fixed
      + (full ? at({ x: 178, y: 28, w: 46, size: 11, bold: true }, escapeHtml(data.number), 'color:#b42318;') : '')
      + part('customer', value({ x: 56, y: 42.8, w: 68, size: 9 }, data.customer))
      + part('address', value({ x: 37, y: 48.8, w: 86, size: 8.5 }, data.address))
      + part('phone', value({ x: 34, y: 54.8, w: 86, size: 8.5 }, data.phone))
      + part('issueDate', value({ x: 160, y: 42.8, w: 64, size: 9 }, shortDate(data.issueDate)))
      + part('invoiceNumber', value({ x: 154, y: 48.8, w: 70, size: 9 }, data.invoiceNumber))
      + part('invoiceDate', value({ x: 151, y: 54.8, w: 72, size: 9 }, shortDate(data.invoiceDate)))
      + part('rows', rows)
      + part('total', total);
  });
}

/** Hoja de prueba de orientación: marco, flecha hacia ARRIBA y medidas, para ver cómo toma el papel la impresora sin gastar un formulario. */
export function buildTestSheet(widthMm: number, heightMm: number): string {
  const w = widthMm, h = heightMm;
  return rect(2, 2, w - 4, h - 4, 3)
    + label({ x: 0, y: 6, w, size: 16, bold: true, align: 'center' }, 'ARRIBA  ▲')
    + label({ x: 6, y: h / 2 - 4, size: 11, bold: true }, 'IZQUIERDA ◄')
    + label({ x: w - 46, y: h / 2 - 4, w: 40, size: 11, bold: true, align: 'right' }, 'DERECHA ►')
    + label({ x: 0, y: h - 14, w, size: 10, align: 'center' }, 'ABAJO ▼  ·  Hoja ' + w + ' × ' + h + ' mm')
    + label({ x: 0, y: h / 2 + 8, w, size: 9, align: 'center' }, 'Si lees esto derecho y la flecha ARRIBA queda arriba, el giro es el correcto.');
}
