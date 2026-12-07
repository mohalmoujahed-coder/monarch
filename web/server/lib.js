import { db, now, J, getSetting } from './db.js'

// ───────────── Geography helpers ─────────────
let geoCache = null
export const invalidateGeo = () => { geoCache = null }
export function geoAll() {
  if (!geoCache) {
    const rows = db.prepare('SELECT * FROM geo ORDER BY level, sort, id').all()
    const byId = Object.fromEntries(rows.map(r => [r.id, r]))
    geoCache = { rows, byId }
  }
  return geoCache
}
export function geoPath(id) {
  const { byId } = geoAll(); const out = []
  let r = byId[id]
  while (r) { out.unshift(r); r = r.parent_id ? byId[r.parent_id] : null }
  return out
}
export const govOf = id => geoPath(id)[0] || null
export function geoDescendants(id) {
  const { rows } = geoAll(); const set = new Set([Number(id)])
  let grew = true
  while (grew) { grew = false; for (const r of rows) if (r.parent_id && set.has(r.parent_id) && !set.has(r.id)) { set.add(r.id); grew = true } }
  return [...set]
}
export const pathLabel = (id, lang = 'ar') => geoPath(id).map(r => r[lang]).join(' › ')

// ───────────── Catalog (customer-app shape) ─────────────
const TYPE_SECTION = { restaurant: 'restaurants', cafe: 'cafes', store: 'products', tourism: 'tourism' }
export const SECTION_TYPE = { restaurants: 'restaurant', cafes: 'cafe', products: 'store', tourism: 'tourism' }

