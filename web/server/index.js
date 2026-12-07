// MONARCH platform server — one API + one database for the customer app, Super Admin and Merchant dashboards.
import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import crypto from 'node:crypto'
import multer from 'multer'
import { fileURLToPath } from 'node:url'
import { db, now, UPLOAD_DIR, getSetting } from './db.js'
import { authenticate, verifyPassword, createSession, destroySession, loginGuard, ipOf, hashPassword, audit, requireRole, MERCHANT_PERMS } from './auth.js'
import publicRoutes from './routes-public.js'
import adminRoutes from './routes-admin.js'
import merchantRoutes from './routes-merchant.js'
import { geoAll } from './lib.js'
import { runMigrations } from './migrate.js'

const here = path.dirname(fileURLToPath(import.meta.url))
if (db.prepare('SELECT COUNT(*) c FROM geo').get().c === 0) { const { seed } = await import('./seed.js'); seed({ clean: process.env.MONARCH_CLEAN === '1' }) }
runMigrations()

const app = express()
app.disable('x-powered-by')
app.set('trust proxy', true)
app.use(express.json({ limit: '1mb' }))
app.use((req, res, next) => { // security headers (iframe-friendly for the preview)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'same-origin')
  res.setHeader('Permissions-Policy', 'camera=(self), geolocation=(self), microphone=()')
  // CSP: only own scripts; images/media may come from uploads, data/blob URIs and HTTPS map tiles
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'")
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains') // HSTS only over HTTPS (behind the TLS proxy)
  next()
})
app.use('/api', authenticate)

// ───────── Auth for dashboards ─────────
const PORTAL_ROLES = { admin: ['super_admin', 'admin'], merchant: ['merchant'] }
app.post('/api/auth/login', (req, res) => {
  const { identifier, password, portal } = req.body || {}
  const id = String(identifier || '').trim().toLowerCase()
  const g = loginGuard(ipOf(req) + ':' + id)
  const log = (u, ok) => db.prepare('INSERT INTO login_log(user_id,identifier,success,ip,ua,created_at) VALUES(?,?,?,?,?,?)').run(u?.id ?? null, id.slice(0, 80), ok ? 1 : 0, ipOf(req), (req.headers['user-agent'] || '').slice(0, 200), now())
  if (g.blocked) return res.status(429).json({ error: 'too_many_attempts' })
  const u = db.prepare('SELECT * FROM users WHERE lower(email)=? OR phone=?').get(id, id)
  const ok = u && verifyPassword(password, u.password_hash) && (PORTAL_ROLES[portal] || []).includes(u.role)
  if (!ok) { g.fail(); log(u, false); return res.status(401).json({ error: 'invalid_credentials' }) }
  if (u.status !== 'active') { log(u, false); return res.status(403).json({ error: 'account_' + u.status }) }
  if (u.role === 'merchant') { const m = db.prepare('SELECT status FROM merchants WHERE id=?').get(u.merchant_id); if (m?.status === 'suspended' || m?.status === 'rejected') { log(u, false); return res.status(403).json({ error: 'store_' + m.status }) } }
  g.ok(); log(u, true)
  res.json({ token: createSession(u, req), user: { id: u.id, name: u.name, email: u.email, role: u.role, is_owner: !!u.is_owner } })
})
app.post('/api/auth/logout', (req, res) => { if (req.token) destroySession(req.token); res.json({ ok: true }) })
app.get('/api/auth/me', (req, res) => {
  if (!req.user || req.user.role === 'customer') return res.status(401).json({ error: 'unauthorized' })
  const u = req.user
  res.json({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, is_owner: !!u.is_owner, permissions: u.perms, merchant_id: u.merchant_id })
})
app.post('/api/auth/password', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'unauthorized' })
  const { current, next } = req.body
  if (!verifyPassword(current, req.user.password_hash)) return res.status(400).json({ error: 'wrong_password' })
  if (!next || String(next).length < 8) return res.status(400).json({ error: 'weak_password' })
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(next), req.user.id)
  audit(req, 'password.change', 'user', req.user.id); res.json({ ok: true })
})
// Merchant self-registration → pending approval by admin
app.post('/api/auth/register-merchant', (req, res) => {
  const b = req.body || {}
  if (getSetting('general', {}).allowRegistration === false) return res.status(403).json({ error: 'registration_closed' })
  if (!b.name_ar || !b.type || !b.email || !b.password || String(b.password).length < 8 || !b.locality_id) return res.status(400).json({ error: 'invalid' })
  if (!['restaurant', 'cafe', 'store', 'tourism'].includes(b.type)) return res.status(400).json({ error: 'invalid' })
  if (db.prepare('SELECT 1 FROM users WHERE lower(email)=? OR (phone IS NOT NULL AND phone=?)').get(String(b.email).toLowerCase(), b.phone || '')) return res.status(409).json({ error: 'exists' })
  const loc = db.prepare("SELECT * FROM geo WHERE id=? AND level='locality'").get(b.locality_id)
  if (!loc) return res.status(400).json({ error: 'locality_invalid' })
  let slug = String(b.name_en || 'store').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'store'
  while (db.prepare('SELECT 1 FROM merchants WHERE slug=?').get(slug)) slug += crypto.randomInt(10)
  const t = now()
  const mid = db.transaction(() => {
    const mid = db.prepare(`INSERT INTO merchants(slug,type,category,sub,name_ar,name_en,phone,email,address_ar,locality_id,lat,lng,hours,logo_text,logo_text_en,logo_color,status,commission_rate,permissions,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?,?)`).run(slug, b.type, b.category || null, b.sub || null, b.name_ar, b.name_en || b.name_ar, b.phone || null, b.email, b.address_ar || null, loc.id, loc.lat, loc.lng, '10:00 – 22:00',
      b.name_ar[0], (b.name_en || 'M')[0], '#2A1458', getSetting('general', {}).defaultCommission || 10, JSON.stringify(MERCHANT_PERMS), t).lastInsertRowid
    db.prepare('INSERT INTO branches(merchant_id,name_ar,name_en,locality_id,address,lat,lng,active,created_at) VALUES(?,?,?,?,?,?,?,1,?)').run(mid, 'الفرع الرئيسي', 'Main branch', loc.id, b.address_ar || null, loc.lat, loc.lng, t)
    db.prepare("INSERT INTO users(role,name,email,phone,password_hash,merchant_id,created_at) VALUES('merchant',?,?,?,?,?,?)").run(b.contact_name || b.name_ar, String(b.email).toLowerCase(), b.phone || null, hashPassword(b.password), mid, t)
    return mid
  })()
  db.prepare('INSERT INTO audit_log(user_id,action,entity,entity_id,details,ip,created_at) VALUES(NULL,?,?,?,?,?,?)').run('merchant.register', 'merchant', String(mid), JSON.stringify({ name: b.name_ar }), ipOf(req), t)
  res.json({ ok: true, status: 'pending' })
})

