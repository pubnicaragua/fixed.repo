import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from './button';
import { ConfirmDialog } from './ConfirmDialog';
import { RequiredReasonField } from './RequiredReasonField';

export type OrderCancellationType = 'SALES_ORDER' | 'PURCHASE_ORDER' | 'PAYMENT_RECEIVED' | 'DEBIT_NOTE' | 'RECONCILIATION';

export interface OrderCancellationRequest {
  id: string;
  documentId: string;
  documentNumber: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'AWAITING_REPLACEMENT' | 'REPLACED';
  /** Ventas ligadas a una compra al pedir su anulación. */
  affected?: { type: 'OV' | 'FACV'; id: string; number: string | null }[] | null;
  requestedByName?: string | null;
  reviewedByName?: string | null;
  reviewReason?: string | null;
  createdAt: string;
  releaseNumber?: boolean;
}

/** Misma opción que en facturas: sin marcarla, el número queda con el recibo anulado. */
export function ReleaseNumberCheckbox({ id, checked, onChange, disabled }: { id: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return <label htmlFor={id} className="mt-3 flex cursor-pointer items-center justify-start gap-2 text-left text-sm">
    <input id={id} type="checkbox" className="size-4 shrink-0" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    <span className="font-medium">Liberar número</span>
  </label>;
}

const MODULE = { SALES_ORDER: 'SALES_ORDERS', PURCHASE_ORDER: 'PURCHASES_ORDERS', PAYMENT_RECEIVED: 'SALES_PAYMENTS', DEBIT_NOTE: 'SALES_CREDIT_NOTES', RECONCILIATION: 'SALES_PAYMENTS' } as const;
const REQUEST_ACTION = { SALES_ORDER: 'cancel', PURCHASE_ORDER: 'reject', PAYMENT_RECEIVED: 'cancel', DEBIT_NOTE: 'cancel', RECONCILIATION: 'cancel' } as const;
/** Compras, recibos, notas de débito y conciliaciones los aprueba quien aprueba anulaciones de factura. */
const REVIEW_MODULE = { SALES_ORDER: 'SALES_ORDERS', PURCHASE_ORDER: 'ACCOUNTING_INVOICE_AUDIT', PAYMENT_RECEIVED: 'ACCOUNTING_INVOICE_AUDIT', DEBIT_NOTE: 'ACCOUNTING_INVOICE_AUDIT', RECONCILIATION: 'ACCOUNTING_INVOICE_AUDIT' } as const;
/** Documentos cuyo número se puede dejar libre al anular. */
const releasesNumber = (type: OrderCancellationType) => type === 'PAYMENT_RECEIVED' || type === 'DEBIT_NOTE';

export function useOrderCancellations(documentType: OrderCancellationType) {
  const { user, canPerform } = useAuth();
  return useQuery({
    queryKey: ['order-cancellations', documentType, user?.tenantId],
    queryFn: () => api.get<OrderCancellationRequest[]>('/order-cancellations', { documentType }),
    enabled: canPerform(MODULE[documentType], 'read') || canPerform(REVIEW_MODULE[documentType], 'read'),
    staleTime: 30_000,
  });
}

const affectedText = (documents?: OrderCancellationRequest['affected']) => (documents || [])
  .map((document) => `${document.type} ${document.number || 'sin número'}`).join(', ');

/** Botón «Solicitar anulación» de una orden aprobada. */
export function RequestOrderCancellationButton({ documentType, documentId, documentNumber, iconOnly = false }: {
  documentType: OrderCancellationType; documentId: string; documentNumber: string;
  /** Para las acciones de una tabla. */
  iconOnly?: boolean;
}) {
  const { canPerform } = useAuth();
  const queryClient = useQueryClient();
  const { data } = useOrderCancellations(documentType);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [releaseNumber, setReleaseNumber] = useState(false);
  // En compras se muestran antes de enviar las ventas que dependen de la orden.
  const context = useQuery({
    queryKey: ['purchases', 'order-adjustments', documentId, 'cancellation'],
    queryFn: () => api.get<{ documents: NonNullable<OrderCancellationRequest['affected']> }>(`/purchases/orders/${documentId}/adjustments`),
    enabled: open && documentType === 'PURCHASE_ORDER',
    staleTime: 0,
    retry: false,
  });
  if (!canPerform(MODULE[documentType], REQUEST_ACTION[documentType])) return null;
  const pending = data?.some((row) => row.documentId === documentId && (row.status === 'PENDING' || row.status === 'AWAITING_REPLACEMENT'));
  const affected = context.data?.documents || [];

  return <>
    {iconOnly
      ? <Button type="button" variant="ghost" size="icon" title={pending ? 'Anulación en trámite' : 'Anular'} aria-label={pending ? `Anulación en trámite de ${documentNumber}` : `Anular ${documentNumber}`} className="size-8 shrink-0 rounded-lg text-rose-500 hover:bg-rose-500/10 hover:text-rose-600" disabled={pending} onClick={() => setOpen(true)}><Ban className="size-4" /></Button>
      : <Button type="button" variant="outline" className="rounded-xl border-rose-500/30 text-rose-600 hover:bg-rose-500/10 dark:text-rose-400" disabled={pending} onClick={() => setOpen(true)}>
        <Ban className="mr-2 size-4" />{pending ? 'Anulación pendiente de aprobación' : documentType === 'PAYMENT_RECEIVED' ? 'Solicitar anulación del recibo' : 'Solicitar anulación'}
      </Button>}
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => { if (!loading) { setOpen(next); if (!next) { setReason(''); setAttempted(false); setReleaseNumber(false); } } }}
      title={`Solicitar anulación de ${documentNumber}`}
      description={documentType === 'DEBIT_NOTE' ? 'La nota sigue vigente hasta que Contabilidad la apruebe. Al aprobarse se reversa su asiento y sale del saldo del cliente. El número solo se puede volver a usar si marcas «Liberar número».' : documentType === 'PAYMENT_RECEIVED' ? 'El recibo sigue vigente hasta que se apruebe. Al aprobarse se reversa el cobro y su asiento. El número solo se puede volver a usar si marcas «Liberar número».' : documentType === 'PURCHASE_ORDER' ? (affected.length ? 'Contabilidad la aprueba. Como tiene ventas ligadas, no se anula: al aprobarse se captura la orden correcta con «Reemplazar».' : 'Contabilidad la aprueba. Al aprobarse se ajustan el inventario y los asientos, y se anula su factura de proveedor si no tiene pagos.') : 'La orden sigue activa hasta que se apruebe. Al aprobarse también se anula su factura sin cobros.'}
      confirmLabel="Enviar solicitud"
      variant="destructive"
      loading={loading}
      children={<>
        <RequiredReasonField id="order-cancellation-reason" label="Motivo de anulación" value={reason} onChange={setReason} attempted={attempted} disabled={loading} />
        {affected.length > 0 && <p className="mt-2 text-left text-sm font-medium text-amber-600">Se afectan: {affectedText(affected)}</p>}
        {releasesNumber(documentType) && <ReleaseNumberCheckbox id={`release-number-${documentId}`} checked={releaseNumber} onChange={setReleaseNumber} disabled={loading} />}
      </>}
      onConfirm={async () => {
        if (!reason.trim()) { setAttempted(true); return false; }
        setLoading(true);
        try {
          await api.post('/order-cancellations', { documentType, documentId, reason: reason.trim(), releaseNumber });
          await queryClient.invalidateQueries({ queryKey: ['order-cancellations', documentType] });
          toast.success('Solicitud enviada. Todavía no está anulado.');
          setReason('');
          setReleaseNumber(false);
          setOpen(false);
        } catch (error) {
          toast.error(getApiErrorMessage(error, 'No se pudo enviar la solicitud.'));
          return false;
        } finally {
          setLoading(false);
        }
      }}
    />
  </>;
}

