/**
 * Cobros que todavía no tienen recibo de caja asignado: el sistema guarda una marca interna (PEND-RC-n)
 * para distinguirlos, pero en pantalla y en los impresos el número va en blanco.
 */
const PENDING_RECEIPT = /PEND-RC-[\d-]+/gi;

export const receiptNumberLabel = (number?: string | null) => String(number || '').replace(PENDING_RECEIPT, '');
/**
 * Un recibo que paga varias facturas se guarda con un sufijo (0031800, 0031800-2, 0031800-3) porque cada cobro necesita un número único,
 * pero para quien lo ve es un solo recibo: en pantalla e impresos se muestra sin sufijo.
 */
const PART_SUFFIX = /^((?:RC\s)?(?:[A-Z][A-Z0-9]*-)?0*\d+)-\d+$/i;
export const displayReceiptNumber = (number?: string | null) => receiptNumberLabel(number).replace(PART_SUFFIX, '$1');
export const ledgerReceiptLabel = (number?: string | null) => String(number || '').replace(PENDING_RECEIPT, 's/n').replace(PART_SUFFIX, '$1');
