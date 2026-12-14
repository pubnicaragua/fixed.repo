/**
 * Cobros que todavía no tienen recibo de caja asignado: el sistema guarda una marca interna (PEND-RC-n)
 * para distinguirlos, pero en pantalla y en los impresos el número va en blanco.
 */
const PENDING_RECEIPT = /PEND-RC-[\d-]+/gi;

export const receiptNumberLabel = (number?: string | null) => String(number || '').replace(PENDING_RECEIPT, '');
export const ledgerReceiptLabel = (number?: string | null) => String(number || '').replace(PENDING_RECEIPT, 's/n');
