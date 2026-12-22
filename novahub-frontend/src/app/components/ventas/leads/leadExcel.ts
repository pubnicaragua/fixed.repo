import { SOURCE_LABEL, STAGES, type LeadInput, type LeadRow, type LeadSource } from '../../../services/business-leads.service';
import { SOURCE_WORDS, parseMoney, plain } from './leadUtils';

export const TEMPLATE_SHEET = 'Leads';
const CURRENCIES = ['USD', 'NIO', 'EUR'];
/** Cómo se escribe cada moneda en la práctica (sin acentos y en minúsculas). */
const CURRENCY_WORDS: Record<string, string> = {
  usd: 'USD', 'us$': 'USD', 'u$s': 'USD', $: 'USD', dolar: 'USD', dolares: 'USD', dollar: 'USD', dollars: 'USD',
  nio: 'NIO', 'c$': 'NIO', cordoba: 'NIO', cordobas: 'NIO',
  eur: 'EUR', '€': 'EUR', euro: 'EUR', euros: 'EUR',
};

/** Una sola definición de columnas para la plantilla, la exportación y la lectura del archivo. */
const COLUMNS: Array<{ field: keyof LeadInput; header: string; width: number; help: string }> = [
  { field: 'company', header: 'Empresa *', width: 30, help: 'Obligatorio. Nombre de la empresa o del prospecto.' },
  { field: 'contactName', header: 'Contacto', width: 24, help: 'Persona con quien se habla.' },
  { field: 'contactRole', header: 'Cargo', width: 20, help: 'Puesto de esa persona.' },
  { field: 'phone', header: 'Teléfono', width: 16, help: 'Teléfono o WhatsApp.' },
  { field: 'email', header: 'Correo', width: 28, help: 'Correo válido, o vacío.' },
  { field: 'country', header: 'País', width: 16, help: '' },
  { field: 'businessLine', header: 'Línea de negocio', width: 22, help: 'Lo que le podemos vender.' },
  { field: 'industry', header: 'Giro del negocio', width: 22, help: 'A qué se dedica.' },
  { field: 'website', header: 'Sitio o red social', width: 28, help: '' },
  { field: 'source', header: 'Origen', width: 18, help: 'Elegir de la lista. Vacío: Otro.' },
  { field: 'stage', header: 'Etapa', width: 18, help: 'Elegir de la lista. Vacío: la primera etapa.' },
  { field: 'estimatedValue', header: 'Valor estimado', width: 16, help: 'Solo el número.' },
  { field: 'currency', header: 'Moneda', width: 10, help: 'USD, NIO o EUR. Vacío: USD.' },
  { field: 'probability', header: 'Probabilidad %', width: 15, help: 'Entero de 0 a 100. Vacío: según la etapa.' },
  { field: 'nextAction', header: 'Siguiente paso', width: 30, help: '' },
  { field: 'nextActionAt', header: 'Fecha siguiente paso', width: 20, help: 'dd/mm/aaaa' },
  { field: 'expectedCloseDate', header: 'Cierre estimado', width: 18, help: 'dd/mm/aaaa' },
  { field: 'strategy', header: 'Estrategia', width: 40, help: 'Notas de cómo entrarle.' },
];

const DATE_FIELDS: Array<keyof LeadInput> = ['nextActionAt', 'expectedCloseDate'];

