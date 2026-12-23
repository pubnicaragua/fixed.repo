import type { PaymentReceived } from '../types';
import { getCurrencyDecimalPlaces } from './currency';

export const receiptInvoice = (payment: PaymentReceived) => payment.invoice || payment.creditNote?.invoice;

export const receiptDocumentNumber = (payment: PaymentReceived) =>
  receiptInvoice(payment)?.number || payment.invoiceNumber || payment.creditNote?.number || payment.debitNoteNumber || undefined;

export const receiptInvoiceId = (payment: PaymentReceived) =>
  payment.invoiceId || payment.invoice?.id || payment.creditNote?.invoiceId || payment.creditNote?.invoice?.id;

/** A credit against an invoice still applies to that invoice. */
export function receiptDocumentKind(payment: PaymentReceived): 'INVOICE' | 'CREDIT' | 'DEBIT_NOTE' {
  if (payment.debitNoteNumber) return 'DEBIT_NOTE';
  return receiptInvoice(payment)?.number || payment.invoiceNumber ? 'INVOICE' : 'CREDIT';
}

export const isReceiptAdvance = (payment: PaymentReceived) =>
  !payment.invoiceId && !payment.creditNoteId && !receiptDocumentNumber(payment) && payment.balanceApplicationType !== 'GENERAL_BALANCE';

export const receiptDocumentSettled = (payment: PaymentReceived) => {
  if (payment.debitNoteNumber) return payment.debitNoteSettled !== false;
  if (typeof payment.settlesInvoice === 'boolean') return payment.settlesInvoice;
  const document = receiptInvoice(payment) || payment.creditNote;
  return Boolean(document && (String(document.status || '').toUpperCase() === 'PAID' || (document.balance != null && Number(document.balance) <= 0.005)));
};

export function receiptApplications(rows: PaymentReceived[], conceptOf: (payment: PaymentReceived) => 'CANCELA' | 'ABONA' | 'ANTICIPA', amountOf: (payment: PaymentReceived) => number = (payment) => Number(payment.amount || 0)) {
  const applications = new Map<string, NonNullable<PaymentReceived['receiptInvoices']>[number]>();
  for (const row of rows) {
    const number = receiptDocumentNumber(row);
    if (!number) continue;
    const kind = receiptDocumentKind(row);
    const key = `${kind}:${number}`;
    const concept = conceptOf(row) === 'CANCELA' ? 'CANCELA' : 'ABONA';
    const application = applications.get(key) || { number, kind, concept, amount: 0, remissions: [], paymentIds: [] };
    application.amount += amountOf(row);
    if (concept === 'CANCELA') application.concept = 'CANCELA';
    application.remissions = [...new Set([...application.remissions, ...(row.remisionNumbers || []).filter(Boolean)])];
    application.paymentIds.push(row.id);
    applications.set(key, application);
  }
  return [...applications.values()].sort((a, b) => a.number.localeCompare(b.number));
}

/** Retenciones de un recibo, agrupadas por tipo (DGI/IMI) y porcentaje. Las anuladas no cuentan. */
export function receiptWithholdings(rows: PaymentReceived[]) {
  const lines = new Map<string, { key: string; kind: 'DGI' | 'IMI'; percent: number; currency: PaymentReceived['currency']; exchangeRate: number; amount: number; documents: string[] }>();
  for (const row of rows) {
    if (String(row.method || '').toUpperCase() !== 'WITHHOLDING' || row.isActive === false || !(Number(row.amount) > 0)) continue;
    const kind = String(row.withholdingKind || '').toUpperCase() === 'IMI' ? 'IMI' : 'DGI';
    const percent = Number(row.withholdingPercent || 0);
    const key = `${kind}|${percent}|${row.currency || ''}`;
    const line = lines.get(key) || { key, kind, percent, currency: row.currency, exchangeRate: Number(row.exchangeRate || 1), amount: 0, documents: [] };
    line.amount = Number((line.amount + Number(row.amount)).toFixed(getCurrencyDecimalPlaces()));
    const document = receiptDocumentNumber(row);
    if (document && !line.documents.includes(document)) line.documents.push(document);
    lines.set(key, line);
  }
  return [...lines.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.percent - b.percent);
}

