// Versioned, idempotent data migrations. Each runs once per database (recorded in schema_migrations),
// inside a transaction, and only ADDS or CORRECTS data — nothing is deleted.
import { db, now } from './db.js'
import { invalidateGeo } from './lib.js'
import { GEO_ADDITIONS, rifDistricts } from './seed/geo.js'

const MIGRATIONS = [
  {
    id: '2026-11-24-geo-b6-b7',
    note: 'B6 ديرخبية→دير خبية · B7 ضاحية قدسيا (= قدسيا الجديدة) + مدينة عدرا الصناعية',
    up() {
      const rif = db.prepare("SELECT id FROM geo WHERE level='governorate' AND slug='rif-dimashq'").get()
      if (!rif) return
      const inRif = sql => db.prepare(`SELECT l.* FROM geo l JOIN geo s ON s.id=l.parent_id JOIN geo d ON d.id=s.parent_id WHERE d.parent_id=? AND ${sql}`)
      const dk = inRif("l.ar='ديرخبية'").get(rif.id)
      if (dk) db.prepare("UPDATE geo SET ar='دير خبية', alt=? WHERE id=?").run('ديرخبية', dk.id)
      const qj = inRif("l.ar='قدسيا الجديدة'").get(rif.id)
      if (qj) db.prepare("UPDATE geo SET ar='ضاحية قدسيا', en='Dahiyat Qudsaya', lat=33.54028, lng=36.19306, alt=? WHERE id=?").run('قدسيا الجديدة|ضاحية قدسيا السكنية الجديدة|Qudsaya Suburb', qj.id)
      for (const a of GEO_ADDITIONS()) {
        if (inRif('l.ar=?').get(rif.id, a.ar)) continue
        const dist = rifDistricts().find(d => d.key === a.district)
        const sub = dist && db.prepare("SELECT s.id FROM geo s JOIN geo d ON d.id=s.parent_id WHERE d.parent_id=? AND d.level='district' AND d.ar=? AND s.level='subdistrict' AND s.ar=?").get(rif.id, dist.ar, a.sub)
        if (!sub) continue
        const sib = db.prepare('SELECT sort FROM geo WHERE parent_id=? AND ar=?').get(sub.id, a.after)
        db.prepare("INSERT INTO geo(parent_id,level,ar,en,lat,lng,active,sort,alt) VALUES(?, 'locality', ?, ?, ?, ?, 1, ?, ?)").run(sub.id, a.ar, a.en, a.lat, a.lng, sib ? sib.sort : 0, a.alt || null)
      }
    },
  },
  {
    id: '2026-11-24-categories-spec',
    note: 'Categories required by the owner spec: health & beauty, business services; tourism events, camps/rest houses, fitness',
    up() {
      const add = (section, parentKey, key, ar, en) => {
        const pid = parentKey ? db.prepare('SELECT id FROM categories WHERE section=? AND parent_id IS NULL AND key=?').get(section, parentKey)?.id : null
        if (parentKey && !pid) return
        const exists = db.prepare('SELECT 1 FROM categories WHERE section=? AND key=? AND parent_id IS ?').get(section, key, pid ?? null)
        if (exists) return
        const sort = db.prepare('SELECT COALESCE(MAX(sort),-1)+1 n FROM categories WHERE section=? AND parent_id IS ?').get(section, pid ?? null).n
        db.prepare('INSERT INTO categories(section,parent_id,key,ar,en,sort,visible) VALUES(?,?,?,?,?,?,1)').run(section, pid ?? null, key, ar, en, sort)
      }
      add('products', null, 'beauty', 'الصحة والجمال', 'Health & Beauty')
      add('products', null, 'services', 'الخدمات والأنشطة التجارية', 'Services & Business')
      add('tourism', 'activities', 'events', 'الفعاليات والحفلات', 'Events & Concerts')
      add('tourism', 'activities', 'camps', 'المخيمات والاستراحات', 'Camps & Rest Houses')
      add('tourism', 'activities', 'fitness', 'مراكز اللياقة', 'Fitness Centres')
    },
  },
]

export function runMigrations() {
  const done = new Set(db.prepare('SELECT id FROM schema_migrations').all().map(r => r.id))
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue
    db.transaction(() => { m.up(); db.prepare('INSERT INTO schema_migrations(id,applied_at,note) VALUES(?,?,?)').run(m.id, now(), m.note) })()
    console.log('[migrate] applied', m.id)
  }
  invalidateGeo()
}
