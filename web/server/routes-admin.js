import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { db, now, J, getSetting, setSetting, BACKUP_DIR, DB_FILE } from './db.js'
import { requireRole, requirePerm, can, audit, hashPassword, PERMISSIONS, MERCHANT_PERMS, sha } from './auth.js'
import { series, adminKpis, topCities, topCategories, merchantKpis, offerStats, merchantFinance, ledger, geoAll, geoPath, geoDescendants, invalidateGeo, pathLabel, ratingOf, SECTION_TYPE } from './lib.js'
import { sendXlsx, sendPrintable } from './exporter.js'
import { bustCatalog } from './routes-public.js'

const r = express.Router()
r.use(requireRole('super_admin', 'admin'))
const int = v => (v === '' || v == null ? null : Math.round(Number(v)))
const page = req => ({ limit: Math.min(200, Number(req.query.limit) || 50), offset: Math.max(0, Number(req.query.offset) || 0) })
const like = q => '%' + String(q || '').replace(/[%_]/g, '') + '%'
const changed = (req, entity, id, details) => { audit(req, 'update', entity, id, details); bustCatalog() }

// ───────── Overview / live analytics ─────────
r.get('/overview', requirePerm('dashboard.view'), (req, res) => {
  res.json({ kpis: adminKpis(), series: series(req.query.period || 'daily'), topCities: topCities(), topCategories: topCategories().slice(0, 8),
    topOffers: offerStats("o.status='active'").slice(0, 6).map(o => ({ ...o, merchant: db.prepare('SELECT name_ar, name_en FROM merchants WHERE id=?').get(o.merchant_id) })),
    recent: db.prepare(`SELECT c.code, c.status, c.created_at, o.title_ar, o.title_en, m.name_ar, m.name_en, u.name uname FROM claims c JOIN offers o ON o.id=c.offer_id JOIN merchants m ON m.id=c.merchant_id LEFT JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 8`).all() })
})

// ───────── Users ─────────
r.get('/users', requirePerm('users.view'), (req, res) => {
  const { limit, offset } = page(req); const q = req.query.q; const st = req.query.status
  let where = "u.role='customer'"; const a = []
  if (q) { where += ' AND (u.name LIKE ? OR u.phone LIKE ? OR u.email LIKE ? OR u.id=?)'; a.push(like(q), like(q), like(q), Number(q) || -1) }
  if (st) { where += ' AND u.status=?'; a.push(st) }
  if (req.query.geo) { const ids = geoDescendants(req.query.geo); where += ` AND u.locality_id IN (${ids.join(',')})` }
  const total = db.prepare(`SELECT COUNT(*) c FROM users u WHERE ${where}`).get(...a).c
  const rows = db.prepare(`SELECT u.id,u.name,u.phone,u.email,u.status,u.created_at,u.last_seen_at,u.locality_id,u.password_hash IS NOT NULL registered,
    (SELECT COUNT(*) FROM claims c WHERE c.user_id=u.id) claims, (SELECT COUNT(*) FROM transactions t WHERE t.user_id=u.id) redemptions
    FROM users u WHERE ${where} ORDER BY u.created_at DESC LIMIT ? OFFSET ?`).all(...a, limit, offset)
  rows.forEach(x => { x.city = x.locality_id ? pathLabel(x.locality_id) : null })
  res.json({ total, rows })
})
r.get('/users/:id', requirePerm('users.view'), (req, res) => {
  const u = db.prepare("SELECT id,name,phone,email,status,created_at,last_seen_at,locality_id,lang,password_hash IS NOT NULL registered FROM users WHERE id=? AND role='customer'").get(req.params.id)
  if (!u) return res.status(404).json({ error: 'not_found' })
  u.city = u.locality_id ? pathLabel(u.locality_id) : null
  const activity = db.prepare(`SELECT e.type, e.created_at, e.meta, o.title_ar, o.title_en, m.name_ar, m.name_en FROM events e LEFT JOIN offers o ON o.id=e.offer_id LEFT JOIN merchants m ON m.id=e.merchant_id WHERE e.user_id=? ORDER BY e.id DESC LIMIT 60`).all(u.id)
  const favorites = db.prepare('SELECT o.slug, o.title_ar, o.title_en, o.price, f.created_at FROM favorites f JOIN offers o ON o.id=f.offer_id WHERE f.user_id=? ORDER BY f.created_at DESC').all(u.id)
  const claims = db.prepare('SELECT c.code, c.status, c.created_at, c.redeemed_at, o.title_ar, o.title_en, o.price, o.old_price, m.name_ar, m.name_en FROM claims c JOIN offers o ON o.id=c.offer_id JOIN merchants m ON m.id=c.merchant_id WHERE c.user_id=? ORDER BY c.created_at DESC LIMIT 100').all(u.id)
  const stats = { views: db.prepare("SELECT COUNT(*) c FROM events WHERE user_id=? AND type='offer_view'").get(u.id).c, opens: db.prepare("SELECT COUNT(*) c FROM events WHERE user_id=? AND type='app_open'").get(u.id).c,
    saved: db.prepare('SELECT COALESCE(SUM(discount),0) s FROM transactions WHERE user_id=?').get(u.id).s }
  const tickets = db.prepare('SELECT id, kind, subject, status, created_at FROM tickets WHERE from_user_id=? ORDER BY id DESC').all(u.id)
  res.json({ user: u, activity, favorites, claims, stats, tickets })
})
r.patch('/users/:id', requirePerm('users.manage'), (req, res) => {
  const u = db.prepare("SELECT * FROM users WHERE id=? AND role='customer'").get(req.params.id)
  if (!u) return res.status(404).json({ error: 'not_found' })
  const st = req.body.status
  if (!['active', 'banned', 'disabled'].includes(st)) return res.status(400).json({ error: 'invalid' })
  db.prepare('UPDATE users SET status=? WHERE id=?').run(st, u.id)
  if (st !== 'active') db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id)
  audit(req, st === 'active' ? 'user.unban' : 'user.' + st, 'user', u.id, { from: u.status, to: st, reason: req.body.reason })
  res.json({ ok: true })
})

