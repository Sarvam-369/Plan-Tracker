/**
 * Plan Tracker – sync backend for the PWA. Lives in its own file (PlanTracker.gs)
 * next to any other code in the project. It only adds two global names:
 * PlanTracker and doPost. The app talks to it with POST only, so your own doGet
 * (for example an HTML page) keeps working untouched.
 *
 * Setup:
 *  1. Sheet > Extensions > Apps Script > "+" > Script, name it PlanTracker.
 *  2. Paste this file and set TOKEN below. Remove any older copy of the Plan Tracker code.
 *  3. If another file already has a function doPost, delete the doPost at the bottom of
 *     this file and add this as the FIRST line inside your doPost instead:
 *       if (PlanTracker.isApiRequest(e)) return PlanTracker.handlePost(e);
 *  4. Deploy > Manage deployments > Edit > New version > Deploy
 *     (Execute as: Me, Who has access: Anyone).
 */
const PlanTracker = (() => {
  const TOKEN = 'CHANGE-ME';

  const SHEET_NAME = 'Daily schedule';
  const HISTORY_NAME = 'History';
  const FIRST_ROW = 10;          // 00:00 block
  const BLOCKS = 24;
  const REFLECTION_KEYS = ['win', 'distraction', 'gap', 'fix', 'energy'];
  const CATEGORIES = ['Deep Work', 'Shallow Work', 'Meetings', 'Health & Fitness', 'Rest & Sleep', 'Personal', 'Learning'];
  const STATUSES = ['Completed', 'Partial', 'Rescheduled', 'Skipped'];

  // Columns (1-based): B time, C category, D planned, E actual, F status, G focus, H alignment (formula), I notes
  const COL = { time: 2, category: 3, planned: 4, actual: 5, status: 6, focus: 7, alignment: 8, notes: 9 };

  // Find the schedule's columns by their headers in row 9, so adding, removing or moving a
  // column in the sheet (e.g. dropping Focus) doesn't break the app. COL is the fallback.
  const HEADER_ROW = 9;
  const HEADER_MATCH = { time: 'time block', category: 'category', planned: 'planned', actual: 'actual',
    status: 'status', focus: 'focus', alignment: 'alignment', notes: 'reflection' };
  let colsCache_ = null;
  function cols_(sh) {
    if (colsCache_) return colsCache_;
    const width = Math.min(sh.getLastColumn(), 10); // the block table sits left of the side panels (K onwards)
    const heads = sh.getRange(HEADER_ROW, 1, 1, width).getDisplayValues()[0].map(function (h) { return String(h).trim().toLowerCase(); });
    const map = {};
    let found = 0;
    Object.keys(HEADER_MATCH).forEach(function (k) {
      const i = heads.findIndex(function (h) { return h.indexOf(HEADER_MATCH[k]) === 0; });
      map[k] = i >= 0 ? i + 1 : null;
      if (i >= 0) found++;
    });
    if (found < 4) Object.keys(COL).forEach(function (k) { map[k] = COL[k]; }); // headers not recognised
    if (!map.notes) { const n = heads.findIndex(function (h) { return h.indexOf('notes') >= 0; }); map.notes = n >= 0 ? n + 1 : null; }
    colsCache_ = map;
    return map;
  }

  // Extra tabs. Data rows 8-25 (the tabs' formulas cover exactly these rows).
  const LIST_FIRST = 8, LIST_ROWS = 18;
  const LISTS = {
    todo: { sheet: 'To-Do List', key: 'task', bools: ['done'], dates: ['due'], readonly: [],
      cols: { done: 2, task: 3, category: 4, priority: 5, due: 6, status: 7, notes: 8 } },
    date: { sheet: 'Important Dates', key: 'event', bools: [], dates: ['date'], readonly: ['days', 'urgency'],
      cols: { event: 2, date: 3, days: 4, category: 5, urgency: 6, notes: 7 } },
    note: { sheet: 'Notes', key: 'title', bools: ['pin'], dates: ['date'], readonly: [],
      cols: { date: 2, title: 3, category: 4, pin: 5, details: 6 } },
  };

  function handlePost(e) {
    let body = {};
    try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return json_({ ok: false, error: 'Bad JSON' }); }
    return handle_(body);
  }

  function handle_(req) {
    if (TOKEN === 'CHANGE-ME' || req.token !== TOKEN) return json_({ ok: false, error: 'Unauthorized' });
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const action = req.action || 'get';
      if (action === 'get') return json_({ ok: true, data: read_() });
      if (action === 'update') {
        (req.changes || []).forEach(apply_);
        SpreadsheetApp.flush();
        return json_({ ok: true, data: read_() });
      }
      if (action === 'newDay' || action === 'switchDay') {
        switchDay_(req.date, req.keepPlan !== false);
        SpreadsheetApp.flush();
        return json_({ ok: true, data: read_() });
      }
      if (action === 'history') return json_({ ok: true, history: history_() });
      return json_({ ok: false, error: 'Unknown action' });
    } catch (err) {
      return json_({ ok: false, error: String(err && err.message || err) });
    } finally {
      lock.releaseLock();
    }
  }

  function sheet_() {
    const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
    if (!sh) throw new Error('Tab "' + SHEET_NAME + '" not found');
    return sh;
  }

  function read_() {
    const sh = sheet_();
    const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
    const dateVal = sh.getRange('C3').getValue();
    const date = dateVal instanceof Date ? Utilities.formatDate(dateVal, tz, 'yyyy-MM-dd') : String(dateVal || '');
    const C = cols_(sh);
    const lastCol = Math.max.apply(null, Object.keys(C).map(function (k) { return C[k] || 1; }));
    const rows = sh.getRange(FIRST_ROW, 1, BLOCKS, lastCol).getDisplayValues();
    const at = function (r, k) { return C[k] ? r[C[k] - 1] : ''; };
    const blocks = rows.map(function (r, i) {
      const f = at(r, 'focus');
      return {
        index: i, time: at(r, 'time'), category: at(r, 'category'), planned: at(r, 'planned'), actual: at(r, 'actual'),
        status: at(r, 'status'), focus: (!C.focus || f === '' || isNaN(Number(f))) ? null : Number(f),
        alignment: at(r, 'alignment'), notes: at(r, 'notes')
      };
    });
    const pr = sh.getRange('K6:L8').getValues();
    const priorities = pr.map(function (r) { return { done: r[0] === true, text: String(r[1] || '') }; });
    const ref = sh.getRange('L11:L15').getDisplayValues().map(function (r) { return r[0]; });
    const reflection = {};
    REFLECTION_KEYS.forEach(function (k, i) { reflection[k] = ref[i]; });
    const lists = {};
    Object.keys(LISTS).forEach(function (name) { lists[name] = readList_(name, tz); });
    return { date: date, blocks: blocks, priorities: priorities, reflection: reflection, lists: lists,
      options: options_(sh), hasFocus: !!C.focus, updatedAt: new Date().toISOString() };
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

  function options_(sh) {
    const C = cols_(sh);
    const o = { blockCategories: C.category ? dropdown_(sh.getRange(FIRST_ROW, C.category)) : null, blockStatuses: C.status ? dropdown_(sh.getRange(FIRST_ROW, C.status)) : null };
    const t = listSheet_('todo'), d = listSheet_('date'), n = listSheet_('note');
    if (t) { o.todoCategories = dropdown_(t.getRange(LIST_FIRST, 4)); o.todoPriorities = dropdown_(t.getRange(LIST_FIRST, 5)); o.todoStatuses = dropdown_(t.getRange(LIST_FIRST, 7)); }
    if (d) o.dateCategories = dropdown_(d.getRange(LIST_FIRST, 5));
    if (n) o.noteCategories = dropdown_(n.getRange(LIST_FIRST, 4));
    return o;
  }

  function listSheet_(name) {
    const cfg = LISTS[name];
    if (!cfg) throw new Error('Unknown list');
    return SpreadsheetApp.getActive().getSheetByName(cfg.sheet);
  }

  function readList_(name, tz) {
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
        else if (cfg.dates.indexOf(f) >= 0) item[f] = v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(disp[i][c] || '');
        else item[f] = disp[i][c];
      });
      if (String(item[cfg.key] || '').trim() !== '') items.push(item);
    });
    return items;
  }

  function apply_(c) {
    const sh = sheet_();
    if (c.type === 'block') {
      const i = Number(c.index);
      if (!(i >= 0 && i < BLOCKS)) throw new Error('Bad block index');
      const row = FIRST_ROW + i, C = cols_(sh);
      Object.keys(c.fields || {}).forEach(function (f) {
        let v = c.fields[f];
        if (f === 'alignment' || f === 'time' || !C[f]) return; // alignment is a formula; time is fixed; skip missing columns
        if (f === 'focus') v = (v === null || v === '') ? '' : Math.max(1, Math.min(5, Math.round(Number(v))));
        sh.getRange(row, C[f]).setValue(v);
      });
    } else if (c.type === 'priority') {
      const i = Number(c.index);
      if (!(i >= 0 && i < 3)) throw new Error('Bad priority index');
      if ('done' in c) sh.getRange(6 + i, 11).setValue(!!c.done);
      if ('text' in c) sh.getRange(6 + i, 12).setValue(String(c.text));
    } else if (c.type === 'reflection') {
      const i = REFLECTION_KEYS.indexOf(c.key);
      if (i < 0) throw new Error('Bad reflection key');
      sh.getRange(11 + i, 12).setValue(String(c.value));
    } else if (c.type === 'date') {
      setDate_(sh, c.value);
    } else if (c.type === 'list' || c.type === 'listClear') {
      applyList_(c);
    } else if (c.type === 'category') {
      applyCategory_(c);
    }
  }

  function toDate_(ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
    return m ? Utilities.parseDate(m[0] + ' 00:00', SpreadsheetApp.getActive().getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm') : '';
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

  // Category lists: Daily schedule uses a dropdown rule on C10:C33; the other tabs keep
  // their categories in a column (To-Do J, Important Dates I, Notes H, rows 8-25).
  const CAT_COL = { todo: 10, date: 9, note: 8 };
  function applyCategory_(c) {
    const value = String(c.value || '').trim();
    if (!value) throw new Error('Empty category');
    if (c.scope === 'block') {
      const sh = sheet_();
      const catCol = cols_(sh).category || COL.category;
      let list = dropdown_(sh.getRange(FIRST_ROW, catCol)) || CATEGORIES.slice();
      list = list.filter(function (x) { return x !== value; });
      if (c.op === 'add') list.push(value);
      if (!list.length) throw new Error('Keep at least one category');
      const rule = SpreadsheetApp.newDataValidation().requireValueInList(list, true).setAllowInvalid(false).build();
      sh.getRange(FIRST_ROW, catCol, BLOCKS, 1).setDataValidation(rule);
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

  function setDate_(sh, ymd) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
    if (!m) throw new Error('Bad date');
    // Build midnight in the SPREADSHEET's time zone. new Date(y, m, d) uses the script's
    // time zone, which can differ and shift the date by a day (and add a time part).
    sh.getRange('C3').setValue(toDate_(m[0]));
  }

  // ---------- Day history ----------
  // The "Daily schedule" tab holds one day. Every day you leave (by changing the date) is saved
  // to the History tab, 24 rows per day, and loaded back when you return to that date.
  const HIST_HEADERS = ['Date', 'Time Block', 'Category', 'Planned Task', 'Actual Task Done', 'Status', 'Focus (1-5)', 'Alignment', 'Reflection Notes',
    'Priority 1', 'P1 Done', 'Priority 2', 'P2 Done', 'Priority 3', 'P3 Done',
    'Biggest Win', 'Main Distraction', 'Plan vs. Actual Gap', "Tomorrow's Fix", 'Energy'];

  function histSheet_(create) {
    const ss = SpreadsheetApp.getActive();
    let hist = ss.getSheetByName(HISTORY_NAME);
    if (!hist && create) {
      hist = ss.insertSheet(HISTORY_NAME);
      hist.appendRow(HIST_HEADERS);
      hist.setFrozenRows(1);
      hist.getRange('A:A').setNumberFormat('@');
    }
    return hist;
  }

  function histYmd_(v, tz) {
    return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || '').trim();
  }

  function dayHasData_(d) {
    return d.blocks.some(function (b) { return b.actual || b.status || b.notes; }) ||
      REFLECTION_KEYS.some(function (k) { return d.reflection[k]; }) ||
      d.priorities.some(function (p) { return p.done; });
  }

  /** Writes day d into History, replacing any rows already saved for that date. */
  function saveDay_(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) return;
    const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
    const has = dayHasData_(d);
    const hist = histSheet_(has);
    if (!hist) return;
    const last = hist.getLastRow();
    if (last >= 2) {
      const dates = hist.getRange(2, 1, last - 1, 1).getValues();
      for (let i = dates.length - 1; i >= 0; i--) {
        if (histYmd_(dates[i][0], tz) !== d.date) continue;
        let j = i;
        while (j - 1 >= 0 && histYmd_(dates[j - 1][0], tz) === d.date) j--;
        hist.deleteRows(j + 2, i - j + 1);
        i = j;
      }
    }
    if (!has) return;
    const rows = d.blocks.map(function (b, i) {
      const base = [d.date, b.time, b.category, b.planned, b.actual, b.status, b.focus === null ? '' : b.focus, b.alignment, b.notes];
      if (i === 0) {
        return base.concat([d.priorities[0].text, d.priorities[0].done, d.priorities[1].text, d.priorities[1].done, d.priorities[2].text, d.priorities[2].done,
          d.reflection.win, d.reflection.distraction, d.reflection.gap, d.reflection.fix, d.reflection.energy]);
      }
      return base.concat(['', '', '', '', '', '', '', '', '', '', '']);
    });
    const at = hist.getLastRow() + 1;
    hist.getRange(at, 1, rows.length, 1).setNumberFormat('@');
    hist.getRange(at, 1, rows.length, rows[0].length).setValues(rows);
  }

  /** History rows grouped by date: { 'yyyy-MM-dd': [row, ...] } (rows are 20-column arrays). */
  function histRows_() {
    const hist = histSheet_(false);
    const out = {};
    if (!hist || hist.getLastRow() < 2) return out;
    const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
    hist.getRange(2, 1, hist.getLastRow() - 1, HIST_HEADERS.length).getValues().forEach(function (r) {
      const k = histYmd_(r[0], tz);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
      (out[k] = out[k] || []).push(r);
    });
    return out;
  }

  /** Fills the Daily schedule tab with the saved day ymd, or a fresh day (plan kept as a template). */
  function loadDay_(sh, ymd, keepPlan) {
    const C = cols_(sh);
    const rows = (histRows_()[ymd] || []).slice(0, BLOCKS);
    const col = function (k, vals) { if (C[k]) sh.getRange(FIRST_ROW, C[k], BLOCKS, 1).setValues(vals.map(function (v) { return [v]; })); };
    const pick = function (idx) { const a = []; for (let i = 0; i < BLOCKS; i++) a.push(rows[i] ? rows[i][idx] : ''); return a; };
    if (rows.length) {
      col('category', pick(2)); col('planned', pick(3)); col('actual', pick(4)); col('status', pick(5));
      if (C.focus) col('focus', pick(6));
      col('notes', pick(8));
      const r0 = rows[0];
      sh.getRange('K6:L8').setValues([[r0[10] === true || r0[10] === 'TRUE', r0[9]], [r0[12] === true || r0[12] === 'TRUE', r0[11]], [r0[14] === true || r0[14] === 'TRUE', r0[13]]]);
      sh.getRange('L11:L15').setValues([[r0[15]], [r0[16]], [r0[17]], [r0[18]], [r0[19]]]);
    } else {
      ['actual', 'status', 'focus', 'notes'].concat(keepPlan ? [] : ['planned']).forEach(function (k) {
        if (C[k]) sh.getRange(FIRST_ROW, C[k], BLOCKS, 1).clearContent();
      });
      sh.getRange('K6:K8').setValue(false);
      sh.getRange('L11:L15').clearContent();
    }
    setDate_(sh, ymd);
  }

  /** Saves the current day to History, then opens ymd (its saved data, or a fresh day). */
  function switchDay_(ymd, keepPlan) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(ymd || ''))) throw new Error('Bad date');
    saveDay_(read_());
    loadDay_(sheet_(), ymd, keepPlan);
  }

  /** Every saved day plus the open one: [{ date, b: [[category, status], ...], energy }]. */
  function history_() {
    const groups = histRows_();
    const days = {};
    Object.keys(groups).forEach(function (k) {
      const rows = groups[k];
      days[k] = { date: k, b: rows.map(function (r) { return [String(r[2] || ''), String(r[5] || '')]; }), energy: String(rows[0][19] || '') };
    });
    const cur = read_();
    if (/^\d{4}-\d{2}-\d{2}$/.test(cur.date)) {
      days[cur.date] = { date: cur.date, b: cur.blocks.map(function (x) { return [x.category, x.status]; }), energy: cur.reflection.energy || '', active: true };
    }
    return Object.keys(days).sort().map(function (k) { return days[k]; });
  }

  function json_(obj) {
    return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  }

  function isApiRequest(e) {
    try { return JSON.parse(e.postData.contents).app === 'plan-tracker'; } catch (err) { return false; }
  }

  return { handlePost: handlePost, isApiRequest: isApiRequest };
})();

function doPost(e) {
  return PlanTracker.handlePost(e);
}