export function groupReceivedPayments(
  rows: PaymentReceived[],
  baseCurrency: string,
  globalRate: number,
  toBaseAmount: (amount: number, currency?: string, exchangeRate?: number) => number,
) {
  const groups = new Map<string, PaymentReceived[]>();
  // Un pago a varias facturas se guarda como un cobro por factura (más el anticipo); en la lista es UN solo recibo.
  const receiptFamily = /^(?:Anticipo del pago|Pago) a varias facturas \(([^)]*)\)/;
  const receiptKeyOf = (row: PaymentReceived) => {
    if (row.receiptGroupId) return `receipt-group:${row.receiptGroupId}`;
    const list = receiptFamily.exec(String(row.notes || ''))?.[1];
    if (list && Number(row.amount) > 0) return `receipt:${String(row.reference || '').trim().toLowerCase()}|${list}|${row.currency || ''}|${String(row.date || '').slice(0, 10)}`;
    // Un recibo del sistema anterior que cubre una factura y deja anticipo entró como dos filas («Recibo 31790 · …»): en la lista es UN recibo.
    const historical = /^Recibo\s+(\d+)\s·/.exec(String(row.notes || ''));
    return historical && Number(row.amount) > 0 && row.customerId ? `receipt-old:${row.customerId}|${historical[1]}|${row.currency || ''}` : null;
  };
  // Cada factura recibe como «cancela» solo el último cobro que la deja pagada; los anteriores son abonos.
  const settlingPaymentOf = new Map<string, string>();
  const targetOf = (row: PaymentReceived) => receiptInvoiceId(row) || row.creditNoteId;
  rows.forEach((row) => {
    const target = targetOf(row);
    if (!target || Number(row.amount) <= 0 || !receiptDocumentSettled(row)) return;
    const current = rows.find((item) => item.id === settlingPaymentOf.get(target));
    // Orden de registro: cancela el cobro que dejó la factura en cero, aunque su fecha de pago sea anterior a la de otros.
    const at = (item: PaymentReceived) => new Date(item.createdAt || item.date).getTime();
    const later = !current || at(row) > at(current)
      || (at(row) === at(current) && String(row.number) > String(current.number));
    if (later) settlingPaymentOf.set(target, row.id);
  });
  // El servidor decide «cancela» con todos los cobros de la factura; con una búsqueda o página parcial, la lista local no basta.
  const conceptOf = (row: PaymentReceived): 'CANCELA' | 'ABONA' | 'ANTICIPA' => {
    if (row.debitNoteNumber) return row.debitNoteSettled === false ? 'ABONA' : 'CANCELA';
    if (!targetOf(row) && !receiptDocumentNumber(row)) return 'ANTICIPA';
    const settles = row.settlesInvoice;
    if (typeof settles === 'boolean') return settles ? 'CANCELA' : 'ABONA';
    return settlingPaymentOf.get(targetOf(row) || '') === row.id ? 'CANCELA' : 'ABONA';
  };
  // Los cobros de una misma factura solo se juntan si se registraron en el mismo momento (un pago mixto);
  // cada abono hecho en otro momento es su propio recibo y se ve por separado, con su número y su monto.
  const SAME_REGISTRATION_MS = 5_000;
  const stamp = (row: PaymentReceived) => new Date(row.createdAt || row.date).getTime() || 0;
  const registrationOf = new Map<string, number>();
  const byInvoice = new Map<string, PaymentReceived[]>();
  // Los recibos cargados del sistema anterior entraron todos en el mismo instante: cada uno es un recibo aparte.
  const isHistorical = (row: PaymentReceived) => /carga hist[oó]rica/i.test(String(row.notes || ''));
  rows.forEach((row) => { if (row.invoiceId && !receiptKeyOf(row) && !isHistorical(row)) byInvoice.set(row.invoiceId, [...(byInvoice.get(row.invoiceId) || []), row]); });
  byInvoice.forEach((list) => {
    let cluster = 0;
    [...list].sort((a, b) => stamp(a) - stamp(b)).forEach((row, index, ordered) => {
      if (index > 0 && stamp(row) - stamp(ordered[index - 1]) > SAME_REGISTRATION_MS) cluster += 1;
      registrationOf.set(row.id, cluster);
    });
  });
  rows.forEach((row) => {
    const key = receiptKeyOf(row) || (row.invoiceId && !isHistorical(row) ? `invoice:${row.invoiceId}:${registrationOf.get(row.id) ?? 0}` : row.creditNoteId ? `credit:${row.creditNoteId}` : `payment:${row.id}`);
    groups.set(key, [...(groups.get(key) || []), row]);
  });

  // El más nuevo arriba según el número de recibo, con o sin el prefijo «PAG-» (el servidor los ordena como texto).
  const receiptNumber = (row: PaymentReceived) => Number(String(row.number || '').replace(/^[A-Z][A-Z0-9]*-(?=\d)/i, '').replace(/-\d{1,2}$/, '').replace(/\D/g, '')) || 0;
  const highest = (list: PaymentReceived[]) => Math.max(...list.map((row) => (/^([A-Z][A-Z0-9]*-)?\d/i.test(String(row.number || '')) ? receiptNumber(row) : 0)));
  return [...groups.values()].sort((a, b) => highest(b) - highest(a)).map((children) => {
    const ordered = [...children].sort((a, b) => new Date(b.createdAt || b.date).getTime() - new Date(a.createdAt || a.date).getTime());
    const active = ordered.filter((row) => row.isActive !== false);
    const effective = active.length ? active : ordered;
    const isWithholdingRow = (row: PaymentReceived) => String(row.method || '').toUpperCase() === 'WITHHOLDING';
    const moneyRows = effective.filter((row) => !isWithholdingRow(row));
    const moneyChildren = children.filter((row) => !isWithholdingRow(row));
    // Etiqueta por tipo: «DGI 2% + IMI 1%» (una línea sin tipo es DGI).
    const withholdingTag = (['DGI', 'IMI'] as const).map((kind) => {
      const row = effective.find((item) => isWithholdingRow(item) && (String(item.withholdingKind || '').toUpperCase() === 'IMI' ? 'IMI' : 'DGI') === kind);
      if (!row) return '';
      const percent = Number(row.withholdingPercent || 0);
      return `${kind}${percent > 0 ? ` ${percent}%` : ''}`;
    }).filter(Boolean).join(' + ');
    const first = effective.find((row) => receiptDocumentNumber(row) && receiptKeyOf(row) && !isWithholdingRow(row)) || effective.find((row) => receiptDocumentNumber(row) && receiptKeyOf(row)) || moneyRows[0] || effective[0] || ordered[0];
    // El recibo muestra lo que realmente se cobró: la retención no suma al total ni cuenta como forma de pago.
    const receivedRows = moneyRows.length ? moneyRows : effective;
    const currencies = new Set(receivedRows.map((row) => row.currency));
    const baseAmount = Number(receivedRows.reduce((sum, row) => sum + (row.baseAmount !== undefined && row.baseAmount !== null
      ? Number(row.baseAmount)
      : toBaseAmount(Number(row.amount || 0), row.currency, Number(row.exchangeRate || globalRate))), 0).toFixed(getCurrencyDecimalPlaces()));
    const sameCurrency = currencies.size <= 1;
    const amount = sameCurrency
      ? Number(receivedRows.reduce((sum, row) => sum + Number(row.amount || 0), 0).toFixed(getCurrencyDecimalPlaces()))
      : baseAmount;
    const methods = new Set((moneyRows.length ? moneyRows : effective).map((row) => String(row.method || '').toUpperCase()));
    const hasWithholdingRow = effective.some(isWithholdingRow);
    const isMixed = methods.size > 1 || (!(hasWithholdingRow && moneyRows.length <= 1) && effective.some((row) => /pago mixto/i.test(String(row.notes || ''))));
    const invoiceStatus = String(first.invoice?.status || first.creditNote?.status || '').toUpperCase();
    const hasPartialSettlement = (moneyChildren.length || children.length) > 1 || ['PARTIAL', 'OVERDUE'].includes(invoiceStatus);
    const isCreditSettled = Boolean(first.creditNoteId || first.creditNote) && invoiceStatus === 'PAID';
    const baseLabel = isCreditSettled
      ? 'Crédito cancelado'
      : isMixed
      ? hasPartialSettlement && invoiceStatus === 'PAID' ? 'Pago mixto · liquidado' : hasPartialSettlement ? 'Pago mixto · parcial' : 'Pago mixto'
      : hasPartialSettlement && invoiceStatus === 'PAID' ? 'Pago parcial · liquidado' : hasPartialSettlement ? 'Pago parcial' : 'Pago único';
    const paymentLabel = hasWithholdingRow ? `${baseLabel} · con retención${withholdingTag ? ` ${withholdingTag}` : ''}` : baseLabel;

    const isMultiInvoiceReceipt = effective.length > 1 && effective.every((row) => receiptKeyOf(row)) && receiptKeyOf(effective[0]) === receiptKeyOf(effective[effective.length - 1]);
    const receiptAmountOf = (row: PaymentReceived) => sameCurrency ? Number(row.amount || 0) : Number(row.baseAmount ?? toBaseAmount(Number(row.amount || 0), row.currency, Number(row.exchangeRate || globalRate)));
    const receiptInvoices = isMultiInvoiceReceipt ? receiptApplications(receivedRows, (row) =>
      effective.some((part) => targetOf(part) && targetOf(part) === targetOf(row) && conceptOf(part) === 'CANCELA') ? 'CANCELA' : conceptOf(row), receiptAmountOf) : [];
    const receiptAdvance = isMultiInvoiceReceipt ? Number(receivedRows.filter(isReceiptAdvance).reduce((sum, row) => sum + receiptAmountOf(row), 0).toFixed(getCurrencyDecimalPlaces())) : 0;

    return {
      ...first,
      ...(isMultiInvoiceReceipt ? { receiptInvoices, receiptAdvance } : {}),
      concept: conceptOf(first),
      amount,
      currency: sameCurrency ? first.currency : baseCurrency as any,
      exchangeRate: sameCurrency ? Number(first.exchangeRate || 1) : 1,
      baseAmount,
      method: isMixed ? 'MIXED' : first.method,
      payments: ordered,
      paymentLabel,
      paymentCount: moneyChildren.length || children.length,
      isGroupedPayment: isMixed || (moneyChildren.length || children.length) > 1,
      ...(isMultiInvoiceReceipt ? { paymentLabel: 'Recibo único · varias facturas' } : {}),
    } as PaymentReceived;
  });
}
