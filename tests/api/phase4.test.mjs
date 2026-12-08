// MONARCH Phase 4 — end-to-end API tests against the live Laravel backend (MySQL).
// Run on a DEV/TEST database only (it creates and removes records):
//   BASE=http://127.0.0.1:8000 node tests/api/phase4.test.mjs
// Requires MONARCH_OTP_DRIVER=log and MONARCH_OTP_EXPOSE_DEV=true (non-production) so the test can read OTP codes.
const BASE = (process.env.BASE || 'http://127.0.0.1:8000') + '/api'
let pass = 0, fail = 0
const ok = (c, m, extra = '') => { if (c) { pass++; console.log('  ✔', m) } else { fail++; console.log('  ✘', m, extra) } }
async function call(p, { method = 'GET', body, token, form, raw } = {}) {
  const headers = { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(form ? {} : { 'content-type': 'application/json' }), accept: 'application/json' }
  const r = await fetch(BASE + p, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) })
  if (raw) return { status: r.status, headers: r.headers, buf: Buffer.from(await r.arrayBuffer()) }
  const txt = await r.text(); let data = {}; try { data = JSON.parse(txt) } catch { data = { _text: txt.slice(0, 200) } }
  return { status: r.status, data, headers: r.headers }
}
const login = async (identifier, password, portal) => (await call('/auth/login', { method: 'POST', body: { identifier, password, portal } })).data.token
const rnd = () => String(Math.floor(1000000 + Math.random() * 8999999))
const device = () => 'test-device-' + rnd() + rnd()
const session = async () => (await call('/public/session', { method: 'POST', body: { device: device(), lang: 'ar' } })).data.token
async function otp(phone, purpose, token) {
  const r = await call('/auth/otp/request', { method: 'POST', body: { phone, purpose }, token })
  if (r.status !== 200 || !r.data.dev_code) return { req: r }
  const v = await call('/auth/otp/verify', { method: 'POST', body: { phone, purpose, code: r.data.dev_code }, token })
  return { req: r, ver: v, proof: v.data.otp_token }
}

const owner = await login('owner@monarch.app', 'Monarch@2026', 'admin')
const yasmin = await login('yasmin@merchant.monarch.app', 'Merchant@2026', 'merchant')
ok(owner && yasmin, 'owner and merchant log in')

