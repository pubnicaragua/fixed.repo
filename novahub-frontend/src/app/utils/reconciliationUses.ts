/**
 * Cuánto se usa de cada anticipo en una conciliación. «Completo» y «Monto» son fijos; «El resto» cubre lo que
 * todavía falta para las facturas, en el orden en que se marcaron, sin pasar de lo disponible.
 */
export type AdvanceUseMode = 'FULL' | 'REST' | 'AMOUNT';

export interface AdvanceForUse {
  id: string;
  available: number;
  mode: AdvanceUseMode;
  /** Monto escrito (solo «Monto»), en la moneda del anticipo. */
  typed: number;
  /** Equivalente en moneda base de un monto en la moneda del anticipo. */
  toBase: (amount: number) => number;
  /** Monto en la moneda del anticipo necesario para cubrir un importe en moneda base. */
  fromBase: (base: number) => number;
}

export function resolveAdvanceUses(advances: AdvanceForUse[], targetsBase: number, otherBase: number): Record<string, number> {
  const uses: Record<string, number> = {};
  let missing = targetsBase - otherBase;
  for (const advance of advances) {
    if (advance.mode === 'REST') continue;
    const use = advance.mode === 'FULL' ? advance.available : advance.typed;
    uses[advance.id] = use;
    if (use > 0) missing -= advance.toBase(use);
  }
  for (const advance of advances) {
    if (advance.mode !== 'REST') continue;
    // Menos de un centavo base es redondeo, no un faltante.
    const use = missing < 0.01 ? 0 : Math.min(advance.available, advance.fromBase(missing));
    uses[advance.id] = use;
    missing -= advance.toBase(use);
  }
  return uses;
}

export interface PlanSource { key: string; currency: string; rate: number; use: number }
export interface PlanNeed { currency: string; rate: number; amount: number }

/**
 * Lo que el servidor va a registrar: mismo reparto y mismos redondeos que `reconciliation-allocation.ts` del backend
 * (factura por factura, al centavo). Si cambia allá, cambiar aquí. Sirve solo para mostrarlo antes de confirmar.
 */
export function planReconciliation(sources: PlanSource[], needs: PlanNeed[], baseCurrency: string) {
  // Como el servidor: se redondea mirando los decimales escritos (10888.064999999999 baja). Multiplicar por 100 los subiría.
  const round = (value: number) => {
    if (Math.abs(value) < 1e-6) return 0;
    const [whole, decimals = ''] = String(value).split('.');
    return (Number(whole) * 100 + Number(`${decimals}00`.slice(0, 2)) + (Number(decimals[2] || 0) >= 5 ? 1 : 0)) / 100;
  };
  const factor = (currency: string, rate: number) => (currency === baseCurrency ? 1 : baseCurrency === 'USD' ? 1 / rate : rate);
  const pool = sources.map((source) => ({ ...source, remaining: round(source.use) }));
  const used: Record<string, number> = {};
  let totalBase = 0;
  for (const need of needs) {
    let remaining = round(need.amount); // en la moneda de la factura
    for (const source of pool) {
      if (remaining <= 0.005) break;
      if (source.remaining <= 0.005) continue;
      let amount: number;
      let covered: number;
      if (source.currency === need.currency) {
        amount = Math.min(source.remaining, remaining);
        covered = amount;
      } else {
        const sourceBase = round(source.remaining * factor(source.currency, source.rate));
        const takeBase = Math.min(round(remaining * factor(need.currency, need.rate)), sourceBase);
        amount = takeBase >= sourceBase - 0.01 ? source.remaining : Math.min(source.remaining, round(takeBase / factor(source.currency, source.rate)));
        covered = Math.min(remaining, round((amount * factor(source.currency, source.rate)) / factor(need.currency, need.rate)));
      }
      if (!(amount > 0.005)) continue;
      used[source.key] = round((used[source.key] || 0) + amount);
      totalBase = round(totalBase + round(amount * factor(source.currency, source.rate)));
      source.remaining = round(source.remaining - amount);
      remaining = round(Math.max(0, remaining - covered));
    }
  }
  return { used, totalBase };
}
