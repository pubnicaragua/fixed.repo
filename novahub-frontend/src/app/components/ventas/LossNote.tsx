import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { salesReturnsService } from '../../services/ventas.service';
import { Button } from '../ui/button';
import { Combobox } from '../ui/Combobox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { NoteChargeAccountField } from './NoteChargeAccountField';

const selectClass = 'mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground';

export const isLossNote = (record: any) => record?.kind === 'LOSS' || Boolean(record?.isLoss);

/** Descuento registrado sin factura: se aplica después, igual que una pérdida. */
export const isPendingDiscount = (record: any) => record?.kind === 'DISCOUNT';
export const isDeferredNote = (record: any) => isLossNote(record) || isPendingDiscount(record);

/** Monto, responsable y cuentas contables de una nota por pérdida. */
export function LossNoteFields({ doc, onChange }: { doc: any; onChange: (patch: Record<string, unknown>) => void }) {
  const { user } = useAuth();
  const [search, setSearch] = useState('');
  const byDriver = doc.lossAssumedBy === 'DRIVER';
  const contextQuery = useQuery({
    queryKey: ['sales', 'loss-note-context', user?.tenantId, doc.customerId || '', doc.invoiceId || '', doc.driverEmployeeId || '', search],
    queryFn: ({ signal }) => salesReturnsService.getLossContext({
      customerId: doc.customerId || undefined,
      invoiceId: doc.invoiceId || undefined,
      driverEmployeeId: doc.driverEmployeeId || undefined,
      search: search || undefined,
    }, signal),
    placeholderData: (previous) => previous,
  });
  const context = contextQuery.data;

  // La cuenta elegida para un cliente no vale para otro.
  const previousCustomer = useRef(doc.customerId);
  useEffect(() => {
    if (previousCustomer.current === doc.customerId) return;
    previousCustomer.current = doc.customerId;
    onChange({ customerAccountId: '' });
  }, [doc.customerId, onChange]);

  // El conductor sale del viaje de la factura; las cuentas, de la ficha o de la coincidencia por nombre.
  useEffect(() => {
    if (!context || contextQuery.isPlaceholderData) return;
    const patch: Record<string, unknown> = {};
    if (byDriver && !doc.driverEmployeeId && context.driverEmployeeId) patch.driverEmployeeId = context.driverEmployeeId;
    if (context.customerAccountId && doc.customerAccountId !== context.customerAccountId) patch.customerAccountId = context.customerAccountId;
    if (byDriver && context.driverAccountId && doc.driverAccountId !== context.driverAccountId) patch.driverAccountId = context.driverAccountId;
    if (Object.keys(patch).length) onChange(patch);
  }, [context, contextQuery.isPlaceholderData, byDriver, doc.driverEmployeeId, doc.customerAccountId, doc.driverAccountId, onChange]);

  const accountOptions = (accounts: Array<{ id: string; code: string; name: string }> = []) =>
    accounts.map((account) => ({ value: account.id, label: `${account.code} — ${account.name}` }));
  // Con la cuenta ya resuelta en la ficha solo se informa; el selector aparece cuando falta.
  const resolved = (accounts: Array<{ id: string; code: string; name: string }> = [], id?: string | null) =>
    accountOptions(accounts).find((account) => account.value === id)?.label;
  const customerAccount = resolved(context?.customerAccounts, context?.customerAccountId);
  const driverAccount = byDriver ? resolved(context?.driverAccounts, context?.driverAccountId) : undefined;

  return <>
    <div><p className="mb-1 text-[10px] text-muted-foreground">Monto de la pérdida</p>
      <Input type="number" min="0" step="any" aria-label="Monto de la pérdida" className="h-8 text-xs" value={doc.total || ''} onChange={(event) => onChange({ total: Math.max(0, Number(event.target.value) || 0) })} /></div>
    <label className="text-[10px] text-muted-foreground">La asume
      <select aria-label="Quién asume la pérdida" className={selectClass} value={doc.lossAssumedBy || 'DRIVER'} onChange={(event) => onChange({ lossAssumedBy: event.target.value })}>
        <option value="DRIVER">El conductor (se le cobra)</option>
        <option value="COMPANY">La empresa</option>
      </select></label>
    {byDriver && <div className="min-w-0"><p className="mb-1 text-[10px] text-muted-foreground">Conductor</p>
      <Combobox ariaLabel="Conductor" placeholder="Buscar conductor…" onSearchChange={setSearch}
        options={(context?.employees || []).map((employee) => ({ value: employee.id, label: employee.name }))}
        value={doc.driverEmployeeId || ''} onChange={(driverEmployeeId) => onChange({ driverEmployeeId, driverAccountId: '' })} /></div>}
    {byDriver && doc.driverEmployeeId && !contextQuery.isFetching && !driverAccount && <div className="min-w-0"><p className="mb-1 text-[10px] text-muted-foreground">Cuenta por cobrar del conductor</p>
      <Combobox ariaLabel="Cuenta por cobrar del conductor" placeholder="Elegir cuenta…" options={accountOptions(context?.driverAccounts)}
        value={doc.driverAccountId || ''} onChange={(driverAccountId) => onChange({ driverAccountId })} /></div>}
    {doc.customerId && !contextQuery.isFetching && !customerAccount && <div className="min-w-0"><p className="mb-1 text-[10px] text-muted-foreground">Cuenta por cobrar del cliente</p>
      <Combobox ariaLabel="Cuenta por cobrar del cliente" placeholder="Automática por nombre o RUC" options={accountOptions(context?.customerAccounts)}
        value={doc.customerAccountId || ''} onChange={(customerAccountId) => onChange({ customerAccountId })} /></div>}
    {(customerAccount || driverAccount) && <p className="order-last text-[10px] text-muted-foreground sm:col-span-2">
      {[customerAccount && `Cuenta del cliente: ${customerAccount}`, driverAccount && `Cuenta del conductor: ${driverAccount}`].filter(Boolean).join(' · ')}
    </p>}
    {!byDriver && <NoteChargeAccountField field="deliveryLossExpense" value={doc.counterAccountId} onChange={(counterAccountId) => onChange({ counterAccountId })} />}
    {contextQuery.isError && <p role="alert" className="text-xs text-destructive sm:col-span-2">No se pudieron cargar los conductores y las cuentas.</p>}
  </>;
}

