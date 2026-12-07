import express from 'express'
import { db, now, J } from './db.js'
import { requireRole, audit } from './auth.js'
import { series, merchantKpis, offerStats, merchantFinance, ledger, geoPath, pathLabel, periodStart } from './lib.js'
import { sendXlsx, sendPrintable } from './exporter.js'
import { bustCatalog } from './routes-public.js'
import { validateOffer } from './routes-admin.js'

const r = express.Router()
// Every route is scoped to req.mid = the merchant the logged-in account belongs to. No route accepts a merchant id from the client.
r.use(requireRole('merchant'), (req, res, next) => {
  const m = db.prepare('SELECT * FROM merchants WHERE id=?').get(req.user.merchant_id)
  if (!m) return res.status(403).json({ error: 'no_store' })
  req.mid = m.id; req.store = m; req.mperms = J(m.permissions, {})
  // pending / rejected stores may only read their status & profile
  if (m.status !== 'active' && !(req.method === 'GET' && ['/store', '/me'].includes(req.path)) && !(req.path === '/store' && m.status === 'pending')) return res.status(403).json({ error: 'store_' + m.status })
  next()
})
const own = (table, id, mid) => db.prepare(`SELECT * FROM ${table} WHERE id=? AND merchant_id=?`).get(id, mid)

r.get('/me', (req, res) => res.json({ store: { id: req.store.id, name_ar: req.store.name_ar, name_en: req.store.name_en, status: req.store.status, type: req.store.type, logo_text: req.store.logo_text, logo_color: req.store.logo_color, logo_img: req.store.logo_img }, permissions: req.mperms }))

r.get('/overview', (req, res) => {
  const period = req.query.period || 'daily'
  const from = req.query.range === 'all' ? 0 : periodStart(period)
  const top = offerStats('o.merchant_id=?', req.mid).slice(0, 6)
  const recent = db.prepare(`SELECT c.code, c.status, c.created_at, c.redeemed_at, o.title_ar, o.title_en, u.name FROM claims c JOIN offers o ON o.id=c.offer_id LEFT JOIN users u ON u.id=c.user_id WHERE c.merchant_id=? ORDER BY c.id DESC LIMIT 8`).all(req.mid)
  res.json({ kpis: merchantKpis(req.mid, from), all: merchantKpis(req.mid, 0), series: series(period, { merchantId: req.mid }), top, recent,
    branches: db.prepare(`SELECT b.id, b.name_ar, b.name_en, (SELECT COUNT(*) FROM claims c WHERE c.branch_id=b.id) claims, (SELECT COUNT(*) FROM transactions t WHERE t.branch_id=b.id) redemptions, (SELECT COALESCE(SUM(gross),0) FROM transactions t WHERE t.branch_id=b.id) revenue FROM branches b WHERE b.merchant_id=?`).all(req.mid) })
})

// ───────── Store profile ─────────
const S_FIELDS = ['name_ar', 'name_en', 'tagline_ar', 'tagline_en', 'desc_ar', 'desc_en', 'logo_text', 'logo_text_en', 'logo_color', 'logo_img', 'cover', 'video', 'phone', 'address_ar', 'address_en', 'locality_id', 'lat', 'lng', 'hours']
r.get('/store', (req, res) => {
  const m = { ...req.store }
  for (const k of ['gallery', 'services', 'operating_areas']) m[k] = J(m[k], [])
  m.socials = J(m.socials, {}); m.permissions = req.mperms
  m.path = m.locality_id ? geoPath(m.locality_id).map(g => ({ id: g.id, ar: g.ar, en: g.en, level: g.level })) : []
  res.json(m)
})
r.patch('/store', (req, res) => {
  const b = req.body, sets = [], a = []
  for (const k of S_FIELDS) if (k in b) { sets.push(k + '=?'); a.push(b[k] === '' ? null : b[k]) }
  for (const k of ['gallery', 'services', 'socials']) if (k in b) { sets.push(k + '=?'); a.push(JSON.stringify(b[k])) }
  if (b.locality_id && !db.prepare("SELECT 1 FROM geo WHERE id=? AND level='locality'").get(b.locality_id)) return res.status(400).json({ error: 'locality_invalid' })
  if (sets.length) db.prepare(`UPDATE merchants SET ${sets.join(',')} WHERE id=?`).run(...a, req.mid)
  audit(req, 'store.update', 'merchant', req.mid, { fields: Object.keys(b) }); bustCatalog()
  res.json({ ok: true })
})

