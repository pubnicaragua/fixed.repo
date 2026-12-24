import { ledgerReceiptLabel } from './receiptNumber';
/** Historial completo de un cliente: cada factura (cargo) y cada recibo (abono), con saldo corrido por moneda. */
export type LedgerLine = { date: string; number: string; detail: string; charge: number; credit: number; balance: number; invoice?: string; settled?: number; products?: string[] };
export type ClosingDetail = { pending: { date: string; number: string; total: number; paid: number; open: number }[]; invoices: number; advances: number; balance: number };
export type LedgerGroup = { currency: string; lines: LedgerLine[]; charged: number; credited: number; balance: number };

const day = (value?: string | null) => String(value || '').slice(0, 10);
const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const HIDDEN = new Set(['VOIDED', 'CANCELLED', 'DRAFT']);
const ADJUSTMENT = 'Ajuste sin nota ni recibo';
const isCreditLine = (detail: string) => detail === ADJUSTMENT || detail.startsWith('Nota de crédito');

export type LedgerProduct = 'all' | 'diesel' | 'bunker' | 'gasolina';
export const LEDGER_PRODUCT_LABEL: Record<LedgerProduct, string> = { all: 'Todos', diesel: 'Diésel', bunker: 'Bunker', gasolina: 'Gasolina' };
const PRODUCT_PATTERNS: [Exclude<LedgerProduct, 'all'>, RegExp][] = [['diesel', /di[eé]sel/i], ['bunker', /b[uú]nker/i], ['gasolina', /gasolina/i]];
/** Combustibles que trae una factura, según la descripción, el nombre o la categoría de cada línea. */
export const invoiceProducts = (invoice: any, fuelByProductId?: Map<string, string>): string[] => {
  const items: any[] = Array.isArray(invoice?.items) ? invoice.items : [];
  const byCatalog = items.map((item) => fuelByProductId?.get(String(item?.productId || ''))).filter(Boolean) as string[];
  const text = items.map((item) => `${item?.description || ''} ${item?.product?.name || ''} ${item?.product?.category?.name || ''}`).join(' ');
  const byText = PRODUCT_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([key]) => key);
  return [...new Set([...byCatalog, ...byText])];
};

/** Banco o caja donde entró el dinero, según la cuenta del recibo («Banpro Cordobas» → «Banpro»). */
export const paymentBank = (payment: any) => String(payment?.account?.name || '').replace(/\s+(c[oó]rdobas|d[oó]lares)\s*$/i, '').trim();

/**
 * Dice qué hizo cada recibo: CANCELA (deja la factura en cero), ABONA (queda saldo) o ANTICIPO.
 * Si un mismo depósito se repartió en varias facturas, muestra también el total depositado.
 */