/** Elige la factura de una pérdida que quedó aprobada sin aplicar. */
export function ApplyLossNoteDialog({ note, invoices, loading, formatAmount, onClose, onApply }: {
  note: any | null;
  invoices: Array<{ id: string; number: string; balance: number }>;
  loading: boolean;
  formatAmount: (amount: number, currency?: string, rate?: number) => string;
  onClose: () => void;
  onApply: (invoiceId: string) => void;
}) {
  const [invoiceId, setInvoiceId] = useState('');
  return <Dialog open={Boolean(note)} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Aplicar a factura</DialogTitle>
        <DialogDescription>{note ? `${note.number} por ${formatAmount(Number(note.total || 0), note.currency, note.exchangeRate)}: se rebaja del saldo de la factura que elijas.` : ''}</DialogDescription>
      </DialogHeader>
      <Combobox ariaLabel="Factura a la que se aplica" placeholder={loading ? 'Cargando facturas…' : 'Seleccionar factura'}
        options={invoices.map((invoice) => ({ value: invoice.id, label: `${invoice.number} — saldo ${formatAmount(invoice.balance, note?.currency, note?.exchangeRate)}` }))}
        value={invoiceId} onChange={setInvoiceId} />
      {!loading && invoices.length === 0 && <p className="text-xs text-muted-foreground">El cliente no tiene facturas en esta moneda con saldo suficiente.</p>}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
        <Button type="button" disabled={!invoiceId} onClick={() => onApply(invoiceId)}>Aplicar</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