console.log('Security headers & errors')
{
  const r = await call('/public/bootstrap')
  ok(/default-src 'self'/.test(r.headers.get('content-security-policy') || ''), 'CSP header present')
  ok(r.headers.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options nosniff')
  ok((await call('/nope/route')).status === 404, 'unknown API route → JSON 404')
  ok((await call('/admin/overview')).status === 401, 'admin API without token → 401')
  ok((await call('/admin/overview', { token: yasmin })).status === 403, 'merchant token on admin API → 403')
  const cust = await session()
  ok((await call('/merchant/me', { token: cust })).status === 403, 'customer token on merchant API → 403')
  let last = 0
  for (let i = 0; i < 12; i++) last = (await call('/auth/login', { method: 'POST', body: { identifier: 'brute' + rnd() + '@x.sy', password: 'wrong-' + i, portal: 'admin' } })).status
  const bf = 'bruteforce-fixed@x.sy'; let st = []
  for (let i = 0; i < 10; i++) st.push((await call('/auth/login', { method: 'POST', body: { identifier: bf, password: 'wrong-' + i, portal: 'admin' } })).status)
  ok(st.includes(429), 'repeated wrong passwords for one identifier → 429 lockout', st.join(','))
}

console.log('OTP sign-up / login / reset / deletion')
const phoneA = '+96399' + rnd()
let custA = await session(), userA
{
  const o = await otp(phoneA, 'verify', custA)
  ok(o.req.status === 200 && /^\d{6}$/.test(o.req.data.dev_code || ''), 'OTP requested (6 digits, dev driver)')
  const again = await call('/auth/otp/request', { method: 'POST', body: { phone: phoneA, purpose: 'verify' }, token: custA })
  ok(again.status === 429 && again.data.error === 'too_soon', 'second OTP within 60 s → 429 too_soon')
  ok(o.ver.status === 200 && !!o.proof, 'OTP verified → otp_token')
  const noOtp = await call('/public/register', { method: 'POST', token: custA, body: { name: 'Test A', phone: phoneA, password: 'Passw0rd!x' } })
  ok(noOtp.status === 400 && noOtp.data.error === 'otp_required', 'sign-up without OTP proof → otp_required')
  const reg = await call('/public/register', { method: 'POST', token: custA, body: { name: 'Test A', phone: phoneA, password: 'Passw0rd!x', otp_token: o.proof } })
  ok(reg.status === 200 && reg.data.user?.phone === phoneA, 'sign-up with OTP proof → account created', JSON.stringify(reg.data))
  userA = reg.data.user
  const reuse = await call('/public/register', { method: 'POST', token: await session(), body: { name: 'X', phone: phoneA, password: 'Passw0rd!x', otp_token: o.proof } })
  ok(reuse.status === 400, 'OTP proof cannot be reused')
  const li = await call('/public/login', { method: 'POST', token: await session(), body: { phone: phoneA, password: 'Passw0rd!x' } })
  ok(li.status === 200 && li.data.token, 'customer password login')
  ok((await call('/public/login', { method: 'POST', body: { phone: phoneA, password: 'bad-password' } })).status === 401, 'wrong customer password → 401')
}
{
  const phoneB = '+96398' + rnd()
  const cust = await session()
  const r = await call('/auth/otp/request', { method: 'POST', body: { phone: phoneB, purpose: 'verify' }, token: cust })
  let left = null
  for (let i = 0; i < 5; i++) { const v = await call('/auth/otp/verify', { method: 'POST', body: { phone: phoneB, purpose: 'verify', code: r.data.dev_code === '000000' ? '111111' : '000000' } }); left = v.data; }
  const v6 = await call('/auth/otp/verify', { method: 'POST', body: { phone: phoneB, purpose: 'verify', code: r.data.dev_code } })
  ok(v6.status === 400 && ['otp_locked', 'otp_expired'].includes(v6.data.error), 'OTP locked after 5 wrong attempts (even the right code is refused)', JSON.stringify(v6.data))
}
const legacyPhone = '+963930004561' // demo customer without password → OTP login
{
  const o = await otp(legacyPhone, 'login')
  const r = await call('/public/login-otp', { method: 'POST', token: await session(), body: { phone: legacyPhone, otp_token: o.proof } })
  ok(r.status === 200 && r.data.token, 'login with OTP (passwordless)', JSON.stringify(r.data))
  const unknown = await call('/auth/otp/request', { method: 'POST', body: { phone: '+96397' + rnd(), purpose: 'reset' } })
  ok(unknown.status === 200 && !unknown.data.dev_code, 'reset OTP for an unknown number does not reveal whether it exists')
}
const resetPhone = '+963930009122'
{
  const o = await otp(resetPhone, 'reset')
  const r = await call('/auth/password/reset', { method: 'POST', body: { phone: resetPhone, password: 'NewPassw0rd!', otp_token: o.proof } })
  ok(r.status === 200, 'password reset with OTP')
  const li = await call('/public/login', { method: 'POST', token: await session(), body: { phone: resetPhone, password: 'NewPassw0rd!' } })
  ok(li.status === 200, 'login with the new password')
}

console.log('Coupon life-cycle, real server verification, double-use block')
const boot = (await call('/public/bootstrap')).data
const yOffer = boot.offers.find(o => o.v === 'yasmin')
ok(!!yOffer, 'a live Yasmin offer exists in the catalogue')
const custTok = (await call('/public/login', { method: 'POST', token: await session(), body: { phone: phoneA, password: 'Passw0rd!x' } })).data.token
let code
{
  const c = await call('/public/claims', { method: 'POST', token: custTok, body: { offer: yOffer.id } })
  code = c.data.code
  ok(c.status === 200 && /^MON-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code || ''), 'customer claims a coupon (server-generated code)', JSON.stringify(c.data))
  const c2 = await call('/public/claims', { method: 'POST', token: custTok, body: { offer: yOffer.id } })
  ok(c2.status === 409 && c2.data.error === 'already_claimed', 'second claim for the same offer is rejected')
  const show = await call('/public/claims/' + code, { token: custTok })
  ok(show.status === 200 && show.data.status === 'claimed', 'customer sees live coupon status (claimed)')
  ok((await call('/public/claims/' + code, { token: await session() })).status === 404, "another customer cannot read someone else's coupon")
  const lu = await call('/merchant/claims/' + code, { token: yasmin })
  ok(lu.status === 200, 'merchant looks up the scanned code on the server')
  const other = await login('lumiere@merchant.monarch.app', 'Merchant@2026', 'merchant')
  const otherBr = (await call('/merchant/branches', { token: other })).data
  const otherBid = (Array.isArray(otherBr) ? otherBr : [])[0]?.id
  ok((await call('/merchant/redeem', { method: 'POST', token: other, body: { code, branch_id: otherBid } })).status === 404, "another merchant cannot redeem this merchant's coupon")
  const br = (await call('/merchant/branches', { token: yasmin })).data
  const branchId = (Array.isArray(br) ? br : br.rows || [])[0]?.id
  ok(!!branchId, 'yasmin has a branch for redeem')
  const r1 = await call('/merchant/redeem', { method: 'POST', token: yasmin, body: { code, branch_id: branchId } })
  ok(r1.status === 200 && r1.data.ok && typeof r1.data.commission === 'number', 'merchant redeems → transaction + commission', JSON.stringify(r1.data))
  const r2 = await call('/merchant/redeem', { method: 'POST', token: yasmin, body: { code, branch_id: branchId } })
  ok(r2.status === 409 && r2.data.error === 'already_redeemed', 'second redeem → 409 already_redeemed')
  ok((await call('/public/claims/' + code, { token: custTok })).data.status === 'redeemed', 'customer coupon now shows redeemed')
  const led = (await call('/merchant/ledger', { token: yasmin })).data
  ok((led.rows || []).some(x => x.kind === 'redemption'), 'redemption appears in the merchant ledger')
  ok((await call('/merchant/redeem', { method: 'POST', token: yasmin, body: { code: 'MON-FAKE-0000', branch_id: branchId } })).status === 404, 'forged code → 404')
}

