import { matchesDocumentNumber } from './purchaseLinks';
import { DocumentNumberAvailability } from './DocumentNumberAvailability';
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BookmarkCheck, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { paymentsService, type PaymentNumberReservation } from '../../services/ventas.service';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { Badge } from '../ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';

const STATUS_LABELS: Record<PaymentNumberReservation['status'], string> = {
  RESERVED: 'Reservado',
  RELEASED: 'Liberado · siguiente en usarse',
  USED: 'Usado en un recibo',
  VETOED: 'Vetado',
};

/** «150, 152, 160-165» → [150, 152, 160, ...]. Devuelve null si algo no se entiende. */
function parseNumbers(text: string): number[] | null {
  const values = new Set<number>();
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const match = /^(?:[A-Za-z][A-Za-z0-9]*-)?(\d{1,9})(?:(?:-|\.\.)(?:[A-Za-z][A-Za-z0-9]*-)?(\d{1,9}))?$/.exec(part);
    if (!match) return null;
    const from = Number(match[1]);
    const to = match[2] ? Number(match[2]) : from;
    if (from < 1 || to < from || to - from >= 100) return null;
    for (let value = from; value <= to; value += 1) values.add(value);
    if (values.size > 100) return null;
  }
  return values.size ? [...values] : null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUse: (reservation: PaymentNumberReservation) => void;
}

