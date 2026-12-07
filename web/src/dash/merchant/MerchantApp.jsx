import { useEffect, useState } from 'react'
import { DashRoot, Shell, Login, Modal, Seg, Field, GeoPicker, useDash, useT, useAction, api, getToken, setToken, onUnauthorized, useHashRoute, Loading, DIcon, CrownMark, typeName } from '../kit'
import Home from './Home'
import { Offers, Redeem } from './Offers'
import { Store, Branches } from './Store'
import Reports from './Reports'
import { Reviews, Inbox } from './Inbox'
import { Employees, Documents } from './Team'
import Subscription from './Subscription'
import Loyalty from './Loyalty'

// merchant-level feature flags set by the admin (permissions JSON on the merchant row)
export const mcan = (perms, k) => perms?.[k] !== false

function useWide(px) {
  const q = `(min-width: ${px}px)`
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const f = () => setOn(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [q])
  return on
}

function AccountHub({ user, links, go, onLogout }) {
  const T = useT(); const { lang, setLang, theme, setTheme } = useDash()
  return (
    <div className="acct">
      <div className="acct-me"><span className="d-av">{(user?.name || 'M')[0]}</span><div><b>{user?.name}</b><small>{user?.roleLabel}</small></div></div>
      <div className="acct-list" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {links.map(l => (
          <button type="button" key={l.k} className="acct-link" onClick={() => go(l.k)}>
            <DIcon n={l.icon} size={18} /><span>{l.label}</span>{l.badge ? <i className="d-badge">{l.badge}</i> : null}<DIcon n="chev" size={16} />
          </button>
        ))}
      </div>
      <div className="card acct-card" style={{ padding: 16 }}>
        <div className="row between"><b>{T('اللغة', 'Language')}</b><div className="seg-s">{[['ar', 'العربية'], ['en', 'English']].map(([k, l]) => <button type="button" key={k} className={lang === k ? 'on' : ''} onClick={() => setLang(k)}>{l}</button>)}</div></div>
        <div className="row between"><b>{T('المظهر', 'Appearance')}</b><div className="seg-s"><button type="button" className={theme === 'light' ? 'on' : ''} onClick={() => setTheme('light')}>{T('فاتح', 'Light')}</button><button type="button" className={theme === 'dark' ? 'on' : ''} onClick={() => setTheme('dark')}>{T('داكن', 'Dark')}</button></div></div>
      </div>
      <button type="button" className="b danger" onClick={onLogout}><DIcon n="logout" size={16} />{T('تسجيل الخروج', 'Sign out')}</button>
    </div>
  )
}

function MobileBar({ items, route, go, counts, label }) {
  const on = it => it.k === 'offers' ? route.page === 'offers' : route.page === it.k
  const centered = items.length === 5 && items.some(it => it.k === 'redeem')
  return (
    <nav className={'m-tabbar' + (centered ? ' with-qr' : '')} aria-label={label}>
      {items.map(it => (
        <button type="button" key={it.k} className={'m-tab' + (it.k === 'redeem' ? ' qr' : '') + (on(it) ? ' on' : '')} style={centered ? { gridColumn: it.col } : undefined} aria-current={on(it) ? 'page' : undefined} aria-label={it.k === 'redeem' ? it.label : undefined} onClick={() => go(it.k)}>
          {it.k === 'redeem' ? <span className="m-plus"><DIcon n="qr" size={22} /></span> : <DIcon n={it.icon} size={18} />}
          <span>{it.label}</span>
          {it.k === 'offers' && counts.offers > 0 ? <i className="m-count">{counts.offers}</i> : null}
        </button>
      ))}
    </nav>
  )
}