export function ratingOf(m) {
  const r = db.prepare('SELECT COUNT(*) n, COALESCE(SUM(rating),0) s FROM reviews WHERE merchant_id=? AND hidden=0').get(m.id)
  // B2: only real, visible customer reviews count — seeded/legacy numbers are ignored
  const avg = r.n ? r.s / r.n : 0
  return { rating: Math.round(avg * 10) / 10, reviews: r.n }
}
export function vendorDTO(m) {
  const loc = m.locality_id ? geoAll().byId[m.locality_id] : null
  const gov = m.locality_id ? govOf(m.locality_id) : null
  const gallery = J(m.gallery, [])
  const { rating, reviews } = ratingOf(m)
  const branches = db.prepare('SELECT * FROM branches WHERE merchant_id=? AND active=1 ORDER BY id').all(m.id).map(b => {
    const l = b.locality_id ? geoAll().byId[b.locality_id] : null
    return { id: b.id, name: { ar: b.name_ar, en: b.name_en || b.name_ar }, area: l ? [l.ar, l.en] : null, lat: b.lat, lng: b.lng, hours: b.hours, phone: b.phone }
  })
  return {
    id: m.slug, mid: m.id, type: m.type, cat: m.category, sub: m.sub,
    name: { ar: m.name_ar, en: m.name_en }, img: m.cover || gallery[0] || 'r-fine', gallery: gallery.length ? gallery : (m.cover ? [m.cover] : []),
    rating, reviews, city: m.nationwide ? 'all' : (gov ? gov.slug || 'g' + gov.id : 'all'), area: loc ? [loc.ar, loc.en] : ['—', '—'],
    dist: 1, lat: m.lat ?? loc?.lat, lng: m.lng ?? loc?.lng, loc: m.locality_id,
    logo: [m.logo_text || m.name_ar[0], m.logo_text_en || m.name_en[0], m.logo_color || '#6C2BD9'], logoImg: m.logo_img || null,
    tagline: { ar: m.tagline_ar || '', en: m.tagline_en || '' }, hours: m.hours || '—', phone: m.phone, address: { ar: m.address_ar, en: m.address_en },
    desc: m.desc_ar ? { ar: m.desc_ar, en: m.desc_en || m.desc_ar } : null, services: J(m.services, []), video: m.video || null,
    socials: J(m.socials, {}), branches,
  }
}
export function offerDTO(o, m) {
  const sold = db.prepare('SELECT COUNT(*) c FROM claims WHERE offer_id=?').get(o.id).c
  const tags = []
  if (o.exclusive) tags.push('exclusive')
  if (o.popular) tags.push('popular')
  if (o.featured) tags.push('featured')
  const ta = J(o.terms_ar, []), te = J(o.terms_en, [])
  return {
    id: o.slug, oid: o.id, v: m.slug, title: { ar: o.title_ar, en: o.title_en || o.title_ar }, old: o.old_price, price: o.price,
    endsAt: o.ends_at, startsAt: o.starts_at, img: o.img || m.cover || 'r-fine', tags, sold, gallery: J(o.gallery, []),
    desc: o.desc_ar ? { ar: o.desc_ar, en: o.desc_en || o.desc_ar } : null,
    terms: ta.length ? { ar: ta, en: te.length ? te : ta } : null, max: o.max_claims, left: o.max_claims ? Math.max(0, o.max_claims - sold) : null,
  }
}
export function publicCatalog() {
  const t = now()
  const sections = db.prepare('SELECT * FROM sections ORDER BY sort').all()
  const hiddenTypes = new Set(sections.filter(s => !s.visible).map(s => SECTION_TYPE[s.key]))
  const cats = db.prepare('SELECT * FROM categories ORDER BY sort, id').all()
  const hiddenCat = new Set(cats.filter(c => !c.visible).map(c => SECTION_TYPE[c.section] + ':' + c.key))
  const catList = sec => [['all', 'الكل', 'All'], ...cats.filter(c => c.section === sec && !c.parent_id && c.visible).map(c => [c.key, c.ar, c.en])]
  const tourSubs = {}
  cats.filter(c => c.section === 'tourism' && !c.parent_id).forEach(g => { tourSubs[g.key] = cats.filter(c => c.parent_id === g.id && c.visible).map(c => [c.key, c.ar, c.en]) })
  const activeGeo = new Set(geoAll().rows.filter(r => r.active).map(r => r.id))
  const ms = db.prepare("SELECT * FROM merchants WHERE status='active'").all()
    .filter(m => !hiddenTypes.has(m.type) && !hiddenCat.has(m.type + ':' + m.category) && !(m.sub && hiddenCat.has(m.type + ':' + m.sub)))
    .filter(m => !m.locality_id || geoPath(m.locality_id).every(g => activeGeo.has(g.id)))
  const mById = Object.fromEntries(ms.map(m => [m.id, m]))
  const offers = db.prepare("SELECT * FROM offers WHERE status='active' AND starts_at<=? AND ends_at>? ORDER BY id").all(t, t)
    .filter(o => mById[o.merchant_id]).map(o => offerDTO(o, mById[o.merchant_id])).filter(o => o.left === null || o.left > 0)
  const withOffers = new Set(offers.map(o => o.v))
  const vendors = ms.filter(m => withOffers.has(m.slug)).map(vendorDTO)
  const banners = db.prepare('SELECT * FROM banners WHERE active=1 AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>?) ORDER BY sort, id').all(t, t)
    .map(b => ({ id: b.id, title: { ar: b.title_ar, en: b.title_en || b.title_ar }, sub: { ar: b.sub_ar || '', en: b.sub_en || b.sub_ar || '' }, media: b.media, mediaType: b.media_type, placement: b.placement, link: { type: b.link_type, value: b.link_value }, geo: b.geo_id, section: b.section }))
  const geo = geoAll().rows.filter(r => r.active).map(r => [r.id, r.parent_id || 0, { governorate: 0, district: 1, subdistrict: 2, locality: 3 }[r.level], r.ar, r.en, r.lat, r.lng, r.slug || '', r.alt || ''])
  const st = getSetting('general', {})
  return {
    v: t, sections: sections.map(s => ({ key: s.key, ar: s.ar, en: s.en, visible: !!s.visible })), geo,
    cats: { restaurant: catList('restaurants'), cafe: catList('cafes'), store: catList('products'), tourism: catList('tourism'), tourismSubs: tourSubs },
    vendors, offers, banners, settings: { nearbyRadiusKm: st.nearbyRadiusKm || 25, supportPhone: st.supportPhone, supportEmail: st.supportEmail, maintenance: !!st.maintenance },
  }
}

