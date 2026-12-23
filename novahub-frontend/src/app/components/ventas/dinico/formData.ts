import { displayReceiptNumber } from '../../../utils/receiptNumber';
import type { Invoice, PaymentReceived } from '../../../types';
import { methodGroup, type InvoiceFormData, type NoteFormData, type ReceiptFormData } from './officialForms';
import { formatCurrencyAmount } from '../../../utils/currency';
import { isReceiptAdvance, receiptApplications, receiptDocumentSettled, receiptInvoice, receiptInvoiceId } from '../../../utils/paymentReceiptDocuments';

const dateOnly = (value: unknown) => String(value || '').slice(0, 10);

/** Las líneas no guardan unidad de medida: el combustible se factura en galones y es lo único que se rotula. */
export function unitAbbreviation(description: string) {
  return /di[eé]sel|gasolina|b[uú]nker|combustible/i.test(description) ? 'Glns' : '';
}
const round = (value: number) => Math.round(value * 100) / 100;

export function invoiceFormData(invoice: Invoice, customerName: string): InvoiceFormData {
  const lines = (invoice.items || []).map((item) => ({
    quantity: Number(item.quantity) || 0,
    description: item.description || '',
    // Sin IVA y con el descuento aplicado, igual que la columna SUB-TOTAL del formulario.
    unit: unitAbbreviation(item.description || ''),
    unitPrice: Number(item.unitPrice) || 0,
    subtotal: round((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0) - (Number(item.discount) || 0)),
  }));
  const extras = [
    ...(invoice.extraCharges?.length ? invoice.extraCharges : Number(invoice.extraCostAmount) ? [{ description: invoice.extraCostDescription, amount: invoice.extraCostAmount }] : []),
    ...(Number(invoice.deliveryAmount) ? [{ description: invoice.deliveryDescription || 'Entrega', amount: invoice.deliveryAmount }] : []),
  ].map((extra) => ({ quantity: 1, unit: '', description: extra.description || 'Cargo adicional', unitPrice: Number(extra.amount) || 0, subtotal: Number(extra.amount) || 0 }));
  return {
    number: invoice.number || 'Sin número',
    customer: customerName,
    issueDate: dateOnly(invoice.date),
    // Manda la fecha pactada; el límite de plazo del cliente solo si la factura no tiene fecha.
    paymentDate: dateOnly(invoice.dueDate || invoice.creditTermDeadline),
    isCredit: String(invoice.status).toUpperCase() === 'CREDIT' || /CREDIT|CR[EÉ]DITO/i.test(String(invoice.paymentMethod || '')),
    currency: invoice.currency,
    lines: [...lines, ...extras],
    subtotal: Number(invoice.subtotal) || 0,
    tax: Number(invoice.taxAmount) || 0,
    total: Number(invoice.total) || 0,
    remission: Array.isArray((invoice as any).remisionNumbers) ? (invoice as any).remisionNumbers.filter(Boolean).join(', ') : undefined,
  };
}

/** Nota de crédito o de débito. La fecha de la factura se pasa aparte porque el documento solo trae su número. */
export function noteFormData(kind: NoteFormData['kind'], note: { number: string; date: string; currency: string; invoice?: { number?: string } | null; items?: Array<{ description: string; quantity: number; unitPrice: number; total: number }> }, customer: { name?: string; address?: string; phone?: string } | undefined, invoiceDate?: string): NoteFormData {
  return {
    kind,
    number: note.number,
    customer: customer?.name || '',
    address: customer?.address || '',
    phone: customer?.phone || '',
    issueDate: dateOnly(note.date),
    invoiceNumber: note.invoice?.number || '',
    invoiceDate: dateOnly(invoiceDate),
    currency: note.currency,
    lines: (note.items || []).map((item) => ({ description: item.description || '', quantity: Number(item.quantity) || 0, unitPrice: Number(item.unitPrice) || 0, total: Number(item.total) || 0 })),
  };
}

/**
 * CANCELA FACTURA cuando el pago salda la factura completa; ABONA A FACTURA cuando es parcial;
 * ANTICIPA cuando lo que sobra queda a favor del cliente.
 */
