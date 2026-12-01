// v86: the payment made when a plan is added waits for its bank line, and the bank line matches it, not the next payment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
const a = html.indexOf('const BT = (() => {');
const b = html.indexOf('\n})();', a);
const BT = new Function(html.slice(a, b + 5) + '\nreturn BT;')();

const TODAY = '2026-12-01';
const plan = { id: 'bt', provider: 'Klarna', merchant: 'Boots Co', amount: 25, freq: 'biweekly', lastDate: TODAY, paid: 1, total: 4, category: 'Clothing', autopay: true };
const st = flag => ({ plans: [plan], marks: {}, occ: flag ? { 'p:bt:1': flag } : {}, bills: [], cards: [] });

test('planFirstPay lists the checkout payment only when it was added to Transactions', () => {
  assert.deepEqual(BT.planFirstPay(st({ firstTx: true }), plan).map(x => [x.key, x.date, x.amount]), [['p:bt:1', TODAY, 25]]);
  assert.deepEqual(BT.planFirstPay(st({ noTx: true }), plan), []);
  assert.deepEqual(BT.planFirstPay(st(null), plan), []);
});

test('the bank line for the checkout payment matches payment 1, not payment 2', () => {
  const s = st({ firstTx: true }), t = { id: 'pl:k', date: '2026-12-02', amount: 25, desc: 'KLARNA* BOOTS CO' };
  const c = BT.matchPlanPayments(s, t, TODAY);
  assert.equal(c[0].key, 'p:bt:1');
  s.occ['p:bt:1'].txn = 'pl:k';
  assert.ok(!BT.matchPlanPayments(s, t, TODAY).some(x => x.key === 'p:bt:1'), 'once linked, it is not offered again');
});
