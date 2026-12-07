import { useState } from 'react'
import { useT, useDash, useApi, Card, Kpi, Seg, Table, AreaChart, BarChart, BarList, StatusBadge, Loading, Empty, nf, money, compact, pct, ago, shortKey, PERIOD_ITEMS, imgUrl, fmtDate, DIcon } from '../kit'

export default function Home({ store, go, perms, employee, counts }) {
  const T = useT(); const { lang } = useDash()
  const [period, setPeriod] = useState('daily')
  const { data } = useApi('/merchant/overview', { period })
  const allowOffers = !employee || (employee.permissions || []).includes('offers.manage')
  const offerList = useApi(allowOffers ? '/merchant/offers' : null)
  if (!data) return <Loading />
  const k = data.kpis, a = data.all, s = data.series
  const labels = s.keys.map(x => shortKey(x, lang))
  const PL = { daily: T('آخر 30 يوماً', 'Last 30 days'), weekly: T('آخر 12 أسبوعاً', 'Last 12 weeks'), monthly: T('آخر 12 شهراً', 'Last 12 months'), yearly: T('آخر 5 سنوات', 'Last 5 years') }[period]
  const conv = pct(k.redemptions, k.claims)
  const name = o => (lang === 'ar' ? o.title_ar : o.title_en || o.title_ar)
  const soon = (offerList.data || []).filter(o => o.live && o.ends_at && o.ends_at > Date.now() && o.ends_at - Date.now() <= 7 * 864e5).sort((a, b) => a.ends_at - b.ends_at).slice(0, 4)
  const canCreate = allowOffers && perms?.create_offers !== false && (counts?.running || 0) < (Number(perms?.max_offers) || 50)
  return (
    <>
      <div className="m-priority">
        <div className="m-kpis">
          <button type="button" onClick={() => go('offers')}><b>{nf(k.activeOffers)}</b><span>{T('عروض نشطة', 'Active offers')}</span></button>
          <button type="button" onClick={() => go('redeem')}><b>{nf(k.redemptions)}</b><span>{T('استخدامات', 'Redemptions')}</span></button>
          <div><b>{compact(k.offerViews)}</b><span>{T('مشاهدات العروض', 'Offer views')}</span></div>
        </div>
        {canCreate && <button type="button" className="b primary" onClick={() => go('offers', 'new')}><DIcon n="plus" size={16} />{T('عرض جديد', 'New offer')}</button>}
        {allowOffers && <div className="card" style={{ padding: '14px 14px 6px' }}>
          <b>{T('تنتهي خلال أسبوع', 'Ending within 7 days')}</b>
          {soon.length ? <div className="m-list">{soon.map(o => (
            <button type="button" key={o.id} className="m-row" onClick={() => go('offers')}>
              <span className="m-thumb" style={{ backgroundImage: o.img ? `url(${imgUrl(o.img)})` : undefined }} />
              <span className="grow"><b>{name(o)}</b><small>{T('حتى', 'until')} {fmtDate(o.ends_at, lang, false)}</small></span>
            </button>
          ))}</div> : <p className="muted">{T('لا توجد عروض تنتهي هذا الأسبوع', 'No offers end this week')}</p>}
        </div>}
        <div className="card" style={{ padding: '14px 14px 6px' }}>
          <b>{T('آخر الحجوزات', 'Latest claims')}</b>
          {data.recent?.length ? <div className="m-list">{data.recent.slice(0, 4).map(r => (
            <button type="button" key={r.code} className="m-row" onClick={() => go('redeem')}>
              <span className="grow"><b>{name(r)}</b><small>{r.name || '—'} · {ago(r.created_at, lang)}</small></span>
              <StatusBadge s={r.status} />
            </button>
          ))}</div> : <p className="muted">{T('لا يوجد حجوزات بعد', 'No claims yet')}</p>}
        </div>
      </div>
      <div className="toolbar">
        <div><h2 style={{ margin: 0, fontSize: 18 }}>{T('أهلاً،', 'Welcome,')} {lang === 'ar' ? store.name_ar : store.name_en}</h2><small className="muted">{PL} · {T('بيانات مباشرة من المنصة', 'Live platform data')}</small></div>
        <div className="grow" /><Seg value={period} onChange={setPeriod} items={PERIOD_ITEMS(T)} />
      </div>
      <div className="kpis">
        <Kpi tone="hero" icon="wallet" label={T('المبيعات عبر MONARCH', 'Sales via MONARCH')} value={compact(k.revenue)} sub={T('الإجمالي', 'All-time') + ' ' + compact(a.revenue)} />
        <Kpi icon="eye" label={T('زيارات المتجر', 'Store views')} value={compact(k.storeViews)} />
        <Kpi icon="tag" label={T('مشاهدات العروض', 'Offer views')} value={compact(k.offerViews)} />
        <Kpi icon="ticket" label={T('الحجوزات', 'Claims')} value={nf(k.claims)} sub={nf(k.customers) + ' ' + T('عميل', 'customers')} onClick={() => go('redeem')} />
        <Kpi tone="green" icon="check" label={T('الاستخدامات', 'Redemptions')} value={nf(k.redemptions)} sub={T('نسبة التحويل', 'Conversion') + ' ' + conv + '%'} />
        <Kpi tone="gold" icon="crown" label={T('الخصومات الممنوحة', 'Discounts given')} value={compact(k.discounts)} />
        <Kpi tone="amber" icon="star" label={T('التقييم', 'Rating')} value={a.rating ? a.rating.toFixed(1) : '—'} sub={nf(a.reviews) + ' ' + T('تقييم', 'reviews')} onClick={() => go('reviews')} />
        <Kpi icon="layers" label={T('العروض النشطة', 'Active offers')} value={nf(k.activeOffers)} sub={k.pendingOffers ? nf(k.pendingOffers) + ' ' + T('بانتظار الموافقة', 'pending approval') : null} onClick={() => go('offers')} />
      </div>
      <div className="grid g-2-1">
        <Card title={T('المبيعات والخصومات', 'Sales & discounts')} actions={<div className="legend"><span><i style={{ background: '#6C2BD9' }} />{T('المبيعات', 'Sales')}</span><span><i style={{ background: '#D6B46A' }} />{T('الخصومات', 'Discounts')}</span></div>}>
          <AreaChart labels={labels} series={[{ name: T('المبيعات', 'Sales'), data: s.revenue, color: '#6C2BD9' }, { name: T('الخصومات', 'Discounts'), data: s.discounts, color: '#D6B46A' }]} height={240} />
        </Card>
        <Card title={T('أفضل العروض', 'Top offers')} sub={T('حسب الحجوزات', 'By claims')}>
          {data.top.length ? <BarList items={data.top.map(o => ({ label: name(o), sub: nf(o.redemptions) + ' ' + T('استخدام', 'redeemed'), value: o.claims }))} /> : <Empty text={T('لا يوجد عروض بعد', 'No offers yet')} />}
        </Card>
      </div>
      <div style={{ height: 16 }} />
      <div className="grid g2">
        <Card title={T('الزيارات والمشاهدات', 'Views')} actions={<div className="legend"><span><i style={{ background: '#17695F' }} />{T('المتجر', 'Store')}</span><span><i style={{ background: '#6C2BD9' }} />{T('العروض', 'Offers')}</span></div>}>
          <AreaChart labels={labels} series={[{ name: T('زيارات المتجر', 'Store views'), data: s.storeViews, color: '#17695F' }, { name: T('مشاهدات العروض', 'Offer views'), data: s.offerViews, color: '#6C2BD9' }]} height={210} fmt={nf} />
        </Card>
        <Card title={T('الحجوزات مقابل الاستخدام', 'Claims vs redemptions')} actions={<div className="legend"><span><i style={{ background: '#6C2BD9' }} />{T('حجوزات', 'Claims')}</span><span><i style={{ background: '#D6B46A' }} />{T('استخدام', 'Redeemed')}</span></div>}>
          <BarChart labels={labels} series={[{ name: T('حجوزات', 'Claims'), data: s.claims, color: '#6C2BD9' }, { name: T('استخدام', 'Redeemed'), data: s.redemptions, color: '#D6B46A' }]} height={210} fmt={nf} />
        </Card>
      </div>
      <div style={{ height: 16 }} />
      <div className="grid g2">
        <Card title={T('آخر الحجوزات', 'Latest claims')} actions={<button className="b ghost sm" onClick={() => go('redeem')}>{T('استخدام كوبون', 'Redeem a coupon')}</button>} pad={false}><div style={{ padding: '0 16px 16px' }}>
          <Table dense rows={data.recent} rowKey="code" empty={T('لا يوجد حجوزات بعد', 'No claims yet')} columns={[
            { key: 'code', label: T('الرمز', 'Code'), render: r => <span className="num">{r.code}</span> },
            { key: 'title_ar', label: T('العرض', 'Offer'), render: r => name(r) }, { key: 'name', label: T('العميل', 'Customer'), render: r => r.name || '—' },
            { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> }, { key: 'created_at', label: '', render: r => <span className="muted">{ago(r.created_at, lang)}</span> },
          ]} />
        </div></Card>
        <Card title={T('أداء الفروع', 'Branch performance')} actions={<button className="b ghost sm" onClick={() => go('branches')}>{T('إدارة الفروع', 'Manage branches')}</button>} pad={false}><div style={{ padding: '0 16px 16px' }}>
          <Table dense rows={data.branches} columns={[
            { key: 'name_ar', label: T('الفرع', 'Branch'), render: b => lang === 'ar' ? b.name_ar : b.name_en || b.name_ar },
            { key: 'claims', label: T('حجوزات', 'Claims'), num: true }, { key: 'redemptions', label: T('استخدام', 'Redeemed'), num: true }, { key: 'revenue', label: T('المبيعات', 'Sales'), num: true, money: true },
          ]} />
        </div></Card>
      </div>
    </>
  )
}
