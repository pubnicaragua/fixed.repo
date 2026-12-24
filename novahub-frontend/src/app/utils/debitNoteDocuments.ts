import type { Invoice } from '../types';
import { customerDebitNotesService } from '../services/customer-debit-notes.service';

/**
 * Las notas de débito con la forma de un documento por cobrar, para que aparezcan en los estados de cuenta y reportes.
 * No son facturas ni alteran ninguna: son un saldo del cliente, pendiente hasta marcarlas pagadas.
 */
export async function loadDebitNoteDocuments(customerId?: string): Promise<Invoice[]> {
  // Sin permiso o sin la función, el reporte se arma sin notas de débito.
  const notes = await customerDebitNotesService.receivable(customerId).catch(() => []);
  const documents = notes.map((note) => {
    const balance = note.collectedAt ? 0 : Math.round((Number(note.amount) - Number(note.collectedAmount || 0)) * 100) / 100;
    return {
      id: note.id, number: `ND-${note.number}`, date: note.date, dueDate: note.date, currency: note.currency || 'NIO',
      total: Number(note.amount), balance, amountPaid: Number(note.amount) - balance, status: balance <= 0 ? 'PAID' : balance < Number(note.amount) ? 'PARTIAL' : 'PENDING',
      customerId: note.customerId, customerName: note.customerName, customer: { id: note.customerId, name: note.customerName, taxId: note.customerTaxId || '' },
      debitNote: { concept: note.concept, invoiceId: note.invoiceId || null, paidAt: note.collectedAt || null, reference: note.collectedReference || null },
    };
  });
  return documents as unknown as Invoice[];
}
