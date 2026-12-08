// Batch 0 regression tests — run against a live server: BASE=http://127.0.0.1:4173 node tests/batch0.test.mjs
import { geoNorm } from '../src/shared/geonorm.js'
const BASE = (process.env.BASE || 'http://127.0.0.1:4173') + '/api'
let pass = 0, fail = 0
const ok = (c, m) => { if (c) { pass++; console.log('  ✔', m) } else { fail++; console.log('  ✘', m) } }
async function call(p, { method = 'GET', body, token } = {}) {
  const r = await fetch(BASE + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined })
  return { status: r.status, data: await r.json().catch(() => ({})) }
}
const login = async (identifier, password, portal) => (await call('/auth/login', { method: 'POST', body: { identifier, password, portal } })).data.token

console.log('B1 — owner protection')
const owner = await login('owner@monarch.app', 'Monarch@2026', 'admin')
for (const body of [{ status: 'disabled' }, { role: 'admin' }, { permissions: [] }]) {
  const r = await call('/admin/staff/1', { method: 'PATCH', body, token: owner })
  ok(r.status === 403 && r.data.error === 'owner_protected', 'owner PATCH ' + Object.keys(body)[0] + ' → 403 owner_protected (got ' + r.status + ')')
}
ok((await call('/admin/staff', { token: owner })).status === 200, 'owner session survives the rejected attempts')
const ops1 = await login('ops@monarch.app', 'Admin@2026', 'admin'), ops2 = await login('ops@monarch.app', 'Admin@2026', 'admin')
ok((await call('/admin/staff/2', { method: 'PATCH', body: { password: 'Temp#Pass2026' }, token: owner })).status === 200, 'owner changes ops password')
ok((await call('/admin/overview', { token: ops1 })).status === 401 && (await call('/admin/overview', { token: ops2 })).status === 401, 'all ops sessions ended after password change')
ok((await call('/admin/staff', { token: owner })).status === 200, 'owner (actor) session not affected')
await call('/admin/staff/2', { method: 'PATCH', body: { password: 'Admin@2026' }, token: owner })
ok(!!(await login('ops@monarch.app', 'Admin@2026', 'admin')), 'ops password restored')

console.log('B2 — real ratings only')
const boot = (await call('/public/bootstrap')).data
const y = boot.vendors.find(v => /yasmin/.test(v.id) || v.slug === 'yasmin') || boot.vendors[0]
const revs = (await call('/public/reviews/' + y.id)).data
const list = Array.isArray(revs) ? revs : revs.reviews || []
ok(y.reviews === list.length, `${y.id}: reviews=${y.reviews} equals real visible reviews (${list.length})`)
const avg = list.length ? Math.round(list.reduce((s, r) => s + r.rating, 0) / list.length * 10) / 10 : 0
ok(y.rating === avg, `${y.id}: rating=${y.rating} equals real average (${avg})`)
ok(boot.vendors.every(v => v.reviews < 1000), 'no vendor shows seeded review counts')

console.log('B9 — atomic redeem under concurrency')
const cust = (await call('/public/session', { method: 'POST', body: { device: 'qa-b0-' + Date.now(), lang: 'ar' } })).data.token
const offer = boot.offers.find(o => /yasmin/.test(o.v)) || boot.offers[0]
const cl = await call('/public/claims', { method: 'POST', body: { offer: offer.id }, token: cust })
const code = cl.data.code
ok(cl.status === 200 && /^MON-/.test(code || ''), 'customer claims coupon ' + code)
const slug = offer.v.replace(/^v-/, '')
const mer = await login(`${slug}@merchant.monarch.app`, 'Merchant@2026', 'merchant')
const branches = (await call('/merchant/branches', { token: mer })).data
const bid = (Array.isArray(branches) ? branches : branches.rows || [])[0]?.id
const rs = await Promise.all(Array.from({ length: 6 }, () => call('/merchant/redeem', { method: 'POST', body: { code, branch_id: bid }, token: mer })))
ok(rs.filter(r => r.status === 200).length === 1, '6 parallel redeems → exactly 1 success (' + rs.map(r => r.status).join(',') + ')')
ok(rs.filter(r => r.status === 409).length === 5, 'the other 5 → 409')

console.log('B4 — cursor pagination of the merchant coupon log')
const p1 = (await call('/merchant/claims?limit=5', { token: mer })).data
const p2 = (await call('/merchant/claims?limit=5&before=' + p1[4].id, { token: mer })).data
ok(p1.length === 5 && p2.length === 5, 'two pages of 5')
ok(p2.every(r => r.id < p1[4].id) && !p2.some(r => p1.find(x => x.id === r.id)), 'page 2 strictly older, no overlap')
ok((await call('/merchant/claims?limit=9999', { token: mer })).data.length <= 200, 'limit capped at 200')

console.log('B5/B6/B7 — geography')
const geo = (await call('/geo/all')).data
const has = ar => geo.find(g => g.ar === ar)
ok(has('دير خبية') && !has('ديرخبية'), 'ديرخبية → دير خبية')
ok(has('ضاحية قدسيا') && !has('قدسيا الجديدة'), 'ضاحية قدسيا present (former قدسيا الجديدة, same node)')
ok(has('مدينة عدرا الصناعية'), 'مدينة عدرا الصناعية added')
ok(has('ضاحية قدسيا').id === 295 && has('دير خبية').id === 29 && has('عدرا').id === 87, 'existing ids unchanged')
const find = q => geo.filter(g => geoNorm(g.ar).includes(geoNorm(q)) || geoNorm(g.alt).includes(geoNorm(q))).map(g => g.ar)
for (const [q, want] of [['كفربطنا', 'كفر بطنا'], ['ديرخبية', 'دير خبية'], ['قدسيا الجديدة', 'ضاحية قدسيا'], ['عدرا الصناعية', 'مدينة عدرا الصناعية'], ['اشرفية الوادي', 'أشرفية الوادي'], ['  كفر   بطنا ', 'كفر بطنا']])
  ok(find(q).includes(want), `search «${q}» → ${want}`)

console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0)