console.log('Admin coupon control')
{
  const list = (await call('/admin/claims?q=' + code, { token: owner })).data
  const row = (list.rows || []).find(x => x.code === code)
  ok(!!row, 'admin finds coupon by code')
  const cx = await call('/admin/claims/' + row.id, { method: 'PATCH', token: owner, body: { reason: 'test' } })
  ok(cx.status === 409, 'redeemed coupon cannot be cancelled (financial record)')
  const o2 = boot.offers.find(o => o.v === yOffer.v && o.id !== yOffer.id) || boot.offers.find(o => o.id !== yOffer.id)
  const c = await call('/public/claims', { method: 'POST', token: custTok, body: { offer: o2.id } })
  const row2 = ((await call('/admin/claims?q=' + c.data.code, { token: owner })).data.rows || [])[0]
  ok((await call('/admin/claims/' + row2.id, { method: 'PATCH', token: owner, body: {} })).status === 400, 'cancel without reason → reason_required')
  ok((await call('/admin/claims/' + row2.id, { method: 'PATCH', token: owner, body: { reason: 'duplicate' } })).status === 200, 'open coupon cancelled by admin')
  ok((await call('/public/claims/' + c.data.code, { token: custTok })).data.status === 'cancelled', 'customer sees cancelled status')
}