// ───────── Branches ─────────
r.get('/branches', (req, res) => {
  res.json(db.prepare(`SELECT b.*, (SELECT COUNT(*) FROM claims c WHERE c.branch_id=b.id) claims, (SELECT COUNT(*) FROM transactions t WHERE t.branch_id=b.id) redemptions,
    (SELECT COALESCE(SUM(gross),0) FROM transactions t WHERE t.branch_id=b.id) revenue, (SELECT COUNT(*) FROM offers o WHERE o.branch_id=b.id) offers FROM branches b WHERE merchant_id=? ORDER BY id`).all(req.mid)
    .map(b => ({ ...b, city: b.locality_id ? pathLabel(b.locality_id) : null })))
})
const B_FIELDS = ['name_ar', 'name_en', 'locality_id', 'address', 'lat', 'lng', 'hours', 'phone', 'active']
r.post('/branches', (req, res) => {
  if (req.mperms.manage_branches === false) return res.status(403).json({ error: 'no_permission' })
  const b = req.body; if (!b.name_ar) return res.status(400).json({ error: 'invalid' })
  const g = b.locality_id ? db.prepare('SELECT * FROM geo WHERE id=?').get(b.locality_id) : null
  const id = db.prepare('INSERT INTO branches(merchant_id,name_ar,name_en,locality_id,address,lat,lng,hours,phone,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,?)')
    .run(req.mid, b.name_ar, b.name_en || null, g?.id || null, b.address || null, b.lat ?? g?.lat ?? null, b.lng ?? g?.lng ?? null, b.hours || null, b.phone || null, now()).lastInsertRowid
  audit(req, 'branch.create', 'branch', id, { name: b.name_ar }); bustCatalog(); res.json({ id })
})
r.patch('/branches/:id', (req, res) => {
  const br = own('branches', req.params.id, req.mid); if (!br) return res.status(404).json({ error: 'not_found' })
  const b = req.body, sets = [], a = []
  for (const k of B_FIELDS) if (k in b) { sets.push(k + '=?'); a.push(k === 'active' ? (b[k] ? 1 : 0) : b[k] === '' ? null : b[k]) }
  if (b.locality_id && !('lat' in b)) { const g = db.prepare('SELECT lat,lng FROM geo WHERE id=?').get(b.locality_id); if (g) { sets.push('lat=?', 'lng=?'); a.push(g.lat, g.lng) } }
  if (sets.length) db.prepare(`UPDATE branches SET ${sets.join(',')} WHERE id=?`).run(...a, br.id)
  audit(req, 'branch.update', 'branch', br.id, { fields: Object.keys(b) }); bustCatalog(); res.json({ ok: true })
})
r.delete('/branches/:id', (req, res) => {
  const br = own('branches', req.params.id, req.mid); if (!br) return res.status(404).json({ error: 'not_found' })
  if (db.prepare('SELECT COUNT(*) c FROM branches WHERE merchant_id=?').get(req.mid).c <= 1) return res.status(409).json({ error: 'last_branch' })
  db.prepare('DELETE FROM branches WHERE id=?').run(br.id); audit(req, 'branch.delete', 'branch', br.id); bustCatalog(); res.json({ ok: true })
})

