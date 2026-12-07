// Exports every table of the legacy SQLite database to JSON (one file per table) for the lossless MySQL import.
// Usage: node export-sqlite.cjs <monarch.db> <outDir>   (requires better-sqlite3)
const path = require('path'), fs = require('fs')
let Database; try { Database = require('better-sqlite3') } catch { Database = require(process.env.BETTER_SQLITE3 || '/home/user/monarch/node_modules/better-sqlite3') }
const [src, out] = process.argv.slice(2)
if (!src || !out) { console.error('usage: node export-sqlite.cjs <db> <outDir>'); process.exit(1) }
const db = new Database(src, { readonly: true, fileMustExist: true })
fs.mkdirSync(out, { recursive: true })
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name)
const manifest = {}
for (const t of tables) {
  const rows = db.prepare(`SELECT * FROM "${t}"`).all()
  fs.writeFileSync(path.join(out, t + '.json'), JSON.stringify(rows))
  manifest[t] = rows.length
}
fs.writeFileSync(path.join(out, '_manifest.json'), JSON.stringify({ source: path.basename(src), exported_at: new Date().toISOString(), counts: manifest }, null, 1))
console.log(manifest)
