// v78: Match by month 3 back to 3 ahead, skipped bills included. Paid scheduled items show in Transactions as Pending. Auto-matched news opens those lines. Edits play key taps and Bud's voice.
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
const SPEAK = () => {
  // Record sounds instead of playing them.
  window.__said = []; window.__taps = 0;
  const V = [{ name: 'Fred', lang: 'en-US', voiceURI: 'fred' }, { name: 'Samantha', lang: 'en-US', voiceURI: 'sam' }];
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => V, speak: u => window.__said.push({ text: u.text, voice: u.voice && u.voice.voiceURI }), cancel() {}, addEventListener() {} } });
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  const Ctx = window.AudioContext; window.AudioContext = function () { const c = new Ctx(); const s = c.createBufferSource.bind(c); c.createBufferSource = () => { const n = s(); const st = n.start.bind(n); n.start = (...a) => { window.__taps++; return st(...a); }; return n; }; return c; };
};
const MUSIC_NOV = OLD_DUE, KEY_MUSIC = 'b:music:' + MUSIC_NOV;
const TX78 = () => [T('pay', PAY, 'ACME PAYROLL', -2000), T('mus', addD(TODAY, -1), 'MUSIC CLUB LATE', 9.99), T('cafe', addD(TODAY, -2), 'CORNER CAFE', 6.5)];
{
  const { ctx, page, errs } = await newPage(390, 844, { txns: TX78(), hash: '#transactions', fixture: fixture({ cards: [], occ: { [KEY_MUSIC]: { skip: true, skipped: true } } }) });
  await page.waitForSelector('.tx[data-id="pl:mus"]');
  await step('a matched-for-you list opens from the news', async () => {
    const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('budtrack.v1')).bank.lastAuto || []);
    assert.ok(ids.includes('pl:pay'), 'the paycheck was matched automatically: ' + ids);
    await page.waitForSelector('#bud.on .bud-act'); await page.click('#bud .bud-act');
    await page.waitForSelector('.auto-h'); assert.match(await page.locator('.auto-h').innerText(), /matched 1 transaction for you/i);
    assert.equal(await page.locator('#txlist .tx').count(), 1); assert.equal(await page.locator('#txlist .tx[data-id="pl:pay"]').count(), 1);
    await page.click('[data-action="tx-auto-ok"]'); await page.waitForSelector('.auto-h', { state: 'detached' });
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('budtrack.v1')).bank.lastAuto), []);
  });
  await step('Match can go back 3 months and lists a skipped bill', async () => {
    await page.click('[data-action="tx-filter"][data-f="all"]');
    const row = page.locator('.tx[data-id="pl:mus"]'); await row.locator('.tx-main').click();
    await row.locator('[data-action="tx-match"]').click(); await page.waitForSelector('.pk-mnav');
    await page.click('.pk-mlbl'); assert.equal(await page.locator('.pk-months .chip').count(), 8, 'Suggested plus 7 months'); // v80: the month opens the chips
    await page.click(`.pk-months [data-m="${MUSIC_NOV.slice(0, 7)}"]`);
    const opt = page.locator('.pk-opt:has-text("Music Club")'); await opt.waitFor();
    assert.match(await opt.innerText(), /Skipped/);
    await page.screenshot({ path: `${SHOTS}/v78-month.png` });
    await opt.click(); if (await page.locator('[data-action="cf-yes"]').count()) await page.click('[data-action="cf-yes"]');
    await page.waitForFunction(k => { const o = JSON.parse(localStorage.getItem('budtrack.v1')).occ[k]; return o && o.txn === 'pl:mus' && !o.skip; }, KEY_MUSIC);
  });
  await step('a paid plan payment with no bank line shows as Pending, then Confirm', async () => {
    await page.click('[data-action="tx-filter"][data-f="all"]').catch(() => {});
    const r = page.locator('.sch-w:has-text("Lamp")').first(); await r.waitFor();
    assert.match(await r.innerText(), /Pending/i); assert.match(await r.innerText(), /Scheduled/);
    await r.locator('[data-action="sch-ok"]').click();
    await page.waitForFunction(() => { const r = [...document.querySelectorAll('.sch-w')].find(e => /Lamp/.test(e.textContent)); return r && !/Pending/i.test(r.textContent) && /Confirmed/.test(r.textContent); });
    await page.screenshot({ path: `${SHOTS}/v78-sched.png` });
  });
  await step('no page errors', async () => { assert.deepEqual(errs, []); });
  await ctx.close();
}
{
  const { ctx, page, errs } = await newPage(390, 844, { txns: [], hash: '#overview', fixture: fixture({ cards: [] }) });
  await page.addInitScript(SPEAK); await page.reload(); await page.waitForSelector('.ov-bills');
  await step('an edit plays key taps and Bud says his line, in one voice', async () => {
    await page.locator('.ov-bills [data-action="toggle"]').first().click();
    // v79: Bud plays his recorded clip for the line. If the browser cannot play it, the phone's voice says it instead.
    await page.waitForFunction(() => window.__clip || window.__said.length === 1);
    const r = await page.evaluate(() => ({ clip: window.__clip, said: window.__said[0], taps: window.__taps, bubble: document.querySelector('#bud').textContent.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim().replace(/ +/g, '-') }));
    assert.ok(r.taps >= 4, 'key taps ' + r.taps);
    if (r.clip) assert.equal(r.clip, r.bubble, 'the clip matches the bubble');
    else { assert.equal(r.said.voice, 'fred', 'a fixed voice'); assert.ok(r.bubble.includes(r.said.text.trim().toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/ +/g, '-'))); }
    const ok = await page.evaluate(async b => (await fetch('voice/' + b + '.m4a')).ok, r.bubble); assert.ok(ok, 'clip file is served: ' + r.bubble);
  });
  await step('a sync on its own stays quiet', async () => {
    const n = await page.evaluate(() => [window.__said.length, window.__taps]); await page.waitForTimeout(1600);
    await page.evaluate(() => { location.hash = '#bills'; }); await page.waitForTimeout(300);
    assert.deepEqual(await page.evaluate(() => [window.__said.length, window.__taps]), n);
  });
  await step('Sounds Off in Settings silences it', async () => {
    await page.evaluate(() => { location.hash = '#income'; }); await page.click('[data-action="snd-pick"][data-t="off"]');
    await page.evaluate(() => { location.hash = '#overview'; }); await page.waitForSelector('.ov-bills');
    await page.waitForTimeout(800); // a clip from the last tap may still be starting
    const n = await page.evaluate(() => [window.__said.length, window.__taps]);
    await page.locator('.ov-bills [data-action="toggle"]').first().click(); await page.waitForTimeout(600);
    assert.deepEqual(await page.evaluate(() => [window.__said.length, window.__taps]), n);
  });
  await step('no page errors', async () => { assert.deepEqual(errs, []); });
  await ctx.close();
}
await b.close();
finish();
