import express from 'express'
import crypto from 'node:crypto'
import { db, now, J } from './db.js'
import { createSession, hashPassword, verifyPassword, loginGuard, ipOf, destroySession } from './auth.js'
import { publicCatalog, geoPath, govOf } from './lib.js'

const r = express.Router()
const offerBySlug = s => db.prepare('SELECT * FROM offers WHERE slug=?').get(String(s || ''))
const merchantBySlug = s => db.prepare('SELECT * FROM merchants WHERE slug=?').get(String(s || ''))
const needCustomer = (req, res, next) => (req.user && req.user.role === 'customer') ? next() : res.status(401).json({ error: 'unauthorized' })
const userDTO = u => ({ id: u.id, name: u.name, phone: u.phone, email: u.email, registered: !!u.password_hash, locality: u.locality_id, since: u.created_at })

// Catalog — everything the customer app renders comes from here
let cache = { t: 0, data: null }
export const bustCatalog = () => { cache.t = 0 }
r.get('/bootstrap', (req, res) => {
  if (!cache.data || now() - cache.t > 15e3) cache = { t: now(), data: publicCatalog() }
  res.json(cache.data)
})

// Anonymous device session → real customer row (counts toward users / DAU / MAU)
r.post('/session', (req, res) => {
  const device = String(req.body.device || '').slice(0, 64)
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(device)) return res.status(400).json({ error: 'bad_device' })
  let u = db.prepare('SELECT * FROM users WHERE device_id=?').get(device)
  if (!u) {
    const id = db.prepare("INSERT INTO users(role,name,device_id,locality_id,lang,created_at,last_seen_at) VALUES('customer',?,?,?,?,?,?)")
      .run(null, device, req.body.locality || null, req.body.lang === 'en' ? 'en' : 'ar', now(), now()).lastInsertRowid
    u = db.prepare('SELECT * FROM users WHERE id=?').get(id)
  }
  if (u.role !== 'customer') return res.status(403).json({ error: 'forbidden' })
  if (u.status !== 'active') return res.status(403).json({ error: u.status })
  const token = createSession(u, req)
  res.json({ token, user: userDTO(u) })
})

r.post('/register', needCustomer, (req, res) => {
  const { name, phone, email, password } = req.body
  if (!name || !phone || !password || String(password).length < 8) return res.status(400).json({ error: 'invalid' })
  const clash = db.prepare('SELECT id FROM users WHERE (phone=? OR (email IS NOT NULL AND email=?)) AND id!=?').get(phone, email || null, req.user.id)
  if (clash) return res.status(409).json({ error: 'exists' })
  db.prepare('UPDATE users SET name=?, phone=?, email=?, password_hash=? WHERE id=?').run(String(name).slice(0, 80), phone, email || null, hashPassword(password), req.user.id)
  res.json({ user: userDTO(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)) })
})
r.post('/login', (req, res) => {
  const { phone, password } = req.body
  const g = loginGuard('c:' + ipOf(req) + phone)
  if (g.blocked) return res.status(429).json({ error: 'too_many' })
  const u = db.prepare("SELECT * FROM users WHERE role='customer' AND (phone=? OR email=?)").get(phone, phone)
  const ok = u && verifyPassword(password, u.password_hash)
  db.prepare('INSERT INTO login_log(user_id,identifier,success,ip,ua,created_at) VALUES(?,?,?,?,?,?)').run(u?.id ?? null, String(phone).slice(0, 80), ok ? 1 : 0, ipOf(req), (req.headers['user-agent'] || '').slice(0, 200), now())
  if (!ok) { g.fail(); return res.status(401).json({ error: 'invalid_credentials' }) }
  if (u.status !== 'active') return res.status(403).json({ error: u.status })
  g.ok()
  // merge the anonymous device's favorites into the account
  if (req.user && req.user.role === 'customer' && req.user.id !== u.id) {
    db.prepare('INSERT OR IGNORE INTO favorites(user_id,offer_id,created_at) SELECT ?,offer_id,created_at FROM favorites WHERE user_id=?').run(u.id, req.user.id)
    if (req.token) destroySession(req.token)
  }
  res.json({ token: createSession(u, req), user: userDTO(u) })
})