// ───────── Merchants ─────────
const M_FIELDS = ['type', 'category', 'sub', 'name_ar', 'name_en', 'tagline_ar', 'tagline_en', 'desc_ar', 'desc_en', 'logo_text', 'logo_text_en', 'logo_color', 'logo_img', 'cover', 'video', 'phone', 'email', 'address_ar', 'address_en', 'locality_id', 'lat', 'lng', 'hours', 'nationwide', 'commission_rate']
const M_JSON = ['gallery', 'socials', 'services', 'operating_areas', 'permissions']
r.get('/merchants', requirePerm('merchants.view'), (req, res) => {
  let where = '1=1'; const a = []
  if (req.query.status) { where += ' AND m.status=?'; a.push(req.query.status) }
  if (req.query.type) { where += ' AND m.type=?'; a.push(req.query.type) }
  if (req.query.q) { where += ' AND (m.name_ar LIKE ? OR m.name_en LIKE ? OR m.phone LIKE ? OR m.email LIKE ?)'; a.push(like(req.query.q), like(req.query.q), like(req.query.q), like(req.query.q)) }
  if (req.query.geo) { const ids = geoDescendants(req.query.geo); where += ` AND m.locality_id IN (${ids.join(',')})` }
  const rows = db.prepare(`SELECT m.id,m.slug,m.type,m.category,m.sub,m.name_ar,m.name_en,m.status,m.phone,m.email,m.locality_id,m.commission_rate,m.created_at,m.logo_text,m.logo_text_en,m.logo_color,m.cover,m.rating_seed,m.reviews_seed,
    (SELECT COUNT(*) FROM offers o WHERE o.merchant_id=m.id) offers, (SELECT COUNT(*) FROM claims c WHERE c.merchant_id=m.id) claims,
    (SELECT COUNT(*) FROM transactions t WHERE t.merchant_id=m.id) redemptions, (SELECT COALESCE(SUM(gross),0) FROM transactions t WHERE t.merchant_id=m.id) revenue
    FROM merchants m WHERE ${where} ORDER BY CASE m.status WHEN 'pending' THEN 0 ELSE 1 END, m.created_at DESC`).all(...a)
  rows.forEach(x => { x.city = x.locality_id ? pathLabel(x.locality_id) : null; x.rating = ratingOf(x).rating })
  res.json(rows)
})
r.get('/merchants/:id', requirePerm('merchants.view'), (req, res) => {
  const m = db.prepare('SELECT * FROM merchants WHERE id=?').get(req.params.id)
  if (!m) return res.status(404).json({ error: 'not_found' })
  M_JSON.forEach(k => { m[k] = J(m[k], k === 'gallery' || k === 'services' || k === 'operating_areas' ? [] : {}) })
  m.path = m.locality_id ? geoPath(m.locality_id).map(g => ({ id: g.id, ar: g.ar, en: g.en, level: g.level })) : []
  const account = db.prepare('SELECT id, name, email, phone, status, last_seen_at FROM users WHERE merchant_id=? ORDER BY id LIMIT 1').get(m.id)
  res.json({ merchant: m, account, kpis: merchantKpis(m.id), series: series(req.query.period || 'daily', { merchantId: m.id }), offers: offerStats('o.merchant_id=?', m.id),
    branches: db.prepare('SELECT * FROM branches WHERE merchant_id=?').all(m.id).map(b => ({ ...b, city: b.locality_id ? pathLabel(b.locality_id) : null })),
    reviews: db.prepare('SELECT r.*, u.name uname FROM reviews r LEFT JOIN users u ON u.id=r.user_id WHERE r.merchant_id=? ORDER BY r.id DESC LIMIT 30').all(m.id), finance: merchantFinance(m.id)[0] })
})
const slugify = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'm'
r.post('/merchants', requirePerm('merchants.manage'), (req, res) => {
  const b = req.body
  if (!b.name_ar || !b.type || !b.account_email || !b.account_password || String(b.account_password).length < 8) return res.status(400).json({ error: 'invalid' })
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(b.account_email)) return res.status(409).json({ error: 'email_exists' })
  let slug = slugify(b.name_en || b.slug); while (db.prepare('SELECT 1 FROM merchants WHERE slug=?').get(slug)) slug += Math.floor(Math.random() * 9)
  const t = now(), loc = b.locality_id ? db.prepare('SELECT * FROM geo WHERE id=?').get(b.locality_id) : null
  const id = db.transaction(() => {
    const id = db.prepare(`INSERT INTO merchants(slug,type,category,sub,name_ar,name_en,tagline_ar,tagline_en,phone,email,address_ar,locality_id,lat,lng,hours,logo_text,logo_text_en,logo_color,cover,status,commission_rate,permissions,created_at,approved_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(slug, b.type, b.category || null, b.sub || null, b.name_ar, b.name_en || b.name_ar, b.tagline_ar || null, b.tagline_en || null, b.phone || null, b.account_email,
      b.address_ar || null, loc?.id || null, loc?.lat || null, loc?.lng || null, b.hours || '10:00 – 22:00', b.name_ar[0], (b.name_en || 'M')[0], b.logo_color || '#2A1458', b.cover || null, 'active',
      Number(b.commission_rate) || getSetting('general', {}).defaultCommission || 10, JSON.stringify({ ...MERCHANT_PERMS, ...(b.permissions || {}) }), t, t).lastInsertRowid
    db.prepare('INSERT INTO branches(merchant_id,name_ar,name_en,locality_id,address,lat,lng,hours,active,created_at) VALUES(?,?,?,?,?,?,?,?,1,?)').run(id, 'الفرع الرئيسي', 'Main branch', loc?.id || null, b.address_ar || null, loc?.lat || null, loc?.lng || null, b.hours || null, t)
    db.prepare("INSERT INTO users(role,name,email,phone,password_hash,merchant_id,created_at) VALUES('merchant',?,?,?,?,?,?)").run(b.name_ar, b.account_email, b.account_phone || null, hashPassword(b.account_password), id, t)
    return id
  })()
  audit(req, 'merchant.create', 'merchant', id, { name: b.name_ar }); bustCatalog()
  res.json({ id })
})
r.patch('/merchants/:id', requirePerm('merchants.manage'), (req, res) => {
  const m = db.prepare('SELECT * FROM merchants WHERE id=?').get(req.params.id)
  if (!m) return res.status(404).json({ error: 'not_found' })
  const b = req.body, sets = [], a = []
  for (const k of M_FIELDS) if (k in b) { sets.push(k + '=?'); a.push(b[k] === '' ? null : b[k]) }
  for (const k of M_JSON) if (k in b) { sets.push(k + '=?'); a.push(JSON.stringify(b[k])) }
  if ('locality_id' in b && b.locality_id && !('lat' in b)) { const g = db.prepare('SELECT lat,lng FROM geo WHERE id=?').get(b.locality_id); if (g) { sets.push('lat=?', 'lng=?'); a.push(g.lat, g.lng) } }
  if (b.status) {
    if (!['pending', 'active', 'suspended', 'rejected'].includes(b.status)) return res.status(400).json({ error: 'invalid' })
    sets.push('status=?'); a.push(b.status)
    if (b.status === 'active' && !m.approved_at) { sets.push('approved_at=?'); a.push(now()) }
  }
  if (!sets.length) return res.json({ ok: true })
  db.prepare(`UPDATE merchants SET ${sets.join(',')} WHERE id=?`).run(...a, m.id)
  if (b.status === 'suspended') db.prepare('DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE merchant_id=?)').run(m.id)
  audit(req, b.status ? 'merchant.' + b.status : 'merchant.update', 'merchant', m.id, { fields: Object.keys(b), reason: b.reason }); bustCatalog()
  res.json({ ok: true })
})

// ───────── Offers ─────────
const O_FIELDS = ['merchant_id', 'branch_id', 'title_ar', 'title_en', 'desc_ar', 'desc_en', 'img', 'old_price', 'price', 'starts_at', 'ends_at', 'max_claims', 'featured', 'exclusive', 'popular']
export function validateOffer(b, partial = false) {
  if (!partial || 'old_price' in b || 'price' in b) {
    const old = Number(b.old_price), price = Number(b.price)
    if (!(old > 0) || !(price > 0) || price >= old) return 'price_invalid'
  }
  if (!partial && !b.title_ar) return 'title_required'
  if ((!partial || 'ends_at' in b) && b.starts_at && b.ends_at && Number(b.ends_at) <= Number(b.starts_at)) return 'dates_invalid'
  return null
}
r.get('/offers', requirePerm('offers.view'), (req, res) => {
  const t = now(); let where = '1=1'; const a = []
  const st = req.query.status
  if (st === 'expired') { where += ' AND o.ends_at<=?'; a.push(t) }
  else if (st === 'live') { where += " AND o.status='active' AND o.starts_at<=? AND o.ends_at>?"; a.push(t, t) }
  else if (st === 'featured') { where += ' AND o.featured=1' }
  else if (st) { where += ' AND o.status=?'; a.push(st) }
  if (req.query.merchant) { where += ' AND o.merchant_id=?'; a.push(req.query.merchant) }
  if (req.query.q) { where += ' AND (o.title_ar LIKE ? OR o.title_en LIKE ? OR o.slug=?)'; a.push(like(req.query.q), like(req.query.q), req.query.q) }
  const rows = db.prepare(`SELECT o.*, m.name_ar m_ar, m.name_en m_en, m.type,
    (SELECT COUNT(*) FROM claims c WHERE c.offer_id=o.id) claims, (SELECT COUNT(*) FROM transactions x WHERE x.offer_id=o.id) redemptions,
    (SELECT COUNT(*) FROM events e WHERE e.offer_id=o.id AND e.type='offer_view') views
    FROM offers o JOIN merchants m ON m.id=o.merchant_id WHERE ${where} ORDER BY CASE o.status WHEN 'pending' THEN 0 ELSE 1 END, o.updated_at DESC LIMIT 500`).all(...a)
  rows.forEach(o => { o.gallery = J(o.gallery, []); o.terms_ar = J(o.terms_ar, []); o.terms_en = J(o.terms_en, []); o.expired = o.ends_at <= t })
  res.json(rows)
})
r.post('/offers', requirePerm('offers.manage'), (req, res) => {
  const b = req.body; const err = validateOffer(b); if (err) return res.status(400).json({ error: err })
  if (!db.prepare('SELECT 1 FROM merchants WHERE id=?').get(b.merchant_id)) return res.status(400).json({ error: 'merchant_required' })
  const t = now()
  const id = db.prepare(`INSERT INTO offers(slug,merchant_id,branch_id,title_ar,title_en,desc_ar,desc_en,img,gallery,old_price,price,terms_ar,terms_en,starts_at,ends_at,max_claims,featured,exclusive,popular,status,created_by,created_at,updated_at)
    VALUES('tmp'||?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(t, b.merchant_id, b.branch_id || null, b.title_ar, b.title_en || null, b.desc_ar || null, b.desc_en || null, b.img || null, JSON.stringify(b.gallery || []),
    int(b.old_price), int(b.price), JSON.stringify(b.terms_ar || []), JSON.stringify(b.terms_en || []), int(b.starts_at) || t, int(b.ends_at) || t + 14 * 864e5, int(b.max_claims), b.featured ? 1 : 0, b.exclusive ? 1 : 0, b.popular ? 1 : 0,
    b.status === 'draft' ? 'draft' : 'active', req.user.id, t, t).lastInsertRowid
  db.prepare('UPDATE offers SET slug=? WHERE id=?').run('m' + id, id)
  audit(req, 'offer.create', 'offer', id, { title: b.title_ar }); bustCatalog()
  res.json({ id, slug: 'm' + id })
})
r.patch('/offers/:id', requirePerm('offers.view'), (req, res) => {
  const o = db.prepare('SELECT * FROM offers WHERE id=?').get(req.params.id)
  if (!o) return res.status(404).json({ error: 'not_found' })
  const b = req.body
  const approving = b.status && (o.status === 'pending' || b.status === 'rejected')
  if (approving && !can(req.user, 'offers.approve')) return res.status(403).json({ error: 'forbidden', need: 'offers.approve' })
  const editing = Object.keys(b).some(k => k !== 'status' && k !== 'reject_reason')
  if ((editing || (b.status && !approving)) && !can(req.user, 'offers.manage')) return res.status(403).json({ error: 'forbidden', need: 'offers.manage' })
  const err = validateOffer({ ...o, ...b }, true); if (err) return res.status(400).json({ error: err })
  const sets = [], a = []
  for (const k of O_FIELDS) if (k in b) { sets.push(k + '=?'); a.push(['featured', 'exclusive', 'popular'].includes(k) ? (b[k] ? 1 : 0) : b[k] === '' ? null : b[k]) }
  for (const k of ['gallery', 'terms_ar', 'terms_en']) if (k in b) { sets.push(k + '=?'); a.push(JSON.stringify(b[k] || [])) }
  if (b.status) { if (!['draft', 'pending', 'active', 'paused', 'rejected'].includes(b.status)) return res.status(400).json({ error: 'invalid' }); sets.push('status=?'); a.push(b.status) }
  if ('reject_reason' in b) { sets.push('reject_reason=?'); a.push(b.reject_reason) }
  sets.push('updated_at=?'); a.push(now())
  db.prepare(`UPDATE offers SET ${sets.join(',')} WHERE id=?`).run(...a, o.id)
  audit(req, b.status ? 'offer.' + (b.status === 'active' && o.status === 'pending' ? 'approve' : b.status) : 'offer.update', 'offer', o.id, { fields: Object.keys(b) }); bustCatalog()
  res.json({ ok: true })
})
r.delete('/offers/:id', requirePerm('offers.manage'), (req, res) => {
  const o = db.prepare('SELECT * FROM offers WHERE id=?').get(req.params.id)
  if (!o) return res.status(404).json({ error: 'not_found' })
  db.prepare('DELETE FROM offers WHERE id=?').run(o.id)
  audit(req, 'offer.delete', 'offer', o.id, { title: o.title_ar }); bustCatalog()
  res.json({ ok: true })
})
r.get('/offers/:id/beneficiaries', requirePerm('offers.view'), (req, res) => {
  res.json(db.prepare(`SELECT c.code, c.status, c.created_at, c.redeemed_at, u.id uid, u.name, u.phone FROM claims c LEFT JOIN users u ON u.id=c.user_id WHERE c.offer_id=? ORDER BY c.created_at DESC LIMIT 500`).all(req.params.id))
})

// ───────── Sections & categories ─────────
r.get('/categories', requirePerm('offers.view'), (req, res) => {
  const counts = Object.fromEntries(db.prepare("SELECT type||':'||category k, COUNT(*) c FROM merchants GROUP BY k").all().map(x => [x.k, x.c]))
  const subCounts = Object.fromEntries(db.prepare("SELECT type||':'||sub k, COUNT(*) c FROM merchants WHERE sub IS NOT NULL GROUP BY k").all().map(x => [x.k, x.c]))
  res.json({ sections: db.prepare('SELECT * FROM sections ORDER BY sort').all(),
    categories: db.prepare('SELECT * FROM categories ORDER BY sort, id').all().map(c => ({ ...c, merchants: (c.parent_id ? subCounts : counts)[SECTION_TYPE[c.section] + ':' + c.key] || 0 })) })
})
r.patch('/sections', requirePerm('categories.manage'), (req, res) => {
  const st = db.prepare('UPDATE sections SET sort=?, visible=?, ar=COALESCE(?,ar), en=COALESCE(?,en) WHERE key=?')
  db.transaction(() => (req.body.sections || []).forEach((s, i) => st.run(s.sort ?? i, s.visible ? 1 : 0, s.ar || null, s.en || null, s.key)))()
  changed(req, 'sections', null, req.body.sections); res.json({ ok: true })
})
r.post('/categories', requirePerm('categories.manage'), (req, res) => {
  const b = req.body
  if (!b.section || !b.ar || !b.en) return res.status(400).json({ error: 'invalid' })
  const key = slugify(b.key || b.en).replace(/-/g, '')
  if (db.prepare('SELECT 1 FROM categories WHERE section=? AND key=?').get(b.section, key)) return res.status(409).json({ error: 'exists' })
  const sort = db.prepare('SELECT COALESCE(MAX(sort),0)+1 s FROM categories WHERE section=? AND parent_id IS ?').get(b.section, b.parent_id || null).s
  const id = db.prepare('INSERT INTO categories(section,parent_id,key,ar,en,img,sort,visible) VALUES(?,?,?,?,?,?,?,1)').run(b.section, b.parent_id || null, key, b.ar, b.en, b.img || null, sort).lastInsertRowid
  audit(req, 'category.create', 'category', id, b); bustCatalog(); res.json({ id })
})
r.patch('/categories/:id', requirePerm('categories.manage'), (req, res) => {
  const b = req.body, sets = [], a = []
  for (const k of ['ar', 'en', 'img', 'sort', 'visible', 'parent_id']) if (k in b) { sets.push(k + '=?'); a.push(k === 'visible' ? (b[k] ? 1 : 0) : b[k]) }
  if (sets.length) db.prepare(`UPDATE categories SET ${sets.join(',')} WHERE id=?`).run(...a, req.params.id)
  changed(req, 'category', req.params.id, b); res.json({ ok: true })
})
r.delete('/categories/:id', requirePerm('categories.manage'), (req, res) => {
  const c = db.prepare('SELECT * FROM categories WHERE id=?').get(req.params.id); if (!c) return res.status(404).json({ error: 'not_found' })
  const used = db.prepare(`SELECT COUNT(*) n FROM merchants WHERE type=? AND (${c.parent_id ? 'sub' : 'category'})=?`).get(SECTION_TYPE[c.section], c.key).n
  if (used) return res.status(409).json({ error: 'in_use', merchants: used })
  db.prepare('DELETE FROM categories WHERE id=?').run(c.id)
  audit(req, 'category.delete', 'category', c.id, { key: c.key }); bustCatalog(); res.json({ ok: true })
})

// ───────── Geography ─────────
const LEVELS = ['governorate', 'district', 'subdistrict', 'locality']
r.get('/geo', requirePerm('dashboard.view'), (req, res) => {
  const parent = req.query.parent ? Number(req.query.parent) : null
  const { rows } = geoAll()
  const kids = rows.filter(g => (g.parent_id || null) === parent).sort((a, b) => a.sort - b.sort || a.id - b.id)
  const uc = db.prepare("SELECT locality_id l, COUNT(*) n FROM users WHERE role='customer' AND locality_id IS NOT NULL GROUP BY locality_id").all()
  const mc = db.prepare('SELECT locality_id l, COUNT(*) n FROM merchants WHERE locality_id IS NOT NULL GROUP BY locality_id').all()
  const parentOf = Object.fromEntries(rows.map(g => [g.id, g.parent_id]))
  const roll = (list) => { const acc = {}; for (const { l, n } of list) { let x = l; while (x) { acc[x] = (acc[x] || 0) + n; x = parentOf[x] } } return acc }
  const U = roll(uc), M = roll(mc)
  const childCount = {}; rows.forEach(g => { if (g.parent_id) childCount[g.parent_id] = (childCount[g.parent_id] || 0) + 1 })
  res.json({ path: parent ? geoPath(parent) : [], items: kids.map(g => ({ ...g, users: U[g.id] || 0, merchants: M[g.id] || 0, children: childCount[g.id] || 0 })),
    totals: Object.fromEntries(LEVELS.map(l => [l, rows.filter(g => g.level === l).length])) })
})
r.get('/geo/search', requirePerm('dashboard.view'), (req, res) => {
  const q = String(req.query.q || '').trim(); if (!q) return res.json([])
  const { rows } = geoAll()
  res.json(rows.filter(g => g.ar.includes(q) || g.en.toLowerCase().includes(q.toLowerCase())).slice(0, 40).map(g => ({ ...g, path: pathLabel(g.id), pathEn: pathLabel(g.id, 'en') })))
})
r.get('/geo/:id/merchants', requirePerm('merchants.view'), (req, res) => {
  const ids = geoDescendants(req.params.id)
  res.json(db.prepare(`SELECT id, name_ar, name_en, type, status, locality_id FROM merchants WHERE locality_id IN (${ids.join(',')}) OR EXISTS (SELECT 1 FROM json_each(merchants.operating_areas) j WHERE j.value IN (${ids.join(',')}))`).all())
})
r.post('/geo', requirePerm('geo.manage'), (req, res) => {
  const b = req.body
  const parent = b.parent_id ? db.prepare('SELECT * FROM geo WHERE id=?').get(b.parent_id) : null
  const level = parent ? LEVELS[LEVELS.indexOf(parent.level) + 1] : 'governorate'
  if (!level || !b.ar || !b.en) return res.status(400).json({ error: 'invalid' })
  const id = db.prepare('INSERT INTO geo(parent_id,level,ar,en,slug,lat,lng,active,sort) VALUES(?,?,?,?,?,?,?,1,?)').run(parent?.id || null, level, b.ar, b.en, level === 'governorate' ? slugify(b.en) : null,
    b.lat ?? parent?.lat ?? null, b.lng ?? parent?.lng ?? null, db.prepare('SELECT COALESCE(MAX(sort),0)+1 s FROM geo WHERE parent_id IS ?').get(parent?.id || null).s).lastInsertRowid
  invalidateGeo(); audit(req, 'geo.create', 'geo', id, { level, ar: b.ar, parent: parent?.ar }); bustCatalog(); res.json({ id, level })
})
r.patch('/geo/:id', requirePerm('geo.manage'), (req, res) => {
  const b = req.body, sets = [], a = []
  for (const k of ['ar', 'en', 'lat', 'lng', 'sort']) if (k in b) { sets.push(k + '=?'); a.push(b[k]) }
  if ('active' in b) { sets.push('active=?'); a.push(b.active ? 1 : 0) }
  if (sets.length) db.prepare(`UPDATE geo SET ${sets.join(',')} WHERE id=?`).run(...a, req.params.id)
  invalidateGeo(); changed(req, 'geo', req.params.id, b); res.json({ ok: true })
})
r.delete('/geo/:id', requirePerm('geo.manage'), (req, res) => {
  const ids = geoDescendants(req.params.id)
  const m = db.prepare(`SELECT COUNT(*) n FROM merchants WHERE locality_id IN (${ids.join(',')})`).get().n
  const u = db.prepare(`SELECT COUNT(*) n FROM users WHERE locality_id IN (${ids.join(',')})`).get().n
  if ((m || u) && !req.query.force) return res.status(409).json({ error: 'in_use', merchants: m, users: u })
  if (m) return res.status(409).json({ error: 'has_merchants', merchants: m })
  const g = db.prepare('SELECT * FROM geo WHERE id=?').get(req.params.id)
  db.prepare('DELETE FROM geo WHERE id=?').run(req.params.id)
  invalidateGeo(); audit(req, 'geo.delete', 'geo', req.params.id, { ar: g?.ar, descendants: ids.length - 1 }); bustCatalog(); res.json({ ok: true })
})

// ───────── Banners / ads ─────────
r.get('/banners', requirePerm('ads.manage'), (req, res) => {
  res.json(db.prepare(`SELECT b.*, (SELECT COUNT(*) FROM events e WHERE e.banner_id=b.id AND e.type='banner_imp') impressions, (SELECT COUNT(*) FROM events e WHERE e.banner_id=b.id AND e.type='banner_click') clicks FROM banners b ORDER BY sort, id`).all()
    .map(b => ({ ...b, geo: b.geo_id ? pathLabel(b.geo_id) : null })))
})
const B_FIELDS = ['title_ar', 'title_en', 'sub_ar', 'sub_en', 'media', 'media_type', 'placement', 'link_type', 'link_value', 'geo_id', 'section', 'starts_at', 'ends_at', 'sort', 'active']
r.post('/banners', requirePerm('ads.manage'), (req, res) => {
  const b = req.body; if (!b.title_ar || !b.media) return res.status(400).json({ error: 'invalid' })
  const id = db.prepare(`INSERT INTO banners(${B_FIELDS.join(',')},created_at) VALUES(${B_FIELDS.map(() => '?').join(',')},?)`).run(...B_FIELDS.map(k => k === 'active' ? (b.active === false ? 0 : 1) : b[k] ?? null), now()).lastInsertRowid
  audit(req, 'banner.create', 'banner', id, { title: b.title_ar }); bustCatalog(); res.json({ id })
})
r.patch('/banners/:id', requirePerm('ads.manage'), (req, res) => {
  const b = req.body, sets = [], a = []
  for (const k of B_FIELDS) if (k in b) { sets.push(k + '=?'); a.push(k === 'active' ? (b[k] ? 1 : 0) : b[k] === '' ? null : b[k]) }
  if (sets.length) db.prepare(`UPDATE banners SET ${sets.join(',')} WHERE id=?`).run(...a, req.params.id)
  changed(req, 'banner', req.params.id, b); res.json({ ok: true })
})
r.delete('/banners/:id', requirePerm('ads.manage'), (req, res) => { db.prepare('DELETE FROM banners WHERE id=?').run(req.params.id); audit(req, 'banner.delete', 'banner', req.params.id); bustCatalog(); res.json({ ok: true }) })

// ───────── Finance ─────────
r.get('/finance', requirePerm('finance.view'), (req, res) => {
  const k = adminKpis(); const fin = merchantFinance()
  const t = now(), dayStart = Date.parse(new Date(t + 3 * 3600e3).toISOString().slice(0, 10) + 'T00:00:00+03:00')
  const monthStart = Date.parse(new Date(t + 3 * 3600e3).toISOString().slice(0, 7) + '-01T00:00:00+03:00')
  const sum = (col, from) => db.prepare(`SELECT COALESCE(SUM(${col}),0) s FROM transactions WHERE created_at>=?`).get(from).s
  res.json({ totals: { revenue: k.revenue, commission: k.profit, net: k.revenue - k.profit, paid: fin.reduce((s, x) => s + x.paid, 0), due: fin.reduce((s, x) => s + Math.max(0, x.due), 0),
      todayRevenue: sum('gross', dayStart), todayCommission: sum('commission', dayStart), monthRevenue: sum('gross', monthStart), monthCommission: sum('commission', monthStart), transactions: k.redemptions },
    series: series(req.query.period || 'daily'), merchants: fin, payouts: db.prepare('SELECT p.*, m.name_ar, m.name_en, u.name by_name FROM payouts p JOIN merchants m ON m.id=p.merchant_id LEFT JOIN users u ON u.id=p.created_by ORDER BY p.id DESC LIMIT 100').all() })
})
r.get('/finance/ledger', requirePerm('finance.view'), (req, res) => { const { limit, offset } = page(req); res.json(ledger({ mid: req.query.merchant || null, limit, offset })) })
r.post('/finance/payouts', requirePerm('finance.manage'), (req, res) => {
  const b = req.body; const amt = int(b.amount)
  if (!db.prepare('SELECT 1 FROM merchants WHERE id=?').get(b.merchant_id) || !(amt > 0)) return res.status(400).json({ error: 'invalid' })
  const id = db.prepare('INSERT INTO payouts(merchant_id,amount,direction,method,reference,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(b.merchant_id, amt, b.direction === 'platform_to_merchant' ? 'platform_to_merchant' : 'merchant_to_platform', b.method || 'cash', b.reference || null, b.note || null, req.user.id, now()).lastInsertRowid
  audit(req, 'finance.payout', 'payout', id, { merchant: b.merchant_id, amount: amt }); res.json({ id })
})

// ───────── Notifications ─────────
r.get('/notifications', requirePerm('notifications.send'), (req, res) => {
  res.json(db.prepare('SELECT n.*, u.name by_name, (SELECT COUNT(*) FROM notification_reads r WHERE r.notification_id=n.id AND r.read_at IS NOT NULL) reads FROM notifications n LEFT JOIN users u ON u.id=n.sent_by ORDER BY n.id DESC LIMIT 100').all()
    .map(n => ({ ...n, target_label: n.target_type === 'geo' && n.target_value ? pathLabel(Number(n.target_value)) : n.target_value })))
})
export function sendNotification(req, b) {
  const tt = b.target_type || 'all'
  let ids = null
  if (tt === 'geo') ids = db.prepare(`SELECT id FROM users WHERE role='customer' AND status='active' AND locality_id IN (${geoDescendants(b.target_value).join(',')})`).all().map(x => x.id)
  if (tt === 'section') ids = db.prepare(`SELECT DISTINCT e.user_id id FROM events e JOIN merchants m ON m.id=e.merchant_id WHERE m.type=? AND e.user_id IS NOT NULL`).all(SECTION_TYPE[b.target_value] || b.target_value).map(x => x.id)
  if (tt === 'user') ids = [Number(b.target_value)]
  const offer = b.offer ? db.prepare('SELECT id FROM offers WHERE id=? OR slug=?').get(b.offer, b.offer) : null
  const recipients = ids ? ids.length : db.prepare("SELECT COUNT(*) c FROM users WHERE role='customer' AND status='active'").get().c
  const id = db.prepare('INSERT INTO notifications(title_ar,title_en,body_ar,body_en,kind,target_type,target_value,offer_id,sent_by,recipients,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(b.title_ar, b.title_en || null, b.body_ar, b.body_en || null, b.kind || 'marketing', tt, b.target_value == null ? null : String(b.target_value), offer?.id || null, req.user.id, recipients, now()).lastInsertRowid
  if (ids) { const st = db.prepare('INSERT OR IGNORE INTO notification_reads(notification_id,user_id,read_at) VALUES(?,?,NULL)'); db.transaction(() => ids.forEach(u => st.run(id, u)))() }
  audit(req, 'notification.send', 'notification', id, { target: tt, value: b.target_value, recipients })
  return { id, recipients }
}
r.post('/notifications', requirePerm('notifications.send'), (req, res) => {
  if (!req.body.title_ar || !req.body.body_ar) return res.status(400).json({ error: 'invalid' })
  res.json(sendNotification(req, req.body))
})

// ───────── Support tickets / complaints ─────────
r.get('/tickets', requirePerm('support.manage'), (req, res) => {
  let where = "t.channel='admin'"; const a = []
  if (req.query.status) { where += ' AND t.status=?'; a.push(req.query.status) }
  if (req.query.kind) { where += ' AND t.kind=?'; a.push(req.query.kind) }
  res.json(db.prepare(`SELECT t.*, u.name from_name, u.role from_role, m.name_ar m_ar, m.name_en m_en, (SELECT COUNT(*) FROM ticket_messages x WHERE x.ticket_id=t.id) msgs FROM tickets t LEFT JOIN users u ON u.id=t.from_user_id LEFT JOIN merchants m ON m.id=t.merchant_id WHERE ${where} ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, t.updated_at DESC LIMIT 300`).all(...a))
})
r.get('/tickets/:id', requirePerm('support.manage'), (req, res) => {
  const t = db.prepare("SELECT t.*, u.name from_name, u.phone from_phone, u.role from_role, m.name_ar m_ar FROM tickets t LEFT JOIN users u ON u.id=t.from_user_id LEFT JOIN merchants m ON m.id=t.merchant_id WHERE t.id=? AND t.channel='admin'").get(req.params.id)
  if (!t) return res.status(404).json({ error: 'not_found' })
  res.json({ ticket: t, messages: db.prepare('SELECT x.*, u.name FROM ticket_messages x LEFT JOIN users u ON u.id=x.user_id WHERE ticket_id=? ORDER BY x.id').all(t.id) })
})
r.post('/tickets/:id/messages', requirePerm('support.manage'), (req, res) => {
  const body = String(req.body.body || '').trim(); if (!body) return res.status(400).json({ error: 'empty' })
  db.prepare("INSERT INTO ticket_messages(ticket_id,user_id,author_role,body,created_at) VALUES(?,?,'admin',?,?)").run(req.params.id, req.user.id, body, now())
  db.prepare("UPDATE tickets SET status='pending', updated_at=? WHERE id=?").run(now(), req.params.id)
  audit(req, 'ticket.reply', 'ticket', req.params.id); res.json({ ok: true })
})
r.patch('/tickets/:id', requirePerm('support.manage'), (req, res) => {
  const st = req.body.status; if (!['open', 'pending', 'closed'].includes(st)) return res.status(400).json({ error: 'invalid' })
  db.prepare('UPDATE tickets SET status=?, updated_at=? WHERE id=?').run(st, now(), req.params.id); audit(req, 'ticket.' + st, 'ticket', req.params.id); res.json({ ok: true })
})
r.get('/reviews', requirePerm('merchants.view'), (req, res) => {
  res.json(db.prepare('SELECT r.*, u.name uname, m.name_ar m_ar, m.name_en m_en FROM reviews r LEFT JOIN users u ON u.id=r.user_id JOIN merchants m ON m.id=r.merchant_id ORDER BY r.id DESC LIMIT 200').all())
})
r.patch('/reviews/:id', requirePerm('merchants.manage'), (req, res) => {
  db.prepare('UPDATE reviews SET hidden=? WHERE id=?').run(req.body.hidden ? 1 : 0, req.params.id); changed(req, 'review', req.params.id, req.body); res.json({ ok: true })
})

// ───────── Staff (sub-admins) & permissions ─────────
r.get('/staff', requirePerm('staff.manage'), (req, res) => {
  res.json({ permissions: PERMISSIONS, staff: db.prepare("SELECT id, role, name, email, phone, status, is_owner, permissions, created_at, last_seen_at FROM users WHERE role IN ('super_admin','admin') ORDER BY is_owner DESC, id").all().map(u => ({ ...u, permissions: u.role === 'super_admin' ? PERMISSIONS : J(u.permissions, []) })) })
})
const capPerms = (actor, perms) => (perms || []).filter(p => PERMISSIONS.includes(p) && (actor.role === 'super_admin' || actor.perms.includes(p)))
r.post('/staff', requirePerm('staff.manage'), (req, res) => {
  const b = req.body
  if (!b.name || !b.email || !b.password || String(b.password).length < 8) return res.status(400).json({ error: 'invalid' })
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(b.email)) return res.status(409).json({ error: 'email_exists' })
  const role = b.role === 'super_admin' && req.user.is_owner ? 'super_admin' : 'admin'
  const id = db.prepare('INSERT INTO users(role,name,email,phone,password_hash,permissions,created_at) VALUES(?,?,?,?,?,?,?)').run(role, b.name, b.email, b.phone || null, hashPassword(b.password), JSON.stringify(capPerms(req.user, b.permissions)), now()).lastInsertRowid
  audit(req, 'staff.create', 'user', id, { email: b.email, role, permissions: capPerms(req.user, b.permissions) }); res.json({ id })
})
r.patch('/staff/:id', requirePerm('staff.manage'), (req, res) => {
  const u = db.prepare("SELECT * FROM users WHERE id=? AND role IN ('super_admin','admin')").get(req.params.id)
  if (!u) return res.status(404).json({ error: 'not_found' })
  if (u.is_owner && req.user.id !== u.id) return res.status(403).json({ error: 'owner_protected' })
  if (u.role === 'super_admin' && !req.user.is_owner && req.user.id !== u.id) return res.status(403).json({ error: 'owner_only' })
  const b = req.body, sets = [], a = []
  // B1: the owner's status, role and permissions are immutable — reject explicitly instead of a silent "ok"
  if (u.is_owner && (b.status !== undefined || b.role !== undefined || b.permissions !== undefined)) return res.status(403).json({ error: 'owner_protected' })
  if (b.name) { sets.push('name=?'); a.push(b.name) }
  if (b.phone !== undefined) { sets.push('phone=?'); a.push(b.phone || null) }
  if (b.password) { if (String(b.password).length < 8) return res.status(400).json({ error: 'weak_password' }); sets.push('password_hash=?'); a.push(hashPassword(b.password)) }
  if (!u.is_owner) {
    if (b.permissions) { sets.push('permissions=?'); a.push(JSON.stringify(capPerms(req.user, b.permissions))) }
    if (b.status && ['active', 'disabled'].includes(b.status)) { if (u.id === req.user.id) return res.status(400).json({ error: 'cannot_disable_self' }); sets.push('status=?'); a.push(b.status) }
    if (b.role && req.user.is_owner && ['admin', 'super_admin'].includes(b.role)) { sets.push('role=?'); a.push(b.role) }
  }
  if (sets.length) db.prepare(`UPDATE users SET ${sets.join(',')} WHERE id=?`).run(...a, u.id)
  // disabling ends every session; a password change ends all sessions except the one making the change
  if (b.status === 'disabled' && !u.is_owner) db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id)
  else if (b.password) db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash IS NOT ?').run(u.id, u.id === req.user.id ? sha(req.token) : '')
  audit(req, 'staff.update', 'user', u.id, { fields: Object.keys(b).filter(k => k !== 'password'), permissions: b.permissions ? capPerms(req.user, b.permissions) : undefined }); res.json({ ok: true })
})
r.delete('/staff/:id', requirePerm('staff.manage'), (req, res) => {
  const u = db.prepare("SELECT * FROM users WHERE id=? AND role IN ('super_admin','admin')").get(req.params.id)
  if (!u) return res.status(404).json({ error: 'not_found' })
  if (u.is_owner) return res.status(403).json({ error: 'owner_protected' })
  if (u.id === req.user.id) return res.status(400).json({ error: 'cannot_delete_self' })
  if (u.role === 'super_admin' && !req.user.is_owner) return res.status(403).json({ error: 'owner_only' })
  db.prepare('DELETE FROM users WHERE id=?').run(u.id); audit(req, 'staff.delete', 'user', u.id, { email: u.email }); res.json({ ok: true })
})

// ───────── Audit & login logs ─────────
r.get('/audit', requirePerm('audit.view'), (req, res) => {
  const { limit, offset } = page(req)
  let where = '1=1'; const a = []
  if (req.query.user) { where += ' AND a.user_id=?'; a.push(req.query.user) }
  if (req.query.q) { where += ' AND (a.action LIKE ? OR a.entity LIKE ?)'; a.push(like(req.query.q), like(req.query.q)) }
  res.json(db.prepare(`SELECT a.*, u.name, u.email, u.role FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE ${where} ORDER BY a.id DESC LIMIT ? OFFSET ?`).all(...a, limit, offset))
})
r.get('/logins', requirePerm('audit.view'), (req, res) => {
  const { limit, offset } = page(req)
  res.json(db.prepare("SELECT l.*, u.name, u.role FROM login_log l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT ? OFFSET ?").all(limit, offset))
})

// ───────── Settings & backup ─────────
r.get('/settings', requirePerm('settings.manage'), (req, res) => res.json(getSetting('general', {})))
r.put('/settings', requirePerm('settings.manage'), (req, res) => {
  const cur = getSetting('general', {}), b = req.body, next = { ...cur }
  for (const k of ['appName', 'supportPhone', 'supportEmail', 'currency']) if (k in b) next[k] = String(b[k]).slice(0, 120)
  for (const k of ['defaultCommission', 'nearbyRadiusKm']) if (k in b) next[k] = Math.max(0, Number(b[k]) || 0)
  for (const k of ['maintenance', 'allowRegistration']) if (k in b) next[k] = !!b[k]
  setSetting('general', next); changed(req, 'settings', 'general', b); res.json(next)
})
r.get('/backups', requirePerm('backup.manage'), (req, res) => {
  res.json(fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.db')).map(f => ({ file: f, size: fs.statSync(path.join(BACKUP_DIR, f)).size, at: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs })).sort((a, b) => b.at - a.at))
})
r.post('/backups', requirePerm('backup.manage'), async (req, res) => {
  const f = `monarch-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.db`
  await db.backup(path.join(BACKUP_DIR, f))
  audit(req, 'backup.create', 'backup', f); res.json({ file: f })
})
r.get('/backups/:file', requirePerm('backup.manage'), (req, res) => {
  const f = path.basename(req.params.file); const p = path.join(BACKUP_DIR, f)
  if (!f.endsWith('.db') || !fs.existsSync(p)) return res.status(404).end()
  audit(req, 'backup.download', 'backup', f); res.download(p)
})

// ───────── Exports (Excel + printable PDF) ─────────
const EXPORTS = {
  users: { title: ['المستخدمون', 'Users'], rows: () => db.prepare("SELECT u.id,u.name,u.phone,u.email,u.status,u.created_at,u.last_seen_at,u.locality_id,(SELECT COUNT(*) FROM claims c WHERE c.user_id=u.id) claims,(SELECT COUNT(*) FROM transactions t WHERE t.user_id=u.id) redemptions FROM users u WHERE role='customer' ORDER BY id DESC").all().map(x => ({ ...x, city: x.locality_id ? pathLabel(x.locality_id) : '' })),
    cols: [{ key: 'id', ar: '#', en: '#', w: 8 }, { key: 'name', ar: 'الاسم', en: 'Name', w: 22 }, { key: 'phone', ar: 'الهاتف', en: 'Phone' }, { key: 'email', ar: 'البريد', en: 'Email', w: 24 }, { key: 'city', ar: 'الموقع', en: 'Location', w: 36 }, { key: 'status', ar: 'الحالة', en: 'Status' }, { key: 'claims', ar: 'الحجوزات', en: 'Claims', type: 'int' }, { key: 'redemptions', ar: 'الاستخدامات', en: 'Redemptions', type: 'int' }, { key: 'created_at', ar: 'تاريخ التسجيل', en: 'Joined', type: 'date' }] },
  merchants: { title: ['التجار', 'Merchants'], rows: () => merchantFinance(),
    cols: [{ key: 'id', ar: '#', en: '#', w: 8 }, { get: r => r.name_ar, ar: 'التاجر', en: 'Merchant', w: 26 }, { key: 'type', ar: 'القسم', en: 'Section' }, { key: 'status', ar: 'الحالة', en: 'Status' }, { key: 'redemptions', ar: 'الاستخدامات', en: 'Redemptions', type: 'int' }, { key: 'gross', ar: 'المبيعات', en: 'Sales', type: 'money' }, { key: 'commission_rate', ar: 'العمولة %', en: 'Rate %', type: 'pct' }, { key: 'commission', ar: 'العمولة', en: 'Commission', type: 'money' }, { key: 'paid', ar: 'المسدَّد', en: 'Paid', type: 'money' }, { key: 'due', ar: 'المستحق', en: 'Due', type: 'money' }] },
  offers: { title: ['العروض', 'Offers'], rows: () => offerStats('1=1').map(o => ({ ...o, merchant: db.prepare('SELECT name_ar FROM merchants WHERE id=?').get(o.merchant_id)?.name_ar, pct: Math.round((1 - o.price / o.old_price) * 1000) / 10 })),
    cols: [{ key: 'slug', ar: 'الرمز', en: 'Code', w: 8 }, { key: 'title_ar', ar: 'العرض', en: 'Offer', w: 34 }, { key: 'merchant', ar: 'التاجر', en: 'Merchant', w: 22 }, { key: 'status', ar: 'الحالة', en: 'Status' }, { key: 'old_price', ar: 'السعر الأصلي', en: 'Original', type: 'money', total: false }, { key: 'price', ar: 'بعد الخصم', en: 'Price', type: 'money', total: false }, { key: 'pct', ar: 'الخصم', en: 'Discount', type: 'pct' }, { key: 'views', ar: 'المشاهدات', en: 'Views', type: 'int' }, { key: 'claims', ar: 'الحجوزات', en: 'Claims', type: 'int' }, { key: 'redemptions', ar: 'الاستخدامات', en: 'Redemptions', type: 'int' }, { key: 'revenue', ar: 'الإيراد', en: 'Revenue', type: 'money' }, { key: 'ends_at', ar: 'ينتهي', en: 'Ends', type: 'date' }] },
  transactions: { title: ['سجل العمليات المالية', 'Financial ledger'], rows: () => ledger({ limit: 20000 }),
    cols: [{ key: 'ref', ar: '#', en: '#', w: 8 }, { key: 'kind', ar: 'النوع', en: 'Type' }, { key: 'created_at', ar: 'التاريخ', en: 'Date', type: 'date', w: 18 }, { get: r => r.name_ar, ar: 'التاجر', en: 'Merchant', w: 24 }, { key: 'offer', ar: 'العرض', en: 'Offer' }, { key: 'gross', ar: 'المبلغ', en: 'Gross', type: 'money' }, { key: 'commission', ar: 'العمولة', en: 'Commission', type: 'money' }, { key: 'net', ar: 'صافي التاجر', en: 'Merchant net', type: 'money' }, { key: 'amount', ar: 'تسوية', en: 'Settlement', type: 'money' }, { key: 'note', ar: 'مرجع', en: 'Reference', w: 22 }] },
  daily: { title: ['التقرير المالي اليومي', 'Daily financial report'], rows: () => { const s = series('daily'); return s.keys.map((k, i) => ({ k, claims: s.claims[i], redemptions: s.redemptions[i], revenue: s.revenue[i], profit: s.profit[i], users: s.newUsers[i] })).reverse() },
    cols: [{ key: 'k', ar: 'اليوم', en: 'Day' }, { key: 'users', ar: 'مستخدمون جدد', en: 'New users', type: 'int' }, { key: 'claims', ar: 'الحجوزات', en: 'Claims', type: 'int' }, { key: 'redemptions', ar: 'الاستخدامات', en: 'Redemptions', type: 'int' }, { key: 'revenue', ar: 'الإيرادات', en: 'Revenue', type: 'money' }, { key: 'profit', ar: 'ربح المنصة', en: 'Platform profit', type: 'money' }] },
  monthly: { title: ['التقرير المالي الشهري', 'Monthly financial report'], rows: () => { const s = series('monthly'); return s.keys.map((k, i) => ({ k, claims: s.claims[i], redemptions: s.redemptions[i], revenue: s.revenue[i], profit: s.profit[i], users: s.newUsers[i] })).reverse() },
    cols: [{ key: 'k', ar: 'الشهر', en: 'Month' }, { key: 'users', ar: 'مستخدمون جدد', en: 'New users', type: 'int' }, { key: 'claims', ar: 'الحجوزات', en: 'Claims', type: 'int' }, { key: 'redemptions', ar: 'الاستخدامات', en: 'Redemptions', type: 'int' }, { key: 'revenue', ar: 'الإيرادات', en: 'Revenue', type: 'money' }, { key: 'profit', ar: 'ربح المنصة', en: 'Platform profit', type: 'money' }] },
}
const EXPORT_PERM = { users: 'users.view', merchants: 'merchants.view', offers: 'offers.view', transactions: 'finance.view', daily: 'finance.view', monthly: 'finance.view' }
r.get('/export/:kind.:fmt', (req, res) => {
  const E = EXPORTS[req.params.kind]; if (!E) return res.status(404).end()
  if (!can(req.user, EXPORT_PERM[req.params.kind])) return res.status(403).json({ error: 'forbidden' })
  const lang = req.query.lang === 'en' ? 'en' : 'ar', title = E.title[lang === 'ar' ? 0 : 1]
  audit(req, 'export', req.params.kind, req.params.fmt)
  if (req.params.fmt === 'xlsx') return sendXlsx(res, { title, columns: E.cols, rows: E.rows(), lang, filename: 'monarch-' + req.params.kind })
  const k = adminKpis()
  const kp = req.params.kind === 'users' ? [] : [{ label: lang === 'ar' ? 'الإيرادات' : 'Revenue', value: k.revenue.toLocaleString('en-US') }, { label: lang === 'ar' ? 'ربح المنصة' : 'Profit', value: k.profit.toLocaleString('en-US') }, { label: lang === 'ar' ? 'الاستخدامات' : 'Redemptions', value: k.redemptions.toLocaleString('en-US') }, { label: lang === 'ar' ? 'التجار النشطون' : 'Active merchants', value: k.activeMerchants }]
  sendPrintable(res, { title, subtitle: 'MONARCH Super Admin', columns: E.cols, rows: E.rows().slice(0, 3000), kpis: kp, lang })
})

export default r
