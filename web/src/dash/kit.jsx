import { geoNorm } from '../shared/geonorm'
// MONARCH dashboards — shared kit (Super Admin + Merchant). Every component reads/writes the unified DB through the API.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import bundledImg from './imgurl'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'

// ───────── Context / i18n ─────────
export const DashCtx = createContext(null)
export const useDash = () => useContext(DashCtx)
export function useT() { const { lang } = useDash(); return useCallback((ar, en) => (lang === 'ar' ? ar : en ?? ar), [lang]) }
export const nf = n => (n == null || isNaN(n) ? '—' : Math.round(n).toLocaleString('en-US'))
export const money = n => nf(n)
export const compact = n => { n = Number(n) || 0; const a = Math.abs(n); return a >= 1e9 ? (n / 1e9).toFixed(a >= 1e10 ? 0 : 2) + 'B' : a >= 1e6 ? (n / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M' : a >= 1e4 ? (n / 1e3).toFixed(0) + 'K' : nf(n) }
export const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0)
export function fmtDate(ts, lang, time = true) {
  if (!ts) return '—'
  return new Date(ts).toLocaleString(lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...(time ? { hour: '2-digit', minute: '2-digit' } : {}) })
}
export function ago(ts, lang) {
  if (!ts) return '—'
  const m = Math.max(1, Math.round((Date.now() - ts) / 60000)); const rtf = new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : 'en', { numeric: 'auto' })
  return m < 60 ? rtf.format(-m, 'minute') : m < 1440 ? rtf.format(-Math.round(m / 60), 'hour') : m < 43200 ? rtf.format(-Math.round(m / 1440), 'day') : fmtDate(ts, lang, false)
}
export const toInputDate = ts => { if (!ts) return ''; const d = new Date(ts - new Date().getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16) }
export const fromInputDate = s => (s ? new Date(s).getTime() : null)

// ───────── API client (token per portal) ─────────
let PORTAL = 'admin'
export const setPortal = p => { PORTAL = p }
const tokenKey = () => `monarch-${PORTAL}-token`
export const getToken = () => { try { return localStorage.getItem(tokenKey()) } catch { return null } }
export const setToken = t => { try { t ? localStorage.setItem(tokenKey(), t) : localStorage.removeItem(tokenKey()) } catch { } }
const listeners = new Set()
export const onUnauthorized = fn => { listeners.add(fn); return () => listeners.delete(fn) }
export async function api(path, { method = 'GET', body, query } = {}) {
  const qs = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v != null)).toString() : ''
  const res = await fetch('/api' + path + qs, { method, headers: { ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }), ...(getToken() ? { authorization: 'Bearer ' + getToken() } : {}) }, body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined })
  const data = await res.json().catch(() => ({}))
  if (res.status === 401 && !path.startsWith('/auth/login')) listeners.forEach(f => f())
  if (!res.ok) { const e = new Error(data.error || 'http_' + res.status); e.status = res.status; e.data = data; throw e }
  return data
}
// authenticated file download / printable report
export async function download(path, filename, print = false) {
  const res = await fetch('/api' + path, { headers: { authorization: 'Bearer ' + getToken() } })
  if (!res.ok) throw new Error('export_failed')
  const blob = await res.blob(); const url = URL.createObjectURL(blob)
  if (print) { const w = window.open(url, '_blank'); if (!w) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.click() } }
  else { const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove() }
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export async function uploadFile(file) { const fd = new FormData(); fd.append('file', file); return api('/upload', { method: 'POST', body: fd }) }

// data hook with reload
export function useApi(path, query, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const key = path + JSON.stringify(query || {})
  const load = useCallback(() => {
    if (!path) return
    setState(s => ({ ...s, loading: true }))
    return api(path, { query }).then(data => setState({ data, error: null, loading: false })).catch(error => setState({ data: null, error, loading: false }))
  }, [key])
  useEffect(() => { load() }, [key, ...deps])
  return { ...state, reload: load, setData: d => setState(s => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) }
}