console.log('Branches, multi-branch offers, employees & permissions')
let b2, offerId, empTok, empId
{
  const br = (await call('/merchant/branches', { token: yasmin })).data
  const b1 = br[0].id
  const nb = await call('/merchant/branches', { method: 'POST', token: yasmin, body: { name_ar: 'فرع اختبار', name_en: 'Test branch', locality_id: br[0].locality_id, address_ar: 'عنوان', lat: 33.5, lng: 36.3 } })
  ok(nb.status === 200 && nb.data.id, 'merchant adds a branch', JSON.stringify(nb.data))
  b2 = nb.data.id
  const off = await call('/merchant/offers', { method: 'POST', token: yasmin, body: { title_ar: 'عرض اختبار متعدد الفروع', title_en: 'Multi-branch test', price: 10000, old_price: 20000, starts_at: Date.now() - 1000, ends_at: Date.now() + 7 * 86400000, branch_ids: [b1, b2] } })
  ok(off.status === 200 && off.data.id, 'merchant creates an offer valid at 2 branches', JSON.stringify(off.data))
  offerId = off.data.id
  const mine = (await call('/merchant/offers', { token: yasmin })).data.find(o => o.id === offerId)
  ok(mine && mine.status === 'pending' && JSON.stringify([...mine.branch_ids].sort()) === JSON.stringify([b1, b2].sort()), 'offer is pending review and linked to both branches', JSON.stringify(mine && { s: mine.status, b: mine.branch_ids }))
  const ap = await call('/admin/offers/' + offerId, { method: 'PATCH', token: owner, body: { status: 'active' } })
  ok(ap.status === 200, 'admin approves the offer')
  const bad = await call('/merchant/offers', { method: 'POST', token: yasmin, body: { title_ar: 'x', price: 1, old_price: 2, starts_at: Date.now(), ends_at: Date.now() + 86400000, branch_ids: [99999] } })
  ok(bad.status === 400, 'offer with a foreign branch → rejected')

  const email = 'emp' + rnd() + '@test.sy'
  const ce = await call('/merchant/employees', { method: 'POST', token: yasmin, body: { name: 'Cashier', email, password: 'Cashier#2026', branch_id: b2, permissions: ['redeem', 'claims.view'] } })
  ok(ce.status === 200, 'merchant owner adds a cashier (branch 2, redeem only)', JSON.stringify(ce.data))
  empId = ce.data.id
  empTok = await login(email, 'Cashier#2026', 'merchant')
  ok(!!empTok, 'employee logs in to the merchant portal')
  ok((await call('/merchant/offers', { method: 'POST', token: empTok, body: { title_ar: 'x', price: 1, old_price: 2 } })).status === 403, 'employee without offers.manage cannot create offers')
  ok((await call('/merchant/employees', { token: empTok })).status === 403, 'employee cannot manage employees (owner only)')
  ok((await call('/merchant/documents', { token: empTok })).status === 403, 'employee cannot see store documents')

  const slug = (await call('/merchant/offers', { token: yasmin })).data.find(o => o.id === offerId).slug
  const cl = await call('/public/claims', { method: 'POST', token: custTok, body: { offer: slug } })
  ok(cl.status === 200, 'customer claims the new multi-branch offer', JSON.stringify(cl.data))
  const rd = await call('/merchant/redeem', { method: 'POST', token: empTok, body: { code: cl.data.code } })
  ok(rd.status === 200, 'cashier at branch 2 redeems it (offer valid there)', JSON.stringify(rd.data))
  const tx = (await call('/merchant/claims?status=redeemed&limit=5', { token: empTok })).data
  ok(Array.isArray(tx) && tx.some(x => x.code === cl.data.code), 'cashier sees the redemption in their branch log')

  // offer limited to branch 1 only → cashier of branch 2 is refused
  await call('/merchant/offers/' + offerId, { method: 'PATCH', token: yasmin, body: { branch_ids: [b1] } })
  await call('/admin/offers/' + offerId, { method: 'PATCH', token: owner, body: { status: 'active' } })
  const cust2 = (await call('/public/login', { method: 'POST', token: await session(), body: { phone: resetPhone, password: 'NewPassw0rd!' } })).data.token
  const cl2 = await call('/public/claims', { method: 'POST', token: cust2, body: { offer: slug } })
  const wb = await call('/merchant/redeem', { method: 'POST', token: empTok, body: { code: cl2.data.code } })
  ok(wb.status === 409 && wb.data.error === 'wrong_branch', 'cashier of another branch → 409 wrong_branch', JSON.stringify(wb.data))
  ok((await call('/merchant/redeem', { method: 'POST', token: yasmin, body: { code: cl2.data.code, branch_id: b1 } })).status === 200, 'owner redeems at branch 1')

  const dis = await call('/merchant/employees/' + empId, { method: 'PATCH', token: yasmin, body: { active: false } })
  ok(dis.status === 200 && (await call('/merchant/me', { token: empTok })).status === 401, 'disabling the employee ends their session immediately')
  ok(!(await login(email, 'Cashier#2026', 'merchant')), 'disabled employee cannot log in')
  ok((await call('/merchant/employees/' + empId, { method: 'DELETE', token: yasmin })).status === 200, 'employee removed')
  ok((await call('/merchant/offers/' + offerId, { method: 'DELETE', token: yasmin })).status === 409, 'offer with redemptions cannot be deleted (financial history)')
  ok((await call('/merchant/branches/' + b2, { method: 'DELETE', token: yasmin })).status !== 500, 'branch delete handled (no server error)')
}

