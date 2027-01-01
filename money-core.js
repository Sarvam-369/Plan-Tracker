/* Money side: sums and text parsing, with no screen code. Amounts are whole paise (integers). */
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.MoneyCore = m; })(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const TYPES = ['Expense', 'Income', 'Transfer', 'Refund', 'Adjustment'];
  const ACCOUNT_TYPES = ['Savings', 'Current', 'Cash', 'Wallet', 'Credit card', 'Fixed deposit', 'Recurring deposit', 'Investment', 'Loan', 'Lent or borrowed'];
  const LIQUID = ['Savings', 'Current', 'Cash', 'Wallet'];
  const OWED = ['Credit card', 'Loan'];
  const METHODS = ['UPI', 'Online', 'Cash', 'Debit card', 'Credit card', 'Net banking', 'NEFT', 'RTGS', 'IMPS', 'Cheque', 'Wallet', 'Auto debit'];
  const methodFor = (type) => ({ Cash: 'Cash', Wallet: 'Wallet', 'Credit card': 'Credit card' }[type] || 'UPI');

  const PAY = ['UPI', 'Online', 'Card', 'Cash'];
  /** Which "Paid by" choice an entry belongs to. Older entries may hold other methods, such as NEFT. */
  function payGroup(method, type) {
    if (type === 'Credit card' || /card/i.test(method || '')) return 'Card';
    if (method === 'UPI' || method === 'Cash') return method;
    if (type === 'Cash') return 'Cash';
    if (method && method !== 'Wallet') return 'Online';
    return type && !['Savings', 'Current', 'Wallet'].includes(type) ? 'Online' : 'UPI';
  }
  /** What can be chosen under each "Paid by": [{ name, method }]. A bank account under Card means its debit card. */
  function payFrom(pay, accounts) {
    const of = (...t) => accounts.filter((a) => t.includes(a.type));
    if (pay === 'Card') return of('Credit card').map((a) => ({ name: a.name, method: 'Credit card' })).concat(of('Savings', 'Current').map((a) => ({ name: a.name, method: 'Debit card' })));
    return (pay === 'Cash' ? of('Cash') : of('Savings', 'Current', 'Wallet')).map((a) => ({ name: a.name, method: pay }));
  }

  // id, name, kind, icon, essential, subcategories
  const DEFAULT_CATEGORIES = [
    ['food', 'Food', 'Expense', 'food', 1, 'Groceries, Vegetables, Milk, Restaurants, Snacks'],
    ['transport', 'Transport', 'Expense', 'transport', 1, 'Petrol, Diesel, Public transport, Parking'],
    ['housing', 'Housing', 'Expense', 'home', 1, 'Rent, Maintenance, Repairs'],
    ['utilities', 'Utilities', 'Expense', 'bolt', 1, 'Electricity, Water, Gas, Internet, Mobile'],
    ['medical', 'Medical', 'Expense', 'plus', 1, 'Medicines, Consultation, Tests, Insurance'],
    ['shopping', 'Shopping', 'Expense', 'bag', 0, 'Clothing, Electronics, Accessories'],
    ['education', 'Education', 'Expense', 'book', 1, 'Courses, Books, Certifications'],
    ['entertainment', 'Entertainment', 'Expense', 'play', 0, 'Movies, Subscriptions, Outings'],
    ['family', 'Family', 'Expense', 'people', 1, 'Household, Family support'],
    ['personal', 'Personal Care', 'Expense', 'spark', 0, 'Grooming, Fitness'],
    ['seva', 'Religious & Seva', 'Expense', 'heart', 0, 'Donations, Mandir, Seva'],
    ['travel', 'Travel', 'Expense', 'plane', 0, 'Tickets, Stay, Sightseeing'],
    ['vehicle', 'Vehicle', 'Expense', 'wrench', 1, 'Insurance, Servicing, Repairs'],
    ['loans', 'Loan Interest', 'Expense', 'bank', 1, 'EMI interest, Charges'],
    ['misc', 'Miscellaneous', 'Expense', 'dots', 0, ''],
    ['salary', 'Salary', 'Income', 'down', 0, ''], ['freelance', 'Freelancing', 'Income', 'down', 0, ''], ['business', 'Business', 'Income', 'down', 0, ''],
    ['rentin', 'Rental Income', 'Income', 'down', 0, ''], ['interest', 'Interest', 'Income', 'down', 0, ''], ['dividend', 'Dividends', 'Income', 'down', 0, ''],
    ['bonus', 'Bonus', 'Income', 'down', 0, ''], ['gift', 'Gifts', 'Income', 'down', 0, ''], ['otherin', 'Other Income', 'Income', 'down', 0, ''],
  ];
  const defaults = () => ({
    accounts: [{ id: 'a-cash', name: 'Cash', type: 'Cash', opening: 0, order: 1 }],
    categories: DEFAULT_CATEGORIES.map((c, i) => ({ id: 'c-' + c[0], name: c[1], kind: c[2], icon: c[3], essential: !!c[4], subs: c[5], order: i + 1 })),
  });

  /* ---------- Amounts ---------- */
  const digits = (s) => String(s).replace(/[૦-૯]/g, (c) => c.charCodeAt(0) - 0xAE6).replace(/[०-९]/g, (c) => c.charCodeAt(0) - 0x966);
  /** "1,23,456.5" -> 12345650 paise, or null when it isn't a valid amount. Never goes through floating point. */
  function toPaise(s) {
    const t = digits(s == null ? '' : s).replace(/[₹,\s]/g, '');
    const m = /^(-?)(\d{0,10})(?:\.(\d{0,2}))?$/.exec(t);
    if (!m || (!m[2] && !m[3])) return null;
    const v = Number(m[2] || 0) * 100 + Number((m[3] || '').padEnd(2, '0'));
    return m[1] ? -v || 0 : v;
  }
  function format(p, { plus = false } = {}) {
    const a = Math.abs(p), r = Math.floor(a / 100), d = a % 100;
    return (p < 0 ? '−' : plus && p > 0 ? '+' : '') + '₹' + r.toLocaleString('en-IN') + (d ? '.' + String(d).padStart(2, '0') : '');
  }
  const plain = (p) => (p < 0 ? '-' : '') + Math.floor(Math.abs(p) / 100) + (Math.abs(p) % 100 ? '.' + String(Math.abs(p) % 100).padStart(2, '0') : '');

  /* ---------- Dates ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parts = (s) => s.split('-').map(Number);
  const utc = (s) => { const [y, m, d] = parts(s); return Date.UTC(y, m - 1, d); };
  const addDays = (s, n) => new Date(utc(s) + n * 864e5).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
  const addMonths = (key, n) => { const [y, m] = parts(key); const t = y * 12 + m - 1 + n; return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`; };
  /** A money month. With a start day after 1 it runs from that day to the day before it next month, and is named by its first month. */
  function period(key, startDay = 1) {
    const s = Math.min(28, Math.max(1, Math.floor(startDay) || 1));
    const from = `${key}-${pad(s)}`, to = addDays(`${addMonths(key, 1)}-${pad(s)}`, -1);
    return { key, from, to, days: daysBetween(from, to) + 1 };
  }
  const periodOf = (date, startDay = 1) => {
    const key = date.slice(0, 7), p = period(key, startDay);
    return date < p.from ? period(addMonths(key, -1), startDay) : p;
  };
  const fyOf = (date) => { const [y, m] = parts(date); const a = m >= 4 ? y : y - 1; return { from: `${a}-04-01`, to: `${a + 1}-03-31`, label: `FY ${a}-${pad((a + 1) % 100)}` }; };

  /* ---------- Sums ---------- */
  const live = (rows) => rows.filter((r) => !r.deleted);
  const spent = (t) => (t.type === 'Expense' ? t.amount : t.type === 'Refund' ? -t.amount : 0);
  function balances(accounts, log) {
    const b = {};
    live(accounts).forEach((a) => { b[a.name] = a.opening || 0; });
    live(log).forEach((t) => { if (t.from && t.from in b) b[t.from] -= t.amount; if (t.to && t.to in b) b[t.to] += t.amount; });
    return b;
  }
  /** Entries that name an account which isn't in the list (for example after a typing slip in the sheet). */
  const orphans = (accounts, log) => {
    const names = new Set(live(accounts).map((a) => a.name));
    return live(log).filter((t) => (t.from && !names.has(t.from)) || (t.to && !names.has(t.to)));
  };
  function summary(log, p) {
    const s = { income: 0, spent: 0, byCat: {}, byDay: {}, count: 0, need: 0 };
    live(log).forEach((t) => {
      if (t.date < p.from || t.date > p.to) return;
      s.count++;
      if (t.type === 'Income') s.income += t.amount;
      const v = spent(t);
      if (v) { s.spent += v; const c = t.category || 'Uncategorised'; s.byCat[c] = (s.byCat[c] || 0) + v; s.byDay[t.date] = (s.byDay[t.date] || 0) + v; if (t.essential) s.need += v; }
    });
    s.saved = s.income - s.spent;
    s.rate = s.income > 0 ? Math.round(s.saved / s.income * 100) : null; // no income: no rate, never a division by zero
    return s;
  }
  function budgetFor(budgets, categories, key) {
    const names = new Set(live(categories).map((c) => c.name)), plan = {};
    live(budgets).filter((b) => b.month === key && b.planned > 0 && names.has(b.category)).forEach((b) => { plan[b.category] = b.planned; });
    return { plan, total: Object.values(plan).reduce((a, b) => a + b, 0) };
  }
  /**
   * Safe to spend per day = the smaller of (budget left) and (bank and cash, less card dues, less what is still to be saved), over the days left.
   * With no budget only the second is used.
   */
  function safeToSpend({ accounts, log, budgetTotal, spentSoFar, planSave = 0, today, p }) {
    const bal = balances(accounts, log), acc = live(accounts);
    const liquid = acc.filter((a) => LIQUID.includes(a.type)).reduce((s, a) => s + bal[a.name], 0);
    const due = acc.filter((a) => a.type === 'Credit card').reduce((s, a) => s + Math.max(0, -bal[a.name]), 0);
    const days = daysBetween(today, p.to) + 1;
    const byCash = liquid - due - planSave, byBudget = budgetTotal > 0 ? budgetTotal - spentSoFar : null;
    const pool = byBudget == null ? byCash : Math.min(byBudget, byCash);
    return { days, liquid, due, planSave, byCash, byBudget, perDay: days > 0 ? Math.max(0, Math.floor(pool / days / 100) * 100) : 0 };
  }
  const netWorth = (accounts, log) => Object.values(balances(accounts, log)).reduce((a, b) => a + b, 0);

  /* ---------- Typed sentences (English, Gujarati, Hindi) ---------- */
  // pattern, default category id, subcategory, title
  const WORDS = [
    [/petrol|પેટ્રોલ|पेट्रोल/, 'transport', 'Petrol', 'Petrol'], [/diesel|ડીઝલ|डीजल|डीज़ल/, 'transport', 'Diesel', 'Diesel'],
    [/\bbus\b|\btrain\b|metro|\bauto\b|rickshaw|\btaxi\b|\bcab\b|\buber\b|\bola\b|રિક્ષા|બસ|बस\b|रिक्शा/, 'transport', 'Public transport', 'Travel fare'], [/parking|પાર્કિંગ|पार्किंग/, 'transport', 'Parking', 'Parking'],
    [/vegetable|શાક|सब्ज|सब्ज़/, 'food', 'Vegetables', 'Vegetables'], [/\bmilk\b|દૂધ|दूध/, 'food', 'Milk', 'Milk'], [/grocer|kirana|કરિયાણ|किराना|राशन/, 'food', 'Groceries', 'Groceries'],
    [/restaurant|lunch|dinner|swiggy|zomato|હોટલ|જમવા|खाना|होटल/, 'food', 'Restaurants', 'Eating out'], [/snack|\btea\b|coffee|નાસ્ત|ચા\b|ચાય|नाश्त|चाय/, 'food', 'Snacks', 'Snacks'],
    [/electric|light bill|વીજળી|લાઇટ|લાઈટ|बिजली/, 'utilities', 'Electricity', 'Electricity bill'], [/recharge|mobile bill|રિચાર્જ|रिचार्ज/, 'utilities', 'Mobile', 'Mobile recharge'], [/internet|wifi|wi-fi|broadband|ઇન્ટરનેટ|इंटरनेट/, 'utilities', 'Internet', 'Internet bill'], [/gas (bill|cylinder)|cylinder|ગેસ|गैस/, 'utilities', 'Gas', 'Gas'], [/water bill|પાણી|पानी/, 'utilities', 'Water', 'Water bill'],
    [/medicine|pharmacy|દવા|दवा/, 'medical', 'Medicines', 'Medicines'], [/doctor|hospital|clinic|ડોક્ટર|ડૉક્ટર|હોસ્પિટલ|डॉक्टर|अस्पताल/, 'medical', 'Consultation', 'Doctor visit'],
    [/donat|mandir|temple|\bseva\b|દાન|મંદિર|સેવા|दान|मंदिर|सेवा/, 'seva', 'Donations', 'Donation'], [/\brent\b|ભાડ|किराया/, 'housing', 'Rent', 'Rent'],
    [/cloth|shirt|shoes|dress|કપડ|कपड़|कपड़/, 'shopping', 'Clothing', 'Clothes'], [/\bbooks?\b|પુસ્તક|किताब/, 'education', 'Books', 'Books'], [/\bcourse\b|\bfees?\b|ફી\b|फीस/, 'education', 'Courses', 'Course fee'],
    [/movie|cinema|ફિલ્મ|फिल्म|फ़िल्म/, 'entertainment', 'Movies', 'Movie'], [/netflix|subscription|hotstar|spotify/, 'entertainment', 'Subscriptions', 'Subscription'],
  ];
  const INCOME = [[/salary|પગાર|वेतन|सैलरी|तनख्वाह/, 'salary', 'Salary'], [/freelanc/, 'freelance', 'Freelance work'], [/interest|વ્યાજ|ब्याज/, 'interest', 'Interest'], [/dividend/, 'dividend', 'Dividend'], [/bonus|બોનસ|बोनस/, 'bonus', 'Bonus'], [/gift|ભેટ|तोहफ/, 'gift', 'Gift']];
  /** Reads one sentence or a pasted bank message. Returns only what it found; the form always asks before saving. */
  function parseText(text, { today, accounts = [], categories = [] }) {
    const raw = digits(text).replace(/\s+/g, ' ').trim(), l = raw.toLowerCase(), out = {};
    const num = '(\\d[\\d,]*(?:\\.\\d{1,2})?)';
    const hit = new RegExp('(?:₹|\\brs\\.?|\\binr)\\s*' + num, 'i').exec(raw) || new RegExp(num + '\\s*(?:/-|₹|rs\\b|rupee|રૂપિય|રૂ|रुपय|रुपए|रु)', 'i').exec(raw)
      || new RegExp('(?:^|[\\s(])' + num + '(?![\\d/-])', 'i').exec(raw.replace(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/g, ' '));
    if (hit) { const p = toPaise(hit[1]); if (p > 0) out.amount = p; }
    out.date = today;
    const d = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?\b/.exec(raw);
    if (/day before yesterday|પરમ દિવસ|ગયા પરમ|परसों/.test(l)) out.date = addDays(today, -2);
    else if (/yesterday|ગઈકાલ|ગઇકાલ|ગઈ કાલ|कल/.test(l)) out.date = addDays(today, -1);
    else if (d && +d[2] >= 1 && +d[2] <= 12 && +d[1] >= 1 && +d[1] <= 31) {
      let y = d[3] ? (d[3].length === 2 ? 2000 + +d[3] : +d[3]) : +today.slice(0, 4);
      const mk = (yy) => `${yy}-${pad(+d[2])}-${pad(+d[1])}`;
      if (!d[3] && mk(y) > today) y--;
      const t = mk(y); if (new Date(utc(t)).toISOString().slice(0, 10) === t && t <= today) out.date = t;
    }
    const acc = live(accounts).filter((a) => !a.archived);
    const named = acc.map((a) => ({ a, at: Math.min(...[a.name.toLowerCase(), a.name.toLowerCase().split(' ')[0]].map((n) => { const i = n.length > 2 && !/^(the|my|bank|cash|card|credit|debit)$/.test(n) ? l.indexOf(n) : -1; return i < 0 ? 1e9 : i; })) })).filter((x) => x.at < 1e9).sort((x, y) => x.at - y.at).map((x) => x.a);
    // Bank messages name the account by its last digits: "A/c XX1234", "card ending 5678".
    const ends = (d) => !!d && new RegExp('(?:[x*•]|ending(?: with| in)?|a/c(?: no\\.?)?|card(?: no\\.?)?)\\s*' + d + '(?!\\d)').test(l);
    const byDigits = acc.find((a) => ends(a.last4) || ends(a.debit4)); if (byDigits) { const i = named.indexOf(byDigits); if (i >= 0) named.splice(i, 1); named.unshift(byDigits); }
    const byType = (...t) => acc.find((a) => t.includes(a.type));
    const cat = (id, kind) => { const c = live(categories).find((x) => x.id === 'c-' + id && !x.archived) || live(categories).find((x) => x.kind === kind && !x.archived && /misc|other/i.test(x.name)); return c && c.name; };
    const incoming = /received|credited|salary|\bgot\b|મળ્ય|પગાર|આવ્ય|मिल[ेाी]|वेतन|सैलरी/.test(l) && !/credited to (?!your|a\/c|ac|my)/.test(l);
    if (/refund|રિફંડ|रिफंड|पैसे वापस/.test(l)) out.type = 'Refund';
    else if (/transferred|\btransfer\b|withdr[ae]w|withdrawal|ટ્રાન્સફર|ઉપાડ|ट्रांसफर|निकाल/.test(l)) out.type = 'Transfer';
    else if (/invest|\bsip\b|રોકાણ|निवेश/.test(l)) out.type = 'Transfer';
    else out.type = incoming ? 'Income' : 'Expense';
    const bank = named[0] || byType('Savings', 'Current') || acc[0];
    if (out.type === 'Transfer') {
      const sip = /invest|\bsip\b|રોકાણ|निवेश/.test(l), cashOut = /withdr|ઉપાડ|निकाल/.test(l);
      const to = sip ? named.find((a) => a.type === 'Investment') || byType('Investment') : cashOut ? byType('Cash') : named[1] || null;
      const from = named.find((a) => a !== to) || byType('Savings', 'Current');
      if (from) out.from = from.name; if (to && to !== from) out.to = to.name;
      out.title = sip ? 'Investment' : cashOut ? 'Cash withdrawal' : 'Transfer';
      return out;
    }
    if (out.type === 'Income') {
      const h = INCOME.find((x) => x[0].test(l)); out.category = cat(h ? h[1] : 'otherin', 'Income'); out.title = h ? h[2] : '';
      const to = /\bcash\b|રોકડ|नकद/.test(l) ? byType('Cash') : bank; if (to) { out.to = to.name; out.method = to.type === 'Cash' ? 'Cash' : 'NEFT'; }
      return out;
    }
    const own = live(categories).filter((c) => c.kind === 'Expense' && !c.archived);
    const h = WORDS.find((x) => x[0].test(l));
    const direct = own.map((c) => ({ c, sub: String(c.subs || '').split(',').map((s) => s.trim()).find((s) => s.length > 3 && l.includes(s.toLowerCase())) })).find((x) => x.sub || (x.c.name.length > 3 && l.includes(x.c.name.toLowerCase())));
    if (h && live(categories).some((c) => c.id === 'c-' + h[1] && !c.archived)) { out.category = cat(h[1], 'Expense'); out.sub = h[2]; out.title = h[3]; }
    else if (direct) { out.category = direct.c.name; out.sub = direct.sub || ''; out.title = direct.sub || direct.c.name; } else { out.category = cat('misc', 'Expense'); out.title = ''; }
    const c = own.find((x) => x.name === out.category);
    if (out.sub && c && !String(c.subs || '').split(',').map((s) => s.trim()).includes(out.sub)) out.sub = '';
    const cash = /\bcash\b|રોકડ|नकद/.test(l), credit = /credit card|ક્રેડિટ|क्रेडिट/.test(l), debit = /debit card|ડેબિટ|डेबिट/.test(l) || (!!byDigits && ends(byDigits.debit4)), card = credit || debit || /\bcard\b|કાર્ડ|कार्ड/.test(l);
    const acct = named[0] || (cash ? byType('Cash') : credit || (card && !debit) ? byType('Credit card') : null) || byType('Savings', 'Current') || acc[0];
    if (acct) {
      out[out.type === 'Refund' ? 'to' : 'from'] = acct.name;
      out.method = /\bupi\b|યુપીઆઈ|यूपीआई/.test(l) ? 'UPI' : credit ? 'Credit card' : card ? (acct.type === 'Credit card' ? 'Credit card' : 'Debit card') : /\bonline\b|net ?banking|\bneft\b|\bimps\b|\brtgs\b|ઓનલાઇન|ઓનલાઈન|ऑनलाइन/.test(l) ? 'Online' : methodFor(acct.type);
    }
    return out;
  }
  const csvCell = (v) => { let s = String(v == null ? '' : v); if (/^[=+@\t]|^-(?!\d)/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return { TYPES, ACCOUNT_TYPES, LIQUID, OWED, METHODS, PAY, payGroup, payFrom, methodFor, defaults, toPaise, format, plain, ymd, addDays, daysBetween, addMonths, period, periodOf, fyOf, live, spent, balances, orphans, summary, budgetFor, safeToSpend, netWorth, parseText, csvCell };
});