// ───────── Errors → human text ─────────
const ERR = {
  forbidden: ['لا تملك صلاحية لهذا الإجراء', 'You do not have permission for this action'], invalid: ['تحقق من الحقول المطلوبة', 'Please check the required fields'],
  price_invalid: ['السعر بعد الخصم يجب أن يكون أقل من السعر الأصلي', 'Discounted price must be lower than the original price'], dates_invalid: ['تاريخ الانتهاء يجب أن يكون بعد البداية', 'End date must be after start date'],
  title_required: ['عنوان العرض مطلوب', 'Offer title is required'], email_exists: ['البريد مستخدم مسبقاً', 'Email already in use'], exists: ['موجود مسبقاً', 'Already exists'],
  in_use: ['العنصر مرتبط ببيانات أخرى', 'Item is linked to other records'], has_merchants: ['لا يمكن حذف موقع مرتبط بتجار', 'Cannot delete a location linked to merchants'],
  owner_protected: ['لا يمكن تعديل أو حذف المالك', 'The owner account is protected'], owner_only: ['هذا الإجراء للمالك فقط', 'Owner only'], cannot_delete_self: ['لا يمكنك حذف حسابك', 'You cannot delete yourself'], cannot_disable_self: ['لا يمكنك تعطيل حسابك', 'You cannot disable yourself'],
  offer_limit: ['وصلت للحد الأقصى من العروض المسموح بها', 'Offer limit reached'], has_claims: ['لا يمكن حذف عرض عليه حجوزات — يمكنك إيقافه', 'Offers with claims cannot be deleted — pause it instead'],
  last_branch: ['لا يمكن حذف الفرع الوحيد', 'Cannot delete the only branch'], not_found: ['غير موجود', 'Not found'], already_redeemed: ['تم استخدام هذا الرمز مسبقاً', 'This code was already redeemed'],
  expired: ['انتهت صلاحية هذا العرض', 'This offer has expired'], invalid_credentials: ['بيانات الدخول غير صحيحة', 'Incorrect email or password'], too_many: ['محاولات كثيرة، حاول بعد قليل', 'Too many attempts, try again shortly'],
  no_permission: ['هذه الميزة غير مفعّلة لمتجرك', 'This feature is not enabled for your store'], locality_invalid: ['اختر مدينة/بلدة/قرية', 'Choose a city / town / village'], branch_invalid: ['فرع غير صالح', 'Invalid branch'],
  wrong_portal: ['هذا الحساب لا يملك صلاحية الدخول لهذه البوابة', 'This account cannot access this portal'], registration_closed: ['التسجيل مغلق حالياً', 'Registration is closed'], invalid_file: ['ملف غير مدعوم', 'Unsupported file'],
  too_many_attempts: ['محاولات كثيرة، حاول بعد قليل', 'Too many attempts, try again shortly'], account_disabled: ['الحساب معطّل', 'Account disabled'], account_banned: ['الحساب محظور', 'Account banned'],
  weak_password: ['كلمة المرور يجب أن تكون 8 أحرف على الأقل', 'Password must be at least 8 characters'], wrong_password: ['كلمة المرور الحالية غير صحيحة', 'Current password is incorrect'], merchant_required: ['اختر التاجر', 'Choose a merchant'],
  empty: ['اكتب نص الرسالة', 'Write a message'], no_store: ['لا يوجد متجر مرتبط بالحساب', 'No store linked to this account'], invalid_status: ['حالة الرمز لا تسمح بالاستخدام', 'This code cannot be redeemed'], http_413: ['الملف كبير جداً', 'File too large'],
  reason_required: ['اكتب سبب الإلغاء', 'Enter a cancellation reason'], has_transactions: ['لا يمكن حذف عرض عليه عمليات مالية — يمكنك إيقافه', 'Offers with financial records cannot be deleted — pause it instead'],
  wrong_branch: ['هذا العرض غير صالح في هذا الفرع', 'This offer is not valid at this branch'], file_too_large: ['الملف كبير جداً (الحد 10MB)', 'File too large (max 10 MB)'],
  too_soon: ['انتظر دقيقة قبل طلب رمز جديد', 'Wait a minute before requesting a new code'], otp_invalid: ['الرمز غير صحيح', 'Incorrect code'], otp_expired: ['انتهت صلاحية الرمز', 'Code expired'], otp_locked: ['محاولات خاطئة كثيرة', 'Too many wrong attempts'],
  not_eligible: ['يمكن التقييم فقط بعد استخدام كوبون من هذا المتجر', 'You can review only after redeeming a coupon from this store'], email_taken: ['البريد مستخدم مسبقاً', 'Email already in use'], 
  store_pending: ['متجرك قيد المراجعة', 'Your store is under review'], store_suspended: ['تم إيقاف المتجر', 'Store suspended'], store_rejected: ['تم رفض طلب المتجر', 'Store application rejected'], disabled: ['الحساب معطّل', 'Account disabled'], banned: ['الحساب محظور', 'Account banned'],
  subscription_limit_exceeded: ['وصلت لحد الاشتراك الحالي', 'Current subscription limit reached'], subscription_inactive: ['الاشتراك غير نشط', 'Subscription is not active'],
  loyalty_insufficient: ['رصيد النقاط غير كافٍ', 'Not enough loyalty points'], loyalty_inactive: ['برنامج الولاء غير نشط حالياً', 'Loyalty program is currently inactive'],
  already_confirmed: ['تم تأكيد هذه الدفعة مسبقاً', 'This payment was already confirmed'], already_exists: ['موجود مسبقاً', 'Already exists'],
  not_ready: ['التاجر غير جاهز للفرض', 'Merchant is not ready to enforce'], no_subscription: ['عيّن خطة أولاً', 'Assign a plan first'],
  pending: ['الاشتراك بانتظار الدفع', 'Subscription is awaiting payment'], no_visibility: ['الخطة لا تفتح ظهور المتجر', 'Plan does not enable store visibility'],
  invalid_schedule: ['تاريخ التفعيل غير صالح', 'Invalid enforcement date'],
  'overflow:offers.active.limit': ['عدد العروض يتجاوز الخطة', 'Active offers exceed the plan'],
  'overflow:store.branches.limit': ['عدد الفروع يتجاوز الخطة', 'Branches exceed the plan'],
  'overflow:staff.accounts.limit': ['عدد الموظفين يتجاوز الخطة', 'Staff exceed the plan'],
  'overflow:loyalty.rewards.limit': ['عدد المكافآت يتجاوز الخطة', 'Rewards exceed the plan'],
}
export const errText = (e, lang) => { const k = e?.message; const x = ERR[k]; return x ? x[lang === 'ar' ? 0 : 1] : (lang === 'ar' ? 'حدث خطأ: ' : 'Error: ') + (k || '') }

