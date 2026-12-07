// Tiny browser stand-ins for the node built-ins the server modules import.
import { FILES } from './files'
import { syncScrypt } from 'scrypt-js'
const hex = b => [...b].map(x => x.toString(16).padStart(2, '0')).join('')
const wrap = b => { b.toString = enc => enc === 'hex' ? hex(b) : enc === 'base64url' ? btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : String.fromCharCode(...b); return b }
const h53 = (str, seed = 0) => { let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed; for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677) } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0') }
const digest = (s, n) => { let out = ''; for (let i = 0; out.length < n * 2; i++) out += h53(s, i); return out.slice(0, n * 2) }
export const crypto = {
  randomBytes: n => { const b = new Uint8Array(n); globalThis.crypto.getRandomValues(b); return wrap(b) },
  randomInt: (a, b) => { const [lo, hi] = b == null ? [0, a] : [a, b]; return lo + Math.floor(Math.random() * (hi - lo)) },
  createHash: () => { let d = ''; const o = { update: t => { d += t; return o }, digest: () => digest(d, 32) }; return o },
  // real scrypt (same parameters as the server) so stored password hashes verify exactly
  scryptSync: (pw, salt, n, o = {}) => wrap(syncScrypt(new TextEncoder().encode(String(pw)), typeof salt === 'string' ? new TextEncoder().encode(salt) : salt, o.N || 16384, o.r || 8, o.p || 1, n)),
  timingSafeEqual: (a, b) => hex(a) === hex(b),
}
export const path = {
  join: (...p) => p.filter(Boolean).join('/').replace(/\/+/g, '/'),
  dirname: p => p.replace(/\/[^/]*$/, '') || '/',
  basename: p => p.split('/').pop(),
  extname: p => (p.match(/\.[^./]*$/) || [''])[0],
}
export const fs = {
  mkdirSync() { }, rmSync(p) { FILES.delete(p) },
  readdirSync: dir => [...FILES.keys()].filter(k => path.dirname(k) === dir).map(path.basename),
  statSync: p => { const f = FILES.get(p); return { size: f ? f.data.length : 0, mtimeMs: f ? f.at : 0 } },
  existsSync: p => FILES.has(p),
}
export const url = { fileURLToPath: () => '/srv/server/module.js' }
export const Buffer = { from: (v, enc) => enc === 'hex' ? wrap(Uint8Array.from(String(v).match(/../g) || [], x => parseInt(x, 16))) : wrap(new TextEncoder().encode(String(v))), isBuffer: v => v instanceof Uint8Array }
