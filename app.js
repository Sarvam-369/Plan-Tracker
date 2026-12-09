/* Plan Tracker PWA – view and edit the "Daily schedule" Google Sheet. */
(() => {
  'use strict';
  const VERSION = '1.3.0';
  const LS = { config: 'pt.config', data: 'pt.data', pending: 'pt.pending', theme: 'pt.theme' };
  const THEMES = [
    ['blue', 'Blue', '#5b8def', '#86a9f5'], ['sunset', 'Sunset', '#c2410c', '#fb923c'], ['rose', 'Rose', '#be185d', '#f472b6'],
  ];
  const CATS = ['Deep Work', 'Shallow Work', 'Meetings', 'Health & Fitness', 'Rest & Sleep', 'Personal', 'Learning'];
  const CAT_CLASS = {
    'Deep Work': 'cat-deep', 'Shallow Work': 'cat-shallow', 'Meetings': 'cat-meet', 'Health & Fitness': 'cat-health',
    'Rest & Sleep': 'cat-rest', 'Personal': 'cat-personal', 'Learning': 'cat-learn'
  };
  const STATUSES = ['Completed', 'Partial', 'Rescheduled', 'Skipped'];
  const STATUS_LABEL = { Completed: 'Done', Partial: 'Partial', Rescheduled: 'Moved', Skipped: 'Skipped' };
  const REFLECT_KEYS = ['win', 'distraction', 'gap', 'fix', 'energy'];

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
  const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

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
      ['00:00 - 01:00', 'Rest & Sleep', 'Sleep', 'Sleep', 'Skipped', 5, ''],
      ['01:00 - 02:00', 'Rest & Sleep', 'Sleep', 'Sleep', 'Completed', 5, ''],
      ['02:00 - 03:00', 'Rest & Sleep', 'Sleep', 'Sleep', 'Completed', 5, ''],
      ['03:00 - 04:00', 'Rest & Sleep', 'Sleep', 'Sleep', 'Completed', 5, ''],
      ['04:00 - 05:00', 'Rest & Sleep', 'Sleep', 'Sleep', 'Completed', 5, ''],
      ['05:00 - 06:00', 'Rest & Sleep', 'Sleep', 'Sleep', 'Completed', 5, ''],
      ['06:00 - 07:00', 'Health & Fitness', 'Morning run & stretch', '30m run + mobility', 'Completed', 4, 'Energized start'],
      ['07:00 - 08:00', 'Personal', 'Breakfast & daily planning', 'Breakfast & prioritized top 3', 'Completed', 4, ''],
      ['08:00 - 09:00', 'Deep Work', 'Draft Q4 strategy memo', 'Completed full outline & intro', 'Completed', 5, 'Zero notifications helped'],
      ['09:00 - 10:00', 'Deep Work', 'Build financial model v2', 'Finished revenue & cost tabs', 'Completed', 5, ''],
      ['10:00 - 11:00', 'Meetings', 'Product sync & roadmap review', 'Product sync (ran 15m over)', 'Partial', 3, 'Need tighter agenda'],
      ['11:00 - 12:00', 'Shallow Work', 'Clear inbox & Slack messages', 'Cleared inbox, replied to 12 threads', 'Completed', 4, ''],
      ['12:00 - 13:00', 'Personal', 'Lunch & short walk', 'Lunch at desk, skipped walk', 'Partial', 3, 'Take real break tomorrow'],
      ['13:00 - 14:00', 'Deep Work', 'Client proposal deck', 'Drafted 8/10 slides', 'Partial', 4, 'Interrupted by ad-hoc call'],
      ['14:00 - 15:00', 'Meetings', '1:1 with design lead', '1:1 with design lead', 'Completed', 4, ''],
      ['15:00 - 16:00', 'Deep Work', 'Code review & QA fixes', 'Reviewed 3 PRs, fixed 2 bugs', 'Completed', 5, ''],
      ['16:00 - 17:00', 'Shallow Work', 'Update project tracker & tickets', 'Updated Jira & weekly status', 'Completed', 4, ''],
      ['17:00 - 18:00', 'Learning', 'Read industry research paper', 'Skimmed paper; handled urgent email', 'Rescheduled', 2, 'Move urgent emails earlier'],
      ['18:00 - 19:00', 'Health & Fitness', 'Gym strength session', '45m strength training', 'Completed', 5, ''],
      ['19:00 - 20:00', 'Personal', 'Dinner & family time', 'Dinner & family time', 'Completed', 4, ''],
      ['20:00 - 21:00', 'Learning', 'Online course module 4', 'Watched 1st half of module 4', 'Partial', 3, ''],
      ['21:00 - 22:00', 'Personal', 'Wind down & light reading', 'Read 25 pages', 'Completed', 4, ''],
      ['22:00 - 23:00', 'Rest & Sleep', 'Prep for bed & sleep', 'Lights out at 22:30', 'Completed', 5, ''],
      ['23:00 - 00:00', 'Rest & Sleep', 'Sleep', 'Sleep', 'Completed', 5, ''],
    ];
    const blocks = rows.map((r, i) => {
      const b = { index: i, time: r[0], category: r[1], planned: r[2], actual: r[3], status: r[4], focus: r[5], notes: r[6] };
      b.alignment = alignment(b);
      return b;
    });
    return {
      date: '2026-12-08', blocks,
      priorities: [
        { done: true, text: 'Finalize Q4 strategy memo & revenue model' },
        { done: false, text: 'Complete client proposal deck' },
        { done: true, text: '45-min strength training & 25 pages reading' },
      ],
      reflection: {
        win: 'Protected 8-10 AM deep work block with zero notifications.',
        distraction: 'Ad-hoc call during 1 PM proposal block & lunch at desk.',
        gap: 'Meeting ran 15m over; rescheduled 5 PM reading.',
        fix: 'Set hard stop for 10 AM sync & block 15m buffer.',
        energy: '4 / 5',
      },
      updatedAt: new Date().toISOString(),
    };
  }

  /* ---------- Calculations (mirror the sheet's formulas) ---------- */
  function alignment(b) {
    if (!b.status) return '';
    if (b.status === 'Completed') return (b.focus != null && b.focus !== '' && Number(b.focus) <= 2) ? 'Needs Focus' : 'On Track';
    if (b.status === 'Partial') return 'Needs Focus';
    return 'Off Track';
  }
  function metrics(d) {
    const logged = d.blocks.filter((b) => b.status);
    const done = logged.filter((b) => b.status === 'Completed').length;
    const foci = d.blocks.map((b) => b.focus).filter((f) => f != null && f !== '' && !isNaN(f)).map(Number);
    const avg = foci.length ? foci.reduce((a, c) => a + c, 0) / foci.length : 0;
    const deep = d.blocks.filter((b) => b.category === 'Deep Work').length;
    return { adherence: logged.length ? done / logged.length : 0, avg, deep, done, logged: logged.length };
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
    const p = state.pending;
    const same = p.find((c) => c.type === change.type &&
      ((c.type === 'block' && c.index === change.index) ||
       (c.type === 'priority' && c.index === change.index) ||
       (c.type === 'reflection' && c.key === change.key) ||
       c.type === 'date'));
    if (same && change.type === 'block') Object.assign(same.fields, change.fields);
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
      const b = d.blocks[c.index];
      Object.assign(b, c.fields);
      b.alignment = alignment(b);
    } else if (c.type === 'priority') {
      const p = d.priorities[c.index];
      if ('done' in c) p.done = c.done;
      if ('text' in c) p.text = c.text;
    } else if (c.type === 'reflection') {
      d.reflection[c.key] = c.value;
    } else if (c.type === 'date') {
      d.date = c.value;
    }
  }
  let flushTimer = null;
  function scheduleFlush(ms = 700) {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, ms);
  }
  async function flush() {
    if (isDemo()) { state.pending = []; save(LS.pending, []); setStatus(); return; }
    if (state.syncing) { scheduleFlush(1000); return; }
    if (!state.pending.length) return;
    if (!navigator.onLine) { setStatus(); return; }
    // Take the queue; edits made while the request is in flight go into a fresh queue.
    const sending = state.pending;
    state.pending = [];
    state.syncing = true; setStatus();
    try {
      const { data } = await api('update', { changes: sending });
      state.pending.forEach((c) => applyLocal(c, data));
      state.data = data; state.lastError = '';
      save(LS.data, data); save(LS.pending, state.pending);
      render();
    } catch (e) {
      state.pending = sending.concat(state.pending); // retry later, in original order
      save(LS.pending, state.pending);
      state.lastError = e.message;
      scheduleFlush(15000);
    } finally {
      state.syncing = false; setStatus();
      if (state.pending.length && !state.lastError) scheduleFlush(300);
    }
  }
  async function refresh({ quiet = false } = {}) {
    if (isDemo()) {
      if (!state.data) { state.data = demoData(); save(LS.data, state.data); }
      render(); setStatus(); return;
    }
    if (state.pending.length) { await flush(); if (state.pending.length) return; }
    if (!navigator.onLine) { setStatus(); return; }
    state.syncing = true; setStatus();
    try {
      const { data } = await api('get');
      if (!state.pending.length) { state.data = data; save(LS.data, data); }
      state.lastError = '';
      render();
    } catch (e) {
      state.lastError = e.message;
      if (!quiet) toast('Sync failed: ' + e.message);
    } finally {
      state.syncing = false; setStatus();
    }
  }

  /* ---------- Rendering ---------- */
  function setStatus() {
    const el = $('#syncStatus');
    $('#syncBtn').classList.toggle('spin', state.syncing);
    el.className = 'sync-status';
    if (isDemo()) { el.textContent = 'Demo mode – connect your sheet in Settings'; el.classList.add('warn'); return; }
    if (state.syncing) { el.textContent = 'Syncing…'; return; }
    if (!navigator.onLine) { el.textContent = `Offline${state.pending.length ? ` · ${state.pending.length} change(s) waiting` : ''}`; el.classList.add('warn'); return; }
    if (state.lastError) { el.textContent = `Not synced: ${state.lastError}`; el.classList.add('bad'); return; }
    if (state.pending.length) { el.textContent = 'Saving…'; return; }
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
  const pendingFor = (i) => state.pending.some((c) => c.type === 'block' && c.index === i);

  function render() {
    const d = state.data;
    if (!d) return;
    $('#dateLabel').textContent = fmtDate(d.date);
    const m = metrics(d);
    $('#kpiAdherence').textContent = (m.adherence * 100).toFixed(1) + '%';
    $('#kpiBar').style.width = (m.adherence * 100).toFixed(1) + '%';
    $('#kpiFocus').textContent = m.avg ? m.avg.toFixed(1) : '–';
    $('#kpiDeep').textContent = m.deep + ' h';
    $('#kpiDone').textContent = `${m.done} / ${m.logged}`;

    renderPriorities(d);
    renderTimeline(d);
    renderReflection(d);
    renderStats(d);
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

  function currentBlockIndex(d) {
    return d.date === todayYmd() ? new Date().getHours() : -1;
  }

  function renderTimeline(d) {
    const now = currentBlockIndex(d);
    const list = d.blocks.filter((b) => {
      if (state.filter === 'open') return !b.status;
      if (state.filter === 'awake') return b.category !== 'Rest & Sleep';
      return true;
    });
    $('#timeline').innerHTML = list.length ? list.map((b) => {
      const [start, end] = (b.time || '').split(/\s*-\s*/);
      const f = Number(b.focus) || 0;
      const dots = b.focus ? `<span class="dots" aria-label="Focus ${f} of 5">${'●'.repeat(f)}<span class="off">${'●'.repeat(5 - f)}</span></span>` : '';
      const pill = b.status ? `<span class="pill ${esc(b.status)}">${esc(STATUS_LABEL[b.status] || b.status)}</span>` : '<span class="pill empty">Log</span>';
      return `<li><button class="block ${CAT_CLASS[b.category] || ''} ${b.index === now ? 'now' : ''}" data-i="${b.index}" ${b.index === now ? 'id="nowBlock"' : ''}>
        <span class="block-time">${esc(start)}<small>${esc(end || '')}</small></span>
        <span class="block-body">
          <span class="block-cat">${esc(b.category || 'Uncategorised')}${pendingFor(b.index) ? '<span class="pending-dot" title="Not synced yet"></span>' : ''}</span>
          <div class="block-plan">${esc(b.planned || '—')}</div>
          ${b.actual && b.actual !== b.planned ? `<div class="block-actual">✓ ${esc(b.actual)}</div>` : ''}
        </span>
        <span class="block-side">${pill}${dots}</span>
      </button></li>`;
    }).join('') : '<li class="card muted">Nothing here – every block is logged. 🎉</li>';

    if (!state.scrolledToNow && now >= 0) {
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
    const max = Math.max(1, ...CATS.map((c) => d.blocks.filter((b) => b.category === c).length));
    let tp = 0, td = 0;
    const rows = CATS.map((c) => {
      const planned = d.blocks.filter((b) => b.category === c).length;
      const done = d.blocks.filter((b) => b.category === c && b.status === 'Completed').length;
      tp += planned; td += done;
      return `<div class="stat-row ${CAT_CLASS[c]}"><span class="name">${esc(c)}</span>
        <div class="stack"><div class="planned" style="width:${planned / max * 100}%"></div><div class="done" style="width:${done / max * 100}%"></div></div>
        <span class="val">${done}/${planned}h</span></div>`;
    }).join('');
    $('#catStats').innerHTML = rows + `<div class="stat-row"><span class="name">Total</span><span></span><span class="val"><b>${td}/${tp}h</b></span></div>
      <div class="legend"><span><i></i>Completed</span><span><i class="light"></i>Planned</span></div>`;

    const colors = { Completed: 'var(--ok)', Partial: 'var(--warn)', Rescheduled: 'var(--move)', Skipped: 'var(--bad)' };
    const smax = Math.max(1, ...STATUSES.map((s) => d.blocks.filter((b) => b.status === s).length));
    $('#statusStats').innerHTML = STATUSES.map((s) => {
      const n = d.blocks.filter((b) => b.status === s).length;
      return `<div class="stat-row" style="--cat:${colors[s]}"><span class="name">${s}</span>
        <div class="stack"><div class="done" style="width:${n / smax * 100}%"></div></div><span class="val">${n} h</span></div>`;
    }).join('');
  }

  async function loadHistory() {
    const el = $('#historyStats');
    if (isDemo()) return;
    try {
      const { history } = await api('history');
      if (!history.length) return;
      el.innerHTML = history.slice().reverse().map((h) => {
        const pct = h.total ? h.completed / h.total : 0;
        return `<div class="hist-row"><span>${esc(fmtDate(h.date).replace(/, \d{4}$/, ''))}</span>
          <div class="bar" style="margin:0"><div class="bar-fill" style="width:${pct * 100}%"></div></div>
          <span class="val muted" style="text-align:right">${Math.round(pct * 100)}%${h.focusN ? ' · ' + (h.focusSum / h.focusN).toFixed(1) : ''}</span></div>`;
      }).join('') + '<div class="legend"><span>Adherence % · avg focus</span></div>';
    } catch (e) { /* keep placeholder */ }
  }

  /* ---------- Block editor ---------- */
  function openEditor(i) {
    const b = state.data.blocks[i];
    state.editing = i;
    const f = $('#blockForm');
    $('#sheetTitle').textContent = b.time.replace(' - ', ' – ');
    f.elements.category.value = CATS.includes(b.category) ? b.category : '';
    f.elements.planned.value = b.planned || '';
    f.elements.actual.value = b.actual || '';
    f.elements.notes.value = b.notes || '';
    setSeg('#statusSeg', b.status || '');
    setSeg('#focusSeg', b.focus ? String(b.focus) : '');
    $('#sheetBackdrop').hidden = false; $('#blockSheet').hidden = false;
    document.body.style.overflow = 'hidden';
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
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
    $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
    if (name === 'stats') loadHistory();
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
    $('#prevDayHint').addEventListener('click', () => {
      picker.value = state.data?.date || todayYmd();
      if (picker.showPicker) picker.showPicker(); else picker.click();
    });
    picker.addEventListener('change', () => { if (picker.value) queue({ type: 'date', value: picker.value }); });

    $$('#filterChips .chip').forEach((c) => c.addEventListener('click', () => {
      state.filter = c.dataset.filter;
      $$('#filterChips .chip').forEach((x) => x.classList.toggle('active', x === c));
      renderTimeline(state.data);
    }));

    $('#timeline').addEventListener('click', (e) => {
      const btn = e.target.closest('.block'); if (btn) openEditor(Number(btn.dataset.i));
    });

    // Priorities
    $('#priorities').addEventListener('change', (e) => {
      const i = Number(e.target.dataset.i);
      if (e.target.type === 'checkbox') queue({ type: 'priority', index: i, done: e.target.checked });
    });
    let prTimer;
    $('#priorities').addEventListener('input', (e) => {
      if (e.target.type !== 'text') return;
      const i = Number(e.target.dataset.i), v = e.target.value;
      clearTimeout(prTimer); prTimer = setTimeout(() => queue({ type: 'priority', index: i, text: v }), 500);
    });

    // Editor
    $('#statusSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setSeg('#statusSeg', b.classList.contains('on') ? '' : b.dataset.v); });
    $('#focusSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setSeg('#focusSeg', b.classList.contains('on') ? '' : b.dataset.v); });
    $('#copyPlanBtn').addEventListener('click', () => {
      const f = $('#blockForm'); f.elements.actual.value = f.elements.planned.value; setSeg('#statusSeg', 'Completed');
    });
    $('#blockForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const i = state.editing; if (i == null) return;
      const f = e.target, b = state.data.blocks[i];
      const focus = segValue('#focusSeg');
      const next = {
        category: f.elements.category.value, planned: f.elements.planned.value.trim(), actual: f.elements.actual.value.trim(),
        status: segValue('#statusSeg'), focus: focus ? Number(focus) : null, notes: f.elements.notes.value.trim(),
      };
      const fields = {};
      Object.keys(next).forEach((k) => { if ((b[k] ?? '') !== (next[k] ?? '')) fields[k] = next[k]; });
      closeEditor();
      if (Object.keys(fields).length) { queue({ type: 'block', index: i, fields }); toast('Saved'); }
    });
    $('#sheetClose').addEventListener('click', closeEditor);
    $('#sheetBackdrop').addEventListener('click', closeEditor);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.editing != null) closeEditor(); });

    // Reflection
    const rTimers = {};
    $('#reflectForm').addEventListener('input', (e) => {
      const k = e.target.name; if (!REFLECT_KEYS.includes(k)) return;
      const v = e.target.value;
      clearTimeout(rTimers[k]); rTimers[k] = setTimeout(() => queue({ type: 'reflection', key: k, value: v }), 600);
    });
    $('#energySeg').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      queue({ type: 'reflection', key: 'energy', value: `${b.dataset.v} / 5` });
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

    // New day
    $('#newDayDate').value = todayYmd();
    $('#newDayBtn').addEventListener('click', async () => {
      const date = $('#newDayDate').value; const keepPlan = $('#keepPlan').checked;
      if (!date) return toast('Pick a date first');
      if (!confirm(`Archive ${fmtDate(state.data.date)} to History and start ${fmtDate(date)}?`)) return;
      if (isDemo()) {
        const d = state.data;
        d.blocks.forEach((b) => { b.actual = ''; b.status = ''; b.focus = null; b.notes = ''; b.alignment = ''; if (!keepPlan) b.planned = ''; });
        d.priorities.forEach((p) => { p.done = false; });
        REFLECT_KEYS.forEach((k) => { d.reflection[k] = ''; });
        d.date = date; save(LS.data, d); render(); showView('today'); return toast('New day started (demo)');
      }
      const btn = $('#newDayBtn'); btn.disabled = true;
      try {
        await flush();
        const { data } = await api('newDay', { date, keepPlan });
        state.data = data; save(LS.data, data); state.scrolledToNow = false;
        render(); showView('today'); toast('Archived. New day started.');
      } catch (err) { toast('Failed: ' + err.message); }
      finally { btn.disabled = false; }
    });

    window.addEventListener('online', () => { setStatus(); flush(); });
    window.addEventListener('offline', setStatus);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh({ quiet: true }); });
    setInterval(() => { if (document.visibilityState === 'visible' && state.editing == null) refresh({ quiet: true }); }, 60000);
    setInterval(() => { if (state.data) renderTimeline(state.data); }, 5 * 60000); // move the "now" highlight
  }

  /* ---------- Fonts ---------- */
  // [id, label, Google Fonts family (null = phone's own font)]
  const FONTS = [
    ['system', 'System', null], ['poppins', 'Poppins', 'Poppins'], ['inter', 'Inter', 'Inter'],
    ['jakarta', 'Jakarta Sans', 'Plus Jakarta Sans'], ['nunito', 'Nunito', 'Nunito'], ['outfit', 'Outfit', 'Outfit'],
    ['dmsans', 'DM Sans', 'DM Sans'], ['manrope', 'Manrope', 'Manrope'],
  ];
  const fontUrl = (families) => 'https://fonts.googleapis.com/css2?' +
    families.map((f) => 'family=' + encodeURIComponent(f) + ':wght@400;500;600;700').join('&') + '&display=swap';
  function applyFont(id) {
    const f = FONTS.find((x) => x[0] === id) || FONTS[0];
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
      (fam ? '&quot;' + fam + '&quot;, ' : '') + 'system-ui, sans-serif"><b>Aa 12:30</b><span>' + name + '</span></button>').join('');
    $('#fontPicker').addEventListener('click', (e) => {
      const b = e.target.closest('.fontopt'); if (!b) return;
      const f = FONTS.find((x) => x[0] === b.dataset.v);
      const t = Object.assign(currentTheme(), { font: f[0], fontFamily: f[2] }); save(LS.theme, t); applyFont(f[0]);
    });
    applyFont(currentTheme().font || 'system');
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
  if (!state.config) { state.config = { demo: true }; }
  if (!state.data) state.data = isDemo() ? demoData() : null;
  render(); setStatus();
  refresh({ quiet: true });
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