// ───────── Toasts / confirm ─────────
const ToastCtx = createContext(null)
export const useToast = () => useContext(ToastCtx)
export function ToastHost({ children }) {
  const [list, setList] = useState([])
  const [confirmState, setConfirm] = useState(null)
  const push = useCallback((text, kind = 'ok') => { const id = Math.random(); setList(l => [...l, { id, text, kind }]); setTimeout(() => setList(l => l.filter(x => x.id !== id)), 3600) }, [])
  const confirm = useCallback(opts => new Promise(resolve => setConfirm({ ...opts, resolve })), [])
  const ctx = useMemo(() => ({ push, confirm }), [push, confirm])
  return (
    <ToastCtx.Provider value={ctx}>
      {children}
      <div className="toasts">
        <AnimatePresence>{list.map(x => (
          <motion.div key={x.id} className={'toast ' + x.kind} initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.25 }}>
            <DIcon n={x.kind === 'ok' ? 'check' : 'alert'} size={16} />{x.text}
          </motion.div>
        ))}</AnimatePresence>
      </div>
      <Modal open={!!confirmState} onClose={() => { confirmState?.resolve(false); setConfirm(null) }} title={confirmState?.title} width={420}>
        {confirmState && <>
          {confirmState.text && <p className="muted" style={{ marginTop: 0 }}>{confirmState.text}</p>}
          {confirmState.input && <Field label={confirmState.input}><textarea className="in" rows={3} id="confirm-input" /></Field>}
          <div className="modal-actions">
            <button className="b ghost" onClick={() => { confirmState.resolve(false); setConfirm(null) }}>{confirmState.cancel}</button>
            <button className={'b ' + (confirmState.danger ? 'danger' : 'primary')} onClick={() => { const v = confirmState.input ? (document.getElementById('confirm-input')?.value || '') : true; confirmState.resolve(confirmState.input ? { value: v } : true); setConfirm(null) }}>{confirmState.ok}</button>
          </div>
        </>}
      </Modal>
    </ToastCtx.Provider>
  )
}
// run an action with toast feedback
export function useAction() {
  const { push } = useToast(); const { lang } = useDash()
  return useCallback(async (fn, okText) => { try { const r = await fn(); if (okText) push(okText); return r ?? true } catch (e) { push(errText(e, lang), 'bad'); return null } }, [lang, push])
}

