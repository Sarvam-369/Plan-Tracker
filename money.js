/* Money side of Plan Tracker: screens, saving on the phone, and sync with the Money tabs of the sheet. */
(() => {
  'use strict';
  const C = window.MoneyCore, V = '3.2.0';
  const TABLES = ['accounts', 'categories', 'log', 'budgets', 'settings'];
  const DESIGNS = [['midnight', 'Midnight', 'Sora:wght@400;500;600;700', '#070d1f', '#edf2ff', 'dark'], ['fintech', 'Fintech', 'Figtree:wght@400;500;600;700', '#3a2015', '#ffe0cc', 'light'], ['glass', 'Glass', 'Outfit:wght@300;400;500;600', '#0b252d', '#d8edee', 'dark']];
  const IC = { home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6', food: 'M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M17 3c-2 1-3 4-3 7h3v11', transport: 'M5 16V9l2-4h10l2 4v7zM5 11h14M7 16v3M17 16v3', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z', plus: 'M12 5v14M5 12h14', bag: 'M6 8h12l1 12H5zM9 8a3 3 0 0 1 6 0', book: 'M3 9l9-4 9 4-9 4zM7 11v5c3 2 7 2 10 0v-5', play: 'M4 6h16v12H4zM10 9.5v5l4-2.5z', people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6', spark: 'M12 4l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', heart: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.5-7 10-7 10z', plane: 'M3 13l18-8-6 16-4-6zM11 15l10-10', wrench: 'M14 7a4 4 0 0 1 5-4l-2 3 2 2 3-2a4 4 0 0 1-5 5L9 19a2 2 0 0 1-4-4z', bank: 'M4 10h16M6 10v8M12 10v8M18 10v8M3 20h18M12 4l8 4H4z', dots: 'M6 12h.01M12 12h.01M18 12h.01', down: 'M12 4v14M6 12l6 6 6-6', up: 'M12 20V6M6 12l6-6 6 6', move: 'M4 8h15l-4-4M20 16H5l4 4', back: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', pie: 'M12 3a9 9 0 1 0 9 9h-9zM16 3.5A9 9 0 0 1 20.5 8H16z', more: 'M4 7h16M4 12h16M4 17h16', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', eyeoff: 'M3 3l18 18M10 5.3A10 10 0 0 1 22 12s-1 2-3 4M6 7c-3 2-4 5-4 5s4 7 10 7c1.500 0 3-.4 4-1', sync: 'M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5', pen: 'M4 20h4L20 8l-4-4L4 16z', check: 'M5 13l4 4L19 7', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7' };
  const CAT_ICONS = ['food', 'transport', 'home', 'bolt', 'plus', 'bag', 'book', 'play', 'people', 'spark', 'heart', 'plane', 'wrench', 'bank', 'down', 'dots'];
  const ico = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[n] || IC.dots}"/></svg>`;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
  const today = () => C.ymd(new Date());
  const uid = () => 'm' + [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');

  /* ---------- Saved on the phone (IndexedDB) ---------- */
  const disk = {
    db: null,
    open() {
      if (this.db) return this.db;
      this.db = new Promise((ok, no) => {
        const r = indexedDB.open('plan-tracker-money', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
      });
      return this.db;
    },
    async get(k) { const db = await this.open(); return new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); },
    async set(k, v) { const db = await this.open(); return new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); }); },
  };

  const blank = () => ({ tables: { ...C.defaults(), log: [], budgets: [], settings: [] }, since: 0, lastFull: 0, seeded: false, pending: [], url: '' });
  let D = blank();                       // data
  let demo = true, syncing = false, lastError = '', needScript = false, storeError = '';
  const U = { open: false, view: 'home', month: '', sel: '', cat: '', q: '', f: 'all', span: 'month', acct: '', fcat: '', filters: false, pickMode: false, picked: new Set(), account: '', why: false, hide: lsGet('pt.money.hide', false), locked: false, slim: lsGet('pt.money.slim', false) };
  let F = null, sheetKind = '', undoFn = null, toastTimer = 0, root = null, host = null;
  const $ = (s) => root.querySelector(s), $$ = (s) => [...root.querySelectorAll(s)];

  const config = () => lsGet('pt.config', null);
  const live = (k) => C.live(D.tables[k]);
  const byOrder = (a, b) => (a.order || 99) - (b.order || 99) || String(a.name).localeCompare(b.name);
  const accounts = (all) => live('accounts').filter((a) => all || !a.archived).sort(byOrder);
  const categories = (kind, all) => live('categories').filter((c) => (!kind || c.kind === kind) && (all || !c.archived)).sort(byOrder);
  const setting = (k, d) => { const s = live('settings').find((x) => x.id === k); return s && s.value !== '' && s.value != null ? s.value : d; };
  const startDay = () => Number(setting('monthStart', 1)) || 1;
  const planSave = () => Number(setting('planSave', 0)) || 0; // paise
  const isOwed = (t) => C.OWED.includes(t);
  const fmt = (p, o) => (U.hide ? '₹ •••' : C.format(p, o));
  const short = (p) => (U.hide ? '' : p >= 1e7 ? '₹' + +(p / 1e7).toFixed(1) + 'L' : p >= 1e5 ? '₹' + +(p / 1e5).toFixed(1) + 'k' : '₹' + Math.round(p / 100));
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dm = (d, full) => `${+d.slice(8)} ${full ? MON[+d.slice(5, 7) - 1] : MON[+d.slice(5, 7) - 1].slice(0, 3)}`;
  const dLabel = (d) => (d === today() ? 'Today, ' : d === C.addDays(today(), -1) ? 'Yesterday, ' : '') + dm(d, true) + (d.slice(0, 4) !== today().slice(0, 4) ? ' ' + d.slice(0, 4) : '');
  const dmy = (d) => d.split('-').reverse().join('/');
  const monthName = (key) => `${MON[+key.slice(5) - 1]} ${key.slice(0, 4)}`;

  let saving = Promise.resolve();
  function persist() {
    if (demo) return saving;
    const copy = D;
    saving = saving.then(() => disk.set('data', copy)).then(() => { storeError = ''; }, () => { storeError = 'This phone could not store the change. Keep the app open until it has synced.'; status(); });
    return saving;
  }
  /** Saves one or more records on the phone and queues them for the sheet. */
  function put(table, recs) {
    const list = D.tables[table];
    [].concat(recs).forEach((r) => {
      const i = list.findIndex((x) => x.id === r.id), old = i >= 0 ? list[i] : null;
      const rec = { ...(old || {}), ...r, updated: Math.max(Date.now(), ((old && old.updated) || 0) + 1) };
      if (old && old.name && rec.name !== old.name) renameLocal(table, old.name, rec.name);
      if (i >= 0) list[i] = rec; else list.push(rec);
      const key = table + ':' + rec.id;
      if (!D.pending.includes(key)) D.pending.push(key);
    });
    persist(); draw(); syncSoon();
  }
  function renameLocal(table, a, b) {
    if (table === 'accounts') D.tables.log.forEach((t) => { if (t.from === a) t.from = b; if (t.to === a) t.to = b; });
    if (table === 'categories') { D.tables.log.forEach((t) => { if (t.category === a) t.category = b; }); D.tables.budgets.forEach((t) => { if (t.category === a) t.category = b; }); }
  }

  /* ---------- Sync ---------- */
  async function api(action, payload) {
    const { url, token } = config();
    let res;
    try { res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ app: 'plan-tracker', token, action, ...payload }), redirect: 'follow' }); } catch { throw new Error('could not reach the script'); }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    let j; try { j = await res.json(); } catch { throw new Error('the script gave an unexpected reply'); }
    if (!j.ok) { const e = new Error(j.error || 'request failed'); e.old = /unknown action/i.test(j.error || ''); throw e; }
    return j;
  }
  function take(res) {
    const waiting = new Set(D.pending);
    TABLES.forEach((k) => {
      const t = res.tables[k]; if (!t) return;
      const recs = t.rows.map((r) => Object.fromEntries(t.cols.map((c, i) => [c, r[i]])));
      const mine = D.tables[k];
      if (res.full) { const ids = new Set(recs.map((r) => r.id)); D.tables[k] = recs.filter((r) => !waiting.has(k + ':' + r.id)).concat(mine.filter((r) => waiting.has(k + ':' + r.id))); if (!ids.size && !D.lastFull && (k === 'accounts' || k === 'categories')) D.tables[k] = mine; return; }
      const at = new Map(mine.map((r, i) => [r.id, i]));
      recs.forEach((r) => { if (waiting.has(k + ':' + r.id)) return; if (at.has(r.id)) mine[at.get(r.id)] = r; else { at.set(r.id, mine.length); mine.push(r); } });
    });
    D.since = Math.max(0, res.now - 60000); // a minute of overlap, so nothing written meanwhile is missed
    if (res.full) D.lastFull = Date.now();
  }
  let timer = 0;
  const syncSoon = (ms = 800) => { clearTimeout(timer); timer = setTimeout(() => sync(), ms); status(); };
  /** Sends waiting changes, then reads. full: read every row, which also picks up edits made by hand in the sheet. */
  async function sync({ full = false } = {}) {
    if (demo) return;
    if (syncing) { syncSoon(1000); return; }
    if (!navigator.onLine) { status(); return; }
    syncing = true; status();
    const started = D;
    try {
      const wantFull = full || !D.lastFull || Date.now() - D.lastFull > 30 * 60000;
      if (wantFull) { // read first: a brand-new phone must learn what the sheet has before it offers the starter categories
        const res = await api('moneyGet', { since: 0 }); if (D !== started) return;
        const empty = (k) => !res.tables[k].rows.length;
        take(res);
        ['accounts', 'categories'].forEach((k) => { if (empty(k)) { if (!D.tables[k].length) D.tables[k] = C.defaults()[k]; D.tables[k].forEach((r) => { r.updated = r.updated || Date.now(); const key = k + ':' + r.id; if (!D.pending.includes(key)) D.pending.push(key); }); } });
      }
      let sent = false;
      while (D.pending.length) {
        const keys = TABLES.flatMap((k) => D.pending.filter((p) => p.startsWith(k + ':'))).slice(0, 200), records = {}, stamp = {};
        keys.forEach((key) => { const i = key.indexOf(':'), k = key.slice(0, i), r = D.tables[k].find((x) => x.id === key.slice(i + 1)); if (r) { (records[k] = records[k] || []).push(r); stamp[key] = r.updated; } });
        const res = await api('moneySave', { records, since: D.since || undefined }); if (D !== started) return;
        // Anything edited again while this was on its way stays in the queue.
        D.pending = D.pending.filter((key) => { if (!keys.includes(key)) return true; const i = key.indexOf(':'), r = D.tables[key.slice(0, i)].find((x) => x.id === key.slice(i + 1)); return !!r && r.updated !== stamp[key]; });
        take(res); sent = true; await persist();
      }
      if (!wantFull && !sent) { const res = await api('moneyGet', { since: D.since }); if (D !== started) return; take(res); }
      lastError = ''; needScript = false; D.syncedAt = Date.now(); persist(); draw();
    } catch (e) {
      lastError = e.message; needScript = !!e.old; if (D.pending.length && !e.old) syncSoon(20000);
      if (e.old) draw();
    } finally { syncing = false; status(); }
  }
  function status() {
    if (!root || !$('.status')) return;
    const el = $('.status'), b = $('[data-act=sync]'), n = D.pending.length, wait = n ? `${n} change${n > 1 ? 's' : ''} waiting` : '';
    if (b) b.classList.toggle('spin', syncing);
    let t = '', c = '';
    if (demo) { t = 'Sample data. Connect your sheet in Settings on the Plan side.'; c = 'warn'; } else if (storeError) { t = storeError; c = 'bad'; } else if (!navigator.onLine) { t = 'Offline. ' + (n ? wait + ', saved on this phone.' : 'You can keep adding entries.'); c = 'warn'; } else if (needScript) { t = 'Saved on this phone. The sheet script needs an update.'; c = 'warn'; } else if (syncing) t = n ? 'Saved on this phone, sending to your sheet' : 'Checking your sheet'; else if (lastError) { t = `Not synced: ${lastError}. ${wait}`; c = 'bad'; } else if (n) t = 'Saved on this phone, sending to your sheet'; else if (D.syncedAt) t = 'Synced ' + new Date(D.syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    el.textContent = t; el.className = 'status ' + c;
  }

  /* ---------- Sample data: 12 months, never stored or sent ---------- */
  function sample() {
    const d = blank(), t = today(), acc = [['HDFC Savings', 'Savings', 8425000], ['SBI Savings', 'Savings', 11240000], ['Cash', 'Cash', 320000], ['ICICI Credit Card', 'Credit card', 0], ['Mutual funds', 'Investment', 15000000], ['Vehicle loan', 'Loan', -18400000]];
    d.tables.accounts = acc.map((a, i) => ({ id: 'd' + i, name: a[0], type: a[1], opening: a[2], order: i + 1, limit: i === 3 ? 10000000 : '', dueDay: i === 3 ? 5 : '' }));
    const H = 'HDFC Savings', K = 'Cash', I = 'ICICI Credit Card';
    const plan = [[1, 'Salary', 65000, 'Income', 'Salary', '', H], [1, 'House rent', 12000, 'Expense', 'Housing', H, '', 'Rent'], [2, 'Monthly SIP', 5000, 'Transfer', '', H, 'Mutual funds'], [2, 'Milk and vegetables', 340, 'Expense', 'Food', K, '', 'Vegetables'], [3, 'Petrol', 500, 'Expense', 'Transport', H, '', 'Petrol'], [3, 'Mobile recharge', 349, 'Expense', 'Utilities', H, '', 'Mobile'], [4, 'Cash withdrawal', 1500, 'Transfer', '', H, K], [5, 'Groceries', 2860, 'Expense', 'Food', I, '', 'Groceries'], [5, 'Credit card bill', 4800, 'Transfer', '', H, I], [6, 'Mandir donation', 501, 'Expense', 'Religious & Seva', K, '', 'Donations'], [6, 'Family lunch', 1280, 'Expense', 'Food', I, '', 'Restaurants'], [7, 'Medicines', 640, 'Expense', 'Medical', H, '', 'Medicines'], [8, 'Internet bill', 799, 'Expense', 'Utilities', H, '', 'Internet'], [9, 'Vehicle EMI, principal', 6150, 'Transfer', '', H, 'Vehicle loan'], [9, 'Vehicle EMI, interest', 1350, 'Expense', 'Loan Interest', H, '', 'EMI interest'], [10, 'Jacket', 1899, 'Expense', 'Shopping', I, '', 'Clothing'], [11, 'Vegetables', 260, 'Expense', 'Food', K, '', 'Vegetables'], [12, 'Movie tickets', 720, 'Expense', 'Entertainment', H, '', 'Movies'], [13, 'Petrol', 500, 'Expense', 'Transport', H, '', 'Petrol'], [14, 'Electricity bill', 1640, 'Expense', 'Utilities', H, '', 'Electricity'], [15, 'Jacket, part refund', 400, 'Refund', 'Shopping', '', I, 'Clothing'], [16, 'Groceries', 1420, 'Expense', 'Food', H, '', 'Groceries'], [18, 'Petrol', 500, 'Expense', 'Transport', H, '', 'Petrol'], [20, 'Online course', 1299, 'Expense', 'Education', I, '', 'Courses'], [22, 'Snacks', 180, 'Expense', 'Food', K, '', 'Snacks'], [24, 'Groceries', 1710, 'Expense', 'Food', H, '', 'Groceries'], [26, 'Haircut', 250, 'Expense', 'Personal Care', K, '', 'Grooming'], [27, 'Petrol', 500, 'Expense', 'Transport', H, '', 'Petrol']];
    let n = 0;
    for (let m = -11; m <= 0; m++) {
      const key = C.addMonths(t.slice(0, 7), m);
      plan.forEach((p, i) => {
        const date = `${key}-${String(p[0]).padStart(2, '0')}`; if (date > t || (m % 3 && /Jacket|course/.test(p[1]))) return;
        const k = p[3] === 'Expense' && !/rent|bill|EMI|recharge|interest/i.test(p[1]) ? 1 + (((i * 7 + m * 13) % 9) + 9) % 9 / 40 - 0.1 : 1;
        d.tables.log.push({ id: 'd' + n++, date, time: '', type: p[3], amount: Math.round(p[2] * k) * 100, from: p[5], to: p[6], category: p[4], sub: p[7] || '', title: p[1], method: p[5] === K ? 'Cash' : p[5] === I ? 'Credit card' : p[3] === 'Expense' ? 'UPI' : '', essential: !/Movie|Jacket|Snack/.test(p[1]), updated: n });
      });
      [['Housing', 14000], ['Food', 9000], ['Transport', 2500], ['Utilities', 3500], ['Medical', 1500], ['Shopping', 1400], ['Education', 1500], ['Entertainment', 1000], ['Religious & Seva', 1500], ['Loan Interest', 2000]].forEach((b) => d.tables.budgets.push({ id: key + b[0], month: key, category: b[0], planned: b[1] * 100 }));
    }
    d.tables.settings = live('settings').filter((s) => s.id === 'design' || s.id === 'look').concat([{ id: 'planSave', value: '1000000' }, { id: 'digits:d0', value: '4821' }, { id: 'debit:d0', value: '7710' }, { id: 'digits:d1', value: '3306' }, { id: 'digits:d3', value: '9045' }]);
    return d;
  }
  async function loadData() {
    const c = config(), was = demo;
    demo = !c || !!c.demo;
    if (demo) { if (!was || !D.tables.log.length) { D.tables.settings = D.tables.settings || []; D = sample(); } return; }
    if (D.url === c.url) return;
    let saved = null;
    try { await saving; saved = await disk.get('data'); } catch { storeError = 'This browser blocks storage, so entries are lost if the app closes before syncing.'; }
    // Another sheet: start clean. Entries still waiting for the old sheet are kept aside, not sent to the new one.
    if (saved && saved.url && saved.url !== c.url) { try { await disk.set('data:' + saved.url, saved); saved = await disk.get('data:' + c.url); } catch { saved = null; } }
    D = saved || blank(); D.url = c.url; lastError = ''; needScript = false; persist();
  }

  /* ---------- Look ---------- */
  const design = () => DESIGNS.find((d) => d[0] === setting('design', lsGet('pt.money.design', 'midnight'))) || DESIGNS[0];
  function look() { const s = setting('look', 'own'); return s === 'own' ? design()[5] : s === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : s; }
  function paint() {
    const d = design(), l = look();
    host.dataset.design = d[0]; host.dataset.look = l; lsSet('pt.money.design', d[0]);
    let f = document.getElementById('moneyFont'); const href = 'https://fonts.googleapis.com/css2?family=' + d[2] + '&display=swap';
    if (!f) { f = document.createElement('link'); f.rel = 'stylesheet'; f.id = 'moneyFont'; document.head.append(f); }
    if (f.href !== href) f.href = href;
    const tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.content = l === 'dark' ? d[3] : d[4];
  }

  /* ---------- Figures for one month ---------- */
  function month() {
    const sd = startDay(), now = C.periodOf(today(), sd); if (!U.month || U.month > now.key) U.month = now.key;
    const p = C.period(U.month, sd), cur = p.key === now.key, s = C.summary(D.tables.log, p), b = C.budgetFor(D.tables.budgets, D.tables.categories, p.key);
    const bal = C.balances(D.tables.accounts, D.tables.log), acc = accounts();
    const liquid = acc.filter((a) => C.LIQUID.includes(a.type)).reduce((t, a) => t + bal[a.name], 0);
    const inv = acc.filter((a) => ['Investment', 'Fixed deposit', 'Recurring deposit'].includes(a.type)).reduce((t, a) => t + bal[a.name], 0);
    const end = cur ? C.daysBetween(p.from, today()) + 1 : p.days;
    const safe = C.safeToSpend({ accounts: D.tables.accounts, log: D.tables.log, budgetTotal: b.total, spentSoFar: s.spent, planSave: planSave(), today: today(), p });
    return { p, cur, s, b, bal, acc, liquid, inv, end, safe, left: b.total - s.spent };
  }
  const level = (pc) => { const w = Number(setting('warn', 70)), n = Number(setting('near', 90)); return pc >= 100 ? ['bad', pc > 100 ? 'Over budget' : 'Budget reached'] : pc >= n ? ['near', 'Close to the limit'] : pc >= w ? ['warn', 'Keep an eye on it'] : ['', 'On track']; };
  /** Days on the spending chart: the month so far, or the last 14 days while the month is still new. */
  const daysShown = (m) => { const few = m.cur && m.end < 7, n = few ? 14 : m.end, last = C.addDays(m.p.from, m.end - 1); return Array.from({ length: n }, (_, i) => C.addDays(last, i - n + 1)); };
  const spentBy = (a, b) => { const o = {}; live('log').forEach((t) => { if (t.date >= a && t.date <= b) o[t.date] = (o[t.date] || 0) + C.spent(t); }); return o; };

  /* ---------- Pieces ---------- */
  const catIcon = (name) => { const c = live('categories').find((x) => x.name === name); return (c && c.icon) || 'dots'; };
  function row(t) {
    const mv = t.type === 'Transfer' || t.type === 'Adjustment', inc = t.type === 'Income' || t.type === 'Refund', on = U.picked.has(t.id);
    const sub = t.type === 'Transfer' ? `${t.from} to ${t.to}` : t.type === 'Adjustment' ? `Balance corrected, ${t.from || t.to}` : [(t.type === 'Refund' ? 'Refund, ' : '') + (t.sub || t.category), t.from || t.to].filter(Boolean).join(' · ');
    return `<button class="tx" data-tx="${esc(t.id)}" ${U.pickMode ? `aria-pressed="${on}"` : ''}><span class="ic">${ico(on ? 'check' : t.type === 'Transfer' ? 'move' : t.type === 'Adjustment' ? 'pen' : t.type === 'Refund' ? 'back' : catIcon(t.category))}</span><span><b>${esc(t.title || t.sub || t.category || t.type)}</b><small>${esc(sub)}</small></span><span class="num ${inc ? 'pos' : mv ? 'mut' : ''}">${mv ? fmt(t.amount) : inc ? fmt(t.amount, { plus: true }) : fmt(-t.amount)}</span></button>`;
  }
  const newest = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : String(b.time || '').localeCompare(a.time || '') || (b.updated || 0) - (a.updated || 0));
  function recent(m, n) {
    const L = live('log').filter((t) => t.date >= m.p.from && t.date <= m.p.to).sort(newest).slice(0, n);
    return `<section class="card"><div class="r c"><h2 style="margin:0">Recent</h2>${L.length ? '<button class="link" data-go="list">See all</button>' : ''}</div>${L.map(row).join('') || '<p class="mut" style="padding:8px 0">No entries this month yet. Press + to add one.</p>'}</section>`;
  }
  const monthNav = (m) => `<div class="mon"><button class="ib" data-month="-1" aria-label="Previous month">${ico('left')}</button><span>${monthName(m.p.key)}${startDay() > 1 ? `<small class="mut sm" style="display:block;font-weight:400">${dm(m.p.from)} to ${dm(m.p.to)}</small>` : ''}</span><button class="ib" data-month="1" aria-label="Next month" ${m.cur ? 'disabled style="opacity:.3"' : ''}>${ico('right')}</button></div>`;
  function why(m) {
    const x = m.safe; if (!m.cur) return '';
    const rows = [x.byBudget != null && ['Budget left', x.byBudget], ['Bank and cash', x.liquid], x.due && ['Card dues', -x.due], x.planSave && ['Savings you plan to keep', -x.planSave], ['Left by cash', x.byCash]].filter(Boolean);
    return `<button class="link" data-act="why" aria-expanded="${U.why}">${U.why ? 'Hide the working' : 'How is this worked out?'}</button>${U.why ? `<div class="why">${rows.map((r) => `<div class="r"><span>${r[0]}</span><span class="num">${fmt(r[1])}</span></div>`).join('')}<p class="mut" style="padding-top:6px">${x.byBudget != null ? 'The smaller of budget left and left by cash' : 'You have no budget this month, so this uses left by cash'}, divided by ${x.days} day${x.days > 1 ? 's' : ''} left including today. It is never below zero.</p></div>` : ''}`;
  }
  const readDay = (m) => `<p class="read" aria-live="polite">${daysShown(m).includes(U.sel) ? `${dm(U.sel)}: ${spentBy(U.sel, U.sel)[U.sel] ? fmt(spentBy(U.sel, U.sel)[U.sel]) + ' spent' : 'nothing spent'}` : 'Tap a day to see its total'}</p>`;
  const arc = (r, a, b) => { const q = (t) => { const z = (t - 0.25) * 2 * Math.PI; return `${60 + r * Math.cos(z)} ${60 + r * Math.sin(z)}`; }; return `M${q(a)}A${r} ${r} 0 ${b - a > 0.5 ? 1 : 0} 1 ${q(Math.min(b, a + 0.9999))}`; };
  function area(m) {
    const D14 = daysShown(m), W = 340, H = 150, n = D14.length, by = spentBy(D14[0], D14[n - 1]), X = (d) => (n === 1 ? W / 2 : 10 + (d - 1) / (n - 1) * (W - 20)), v = Array.from({ length: n }, (_, i) => Math.max(0, by[D14[i]] || 0));
    const sorted = [...v].sort((a, b) => b - a), cut = sorted[1] > 0 && sorted[0] > sorted[1] * 2.5, cap = (cut ? sorted[1] * 1.3 : sorted[0]) || 1, Y = (a) => H - 22 - Math.min(a, cap) / cap * (H - 46);
    const P = v.map((a, i) => `${X(i + 1)} ${Y(a)}`), s = D14.indexOf(U.sel) + 1, top = v.indexOf(sorted[0]) + 1, w = (W - 2) / n;
    return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Spending per day"><defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--acc2)" stop-opacity=".42"/><stop offset="1" stop-color="var(--acc2)" stop-opacity="0"/></linearGradient></defs>${n > 1 ? `<path d="M${X(1)} ${H - 22}L${P.join('L')}L${X(n)} ${H - 22}z" fill="url(#ga)"/><path d="M${P.join('L')}" fill="none" stroke="var(--acc2)" stroke-width="2" stroke-linejoin="round"/>` : `<circle cx="${X(1)}" cy="${Y(v[0])}" r="5" fill="var(--acc2)"/>`}${cut && !U.hide ? `<text x="${X(top) > W / 2 ? X(top) - 8 : X(top) + 8}" y="16" ${X(top) > W / 2 ? 'text-anchor="end"' : ''}>${short(sorted[0])} on ${dm(D14[top - 1])}, cut to fit</text>` : ''}${s > 0 && s <= n ? `<line x1="${X(s)}" x2="${X(s)}" y1="22" y2="${H - 22}" stroke="var(--mut)"/><circle cx="${X(s)}" cy="${Y(v[s - 1])}" r="5" fill="var(--acc2)" stroke="var(--card)" stroke-width="2"/>` : ''}<line x1="6" x2="${W - 6}" y1="${H - 22}" y2="${H - 22}" stroke="var(--line)"/><text x="6" y="${H - 5}">${dm(D14[0])}</text>${n > 1 ? `<text x="${W - 6}" y="${H - 5}" text-anchor="end">${dm(D14[n - 1])}</text>` : ''}${v.map((_, i) => `<rect class="hit" data-day="${D14[i]}" x="${1 + i * w}" y="0" width="${w}" height="${H}"/>`).join('')}</svg>`;
  }
  const topCats = (m, n) => { const all = Object.entries(m.s.byCat).filter((c) => c[1] > 0).sort((a, b) => b[1] - a[1]), t = all.slice(0, n), o = all.slice(n).reduce((a, c) => a + c[1], 0); return o ? t.concat([['Others', o]]) : t; };
  function donut(m) {
    const t = topCats(m, 5), sum = t.reduce((a, c) => a + c[1], 0); if (!sum) return '';
    let at = 0; const s = t.find((c) => c[0] === U.cat), name = s ? (s[0].length > 14 ? s[0].slice(0, 13) + '…' : s[0]) : 'Spent', val = fmt(s ? s[1] : m.s.spent);
    return `<section class="card"><h2>Where it went</h2><div class="dn"><svg viewBox="0 0 120 120" role="img" aria-label="Spending by category">${t.map((c, i) => { const a = at; at += c[1] / sum; return `<path d="${arc(48, a + 0.004, Math.max(a + 0.006, at - 0.004))}" fill="none" stroke="var(--s${i + 1})" stroke-width="${s === c ? 19 : 14}"/>`; }).join('')}<text x="60" y="58" text-anchor="middle" style="font-size:9.5px;fill:var(--mut)">${esc(name)}</text><text x="60" y="73" text-anchor="middle" style="font-size:${val.length > 10 ? 10 : 13}px;font-weight:700;fill:var(--ink)">${val}</text></svg><div class="lg">${t.map((c, i) => `<button data-cat="${esc(c[0])}" aria-pressed="${U.cat === c[0]}"><i style="background:var(--s${i + 1})"></i><span>${esc(c[0])}</span><span class="num">${Math.round(c[1] / sum * 100)}%</span></button>`).join('')}</div></div></section>`;
  }
  const pct = (m) => (m.b.total ? Math.round(m.s.spent / m.b.total * 100) : 0);
  const budgetCard = (m) => (m.b.total ? `<section class="card"><div class="r"><h2>Budget</h2><span class="num sm">${pct(m)}% used</span></div><div class="bar" style="height:14px"><i class="${m.left < 0 ? 'bad' : ''}" style="width:${Math.max(0, Math.min(100, pct(m)))}%"></i></div><div class="r sm"><span class="num">${fmt(m.s.spent)} spent</span><span class="num ${m.left < 0 ? 'bad' : ''}">${m.left < 0 ? fmt(-m.left) + ' over' : fmt(m.left) + ' left'}</span></div></section>` : `<section class="card"><h2>Budget</h2><p class="mut">No budget for ${monthName(m.p.key)} yet.</p><button class="btn q" data-act="budget">Plan this month</button></section>`);
  const starter = () => (accounts().length > 1 || live('log').length ? '' : `<section class="card"><h2>Start with your accounts</h2><p>Add your bank account with today's balance, and any credit card. Cash is already here.</p><button class="btn" data-act="newaccount">Add an account</button></section>`);
  const scriptCard = () => (needScript ? `<section class="card"><h2>Update the sheet script</h2><p>Your entries are safe on this phone. To send them to your sheet, replace PlanTracker.gs in Apps Script with the new version, then press Deploy, Manage deployments, Edit, New version, Deploy.</p><button class="btn q" data-act="sync">I have done this, try again</button></section>` : '');

  const HOMES = {
    midnight: (m) => `<section class="card"><p class="mut sm">Bank and cash balance</p><div class="hero num">${fmt(m.liquid)}</div>${m.cur ? `<p class="sm" style="margin-top:4px"><span class="mut">Safe to spend today </span><b class="num" style="color:var(--acc2)">${fmt(m.safe.perDay)}</b></p>` : ''}${why(m)}<div style="height:8px"></div>${area(m)}${readDay(m)}</section>
      <div class="acs">${m.acc.map((a) => `<button class="ac" data-account="${esc(a.id)}"><span class="mut sm">${esc(a.name)}</span><b class="num">${fmt(m.bal[a.name])}</b></button>`).join('')}</div>
      <div class="g2 tiles">${[['Income', fmt(m.s.income)], ['Spent', fmt(m.s.spent)], [m.s.rate == null ? 'Saved' : `Saved, ${m.s.rate}%`, fmt(m.s.saved)], ['Investments', fmt(m.inv)]].map((x) => `<div class="card"><span class="mut sm">${x[0]}</span><b class="num">${x[1]}</b></div>`).join('')}</div>${budgetCard(m)}${recent(m, 5)}`,
    fintech: (m) => `<div class="deck"><div class="pc"><span class="b">Bank and cash</span><span><strong class="num">${fmt(m.liquid)}</strong><span style="display:block;margin-top:6px">${m.cur ? fmt(m.safe.perDay) + ' safe to spend today' : 'Balance today'}</span></span></div>${m.acc.map((a) => `<button class="pc" data-account="${esc(a.id)}"><span class="b">${esc(a.name)}</span><span><strong class="num">${fmt(m.bal[a.name])}</strong><span style="display:block;margin-top:6px">${esc(a.type)}${last4(a) ? ' ••' + esc(last4(a)) : ''}${a.dueDay ? `, due on day ${+a.dueDay}` : ''}</span></span></button>`).join('')}</div>
      <div class="qa">${[['Expense', 'Expense', 'up'], ['Income', 'Income', 'down'], ['Transfer', 'Transfer', 'move'], ['say', 'Type it', 'pen']].map((x) => `<button data-add="${x[0]}"><span class="ic">${ico(x[2])}</span>${x[1]}</button>`).join('')}</div>${budgetCard(m)}${donut(m)}
      <section class="card tri">${[['Income', m.s.income], ['Spent', m.s.spent], ['Saved', m.s.saved]].map((x) => `<div><span class="mut sm">${x[0]}</span><b class="num">${fmt(x[1])}</b></div>`).join('')}</section>${m.cur ? `<section class="card"><div class="r"><h2 style="margin:0">Safe to spend today</h2><b class="num">${fmt(m.safe.perDay)}</b></div>${why(m)}</section>` : ''}${recent(m, 5)}`,
    glass: (m) => {
      const u = m.b.total ? Math.max(0.001, Math.min(1, m.s.spent / m.b.total)) : 0.001, last = m.cur ? today() : m.p.to, D7 = Array.from({ length: 7 }, (_, i) => C.addDays(last, i - 6)), all = spentBy(D7[0], last);
      const mx = Math.max(...D7.map((d) => all[d] || 0), 1), t = topCats(m, 4), val = m.cur ? fmt(m.safe.perDay) : m.b.total ? fmt(m.left) : fmt(m.s.spent);
      return `<section class="card"><div class="ring"><svg viewBox="0 0 120 120" role="img" aria-label="${pct(m)} percent of budget used"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--soft)" stroke-width="7"/>${m.s.spent > 0 && m.b.total ? `<path d="${arc(52, 0, u)}" fill="none" stroke="${m.left < 0 ? 'var(--bad)' : 'var(--acc)'}" stroke-width="7" stroke-linecap="round"/>` : ''}</svg><div><span>${m.cur ? 'Safe today' : m.b.total ? 'Budget left' : 'Spent'}</span><strong class="num" style="font-size:${val.length > 9 ? 30 : val.length > 7 ? 38 : 48}px">${val}</strong><span class="mut">${m.b.total ? pct(m) + '% of budget used' : 'No budget yet'}</span></div></div>${why(m)}</section>
      <section class="card tri">${[['Income', m.s.income], ['Spent', m.s.spent], ['Saved', m.s.saved]].map((x) => `<div><span class="mut sm">${x[0]}</span><b class="num">${fmt(x[1])}</b></div>`).join('')}</section>
      <section class="card"><h2>${m.cur ? 'Last 7 days' : 'Last 7 days of the month'}</h2><div class="wk">${D7.map((d) => `<button data-day="${d}" aria-pressed="${U.sel === d}" aria-label="${dm(d, true)}"><i style="height:${Math.max(4, Math.max(0, all[d] || 0) / mx * 64)}px"></i>${+d.slice(8)}</button>`).join('')}</div><p class="read" style="text-align:center" aria-live="polite">${D7.includes(U.sel) ? `${dm(U.sel)}: ${all[U.sel] ? fmt(all[U.sel]) + ' spent' : 'nothing spent'}` : 'Tap a day to see its total'}</p></section>
      <section class="card"><div class="r c"><h2 style="margin:0">Bank and cash</h2><b class="num">${fmt(m.liquid)}</b></div>${m.acc.map((a) => `<button class="r ln" data-account="${esc(a.id)}"><span>${esc(a.name)}</span><span class="num">${fmt(m.bal[a.name])}</span></button>`).join('')}</section>
      ${t.length ? `<section class="card"><h2>Where it went</h2>${t.map((c) => `<div style="padding:6px 0"><div class="r"><span>${esc(c[0])}</span><span class="num">${fmt(c[1])}</span></div><div class="bar"><i style="width:${c[1] / t.reduce((a, b) => Math.max(a, b[1]), 1) * 100}%"></i></div></div>`).join('')}</section>` : ''}${m.b.total ? '' : budgetCard(m)}${recent(m, 5)}`;
    },
  };

  /* ---------- Transactions ---------- */
  function span() { const t = today(), sd = startDay(), now = C.periodOf(t, sd); return { month: [now.from, now.to], last: (({ from, to }) => [from, to])(C.period(C.addMonths(now.key, -1), sd)), q: [C.period(C.addMonths(now.key, -2), sd).from, now.to], fy: [C.fyOf(t).from, C.fyOf(t).to], all: ['0000', '9999'] }[U.span]; }
  function found() {
    const [a, b] = span(), q = U.q.trim().toLowerCase(), amt = q ? C.toPaise(q) : null;
    return live('log').filter((t) => t.date >= a && t.date <= b && (U.f === 'all' || t.type === U.f) && (!U.acct || t.from === U.acct || t.to === U.acct) && (!U.fcat || t.category === U.fcat) &&
      (!q || (amt != null && t.amount === amt) || [t.title, t.category, t.sub, t.merchant, t.notes, t.tags, t.from, t.to, t.method].join(' ').toLowerCase().includes(q))).sort(newest);
  }
  let shown = 150;
  function listHtml() {
    const L = found(); if (!L.length) return `<p class="mut empty">${live('log').length ? 'No entries match. Try another word, or a longer period.' : 'No entries yet. Press + to add one.'}</p>`;
    const inc = L.reduce((a, t) => a + (t.type === 'Income' ? t.amount : 0), 0), out = L.reduce((a, t) => a + C.spent(t), 0);
    let d = '', o = `<p class="sm mut" style="padding:4px 2px">${L.length} entr${L.length > 1 ? 'ies' : 'y'}, <span class="num">${fmt(out)}</span> spent, <span class="num">${fmt(inc)}</span> received</p>`;
    const per = {}; L.forEach((t) => { per[t.date] = (per[t.date] || 0) + C.spent(t); });
    L.slice(0, shown).forEach((t) => { if (t.date !== d) { o += (d ? '</section>' : '') + `<div class="day"><span>${dLabel(t.date)}</span><span class="num">${per[t.date] ? fmt(per[t.date]) + ' spent' : ''}</span></div><section class="card list">`; d = t.date; } o += row(t); });
    return o + '</section>' + (L.length > shown ? '<button class="btn q" data-act="older">Show older entries</button>' : '');
  }
  const opt = (v, cur, label) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(label ?? v)}</option>`;
  const VIEWS = {
    home: () => { const m = month(); return `${monthNav(m)}${scriptCard()}${starter()}<div class="home">${HOMES[design()[0]](m)}</div>`; },
    list: () => `<div class="narrow"><input class="in" id="q" type="search" placeholder="Search by name, amount, note or tag" aria-label="Search entries" value="${esc(U.q)}"><div class="chips" style="padding-top:12px">${[['all', 'All'], ['Expense', 'Expenses'], ['Income', 'Income'], ['Transfer', 'Transfers'], ['Refund', 'Refunds']].map((x) => `<button data-f="${x[0]}" aria-pressed="${U.f === x[0]}">${x[1]}</button>`).join('')}</div>
      <div class="r c"><button class="link" data-act="filters" aria-expanded="${U.filters}">${U.filters ? 'Hide filters' : 'Filters' + (U.acct || U.fcat || U.span !== 'month' ? ', on' : '')}</button><button class="link" data-act="pick">${U.pickMode ? 'Cancel' : 'Select'}</button></div>
      ${U.filters ? `<div class="g2" style="margin-bottom:10px"><select class="in" id="fl-span" aria-label="Period">${[['month', 'This month'], ['last', 'Last month'], ['q', 'Last 3 months'], ['fy', C.fyOf(today()).label], ['all', 'All time']].map((x) => opt(x[0], U.span, x[1])).join('')}</select><select class="in" id="fl-acct" aria-label="Account">${opt('', U.acct, 'All accounts')}${accounts(1).map((a) => opt(a.name, U.acct)).join('')}</select><select class="in" id="fl-fcat" aria-label="Category">${opt('', U.fcat, 'All categories')}${categories('', 1).map((a) => opt(a.name, U.fcat)).join('')}</select></div>` : `<p class="sm mut">${{ month: 'This month', last: 'Last month', q: 'Last 3 months', fy: C.fyOf(today()).label, all: 'All time' }[U.span]}</p>`}<div id="L">${listHtml()}</div></div>`,
    budget: () => {
      const m = month(), names = Object.keys(m.b.plan), rest = Object.entries(m.s.byCat).filter((c) => c[1] !== 0 && !(c[0] in m.b.plan));
      if (!m.b.total) return `${monthNav(m)}<div class="narrow"><section class="card empty"><h2>No budget for ${monthName(m.p.key)}</h2><p class="mut">Set how much you want to spend in each category. You have spent ${fmt(m.s.spent)} so far.</p><button class="btn" data-act="budget">Plan this month</button></section></div>`;
      return `${monthNav(m)}<div class="narrow"><section class="card"><p class="mut">${m.left < 0 ? 'Over budget by' : 'Left to spend'}</p><p class="big num ${m.left < 0 ? 'bad' : ''}">${fmt(Math.abs(m.left))}</p><div class="bar" style="height:10px"><i class="${level(pct(m))[0]}" style="width:${Math.max(0, Math.min(100, pct(m)))}%"></i></div><div class="r sm"><span class="num">${fmt(m.s.spent)} spent</span><span class="num">${fmt(m.b.total)} planned</span></div><button class="btn q" data-act="budget">Change budget</button></section>
      <section class="card"><h2>Categories</h2>${categories('Expense', 1).filter((c) => names.includes(c.name)).map((c) => { const a = m.s.byCat[c.name] || 0, pl = m.b.plan[c.name], pc = Math.round(a / pl * 100), l = level(a >= pl ? Math.max(100, pc) : Math.min(99, pc)); return `<div style="padding:9px 0"><div class="r"><b class="b">${esc(c.name)}</b><span class="num">${fmt(a)} <span class="mut sm">of ${fmt(pl)}</span></span></div><div class="bar"><i class="${l[0]}" style="width:${Math.max(0, Math.min(100, pc))}%"></i></div><div class="r sm"><span class="${l[0] || 'mut'}">${l[1]}</span><span class="num mut">${pl - a < 0 ? fmt(a - pl) + ' over' : fmt(pl - a) + ' left'}</span></div></div>`; }).join('')}</section>
      ${rest.length ? `<section class="card"><h2>Spent without a budget</h2>${rest.map((c) => `<div class="r ln"><span>${esc(c[0])}</span><span class="num">${fmt(c[1])}</span></div>`).join('')}</section>` : ''}</div>`;
    },
    more: () => `<div class="narrow"><h1>More</h1><section class="card">${[['accounts', 'Accounts', 'Balances, cards, loans, net worth', 'bank'], ['categories', 'Categories', 'Add, rename or hide categories', 'list'], ['settings', 'Money settings', 'Design, PIN, month start, backup', 'wrench']].map((x, i) => `<button class="tx" data-go="${x[0]}"><span class="ic">${ico(x[3])}</span><span><b>${x[1]}</b><small>${x[2]}</small></span><span class="mut" style="width:20px">${'›'}</span></button>`).join('')}</section></div>`,
    accounts: () => {
      const bal = C.balances(D.tables.accounts, D.tables.log), L = accounts(1), own = L.filter((a) => bal[a.name] >= 0).reduce((s, a) => s + bal[a.name], 0), owe = L.filter((a) => bal[a.name] < 0).reduce((s, a) => s + bal[a.name], 0), bad = C.orphans(D.tables.accounts, D.tables.log).length;
      const group = (title, T) => { const g = L.filter((a) => !a.archived && T.includes(a.type)); return g.length ? `<section class="card"><div class="r"><h2>${title}</h2><span class="num mut">${fmt(g.reduce((s, a) => s + bal[a.name], 0))}</span></div>${g.map((a) => `<button class="r ln" data-account="${esc(a.id)}"><span>${esc(a.name)}<span class="mut sm" style="display:block">${esc(a.type)}${last4(a) ? ' ••' + esc(last4(a)) : ''}</span></span><span class="num">${fmt(bal[a.name])}</span></button>`).join('')}</section>` : ''; };
      const hid = L.filter((a) => a.archived);
      return `<div class="narrow"><button class="back" data-go="more">‹ More</button><section class="card"><p class="mut">Net worth</p><p class="big num">${fmt(own + owe)}</p><div class="r sm"><span class="num">${fmt(own)} you own</span><span class="num">${fmt(-owe)} you owe</span></div></section>${bad ? `<section class="card"><p class="bad">${bad} entr${bad > 1 ? 'ies name' : 'y names'} an account that is not in your list, so the balance is missing ${bad > 1 ? 'them' : 'it'}. Check From and To in the Money Log tab, or search for the entries here.</p></section>` : ''}${group('Bank, cash and wallets', C.LIQUID)}${group('Cards and loans', C.OWED)}${group('Savings and investments', ['Fixed deposit', 'Recurring deposit', 'Investment'])}${group('Lent or borrowed', ['Lent or borrowed'])}${hid.length ? `<section class="card"><h2>Hidden</h2>${hid.map((a) => `<button class="r ln" data-account="${esc(a.id)}"><span>${esc(a.name)}</span><span class="num">${fmt(bal[a.name])}</span></button>`).join('')}</section>` : ''}<button class="btn" data-act="newaccount">Add an account</button></div>`;
    },
    account: () => {
      const a = live('accounts').find((x) => x.id === U.account); if (!a) { U.view = 'accounts'; return VIEWS.accounts(); }
      const b = C.balances(D.tables.accounts, D.tables.log)[a.name], L = live('log').filter((t) => t.from === a.name || t.to === a.name).sort(newest), owed = isOwed(a.type);
      return `<div class="narrow"><button class="back" data-go="accounts">‹ Accounts</button><section class="card"><p class="mut">${esc(a.name)}, ${esc(a.type)}${last4(a) ? ' ••' + esc(last4(a)) : ''}${debit4(a) ? ', debit card ••' + esc(debit4(a)) : ''}</p><p class="big num">${owed ? (b < 0 ? fmt(-b) + ' owed' : fmt(b) + (b ? ' extra paid' : ' owed')) : fmt(b)}</p>${a.type === 'Credit card' && a.limit > 0 ? `<div class="bar"><i class="${level(Math.max(0, -b) / a.limit * 100)[0]}" style="width:${Math.min(100, Math.max(0, -b) / a.limit * 100)}%"></i></div><p class="sm mut">${Math.round(Math.max(0, -b) / a.limit * 100)}% of the ${fmt(a.limit)} limit</p>` : ''}${a.billDay || a.dueDay ? `<p class="sm mut">${[a.billDay && `Bill on day ${+a.billDay}`, a.dueDay && `due on day ${+a.dueDay}`].filter(Boolean).join(', ')}</p>` : ''}<p class="sm mut">Opening balance ${fmt(a.opening || 0)}</p><div class="g2"><button class="btn q" data-act="correct">Correct balance</button><button class="btn q" data-act="editaccount">Edit</button></div>${owed && b < 0 ? '<button class="btn" data-act="payoff">Record a payment</button>' : ''}</section><section class="card list">${L.slice(0, 100).map(row).join('') || '<p class="mut empty">No entries use this account yet.</p>'}</section>${L.length > 100 ? '<p class="mut sm">Showing the latest 100. Use Filters in Transactions to see more.</p>' : ''}</div>`;
    },
    categories: () => `<div class="narrow"><button class="back" data-go="more">‹ More</button>${['Expense', 'Income'].map((k) => `<section class="card"><h2>${k} categories</h2>${categories(k, 1).map((c) => `<button class="tx" data-category="${esc(c.id)}"><span class="ic">${ico(c.icon)}</span><span><b>${esc(c.name)}</b><small>${c.archived ? 'Hidden' : esc(c.subs || (k === 'Expense' && c.essential ? 'Essential' : ''))}</small></span><span class="mut">›</span></button>`).join('')}<button class="btn q" data-newcat="${k}">Add ${k === 'Income' ? 'an income' : 'an expense'} category</button></section>`).join('')}</div>`,
    settings: () => `<div class="narrow"><button class="back" data-go="more">‹ More</button><section class="card"><h2>Design</h2><div class="pick" role="group" aria-label="Design">${DESIGNS.map((d) => `<button data-design="${d[0]}" aria-pressed="${design()[0] === d[0]}"><i class="p-${d[0]}"></i>${d[1]}</button>`).join('')}</div><p class="lb" style="margin-top:14px">Light or dark</p><div class="seg">${[['own', 'As designed'], ['light', 'Light'], ['dark', 'Dark'], ['auto', 'Phone']].map((x) => `<button data-look="${x[0]}" aria-pressed="${setting('look', 'own') === x[0]}">${x[1]}</button>`).join('')}</div></section>
      <section class="card"><h2>Month and limits</h2><label class="lb" for="s-monthStart">Month starts on day (1 to 28)</label><input class="in" id="s-monthStart" inputmode="numeric" value="${esc(startDay())}"><label class="lb" for="s-planSave">Savings to keep aside from safe to spend, in rupees</label><input class="in" id="s-planSave" inputmode="decimal" value="${esc(C.plain(planSave()))}"><div class="g2"><div><label class="lb" for="s-warn">Yellow from, %</label><input class="in" id="s-warn" inputmode="numeric" value="${esc(setting('warn', 70))}"></div><div><label class="lb" for="s-near">Orange from, %</label><input class="in" id="s-near" inputmode="numeric" value="${esc(setting('near', 90))}"></div></div><p class="bad sm" id="s-err" role="alert"></p><button class="btn" data-act="savesettings">Save</button></section>
      <section class="card"><h2>Privacy</h2><p class="mut sm">The PIN locks the Money side on this phone when you open it or come back after 2 minutes. It hides the screen and does not encrypt the data.</p>${pin() ? '<div class="g2"><button class="btn q" data-act="pinset">Change PIN</button><button class="btn q bad" data-act="pinoff">Remove PIN</button></div>' : '<button class="btn q" data-act="pinset">Set a PIN</button>'}</section>
      <section class="card"><h2>Backup</h2><p class="mut sm">The CSV opens in Excel or Google Sheets. The JSON file holds everything and can be restored here.</p><div class="g2"><button class="btn q" data-act="csv">Download CSV</button><button class="btn q" data-act="json">Download JSON</button></div><label class="btn q" style="display:grid;place-items:center;cursor:pointer" for="restore">Restore a JSON backup</label><input type="file" id="restore" accept="application/json,.json" style="position:absolute;opacity:0;width:1px;height:1px"></section>
      ${demo ? '' : '<section class="card"><h2>Delete money data</h2><p class="mut sm">Empties every Money tab in your sheet. Your Plan side is not touched.</p><button class="btn q bad" data-act="reset">Delete all money data</button></section>'}<p class="mut sm" style="text-align:center">Money side ${V}</p></div>`,
  };

  /* ---------- Draw ---------- */
  const NAV = [['home', 'Home', 'home'], ['list', 'Transactions', 'list'], ['add'], ['budget', 'Budget', 'pie'], ['more', 'More', 'more']];
  function draw() {
    if (!root || !U.open) return;
    paint();
    const keep = $$('.deck,.acs,.chips').filter((e) => e.closest('#app')).map((e) => e.scrollLeft), y = scrollY, main = ['account', 'accounts', 'categories', 'settings'].includes(U.view) ? 'more' : U.view;
    const focus = root.activeElement && root.activeElement.id, typing = focus && /^(q|s-|pin)/.test(focus); if (typing && focus !== 'q') { status(); return; } // never wipe a field being typed in
    const at = typing ? root.activeElement.selectionStart : 0;
    const top = `<header class="top"><div class="side"><button data-side="plan" aria-pressed="false">Plan</button><button data-side="money" aria-pressed="true">Money</button></div>${U.locked ? '' : `<button class="ib" data-act="sync" aria-label="Sync now">${ico('sync')}</button><button class="ib" data-act="hide" aria-label="${U.hide ? 'Show amounts' : 'Hide amounts'}">${ico(U.hide ? 'eyeoff' : 'eye')}</button>`}</header>`;
    $('.nav').hidden = U.locked || U.pickMode;
    $('.nav').innerHTML = NAV.map((x) => (x[0] === 'add' ? `<button class="plus" data-add="Expense" aria-label="Add entry">${ico('plus')}</button>` : `<button data-go="${x[0]}" ${main === x[0] ? 'aria-current="page"' : ''} aria-label="${x[1]}">${ico(x[2])}${x[1]}</button>`)).join('') + `<button class="fold" data-act="slim" aria-label="${U.slim ? 'Widen menu' : 'Narrow menu'}">${ico(U.slim ? 'right' : 'left')}${U.slim ? '' : 'Narrow menu'}</button>`;
    $('.nav').classList.toggle('slim', U.slim); $('#app').classList.toggle('slim', U.slim);
    if (U.locked) { $('#app').innerHTML = top + lockHtml(); } else {
      $('#app').innerHTML = `${top}<p class="status" role="status"></p>${VIEWS[U.view]()}`;
      $$('#app .deck,#app .acs,#app .chips').forEach((e, i) => { e.scrollLeft = keep[i] || 0; });
    }
    $('.selbar').hidden = !U.pickMode || U.locked; if (U.pickMode) $('.selbar').innerHTML = `<span class="num b">${U.picked.size} selected</span><button class="btn q" data-act="recat">Category</button><button class="btn q bad" data-act="delpicked">Delete</button>`;
    if (focus === 'q' && $('#q')) { $('#q').focus(); $('#q').setSelectionRange(at, at); }
    status(); scrollTo(0, y);
  }
  function go(v) { U.view = v; U.sel = ''; U.pickMode = false; U.picked.clear(); shown = 150; if (root.activeElement) root.activeElement.blur(); draw(); scrollTo(0, 0); guard(); }
  // The phone's Back button closes the open form, or returns to Home, before it leaves the app.
  let guarded = false;
  const guard = () => { if (!guarded && U.open && (sheetKind || U.view !== 'home')) { history.pushState({ money: 1 }, ''); guarded = true; } };
  addEventListener('popstate', () => { guarded = false; if (!U.open) return; if (sheetKind) closeSheet(); else if (U.view !== 'home') go({ account: 'accounts', accounts: 'more', categories: 'more', settings: 'more' }[U.view] || 'home'); guard(); });

  function toast(text, undo) { undoFn = undo || null; $('#toast').innerHTML = `<span>${esc(text)}</span>${undo ? '<button data-act="undo">Undo</button>' : ''}`; $('#toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').hidden = true; }, undo ? 7000 : 3500); }
  let opener = null;
  function openSheet(kind, title, html, focus) { if (!sheetKind) opener = root.activeElement; sheetKind = kind; $('#sheet').innerHTML = `<div class="r c"><h2>${esc(title)}</h2><button class="link" data-act="close">Close</button></div>${html}`; $('#sheet').setAttribute('aria-label', title); $('#sheet').hidden = $('#bg').hidden = false; $('#sheet').scrollTop = 0; document.documentElement.style.overflow = 'hidden'; ($(focus || '#sheet [data-act=close]') || $('#sheet')).focus(); guard(); }
  let resume = null; // the expense or budget being typed while an account or category is changed from inside it
  function closeSheet() { if (resume) { const r = resume; resume = null; sheetKind = ''; if (r.kind === 'budget') budgetForm(r); else { F = r; form('#sheet [data-act=close]'); } return; } $('#sheet').hidden = $('#bg').hidden = true; $('#sheet').innerHTML = ''; sheetKind = ''; F = null; document.documentElement.style.overflow = ''; if (opener && opener.isConnected) opener.focus({ preventScroll: true }); }
  const ask = (title, text, yes, fn, danger = true) => { openSheet('ask', title, `<p style="margin-top:8px">${esc(text)}</p><button class="btn ${danger ? 'q bad' : ''}" data-act="yes">${esc(yes)}</button><button class="btn q" data-act="close">Cancel</button>`); askFn = fn; };
  let askFn = null;

  /* ---------- Entry form ---------- */
  const acctOpts = (v, skip) => { const L = accounts(); if (v && !L.some((a) => a.name === v)) L.push({ name: v }); return opt('', v, 'Choose') + L.filter((a) => a.name !== skip).map((a) => opt(a.name, v, a.id ? acctLabel(a) : a.name)).join(''); };
  const lastUsed = (k, types) => { const t = live('log').filter((x) => types.includes(x.type) && x[k] && accounts().some((a) => a.name === x[k])).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0]; return t ? t[k] : (accounts().find((a) => a.type === 'Savings') || accounts()[0] || {}).name || ''; };
  const last4 = (a) => setting('digits:' + a.id, ''), debit4 = (a) => setting('debit:' + a.id, '');
  const acctLabel = (a) => a.name + (last4(a) ? ' ••' + last4(a) : '');
  const payLabel = (x) => { const a = live('accounts').find((y) => y.name === x.name); return !a ? x.name : x.method === 'Debit card' ? `${a.name} debit card${debit4(a) ? ' ••' + debit4(a) : ''}` : acctLabel(a); };
  /** The choices under the current "Paid by". A hidden account stays listed while you edit an entry that uses it. */
  function payList() {
    const L = C.payFrom(F.pay, accounts(1).filter((a) => !a.archived || a.name === F.from)), a = live('accounts').find((x) => x.name === F.from);
    if (F.pay === 'Online' && a && !['Savings', 'Current', 'Wallet', 'Cash', 'Credit card'].includes(a.type)) L.push({ name: a.name, method: 'Online' });
    return L;
  }
  const payHit = (L) => L.find((x) => x.name === F.from && (F.pay !== 'Card' || x.method === F.method || (x.method === 'Credit card' && !/card/i.test(F.method || ''))));
  /** Switches "Paid by" and picks the account used last with it, or the only one there is. */
  function setPay(pay) {
    F.pay = pay; const L = payList(), hit = payHit(L); if (hit) { if (C.payGroup(F.method, '') !== pay) F.method = hit.method; return; }
    const used = live('log').filter((t) => t.type === 'Expense').sort((a, b) => (b.updated || 0) - (a.updated || 0)).map((t) => L.find((x) => x.name === t.from && C.payGroup(t.method, '') === pay && (pay !== 'Card' || x.method === t.method))).find(Boolean), x = used || (L.length === 1 ? L[0] : null);
    F.from = x ? x.name : ''; F.method = x ? x.method : pay === 'Card' ? '' : pay;
  }
  function payHtml() {
    const L = payList(), hit = payHit(L), add = F.pay === 'Card' ? 'Add a credit card' : F.pay === 'Cash' ? 'Add a cash account' : 'Add a bank account';
    return `<span class="lb">Paid by</span><div class="seg" role="group" aria-label="Paid by">${C.PAY.map((x) => `<button data-pay="${x}" aria-pressed="${F.pay === x}">${x}</button>`).join('')}</div>${L.length ? (F.pay === 'Cash' && L.length === 1 && hit ? '' : `<label for="f-payacct">${F.pay === 'Card' ? 'Credit or debit card' : F.pay === 'Cash' ? 'Cash account' : 'Bank account'}</label><select class="in" id="f-payacct">${opt('', hit ? '-' : '', 'Choose')}${L.map((x) => `<option value="${esc(x.method + '|' + x.name)}" ${x === hit ? 'selected' : ''}>${esc(payLabel(x))}</option>`).join('')}<option value="+">+ ${add}</option></select>`) : `<p class="mut sm" style="padding-top:8px">${F.pay === 'Card' ? 'You have no card here yet.' : F.pay === 'Cash' ? 'You have no cash account yet.' : 'You have no bank account here yet.'} Add it once and it is listed every time.</p><button class="btn q" data-act="payadd">${add}</button>`}`;
  }
  function newEntry(type = 'Expense') {
    const before = type === 'Expense' ? live('log').filter((t) => t.type === 'Expense').sort((a, b) => (b.updated || 0) - (a.updated || 0))[0] : null;
    const pay = lastUsed('from', ['Expense']), into = lastUsed('to', ['Income']);
    return { type, amount: '', category: type === 'Income' ? (categories('Income')[0] || {}).name || '' : '', sub: '', title: '', from: type === 'Income' || type === 'Refund' ? '' : pay, to: type === 'Income' ? into : type === 'Refund' ? pay : '', date: today(), time: '', method: before && before.from === pay ? before.method || '' : '', pay: '', merchant: '', tags: '', notes: '', who: '', essential: null, reimburse: false, split: null, more: false, say: '' };
  }
  function often() { const n = {}; live('log').filter((t) => t.type === 'Expense' && t.title && !t.group && t.date >= C.addDays(today(), -90)).sort(newest).forEach((t) => { const k = t.title + '|' + t.category; (n[k] = n[k] || { t, n: 0 }).n++; }); return Object.values(n).filter((x) => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 6).map((x) => x.t); }
  function form(focus) {
    const T = F.type, exp = T === 'Expense', kind = T === 'Income' ? 'Income' : 'Expense';
    if (exp && !F.pay) setPay(C.payGroup(F.method, (live('accounts').find((a) => a.name === F.from) || {}).type));
    const use = {}; live('log').filter((t) => t.date >= C.addDays(today(), -60)).forEach((t) => { use[t.category] = (use[t.category] || 0) + 1; });
    let cats = categories(kind).sort((a, b) => (use[b.name] || 0) - (use[a.name] || 0) || byOrder(a, b)).map((c) => c.name); if (F.category && !cats.includes(F.category)) cats.unshift(F.category);
    const c = live('categories').find((x) => x.name === F.category), subs = c ? String(c.subs || '').split(',').map((s) => s.trim()).filter(Boolean) : [], quick = F.id || !exp ? [] : often();
    const scroll = $('#f-cats') ? $('#f-cats').scrollLeft : 0, sy = $('#sheet').scrollTop, was = sheetKind === 'entry';
    const ess = F.essential == null ? !!(c && c.essential) : F.essential;
    openSheet('entry', F.id ? 'Edit entry' : 'Add entry', `${F.id ? '' : `<label for="f-say">Type or paste it: English, ગુજરાતી or हिन्दी</label><input class="in" id="f-say" autocomplete="off" placeholder="Spent 250 on petrol by UPI" value="${esc(F.say)}">${quick.length && !F.say ? `<div class="chips" style="padding:10px 2px 2px" aria-label="Often used">${quick.map((t) => `<button data-quick="${esc(t.id)}">${esc(t.title)}</button>`).join('')}</div>` : ''}<div style="height:10px"></div>`}
      <div class="seg">${['Expense', 'Income', 'Transfer', 'Refund'].map((x) => `<button data-type="${x}" aria-pressed="${T === x}">${x}</button>`).join('')}</div>
      <label for="f-amount">Amount in rupees</label><input class="in" id="f-amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(F.amount)}">
      ${T === 'Transfer' ? '<p class="mut sm" style="padding-top:8px">Moving your own money, paying a card bill, investing or repaying a loan. This is never counted as spending.</p>' : F.split ? `<span class="lb">Split across categories</span>${F.split.map((s, i) => `<div class="g2" style="margin-bottom:8px"><select class="in" data-sc="${i}" aria-label="Category ${i + 1}">${opt('', s.category, 'Choose')}${cats.map((x) => opt(x, s.category)).join('')}</select><input class="in" data-sa="${i}" aria-label="Amount ${i + 1}" inputmode="decimal" placeholder="0" value="${esc(s.amount)}"></div>`).join('')}<p class="sm mut" id="f-rest"></p><div class="r c"><button class="link" data-act="addline">Add a line</button><button class="link" data-act="nosplit">Don't split</button></div>` : `<span class="lb">${T === 'Refund' ? 'Category the refund belongs to' : 'Category'}</span><div class="chips" id="f-cats">${cats.map((x) => `<button data-c="${esc(x)}" aria-pressed="${F.category === x}">${esc(x)}</button>`).join('')}</div>${subs.length ? `<div class="chips" style="padding-bottom:0">${subs.map((x) => `<button data-sub="${esc(x)}" aria-pressed="${F.sub === x}">${esc(x)}</button>`).join('')}</div>` : ''}`}
      <label for="f-title">Title, optional</label><input class="in" id="f-title" value="${esc(F.title)}" autocomplete="off">
      ${exp ? payHtml() : ''}
      <div class="g2">${T === 'Transfer' ? `<div><label for="f-from">From</label><select class="in" id="f-from">${acctOpts(F.from)}</select></div>` : ''}${T !== 'Expense' ? `<div><label for="f-to">${T === 'Transfer' ? 'To' : 'Received in'}</label><select class="in" id="f-to">${acctOpts(F.to)}</select></div>` : ''}<div><label for="f-date">Date</label><input class="in" type="date" id="f-date" max="${today()}" value="${esc(F.date)}"></div></div>
      <button class="link" data-act="moref" aria-expanded="${F.more}">${F.more ? 'Fewer details' : 'More details'}</button>
      ${F.more ? `<div class="g2">${exp ? '' : `<div><label for="f-method" style="margin-top:0">Method</label><select class="in" id="f-method">${opt('', F.method, 'Not set')}${C.METHODS.map((x) => opt(x, F.method)).join('')}</select></div>`}<div><label for="f-time" style="margin-top:0">Time</label><input class="in" type="time" id="f-time" value="${esc(F.time)}"></div><div><label for="f-merchant" ${exp ? 'style="margin-top:0"' : ''}>Shop or person</label><input class="in" id="f-merchant" value="${esc(F.merchant)}"></div><div><label for="f-tags">Tags</label><input class="in" id="f-tags" placeholder="trip, office" value="${esc(F.tags)}"></div></div><label for="f-notes">Notes</label><textarea class="in" id="f-notes">${esc(F.notes)}</textarea>${exp ? `<label class="chk"><input type="checkbox" id="f-essential" ${ess ? 'checked' : ''}>Essential</label><label class="chk"><input type="checkbox" id="f-family" ${F.who === 'Family' ? 'checked' : ''}>For the family</label><label class="chk"><input type="checkbox" id="f-reimburse" ${F.reimburse ? 'checked' : ''}>Someone will pay me back</label>` : ''}${exp && !F.id && !F.split ? '<button class="link" data-act="split">Split across categories</button>' : ''}` : ''}
      <p id="f-err" class="bad sm" role="alert"></p><button class="btn" data-act="saveentry">${F.sure ? 'Save anyway' : 'Save'}</button>`, focus || (was ? '#nothing' : '#f-amount'));
    if ($('#f-cats')) $('#f-cats').scrollLeft = scroll; if (was) $('#sheet').scrollTop = sy; rest();
  }
  function pull() {
    if (!F || sheetKind !== 'entry') return;
    ['amount', 'title', 'from', 'to', 'date', 'time', 'method', 'merchant', 'tags', 'notes', 'say'].forEach((k) => { const e = $('#f-' + k); if (e) F[k] = e.value; });
    const pa = $('#f-payacct'); if (pa && pa.value !== '+') { const i = pa.value.indexOf('|'); F.from = i < 0 ? '' : pa.value.slice(i + 1); if (F.from) { const m = pa.value.slice(0, i); if (F.pay === 'Card' || C.payGroup(F.method, '') !== F.pay) F.method = m; } }
    if ($('#f-essential')) F.essential = $('#f-essential').checked; if ($('#f-family')) F.who = $('#f-family').checked ? 'Family' : 'Personal'; if ($('#f-reimburse')) F.reimburse = $('#f-reimburse').checked;
    if (F.split) F.split.forEach((s, i) => { s.category = $(`[data-sc="${i}"]`).value; s.amount = $(`[data-sa="${i}"]`).value; });
  }
  function rest() { if (!F || !F.split || !$('#f-rest')) return; const t = C.toPaise(F.amount) || 0, s = F.split.reduce((a, x) => a + (C.toPaise(x.amount) || 0), 0); $('#f-rest').textContent = t === s ? 'The lines add up to the total.' : s < t ? `${C.format(t - s)} still to place.` : `${C.format(s - t)} too much.`; }
  function saveEntry() {
    pull(); const no = (m, f) => { $('#f-err').textContent = m; if (f && $(f)) $(f).focus(); };
    const amount = C.toPaise(F.amount), T = F.type, names = accounts(1).map((a) => a.name);
    if (!(amount > 0)) return no('Enter an amount above zero, with up to 2 decimals.', '#f-amount');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(F.date)) return no('Choose a date.', '#f-date');
    if (F.date > today()) return no('The date is in the future. Record it on the day it happens.', '#f-date');
    const needFrom = T === 'Expense' || T === 'Transfer', needTo = T !== 'Expense';
    if (T === 'Expense' && !payHit(payList())) return no(F.pay === 'Card' ? 'Choose the card you paid with.' : F.pay === 'Cash' ? 'Choose the cash account.' : 'Choose the bank account you paid from.', '#f-payacct');
    if (T === 'Transfer' && !names.includes(F.from)) return no('Choose the account the money left.', '#f-from');
    if (needTo && !names.includes(F.to)) return no('Choose the account that received the money.', '#f-to');
    if (T === 'Transfer' && F.from === F.to) return no('Choose two different accounts.', '#f-to');
    if (T !== 'Transfer' && !F.split && !F.category) return no('Choose a category.');
    if (F.split) { if (F.split.some((s) => !s.category || !(C.toPaise(s.amount) > 0))) return no('Each line needs a category and an amount.'); if (F.split.reduce((a, s) => a + C.toPaise(s.amount), 0) !== amount) return no('The lines must add up to the total.'); }
    if (!F.id && !F.sure) { const twin = live('log').find((t) => t.type === T && t.amount === amount && t.date === F.date && (t.from || '') === (needFrom ? F.from : '') && (t.to || '') === (needTo ? F.to : '')); if (twin) { F.sure = true; form(); return no(`You already have ${C.format(amount)} on ${dm(F.date)}: ${twin.title || twin.category || T}. Save again only if this is a second payment.`); } }
    const essentialOf = (cat) => { const c = live('categories').find((x) => x.name === cat); return !!(c && c.essential); };
    const base = { date: F.date, time: F.time || (F.id ? '' : F.date === today() ? new Date().toTimeString().slice(0, 5) : ''), type: T, from: needFrom ? F.from : '', to: needTo ? F.to : '', title: F.title.trim(), method: F.method, merchant: F.merchant.trim(), tags: F.tags.trim(), notes: F.notes.trim(), who: T === 'Expense' ? F.who || 'Personal' : '', reimburse: T === 'Expense' && F.reimburse, deleted: false };
    const one = (category, amt, sub) => ({ ...base, category: T === 'Transfer' ? '' : category, sub: T === 'Transfer' ? '' : sub || '', amount: amt, essential: T === 'Expense' ? (F.essential == null || F.split ? essentialOf(category) : F.essential) : false });
    let recs; const before = F.id ? { ...D.tables.log.find((t) => t.id === F.id) } : null;
    if (F.split) { const g = uid(); recs = F.split.map((s) => ({ id: uid(), group: g, ...one(s.category, C.toPaise(s.amount)) })); } else recs = [{ id: F.id || uid(), ...one(F.category, amount, F.sub) }];
    closeSheet(); const c = C.periodOf(base.date, startDay()).key; if (!before && U.view === 'home' && c < U.month) U.month = c;
    put('log', recs); toast((before ? 'Changed to ' : 'Saved ') + fmt(amount), () => put('log', before || recs.map((r) => ({ id: r.id, deleted: true }))));
  }
  function detail(id) {
    const t = D.tables.log.find((x) => x.id === id); if (!t) return;
    const parts = t.group ? live('log').filter((x) => x.group === t.group) : [];
    const L = [['Type', { Expense: 'Expense', Income: 'Income', Transfer: 'Transfer, not counted as spending', Refund: 'Refund, reduces ' + t.category, Adjustment: 'Balance correction, not income or spending' }[t.type] || t.type], ['Category', [t.category, t.sub].filter(Boolean).join(', ')], ['Date', dmy(t.date) + (t.time ? ', ' + t.time : '')], ...(t.type === 'Expense' ? [['Paid by', [C.payGroup(t.method, (live('accounts').find((a) => a.name === t.from) || {}).type), payLabel({ name: t.from, method: t.method })].filter((x, i, a) => x && a.indexOf(x) === i).join(', ')]] : [['From', t.from], ['To', t.to], ['Method', t.method]]), ['Shop or person', t.merchant], ['Tags', t.tags], ['For', t.who], ['Essential', t.type === 'Expense' ? (t.essential ? 'Yes' : 'No') : ''], ['Pay back', t.reimburse ? 'Someone will pay you back' : ''], ['Notes', t.notes]].filter((x) => x[1]);
    openSheet('detail', t.title || t.category || t.type, `<p class="big num" style="margin:6px 0">${fmt(t.amount)}</p>${L.map((x) => `<div class="r ln"><span class="mut">${x[0]}</span><span style="text-align:right;overflow-wrap:anywhere">${esc(x[1])}</span></div>`).join('')}${parts.length > 1 ? `<p class="sm mut" style="padding:10px 0;border-top:1px solid var(--line)">Part of a ${fmt(parts.reduce((a, x) => a + x.amount, 0))} payment split into ${parts.length}.</p>` : ''}<div class="g2">${t.type === 'Adjustment' ? '' : `<button class="btn" data-edit="${esc(id)}">Edit</button><button class="btn q" style="margin-top:14px" data-dup="${esc(id)}">Repeat today</button>`}</div>${t.type === 'Expense' ? `<button class="btn q" data-refund="${esc(id)}">Record a refund</button>` : ''}<button class="btn q bad" data-del="${esc(id)}">Delete</button>${parts.length > 1 ? `<button class="btn q bad" data-delgroup="${esc(t.group)}">Delete all ${parts.length} parts</button>` : ''}`);
  }
  const remove = (ids, text) => { closeSheet(); put('log', ids.map((id) => ({ id, deleted: true }))); toast(text, () => put('log', ids.map((id) => ({ id, deleted: false })))); };
  const fromEntry = (t, over) => ({ ...newEntry(t.type), ...t, pay: '', amount: C.plain(t.amount), split: null, say: '', more: false, sure: false, ...over });

  /* ---------- Accounts, categories, budgets ---------- */
  function accountForm(a, type) {
    F = { kind: 'account', id: a && a.id }; const T = type || (a && a.type) || 'Savings', owed = isOwed(T), o = a ? a.opening || 0 : 0, val = (k) => ($('#a-' + k) ? $('#a-' + k).value : a ? (k === 'limit' ? (a.limit ? C.plain(a.limit) : '') : k === 'opening' ? C.plain(owed ? -o : o) : a[k] ?? '') : '');
    const v = { name: val('name'), opening: val('opening'), limit: val('limit'), billDay: val('billDay'), dueDay: val('dueDay'), digits: $('#a-digits') ? $('#a-digits').value : a ? last4(a) : '', debit: $('#a-debit') ? $('#a-debit').value : a ? debit4(a) : '' }, bank = ['Savings', 'Current'].includes(T), f = $('#a-name') ? '#a-type' : '#a-name';
    openSheet('account', a ? 'Edit account' : 'Add an account', `<label for="a-name">Name</label><input class="in" id="a-name" placeholder="HDFC Savings" value="${esc(v.name)}"><label for="a-type">Type</label><select class="in" id="a-type">${C.ACCOUNT_TYPES.map((x) => opt(x, T)).join('')}</select>${bank || T === 'Credit card' ? `<div class="g2"><div><label for="a-digits">${bank ? 'Account number' : 'Card number'}, last 4 digits</label><input class="in" id="a-digits" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="1234" value="${esc(v.digits)}"></div>${bank ? `<div><label for="a-debit">Debit card, last 4 digits</label><input class="in" id="a-debit" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="5678" value="${esc(v.debit)}"></div>` : ''}</div><p class="mut sm" style="padding-top:5px">Optional. Only the last 4 are kept, never the full number.</p>` : ''}<label for="a-opening">${a ? 'Opening balance' : 'Balance now'}, in rupees${owed ? ' (how much you owe)' : T === 'Lent or borrowed' ? ' (put a minus if you owe it)' : ''}</label><input class="in" id="a-opening" inputmode="${T === 'Lent or borrowed' ? 'text' : 'decimal'}" placeholder="0" value="${esc(v.opening)}"><p class="mut sm" style="padding-top:5px">${a ? 'The balance before your first entry here.' : 'This is a starting point. It is not counted as income.'}</p>${T === 'Credit card' ? `<label for="a-limit">Credit limit</label><input class="in" id="a-limit" inputmode="decimal" value="${esc(v.limit)}"><div class="g2"><div><label for="a-billDay">Bill day</label><input class="in" id="a-billDay" inputmode="numeric" value="${esc(v.billDay)}"></div><div><label for="a-dueDay">Due day</label><input class="in" id="a-dueDay" inputmode="numeric" value="${esc(v.dueDay)}"></div></div>` : ''}<p id="a-err" class="bad sm" role="alert"></p><button class="btn" data-act="saveaccount">Save</button>${a ? `<button class="btn q" data-act="archive">${a.archived ? 'Show this account again' : 'Hide this account'}</button>` : ''}`, f);
  }
  function saveAccount() {
    const no = (m) => { $('#a-err').textContent = m; }, g = (k) => ($('#a-' + k) ? $('#a-' + k).value.trim() : ''), name = g('name'), type = g('type'), op = g('opening') ? C.toPaise(g('opening')) : 0;
    if (!name) return no('Give the account a name.');
    if (live('accounts').some((a) => a.id !== F.id && a.name.toLowerCase() === name.toLowerCase())) return no('You already have an account with this name.');
    if (op == null) return no('Check the balance: use numbers with up to 2 decimals.');
    const lim = g('limit') ? C.toPaise(g('limit')) : ''; if (lim == null) return no('Check the credit limit.');
    for (const k of ['billDay', 'dueDay']) if (g(k) && !(+g(k) >= 1 && +g(k) <= 31)) return no('Days run from 1 to 31.');
    for (const k of ['digits', 'debit']) if (g(k) && !/^\d{4}$/.test(g(k))) return no('Enter exactly the last 4 digits, or leave it empty.');
    const rec = { id: F.id || uid(), name, type, opening: isOwed(type) ? -op || 0 : op, limit: lim, billDay: g('billDay') ? +g('billDay') : '', dueDay: g('dueDay') ? +g('dueDay') : '' }; if (!F.id) rec.order = accounts(1).length + 1;
    const nums = {}; [['digits', last4(rec)], ['debit', debit4(rec)]].forEach(([k, old]) => { if (g(k) !== old) nums[k + ':' + rec.id] = g(k); });
    const back = resume; resume = null;
    closeSheet(); put('accounts', rec); if (Object.keys(nums).length) saveSetting(nums); if (!back) toast('Account saved');
    if (back) { F = back; F.from = name; F.method = F.pay !== 'Card' ? F.pay : type === 'Credit card' ? 'Credit card' : 'Debit card'; if (!payHit(payList())) F.from = ''; form('#f-payacct'); }
  }
  function categoryForm(c, kind) {
    F = { kind: 'category', id: c && c.id, type: c ? c.kind : kind, icon: c ? c.icon : kind === 'Income' ? 'down' : 'dots' };
    openSheet('category', c ? 'Edit category' : `Add ${kind === 'Income' ? 'an income' : 'an expense'} category`, `<label for="c-name">Name</label><input class="in" id="c-name" value="${esc(c ? c.name : '')}">${F.type === 'Expense' ? `<label for="c-subs">Subcategories, with commas between them</label><input class="in" id="c-subs" value="${esc(c ? c.subs : '')}"><label class="chk"><input type="checkbox" id="c-essential" ${c && c.essential ? 'checked' : ''}>Usually essential</label>` : ''}<span class="lb">Icon</span><div class="chips wrap">${CAT_ICONS.map((i) => `<button data-icon="${i}" aria-label="Icon ${i}" aria-pressed="${F.icon === i}" class="ib" style="width:48px;padding:0;display:grid">${ico(i)}</button>`).join('')}</div><p id="c-err" class="bad sm" role="alert"></p><button class="btn" data-act="savecategory">Save</button>${c ? `<button class="btn q bad" data-act="delcat">Delete this category</button><button class="btn q" data-act="archive">${c.archived ? 'Show this category again' : 'Hide this category'}</button>` : ''}`, '#c-name');
  }
  function saveCategory() {
    const name = $('#c-name').value.trim(), no = (m) => { $('#c-err').textContent = m; };
    if (!name) return no('Give the category a name.'); if (live('categories').some((c) => c.id !== F.id && c.name.toLowerCase() === name.toLowerCase())) return no('You already have a category with this name.');
    const rec = { id: F.id || uid(), name, kind: F.type, icon: F.icon }; if (F.type === 'Expense') { rec.subs = $('#c-subs').value.split(',').map((s) => s.trim()).filter(Boolean).join(', '); rec.essential = $('#c-essential').checked; } if (!F.id) rec.order = live('categories').length + 1;
    const back = resume; resume = null;
    closeSheet(); put('categories', rec); if (back) budgetForm(back, F0(rec, back)); else toast('Category saved');
  }
  const F0 = (rec, back) => (rec.order && !(rec.id in back.vals) ? '#b-' + CSS.escape(rec.id) : ''); // a new category's amount is typed next
  const usedBy = (c) => ({ log: live('log').filter((t) => t.category === c.name), budgets: live('budgets').filter((b) => b.category === c.name) });
  function deleteForm() {
    const c = live('categories').find((x) => x.id === F.id), others = categories(c.kind).filter((x) => x.id !== c.id), n = usedBy(c).log.length, other = others.find((x) => /misc|other/i.test(x.name)) || others[0];
    if (!others.length) { $('#c-err').textContent = `Keep at least one ${c.kind.toLowerCase()} category.`; return; }
    if (!n) return deleteCategory(c, null);
    openSheet('delcat', `Delete ${c.name}`, `<p style="margin-top:8px">${n} entr${n > 1 ? 'ies use' : 'y uses'} this category. Choose where ${n > 1 ? 'they move' : 'it moves'}, so your totals stay right.${c.kind === 'Expense' ? ' Its budget moves too.' : ''}</p><label for="d-to">Move to</label><select class="in" id="d-to">${others.map((x) => opt(x.id, other.id, x.name)).join('')}</select><button class="btn q bad" data-act="delcatyes">Move and delete</button>`, '#d-to');
    F = { kind: 'delcat', id: c.id };
  }
  /** Deletes a category. Its entries and budgets move to another category; with no entries, its budgets are removed. */
  function deleteCategory(c, to) {
    const { log, budgets } = usedBy(c), all = live('budgets'), copy = (L) => L.map((x) => ({ ...x })), was = { log: copy(log), budgets: copy(budgets) }, change = budgets.map((b) => ({ id: b.id, deleted: true }));
    if (to) budgets.forEach((b) => { const t = all.find((x) => x.month === b.month && x.category === to.name); if (t) was.budgets.push({ ...t }); else was.budgets.push({ id: b.month + ':' + to.id, deleted: true }); change.push({ id: t ? t.id : b.month + ':' + to.id, month: b.month, category: to.name, planned: (t ? t.planned : 0) + b.planned, deleted: false }); });
    const back = resume, next = back && { ...back, vals: { ...back.vals } }; resume = null;
    if (next) { const a = C.toPaise(next.vals[c.id] || '') || 0, b = C.toPaise(next.vals[to && to.id] || '') || 0; delete next.vals[c.id]; if (to && a) next.vals[to.id] = C.plain(a + b); }
    closeSheet();
    if (log.length) put('log', log.map((t) => ({ id: t.id, category: to.name, sub: '' }))); if (change.length) put('budgets', change); put('categories', { id: c.id, deleted: true });
    if (next) budgetForm(next);
    toast(`Deleted ${c.name}`, () => { put('categories', { id: c.id, deleted: false }); if (was.log.length) put('log', was.log); if (was.budgets.length) put('budgets', was.budgets); if (sheetKind === 'budget' && back) budgetForm({ ...back, vals: { ...draft().vals, ...Object.fromEntries([c.id, to && to.id].filter(Boolean).map((k) => [k, back.vals[k] || ''])) } }); });
  }
  /** What is typed in the budget form now, so it can be put back after a category is added, renamed or deleted. */
  const draft = () => ({ kind: 'budget', vals: Object.fromEntries($$('[data-b]').map((e) => [e.dataset.b, e.value])), scroll: $('#sheet').scrollTop });
  function budgetForm(fill, focus) {
    const typedIn = fill && fill.vals ? fill : null;
    const m = month(), prev = C.budgetFor(D.tables.budgets, D.tables.categories, C.addMonths(m.p.key, -1)).plan, hist = [1, 2, 3].map((i) => C.summary(D.tables.log, C.period(C.addMonths(m.p.key, -i), startDay()))).filter((s) => s.count), L = categories('Expense');
    const avg = (n) => (hist.length ? Math.ceil(hist.reduce((a, s) => a + Math.max(0, s.byCat[n] || 0), 0) / hist.length / 10000) * 10000 : 0), src = fill === 'prev' ? prev : fill === 'avg' ? Object.fromEntries(L.map((c) => [c.name, avg(c.name)])) : m.b.plan;
    F = { kind: 'budget', month: m.p.key };
    openSheet('budget', `Budget for ${monthName(m.p.key)}`, `<div class="chips" style="padding-top:8px">${Object.keys(prev).length ? '<button data-fill="prev">Copy last month</button>' : ''}${hist.length ? '<button data-fill="avg">Use my average</button>' : ''}</div><p class="mut sm" style="padding-bottom:6px">Tap a category's name to rename or delete it.</p>${L.map((c) => `<div class="g2" style="align-items:center;padding:4px 0"><button class="bc" data-bcat="${esc(c.id)}" aria-label="Edit category ${esc(c.name)}"><span>${esc(c.name)}</span>${ico('pen')}</button><input class="in" id="b-${esc(c.id)}" data-b="${esc(c.id)}" aria-label="Budget for ${esc(c.name)}" inputmode="decimal" placeholder="0" value="${esc(typedIn ? typedIn.vals[c.id] || '' : src[c.name] ? C.plain(src[c.name]) : '')}"></div>`).join('')}<button class="btn q" data-act="bnew">Add a category</button><div class="r ln b"><span>Total</span><span class="num" id="b-total"></span></div><p id="b-err" class="bad sm" role="alert"></p><button class="btn" data-act="savebudget">Save budget</button>`, focus); total();
    if (typedIn && !focus) $('#sheet').scrollTop = typedIn.scroll;
  }
  const total = () => { if ($('#b-total')) $('#b-total').textContent = C.format($$('[data-b]').reduce((a, e) => a + (C.toPaise(e.value) || 0), 0)); };
  function saveBudget() {
    const recs = []; let bad = '';
    $$('[data-b]').forEach((e) => { const c = live('categories').find((x) => x.id === e.dataset.b), v = e.value.trim() ? C.toPaise(e.value) : 0; if (v == null || v < 0) { bad = bad || c.name; return; } const old = live('budgets').find((b) => b.month === F.month && b.category === c.name); if ((old ? old.planned : 0) !== v) recs.push({ id: old ? old.id : F.month + ':' + c.id, month: F.month, category: c.name, planned: v, deleted: false }); });
    if (bad) { $('#b-err').textContent = `Check the amount for ${bad}.`; return; }
    closeSheet(); if (recs.length) put('budgets', recs); toast('Budget saved');
  }
  function correctForm() {
    const a = live('accounts').find((x) => x.id === U.account), b = C.balances(D.tables.accounts, D.tables.log)[a.name], owed = isOwed(a.type); F = { kind: 'correct' };
    openSheet('correct', 'Correct balance', `<p style="margin-top:8px">The app shows ${fmt(owed ? -b : b)}${owed ? ' owed' : ''} in ${esc(a.name)}.</p><label for="x-real">${owed ? 'How much you really owe' : 'The real balance'}, in rupees</label><input class="in" id="x-real" inputmode="decimal"><p id="x-err" class="bad sm" role="alert"></p><button class="btn" data-act="asspend">Record the difference as an entry</button><p class="mut sm" style="padding-top:5px">Missing money becomes spending in your Miscellaneous category. Extra money becomes other income.</p><button class="btn q" data-act="asfix">Only correct the balance</button><p class="mut sm" style="padding-top:5px">Kept out of income and spending.</p>`, '#x-real');
  }
  function saveCorrect(asEntry) {
    const a = live('accounts').find((x) => x.id === U.account), b = C.balances(D.tables.accounts, D.tables.log)[a.name], v = $('#x-real').value.trim() ? C.toPaise($('#x-real').value) : null;
    if (v == null) { $('#x-err').textContent = 'Enter the balance, with up to 2 decimals.'; return; }
    const diff = (isOwed(a.type) ? -v : v) - b; if (!diff) { closeSheet(); toast('The balance already matches'); return; }
    const up = diff > 0, pick = (kind, re) => (categories(kind).find((c) => re.test(c.name)) || categories(kind)[0] || {}).name || '';
    const rec = { id: uid(), date: today(), time: new Date().toTimeString().slice(0, 5), type: asEntry ? (up ? 'Income' : 'Expense') : 'Adjustment', amount: Math.abs(diff), from: up ? '' : a.name, to: up ? a.name : '', category: asEntry ? (up ? pick('Income', /other/i) : pick('Expense', /misc/i)) : '', sub: '', title: asEntry ? 'Unexplained difference' : 'Balance correction', method: '', deleted: false };
    closeSheet(); put('log', rec); toast('Balance corrected', () => put('log', { id: rec.id, deleted: true }));
  }

  /* ---------- PIN ---------- */
  const pin = () => lsGet('pt.money.pin', null);
  async function hash(p, salt) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(p), 'PBKDF2', false, ['deriveBits']); const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(salt), iterations: 150000 }, k, 256); return [...new Uint8Array(b)].join(','); }
  const lockHtml = () => `<div class="lock"><h1>Enter your PIN</h1><input class="in" id="pin" type="password" inputmode="numeric" autocomplete="off" maxlength="6" aria-label="PIN"><p id="pin-err" class="bad sm" role="alert" style="min-height:22px;padding-top:6px"></p><button class="btn" data-act="unlock">Unlock</button><button class="link" style="margin-top:10px" data-act="forgot">Forgot PIN</button></div>`;
  function lock() { if (!pin() || U.locked) return; resume = null; if (sheetKind) closeSheet(); $('#toast').hidden = true; U.locked = true; draw(); if ($('#pin')) $('#pin').focus(); }
  async function unlock() {
    const p = pin(), e = $('#pin'), wait = (p.until || 0) - Date.now(); if (wait > 0) { $('#pin-err').textContent = `Too many tries. Wait ${Math.ceil(wait / 1000)} seconds.`; return; }
    if (await hash(e.value, p.salt) === p.hash) { lsSet('pt.money.pin', { ...p, tries: 0, until: 0 }); e.blur(); U.locked = false; draw(); return; }
    const tries = (p.tries || 0) + 1; lsSet('pt.money.pin', { ...p, tries, until: tries % 5 ? 0 : Date.now() + 30000 }); e.value = ''; $('#pin-err').textContent = tries % 5 ? 'That PIN is not right.' : 'Too many tries. Wait 30 seconds.';
  }
  const pinForm = () => openSheet('pin', pin() ? 'Change PIN' : 'Set a PIN', `<label for="p-1">New PIN, 4 to 6 digits</label><input class="in" id="p-1" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"><label for="p-2">The same PIN again</label><input class="in" id="p-2" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"><p id="p-err" class="bad sm" role="alert"></p><button class="btn" data-act="pinsave">Save PIN</button><p class="mut sm" style="padding-top:8px">If you forget it, your sheet's access token removes it.</p>`, '#p-1');
  async function pinSave() { const a = $('#p-1').value, b = $('#p-2').value; if (!/^\d{4,6}$/.test(a)) { $('#p-err').textContent = 'Use 4 to 6 digits.'; return; } if (a !== b) { $('#p-err').textContent = 'The two PINs are different.'; return; } const salt = [...crypto.getRandomValues(new Uint8Array(16))]; lsSet('pt.money.pin', { salt, hash: await hash(a, salt) }); closeSheet(); draw(); toast('PIN set'); }

  /* ---------- Backup ---------- */
  function download(name, type, text) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
  function csv() { const H = ['Date', 'Time', 'Type', 'Amount', 'From', 'To', 'Category', 'Subcategory', 'Title', 'Method', 'Merchant', 'Tags', 'Essential', 'For', 'Reimbursable', 'Notes'], k = ['date', 'time', 'type', 'amount', 'from', 'to', 'category', 'sub', 'title', 'method', 'merchant', 'tags', 'essential', 'who', 'reimburse', 'notes']; download(`money-${today()}.csv`, 'text/csv', '\ufeff' + [H].concat(live('log').sort(newest).map((t) => k.map((x) => (x === 'amount' ? C.plain(t.amount) : x === 'date' ? dmy(t.date) : typeof t[x] === 'boolean' ? (t[x] ? 'Yes' : 'No') : t[x])))).map((r) => r.map(C.csvCell).join(',')).join('\r\n')); }
  async function restore(file) {
    let j; try { j = JSON.parse(await file.text()); } catch { toast('That file is not a Money backup'); return; }
    const ok = (r) => r && typeof r === 'object' && typeof r.id === 'string' && /^[\w:.-]{1,60}$/.test(r.id);
    if (!j || j.app !== 'plan-tracker-money' || !TABLES.every((k) => Array.isArray(j.tables && j.tables[k]) && j.tables[k].every(ok)) || !j.tables.log.every((t) => Number.isSafeInteger(t.amount) && t.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.date))) { toast('That file is not a Money backup'); return; }
    ask('Restore this backup?', `It has ${j.tables.log.length} entries from ${dmy(j.date || today())}. Entries with the same ID are replaced. Entries you added later are kept.`, 'Restore', () => { closeSheet(); TABLES.forEach((k) => { if (j.tables[k].length) put(k, j.tables[k].map(({ rev, updated, ...r }) => r)); }); toast('Backup restored'); }, false);
  }

  /* ---------- Taps and typing ---------- */
  const saveSetting = (o) => put('settings', Object.entries(o).map(([id, value]) => ({ id, value: String(value), deleted: false })));
  const ACT = {
    sync: () => sync({ full: true }), hide: () => { U.hide = !U.hide; lsSet('pt.money.hide', U.hide); draw(); }, why: () => { U.why = !U.why; draw(); }, close: closeSheet, yes: () => { const f = askFn; askFn = null; f(); },
    undo: () => { const f = undoFn; undoFn = null; $('#toast').hidden = true; if (f) f(); }, slim: () => { U.slim = !U.slim; lsSet('pt.money.slim', U.slim); draw(); },
    filters: () => { U.filters = !U.filters; draw(); }, older: () => { shown += 200; draw(); }, pick: () => { U.pickMode = !U.pickMode; U.picked.clear(); draw(); },
    delpicked: () => { const ids = [...U.picked]; if (!ids.length) return toast('Tap the entries to select them'); U.pickMode = false; U.picked.clear(); remove(ids, `Deleted ${ids.length} entr${ids.length > 1 ? 'ies' : 'y'}`); },
    recat: () => { if (!U.picked.size) return toast('Tap the entries to select them'); openSheet('recat', 'Change category', `<p class="mut sm" style="margin:6px 0 10px">Changes the selected expenses and refunds. Income and transfers stay as they are.</p><div class="chips wrap">${categories('Expense').map((c) => `<button data-recat="${esc(c.name)}">${esc(c.name)}</button>`).join('')}</div>`); },
    moref: () => { pull(); F.more = !F.more; form(); }, split: () => { pull(); F.split = [{ category: F.category, amount: F.amount }, { category: '', amount: '' }]; form(); }, nosplit: () => { pull(); F.category = F.split[0].category; F.split = null; form(); }, addline: () => { pull(); F.split.push({ category: '', amount: '' }); form(); }, saveentry: saveEntry,
    payadd: () => { pull(); resume = F; accountForm(null, F.pay === 'Card' ? 'Credit card' : F.pay === 'Cash' ? 'Cash' : 'Savings'); },
    newaccount: () => accountForm(null), saveaccount: saveAccount, editaccount: () => accountForm(live('accounts').find((a) => a.id === U.account)), savecategory: saveCategory,
    archive: () => { const k = F.kind === 'account' ? 'accounts' : 'categories', r = live(k).find((x) => x.id === F.id), back = resume; resume = null; closeSheet(); put(k, { id: r.id, archived: !r.archived }); if (back) budgetForm(back); toast(r.archived ? 'Showing it again' : 'Hidden. Old entries keep it.'); },
    budget: () => budgetForm(), bnew: () => { resume = draft(); categoryForm(null, 'Expense'); }, delcat: deleteForm, delcatyes: () => { const id = $('#d-to').value, c = live('categories').find((x) => x.id === F.id); deleteCategory(c, live('categories').find((x) => x.id === id)); }, savebudget: saveBudget, correct: correctForm, asspend: () => saveCorrect(true), asfix: () => saveCorrect(false),
    payoff: () => { const a = live('accounts').find((x) => x.id === U.account), b = C.balances(D.tables.accounts, D.tables.log)[a.name]; F = { ...newEntry('Transfer'), to: a.name, title: a.type === 'Credit card' ? 'Credit card bill' : 'Loan repayment', amount: a.type === 'Credit card' ? C.plain(-b) : '' }; if (F.from === a.name) F.from = (accounts().find((x) => x.type === 'Savings') || {}).name || ''; form(); },
    savesettings: () => { const d = +$('#s-monthStart').value, s = C.toPaise($('#s-planSave').value || '0'), w = +$('#s-warn').value, n = +$('#s-near').value, e = !(Number.isInteger(d) && d >= 1 && d <= 28) ? 'The month can start on day 1 to 28.' : s == null || s < 0 ? 'Check the savings amount.' : !(w > 0 && n > w && n < 100) ? 'Orange must be above yellow, and below 100.' : ''; $('#s-err').textContent = e; if (e) return; if (root.activeElement) root.activeElement.blur(); U.month = ''; saveSetting({ monthStart: d, planSave: s, warn: w, near: n }); toast('Settings saved'); },
    unlock, pinset: pinForm, pinsave: pinSave, pinoff: () => ask('Remove the PIN?', 'Anyone who opens the app on this phone will see the Money side.', 'Remove PIN', () => { localStorage.removeItem('pt.money.pin'); closeSheet(); draw(); }),
    forgot: () => openSheet('forgot', 'Forgot PIN', `<p style="margin-top:8px">Enter the access token from the app's sheet settings. It removes the PIN. Your data stays.</p><label for="k-1">Access token</label><input class="in" id="k-1" type="password" autocomplete="off"><p id="k-err" class="bad sm" role="alert"></p><button class="btn" data-act="tokenpin">Remove PIN</button>`, '#k-1'),
    tokenpin: () => { const c = config(); if (!demo && $('#k-1').value.trim() !== c.token) { $('#k-err').textContent = 'That is not the token this phone uses.'; return; } localStorage.removeItem('pt.money.pin'); U.locked = false; closeSheet(); draw(); toast('PIN removed'); },
    csv, json: () => download(`money-backup-${today()}.json`, 'application/json', JSON.stringify({ app: 'plan-tracker-money', date: today(), tables: D.tables })),
    reset: () => { openSheet('reset', 'Delete all money data', `<p style="margin-top:8px">This empties every Money tab for all your devices. Download a JSON backup first if you may want it back.</p><label for="z-1">Type DELETE to confirm</label><input class="in" id="z-1" autocomplete="off"><p id="z-err" class="bad sm" role="alert"></p><button class="btn q bad" data-act="resetyes">Delete everything</button>`, '#z-1'); },
    resetyes: async () => { if ($('#z-1').value.trim() !== 'DELETE') { $('#z-err').textContent = 'Type DELETE in capitals.'; return; } if (syncing) { $('#z-err').textContent = 'A sync is running. Try again in a few seconds.'; return; } syncing = true; $('#z-err').textContent = 'Deleting…'; try { await api('moneyReset', { confirm: 'DELETE' }); const url = D.url; D = blank(); D.url = url; await persist(); closeSheet(); go('home'); toast('Money data deleted'); } catch (e) { if ($('#z-err')) $('#z-err').textContent = 'Not deleted: ' + e.message; } finally { syncing = false; syncSoon(); } },
  };
  function tap(e) {
    if (e.target.id === 'bg') { if (!['entry', 'account', 'category', 'budget', 'correct', 'pin'].includes(sheetKind)) closeSheet(); return; }
    const b = e.target.closest('button,[data-day]'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.side) { if (d.side === 'plan') show(false); } else if (d.act) { if (ACT[d.act]) ACT[d.act](); } else if (d.go) go(d.go); else if (d.month) { U.month = C.addMonths(U.month, +d.month); U.sel = ''; draw(); } else if (d.day) { U.sel = U.sel === d.day ? '' : d.day; draw(); } else if (d.cat) { U.cat = U.cat === d.cat ? '' : d.cat; draw(); } else if (d.f) { U.f = d.f; draw(); } else if (d.add) { F = newEntry(d.add === 'say' ? 'Expense' : d.add); form(d.add === 'say' ? '#f-say' : ''); } else if (d.tx) { if (U.pickMode) { if (U.picked.has(d.tx)) U.picked.delete(d.tx); else U.picked.add(d.tx); draw(); } else detail(d.tx); } else if (d.account) { U.account = d.account; go('account'); } else if (d.category) categoryForm(live('categories').find((c) => c.id === d.category)); else if (d.newcat) categoryForm(null, d.newcat);
    else if (d.type) { if (d.type === F.type) return; pull(); const n = newEntry(d.type); F = { ...F, type: d.type, split: null, sure: false, category: (d.type === 'Income') === (F.type === 'Income') && F.type !== 'Transfer' ? F.category : n.category, sub: '', from: d.type === 'Expense' || d.type === 'Transfer' ? F.from || n.from : '', to: d.type === 'Expense' ? '' : d.type === 'Transfer' ? '' : F.to || n.to, method: d.type === 'Expense' ? n.method : '', pay: '' }; if (d.type === 'Expense') F.from = n.from; form(); } else if (d.pay) { pull(); setPay(d.pay); F.sure = false; form(); } else if (d.c) { pull(); F.category = d.c; F.sub = ''; F.essential = null; form(); } else if (d.sub) { pull(); F.sub = F.sub === d.sub ? '' : d.sub; form(); } else if (d.quick) { pull(); const t = D.tables.log.find((x) => x.id === d.quick); F = fromEntry(t, { id: undefined, group: '', date: F.date, time: '', amount: F.amount || C.plain(t.amount) }); form('#f-amount'); $('#f-amount').select(); }
    else if (d.edit) { F = fromEntry(D.tables.log.find((x) => x.id === d.edit)); closeKeep(); form(); } else if (d.dup) { F = fromEntry(D.tables.log.find((x) => x.id === d.dup), { id: undefined, group: '', date: today(), time: '' }); closeKeep(); form(); } else if (d.refund) { const t = D.tables.log.find((x) => x.id === d.refund); F = { ...newEntry('Refund'), title: (t.title || t.category) + ', refund', category: t.category, sub: t.sub, amount: C.plain(t.amount), to: t.from, merchant: t.merchant || '' }; closeKeep(); form(); } else if (d.del) remove([d.del], 'Deleted'); else if (d.delgroup) { const ids = live('log').filter((t) => t.group === d.delgroup).map((t) => t.id); remove(ids, `Deleted ${ids.length} parts`); }
    else if (d.bcat) { resume = draft(); categoryForm(live('categories').find((c) => c.id === d.bcat)); } else if (d.recat) { const L = live('log').filter((t) => U.picked.has(t.id) && C.spent(t)), old = L.map((t) => ({ id: t.id, category: t.category, sub: t.sub })); closeSheet(); U.pickMode = false; U.picked.clear(); if (L.length) put('log', L.map((t) => ({ id: t.id, category: d.recat, sub: '' }))); else draw(); toast(`Changed ${L.length} entr${L.length === 1 ? 'y' : 'ies'}`, L.length ? () => put('log', old) : null); } else if (d.icon) { F.icon = d.icon; $$('[data-icon]').forEach((x) => x.setAttribute('aria-pressed', x === b)); } else if (d.fill) budgetForm(d.fill); else if (d.design) saveSetting({ design: d.design }); else if (d.look) saveSetting({ look: d.look });
  }
  const closeKeep = () => { sheetKind = ''; }; // swap one sheet for another
  function readSentence(text, focus) { pull(); const r = C.parseText(text, { today: today(), accounts: D.tables.accounts.map((a) => ({ ...a, last4: last4(a), debit4: debit4(a) })), categories: D.tables.categories }); F = { ...newEntry(r.type), ...r, amount: r.amount ? C.plain(r.amount) : '', title: r.title || '', method: r.method || '', say: text, more: F ? F.more : false }; form(focus); }
  function changed(e) {
    const t = e.target; if (t.id === 'f-say') { if (t.value.trim() && F.read !== t.value) { const v = t.value; readSentence(v); F.read = v; } } else if (/^fl-/.test(t.id)) { U[t.id.slice(3)] = t.value; shown = 150; draw(); } else if (t.id === 'f-payacct' && t.value === '+') ACT.payadd(); else if (t.id === 'a-type') { const a = F.id ? live('accounts').find((x) => x.id === F.id) : null; accountForm(a, t.value); } else if (t.id === 'restore' && t.files[0]) { restore(t.files[0]); t.value = ''; } else if (F && sheetKind === 'entry' && F.sure && /^f-(amount|date|from|to|payacct)$/.test(t.id)) { F.sure = false; $('[data-act=saveentry]').textContent = 'Save'; }
  }
  function typed(e) { const t = e.target; if (t.id === 'q') { U.q = t.value; shown = 150; $('#L').innerHTML = listHtml(); } else if (t.dataset.b) total(); else if (F && F.split && (t.dataset.sa || t.id === 'f-amount')) { pull(); rest(); } }
  function keys(e) { if (e.key === 'Escape' && sheetKind) closeSheet(); if (e.key === 'Enter' && e.target.tagName === 'INPUT') { const id = e.target.id; if (id === 'f-say') { e.preventDefault(); e.target.blur(); } else if (id === 'pin') unlock(); else if (id === 'p-2') pinSave(); else if (/^f-/.test(id)) { e.preventDefault(); saveEntry(); } } if (e.key === 'Tab' && sheetKind) { const L = $$('#sheet button,#sheet input,#sheet select,#sheet textarea').filter((x) => !x.disabled && x.offsetParent), a = root.activeElement; if (e.shiftKey && a === L[0]) { e.preventDefault(); L[L.length - 1].focus(); } else if (!e.shiftKey && a === L[L.length - 1]) { e.preventDefault(); L[0].focus(); } } }

  /* ---------- Switching between Plan and Money ---------- */
  let planTheme = '';
  async function show(on) {
    const tc = document.querySelector('meta[name=theme-color]');
    if (on && !U.open) { planTheme = tc ? tc.content : ''; }
    U.open = on; lsSet('pt.side', on ? 'money' : 'plan'); document.body.classList.toggle('money-on', on); document.documentElement.classList.remove('open-money'); host.hidden = !on;
    if (!on) { resume = null; if (sheetKind) closeSheet(); if (tc) tc.content = planTheme; scrollTo(0, 0); return; }
    if (pin()) U.locked = true;
    await loadData(); draw(); scrollTo(0, 0); guard();
    if (U.locked && $('#pin')) $('#pin').focus();
    sync();
  }
  async function start() {
    host = document.getElementById('money'); if (!host) return;
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<link rel="stylesheet" href="money.css?v=${V}"><div class="wall"></div><nav class="nav" aria-label="Money sections"></nav><main id="app"></main><div class="selbar" hidden></div><div id="bg" hidden></div><section id="sheet" role="dialog" aria-modal="true" tabindex="-1" hidden></section><div id="toast" role="status" hidden></div>`;
    root.addEventListener('click', tap); root.addEventListener('change', changed); root.addEventListener('input', typed); root.addEventListener('keydown', keys);
    document.querySelectorAll('[data-side]').forEach((b) => b.addEventListener('click', () => show(b.dataset.side === 'money')));
    let hiddenAt = 0;
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; } if (U.open && hiddenAt && Date.now() - hiddenAt > 120000) lock(); if (U.open && !sheetKind) { draw(); sync(); } });
    addEventListener('online', () => { lastError = ''; sync(); }); addEventListener('offline', status);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => U.open && !sheetKind && draw());
    setInterval(() => { if (U.open && document.visibilityState === 'visible' && !sheetKind && !U.pickMode && !U.locked) sync(); }, 60000);
    // Opened from the app icon's shortcut, or by sharing a payment message into the app.
    const q = new URLSearchParams(location.search), shared = [q.get('title'), q.get('text')].filter(Boolean).join(' ').trim(), add = q.get('add') === 'expense';
    if (shared || add) history.replaceState(null, '', location.pathname);
    if (shared || add || lsGet('pt.side', 'plan') === 'money') { await show(true); if ((shared || add) && !U.locked) { F = newEntry(); if (shared) readSentence(shared.slice(0, 500), '#f-amount'); else form(); } } else { await loadData(); if (D.pending.length) sync(); }
  }
  start();
})();
