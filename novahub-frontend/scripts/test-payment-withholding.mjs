// Prueba: la retención en cobros (No deducido / Deducido) reparte aplicado, retenido y cobrado como se espera.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(fileURLToPath(new URL('../src/app/utils/paymentWithholding.ts', import.meta.url)), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: 'commonjs', target: 'es2020' } }).outputText;
const mod = { exports: {} };
new Function('module', 'exports', 'require', js)(mod, mod.exports, () => ({}));
const { computeWithholding, withWithholdingLine, isWithholdingActive, parseWithholdingPercent, displayedLineAmount, storedFromDisplayedAmount } = mod.exports;

const on = (percent, mode) => ({ enabled: true, percent: String(percent), mode });

// «No deducido»: 100 al 2 % → aplica 100, retiene 2, cobra 98.
assert.deepEqual(computeWithholding(100, on(2, 'ON_ENTERED')), { applied: 100, withheld: 2, received: 98 });
// «Deducido»: 98 al 2 % → aplica 100, retiene 2, cobra 98.
assert.deepEqual(computeWithholding(98, on(2, 'DEDUCTED')), { applied: 100, withheld: 2, received: 98 });
// Sin retención o con porcentaje inválido no cambia nada.
assert.deepEqual(computeWithholding(100, { enabled: false, percent: '2', mode: 'ON_ENTERED' }), { applied: 100, withheld: 0, received: 100 });
assert.deepEqual(computeWithholding(100, on(0, 'ON_ENTERED')), { applied: 100, withheld: 0, received: 100 });
assert.equal(parseWithholdingPercent(on(101, 'ON_ENTERED')), null);
assert.equal(parseWithholdingPercent(on(100, 'DEDUCTED')), null, '100 % no se puede deducir de un monto ya neto');
assert.equal(parseWithholdingPercent(on(100, 'ON_ENTERED')), 100);
assert.equal(isWithholdingActive(on(2, 'ON_ENTERED')), true);
// 100 % no deducido: todo retenido, nada cobrado.
assert.deepEqual(computeWithholding(500, on(100, 'ON_ENTERED')), { applied: 500, withheld: 500, received: 0 });
// Centavos.
assert.deepEqual(computeWithholding(1963.79, on(2, 'ON_ENTERED')), { applied: 1963.79, withheld: 39.28, received: 1924.51 });
const deducted = computeWithholding(1924.51, on(2, 'DEDUCTED'));
assert.equal(deducted.applied, 1963.79);
assert.equal(deducted.withheld, 39.28);

// Líneas: «No deducido» descuenta la retención de las líneas de dinero (de la última hacia atrás) y agrega la línea de retención.
const base = { invoiceId: 'f1', customerId: 'c1', currency: 'NIO' };
const lines = withWithholdingLine([{ ...base, method: 'CASH', amount: 30 }, { ...base, method: 'TRANSFER', amount: 70 }], on(50, 'ON_ENTERED'), base);
assert.deepEqual(lines.map((l) => [l.method, l.amount]), [['CASH', 30], ['TRANSFER', 20], ['WITHHOLDING', 50]]);
assert.equal(lines.reduce((s, l) => s + l.amount, 0), 100, 'lo aplicado a la factura sigue siendo lo ingresado');
assert.equal(lines.at(-1).withholdingPercent, 50);
// «Deducido»: las líneas de dinero no cambian y la retención se suma encima.
const net = withWithholdingLine([{ ...base, method: 'CASH', amount: 98 }], on(2, 'DEDUCTED'), base);
assert.deepEqual(net.map((l) => [l.method, l.amount]), [['CASH', 98], ['WITHHOLDING', 2]]);
// Sin retención: las líneas pasan intactas.
const same = [{ ...base, method: 'CASH', amount: 10 }];
assert.equal(withWithholdingLine(same, { enabled: false, percent: '', mode: 'ON_ENTERED' }, base), same);
// El campo «Monto» muestra lo recibido en «No deducido» y se convierte de vuelta al monto que salda la factura.
assert.equal(displayedLineAmount(3990750, on(2, 'ON_ENTERED')), 3910935);
assert.equal(storedFromDisplayedAmount(3910935, on(2, 'ON_ENTERED')), 3990750);
assert.equal(displayedLineAmount(98, on(2, 'DEDUCTED')), 98);
assert.equal(displayedLineAmount(100, null), 100);
console.log('Retención en cobros: OK');
