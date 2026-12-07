// Builds the full geography tree (governorate → district → subdistrict → locality) as a flat,
// deterministic list. Used by the DB seed AND to generate the client's offline fallback.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))

const GOVS = [
  ['damascus', 'دمشق', 'Damascus', 33.5138, 36.2765],
  ['rif-dimashq', 'ريف دمشق', 'Rif Dimashq', 33.52, 36.5],
  ['aleppo', 'حلب', 'Aleppo', 36.2021, 37.1343],
  ['homs', 'حمص', 'Homs', 34.7324, 36.7137],
  ['hama', 'حماة', 'Hama', 35.1318, 36.7578],
  ['latakia', 'اللاذقية', 'Latakia', 35.5317, 35.7915],
  ['tartus', 'طرطوس', 'Tartus', 34.8890, 35.8866],
  ['idlib', 'إدلب', 'Idlib', 35.9306, 36.6339],
  ['daraa', 'درعا', 'Daraa', 32.6189, 36.1021],
  ['suwayda', 'السويداء', 'As-Suwayda', 32.7090, 36.5695],
  ['quneitra', 'القنيطرة', 'Quneitra', 33.1260, 35.8240],
  ['deir-ez-zor', 'دير الزور', 'Deir ez-Zor', 35.3359, 40.1408],
  ['raqqa', 'الرقة', 'Raqqa', 35.9594, 39.0079],
  ['hasakah', 'الحسكة', 'Al-Hasakah', 36.5024, 40.7477],
]

// Cities that already had areas in the approved prototype (kept so nothing breaks)
const CITY_AREAS = {
  damascus: ['مدينة دمشق', 'Damascus City', [
    ['المالكي', 'Al-Malki', 33.5199, 36.2830], ['أبو رمانة', 'Abu Rummaneh', 33.5158, 36.2870], ['المزة', 'Mezzeh', 33.5000, 36.2500],
    ['كفرسوسة', 'Kafr Sousa', 33.4980, 36.2740], ['الشعلان', 'Shaalan', 33.5160, 36.2920], ['باب توما', 'Bab Touma', 33.5130, 36.3150],
    ['مشروع دمر', 'Dummar Project', 33.5330, 36.2350], ['الميدان', 'Al-Midan', 33.4950, 36.3000], ['ركن الدين', 'Rukn al-Din', 33.5350, 36.3000],
    ['القصاع', 'Al-Qassaa', 33.5170, 36.3170], ['البرامكة', 'Al-Baramkeh', 33.5100, 36.2900], ['المهاجرين', 'Al-Muhajirin', 33.5300, 36.2750],
    ['الصالحية', 'As-Salihiyah', 33.5250, 36.2900], ['القيمرية', 'Al-Qaymariyya', 33.5115, 36.3080], ['الشاغور', 'Al-Shaghour', 33.5050, 36.3100],
    ['برزة', 'Barzeh', 33.5550, 36.3200], ['دمر', 'Dummar', 33.5250, 36.2300], ['باب شرقي', 'Bab Sharqi', 33.5100, 36.3180],
  ]],
  aleppo: ['مدينة حلب', 'Aleppo City', [['العزيزية', 'Al-Aziziyeh', 36.2105, 37.1500], ['الفرقان', 'Al-Furqan', 36.2150, 37.1150], ['الشهباء', 'Al-Shahba', 36.2350, 37.1200]]],
  latakia: ['مدينة اللاذقية', 'Latakia City', [['الشاطئ الأزرق', 'Blue Beach', 35.5800, 35.7550], ['الزراعة', 'Al-Ziraa', 35.5330, 35.8000]]],
  homs: ['مدينة حمص', 'Homs City', [['الإنشاءات', 'Al-Inshaat', 34.7250, 36.7000], ['الغوطة', 'Al-Ghouta', 34.7300, 36.6950]]],
  tartus: ['مدينة طرطوس', 'Tartus City', [['الكورنيش', 'Corniche', 34.8900, 35.8750]]],
}

export function buildGeo() {
  const rows = [] // {id,parent_id,level,ar,en,slug,lat,lng,sort}
  let id = 0
  const add = (parent_id, level, ar, en, lat, lng, slug = null, sort = 0, alt = null) => { rows.push({ id: ++id, parent_id, level, ar, en, slug, lat, lng, sort, alt }); return id }
  const subIds = {} // 'districtKey/subAr' → id (for appended additions)
  const rif = JSON.parse(fs.readFileSync(path.join(here, 'rif-dimashq.json'), 'utf8'))
  GOVS.forEach(([slug, ar, en, lat, lng], gi) => {
    const g = add(null, 'governorate', ar, en, lat, lng, slug, gi)
    if (slug === 'rif-dimashq') {
      rif.districts.forEach((d, di) => {
        const dd = add(g, 'district', d.ar, d.en, d.lat, d.lng, null, di)
        d.subs.forEach((s, si) => {
          const ss = add(dd, 'subdistrict', s.ar, s.en, s.lat, s.lng, null, si)
          subIds[d.key + '/' + s.ar] = ss
          s.locs.forEach((l, li) => add(ss, 'locality', l.ar, l.en, l.lat, l.lng, null, li, l.alt || null))
        })
      })
    } else if (CITY_AREAS[slug]) {
      const [ar2, en2, areas] = CITY_AREAS[slug]
      const dd = add(g, 'district', ar2, en2, lat, lng)
      const ss = add(dd, 'subdistrict', 'المركز', 'Centre', lat, lng)
      areas.forEach(([a, e, la, ln], i) => add(ss, 'locality', a, e, la, ln, null, i))
    }
  })
  // later additions are appended (never inserted) so ids of existing nodes stay stable across DBs
  for (const a of rif.additions || []) {
    const parent = subIds[a.district + '/' + a.sub]; if (!parent) throw new Error('geo addition: unknown parent ' + a.district + '/' + a.sub)
    const sib = rif.districts.find(d => d.key === a.district).subs.find(s => s.ar === a.sub).locs.findIndex(l => l.ar === a.after)
    add(parent, 'locality', a.ar, a.en, a.lat, a.lng, null, Math.max(0, sib), a.alt || null)
  }
  return rows
}
export const rifDistricts = () => JSON.parse(fs.readFileSync(path.join(here, 'rif-dimashq.json'), 'utf8')).districts
export const GEO_ADDITIONS = () => JSON.parse(fs.readFileSync(path.join(here, 'rif-dimashq.json'), 'utf8')).additions || []

// node server/seed/geo.js → writes the compact client fallback
if (process.argv[1] && process.argv[1].endsWith('geo.js')) {
  const LV = { governorate: 0, district: 1, subdistrict: 2, locality: 3 }
  const rows = buildGeo().map(r => [r.id, r.parent_id || 0, LV[r.level], r.ar, r.en, r.lat, r.lng, r.slug || '', r.alt || ''])
  fs.writeFileSync(path.join(here, '../../src/geodata.js'), '// generated by server/seed/geo.js — do not edit\nexport default ' + JSON.stringify(rows) + '\n')
  console.log('geo rows', rows.length, 'localities', rows.filter(r => r[2] === 3).length)
}