/** En el recibo se imprime solo el número de la factura (25963), sin el prefijo largo de la serie (FAC-CASA-MAT-). */
export function shortInvoiceNumber(value?: string | null) {
  const text = String(value || '').trim();
  return /(\d+)$/.exec(text)?.[1] || text;
}

/** Orden de un cobro: por momento de registro (lo que dejó la factura en cero es lo último registrado) y, sin él, por fecha y número de recibo. */
const receiptOrder = (row: PaymentReceived) => `${row.createdAt ? new Date(row.createdAt).toISOString() : dateOnly(row.date)}|${String(Number(String(row.number || '').replace(/-\d{1,2}$/, '').replace(/\D/g, '')) || 0).padStart(12, '0')}`;
const invoiceIdOf = (row: PaymentReceived) => receiptInvoiceId(row) || row.creditNoteId;

/**
 * CANCELA es el cobro que dejó la factura en cero: la factura ya no debe nada y no hay otro cobro posterior.
 * No importa si el monto es menor que la factura (el último abono también cancela).
 */
export function receiptConcept(payment: PaymentReceived, invoiceNumber?: string | null, history: PaymentReceived[] = []) {
  const target = invoiceIdOf(payment);
  if (payment.debitNoteNumber) return `${receiptDocumentSettled(payment) ? 'CANCELA' : 'ABONA A'} NOTA DE DÉBITO ${payment.debitNoteNumber}`.toUpperCase();
  const creditNumber = !invoiceNumber ? payment.creditNote?.number : undefined;
  if (!invoiceNumber && !creditNumber) return /^Anticipo/i.test(String(payment.notes || '')) ? 'ANTICIPA A CUENTA DEL CLIENTE' : 'ABONA A CUENTA';
  const superseded = history.some((other) => other.id !== payment.id && other.isActive !== false && Number(other.amount) > 0
    && target && invoiceIdOf(other) === target && receiptOrder(other) > receiptOrder(payment));
  const settles = typeof payment.settlesInvoice === 'boolean' ? payment.settlesInvoice : receiptDocumentSettled(payment) && !superseded;
  if (creditNumber) return `${settles ? 'CANCELA' : 'ABONA AL'} CRÉDITO ${creditNumber}`.toUpperCase();
  return `${settles ? 'CANCELA' : 'ABONA A'} FACTURA ${shortInvoiceNumber(invoiceNumber)}`;
}

const isWithholdingRow = (row: PaymentReceived) => String(row.method || '').toUpperCase() === 'WITHHOLDING';
/** Cupón, nota de crédito o anticipo usado para pagar: no es dinero recibido ahora y no sale en el recibo oficial. */
const isFavorRow = (row: PaymentReceived) => String(row.method || '').toUpperCase() === 'CUSTOMER_BALANCE';
/** Filas de dinero; si todo el cobro fue con saldo a favor se dejan como están, para no imprimir un recibo vacío. */
const withoutFavor = (rows: PaymentReceived[]) => {
  const money = rows.filter((row) => !isFavorRow(row));
  return money.length ? money : rows;
};

/**
 * «Con retención DGI de 2% = C$ 28,080.00 · Retención IMI de 1% = C$ 14,040.00»: lo que el cliente retuvo, por tipo
 * (DGI o IMI; una línea sin tipo es DGI). No es dinero recibido y no suma al recibo.
 */
export function withholdingNote(rows: PaymentReceived[], currency: string) {
  const held = rows.filter((row) => row.isActive !== false && isWithholdingRow(row) && Number(row.amount) > 0);
  if (!held.length) return '';
  const segments = (['DGI', 'IMI'] as const).map((kind) => {
    const ofKind = held.filter((row) => (String(row.withholdingKind || '').toUpperCase() === 'IMI' ? 'IMI' : 'DGI') === kind);
    if (!ofKind.length) return '';
    const total = Math.round(ofKind.reduce((sum, row) => sum + (Number(row.amount) || 0), 0) * 100) / 100;
    const percents = [...new Set(ofKind.map((row) => Number(row.withholdingPercent) || 0).filter((value) => value > 0).map((value) => String(Number(value.toFixed(4)))))];
    return `${kind}${percents.length ? ` de ${percents.join(' / ')}%` : ''} = ${formatCurrencyAmount(total, currency || 'NIO')}`;
  }).filter(Boolean);
  return segments.map((segment, index) => (index === 0 ? `Con retención ${segment}` : `Retención ${segment}`)).join(' · ');
}

