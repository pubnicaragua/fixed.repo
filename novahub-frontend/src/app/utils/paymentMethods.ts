const BANK_PAYMENT_METHODS = new Set(['CARD', 'TRANSFER']);
import { getCurrencyDecimalPlaces, roundCurrencyNumber } from './currency';
import { favorTerms } from './favorTerminology';

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Efectivo',
  CARD: 'Tarjeta',
  TRANSFER: 'Transferencia',
  CHECK: 'Cheque',
  QR: 'Código QR',
  VOUCHER: 'Voucher',
  CREDIT: 'Crédito',
  CUSTOMER_LOAN: 'Préstamo',
  // Sigue la terminología que la empresa eligió en Configuración de ventas.
  get CUSTOMER_BALANCE() { return favorTerms().Term; },
  OTHER: 'Otro',
  MIXED: 'Pago mixto',
};

const CREDIT_HISTORY_STATUSES = new Set(['ISSUED', 'PARTIAL', 'APPLIED', 'PAID']);

/**
 * Separa la modalidad comercial de la forma en que se liquidó una factura.
 * Una factura puede haber recibido un abono directo y luego cobrarse mediante
 * un crédito, por lo que paymentMethod por sí solo no alcanza para pintarla.
 */
export function getInvoicePaymentPresentation(invoice: {
  paymentModality?: string | null;
  paymentMethod?: string | null;
  paymentMethodSummary?: string | null;
  paymentMethods?: string[];
  payments?: Array<{ method?: string | null }>;
  creditNotes?: Array<{ status?: string | null; payments?: Array<{ method?: string | null }> }>;
}) {
  const relatedCredits = invoice.creditNotes || [];
  const isCustomerLoan = String(invoice.paymentMethod || '').toUpperCase() === 'CUSTOMER_LOAN';
  const hasCreditHistory = String(invoice.paymentModality || '').toUpperCase() === 'CREDIT'
    || String(invoice.paymentMethod || '').toUpperCase() === 'CREDIT'
    || relatedCredits.some((credit) => CREDIT_HISTORY_STATUSES.has(String(credit.status || '').toUpperCase()));
  const collectedMethods = [
    ...(invoice.paymentMethods || []),
    ...(invoice.payments || []).map((payment) => payment.method),
    ...relatedCredits.flatMap((credit) => (credit.payments || []).map((payment) => payment.method)),
  ]
    .map((method) => String(method || '').toUpperCase())
    .filter((method) => method && method !== 'CREDIT');
  const uniqueMethods = [...new Set(collectedMethods)];
  const method = invoice.paymentMethodSummary
    ? String(invoice.paymentMethodSummary).toUpperCase()
    : uniqueMethods.length > 1
      ? 'MIXED'
      : uniqueMethods[0] || (String(invoice.paymentMethod || '').toUpperCase() !== 'CREDIT' ? String(invoice.paymentMethod || '').toUpperCase() : null);

  return {
    isCredit: hasCreditHistory || isCustomerLoan,
    modalityLabel: hasCreditHistory || isCustomerLoan ? 'A crédito' : 'Contado',
    method,
    methodLabel: method ? paymentMethodLabel(method) : null,
  };
}

export function paymentMethodLabel(method?: string | null): string {
  const raw = String(method || '').trim();
  if (!raw) return '—';

  return PAYMENT_METHOD_LABELS[raw.toUpperCase()] || raw;
}

/** Traduce códigos de método dentro de textos generados sin cambiar el valor persistido. */
export function translatePaymentMethodText(value: unknown): string {
  if (value === null || value === undefined) return '';

  return String(value).replace(/\b(CASH|CARD|TRANSFER|CHECK|CREDIT|CUSTOMER_LOAN|CUSTOMER_BALANCE|WITHHOLDING|OTHER)\b/gi, (match) =>
    PAYMENT_METHOD_LABELS[match.toUpperCase()] || match,
  );
}

export function isBankPaymentMethod(method?: string | null, _includeCheck = false): boolean {
  const normalized = String(method || '').toUpperCase();
  return BANK_PAYMENT_METHODS.has(normalized) || normalized === 'CHECK';
}

export function requiresPaymentReference(method?: string | null): boolean {
  return ['CARD', 'TRANSFER', 'CHECK'].includes(String(method || '').toUpperCase());
}

/**
 * Efectivo no solicita referencia; los medios no monetarios muestran el campo
 * para permitir que se registre el comprobante correspondiente.
 */
export function hasPaymentReferenceField(method?: string | null): boolean {
  return ['TRANSFER', 'CARD', 'CHECK'].includes(String(method || '').toUpperCase());
}

/**
 * Efectivo usa la cuenta configurada en Contabilidad. Tarjeta, transferencia
 * y, en ventas/compras/RR. HH., cheque se resuelven mediante el banco global.
 */
export function requiresManualPaymentAccount(method?: string | null): boolean {
  const normalized = String(method || '').toUpperCase();
  return normalized !== 'CUSTOMER_BALANCE' && normalized !== 'WITHHOLDING'
    && !['CASH', 'CHECK'].includes(normalized)
    && !isBankPaymentMethod(normalized);
}

/** Indica si el método de pago es exclusivamente tarjeta. */
export function isCardPaymentMethod(method?: string | null): boolean {
  return String(method || '').toUpperCase() === 'CARD';
}

/** Calcula el monto de comisión por tarjeta. */
export function calculateCardCommission(amount: number, commissionPercent: number): number {
  if (!commissionPercent || commissionPercent <= 0 || !amount || amount <= 0) return 0;
  return roundCurrencyNumber(amount * commissionPercent / 100);
}

/** Formatea el porcentaje de comisión para mostrar. */
export function formatCommissionPercent(percent?: number | null): string {
  if (percent === null || percent === undefined) return '0.00%';
  return `${Number(percent).toFixed(2)}%`;
}
