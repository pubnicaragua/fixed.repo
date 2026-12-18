export type NotificationVoiceMode = 'DETAIL' | 'BASIC' | 'CHIME';

/** El orden importa: lo más específico primero (un pago "de factura" es un pago, no una factura). */
const SPOKEN_DOCUMENTS: Array<{ pattern: RegExp; label: string; feminine: boolean }> = [
  { pattern: /pagos?[ _]recib|payment[ _]received|sales[ _]pos[ _]payment|sales[ _]payment|^\s*(pago|abono|cobro)\b|registro de pago/i, label: 'Pago recibido', feminine: false },
  { pattern: /orden(es)? de venta/i, label: 'Orden de venta', feminine: true },
  { pattern: /orden(es)? de compra/i, label: 'Orden de compra', feminine: true },
  { pattern: /orden(es)? de consumo/i, label: 'Orden de consumo', feminine: true },
  { pattern: /cotizaci[oó]n|estimate/i, label: 'Cotización', feminine: true },
  { pattern: /nota de cr[eé]dito|^\s*cr[eé]dito /i, label: 'Nota de crédito', feminine: true },
  { pattern: /nota de d[eé]bito/i, label: 'Nota de débito', feminine: true },
  { pattern: /devoluci[oó]n/i, label: 'Devolución', feminine: true },
  { pattern: /solicitud de anulaci[oó]n/i, label: 'Solicitud de anulación', feminine: true },
  { pattern: /recibo/i, label: 'Recibo', feminine: false },
  { pattern: /factura|invoice/i, label: 'Factura', feminine: true },
];

/** Acción que se añade a la voz en modo detallado: [masculino, femenino]. */
const SPOKEN_ACTIONS: Array<[RegExp, [string, string]]> = [
  [/anulad|cancelad|void/i, ['anulado', 'anulada']],
  [/rechazad|rejected/i, ['rechazado', 'rechazada']],
  [/vencid|overdue/i, ['vencido', 'vencida']],
  [/vence|por vencer|reminder/i, ['por vencer', 'por vencer']],
  [/aprobad|approved/i, ['aprobado', 'aprobada']],
  [/pagad|\bpaid\b/i, ['pagado', 'pagada']],
  [/nuev[oa]|cread[oa]|emitid[oa]|registrad[oa]|recibid[oa]|created/i, ['nuevo', 'nueva']],
  [/actualizad[oa]|updated/i, ['actualizado', 'actualizada']],
];

export interface SpokenNotificationInput {
  title?: string;
  message?: string;
  metadata?: Record<string, unknown> | null;
}

export function normalizeNotificationVoiceMode(mode: unknown): NotificationVoiceMode {
  return mode === 'DETAIL' || mode === 'BASIC' ? mode : 'CHIME';
}

/** Texto que se dice en voz alta; vacío si el modo es solo sonido o no se reconoce el documento. */
export function spokenNotificationText(
  notification: SpokenNotificationInput | string,
  company: string,
  mode: NotificationVoiceMode,
): string {
  if (mode === 'CHIME') return '';
  const input: SpokenNotificationInput = typeof notification === 'string' ? { title: notification } : notification;
  const title = String(input.title || '');
  const metadata = input.metadata && typeof input.metadata === 'object' ? input.metadata : {};
  const kind = String(metadata.kind || '');
  const entityType = String(metadata.entityType || '');
  const status = String(metadata.status || '');
  // El tipo se decide primero por lo que declara el sistema (tipo de evento, entidad) y solo después por el título.
  // El evento va antes que la entidad: un cobro de caja tiene entidad INVOICE pero es un pago.
  const found = [kind, entityType, title]
    .map((source) => (source ? SPOKEN_DOCUMENTS.find(({ pattern }) => pattern.test(source)) : undefined))
    .find(Boolean);
  if (!found) return '';
  const parts = [found.label];
  if (mode === 'DETAIL') {
    const action = SPOKEN_ACTIONS.find(([pattern]) => pattern.test(`${title} ${kind} ${status}`));
    if (action) parts.push(action[1][found.feminine ? 1 : 0]);
  }
  if (company) parts.push(company);
  return parts.join(' ');
}