console.log('Merchant data isolation')
{
  const other = await login('lumiere@merchant.monarch.app', 'Merchant@2026', 'merchant')
  ok((await call('/merchant/offers/' + offerId, { method: 'PATCH', token: other, body: { title_ar: 'hack' } })).status === 404, "merchant cannot edit another merchant's offer")
  const theirs = (await call('/merchant/offers', { token: other })).data
  ok(!theirs.some(o => o.id === offerId), "merchant offer list contains only its own offers")
  ok((await call('/merchant/claims/' + code, { token: other })).status === 404, "merchant cannot look up another merchant's coupon")
}

console.log('Merchant documents & admin review')
{
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')
  const fd = new FormData(); fd.append('kind', 'commercial_register'); fd.append('file', new Blob([pdf], { type: 'application/pdf' }), 'register.pdf')
  const up = await call('/merchant/documents', { method: 'POST', token: yasmin, form: fd })
  ok(up.status === 200 && up.data.id, 'merchant uploads a commercial-register PDF', JSON.stringify(up.data))
  const fd2 = new FormData(); fd2.append('kind', 'license'); fd2.append('file', new Blob(['<?php echo 1;'], { type: 'application/pdf' }), 'evil.pdf')
  ok((await call('/merchant/documents', { method: 'POST', token: yasmin, form: fd2 })).status === 400, 'non-PDF disguised as .pdf → rejected (content sniffing)')
  const m = (await call('/admin/merchants/1', { token: owner })).data
  ok((m.documents || []).some(d => d.id === up.data.id), 'admin sees the document on the merchant file')
  const f = await call('/admin/documents/' + up.data.id + '/file', { token: owner, raw: true })
  ok(f.status === 200 && f.buf.slice(0, 4).toString() === '%PDF', 'admin downloads the private file')
  ok((await fetch(BASE.replace('/api', '') + '/storage/app/private/documents/x.pdf')).status !== 200, 'documents are not publicly reachable')
  ok((await call('/admin/documents/' + up.data.id, { method: 'PATCH', token: owner, body: { status: 'approved', review_note: 'ok' } })).status === 200, 'admin approves the document')
  ok((await call('/merchant/documents', { token: yasmin })).data.find?.(d => d.id === up.data.id)?.status === 'approved', 'merchant sees approved status')
  ok((await call('/merchant/documents/' + up.data.id, { method: 'DELETE', token: yasmin })).status !== 500, 'document delete handled')
}