/** Moneda, forma de pago, banco y referencia de las filas de dinero. */
function receiptMeans(money: PaymentReceived[], baseCurrency: string) {
  const data = receiptFormData({ ...money[0], payments: money } as PaymentReceived, '', baseCurrency);
  const { currency, method, methods, bankName, bankAccountIds, reference, checkNumber } = data;
  return { currency, method, methods, bankName, bankAccountIds, reference, checkNumber };
}

export function receiptFormData(payment: PaymentReceived, customerName: string, baseCurrency: string, history: PaymentReceived[] = []): ReceiptFormData {
  const invoiceNumber = receiptInvoice(payment)?.number || payment.invoiceNumber;
  const rate = Number(payment.exchangeRate) || 0;
  // Un pago mixto llega agrupado: cada línea trae su método, banco y referencia.
  const allActive = (payment.payments || []).filter((row) => row.isActive !== false);
  // La retención no es una forma de pago: se imprime aparte, en el concepto.
  const active = withoutFavor(allActive.filter((row) => !isWithholdingRow(row)));
  const rows = active.length ? active : [payment];
  const summed = allActive.length > active.length && active.length > 0 && new Set(active.map((row) => row.currency)).size === 1;
  const received = summed
    ? Math.round(active.reduce((sum, row) => sum + (Number(row.amount) || 0), 0) * 100) / 100
    : Number(payment.amount) || 0;
  const receivedCurrency = (summed ? active[0].currency : payment.currency) || baseCurrency;
  const join = (values: Array<string | null | undefined>) => [...new Set(values.map((text) => String(text || '').trim()).filter(Boolean))].join(' / ');
  // En efectivo no se imprime banco ni número; el número del cheque va en su propia casilla.
  const banked = rows.filter((row) => methodGroup(String(row.method)) !== 'CASH');
  return {
    number: displayReceiptNumber(payment.number),
    customer: customerName,
    date: dateOnly(payment.date),
    amount: received,
    currency: receivedCurrency,
    exchangeRate: rate > 1 ? rate : null,
    concept: receiptConcept(payment, invoiceNumber, history),
    withholdingNote: withholdingNote(allActive, payment.currency || baseCurrency),
    method: String((isFavorRow(payment) ? rows[0].method : payment.method) || ''),
    methods: rows.map((row) => String(row.method || '')),
    bankName: join(banked.map((row) => String(row.bankAccount?.bankName || ''))),
    bankAccountIds: banked.map((row) => String(row.bankAccountId || '')).filter(Boolean),
    reference: join(banked.filter((row) => methodGroup(String(row.method)) !== 'CHECK').map((row) => row.reference)),
    checkNumber: join(rows.filter((row) => methodGroup(String(row.method)) === 'CHECK').map((row) => row.reference)),
  };
}

const MULTI_NOTE = /^(?:Anticipo del pago|Pago) a varias facturas \(([^)]*)\)/;

/**
 * Recibo único de un pago que cubrió varias facturas: suma los cobros hermanos (mismas facturas, cliente, fecha y referencia)
 * y dice qué hizo con cada una: CANCELA las que salda, ABONA a las que paga en parte y ANTICIPA lo que queda a favor.
 * Con una sola factura devuelve el recibo normal.
 */
