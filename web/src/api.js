// MONARCH customer API client. Every customer action is written to the platform DB.
// When no server is reachable (e.g. the offline single-file build) the app silently falls back to the bundled data.
import { VENDORS, OFFERS, CITIES, REST_CATS, CAFE_CATS, PROD_CATS, TOUR_CATS, TOUR_SUBS, GEO, BANNERS, SECTIONS, SETTINGS, replaceAll, prepare } from './data'

const BASE = import.meta.env.VITE_EMBEDDED || (!import.meta.env.VITE_OFFLINE && typeof location !== 'undefined' && location.protocol.startsWith('http')) ? '/api' : null
const ls = { get: k => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { localStorage.setItem(k, v) } catch { } } }
export const online = { ok: false }
let token = ls.get('monarch-token')
let user = null
const listeners = new Set()
export const onUser = fn => { listeners.add(fn); return () => listeners.delete(fn) }
export const currentUser = () => user

async function call(path, { method = 'GET', body, timeout = 6000 } = {}) {
  if (!BASE) throw new Error('offline')
  const ctl = new AbortController(); const id = setTimeout(() => ctl.abort(), timeout)
  try {
    const res = await fetch(BASE + path, { method, signal: ctl.signal, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined, keepalive: method !== 'GET' })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) { const e = new Error(data.error || 'http_' + res.status); e.status = res.status; e.data = data; throw e }
    return data
  } finally { clearTimeout(id) }
}

const deviceId = () => {
  let d = ls.get('monarch-device')
  if (!d) { d = 'd' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36); ls.set('monarch-device', d) }
  return d
}

// Load the live catalogue from the DB before first render (2.5 s budget, otherwise bundled data)
export async function hydrate() {
  if (!BASE) return false
  try {
    const d = await call('/public/bootstrap', { timeout: import.meta.env.VITE_EMBEDDED ? 30000 : 2500 })
    replaceAll(VENDORS, d.vendors)
    replaceAll(OFFERS, d.offers)
    replaceAll(REST_CATS, d.cats.restaurant); replaceAll(CAFE_CATS, d.cats.cafe); replaceAll(PROD_CATS, d.cats.store); replaceAll(TOUR_CATS, d.cats.tourism)
    for (const k in TOUR_SUBS) delete TOUR_SUBS[k]
    Object.assign(TOUR_SUBS, d.cats.tourismSubs)
    replaceAll(GEO, d.geo)
    replaceAll(BANNERS, d.banners || [])
    replaceAll(SECTIONS, d.sections || [])
    Object.assign(SETTINGS, d.settings || {})
    // governorates that currently have merchants → Discover city filter
    const govs = d.geo.filter(g => g[2] === 0)
    const withVendors = new Set(d.vendors.map(v => v.city))
    replaceAll(CITIES, govs.filter(g => withVendors.has(g[7])).map(g => ({ id: g[7], ar: g[3], en: g[4], areas: [] })))
    prepare()
    online.ok = true
    return true
  } catch {
    // connected build but the platform is unreachable: never present the bundled sample catalogue as live data
    replaceAll(VENDORS, []); replaceAll(OFFERS, []); replaceAll(BANNERS, []); prepare()
    return false
  }
}

export async function startSession(lang, locality) {
  if (!BASE) return null
  try {
    if (token) { try { const me = await call('/public/me'); user = me.user; listeners.forEach(f => f(me)); track('app_open'); return me } catch (e) { if (e.status !== 401) throw e; token = null } }
    const s = await call('/public/session', { method: 'POST', body: { device: deviceId(), lang, locality } })
    token = s.token; ls.set('monarch-token', token); user = s.user
    const me = await call('/public/me'); listeners.forEach(f => f(me))
    track('app_open')
    return me
  } catch { return null }
}
export const refreshMe = async () => { try { const me = await call('/public/me'); user = me.user; listeners.forEach(f => f(me)); return me } catch { return null } }

// Batched analytics events
let queue = [], timer = null
export function track(type, data = {}) {
  if (!BASE) return
  queue.push({ type, ...data })
  clearTimeout(timer)
  timer = setTimeout(flush, queue.length > 20 ? 0 : 1500)
}
function flush() { if (!queue.length || !token) return; const events = queue; queue = []; call('/public/events', { method: 'POST', body: { events } }).catch(() => { }) }
if (typeof window !== 'undefined') window.addEventListener('pagehide', flush)

export const api = {
  setFav: (offer, on) => call('/public/favorites', { method: 'POST', body: { offer, on } }).catch(() => { }),
  claim: offer => call('/public/claims', { method: 'POST', body: { offer } }),
  setLocality: locality => call('/public/me', { method: 'PATCH', body: { locality } }).catch(() => { }),
  setName: name => call('/public/me', { method: 'PATCH', body: { name } }),
  notifications: () => call('/public/notifications'),
  readNotifications: ids => call('/public/notifications/read', { method: 'POST', body: { ids } }).catch(() => { }),
  reviews: vendor => call('/public/reviews/' + encodeURIComponent(vendor)),
  review: (vendor, rating, text) => call('/public/reviews', { method: 'POST', body: { vendor, rating, text } }),
  ticket: body => call('/public/tickets', { method: 'POST', body }),
  tickets: () => call('/public/tickets'),
  register: body => call('/public/register', { method: 'POST', body }).then(r => { user = r.user; return refreshMe() }),
  // Phase 4 — SMS one-time codes (sign-up verification, passwordless sign-in, password reset, account deletion)
  otpRequest: (phone, purpose) => call('/auth/otp/request', { method: 'POST', body: { phone, purpose } }),
  otpVerify: (phone, purpose, code) => call('/auth/otp/verify', { method: 'POST', body: { phone, purpose, code } }),
  loginOtp: async (phone, otp_token) => { const r = await call('/public/login-otp', { method: 'POST', body: { phone, otp_token } }); token = r.token; ls.set('monarch-token', token); user = r.user; return refreshMe() },
  resetPassword: (phone, password, otp_token) => call('/auth/password/reset', { method: 'POST', body: { phone, password, otp_token } }),
  deleteAccount: body => call('/public/me', { method: 'DELETE', body }),
  page: key => call('/public/pages/' + encodeURIComponent(key)),
  login: async (phone, password) => { const r = await call('/public/login', { method: 'POST', body: { phone, password } }); token = r.token; ls.set('monarch-token', token); user = r.user; return refreshMe() },
}
