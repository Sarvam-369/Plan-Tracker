const test = require('node:test'), A = require('node:assert/strict'), { load } = require('./mock-sheet.js');
const e = (o) => ({ id: 'e1', date: '2027-01-05', time: '09:30', type: 'Expense', amount: 25050, from: 'Bank', to: '', category: 'Food', title: 'Milk', updated: 1000, ...o });
test('needs the token', () => { const s = load(); A.equal(s.post({ app: 'plan-tracker', token: 'wrong', action: 'moneyGet' }).ok, false); A.equal(s.ss.getSheets().length, 0); });
test('first read creates the tabs; saving twice makes one row', () => {
  const s = load(), g = s.call('moneyGet'); A.ok(g.ok, g.error); A.equal(g.full, true); A.equal(s.ss.getSheets().length, 6);
  for (let i = 0; i < 2; i++) { const r = s.call('moneySave', { records: { log: [e()] } }); A.ok(r.ok, r.error); }
  const L = s.recs(s.call('moneyGet'), 'log'); A.equal(L.length, 1); A.deepEqual([L[0].amount, L[0].date, L[0].time, L[0].title, L[0].deleted], [25050, '2027-01-05', '09:30', 'Milk', false]);
  A.equal(s.sheet('Money Log').getRange(2, 4).getValues()[0][0], 250.5); // rupees in the sheet
});
test('an older edit never replaces a newer one, and the sender gets the newer one back', () => {
  const s = load(); s.call('moneySave', { records: { log: [e({ updated: 2000, title: 'New' })] } });
  const now = s.call('moneyGet').now + 1e7, r = s.call('moneySave', { since: now, records: { log: [e({ updated: 1500, title: 'Old' })] } });
  A.equal(s.recs(r, 'log')[0].title, 'New'); A.equal(s.recs(s.call('moneyGet'), 'log')[0].title, 'New');
});
test('reads only what changed', () => {
  const s = load(); const r = s.call('moneySave', { records: { log: [e()] } }); const d = s.call('moneyGet', { since: r.now }); A.equal(d.full, false); A.equal(d.tables.log.rows.length, 0);
  s.call('moneySave', { records: { log: [e({ id: 'e2' })] } }); A.deepEqual(s.recs(s.call('moneyGet', { since: r.now }), 'log').map((x) => x.id), ['e2']);
});
test('renaming an account or category reaches every entry and other devices', () => {
  const s = load(); const r = s.call('moneySave', { records: { accounts: [{ id: 'a', name: 'Bank', type: 'Savings', opening: 100, updated: 1 }], categories: [{ id: 'c', name: 'Food', kind: 'Expense', updated: 1 }], log: [e()], budgets: [{ id: '2027-01:c', month: '2027-01', category: 'Food', planned: 5000, updated: 1 }] } }); A.ok(r.ok, r.error);
  s.call('moneySave', { records: { accounts: [{ id: 'a', name: 'HDFC', updated: 2 }], categories: [{ id: 'c', name: 'Meals', updated: 2 }] } });
  const d = s.call('moneyGet', { since: r.now }), L = s.recs(d, 'log')[0]; A.deepEqual([L.from, L.category], ['HDFC', 'Meals']); A.deepEqual(s.recs(d, 'budgets').map((b) => [b.month, b.category]), [['2027-01', 'Meals']]);
});
test('rows typed by hand get an ID', () => {
  const s = load(); s.call('moneyGet'); const sh = s.sheet('Money Log'), h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  sh.getRange(2, h.indexOf('Date') + 1).setValue(new s.FakeDate('2027-01-03T00:00:00+05:30')); sh.getRange(2, h.indexOf('Amount') + 1).setValue(99);
  const L = s.recs(s.call('moneyGet'), 'log'); A.equal(L.length, 1); A.ok(L[0].id); A.deepEqual([L[0].type, L[0].amount, L[0].date], ['Expense', 9900, '2027-01-03']); A.equal(s.recs(s.call('moneyGet'), 'log')[0].id, L[0].id);
});
test('bad input is refused and typed formulas stay text', () => {
  const s = load(); for (const bad of [e({ amount: 0 }), e({ date: 'x' }), e({ id: '=1' })]) A.equal(s.call('moneySave', { records: { log: [bad] } }).ok, false);
  A.ok(s.call('moneySave', { records: { log: [e({ title: '=IMPORTXML("x")' })] } }).ok); A.doesNotMatch(String(s.sheet('Money Log').getRange(2, 9).getValues()[0][0]), /^=/);
  A.equal(s.call('moneySave', { records: { log: Array.from({ length: 501 }, (_, i) => e({ id: 'x' + i })) } }).ok, false); A.equal(s.call('moneyNope').ok, false);
});
test('more rows than the tab has room for', () => { const s = load(); for (let n = 0; n < 3; n++) A.ok(s.call('moneySave', { records: { log: Array.from({ length: 400 }, (_, i) => e({ id: `r${n}-${i}` })) } }).ok); A.equal(s.call('moneyGet').tables.log.rows.length, 1200); });
test('reset needs DELETE and keeps headings', () => { const s = load(); s.call('moneySave', { records: { log: [e()] } }); A.equal(s.call('moneyReset').ok, false); A.ok(s.call('moneyReset', { confirm: 'DELETE' }).ok); A.equal(s.call('moneyGet').tables.log.rows.length, 0); });
