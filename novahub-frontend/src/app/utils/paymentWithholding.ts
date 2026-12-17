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

/** Tipo de retención: DGI (IR/IVA) o IMI (alcaldía). Cada una tiene su propia cuenta contable configurable. */
export type WithholdingKind = 'DGI' | 'IMI';

export const WITHHOLDING_KIND_LABELS: Record<WithholdingKind, string> = {
  DGI: 'Retención DGI',
  IMI: 'Retención IMI',
};

export interface WithholdingConfig {
  enabled: boolean;
  /** Porcentaje de la retención DGI. Texto del campo: de 1 a 100 (en «Deducido», el total menor que 100). Vacío = sin DGI. */
  percent: string;
  /** Porcentaje de la retención IMI (alcaldía). Mismas reglas que `percent`. Vacío = sin IMI. */
  imiPercent?: string;
  mode: WithholdingMode;
}

export const emptyWithholding = (): WithholdingConfig => ({ enabled: false, percent: '', imiPercent: '', mode: 'ON_ENTERED' });

export const WITHHOLDING_MODE_LABELS: Record<WithholdingMode, string> = {
  ON_ENTERED: 'No deducido',
  DEDUCTED: 'Deducido',
};

const round = (value: number, decimals = 2) => {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor;
};

/** Porcentaje de una parte: vacío = 0 (no aplica); válido si está entre 1 y 100; null si es inválido. */
function parsePart(text: string | undefined): number | null {
  const raw = String(text ?? '').trim();
  if (raw === '') return 0;
  const percent = Number(raw.replace(',', '.'));
  return Number.isFinite(percent) && percent >= 1 && percent <= 100 ? percent : null;
}

/** Porcentajes por tipo (DGI/IMI) o null si alguno es inválido, el total es 0, pasa de 100 o, en «Deducido», llega a 100. */
export function parseWithholdingParts(config: Pick<WithholdingConfig, 'percent' | 'imiPercent' | 'mode'>): { dgi: number; imi: number; total: number } | null {
  const dgi = parsePart(config.percent);
  const imi = parsePart(config.imiPercent);
  if (dgi === null || imi === null) return null;
  const total = round(dgi + imi, 4);
  if (total <= 0 || total > 100) return null;
  if (config.mode === 'DEDUCTED' && total >= 100) return null;
  return { dgi, imi, total };
}

/** Porcentaje total retenido (DGI + IMI) o null si no es válido. Es el que se usa para calcular montos. */
export function parseWithholdingPercent(config: Pick<WithholdingConfig, 'percent' | 'imiPercent' | 'mode'>): number | null {
  return parseWithholdingParts(config)?.total ?? null;
}

export interface WithheldPart { kind: WithholdingKind; percent: number; amount: number }

/** Reparte lo retenido entre DGI e IMI en proporción a su porcentaje; la última parte absorbe el redondeo. */
export function splitWithheld(withheld: number, config: Pick<WithholdingConfig, 'percent' | 'imiPercent' | 'mode'>, decimals = 2): WithheldPart[] {
  const parts = parseWithholdingParts(config);
  if (!parts || !(withheld > 0)) return [];
  const kinds: Array<{ kind: WithholdingKind; percent: number }> = [];
  if (parts.dgi > 0) kinds.push({ kind: 'DGI', percent: parts.dgi });
  if (parts.imi > 0) kinds.push({ kind: 'IMI', percent: parts.imi });
  let remaining = round(withheld, decimals);
  return kinds.map((item, index) => {
    const amount = index === kinds.length - 1 ? remaining : round(withheld * item.percent / parts.total, decimals);
    remaining = round(remaining - amount, decimals);
    return { ...item, amount };
  }).filter((item) => item.amount > 0);
}

export function isWithholdingActive(config: WithholdingConfig | null | undefined): config is WithholdingConfig {
  return Boolean(config?.enabled) && parseWithholdingPercent(config as WithholdingConfig) !== null;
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

  // Una línea por tipo de retención (DGI / IMI): cada una va a su propia cuenta contable.
  return [
    ...adjusted,
    ...splitWithheld(withheld, config, decimals).map((part) => ({
      ...template, method: WITHHOLDING_METHOD, amount: part.amount, withholdingPercent: part.percent, withholdingKind: part.kind,
      reference: undefined, bankAccountId: undefined, accountId: undefined,
    })),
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
