/* A small in-memory stand-in for Google Sheets, enough to run PlanTracker.gs in Node. Formulas are kept as text, not calculated. */
const fs = require('fs'), vm = require('vm'), path = require('path');
const TOKEN = 'test-token';
function load() {
  const sheets = [], gs = fs.readFileSync(path.join(__dirname, '../apps-script/PlanTracker.gs'), 'utf8').replace("'CHANGE-ME'", `'${TOKEN}'`);
  const num = (l) => [...l].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  function Sheet(name) {
    const cells = [], fmt = []; let maxR = 1000, maxC = 26;
    const at = (r, c) => (cells[r] && cells[r][c] !== undefined ? cells[r][c] : '');
    const sh = {
      name, getName: () => name, getMaxRows: () => maxR, getMaxColumns: () => maxC,
      getLastRow: () => { for (let r = cells.length - 1; r > 0; r--) if (cells[r] && cells[r].some((v) => v !== '' && v !== undefined)) return r; return 0; },
      getLastColumn: () => Math.max(0, ...Array.from(cells, (r) => { let n = 0; (r || []).forEach((v, i) => { if (v !== '' && v !== undefined) n = i; }); return n; })),
      insertRowsAfter: (_, n) => { maxR += n; }, insertColumnsAfter: (_, n) => { maxC += n; }, setColumnWidth() {}, hideColumns() {}, setFrozenRows() {},
      getRange(a, b, nr = 1, nc = 1) {
        let r = a, c = b;
        if (typeof a === 'string') { const m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d*))?$/.exec(a); r = +m[2]; c = num(m[1]); nr = m[3] ? (m[4] ? +m[4] : maxR) - r + 1 : 1; nc = m[3] ? num(m[3]) - c + 1 : 1; }
        if (r < 1 || c < 1 || nr < 1 || nc < 1 || r + nr - 1 > maxR || c + nc - 1 > maxC) throw new Error(`Range out of bounds on ${name}: ${[a, b, nr, nc]}`);
        const each = (f) => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) f(r + i, c + j, i, j); };
        const put = (y, x, v) => { const text = (fmt[y] || [])[x] === '@'; if (typeof v === 'string' && !text) { if (/^[=+]/.test(v)) throw new Error('Text became a formula: ' + v); if (/^\d{4}-\d{2}$/.test(v)) v = new Date(v + '-01T00:00:00+05:30'); else if (v !== '' && !isNaN(v)) v = Number(v); } (cells[y] = cells[y] || [])[x] = v; };
        const R = {
          getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => at(r + i, c + j))), getDisplayValues: () => R.getValues().map((x) => x.map(String)),
          setValues: (v) => { if (v.length !== nr || v[0].length !== nc) throw new Error('Size mismatch'); each((y, x, i, j) => put(y, x, v[i][j])); return R; }, setValue: (v) => { each((y, x) => put(y, x, v)); return R; },
          setNumberFormat: (f) => { each((y, x) => { (fmt[y] = fmt[y] || [])[x] = f; }); return R; }, setFormula: (f) => { (cells[r] = cells[r] || [])[c] = f; return R; }, setFontWeight: () => R, setDataValidation: () => R, clearContent: () => { each((y, x) => { if (cells[y]) cells[y][x] = ''; }); return R; },
        };
        return R;
      },
    };
    return sh;
  }
  const ss = { getSpreadsheetTimeZone: () => 'Asia/Calcutta', getSheets: () => sheets, getSheetByName: (n) => sheets.find((s) => s.name === n) || null, insertSheet: (n) => { const s = Sheet(n); sheets.push(s); return s; } };
  const rule = { requireValueInList: () => rule, setAllowInvalid: () => rule, build: () => rule };
  let clock = 0;
  class FakeDate extends Date { static now() { clock = Math.max(clock + 1, Date.now()); return clock; } } // always moves forward
  const ist = (d) => new Date(d.getTime() + 5.5 * 36e5).toISOString();
  const box = {
    SpreadsheetApp: { getActive: () => ss, flush() {}, newDataValidation: () => rule }, LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {}, hasLock: () => true }) },
    Utilities: { getUuid: () => require('crypto').randomUUID(), parseDate: (s) => new FakeDate(s.replace(' ', 'T') + ':00+05:30'), formatDate: (d, tz, f) => (f === 'yyyy-MM' ? ist(d).slice(0, 7) : ist(d).slice(0, 10)) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; }, getContent() { return t; } }) }, Date: FakeDate, console, Logger: console,
  };
  vm.createContext(box); vm.runInContext(gs + '\nthis.doPost = doPost;', box);
  const post = (body) => JSON.parse(box.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) }, parameter: {} }).text);
  const call = (action, o) => post({ app: 'plan-tracker', token: TOKEN, action, ...o });
  return { post, call, ss, FakeDate, sheet: (n) => ss.getSheetByName(n), recs: (res, k) => res.tables[k].rows.map((r) => Object.fromEntries(res.tables[k].cols.map((c, i) => [c, r[i]]))) };
}
module.exports = { load, TOKEN };
