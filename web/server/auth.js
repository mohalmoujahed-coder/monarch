import crypto from 'node:crypto'
import { db, now, J } from './db.js'

// Permission catalogue for admins (super_admin implicitly has all)
export const PERMISSIONS = [
  'dashboard.view', 'users.view', 'users.manage', 'merchants.view', 'merchants.manage', 'offers.view', 'offers.manage', 'offers.approve',
  'categories.manage', 'geo.manage', 'ads.manage', 'finance.view', 'finance.manage', 'notifications.send', 'support.manage',
  'staff.manage', 'audit.view', 'settings.manage', 'backup.manage',
]
export const MERCHANT_PERMS = { create_offers: true, auto_publish: false, max_offers: 50, manage_branches: true, export_reports: true }

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16)
  const h = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 })
  return `scrypt$${salt.toString('hex')}$${h.toString('hex')}`
}
export function verifyPassword(pw, stored) {
  if (!stored || !pw) return false
  const [alg, s, h] = stored.split('$')
  if (alg !== 'scrypt') return false
  const calc = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64, { N: 16384, r: 8, p: 1 })
  const ref = Buffer.from(h, 'hex')
  return ref.length === calc.length && crypto.timingSafeEqual(ref, calc)
}
export const sha = t => crypto.createHash('sha256').update(t).digest('hex')
const TTL = { customer: 180, merchant: 14, admin: 2, super_admin: 2 } // days
export function createSession(user, req) {
  const token = crypto.randomBytes(32).toString('base64url')
  const t = now()
  db.prepare('INSERT INTO sessions(token_hash,user_id,created_at,expires_at,ip,ua) VALUES(?,?,?,?,?,?)')
    .run(sha(token), user.id, t, t + (TTL[user.role] || 2) * 864e5, ipOf(req), (req.headers['user-agent'] || '').slice(0, 200))
  return token
}
export const destroySession = token => db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(token))
export const ipOf = req => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim()

export function userFromToken(token) {
  if (!token) return null
  const r = db.prepare(`SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?`).get(sha(token))
  if (!r || r.expires_at < now()) return null
  if (r.status !== 'active') return null
  r.perms = r.role === 'super_admin' ? PERMISSIONS : J(r.permissions, [])
  return r
}
export function authenticate(req, _res, next) {
  const h = req.headers.authorization || ''
  const token = h.startsWith('Bearer ') ? h.slice(7) : null
  req.token = token
  req.user = userFromToken(token)
  if (req.user) {
    const t = now()
    if (!req.user.last_seen_at || t - req.user.last_seen_at > 60e3) db.prepare('UPDATE users SET last_seen_at=? WHERE id=?').run(t, req.user.id)
  }
  next()
}
export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' })
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'forbidden' })
  next()
}
export const can = (user, perm) => user && (user.role === 'super_admin' || (user.role === 'admin' && user.perms.includes(perm)))
export const requirePerm = perm => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' })
  if (!can(req.user, perm)) return res.status(403).json({ error: 'forbidden', need: perm })
  next()
}
export function audit(req, action, entity, entityId, details) {
  db.prepare('INSERT INTO audit_log(user_id,action,entity,entity_id,details,ip,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(req.user?.id ?? null, action, entity, entityId == null ? null : String(entityId), details ? JSON.stringify(details) : null, ipOf(req), now())
}
// Simple in-memory brute-force guard
const attempts = new Map()
export function loginGuard(key) {
  const t = now(), a = attempts.get(key) || { n: 0, t }
  if (t - a.t > 15 * 60e3) { a.n = 0; a.t = t }
  return { blocked: a.n >= 8, fail: () => { a.n++; attempts.set(key, a) }, ok: () => attempts.delete(key) }
}
