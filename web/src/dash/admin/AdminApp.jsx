import { useEffect, useState } from 'react'
import { DashRoot, Shell, Login, useDash, useT, api, getToken, setToken, onUnauthorized, useHashRoute, Loading } from '../kit'
import Overview from './Overview'
import { Users, Merchants } from './People'
import { Offers, Categories, Geography, Banners } from './Catalog'
import { Finance, Notifications, Support, Staff, Audit, Settings } from './Platform'
import { Coupons, Expenses, Documents, Pages } from './Operations'
import { Monetization } from './Monetization'

export const can = (me, p) => !!me && (me.role === 'super_admin' || (me.permissions || []).includes(p))

function AdminInner() {
  const T = useT()
  const [me, setMe] = useState(null)
  const [state, setState] = useState(getToken() ? 'checking' : 'login')
  const [route, go] = useHashRoute('overview')
  const [counts, setCounts] = useState({})
  const loadMe = () => api('/auth/me').then(u => { if (u.role === 'merchant') throw new Error('wrong'); setMe(u); setState('in') }).catch(() => { setToken(null); setState('login') })
  useEffect(() => { if (state === 'checking') loadMe() }, [state])
  useEffect(() => onUnauthorized(() => { setToken(null); setMe(null); setState('login') }), [])
  // pending-work badges (live)
  useEffect(() => {
    if (state !== 'in') return
    const f = () => can(me, 'dashboard.view') && api('/admin/overview', { query: { period: 'daily' } }).then(d => setCounts({ merchants: d.kpis.pendingMerchants, offers: d.kpis.pendingOffers, support: d.kpis.openTickets })).catch(() => { })
    f(); const id = setInterval(f, 45000); return () => clearInterval(id)
  }, [state, route.page])
  if (state === 'checking') return <Loading />
  if (state === 'login') return <Login portal="admin" onDone={() => setState('checking')} />
  const NAV = [
    { group: T('الرئيسية', 'Main') },
    can(me, 'dashboard.view') && { k: 'overview', icon: 'grid', label: T('نظرة عامة', 'Overview') },
    can(me, 'users.view') && { k: 'users', icon: 'users', label: T('المستخدمون', 'Users') },
    can(me, 'merchants.view') && { k: 'merchants', icon: 'store', label: T('التجار', 'Merchants'), badge: counts.merchants },
    can(me, 'merchants.view') && { k: 'documents', icon: 'list', label: T('وثائق التجار', 'Merchant documents') },
    can(me, 'offers.view') && { k: 'offers', icon: 'tag', label: T('العروض', 'Offers'), badge: counts.offers },
    can(me, 'offers.view') && { k: 'coupons', icon: 'ticket', label: T('الكوبونات', 'Coupons') },
    { group: T('المحتوى', 'Content') },
    can(me, 'offers.view') && { k: 'categories', icon: 'layers', label: T('الأقسام والتصنيفات', 'Sections & categories') },
    can(me, 'dashboard.view') && { k: 'geo', icon: 'pin', label: T('المناطق الجغرافية', 'Geography') },
    can(me, 'ads.manage') && { k: 'banners', icon: 'image', label: T('الإعلانات والبانرات', 'Ads & banners') },
    can(me, 'notifications.send') && { k: 'notifications', icon: 'bell', label: T('الإشعارات', 'Notifications') },
    can(me, 'settings.manage') && { k: 'pages', icon: 'edit', label: T('صفحات المحتوى', 'Content pages') },
    { group: T('الأعمال', 'Business') },
    can(me, 'finance.view') && { k: 'finance', icon: 'wallet', label: T('المالية', 'Finance') },
    can(me, 'finance.view') && { k: 'expenses', icon: 'chart', label: T('المصاريف وصافي الربح', 'Expenses & net profit') },
    (can(me, 'subscriptions.view') || can(me, 'commissions.view') || can(me, 'loyalty.view')) && { k: 'monetization', icon: 'crown', label: T('الاشتراكات والعمولات والولاء', 'Subscriptions, commissions & loyalty') },
    can(me, 'support.manage') && { k: 'support', icon: 'chat', label: T('الدعم والشكاوى', 'Support & complaints'), badge: counts.support },
    { group: T('الأمان', 'Security') },
    can(me, 'staff.manage') && { k: 'staff', icon: 'key', label: T('الموظفون والصلاحيات', 'Staff & permissions') },
    can(me, 'audit.view') && { k: 'audit', icon: 'shield', label: T('سجل النشاط', 'Activity log') },
    (can(me, 'settings.manage') || can(me, 'backup.manage')) && { k: 'settings', icon: 'cog', label: T('الإعدادات والنسخ الاحتياطي', 'Settings & backup') },
  ].filter(Boolean).filter((x, i, a) => !x.group || (a[i + 1] && !a[i + 1].group))
  const pages = NAV.filter(x => x.k)
  const page = pages.find(p => p.k === route.page) ? route.page : pages[0]?.k
  const P = { overview: Overview, users: Users, merchants: Merchants, offers: Offers, categories: Categories, geo: Geography, banners: Banners, finance: Finance, expenses: Expenses, coupons: Coupons, documents: Documents, pages: Pages, notifications: Notifications, support: Support, staff: Staff, audit: Audit, settings: Settings, monetization: Monetization }[page]
  const roleLabel = me.is_owner ? T('المالك · مدير عام', 'Owner · Super Admin') : me.role === 'super_admin' ? T('مدير عام', 'Super Admin') : T('مشرف', 'Admin')
  const logout = () => { api('/auth/logout', { method: 'POST' }).catch(() => { }); setToken(null); setMe(null); setState('login') }
  return (
    <Shell nav={NAV} route={{ ...route, page }} go={go} user={{ ...me, roleLabel }} title={pages.find(p => p.k === page)?.label} onLogout={logout} portalLabel={T('الإدارة العليا', 'Super Admin')}>
      {P ? <P me={me} args={route.args} go={go} /> : <p className="muted">{T('لا توجد صلاحيات مسندة لحسابك', 'No permissions assigned to your account')}</p>}
    </Shell>
  )
}
export default function AdminApp() { return <DashRoot portal="admin"><AdminInner /></DashRoot> }