/** Solicitudes pendientes y resueltas, encima del listado de órdenes. */
export function OrderCancellationPanel({ documentType, onChanged }: { documentType: OrderCancellationType; onChanged: () => unknown }) {
  const { canPerform } = useAuth();
  const queryClient = useQueryClient();
  const { data = [] } = useOrderCancellations(documentType);
  const [decision, setDecision] = useState<{ row: OrderCancellationRequest; action: 'APPROVE' | 'REJECT' } | null>(null);
  const [reason, setReason] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [loading, setLoading] = useState(false);
  if (!data.length) return null;

  const canApprove = canPerform(REVIEW_MODULE[documentType], 'approveCancellation');
  const canReject = canPerform(REVIEW_MODULE[documentType], 'rejectCancellation');
  const pending = data.filter((row) => row.status === 'PENDING');
  const awaiting = data.filter((row) => row.status === 'AWAITING_REPLACEMENT');
  const resolved = data.filter((row) => row.status !== 'PENDING' && row.status !== 'AWAITING_REPLACEMENT');
  const rejecting = decision?.action === 'REJECT';
  const close = () => { setDecision(null); setReason(''); setAttempted(false); };
  const who = (row: OrderCancellationRequest) => `Pidió: ${row.requestedByName || 'usuario'} · Motivo: ${row.reason}`;

  return <section className="space-y-2 rounded-xl border bg-card p-3 text-sm text-foreground" aria-label="Solicitudes de anulación">
    {pending.length > 0 && <h3 className="font-bold">{documentType === 'PAYMENT_RECEIVED' ? 'Recibos de caja por anular' : documentType === 'DEBIT_NOTE' ? 'Notas de débito por anular' : documentType === 'RECONCILIATION' ? 'Conciliaciones por anular' : 'Anulaciones por aprobar'} ({pending.length})</h3>}
    {pending.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
      <p className="min-w-0"><strong>{row.documentNumber}</strong> · {who(row)}{row.releaseNumber ? ' · Libera el número' : ''}{row.affected?.length ? ` · Se afectan: ${affectedText(row.affected)}` : ''}</p>
      <span className="flex gap-2">
        {canApprove && <Button type="button" size="sm" onClick={() => setDecision({ row, action: 'APPROVE' })}>Aprobar anulación</Button>}
        {canReject && <Button type="button" size="sm" variant="outline" onClick={() => setDecision({ row, action: 'REJECT' })}>Rechazar</Button>}
      </span>
    </div>)}
    {awaiting.map((row) => <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
      <p className="min-w-0"><strong>{row.documentNumber}</strong> · Pendiente de reemplazo (aprobó {row.reviewedByName || 'usuario'}) · {who(row)}{row.affected?.length ? ` · Se afectan: ${affectedText(row.affected)}` : ''}</p>
      {canReject && <Button type="button" size="sm" variant="outline" onClick={() => setDecision({ row, action: 'REJECT' })}>Cancelar solicitud</Button>}
    </div>)}
    {resolved.length > 0 && <details>
      <summary className="cursor-pointer font-medium">Anulaciones resueltas ({resolved.length})</summary>
      <ul className="max-h-60 space-y-1 overflow-auto pt-2">
        {resolved.map((row) => <li key={row.id}>
          <strong>{row.documentNumber}</strong> · {row.status === 'APPROVED' ? 'Anulada' : row.status === 'REPLACED' ? 'Reemplazada; autorizó' : 'Rechazada'} por {row.reviewedByName || 'usuario'} · {who(row)}{row.reviewReason ? ` · Respuesta: ${row.reviewReason}` : ''}
        </li>)}
      </ul>
    </details>}
    <ConfirmDialog
      open={decision !== null}
      onOpenChange={(next) => { if (!next && !loading) close(); }}
      title={`${rejecting ? 'Rechazar' : 'Aprobar'} anulación de ${decision?.row.documentNumber || ''}`}
      description={rejecting ? 'Queda como está y quien lo pidió verá el motivo.' : decision?.row.affected?.length ? `Tiene ventas ligadas (${affectedText(decision.row.affected)}): no se anula, queda pendiente de capturar la orden correcta.` : `Quedará anulado. No se borra: queda en el historial.${decision?.row.releaseNumber ? ' Su número quedará libre para volver a usarse.' : ''}`}
      confirmLabel={rejecting ? 'Rechazar solicitud' : documentType === 'PAYMENT_RECEIVED' ? 'Anular recibo' : documentType === 'DEBIT_NOTE' ? 'Anular nota de débito' : documentType === 'RECONCILIATION' ? 'Anular conciliación' : decision?.row.affected?.length ? 'Autorizar reemplazo' : 'Anular orden'}
      variant={rejecting ? undefined : 'destructive'}
      loading={loading}
      children={rejecting ? <RequiredReasonField id="order-cancellation-review" label="Motivo del rechazo" value={reason} onChange={setReason} attempted={attempted} disabled={loading} /> : undefined}
      onConfirm={async () => {
        if (!decision) return;
        if (rejecting && !reason.trim()) { setAttempted(true); return false; }
        setLoading(true);
        try {
          await api.patch(`/order-cancellations/${decision.row.id}/review`, { decision: decision.action, reason: reason.trim() });
          await queryClient.invalidateQueries({ queryKey: ['order-cancellations', documentType] });
          toast.success(rejecting ? 'Solicitud rechazada' : documentType === 'PAYMENT_RECEIVED' ? 'Recibo anulado' : documentType === 'DEBIT_NOTE' ? 'Nota de débito anulada' : documentType === 'RECONCILIATION' ? 'Conciliación anulada' : decision.row.affected?.length ? 'Reemplazo autorizado' : 'Orden anulada');
          close();
          await onChanged();
        } catch (error) {
          toast.error(getApiErrorMessage(error, 'No se pudo resolver la solicitud.'));
          return false;
        } finally {
          setLoading(false);
        }
      }}
    />
  </section>;
}
