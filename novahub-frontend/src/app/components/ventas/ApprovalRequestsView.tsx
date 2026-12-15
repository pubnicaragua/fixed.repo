import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clock3, ShieldCheck, X } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { getApiErrorMessage } from '../../services/api';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { Textarea } from '../ui/textarea';
import { numberingService, type NumberingApprovalRequest } from './configuracion-numeracion';

const PAGE_SIZE_OPTIONS = [20, 50, 100] as const;
const CHANGE_LABEL: Record<string, string> = {
  DOCUMENT_NUMBER_CORRECTION: 'Corrección de consecutivo',
  INVOICE_NUMBER_REUSE_CORRECTION: 'Corrección de factura',
  INVOICE_NUMBER_EDIT: 'Edición de número de factura',
  INVOICE_SERIES_PREFIX: 'Cambio de prefijo',
  LISTING_MINIMUM: 'Mínimo del listado',
  SERIES_MINIMUM: 'Mínimo de asignación automática',
};
const SELECT = 'h-9 w-20 rounded-md border border-input bg-background px-2 text-sm text-foreground';

function requestSummary(request: NumberingApprovalRequest) {
  const proposed = request.proposedValue || {};
  if (request.changeType.includes('CORRECTION') || request.changeType === 'INVOICE_NUMBER_EDIT') {
    return `${String(proposed.type || 'Documento')} · ${String(request.currentValue || 'Sin número')} → ${String(proposed.number || '')}`;
  }
  if (request.changeType === 'INVOICE_SERIES_PREFIX') {
    return `${String(request.currentValue || 'Predeterminado')} → ${String(proposed.prefix || 'Predeterminado')}`;
  }
  if (request.changeType === 'LISTING_MINIMUM') return `${request.currentValue || '0'} → ${String(proposed.minimumValue ?? '')}`;
  if (request.changeType === 'SERIES_MINIMUM') return `${String(proposed.prefix || '')} · ${request.currentValue || '1'} → ${String(proposed.minimumValue ?? '')}`;
  return request.targetKey;
}

