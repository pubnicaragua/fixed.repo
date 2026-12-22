import { api } from './api';

export interface CustomerDebitNote { id: string; number: string; date: string; concept: string; amount: number; currency: string; settlement: 'BANK' | 'CASH' | 'RECEIVABLE'; bankAccountId: string | null; pendingCollection?: boolean; collectedAt?: string | null; collectedVia?: 'BANK' | 'CASH' | null; collectedReference?: string | null; status: 'ACTIVE' | 'CANCELLED'; cancelReason: string | null; customerId: string; customerName: string; invoiceId: string | null }
export interface CustomerDebitNoteInput { number: string; customerId: string; invoiceId?: string; date: string; concept: string; amount: number; settlement: 'BANK' | 'CASH' | 'RECEIVABLE'; method?: string; bankAccountId?: string; debitAccountId?: string; creditAccountId?: string; priceAdjustments?: Array<{ invoiceItemId: string; newPrice: number; quantity?: number }> }

export const customerDebitNotesService = {
  list: (params?: { from?: string; to?: string; invoiceId?: string }, signal?: AbortSignal) => api.get<CustomerDebitNote[]>('/customer-debit-notes', { params, signal }),
  receivable: (customerId?: string) => api.get<Array<CustomerDebitNote & { customerTaxId?: string }>>('/customer-debit-notes/receivable', { params: { customerId } }),
  options: (signal?: AbortSignal) => api.get<{ bankOptional: boolean }>('/customer-debit-notes/options', { signal }),
  create: (data: CustomerDebitNoteInput) => api.post<CustomerDebitNote>('/customer-debit-notes', data),
  collect: (id: string, data: { reference: string; via?: 'BANK' | 'CASH'; method?: string; bankAccountId?: string; date?: string }) => api.post<CustomerDebitNote>(`/customer-debit-notes/${id}/collect`, data),
  cancel: (id: string, reason: string) => api.post<CustomerDebitNote>(`/customer-debit-notes/${id}/cancel`, { reason }),
};
