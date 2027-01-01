/**
 * Plan Tracker v2 – sync backend for the PWA. Lives in its own file (PlanTracker.gs)
 * next to any other code in the project. It adds these global names: PlanTracker,
 * PlanMoney, doPost, setupPlanTracker, setupMoney and planTrackerNightly. The app talks to it with POST only,
 * so your own doGet (for example an HTML page) keeps working untouched.
 *
 * Data lives in tabs:
 *   Schedule Log  one row per block per day (Date, Start, End, Minutes, Category,
 *                 Planned Task, Actual Task Done, Status, Reason, Notes, ID)
 *   Routine       your usual week; each new day is filled from it
 *   Days          one row per day: top 3 priorities and the end-of-day reflection
 *   History       per-day summary (formulas)
 *   Daily schedule  a read-only view of the Active Date (formulas)
 *
 *   Money ...     the Expense Tracker's own tabs (created by the app's first sync, or by setupMoney)
 *
 * Setup / upgrade from v1:
 *  1. Sheet > Extensions > Apps Script > open PlanTracker.gs, replace it with this file
 *     and set TOKEN below (keep your existing token).
 *  2. In the toolbar pick the function setupPlanTracker and press Run (allow access).
 *     It converts Schedule Log to Start/End blocks (a hidden backup copy is kept),
 *     creates Routine and Days, rewrites the History and Daily schedule formulas and
 *     adds a nightly job that fills each new day from Routine. Safe to run again.
 *  3. Deploy > Manage deployments > Edit > Version: New version > Deploy.
 *  4. If another file already has a function doPost, delete the doPost at the bottom of
 *     this file and add this as the FIRST line inside your doPost instead:
 *       if (PlanTracker.isApiRequest(e)) return PlanTracker.handlePost(e);
 */