// ───────── Icons ─────────
const P = {
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z', users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8',
  store: 'M4 9.5 5.5 4h13L20 9.5M4 9.5V20h16V9.5M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M10 20v-5h4v5', tag: 'M20.3 13.3 13.3 20.3a1.8 1.8 0 0 1-2.6 0L3.5 13.1V3.5h9.6l7.2 7.2a1.8 1.8 0 0 1 0 2.6zM8 8h.01',
  layers: 'm12 3 9 5-9 5-9-5zM3 13l9 5 9-5', pin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', image: 'M4 5h16v14H4zM4 15l4.5-4.5 4 4L15 12l5 5M15.5 9h.01',
  wallet: 'M3.5 7.5h15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM3.5 7.5 16 4v3.5M16.5 13.5h.01', bell: 'M18 16V11a6 6 0 0 0-12 0v5l-1.5 2h15zM10 20.5a2 2 0 0 0 4 0', chat: 'M20.5 12a8 8 0 0 1-11.8 7l-4.2 1.3 1.3-4A8 8 0 1 1 20.5 12z',
  shield: 'M12 21.5s7.5-3.2 7.5-9.5V5.5L12 3 4.5 5.5V12c0 6.3 7.5 9.5 7.5 9.5z', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', cog: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  camera: 'M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6 6 18', check: 'M20 6 9 17l-5-5', alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z', trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6', eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', eyeOff: 'M3 3l18 18M10.6 10.6a3 3 0 0 0 4.2 4.2M9.9 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.1 4M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6',
  download: 'M12 4v11M7 10l5 5 5-5M4 20h16', print: 'M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z', up: 'm6 15 6-6 6 6', down: 'm6 9 6 6 6-6', chev: 'm9 18 6-6-6-6', back: 'm15 18-6-6 6-6',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11', moon: 'M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z', sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18', pause: 'M8 5v14M16 5v14', play: 'M7 4.5v15L19 12z', star: 'M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z',
  ticket: 'M3.5 8A1.5 1.5 0 0 1 5 6.5h14A1.5 1.5 0 0 1 20.5 8v2a2 2 0 0 0 0 4v2a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 16v-2a2 2 0 0 0 0-4zM14 6.5v11', chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2', clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  menu: 'M4 7h16M4 12h16M4 17h16', db: 'M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3', key: 'M15.5 7.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM12.5 10.5 4 19l2 2M7 16l2 2', send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z', compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2.2 4.8-4.8 2.2 2.2-4.8z', utensils: 'M7 2v20M4 2v6a3 3 0 0 0 6 0V2M17 22V2c-2.5 1-4 4-4 7v4h4', coffee: 'M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2v3M12 2v3', bag: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2',
  crown: 'M4 18 6 7l4.5 4.5L12 5l1.5 6.5L18 7l2 11z', refresh: 'M20 11a8 8 0 0 0-14.7-4.3L3 9M3 4v5h5M4 13a8 8 0 0 0 14.7 4.3L21 15M21 20v-5h-5', link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1', video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3z',
}
const FLIP = new Set(['chev', 'back'])
export function DIcon({ n, size = 18, sw = 1.8, className = '' }) {
  const { dir } = useDash() || {}
  return <svg className={'di ' + className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" style={FLIP.has(n) && dir === 'rtl' ? { transform: 'scaleX(-1)' } : undefined} aria-hidden="true"><path d={P[n] || P.grid} /></svg>
}
export function CrownMark({ size = 28, id = 'dcg' }) {
  return (
    <svg width={size} height={size * 0.82} viewBox="0 0 40 33" aria-hidden="true">
      <defs><linearGradient id={id} x1="0" y1="0" x2="40" y2="33" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#F3E2B0" /><stop offset=".45" stopColor="#D6B46A" /><stop offset="1" stopColor="#A9823A" /></linearGradient></defs>
      <path d="M4 25 6.5 8.5l7.2 7.3L20 4l6.3 11.8 7.2-7.3L36 25z" fill={`url(#${id})`} /><rect x="4" y="27.5" width="32" height="3.2" rx="1.6" fill={`url(#${id})`} />
    </svg>
  )
}

// ───────── Layout ─────────
export function Shell({ nav, route, go, user, title, children, onLogout, portalLabel, badge, bottom = null, leading = null, merchant = false }) {
  const { lang, setLang, theme, setTheme } = useDash(); const T = useT()
  const [open, setOpen] = useState(false)
  const mine = merchant || bottom != null
  useEffect(() => {
    if (!mine) return undefined
    document.body.classList.add('merchant-app')
    return () => document.body.classList.remove('merchant-app')
  }, [mine])
  return (
    <div className={'d-shell' + (mine ? ' merchant' : '')}>
      <aside className={'d-side' + (open ? ' open' : '')}>
        <div className="d-brand"><CrownMark size={30} /><div><b>MONARCH</b><small>{portalLabel}</small></div></div>
        <nav className="d-nav">
          {nav.map(item => item.group ? <div key={item.group} className="d-group">{item.group}</div> : (
            <button key={item.k} className={'d-item' + (route.page === item.k ? ' on' : '')} onClick={() => { go(item.k); setOpen(false) }}>
              {route.page === item.k && <motion.span layoutId="d-nav-pill" className="d-pill" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
              <DIcon n={item.icon} size={18} /><span>{item.label}</span>{item.badge ? <i className="d-badge">{item.badge}</i> : null}
            </button>
          ))}
        </nav>
        <div className="d-me">
          <span className="d-av">{(user?.name || 'M')[0]}</span>
          <div><b>{user?.name}</b><small>{user?.roleLabel}</small></div>
          <button className="icon-b" onClick={onLogout} title={T('تسجيل الخروج', 'Sign out')}><DIcon n="logout" size={17} /></button>
        </div>
      </aside>
      {open && <div className="d-scrim" onClick={() => setOpen(false)} />}
      <main className="d-main">
        <header className="d-top">
          <button className="icon-b d-burger" onClick={() => setOpen(true)}><DIcon n="menu" /></button>
          {leading}
          <h1>{title}</h1>
          <div className="d-top-r">
            {badge}
            <div className="seg-s d-lang">{[['ar', 'ع'], ['en', 'EN']].map(([k, l]) => <button key={k} className={lang === k ? 'on' : ''} onClick={() => setLang(k)}>{l}</button>)}</div>
            <button className="icon-b d-theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="theme"><DIcon n={theme === 'dark' ? 'sun' : 'moon'} size={17} /></button>
          </div>
        </header>
        <div className="d-content">
          <AnimatePresence mode="wait">
            <motion.div key={route.page} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>{children}</motion.div>
          </AnimatePresence>
        </div>
      </main>
      {bottom}
    </div>
  )
}
export function useHashRoute(def) {
  const parse = () => { const [page, ...rest] = (location.hash.replace(/^#\/?/, '') || def).split('/'); return { page: page || def, args: rest } }
  const [route, setRoute] = useState(parse)
  useEffect(() => { const f = () => setRoute(parse()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f) }, [])
  return [route, (page, ...args) => { location.hash = '/' + [page, ...args].join('/') }]
}

// ───────── Primitives ─────────
export const Card = ({ title, sub, actions, children, className = '', pad = true }) => (
  <section className={'card ' + className}>
    {(title || actions) && <div className="card-h"><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div>{actions && <div className="card-a">{actions}</div>}</div>}
    <div className={pad ? 'card-b' : ''}>{children}</div>
  </section>
)
export function Kpi({ label, value, icon, sub, tone = '', trend, onClick }) {
  return (
    <motion.div className={'kpi ' + tone + (onClick ? ' click' : '')} onClick={onClick} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>
      <div className="kpi-top"><span className="kpi-ic"><DIcon n={icon} size={17} /></span><span className="kpi-l">{label}</span></div>
      <b className="kpi-v num">{value}</b>
      {(sub || trend != null) && <span className="kpi-s">{trend != null && <i className={trend >= 0 ? 'up' : 'down'}>{trend >= 0 ? '▲' : '▼'} {Math.abs(trend)}%</i>}{sub}</span>}
    </motion.div>
  )
}
export const Badge = ({ tone = 'grey', children }) => <span className={'bdg ' + tone}>{children}</span>
export const STATUS_TONE = { active: 'green', live: 'green', approved: 'green', redeemed: 'green', paid: 'green', confirmed: 'green', trial: 'purple', open: 'amber', pending: 'amber', claimed: 'purple', submitted: 'amber', pending_payment: 'amber', grace: 'amber', past_due: 'amber', overdue: 'amber', unpaid: 'red', draft: 'grey', paused: 'grey', expired: 'grey', closed: 'grey', disabled: 'grey', cancelled: 'grey', inactive: 'grey', issued: 'grey', na: 'grey', suspended: 'red', rejected: 'red', banned: 'red', failed: 'red' }
export function StatusBadge({ s, kind }) {
  const T = useT()
  const L = { active: T('نشط', 'Active'), live: T('منشور', 'Live'), pending: kind === 'subscription' ? T('بانتظار الدفع', 'Awaiting payment') : T('بانتظار المراجعة', 'Pending'), draft: T('مسودة', 'Draft'), paused: T('موقوف مؤقتاً', 'Paused'), expired: T('منتهي', 'Expired'), rejected: T('مرفوض', 'Rejected'), suspended: T('معلّق', 'Suspended'), banned: T('محظور', 'Banned'), disabled: T('معطّل', 'Disabled'), open: T('مفتوحة', 'Open'), closed: T('مغلقة', 'Closed'), claimed: T('محجوز', 'Claimed'), redeemed: T('مستخدم', 'Redeemed'), trial: T('تجريبي', 'Trial'), grace: T('سماح', 'Grace'), past_due: T('سماح', 'Grace'), cancelled: T('ملغى', 'Cancelled'), submitted: T('مقدَّم', 'Submitted'), confirmed: T('مؤكَّد', 'Confirmed'), paid: T('مدفوع', 'Paid'), unpaid: T('غير مدفوع', 'Unpaid'), overdue: T('متأخر', 'Overdue'), issued: T('صادرة', 'Issued'), pending_payment: T('بانتظار الدفع', 'Awaiting payment'), inactive: T('غير نشط', 'Inactive'), failed: T('فشل', 'Failed'), na: T('لا ينطبق', 'N/A') }
  return <Badge tone={STATUS_TONE[s] || 'grey'}>{L[s] || s}</Badge>
}
export function Seg({ value, onChange, items, small }) {
  return <div className={'seg-d' + (small ? ' sm' : '')}>{items.map(([k, l]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{value === k && <motion.i layoutId={'seg-' + items.map(x => x[0]).join('')} transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}<span>{l}</span></button>)}</div>
}
export function Tabs({ value, onChange, items }) {
  return <div className="tabs-d">{items.map(([k, l, n]) => <button key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}{n != null && <i>{n}</i>}{value === k && <motion.span layoutId={'tab-' + items.map(x => x[0]).join('')} className="tab-line" />}</button>)}</div>
}
export const Field = ({ label, hint, children, span }) => <label className={'fld' + (span ? ' span' + span : '')}><span className="fld-l">{label}</span>{children}{hint && <small className="fld-h">{hint}</small>}</label>
export function Toggle({ value, onChange, label, disabled }) {
  return <button type="button" className={'tgl' + (value ? ' on' : '')} disabled={disabled} onClick={() => onChange(!value)} aria-pressed={!!value}><i><motion.b layout transition={{ type: 'spring', stiffness: 600, damping: 35 }} /></i>{label && <span>{label}</span>}</button>
}
export function Search({ value, onChange, placeholder }) {
  const [v, setV] = useState(value || '')
  useEffect(() => { const id = setTimeout(() => v !== value && onChange(v), 300); return () => clearTimeout(id) }, [v])
  return <div className="srch"><DIcon n="search" size={16} /><input value={v} onChange={e => setV(e.target.value)} placeholder={placeholder} />{v && <button onClick={() => { setV(''); onChange('') }}><DIcon n="x" size={14} /></button>}</div>
}
export const Empty = ({ icon = 'list', text }) => <div className="empty-d"><span><DIcon n={icon} size={22} /></span><p>{text}</p></div>
export const Loading = () => <div className="loading-d">{[0, 1, 2].map(i => <i key={i} style={{ animationDelay: i * 0.15 + 's' }} />)}</div>

export function Modal({ open, onClose, title, children, width = 640, footer }) {
  if (typeof document === 'undefined') return null
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="modal-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={e => e.target === e.currentTarget && onClose()}>
          <motion.div className="modal" style={{ maxWidth: width }} initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }} transition={{ type: 'spring', stiffness: 420, damping: 36 }}>
            <div className="modal-h"><h3>{title}</h3><button className="icon-b" onClick={onClose}><DIcon n="x" /></button></div>
            <div className="modal-b">{children}</div>
            {footer && <div className="modal-f">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>, document.body)
}
export function Drawer({ open, onClose, title, children, width = 720, actions }) {
  if (typeof document === 'undefined') return null
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="drawer-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={e => e.target === e.currentTarget && onClose()}>
          <motion.aside className="drawer" style={{ maxWidth: width }} initial={{ x: 'var(--dx)' }} animate={{ x: 0 }} exit={{ x: 'var(--dx)' }} transition={{ type: 'spring', stiffness: 380, damping: 40 }}>
            <div className="drawer-h"><button className="icon-b" onClick={onClose}><DIcon n="x" /></button><h3>{title}</h3><div className="drawer-a">{actions}</div></div>
            <div className="drawer-b">{children}</div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>, document.body)
}

// ───────── Table ─────────
export function Table({ columns, rows, onRow, empty, rowKey = 'id', dense, maxHeight }) {
  const [sort, setSort] = useState(null)
  const sorted = useMemo(() => {
    if (!sort || !rows) return rows || []
    const c = columns.find(x => x.key === sort.key); const get = c.sortValue || (r => r[c.key])
    return [...rows].sort((a, b) => { const x = get(a), y = get(b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir })
  }, [rows, sort])
  if (rows && !rows.length) return <Empty text={empty} />
  return (
    <div className="tbl-wrap" style={maxHeight ? { maxHeight } : undefined}>
      <table className={'tbl' + (dense ? ' dense' : '')}>
        <thead><tr>{columns.map(c => (
          <th key={c.key || c.label} className={(c.num ? 'num ' : '') + (c.sort !== false && c.key ? 'sortable' : '')} style={{ width: c.w }} onClick={() => c.sort !== false && c.key && setSort(s => ({ key: c.key, dir: s?.key === c.key ? -s.dir : -1 }))}>
            {c.label}{sort?.key === c.key && <DIcon n={sort.dir > 0 ? 'up' : 'down'} size={12} />}
          </th>))}</tr></thead>
        <tbody>{sorted.map((r, i) => (
          <tr key={r[rowKey] ?? i} className={onRow ? 'click' : ''} onClick={onRow ? () => onRow(r) : undefined}>
            {columns.map(c => <td key={c.key || c.label} className={c.num ? 'num' : ''}>{c.render ? c.render(r) : c.money ? money(r[c.key]) : c.num ? nf(r[c.key]) : (r[c.key] ?? '—')}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  )
}
export function Pager({ offset, limit, total, onChange }) {
  const T = useT()
  if (total != null && total <= limit) return null
  return (
    <div className="pager">
      <span className="muted num">{nf(offset + 1)}–{nf(Math.min(offset + limit, total ?? offset + limit))}{total != null ? ` / ${nf(total)}` : ''}</span>
      <button className="b ghost sm" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}><DIcon n="back" size={14} />{T('السابق', 'Prev')}</button>
      <button className="b ghost sm" disabled={total != null && offset + limit >= total} onClick={() => onChange(offset + limit)}>{T('التالي', 'Next')}<DIcon n="chev" size={14} /></button>
    </div>
  )
}

// ───────── Charts (SVG, no dependencies) ─────────
const COLORS = ['#6C2BD9', '#D6B46A', '#17695F', '#B4532A', '#7A5235', '#9C9AAE']
export function AreaChart({ labels, series, height = 240, fmt = compact, stacked = false }) {
  const ref = useRef(null)
  const [w, setW] = useState(600)
  const [hover, setHover] = useState(null)
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ref.current && ro.observe(ref.current); return () => ro.disconnect() }, [])
  const { dir } = useDash()
  const pad = { t: 14, r: 12, b: 26, l: 46 }
  const n = labels.length
  const max = Math.max(1, ...series.flatMap(s => s.data)) * 1.12
  const iw = Math.max(10, w - pad.l - pad.r), ih = height - pad.t - pad.b
  const X = i => { const x = pad.l + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw); return dir === 'rtl' ? w - x + pad.l - pad.r : x }
  const Y = v => pad.t + ih - (v / max) * ih
  const ticks = [0, 0.25, 0.5, 0.75, 1].map(f => f * max / 1.12)
  const path = d => d.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('')
  const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 70))))
  const onMove = e => { const r = ref.current.getBoundingClientRect(); let x = e.clientX - r.left; if (dir === 'rtl') x = w - x + pad.l - pad.r; const i = Math.round(((x - pad.l) / iw) * (n - 1)); setHover(i >= 0 && i < n ? i : null) }
  return (
    <div className="chart" ref={ref} style={{ height }} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <svg width={w} height={height}>
        <defs>{series.map((s, k) => <linearGradient key={k} id={'ag' + k + s.name.length} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color || COLORS[k]} stopOpacity=".22" /><stop offset="1" stopColor={s.color || COLORS[k]} stopOpacity="0" /></linearGradient>)}</defs>
        {ticks.map((t, i) => <g key={i}><line x1={pad.l} x2={w - pad.r} y1={Y(t)} y2={Y(t)} className="grid" /><text x={dir === 'rtl' ? w - 4 : 4} y={Y(t) + 4} className="axis" textAnchor={dir === 'rtl' ? 'end' : 'start'}>{fmt(t)}</text></g>)}
        {labels.map((l, i) => i % step === 0 && <text key={i} x={X(i)} y={height - 6} className="axis" textAnchor="middle">{l}</text>)}
        {series.map((s, k) => (
          <g key={s.name}>
            {k === 0 && <path d={path(s.data) + `L${X(n - 1)},${Y(0)}L${X(0)},${Y(0)}Z`} fill={`url(#ag${k}${s.name.length})`} />}
            <motion.path d={path(s.data)} fill="none" stroke={s.color || COLORS[k]} strokeWidth={k === 0 ? 2.4 : 1.8} strokeDasharray={s.dashed ? '5 4' : undefined} strokeLinejoin="round" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
          </g>
        ))}
        {hover != null && <g><line x1={X(hover)} x2={X(hover)} y1={pad.t} y2={pad.t + ih} className="cross" />{series.map((s, k) => <circle key={k} cx={X(hover)} cy={Y(s.data[hover])} r="4" fill="var(--card)" stroke={s.color || COLORS[k]} strokeWidth="2" />)}</g>}
      </svg>
      {hover != null && (
        <div className="tip" style={{ insetInlineStart: Math.min(Math.max(8, (dir === 'rtl' ? w - X(hover) : X(hover)) - 80), w - 180) }}>
          <b>{labels[hover]}</b>
          {series.map((s, k) => <span key={k}><i style={{ background: s.color || COLORS[k] }} />{s.name}<em className="num">{nf(s.data[hover])}</em></span>)}
        </div>
      )}
    </div>
  )
}
export function BarChart({ labels, series, height = 220, fmt = compact }) {
  const max = Math.max(1, ...series.flatMap(s => s.data)) * 1.1
  const step = Math.max(1, Math.ceil(labels.length / 12))
  return (
    <div className="bars" style={{ height }}>
      <div className="bars-y">{[1, 0.5, 0].map(f => <span key={f}>{fmt(max / 1.1 * f)}</span>)}</div>
      <div className="bars-plot">
        {labels.map((l, i) => (
          <div key={i} className="bar-col" title={`${l}\n` + series.map(s => `${s.name}: ${nf(s.data[i])}`).join('\n')}>
            <div className="bar-stack">{series.map((s, k) => <motion.i key={k} style={{ background: s.color || COLORS[k] }} initial={{ height: 0 }} animate={{ height: (s.data[i] / max) * 100 + '%' }} transition={{ duration: 0.6, delay: i * 0.01 }} />)}</div>
            <span className="bar-l">{i % step === 0 ? l : ''}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
export function Donut({ items, size = 150, fmt = nf }) {
  const total = items.reduce((s, x) => s + x.value, 0) || 1
  let acc = 0; const r = 52, c = 2 * Math.PI * r
  return (
    <div className="donut">
      <svg width={size} height={size} viewBox="0 0 140 140">
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--line)" strokeWidth="16" />
        {items.map((x, i) => { const len = (x.value / total) * c; const el = <motion.circle key={i} cx="70" cy="70" r={r} fill="none" stroke={x.color || COLORS[i % COLORS.length]} strokeWidth="16" strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.06 }} />; acc += len; return el })}
        <text x="70" y="66" textAnchor="middle" className="donut-v">{compact(total)}</text><text x="70" y="84" textAnchor="middle" className="donut-l">TOTAL</text>
      </svg>
      <ul>{items.map((x, i) => <li key={i}><i style={{ background: x.color || COLORS[i % COLORS.length] }} /><span>{x.label}</span><b className="num">{fmt(x.value)}</b><em>{pct(x.value, total)}%</em></li>)}</ul>
    </div>
  )
}
export function BarList({ items, fmt = nf, color = 'var(--purple)' }) {
  const max = Math.max(1, ...items.map(x => x.value))
  return <ul className="barlist">{items.map((x, i) => <li key={i}><div className="bl-t"><span>{x.label}{x.sub && <small>{x.sub}</small>}</span><b className="num">{fmt(x.value)}</b></div><div className="bl-bar"><motion.i style={{ background: color }} initial={{ width: 0 }} animate={{ width: (x.value / max) * 100 + '%' }} transition={{ duration: 0.7, delay: i * 0.04 }} /></div></li>)}</ul>
}
export const PERIOD_ITEMS = T => [['daily', T('يومي', 'Daily')], ['weekly', T('أسبوعي', 'Weekly')], ['monthly', T('شهري', 'Monthly')], ['yearly', T('سنوي', 'Yearly')]]
export const shortKey = (k, lang) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(k)) return new Date(k + 'T12:00:00').toLocaleDateString(lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' })
  if (/^\d{4}-\d{2}$/.test(k)) return new Date(k + '-15T12:00:00').toLocaleDateString(lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB', { month: 'short', year: '2-digit' })
  if (/W/.test(k)) return k.replace(/^\d{4}-W/, (lang === 'ar' ? 'أ' : 'W'))
  return k
}

// ───────── Geography picker (4 levels, searchable) ─────────
let GEO_CACHE = null
export function useGeo() {
  const [geo, setGeo] = useState(GEO_CACHE)
  useEffect(() => { if (!GEO_CACHE) api('/geo/all').then(rows => { const byId = {}; const kids = {}; rows.forEach(g => { byId[g.id] = g; (kids[g.p || 0] = kids[g.p || 0] || []).push(g) }); GEO_CACHE = { rows, byId, kids }; setGeo(GEO_CACHE) }).catch(() => { }) }, [])
  return geo
}
export const resetGeoCache = () => { GEO_CACHE = null }
export const geoPathOf = (geo, id) => { const out = []; let g = geo?.byId[id]; while (g) { out.unshift(g); g = g.p ? geo.byId[g.p] : null } return out }
export function GeoPicker({ value, onChange, anyLevel = false, allowEmpty = false }) {
  const geo = useGeo(); const { lang } = useDash(); const T = useT()
  const [q, setQ] = useState('')
  if (!geo) return <div className="in muted">…</div>
  const path = geoPathOf(geo, value)
  const nm = g => (lang === 'ar' ? g.ar : g.en)
  const levels = [T('المحافظة', 'Governorate'), T('المنطقة', 'District'), T('الناحية', 'Subdistrict'), T('المدينة / البلدة / القرية', 'City / town / village')]
  const selects = []
  for (let lv = 0; lv < 4; lv++) {
    const parent = lv === 0 ? 0 : path[lv - 1]?.id
    if (lv > 0 && !parent) break
    const opts = geo.kids[parent || 0] || []
    if (!opts.length) break
    selects.push(
      <Field key={lv} label={levels[lv]}>
        <select className="in" value={path[lv]?.id || ''} onChange={e => onChange(e.target.value ? Number(e.target.value) : (lv > 0 ? path[lv - 1].id : null))}>
          <option value="">{lv === 0 && allowEmpty ? T('— الكل —', '— All —') : T('اختر…', 'Choose…')}</option>
          {opts.map(g => <option key={g.id} value={g.id}>{nm(g)}{g.active === 0 ? ' ⦸' : ''}</option>)}
        </select>
      </Field>)
  }
  const nq = geoNorm(q), results = nq ? geo.rows.filter(g => (geoNorm(g.ar).includes(nq) || geoNorm(g.en).includes(nq) || (g.alt && geoNorm(g.alt).includes(nq))) && (anyLevel || g.l === 'locality')).slice(0, 12) : []
  const leaf = path[path.length - 1]
  const ok = anyLevel || leaf?.l === 'locality'
  return (
    <div className="geo-pick">
      <div className="srch sm"><DIcon n="search" size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder={T('ابحث عن مدينة أو بلدة أو قرية…', 'Search city, town or village…')} /></div>
      {results.length > 0 && <div className="geo-res">{results.map(g => <button type="button" key={g.id} onClick={() => { onChange(g.id); setQ('') }}><b>{nm(g)}</b><small>{geoPathOf(geo, g.p).map(nm).join(' › ')}</small></button>)}</div>}
      <div className="geo-sel">{selects}</div>
      {value && <div className={'geo-path' + (ok ? '' : ' warn')}><DIcon n="pin" size={14} />{path.map(nm).join(' › ')}{!ok && <em>{T(' — اختر حتى مستوى المدينة/القرية', ' — choose down to city/village level')}</em>}</div>}
    </div>
  )
}

// ───────── Uploads ─────────
export function MediaInput({ value, onChange, accept = 'image/*', label }) {
  const T = useT(); const act = useAction()
  const [busy, setBusy] = useState(false)
  const isVideo = v => /\.(mp4|webm|mov)$/i.test(v || '')
  const pick = async e => { const f = e.target.files[0]; if (!f) return; setBusy(true); const r = await act(() => uploadFile(f)); setBusy(false); if (r?.url) onChange(r.url, r.type); e.target.value = '' }
  return (
    <div className="media-in">
      <div className="mi-prev">{value ? (isVideo(value) ? <video src={value} muted /> : <img src={imgUrl(value)} alt="" />) : <DIcon n={accept.includes('video') ? 'video' : 'image'} size={22} />}</div>
      <div className="mi-a">
        <label className="b ghost sm">{busy ? T('جارٍ الرفع…', 'Uploading…') : (label || T('رفع ملف', 'Upload'))}<input type="file" accept={accept} onChange={pick} hidden /></label>
        {value && <button type="button" className="b ghost sm" onClick={() => onChange('')}><DIcon n="trash" size={14} /></button>}
        <input className="in sm" value={value || ''} onChange={e => onChange(e.target.value)} placeholder={T('أو رابط / مفتاح صورة', 'or URL / image key')} dir="ltr" />
      </div>
    </div>
  )
}
export function GalleryInput({ value = [], onChange }) {
  const T = useT(); const act = useAction()
  const add = async e => { const files = [...e.target.files]; const urls = []; for (const f of files) { const r = await act(() => uploadFile(f)); if (r?.url) urls.push(r.url) } onChange([...value, ...urls]); e.target.value = '' }
  return (
    <div className="gal-in">
      {value.map((v, i) => <div key={v + i} className="gal-it"><img src={imgUrl(v)} alt="" /><button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))}><DIcon n="x" size={12} /></button></div>)}
      <label className="gal-add"><DIcon n="plus" /><span>{T('إضافة صور', 'Add photos')}</span><input type="file" accept="image/*" multiple hidden onChange={add} /></label>
    </div>
  )
}
export const imgUrl = v => (!v ? '' : v.includes('/') || v.startsWith('data:') ? v : bundledImg(v))

