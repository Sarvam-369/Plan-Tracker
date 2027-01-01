/* Drives the app in a browser against the stand-in sheet. Run: node tests/e2e.js [all, or part 1 to 3] [folder for screenshots] (needs Playwright). */
const http = require('http'), fs = require('fs'), path = require('path'), A = require('assert/strict'), { chromium } = require('playwright'), { load, TOKEN } = require('./mock-sheet.js');
const ROOT = path.join(__dirname, '..'), PART = process.argv[2] || 'all', OUT = process.argv[3], on = (n) => PART === 'all' || PART === String(n), TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPE[path.extname(f)] || 'text/plain' }); r.end(b); }); });
(async () => {
  await new Promise((ok) => server.listen(0, ok)); const base = `http://localhost:${server.address().port}/`, browser = await chromium.launch(), errors = [];
  const URL_ = 'https://script.google.com/macros/s/TEST/exec';
  async function open(sheet, { config = { url: URL_, token: TOKEN }, w = 390, h = 844, q = '', ctx, side = 'money' } = {}) {
    const c = ctx || await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', timezoneId: 'Asia/Calcutta', hasTouch: w < 900, acceptDownloads: true, deviceScaleFactor: OUT ? 2 : 1 });
    if (!ctx) { if (!OUT) await c.route(/fonts\.g/, (r) => r.abort()); await c.addInitScript(([cfg, s]) => { if (!localStorage.getItem('pt.side')) { localStorage.setItem('pt.config', JSON.stringify(cfg)); localStorage.setItem('pt.side', JSON.stringify(s)); } }, [config, side]); await c.route(URL_, async (r) => { const b = JSON.parse(r.request().postData()); c.calls = (c.calls || []).concat(b.action); if (c.down) return r.abort(); const j = c.old && /^money/.test(b.action) ? { ok: false, error: 'Unknown action' } : sheet.post(r.request().postData()); await r.fulfill({ json: j, headers: { 'access-control-allow-origin': '*' } }); }); }
    const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(base + q); return p;
  }
  const S = (p, s) => p.locator('#money ' + s), synced = (p) => S(p, '.status').filter({ hasText: /^Synced/ }).waitFor({ timeout: 6000 }), fits = async (p, n) => A.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'too wide: ' + n);
  const shot = (p, n, o) => OUT && p.screenshot({ path: path.join(OUT, n + '.png'), ...o }), step = (n) => console.log('ok  ' + n);
  const act = (p, a) => S(p, `[data-act=${a}]`).last().click();
  const log = (s) => s.recs(s.call('moneyGet'), 'log');

  /* A new user, connected to an empty sheet */
  const sheet = load(); let p;
  const add = async (say, edit) => { await S(p, '.plus').click(); await S(p, '#f-say').fill(say); await S(p, '#f-say').press('Enter'); if (edit) await edit(); await act(p, 'saveentry'); await S(p, '#sheet').waitFor({ state: 'hidden' }); };
  if (on(1)) {
  p = await open(sheet); const ctx = p.context(); await synced(p);
  A.equal(sheet.recs(sheet.call('moneyGet'), 'categories').length, 24); step('starter categories reach the sheet');
  await act(p, 'newaccount'); await S(p, '#a-name').fill('HDFC'); await S(p, '#a-opening').fill('10,000.50'); await act(p, 'saveaccount');
  await S(p, '.nav [data-go=more]').click(); await S(p, '[data-go=accounts]').click(); await act(p, 'newaccount'); await S(p, '#a-name').fill('ICICI Card'); await S(p, '#a-type').selectOption('Credit card'); await S(p, '#a-opening').fill('500'); await act(p, 'saveaccount');
  await p.waitForFunction(() => document.querySelector('#money').shadowRoot.querySelector('#app').textContent.includes('₹9,500.50')); step('accounts and net worth');
  await add('Spent 250 on petrol by UPI', () => S(p, '#f-payacct').selectOption('UPI|HDFC')); await add('પેટ્રોલ માટે ૨૫૦ રૂપિયા', async () => { await S(p, '[data-pay=Card]').click(); await S(p, '#f-payacct').selectOption('Credit card|ICICI Card'); });
  await S(p, '.plus').click(); await S(p, '[data-type=Transfer]').click(); await S(p, '#f-amount').fill('750'); await S(p, '#f-from').selectOption('HDFC'); await S(p, '#f-to').selectOption('ICICI Card'); await act(p, 'saveentry');
  await S(p, '[data-account]').filter({ hasText: 'ICICI Card' }).filter({ hasText: '₹0' }).waitFor(); await synced(p); A.equal(log(sheet).length, 3); step('typed sentences, card bill transfer, sync');

  /* The form refuses wrong input */
  await S(p, '.plus').click(); await act(p, 'saveentry'); A.match(await S(p, '#f-err').innerText(), /above zero/);
  await S(p, '#f-amount').fill('250'); await S(p, '[data-c=Transport]').click(); await S(p, '[data-pay=UPI]').click(); await S(p, '#f-payacct').selectOption('UPI|HDFC'); await S(p, '#f-date').fill('2099-01-01'); await act(p, 'saveentry'); A.match(await S(p, '#f-err').innerText(), /future/);
  await S(p, '#f-date').fill(await p.evaluate(() => MoneyCore.ymd(new Date()))); await act(p, 'saveentry'); A.match(await S(p, '#f-err').innerText(), /already have/); A.equal(await S(p, '#f-amount').inputValue(), '250'); await act(p, 'close'); step('checks: empty, future date, duplicate');

  /* Split */
  await S(p, '.plus').click(); await S(p, '#f-amount').fill('1000'); await act(p, 'moref'); await act(p, 'split'); await S(p, '[data-sc="0"]').selectOption('Food'); await S(p, '[data-sa="0"]').fill('600'); await S(p, '[data-sc="1"]').selectOption('Medical'); await S(p, '[data-sa="1"]').fill('300'); await act(p, 'saveentry'); A.match(await S(p, '#f-err').innerText(), /add up/); await S(p, '[data-sa="1"]').fill('400'); await act(p, 'saveentry');
  await synced(p); let L = log(sheet).filter((t) => t.group); A.equal(L.length, 2); A.equal(L[0].group, L[1].group); step('split payment');

  /* Offline, then back */
  ctx.down = true; await S(p, '.nav [data-go=list]').click(); await add('Spent 90 on snacks by cash'); await S(p, '.status').filter({ hasText: /Not synced/ }).waitFor(); await p.reload(); await S(p, '.status').filter({ hasText: /Not synced/ }).waitFor(); await S(p, '.nav [data-go=list]').click(); await S(p, '[data-tx]').filter({ hasText: '90' }).first().waitFor();
  ctx.down = false; await S(p, '[data-act=sync]').first().click(); await synced(p); A.equal(log(sheet).filter((t) => t.amount === 9000).length, 1); step('offline entry survives a restart and is sent once');

  /* Edit, delete, undo, search, bulk */
  await S(p, '#q').fill('snack'); A.equal(await S(p, '[data-tx]').count(), 1); await S(p, '[data-tx]').click(); await S(p, '[data-edit]').click(); await S(p, '#f-amount').fill('95.5'); await act(p, 'saveentry'); await S(p, '[data-tx]').filter({ hasText: '95.50' }).click(); await S(p, '[data-del]').click(); A.equal(await S(p, '[data-tx]').count(), 0); await act(p, 'undo'); await S(p, '[data-tx]').waitFor(); await S(p, '#q').fill('');
  await S(p, '[data-act=pick]').click(); await S(p, '[data-tx]').filter({ hasText: '95.50' }).click(); await act(p, 'recat'); await S(p, '[data-recat=Travel]').click(); await synced(p); A.equal(log(sheet).find((t) => t.amount === 9550).category, 'Travel'); step('edit, delete, undo, search, change category in bulk');

  /* Refund, budget, correction, rename */
  await S(p, '[data-tx]').filter({ hasText: '95.50' }).click(); await S(p, '[data-refund]').click(); await S(p, '#f-amount').fill('20'); await act(p, 'saveentry');
  await S(p, '.nav [data-go=budget]').click(); await S(p, '[data-act=budget]').click(); await S(p, '[data-b=c-travel]').fill('100'); await S(p, '[data-b=c-food]').fill('600'); await act(p, 'savebudget'); await S(p, '#app').filter({ hasText: '₹75.50 of ₹100' }).filter({ hasText: 'Budget reached' }).waitFor(); await S(p, '#app').filter({ hasText: 'Spent without a budget' }).waitFor(); await fits(p, 'budget'); step('refund lowers the category; budget levels');
  await S(p, '.nav [data-go=more]').click(); await S(p, '[data-go=accounts]').click(); await S(p, '[data-account]').filter({ hasText: 'HDFC' }).click(); await act(p, 'correct'); await S(p, '#x-real').fill('8000'); await act(p, 'asfix'); await S(p, '.big').filter({ hasText: '₹8,000' }).waitFor(); await act(p, 'editaccount'); await S(p, '#a-name').fill('HDFC Bank'); await act(p, 'saveaccount'); await synced(p);
  A.equal(log(sheet).filter((t) => t.from === 'HDFC' || t.to === 'HDFC').length, 0); await S(p, '.big').filter({ hasText: '₹8,000' }).waitFor(); step('correct a balance, rename an account');

  /* A second phone sees it all, and edits travel both ways */
  let p2 = await open(sheet); await synced(p2); A.equal(await S(p2, '[data-account]').filter({ hasText: 'HDFC Bank' }).filter({ hasText: '₹8,000' }).count() > 0, true); A.equal(sheet.recs(sheet.call('moneyGet'), 'categories').length, 24);
  await S(p2, '.plus').click(); await S(p2, '#f-say').fill('Spent 111 on milk by cash'); await S(p2, '#f-say').press('Enter'); await act(p2, 'saveentry'); await synced(p2); await S(p, '.nav [data-go=list]').click(); await S(p, '.top [data-act=sync]').click(); await S(p, '[data-tx]').filter({ hasText: '111' }).waitFor(); step('two phones'); await p2.context().close();

  /* Settings: designs, looks, widths */
  await S(p, '.nav [data-go=more]').click(); await S(p, '[data-go=settings]').click();
  for (const d of ['midnight', 'fintech', 'glass']) { await S(p, `[data-design=${d}]`).last().click(); A.equal(await p.locator('#money').getAttribute('data-design'), d); }
  await synced(p); A.equal(sheet.recs(sheet.call('moneyGet'), 'settings').find((s) => s.id === 'design').value, 'glass'); await p.reload(); A.equal(await S(p, '.ring').count(), 1); step('design choice is saved and follows the sheet');

  /* PIN and hidden amounts */
  await S(p, '[data-act=hide]').click(); A.doesNotMatch(await S(p, '#app').innerText(), /₹\s?\d/); await S(p, '[data-act=hide]').click();
  await S(p, '.nav [data-go=more]').click(); await S(p, '[data-go=settings]').click(); await act(p, 'pinset'); await S(p, '#p-1').fill('1234'); await S(p, '#p-2').fill('1234'); await act(p, 'pinsave'); await S(p, '[data-act=pinoff]').waitFor(); await p.reload(); await S(p, '#pin').fill('0000'); await act(p, 'unlock'); await S(p, '#pin-err').filter({ hasText: 'not right' }).waitFor(); A.equal(await S(p, '.card').count(), 0); await S(p, '#pin').fill('1234'); await S(p, '#pin').press('Enter'); await S(p, '.ring').waitFor(); step('PIN and hidden amounts');

  /* Backup: download, reset, restore */
  await S(p, '.nav [data-go=more]').click(); await S(p, '[data-go=settings]').click(); const n = log(sheet).filter((t) => !t.deleted).length; let [dl] = await Promise.all([p.waitForEvent('download'), act(p, 'json')]); const file = await dl.path(); [dl] = await Promise.all([p.waitForEvent('download'), act(p, 'csv')]); A.equal(fs.readFileSync(await dl.path(), 'utf8').trim().split('\r\n').length, n + 1);
  await synced(p); await act(p, 'reset'); await S(p, '#z-1').fill('DELETE'); await act(p, 'resetyes'); await S(p, '#toast').filter({ hasText: 'deleted' }).waitFor(); A.equal(log(sheet).length, 0); await synced(p); await S(p, '.nav [data-go=more]').click(); await S(p, '[data-go=settings]').click(); const copy = path.join(require('os').tmpdir(), 'b.json'); fs.copyFileSync(file, copy); await S(p, '#restore').setInputFiles(copy); await act(p, 'yes'); await synced(p); A.equal(log(sheet).filter((t) => !t.deleted).length, n); step('CSV, backup, delete all, restore');

  /* Back button closes the form, then goes Home; then Plan side */
  await S(p, '.plus').click(); await p.goBack(); await S(p, '#sheet').waitFor({ state: 'hidden' }); await p.goBack(); await S(p, '[data-go=settings]').waitFor(); await p.goBack(); await S(p, '.ring').waitFor();
  await S(p, '[data-side=plan]').click(); await p.locator('.tabbar').waitFor(); A.equal(await p.locator('#money').isHidden(), true); await p.locator('.side-switch [data-side=money]').click(); await S(p, '#pin').waitFor(); step('Back button and the Plan / Money switch'); await ctx.close();
  }

  if (on(3)) {
  /* Paid by: only Cash at first, then a bank and a card are added from inside the form */
  const s4 = load(); p = await open(s4); await synced(p);
  s4.call('moneySave', { records: { log: [{ id: 'old', date: '2026-12-30', type: 'Expense', amount: 5000, from: 'Cash', category: 'Transport', title: 'Old entry', method: 'UPI', updated: 1 }] } });
  await S(p, '.plus').click(); await S(p, '#f-amount').fill('321'); await S(p, '[data-c=Food]').click(); await S(p, '[data-pay=UPI]').click(); await act(p, 'saveentry'); A.match(await S(p, '#f-err').innerText(), /bank account/);
  await act(p, 'payadd'); await act(p, 'close'); A.equal(await S(p, '#f-amount').inputValue(), '321');
  await act(p, 'payadd'); await S(p, '#a-name').fill('SBI'); await S(p, '#a-digits').fill('12'); await S(p, '#a-debit').fill('0078'); await act(p, 'saveaccount'); A.match(await S(p, '#a-err').innerText(), /last 4/); await S(p, '#a-digits').fill('1234'); await act(p, 'saveaccount');
  A.equal(await S(p, '#f-amount').inputValue(), '321'); A.equal(await S(p, '#f-payacct option:checked').innerText(), 'SBI ••1234'); await S(p, '#toast').waitFor({ state: 'hidden' }); await shot(p, 'pay-upi');
  await S(p, '[data-pay=Card]').click(); A.equal(await S(p, '#f-payacct option:checked').innerText(), 'SBI debit card ••0078'); await S(p, '#f-payacct').selectOption('+'); await S(p, '#a-name').fill('ICICI Card'); await S(p, '#a-digits').fill('9045'); await act(p, 'saveaccount'); A.equal(await S(p, '#f-payacct option:checked').innerText(), 'ICICI Card ••9045'); await shot(p, 'pay-card'); await fits(p, 'pay'); await act(p, 'saveentry'); await synced(p);
  const last = () => { const e = log(s4).filter((t) => t.id !== 'old').pop(); return [e.from, e.method]; }; A.deepEqual(last(), ['ICICI Card', 'Credit card']);
  await add('Spent 60 on milk, a/c XX1234 by UPI'); await synced(p); A.deepEqual(last(), ['SBI', 'UPI']);
  await add('Spent 61 on milk online', async () => { A.equal(await S(p, '[data-pay=Online]').getAttribute('aria-pressed'), 'true'); }); await synced(p); A.deepEqual(last(), ['SBI', 'Online']);
  await add('Spent 62 on milk debit card 0078'); await synced(p); A.deepEqual(last(), ['SBI', 'Debit card']); await S(p, '[data-tx]').filter({ hasText: '62' }).first().click(); A.match(await S(p, '#sheet').innerText(), /SBI debit card ••0078/); await S(p, '[data-edit]').click(); A.equal(await S(p, '#f-payacct').inputValue(), 'Debit card|SBI'); await S(p, '[data-pay=Cash]').click(); A.equal(await S(p, '#f-payacct').count(), 0); await act(p, 'saveentry'); await synced(p); A.deepEqual(log(s4).filter((t) => t.amount === 6200).map((t) => [t.from, t.method]), [['Cash', 'Cash']]);
  await S(p, '.top [data-act=sync]').click(); await S(p, '.nav [data-go=list]').click(); await S(p, '[data-act=filters]').click(); await S(p, '#fl-span').selectOption('all'); await S(p, '[data-tx=old]').click(); await S(p, '[data-edit]').click(); A.equal(await S(p, '[data-pay=UPI]').getAttribute('aria-pressed'), 'true'); await S(p, '#f-payacct').selectOption('UPI|SBI'); await act(p, 'saveentry'); await synced(p); A.equal(log(s4).find((t) => t.id === 'old').from, 'SBI');
  const p3 = await open(s4); await synced(p3); await S(p3, '.plus').click(); await S(p3, '[data-pay=Online]').click(); A.equal(await S(p3, '#f-payacct option:checked').innerText(), 'SBI ••1234'); await p3.context().close(); step('Paid by: UPI, Online, Card, Cash'); await p.context().close();

  /* Categories changed from inside the budget form */
  const s5 = load(); p = await open(s5); await synced(p); await add('Spent 100 on petrol by cash'); const cats = () => s5.recs(s5.call('moneyGet'), 'categories').filter((c) => !c.deleted).map((c) => c.name), plans = () => Object.fromEntries(s5.recs(s5.call('moneyGet'), 'budgets').filter((b) => !b.deleted && b.planned).map((b) => [b.category, b.planned / 100])), row = (n) => S(p, `[aria-label="Budget for ${n}"]`), name = (n) => S(p, `[aria-label="Edit category ${n}"]`);
  await S(p, '.nav [data-go=budget]').click(); await S(p, '[data-act=budget]').click(); await row('Food').fill('5000'); await row('Transport').fill('2000'); await row('Medical').fill('300');
  await name('Food').click(); await S(p, '#c-name').fill('Kitchen'); await act(p, 'savecategory'); A.equal(await row('Kitchen').inputValue(), '5000'); A.equal(await row('Transport').inputValue(), '2000');
  await act(p, 'bnew'); await act(p, 'close'); A.equal(await row('Transport').inputValue(), '2000'); await act(p, 'bnew'); await S(p, '#c-name').fill('Kitchen'); await act(p, 'savecategory'); A.match(await S(p, '#c-err').innerText(), /already have/); await S(p, '#c-name').fill('Car & CNG'); await act(p, 'savecategory'); await row('Car & CNG').fill('700'); await fits(p, 'budget form'); if (OUT) await S(p, '#toast').waitFor({ state: 'hidden' }); await shot(p, 'budget-form', {});
  await act(p, 'savebudget'); await synced(p); A.deepEqual(plans(), { Kitchen: 5000, Transport: 2000, Medical: 300, 'Car & CNG': 700 });
  await S(p, '[data-act=budget]').click(); await name('Medical').click(); if (OUT) await S(p, '#toast').waitFor({ state: 'hidden' }); await shot(p, 'category-edit'); await act(p, 'delcat'); A.equal(await row('Medical').count(), 0); await act(p, 'undo'); A.equal(await row('Medical').inputValue(), '300'); await name('Medical').click(); await act(p, 'delcat');
  await name('Transport').click(); await act(p, 'delcat'); await S(p, '#d-to').selectOption({ label: 'Car & CNG' }); if (OUT) await S(p, '#toast').waitFor({ state: 'hidden' }); await shot(p, 'category-delete'); await act(p, 'delcatyes'); A.equal(await row('Car & CNG').inputValue(), '2700'); await act(p, 'undo'); A.equal(await row('Car & CNG').inputValue(), '700'); A.equal(await row('Transport').inputValue(), '2000'); await synced(p); A.equal(log(s5)[0].category, 'Transport'); A.equal(plans().Transport, 2000);
  await name('Transport').click(); await act(p, 'delcat'); await S(p, '#d-to').selectOption({ label: 'Car & CNG' }); await act(p, 'delcatyes'); await act(p, 'savebudget'); await synced(p); A.equal(log(s5)[0].category, 'Car & CNG'); A.deepEqual(plans(), { Kitchen: 5000, 'Car & CNG': 2700 }); A.ok(!cats().includes('Transport') && !cats().includes('Medical') && !cats().includes('Food'));
  await p.reload(); await synced(p); await S(p, '.plus').click(); A.equal(await S(p, '[data-c=Transport]').count(), 0); A.equal(await S(p, '[data-c="Car & CNG"]').count(), 1); step('categories: add, rename, delete, undo from the budget'); await p.context().close();

  /* Old script: entries stay on the phone and go out after the update */
  const s3 = load(); p = await open(s3, { config: { url: URL_, token: TOKEN } }); p.context().old = true; await p.reload(); await S(p, '#app').filter({ hasText: 'Update the sheet script' }).waitFor(); await S(p, '.plus').click(); await S(p, '#f-say').fill('Spent 40 on tea by cash'); await S(p, '#f-say').press('Enter'); await act(p, 'saveentry'); p.context().old = false; await act(p, 'sync'); await synced(p); A.equal(log(s3).length, 1); A.equal(await S(p, '#app').filter({ hasText: 'Update the sheet script' }).count(), 0); step('older script'); await p.context().close();
  }

  if (on(2)) {
  /* Sample data: every design, look and width; nothing is sent */
  for (const [w, h] of [[360, 740], [390, 844], [1280, 860]]) {
    p = await open(sheet, { config: { demo: true }, w, h });
    for (const d of ['midnight', 'fintech', 'glass']) for (const l of w === 390 ? ['own', 'light', 'dark'] : ['own']) {
      await S(p, '.nav [data-go=more]').click(); await S(p, '[data-go=settings]').click(); await S(p, `[data-design=${d}]`).last().click(); await S(p, `[data-look=${l}]`).last().click(); await S(p, '#toast').waitFor({ state: 'hidden' });
      for (const v of ['home', 'list', 'budget']) { await S(p, `.nav [data-go=${v}]`).click(); await fits(p, `${d} ${l} ${v} ${w}`); if (v === 'home' || l === 'own') await shot(p, `${d}-${l}-${v}-${w}`, { fullPage: v === 'home' }); }
      if (l === 'own' && w === 390) { await S(p, '.plus').click(); await p.waitForTimeout(300); await shot(p, `${d}-form`); await act(p, 'close'); await S(p, '.nav [data-go=more]').click(); await S(p, '[data-go=settings]').click(); await shot(p, `${d}-settings`); }
    }
    A.equal((p.context().calls || []).filter((a) => /^money/.test(a)).length, 0); await p.context().close();
  }
  step('three designs, light and dark, 360 to 1280 px, sample data stays on the phone');
  }

  if (on(3)) {

  /* Shared payment message and shortcut; Plan side untouched */
  p = await open(sheet, { config: { demo: true }, q: '?text=' + encodeURIComponent('Paid Rs 349 for mobile recharge'), side: 'plan' }); await S(p, '#f-amount').waitFor(); A.equal(await S(p, '#f-amount').inputValue(), '349'); await p.context().close();
  p = await open(sheet, { config: { demo: true }, side: 'plan' }); await p.locator('.tabbar').waitFor(); for (const b of await p.locator('.tabbar button:visible').all()) { await b.click(); await fits(p, 'plan'); } await p.locator('.tabbar button').first().click(); await shot(p, 'plan'); step('share to add; Plan tabs open'); await p.context().close();
  }

  A.deepEqual(errors, []); await browser.close(); server.close(); console.log('all passed');
})().catch((e) => { console.error(e); process.exit(1); });
