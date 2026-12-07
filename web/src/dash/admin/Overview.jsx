import { useEffect, useState } from 'react'
import { useT, useDash, useApi, Card, Kpi, Seg, AreaChart, BarChart, Donut, BarList, Loading, nf, compact, money, ago, shortKey, PERIOD_ITEMS, StatusBadge, ExportButtons, pct } from '../kit'

export default function Overview({ go }) {
  const T = useT(); const { lang } = useDash()
  const [period, setPeriod] = useState('daily')
  const { data, reload } = useApi('/admin/overview', { period })
  const [tick, setTick] = useState(Date.now())
  useEffect(() => { const id = setInterval(() => { reload(); setTick(Date.now()) }, 30000); return () => clearInterval(id) }, [period])
  if (!data) return <Loading />
  const k = data.kpis, s = data.series
  const labels = s.keys.map(x => shortKey(x, lang))
  const nm = (o, a = 'name_ar', e = 'name_en') => (lang === 'ar' ? o[a] : o[e] || o[a])
  return (
    <>
      <div className="toolbar">
        <span className="live-dot">{T('مباشر', 'Live')}</span><span className="muted" style={{ fontSize: 12 }}>{T('آخر تحديث', 'Updated')} {ago(tick, lang)}</span>
        <div className="grow" />
        <Seg value={period} onChange={setPeriod} items={PERIOD_ITEMS(T)} />
        <ExportButtons path={`/admin/export/${period === 'monthly' || period === 'yearly' ? 'monthly' : 'daily'}`} name="monarch-report" />
      </div>
      <div className="kpis">
        <Kpi tone="hero" icon="wallet" label={T('إجمالي الإيرادات', 'Total revenue')} value={compact(k.revenue)} sub={T('ل.س — مبيعات العروض المستخدمة', 'SYP — redeemed offer sales')} />
        <Kpi tone="gold" icon="crown" label={T('ربح المنصة', 'Platform profit')} value={compact(k.profit)} sub={T('عمولات', 'commissions') + ' · ' + pct(k.profit, k.revenue) + '%'} />
        <Kpi icon="users" label={T('إجمالي المستخدمين', 'Total users')} value={nf(k.totalUsers)} sub={'+' + nf(k.newUsersToday) + ' ' + T('اليوم', 'today') + ' · +' + nf(k.newUsers30) + ' ' + T('خلال 30 يوماً', 'in 30 days')} onClick={() => go('users')} />
        <Kpi tone="green" icon="chart" label={T('النشطون يومياً / شهرياً', 'DAU / MAU')} value={nf(k.dau) + ' / ' + nf(k.mau)} sub={T('نسبة الالتصاق', 'Stickiness') + ' ' + pct(k.dau, k.mau) + '%'} />
        <Kpi icon="store" label={T('التجار', 'Merchants')} value={nf(k.merchants)} sub={nf(k.activeMerchants) + ' ' + T('نشط', 'active') + ' · ' + nf(k.pendingMerchants) + ' ' + T('بانتظار الموافقة', 'pending')} onClick={() => go('merchants')} />
        <Kpi tone="amber" icon="tag" label={T('العروض المنشورة', 'Published offers')} value={nf(k.publishedOffers)} sub={nf(k.expiredOffers) + ' ' + T('منتهية', 'expired') + ' · ' + nf(k.pendingOffers) + ' ' + T('للمراجعة', 'to review')} onClick={() => go('offers')} />
        <Kpi icon="ticket" label={T('مرات الحصول على العروض', 'Offer claims')} value={nf(k.claims)} sub={'+' + nf(k.claimsToday) + ' ' + T('اليوم', 'today')} />
        <Kpi tone="green" icon="check" label={T('مرات الاستخدام', 'Redemptions')} value={nf(k.redemptions)} sub={'+' + nf(k.redemptionsToday) + ' ' + T('اليوم', 'today') + ' · ' + T('تحويل', 'conv.') + ' ' + pct(k.redemptions, k.claims) + '%'} />
      </div>

      <div className="grid g-2-1">
        <Card title={T('الإيرادات وربح المنصة', 'Revenue & platform profit')} sub={T('ل.س — حسب الفترة المختارة', 'SYP — by selected period')} actions={<div className="legend"><span><i style={{ background: '#6C2BD9' }} />{T('الإيرادات', 'Revenue')}</span><span><i style={{ background: '#D6B46A' }} />{T('الربح', 'Profit')}</span></div>}>
          <AreaChart labels={labels} series={[{ name: T('الإيرادات', 'Revenue'), data: s.revenue, color: '#6C2BD9' }, { name: T('الربح', 'Profit'), data: s.profit, color: '#D6B46A' }]} height={270} />
        </Card>
        <Card title={T('أكثر المدن نشاطاً', 'Top cities')} sub={T('حسب عدد الحصول على العروض', 'by offer claims')}>
          <BarList items={data.topCities.slice(0, 7).map(c => ({ label: lang === 'ar' ? c.ar : c.en, sub: lang === 'ar' ? c.gov : c.govEn, value: c.claims }))} />
        </Card>
      </div>

      <div className="grid g3" style={{ marginTop: 16 }}>
        <Card title={T('الحجوزات مقابل الاستخدام', 'Claims vs redemptions')} actions={<div className="legend"><span><i style={{ background: '#6C2BD9' }} />{T('حجز', 'Claims')}</span><span><i style={{ background: '#17695F' }} />{T('استخدام', 'Redeemed')}</span></div>}>
          <BarChart labels={labels} series={[{ name: T('حجز', 'Claims'), data: s.claims, color: '#6C2BD9' }, { name: T('استخدام', 'Redeemed'), data: s.redemptions, color: '#17695F' }]} />
        </Card>
        <Card title={T('المستخدمون', 'Users')} actions={<div className="legend"><span><i style={{ background: '#17695F' }} />{T('نشطون', 'Active')}</span><span><i style={{ background: '#D6B46A' }} />{T('جدد', 'New')}</span></div>}>
          <AreaChart labels={labels} series={[{ name: T('نشطون', 'Active'), data: s.activeUsers, color: '#17695F' }, { name: T('جدد', 'New'), data: s.newUsers, color: '#D6B46A' }]} height={220} fmt={nf} />
        </Card>
        <Card title={T('أكثر الأقسام طلباً', 'Top categories')}>
          <Donut items={data.topCategories.slice(0, 6).map(c => ({ label: lang === 'ar' ? c.ar : c.en, value: c.claims }))} />
        </Card>
      </div>

      <div className="grid g2" style={{ marginTop: 16 }}>
        <Card title={T('العروض الأفضل أداءً', 'Top performing offers')}>
          <ul className="feed">{data.topOffers.map(o => (
            <li key={o.id}><span className="pct-pill">-{Math.round((1 - o.price / o.old_price) * 100)}%</span><div><b>{lang === 'ar' ? o.title_ar : o.title_en || o.title_ar}</b><small>{o.merchant && nm(o.merchant)} · {nf(o.views)} {T('مشاهدة', 'views')}</small></div><span className="num">{nf(o.claims)} / <b>{nf(o.redemptions)}</b></span></li>
          ))}</ul>
        </Card>
        <Card title={T('آخر النشاطات', 'Recent activity')} sub={T('حجوزات واستخدامات العروض لحظياً', 'Live claims & redemptions')}>
          <ul className="feed">{data.recent.map(c => (
            <li key={c.code}><span className={'dot' + (c.status === 'redeemed' ? ' g' : '')} /><div><b>{c.uname || T('عميل', 'Customer')}</b> <span className="muted">{c.status === 'redeemed' ? T('استخدم', 'redeemed') : T('حصل على', 'claimed')}</span><small>{lang === 'ar' ? c.title_ar : c.title_en || c.title_ar} · {nm(c)}</small></div><span className="muted" style={{ fontSize: 11.5 }}>{ago(c.created_at, lang)}</span></li>
          ))}</ul>
        </Card>
      </div>
    </>
  )
}