// ───────── Map pin (Leaflet / OpenStreetMap) ─────────
export function MapPin({ lat, lng, onChange, height = 260 }) {
  const ref = useRef(null), map = useRef(null), marker = useRef(null)
  const T = useT()
  useEffect(() => {
    let cancelled = false
    Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([L]) => {
      if (cancelled || !ref.current || map.current) return
      L = L.default || L
      const c = [lat || 33.5138, lng || 36.2765]
      map.current = L.map(ref.current, { zoomControl: true, attributionControl: true }).setView(c, lat ? 14 : 9)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map.current)
      const icon = L.divIcon({ className: 'mp-pin', html: '<span></span>', iconSize: [28, 36], iconAnchor: [14, 34] })
      marker.current = L.marker(c, { draggable: true, icon }).addTo(map.current)
      marker.current.on('dragend', () => { const p = marker.current.getLatLng(); onChange(+p.lat.toFixed(6), +p.lng.toFixed(6)) })
      map.current.on('click', e => { marker.current.setLatLng(e.latlng); onChange(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)) })
    })
    return () => { cancelled = true; if (map.current) { map.current.remove(); map.current = null } }
  }, [])
  useEffect(() => { if (marker.current && lat && lng) { const cur = marker.current.getLatLng(); if (Math.abs(cur.lat - lat) > 1e-6 || Math.abs(cur.lng - lng) > 1e-6) { marker.current.setLatLng([lat, lng]); map.current.setView([lat, lng], Math.max(map.current.getZoom(), 13)) } } }, [lat, lng])
  return (
    <div className="map-pin">
      <div ref={ref} style={{ height }} className="mp-map" />
      <div className="mp-co num" dir="ltr"><DIcon n="pin" size={13} /> {lat ? `${lat}, ${lng}` : T('اضغط على الخريطة لتحديد الموقع', 'Click the map to set the pin')}</div>
    </div>
  )
}

