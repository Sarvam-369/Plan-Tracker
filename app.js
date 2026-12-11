/* Plan Tracker PWA – view and edit the "Daily schedule" Google Sheet. */
(() => {
  'use strict';
  const VERSION = '2.6.0';
  const LS = { config: 'pt.config', data: 'pt.data', pending: 'pt.pending', theme: 'pt.theme', days: 'pt.days' };
  const THEMES = [
    ['blue', 'Blue', '#5b8def', '#86a9f5'], ['sunset', 'Sunset', '#c2410c', '#fb923c'], ['rose', 'Rose', '#be185d', '#f472b6'],
  ];
  const CATS = ['Deep Work', 'Shallow Work', 'Learning', 'Seva', 'Swadhyay Bhajan', 'Family', 'Health & Fitness', 'Personal', 'Meetings', 'Rest & Sleep'];
  const CAT_CLASS = {
    'Deep Work': 'cat-deep', 'Shallow Work': 'cat-shallow', 'Meetings': 'cat-meet', 'Health & Fitness': 'cat-health',
    'Rest & Sleep': 'cat-rest', 'Personal': 'cat-personal', 'Learning': 'cat-learn', 'Seva': 'cat-meet', 'Family': 'cat-health', 'Swadhyay Bhajan': 'cat-swadhyay'
  };
  const STATUSES = ['Done', 'Partly', 'Partially', 'Missed', 'Not Counted'];
  const REASONS = ['Interrupted', 'Tired', 'Over-planned', 'Family', 'Seva', 'Moved to later', 'Other'];
  const STATUS_LABEL = { 'Not Counted': 'Not counted', Completed: 'Done', Rescheduled: 'Moved', Skipped: 'Missed' };
  // Weights match the sheet's History formula: adherence is weighted by minutes; Not Counted is left out.
  const STATUS_WEIGHT = { Done: 1, Partly: 0.5, Partially: 0.25, Completed: 1, 'Half Done': 0.5, Halfway: 0.5, Partial: 0.5 };
  const NOT_COUNTED = 'Not Counted';
  const NEEDS_REASON = ['Partly', 'Partially', 'Missed', 'Moved'];
  const LINE_POS = { Missed: 0, Partially: 25, Partly: 50, Done: 100 }; // where each status sits on the status line
  const STATUS_CLASS = (st) => 'st-' + String(st).replace(/\s/g, '');
  // Dropdown values come from the sheet (so edits there show up here); these are fallbacks.
  const opt = (key, fallback) => {
    const v = state.data && state.data.options && state.data.options[key];
    return Array.isArray(v) && v.length ? v : fallback;
  };
  const blockCats = () => opt('blockCategories', CATS); // also edited via the category manager
  const blockStatuses = () => opt('blockStatuses', STATUSES);
  const reasons = () => opt('reasons', REASONS);
  /* ---------- Time helpers (blocks have any length) ---------- */
  const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? (+m[1]) * 60 + (+m[2]) : null; };
  const fromMin = (n) => { n = ((n % 1440) + 1440) % 1440; return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
  const durMin = (a, b) => { const x = toMin(a), y = toMin(b); if (x == null || y == null) return 0; const d = y - x; return d < 0 ? d + 1440 : d; };
  const blockMin = (b) => (Number(b.minutes) > 0 ? Number(b.minutes) : durMin(b.start, b.end)) || (b.start ? 0 : 60);
  const fmtDur = (m) => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return (h ? h + ' h' : '') + (h && r ? ' ' : '') + (r || !h ? r + ' min' : ''); };
  const fmtHrs = (m) => { const h = m / 60; return (Math.round(h * 10) / 10).toString(); };
  const sortBlocks = (arr) => arr.sort((a, b) => (toMin(a.start) ?? 9999) - (toMin(b.start) ?? 9999));
  const newId = () => 'b' + Math.random().toString(36).slice(2, 11).padEnd(9, '0');
  const REFLECT_KEYS = ['win', 'distraction', 'gap', 'fix', 'energy'];

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const save = (k, v) => {
    localStorage.setItem(k, JSON.stringify(v));
    if (k === LS.data && v && v.date && v.schema === 2) rememberDay(v);
  };
  // Last opened days, kept on the phone so switching back to one shows it at once.
  function rememberDay(d) {
    try {
      const days = JSON.parse(localStorage.getItem(LS.days) || '{}');
      days[d.date] = { blocks: d.blocks, priorities: d.priorities, reflection: d.reflection, at: Date.now() };
      const keys = Object.keys(days).sort((a, b) => days[b].at - days[a].at);
      keys.slice(21).forEach((k) => delete days[k]);
      localStorage.setItem(LS.days, JSON.stringify(days));
    } catch { /* storage full: skip */ }
  }
  function cachedDay(ymd) {
    try { return JSON.parse(localStorage.getItem(LS.days) || '{}')[ymd] || null; } catch { return null; }
  }

  const state = {
    config: load(LS.config, null),
    data: load(LS.data, null),
    pending: load(LS.pending, []),
    syncing: false,
    lastError: '',
    filter: 'all',
    editing: null,
    scrolledToNow: false,
  };

  /* ---------- Demo data (snapshot of the sheet when the app was built) ---------- */
  function demoData() {
    const rows = [
      ['06:00', '07:00', 'Personal', 'Be ready, Yoga', '', 'Done'],
      ['07:00', '08:00', 'Personal', 'Pooja', '', 'Done'],
      ['08:00', '08:30', 'Personal', 'Breakfast', '', 'Not Counted'],
      ['08:30', '13:00', 'Learning', 'GD & T', 'Started 09:15, 3 h done', 'Partly', 'Interrupted'],
      ['13:00', '14:00', 'Personal', 'Lunch & break', '', 'Not Counted'],
      ['14:00', '15:00', 'Learning', 'GD & T', '', 'Done'],
      ['15:00', '17:00', 'Deep Work', 'Job applications', 'Rest, talk with Harshbhai', 'Missed', 'Family'],
      ['17:00', '19:00', 'Seva', 'Seva', '', 'Done'],
      ['19:00', '20:00', 'Family', 'Dinner & family time', '', 'Not Counted'],
      ['20:00', '23:00', 'Seva', 'Dhun & Sabha', '', ''],
      ['23:00', '23:30', 'Personal', 'Darshan & next day planning', '', ''],
      ['23:30', '06:00', 'Rest & Sleep', 'Sleep', '', 'Not Counted'],
    ];
    const blocks = rows.map((r, i) => {
      const b = { id: 'demo' + i, start: r[0], end: r[1], minutes: durMin(r[0], r[1]), category: r[2], planned: r[3], actual: r[4], status: r[5], reason: r[6] || '', notes: '' };
      b.alignment = alignment(b);
      return b;
    });
    return {
      schema: 2, date: todayYmd(), blocks, routineCount: 12,
      priorities: [
        { done: true, text: 'Complete GD & T chapter 4' },
        { done: false, text: '10 job applications' },
        { done: true, text: 'Dhun & Goayhi' },
      ],
      reflection: {
        win: 'Three focused hours of GD & T.',
        distraction: 'Long chat during the job applications block.',
        gap: 'Started GD & T 45 min late.',
        fix: 'Protect 15:00 to 17:00, phone in another room.',
        energy: '4 / 5',
      },
      lists: {
        todo: [
          { row: 8, done: true, task: 'Finalize Q4 project roadmap', category: 'Work', priority: 'High', due: '2026-12-08', status: 'Completed', notes: 'Shared with team for review' },
          { row: 9, done: false, task: 'Prepare weekly team sync agenda', category: 'Work', priority: 'Medium', due: '2026-12-10', status: 'In Progress', notes: 'Include sprint velocity metrics' },
          { row: 10, done: false, task: 'Renew annual gym membership', category: 'Health', priority: 'Low', due: '2026-12-15', status: 'Not Started', notes: 'Check corporate discount code' },
          { row: 11, done: false, task: 'Submit December expense report', category: 'Finance', priority: 'High', due: '2026-12-07', status: 'Blocked', notes: 'Waiting on hotel receipt' },
          { row: 12, done: false, task: 'Pick up groceries and coffee beans', category: 'Errands', priority: 'Low', due: '2026-12-11', status: 'Not Started', notes: '' },
        ],
        date: [
          { row: 8, event: 'Q4 Performance Review', date: '2026-12-11', category: 'Work', notes: 'Prepare self-assessment slides' },
          { row: 9, event: 'Passport Renewal Deadline', date: '2026-12-18', category: 'Personal', notes: 'Bring 2 photos and old passport' },
          { row: 10, event: 'Annual Health Checkup', date: '2026-12-28', category: 'Health', notes: 'Fasting required 12 hours prior' },
          { row: 11, event: 'Year-End Tax Planning Call', date: '2026-12-15', category: 'Finance', notes: 'Review deductions with CPA' },
          { row: 12, event: 'Team Holiday Dinner', date: '2026-12-22', category: 'Social', notes: 'RSVP confirmed for 7:00 PM' },
        ],
        note: [
          { row: 8, date: '2026-12-09', title: 'Q1 Strategy Brainstorm', category: 'Ideas', pin: true, details: 'Focus on automating weekly reporting workflows and reducing meeting overhead by 20%.' },
          { row: 9, date: '2026-12-08', title: '1:1 Meeting Takeaways', category: 'Meeting', pin: true, details: 'Manager aligned on Q4 deliverables. Follow up on cross-team API dependencies by Friday.' },
          { row: 10, date: '2026-12-06', title: 'Book Recommendations', category: 'Personal', pin: false, details: '1) Deep Work by Cal Newport  2) Four Thousand Weeks by Oliver Burkeman' },
          { row: 11, date: '2026-12-04', title: 'Design System Tokens', category: 'Reference', pin: false, details: 'Primary slate-blue seed #3B5998; use Roboto 10pt for data grids and 18pt bold for page titles.' },
        ],
      },
      updatedAt: new Date().toISOString(),
    };
  }

  /* ---------- Calculations (mirror the sheet's formulas) ---------- */
  // The sheet may drop the Focus column; the script reports whether it exists.
  const hasFocus = () => false; // the Focus column was removed from the sheet
  function alignment(b) {
    if (!b.status) return '';
    if (b.status === NOT_COUNTED) return 'Not Counted';
    if (b.status === 'Done' || b.status === 'Completed') return 'On Track';
    if (b.status === 'Moved') return 'Moved';
    if (b.status === 'Partly' || b.status === 'Partially') return 'Needs Focus';
    return 'Off Track';
  }
  // Minutes-weighted, like the sheet: (done + ½ partly + ¼ partially) / minutes of logged, counted blocks (Moved and Not Counted left out).
  function metrics(d) {
    const logged = d.blocks.filter((b) => b.status && b.status !== NOT_COUNTED && b.status !== 'Moved');
    const w = (b) => STATUS_WEIGHT[b.status] || 0;
    const tot = logged.reduce((a, b) => a + blockMin(b), 0);
    const score = logged.reduce((a, b) => a + w(b) * blockMin(b), 0);
    const deepMin = d.blocks.filter((b) => b.category === 'Deep Work').reduce((a, b) => a + w(b) * blockMin(b), 0);
    const swMin = logged.filter((b) => /swadhyay/i.test(b.category || '')).reduce((a, b) => a + w(b) * blockMin(b), 0);
    const done = logged.filter((b) => w(b) === 1).length;
    const doneMin = logged.reduce((a, b) => a + (w(b) === 1 ? blockMin(b) : 0), 0);
    return { adherence: tot ? score / tot : 0, avg: 0, deep: deepMin / 60, swadhyay: swMin / 60, done, doneMin, logged: logged.length };
  }

  /* ---------- API ---------- */
  const isDemo = () => !state.config || state.config.demo;
  async function api(action, payload = {}) {
    const { url, token } = state.config;
    let res;
    try {
      res = await fetch(url, {
      method: 'POST',
      // text/plain avoids a CORS preflight, which Apps Script can't answer.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ app: 'plan-tracker', token, action, ...payload }),
      redirect: 'follow',
      });
    } catch (e) {
      throw new Error('Could not reach the script. Open the /exec URL in a browser tab: it should show {"ok":false,"error":"Unauthorized"}. If it shows a sign-in or access page, redeploy with "Who has access: Anyone".');
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    let json;
    try { json = await res.json(); } catch { throw new Error('Unexpected response – check the web app URL and that access is "Anyone"'); }
    if (!json.ok) throw new Error(json.error || 'Request failed');
    return json;
  }

  /* ---------- Pending edits queue ---------- */
  function queue(change) {
    if (change.type === 'dayClear') {
      const ids = new Set((state.data.date === change.date ? state.data.blocks : []).map((b) => b.id));
      state.pending = state.pending.filter((c) => !((c.date === change.date && c.type !== 'move') || (c.id && ids.has(c.id))));
    }
    const p = state.pending;
    if (change.type === 'list' || change.type === 'listClear') {
      // Merge edits to the same row, but never across a delete.
      let last = null;
      for (let i = p.length - 1; i >= 0; i--) { const c = p[i]; if ((c.type === 'list' || c.type === 'listClear') && c.list === change.list && c.row === change.row) { last = c; break; } }
      if (change.type === 'list' && last && last.type === 'list') Object.assign(last.fields, change.fields);
      else p.push(JSON.parse(JSON.stringify(change)));
      applyLocal(change); save(LS.pending, p); save(LS.data, state.data); render(); scheduleFlush();
      return;
    }
    if (change.type === 'blockAdd' || change.type === 'blockDel') {
      const addIdx = p.findIndex((c) => c.type === 'blockAdd' && c.id === change.id);
      if (change.type === 'blockDel' && addIdx >= 0) {
        // Never reached the sheet: drop the add and its edits instead of sending a delete.
        state.pending = p.filter((c) => c.id !== change.id);
      } else {
        if (change.type === 'blockDel') state.pending = p.filter((c) => !(c.type === 'block' && c.id === change.id));
        state.pending.push(JSON.parse(JSON.stringify(change)));
      }
      applyLocal(change); save(LS.pending, state.pending); save(LS.data, state.data); render(); scheduleFlush();
      return;
    }
    if (change.type === 'block') {
      const add = p.find((c) => c.type === 'blockAdd' && c.id === change.id);
      if (add) { Object.assign(add.fields, change.fields); applyLocal(change); save(LS.pending, p); save(LS.data, state.data); render(); scheduleFlush(); return; }
    }
    const same = p.find((c) => c.type === change.type &&
      ((c.type === 'block' && c.id === change.id) ||
       (c.type === 'priority' && c.index === change.index && c.date === change.date) ||
       (c.type === 'reflection' && c.key === change.key && c.date === change.date) ||
       c.type === 'date'));
    const moveAfter = same && change.type === 'block' && p.some((c, i) => c.type === 'move' && c.id === change.id && i > p.indexOf(same));
    if (moveAfter) p.push(JSON.parse(JSON.stringify(change))); // keep order: an edit after a move must come after it
    else if (same && change.type === 'block') Object.assign(same.fields, change.fields);
    else if (same) Object.assign(same, change);
    else p.push(JSON.parse(JSON.stringify(change)));
    applyLocal(change);
    save(LS.pending, p);
    save(LS.data, state.data);
    render();
    scheduleFlush();
  }
  function applyLocal(c, d = state.data) {
    if (!d) return;
    if (c.type === 'block') {
      const b = d.blocks.find((x) => x.id === c.id);
      if (!b) return;
      Object.assign(b, c.fields);
      if ('start' in c.fields || 'end' in c.fields) { b.minutes = durMin(b.start, b.end); sortBlocks(d.blocks); }
      b.alignment = alignment(b);
    } else if (c.type === 'blockAdd') {
      if (c.date && c.date !== d.date) return;
      if (d.blocks.some((x) => x.id === c.id)) return;
      const b = Object.assign({ id: c.id, category: '', planned: '', actual: '', status: '', reason: '', notes: '' }, c.fields);
      b.minutes = durMin(b.start, b.end); b.alignment = alignment(b);
      d.blocks.push(b); sortBlocks(d.blocks);
    } else if (c.type === 'blockDel') {
      d.blocks = d.blocks.filter((x) => x.id !== c.id);
    } else if (c.type === 'dayClear') {
      if (c.date !== d.date) return;
      d.blocks = []; d.priorities = [0, 1, 2].map(() => ({ text: '', done: false })); d.reflection = {};
    } else if (c.type === 'move') {
      const b = d.blocks.find((x) => x.id === c.id);
      if (b) { b.status = 'Moved'; b.notes = ((b.notes || '').replace(/(?: · )?Moved to [^·]*/g, '').trim() + (b.notes ? ' · ' : '') + 'Moved to ' + fmtDate(c.toDate) + ', ' + c.toStart).replace(/^ · /, ''); b.alignment = alignment(b); }
    } else if (c.type === 'priority') {
      if (c.date && c.date !== d.date) return;
      const p = d.priorities && d.priorities[c.index];
      if (!p) return;
      if ('done' in c) p.done = c.done;
      if ('text' in c) p.text = c.text;
    } else if (c.type === 'reflection') {
      if (c.date && c.date !== d.date) return;
      d.reflection = d.reflection || {};
      d.reflection[c.key] = c.value;
    } else if (c.type === 'date') {
      d.date = c.value;
    } else if (c.type === 'category') {
      d.options = d.options || {};
      const key = CAT_KEY[c.scope];
      let arr = (Array.isArray(d.options[key]) && d.options[key].length ? d.options[key] : catFallback(c.scope)).filter((x) => x !== c.value);
      if (c.op === 'add') arr = arr.concat([c.value]);
      d.options[key] = arr;
    } else if ((c.type === 'list' || c.type === 'listClear') && d.lists && d.lists[c.list]) {
      const arr = d.lists[c.list];
      const i = arr.findIndex((x) => x.row === c.row);
      if (c.type === 'listClear') { if (i >= 0) arr.splice(i, 1); }
      else if (i >= 0) Object.assign(arr[i], c.fields);
      else arr.push(Object.assign({ row: c.row }, c.fields));
    }
  }
  let flushTimer = null;
  function scheduleFlush(ms = 700) {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, ms);
    setStatus();
  }
  async function flush() {
    if (isDemo()) { state.pending = []; save(LS.pending, []); setStatus(); return; }
    if (state.sending) { scheduleFlush(1000); return; }
    if (!state.pending.length) return;
    if (!navigator.onLine) { setStatus(); return; }
    // Take the queue; edits made while the request is in flight go into a fresh queue.
    const sending = state.pending;
    state.pending = [];
    state.sending = true; setStatus();
    try {
      state.writes = (state.writes || 0) + 1;
      const view = state.data && state.data.date;
      const { data } = await api('update', { changes: sending, view });
      state.lastError = '';
      if (state.data && data.date === state.data.date) { // still on the same day: take the sheet's copy
        state.pending.forEach((c) => applyLocal(c, data));
        state.data = data; save(LS.data, data); render();
      }
      save(LS.pending, state.pending);
      if (sending.some((c) => c.type === 'move')) preloadDays(true); // the target day changed too
    } catch (e) {
      state.pending = sending.concat(state.pending); // retry later, in original order
      save(LS.pending, state.pending);
      state.lastError = e.message;
      scheduleFlush(15000);
    } finally {
      state.sending = false; setStatus();
      if (state.pending.length && !state.lastError) scheduleFlush(300);
    }
  }
  // Reads the open day from the sheet in the background. Never blocks the screen.
  async function refresh({ quiet = false } = {}) {
    if (isDemo()) {
      if (!state.data) { state.data = demoData(); save(LS.data, state.data); }
      render(); setStatus(); return;
    }
    if (state.pending.length) { await flush(); if (state.pending.length) return; }
    if (!navigator.onLine) { setStatus(); return; }
    state.reading = (state.reading || 0) + 1; setStatus();
    try {
      const writesBefore = state.writes || 0;
      const want = state.data && state.data.date;
      let { data } = await api('get', want ? { date: want } : {});
      // A script older than 2.3 ignores the date: move its active day instead.
      if (want && data.date !== want) ({ data } = await api('switchDay', { date: want }));
      // Ignore a read that started before an edit was sent, or after the user moved to another day.
      if (!state.pending.length && (state.writes || 0) === writesBefore && (!state.data || data.date === state.data.date || !want)) {
        state.data = data; save(LS.data, data); render();
      }
      state.lastError = '';
      preloadDays();
    } catch (e) {
      state.lastError = e.message;
      if (!quiet) toast('Sync failed: ' + e.message);
    } finally {
      state.reading--; setStatus();
    }
  }
  // Loads two weeks either side of today in one call, so moving between days needs no waiting.
  let lastPreload = 0;
  async function preloadDays(force = false) {
    if (isDemo() || !navigator.onLine || (!force && Date.now() - lastPreload < 5 * 60000)) return;
    lastPreload = Date.now();
    const shift = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const from = shift(-14), to = shift(14);
    try {
      const { days } = await api('days', { from, to });
      const store = JSON.parse(localStorage.getItem(LS.days) || '{}');
      const now = Date.now();
      for (let d = from; d <= to; d = (() => { const m = d.split('-').map(Number); const x = new Date(Date.UTC(m[0], m[1] - 1, m[2] + 1)); return x.toISOString().slice(0, 10); })()) {
        if (state.data && d === state.data.date) continue; // the open day is kept fresh by refresh()
        const v = days[d] || { blocks: [] };
        store[d] = { blocks: v.blocks || [], priorities: v.priorities || null, reflection: v.reflection || null, at: now };
      }
      localStorage.setItem(LS.days, JSON.stringify(store));
    } catch { lastPreload = 0; /* older script without "days": fine, days load one by one */ }
  }

  /* ---------- Rendering ---------- */
  function setStatus() {
    const el = $('#syncStatus');
    $('#syncBtn').classList.toggle('spin', !!(state.syncing || state.sending || state.reading > 0));
    el.className = 'sync-status';
    if (isDemo()) { el.textContent = 'Demo mode – connect your sheet in Settings'; el.classList.add('warn'); return; }
    if (state.opening) { el.textContent = 'Loading this day…'; return; }
    if (state.syncing) { el.textContent = 'Syncing…'; return; }
    if (!navigator.onLine) { el.textContent = `Offline${state.pending.length ? ` · ${state.pending.length} change(s) waiting` : ''}`; el.classList.add('warn'); return; }
    if (state.lastError) { el.textContent = `Not synced: ${state.lastError}`; el.classList.add('bad'); return; }
    if (state.pending.length || state.sending) { el.textContent = 'Saved on phone · syncing…'; return; }
    const t = state.data?.updatedAt ? new Date(state.data.updatedAt) : null;
    el.textContent = t ? `Synced ${t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '';
  }
  function fmtDate(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || '');
    if (!m) return ymd || 'No date';
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  const todayYmd = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const pendingFor = (id) => state.pending.some((c) => (c.type === 'block' || c.type === 'blockAdd') && c.id === id);

  function render() {
    const d = state.data;
    if (!d) return;
    $('#dateLabel').textContent = fmtDate(d.date);
    const m = metrics(d);
    $('#kpiAdherence').textContent = (m.adherence * 100).toFixed(1) + '%';
    $('#kpiBar').style.width = (m.adherence * 100).toFixed(1) + '%';
    $('#kpiFocus').textContent = m.avg ? m.avg.toFixed(1) : '–';
    $('#kpiFocus').closest('.kpi').hidden = !hasFocus();
    $('.kpis').classList.toggle('no-focus', !hasFocus());
    $('#kpiDeep').textContent = fmtHrs(m.deep * 60) + ' h';
    $('#kpiSwadhyay').textContent = fmtHrs((m.swadhyay || 0) * 60) + ' h';
    $('#clearDayBtn').hidden = isDemo() || !(d.blocks.length || (d.priorities || []).some((p) => p.text || p.done) || Object.values(d.reflection || {}).some(Boolean));
    $('#kpiDone').textContent = `${m.done} / ${m.logged}`;

    renderPriorities(d);
    renderTimeline(d);
    renderReflection(d);
    renderStats(d);
    renderLists();
  }

  function renderPriorities(d) {
    const ul = $('#priorities');
    const active = document.activeElement;
    if (ul.contains(active) && active.type === 'text') { // don't clobber text while typing
      d.priorities.forEach((p, i) => { const li = ul.children[i]; if (li) { li.classList.toggle('done', p.done); li.querySelector('input[type=checkbox]').checked = p.done; } });
      return;
    }
    ul.innerHTML = d.priorities.map((p, i) => `
      <li class="priority ${p.done ? 'done' : ''}">
        <input type="checkbox" data-i="${i}" ${p.done ? 'checked' : ''} aria-label="Priority ${i + 1} done">
        <input type="text" data-i="${i}" value="${esc(p.text)}" placeholder="Priority ${i + 1}" aria-label="Priority ${i + 1}">
      </li>`).join('');
  }

  function currentBlockId(d) {
    if (d.date !== todayYmd()) return null;
    const n = new Date(), now = n.getHours() * 60 + n.getMinutes();
    const b = d.blocks.find((x) => { const st = toMin(x.start), len = blockMin(x); if (st == null) return false; const off = (now - st + 1440) % 1440; return off < len; });
    return b ? b.id : null;
  }

  function renderTimeline(d) {
    const now = currentBlockId(d);
    const list = d.blocks.filter((b) => {
      if (state.filter === 'open') return !b.status;
      if (state.filter === 'awake') return b.status !== NOT_COUNTED;
      return true;
    });
    if (!d.blocks.length) {
      $('#timeline').innerHTML = `<li class="card empty-day"><p><b>No plan for this day yet.</b></p>
        <p class="muted small">${d.routineCount ? 'Fill it from your Routine tab, or add blocks one by one.' : 'Add your Routine in the sheet\'s Routine tab to fill days automatically, or add blocks here.'}</p>
        <div class="row-btns">${d.routineCount || isDemo() ? '<button class="btn primary" type="button" id="fillRoutineBtn">Fill from routine</button>' : ''}<button class="btn ghost" type="button" id="addBlockBtn">Add a block</button></div></li>`;
      return;
    }
    $('#timeline').innerHTML = list.length ? list.map((b) => {
      const pill = b.status ? `<span class="pill ${STATUS_CLASS(b.status)}">${esc(STATUS_LABEL[b.status] || b.status)}</span>` : '<span class="pill empty">Log</span>';
      const isNow = b.id === now;
      return `<li><button class="block ${CAT_CLASS[b.category] || 'cat-other'} ${isNow ? 'now' : ''} ${b.status === NOT_COUNTED ? 'nc' : ''}" data-id="${esc(b.id)}" ${isNow ? 'id="nowBlock"' : ''}>
        <span class="block-time">${esc(b.start || '–')}<small>${esc(b.end || '')}</small></span>
        <span class="block-body">
          <span class="block-cat">${esc(b.category || 'Uncategorised')} · ${esc(fmtDur(blockMin(b)))}${pendingFor(b.id) ? '<span class="pending-dot" title="Not synced yet"></span>' : ''}</span>
          <div class="block-plan">${esc(b.planned || '—')}</div>
          ${b.actual && b.actual !== b.planned ? `<div class="block-actual">Did: ${esc(b.actual)}</div>` : ''}
          ${b.actualStart && b.actualEnd && (b.actualStart !== b.start || b.actualEnd !== b.end) ? `<div class="block-actual">Actual time: ${esc(b.actualStart)} – ${esc(b.actualEnd)}</div>` : ''}
          ${b.reason ? `<div class="block-actual">Why: ${esc(b.reason)}</div>` : ''}
        </span>
        <span class="block-side">${pill}</span>
      </button></li>`;
    }).join('') : '<li class="card muted">Nothing here, every block is logged.</li>';

    if (!state.scrolledToNow && now) {
      state.scrolledToNow = true;
      requestAnimationFrame(() => $('#nowBlock')?.scrollIntoView({ block: 'center' }));
    }
  }

  function renderReflection(d) {
    const f = $('#reflectForm');
    ['win', 'distraction', 'gap', 'fix'].forEach((k) => {
      const el = f.elements[k];
      if (document.activeElement !== el) el.value = d.reflection[k] || '';
    });
    const energy = parseInt(d.reflection.energy, 10);
    $$('#energySeg button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === energy));
  }

  function renderStats(d) {
    const cats = blockCats().slice();
    d.blocks.forEach((b) => { if (b.category && !cats.includes(b.category)) cats.push(b.category); });
    const planOf = (c) => d.blocks.filter((b) => b.category === c).reduce((a, b) => a + blockMin(b), 0);
    const doneOf = (c) => d.blocks.filter((b) => b.category === c && STATUS_WEIGHT[b.status] === 1).reduce((a, b) => a + blockMin(b), 0);
    const used = cats.filter((c) => planOf(c) > 0);
    const max = Math.max(1, ...used.map(planOf));
    let tp = 0, td = 0;
    const rows = used.map((c) => {
      const planned = planOf(c), done = doneOf(c);
      tp += planned; td += done;
      return `<div class="stat-row ${CAT_CLASS[c] || 'cat-other'}"><span class="name">${esc(c)}</span>
        <div class="stack"><div class="planned" style="width:${planned / max * 100}%"></div><div class="done" style="width:${done / max * 100}%"></div></div>
        <span class="val">${fmtHrs(done)}/${fmtHrs(planned)}h</span></div>`;
    }).join('');
    $('#catStats').innerHTML = (rows || '<p class="muted small">No blocks yet.</p>') + `<div class="stat-row"><span class="name">Total</span><span></span><span class="val"><b>${fmtHrs(td)}/${fmtHrs(tp)}h</b></span></div>
      <div class="legend"><span><i></i>Done</span><span><i class="light"></i>Planned</span></div>`;

    const colors = { Done: 'var(--ok)', Partly: 'var(--half)', Partially: 'var(--quarter)', Missed: 'var(--bad)', Moved: 'var(--move)', 'Not Counted': 'var(--muted)' };
    const sts = blockStatuses().slice();
    d.blocks.forEach((b) => { if (b.status && !sts.includes(b.status)) sts.push(b.status); });
    const hrsOf = (s) => d.blocks.filter((b) => b.status === s).reduce((a, b) => a + blockMin(b), 0);
    const smax = Math.max(1, ...sts.map(hrsOf));
    $('#statusStats').innerHTML = sts.map((s) => {
      const n = hrsOf(s);
      return `<div class="stat-row" style="--cat:${colors[s] || 'var(--brand)'}"><span class="name">${esc(STATUS_LABEL[s] || s)}</span>
        <div class="stack"><div class="done" style="width:${n / smax * 100}%"></div></div><span class="val">${fmtHrs(n)} h</span></div>`;
    }).join('');
  }

  /* ---------- Switching days ---------- */
  // Opens another day at once from the copy on this phone, then checks the sheet in the background.
  async function openDay(ymd) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '') || (state.data && ymd === state.data.date)) return;
    if (isDemo()) { const d = demoData(); d.date = ymd; d.blocks.forEach((b) => { b.status = b.status === NOT_COUNTED ? b.status : ''; b.actual = ''; b.reason = ''; }); state.data = d; save(LS.data, d); render(); toast('Opened ' + fmtDate(ymd) + ' (demo)'); return; }
    const hit = cachedDay(ymd);
    const blankTop3 = [0, 1, 2].map(() => ({ text: '', done: false }));
    state.data = Object.assign({}, state.data, {
      date: ymd,
      blocks: hit ? hit.blocks : [],
      priorities: (hit && hit.priorities) || blankTop3,
      reflection: (hit && hit.reflection) || {},
    });
    // Edits waiting for this day are shown on top of the stored copy.
    state.pending.forEach((c) => applyLocal(c, state.data));
    state.opening = !hit;
    render(); setStatus();
    if ($('#view-calendar').classList.contains('active')) renderCalendar();
    if (!navigator.onLine) { state.opening = false; setStatus(); return; }
    try { await refresh({ quiet: !!hit }); }
    finally { state.opening = false; setStatus(); }
  }

  async function fillFromRoutine() {
    if (isDemo()) { const d = demoData(); d.date = state.data.date; state.data = d; save(LS.data, d); render(); return; }
    if (!navigator.onLine) { toast('Go online to fill the day'); return; }
    try {
      if (state.pending.length) await flush();
      state.syncing = true; setStatus();
      state.writes = (state.writes || 0) + 1;
      const { data } = await api('buildDay', { date: state.data.date });
      state.data = data; state.lastError = ''; save(LS.data, data); render();
      toast(data.blocks.length ? 'Filled from your routine' : 'Your Routine has nothing for this weekday');
    } catch (e) { toast('Could not fill the day: ' + e.message); }
    finally { state.syncing = false; setStatus(); }
  }

  /* ---------- Calendar: monthly & yearly rollups ---------- */
  const cal = { mode: 'month', y: null, m: null, days: null, old: false };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const ymdOf = (y, m, d) => y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  function calDays() {
    const map = {};
    (cal.days || []).forEach((h) => { map[h.date] = h.b.map(([category, status, minutes]) => ({ category, status, minutes: minutes || 60, start: minutes ? 'x' : '' })); });
    if (state.data && /^\d{4}-\d{2}-\d{2}$/.test(state.data.date || '')) map[state.data.date] = state.data.blocks;
    const out = {};
    Object.keys(map).forEach((k) => { const blocks = map[k]; const m = metrics({ blocks }); out[k] = Object.assign(m, { blocks }); });
    return out;
  }
  async function openCalendar() {
    if (cal.y == null) { const b = baseYmd(); cal.y = +b.slice(0, 4); cal.m = +b.slice(5, 7) - 1; }
    renderCalendar();
    if (isDemo()) return;
    try {
      const { history } = await api('history');
      cal.old = Array.isArray(history) && history.length > 0 && !history[0].b;
      cal.days = cal.old ? [] : history;
      renderCalendar();
    } catch (e) { toast('Could not load history: ' + e.message); }
  }
  function periodSummary(list) {
    const logged = list.filter((x) => x.logged);
    const adh = logged.length ? logged.reduce((a, x) => a + x.adherence, 0) / logged.length : 0;
    const deep = Math.round(list.reduce((a, x) => a + x.deep, 0) * 10) / 10;
    const done = Math.round(list.reduce((a, x) => a + (x.doneMin || 0), 0) / 6) / 10;
    return { days: logged.length, adh, deep, done };
  }
  function calKpis(sum) {
    return '<div class="cal-kpis">' +
      '<div><small>Days logged</small><b>' + sum.days + '</b></div>' +
      '<div><small>Adherence</small><b>' + (sum.days ? Math.round(sum.adh * 100) + '%' : '–') + '</b></div>' +
      '<div><small>Deep work</small><b>' + sum.deep + 'h</b></div>' +
      '<div><small>Completed</small><b>' + sum.done + 'h</b></div></div>';
  }
  const tint = (adh) => 'color-mix(in srgb, var(--brand) ' + Math.round(12 + adh * 50) + '%, var(--card))';
  function renderCalendar() {
    const days = calDays(), active = state.data && state.data.date, today = todayYmd();
    setSeg('#calModeSeg', cal.mode);
    let html = '', inPeriod = [];
    if (cal.old) html += '<div class="card muted small" style="margin-bottom:10px">Update the sheet script (PlanTracker.gs) to keep a history of each day. Until then only the open day shows.</div>';
    if (cal.mode === 'month') {
      $('#calTitle').textContent = MONTHS[cal.m] + ' ' + cal.y;
      const n = new Date(cal.y, cal.m + 1, 0).getDate();
      const lead = (new Date(cal.y, cal.m, 1).getDay() + 6) % 7;
      for (let d = 1; d <= n; d++) { const k = ymdOf(cal.y, cal.m, d); if (days[k]) inPeriod.push(days[k]); }
      html += calKpis(periodSummary(inPeriod));
      html += '<div class="card"><div class="cal-grid">' + ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((w) => '<span class="cal-wd">' + w + '</span>').join('');
      for (let i = 0; i < lead; i++) html += '<span></span>';
      for (let d = 1; d <= n; d++) {
        const k = ymdOf(cal.y, cal.m, d), x = days[k];
        const cls = ['cal-day', x && x.logged ? 'logged' : '', k === active ? 'active' : '', k === today ? 'today' : ''].join(' ');
        html += '<button class="' + cls + '" data-ymd="' + k + '"' + (x && x.logged ? ' style="background:' + tint(x.adherence) + '"' : '') + '>' +
          '<span class="cal-num">' + d + '</span>' + (x && x.logged ? '<span class="cal-pct">' + Math.round(x.adherence * 100) + '%</span>' : '') + '</button>';
      }
      html += '</div><p class="muted small cal-hint">Tap a day to open it. A day with no blocks yet is filled from your Routine.</p></div>';
    } else {
      $('#calTitle').textContent = String(cal.y);
      Object.keys(days).forEach((k) => { if (+k.slice(0, 4) === cal.y) inPeriod.push(days[k]); });
      html += calKpis(periodSummary(inPeriod));
      html += '<div class="cal-year">' + MONTHS.map((name, m) => {
        const list = Object.keys(days).filter((k) => +k.slice(0, 4) === cal.y && +k.slice(5, 7) - 1 === m).map((k) => days[k]);
        const sm = periodSummary(list);
        const isActive = active && +active.slice(0, 4) === cal.y && +active.slice(5, 7) - 1 === m;
        return '<button class="cal-month' + (isActive ? ' active' : '') + '" data-month="' + m + '">' +
          '<span class="cm-name">' + name.slice(0, 3) + (isActive ? '<i class="cm-dot"></i>' : '') + '</span>' +
          (sm.days ? '<span class="cm-pct">' + Math.round(sm.adh * 100) + '%</span><span class="bar"><span class="bar-fill" style="width:' + Math.round(sm.adh * 100) + '%"></span></span>' +
            '<span class="cm-meta">' + sm.days + ' day' + (sm.days > 1 ? 's' : '') + ' · ' + sm.deep + 'h deep</span>'
            : '<span class="cm-meta">No logged days</span>') + '</button>';
      }).join('') + '</div>';
    }
    $('#calBody').innerHTML = html;
    // Category hours for the period
    const cats = blockCats().slice();
    inPeriod.forEach((x) => x.blocks.forEach((b) => { if (b.category && !cats.includes(b.category)) cats.push(b.category); }));
    const rows = cats.map((c) => {
      let planned = 0, done = 0;
      inPeriod.forEach((x) => x.blocks.forEach((b) => { if (b.category === c) { planned += blockMin(b); if (STATUS_WEIGHT[b.status] === 1) done += blockMin(b); } }));
      return { c, planned: Math.round(planned / 6) / 10, done: Math.round(done / 6) / 10 };
    }).filter((r) => r.planned);
    const max = Math.max(1, ...rows.map((r) => r.planned));
    $('#calCatTitle').textContent = 'Category hours · ' + (cal.mode === 'month' ? MONTHS[cal.m] : cal.y);
    $('#calCats').innerHTML = rows.length ? rows.map((r) => '<div class="stat-row ' + (CAT_CLASS[r.c] || 'cat-other') + '"><span class="name">' + esc(r.c) + '</span>' +
      '<div class="stack"><div class="planned" style="width:' + (r.planned / max * 100) + '%"></div><div class="done" style="width:' + (r.done / max * 100) + '%"></div></div>' +
      '<span class="val">' + r.done + '/' + r.planned + 'h</span></div>').join('') + '<div class="legend"><span><i></i>Done</span><span><i class="light"></i>Planned</span></div>'
      : '<p class="muted small">No days in this period yet.</p>';
  }
  function bindCalendar() {
    $$('#calModeSeg button').forEach((b) => b.addEventListener('click', () => { cal.mode = b.dataset.v; renderCalendar(); }));
    const step = (dir) => {
      if (cal.mode === 'year') cal.y += dir;
      else { cal.m += dir; if (cal.m < 0) { cal.m = 11; cal.y--; } if (cal.m > 11) { cal.m = 0; cal.y++; } }
      renderCalendar();
    };
    $('#calPrev').addEventListener('click', () => step(-1));
    $('#calNext').addEventListener('click', () => step(1));
    $('#calBody').addEventListener('click', (e) => {
      const day = e.target.closest('[data-ymd]');
      if (day) { const k = day.dataset.ymd; if (state.data && k === state.data.date) showView('today'); else openDay(k).then(() => showView('today')); return; }
      const mo = e.target.closest('[data-month]');
      if (mo) { cal.mode = 'month'; cal.m = Number(mo.dataset.month); renderCalendar(); window.scrollTo({ top: 0 }); }
    });
  }

  async function loadHistory() {
    const el = $('#historyStats');
    if (isDemo()) return;
    try {
      const { history } = await api('history');
      if (!history || !history.length || !history[0].b) return;
      el.innerHTML = history.slice(-30).reverse().map((h) => {
        const m = metrics({ blocks: h.b.map(([category, status, minutes]) => ({ category, status, minutes: minutes || 60 })) });
        return `<div class="hist-row"><span>${esc(fmtDate(h.date).replace(/, \d{4}$/, ''))}</span>
          <div class="bar" style="margin:0"><div class="bar-fill" style="width:${m.adherence * 100}%"></div></div>
          <span class="val muted" style="text-align:right">${m.logged ? Math.round(m.adherence * 100) + '%' : '–'}</span></div>`;
      }).join('') + '<div class="legend"><span>Adherence % by minutes, last 30 days</span></div>';
    } catch (e) { /* keep placeholder */ }
  }

  /* ---------- Block editor ---------- */
  // id = an existing block, or null for a new one.
  function openEditor(id) {
    const d = state.data;
    let b = id ? d.blocks.find((x) => x.id === id) : null;
    if (id && !b) return;
    if (!b) {
      // New block: start where the last block before "now" ends, else at the next full hour.
      const n = new Date(), nowMin = d.date === todayYmd() ? n.getHours() * 60 : 9 * 60;
      const ends = d.blocks.map((x) => toMin(x.end)).filter((x) => x != null && x <= nowMin + 60 && x >= nowMin - 180);
      const st = ends.length ? Math.max(...ends) : nowMin;
      b = { start: fromMin(st), end: fromMin(st + 60), category: '', planned: '', actual: '', status: '', reason: '', notes: '' };
    }
    state.editing = id || 'new';
    const f = $('#blockForm');
    $('#blockCatBox').innerHTML = catBoxHTML('block', b.category || '');
    f.elements.start.value = b.start || '';
    f.elements.end.value = b.end || '';
    f.elements.actualStart.value = b.actualStart || '';
    f.elements.actualEnd.value = b.actualEnd || '';
    f.elements.planned.value = b.planned || '';
    f.elements.actual.value = b.actual || '';
    f.elements.notes.value = b.notes || '';
    setStatusUI(b.status || '');
    const mv = /Moved to \w{3} (\d{1,2}) (\w{3}), (\d{2}:\d{2})/.exec(b.notes || '');
    f.elements.moveDate.value = '';
    f.elements.moveTime.value = mv ? mv[3] : (b.start || '');
    moveDirty = false;
    editorOrig = { status: b.status || '' };
    $('#blockDelete').hidden = !id;
    updateEditorTime();
    updateReasonVisibility();
    $('#sheetBackdrop').hidden = false; $('#blockSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    if (!id) setTimeout(() => f.elements.planned.focus(), 50);
  }
  function updateEditorTime() {
    const f = $('#blockForm'), st = f.elements.start.value, en = f.elements.end.value;
    const m = durMin(st, en);
    $('#sheetTitle').textContent = state.editing === 'new' ? 'New block' : (st && en ? st + ' – ' + en : 'Block');
    $('#durLabel').textContent = st && en ? fmtDur(m) + (toMin(en) < toMin(st) ? ' (ends next day)' : '') : '';
  }
  function updateReasonVisibility() {
    const st = editorStatus;
    $('#actualLabel').firstChild.textContent = NEEDS_REASON.includes(st) ? 'What did you actually do?' : 'Actual (only if different from plan)';
  }
  // Status: a line from Missed (0%) to Done (100%), plus a "Not counted" switch that hides the line.
  let editorStatus = '', moveDirty = false, editorOrig = {};
  function setStatusUI(st) {
    editorStatus = st || '';
    const nc = editorStatus === NOT_COUNTED, moved = editorStatus === 'Moved';
    $('#ncToggle').checked = nc;
    $('#movedBtn').classList.toggle('on', moved); $('#movedBtn').setAttribute('aria-pressed', moved);
    $('#statusLine').hidden = nc || moved;
    $('#moveBox').hidden = !moved;
    if (moved && !$('#blockForm').elements.moveDate.value) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(state.data.date);
      $('#blockForm').elements.moveDate.value = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1)).toISOString().slice(0, 10);
    }
    $$('#statusLine button').forEach((x) => x.classList.toggle('on', x.dataset.v === editorStatus));
    const pos = LINE_POS[editorStatus];
    $('#slFill').style.width = (pos == null ? 0 : pos) + '%';
    $('#statusLine').classList.toggle('empty', pos == null);
    $('#statusLabel').textContent = nc || moved ? '' : pos != null ? '· ' + (STATUS_LABEL[editorStatus] || editorStatus) + ' (' + Math.round((STATUS_WEIGHT[editorStatus] || 0) * 100) + '%)' : editorStatus ? '· ' + (STATUS_LABEL[editorStatus] || editorStatus) : '· not logged yet';
    $('#statusLine').setAttribute('aria-valuetext', editorStatus || 'not logged');
    updateReasonVisibility();
  }
  function statusAtX(clientX) {
    const r = $('#statusLine .sl-track').getBoundingClientRect();
    const pct = Math.min(100, Math.max(0, (clientX - r.left) / r.width * 100));
    let best = 'Missed', bd = 1e9;
    Object.entries(LINE_POS).forEach(([k, v]) => { const dd = Math.abs(v - pct); if (dd < bd) { bd = dd; best = k; } });
    return best;
  }
  /** "930" -> "09:30", "9" -> "09:00", "9.30 pm" -> "21:30". Returns '' if it isn't a time. */
  function normTime(v) {
    const m = /^\s*(\d{1,2})(?:[:.\s]?(\d{2}))?\s*([ap]m?)?\s*$/i.exec(String(v || ''));
    if (!m) return '';
    let h = +m[1]; const mi = m[2] ? +m[2] : 0; const ap = (m[3] || '').toLowerCase();
    if (ap.startsWith('p') && h < 12) h += 12;
    if (ap.startsWith('a') && h === 12) h = 0;
    if (h > 24 || mi > 59) return '';
    return String(h % 24).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
  }
  function closeEditor() {
    state.editing = null;
    $('#sheetBackdrop').hidden = true; $('#blockSheet').hidden = true;
    document.body.style.overflow = '';
  }
  function setSeg(sel, v) { $$(sel + ' button').forEach((b) => b.classList.toggle('on', b.dataset.v === v)); }
  function segValue(sel) { return $(sel + ' button.on')?.dataset.v || ''; }

  /* ---------- Views ---------- */
  function showView(name) {
    exitSel();
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
    const tab = ['reflect', 'stats', 'settings', 'calendar'].includes(name) ? 'more' : name;
    $('.eyebrow').textContent = { today: 'Plan vs. actual', agenda: 'Agenda', notes: 'Notes', calendar: 'Calendar' }[name] || 'Plan Tracker';
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === tab));
    const fabList = { today: 'block', agenda: 'agenda', notes: 'note' }[name];
    $('#fab').hidden = !fabList || (fabList === 'block' ? false : fabList === 'agenda' ? !(listItems('todo') || listItems('date')) : !listItems(fabList));
    if (fabList) $('#fab').dataset.list = fabList;
    if (name === 'stats') loadHistory();
    if (name === 'calendar') openCalendar();
    if (name === 'settings') loadFontPreviews();
    window.scrollTo({ top: 0 });
  }

  let toastTimer;
  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  /* ---------- Events ---------- */
  function bind() {
    $$('.tab').forEach((t) => t.addEventListener('click', () => showView(t.dataset.view)));
    $('#syncBtn').addEventListener('click', () => refresh());

    // Date change from the top bar
    const picker = document.createElement('input');
    picker.type = 'date'; picker.style.cssText = 'position:fixed;opacity:0;pointer-events:none;top:0;left:0';
    document.body.appendChild(picker);
    // Previous / next day arrows (several quick taps jump several days, then load once)
    let stepTarget = null, stepTimer = null;
    const stepDay = (delta) => {
      const base = stepTarget || state.data?.date || todayYmd();
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(base); if (!m) return;
      const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + delta));
      stepTarget = d.toISOString().slice(0, 10);
      $('#dateLabel').textContent = fmtDate(stepTarget);
      clearTimeout(stepTimer);
      stepTimer = setTimeout(() => { const t = stepTarget; stepTarget = null; openDay(t); }, 350);
    };
    $('#prevDayBtn').addEventListener('click', () => stepDay(-1));
    $('#nextDayBtn').addEventListener('click', () => stepDay(1));
    $('#prevDayHint').addEventListener('click', () => {
      picker.value = state.data?.date || todayYmd();
      if (picker.showPicker) picker.showPicker(); else picker.click();
    });
    picker.addEventListener('change', () => { if (picker.value) openDay(picker.value); });

    $$('#filterChips .chip').forEach((c) => c.addEventListener('click', () => {
      state.filter = c.dataset.filter;
      $$('#filterChips .chip').forEach((x) => x.classList.toggle('active', x === c));
      renderTimeline(state.data);
    }));

    $('#timeline').addEventListener('click', (e) => {
      const btn = e.target.closest('.block'); if (btn) { openEditor(btn.dataset.id); return; }
      if (e.target.id === 'addBlockBtn') openEditor(null);
      if (e.target.id === 'fillRoutineBtn') fillFromRoutine();
    });

    // Priorities
    $('#priorities').addEventListener('change', (e) => {
      const i = Number(e.target.dataset.i);
      if (e.target.type === 'checkbox') queue({ type: 'priority', index: i, done: e.target.checked, date: state.data.date });
    });
    let prTimer;
    $('#priorities').addEventListener('input', (e) => {
      if (e.target.type !== 'text') return;
      const i = Number(e.target.dataset.i), v = e.target.value;
      clearTimeout(prTimer); prTimer = setTimeout(() => queue({ type: 'priority', index: i, text: v, date: state.data.date }), 500);
    });

    // Editor
    $('#movedBtn').addEventListener('click', () => { setStatusUI(editorStatus === 'Moved' ? '' : 'Moved'); if (editorStatus === 'Moved') moveDirty = true; });
    ['moveDate', 'moveTime'].forEach((k) => $('#blockForm').elements[k].addEventListener('input', () => { moveDirty = true; }));
    // Status line: tap a point or slide along it
    const line = $('#statusLine');
    let dragging = false;
    line.addEventListener('pointerdown', (e) => {
      dragging = true; line.setPointerCapture(e.pointerId);
      const st = statusAtX(e.clientX);
      line.dataset.down = st === editorStatus ? 'same' : '';
      setStatusUI(st);
    });
    line.addEventListener('pointermove', (e) => { if (dragging) { const st = statusAtX(e.clientX); if (st !== editorStatus) { line.dataset.down = ''; setStatusUI(st); } } });
    line.addEventListener('pointerup', () => { dragging = false; });
    line.addEventListener('click', (e) => e.preventDefault());
    line.addEventListener('keydown', (e) => {
      const order = ['Missed', 'Partially', 'Partly', 'Done'];
      const i = order.indexOf(editorStatus);
      if (e.key === 'ArrowRight') { e.preventDefault(); setStatusUI(order[Math.min(order.length - 1, i + 1)]); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); setStatusUI(order[Math.max(0, i < 0 ? 0 : i - 1)]); }
    });
    $('#ncToggle').addEventListener('change', (e) => setStatusUI(e.target.checked ? NOT_COUNTED : ''));
    // Times: type digits, the colon is added for you ("0930" -> "09:30")
    ['start', 'end', 'actualStart', 'actualEnd', 'moveTime'].forEach((k) => {
      const el = $('#blockForm').elements[k];
      el.addEventListener('input', () => {
        if (/^[\d:]*$/.test(el.value)) {
          const dgt = el.value.replace(/\D/g, '').slice(0, 4);
          el.value = dgt.length >= 3 ? dgt.slice(0, dgt.length - 2) + ':' + dgt.slice(-2) : dgt;
        }
        updateEditorTime();
      });
      el.addEventListener('blur', () => { const t = normTime(el.value); if (t) el.value = t; updateEditorTime(); });
      el.addEventListener('focus', () => el.select());
    });
    $('#samePlanTime').addEventListener('click', () => {
      const f = $('#blockForm'); f.elements.actualStart.value = f.elements.start.value; f.elements.actualEnd.value = f.elements.end.value;
    });
    $('#copyPlanBtn').addEventListener('click', () => {
      const f = $('#blockForm'); f.elements.actual.value = ''; setStatusUI('Done');
    });
    $('#blockDelete').addEventListener('click', () => {
      const id = state.editing; if (!id || id === 'new') return;
      if (!confirm('Delete this block?')) return;
      closeEditor(); queue({ type: 'blockDel', id }); toast('Block deleted');
    });
    $('#blockForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = state.editing; if (id == null) return;
      const f = e.target;
      const start = normTime(f.elements.start.value), end = normTime(f.elements.end.value);
      if (!start || !end) { toast('Type the planned start and end, like 09:00'); return; }
      if (start === end) { toast('End must be after start'); return; }
      const aS = f.elements.actualStart.value.trim() ? normTime(f.elements.actualStart.value) : '';
      const aE = f.elements.actualEnd.value.trim() ? normTime(f.elements.actualEnd.value) : '';
      if ((f.elements.actualStart.value.trim() && !aS) || (f.elements.actualEnd.value.trim() && !aE)) { toast('Actual time should look like 09:15'); return; }
      if (!!aS !== !!aE) { toast('Give both actual start and end, or leave both empty'); return; }
      const status = editorStatus;
      const next = {
        start, end, actualStart: aS, actualEnd: aE, category: f.elements.category.value, planned: f.elements.planned.value.trim(), actual: f.elements.actual.value.trim(),
        status, notes: f.elements.notes.value.trim(),
      };
      if (!next.planned) { toast('Give the block a planned task'); return; }
      let move = null;
      if (status === 'Moved' && (moveDirty || editorOrig.status !== 'Moved')) {
        const toDate = f.elements.moveDate.value, toStart = normTime(f.elements.moveTime.value);
        if (!toDate || !toStart) { toast('Moved: pick the new date and time'); return; }
        if (toDate === state.data.date && toStart === start) { toast('Pick a different date or time'); return; }
        move = { toDate, toStart };
        delete next.status; // the move sets it
      }
      closeEditor();
      if (id === 'new') {
        const nid = newId();
        queue({ type: 'blockAdd', id: nid, date: state.data.date, fields: next });
        if (move) queue(Object.assign({ type: 'move', id: nid }, move));
        toast(move ? 'Added and moved' : 'Block added'); return;
      }
      const b = state.data.blocks.find((x) => x.id === id); if (!b) return;
      const fields = {};
      Object.keys(next).forEach((k) => { if ((b[k] ?? '') !== (next[k] ?? '')) fields[k] = next[k]; });
      if (Object.keys(fields).length) queue({ type: 'block', id, fields });
      if (move) queue(Object.assign({ type: 'move', id }, move));
      if (Object.keys(fields).length || move) toast(move ? 'Moved to ' + fmtDate(move.toDate) + ', ' + move.toStart : 'Saved');
    });
    $('#sheetClose').addEventListener('click', closeEditor);
    $('#sheetBackdrop').addEventListener('click', closeEditor);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.editing != null) closeEditor(); });

    // Reflection
    const rTimers = {};
    $('#reflectForm').addEventListener('input', (e) => {
      const k = e.target.name; if (!REFLECT_KEYS.includes(k)) return;
      const v = e.target.value;
      clearTimeout(rTimers[k]); rTimers[k] = setTimeout(() => queue({ type: 'reflection', key: k, value: v, date: state.data.date }), 600);
    });
    $('#energySeg').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      queue({ type: 'reflection', key: 'energy', value: `${b.dataset.v} / 5`, date: state.data.date });
    });

    // Settings
    const sf = $('#settingsForm');
    if (state.config && !state.config.demo) { sf.elements.url.value = state.config.url; sf.elements.token.value = state.config.token; }
    sf.addEventListener('submit', async (e) => {
      e.preventDefault();
      const url = sf.elements.url.value.trim(), token = sf.elements.token.value.trim();
      const prev = state.config;
      state.config = { url, token, demo: false };
      $('#settingsMsg').textContent = 'Connecting…';
      try {
        const { data } = await api('get');
        save(LS.config, state.config);
        state.pending = []; save(LS.pending, []);
        state.data = data; save(LS.data, data); state.lastError = '';
        $('#settingsMsg').textContent = 'Connected ✓';
        state.scrolledToNow = false;
        render(); setStatus(); showView('today'); toast('Connected to your sheet');
      } catch (err) {
        state.config = prev;
        $('#settingsMsg').textContent = 'Could not connect: ' + err.message;
      }
    });
    $('#demoBtn').addEventListener('click', () => {
      state.config = { demo: true }; save(LS.config, state.config);
      state.pending = []; save(LS.pending, []);
      state.data = demoData(); save(LS.data, state.data);
      render(); setStatus(); showView('today');
    });

    // Open a day (filled from Routine if it has no blocks yet)
    // Delete one day / everything
    $('#clearDayBtn').addEventListener('click', () => {
      const d = state.data; if (!d) return;
      if (!confirm('Delete all blocks, Top 3 and reflection for ' + fmtDate(d.date) + '? This removes them from the sheet too.')) return;
      queue({ type: 'dayClear', date: d.date });
      try { const days = JSON.parse(localStorage.getItem(LS.days) || '{}'); delete days[d.date]; localStorage.setItem(LS.days, JSON.stringify(days)); } catch { /* ignore */ }
      toast('Day cleared');
    });
    $('#resetAllBtn').addEventListener('click', async () => {
      if (isDemo()) return toast('Connect your sheet first');
      const typed = prompt('This deletes every day in Schedule Log and Days (Routine, To-Do, Dates and Notes stay).\nType DELETE to confirm.');
      if (typed !== 'DELETE') { if (typed != null) toast('Not reset: you need to type DELETE'); return; }
      if (!navigator.onLine) return toast('Go online to reset');
      try {
        state.pending = []; save(LS.pending, []);
        localStorage.removeItem(LS.days);
        state.writes = (state.writes || 0) + 1;
        const { data } = await api('resetAll', { confirm: 'DELETE', view: state.data && state.data.date });
        state.data = data; save(LS.data, data); render(); preloadDays(true);
        toast('All tracking data deleted');
      } catch (e) { toast('Reset failed: ' + e.message); }
    });

    $('#newDayDate').value = todayYmd();
    $('#newDayBtn').addEventListener('click', async () => {
      const date = $('#newDayDate').value;
      if (!date) return toast('Pick a date first');
      if (state.data && date === state.data.date) { showView('today'); return; }
      await openDay(date); showView('today');
    });

    window.addEventListener('online', () => { setStatus(); flush(); });
    window.addEventListener('offline', setStatus);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh({ quiet: true }); });
    setInterval(() => { if (document.visibilityState === 'visible' && state.editing == null && !state.itemEditing) refresh({ quiet: true }); }, 60000);
    setInterval(() => { if (state.data) renderTimeline(state.data); }, 5 * 60000); // move the "now" highlight
  }

  /* ---------- To-Do, Important Dates, Notes ---------- */
  const LIST_FIRST = 8, LIST_ROWS = 18;
  const LIST_SCHEMA = {
    todo: {
      title: 'task', label: 'task',
      fields: [
        { k: 'task', label: 'Task', type: 'text', required: true },
        { k: 'category', label: 'Category', type: 'select', options: ['Work', 'Personal', 'Health', 'Errands', 'Finance'], opt: 'todoCategories' },
        { k: 'priority', label: 'Priority', type: 'seg', options: ['High', 'Medium', 'Low'], opt: 'todoPriorities' },
        { k: 'due', label: 'Due date', type: 'date' },
        { k: 'status', label: 'Status', type: 'select', options: ['Not Started', 'In Progress', 'Completed', 'Blocked'], opt: 'todoStatuses' },
        { k: 'notes', label: 'Notes', type: 'textarea' },
      ],
      defaults: () => ({ done: false, category: 'Work', priority: 'Medium', status: 'Not Started' }),
    },
    date: {
      title: 'event', label: 'date',
      fields: [
        { k: 'event', label: 'Event / milestone', type: 'text', required: true },
        { k: 'date', label: 'Date', type: 'date', required: true },
        { k: 'category', label: 'Category', type: 'select', options: ['Work', 'Personal', 'Health', 'Finance', 'Social', 'Holiday'], opt: 'dateCategories' },
        { k: 'notes', label: 'Notes', type: 'textarea' },
      ],
      defaults: () => ({ category: 'Personal', date: baseYmd() }),
    },
    note: {
      title: 'title', label: 'note',
      fields: [
        { k: 'title', label: 'Title / topic', type: 'text', required: true },
        { k: 'category', label: 'Category', type: 'select', options: ['Meeting', 'Ideas', 'Personal', 'Reference', 'Project'], opt: 'noteCategories' },
        { k: 'date', label: 'Date', type: 'date' },
        { k: 'pin', label: 'Pin to top', type: 'check' },
        { k: 'details', label: 'Note details', type: 'textarea', rows: 6 },
      ],
      defaults: () => ({ category: 'Ideas', date: todayYmd(), pin: false }),
    },
  };
  const listItems = (name) => (state.data && state.data.lists && state.data.lists[name]) || null;
  const ymdToDate = (ymd) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  // Like the sheet, count days from the schedule's Active Date (falls back to today).
  const baseYmd = () => (state.data && /^\d{4}-\d{2}-\d{2}$/.test(state.data.date || '') ? state.data.date : todayYmd());
  const daysFromToday = (ymd) => { const d = ymdToDate(ymd); if (!d) return null; const t = ymdToDate(baseYmd()); return Math.round((d - t) / 86400000); };
  const shortDate = (ymd) => { const d = ymdToDate(ymd); return d ? d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) : ''; };
  const pendingRow = (list, row) => state.pending.some((c) => (c.type === 'list' || c.type === 'listClear') && c.list === list && c.row === row);
  function urgencyOf(days) { return days == null ? '' : days < 0 ? 'Past' : days <= 3 ? 'Urgent' : days <= 14 ? 'Soon' : 'Upcoming'; }
  function needScript(el) {
    el.innerHTML = '<div class="card muted small">This screen needs the updated sheet script. Replace PlanTracker.gs in Apps Script with the new version, then Deploy → Manage deployments → Edit → New version.</div>';
  }

  function renderLists() {
    renderAgenda(); renderNotes();
    const active = ($('.view.active') || {}).id || '';
    if (active === 'view-today') $('#fab').dataset.list = 'block';
    const fab = { 'view-today': true, 'view-agenda': listItems('todo') || listItems('date'), 'view-notes': listItems('note') }[active];
    $('#fab').hidden = !fab || selecting();
  }

  function todoCard(t) {
    const days = daysFromToday(t.due);
    const due = t.due ? (days < 0 && !t.done ? '<span class="overdue">Overdue · ' + esc(shortDate(t.due)) + '</span>' : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : 'Due ' + esc(shortDate(t.due))) : '';
    const status = t.status ? '<span class="pill st-' + esc(t.status.replace(/\s/g, '')) + '">' + esc(t.status) + '</span>' : '';
    return '<li class="item todo ' + (t.done ? 'is-done' : '') + '">' +
      '<input type="checkbox" class="todo-check" data-row="' + t.row + '" ' + (t.done ? 'checked' : '') + ' aria-label="Done">' +
      '<button class="item-main" data-list="todo" data-row="' + t.row + '">' +
        '<span class="item-title">' + esc(t.task) + (pendingRow('todo', t.row) ? '<span class="pending-dot"></span>' : '') + '</span>' +
        '<span class="item-meta">' + (t.priority ? '<span class="prio prio-' + esc(t.priority) + '">● ' + esc(t.priority) + '</span>' : '') +
          (t.category ? '<span>' + esc(t.category) + '</span>' : '') + (due ? '<span>' + due + '</span>' : '') + '</span>' +
        (t.notes ? '<span class="item-note">' + esc(t.notes) + '</span>' : '') +
      '</button>' + status + '</li>';
  }

  function dateCard(x) {
    const u = urgencyOf(x.d);
    const big = x.d == null ? '–' : x.d === 0 ? 'Today' : Math.abs(x.d);
    const unit = x.d == null || x.d === 0 ? '' : Math.abs(x.d) === 1 ? (x.d < 0 ? 'day ago' : 'day') : x.d < 0 ? 'days ago' : 'days';
    return '<li><button class="item date-item u-' + u + '" data-list="date" data-row="' + x.row + '">' +
      '<span class="countdown"><b>' + big + '</b><small>' + unit + '</small></span>' +
      '<span class="item-body"><span class="item-title">' + esc(x.event) + (pendingRow('date', x.row) ? '<span class="pending-dot"></span>' : '') + '</span>' +
      '<span class="item-meta"><span class="kind-tag">📅 Date</span><span>' + esc(shortDate(x.date)) + '</span>' + (x.category ? '<span>' + esc(x.category) + '</span>' : '') + '</span>' +
      (x.notes ? '<span class="item-note">' + esc(x.notes) + '</span>' : '') + '</span>' +
      (u ? '<span class="pill urg-' + u + '">' + u + '</span>' : '') + '</button></li>';
  }

  function renderAgenda() { renderAgenda_(); applySel(); }
  function renderAgenda_() {
    const tasks = listItems('todo'), dates = listItems('date'), el = $('#agendaList');
    if (!tasks && !dates) { needScript(el); $('#agendaKpis').hidden = true; return; }
    $('#agendaKpis').hidden = false;
    const T = tasks || [], D = dates || [];
    const done = T.filter((t) => t.done).length, pct = T.length ? done / T.length : 0;
    $('#todoPct').textContent = Math.round(pct * 100) + '%'; $('#todoBar').style.width = (pct * 100) + '%';
    $('#todoDone').textContent = done; $('#todoTotal').textContent = T.length;
    $('#todoPending').textContent = T.length - done;
    const week = T.filter((t) => !t.done && t.due && daysFromToday(t.due) >= 0 && daysFromToday(t.due) <= 7).length +
      D.filter((x) => x.date && daysFromToday(x.date) >= 0 && daysFromToday(x.date) <= 7).length;
    $('#agendaWeek').textContent = week;

    const f = state.agendaFilter || 'all';
    const entries = [];
    if (f !== 'dates') T.forEach((t) => entries.push({ kind: 'todo', d: daysFromToday(t.due), key: t.due || '', item: t }));
    if (f !== 'tasks') D.forEach((x) => entries.push({ kind: 'date', d: daysFromToday(x.date), key: x.date || '', item: Object.assign({}, x, { d: daysFromToday(x.date) }) }));

    const pr = { High: 0, Medium: 1, Low: 2 };
    const groups = new Map(); const add = (name, e) => { if (!groups.has(name)) groups.set(name, []); groups.get(name).push(e); };
    const isRealToday = baseYmd() === todayYmd();
    const order = ['Overdue', isRealToday ? 'Today' : 'Active day · ' + shortDate(baseYmd()), 'Tomorrow']; const dayOf = {};
    entries.forEach((e) => {
      if (e.kind === 'todo' && e.item.done) return add('Completed', e);
      if (e.d == null) return add(e.kind === 'todo' ? 'No due date' : 'No date', e);
      if (e.d < 0) return add(e.kind === 'todo' ? 'Overdue' : 'Past dates', e);
      if (e.d === 0) return add(isRealToday ? 'Today' : 'Active day · ' + shortDate(baseYmd()), e);
      if (e.d === 1 && isRealToday) return add('Tomorrow', e);
      if (e.d <= 7) { const n = shortDate(e.key); dayOf[n] = e.d; return add(n, e); }
      return add('Later', e);
    });
    Object.keys(dayOf).sort((a, b) => dayOf[a] - dayOf[b]).forEach((n) => order.push(n));
    order.push('Later', 'No due date', 'No date', 'Completed', 'Past dates');
    const sortIn = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) || (a.kind === 'date' ? -1 : 1) ||
      ((pr[a.item.priority] ?? 3) - (pr[b.item.priority] ?? 3));
    const html = order.filter((g) => groups.has(g)).map((g) => {
      const list = groups.get(g).sort(g === 'Past dates' ? (a, b) => b.d - a.d : sortIn);
      const cards = list.map((e) => e.kind === 'todo' ? todoCard(e.item) : dateCard(e.item)).join('');
      const cls = g === 'Overdue' ? ' sep-bad' : '';
      if (g === 'Completed' || g === 'Past dates') {
        return '<li><details class="fold"><summary class="list-sep">' + g + ' (' + list.length + ')</summary><ul class="items">' + cards + '</ul></details></li>';
      }
      return '<li class="list-sep' + cls + '">' + g + '</li>' + cards;
    }).join('');
    el.innerHTML = html || '<li class="card muted">Nothing here yet. Tap + to add a task or a date.</li>';
  }

  function renderNotes() { renderNotes_(); applySel(); }
  function renderNotes_() {
    const items = listItems('note'); const el = $('#noteList');
    if (!items) { needScript(el); return; }
    const q = ($('#noteSearch').value || '').trim().toLowerCase();
    const list = items.filter((n) => !q || [n.title, n.details, n.category].join(' ').toLowerCase().includes(q))
      .sort((a, b) => (b.pin - a.pin) || ((b.date || '') > (a.date || '') ? 1 : (b.date || '') < (a.date || '') ? -1 : 0));
    el.innerHTML = list.length ? list.map((n) =>
      '<li><button class="item note-item ' + (n.pin ? 'pinned' : '') + '" data-list="note" data-row="' + n.row + '">' +
        '<span class="item-title">' + (n.pin ? '<span class="pin" aria-label="Pinned">📌</span>' : '') + esc(n.title) + (pendingRow('note', n.row) ? '<span class="pending-dot"></span>' : '') + '</span>' +
        '<span class="item-meta">' + (n.category ? '<span class="tag">' + esc(n.category) + '</span>' : '') + (n.date ? '<span>' + esc(shortDate(n.date)) + '</span>' : '') + '</span>' +
        (n.details ? '<span class="note-details">' + esc(n.details) + '</span>' : '') +
      '</button></li>').join('') : '<li class="card muted">' + (q ? 'No notes match.' : 'No notes yet.') + '</li>';
  }

  /* Item editor */
  function openItem(list, row) {
    const sch = LIST_SCHEMA[list];
    const items = listItems(list);
    if (!items) return toast('Update the sheet script first');
    let item = row != null ? items.find((x) => x.row === row) : null;
    if (row == null) {
      const used = new Set(items.map((x) => x.row));
      let free = null;
      for (let r = LIST_FIRST; r < LIST_FIRST + LIST_ROWS; r++) if (!used.has(r)) { free = r; break; }
      if (free == null) return toast('This list is full (18 rows in the sheet)');
      item = Object.assign({ row: free, _new: true }, sch.defaults());
    }
    state.itemEditing = { list, row: item.row, isNew: !!item._new, orig: item };
    $('#itemTitle').textContent = (item._new ? 'New ' : 'Edit ') + sch.label;
    $('#itemForm').innerHTML = sch.fields.map((f0) => {
      const v = item[f0.k] ?? '';
      const f = Object.assign({}, f0);
      if (f.opt) { f.options = opt(f.opt, f.options).slice(); if (v && !f.options.includes(v)) f.options.push(v); }
      if (f.k === 'category') return catBoxHTML(list, v);
      if (f.type === 'select') return '<label>' + f.label + '<select name="' + f.k + '"><option value=""></option>' +
        f.options.map((o) => '<option ' + (o === v ? 'selected' : '') + '>' + esc(o) + '</option>').join('') + '</select></label>';
      if (f.type === 'seg') return '<div class="field"><span class="field-label">' + f.label + '</span><div class="seg item-seg" data-k="' + f.k + '">' +
        f.options.map((o) => '<button type="button" data-v="' + esc(o) + '" class="' + (o === v ? 'on' : '') + '">' + esc(o) + '</button>').join('') + '</div></div>';
      if (f.type === 'textarea') return '<label>' + f.label + '<textarea name="' + f.k + '" rows="' + (f.rows || 3) + '">' + esc(v) + '</textarea></label>';
      if (f.type === 'check') return '<label class="check"><input type="checkbox" name="' + f.k + '" ' + (v ? 'checked' : '') + '> ' + f.label + '</label>';
      return '<label>' + f.label + '<input name="' + f.k + '" type="' + (f.type === 'date' ? 'date' : 'text') + '" value="' + esc(v) + '"' + (f.required ? ' required' : '') + '></label>';
    }).join('') +
      '<div class="row-btns">' + (item._new ? '' : '<button class="btn danger" type="button" id="itemDelete">Delete</button>') +
      '<button class="btn primary" type="submit">' + (item._new ? 'Add' : 'Save') + '</button></div>';
    $('#itemBackdrop').hidden = false; $('#itemSheet').hidden = false; document.body.style.overflow = 'hidden';
    if (item._new) setTimeout(() => $('#itemForm').elements[sch.fields[0].k].focus(), 50);
  }
  function closeItem() {
    state.itemEditing = null; $('#itemBackdrop').hidden = true; $('#itemSheet').hidden = true; document.body.style.overflow = '';
  }
  function saveItem(e) {
    e.preventDefault();
    const ed = state.itemEditing; if (!ed) return;
    const sch = LIST_SCHEMA[ed.list], form = $('#itemForm');
    const next = {};
    sch.fields.forEach((f) => {
      if (f.type === 'seg') next[f.k] = $('.item-seg[data-k="' + f.k + '"] button.on', form)?.dataset.v || '';
      else if (f.type === 'check') next[f.k] = form.elements[f.k].checked;
      else next[f.k] = form.elements[f.k].value.trim();
    });
    if (!next[sch.title]) return toast('Please fill in the ' + sch.fields[0].label.toLowerCase());
    if (ed.list === 'todo') { // keep the Done tick and Status in step
      if (next.status === 'Completed') next.done = true;
      else if (ed.orig.done && ed.orig.status === 'Completed' && next.status !== 'Completed') next.done = false;
    }
    const fields = {};
    Object.keys(next).forEach((k) => { if (ed.isNew || (ed.orig[k] ?? '') !== next[k]) fields[k] = next[k]; });
    if (ed.isNew) Object.assign(fields, sch.defaults(), next);
    closeItem();
    if (Object.keys(fields).length) { queue({ type: 'list', list: ed.list, row: ed.row, fields }); toast(ed.isNew ? 'Added' : 'Saved'); }
  }
  function deleteItem() {
    const ed = state.itemEditing; if (!ed) return;
    if (!confirm('Delete this ' + LIST_SCHEMA[ed.list].label + '? It will be removed from the sheet.')) return;
    closeItem();
    queue({ type: 'listClear', list: ed.list, row: ed.row }); toast('Deleted');
  }

  /* ---------- Multi-select (long press) ---------- */
  const sel = new Set();
  let suppressClick = false;
  const selKey = (list, row) => list + ':' + row;
  function selecting() { return sel.size > 0; }
  function cardOf(el) { return el.closest ? el.closest('.item') : null; }
  function applySel() {
    const on = selecting();
    document.body.classList.toggle('selecting', on);
    $('#selBar').hidden = !on;
    $('#selCount').textContent = sel.size + ' selected';
    $$('#agendaList [data-list][data-row], #noteList [data-list][data-row]').forEach((el) => {
      const c = cardOf(el); if (c) c.classList.toggle('selected', sel.has(selKey(el.dataset.list, el.dataset.row)));
    });
    const active = ($('.view.active') || {}).id || '';
    if (on) $('#fab').hidden = true;
    else if (active === 'view-today') $('#fab').hidden = false;
    else if (active === 'view-agenda' || active === 'view-notes') $('#fab').hidden = !({ 'view-agenda': listItems('todo') || listItems('date'), 'view-notes': listItems('note') }[active]);
  }
  function toggleSel(list, row) {
    const k = selKey(list, row);
    if (sel.has(k)) sel.delete(k); else sel.add(k);
    applySel();
  }
  function exitSel() { if (!sel.size) return; sel.clear(); applySel(); }
  function visibleSelectable() {
    const view = $('.view.active'); if (!view) return [];
    return $$('[data-list][data-row]', view).filter((el) => el.offsetParent !== null);
  }
  function selectAll() {
    const els = visibleSelectable();
    const all = els.every((el) => sel.has(selKey(el.dataset.list, el.dataset.row)));
    els.forEach((el) => { const k = selKey(el.dataset.list, el.dataset.row); if (all) sel.delete(k); else sel.add(k); });
    applySel();
  }
  function deleteSelected() {
    const n = sel.size; if (!n) return;
    if (!confirm('Delete ' + n + ' item' + (n > 1 ? 's' : '') + '? ' + (n > 1 ? 'They' : 'It') + ' will be removed from the sheet.')) return;
    const keys = Array.from(sel); sel.clear();
    keys.forEach((k) => { const i = k.lastIndexOf(':'); queue({ type: 'listClear', list: k.slice(0, i), row: Number(k.slice(i + 1)) }); });
    applySel();
    toast(n + ' deleted');
  }
  function bindLongPress() {
    let timer = null, startX = 0, startY = 0;
    const cancel = () => { clearTimeout(timer); timer = null; };
    ['#agendaList', '#noteList'].forEach((selector) => {
      const root = $(selector);
      root.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return;
        const card = cardOf(e.target); if (!card) return;
        const el = card.matches('[data-list][data-row]') ? card : card.querySelector('[data-list][data-row]'); if (!el) return;
        startX = e.clientX; startY = e.clientY; cancel();
        timer = setTimeout(() => {
          timer = null; suppressClick = true;
          if (navigator.vibrate) navigator.vibrate(25);
          if (!sel.has(selKey(el.dataset.list, el.dataset.row))) toggleSel(el.dataset.list, Number(el.dataset.row));
          setTimeout(() => { suppressClick = false; }, 700);
        }, 450);
      });
      root.addEventListener('pointermove', (e) => { if (timer && (Math.abs(e.clientX - startX) > 10 || Math.abs(e.clientY - startY) > 10)) cancel(); });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => root.addEventListener(t, cancel));
      root.addEventListener('contextmenu', (e) => { if (cardOf(e.target)) e.preventDefault(); });
    });
    // While selecting, a tap on a task's checkbox selects the task instead of ticking it.
    $('#agendaList').addEventListener('click', (e) => {
      if (!e.target.classList.contains('todo-check')) return;
      if (suppressClick || selecting()) {
        e.preventDefault(); e.stopPropagation();
        if (!suppressClick) toggleSel('todo', Number(e.target.dataset.row));
        suppressClick = false;
      }
    }, true);
    $('#selClose').addEventListener('click', exitSel);
    $('#selAll').addEventListener('click', selectAll);
    $('#selDelete').addEventListener('click', deleteSelected);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && selecting()) exitSel(); });
  }

  function bindLists() {
    $('#agendaList').addEventListener('change', (e) => {
      if (!e.target.classList.contains('todo-check')) return;
      const row = Number(e.target.dataset.row); const t = listItems('todo').find((x) => x.row === row);
      const fields = { done: e.target.checked };
      if (e.target.checked) fields.status = 'Completed';
      else if (t && t.status === 'Completed') fields.status = 'In Progress';
      queue({ type: 'list', list: 'todo', row, fields });
    });
    ['#agendaList', '#noteList'].forEach((sel) => $(sel).addEventListener('click', (e) => {
      if (suppressClick) { suppressClick = false; e.preventDefault(); return; }
      const card = cardOf(e.target);
      const target = e.target.closest('[data-list][data-row]') || (selecting() && card && card.querySelector('[data-list][data-row]'));
      if (selecting()) { if (target) { e.preventDefault(); toggleSel(target.dataset.list, Number(target.dataset.row)); } return; }
      if (target && target.tagName === 'BUTTON') openItem(target.dataset.list, Number(target.dataset.row));
    }));
    bindLongPress();
    $$('#agendaChips .chip').forEach((c) => c.addEventListener('click', () => {
      state.agendaFilter = c.dataset.filter; $$('#agendaChips .chip').forEach((x) => x.classList.toggle('active', x === c)); renderAgenda();
    }));
    $('#noteSearch').addEventListener('input', renderNotes);
    $('#fab').addEventListener('click', () => {
      const l = $('#fab').dataset.list || 'block';
      if (l === 'block') return openEditor(null);
      if (l !== 'agenda') return openItem(l, null);
      const opts = [['todo', '✅', 'Task', 'Something to do, with priority and due date'], ['date', '📅', 'Important date', 'An event or deadline to count down to']]
        .filter(([k]) => listItems(k));
      if (opts.length === 1) return openItem(opts[0][0], null);
      state.itemEditing = null;
      $('#itemTitle').textContent = 'Add to agenda';
      $('#itemForm').innerHTML = '<div class="menu">' + opts.map(([k, ic, t, d]) =>
        '<button type="button" class="menu-item" data-add="' + k + '"><span class="mi-ic">' + ic + '</span><span><b>' + t + '</b><small>' + d + '</small></span><span class="chev">›</span></button>').join('') + '</div>';
      $('#itemBackdrop').hidden = false; $('#itemSheet').hidden = false; document.body.style.overflow = 'hidden';
    });
    $('#itemForm').addEventListener('submit', saveItem);
    $('#itemForm').addEventListener('click', (e) => {
      const sb = e.target.closest('.item-seg button');
      if (sb) { $$('button', sb.parentElement).forEach((x) => x.classList.toggle('on', x === sb)); return; }
      if (e.target.id === 'itemDelete') deleteItem();
      const addBtn = e.target.closest('[data-add]'); if (addBtn) openItem(addBtn.dataset.add, null);
    });
    $('#itemClose').addEventListener('click', closeItem);
    $('#itemBackdrop').addEventListener('click', closeItem);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.itemEditing) closeItem(); });
    $$('[data-goto]').forEach((b) => b.addEventListener('click', () => showView(b.dataset.goto)));
  }

  /* ---------- Category manager (add with "+ Custom", delete with ×) ---------- */
  const CAT_KEY = { block: 'blockCategories', todo: 'todoCategories', date: 'dateCategories', note: 'noteCategories' };
  function catFallback(scope) {
    if (scope === 'block') return CATS;
    const f = LIST_SCHEMA[scope].fields.find((x) => x.k === 'category');
    return f ? f.options : [];
  }
  const catList = (scope) => opt(CAT_KEY[scope], catFallback(scope));
  function catUsage(scope, value) {
    const items = scope === 'block' ? (state.data.blocks || []) : (listItems(scope) || []);
    return items.filter((x) => x.category === value).length;
  }
  // Category: one scrollable row of chips. Tap to choose, "+" to add, "Edit" to delete.
  function catBoxHTML(scope, selected) {
    const cats = catList(scope).slice();
    if (selected && !cats.includes(selected)) cats.push(selected);
    return '<div class="field catbox" data-scope="' + scope + '">' +
      '<div class="cat-head"><span class="field-label">Category</span><button type="button" class="linkbtn" data-cat-edit>Edit</button></div>' +
      '<input type="hidden" name="category" value="' + esc(selected || '') + '">' +
      '<div class="catrow">' + cats.map((c) => '<button type="button" class="cchip' + (c === selected ? ' on' : '') + '" data-cat="' + esc(c) + '">' + esc(c) +
        '<span class="cdel" data-cat-del="' + esc(c) + '" aria-label="Delete ' + esc(c) + '">×</span></button>').join('') +
      '<button type="button" class="cchip add" data-cat-add aria-label="New category">+</button></div>' +
      '<div class="cat-add" hidden><input type="text" maxlength="40" placeholder="New category name" aria-label="New category name"><button type="button" class="btn primary sm" data-cat-save>Add</button></div></div>';
  }
  function refreshCatBox(box, selected) {
    const editing = box.classList.contains('editing');
    const tmp = document.createElement('div'); tmp.innerHTML = catBoxHTML(box.dataset.scope, selected);
    const nb = tmp.firstChild; nb.classList.toggle('editing', editing);
    box.replaceWith(nb);
  }
  function bindCategories() {
    document.addEventListener('click', (e) => {
      const box = e.target.closest('.catbox'); if (!box) return;
      const scope = box.dataset.scope, hidden = $('input[name=category]', box);
      if (e.target.closest('[data-cat-edit]')) {
        const on = box.classList.toggle('editing');
        e.target.closest('[data-cat-edit]').textContent = on ? 'Done' : 'Edit'; return;
      }
      if (e.target.closest('[data-cat-add]')) {
        const row = $('.cat-add', box); row.hidden = !row.hidden; if (!row.hidden) $('input', row).focus(); return;
      }
      if (e.target.closest('[data-cat-save]')) return addCat(box);
      const del = e.target.closest('[data-cat-del]');
      if (del && box.classList.contains('editing')) {
        const v = del.dataset.catDel, used = catUsage(scope, v);
        if (catList(scope).length <= 1) return toast('Keep at least one category');
        if (used) return toast('"' + v + '" is used by ' + used + (used === 1 ? ' item' : ' items') + '. Change those first.');
        if (!confirm('Delete category "' + v + '"? It is removed from the sheet\'s list too.')) return;
        const keep = hidden.value === v ? '' : hidden.value;
        queue({ type: 'category', scope, op: 'remove', value: v });
        refreshCatBox(box, keep); toast('Category deleted'); return;
      }
      const chip = e.target.closest('[data-cat]');
      if (chip && !box.classList.contains('editing')) {
        const v = hidden.value === chip.dataset.cat ? '' : chip.dataset.cat;
        hidden.value = v;
        $$('.cchip[data-cat]', box).forEach((x) => x.classList.toggle('on', x.dataset.cat === v));
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.closest('.cat-add')) { e.preventDefault(); addCat(e.target.closest('.catbox')); }
    });
  }
  function addCat(box) {
    const scope = box.dataset.scope, input = $('.cat-add input', box), v = input.value.trim();
    if (!v) return input.focus();
    if (catList(scope).some((c) => c.toLowerCase() === v.toLowerCase())) return toast('That category already exists');
    if (scope !== 'block' && catList(scope).length >= 18) return toast('The sheet has room for 18 categories');
    queue({ type: 'category', scope, op: 'add', value: v });
    refreshCatBox(box, v); toast('Category added');
  }

  /* ---------- Fonts ---------- */
  // [id, label, Google Fonts family (null = phone's own font)]
  const FONTS = [['nunito', 'Nunito', 'Nunito'], ['poppins', 'Poppins', 'Poppins'], ['inter', 'Inter', 'Inter']];
  const fontUrl = (families) => 'https://fonts.googleapis.com/css2?' +
    families.map((f) => 'family=' + encodeURIComponent(f) + ':wght@400;500;600;700').join('&') + '&display=swap';
  function applyFont(id) {
    const f = FONTS.find((x) => x[0] === id) || FONTS[0]; // Nunito by default
    const r = document.documentElement;
    let link = document.getElementById('fontCss');
    if (f[2]) {
      if (!link) { link = document.createElement('link'); link.rel = 'stylesheet'; link.id = 'fontCss'; document.head.appendChild(link); }
      link.href = fontUrl([f[2]]);
      r.style.setProperty('--font', '"' + f[2] + '", system-ui, sans-serif');
    } else {
      if (link) link.remove();
      r.style.removeProperty('--font');
    }
    $$('#fontPicker .fontopt').forEach((b) => {
      b.classList.toggle('on', b.dataset.v === f[0]);
      b.setAttribute('aria-checked', String(b.dataset.v === f[0]));
    });
  }
  let previewsLoaded = false;
  function loadFontPreviews() {
    if (previewsLoaded) return; previewsLoaded = true;
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = fontUrl(FONTS.filter((f) => f[2]).map((f) => f[2]));
    document.head.appendChild(l);
  }
  function bindFonts() {
    $('#fontPicker').innerHTML = FONTS.map(([id, name, fam]) =>
      '<button type="button" class="fontopt" role="radio" data-v="' + id + '" style="font-family:' +
      (fam ? '&quot;' + fam + '&quot;, ' : '') + 'system-ui, sans-serif"><b>Aa</b><span>' + name + '</span></button>').join('');
    $('#fontPicker').addEventListener('click', (e) => {
      const b = e.target.closest('.fontopt'); if (!b) return;
      const f = FONTS.find((x) => x[0] === b.dataset.v);
      const t = Object.assign(currentTheme(), { font: f[0], fontFamily: f[2] }); save(LS.theme, t); applyFont(f[0]);
    });
    applyFont(currentTheme().font || 'nunito');
  }

  /* ---------- Theme ---------- */
  function currentTheme() {
    const t = Object.assign({ accent: 'blue', mode: 'system' }, load(LS.theme, {}));
    if (!THEMES.some((x) => x[0] === t.accent)) t.accent = 'blue';
    return t;
  }
  const isDark = (mode) => mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  function applyTheme(t = currentTheme()) {
    const r = document.documentElement;
    r.dataset.theme = t.accent; r.dataset.mode = t.mode;
    // Status bar colour matches the top bar.
    document.querySelector('meta[name=theme-color]').setAttribute('content', isDark(t.mode) ? '#182027' : '#ffffff');
    setSeg('#modeSeg', t.mode);
    $$('#accentPicker .swatch').forEach((b) => {
      const x = THEMES.find((y) => y[0] === b.dataset.v);
      b.classList.toggle('on', b.dataset.v === t.accent);
      b.setAttribute('aria-checked', String(b.dataset.v === t.accent));
      b.style.setProperty('--sw', isDark(t.mode) ? x[3] : x[2]);
    });
  }
  function bindTheme() {
    $('#accentPicker').innerHTML = THEMES.map(([id, name]) =>
      '<button type="button" class="swatch" data-v="' + id + '" role="radio"><i></i>' + name + '</button>').join('');
    $('#accentPicker').addEventListener('click', (e) => {
      const b = e.target.closest('.swatch'); if (!b) return;
      const t = Object.assign(currentTheme(), { accent: b.dataset.v }); save(LS.theme, t); applyTheme(t);
    });
    $('#modeSeg').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const t = Object.assign(currentTheme(), { mode: b.dataset.v }); save(LS.theme, t); applyTheme(t);
    });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());
    applyTheme();
  }

  /* ---------- Boot ---------- */
  bindTheme();
  bindFonts();
  $('#versionLabel').textContent = `Plan Tracker v${VERSION}`;
  bind();
  bindLists();
  bindCalendar();
  bindCategories();
  if (!state.config) { state.config = { demo: true }; }
  // Data cached by v1 (24 fixed hourly rows) can't be edited by id: drop it and its queued block edits.
  if (state.data && state.data.schema !== 2) state.data = isDemo() ? demoData() : null;
  state.pending = state.pending.filter((c) => c.type !== 'block' || c.id);
  save(LS.pending, state.pending);
  if (!state.data) state.data = isDemo() ? demoData() : null;
  render(); setStatus();
  // Always start on today (from the phone copy at once), then check the sheet.
  if (state.data && !isDemo() && state.data.date !== todayYmd()) openDay(todayYmd()); else refresh({ quiet: true });
  if (isDemo() && !load(LS.config, null)) showView('settings');

  if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    // When an updated version installs, reload once so the new code runs.
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded && state.editing == null) { reloaded = true; location.reload(); }
    });
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then((reg) => { document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update(); }); })
      .catch(() => {}));
  }
})();
