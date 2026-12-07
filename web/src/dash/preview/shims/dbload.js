// Opens the platform database before any server module evaluates (top-level await keeps bundle order).
import initSqlJs from 'sql.js/dist/sql-wasm.js'
import { gunzipSync } from 'fflate'
import WASM_B64 from 'virtual:b64:sql-wasm'
import DB_B64 from 'virtual:b64:db'
import { Buffer } from './node'

export const IDB_NAME = 'monarch-preview', KEY = 'db-v1'
const b64 = s => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u }

// storage that keeps working inside sandboxed iframes (where localStorage / IndexedDB throw)
;(() => {
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return } catch { }
  const m = new Map()
  const mem = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size } }
  try { Object.defineProperty(window, 'localStorage', { value: mem, configurable: true }) } catch { }
})()
globalThis.process = globalThis.process || { env: {} }
globalThis.Buffer = globalThis.Buffer || Buffer

const idb = () => new Promise((ok, no) => { try { const r = indexedDB.open(IDB_NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) } catch (e) { no(e) } })
export async function idbGet(k) { const d = await idb(); return new Promise((ok, no) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error) }) }
export async function idbSet(k, v) { const d = await idb(); return new Promise((ok, no) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error) }) }
export async function idbDel(k) { const d = await idb(); return new Promise(ok => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').delete(k); t.oncomplete = ok; t.onerror = ok }) }

// Shift the snapshot's timeline so "today / this week / this month" analytics line up with the moment the file is opened.
function rebase(db, delta) {
  const tables = db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")[0].values.map(v => v[0])
  db.exec('BEGIN')
  for (const t of tables) {
    const cols = db.exec(`PRAGMA table_info("${t}")`)[0].values.map(v => v[1]).filter(c => /_at$/.test(c))
    if (cols.length) db.run(`UPDATE "${t}" SET ${cols.map(c => `"${c}" = CASE WHEN "${c}" > 1000000000000 THEN "${c}" + ${delta} ELSE "${c}" END`).join(', ')}`)
  }
  db.exec('COMMIT')
}

const SQL = await initSqlJs({ wasmBinary: b64(WASM_B64) })
let saved = null, persistOk = true
try { saved = await idbGet(KEY) } catch { persistOk = false }
let raw
if (saved && saved.data) raw = new SQL.Database(saved.data)
else { raw = new SQL.Database(gunzipSync(b64(DB_B64))); rebase(raw, Math.max(0, Date.now() - __SNAPSHOT_AT__)) }
raw.exec('PRAGMA foreign_keys = ON')
export { raw, persistOk }
export const fresh = !saved
