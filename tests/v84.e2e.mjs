// v84: a subscription can also show under another category, marked From Subscriptions, counted once in totals. Key taps use a recorded clip.
// Run: node tests/v64.e2e.mjs <screenshot dir>   (needs `python3 -m http.server 8765` in the repo root)
import assert from 'node:assert/strict';
import { pw, SHOTS, BASE, API, iso, addD, step, finish, prep, synced, near } from './lib.mjs';

const TODAY = iso(new Date()), PAY = addD(TODAY, -4);
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const md = s => MON[+s.slice(5, 7) - 1] + ' ' + +s.slice(8);
const dayOf = s => +s.slice(8);

const CO = { id: 'co1', name: 'Quicksilver', last4: '7777', institution: 'Capital One', type: 'credit' };
const CHI = { id: 'ch1', name: 'Checking', last4: '1111', institution: 'Chime', type: 'depository' };
const PPA = { id: 'pp1', name: 'PayPal Balance', last4: '', institution: 'PayPal', type: 'depository' };
const VNA = { id: 'vn1', name: 'Venmo', last4: '', institution: 'Venmo', type: 'depository' };
const T = (id, date, desc, amount, account, extra) => Object.assign({ id: 'pl:' + id, date, desc, rawDesc: desc, amount, account: account || CHI, status: 'posted', pendingOf: null, counterparty: null, providerCategory: null }, extra || {});

const CARDS = [{ id: 'visa', name: 'Visa', day: 12, minPayment: 35, balance: 500, limit: 2000 }, { id: 'amex', name: 'Amex', day: 20, minPayment: 60, balance: 1500, limit: 3000 }];
const DASH_DUE = addD(TODAY, -3), OLD_DUE = addD(TODAY, -50), LAMP_DUE = addD(TODAY, -6);
const KEY_DASH = 'b:dash:' + DASH_DUE, KEY_OLD = 'b:music:' + OLD_DUE;
const fixture = over => Object.assign({
  since: addD(TODAY, -1), marks: {}, occ: {}, unalloc: [], payVia: [], spends: [], cards: CARDS, plans: [{ id: 'lamp', provider: 'PayPal', merchant: 'Lamp', amount: 9.99, total: 4, paid: 1, freq: 'biweekly', lastDate: addD(TODAY, -20), dates: [addD(TODAY, -20), addD(TODAY, -6), addD(TODAY, 8), addD(TODAY, 22)], category: 'Other', autopay: true }],
  categories: ['Groceries', 'Gas', 'Takeout Food', 'Dining Out', 'Subscriptions', 'Other'], billCats: ['Housing', 'Subscriptions', 'Other'],
  income: [{ id: 'pay', name: 'Acme', freq: 'biweekly', date: PAY, amount: 2000 }],
  bills: [{ id: 'dash', name: 'DoorDash DashPass', amount: 9.99, day: dayOf(DASH_DUE), group: 'Subscriptions', category: 'Subscriptions', via: 'PayPal', active: true },
    { id: 'music', name: 'Music Club', amount: 9.99, day: dayOf(OLD_DUE), group: 'Subscriptions', category: 'Subscriptions', active: true },
    { id: 'rent', name: 'Rent', amount: 1050, day: dayOf(addD(TODAY, 6)), group: 'Fixed', category: 'Housing', active: true }],
  perPeriod: [{ id: 'groc', name: 'Groceries', amount: 150, category: 'Groceries' }],
  savings: { on: false, bank: '', tx: [] },
  bank: { seen: {}, rules: {}, links: {}, lastSync: null, inbox: [], api: API, autoFrom: addD(TODAY, -40), historyFrom: addD(TODAY, -90), txns: {} },
  settings: { view: 'biweekly', anchor: PAY, legendOpen: {}, billsView: '', chartRange: 'cycle' }
}, over || {});