function MerchantInner() {
  const T = useT(); const { lang } = useDash()
  const [me, setMe] = useState(null); const [store, setStore] = useState(null); const [perms, setPerms] = useState({}); const [emp, setEmp] = useState(null)
  const [state, setState] = useState(getToken() ? 'checking' : 'login')
  const [route, go] = useHashRoute('home')
  const [counts, setCounts] = useState({})
  const load = () => Promise.all([api('/auth/me'), api('/merchant/me')]).then(([u, s]) => { if (u.role !== 'merchant') throw new Error('wrong_portal'); setMe(u); setStore(s.store); setPerms(s.permissions || {}); setEmp(s.employee || null); setState('in') }).catch(() => { setToken(null); setState('login') })
  useEffect(() => { if (state === 'checking') load() }, [state])
  useEffect(() => onUnauthorized(() => { setToken(null); setMe(null); setState('login') }), [])
  const active = store?.status === 'active'
  const desktop = useWide(1024)
  const pollOffers = !emp || (emp.permissions || []).includes('offers.manage')
  const pollInbox = !emp || (emp.permissions || []).includes('support')
  useEffect(() => {
    if (state !== 'in' || !active || (!pollOffers && !pollInbox)) return
    const f = () => Promise.all([
      pollOffers ? api('/merchant/offers') : Promise.resolve([]),
      pollInbox ? api('/merchant/tickets') : Promise.resolve([]),
    ]).then(([o, t]) => setCounts({
      offers: o.filter(x => x.status === 'rejected').length,
      inbox: t.filter(x => x.status === 'open' && x.channel === 'merchant').length,
      running: o.filter(x => ['active', 'pending', 'paused'].includes(x.status) && !x.expired).length,
    })).catch(() => { })
    f(); const id = setInterval(f, 60000); return () => clearInterval(id)
  }, [state, active, route.page, pollOffers, pollInbox])
  useEffect(() => { if (desktop && route.page === 'account') location.hash = '/store' }, [desktop, route.page])
  if (state === 'checking') return <Loading />
  if (state === 'login') return <Login portal="merchant" onDone={() => setState('checking')} extra={<RegisterLink />} />

  // employees (cashiers / managers) only see the areas their permissions allow — the server enforces the same rules
  const ec = p => !emp || (emp.permissions || []).includes(p)
  const NAV = active ? [
    { group: T('المتجر', 'Store') },
    ec('reports.view') && { k: 'home', icon: 'grid', label: T('الرئيسية', 'Home') },
    ec('redeem') && { k: 'redeem', icon: 'qr', label: T('استخدام الكوبونات', 'Redeem coupons') },
    ec('offers.manage') && { k: 'offers', icon: 'tag', label: T('العروض', 'Offers'), badge: counts.offers },
    ec('branches.manage') && { k: 'branches', icon: 'pin', label: T('الفروع', 'Branches') },
    ec('store.edit') && { k: 'store', icon: 'store', label: T('ملف المتجر', 'Store profile') },
    !emp && { k: 'team', icon: 'users', label: T('الموظفون والصلاحيات', 'Employees & permissions') },
    !emp && { k: 'documents', icon: 'list', label: T('الوثائق', 'Documents') },
    { group: T('الأداء', 'Performance') },
    ec('reports.view') && { k: 'reports', icon: 'chart', label: T('التقارير والحسابات', 'Reports & statement') },
    ec('subscription.view') && { k: 'subscription', icon: 'crown', label: T('الاشتراك والعمولة', 'Subscription & commission') },
    (ec('loyalty.manage') || ec('reports.view')) && { k: 'loyalty', icon: 'star', label: T('الولاء', 'Loyalty') },
    { group: T('التواصل', 'Communication') },
    ec('reviews.reply') && { k: 'reviews', icon: 'star', label: T('التقييمات', 'Reviews') },
    ec('support') && { k: 'inbox', icon: 'chat', label: T('الرسائل والدعم', 'Messages & support'), badge: counts.inbox },
  ].filter(Boolean).filter((x, i, a) => !x.group || (a[i + 1] && !a[i + 1].group)) : [{ group: T('المتجر', 'Store') }, { k: 'store', icon: 'store', label: T('ملف المتجر', 'Store profile') }, !emp && { k: 'documents', icon: 'list', label: T('الوثائق', 'Documents') }].filter(Boolean)
  const pages = NAV.filter(x => x.k)
  const page = route.page === 'account' && !desktop ? 'account' : (pages.find(p => p.k === route.page) ? route.page : pages[0]?.k)
  const P = { home: Home, redeem: Redeem, offers: Offers, branches: Branches, store: Store, reports: Reports, reviews: Reviews, inbox: Inbox, team: Employees, documents: Documents, subscription: Subscription, loyalty: Loyalty }[page]
  const logout = () => { api('/auth/logout', { method: 'POST' }).catch(() => { }); setToken(null); setMe(null); setState('login') }
  const storeName = store ? (lang === 'en' ? store.name_en : store.name_ar) : ''
  const roleLabel = me.name + ' · ' + (emp ? T('موظف', 'Employee') : typeName(store.type, T))
  const tabs = [
    active && ec('reports.view') && { k: 'home', col: 1, icon: 'grid', label: T('الرئيسية', 'Home') },
    active && ec('offers.manage') && { k: 'offers', col: 2, icon: 'tag', label: T('العروض', 'Offers') },
    active && ec('redeem') && { k: 'redeem', col: 3, icon: 'qr', label: T('استخدم الكوبون', 'Use coupon') },
    active && ec('reports.view') && { k: 'reports', col: 4, icon: 'chart', label: T('الإحصائيات', 'Analytics') },
    { k: 'account', col: 5, icon: 'users', label: T('حسابي', 'Account') },
  ].filter(Boolean)
  const hubLinks = [
    active && ec('branches.manage') && { k: 'branches', icon: 'pin', label: T('الفروع', 'Branches') },
    ((active && ec('store.edit')) || !active) && { k: 'store', icon: 'store', label: T('ملف المتجر', 'Store profile') },
    active && !emp && { k: 'team', icon: 'users', label: T('الموظفون والصلاحيات', 'Employees & permissions') },
    !emp && { k: 'documents', icon: 'list', label: T('الوثائق', 'Documents') },
    active && ec('reviews.reply') && { k: 'reviews', icon: 'star', label: T('التقييمات', 'Reviews') },
    active && ec('support') && { k: 'inbox', icon: 'chat', label: T('الرسائل والدعم', 'Messages & support'), badge: counts.inbox },
    active && ec('subscription.view') && { k: 'subscription', icon: 'crown', label: T('الاشتراك والعمولة', 'Subscription & commission') },
    active && (ec('loyalty.manage') || ec('reports.view')) && { k: 'loyalty', icon: 'star', label: T('الولاء', 'Loyalty') },
  ].filter(Boolean)
  const user = { ...me, name: storeName, roleLabel }
  return (
    <Shell merchant nav={NAV} route={{ ...route, page }} go={go} user={user} title={page === 'account' ? T('حسابي', 'Account') : pages.find(p => p.k === page)?.label} onLogout={logout} portalLabel={T('لوحة التاجر', 'Merchant')}
      leading={<div className="m-brand"><CrownMark size={22} id="dcg-m" /><div><b>MONARCH</b><small>{storeName}</small></div></div>}
      badge={<>
        {active && ec('support') && <button type="button" className="icon-b m-only m-bell" onClick={() => go('inbox')} aria-label={T('الرسائل والدعم', 'Messages & support')}>{counts.inbox > 0 && <i className="m-dot" />}<DIcon n="bell" size={18} /></button>}
        <button type="button" className="m-avatar" onClick={() => go('account')} aria-label={T('حسابي', 'Account')}>{(storeName || 'M')[0]}</button>
      </>}
      bottom={<MobileBar items={tabs} route={route} go={go} counts={counts} label={T('تنقل الجوال', 'Mobile')} />}>
      <StatusBanner status={store.status} />
      {page === 'account' ? <AccountHub user={user} links={hubLinks} go={go} onLogout={logout} /> : P ? <P store={store} perms={perms} employee={emp} counts={counts} args={route.args} go={go} reloadStore={load} readOnly={!active && store.status !== 'pending'} /> : <p className="muted">{T('لا توجد صلاحيات مسندة لحسابك', 'No permissions assigned to your account')}</p>}
    </Shell>
  )
}

