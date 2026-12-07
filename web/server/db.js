// MONARCH — single unified database shared by the customer app, admin and merchant dashboards.
import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const DATA_DIR = process.env.MONARCH_DATA || path.join(here, 'data')
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads')
export const BACKUP_DIR = path.join(DATA_DIR, 'backups')
for (const d of [DATA_DIR, UPLOAD_DIR, BACKUP_DIR]) fs.mkdirSync(d, { recursive: true })
export const DB_FILE = path.join(DATA_DIR, 'monarch.db')

export const db = new Database(DB_FILE)
db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')
db.pragma('synchronous = NORMAL')

db.exec(`
CREATE TABLE IF NOT EXISTS geo (
  id INTEGER PRIMARY KEY, parent_id INTEGER REFERENCES geo(id) ON DELETE CASCADE,
  level TEXT NOT NULL CHECK(level IN ('governorate','district','subdistrict','locality')),
  ar TEXT NOT NULL, en TEXT NOT NULL, slug TEXT, lat REAL, lng REAL,
  active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS geo_parent ON geo(parent_id);

CREATE TABLE IF NOT EXISTS sections (key TEXT PRIMARY KEY, ar TEXT, en TEXT, sort INTEGER DEFAULT 0, visible INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY, section TEXT NOT NULL REFERENCES sections(key), parent_id INTEGER REFERENCES categories(id) ON DELETE CASCADE,
  key TEXT NOT NULL, ar TEXT NOT NULL, en TEXT NOT NULL, img TEXT, sort INTEGER DEFAULT 0, visible INTEGER DEFAULT 1
);

CREATE TABLE IF NOT EXISTS merchants (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('restaurant','cafe','store','tourism')),
  category TEXT, sub TEXT,
  name_ar TEXT NOT NULL, name_en TEXT NOT NULL, tagline_ar TEXT, tagline_en TEXT, desc_ar TEXT, desc_en TEXT,
  logo_text TEXT, logo_text_en TEXT, logo_color TEXT DEFAULT '#6C2BD9', logo_img TEXT, cover TEXT, gallery TEXT DEFAULT '[]', video TEXT,
  phone TEXT, email TEXT, address_ar TEXT, address_en TEXT, locality_id INTEGER REFERENCES geo(id) ON DELETE SET NULL,
  lat REAL, lng REAL, hours TEXT, socials TEXT DEFAULT '{}', services TEXT DEFAULT '[]',
  nationwide INTEGER DEFAULT 0, operating_areas TEXT DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','suspended','rejected')),
  commission_rate REAL DEFAULT 10, permissions TEXT DEFAULT '{}', rating_seed REAL DEFAULT 0, reviews_seed INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL, approved_at INTEGER
);
CREATE TABLE IF NOT EXISTS branches (
  id INTEGER PRIMARY KEY, merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  name_ar TEXT NOT NULL, name_en TEXT, locality_id INTEGER REFERENCES geo(id) ON DELETE SET NULL, address TEXT,
  lat REAL, lng REAL, hours TEXT, phone TEXT, active INTEGER DEFAULT 1, created_at INTEGER
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('super_admin','admin','merchant','customer')),
  name TEXT, email TEXT UNIQUE, phone TEXT UNIQUE, password_hash TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','banned','disabled')),
  is_owner INTEGER DEFAULT 0, permissions TEXT DEFAULT '[]', merchant_id INTEGER REFERENCES merchants(id) ON DELETE CASCADE,
  locality_id INTEGER REFERENCES geo(id) ON DELETE SET NULL, device_id TEXT UNIQUE, lang TEXT DEFAULT 'ar',
  created_at INTEGER NOT NULL, last_seen_at INTEGER
);
CREATE INDEX IF NOT EXISTS users_role ON users(role);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER, expires_at INTEGER, ip TEXT, ua TEXT);
CREATE TABLE IF NOT EXISTS login_log (id INTEGER PRIMARY KEY, user_id INTEGER, identifier TEXT, success INTEGER, ip TEXT, ua TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS audit_log (id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT, entity TEXT, entity_id TEXT, details TEXT, ip TEXT, created_at INTEGER);
CREATE INDEX IF NOT EXISTS audit_time ON audit_log(created_at);

CREATE TABLE IF NOT EXISTS offers (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id) ON DELETE SET NULL,
  title_ar TEXT NOT NULL, title_en TEXT, desc_ar TEXT, desc_en TEXT, img TEXT, gallery TEXT DEFAULT '[]',
  old_price INTEGER NOT NULL, price INTEGER NOT NULL, terms_ar TEXT DEFAULT '[]', terms_en TEXT DEFAULT '[]',
  starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, max_claims INTEGER,
  featured INTEGER DEFAULT 0, exclusive INTEGER DEFAULT 0, popular INTEGER DEFAULT 0, sold_seed INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('draft','pending','active','paused','rejected')),
  reject_reason TEXT, created_by INTEGER, created_at INTEGER, updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS offers_merchant ON offers(merchant_id);

CREATE TABLE IF NOT EXISTS claims (
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, offer_id INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, merchant_id INTEGER NOT NULL, branch_id INTEGER,
  status TEXT NOT NULL DEFAULT 'claimed' CHECK(status IN ('claimed','redeemed','cancelled')),
  created_at INTEGER NOT NULL, redeemed_at INTEGER, redeemed_by INTEGER
);
CREATE INDEX IF NOT EXISTS claims_time ON claims(created_at);
CREATE INDEX IF NOT EXISTS claims_merchant ON claims(merchant_id);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY, claim_id INTEGER UNIQUE REFERENCES claims(id) ON DELETE SET NULL, merchant_id INTEGER NOT NULL, offer_id INTEGER, user_id INTEGER, branch_id INTEGER,
  gross INTEGER NOT NULL, discount INTEGER NOT NULL, commission_rate REAL NOT NULL, commission INTEGER NOT NULL, merchant_net INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS tx_time ON transactions(created_at);
CREATE TABLE IF NOT EXISTS payouts (id INTEGER PRIMARY KEY, merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE, amount INTEGER NOT NULL, direction TEXT DEFAULT 'merchant_to_platform', method TEXT, reference TEXT, note TEXT, created_by INTEGER, created_at INTEGER);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, type TEXT NOT NULL, user_id INTEGER, offer_id INTEGER, merchant_id INTEGER, banner_id INTEGER, locality_id INTEGER, meta TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS events_type_time ON events(type, created_at);
CREATE INDEX IF NOT EXISTS events_merchant ON events(merchant_id, type);
CREATE INDEX IF NOT EXISTS events_user ON events(user_id);
CREATE TABLE IF NOT EXISTS favorites (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, offer_id INTEGER NOT NULL REFERENCES offers(id) ON DELETE CASCADE, created_at INTEGER, PRIMARY KEY(user_id, offer_id));
CREATE TABLE IF NOT EXISTS reviews (id INTEGER PRIMARY KEY, merchant_id INTEGER NOT NULL REFERENCES merchants(id) ON DELETE CASCADE, user_id INTEGER, rating INTEGER NOT NULL, text TEXT, reply TEXT, replied_at INTEGER, hidden INTEGER DEFAULT 0, created_at INTEGER);

CREATE TABLE IF NOT EXISTS banners (
  id INTEGER PRIMARY KEY, title_ar TEXT, title_en TEXT, sub_ar TEXT, sub_en TEXT, media TEXT, media_type TEXT DEFAULT 'image',
  placement TEXT DEFAULT 'home', link_type TEXT, link_value TEXT, geo_id INTEGER, section TEXT,
  starts_at INTEGER, ends_at INTEGER, sort INTEGER DEFAULT 0, active INTEGER DEFAULT 1, created_at INTEGER
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY, title_ar TEXT, title_en TEXT, body_ar TEXT, body_en TEXT, kind TEXT, target_type TEXT, target_value TEXT,
  offer_id INTEGER, sent_by INTEGER, recipients INTEGER DEFAULT 0, created_at INTEGER
);
CREATE TABLE IF NOT EXISTS notification_reads (notification_id INTEGER, user_id INTEGER, read_at INTEGER, PRIMARY KEY(notification_id, user_id));
CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY, kind TEXT NOT NULL, channel TEXT NOT NULL, from_user_id INTEGER, merchant_id INTEGER, offer_id INTEGER,
  subject TEXT, status TEXT DEFAULT 'open', priority TEXT DEFAULT 'normal', created_at INTEGER, updated_at INTEGER
);
CREATE TABLE IF NOT EXISTS ticket_messages (id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE, user_id INTEGER, author_role TEXT, body TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
`)
// additive schema changes for databases created before them (never drops or rewrites data)
const hasCol = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some(r => r.name === c)
if (!hasCol('geo', 'alt')) db.exec('ALTER TABLE geo ADD COLUMN alt TEXT') // alternative spellings/names used by search
db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at INTEGER NOT NULL, note TEXT)')

export const now = () => Date.now()
export const J = (s, d = null) => { try { return s == null ? d : JSON.parse(s) } catch { return d } }
export const getSetting = (k, d = null) => { const r = db.prepare('SELECT value FROM settings WHERE key=?').get(k); return r ? J(r.value, d) : d }
export const setSetting = (k, v) => db.prepare('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v))