// ───────── Login ─────────
export function Login({ portal, onDone, extra }) {
  const T = useT(); const { lang, setLang } = useDash()
  const [f, setF] = useState({ identifier: '', password: '' })
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr(null)
    try { const r = await api('/auth/login', { method: 'POST', body: { ...f, portal } }); setToken(r.token); onDone() } catch (x) { setErr(errText(x, lang)) }
    setBusy(false)
  }
  return (
    <div className="login">
      <div className="login-art">
        <div className="la-glow" />
        <CrownMark size={64} />
        <h1>MONARCH</h1>
        <p>{portal === 'admin' ? T('لوحة الإدارة العليا — تحكم كامل بالمنصة', 'Super Admin — full platform control') : T('لوحة التاجر — أدر متجرك وعروضك', 'Merchant dashboard — run your store & offers')}</p>
        <span className="la-tag">The Ultimate Offers Experience</span>
      </div>
      <div className="login-form">
        <div className="seg-s login-lang">{[['ar', 'العربية'], ['en', 'English']].map(([k, l]) => <button key={k} className={lang === k ? 'on' : ''} onClick={() => setLang(k)}>{l}</button>)}</div>
        <form onSubmit={submit}>
          <h2>{T('تسجيل الدخول', 'Sign in')}</h2>
          <p className="muted">{portal === 'admin' ? T('للمشرفين وفريق العمل فقط', 'Staff and administrators only') : T('سجّل الدخول بحساب متجرك', 'Sign in with your store account')}</p>
          <Field label={T('البريد الإلكتروني', 'Email')}><input className="in" dir="ltr" autoComplete="username" value={f.identifier} onChange={e => setF({ ...f, identifier: e.target.value })} required /></Field>
          <Field label={T('كلمة المرور', 'Password')}><input className="in" dir="ltr" type="password" autoComplete="current-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} required /></Field>
          {err && <div className="alert bad"><DIcon n="alert" size={16} />{err}</div>}
          <button className="b primary block" disabled={busy}>{busy ? '…' : T('دخول', 'Sign in')}</button>
        </form>
        {extra}
      </div>
    </div>
  )
}