function StatusBanner({ status }) {
  const T = useT()
  if (status === 'active') return null
  const M = {
    pending: [T('متجرك قيد المراجعة', 'Your store is under review'), T('سيقوم فريق MONARCH بمراجعة طلبك قريباً. يمكنك الآن استكمال ملف المتجر (الشعار، الصور، العنوان، ساعات العمل) لتسريع الموافقة. ستُفعّل باقي الأقسام فور القبول.', 'The MONARCH team will review your application shortly. Complete your store profile now (logo, photos, address, hours) to speed up approval. All other sections unlock once approved.'), ''],
    rejected: [T('تم رفض طلب المتجر', 'Store application rejected'), T('تواصل مع فريق الدعم لمعرفة التفاصيل وإعادة التقديم.', 'Contact support for details and to re-apply.'), 'red'],
    suspended: [T('تم إيقاف المتجر مؤقتاً', 'Store suspended'), T('عروضك مخفية عن العملاء حالياً. تواصل مع الإدارة.', 'Your offers are hidden from customers. Please contact the administration.'), 'red'],
  }[status] || ['', '', '']
  return <div className={'status-banner ' + M[2]}><DIcon n={status === 'pending' ? 'clock' : 'alert'} size={22} /><div><b>{M[0]}</b><p>{M[1]}</p></div></div>
}

