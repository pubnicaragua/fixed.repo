import { toast } from '@/app/services/toast';

/** Estilo rojo sólido y llamativo para toda alerta de stock insuficiente en Ventas. */
export const STOCK_ALERT_STYLE = {
  background: '#dc2626',
  color: '#ffffff',
  border: '2px solid #991b1b',
  fontWeight: 800,
  boxShadow: '0 8px 24px rgba(220, 38, 38, 0.45)',
} as const;

export const toastInsufficientStock = (message: string, options: Record<string, unknown> = {}) =>
  toast.error(message, { ...options, duration: 8000, style: STOCK_ALERT_STYLE, className: 'stock-alert-toast' });
