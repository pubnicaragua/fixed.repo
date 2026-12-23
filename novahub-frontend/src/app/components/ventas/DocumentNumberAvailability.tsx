import { formatCurrencyAmount } from '../../utils/currency';
import { formatDateOnly } from '../../utils/dateFormat';
import { numberedDocumentStatus, useDocumentNumberAvailability, type NumberCheck } from '../../hooks/useDocumentNumberAvailability';

export function NumberAvailabilityFeedback({ check, hideAvailable = false }: { check: ReturnType<typeof useDocumentNumberAvailability>; hideAvailable?: boolean }) {
  if (!check.active) return null;
  const record = check.data?.record;
  return <div aria-live="polite" className="min-w-0 space-y-1 break-words text-xs">
    {check.loading && <p className="text-muted-foreground">Consultando disponibilidad…</p>}
    {check.error && <p className="text-destructive">{check.error}</p>}
    {check.data?.available && !hideAvailable && <p className="font-semibold text-emerald-700 dark:text-emerald-400">Número disponible</p>}
    {check.data && !check.data.available && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-destructive">
      <p className="font-semibold">{check.data.reason || 'Número no disponible'}</p>
      {record && <p className="mt-1 text-foreground">{record.number}{record.customerName ? ` · ${record.customerName}` : ''}{record.date ? ` · ${formatDateOnly(record.date)}` : ''}{record.status ? ` · ${numberedDocumentStatus(record.status)}` : ''}{record.amount != null ? ` · ${formatCurrencyAmount(record.amount, record.currency || 'NIO')}` : ''}{record.invoiceNumber ? ` · Factura ${record.invoiceNumber}` : ''}</p>}
    </div>}
  </div>;
}

export function DocumentNumberAvailability({ check, value, enabled = true }: { check: NumberCheck; value: string; enabled?: boolean }) {
  const result = useDocumentNumberAvailability(check, value, enabled);
  return <NumberAvailabilityFeedback check={result} />;
}

/** Avisa si la referencia digitada ya la usa otro pago recibido. */
export function PaymentReferenceAvailability({ reference }: { reference: string }) {
  const result = useDocumentNumberAvailability({ mode: 'reference' }, reference);
  // Solo se muestra cuando hay conflicto o falla la consulta.
  if (!result.error && result.data?.available !== false) return null;
  return <NumberAvailabilityFeedback check={result} />;
}