// ───────── Merchant self sign-up (creates a pending store in the same DB) ─────────
function RegisterLink() {
  const T = useT(); const [open, setOpen] = useState(false); const [done, setDone] = useState(false)
  return <>
    <div className="reg-cta">{done ? <span style={{ color: 'var(--green)' }}><DIcon n="check" size={15} /> {T('تم استلام طلبك — سجّل الدخول لمتابعة حالة المراجعة', 'Application received — sign in to follow its review')}</span>
      : <>{T('لست شريكاً بعد؟', 'Not a partner yet?')} <button className="lnk" onClick={() => setOpen(true)}>{T('سجّل متجرك في MONARCH', 'Register your store on MONARCH')}</button></>}</div>
    <Register open={open} onClose={() => setOpen(false)} onDone={() => { setOpen(false); setDone(true) }} />
  </>
}
function Register({ open, onClose, onDone }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const [f, setF] = useState({ type: 'restaurant', name_ar: '', name_en: '', category: '', contact_name: '', email: '', phone: '', password: '', locality_id: null, address_ar: '' })
  const [cats, setCats] = useState([])
  useEffect(() => { if (open && !cats.length) api('/catalog/categories').then(setCats).catch(() => { }) }, [open])
  const SEC = { restaurant: 'restaurants', cafe: 'cafes', store: 'products', tourism: 'tourism' }
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const submit = async () => { if (await act(() => api('/auth/register-merchant', { method: 'POST', body: f }), T('تم إرسال الطلب', 'Application sent'))) onDone() }
  return (
    <Modal open={open} onClose={onClose} title={T('تسجيل متجر جديد', 'Register a new store')} width={720}>
      <div className="form-grid">
        <Field label={T('القسم', 'Section')} span={2}><Seg value={f.type} onChange={k => setF({ ...f, type: k, category: '' })} items={['restaurant', 'cafe', 'store', 'tourism'].map(k => [k, typeName(k, T)])} /></Field>
        <Field label={T('التصنيف', 'Category')}><select className="in" value={f.category} onChange={set('category')}><option value="">—</option>{cats.filter(c => c.section === SEC[f.type] && !c.parent_id).map(c => <option key={c.id} value={c.key}>{lang === 'ar' ? c.ar : c.en}</option>)}</select></Field>
        <Field label={T('اسم المتجر (عربي)', 'Store name (Arabic)')}><input className="in" value={f.name_ar} onChange={set('name_ar')} /></Field>
        <Field label={T('اسم المتجر (إنجليزي)', 'Store name (English)')}><input className="in" dir="ltr" value={f.name_en} onChange={set('name_en')} /></Field>
        <Field label={T('اسم المسؤول', 'Contact person')}><input className="in" value={f.contact_name} onChange={set('contact_name')} /></Field>
        <Field label={T('البريد الإلكتروني', 'Email')}><input className="in" dir="ltr" type="email" value={f.email} onChange={set('email')} /></Field>
        <Field label={T('الهاتف', 'Phone')}><input className="in" dir="ltr" value={f.phone} onChange={set('phone')} placeholder="09xx xxx xxx" /></Field>
        <Field label={T('كلمة المرور', 'Password')} hint={T('8 أحرف على الأقل', 'At least 8 characters')}><input className="in" dir="ltr" type="password" value={f.password} onChange={set('password')} /></Field>
        <div className="form-sec">{T('موقع المتجر', 'Store location')}</div>
        <div className="span3"><GeoPicker value={f.locality_id} onChange={set('locality_id')} /></div>
        <Field label={T('العنوان التفصيلي', 'Street address')} span={3}><input className="in" value={f.address_ar} onChange={set('address_ar')} /></Field>
      </div>
      <div className="modal-actions"><button className="b ghost" onClick={onClose}>{T('إلغاء', 'Cancel')}</button><button className="b primary" disabled={!f.name_ar || !f.email || f.password.length < 8 || !f.locality_id} onClick={submit}>{T('إرسال الطلب', 'Submit application')}</button></div>
    </Modal>
  )
}

export default function MerchantApp() { return <DashRoot portal="merchant"><MerchantInner /></DashRoot> }
