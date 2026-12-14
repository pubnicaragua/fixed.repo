import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { api, getApiErrorMessage } from '../../services/api';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Input } from '../ui/input';

const day = (value?: string | null) => String(value || '').slice(0, 10);

/** Emisión y fecha de pago editables, aunque queden atrasadas: el administrador o quien tenga el permiso. */
export function EditInvoiceDatesButton({ invoice, onSaved }: { invoice: { id: string; number: string | null; status?: string; date?: string; dueDate?: string; creditTermDeadline?: string | null }; onSaved: () => unknown }) {
  const { user, canPerform } = useAuth();
  const enabled = useEnabledTenantFeatures().has('SALES_DINICO_CASH_FORMS');
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [saving, setSaving] = useState(false);
  if (!enabled || ['CANCELLED', 'VOIDED'].includes(String(invoice.status).toUpperCase()) || !(user?.isTenantAdmin || canPerform('SALES_INVOICES', 'editNumber'))) return null;

  return <>
    <Button type="button" variant="outline" className="rounded-xl" onClick={() => { setDate(day(invoice.date)); setPaymentDate(day(invoice.creditTermDeadline || invoice.dueDate)); setOpen(true); }}>
      <CalendarDays className="mr-2 size-4" />Editar fechas
    </Button>
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => { if (!saving) setOpen(next); }}
      title={`Fechas de ${invoice.number}`}
      description="Puede usar fechas atrasadas. El asiento contable se mueve al día de emisión."
      confirmLabel="Guardar fechas"
      loading={saving}
      children={<div className="space-y-3">
        <label className="block text-xs font-semibold">Fecha de emisión
          <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} disabled={saving} className="mt-1" />
        </label>
        <label className="block text-xs font-semibold">Fecha de pago
          <Input type="date" value={paymentDate} min={date} onChange={(event) => setPaymentDate(event.target.value)} disabled={saving} className="mt-1" />
        </label>
      </div>}
      onConfirm={async () => {
        if (!date || !paymentDate) { toast.error('Indique las dos fechas.'); return false; }
        setSaving(true);
        try {
          await api.put(`/sales/invoices/${invoice.id}/dates`, { date, paymentDate });
          toast.success('Fechas actualizadas');
          setOpen(false);
          await onSaved();
        } catch (error) {
          toast.error(getApiErrorMessage(error, 'No se pudieron cambiar las fechas.'));
          return false;
        } finally {
          setSaving(false);
        }
      }}
    />
  </>;
}
