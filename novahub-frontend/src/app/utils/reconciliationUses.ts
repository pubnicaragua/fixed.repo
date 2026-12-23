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
