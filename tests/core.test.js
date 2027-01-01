const test = require('node:test'), A = require('node:assert/strict'), C = require('../money-core.js');
const D = C.defaults(), acc = [{ name: 'Bank', type: 'Savings', opening: 1000000 }, { name: 'Card', type: 'Credit card', opening: 0 }, { name: 'Loan', type: 'Loan', opening: -5000000 }, { name: 'Cash', type: 'Cash', opening: 0 }];
const t = (o) => ({ id: Math.random() + '', date: '2027-01-05', from: '', to: '', category: '', ...o }), jan = C.period('2027-01', 1);
test('amounts are exact paise', () => {
  for (const [s, v] of [['250', 25000], ['1,23,456.5', 12345650], ['0.1', 10], ['₹ ૨૫૦', 25000], ['२५०.०५', 25005], ['-20', -2000]]) A.equal(C.toPaise(s), v, s);
  for (const s of ['', 'abc', '1.234', '.', '1e5', '--2']) A.equal(C.toPaise(s), null, s);
  A.equal(C.format(12345650), '₹1,23,456.50'); A.equal(C.format(-100), '−₹1'); A.equal(C.plain(12345605), '123456.05');
});
test('transfers, card bills and loan repayments are not spending; refunds reduce it', () => {
  const log = [t({ type: 'Income', amount: 5000000, to: 'Bank', category: 'Salary' }), t({ type: 'Expense', amount: 200000, from: 'Card', category: 'Food' }), t({ type: 'Transfer', amount: 200000, from: 'Bank', to: 'Card' }), t({ type: 'Transfer', amount: 300000, from: 'Bank', to: 'Loan' }), t({ type: 'Refund', amount: 50000, to: 'Card', category: 'Food' }), t({ type: 'Adjustment', amount: 1000, from: 'Cash' })];
  const s = C.summary(log, jan), b = C.balances(acc, log);
  A.equal(s.income, 5000000); A.equal(s.spent, 150000); A.equal(s.byCat.Food, 150000);
  A.equal(b.Bank, 5500000); A.equal(b.Card, 50000); A.equal(b.Loan, -4700000); A.equal(b.Cash, -1000);
});
test('deleted entries do not count', () => A.equal(C.summary([t({ type: 'Expense', amount: 100, from: 'Bank', category: 'Food', deleted: true })], jan).spent, 0));
test('no income means no savings rate, not a division by zero', () => A.equal(C.summary([t({ type: 'Expense', amount: 100, from: 'Bank', category: 'Food' })], jan).rate, null));
test('months can start on another day', () => {
  A.deepEqual([C.period('2027-02', 25).from, C.period('2027-02', 25).to], ['2027-02-25', '2027-03-24']);
  A.equal(C.periodOf('2027-01-24', 25).key, '2026-12'); A.equal(C.periodOf('2027-01-25', 25).key, '2027-01'); A.equal(C.fyOf('2027-03-31').from, '2026-04-01');
});
test('safe to spend is the smaller of budget and cash, and never negative', () => {
  const base = { accounts: acc, log: [], spentSoFar: 0, planSave: 0, today: '2027-01-31', p: jan };
  A.equal(C.safeToSpend({ ...base, budgetTotal: 300000 }).perDay, 300000); A.equal(C.safeToSpend({ ...base, budgetTotal: 9e9 }).perDay, 1000000); A.equal(C.safeToSpend({ ...base, budgetTotal: 100, spentSoFar: 200 }).perDay, 0);
});
test('sentences in English, Gujarati and Hindi', () => {
  const p = (s) => C.parseText(s, { today: '2027-01-10', accounts: [...D.accounts, { name: 'HDFC Savings', type: 'Savings' }, { name: 'ICICI Credit Card', type: 'Credit card' }], categories: D.categories });
  let r = p('Spent 250 on petrol by UPI'); A.deepEqual([r.type, r.amount, r.category], ['Expense', 25000, 'Transport']);
  r = p('પેટ્રોલ માટે ૨૫૦ રૂપિયા'); A.deepEqual([r.amount, r.category], [25000, 'Transport']);
  r = p('सब्जी पर २०० रुपये'); A.deepEqual([r.amount, r.category], [20000, 'Food']);
  r = p('yesterday 1,200 groceries'); A.deepEqual([r.amount, r.date], [120000, '2027-01-09']);
  r = p('refund 400 for shirt'); A.equal(r.type, 'Refund'); A.ok(!r.from);
});
test('CSV cells cannot run as formulas', () => A.doesNotMatch(C.csvCell('=HYPERLINK("x")'), /^"?=/));
test('older payment methods land under the right "Paid by"', () => {
  for (const [m, t, g] of [['UPI', 'Cash', 'UPI'], ['UPI', 'Credit card', 'Card'], ['Debit card', 'Savings', 'Card'], ['NEFT', 'Savings', 'Online'], ['Auto debit', 'Current', 'Online'], ['', 'Cash', 'Cash'], ['', 'Savings', 'UPI'], ['Wallet', 'Wallet', 'UPI'], ['', 'Loan', 'Online']]) A.equal(C.payGroup(m, t), g, m + '/' + t);
});
test('a message names the account by its last digits', () => {
  const p = (s) => C.parseText(s, { today: '2027-01-10', accounts: [{ name: 'HDFC', type: 'Savings' }, { name: 'SBI', type: 'Savings', last4: '1234', debit4: '0078' }, { name: 'ICICI', type: 'Credit card', last4: '9045' }], categories: D.categories });
  let r = p('Rs 500 debited from A/c XX1234 for UPI to shop'); A.deepEqual([r.from, r.method, r.amount], ['SBI', 'UPI', 50000]);
  r = p('Rs 99 spent on card ending 9045'); A.deepEqual([r.from, r.method], ['ICICI', 'Credit card']);
  r = p('Rs 1234 for groceries by upi'); A.deepEqual([r.from, r.amount], ['HDFC', 123400]);
});
