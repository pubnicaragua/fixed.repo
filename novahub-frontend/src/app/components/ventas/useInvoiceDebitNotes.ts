import { useAuth } from '../../contexts/AuthContext';
import { useEnabledTenantFeatures } from '../../hooks/useEnabledTenantFeatures';
import { useSalesGeneralSettings } from '../../hooks/useSalesGeneralSettings';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { customerDebitNotesService } from '../../services/customer-debit-notes.service';
import { DINICO_FORMS_FEATURE } from './dinico/DinicoFormButton';

/** Notas de débito vigentes de una factura (la misma consulta que usa el diálogo para registrarlas). */
export function useInvoiceDebitNotes(invoiceId: string | undefined, open: boolean) {
  const { canPerform } = useAuth();
  const dinico = useEnabledTenantFeatures().has(DINICO_FORMS_FEATURE);
  const detail = useSalesGeneralSettings().data?.creditNoteDetailEnabled === true;
  const query = useTenantQuery(['customer-debit-notes', invoiceId || ''], (signal) => customerDebitNotesService.list({ invoiceId }, signal), {
    enabled: open && Boolean(invoiceId) && (dinico || detail) && canPerform('SALES_CREDIT_NOTES', 'view'),
  });
  // El panel se reutiliza entre facturas: solo cuentan las notas de la que está abierta.
  return (query.data || []).filter((note) => note.invoiceId === invoiceId && note.status !== 'CANCELLED');
}
