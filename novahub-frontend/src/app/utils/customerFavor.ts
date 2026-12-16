import { getPaymentChangeBase, type PaymentSettlementLine } from './paymentSettlement';

/** Medios que no dan vuelto: su excedente queda como saldo a favor del cliente. */
const SURPLUS_METHODS = new Set(['TRANSFER', 'CARD', 'CHECK', 'QR', 'VOUCHER']);

export interface FavorSurplusLine {
  method: string;
  amount: number;
  currency?: string;
  exchangeRate?: number;
  bankAccountId?: string;
  reference?: string;
  cardCommissionPercent?: number;
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Separa de las líneas de cobro lo que sobra del saldo en medios sin vuelto (empezando por la última).
 * El efectivo no se toca: su excedente sigue siendo vuelto.
 */
export function splitFavorSurplus<T extends PaymentSettlementLine & { method: string }>(
  lines: T[],
  balanceBase: number,
  getBaseAmount: (line: T) => number,
): { lines: T[]; favorSurplus: FavorSurplusLine[]; surplusBase: number } {
  const excess = getPaymentChangeBase(lines, balanceBase, getBaseAmount);
  const withoutCash = lines.filter((line) => line.method !== 'CASH');
  let remaining = Math.min(excess, getPaymentChangeBase(withoutCash, balanceBase, getBaseAmount));
  const result = [...lines];
  const favorSurplus: FavorSurplusLine[] = [];
  let surplusBase = 0;
  for (let index = result.length - 1; index >= 0 && remaining > 0.005; index -= 1) {
    const line: any = result[index];
    if (!SURPLUS_METHODS.has(line.method)) continue;
    const lineBase = getBaseAmount(line);
    if (lineBase <= 0) continue;
    const takenBase = Math.min(lineBase, remaining);
    const amount = round2(Number(line.amount) * (takenBase / lineBase));
    if (amount <= 0) continue;
    favorSurplus.unshift({
      method: line.method, amount, currency: line.currency, exchangeRate: line.exchangeRate,
      bankAccountId: line.bankAccountId, reference: line.reference, cardCommissionPercent: line.cardCommissionPercent,
    });
    result[index] = { ...line, amount: round2(Number(line.amount) - amount) };
    remaining -= takenBase;
    surplusBase += takenBase;
  }
  return { lines: result.filter((line) => Number(line.amount) > 0), favorSurplus, surplusBase: round2(surplusBase) };
}