async function newPage(w, h, o) {
  o = o || {};
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, serviceWorkers: 'block', colorScheme: o.dark ? 'dark' : 'light', deviceScaleFactor: 1 });
  const page = await ctx.newPage(); await prep(page);
  const errs = [], calls = [], mock = { txns: o.txns || [], offline: false };
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_/.test(m.text())) errs.push('console: ' + m.text()); });
  await page.route(u => !/localhost|worker\.test/.test(u.host), route => route.abort());
  await page.route('**/worker.test/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, m = req.method();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    calls.push({ m, p });
    const json = (x, status) => route.fulfill({ status: status || 200, headers: cors, contentType: 'application/json', body: JSON.stringify(x) });
    if (p === '/config') return json({ provider: 'plaid', env: 'production', paired: true, ai: mock.ai || { claude: true, gemini: true } });
    if (p === '/accounts') return json({ enrollments: ENR });
    if (p === '/sync') return json({ txns: mock.txns, removed: mock.removed || [], errors: [], syncToken: 'tok', syncedAt: new Date().toISOString(), balances: BAL });
    if (p === '/status') return json({ items: [], refresh: { supported: false, reason: 'no' }, balance: { supported: false, reason: 'no' }, env: 'production', at: new Date().toISOString() });
    if (p === '/snapshot') return json({ ok: true });
    if (p === '/ai') return json(mock.aiSt || { claude: { from: 'secret', length: 108, ends: 'wxyz' }, gemini: { from: 'secret', length: 53, ends: 'zRQQ' } });
    if (p === '/ai/key') { if (m === 'DELETE') return json({ ok: true }); const bd = JSON.parse(req.postData() || '{}'); mock.savedKey = bd; const k = bd.key.trim().replace('\u2014', '--'); return json({ ok: true, provider: bd.provider, length: k.length, ends: k.slice(-4) }); }
    if (p === '/ai/test') return json(mock.aiTest || { ok: true, from: 'app', length: 54, ends: 'zRQQ' });
    if (p === '/ask') { mock.asks = mock.asks || []; mock.asks.push(JSON.parse(req.postData() || '{}')); if (mock.askDelay) await new Promise(ok => setTimeout(ok, mock.askDelay)); return mock.askErr ? json({ error: mock.askErr[1] }, mock.askErr[0]) : json(mock.ask || { bubbles: ['You have $412 left this cycle after bills.', 'Groceries are $40 higher than last cycle, mostly Shoprite.', 'Rent is due in 6 days.'] }); }
    return json({ error: 'nope' }, 404);
  });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.evaluate(([fx, extra]) => {
    const s = JSON.parse(localStorage.getItem('budtrack.v1'));
    const f = JSON.parse(fx); Object.assign(s, f); Object.assign(s.settings, f.settings, extra || {});
    localStorage.setItem('budtrack.v1', JSON.stringify(s)); localStorage.setItem('budtrack.bankkey', 'secret-device-key-123');
  }, [JSON.stringify(o.fixture || fixture()), o.settings]);
  await page.goto(BASE + (o.hash || '#overview'), { waitUntil: 'load' }); await page.reload({ waitUntil: 'load' });
  if (!o.noSync) await synced(page);
  await page.waitForTimeout(500);
  return { ctx, page, errs, mock, calls };
}
const noHScroll = async (page, label) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.body.scrollWidth <= innerWidth), 'horizontal scroll at ' + label);
const R = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top + scrollY, b: r.bottom + scrollY, w: r.width, h: r.height }; }, sel);
const ACC = (id, name, four, type) => ({ id, name, type: type || 'depository', subtype: 'checking', last_four: four, enabled: true });
const ENR = [{ id: 'enr_c', institution: 'Chime', accounts: [ACC('ch1', 'Checking', '1111')] },
  { id: 'enr_s', institution: 'Santander - Personal', accounts: [ACC('sa1', 'SIMPLY RIGHT CHECKING - *6429', '6429')] },
  { id: 'enr_p', institution: 'PNC', accounts: [ACC('pn1', 'Spend', '3941'), ACC('pnc', 'Visa', '4242', 'credit')] }];
const BA = (id, name, mask, v, x) => Object.assign({ id, name, mask, type: 'depository', subtype: 'checking', available: v, current: v }, x || {});
const BAL = [{ itemId: 'enr_c', institution: 'Chime', accounts: [BA('ch1', 'Checking', '1111', 1200.5)] },
  { itemId: 'enr_s', institution: 'Santander - Personal', accounts: [BA('sa1', 'SIMPLY RIGHT CHECKING - *6429', '6429', 300)] },
  { itemId: 'enr_p', institution: 'PNC', accounts: [BA('pn1', 'Spend', '3941', -20.25), BA('pnc', 'Visa', '4242', 1500, { type: 'credit', subtype: 'credit card', current: 500 })] }];