export function groupedReceiptData(payment: PaymentReceived, all: PaymentReceived[], customerName: string, baseCurrency: string): ReceiptFormData {
  const single = receiptFormData(payment, customerName, baseCurrency, all);
  // Recibo único ya armado por la lista: cada factura dice si la cancela o la abona según haya quedado pagada.
  const listed = payment.receiptInvoices;
  if (listed) {
    const named = (verb: string) => listed.filter((item) => item.kind === 'INVOICE' && item.concept === verb).map((item) => shortInvoiceNumber(item.number));
    const cancels = named('CANCELA');
    const pays = named('ABONA');
    const advance = Number(payment.receiptAdvance) || 0;
    const parts = [
      cancels.length ? `CANCELA FACTURA${cancels.length > 1 ? 'S' : ''} ${cancels.join(', ')}` : '',
      pays.length ? `ABONA A FACTURA${pays.length > 1 ? 'S' : ''} ${pays.join(', ')}` : '',
      ...listed.filter((item) => item.kind === 'CREDIT').map((item) => `${item.concept === 'CANCELA' ? 'CANCELA' : 'ABONA AL'} CRÉDITO ${item.number}`),
      ...listed.filter((item) => item.kind === 'DEBIT_NOTE').map((item) => `${item.concept === 'CANCELA' ? 'CANCELA' : 'ABONA A'} NOTA DE DÉBITO ${item.number}`),
      advance > 0 ? `ANTICIPA ${formatCurrencyAmount(advance, single.currency || 'NIO')} A FAVOR DEL CLIENTE` : '',
    ].filter(Boolean);
    return { ...single, concept: parts.join(' · ') || single.concept };
  }
  const match = MULTI_NOTE.exec(String(payment.notes || ''));
  if (!match && !payment.receiptGroupId) return single;
  const day = dateOnly(payment.date);
  const siblings = all.filter((row) => row.isActive !== false && (payment.receiptGroupId ? row.receiptGroupId === payment.receiptGroupId :
    MULTI_NOTE.exec(String(row.notes || ''))?.[1] === match?.[1] && dateOnly(row.date) === day && String(row.reference || '') === String(payment.reference || '') && row.customerId === payment.customerId));
  const allRows = siblings.some((row) => row.id === payment.id) ? siblings : [payment, ...siblings];
  const flat = [...new Map(allRows.flatMap((row) => (row.payments?.length ? row.payments : [row])).filter((row) => row.isActive !== false).map((row) => [row.id, row])).values()];
  const rows = flat.filter((row) => !isWithholdingRow(row));
  const money = withoutFavor(rows);
  if (rows.length < 2) return single;
  const applications = receiptApplications(rows, (row) => receiptConcept(row, receiptInvoice(row)?.number || row.invoiceNumber, all).startsWith('CANCELA') ? 'CANCELA' : 'ABONA');
  const advances = rows.filter(isReceiptAdvance);
  const settledNumbers = applications.filter((item) => item.kind === 'INVOICE' && item.concept === 'CANCELA').map((item) => item.number);
  const partialNumbers = applications.filter((item) => item.kind === 'INVOICE' && item.concept === 'ABONA').map((item) => item.number);
  const advanceTotal = Math.round(advances.reduce((sum, row) => sum + (Number(row.amount) || 0), 0) * 100) / 100;
  const parts = [
    settledNumbers.length ? `CANCELA FACTURA${settledNumbers.length > 1 ? 'S' : ''} ${settledNumbers.map(shortInvoiceNumber).join(', ')}` : '',
    partialNumbers.length ? `ABONA A FACTURA${partialNumbers.length > 1 ? 'S' : ''} ${partialNumbers.map(shortInvoiceNumber).join(', ')}` : '',
    ...applications.filter((item) => item.kind === 'CREDIT').map((item) => `${item.concept === 'CANCELA' ? 'CANCELA' : 'ABONA AL'} CRÉDITO ${item.number}`),
    ...applications.filter((item) => item.kind === 'DEBIT_NOTE').map((item) => `${item.concept === 'CANCELA' ? 'CANCELA' : 'ABONA A'} NOTA DE DÉBITO ${item.number}`),
    advanceTotal > 0 ? `ANTICIPA ${formatCurrencyAmount(advanceTotal, single.currency || 'NIO')} A FAVOR DEL CLIENTE` : '',
  ].filter(Boolean);
  const concept = parts.join(' · ') || single.concept;
  const note = withholdingNote(flat, single.currency || 'NIO') || single.withholdingNote;
  return { ...single, withholdingNote: note, number: displayReceiptNumber(rows.map((row) => row.number).sort()[0]) || single.number, amount: Math.round(money.reduce((sum, row) => sum + (Number(row.amount) || 0), 0) * 100) / 100, concept, ...(money.length < rows.length ? receiptMeans(money, baseCurrency) : {}) };
}