// ───────── App root (theme / lang / auth) ─────────
export function DashRoot({ portal, children }) {
  setPortal(portal)
  const [lang, setLangS] = useState(() => localStorage.getItem('monarch-dash-lang') || 'ar')
  const [theme, setThemeS] = useState(() => localStorage.getItem('monarch-dash-theme') || 'light')
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = dir; localStorage.setItem('monarch-dash-lang', lang) }, [lang])
  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('monarch-dash-theme', theme) }, [theme])
  const ctx = useMemo(() => ({ lang, dir, theme, setLang: setLangS, setTheme: setThemeS, portal }), [lang, theme])
  return <DashCtx.Provider value={ctx}><ToastHost>{children}</ToastHost></DashCtx.Provider>
}
export function ExportButtons({ path, name, query = '' }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const q = (query ? query + '&' : '?') + 'lang=' + lang
  return (
    <div className="row gap6">
      <button className="b ghost sm" onClick={() => act(() => download(`${path}.xlsx${q}`, `${name}.xlsx`))}><DIcon n="download" size={14} />Excel</button>
      <button className="b ghost sm" onClick={() => act(() => download(`${path}.pdf${q}`, `${name}.html`, true))}><DIcon n="print" size={14} />PDF</button>
    </div>
  )
}
export const typeIcon = t => ({ restaurant: 'utensils', cafe: 'coffee', store: 'bag', tourism: 'compass' })[t] || 'store'
export const typeName = (t, T) => ({ restaurant: T('مطاعم', 'Restaurants'), cafe: T('كافيهات', 'Cafés'), store: T('منتجات', 'Products'), tourism: T('السياحة والترفيه', 'Tourism & Leisure') })[t] || t
