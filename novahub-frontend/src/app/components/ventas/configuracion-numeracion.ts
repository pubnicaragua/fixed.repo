import { api } from '../../services/api';

export type NumberState = 'USED' | 'CANCELLED' | 'FREED' | 'UNUSED' | 'VETOED' | 'NEXT';
export type CensusFilter = 'AVAILABLE' | 'CANCELLED' | 'ALL';

export interface Census {
  label: string;
  editable: boolean;
  prefix: string;
  nextNumber: string | null;
  prefixes: Array<{ prefix: string; documents: number }>;
  minimumValue: number;
  summary: { highest: string; lowest: string; lowestFree: string | null; used: number; available: number; cancelled: number; vetoed: number; unrecognized: number } | null;
  rows: Array<{ state: NumberState; from: number; count: number; number: string; numberTo: string | null; documents: Array<{ id: string; number: string; status: string | null; date: string | null; documentType?: string }> }>;
  total: number;
  page: number;
  pageSize: number;
}

export interface FoundDocument { id: string; number: string; status?: string; date: string }
export interface NumberVeto { id: string; number: string; reason: string; actorId: string; actorName: string; createdAt: string }
export interface NumberVetoEvent { id: string; number: string; eventType: 'VETOED' | 'LIFTED'; reason: string; actorId: string; actorName: string; createdAt: string }
export interface NumberingApprovalRequest {
  id: string;
  changeType: string;
  targetKey: string;
  currentValue: string | null;
  proposedValue: Record<string, unknown>;
  reason: string;
  requestedById: string;
  requestedByName: string;
  requestedAt: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedById: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  reviewReason: string | null;
}

export type OpenDocument = (type: string, id: string, number: string) => void;

export const DOCUMENT_NAME: Record<string, string> = {
  INVOICE: 'una factura', ESTIMATE: 'una cotización', SALES_ORDER: 'una orden de venta',
  PAYMENT_RECEIVED: 'un pago recibido', CREDIT_NOTE: 'un crédito', SALES_RETURN: 'una nota de crédito',
};

export const DOCUMENT_TYPES = [
  { id: 'INVOICE', label: 'Facturas', editable: true },
  { id: 'ESTIMATE', label: 'Cotizaciones', editable: true },
  { id: 'SALES_ORDER', label: 'Órdenes de venta', editable: true },
  { id: 'REMISSION', label: 'Remisiones', editable: false },
  { id: 'PAYMENT_RECEIVED', label: 'Pagos recibidos', editable: true },
  { id: 'CREDIT_NOTE', label: 'Créditos', editable: true },
  { id: 'SALES_RETURN', label: 'Notas de crédito', editable: true },
];

export const numberingService = {
  census: (params: { type: string; prefix?: string; filter: CensusFilter; state?: NumberState | 'ALL'; search?: string; numberFrom?: string; numberTo?: string; dateFrom?: string; dateTo?: string; page: number; pageSize?: number }) => api.get<Census>('/sales/numbering/census', { params }),
  documents: (type: string, q: string) => api.get<FoundDocument[]>('/sales/numbering/documents', { params: { type, q } }),
  correct: (data: { type: string; id: string; expectedNumber: string; number: string; reason: string; confirmed: boolean }, key: string) =>
    api.idempotentPost<{ id: string; changeType: string; status: 'PENDING'; requestedAt: string }>('/sales/numbering/correct', data, key),
  getSeriesMinimum: (type: string, prefix: string) => api.get<{ type: string; prefix: string; minimumValue: number }>('/sales/numbering/series-minimum', { params: { type, prefix } }),
  saveSeriesMinimum: (data: { type: string; prefix: string; minimumValue: number; reason: string }) => api.put<{ id: string; status: 'PENDING'; changeType: string }>('/sales/numbering/series-minimum', data),
  getApprovalRequests: (status: 'PENDING' | 'HISTORY', page = 1, pageSize = 20) => api.get<{ items: NumberingApprovalRequest[]; total: number; page: number; pageSize: number; pages: number }>('/sales/numbering/approval-requests', { params: { status, page, pageSize } }),
  reviewApprovalRequest: (id: string, decision: 'APPROVE' | 'REJECT', reason: string) => api.post<{ id: string; status: 'APPROVED' | 'REJECTED'; reviewedAt: string }>(`/sales/numbering/approval-requests/${id}/review`, { decision, reason }),
  veto: (data: { type: string; prefix: string; number: string; reason: string }) => api.post<NumberVeto>('/sales/numbering/vetoes', data),
  getVetoes: (type: string, prefix: string, page = 1, pageSize = 20) => api.get<{ items: NumberVeto[]; total: number; page: number; pageSize: number }>('/sales/numbering/vetoes', { params: { type, prefix, page, pageSize } }),
  getVetoEvents: (type: string, prefix: string, page = 1, pageSize = 20) => api.get<{ items: NumberVetoEvent[]; total: number; page: number; pageSize: number }>('/sales/numbering/veto-events', { params: { type, prefix, page, pageSize } }),
  liftVeto: (id: string, reason: string) => api.post(`/sales/numbering/vetoes/${id}/lift`, { reason }),
};
