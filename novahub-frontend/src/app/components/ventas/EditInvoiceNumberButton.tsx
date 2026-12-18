import { useEffect, useState } from 'react';
import { Hash, X } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { invoicesService } from '../../services/ventas.service';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';
import { NumberAvailabilityFeedback } from './DocumentNumberAvailability';
import { useDocumentNumberAvailability } from '../../hooks/useDocumentNumberAvailability';

/**
 * Ajuste temporal de arranque: el administrador o quien tenga «Cambiar número», con la numeración habilitada para la empresa.
 * En una factura sin número el valor no se asigna al instante: queda reservado y la factura lo toma al cambiar de estado
 * (cobro, crédito o impresión), siempre que siga libre en ese momento.
 */
export function EditInvoiceNumberButton({ invoiceId, number, suggestedNumber = '', onSaved }: { invoiceId: string; number: string; suggestedNumber?: string; onSaved: (number: string) => unknown }) {
  const { user, canPerform } = useAuth();
  const enabled = useEnabledTenantFeatures().has('SALES_EDIT_NEXT_INVOICE');
  const pending = !number || number.startsWith('PEND-');
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(number);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [reserved, setReserved] = useState('');
  const shownReserved = pending ? reserved : '';
  const allowed = enabled && Boolean(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'));
  const availability = useDocumentNumberAvailability({ mode: 'edit', kind: 'invoices', id: invoiceId }, value, allowed && open && (pending || value.trim().toUpperCase() !== number.toUpperCase()));

  useEffect(() => {
    if (!allowed || !pending) return;
    let active = true;
    invoicesService.getNumberReservation(invoiceId)
      .then((result) => { if (active) setReserved(result?.number || ''); })
      .catch(() => { if (active) setReserved(''); });
    return () => { active = false; };
  }, [allowed, pending, invoiceId]);

  if (!allowed) return null;

  const clearReservation = async () => {
    setSaving(true);
    try {
      await invoicesService.clearNumberReservation(invoiceId);
      setReserved('');
      toast.success('Se quitó el número reservado. La factura tomará el siguiente de la serie.');
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo quitar el número reservado.'));
    } finally {
      setSaving(false);
    }
  };

  return <>
    <Button type="button" variant="outline" className="rounded-xl" onClick={() => { setValue(pending ? (reserved || suggestedNumber) : number); setReason(''); setOpen(true); }}>
      <Hash className="mr-2 size-4" />{pending ? (reserved ? 'Cambiar número reservado' : 'Reservar número') : 'Editar número'}
    </Button>
    {pending && shownReserved && <>
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">Reservado: <strong className="font-mono text-foreground">{shownReserved}</strong></span>
      <Button type="button" variant="ghost" size="sm" className="rounded-xl" disabled={saving} onClick={() => void clearReservation()} aria-label="Quitar número reservado"><X className="mr-1 size-3.5" />Quitar</Button>
    </>}
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => { if (!saving) setOpen(next); }}
      title={pending ? 'Reservar número para la factura' : `Cambiar el número de ${number}`}
      description={pending
        ? 'El número queda reservado y la factura lo tomará al cobrarse, pasar a crédito o imprimirse, si sigue libre en ese momento. Si ya está en uso, no se guarda.'
        : 'Escribe el número completo y el motivo. El cambio se aplicará inmediatamente y quedará en el historial.'}
      confirmLabel={pending ? 'Reservar número' : 'Guardar número'}
      loading={saving}
      disabled={!availability.data?.available || (!pending && reason.trim().length < 5)}
      children={<div className="space-y-3"><Input value={value} maxLength={30} onChange={(event) => setValue(event.target.value)} aria-label={pending ? 'Número a reservar' : 'Nuevo número de factura'} disabled={saving} /><NumberAvailabilityFeedback check={availability} /><Textarea value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} aria-label="Motivo del cambio de número" placeholder={pending ? 'Motivo (opcional)' : 'Motivo del cambio (mínimo 5 caracteres)'} disabled={saving} /></div>}
      onConfirm={async () => {
        if (!value.trim() || !availability.data?.available) return false;
        if (pending) {
          setSaving(true);
          try {
            const result = await invoicesService.reserveNumber(invoiceId, { number: value.trim(), reason: reason.trim() || undefined });
            setReserved(result.number || '');
            toast.success(`El número ${result.number} quedó reservado. La factura lo tomará al cambiar de estado.`);
            setOpen(false);
            await onSaved(result.number || '');
          } catch (error) {
            toast.error(getApiErrorMessage(error, 'No se pudo reservar el número.'));
            return false;
          } finally {
            setSaving(false);
          }
          return;
        }
        if (value.trim() === number || reason.trim().length < 5) return false;
        setSaving(true);
        try {
          const result: any = await api.put(`/sales/invoices/${invoiceId}/number`, { expectedNumber: number, number: value.trim(), reason: reason.trim() });
          toast.success(`La factura ahora es ${result.number}. Se guardó el motivo en el historial.`);
          setOpen(false);
          await onSaved(result.number);
        } catch (error) {
          toast.error(getApiErrorMessage(error, 'No se pudo cambiar el número.'));
          return false;
        } finally {
          setSaving(false);
        }
      }}
    />
  </>;
}