export function ApprovalRequestsView() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'PENDING' | 'HISTORY'>('PENDING');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [data, setData] = useState<{ key: string; items: NumberingApprovalRequest[]; total: number; pages: number; error?: string }>({ key: '', items: [], total: 0, pages: 1 });
  const [reviewTarget, setReviewTarget] = useState<{ request: NumberingApprovalRequest; decision: 'APPROVE' | 'REJECT' } | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [saving, setSaving] = useState(false);
  const key = JSON.stringify([tab, page, pageSize, refreshVersion]);
  const loading = data.key !== key;

  useEffect(() => {
    let active = true;
    numberingService.getApprovalRequests(tab, page, pageSize)
      .then((result) => {
        if (active) setData({ key, items: result.items, total: result.total, pages: result.pages });
      })
      .catch((error) => {
        if (active) setData({ key, items: [], total: 0, pages: 1, error: getApiErrorMessage(error, 'No se pudieron cargar las solicitudes.') });
      });
    return () => { active = false; };
  }, [key, tab, page, pageSize, refreshVersion]);

  const submitReview = async () => {
    if (!reviewTarget || reviewReason.trim().length < 5) return;
    setSaving(true);
    try {
      await numberingService.reviewApprovalRequest(reviewTarget.request.id, reviewTarget.decision, reviewReason.trim());
      toast.success(reviewTarget.decision === 'APPROVE' ? 'Cambio aprobado y aplicado.' : 'Solicitud rechazada.');
      setReviewTarget(null);
      setReviewReason('');
      setRefreshVersion((value) => value + 1);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo revisar la solicitud.'));
    } finally {
      setSaving(false);
    }
  };

  const formatDateTime = (value: string) => new Date(value).toLocaleString('es-NI', { dateStyle: 'medium', timeStyle: 'short' });
  const rows = data.key === key ? data.items : [];
  const error = data.key === key ? data.error : '';
  const pages = data.key === key ? data.pages : 1;

  return (
    <>
      <Card className="min-w-0 border-border/50 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><ShieldCheck className="size-5 text-primary" /> Aprobaciones e historial</CardTitle>
          <p className="text-sm text-muted-foreground">Las solicitudes sensibles requieren que otra persona administradora las revise antes de aplicarse.</p>
        </CardHeader>
        <CardContent className="min-w-0 space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button variant={tab === 'PENDING' ? 'default' : 'outline'} aria-pressed={tab === 'PENDING'} onClick={() => { setTab('PENDING'); setPage(1); }}>Pendientes</Button>
            <Button variant={tab === 'HISTORY' ? 'default' : 'outline'} aria-pressed={tab === 'HISTORY'} onClick={() => { setTab('HISTORY'); setPage(1); }}>Historial</Button>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {loading && <p className="text-sm text-muted-foreground">Cargando solicitudes…</p>}
          {!loading && !error && <div className="space-y-3">
            {rows.map((request) => {
              const ownRequest = request.requestedById === user?.id;
              return <article key={request.id} className="min-w-0 space-y-3 rounded-xl border border-border/60 bg-card p-4">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{CHANGE_LABEL[request.changeType] || 'Cambio de numeración'}</p>
                    <p className="mt-1 break-words font-mono text-sm">{requestSummary(request)}</p>
                  </div>
                  <Badge variant={request.status === 'APPROVED' ? 'secondary' : request.status === 'REJECTED' ? 'destructive' : 'outline'}>{request.status === 'PENDING' ? 'Pendiente' : request.status === 'APPROVED' ? 'Aprobada' : 'Rechazada'}</Badge>
                </div>
                <p className="break-words text-sm text-muted-foreground">Motivo solicitado · {request.reason}</p>
                <div className="flex min-w-0 flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>Solicitó {request.requestedByName}</span>
                  <span className="inline-flex items-center gap-1"><Clock3 className="size-3.5" />{formatDateTime(request.requestedAt)}</span>
                  {request.reviewedByName && <span>Revisó {request.reviewedByName}{request.reviewedAt ? ` · ${formatDateTime(request.reviewedAt)}` : ''}</span>}
                </div>
                {request.reviewReason && <p className="break-words rounded-lg bg-muted/50 p-3 text-sm">Motivo de revisión · {request.reviewReason}</p>}
                {request.status === 'PENDING' && (ownRequest
                  ? <p className="text-xs text-muted-foreground">Tu solicitud espera a otra persona administradora.</p>
                  : <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={() => { setReviewTarget({ request, decision: 'APPROVE' }); setReviewReason(''); }}><Check className="mr-2 size-4" />Aprobar</Button>
                    <Button size="sm" variant="outline" onClick={() => { setReviewTarget({ request, decision: 'REJECT' }); setReviewReason(''); }}><X className="mr-2 size-4" />Rechazar</Button>
                  </div>)}
              </article>;
            })}
            {!rows.length && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{tab === 'PENDING' ? 'No hay solicitudes pendientes.' : 'Todavía no hay cambios en el historial.'}</p>}
          </div>}
          {!loading && !error && <div className="sticky bottom-0 z-10 flex min-w-0 flex-wrap items-center justify-end gap-2 border-t border-border/70 bg-card/95 p-3 text-sm backdrop-blur">
            <span className="mr-auto text-muted-foreground">{data.total.toLocaleString('es-NI')} solicitudes · página {page} de {pages}</span>
            <label className="flex items-center gap-2 whitespace-nowrap text-xs text-muted-foreground">Por página
              <select className={SELECT} value={pageSize} onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }} aria-label="Solicitudes por página">
                {PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}
              </select>
            </label>
            <Button variant="outline" size="icon" aria-label="Página anterior" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4" /></Button>
            <Button variant="outline" size="icon" aria-label="Página siguiente" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight className="size-4" /></Button>
          </div>}
        </CardContent>
      </Card>

      <Dialog open={Boolean(reviewTarget)} onOpenChange={(open) => { if (!open && !saving) setReviewTarget(null); }}>
        <DialogContent className="w-[calc(100%-1rem)] sm:!max-w-lg">
          <DialogHeader>
            <DialogTitle>{reviewTarget?.decision === 'APPROVE' ? 'Aprobar cambio' : 'Rechazar solicitud'}</DialogTitle>
            <DialogDescription>{reviewTarget ? requestSummary(reviewTarget.request) : ''}. La decisión quedará registrada con tu usuario, fecha y motivo.</DialogDescription>
          </DialogHeader>
          <label className="min-w-0 text-sm">Motivo de revisión
            <Textarea className="mt-1 min-h-24" value={reviewReason} maxLength={500} onChange={(event) => setReviewReason(event.target.value)} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setReviewTarget(null)} disabled={saving}>Cancelar</Button>
            <Button variant={reviewTarget?.decision === 'REJECT' ? 'destructive' : 'default'} onClick={() => void submitReview()} disabled={saving || reviewReason.trim().length < 5}>{saving ? 'Guardando…' : reviewTarget?.decision === 'APPROVE' ? 'Confirmar aprobación' : 'Confirmar rechazo'}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
