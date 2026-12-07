import { geoNorm } from './shared/geonorm'
// Geography helpers over GEO rows: [id, parentId, level, ar, en, lat, lng, slug]
import { GEO } from './data'

let idx = null, idxLen = -1
export function geo() {
  if (!idx || idxLen !== GEO.length) {
    const byId = new Map(), kids = new Map()
    for (const g of GEO) { byId.set(g[0], g); const p = g[1] || 0; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(g) }
    idx = { byId, kids }; idxLen = GEO.length
  }
  return idx
}
export const children = id => geo().kids.get(id || 0) || []
export const node = id => geo().byId.get(id)
export function pathOf(id) { const out = []; let g = node(id); while (g) { out.unshift(g); g = g[1] ? node(g[1]) : null } return out }
export const govSlugOf = id => { const p = pathOf(id); return p[0] ? p[0][7] || 'g' + p[0][0] : null }
export const govBySlug = slug => GEO.find(g => g[2] === 0 && g[7] === slug)
const norm = geoNorm
export function searchGeo(q, limit = 40) {
  const n = norm(q); if (!n) return []
  const out = []
  for (const g of GEO) {
    if (g[2] === 0) continue
    const a = norm(g[3]), e = norm(g[4]), alt = norm(g[8])
    if (a.includes(n) || e.includes(n) || (alt && alt.includes(n))) out.push({ g, score: (a.startsWith(n) || e.startsWith(n) ? 0 : 1) + (g[2] === 3 ? 0 : 0.5) })
  }
  return out.sort((x, y) => x.score - y.score).slice(0, limit).map(x => x.g)
}
export function haversine(a, b, c, d) {
  const R = 6371, toR = x => x * Math.PI / 180
  const dl = toR(c - a), dg = toR(d - b)
  const h = Math.sin(dl / 2) ** 2 + Math.cos(toR(a)) * Math.cos(toR(c)) * Math.sin(dg / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
// Resolve a stored location ({city, area, id}) to a geo id (legacy values had only city + area name)
export function resolveLoc(loc) {
  if (loc && loc.id && node(loc.id)) return loc.id
  const gov = govBySlug(loc?.city || 'damascus')
  if (!gov) return null
  const hit = GEO.find(g => g[2] === 3 && g[3] === loc?.area?.[0] && govSlugOf(g[0]) === gov[7])
  return hit ? hit[0] : gov[0]
}
export const LEVEL_KEYS = ['govLbl', 'distLbl', 'subLbl', 'locLbl']
