/** Historial completo de un cliente: cada factura (cargo) y cada recibo (abono), con saldo corrido por moneda. */
export type LedgerLine = { date: string; number: string; detail: string; charge: number; credit: number; balance: number };
export type LedgerGroup = { currency: string; lines: LedgerLine[]; charged: number; credited: number; balance: number };

const day = (value?: string | null) => String(value || '').slice(0, 10);
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const HIDDEN = new Set(['VOIDED', 'CANCELLED', 'DRAFT']);

/** Banco o caja donde entró el dinero, según la cuenta del recibo («Banpro Cordobas» → «Banpro»). */
export const paymentBank = (payment: any) => String(payment?.account?.name || '').replace(/\s+(c[oó]rdobas|d[oó]lares)\s*$/i, '').trim();

export function buildCustomerLedger(invoices: any[], payments: any[]): LedgerGroup[] {
  const valid = invoices.filter((invoice) => !HIDDEN.has(String(invoice.status).toUpperCase()));
  const byId = new Map<string, any>(valid.map((invoice) => [invoice.id, invoice]));
  const applied = new Map<string, number>();
  type Move = Omit<LedgerLine, 'balance'> & { currency: string; kind: number };
  const moves: Move[] = valid.map((invoice) => ({
    currency: String(invoice.currency || 'NIO'), kind: 0, date: day(invoice.date), number: String(invoice.number || ''),
    detail: 'Factura', charge: Number(invoice.total || 0), credit: 0,
  }));

  for (const payment of payments) {
    const number = String(payment.number || '');
    if (/^ANULADA/i.test(number) || payment.isActive === false || Number(payment.amount) <= 0) continue;
    const invoiceId = payment.invoiceId || payment.invoice?.id;
    const invoice = invoiceId ? byId.get(invoiceId) : undefined;
    const receipt = `RC ${number.replace(/^0+/, '')}`;
    const bank = paymentBank(payment);
    const reference = `${bank ? ` · ${bank}` : ''}${payment.reference ? ` · ref. ${payment.reference}` : ''}`;
    const paymentCurrency = String(payment.currency || 'NIO');
    if (invoice) {
      const currency = String(invoice.currency || 'NIO');
      const rate = Number(payment.exchangeRate) || 1;
      const amount = round(paymentCurrency === currency ? Number(payment.amount) : currency === 'NIO' ? Number(payment.amount) * rate : Number(payment.amount) / rate);
      applied.set(invoice.id, (applied.get(invoice.id) || 0) + amount);
      moves.push({ currency, kind: 1, date: day(payment.date), number: receipt, detail: `Abono a ${invoice.number}${reference}`, charge: 0, credit: amount });
    } else if (!invoiceId && payment.isCustomerAdvance) {
      // Lo ya aplicado aparece como abono de cada factura; aquí solo queda el saldo a favor sin usar.
      const free = round(Number(payment.amount) - Number(payment.advanceAppliedAmount || 0));
      if (free > 0) moves.push({ currency: paymentCurrency, kind: 1, date: day(payment.date), number: receipt, detail: `Anticipo sin aplicar${reference}`, charge: 0, credit: free });
    }
  }

  // Notas de crédito y otros ajustes rebajan la factura sin recibo: se muestran para que el saldo cuadre.
  for (const invoice of valid) {
    const rest = round(Number(invoice.total || 0) - Number(invoice.balance || 0) - (applied.get(invoice.id) || 0));
    if (Math.abs(rest) < 0.01) continue;
    moves.push({ currency: String(invoice.currency || 'NIO'), kind: 2, date: day(invoice.date), number: String(invoice.number || ''), detail: 'Nota de crédito o ajuste', charge: rest < 0 ? -rest : 0, credit: rest > 0 ? rest : 0 });
  }

  moves.sort((a, b) => a.date.localeCompare(b.date) || a.kind - b.kind || a.number.localeCompare(b.number, 'es', { numeric: true }));
  const groups = new Map<string, LedgerGroup>();
  for (const { currency, kind: _kind, ...move } of moves) {
    const group = groups.get(currency) || { currency, lines: [], charged: 0, credited: 0, balance: 0 };
    group.charged = round(group.charged + move.charge);
    group.credited = round(group.credited + move.credit);
    group.balance = round(group.balance + move.charge - move.credit);
    group.lines.push({ ...move, balance: group.balance });
    groups.set(currency, group);
  }
  return [...groups.values()];
}

/** Recorta el historial a un rango de fechas; lo anterior entra como «Saldo anterior» para que el saldo siga cuadrando. */
export function filterLedger(groups: LedgerGroup[], from = '', to = ''): LedgerGroup[] {
  if (!from && !to) return groups;
  return groups.map((group) => {
    const before = from ? group.lines.filter((line) => line.date < from) : [];
    const inside = group.lines.filter((line) => (!from || line.date >= from) && (!to || line.date <= to));
    const opening = before.length ? before[before.length - 1].balance : 0;
    const lines = opening ? [{ date: from, number: '', detail: 'Saldo anterior', charge: 0, credit: 0, balance: opening }, ...inside] : inside;
    return {
      currency: group.currency, lines,
      charged: round(inside.reduce((acc, line) => acc + line.charge, 0)),
      credited: round(inside.reduce((acc, line) => acc + line.credit, 0)),
      balance: lines.length ? lines[lines.length - 1].balance : 0,
    };
  }).filter((group) => group.lines.length);
}