// Geography for dashboard pickers (full tree incl. disabled nodes for staff)
app.get('/api/geo/all', (req, res) => {
  if (!req.user || req.user.role === 'customer') { // registration form: active nodes only
    return res.json(geoAll().rows.filter(g => g.active).map(g => ({ id: g.id, p: g.parent_id, l: g.level, ar: g.ar, en: g.en, alt: g.alt || '', lat: g.lat, lng: g.lng })))
  }
  res.json(geoAll().rows.map(g => ({ id: g.id, p: g.parent_id, l: g.level, ar: g.ar, en: g.en, alt: g.alt || '', lat: g.lat, lng: g.lng, active: g.active })))
})
app.get('/api/catalog/categories', (req, res) => res.json(db.prepare('SELECT id, section, parent_id, key, ar, en, visible FROM categories ORDER BY sort, id').all()))

// Uploads (images & videos for stores, offers, banners)
const upload = multer({
  storage: multer.diskStorage({ destination: UPLOAD_DIR, filename: (req, f, cb) => cb(null, crypto.randomBytes(10).toString('hex') + path.extname(f.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '')) }),
  limits: { fileSize: 40 * 1024 * 1024 },
  fileFilter: (req, f, cb) => cb(null, /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime))$/.test(f.mimetype)),
})
app.post('/api/upload', requireRole('super_admin', 'admin', 'merchant'), upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'invalid_file' })
  audit(req, 'upload', 'file', req.file.filename, { size: req.file.size, type: req.file.mimetype })
  res.json({ url: '/uploads/' + req.file.filename, type: req.file.mimetype.startsWith('video') ? 'video' : 'image' })
})
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', immutable: true }))

app.use('/api/public', publicRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/merchant', merchantRoutes)
app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }))
app.use((err, req, res, next) => { console.error(err); res.status(err.status || 500).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'file_too_large' : 'server_error' }) })

// Built front-ends: customer app (/), Super Admin (/admin), Merchant (/merchant)
const dist = path.join(here, '..', 'dist')
app.use(express.static(dist, { index: false, maxAge: '1h', setHeaders: (res, p) => { if (p.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache') } }))
const page = f => (req, res) => fs.existsSync(path.join(dist, f)) ? res.sendFile(path.join(dist, f)) : res.status(503).send('Build the front-end first: npm run build')
app.get(['/admin', '/admin/*'], page('admin.html'))
app.get(['/merchant', '/merchant/*'], page('merchant.html'))
app.get('*', page('index.html'))

const PORT = Number(process.env.PORT) || 4173
app.listen(PORT, '0.0.0.0', () => console.log(`MONARCH platform on http://0.0.0.0:${PORT}  (app /, admin /admin, merchant /merchant)`))
