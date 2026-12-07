// Creates a CLEAN production database — separate from the demo/test database.
// Contains: full geography, sections & categories, platform settings and the owner account. Nothing else:
// no demo merchants, offers, customers, coupons, reviews, banners or analytics.
//
//   MONARCH_DATA=/srv/monarch/data \
//   MONARCH_OWNER_EMAIL=you@yourdomain \
//   MONARCH_OWNER_PASSWORD='a-long-unique-password' \
//   [MONARCH_OWNER_NAME=... MONARCH_OWNER_PHONE=+963...] node server/init-production.mjs
//
// Credentials come only from the environment — never from source code.
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const die = m => { console.error('✘ ' + m); process.exit(1) }
const dir = process.env.MONARCH_DATA
if (!dir) die('MONARCH_DATA (production data directory) is required')
if (path.resolve(dir) === path.resolve(here, 'data')) die('refusing to use the demo/test data directory (server/data) for production')
const email = (process.env.MONARCH_OWNER_EMAIL || '').trim().toLowerCase(), password = process.env.MONARCH_OWNER_PASSWORD || ''
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) die('MONARCH_OWNER_EMAIL is missing or invalid')
if (password.length < 12) die('MONARCH_OWNER_PASSWORD must be at least 12 characters')
if (/monarch\.app$/.test(email) || ['Monarch@2026', 'Admin@2026', 'Merchant@2026'].includes(password)) die('demo credentials are not allowed in production')
if (fs.existsSync(path.join(dir, 'monarch.db'))) die(path.join(dir, 'monarch.db') + ' already exists — production data is never overwritten')
fs.mkdirSync(dir, { recursive: true })

const { seed } = await import('./seed.js')
seed({ production: { owner: { email, password, name: process.env.MONARCH_OWNER_NAME, phone: process.env.MONARCH_OWNER_PHONE } } })
const { runMigrations } = await import('./migrate.js')
runMigrations()
const { db } = await import('./db.js')
const c = q => db.prepare(q).get().c
console.log('✔ production database created at', path.join(dir, 'monarch.db'))
console.log({ geo: c('SELECT COUNT(*) c FROM geo'), categories: c('SELECT COUNT(*) c FROM categories'), users: c('SELECT COUNT(*) c FROM users'), merchants: c('SELECT COUNT(*) c FROM merchants'), offers: c('SELECT COUNT(*) c FROM offers'), claims: c('SELECT COUNT(*) c FROM claims'), reviews: c('SELECT COUNT(*) c FROM reviews'), events: c('SELECT COUNT(*) c FROM events') })