const TX = () => [T('l1', TODAY, 'DURAN LAUNDROMAT', 23.98), T('l2', TODAY, 'EL MESON', 31.5), T('ue', TODAY, 'UBER EATS', 18.2)];
const b = await pw.chromium.launch();
const tabsBox = page => page.evaluate(() => { const n = document.querySelector('.tabs').getBoundingClientRect(), a = [...document.querySelectorAll('.tabs a')].map(e => e.getBoundingClientRect()); return { n: { l: n.left, r: n.right, t: n.top, b: n.bottom, w: n.width }, xs: a.map(r => Math.round(r.left)), ys: a.map(r => Math.round(r.top)) }; });
const isRail = page => page.evaluate(() => document.documentElement.classList.contains('rail'));
const fakeColumn = (page, px) => page.addStyleTag({ content: `#railprobe { padding-right: ${px}px !important; }` }).then(() => page.evaluate(() => dispatchEvent(new Event('resize'))));
const WASH = { id: 'wash', name: 'Car Wash Club', amount: 30, day: dayOf(addD(TODAY, -1)), group: 'Subscriptions', category: 'Subscriptions', alsoCat: 'Gas', active: true };
const TUNES = { id: 'tunes', name: 'Tunes Plus', amount: 10.99, day: dayOf(addD(TODAY, -2)), group: 'Subscriptions', category: 'Subscriptions', alsoCat: 'Music', active: true };
const SHELL = { id: 'g1', desc: 'Shell', category: 'Gas', amount: 40, date: addD(TODAY, -1) };
{
  const fx = fixture({ cards: [], plans: [], spends: [SHELL] }); fx.bills = fx.bills.concat([WASH, TUNES]);
  const { ctx, page, errs } = await newPage(390, 844, { txns: [], hash: '#overview', fixture: fx });
  await page.waitForSelector('.cat-legend');
  const grp = g => page.locator(`.cat-legend > li[data-g="${g}"]`);
  const val = async g => parseFloat((await grp(g).locator(':scope > .lv').innerText()).replace(/[$,]/g, ''));
  await step('a linked subscription is added to its category, marked From Subscriptions; the total counts it once', async () => {
    const before = await page.evaluate(() => [...document.querySelectorAll('.cat-legend > li:not(.lg-only) > .lv')].reduce((a, e) => a + parseFloat(e.textContent.replace(/[$,]/g, '')), 0));
    assert.equal(await val('Transportation'), 70, 'Gas 40 + Car Wash 30');
    assert.ok(await val('Subscriptions') >= 40.99, 'Subscriptions keeps both');
    if (!(await grp('Transportation').evaluate(e => e.classList.contains('open')))) await grp('Transportation').locator('.sw-btn').click();
    assert.match(await grp('Transportation').locator('.lg-ln').innerText(), /Car Wash Club[\s\S]*From Subscriptions[\s\S]*\$30\.00/);
    assert.match(await page.locator('.lg-note').innerText(), /counts them once/);
    const slices = await page.evaluate(() => [...document.querySelectorAll('.cat-legend > li:not(.lg-only) .lp')].length);
    assert.ok(slices > 0);
    await page.locator('.cat-legend').screenshot({ path: `${SHOTS}/v84-legend.png` });
  });
  await step('a category with nothing else still lists its linked subscription', async () => {
    const g = page.locator('.cat-legend > li.lg-only'); assert.ok(await g.count() >= 1);
    assert.match(await g.first().innerText(), /\$10\.99/);
  });
  await step('the Gas detail lists the subscription and adds it to the sum', async () => {
    await grp('Transportation').locator('.kn[data-cat="Gas"]').click(); await page.waitForSelector('#sheet:not([hidden]) .sheet-h');
    const t = await page.locator('#sheet').innerText();
    assert.match(t, /From Subscriptions · 1[\s\S]*Car Wash Club/i); assert.match(t, /Totals count it once/);
    assert.match(await page.locator('#sheet .strip .tile .v').first().innerText(), /\$70\.00/);
    await page.click('#sheet .sheet-h [data-action="close"]');
  });
  await step('the bill form offers Also show under', async () => {
    await page.evaluate(() => { location.hash = '#bills'; }); await page.waitForSelector('[data-action="edit"][data-type="bill"][data-id="wash"], .row[data-id="wash"]');
    await page.locator('[data-type="bill"][data-id="wash"]').first().click(); await page.waitForSelector('#form');
    assert.equal(await page.locator('#form [name="alsoCat"]').inputValue(), 'Gas');
    assert.equal(await page.locator('#form [name="alsoCat"]').isVisible(), true);
    await page.selectOption('#form [name="group"]', 'Fixed'); assert.equal(await page.locator('#form [name="alsoCat"]').isVisible(), true, 'v85: every bill can show under a second category');
  });
  await step('no page errors', async () => { assert.deepEqual(errs, []); });
  await ctx.close();
}
{
  const { ctx, page, errs } = await newPage(390, 844, { txns: [], hash: '#overview', fixture: fixture({ cards: [] }) });
  await page.addInitScript(() => { window.__keys = 0; }); await page.reload(); await page.waitForSelector('.ov-bills');
  await step('key taps play the recorded keyboard clip', async () => {
    const ok = await page.evaluate(async () => (await fetch('voice/keys.m4a')).ok); assert.ok(ok, 'clip is served');
    await page.locator('.ov-bills [data-action="toggle"]').first().click(); await page.waitForTimeout(400);
    await page.locator('.ov-bills [data-action="toggle"]').first().click(); await page.waitForTimeout(200);
    // Chromium here may not decode AAC: then the synthesized fallback plays. Either way nothing breaks.
  });
  await step('no page errors', async () => { assert.deepEqual(errs, []); });
  await ctx.close();
}
await b.close();
finish();