function markReceipts(moves: { number: string; detail: string; invoice?: string; settled?: number; credit: number; kind: number }[], invoices: any[], payments: any[]) {
  const totals = new Map<string, number>(invoices.map((invoice) => [String(invoice.number || ''), Number(invoice.total || 0)]));
  // Lo rebajado sin recibo (notas de crédito) se descuenta primero.
  const left = new Map(totals);
  for (const move of moves) if (isCreditLine(move.detail) && move.invoice) left.set(move.invoice, round((left.get(move.invoice) || 0) - (move.settled || 0)));
  const deposits = new Map<string, { total: number; parts: number; currency: string }>();
  const depositKey = (payment: any) => payment.reference ? `${day(payment.date)}|${payment.currency || 'NIO'}|${payment.reference}` : '';
  const keyByReceipt = new Map<string, string>();
  for (const payment of payments) {
    const key = depositKey(payment);
    if (!key || /^ANULADA/i.test(String(payment.number || '')) || Number(payment.amount) <= 0) continue;
    const item = deposits.get(key) || { total: 0, parts: 0, currency: String(payment.currency || 'NIO') };
    item.total = round(item.total + Number(payment.amount));
    item.parts += 1;
    deposits.set(key, item);
    keyByReceipt.set(`RC ${String(payment.number || '').replace(/^0+/, '')}`, key);
  }
  for (const move of moves) {
    if (move.detail.startsWith('Anticipo')) { move.detail = move.detail.replace(/^Anticipo/, 'ANTICIPO'); }
    else if (move.invoice && move.detail.startsWith('Abono a')) {
      const rest = round((left.get(move.invoice) || 0) - (move.settled || 0));
      left.set(move.invoice, rest);
      move.detail = move.detail.replace(/^Abono a/, rest <= 0.5 ? 'CANCELA' : 'ABONA');
    }
    const deposit = deposits.get(keyByReceipt.get(move.number) || '');
    if (deposit && deposit.parts > 1) move.detail += ` · parte de un depósito de ${deposit.currency === 'USD' ? 'US$' : 'C$'} ${deposit.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
}

export function buildCustomerLedger(invoices: any[], payments: any[], fuelByProductId?: Map<string, string>, returns: any[] = []): LedgerGroup[] {
  const valid = invoices.filter((invoice) => !HIDDEN.has(String(invoice.status).toUpperCase()));
  const byId = new Map<string, any>(valid.map((invoice) => [invoice.id, invoice]));
  const applied = new Map<string, number>();
  type Move = Omit<LedgerLine, 'balance'> & { currency: string; kind: number };
  // La factura ligada a una nota de débito es solo referencia: la nota se carga una vez y la factura no cambia.
  const numberById = new Map<string, string>(invoices.map((invoice) => [invoice.id, String(invoice.number || '')]));
  const appliedTo = (invoiceId?: string | null) => !invoiceId ? 'Sin factura aplicada' : numberById.has(invoiceId) ? `Aplicada a ${numberById.get(invoiceId)}` : 'Aplicada a una factura';
  const moves: Move[] = valid.map((invoice) => ({
    currency: String(invoice.currency || 'NIO'), kind: 0, date: day(invoice.date), number: String(invoice.number || ''),
    detail: invoice.debitNote ? `Nota de débito · ${invoice.debitNote.concept} · ${appliedTo(invoice.debitNote.invoiceId)}` : 'Factura', charge: Number(invoice.total || 0), credit: 0, invoice: String(invoice.number || ''),
  }));
  // Anticipo aplicado: el dinero cuenta en la fecha del anticipo; la aplicación solo salda la factura.
  const known = new Map<string, string>(payments.filter((payment) => payment.isCustomerAdvance && !/^ANULADA/i.test(String(payment.number || ''))).map((payment) => [payment.id, day(payment.date)]));
  const used = new Map<string, Map<string, number>>();

  for (const payment of payments) {
    const number = String(payment.number || '');
    if (/^ANULADA/i.test(number) || payment.isActive === false || Number(payment.amount) <= 0) continue;
    const invoiceId = payment.invoiceId || payment.invoice?.id;
    const invoice = invoiceId ? byId.get(invoiceId) : undefined;
    const receipt = `RC ${number.replace(/^0+/, '')}`;
    const bank = paymentBank(payment);
    const reference = `${bank ? ` · ${bank}` : ''}${payment.reference ? ` · ref. ${payment.reference}` : ''}`;
    const paymentCurrency = String(payment.currency || 'NIO');
    const note = payment.debitNoteId ? byId.get(payment.debitNoteId) : undefined;
    if (note) {
      // Recibo de una nota de débito: es un abono de esa nota (guarda el monto aplicado en moneda base).
      const amount = round(Number(payment.baseAmount) || Number(payment.amount));
      const key = String(note.number || '');
      applied.set(note.id, (applied.get(note.id) || 0) + amount);
      moves.push({ currency: String(note.currency || 'NIO'), kind: 1, date: day(payment.date), number: receipt, detail: `Abono a ${key}${reference}`, charge: 0, credit: amount, invoice: key, settled: amount });
    } else if (invoice) {
      const currency = String(invoice.currency || 'NIO');
      const rate = Number(payment.exchangeRate) || 1;
      // El monto en córdobas ya viene calculado y guardado con el recibo; reconvertir el monto en dólares (redondeado a 2 decimales) deja centavos de más.
      const storedBase = Number(payment.baseAmount);
      const amount = round(paymentCurrency === currency ? Number(payment.amount) : currency === 'NIO' && storedBase > 0 ? storedBase : currency === 'NIO' ? Number(payment.amount) * rate : Number(payment.amount) / rate);
      applied.set(invoice.id, (applied.get(invoice.id) || 0) + amount);
      const key = String(invoice.number || '');
      const sources: any[] = Array.isArray(payment.advanceAllocations) ? payment.advanceAllocations.filter((item: any) => known.has(item.paymentId)) : [];
      const weight = sources.reduce((acc, item) => acc + Number(item.amount || 0), 0);
      if (weight > 0) {
        for (const item of sources) {
          const byCurrency = used.get(item.paymentId) || new Map<string, number>();
          byCurrency.set(currency, (byCurrency.get(currency) || 0) + amount * (Number(item.amount) / weight));
          used.set(item.paymentId, byCurrency);
        }
        // Cuenta desde que existieron los dos (factura y anticipo), no desde el día en que se registró la aplicación.
        const since = [day(invoice.date), sources.map((item) => known.get(item.paymentId)!).sort()[0]].sort()[1];
        moves.push({ currency, kind: 2, date: since, number: receipt, detail: `Anticipo aplicado a ${key}`, charge: 0, credit: 0, invoice: key, settled: amount });
      } else {
        moves.push({ currency, kind: 1, date: day(payment.date), number: receipt, detail: `Abono a ${key}${reference}`, charge: 0, credit: amount, invoice: key, settled: amount });
      }
    } else if (!invoiceId && payment.isCustomerAdvance) {
      const free = round(Number(payment.amount) - Number(payment.advanceAppliedAmount || 0));
      if (free > 0) moves.push({ currency: paymentCurrency, kind: 1, date: day(payment.date), number: receipt, detail: `Anticipo sin aplicar${reference}`, charge: 0, credit: free });
    }
  }

  // Nota de débito marcada como pagada sin recibo: su abono sale en la fecha y con la referencia con que se marcó.
  for (const note of valid) {
    if (!note.debitNote?.paidAt) continue;
    const rest = round(Number(note.total || 0) - (applied.get(note.id) || 0));
    if (rest < 0.01) continue;
    const number = String(note.number || '');
    moves.push({ currency: String(note.currency || 'NIO'), kind: 1, date: day(note.debitNote.paidAt), number, detail: `Pago de nota de débito${note.debitNote.reference ? ` · ref. ${note.debitNote.reference}` : ''}`, charge: 0, credit: rest, invoice: number, settled: rest });
    applied.set(note.id, Number(note.total || 0));
  }

  for (const payment of payments) {
    for (const [currency, amount] of used.get(payment.id) || []) {
      moves.push({ currency, kind: 1, date: day(payment.date), number: `RC ${String(payment.number || '').replace(/^0+/, '')}`, detail: `Anticipo recibido${paymentBank(payment) ? ` · ${paymentBank(payment)}` : ''}${payment.reference ? ` · ref. ${payment.reference}` : ''}`, charge: 0, credit: round(amount) });
    }
  }

  // Cada nota de crédito sale con su número y la factura a la que se aplicó. Su monto solo reparte la rebaja que la
  // factura ya tiene sin recibo (nunca la supera), así que el saldo no cambia ni se cuenta dos veces.
  const unexplained = new Map<string, number>(valid.filter((invoice) => !invoice.debitNote).map((invoice) => [invoice.id, round(Number(invoice.total || 0) - Number(invoice.balance || 0) - (applied.get(invoice.id) || 0))]));
  const notes = returns.filter((note) => String(note.status).toUpperCase() === 'APPLIED').sort((a, b) => day(a.date).localeCompare(day(b.date)) || String(a.number).localeCompare(String(b.number), 'es', { numeric: true }));
  for (const note of notes) {
    const invoiceId = note.invoiceId || note.invoice?.id;
    const invoice = invoiceId ? byId.get(invoiceId) : undefined;
    const currency = String(invoice?.currency || note.currency || 'NIO');
    const noteCurrency = String(note.currency || 'NIO');
    const used = Number(note.appliedToInvoice || 0);
    const rate = Number(note.exchangeRate) || 1;
    const inInvoiceCurrency = round(noteCurrency === currency ? used : currency === 'NIO' ? used * rate : used / rate);
    const credit = invoice ? Math.max(0, Math.min(inInvoiceCurrency, unexplained.get(invoice.id) || 0)) : 0;
    if (invoice) unexplained.set(invoice.id, round((unexplained.get(invoice.id) || 0) - credit));
    // Cupón (sin factura ni productos): lo que falta por usar queda a favor; lo ya usado sale como abono de cada factura.
    const free = !invoiceId && !note.items?.length ? Math.max(0, round(Number(note.total || 0) - used)) : 0;
    const key = invoice ? String(invoice.number || '') : undefined;
    const money = (value: number) => `${noteCurrency === 'USD' ? 'US$' : 'C$'} ${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    // Si la nota vale más que lo que rebajó (el resto quedó a favor), se dice cuánto vale.
    const whole = noteCurrency === currency && Number(note.total || 0) - credit > 0.01 ? ` · nota de ${money(Number(note.total))}` : '';
    const target = invoice ? (credit > 0 ? `Aplicada a ${key}` : `De ${key}, sin rebajar su saldo`) + whole
      : invoiceId ? `De ${note.invoice?.number || 'una factura'} (anulada o fuera del historial)`
      : free > 0 ? `Sin factura aplicada · ${money(free)} a favor sin usar`
      : used > 0 ? 'Sin factura propia · usada como saldo a favor' : 'Sin factura aplicada';
    moves.push({ currency, kind: 2, date: day(note.date), number: String(note.number || ''), detail: `Nota de crédito${note.reason ? ` · ${note.reason}` : ''} · ${target}`, charge: 0, credit: credit || free, invoice: key, settled: credit });
  }

  // Rebajas sin recibo que ninguna nota explica: se muestran para que el saldo cuadre.
  for (const invoice of valid) {
    const rest = unexplained.get(invoice.id) ?? round(Number(invoice.total || 0) - Number(invoice.balance || 0) - (applied.get(invoice.id) || 0));
    if (Math.abs(rest) < 0.01) continue;
    moves.push({ currency: String(invoice.currency || 'NIO'), kind: 2, date: day(invoice.date), number: String(invoice.number || ''), detail: ADJUSTMENT, charge: rest < 0 ? -rest : 0, credit: rest > 0 ? rest : 0, invoice: String(invoice.number || ''), settled: rest > 0 ? rest : 0 });
  }

  moves.sort((a, b) => a.date.localeCompare(b.date) || a.kind - b.kind || a.number.localeCompare(b.number, 'es', { numeric: true }));
  markReceipts(moves, valid, payments);
  const productsByInvoice = new Map<string, string[]>(valid.map((invoice) => [String(invoice.number || ''), invoiceProducts(invoice, fuelByProductId)]));
  for (const move of moves) if (move.invoice) move.products = productsByInvoice.get(move.invoice) || [];
  const groups = new Map<string, LedgerGroup>();
  for (const { currency, kind: _kind, ...move } of moves) {
    const group = groups.get(currency) || { currency, lines: [], charged: 0, credited: 0, balance: 0 };
    group.charged = round(group.charged + move.charge);
    group.credited = round(group.credited + move.credit);
    group.balance = round(group.balance + move.charge - move.credit);
    group.lines.push({ ...move, number: ledgerReceiptLabel(move.number), balance: group.balance });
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

export type LedgerDocKind = 'all' | 'invoice' | 'receipt' | 'debit' | 'adjustment';

export const ledgerLineKind = (line: LedgerLine): Exclude<LedgerDocKind, 'all'> | 'opening' =>
  line.detail === 'Saldo anterior' ? 'opening' : line.detail === 'Factura' ? 'invoice' : line.detail.startsWith('Nota de débito') ? 'debit' : isCreditLine(line.detail) ? 'adjustment' : 'receipt';

/** Deja solo las facturas de un combustible y sus recibos; el saldo corrido se recalcula con esas líneas (lo que se debe de ese producto). */
export function filterLedgerProduct(groups: LedgerGroup[], product: LedgerProduct = 'all'): LedgerGroup[] {
  if (product === 'all') return groups;
  return groups.map((group) => {
    let balance = 0;
    const lines = group.lines.filter((line) => line.products?.includes(product)).map((line) => {
      // El anticipo aplicado a una factura cuenta como abono de esa factura (el recibo del anticipo no pertenece a ningún producto).
      const credit = line.detail.startsWith('Anticipo aplicado') ? round(line.credit + (line.settled || 0)) : line.credit;
      balance = round(balance + line.charge - credit);
      return { ...line, credit, balance };
    });
    return {
      currency: group.currency, lines,
      charged: round(lines.reduce((acc, line) => acc + line.charge, 0)),
      credited: round(lines.reduce((acc, line) => acc + line.credit, 0)),
      balance,
    };
  }).filter((group) => group.lines.length);
}

/** Filtra por tipo de documento (factura, recibo, nota de débito, nota de crédito/ajuste) y por número. El saldo corrido de cada línea se conserva. */
export function filterLedgerDocs(groups: LedgerGroup[], kind: LedgerDocKind = 'all', query = ''): LedgerGroup[] {
  const text = query.trim().toLowerCase();
  if (kind === 'all' && !text) return groups;
  return groups.map((group) => {
    const lines = group.lines.filter((line) => {
      const lineKind = ledgerLineKind(line);
      if (lineKind === 'opening') return true;
      return (kind === 'all' || lineKind === kind) && (!text || `${line.number} ${line.invoice || ''}`.toLowerCase().includes(text));
    });
    const real = lines.filter((line) => ledgerLineKind(line) !== 'opening');
    return {
      currency: group.currency, lines: real.length ? lines : [],
      charged: round(real.reduce((acc, line) => acc + line.charge, 0)),
      credited: round(real.reduce((acc, line) => acc + line.credit, 0)),
      balance: real.length ? real[real.length - 1].balance : 0,
    };
  }).filter((group) => group.lines.length);
}

/** Cierre a una fecha: qué facturas seguían pendientes, cuánto había a favor y el saldo neto. */
export function closingDetail(group: LedgerGroup, to: string): ClosingDetail {
  const lines = group.lines.filter((line) => line.date <= to);
  const open = new Map<string, ClosingDetail['pending'][number]>();
  for (const line of lines) {
    if (!line.invoice) continue;
    const item = open.get(line.invoice) || { date: line.date, number: line.invoice, total: 0, paid: 0, open: 0 };
    item.total = round(item.total + line.charge);
    item.paid = round(item.paid + (line.settled || 0));
    item.open = round(item.total - item.paid);
    open.set(line.invoice, item);
  }
  const pending = [...open.values()].filter((item) => item.open > 0.005);
  const invoices = round(pending.reduce((acc, item) => acc + item.open, 0));
  const balance = lines.length ? lines[lines.length - 1].balance : 0;
  return { pending, invoices, advances: round(invoices - balance), balance };
}

/**
 * Los mismos filtros del historial sobre las facturas pendientes: fecha de la factura, tipo de documento y combustible.
 * El tipo y el combustible de cada factura salen del historial, que ya los tiene clasificados.
 */
export function filterPendingRows<T extends { number: string; date: string }>(rows: T[], groups: LedgerGroup[], { from = '', to = '', kind = 'all', product = 'all' }: { from?: string; to?: string; kind?: LedgerDocKind; product?: LedgerProduct }): T[] {
  const lines = groups.flatMap((group) => group.lines);
  return rows.filter((row) => {
    if ((from && row.date < from) || (to && row.date > to)) return false;
    if (kind === 'all' && product === 'all') return true;
    const own = lines.filter((line) => line.invoice === row.number);
    const rowKind = own.some((line) => ledgerLineKind(line) === 'debit') ? 'debit' : 'invoice';
    return (kind === 'all' || kind === rowKind) && (product === 'all' || own.some((line) => line.products?.includes(product)));
  });
}