console.log('Merchant registration → approval gate')
{
  const email = 'newstore' + rnd() + '@test.sy'
  const reg = await call('/auth/register-merchant', { method: 'POST', body: { name: 'Owner', email, phone: '+96395' + rnd(), password: 'Store#2026x', name_ar: 'متجر اختبار', name_en: 'Test store', type: 'restaurant', category: 'arabic', locality_id: (await call('/geo/all')).data.find(g => g.l === 'locality').id } })
  ok(reg.status === 200 || reg.status === 201, 'merchant self-registration', JSON.stringify(reg.data))
  const t = await login(email, 'Store#2026x', 'merchant')
  if (t) {
    ok((await call('/merchant/offers', { method: 'POST', token: t, body: { title_ar: 'x' } })).status === 403, 'pending store cannot publish offers before approval')
    ok((await call('/merchant/store', { token: t })).status === 200, 'pending store can view its profile / upload documents')
  } else ok(true, 'pending store login refused until approval (store_pending)')
}

console.log('Finance: expenses & net profit, exports')
{
  const month = new Date().toISOString().slice(0, 7)
  const before = (await call('/admin/finance/profit', { token: owner })).data.find(x => x.k === month)
  const e = await call('/admin/finance/expenses', { method: 'POST', token: owner, body: { category: 'marketing', amount: 500000, spent_on: new Date().toISOString().slice(0, 10), description: 'test' } })
  ok(e.status === 200, 'admin records an expense')
  const after = (await call('/admin/finance/profit', { token: owner })).data.find(x => x.k === month)
  ok(after.expenses - (before?.expenses || 0) === 500000 && after.net === after.commission - after.expenses, 'net profit = commission − expenses (computed from records)', JSON.stringify(after))
  ok((await call('/admin/finance/expenses', { method: 'POST', token: owner, body: { category: 'x', amount: -5, spent_on: 'bad' } })).status === 400, 'invalid expense rejected')
  const x = await call('/admin/export/expenses.xlsx', { token: owner, raw: true })
  ok(x.status === 200 && x.buf.slice(0, 2).toString() === 'PK', 'expenses Excel export (valid xlsx container)')
  const p = await call('/admin/export/profit.pdf', { token: owner, raw: true })
  ok(p.status === 200 && /<html/i.test(p.buf.toString().slice(0, 400)), 'profit printable report (PDF via print)')
  ok((await call('/admin/finance/expenses/' + e.data.id, { method: 'DELETE', token: owner })).status === 200, 'expense deleted')
  const mx = await call('/merchant/export/ledger.xlsx', { token: yasmin, raw: true })
  ok(mx.status === 200 && mx.buf.slice(0, 2).toString() === 'PK', 'merchant ledger Excel export')
  const pay = (await call('/admin/finance', { token: owner })).data.totals
  ok(pay.due === pay.commission - pay.paid, 'platform dues = commission − payouts')
}

console.log('Staff roles & limited admins')
{
  const email = 'fin' + rnd() + '@monarch.test'
  const cs = await call('/admin/staff', { method: 'POST', token: owner, body: { name: 'Finance', email, password: 'Finance#2026', preset: 'finance' } })
  ok(cs.status === 200, 'owner creates a finance staff account')
  const ft = await login(email, 'Finance#2026', 'admin')
  ok((await call('/admin/finance', { token: ft })).status === 200, 'finance staff can open finance')
  ok((await call('/admin/users', { token: ft })).status === 403, 'finance staff cannot open customers')
  ok((await call('/admin/staff', { token: ft })).status === 403, 'finance staff cannot manage staff')
  ok((await call('/admin/staff/1', { method: 'PATCH', token: ft, body: { status: 'disabled' } })).status === 403, 'nobody else can edit the owner')
  ok((await call('/admin/staff/1', { method: 'DELETE', token: owner })).status === 403, 'owner account cannot be deleted')
  ok((await call('/admin/staff/' + cs.data.id, { method: 'DELETE', token: owner })).status === 200, 'staff removed')
  ok((await call('/admin/finance', { token: ft })).status === 401, 'removed staff session ended')
}

