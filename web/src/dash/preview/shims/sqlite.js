// better-sqlite3 API on top of sql.js (SQLite compiled to WebAssembly) — lets the real server modules run in the browser.
import { raw } from './dbload'
const RAW = raw
export { FILES } from './files'
export const rawDb = () => RAW
const norm = a => (a.length === 1 && Array.isArray(a[0]) ? a[0] : a).map(v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v))
class Stmt {
  constructor(sql) { this.sql = sql }
  _x(a, mode) {
    const s = RAW.prepare(this.sql)
    try {
      s.bind(norm(a))
      if (mode === 'run') { s.step(); return { changes: RAW.getRowsModified(), lastInsertRowid: RAW.exec('SELECT last_insert_rowid()')[0].values[0][0] } }
      const out = []
      while (s.step()) { out.push(s.getAsObject()); if (mode === 'get') break }
      return mode === 'get' ? out[0] : out
    } finally { s.free() }
  }
  get(...a) { return this._x(a, 'get') }
  all(...a) { return this._x(a, 'all') }
  run(...a) { return this._x(a, 'run') }
}
let sp = 0
const DB = {
  prepare: sql => new Stmt(sql),
  exec(sql) { RAW.exec(sql); return DB },
  pragma(s) {
    if (/journal_mode|synchronous|wal_checkpoint/i.test(s)) return []
    const r = RAW.exec('PRAGMA ' + s)
    return r[0] ? r[0].values.map(v => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]]))) : []
  },
  transaction(fn) {
    return (...a) => {
      const n = 'sp' + (++sp); RAW.exec('SAVEPOINT ' + n)
      try { const r = fn(...a); RAW.exec('RELEASE ' + n); return r } catch (e) { RAW.exec(`ROLLBACK TO ${n}; RELEASE ${n}`); throw e }
    }
  },
  async backup(file) { FILES.set(file, { data: RAW.export(), at: Date.now() }) },
  function() { }, close() { },
}
export default function Database() { return DB }