r.get('/me', needCustomer, (req, res) => {
  const u = req.user
  const favs = db.prepare('SELECT o.slug FROM favorites f JOIN offers o ON o.id=f.offer_id WHERE f.user_id=? ORDER BY f.created_at DESC').all(u.id).map(x => x.slug)
  const claims = db.prepare(`SELECT c.code, c.status, c.created_at, c.redeemed_at, o.ends_at expires, o.slug offer, o.old_price-o.price saved, m.name_ar, m.name_en, o.title_ar, o.title_en
    FROM claims c JOIN offers o ON o.id=c.offer_id JOIN merchants m ON m.id=c.merchant_id WHERE c.user_id=? ORDER BY c.created_at DESC LIMIT 100`).all(u.id)
  const saved = claims.filter(c => c.status === 'redeemed').reduce((s, c) => s + c.saved, 0)
  const unread = userNotifs(u).filter(n => !n.read_at).length
  res.json({ user: userDTO(u), favs, claims, saved, unread })
})
r.patch('/me', needCustomer, (req, res) => {
  const { name, locality, lang } = req.body
  if (locality !== undefined) {
    const g = locality ? db.prepare('SELECT id FROM geo WHERE id=?').get(locality) : null
    db.prepare('UPDATE users SET locality_id=? WHERE id=?').run(g ? g.id : null, req.user.id)
  }
  if (name) db.prepare('UPDATE users SET name=? WHERE id=?').run(String(name).slice(0, 80), req.user.id)
  if (lang) db.prepare('UPDATE users SET lang=? WHERE id=?').run(lang === 'en' ? 'en' : 'ar', req.user.id)
  res.json({ ok: true })
})

// Behavioural events → analytics (views, searches, banner impressions…)
const EVENT_TYPES = new Set(['app_open', 'offer_view', 'vendor_view', 'search', 'banner_imp', 'banner_click', 'share', 'section_view', 'set_location', 'call', 'directions']) // whitelisted analytics events
r.post('/events', (req, res) => {
  const list = Array.isArray(req.body.events) ? req.body.events.slice(0, 50) : []
  const uid = req.user?.role === 'customer' ? req.user.id : null
  const loc = req.user?.locality_id || null
  const ins = db.prepare('INSERT INTO events(type,user_id,offer_id,merchant_id,banner_id,locality_id,meta,created_at) VALUES(?,?,?,?,?,?,?,?)')
  const t = now()
  db.transaction(() => {
    for (const e of list) {
      if (!EVENT_TYPES.has(e.type)) continue
      let oid = null, mid = null
      if (e.offer) { const o = offerBySlug(e.offer); if (o) { oid = o.id; mid = o.merchant_id } }
      if (e.vendor && !mid) { const m = merchantBySlug(e.vendor); if (m) mid = m.id }
      const bid = e.banner ? Number(e.banner) || null : null
      ins.run(e.type, uid, oid, mid, bid, loc, e.meta ? JSON.stringify(e.meta).slice(0, 300) : null, t)
    }
  })()
  res.json({ ok: true })
})

r.post('/favorites', needCustomer, (req, res) => {
  const o = offerBySlug(req.body.offer); if (!o) return res.status(404).json({ error: 'not_found' })
  if (req.body.on) db.prepare('INSERT OR IGNORE INTO favorites(user_id,offer_id,created_at) VALUES(?,?,?)').run(req.user.id, o.id, now())
  else db.prepare('DELETE FROM favorites WHERE user_id=? AND offer_id=?').run(req.user.id, o.id)
  res.json({ ok: true })
})

// Claim an offer → unique coupon code stored in DB (redeemed later by the merchant)
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const genCode = () => 'MON-' + [...crypto.randomBytes(8)].map((b, i) => (i === 4 ? '-' : '') + ALPH[b % 32]).join('')
r.post('/claims', needCustomer, (req, res) => {
  const o = offerBySlug(req.body.offer)
  const t = now()
  if (!o || o.status !== 'active' || o.starts_at > t || o.ends_at <= t) return res.status(404).json({ error: 'unavailable' })
  const m = db.prepare('SELECT * FROM merchants WHERE id=?').get(o.merchant_id)
  if (m.status !== 'active') return res.status(404).json({ error: 'unavailable' })
  const existing = db.prepare("SELECT * FROM claims WHERE offer_id=? AND user_id=? AND status='claimed'").get(o.id, req.user.id)
  if (existing) return res.json({ code: existing.code, expires: o.ends_at, existing: true })
  if (o.max_claims) {
    const n = db.prepare('SELECT COUNT(*) c FROM claims WHERE offer_id=?').get(o.id).c
    if (n >= o.max_claims) return res.status(409).json({ error: 'sold_out' })
  }
  let code; do { code = genCode() } while (db.prepare('SELECT 1 FROM claims WHERE code=?').get(code))
  const branch = db.prepare('SELECT id FROM branches WHERE merchant_id=? ORDER BY id LIMIT 1').get(o.merchant_id)
  db.prepare("INSERT INTO claims(code,offer_id,user_id,merchant_id,branch_id,status,created_at) VALUES(?,?,?,?,?,'claimed',?)").run(code, o.id, req.user.id, o.merchant_id, o.branch_id || branch?.id || null, t)
  bustCatalog()
  res.json({ code, expires: o.ends_at })
})

