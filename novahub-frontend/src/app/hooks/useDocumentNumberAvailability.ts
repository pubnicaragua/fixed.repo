import { useEffect, useState } from 'react';
import { api, getApiErrorMessage } from '../services/api';
import { managerStatusLabel } from '../utils/managerLabels';

export interface NumberedDocumentInfo {
  id: string;
  number: string;
  date: string | null;
  status: string | null;
  customerName?: string | null;
  amount?: number;
  currency?: string;
  method?: string;
  reference?: string | null;
  invoiceNumber?: string;
}

interface NumberAvailability {
  available: boolean;
  reason: string | null;
  record: NumberedDocumentInfo | null;
}

export type NumberCheck = { mode: 'edit' | 'create'; kind: 'invoices' | 'payments' | 'returns'; id?: string; reservationId?: string } | { mode: 'settings'; type: string; id?: string } | { mode: 'unify'; ids: string[] } | { mode: 'debit-note' } | { mode: 'reference' };

export function useDocumentNumberAvailability(check: NumberCheck, input: string, enabled = true) {
  const number = input.trim().toUpperCase();
  const endpoint = check.mode === 'reference' ? '/sales/payments/reference-availability' : check.mode === 'debit-note' ? '/customer-debit-notes/number-availability' : check.mode === 'settings' ? '/sales/numbering/availability' : check.mode === 'unify' ? '/sales/payments/unify-number-availability' : check.mode === 'edit'
    ? `/sales/${check.kind}/${check.id}/number-availability` : check.kind === 'payments' ? '/sales/payments/number-availability' : check.kind === 'returns' ? '/sales/returns/number-availability' : `/sales/invoices/check-number/${encodeURIComponent(number)}`;
  const params = check.mode === 'reference' ? { reference: input.trim() } : check.mode === 'debit-note' ? { number } : check.mode === 'settings' ? { number, type: check.type, id: check.id } : check.mode === 'unify' ? { number, ids: check.ids.join(',') } : check.mode === 'edit'
    ? { number } : { number, reservationId: check.reservationId };
  const key = JSON.stringify([endpoint, params, number]);
  const active = enabled && Boolean(number);
  const [result, setResult] = useState<{ key: string; data?: NumberAvailability; error?: string }>({ key: '' });
  useEffect(() => {
    if (!active) return;
    let live = true;
    const timer = setTimeout(() => {
      api.get<NumberAvailability>(endpoint, { params })
        .then((data) => { if (live) setResult({ key, data }); })
        .catch((error) => { if (live) setResult({ key, error: getApiErrorMessage(error, 'No se pudo consultar la disponibilidad.') }); });
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  // The serialized key includes all request parameters.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, active]);
  return { active, loading: active && result.key !== key, data: active && result.key === key ? result.data : undefined,
    error: active && result.key === key ? result.error : undefined };
}

export const numberedDocumentStatus = (status: string | null) => status === 'REGISTERED' ? 'Registrado' : status === 'CANCELLED' ? 'Anulado' : managerStatusLabel(status);
