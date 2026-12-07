// Snapshot of the unified DB for the offline dashboard previews (sessions stripped, vacuumed, gzipped)
import Database from 'better-sqlite3'
import fs from 'node:fs'
import zlib from 'node:zlib'
const src = new Database('server/data/monarch.db')
src.pragma('wal_checkpoint(TRUNCATE)')
const tmp = '/tmp/monarch-preview.db'
fs.rmSync(tmp, { force: true })
await src.backup(tmp)
const d = new Database(tmp)
d.exec("DELETE FROM sessions; DELETE FROM login_log; PRAGMA journal_mode=DELETE;")
d.exec('VACUUM')
d.close()
const gz = zlib.gzipSync(fs.readFileSync(tmp), { level: 9 })
fs.writeFileSync('src/dash/preview/monarch.db.gz', gz)
console.log('raw', fs.statSync(tmp).size, 'gz', gz.length)
