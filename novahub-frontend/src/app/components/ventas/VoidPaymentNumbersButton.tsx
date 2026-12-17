import { useState } from 'react';
import { FileX2 } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { Button } from '../ui/button';
import { DropdownMenuItem } from '../ui/dropdown-menu';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input } from '../ui/input';
import { DINICO_FORMS_FEATURE } from './dinico/DinicoFormButton';

/** Registra como anulados los recibos de caja que salieron en blanco o dañadas. */
export function VoidPaymentNumbersButton({ onSaved, asMenuItem = false }: { onSaved: () => unknown; asMenuItem?: boolean }) {
  const { canPerform } = useAuth();
  const enabled = useEnabledTenantFeatures().has(DINICO_FORMS_FEATURE);
  const [open, setOpen] = useState(false);
  const [numbers, setNumbers] = useState('');
  const [reason, setReason] = useState('Hoja en blanco');
  const [saving, setSaving] = useState(false);
  if (!enabled || !canPerform('ACCOUNTING_INVOICE_AUDIT', 'approveCancellation')) return null;

  return <>
    {asMenuItem ? (
      <DropdownMenuItem onSelect={(event) => { event.preventDefault(); setOpen(true); }}><FileX2 className="size-4" /> Registrar recibo anulado</DropdownMenuItem>
    ) : (
      <Button type="button" variant="outline" className="rounded-xl text-[10px] font-black uppercase tracking-widest" onClick={() => setOpen(true)}>
        <FileX2 className="mr-1 size-4" />Registrar recibo anulado
      </Button>
    )}
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => { if (!saving) setOpen(next); }}
      title="Registrar recibo anulado"
      description="Para recibos que salieron en blanco, dañados o que se anularon mal: escribe el consecutivo impreso. Queda anulado, sin cliente, factura ni asiento, y el número no se vuelve a usar."
      confirmLabel="Registrar como anulado"
      variant="destructive"
      loading={saving}
      children={<div className="space-y-3 text-left text-xs font-semibold">
        <label className="block">Número (varios separados por coma)
          <Input value={numbers} onChange={(event) => setNumbers(event.target.value)} placeholder="0031785, 0031786" className="mt-1" disabled={saving} />
        </label>
        <label className="block">Motivo
          <Input value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} className="mt-1" disabled={saving} />
        </label>
      </div>}
      onConfirm={async () => {
        if (!numbers.trim() || !reason.trim()) { toast.error('Escriba el número y el motivo'); return false; }
        setSaving(true);
        try {
          const result: any = await api.post('/sales/payments/void-numbers', { numbers, reason: reason.trim() });
          toast.success(`Registrados como anulados: ${result.numbers.join(', ')}`);
          setNumbers('');
          setOpen(false);
          await onSaved();
        } catch (error) {
          toast.error(getApiErrorMessage(error, 'No se pudo registrar.'));
          return false;
        } finally {
          setSaving(false);
        }
      }}
    />
  </>;
}
