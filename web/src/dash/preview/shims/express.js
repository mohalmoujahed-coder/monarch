// Minimal Express-compatible router so the real route files run unchanged in the browser preview.
function compile(p) {
  if (Array.isArray(p)) { const c = p.map(compile); return { re: new RegExp(c.map(x => x.re.source).join('|')), keys: c[0].keys } }
  const keys = []
  const src = p.replace(/:(\w+)|(\*)|([.+?^${}()|[\]\\/])/g, (m, k, star, ch) => k ? (keys.push(k), '([^/]+?)') : star ? '(.*)' : '\\' + ch)
  return { re: new RegExp('^' + src + '/?$'), keys }
}
export function Router() {
  const stack = []
  const add = method => (path, ...fns) => { stack.push({ method, ...compile(path), fns }); return r }
  const r = {
    stack,
    use(...fns) { const path = typeof fns[0] === 'string' ? fns.shift() : null; fns.forEach(fn => stack.push({ use: true, path, fn })); return r },
    get: add('GET'), post: add('POST'), patch: add('PATCH'), put: add('PUT'), delete: add('DELETE'),
    disable() { }, set() { }, listen() { globalThis.__MONARCH_APP__ = r; return r },
    handle(req, res, done) {
      let i = 0
      const call = (fn, next) => { try { const p = fn(req, res, next); if (p && p.catch) p.catch(next) } catch (e) { next(e) } }
      const next = err => {
        if (res.finished) return
        if (err) { // jump to the next error-handling middleware (4 arguments), like Express
          while (i < stack.length) { const l = stack[i++]; if (l.use && !l.fn.handle && l.fn.length === 4) { try { return l.fn(err, req, res, next) } catch (e) { return done(e) } } }
          return done(err)
        }
        const l = stack[i++]
        if (!l) return done()
        if (l.use && !l.fn.handle && l.fn.length === 4) return next()
        if (l.use) {
          if (l.path && !(req.path === l.path || req.path.startsWith(l.path + '/'))) return next()
          if (l.fn.handle) { const saved = req.path; req.path = req.path.slice((l.path || '').length) || '/'; return l.fn.handle(req, res, e => { req.path = saved; next(e) }) }
          return call(l.fn, next)
        }
        if (l.method !== req.method) return next()
        const m = l.re.exec(req.path); if (!m) return next()
        req.params = Object.fromEntries(l.keys.map((k, j) => [k, decodeURIComponent(m[j + 1])]))
        let k = 0
        const step = e => { if (e) return next(e); const f = l.fns[k++]; if (!f) return next(); call(f, step) }
        step()
      }
      next()
    },
  }
  return r
}
const express = () => Router()
express.Router = Router
express.json = () => (req, res, next) => next()
express.static = () => (req, res, next) => next()
export default express