// Notifications targeted at this user (all / their city / their interests / direct)
function userNotifs(u) {
  const rows = db.prepare(`SELECT n.*, (SELECT read_at FROM notification_reads r WHERE r.notification_id=n.id AND r.user_id=?) read_at,
      EXISTS(SELECT 1 FROM notification_reads r WHERE r.notification_id=n.id AND r.user_id=?) targeted
    FROM notifications n WHERE n.created_at>=? ORDER BY n.created_at DESC LIMIT 60`).all(u.id, u.id, Math.min(u.created_at, now()) - 30 * 864e5)
    .filter(n => n.target_type === 'all' || n.targeted)
  return rows.slice(0, 30)
}
r.get('/notifications', needCustomer, (req, res) => {
  const offers = Object.fromEntries(db.prepare('SELECT id, slug FROM offers').all().map(o => [o.id, o.slug]))
  res.json(userNotifs(req.user).map(n => ({ id: n.id, kind: n.kind, title: { ar: n.title_ar, en: n.title_en || n.title_ar }, body: { ar: n.body_ar, en: n.body_en || n.body_ar }, offer: offers[n.offer_id] || null, at: n.created_at, read: !!n.read_at })))
})
r.post('/notifications/read', needCustomer, (req, res) => {
  const ids = (req.body.ids || []).map(Number).filter(Boolean)
  const st = db.prepare('INSERT INTO notification_reads(notification_id,user_id,read_at) VALUES(?,?,?) ON CONFLICT(notification_id,user_id) DO UPDATE SET read_at=excluded.read_at')
  db.transaction(() => ids.forEach(id => st.run(id, req.user.id, now())))()
  res.json({ ok: true })
})

r.post('/reviews', needCustomer, (req, res) => {
  const m = merchantBySlug(req.body.vendor); const rating = Math.round(Number(req.body.rating))
  if (!m || !(rating >= 1 && rating <= 5)) return res.status(400).json({ error: 'invalid' })
  db.prepare('INSERT INTO reviews(merchant_id,user_id,rating,text,created_at) VALUES(?,?,?,?,?)').run(m.id, req.user.id, rating, String(req.body.text || '').slice(0, 600), now())
  bustCatalog()
  res.json({ ok: true })
})
r.get('/reviews/:vendor', (req, res) => {
  const m = merchantBySlug(req.params.vendor); if (!m) return res.json([])
  res.json(db.prepare('SELECT r.id, r.rating, r.text, r.reply, r.created_at, u.name FROM reviews r LEFT JOIN users u ON u.id=r.user_id WHERE r.merchant_id=? AND r.hidden=0 ORDER BY r.created_at DESC LIMIT 20').all(m.id))
})

// Support / complaints / inquiries to a merchant
r.post('/tickets', needCustomer, (req, res) => {
  const kind = ['complaint', 'support', 'inquiry', 'report'].includes(req.body.kind) ? req.body.kind : 'support'
  const m = req.body.vendor ? merchantBySlug(req.body.vendor) : null
  const channel = req.body.channel === 'merchant' && m ? 'merchant' : 'admin'
  const body = String(req.body.body || '').trim().slice(0, 2000)
  if (!body) return res.status(400).json({ error: 'empty' })
  const t = now()
  const id = db.prepare('INSERT INTO tickets(kind,channel,from_user_id,merchant_id,subject,status,priority,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(kind, channel, req.user.id, m?.id || null, String(req.body.subject || '').slice(0, 140) || body.slice(0, 60), 'open', kind === 'complaint' ? 'high' : 'normal', t, t).lastInsertRowid
  db.prepare("INSERT INTO ticket_messages(ticket_id,user_id,author_role,body,created_at) VALUES(?,?,'customer',?,?)").run(id, req.user.id, body, t)
  res.json({ id })
})
r.get('/tickets', needCustomer, (req, res) => {
  const ts = db.prepare('SELECT * FROM tickets WHERE from_user_id=? ORDER BY updated_at DESC LIMIT 30').all(req.user.id)
  const msgs = db.prepare('SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY id')
  res.json(ts.map(t => ({ ...t, messages: msgs.all(t.id).map(m => ({ role: m.author_role, body: m.body, at: m.created_at })) })))
})

export default r
