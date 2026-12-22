import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createRequire } from 'node:module';

const result = await build({ stdin: { contents: `export { groupReceivedPayments } from './src/app/utils/paymentReceiptDocuments';
  export { groupedReceiptData } from './src/app/components/ventas/dinico/formData';`, resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, platform: 'node', format: 'cjs', write: false });
const mod = { exports: {} };
new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, createRequire(import.meta.url));
const { groupReceivedPayments, groupedReceiptData } = mod.exports;

const invoice = (id, number, total) => ({ id, number, total, amountPaid: total, balance: 0, currency: 'NIO', exchangeRate: 1, status: 'PAID' });
const direct = invoice('fac1', 'FAC-25925', 155000);
const second = invoice('fac2', 'FAC-25951', 310000);
const third = invoice('fac3', 'FAC-25984', 620000);
const shared = { number: 'PAG-31782', receiptGroupId: 'group-1', customerId: 'customer', date: '2026-12-16', createdAt: '2026-12-16', currency: 'NIO', exchangeRate: 1, method: 'CHECK', reference: '3413', notes: 'Pago a varias facturas (FAC-25925, FAC-25951, FAC-25984)', settlesInvoice: true };
const payments = [
  { ...shared, id: 'p1', invoiceId: direct.id, invoice: direct, amount: 155000 },
  { ...shared, id: 'p2', creditNoteId: 'credit2', creditNote: { id: 'credit2', number: 'NC-007', invoice: second, status: 'PAID' }, amount: 310000 },
  { ...shared, id: 'p3', creditNoteId: 'credit3', creditNote: { id: 'credit3', number: 'NC-026', invoice: third, status: 'PAID' }, amount: 620000 },
];
const group = (rows) => groupReceivedPayments(rows, 'NIO', 1, (amount) => amount);
const [receipt] = group(payments);
assert.equal(receipt.amount, 1085000);
assert.equal(receipt.receiptAdvance, 0);
assert.deepEqual(receipt.receiptInvoices.map(({ number, amount, concept }) => [number, amount, concept]), [
  ['FAC-25925', 155000, 'CANCELA'], ['FAC-25951', 310000, 'CANCELA'], ['FAC-25984', 620000, 'CANCELA'],
]);
assert.equal(groupedReceiptData(receipt, payments, 'Cliente', 'NIO').concept, 'CANCELA FACTURAS 25925, 25951, 25984');
assert.equal(groupedReceiptData(payments[0], payments, 'Cliente', 'NIO').concept, 'CANCELA FACTURAS 25925, 25951, 25984');

const [withAdvance] = group([...payments, { ...shared, id: 'p4', amount: 500, settlesInvoice: undefined }]);
assert.equal(withAdvance.receiptAdvance, 500);
assert.equal(withAdvance.receiptInvoices.length, 3);
assert.match(groupedReceiptData(withAdvance, payments, 'Cliente', 'NIO').concept, /ANTICIPA/);

const [partial] = group([{ ...payments[0], amount: 75000, settlesInvoice: false }, payments[1], payments[2]]);
assert.equal(partial.receiptInvoices[0].concept, 'ABONA');
assert.match(groupedReceiptData(partial, payments, 'Cliente', 'NIO').concept, /ABONA A FACTURA 25925/);

assert.equal(group([...payments, { ...payments[0], id: 'unrelated', number: 'PAG-31783', receiptGroupId: 'group-2' }]).length, 2);
// El cupón o anticipo usado para pagar no sale en el recibo oficial: solo el dinero recibido.
const money = { ...shared, id: 'm1', receiptGroupId: undefined, notes: '', invoiceId: direct.id, invoice: direct, amount: 616000, method: 'TRANSFER' };
const favor = { ...money, id: 'f1', amount: 8000, method: 'CUSTOMER_BALANCE', reference: undefined };
const printed = groupedReceiptData({ ...favor, amount: 624000, payments: [favor, money] }, [], 'Cliente', 'NIO');
assert.equal(printed.amount, 616000);
assert.deepEqual(printed.methods, ['TRANSFER']);
assert.equal(printed.method, 'TRANSFER');
assert.equal(printed.concept, 'CANCELA FACTURA 25925');
const mixedGroup = groupedReceiptData(payments[0], [...payments, { ...shared, id: 'f2', invoiceId: direct.id, invoice: direct, amount: 8000, method: 'CUSTOMER_BALANCE' }], 'Cliente', 'NIO');
assert.equal(mixedGroup.amount, 1085000);
assert.deepEqual([...new Set(mixedGroup.methods)], ['CHECK']);

console.log('Recibos agrupados: facturas, créditos vinculados, anticipos reales y conceptos de impresión correctos.');