// ───────────── Analytics (computed from DB event/claim/transaction tables) ─────────────
const TZ = "'+3 hours'" // Asia/Damascus
export const PERIODS = {
  daily: { n: 30, unit: DAYMS(), fmt: '%Y-%m-%d' },
  weekly: { n: 12, unit: 7 * DAYMS(), fmt: '%Y-W%W' },
  monthly: { n: 12, unit: 30.44 * DAYMS(), fmt: '%Y-%m' },
  yearly: { n: 5, unit: 365.25 * DAYMS(), fmt: '%Y' },
}
function DAYMS() { return 864e5 }
const bucketExpr = (col, fmt) => `strftime('${fmt}', ${col}/1000, 'unixepoch', ${TZ})`
function bucketKeys(period) {
  const p = PERIODS[period]; const keys = []
  const d = new Date(Date.now() + 3 * 3600e3) // shift to Damascus wall clock in UTC fields
  const fmtDay = x => x.toISOString().slice(0, 10)
  if (period === 'daily') for (let i = p.n - 1; i >= 0; i--) keys.push(fmtDay(new Date(d - i * 864e5)))
  if (period === 'monthly') for (let i = p.n - 1; i >= 0; i--) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); keys.push(x.toISOString().slice(0, 7)) }
  if (period === 'yearly') for (let i = p.n - 1; i >= 0; i--) keys.push(String(d.getUTCFullYear() - i))
  if (period === 'weekly') {
    const seen = []
    for (let i = p.n * 7 - 1; i >= 0; i--) { const x = new Date(d - i * 864e5); const k = sqliteWeek(x); if (!seen.includes(k)) seen.push(k) }
    keys.push(...seen.slice(-p.n))
  }
  return keys
}
function sqliteWeek(x) { // replicates strftime('%Y-W%W') (Monday-based week number)
  const y = x.getUTCFullYear(); const jan1 = new Date(Date.UTC(y, 0, 1)); const yday = Math.floor((x - jan1) / 864e5)
  const wd = (x.getUTCDay() + 6) % 7; const w = Math.floor((yday + 7 - wd) / 7)
  return `${y}-W${String(w).padStart(2, '0')}`
}
export function periodStart(period) {
  const keys = bucketKeys(period); const k = keys[0]
  if (period === 'daily') return Date.parse(k + 'T00:00:00+03:00')
  if (period === 'monthly') return Date.parse(k + '-01T00:00:00+03:00')
  if (period === 'yearly') return Date.parse(k + '-01-01T00:00:00+03:00')
  return Date.now() - PERIODS.weekly.n * 7 * 864e5
}
export function series(period, { merchantId = null } = {}) {
  const p = PERIODS[period] || PERIODS.daily; period = PERIODS[period] ? period : 'daily'
  const keys = bucketKeys(period), from = periodStart(period) - 7 * 864e5
  const mw = (alias = '') => merchantId ? ` AND ${alias}merchant_id=${Number(merchantId)}` : ''
  const q = (sql) => Object.fromEntries(db.prepare(sql).all(from).map(r => [r.k, r.v]))
  const out = {
    claims: q(`SELECT ${bucketExpr('created_at', p.fmt)} k, COUNT(*) v FROM claims WHERE created_at>=? ${mw()} GROUP BY k`),
    redemptions: q(`SELECT ${bucketExpr('created_at', p.fmt)} k, COUNT(*) v FROM transactions WHERE created_at>=? ${mw()} GROUP BY k`),
    revenue: q(`SELECT ${bucketExpr('created_at', p.fmt)} k, SUM(gross) v FROM transactions WHERE created_at>=? ${mw()} GROUP BY k`),
    profit: q(`SELECT ${bucketExpr('created_at', p.fmt)} k, SUM(commission) v FROM transactions WHERE created_at>=? ${mw()} GROUP BY k`),
    discounts: q(`SELECT ${bucketExpr('created_at', p.fmt)} k, SUM(discount) v FROM transactions WHERE created_at>=? ${mw()} GROUP BY k`),
  }
  if (merchantId) {
    out.storeViews = q(`SELECT ${bucketExpr('created_at', p.fmt)} k, COUNT(*) v FROM events WHERE type='vendor_view' AND created_at>=? ${mw()} GROUP BY k`)
    out.offerViews = q(`SELECT ${bucketExpr('created_at', p.fmt)} k, COUNT(*) v FROM events WHERE type='offer_view' AND created_at>=? ${mw()} GROUP BY k`)
  } else {
    out.newUsers = q(`SELECT ${bucketExpr('created_at', p.fmt)} k, COUNT(*) v FROM users WHERE role='customer' AND created_at>=? GROUP BY k`)
    out.activeUsers = q(`SELECT ${bucketExpr('created_at', p.fmt)} k, COUNT(DISTINCT user_id) v FROM events WHERE created_at>=? GROUP BY k`)
  }
  const res = { period, keys }
  for (const [name, m] of Object.entries(out)) res[name] = keys.map(k => m[k] || 0)
  return res
}
export function adminKpis() {
  const t = now(), dayStart = Date.parse(new Date(t + 3 * 3600e3).toISOString().slice(0, 10) + 'T00:00:00+03:00')
  const one = (sql, ...a) => db.prepare(sql).get(...a)
  const c = (sql, ...a) => Object.values(one(sql, ...a))[0] || 0
  return {
    totalUsers: c("SELECT COUNT(*) FROM users WHERE role='customer'"),
    dau: c('SELECT COUNT(DISTINCT user_id) FROM events WHERE created_at>=?', dayStart),
    mau: c('SELECT COUNT(DISTINCT user_id) FROM events WHERE created_at>=?', t - 30 * 864e5),
    newUsersToday: c("SELECT COUNT(*) FROM users WHERE role='customer' AND created_at>=?", dayStart),
    newUsers30: c("SELECT COUNT(*) FROM users WHERE role='customer' AND created_at>=?", t - 30 * 864e5),
    merchants: c('SELECT COUNT(*) FROM merchants'), activeMerchants: c("SELECT COUNT(*) FROM merchants WHERE status='active'"),
    pendingMerchants: c("SELECT COUNT(*) FROM merchants WHERE status='pending'"),
    publishedOffers: c("SELECT COUNT(*) FROM offers WHERE status='active' AND starts_at<=? AND ends_at>?", t, t),
    expiredOffers: c('SELECT COUNT(*) FROM offers WHERE ends_at<=?', t),
    pendingOffers: c("SELECT COUNT(*) FROM offers WHERE status='pending'"),
    claims: c('SELECT COUNT(*) FROM claims'), redemptions: c('SELECT COUNT(*) FROM transactions'),
    claimsToday: c('SELECT COUNT(*) FROM claims WHERE created_at>=?', dayStart), redemptionsToday: c('SELECT COUNT(*) FROM transactions WHERE created_at>=?', dayStart),
    revenue: c('SELECT COALESCE(SUM(gross),0) FROM transactions'), profit: c('SELECT COALESCE(SUM(commission),0) FROM transactions'),
    discounts: c('SELECT COALESCE(SUM(discount),0) FROM transactions'),
    openTickets: c("SELECT COUNT(*) FROM tickets WHERE channel='admin' AND status!='closed'"),
  }
}
export function topCities(limit = 8) {
  const rows = db.prepare(`SELECT m.locality_id lid, COUNT(c.id) claims FROM claims c JOIN merchants m ON m.id=c.merchant_id GROUP BY m.locality_id`).all()
  const users = db.prepare(`SELECT locality_id lid, COUNT(*) n FROM users WHERE role='customer' AND locality_id IS NOT NULL GROUP BY locality_id`).all()
  const acc = {}
  const add = (lid, k, v) => { if (!lid) return; const g = geoAll().byId[lid]; if (!g) return; acc[lid] = acc[lid] || { id: lid, ar: g.ar, en: g.en, gov: govOf(lid)?.ar, govEn: govOf(lid)?.en, claims: 0, users: 0 }; acc[lid][k] += v }
  rows.forEach(r => add(r.lid, 'claims', r.claims)); users.forEach(r => add(r.lid, 'users', r.n))
  return Object.values(acc).sort((a, b) => b.claims - a.claims || b.users - a.users).slice(0, limit)
}
export function topCategories() {
  const rows = db.prepare(`SELECT m.type, m.category, COUNT(c.id) claims, COALESCE(SUM(t.gross),0) revenue FROM claims c JOIN merchants m ON m.id=c.merchant_id LEFT JOIN transactions t ON t.claim_id=c.id GROUP BY m.type, m.category ORDER BY claims DESC`).all()
  const names = Object.fromEntries(db.prepare('SELECT section, key, ar, en FROM categories').all().map(c => [SECTION_TYPE[c.section] + ':' + c.key, c]))
  return rows.map(r => ({ ...r, ar: names[r.type + ':' + r.category]?.ar || r.category, en: names[r.type + ':' + r.category]?.en || r.category }))
}
export function merchantKpis(mid, from = 0) {
  const c = (sql, ...a) => Object.values(db.prepare(sql).get(...a))[0] || 0
  const m = db.prepare('SELECT * FROM merchants WHERE id=?').get(mid)
  const t = now()
  return {
    storeViews: c("SELECT COUNT(*) FROM events WHERE merchant_id=? AND type='vendor_view' AND created_at>=?", mid, from),
    offerViews: c("SELECT COUNT(*) FROM events WHERE merchant_id=? AND type='offer_view' AND created_at>=?", mid, from),
    claims: c('SELECT COUNT(*) FROM claims WHERE merchant_id=? AND created_at>=?', mid, from),
    redemptions: c('SELECT COUNT(*) FROM transactions WHERE merchant_id=? AND created_at>=?', mid, from),
    revenue: c('SELECT COALESCE(SUM(gross),0) FROM transactions WHERE merchant_id=? AND created_at>=?', mid, from),
    discounts: c('SELECT COALESCE(SUM(discount),0) FROM transactions WHERE merchant_id=? AND created_at>=?', mid, from),
    commission: c('SELECT COALESCE(SUM(commission),0) FROM transactions WHERE merchant_id=? AND created_at>=?', mid, from),
    customers: c('SELECT COUNT(DISTINCT user_id) FROM claims WHERE merchant_id=? AND created_at>=?', mid, from),
    activeOffers: c("SELECT COUNT(*) FROM offers WHERE merchant_id=? AND status='active' AND starts_at<=? AND ends_at>?", mid, t, t),
    pendingOffers: c("SELECT COUNT(*) FROM offers WHERE merchant_id=? AND status='pending'", mid),
    ...ratingOf(m),
  }
}
export function offerStats(where = '1=1', ...args) {
  return db.prepare(`SELECT o.id, o.slug, o.title_ar, o.title_en, o.price, o.old_price, o.status, o.ends_at, o.merchant_id,
    (SELECT COUNT(*) FROM events e WHERE e.offer_id=o.id AND e.type='offer_view') views,
    (SELECT COUNT(*) FROM claims c WHERE c.offer_id=o.id) claims,
    (SELECT COUNT(*) FROM transactions t WHERE t.offer_id=o.id) redemptions,
    (SELECT COALESCE(SUM(gross),0) FROM transactions t WHERE t.offer_id=o.id) revenue
    FROM offers o WHERE ${where} ORDER BY claims DESC`).all(...args)
}
export function merchantFinance(mid = null) {
  const w = mid ? 'WHERE m.id=' + Number(mid) : ''
  return db.prepare(`SELECT m.id, m.slug, m.name_ar, m.name_en, m.type, m.commission_rate, m.status,
    COALESCE((SELECT SUM(gross) FROM transactions t WHERE t.merchant_id=m.id),0) gross,
    COALESCE((SELECT SUM(commission) FROM transactions t WHERE t.merchant_id=m.id),0) commission,
    COALESCE((SELECT SUM(merchant_net) FROM transactions t WHERE t.merchant_id=m.id),0) net,
    COALESCE((SELECT COUNT(*) FROM transactions t WHERE t.merchant_id=m.id),0) redemptions,
    COALESCE((SELECT SUM(amount) FROM payouts p WHERE p.merchant_id=m.id AND direction='merchant_to_platform'),0) paid,
    COALESCE((SELECT SUM(amount) FROM payouts p WHERE p.merchant_id=m.id AND direction='platform_to_merchant'),0) refunded
    FROM merchants m ${w} ORDER BY gross DESC`).all().map(r => ({ ...r, due: r.commission - r.paid + r.refunded }))
}
export function ledger({ mid = null, limit = 200, offset = 0 } = {}) {
  const w1 = mid ? 'WHERE t.merchant_id=' + Number(mid) : '', w2 = mid ? 'WHERE p.merchant_id=' + Number(mid) : ''
  return db.prepare(`SELECT * FROM (
    SELECT 'redemption' kind, t.id ref, t.created_at, t.merchant_id, m.name_ar, m.name_en, t.gross, t.commission, t.merchant_net net, NULL amount, o.slug offer, c.code note
      FROM transactions t JOIN merchants m ON m.id=t.merchant_id LEFT JOIN offers o ON o.id=t.offer_id LEFT JOIN claims c ON c.id=t.claim_id ${w1}
    UNION ALL
    SELECT 'payout' kind, p.id ref, p.created_at, p.merchant_id, m.name_ar, m.name_en, NULL, NULL, NULL, CASE WHEN p.direction='merchant_to_platform' THEN p.amount ELSE -p.amount END, p.method, COALESCE(p.reference,'') || ' ' || COALESCE(p.note,'')
      FROM payouts p JOIN merchants m ON m.id=p.merchant_id ${w2}
  ) ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(limit, offset)
}
