import { useState } from 'react';
import { Hash } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input } from '../ui/input';
import { Textarea } from '../ui/textarea';

/** Ajuste temporal de arranque: el administrador o quien tenga «Cambiar número», con la numeración habilitada para la empresa. */
export function EditInvoiceNumberButton({ invoiceId, number, suggestedNumber = '', onSaved }: { invoiceId: string; number: string; suggestedNumber?: string; onSaved: (number: string) => unknown }) {
  const { user, canPerform } = useAuth();
  const enabled = useEnabledTenantFeatures().has('SALES_EDIT_NEXT_INVOICE');
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(number);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  if (!enabled || !(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'))) return null;

  return <>
    <Button type="button" variant="outline" className="rounded-xl" onClick={() => { setValue(!number || number.startsWith('PEND-') ? suggestedNumber : number); setReason(''); setOpen(true); }}>
      <Hash className="mr-2 size-4" />{number && !number.startsWith('PEND-') ? 'Editar número' : 'Asignar número'}
    </Button>
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => { if (!saving) setOpen(next); }}
      title={number ? `Cambiar el número de ${number}` : 'Asignar número a la factura'}
      description="Escribe el número completo y el motivo. El cambio se aplicará inmediatamente y quedará en el historial."
      confirmLabel="Guardar número"
      loading={saving}
      children={<div className="space-y-3"><Input value={value} maxLength={30} onChange={(event) => setValue(event.target.value)} aria-label="Nuevo número de factura" disabled={saving} /><Textarea value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} aria-label="Motivo del cambio de número" placeholder="Motivo del cambio (mínimo 5 caracteres)" disabled={saving} /></div>}
      onConfirm={async () => {
        if (!value.trim() || value.trim() === number || reason.trim().length < 5) return false;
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