export function PaymentNumberReservationsDialog({ open, onOpenChange, onUse }: Props) {
  const { user, canPerform } = useAuth();
  const queryClient = useQueryClient();
  const canManage = Boolean(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'));
  const canVeto = Boolean(user?.isTenantAdmin || canPerform('SALES_SETTINGS', 'edit'));
  const canUse = canPerform('SALES_PAYMENTS', 'pay');

  const [numbersText, setNumbersText] = useState('');
  const [reason, setReason] = useState('');
  const [view, setView] = useState<'active' | 'history'>('active');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [resolvingIds, setResolvingIds] = useState<string[]>([]);
  const [action, setAction] = useState<'RELEASE' | 'VETO'>('RELEASE');
  const [resolveReason, setResolveReason] = useState('');
  const [saving, setSaving] = useState(false);

  const queryKey = ['sales', 'payment-number-reservations', user?.tenantId];
  const query = useQuery({ queryKey, queryFn: () => paymentsService.getNumberReservations(), enabled: open });
  const items = query.data?.items || [];
  const active = items.filter((item) => item.status === 'RESERVED');
  const term = search.trim().toLowerCase();
  const rows = (view === 'active' ? active : items.filter((item) => item.status !== 'RESERVED'))
    .filter((item) => !term || matchesDocumentNumber(item.number, term, true) || `${item.reason} ${item.resolutionReason || ''}`.toLowerCase().includes(term));
  const selectedIds = selected.filter((id) => active.some((item) => item.id === id));
  const resolving = active.filter((item) => resolvingIds.includes(item.id));
  const values = parseNumbers(numbersText);

  const run = async (task: () => Promise<unknown>, success: string, done: () => void) => {
    setSaving(true);
    try {
      await task();
      toast.success(success);
      done();
    } catch (error) {
      const failure = error as { message?: string; response?: { data?: { message?: string | string[] } } };
      const message = failure.response?.data?.message || failure.message || 'No se pudo completar la operación.';
      toast.error(Array.isArray(message) ? message.join(' ') : message);
    } finally {
      await queryClient.invalidateQueries({ queryKey });
      setSaving(false);
    }
  };

  const reserve = () => {
    if (!values) { toast.error('Escribe números o rangos válidos (máximo 100). Ejemplo: 150, 152, 160-165.'); return; }
    if (reason.trim().length < 5) { toast.error('Indica el motivo (mínimo 5 caracteres).'); return; }
    void run(() => paymentsService.reserveNumbers(values, reason.trim()), values.length === 1 ? 'Número reservado.' : `${values.length} números reservados.`,
      () => { setNumbersText(''); setReason(''); setView('active'); });
  };

  const startResolve = (ids: string[]) => { setResolvingIds(ids); setAction('RELEASE'); setResolveReason(''); };

  const resolve = () => {
    if (resolveReason.trim().length < 5) { toast.error('Indica el motivo de la anulación (mínimo 5 caracteres).'); return; }
    void run(() => paymentsService.resolveNumberReservations(resolving.map((item) => item.id), action, resolveReason.trim()),
      action === 'RELEASE' ? 'Reserva anulada. El número queda como siguiente en usarse.' : 'Reserva anulada y número vetado.',
      () => { setResolvingIds([]); setSelected([]); });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92vh] w-[calc(100%-1rem)] !max-w-5xl flex-col gap-4 overflow-y-auto rounded-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><BookmarkCheck className="size-5 text-primary" /> Números reservados</DialogTitle>
          <DialogDescription>Aparta números de recibo para que no se asignen solos. Después puedes usarlos en un pago, liberarlos o vetarlos.</DialogDescription>
        </DialogHeader>

        {canManage && (
          <form className="grid gap-3 rounded-2xl border border-border/50 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto] sm:items-end" onSubmit={(event) => { event.preventDefault(); reserve(); }}>
            <label className="min-w-0 space-y-1">
              <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Números</span>
              <Input value={numbersText} onChange={(event) => setNumbersText(event.target.value)} placeholder="150, 152, 160-165" className="font-mono" />
            </label>
            <label className="min-w-0 space-y-1">
              <span className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Motivo</span>
              <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ej.: talonario entregado al cobrador" maxLength={500} />
            </label>
            <Button type="submit" disabled={saving}>Reservar</Button>
            {values?.length === 1 && query.data?.prefix && <div className="sm:col-span-3"><DocumentNumberAvailability check={{ mode: 'create', kind: 'payments' }} value={`${query.data.prefix}-${String(values[0]).padStart(3, '0')}`} /></div>}
            <p className="text-xs text-muted-foreground sm:col-span-3">
              Serie <strong className="font-mono text-foreground">{query.data?.prefix || '—'}</strong>. Siguiente automático: <strong className="font-mono text-foreground">{query.data?.nextNumber || '—'}</strong>.
              {values && values.length > 1 && ` Se reservarán ${values.length} números.`}
            </p>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant={view === 'active' ? 'default' : 'outline'} onClick={() => setView('active')}>Reservados ({active.length})</Button>
          <Button type="button" size="sm" variant={view === 'history' ? 'default' : 'outline'} onClick={() => { setView('history'); setSelected([]); setResolvingIds([]); }}>Historial ({items.length - active.length})</Button>
          <Input aria-label="Buscar número o motivo" placeholder="Buscar número o motivo..." value={search} onChange={(event) => setSearch(event.target.value)} className="h-9 w-full sm:ml-auto sm:w-64" />
          {view === 'active' && canManage && selectedIds.length > 0 && (
            <Button type="button" size="sm" variant="destructive" onClick={() => startResolve(selectedIds)}>Anular seleccionados ({selectedIds.length})</Button>
          )}
        </div>

        {resolving.length > 0 && (
          <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] p-4">
            <p className="text-sm font-bold">Anular la reserva de <span className="font-mono">{resolving.map((item) => item.number).join(', ')}</span></p>
            <div className="space-y-2 text-sm">
              <label className="flex items-start gap-2"><input type="radio" name="reservation-action" checked={action === 'RELEASE'} onChange={() => setAction('RELEASE')} className="mt-1" /> <span><strong>Liberar</strong>: {resolving.length > 1 ? 'serán los siguientes en usarse, del menor al mayor.' : 'será el siguiente en usarse.'}</span></label>
              {canVeto && <label className="flex items-start gap-2"><input type="radio" name="reservation-action" checked={action === 'VETO'} onChange={() => setAction('VETO')} className="mt-1" /> <span><strong>Vetar</strong>: no se podrá usar (se puede levantar en Configuración de ventas).</span></label>}
            </div>
            <Textarea aria-label="Motivo de la anulación" placeholder="Motivo de la anulación" value={resolveReason} onChange={(event) => setResolveReason(event.target.value)} maxLength={500} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setResolvingIds([])}>Cancelar</Button>
              <Button type="button" disabled={saving} onClick={resolve}>{action === 'RELEASE' ? 'Anular y liberar' : 'Anular y vetar'}</Button>
            </div>
          </div>
        )}

        <div className="min-h-32 space-y-2">
          {query.isPending && <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Cargando...</p>}
          {query.isError && <p role="alert" className="py-8 text-center text-sm text-destructive">No se pudieron cargar las reservas. <button type="button" className="underline" onClick={() => void query.refetch()}>Reintentar</button></p>}
          {query.data && !rows.length && <p className="py-8 text-center text-sm text-muted-foreground">{term ? 'Sin coincidencias.' : view === 'active' ? 'No hay números reservados.' : 'Todavía no hay historial.'}</p>}
          {rows.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border/50 p-3">
              {view === 'active' && canManage && (
                <input type="checkbox" aria-label={`Seleccionar ${item.number}`} checked={selected.includes(item.id)} onChange={(event) => setSelected((current) => event.target.checked ? [...current, item.id] : current.filter((id) => id !== item.id))} />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-black">{item.number}</span>
                  <Badge variant="outline" className="text-[10px]">{STATUS_LABELS[item.status]}</Badge>
                </div>
                <p className="break-words text-sm">{item.reason}</p>
                <p className="text-xs text-muted-foreground">Reservado por {item.reservedByName || 'usuario'} · {new Date(item.createdAt).toLocaleString('es-NI')}</p>
                {item.status !== 'RESERVED' && item.resolvedAt && (
                  <p className="break-words text-xs text-muted-foreground">{item.resolutionReason ? `Anulada: ${item.resolutionReason} · ` : ''}{item.resolvedByName ? `${item.resolvedByName} · ` : ''}{new Date(item.resolvedAt).toLocaleString('es-NI')}</p>
                )}
              </div>
              {item.status === 'RESERVED' && (
                <div className="flex gap-2">
                  {canUse && <Button type="button" size="sm" onClick={() => onUse(item)}>Usar en un pago</Button>}
                  {canManage && <Button type="button" size="sm" variant="outline" onClick={() => startResolve([item.id])}>Anular</Button>}
                </div>
              )}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
