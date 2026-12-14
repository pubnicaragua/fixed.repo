/**
 * Lo que queda sin aplicar de un anticipo, en moneda base. El monto aplicado se guarda en la moneda del recibo,
 * así que primero se resta en esa moneda y después se convierte (restarlo del valor en córdobas infla los dólares).
 */
export function freeAdvanceBase(payment: { amount?: unknown; baseAmount?: unknown; advanceAppliedAmount?: unknown }) {
  const amount = Number(payment.amount || 0);
  if (amount <= 0) return 0;
  const free = Math.max(0, amount - Number(payment.advanceAppliedAmount || 0));
  const rate = Number(payment.baseAmount ?? amount) / amount;
  return Math.round(free * rate * 100) / 100;
}