// ───────── Offers (submitted for admin review) ─────────
r.get('/offers', (req, res) => {
  const t = now()
  const stats = Object.fromEntries(offerStats('o.merchant_id=?', req.mid).map(s => [s.id, s]))
  res.json(db.prepare('SELECT * FROM offers WHERE merchant_id=? ORDER BY updated_at DESC').all(req.mid).map(o => ({ ...o, gallery: J(o.gallery, []), terms_ar: J(o.terms_ar, []), terms_en: J(o.terms_en, []), expired: o.ends_at <= t, live: o.status === 'active' && o.starts_at <= t && o.ends_at > t, views: stats[o.id]?.views || 0, claims: stats[o.id]?.claims || 0, redemptions: stats[o.id]?.redemptions || 0, revenue: stats[o.id]?.revenue || 0 })))
})
const MO_FIELDS = ['title_ar', 'title_en', 'desc_ar', 'desc_en', 'img', 'old_price', 'price', 'starts_at', 'ends_at', 'max_claims', 'branch_id']
r.post('/offers', (req, res) => {
  if (req.mperms.create_offers === false) return res.status(403).json({ error: 'no_permission' })
  const max = Number(req.mperms.max_offers) || 50
  if (db.prepare("SELECT COUNT(*) c FROM offers WHERE merchant_id=? AND status IN ('active','pending','paused') AND ends_at>?").get(req.mid, now()).c >= max) return res.status(409).json({ error: 'offer_limit', max })
  const b = req.body; const err = validateOffer(b); if (err) return res.status(400).json({ error: err })
  if (b.branch_id && !own('branches', b.branch_id, req.mid)) return res.status(400).json({ error: 'branch_invalid' })
  const t = now(), status = b.draft ? 'draft' : req.mperms.auto_publish ? 'active' : 'pending'
  const id = db.prepare(`INSERT INTO offers(slug,merchant_id,branch_id,title_ar,title_en,desc_ar,desc_en,img,gallery,old_price,price,terms_ar,terms_en,starts_at,ends_at,max_claims,status,created_by,created_at,updated_at)
    VALUES('tmp'||?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(t + Math.random(), req.mid, b.branch_id || null, b.title_ar, b.title_en || null, b.desc_ar || null, b.desc_en || null, b.img || null, JSON.stringify(b.gallery || []),
    Math.round(b.old_price), Math.round(b.price), JSON.stringify(b.terms_ar || []), JSON.stringify(b.terms_en || []), Number(b.starts_at) || t, Number(b.ends_at) || t + 14 * 864e5, b.max_claims ? Math.round(b.max_claims) : null, status, req.user.id, t, t).lastInsertRowid
  db.prepare('UPDATE offers SET slug=? WHERE id=?').run('m' + id, id)
  audit(req, 'offer.submit', 'offer', id, { title: b.title_ar, status }); bustCatalog()
  res.json({ id, status })
})
r.patch('/offers/:id', (req, res) => {
  const o = own('offers', req.params.id, req.mid); if (!o) return res.status(404).json({ error: 'not_found' })
  const b = req.body, sets = [], a = []
  const err = validateOffer({ ...o, ...b }, true); if (err) return res.status(400).json({ error: err })
  if (b.branch_id && !own('branches', b.branch_id, req.mid)) return res.status(400).json({ error: 'branch_invalid' })
  const content = MO_FIELDS.some(k => k in b) || 'gallery' in b || 'terms_ar' in b
  for (const k of MO_FIELDS) if (k in b) { sets.push(k + '=?'); a.push(b[k] === '' ? null : b[k]) }
  for (const k of ['gallery', 'terms_ar', 'terms_en']) if (k in b) { sets.push(k + '=?'); a.push(JSON.stringify(b[k] || [])) }
  let status = o.status
  if (b.action === 'pause' && o.status === 'active') status = 'paused'
  else if (b.action === 'resume' && o.status === 'paused') status = 'active'
  else if (b.action === 'submit' && ['draft', 'rejected'].includes(o.status)) status = req.mperms.auto_publish ? 'active' : 'pending'
  // material edits to a live offer go back to review (unless the store is trusted with auto-publish)
  if (content && ['active', 'paused', 'rejected'].includes(o.status) && !req.mperms.auto_publish) status = 'pending'
  sets.push('status=?', 'updated_at=?'); a.push(status, now())
  db.prepare(`UPDATE offers SET ${sets.join(',')} WHERE id=?`).run(...a, o.id)
  audit(req, 'offer.' + (b.action || 'update'), 'offer', o.id, { fields: Object.keys(b), status }); bustCatalog()
  res.json({ ok: true, status })
})
r.delete('/offers/:id', (req, res) => {
  const o = own('offers', req.params.id, req.mid); if (!o) return res.status(404).json({ error: 'not_found' })
  if (db.prepare('SELECT COUNT(*) c FROM claims WHERE offer_id=?').get(o.id).c) return res.status(409).json({ error: 'has_claims' })
  db.prepare('DELETE FROM offers WHERE id=?').run(o.id); audit(req, 'offer.delete', 'offer', o.id); bustCatalog(); res.json({ ok: true })
})

// ───────── Coupon redemption (creates the financial transaction) ─────────
r.get('/claims/:code', (req, res) => {
  const c = db.prepare(`SELECT c.*, o.title_ar, o.title_en, o.price, o.old_price, o.ends_at, u.name, u.phone FROM claims c JOIN offers o ON o.id=c.offer_id LEFT JOIN users u ON u.id=c.user_id WHERE c.code=? AND c.merchant_id=?`).get(String(req.params.code).toUpperCase().trim(), req.mid)
  if (!c) return res.status(404).json({ error: 'not_found' })
  res.json(c)
})
r.post('/redeem', (req, res) => {
  const code = String(req.body.code || '').toUpperCase().trim()
  const c = db.prepare('SELECT * FROM claims WHERE code=?').get(code)
  if (!c || c.merchant_id !== req.mid) return res.status(404).json({ error: 'not_found' })
  if (c.status === 'redeemed') return res.status(409).json({ error: 'already_redeemed', at: c.redeemed_at })
  if (c.status !== 'claimed') return res.status(409).json({ error: 'invalid_status' })
  const o = db.prepare('SELECT * FROM offers WHERE id=?').get(c.offer_id)
  if (o.ends_at + 48 * 3600e3 < now()) return res.status(409).json({ error: 'expired' })
  const branch = req.body.branch_id && own('branches', req.body.branch_id, req.mid) ? Number(req.body.branch_id) : c.branch_id
  const rate = req.store.commission_rate, t = now(), com = Math.round(o.price * rate / 100)
  // B9: the status check and the update are one atomic statement inside the transaction — a concurrent/duplicate redeem changes 0 rows
  const ok = db.transaction(() => {
    const u = db.prepare("UPDATE claims SET status='redeemed', redeemed_at=?, redeemed_by=?, branch_id=? WHERE id=? AND status='claimed'").run(t, req.user.id, branch, c.id)
    if (u.changes !== 1) return false
    db.prepare('INSERT INTO transactions(claim_id,merchant_id,offer_id,user_id,branch_id,gross,discount,commission_rate,commission,merchant_net,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(c.id, req.mid, o.id, c.user_id, branch, o.price, o.old_price - o.price, rate, com, o.price - com, t)
    return true
  })()
  if (!ok) return res.status(409).json({ error: 'already_redeemed' })
  audit(req, 'claim.redeem', 'claim', c.id, { code, gross: o.price })
  res.json({ ok: true, gross: o.price, discount: o.old_price - o.price, commission: com, title: o.title_ar })
})
r.get('/claims', (req, res) => {
  // B4: cursor pagination — ?limit (1-200, default 200) & ?before=<id of the last row>
  const st = req.query.status, limit = Math.min(200, Math.max(1, parseInt(req.query.limit) || 200)), before = parseInt(req.query.before) || 0
  const args = [req.mid]; if (st) args.push(st); if (before) args.push(before)
  res.json(db.prepare(`SELECT c.id, c.code, c.status, c.created_at, c.redeemed_at, o.title_ar, o.title_en, o.price, u.name, b.name_ar branch FROM claims c JOIN offers o ON o.id=c.offer_id LEFT JOIN users u ON u.id=c.user_id LEFT JOIN branches b ON b.id=c.branch_id
    WHERE c.merchant_id=? ${st ? 'AND c.status=?' : ''} ${before ? 'AND c.id<?' : ''} ORDER BY c.id DESC LIMIT ${limit}`).all(...args))
})

// ───────── Reports ─────────
r.get('/reports', (req, res) => {
  const period = req.query.period || 'daily'
  const s = series(period, { merchantId: req.mid })
  const customers = db.prepare(`SELECT u.id, u.name, COUNT(c.id) claims, SUM(c.status='redeemed') redemptions, MAX(c.created_at) last FROM claims c LEFT JOIN users u ON u.id=c.user_id WHERE c.merchant_id=? GROUP BY u.id ORDER BY claims DESC LIMIT 20`).all(req.mid)
  res.json({ series: s, offers: offerStats('o.merchant_id=?', req.mid), customers, finance: merchantFinance(req.mid)[0] })
})
r.get('/export/:kind.:fmt', (req, res) => {
  if (req.mperms.export_reports === false) return res.status(403).json({ error: 'no_permission' })
  const lang = req.query.lang === 'en' ? 'en' : 'ar'
  const name = lang === 'ar' ? req.store.name_ar : req.store.name_en
  let title, cols, rows
  if (req.params.kind === 'offers') {
    title = (lang === 'ar' ? 'أداء العروض — ' : 'Offer performance — ') + name
    rows = offerStats('o.merchant_id=?', req.mid)
    cols = [{ key: 'title_ar', ar: 'العرض', en: 'Offer', w: 34 }, { key: 'status', ar: 'الحالة', en: 'Status' }, { key: 'price', ar: 'السعر', en: 'Price', type: 'money', total: false }, { key: 'views', ar: 'المشاهدات', en: 'Views', type: 'int' }, { key: 'claims', ar: 'الحجوزات', en: 'Claims', type: 'int' }, { key: 'redemptions', ar: 'الاستخدامات', en: 'Redemptions', type: 'int' }, { key: 'revenue', ar: 'الإيراد', en: 'Revenue', type: 'money' }]
  } else if (req.params.kind === 'ledger') {
    title = (lang === 'ar' ? 'كشف الحساب — ' : 'Statement — ') + name
    rows = ledger({ mid: req.mid, limit: 10000 })
    cols = [{ key: 'kind', ar: 'النوع', en: 'Type' }, { key: 'created_at', ar: 'التاريخ', en: 'Date', type: 'date', w: 18 }, { key: 'offer', ar: 'العرض', en: 'Offer' }, { key: 'gross', ar: 'المبلغ', en: 'Gross', type: 'money' }, { key: 'commission', ar: 'العمولة', en: 'Commission', type: 'money' }, { key: 'net', ar: 'الصافي', en: 'Net', type: 'money' }, { key: 'amount', ar: 'تسوية', en: 'Settlement', type: 'money' }, { key: 'note', ar: 'مرجع', en: 'Reference', w: 20 }]
  } else {
    const period = ['daily', 'weekly', 'monthly'].includes(req.params.kind) ? req.params.kind : 'daily'
    const s = series(period, { merchantId: req.mid })
    title = { daily: ['تقرير يومي', 'Daily report'], weekly: ['تقرير أسبوعي', 'Weekly report'], monthly: ['تقرير شهري', 'Monthly report'] }[period][lang === 'ar' ? 0 : 1] + ' — ' + name
    rows = s.keys.map((k, i) => ({ k, sv: s.storeViews[i], ov: s.offerViews[i], claims: s.claims[i], red: s.redemptions[i], revenue: s.revenue[i], discounts: s.discounts[i] })).reverse()
    cols = [{ key: 'k', ar: 'الفترة', en: 'Period' }, { key: 'sv', ar: 'زيارات المتجر', en: 'Store views', type: 'int' }, { key: 'ov', ar: 'مشاهدات العروض', en: 'Offer views', type: 'int' }, { key: 'claims', ar: 'الحجوزات', en: 'Claims', type: 'int' }, { key: 'red', ar: 'الاستخدامات', en: 'Redemptions', type: 'int' }, { key: 'revenue', ar: 'المبيعات', en: 'Sales', type: 'money' }, { key: 'discounts', ar: 'الخصومات الممنوحة', en: 'Discounts given', type: 'money' }]
  }
  audit(req, 'export', req.params.kind, req.params.fmt)
  if (req.params.fmt === 'xlsx') return sendXlsx(res, { title, columns: cols, rows, lang, filename: `monarch-${req.store.slug}-${req.params.kind}` })
  const k = merchantKpis(req.mid)
  sendPrintable(res, { title, subtitle: 'MONARCH Merchant', columns: cols, rows, lang, kpis: [{ label: lang === 'ar' ? 'المبيعات' : 'Sales', value: k.revenue.toLocaleString('en-US') }, { label: lang === 'ar' ? 'الاستخدامات' : 'Redemptions', value: k.redemptions }, { label: lang === 'ar' ? 'الخصومات' : 'Discounts', value: k.discounts.toLocaleString('en-US') }, { label: lang === 'ar' ? 'التقييم' : 'Rating', value: k.rating }] })
})

r.get('/ledger', (req, res) => {
  const limit = Math.min(200, Number(req.query.limit) || 50), offset = Math.max(0, Number(req.query.offset) || 0)
  res.json({ rows: ledger({ mid: req.mid, limit, offset }), finance: merchantFinance(req.mid)[0] })
})

// ───────── Reviews & communication ─────────
r.get('/reviews', (req, res) => res.json(db.prepare('SELECT r.*, u.name FROM reviews r LEFT JOIN users u ON u.id=r.user_id WHERE r.merchant_id=? ORDER BY r.id DESC LIMIT 200').all(req.mid)))
r.post('/reviews/:id/reply', (req, res) => {
  const rv = own('reviews', req.params.id, req.mid); if (!rv) return res.status(404).json({ error: 'not_found' })
  db.prepare('UPDATE reviews SET reply=?, replied_at=? WHERE id=?').run(String(req.body.reply || '').slice(0, 800) || null, now(), rv.id)
  audit(req, 'review.reply', 'review', rv.id); res.json({ ok: true })
})
r.get('/tickets', (req, res) => {
  res.json(db.prepare(`SELECT t.*, u.name from_name, (SELECT COUNT(*) FROM ticket_messages x WHERE x.ticket_id=t.id) msgs FROM tickets t LEFT JOIN users u ON u.id=t.from_user_id
    WHERE (t.channel='merchant' AND t.merchant_id=?) OR (t.channel='admin' AND t.from_user_id IN (SELECT id FROM users WHERE merchant_id=?)) ORDER BY CASE t.status WHEN 'open' THEN 0 ELSE 1 END, t.updated_at DESC`).all(req.mid, req.mid))
})
const ownTicket = (id, mid) => db.prepare(`SELECT * FROM tickets WHERE id=? AND ((channel='merchant' AND merchant_id=?) OR (channel='admin' AND from_user_id IN (SELECT id FROM users WHERE merchant_id=?)))`).get(id, mid, mid)
r.get('/tickets/:id', (req, res) => {
  const t = ownTicket(req.params.id, req.mid); if (!t) return res.status(404).json({ error: 'not_found' })
  res.json({ ticket: t, messages: db.prepare('SELECT x.*, u.name FROM ticket_messages x LEFT JOIN users u ON u.id=x.user_id WHERE ticket_id=? ORDER BY x.id').all(t.id) })
})
r.post('/tickets', (req, res) => {
  const body = String(req.body.body || '').trim(); if (!body) return res.status(400).json({ error: 'empty' })
  const t = now()
  const id = db.prepare("INSERT INTO tickets(kind,channel,from_user_id,merchant_id,subject,status,priority,created_at,updated_at) VALUES(?,'admin',?,?,?,'open',?,?,?)")
    .run(['support', 'complaint', 'report'].includes(req.body.kind) ? req.body.kind : 'support', req.user.id, req.mid, String(req.body.subject || body.slice(0, 60)).slice(0, 140), req.body.kind === 'complaint' ? 'high' : 'normal', t, t).lastInsertRowid
  db.prepare("INSERT INTO ticket_messages(ticket_id,user_id,author_role,body,created_at) VALUES(?,?,'merchant',?,?)").run(id, req.user.id, body, t)
  audit(req, 'ticket.create', 'ticket', id); res.json({ id })
})
r.post('/tickets/:id/messages', (req, res) => {
  const tk = ownTicket(req.params.id, req.mid); if (!tk) return res.status(404).json({ error: 'not_found' })
  const body = String(req.body.body || '').trim(); if (!body) return res.status(400).json({ error: 'empty' })
  db.prepare("INSERT INTO ticket_messages(ticket_id,user_id,author_role,body,created_at) VALUES(?,?,'merchant',?,?)").run(tk.id, req.user.id, body, now())
  db.prepare('UPDATE tickets SET status=?, updated_at=? WHERE id=?').run(tk.channel === 'merchant' ? 'pending' : 'open', now(), tk.id)
  res.json({ ok: true })
})
r.patch('/tickets/:id', (req, res) => {
  const tk = ownTicket(req.params.id, req.mid); if (!tk || tk.channel !== 'merchant') return res.status(404).json({ error: 'not_found' })
  const st = ['open', 'pending', 'closed'].includes(req.body.status) ? req.body.status : 'closed'
  db.prepare('UPDATE tickets SET status=?, updated_at=? WHERE id=?').run(st, now(), tk.id); res.json({ ok: true })
})

export default r