const download = (buffer: BlobPart, name: string) => {
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const cellValue = (lead: LeadRow, field: keyof LeadInput): string | number | Date | null => {
  const value = (lead as unknown as Record<string, unknown>)[field];
  if (value === null || value === undefined || value === '') return null;
  if (field === 'source') return SOURCE_LABEL[value as LeadSource] ?? String(value);
  if (field === 'stage') return STAGES.find((stage) => stage.id === value)?.label ?? String(value);
  if (DATE_FIELDS.includes(field)) return new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  return value as string | number;
};

/** Sin filas genera la plantilla en blanco; con filas exporta los leads con las mismas columnas. */
export async function buildLeadsWorkbook(leads: LeadRow[] = []) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(TEMPLATE_SHEET, { views: [{ state: 'frozen', xSplit: 1, ySplit: 1 }] });
  sheet.columns = COLUMNS.map((column) => ({ header: column.header, width: column.width }));
  const header = sheet.getRow(1);
  header.font = { name: 'Arial', bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00402F' } };
  header.alignment = { vertical: 'middle' };
  header.height = 22;
  leads.forEach((lead) => sheet.addRow(COLUMNS.map((column) => cellValue(lead, column.field))));

  const lists: Partial<Record<keyof LeadInput, string[]>> = { source: Object.values(SOURCE_LABEL), stage: STAGES.map((stage) => stage.label), currency: CURRENCIES };
  const lastRow = Math.max(1001, leads.length + 1);
  COLUMNS.forEach((column, index) => {
    const excelColumn = sheet.getColumn(index + 1);
    excelColumn.font = { name: 'Arial' };
    // El teléfono como texto para que Excel no le quite ceros ni lo convierta en número.
    if (column.field === 'phone') excelColumn.numFmt = '@';
    if (column.field === 'estimatedValue') excelColumn.numFmt = '#,##0.00';
    if (DATE_FIELDS.includes(column.field)) excelColumn.numFmt = 'dd/mm/yyyy';
    const options = lists[column.field];
    if (!options) return;
    for (let row = 2; row <= lastRow; row += 1) {
      sheet.getCell(row, index + 1).dataValidation = { type: 'list', allowBlank: true, formulae: [`"${options.join(',')}"`] };
    }
  });
  header.font = { name: 'Arial', bold: true, color: { argb: 'FFFFFFFF' } };

  const guide = workbook.addWorksheet('Instrucciones');
  guide.columns = [{ header: 'Columna', width: 24 }, { header: 'Cómo llenarla', width: 60 }, { header: 'Ejemplo', width: 34 }];
  const example: Partial<Record<keyof LeadInput, string>> = {
    company: 'Ferretería El Norte', contactName: 'Ana López', contactRole: 'Gerente', phone: '8888-0000', email: 'ana@ejemplo.com', country: 'Nicaragua', businessLine: 'Páginas web', industry: 'Ferretería',
    source: SOURCE_LABEL.REFERRAL, stage: STAGES[0]?.label, estimatedValue: '1200', currency: 'USD', probability: '40', nextAction: 'Enviar propuesta', nextActionAt: '15/01/2027',
  };
  COLUMNS.forEach((column) => guide.addRow([column.header, column.help, example[column.field] ?? '']));
  guide.addRow([]);
  guide.addRow(['Importante', 'Llena solo la hoja «Leads», sin cambiar los encabezados. Los ejemplos de esta hoja no se cargan.']);
  guide.eachRow((row) => { row.font = { name: 'Arial' }; row.alignment = { wrapText: true, vertical: 'top' }; });
  guide.getRow(1).font = { name: 'Arial', bold: true };
  return workbook;
}

export async function downloadLeadsWorkbook(leads: LeadRow[] = []) {
  const workbook = await buildLeadsWorkbook(leads);
  download(await workbook.xlsx.writeBuffer(), leads.length ? 'leads.xlsx' : 'plantilla-leads.xlsx');
}

export interface SheetLead { row: number; lead: LeadInput; problems: string[] }

/** Columnas de la vista previa: las de la plantilla que traen algún dato, con el texto tal como se entiende. */
export function previewColumns(items: SheetLead[]) {
  return COLUMNS.filter((column) => column.field === 'company' || items.some((item) => (item.lead as Record<string, unknown>)[column.field] !== undefined)).map((column) => ({
    header: column.header.replace(' *', ''),
    text: (lead: LeadInput): string => {
      const value = (lead as Record<string, unknown>)[column.field];
      if (value === undefined || value === null) return '';
      if (column.field === 'source') return SOURCE_LABEL[value as LeadSource] ?? String(value);
      if (column.field === 'stage') return STAGES.find((stage) => stage.id === value)?.label ?? String(value);
      if (DATE_FIELDS.includes(column.field)) return String(value).split('-').reverse().join('/');
      return String(value);
    },
  }));
}

const headerKey = (value: unknown) => plain(String(value ?? '').replace(/[*%]/g, ''));

/** Fecha como aaaa-mm-dd a partir de una celda de fecha o de texto dd/mm/aaaa. */
const toDate = (value: unknown): string | null => {
  if (value instanceof Date) {
    // El lector de Excel puede entregar la medianoche corrida unos segundos: se corre medio día antes de recortar.
    const shifted = new Date(value.getTime() + 12 * 3600 * 1000);
    return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, '0')}-${String(shifted.getDate()).padStart(2, '0')}`;
  }
  const text = String(value).trim();
  const local = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  const iso = local ? `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}` : text;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
};

/** Convierte las filas de la hoja en leads y señala, por fila de Excel, lo que impide cargarla. */
export function readLeadRows(rows: unknown[][]): SheetLead[] {
  const fields = (rows[0] ?? []).map((cell) => COLUMNS.find((column) => headerKey(column.header) === headerKey(cell))?.field);
  if (!fields.includes('company')) throw new Error('El archivo no tiene la columna «Empresa». Usa la plantilla descargada.');
  const result: SheetLead[] = [];
  rows.slice(1).forEach((cells, index) => {
    if (!cells.some((cell) => String(cell ?? '').trim())) return;
    const lead: Record<string, unknown> = {};
    const problems: string[] = [];
    fields.forEach((field, position) => {
      const raw = cells[position];
      const text = String(raw ?? '').trim();
      if (!field || !text) return;
      if (field === 'estimatedValue') {
        const money = typeof raw === 'number' ? { amount: raw, currency: undefined } : parseMoney(text);
        if (money.amount === null || money.amount < 0 || !/\d/.test(text)) problems.push('El valor estimado no es un número.');
        else lead.estimatedValue = money.amount;
        if (money.currency && !lead.currency) lead.currency = money.currency;
      } else if (field === 'probability') {
        const number = Number(text.replace('%', ''));
        // Una celda con formato de porcentaje llega como fracción (40 % = 0.4).
        const percent = typeof raw === 'number' && raw > 0 && raw < 1 ? Math.round(raw * 100) : number;
        if (!Number.isInteger(percent) || percent < 0 || percent > 100) problems.push('La probabilidad debe ser un entero de 0 a 100.');
        else lead.probability = percent;
      } else if (field === 'source') {
        const match = (Object.keys(SOURCE_LABEL) as LeadSource[]).find((key) => plain(SOURCE_LABEL[key]) === plain(text));
        lead.source = match ?? SOURCE_WORDS[plain(text)] ?? 'OTHER';
      } else if (field === 'stage') {
        const stage = STAGES.find((item) => plain(item.label) === plain(text) || plain(item.id) === plain(text));
        if (!stage) problems.push(`Etapa desconocida: «${text}».`);
        else lead.stage = stage.id;
      } else if (field === 'currency') {
        const currency = CURRENCY_WORDS[plain(text).replace(/\.$/, '')];
        if (!currency) problems.push(`Moneda desconocida: «${text}». Usa USD, NIO o EUR.`);
        else lead.currency = currency;
      } else if (DATE_FIELDS.includes(field)) {
        const date = toDate(raw);
        if (!date) problems.push('Fecha no válida (usa dd/mm/aaaa).');
        else lead[field] = date;
      } else {
        if (field === 'email' && !/^\S+@\S+\.\S+$/.test(text)) problems.push('El correo no es válido.');
        lead[field] = text;
      }
    });
    if (!lead.company) problems.unshift('Falta la empresa.');
    result.push({ row: index + 2, lead: lead as LeadInput, problems });
  });
  return result;
}
