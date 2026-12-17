/**
 * Retención del cliente en un cobro (IR/IVA que retiene y paga por cuenta propia).
 *
 * - `ON_ENTERED` («No deducido»): el monto ingresado es lo que salda la factura; la retención es
 *   su porcentaje y lo que entra al banco/caja es el resto. 100 al 2 % → aplica 100, retiene 2, cobra 98.
 * - `DEDUCTED` («Deducido»): el monto ingresado ya es lo cobrado, con la retención descontada.
 *   98 al 2 % → aplica 100, retiene 2, cobra 98.
 *
 * El servidor guarda la retención como una línea más del cobro con método `WITHHOLDING`:
 * salda la factura pero no mueve caja ni banco.
 */
export type WithholdingMode = 'ON_ENTERED' | 'DEDUCTED';

export const WITHHOLDING_METHOD = 'WITHHOLDING';

export interface WithholdingConfig {
  enabled: boolean;
  /** Texto del campo: de 1 a 100 (en «Deducido», menor que 100). */
  percent: string;
  mode: WithholdingMode;
}

export const emptyWithholding = (): WithholdingConfig => ({ enabled: false, percent: '', mode: 'ON_ENTERED' });

export const WITHHOLDING_MODE_LABELS: Record<WithholdingMode, string> = {
  ON_ENTERED: 'No deducido',
  DEDUCTED: 'Deducido',
};

const round = (value: number, decimals = 2) => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor;
};

/** Porcentaje válido (1–100; en «Deducido», menos de 100) o null. */
export function parseWithholdingPercent(config: Pick<WithholdingConfig, 'percent' | 'mode'>): number | null {
  const percent = Number(String(config.percent ?? '').replace(',', '.'));
  if (!Number.isFinite(percent) || percent < 1 || percent > 100) return null;
  if (config.mode === 'DEDUCTED' && percent >= 100) return null;
  return percent;
}

export function isWithholdingActive(config: WithholdingConfig | null | undefined): config is WithholdingConfig {
  return Boolean(config?.enabled) && parseWithholdingPercent(config) !== null;
}

export interface WithholdingBreakdown {
  /** Lo que salda de la(s) factura(s). */
  applied: number;
  /** Lo retenido por el cliente. */
  withheld: number;
  /** Lo que entra realmente (caja/banco). */
  received: number;
}

export function computeWithholding(entered: number, config: WithholdingConfig | null | undefined, decimals = 2): WithholdingBreakdown {
  const amount = Number.isFinite(entered) && entered > 0 ? round(entered, decimals) : 0;
  const percent = config?.enabled ? parseWithholdingPercent(config) : null;
  if (!percent || amount <= 0) return { applied: amount, withheld: 0, received: amount };
  if (config!.mode === 'DEDUCTED') {
    const applied = round(amount / (1 - percent / 100), decimals);
    return { applied, withheld: round(applied - amount, decimals), received: amount };
  }
  const withheld = round(amount * percent / 100, decimals);
  return { applied: amount, withheld, received: round(amount - withheld, decimals) };
}

/** Monto que se debe validar contra el saldo de la factura: lo que realmente salda. */
export const appliedAmount = (entered: number, config: WithholdingConfig | null | undefined, decimals = 2) =>
  computeWithholding(entered, config, decimals).applied;

/**
 * Convierte las líneas de cobro que el usuario capturó en las líneas que recibe el servidor:
 * las de dinero (ajustadas si la retención es «No deducido») más una línea `WITHHOLDING`.
 * `template` aporta cliente, factura, fecha, moneda y demás datos comunes de la línea de retención.
 */
export function withWithholdingLine<T extends { amount: number; method?: string }>(
  lines: T[],
  config: WithholdingConfig | null | undefined,
  template: Record<string, unknown> = {},
  decimals = 2,
): Array<T | (Record<string, unknown> & { amount: number; method: string })> {
  if (!isWithholdingActive(config)) return lines;
  const percent = parseWithholdingPercent(config)!;
  const entered = round(lines.reduce((sum, line) => sum + Number(line.amount || 0), 0), decimals);
  const { withheld } = computeWithholding(entered, config, decimals);
  if (withheld <= 0) return lines;

  let toRemove = config.mode === 'ON_ENTERED' ? withheld : 0;
  const adjusted = [...lines].reverse().map((line) => {
    if (toRemove <= 0) return line;
    const take = Math.min(toRemove, Number(line.amount || 0));
    toRemove = round(toRemove - take, decimals);
    return { ...line, amount: round(Number(line.amount || 0) - take, decimals) };
  }).reverse().filter((line) => Number(line.amount || 0) > 0);

  return [
    ...adjusted,
    { ...template, method: WITHHOLDING_METHOD, amount: withheld, withholdingPercent: percent, reference: undefined, bankAccountId: undefined, accountId: undefined },
  ];
}

/**
 * Lo que se ve en el campo «Monto» de la línea de cobro. En «No deducido» el usuario ingresa el monto completo
 * de la factura y el campo muestra lo que realmente se recibe (monto menos la retención); en los demás casos
 * muestra el monto tal cual. `stored` es siempre el monto ingresado (lo que salda la factura).
 */
export function displayedLineAmount(stored: number, config: WithholdingConfig | null | undefined, decimals = 2) {
  if (!isWithholdingActive(config) || config.mode !== 'ON_ENTERED') return stored;
  return computeWithholding(stored, config, decimals).received;
}

/** Inverso de `displayedLineAmount`: lo que el usuario teclea en «Monto» (cobrado) y el monto que salda la factura. */
export function storedFromDisplayedAmount(typed: number, config: WithholdingConfig | null | undefined, decimals = 2) {
  if (!isWithholdingActive(config) || config.mode !== 'ON_ENTERED') return typed;
  const percent = parseWithholdingPercent(config)!;
  if (percent >= 100 || !(typed > 0)) return typed;
  return round(typed / (1 - percent / 100), decimals);
}
