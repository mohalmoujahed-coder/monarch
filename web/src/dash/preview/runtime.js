// MONARCH offline preview runtime: the real server code (routes, permissions, analytics, finance)
// runs in the browser against an embedded copy of the platform database (SQLite → WebAssembly).
import { raw, persistOk, fresh, idbSet, idbDel, KEY } from './shims/dbload'
import { rawDb, FILES } from './shims/sqlite'
import { UPLOADS } from './shims/multer'
import '../../../server/index.js' // the real API server, unmodified

let saveTimer = null, persist = persistOk
function scheduleSave() {
  if (!persist) return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(async () => {
    try { const data = rawDb().export(); rawDb().exec('PRAGMA foreign_keys = ON'); await idbSet(KEY, { data, at: Date.now() }) } catch { persist = false }
  }, 1200)
}
export async function resetPreview() { try { await idbDel(KEY) } catch { } try { Object.keys(localStorage).filter(k => k.startsWith('monarch-') && k.endsWith('-token')).forEach(k => localStorage.removeItem(k)) } catch { } location.reload() }

function makeRes(resolve) {
  const res = {
    statusCode: 200, headers: {}, finished: false,
    status(c) { res.statusCode = c; return res },
    setHeader(k, v) { res.headers[k.toLowerCase()] = v; return res }, set(k, v) { return res.setHeader(k, v) }, getHeader: k => res.headers[k.toLowerCase()],
    type(t) { return res.setHeader('content-type', t === 'html' ? 'text/html; charset=utf-8' : t === 'json' ? 'application/json' : t) },
    json(o) { res.setHeader('content-type', 'application/json'); return res._done(JSON.stringify(o)) },
    send(b) { if (b && typeof b === 'object' && !(b instanceof Uint8Array) && !(b instanceof Blob)) return res.json(b); return res._done(b) },
    end(b) { return res._done(b) },
    sendBuffer(buf) { return res._done(new Blob([buf], { type: res.headers['content-type'] || 'application/octet-stream' })) },
    download(p, name) { const f = FILES.get(p); if (!f) return res.status(404).end(); res.setHeader('content-type', 'application/x-sqlite3'); res.setHeader('content-disposition', `attachment; filename="${name || p.split('/').pop()}"`); return res._done(new Blob([f.data])) },
    sendFile() { return res.status(404).end() },
    _done(body) { if (res.finished) return res; res.finished = true; resolve({ status: res.statusCode, headers: res.headers, body }); return res },
  }
  return res
}
const readFile = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(f) })

async function handle(app, url, init = {}) {
  const u = new URL(url, 'http://monarch.local')
  const method = (init.method || 'GET').toUpperCase()
  const headers = {}
  new Headers(init.headers || {}).forEach((v, k) => { headers[k] = v })
  headers['user-agent'] = navigator.userAgent
  let body = {}, files = {}
  if (init.body instanceof FormData) {
    for (const [k, v] of init.body.entries()) {
      if (v instanceof File) files[k] = { fieldname: k, originalname: v.name, mimetype: v.type, size: v.size, dataUrl: await readFile(v) }
      else body[k] = v
    }
  } else if (typeof init.body === 'string' && init.body) { try { body = JSON.parse(init.body) } catch { body = {} } }
  const req = { method, url: u.pathname + u.search, originalUrl: u.pathname + u.search, path: u.pathname, query: Object.fromEntries(u.searchParams), headers, body, files, params: {}, socket: { remoteAddress: '127.0.0.1' }, ip: '127.0.0.1', get: k => headers[k.toLowerCase()] }
  const out = await new Promise(resolve => {
    const res = makeRes(resolve)
    app.handle(req, res, err => {
      if (res.finished) return
      if (err) { console.error(err); res.status(err.status || 500).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'file_too_large' : 'server_error' }) }
      else res.status(404).json({ error: 'not_found' })
    })
  })
  let b = out.body
  if (u.pathname === '/api/upload' && typeof b === 'string') { const j = JSON.parse(b); if (UPLOADS.has(j.url)) { j.url = UPLOADS.get(j.url); b = JSON.stringify(j) } }
  if (method !== 'GET' || u.pathname.includes('/backups')) scheduleSave()
  const nb = [101, 204, 205, 304].includes(out.status)
  return new Response(nb ? null : b ?? '', { status: out.status, headers: out.headers })
}

const app = globalThis.__MONARCH_APP__
const orig = window.fetch.bind(window)
window.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input?.url || String(input)
  return url.startsWith('/api/') ? handle(app, url, init) : orig(input, init)
}
if (fresh) scheduleSave()
export { persist }