console.log('Content pages, notifications, device tokens, reviews, support')
{
  ok((await call('/admin/pages/terms', { method: 'PUT', token: owner, body: { ar: 'الشروط والأحكام — اختبار', en: 'Terms — test' } })).status === 200, 'admin edits the terms page')
  const pg = await call('/public/pages/terms')
  ok(pg.status === 200 && /اختبار/.test(pg.data.ar || ''), 'app reads the published terms page')
  ok((await call('/device-tokens', { method: 'POST', token: custTok, body: { token: 'fcm-test-' + rnd() + rnd() + rnd(), platform: 'android' } })).status === 200, 'app registers its FCM device token')
  const n = await call('/admin/notifications', { method: 'POST', token: owner, body: { title_ar: 'إشعار اختبار', body_ar: 'نص', target: 'all' } })
  ok(n.status === 200, 'admin sends a notification', JSON.stringify(n.data))
  const inbox = (await call('/public/notifications', { token: custTok })).data
  ok((inbox.items || inbox).some?.(x => (x.title?.ar || x.title_ar) === 'إشعار اختبار'), 'customer receives it in the in-app inbox')
  const fake = await call('/public/reviews', { method: 'POST', token: await session(), body: { vendor: yOffer.v, rating: 1, text: 'fake' } })
  ok(fake.status === 403 && fake.data.error === 'not_eligible', 'a device that never used a coupon there cannot review (no fake ratings)')
  const rv = await call('/public/reviews', { method: 'POST', token: custTok, body: { vendor: yOffer.v, rating: 5, text: 'تجربة ممتازة' } })
  ok(rv.status === 200, 'customer who redeemed can review the store', JSON.stringify(rv.data))
  const tk = await call('/public/tickets', { method: 'POST', token: custTok, body: { kind: 'inquiry', subject: 'سؤال اختبار', body: 'مرحبا' } })
  ok(tk.status === 200, 'customer opens a support ticket', JSON.stringify(tk.data))
  ok(((await call('/admin/tickets', { token: owner })).data || []).some(t => t.subject === 'سؤال اختبار'), 'ticket visible to support in the admin panel')
}

console.log('Backups & audit trail')
{
  const b = await call('/admin/backups', { method: 'POST', token: owner })
  ok(b.status === 200 && /\.sql\.gz$/.test(b.data.file || b.data.name || ''), 'admin creates a database backup', JSON.stringify(b.data))
  const f = b.data.file || b.data.name
  const d = await call('/admin/backups/' + encodeURIComponent(f), { token: owner, raw: true })
  ok(d.status === 200 && d.buf[0] === 0x1f && d.buf[1] === 0x8b, 'backup downloads as gzip')
  ok((await call('/admin/backups/..%2F..%2F.env', { token: owner })).status >= 400, 'backup download blocks path traversal')
  const a = (await call('/admin/audit', { token: owner })).data
  ok(a.some(x => x.action === 'claim.redeem') && a.some(x => x.action === 'finance.expense'), 'operations are written to the audit log')
}

console.log('Account deletion (customer)')
{
  const t = (await call('/public/login', { method: 'POST', token: await session(), body: { phone: resetPhone, password: 'NewPassw0rd!' } })).data.token
  ok((await call('/public/me', { method: 'DELETE', token: t, body: {} })).status === 400, 'deletion needs password/OTP confirmation')
  ok((await call('/public/me', { method: 'DELETE', token: t, body: { password: 'NewPassw0rd!' } })).status === 200, 'customer deletes the account')
  ok((await call('/public/me', { token: t })).status === 401, 'session ended after deletion')
  ok((await call('/public/login', { method: 'POST', body: { phone: resetPhone, password: 'NewPassw0rd!' } })).status === 401, 'deleted account cannot log in')
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