const PlanTracker = (() => {
  const TOKEN = 'CHANGE-ME';
  const VERSION = '3.0.0';
  const TZ = 'Asia/Calcutta';

  const VIEW = 'Daily schedule', LOG = 'Schedule Log', ROUTINE = 'Routine', DAYS = 'Days', HIST = 'History';
  const LOG_HEAD = ['Date', 'Start', 'End', 'Minutes', 'Category', 'Planned Task', 'Actual Task Done', 'Status', 'Reason', 'Notes', 'ID', 'Actual Start', 'Actual End'];
  const LOG_KEYS = ['date', 'start', 'end', 'minutes', 'category', 'planned', 'actual', 'status', 'reason', 'notes', 'id', 'actualStart', 'actualEnd'];
  const ROUTINE_HEAD = ['Days', 'Start', 'End', 'Category', 'Task', 'Counts'];
  const DAYS_HEAD = ['Date', 'Priority 1', 'P1 Done', 'Priority 2', 'P2 Done', 'Priority 3', 'P3 Done',
    'Biggest Win', 'Main Distraction', 'Plan vs. Actual Gap', "Tomorrow's Fix", 'Energy (1-5)'];
  const REFLECTION_KEYS = ['win', 'distraction', 'gap', 'fix', 'energy'];
  const CATEGORIES = ['Deep Work', 'Shallow Work', 'Learning', 'Seva', 'Swadhyay Bhajan', 'Family', 'Health & Fitness', 'Personal', 'Meetings', 'Rest & Sleep'];
  // Weights in adherence: Done 1, Partly 0.5, Partially 0.25, Missed 0. Not Counted is left out.
  // Moved: the block was rescheduled. "Moved to <date> <time>" goes in its Notes, and the block at that time on the
  // new date gets a note (or a copy of the task is added there if nothing is planned then).
  // Moved blocks are left out of adherence, like Not Counted (the new copy is what counts).
  const STATUSES = ['Done', 'Partly', 'Partially', 'Missed', 'Moved', 'Not Counted'];
  const REASONS = ['Interrupted', 'Tired', 'Over-planned', 'Family', 'Seva', 'Other'];
  const OLD_STATUS = { Completed: 'Done', Halfway: 'Partly', 'Half Done': 'Partly', Partial: 'Partly', Skipped: 'Missed', Rescheduled: 'Moved' };
  // Template sample notes that came with the original sheet; cleared during setup.
  const TEMPLATE_NOTES = ['Energized start', 'Zero notifications helped', 'Need tighter agenda', 'Take real break tomorrow',
    'Interrupted by ad-hoc call', 'Move urgent emails earli', 'Move urgent emails earlier'];
  const DEFAULT_ROUTINE = [
    ['Daily', '23:30', '06:00', 'Rest & Sleep', 'Sleep', 'No'],
    ['Daily', '06:00', '07:00', 'Personal', 'Be ready, Yoga', 'Yes'],
    ['Daily', '07:00', '08:00', 'Personal', 'Pooja', 'Yes'],
    ['Daily', '08:00', '08:30', 'Personal', 'Breakfast', 'No'],
    ['Mon-Sat', '08:30', '13:00', 'Learning', 'GD & T', 'Yes'],
    ['Daily', '13:00', '14:00', 'Personal', 'Lunch & break', 'No'],
    ['Mon-Sat', '14:00', '15:00', 'Learning', 'GD & T', 'Yes'],
    ['Mon-Sat', '15:00', '17:00', 'Deep Work', 'Job applications', 'Yes'],
    ['Daily', '17:00', '19:00', 'Seva', 'Seva', 'Yes'],
    ['Daily', '19:00', '20:00', 'Family', 'Dinner & family time', 'No'],
    ['Daily', '20:00', '23:00', 'Seva', 'Dhun & Sabha', 'Yes'],
    ['Daily', '23:00', '23:30', 'Personal', 'Darshan & next day planning', 'Yes'],
  ];

  // To-Do, Important Dates and Notes tabs. Data rows 8-25 (the tabs' formulas cover exactly these rows).
  const LIST_FIRST = 8, LIST_ROWS = 18;
  const LISTS = {
    todo: { sheet: 'To-Do List', key: 'task', bools: ['done'], dates: ['due'], readonly: [],
      cols: { done: 2, task: 3, category: 4, priority: 5, due: 6, status: 7, notes: 8 } },
    date: { sheet: 'Important Dates', key: 'event', bools: [], dates: ['date'], readonly: ['days', 'urgency'],
      cols: { event: 2, date: 3, days: 4, category: 5, urgency: 6, notes: 7 } },
    note: { sheet: 'Notes', key: 'title', bools: ['pin'], dates: ['date'], readonly: [],
      cols: { date: 2, title: 3, category: 4, pin: 5, details: 6 } },
  };
  const CAT_COL = { todo: 10, date: 9, note: 8 };

  const ss_ = () => SpreadsheetApp.getActive();
  const tz_ = () => ss_().getSpreadsheetTimeZone();
  const isYmd = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

  /* ---------- Request handling ---------- */
  function handlePost(e) {
    let body = {};
    try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return json_({ ok: false, error: 'Bad JSON' }); }
    return handle_(body);
  }

  function handle_(req) {
    if (TOKEN === 'CHANGE-ME' || req.token !== TOKEN) return json_({ ok: false, error: 'Unauthorized' });
    const action = req.action || 'get';
    const readOnly = action === 'get' || action === 'days' || action === 'history' || action === 'moneyGet';
    const lock = LockService.getScriptLock();
    if (!readOnly) lock.waitLock(20000); // reads never wait behind a write
    try {
      if (String(action).indexOf('money') === 0) return json_(PlanMoney.handle(action, req)); // the Money side (end of this file)
      if (!ss_().getSheetByName(DAYS) || !isNewLog_()) throw new Error('Run setupPlanTracker once in the Apps Script editor, then redeploy');
      if (action === 'get') return json_({ ok: true, data: read_(req.date) });
      if (action === 'days') return json_({ ok: true, days: daysRange_(req.from, req.to) });
      if (action === 'update') {
        (req.changes || []).forEach(apply_);
        SpreadsheetApp.flush();
        return json_({ ok: true, data: read_(req.view) });
      }
      if (action === 'switchDay' || action === 'newDay') {
        if (!isYmd(req.date)) throw new Error('Bad date');
        setDate_(req.date);
        if (req.build === true) buildDay_(req.date); // new days open empty; "Fill from routine" is a button
        SpreadsheetApp.flush();
        return json_({ ok: true, data: read_() });
      }
      if (action === 'buildDay') {
        buildDay_(req.date || activeDate_());
        SpreadsheetApp.flush();
        return json_({ ok: true, data: read_(req.date) });
      }
      if (action === 'resetAll') {
        if (req.confirm !== 'DELETE') throw new Error('Reset needs confirm: DELETE');
        resetAll_();
        SpreadsheetApp.flush();
        return json_({ ok: true, data: read_(req.view) });
      }
      if (action === 'refresh') { cacheDrop_(); return json_({ ok: true, data: read_() }); }
      if (action === 'history') return json_({ ok: true, history: history_() });
      return json_({ ok: false, error: 'Unknown action' });
    } catch (err) {
      return json_({ ok: false, error: String(err && err.message || err) });
    } finally {
      if (!readOnly) lock.releaseLock();
    }
  }

  /* ---------- Small helpers ---------- */
  function sheet_(name) {
    const sh = ss_().getSheetByName(name);
    if (!sh) throw new Error('Tab "' + name + '" not found');
    return sh;
  }
  function toDate_(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
    // Midnight in the SPREADSHEET's time zone (the script's own zone may differ).
    return m ? Utilities.parseDate(m[0] + ' 00:00', tz_(), 'yyyy-MM-dd HH:mm') : '';
  }
  function ymdOf_(v, disp) {
    if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'yyyy-MM-dd');
    const s = String(disp != null && disp !== '' ? disp : v || '').trim();
    return isYmd(s) ? s : '';
  }
  /** "8:30", "08:30", "8:30 AM" -> "08:30"; '' if not a time. */
  function hhmm_(s) {
    const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?$/.exec(String(s == null ? '' : s).trim());
    if (!m) return '';
    let h = Number(m[1]);
    const ap = (m[3] || '').toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    if (h > 24 || Number(m[2]) > 59) return '';
    return ('0' + (h % 24)).slice(-2) + ':' + m[2];
  }
  /** "08:30" -> fraction of a day, as Sheets stores times. */
  function dayFrac_(s) {
    const t = hhmm_(s);
    if (!t) return '';
    return (Number(t.slice(0, 2)) * 60 + Number(t.slice(3))) / 1440;
  }
  function minutesBetween_(a, b) {
    const x = hhmm_(a), y = hhmm_(b);
    if (!x || !y) return 0;
    const d = (Number(y.slice(0, 2)) * 60 + Number(y.slice(3))) - (Number(x.slice(0, 2)) * 60 + Number(x.slice(3)));
    return d < 0 ? d + 1440 : d;
  }
  function newId_() { return 'b' + Utilities.getUuid().replace(/-/g, '').slice(0, 9); }

  /* ---------- Schedule Log ---------- */
  function isNewLog_() {
    const sh = ss_().getSheetByName(LOG);
    if (!sh || sh.getLastColumn() < 3) return false;
    const heads = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(function (h) { return String(h).trim().toLowerCase(); });
    return heads.indexOf('start') >= 0 && heads.indexOf('id') >= 0;
  }
  /** Column numbers of the Log, found by header so the user can move columns. */
  function logCols_(sh) {
    const heads = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), LOG_HEAD.length)).getDisplayValues()[0]
      .map(function (h) { return String(h).trim().toLowerCase(); });
    const c = {};
    LOG_KEYS.forEach(function (k, i) {
      const want = LOG_HEAD[i].toLowerCase();
      let j = heads.indexOf(want);
      if (j < 0 && k === 'actual') j = heads.findIndex(function (h) { return h.indexOf('actual') === 0 && h !== 'actual start' && h !== 'actual end'; });
      if (j < 0 && k === 'planned') j = heads.findIndex(function (h) { return h.indexOf('planned') === 0; });
      c[k] = j >= 0 ? j + 1 : i + 1;
    });
    return c;
  }
  /** All log rows as objects (display values), with their sheet row number. */
  function logRows_() {
    const sh = sheet_(LOG), C = logCols_(sh);
    const last = sh.getLastRow();
    if (last < 2) return { sh: sh, C: C, rows: [] };
    const width = Math.max.apply(null, LOG_KEYS.map(function (k) { return C[k]; }));
    const rng = sh.getRange(2, 1, last - 1, width);
    const vals = rng.getValues(), disp = rng.getDisplayValues();
    const rows = [];
    vals.forEach(function (r, i) {
      const o = { row: i + 2 };
      LOG_KEYS.forEach(function (k) { o[k] = String(disp[i][C[k] - 1] == null ? '' : disp[i][C[k] - 1]).trim(); });
      o.date = ymdOf_(r[C.date - 1], disp[i][C.date - 1]);
      o.start = hhmm_(o.start); o.end = hhmm_(o.end);
      o.actualStart = hhmm_(o.actualStart); o.actualEnd = hhmm_(o.actualEnd);
      o.minutes = o.minutes !== '' && !isNaN(Number(o.minutes)) ? Number(o.minutes) : minutesBetween_(o.start, o.end);
      if (o.date) rows.push(o);
    });
    return { sh: sh, C: C, rows: rows };
  }
  function blockOut_(o) {
    return { id: o.id, start: o.start, end: o.end, minutes: o.minutes, category: o.category, planned: o.planned,
      actual: o.actual, status: o.status, reason: o.reason, notes: o.notes, actualStart: o.actualStart || '', actualEnd: o.actualEnd || '' };
  }
  /** Writes one log row in two calls (columns before and after Minutes). Never touches Minutes (array formula). */
  function writeLogRow_(sh, C, row, fields) {
    const keys = Object.keys(fields).filter(function (k) { return C[k] && k !== 'minutes' && k !== 'row'; });
    if (!keys.length) return;
    const cols = keys.map(function (k) { return C[k]; });
    const lo = Math.min.apply(null, cols), hi = Math.max.apply(null, cols);
    const rng = sh.getRange(row, lo, 1, hi - lo + 1);
    const cur = rng.getValues()[0];
    const fmts = rng.getNumberFormats()[0];
    let fmtChanged = false;
    keys.forEach(function (k) {
      let v = fields[k];
      if (k === 'date') { v = toDate_(v); fmts[C[k] - lo] = 'yyyy-mm-dd'; fmtChanged = true; }
      else if (k === 'start' || k === 'end' || k === 'actualStart' || k === 'actualEnd') { v = dayFrac_(v); fmts[C[k] - lo] = 'HH:mm'; fmtChanged = true; }
      else v = String(v == null ? '' : v);
      cur[C[k] - lo] = v;
    });
    // Split around the Minutes column so its array formula is never overwritten.
    const parts = [];
    let a = lo;
    for (let c = lo; c <= hi + 1; c++) {
      if (c === C.minutes || c === hi + 1) { if (c > a) parts.push([a, c - 1]); a = c + 1; }
    }
    parts.forEach(function (p) {
      const r = sh.getRange(row, p[0], 1, p[1] - p[0] + 1);
      r.setValues([cur.slice(p[0] - lo, p[1] - lo + 1)]);
      if (fmtChanged) r.setNumberFormats([fmts.slice(p[0] - lo, p[1] - lo + 1)]);
    });
  }
  function findRowById_(sh, C, id) {
    const last = sh.getLastRow();
    if (!id || last < 2) return 0;
    const ids = sh.getRange(2, C.id, last - 1, 1).getDisplayValues();
    for (let i = 0; i < ids.length; i++) if (String(ids[i][0]).trim() === String(id)) return i + 2;
    return 0;
  }
  /** Last row that has a date. getLastRow() is no use here: the Minutes array formula fills the whole column. */
  function lastDataRow_(sh, C) {
    const last = sh.getLastRow();
    if (last < 2) return 1;
    const d = sh.getRange(2, C.date, last - 1, 1).getDisplayValues();
    for (let i = d.length - 1; i >= 0; i--) if (String(d[i][0]).trim() !== '') return i + 2;
    return 1;
  }
  /** Moves every block up into one sorted run (date, then start) with no empty rows between. */
  function compactLog_() {
    const sh = sheet_(LOG), C = logCols_(sh);
    const last = sh.getLastRow();
    if (last < 2) return 'Schedule Log is empty';
    const width = Math.max.apply(null, LOG_KEYS.map(function (k) { return C[k]; }));
    const vals = sh.getRange(2, 1, last - 1, width).getValues();
    const num = function (v) { return v instanceof Date ? v.getTime() : (v === '' ? Infinity : Number(v) || 0); };
    const keep = vals.filter(function (r) { return r[C.date - 1] !== '' && r[C.date - 1] != null; });
    keep.sort(function (a, b) {
      return (num(a[C.date - 1]) - num(b[C.date - 1])) || (num(a[C.start - 1]) - num(b[C.start - 1]));
    });
    LOG_KEYS.forEach(function (k) {
      if (k === 'minutes' || !C[k]) return;
      const col = C[k];
      sh.getRange(2, col, last - 1, 1).clearContent();
      if (keep.length) {
        const r = sh.getRange(2, col, keep.length, 1);
        r.setValues(keep.map(function (x) { return [x[col - 1]]; }));
        if (k === 'date') r.setNumberFormat('yyyy-mm-dd');
        if (k === 'start' || k === 'end' || k === 'actualStart' || k === 'actualEnd') r.setNumberFormat('HH:mm');
      }
    });
    return 'Schedule Log tidied: ' + keep.length + ' blocks, no gaps';
  }
  /** Removes future days that were copied from Routine and never touched (no Actual, Notes, Reason or Status). */
  function clearUnusedFutureDays_() {
    const today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
    const L = logRows_();
    const used = {};
    L.rows.forEach(function (r) {
      if (r.actual || r.notes || r.reason || (r.status && r.status !== 'Not Counted')) used[r.date] = true;
    });
    const drop = L.rows.filter(function (r) { return r.date > today && !used[r.date]; })
      .map(function (r) { return r.row; }).sort(function (a, b) { return b - a; });
    drop.forEach(function (row) { L.sh.deleteRow(row); });
    const days = {}; L.rows.forEach(function (r) { if (r.date > today && !used[r.date]) days[r.date] = 1; });
    if (activeDate_() > today && days[activeDate_()]) setDate_(today);
    return drop.length ? 'Removed unused future days: ' + Object.keys(days).sort().join(', ') : '';
  }
  /** Deletes rows in groups of neighbours, bottom first (fast and keeps row numbers valid). */
  function deleteRows_(sh, rows) {
    rows = rows.slice().sort(function (a, b) { return b - a; });
    let i = 0;
    while (i < rows.length) {
      let j = i;
      while (j + 1 < rows.length && rows[j + 1] === rows[j] - 1) j++;
      sh.deleteRows(rows[j], j - i + 1);
      i = j + 1;
    }
    if (rows.length) sh.insertRowsAfter(sh.getMaxRows(), rows.length); // keep the sheet the same size
  }
  function ensureRows_(sh, lastRow) {
    if (sh.getMaxRows() < lastRow) sh.insertRowsAfter(sh.getMaxRows(), lastRow - sh.getMaxRows() + 50);
  }
  /** Removes every block of one day and its Top 3 / reflection row. */
  function clearDay_(ymd) {
    if (!isYmd(ymd)) throw new Error('Bad date');
    const L = logRows_();
    deleteRows_(L.sh, L.rows.filter(function (r) { return r.date === ymd; }).map(function (r) { return r.row; }));
    const d = daysRow_(ymd, false);
    if (d.row) d.sh.deleteRow(d.row);
  }
  /** Empties Schedule Log and Days (Routine, To-Do, Dates and Notes are kept). */
  function resetAll_() {
    const L = logRows_();
    deleteRows_(L.sh, L.rows.map(function (r) { return r.row; }));
    const sh = sheet_(DAYS), last = sh.getLastRow();
    if (last >= 2) sh.getRange(2, 1, last - 1, DAYS_HEAD.length).clearContent();
  }
  function prettyDay_(ymd) { // "2026-12-16" -> "Wed 16 Dec"
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dowOf_(ymd)] + ' ' + Number(m[3]) + ' ' +
      ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1];
  }
  function addNote_(old, line) { return old ? old + ' · ' + line : line; }
  /** Marks a block Moved and puts the task at the new date and time. */
  function moveBlock_(id, toDate, toStart) {
    if (!isYmd(toDate) || !hhmm_(toStart)) throw new Error('Moved: pick a date and time');
    toStart = hhmm_(toStart);
    const L = logRows_();
    const src = L.rows.filter(function (r) { return r.id === String(id); })[0];
    if (!src) return;
    writeLogRow_(L.sh, L.C, src.row, { status: 'Moved', notes: addNote_(src.notes.replace(/(?: · )?Moved to [^·]*/g, '').trim(), 'Moved to ' + prettyDay_(toDate) + ', ' + toStart) });
    const t = minutesBetween_('00:00', toStart);
    const hit = L.rows.filter(function (r) {
      if (r.date !== toDate || r.id === src.id || !r.start || !r.end) return false;
      const a = minutesBetween_('00:00', r.start), len = minutesBetween_(r.start, r.end);
      return len > 0 && ((t - a + 1440) % 1440) < len;
    })[0];
    const from = 'from ' + prettyDay_(src.date) + ', ' + src.start;
    if (hit) {
      writeLogRow_(L.sh, L.C, hit.row, { notes: addNote_(hit.notes, 'Moved here: ' + src.planned + ' (' + from + ')') });
    } else {
      const len = minutesBetween_(src.start, src.end) || 60;
      const end = minutesBetween_('00:00', toStart) + len;
      const endS = ('0' + (Math.floor(end / 60) % 24)).slice(-2) + ':' + ('0' + (end % 60)).slice(-2);
      addBlock_(toDate, { start: toStart, end: endS, category: src.category, planned: src.planned, notes: 'Moved ' + from });
    }
  }
  function addBlock_(ymd, fields) {
    const sh = sheet_(LOG), C = logCols_(sh);
    const id = fields.id || newId_();
    if (findRowById_(sh, C, id)) return updateBlock_(id, fields); // a retried add
    const row = lastDataRow_(sh, C) + 1;
    ensureRows_(sh, row);
    const f = Object.assign({}, fields, { date: ymd, id: id });
    writeLogRow_(sh, C, row, f);
    return id;
  }
  function updateBlock_(id, fields) {
    const sh = sheet_(LOG), C = logCols_(sh);
    const row = findRowById_(sh, C, id);
    if (!row) return; // deleted elsewhere: ignore
    const f = Object.assign({}, fields); delete f.id; delete f.date;
    writeLogRow_(sh, C, row, f);
  }
  function deleteBlock_(id) {
    const sh = sheet_(LOG), C = logCols_(sh);
    const row = findRowById_(sh, C, id);
    if (row) sh.deleteRow(row);
  }

  /* ---------- Routine ---------- */
  const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  function dowOf_(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
    return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay();
  }
  /** "Daily", "Weekdays", "Weekends", "Mon-Sat", "Mon, Wed, Fri" ... */
  function dayMatches_(spec, dow) {
    const s = String(spec || '').trim().toLowerCase();
    if (!s || s === 'daily' || s === 'every day' || s === 'everyday' || s === 'all') return true;
    if (s === 'weekdays' || s === 'weekday') return dow >= 1 && dow <= 5;
    if (s === 'weekends' || s === 'weekend') return dow === 0 || dow === 6;
    return s.split(/[,;\/]+/).some(function (part) {
      const p = part.trim();
      const r = /^([a-z]{3})[a-z]*\s*(?:-|to)\s*([a-z]{3})[a-z]*$/.exec(p);
      if (r) {
        let a = DOW.indexOf(r[1]), b = DOW.indexOf(r[2]);
        if (a < 0 || b < 0) return false;
        for (let i = a, n = 0; n < 7; i = (i + 1) % 7, n++) { if (i === dow) return true; if (i === b) break; }
        return false;
      }
      return DOW.indexOf(p.slice(0, 3)) === dow;
    });
  }
  function routineRows_() {
    const sh = ss_().getSheetByName(ROUTINE);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, ROUTINE_HEAD.length).getDisplayValues()
      .map(function (r) { return { days: r[0], start: hhmm_(r[1]), end: hhmm_(r[2]), category: String(r[3]).trim(), task: String(r[4]).trim(), counts: String(r[5]).trim() }; })
      .filter(function (r) { return r.task && r.start && r.end; });
  }
  /** Fills a day from Routine, only if the day has no blocks yet. Returns the number added. */
  function buildDay_(ymd) {
    if (!isYmd(ymd)) throw new Error('Bad date');
    const L = logRows_();
    if (L.rows.some(function (r) { return r.date === ymd; })) return 0;
    const dow = dowOf_(ymd);
    const todo = routineRows_().filter(function (r) { return dayMatches_(r.days, dow); })
      .sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
    if (!todo.length) return 0;
    const sh = L.sh, C = L.C;
    const start = lastDataRow_(sh, C) + 1;
    ensureRows_(sh, start + todo.length - 1);
    // Write column by column (the Minutes column must stay empty for its array formula).
    const put = function (k, fn, fmt) {
      if (!C[k]) return;
      const r = sh.getRange(start, C[k], todo.length, 1);
      r.setValues(todo.map(function (x) { return [fn(x)]; }));
      if (fmt) r.setNumberFormat(fmt);
    };
    const d = toDate_(ymd);
    put('date', function () { return d; }, 'yyyy-mm-dd');
    put('start', function (x) { return dayFrac_(x.start); }, 'HH:mm');
    put('end', function (x) { return dayFrac_(x.end); }, 'HH:mm');
    put('category', function (x) { return x.category; });
    put('planned', function (x) { return x.task; });
    put('actual', function () { return ''; });
    put('status', function (x) { return /^(no|n|false)$/i.test(x.counts) ? 'Not Counted' : ''; });
    put('reason', function () { return ''; });
    put('notes', function () { return ''; });
    put('id', function () { return newId_(); });
    return todo.length;
  }

  /* ---------- Days (priorities + reflection) ---------- */
  function daysRow_(ymd, create) {
    const sh = sheet_(DAYS), last = sh.getLastRow();
    if (last >= 2) {
      const r = sh.getRange(2, 1, last - 1, 1);
      const v = r.getValues(), dsp = r.getDisplayValues();
      for (let i = 0; i < v.length; i++) if (ymdOf_(v[i][0], dsp[i][0]) === ymd) return { sh: sh, row: i + 2 };
    }
    if (!create) return { sh: sh, row: 0 };
    const row = Math.max(last, 1) + 1;
    sh.getRange(row, 1, 1, DAYS_HEAD.length).setValues([[toDate_(ymd), '', false, '', false, '', false, '', '', '', '', '']]);
    sh.getRange(row, 1).setNumberFormat('yyyy-mm-dd');
    return { sh: sh, row: row };
  }
  function readDay_(ymd) {
    const out = { priorities: [0, 1, 2].map(function () { return { done: false, text: '' }; }), reflection: {} };
    REFLECTION_KEYS.forEach(function (k) { out.reflection[k] = ''; });
    const d = daysRow_(ymd, false);
    if (!d.row) return out;
    const v = d.sh.getRange(d.row, 1, 1, DAYS_HEAD.length).getValues()[0];
    const s = d.sh.getRange(d.row, 1, 1, DAYS_HEAD.length).getDisplayValues()[0];
    out.priorities = [0, 1, 2].map(function (i) { return { text: s[1 + i * 2], done: v[2 + i * 2] === true || String(v[2 + i * 2]).toUpperCase() === 'TRUE' }; });
    REFLECTION_KEYS.forEach(function (k, i) { out.reflection[k] = s[7 + i]; });
    if (out.reflection.energy !== '' && !isNaN(Number(out.reflection.energy))) out.reflection.energy = Number(out.reflection.energy) + ' / 5';
    return out;
  }

  /* ---------- Reading ---------- */
  function activeDate_() {
    const sh = sheet_(VIEW);
    const v = sh.getRange('C3').getValue();
    return ymdOf_(v, sh.getRange('C3').getDisplayValue()) || Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
  }
  /* Short-lived cache for the parts that rarely change (dropdowns, routine size, To-Do/Dates/Notes). */
  const CACHE_KEYS = { meta: 'pt.meta.v1', lists: 'pt.lists.v1' };
  function cacheGet_(key) {
    try { const v = CacheService.getScriptCache().get(key); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function cachePut_(key, val, secs) {
    try { CacheService.getScriptCache().put(key, JSON.stringify(val), secs); } catch (e) { /* too big or no cache: skip */ }
  }
  function cacheDrop_(key) {
    try { CacheService.getScriptCache().removeAll(key ? [key] : [CACHE_KEYS.meta, CACHE_KEYS.lists]); } catch (e) { /* ignore */ }
  }
  /** Blocks, Top 3 and reflection for every date from..to (at most 62 days), in one pass over the sheet. */
  function daysRange_(from, to) {
    if (!isYmd(from) || !isYmd(to) || from > to) throw new Error('Bad range');
    const out = {};
    const L = logRows_();
    L.rows.forEach(function (r) {
      if (r.date < from || r.date > to) return;
      (out[r.date] = out[r.date] || { blocks: [] }).blocks.push(r);
    });
    Object.keys(out).forEach(function (d) {
      out[d].blocks = out[d].blocks.sort(function (a, b) { return (a.start || '99') < (b.start || '99') ? -1 : (a.start || '99') > (b.start || '99') ? 1 : a.row - b.row; }).map(blockOut_);
    });
    const sh = sheet_(DAYS), last = sh.getLastRow();
    if (last >= 2) {
      const rng = sh.getRange(2, 1, last - 1, DAYS_HEAD.length);
      const v = rng.getValues(), dsp = rng.getDisplayValues();
      v.forEach(function (row, i) {
        const d = ymdOf_(row[0], dsp[i][0]);
        if (!d || d < from || d > to) return;
        const o = out[d] = out[d] || { blocks: [] };
        o.priorities = [0, 1, 2].map(function (k) { return { text: dsp[i][1 + k * 2], done: row[2 + k * 2] === true || String(row[2 + k * 2]).toUpperCase() === 'TRUE' }; });
        o.reflection = {};
        REFLECTION_KEYS.forEach(function (k, j) { o.reflection[k] = dsp[i][7 + j]; });
        if (o.reflection.energy !== '' && !isNaN(Number(o.reflection.energy))) o.reflection.energy = Number(o.reflection.energy) + ' / 5';
      });
    }
    return out;
  }
  function read_(ymd) {
    const date = isYmd(ymd) ? ymd : activeDate_();
    const L = logRows_();
    const blocks = L.rows.filter(function (r) { return r.date === date; })
      .sort(function (a, b) { return (a.start || '99') < (b.start || '99') ? -1 : (a.start || '99') > (b.start || '99') ? 1 : a.row - b.row; })
      .map(blockOut_);
    const day = readDay_(date);
    let lists = cacheGet_(CACHE_KEYS.lists);
    if (!lists) {
      lists = {};
      Object.keys(LISTS).forEach(function (name) { lists[name] = readList_(name); });
      cachePut_(CACHE_KEYS.lists, lists, 300);
    }
    let meta = cacheGet_(CACHE_KEYS.meta);
    if (!meta) {
      meta = { options: options_(L), routineCount: routineRows_().length };
      cachePut_(CACHE_KEYS.meta, meta, 600);
    }
    const options = Object.assign({}, meta.options);
    options.blockCategories = (options.blockCategories || CATEGORIES).slice();
    L.rows.forEach(function (r) { if (r.category && options.blockCategories.indexOf(r.category) < 0) options.blockCategories.push(r.category); });
    return { version: VERSION, schema: 2, date: date, blocks: blocks, priorities: day.priorities, reflection: day.reflection,
      lists: lists, options: options, hasFocus: false, routineCount: meta.routineCount, updatedAt: new Date().toISOString() };
  }

  /** Values of a cell's dropdown (list or range rule), or null. */
  function dropdown_(range) {
    try {
      const dv = range.getDataValidation();
      if (!dv) return null;
      const type = dv.getCriteriaType(), vals = dv.getCriteriaValues();
      const C = SpreadsheetApp.DataValidationCriteria;
      let out = null;
      if (type === C.VALUE_IN_LIST) out = vals[0];
      else if (type === C.VALUE_IN_RANGE) out = [].concat.apply([], vals[0].getDisplayValues());
      return out ? out.map(String).filter(function (x) { return x.trim() !== ''; }) : null;
    } catch (err) { return null; }
  }
  function blockCategories_(L) {
    let list = dropdown_(L.sh.getRange(2, L.C.category)) || CATEGORIES.slice();
    L.rows.forEach(function (r) { if (r.category && list.indexOf(r.category) < 0) list.push(r.category); });
    return list;
  }
  function options_(L) {
    const o = { blockCategories: blockCategories_(L), blockStatuses: dropdown_(L.sh.getRange(2, L.C.status)) || STATUSES.slice(),
      reasons: dropdown_(L.sh.getRange(2, L.C.reason)) || REASONS.slice() };
    const t = listSheet_('todo'), d = listSheet_('date'), n = listSheet_('note');
    if (t) { o.todoCategories = dropdown_(t.getRange(LIST_FIRST, 4)); o.todoPriorities = dropdown_(t.getRange(LIST_FIRST, 5)); o.todoStatuses = dropdown_(t.getRange(LIST_FIRST, 7)); }
    if (d) o.dateCategories = dropdown_(d.getRange(LIST_FIRST, 5));
    if (n) o.noteCategories = dropdown_(n.getRange(LIST_FIRST, 4));
    return o;
  }

  /* ---------- Writing ---------- */
  function apply_(c) {
    if (c.type === 'blockAdd') {
      addBlock_(isYmd(c.date) ? c.date : activeDate_(), Object.assign({}, c.fields || {}, { id: c.id }));
    } else if (c.type === 'block') {
      if (!c.id) return; // a change queued by the old app (by row index): can't be applied safely
      updateBlock_(c.id, c.fields || {});
    } else if (c.type === 'blockDel') {
      deleteBlock_(c.id);
    } else if (c.type === 'dayClear') {
      clearDay_(c.date);
    } else if (c.type === 'move') {
      moveBlock_(c.id, c.toDate, c.toStart);
    } else if (c.type === 'priority') {
      const i = Number(c.index);
      if (!(i >= 0 && i < 3)) throw new Error('Bad priority index');
      const d = daysRow_(isYmd(c.date) ? c.date : activeDate_(), true);
      if ('text' in c) d.sh.getRange(d.row, 2 + i * 2).setValue(String(c.text));
      if ('done' in c) d.sh.getRange(d.row, 3 + i * 2).setValue(!!c.done);
    } else if (c.type === 'reflection') {
      const i = REFLECTION_KEYS.indexOf(c.key);
      if (i < 0) throw new Error('Bad reflection key');
      const d = daysRow_(isYmd(c.date) ? c.date : activeDate_(), true);
      let v = String(c.value == null ? '' : c.value);
      if (c.key === 'energy') { const n = parseInt(v, 10); v = isNaN(n) ? '' : n; }
      d.sh.getRange(d.row, 8 + i).setValue(v);
    } else if (c.type === 'date') {
      setDate_(c.value);
    } else if (c.type === 'list' || c.type === 'listClear') {
      applyList_(c);
      cacheDrop_(CACHE_KEYS.lists);
    } else if (c.type === 'category') {
      applyCategory_(c);
      cacheDrop_(CACHE_KEYS.meta);
    }
  }

  function setDate_(ymd) {
    if (!isYmd(ymd)) throw new Error('Bad date');
    const cell = sheet_(VIEW).getRange('C3');
    cell.setValue(toDate_(ymd));
    cell.setNumberFormat('yyyy-mm-dd');
  }

  function listSheet_(name) {
    const cfg = LISTS[name];
    if (!cfg) throw new Error('Unknown list');
    return ss_().getSheetByName(cfg.sheet);
  }
  function readList_(name) {
    const cfg = LISTS[name], sh = listSheet_(name);
    if (!sh) return null; // tab missing: the app hides that screen
    const fields = Object.keys(cfg.cols);
    const width = Math.max.apply(null, fields.map(function (f) { return cfg.cols[f]; })) - 1;
    const range = sh.getRange(LIST_FIRST, 2, LIST_ROWS, width);
    const vals = range.getValues(), disp = range.getDisplayValues();
    const items = [];
    vals.forEach(function (r, i) {
      const item = { row: LIST_FIRST + i };
      fields.forEach(function (f) {
        const c = cfg.cols[f] - 2, v = r[c];
        if (cfg.bools.indexOf(f) >= 0) item[f] = v === true;
        else if (cfg.dates.indexOf(f) >= 0) item[f] = v instanceof Date ? Utilities.formatDate(v, tz_(), 'yyyy-MM-dd') : String(disp[i][c] || '');
        else item[f] = disp[i][c];
      });
      if (String(item[cfg.key] || '').trim() !== '') items.push(item);
    });
    return items;
  }
  function applyList_(c) {
    const cfg = LISTS[c.list], sh = listSheet_(c.list);
    if (!sh) throw new Error('Tab for ' + c.list + ' not found');
    const row = Number(c.row);
    if (!(row >= LIST_FIRST && row < LIST_FIRST + LIST_ROWS)) throw new Error('That list is full (18 rows)');
    if (c.type === 'listClear') {
      Object.keys(cfg.cols).forEach(function (f) {
        if (cfg.readonly.indexOf(f) >= 0) return;               // keep formulas
        const cell = sh.getRange(row, cfg.cols[f]);
        if (cfg.bools.indexOf(f) >= 0) cell.setValue(false); else cell.clearContent();
      });
      return;
    }
    Object.keys(c.fields || {}).forEach(function (f) {
      if (!cfg.cols[f] || cfg.readonly.indexOf(f) >= 0) return;
      let v = c.fields[f];
      if (cfg.bools.indexOf(f) >= 0) v = !!v;
      else if (cfg.dates.indexOf(f) >= 0) v = toDate_(v);
      else v = String(v == null ? '' : v);
      sh.getRange(row, cfg.cols[f]).setValue(v);
    });
  }
  // Block categories are a dropdown on Schedule Log (and Routine); the other tabs keep
  // their categories in a column (To-Do J, Important Dates I, Notes H, rows 8-25).
  function applyCategory_(c) {
    const value = String(c.value || '').trim();
    if (!value) throw new Error('Empty category');
    if (c.scope === 'block') {
      const L = logRows_();
      let list = (dropdown_(L.sh.getRange(2, L.C.category)) || CATEGORIES.slice()).filter(function (x) { return x !== value; });
      if (c.op === 'add') list.push(value);
      if (!list.length) throw new Error('Keep at least one category');
      setCategoryRules_(list);
      return;
    }
    const col = CAT_COL[c.scope], sh = listSheet_(c.scope);
    if (!col || !sh) throw new Error('Unknown category list');
    const range = sh.getRange(LIST_FIRST, col, LIST_ROWS, 1);
    let list = range.getDisplayValues().map(function (r) { return r[0]; }).filter(function (x) { return String(x).trim() !== '' && x !== value; });
    if (c.op === 'add') list.push(value);
    if (list.length > LIST_ROWS) throw new Error('Category list is full (18)');
    const out = [];
    for (let i = 0; i < LIST_ROWS; i++) out.push([list[i] || '']);
    range.setValues(out);
  }
  function listRule_(list) {
    return SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(true).build();
  }
  function setCategoryRules_(list) {
    const log = sheet_(LOG), C = logCols_(log);
    log.getRange(2, C.category, log.getMaxRows() - 1, 1).setDataValidation(listRule_(list));
    const r = ss_().getSheetByName(ROUTINE);
    if (r) r.getRange(2, 4, r.getMaxRows() - 1, 1).setDataValidation(listRule_(list));
  }

  /* ---------- History for the calendar ---------- */
  /** Every day in the log: [{ date, b: [[category, status, minutes], ...], energy }]. */
  function history_() {
    const days = {};
    logRows_().rows.forEach(function (r) {
      (days[r.date] = days[r.date] || { date: r.date, b: [], energy: '' }).b.push([r.category, r.status, r.minutes]);
    });
    const dsh = ss_().getSheetByName(DAYS);
    if (dsh && dsh.getLastRow() >= 2) {
      const rng = dsh.getRange(2, 1, dsh.getLastRow() - 1, DAYS_HEAD.length);
      const v = rng.getValues(), s = rng.getDisplayValues();
      v.forEach(function (r, i) { const k = ymdOf_(r[0], s[i][0]); if (days[k] && s[i][11] !== '') days[k].energy = s[i][11] + ' / 5'; });
    }
    const cur = activeDate_();
    if (days[cur]) days[cur].active = true;
    return Object.keys(days).sort().map(function (k) { return days[k]; });
  }

  /* ---------- One-time setup / upgrade ---------- */
  function setup() {
    const ss = ss_();
    cacheDrop_();
    ss.setSpreadsheetTimeZone(TZ);
    const report = [];
    report.push(migrateLog_());
    report.push(ensureRoutine_());
    report.push(ensureDays_());
    report.push(compactLog_());
    writeHistoryFormulas_();
    writeViewFormulas_();
    report.push('History and Daily schedule formulas updated');
    report.push(installTrigger());
    report.push(clearUnusedFutureDays_());
    SpreadsheetApp.flush();
    const msg = report.filter(String).join('\n');
    Logger.log(msg);
    return msg;
  }

  function migrateLog_() {
    const ss = ss_();
    let sh = ss.getSheetByName(LOG);
    let rows = [];
    let note = '';
    if (sh && isNewLog_()) {
      note = 'Schedule Log already uses Start/End';
    } else {
      if (sh && sh.getLastRow() >= 2) {
        const width = sh.getLastColumn();
        const heads = sh.getRange(1, 1, 1, width).getDisplayValues()[0].map(function (h) { return String(h).trim().toLowerCase(); });
        const col = function (name) { return heads.findIndex(function (h) { return h.indexOf(name) === 0; }); };
        const iDate = col('date'), iTime = col('time'), iCat = col('category'), iPlan = col('planned'), iAct = col('actual'),
          iSt = col('status'), iNote = heads.findIndex(function (h) { return h.indexOf('reflection') === 0 || h.indexOf('notes') >= 0; });
        const rng = sh.getRange(2, 1, sh.getLastRow() - 1, width);
        const vals = rng.getValues(), disp = rng.getDisplayValues();
        vals.forEach(function (r, i) {
          const s = disp[i];
          const ymd = ymdOf_(r[iDate], s[iDate]);
          const t = String(iTime >= 0 ? s[iTime] : '').split(/\s*-\s*/);
          if (!ymd || t.length < 2) return;
          const planned = iPlan >= 0 ? String(s[iPlan]).trim() : '';
          let actual = iAct >= 0 ? String(s[iAct]).trim() : '';
          if (actual === planned) actual = '';
          let status = iSt >= 0 ? String(s[iSt]).trim() : '';
          status = OLD_STATUS[status] || status;
          let notes = iNote >= 0 ? String(s[iNote]).trim() : '';
          if (TEMPLATE_NOTES.indexOf(notes) >= 0) notes = '';
          rows.push([toDate_(ymd), dayFrac_(t[0]), dayFrac_(t[1]), '', iCat >= 0 ? String(s[iCat]).trim() : '', planned, actual, status, '', notes, newId_()]);
        });
        const backup = sh.copyTo(ss);
        const old = ss.getSheetByName('Old Schedule Log (backup)');
        if (old) ss.deleteSheet(old);
        backup.setName('Old Schedule Log (backup)');
        backup.hideSheet();
        note = 'Schedule Log converted to Start/End (' + rows.length + ' rows); backup kept in hidden tab "Old Schedule Log (backup)"';
      } else {
        note = 'Schedule Log created';
      }
      if (!sh) sh = ss.insertSheet(LOG);
      sh.clear();
      sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
      if (sh.getMaxColumns() < LOG_HEAD.length) sh.insertColumnsAfter(sh.getMaxColumns(), LOG_HEAD.length - sh.getMaxColumns());
      if (sh.getMaxRows() < 500) sh.insertRowsAfter(sh.getMaxRows(), 500 - sh.getMaxRows());
      sh.getRange(1, 1, 1, LOG_HEAD.length).setValues([LOG_HEAD]).setFontWeight('bold');
      if (rows.length) {
        const put = function (c, fn) { sh.getRange(2, c, rows.length, 1).setValues(rows.map(function (r) { return [fn(r)]; })); };
        put(1, function (r) { return r[0]; }); put(2, function (r) { return r[1]; }); put(3, function (r) { return r[2]; });
        sh.getRange(2, 5, rows.length, 7).setValues(rows.map(function (r) { return r.slice(4); }));
      }
      sh.setFrozenRows(1);
    }
    // Formats, minutes formula and dropdowns (re-applied every run).
    sh.getRange('A2:A').setNumberFormat('yyyy-mm-dd');
    sh.getRange('B2:C').setNumberFormat('HH:mm');
    sh.getRange('D1').setFormula('={"Minutes";ARRAYFORMULA(IF((B2:B="")+(C2:C=""),"",ROUND(MOD(C2:C-B2:B,1)*1440)))}');
    // Actual Start / Actual End columns (added in 2.5), after ID.
    const heads0 = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(function (h) { return String(h).trim().toLowerCase(); });
    ['Actual Start', 'Actual End'].forEach(function (h) {
      if (heads0.indexOf(h.toLowerCase()) >= 0) return;
      const col = sh.getLastColumn() + 1;
      if (sh.getMaxColumns() < col) sh.insertColumnsAfter(sh.getMaxColumns(), col - sh.getMaxColumns());
      sh.getRange(1, col).setValue(h).setFontWeight('bold');
      heads0.push(h.toLowerCase());
    });
    const C = logCols_(sh), n = sh.getMaxRows() - 1;
    sh.getRange(2, C.actualStart, n, 1).setNumberFormat('HH:mm');
    sh.getRange(2, C.actualEnd, n, 1).setNumberFormat('HH:mm');
    sh.getRange(2, C.status, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).setAllowInvalid(true).build());
    sh.getRange(2, C.reason, n, 1).setDataValidation(listRule_(REASONS));
    const cats = (dropdown_(sh.getRange(2, C.category)) || CATEGORIES).slice(); // keep the user's own list
    if (cats.indexOf('Swadhyay Bhajan') < 0) cats.push('Swadhyay Bhajan'); // has its own card on the dashboard (2.6)
    sh.getRange(2, C.category, n, 1).getDisplayValues().forEach(function (r) { const v = String(r[0]).trim(); if (v && cats.indexOf(v) < 0) cats.push(v); });
    sh.getRange(2, C.category, n, 1).setDataValidation(listRule_(cats));
    sh.setColumnWidth(C.planned, 200); sh.setColumnWidth(C.actual, 200); sh.setColumnWidth(C.notes, 200);
    return note;
  }

  function ensureRoutine_() {
    const ss = ss_();
    let sh = ss.getSheetByName(ROUTINE);
    let note = 'Routine tab already exists';
    if (!sh) {
      sh = ss.insertSheet(ROUTINE);
      sh.getRange(1, 1, 1, ROUTINE_HEAD.length).setValues([ROUTINE_HEAD]).setFontWeight('bold');
      sh.getRange(2, 1, DEFAULT_ROUTINE.length, ROUTINE_HEAD.length).setValues(DEFAULT_ROUTINE.map(function (r) {
        return [r[0], dayFrac_(r[1]), dayFrac_(r[2]), r[3], r[4], r[5]];
      }));
      sh.setFrozenRows(1);
      sh.setColumnWidth(1, 110); sh.setColumnWidth(5, 240);
      sh.getRange('H1').setValue('How it works').setFontWeight('bold');
      sh.getRange('H2').setValue('Days: Daily, Weekdays, Weekends, Mon-Sat, or a list like Mon, Wed, Fri');
      sh.getRange('H3').setValue('Start / End: any length, e.g. 08:30 to 11:00. Overnight is fine (23:30 to 06:00).');
      sh.getRange('H4').setValue('Counts: No = shown but not counted in adherence (sleep, meals).');
      sh.getRange('H5').setValue('New days open empty. Press "Fill from routine" in the app to copy these rows into a day.');
      sh.getRange('H6').setValue('Changing a row here affects future days only.');
      note = 'Routine tab created with a starter week (edit it to match your real routine)';
    }
    sh.getRange('B2:C').setNumberFormat('HH:mm');
    const n = sh.getMaxRows() - 1;
    sh.getRange(2, 6, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Yes', 'No'], true).setAllowInvalid(true).build());
    sh.getRange(2, 1, n, 1).setDataValidation(listRule_(['Daily', 'Weekdays', 'Weekends', 'Mon-Sat', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']));
    const log = sheet_(LOG), dv = dropdown_(log.getRange(2, logCols_(log).category));
    if (dv) sh.getRange(2, 4, n, 1).setDataValidation(listRule_(dv));
    return note;
  }

  function ensureDays_() {
    const ss = ss_();
    let sh = ss.getSheetByName(DAYS);
    if (sh) return 'Days tab already exists';
    sh = ss.insertSheet(DAYS);
    sh.getRange(1, 1, 1, DAYS_HEAD.length).setValues([DAYS_HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange('A2:A').setNumberFormat('yyyy-mm-dd');
    // Checkbox rule only (no FALSE values), so the tab's last row stays the last real day.
    const box = SpreadsheetApp.newDataValidation().requireCheckbox().build();
    ['C2:C', 'E2:E', 'G2:G'].forEach(function (a) { sh.getRange(a).setDataValidation(box); });
    // Carry over what the Daily schedule tab holds for its Active Date.
    const view = ss.getSheetByName(VIEW);
    if (view) {
      const ymd = activeDate_();
      const pr = view.getRange('K6:L8').getValues();
      const ref = view.getRange('L11:L15').getDisplayValues().map(function (r) { return r[0]; });
      const energy = parseInt(ref[4], 10);
      const isTemplate = /^Protected 8-10 AM/.test(ref[0]);
      sh.getRange(2, 1, 1, DAYS_HEAD.length).setValues([[toDate_(ymd), String(pr[0][1] || ''), pr[0][0] === true, String(pr[1][1] || ''), pr[1][0] === true, String(pr[2][1] || ''), pr[2][0] === true,
        isTemplate ? '' : ref[0], isTemplate ? '' : ref[1], isTemplate ? '' : ref[2], isTemplate ? '' : ref[3], isNaN(energy) ? '' : energy]]);
    }
    return 'Days tab created';
  }

  function writeHistoryFormulas_() {
    const ss = ss_();
    let sh = ss.getSheetByName(HIST);
    if (!sh) sh = ss.insertSheet(HIST);
    const head = ['Date', 'Plan Adherence %', 'Deep Work Hours (done)', 'Counted Blocks', 'Done', 'Partly', 'Missed', 'Planned Hours', 'Top 3 Done', 'Energy'];
    if (sh.getMaxColumns() < head.length) sh.insertColumnsAfter(sh.getMaxColumns(), head.length - sh.getMaxColumns());
    sh.getRange(2, 1, Math.max(sh.getMaxRows() - 1, 1), sh.getMaxColumns()).clearContent();
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
    const lg = "'" + LOG + "'!";
    // No LET here: Sheets refuses LET names bound to open-ended ranges on another tab ("Formula parse error").
    const D = lg + '$A$2:$A', S = lg + '$H$2:$H', M = lg + '$D$2:$D', C = lg + '$E$2:$E';
    const map = function (body) { return '=MAP(A2:A,LAMBDA(day,IF(day="","",' + body + ')))'; };
    const sum = function (crit) { return 'SUMIFS(' + M + ',' + D + ',day' + crit + ')'; };
    const counted = sum(',' + S + ',"<>Not Counted",' + S + ',"<>Moved",' + S + ',"<>"');
    sh.getRange('A2').setFormula('=IFERROR(SORT(UNIQUE(FILTER(' + lg + 'A2:A,' + lg + 'A2:A<>""))),"")');
    sh.getRange('B2').setFormula(map('IF(' + counted + '=0,"",(' + sum(',' + S + ',"Done"') + '+0.5*' + sum(',' + S + ',"Partly"') + '+0.25*' + sum(',' + S + ',"Partially"') + ')/' + counted + ')'));
    sh.getRange('C2').setFormula(map('ROUND((' + sum(',' + C + ',"Deep Work",' + S + ',"Done"') + '+0.5*' + sum(',' + C + ',"Deep Work",' + S + ',"Partly"') + '+0.25*' + sum(',' + C + ',"Deep Work",' + S + ',"Partially"') + ')/60,2)'));
    sh.getRange('D2').setFormula(map('COUNTIFS(' + D + ',day,' + S + ',"<>Not Counted",' + S + ',"<>Moved",' + S + ',"<>")'));
    sh.getRange('E2').setFormula(map('COUNTIFS(' + D + ',day,' + S + ',"Done")'));
    sh.getRange('F2').setFormula(map('COUNTIFS(' + D + ',day,' + S + ',"Partly")'));
    sh.getRange('G2').setFormula(map('COUNTIFS(' + D + ',day,' + S + ',"Missed")'));
    sh.getRange('H2').setFormula(map('ROUND(' + sum(',' + S + ',"<>Not Counted",' + S + ',"<>Moved"') + '/60,2)'));
    sh.getRange('I2').setFormula('=MAP(A2:A,LAMBDA(day,IF(day="","",IFERROR(LET(rowNum,MATCH(day,Days!$A$2:$A,0),(INDEX(Days!$C$2:$C,rowNum)=TRUE)+(INDEX(Days!$E$2:$E,rowNum)=TRUE)+(INDEX(Days!$G$2:$G,rowNum)=TRUE)),""))))');
    sh.getRange('J2').setFormula('=MAP(A2:A,LAMBDA(day,IF(day="","",IFERROR(INDEX(Days!$L$2:$L,MATCH(day,Days!$A$2:$A,0)),""))))');
    sh.getRange('A2:A').setNumberFormat('yyyy-mm-dd');
    sh.getRange('B2:B').setNumberFormat('0.0%');
  }

  function writeViewFormulas_() {
    const sh = ss_().getSheetByName(VIEW);
    if (!sh) return;
    const lg = "'" + LOG + "'!";
    const day = 'INT($C$3)';
    const c3 = sh.getRange('C3'), v = c3.getValue();
    if (v instanceof Date) { c3.setValue(toDate_(Utilities.formatDate(v, tz_(), 'yyyy-MM-dd'))); c3.setNumberFormat('yyyy-mm-dd'); }
    sh.getRange('B10:H40').clearContent();
    sh.getRange('B10:F40').clearDataValidations();
    sh.getRange('B10').setFormula('=ARRAYFORMULA(IFERROR(LET(f,FILTER({' + lg + 'B2:B,' + lg + 'C2:C,' + lg + 'E2:H},' + lg + 'A2:A=' + day + '),s,SORT(f,1,TRUE),' +
      '{TEXT(INDEX(s,0,1),"HH:mm")&" - "&TEXT(INDEX(s,0,2),"HH:mm"),INDEX(s,0,3),INDEX(s,0,4),IF(INDEX(s,0,5)="",IF(INDEX(s,0,6)="Done",INDEX(s,0,4),""),INDEX(s,0,5)),INDEX(s,0,6)}),""))');
    const align = [];
    for (let r = 10; r <= 33; r++) align.push(['=IF(F' + r + '="","",IF(F' + r + '="Not Counted","Not Counted",IF(F' + r + '="Done","On Track",IF(F' + r + '="Moved","Moved",IF(OR(F' + r + '="Partly",F' + r + '="Partially"),"Needs Focus","Off Track")))))']);
    sh.getRange('G10:G33').setFormulas(align);
    sh.getRange('H10').setFormula('=IFERROR(LET(f,FILTER({' + lg + 'B2:B,' + lg + 'J2:J},' + lg + 'A2:A=' + day + '),INDEX(SORT(f,1,TRUE),0,2)),"")');
    const H = function (col) { return 'INDEX(History!$' + col + '$2:$' + col + ',MATCH(' + day + ',History!$A$2:$A,0))'; };
    sh.getRange('B6').setFormula('=LET(v,IFERROR(' + H('B') + ',""),IF(v="",0,v))');
    sh.getRange('E6').setFormula('=IFERROR(' + H('C') + ',0)&" hrs"');
    sh.getRange('G6').setFormula('=IFERROR(' + H('E') + '&" / "&' + H('D') + ',"0 / 0")');
    sh.getRange('B7').setValue('Minutes-weighted, counted blocks');
    sh.getRange('E7').setValue('Hours of Deep Work done');
    sh.getRange('G7').setValue('Done vs. counted blocks');
    const D = function (col) { return 'INDEX(Days!$' + col + '$2:$' + col + ',MATCH(' + day + ',Days!$A$2:$A,0))'; };
    sh.getRange('K6:K8').setFormulas([['=IFERROR(' + D('C') + '=TRUE,FALSE)'], ['=IFERROR(' + D('E') + '=TRUE,FALSE)'], ['=IFERROR(' + D('G') + '=TRUE,FALSE)']]);
    sh.getRange('L6:L8').setFormulas([['=IFERROR(' + D('B') + '&"","")'], ['=IFERROR(' + D('D') + '&"","")'], ['=IFERROR(' + D('F') + '&"","")']]);
    sh.getRange('L11:L15').setFormulas([['=IFERROR(' + D('H') + '&"","")'], ['=IFERROR(' + D('I') + '&"","")'], ['=IFERROR(' + D('J') + '&"","")'], ['=IFERROR(' + D('K') + '&"","")'],
      ['=IFERROR(IF(' + D('L') + '="","",' + D('L') + '&" / 5"),"")']]);
    sh.getRange('K18').setFormula('=IFERROR(SORT(UNIQUE(FILTER(C10:C33,C10:C33<>""))),"")');
    const cat = [];
    for (let r = 18; r <= 29; r++) {
      cat.push(['=IF(K' + r + '="","",ROUND(SUMIFS(' + lg + '$D$2:$D,' + lg + '$A$2:$A,' + day + ',' + lg + '$E$2:$E,K' + r + ')/60,2))',
        '=IF(K' + r + '="","",ROUND(SUMIFS(' + lg + '$D$2:$D,' + lg + '$A$2:$A,' + day + ',' + lg + '$E$2:$E,K' + r + ',' + lg + '$H$2:$H,"Done")/60,2))']);
    }
    sh.getRange('L18:M29').setFormulas(cat);
    sh.getRange('L18:M30').setNumberFormat('0.##" hrs"');
    const st = [];
    for (let r = 33; r <= 37; r++) st.push(['=ROUND(SUMIFS(' + lg + '$D$2:$D,' + lg + '$A$2:$A,' + day + ',' + lg + '$H$2:$H,K' + r + ')/60,2)']);
    sh.getRange('K33:K37').setValues([['Done'], ['Partly'], ['Partially'], ['Missed'], ['Not Counted']]);
    sh.getRange('L33:L37').setFormulas(st).setNumberFormat('0.##" hrs"');
    sh.getRange('B9:H9').setValues([['Time Block', 'Category', 'Planned Task', 'Actual Task Done', 'Status', 'Alignment', 'Notes']]);
    sh.getRange('B2').setValue('PLAN VS. ACTUAL (view of Schedule Log, edit in the app or the Schedule Log tab)');
  }

  /* ---------- Nightly job ---------- */
  function installTrigger() {
    const has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'planTrackerNightly'; });
    if (has) return 'Nightly job already installed';
    ScriptApp.newTrigger('planTrackerNightly').timeBased().everyDays(1).atHour(0).nearMinute(15).inTimezone(TZ).create();
    return 'Nightly job installed (moves the sheet to the new day just after midnight)';
  }
  function nightly() {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      const today = Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd');
      setDate_(today);
    } finally { lock.releaseLock(); }
  }

  function json_(obj) {
    return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  }
  function isApiRequest(e) {
    try { return JSON.parse(e.postData.contents).app === 'plan-tracker'; } catch (err) { return false; }
  }

  return { handlePost: handlePost, isApiRequest: isApiRequest, setup: setup, nightly: nightly, installTrigger: installTrigger,
    _test: { handle: handle_, dayMatches: dayMatches_, hhmm: hhmm_, minutesBetween: minutesBetween_, buildDay: buildDay_, read: read_ } };
})();

/**
 * Money side (Expense Tracker). Each tab is a list of records with an ID.
 * The app sends whole records; a record is replaced only by a newer one, so sending twice is harmless.
 * Amounts are rupees in the sheet and whole paise (integers) in the app.
 * Reached only through PlanTracker.handlePost, after the token check.
 */
const PlanMoney = (() => {
  const TECH = [['updated', 'Updated', 'n'], ['deleted', 'Deleted', 'b'], ['id', 'ID', 't'], ['rev', 'Rev', 'n']];
  const TABLES = {
    accounts: { sheet: 'Money Accounts', need: 'name', cols: [['name', 'Name', 't', 170], ['type', 'Type', 't', 120], ['opening', 'Opening Balance', 'm', 130], ['limit', 'Credit Limit', 'm'], ['billDay', 'Bill Day', 'n'], ['dueDay', 'Due Day', 'n'], ['archived', 'Archived', 'b'], ['order', 'Order', 'n'], ['notes', 'Notes', 't', 200]].concat(TECH) },
    categories: { sheet: 'Money Categories', need: 'name', cols: [['name', 'Name', 't', 160], ['kind', 'Kind', 't'], ['subs', 'Subcategories', 't', 320], ['essential', 'Essential', 'b'], ['icon', 'Icon', 't'], ['archived', 'Archived', 'b'], ['order', 'Order', 'n']].concat(TECH) },
    log: { sheet: 'Money Log', need: 'amount', cols: [['date', 'Date', 'd'], ['time', 'Time', 't', 60], ['type', 'Type', 't'], ['amount', 'Amount', 'm', 110], ['from', 'From', 't', 150], ['to', 'To', 't', 150], ['category', 'Category', 't', 130], ['sub', 'Subcategory', 't', 120], ['title', 'Title', 't', 200], ['method', 'Method', 't'], ['merchant', 'Merchant', 't', 130], ['tags', 'Tags', 't'], ['essential', 'Essential', 'b'], ['who', 'For', 't'], ['reimburse', 'Reimbursable', 'b'], ['notes', 'Notes', 't', 200], ['group', 'Split ID', 't']].concat(TECH) },
    budgets: { sheet: 'Money Budgets', need: 'month', cols: [['month', 'Month', 't'], ['category', 'Category', 't', 160], ['planned', 'Planned', 'm', 110]].concat(TECH) },
    settings: { sheet: 'Money Settings', need: 'id', cols: [['value', 'Value', 't', 200]].concat(TECH) },
  };
  const ORDER = ['accounts', 'categories', 'log', 'budgets', 'settings']; // renames are applied before entries that use the new names
  const SUMMARY = 'Money Summary';
  const TYPES = ['Expense', 'Income', 'Transfer', 'Refund', 'Adjustment'];
  const ACCOUNT_TYPES = ['Savings', 'Current', 'Cash', 'Wallet', 'Credit card', 'Fixed deposit', 'Recurring deposit', 'Investment', 'Loan', 'Lent or borrowed'];
  const FORMAT = { t: '@', m: '#,##0.00', n: '0', b: '@', d: 'dd/mm/yyyy' };
  const MAX_OPS = 500;

  const ss_ = () => SpreadsheetApp.getActive();
  const tz_ = () => ss_().getSpreadsheetTimeZone();
  const heads_ = (sh) => sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getDisplayValues()[0].map((h) => String(h).trim().toLowerCase());
  const letter_ = (n) => { let s = ''; while (n > 0) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); } return s; };

  function ready_() { return ORDER.every((k) => ss_().getSheetByName(TABLES[k].sheet)) && !!ss_().getSheetByName(SUMMARY); }

  /** Creates any missing Money tab or column. Existing tabs keep their rows, order and extra columns. */
  function setup() {
    const made = [];
    ORDER.forEach((k) => {
      const t = TABLES[k];
      let sh = ss_().getSheetByName(t.sheet);
      const fresh = !sh;
      if (fresh) { sh = ss_().insertSheet(t.sheet, ss_().getSheets().length); made.push(t.sheet); }
      const have = fresh ? [] : heads_(sh).filter((h, i, a) => h || a.slice(i).some(Boolean));
      t.cols.forEach((c) => {
        if (have.indexOf(c[1].toLowerCase()) >= 0) return;
        have.push(c[1].toLowerCase());
        const n = have.length;
        if (sh.getMaxColumns() < n) sh.insertColumnsAfter(sh.getMaxColumns(), n - sh.getMaxColumns());
        sh.getRange(1, n).setNumberFormat('@').setValue(c[1]).setFontWeight('bold');
        sh.getRange(2, n, sh.getMaxRows() - 1, 1).setNumberFormat(FORMAT[c[2]]);
        if (c[3]) sh.setColumnWidth(n, c[3]);
        if (c[0] === 'updated' || c[0] === 'rev') sh.hideColumns(n);
        const list = c[0] !== 'type' ? null : k === 'log' ? TYPES : ACCOUNT_TYPES;
        if (list) sh.getRange(2, n, sh.getMaxRows() - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(true).build());
      });
      if (fresh) sh.setFrozenRows(1);
    });
    if (!ss_().getSheetByName(SUMMARY)) { summary_(); made.push(SUMMARY); }
    return made.length ? 'Created: ' + made.join(', ') : 'Money tabs already exist';
  }

  /** Calendar-month totals by formula, so the sheet can be read without the app. */
  function summary_() {
    const sh = ss_().insertSheet(SUMMARY, ss_().getSheets().length);
    const C = cols_(sheet_('log'), 'log');
    const col = (k) => "'Money Log'!$" + letter_(C[k]) + '$2:$' + letter_(C[k]);
    const from = 'DATE(VALUE(LEFT(mon,4)),VALUE(RIGHT(mon,2)),1)';
    const sum = (type) => 'SUMIFS(' + col('amount') + ',' + col('type') + ',"' + type + '",' + col('date') + ',">="&' + from + ',' + col('date') + ',"<"&EDATE(' + from + ',1),' + col('deleted') + ',"<>Yes")';
    const map = (body) => '=MAP(A2:A,LAMBDA(mon,IF(mon="","",' + body + ')))';
    sh.getRange(1, 1, 1, 5).setValues([['Month', 'Income', 'Expenses (less refunds)', 'Saved', 'Savings rate']]).setFontWeight('bold');
    sh.getRange('A2:A').setNumberFormat('@');
    sh.getRange('A2').setNumberFormat('General').setFormula('=IFERROR(SORT(UNIQUE(FILTER(TEXT(' + col('date') + ',"yyyy-mm"),' + col('date') + '<>"",' + col('deleted') + '<>"Yes")),1,FALSE),"")');
    sh.getRange('B2').setFormula(map(sum('Income')));
    sh.getRange('C2').setFormula(map(sum('Expense') + '-' + sum('Refund')));
    sh.getRange('D2').setFormula('=MAP(A2:A,B2:B,C2:C,LAMBDA(mon,inc,out,IF(mon="","",inc-out)))');
    sh.getRange('E2').setFormula('=MAP(A2:A,B2:B,C2:C,LAMBDA(mon,inc,out,IF(mon="","",IF(inc=0,"",(inc-out)/inc))))');
    sh.getRange('B2:D').setNumberFormat('#,##0.00');
    sh.getRange('E2:E').setNumberFormat('0%');
    sh.setFrozenRows(1); sh.setColumnWidth(3, 180);
  }

  function sheet_(k) {
    const sh = ss_().getSheetByName(TABLES[k].sheet);
    if (!sh) throw new Error('Tab "' + TABLES[k].sheet + '" not found');
    return sh;
  }
  /** Column numbers by heading, so columns can be moved in the sheet. */
  function cols_(sh, k) {
    const h = heads_(sh), C = {};
    TABLES[k].cols.forEach((c) => {
      const i = h.indexOf(c[1].toLowerCase());
      if (i < 0) throw new Error('Column "' + c[1] + '" is missing in ' + TABLES[k].sheet + '. Run setupMoney once to add it back');
      C[c[0]] = i + 1;
    });
    return C;
  }
  function toCell_(kind, v) {
    if (kind === 'm') return v === '' || v == null ? '' : Math.round(Number(v) || 0) / 100;
    if (kind === 'n') return v === '' || v == null || isNaN(Number(v)) ? '' : Number(v);
    if (kind === 'b') return v === true || v === 'Yes' ? 'Yes' : '';
    if (kind === 'd') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) throw new Error('Bad date in an entry');
      return Utilities.parseDate(v + ' 00:00', tz_(), 'yyyy-MM-dd HH:mm');
    }
    const s = String(v == null ? '' : v).slice(0, 2000);
    return /^\s*[=+]/.test(s) ? ' ' + s.trim() : s; // typed text must never run as a formula
  }
  function fromCell_(kind, v, tz) {
    if (kind === 'm') return v === '' ? '' : Math.round((typeof v === 'number' ? v : Number(String(v).replace(/[₹,\s]/g, '')) || 0) * 100);
    if (kind === 'n') return v === '' ? '' : Number(v) || 0;
    if (kind === 'b') return v === true || /^(yes|true|1)$/i.test(String(v).trim());
    if (v instanceof Date) return Utilities.formatDate(v, tz, kind === 'd' ? 'yyyy-MM-dd' : 'yyyy-MM');
    const s = String(v).trim();
    if (kind !== 'd') return s;
    const m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(s);
    return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
  }
  function grid_(sh) {
    const last = sh.getLastRow();
    return last < 2 ? [] : sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
  }
  /** Records as rows of values (smaller than objects). since > 0: only what changed after that time. */
  function read_(k, since) {
    const sh = sheet_(k), C = cols_(sh, k), t = TABLES[k], tz = tz_(), rows = [];
    grid_(sh).forEach((r) => {
      if (r[C.id - 1] === '' || (since && !(Number(r[C.rev - 1]) > since))) return;
      const o = t.cols.map((c) => fromCell_(c[2], r[C[c[0]] - 1], tz));
      if (k === 'log' && (!o[0] || o[3] === '')) return; // no readable date or amount
      rows.push(o);
    });
    return { cols: t.cols.map((c) => c[0]), rows: rows };
  }
  const newId_ = () => 's' + Utilities.getUuid().replace(/-/g, '').slice(0, 11);
  /** Rows typed straight into the sheet have no ID yet: give them one. */
  function fillIds_() {
    let lock = null;
    ORDER.forEach((k) => {
      const sh = sheet_(k), C = cols_(sh, k), need = C[TABLES[k].need];
      const missing = (rows) => rows.map((r, i) => (r[C.id - 1] === '' && r[need - 1] !== '' ? i + 2 : 0)).filter(Boolean);
      if (k === 'settings' || !missing(grid_(sh)).length) return;
      if (!lock) { lock = LockService.getScriptLock(); lock.waitLock(20000); }
      const seen = grid_(sh);
      missing(seen).forEach((row) => {
        // A budget's ID is its month and category, as in the app, so the two never make a second copy.
        let id = newId_();
        if (k === 'budgets') {
          const cat = String(seen[row - 2][C.category - 1]).trim(), c = read_('categories', 0);
          const hit = c.rows.filter((x) => x[0] === cat)[0];
          if (hit) id = fromCell_('t', seen[row - 2][C.month - 1], tz_()) + ':' + hit[c.cols.indexOf('id')];
        }
        sh.getRange(row, C.id).setValue(id);
        sh.getRange(row, C.rev).setValue(Date.now());
        if (k === 'log' && seen[row - 2][C.type - 1] === '') sh.getRange(row, C.type).setValue('Expense');
      });
    });
    if (lock) { SpreadsheetApp.flush(); lock.releaseLock(); }
  }
  /** A renamed account or category is renamed in every entry (and budget) that uses it. */
  function rename_(k, before, after, rev) {
    const swap = (table, keys) => {
      const sh = sheet_(table), C = cols_(sh, table), last = sh.getLastRow();
      if (last < 2) return;
      keys.forEach((key) => {
        const rng = sh.getRange(2, C[key], last - 1, 1), v = rng.getValues();
        let hit = false;
        const revs = sh.getRange(2, C.rev, last - 1, 1), rv = revs.getValues();
        v.forEach((r, i) => { if (String(r[0]).trim() === before) { r[0] = toCell_('t', after); rv[i][0] = rev; hit = true; } });
        if (hit) { rng.setValues(v); revs.setValues(rv); } // other devices pick the new name up too
      });
    };
    if (k === 'accounts') swap('log', ['from', 'to']);
    if (k === 'categories') { swap('log', ['category']); swap('budgets', ['category']); }
  }
  /** Returns the records that were older than the sheet's copy, so the app can take that copy. */
  function save_(k, recs, rev) {
    const sh = sheet_(k), C = cols_(sh, k), t = TABLES[k], width = sh.getLastColumn(), tz = tz_();
    const rows = grid_(sh), at = {}, stale = [], add = [];
    rows.forEach((r, i) => { if (r[C.id - 1] !== '') at[String(r[C.id - 1])] = i; });
    recs.forEach((rec) => {
      const id = String(rec.id || '');
      if (!/^[\w:.-]{1,60}$/.test(id)) throw new Error('Bad record ID');
      if (k === 'log' && !(Number(rec.amount) > 0)) throw new Error('An entry needs an amount above zero');
      const i = at[id];
      let row = null;
      if (i != null && i >= 0) {
        row = rows[i];
        if (Number(row[C.updated - 1]) > Number(rec.updated)) { stale.push(t.cols.map((c) => fromCell_(c[2], row[C[c[0]] - 1], tz))); return; }
        if (k === 'accounts' || k === 'categories') {
          const before = String(row[C.name - 1]).trim();
          if (before && rec.name && before !== rec.name) rename_(k, before, rec.name, rev);
        }
      } else if (i != null) row = add[-i - 1];
      const out = row || Array(width).fill('');
      t.cols.forEach((c) => { if (c[0] === 'rev') out[C.rev - 1] = rev; else if (c[0] in rec) out[C[c[0]] - 1] = toCell_(c[2], rec[c[0]]); });
      if (!row) { add.push(out); at[id] = -add.length; } else if (i >= 0) {
        // Only our own columns are written, so formulas in extra columns survive.
        t.cols.forEach((c) => { if (c[0] === 'rev' || c[0] in rec) sh.getRange(i + 2, C[c[0]]).setValue(out[C[c[0]] - 1]); });
      }
    });
    if (add.length) {
      const first = sh.getLastRow() + 1, lastRow = first + add.length - 1;
      if (sh.getMaxRows() < lastRow) sh.insertRowsAfter(sh.getMaxRows(), lastRow - sh.getMaxRows() + 200);
      t.cols.forEach((c) => {
        const rng = sh.getRange(first, C[c[0]], add.length, 1);
        rng.setNumberFormat(FORMAT[c[2]]);
        rng.setValues(add.map((r) => [r[C[c[0]] - 1]]));
      });
    }
    return stale;
  }

  function handle(action, req) {
    if (action === 'moneyGet') {
      if (!ready_()) { const lock = LockService.getScriptLock(); lock.waitLock(20000); try { if (!ready_()) setup(); } finally { lock.releaseLock(); } }
      const since = Number(req.since) || 0, now = Date.now();
      if (!since) fillIds_();
      return { ok: true, now: now, full: !since, tables: all_(since) };
    }
    if (!ready_()) setup();
    if (action === 'moneySave') {
      const ops = req.records || {}, rev = Date.now(), stale = {};
      if (ORDER.reduce((n, k) => n + (ops[k] || []).length, 0) > MAX_OPS) throw new Error('Too many changes in one request');
      ORDER.forEach((k) => { if (ops[k] && ops[k].length) stale[k] = save_(k, ops[k], rev); });
      SpreadsheetApp.flush();
      const tables = all_(Number(req.since) || rev - 1);
      ORDER.forEach((k) => { if (stale[k]) tables[k].rows = tables[k].rows.concat(stale[k]); });
      return { ok: true, now: rev, full: false, tables: tables };
    }
    if (action === 'moneyReset') {
      if (req.confirm !== 'DELETE') throw new Error('Reset needs confirm: DELETE');
      ORDER.forEach((k) => { const sh = sheet_(k), last = sh.getLastRow(); if (last >= 2) sh.getRange(2, 1, last - 1, sh.getLastColumn()).clearContent(); });
      SpreadsheetApp.flush();
      return { ok: true, now: Date.now(), full: true, tables: all_(0) };
    }
    return { ok: false, error: 'Unknown action' };
  }
  function all_(since) { const o = {}; ORDER.forEach((k) => { o[k] = read_(k, since); }); return o; }

  return { handle: handle, setup: setup };
})();

/** Optional: creates the Money tabs by hand. The app's first Money sync does the same. */
function setupMoney() { return PlanMoney.setup(); }

/** Run once from the Apps Script editor after pasting this file (safe to run again). */
function setupPlanTracker() { return PlanTracker.setup(); }
/** Called by the nightly trigger that setupPlanTracker installs. */
function planTrackerNightly() { PlanTracker.nightly(); }

function doPost(e) {
  return PlanTracker.handlePost(e);
}
