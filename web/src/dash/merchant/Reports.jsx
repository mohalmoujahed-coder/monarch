import { useState } from 'react'
import { useT, useDash, useApi, Card, Kpi, Seg, Tabs, Table, Pager, AreaChart, BarChart, ExportButtons, StatusBadge, Badge, Loading, nf, money, compact, pct, fmtDate, ago, shortKey, PERIOD_ITEMS } from '../kit'
import { mcan } from './MerchantApp'

export default function Reports({ perms }) {
  const T = useT(); const { lang } = useDash()
  const [period, setPeriod] = useState('daily'); const [tab, setTab] = useState('offers'); const [offset, setOffset] = useState(0)
  const { data } = useApi('/merchant/reports', { period })
  const led = useApi(tab === 'statement' ? '/merchant/ledger' : null, { offset, limit: 50 })
  if (!data) return <Loading />
  const s = data.series, f = data.finance, labels = s.keys.map(k => shortKey(k, lang))
  const sum = a => a.reduce((x, y) => x + y, 0)
  const exp = mcan(perms, 'export_reports')
  const kind = period === 'yearly' ? 'monthly' : period
  return (
    <>
      <div className="toolbar">
        <Seg value={period} onChange={setPeriod} items={PERIOD_ITEMS(T)} /><div className="grow" />
        {exp && <><span className="muted" style={{ fontSize: 12 }}>{T('تقرير', 'Report')} {PERIOD_ITEMS(T).find(x => x[0] === kind)[1]}:</span><ExportButtons path={`/merchant/export/${kind}`} name={`monarch-${kind}-report`} /></>}
      </div>
      <div className="kpis">
        <Kpi tone="hero" icon="wallet" label={T('مبيعات الفترة', 'Period sales')} value={compact(sum(s.revenue))} />
        <Kpi icon="eye" label={T('زيارات المتجر', 'Store views')} value={compact(sum(s.storeViews))} />
        <Kpi icon="tag" label={T('مشاهدات العروض', 'Offer views')} value={compact(sum(s.offerViews))} />
        <Kpi icon="ticket" label={T('الحجوزات', 'Claims')} value={nf(sum(s.claims))} />
        <Kpi tone="green" icon="check" label={T('الاستخدامات', 'Redemptions')} value={nf(sum(s.redemptions))} sub={T('تحويل', 'Conv.') + ' ' + pct(sum(s.redemptions), sum(s.claims)) + '%'} />
        <Kpi tone="gold" icon="crown" label={T('الخصومات الممنوحة', 'Discounts given')} value={compact(sum(s.discounts))} />
      </div>
      <div className="grid g2">
        <Card title={T('المبيعات والخصومات', 'Sales & discounts')}><AreaChart labels={labels} series={[{ name: T('المبيعات', 'Sales'), data: s.revenue, color: '#6C2BD9' }, { name: T('الخصومات', 'Discounts'), data: s.discounts, color: '#D6B46A' }]} height={220} /></Card>
        <Card title={T('الحجوزات والاستخدام', 'Claims & redemptions')}><BarChart labels={labels} series={[{ name: T('حجوزات', 'Claims'), data: s.claims, color: '#6C2BD9' }, { name: T('استخدام', 'Redeemed'), data: s.redemptions, color: '#D6B46A' }]} height={220} fmt={nf} /></Card>
      </div>
      <div style={{ height: 16 }} />
      <Tabs value={tab} onChange={setTab} items={[['offers', T('أداء العروض', 'Offer performance')], ['customers', T('أكثر العملاء', 'Top customers')], ['statement', T('كشف الحساب والعمولات', 'Statement & commissions')]]} />
      {tab === 'offers' && <Card pad={false} actions={exp && <ExportButtons path="/merchant/export/offers" name="monarch-offers" />} title={T('كل العروض', 'All offers')}><div style={{ padding: '0 16px 16px' }}><Table rows={data.offers} columns={[
        { key: 'title_ar', label: T('العرض', 'Offer'), render: o => <b>{lang === 'ar' ? o.title_ar : o.title_en || o.title_ar}</b> },
        { key: 'status', label: T('الحالة', 'Status'), render: o => <StatusBadge s={o.ends_at < Date.now() ? 'expired' : o.status} /> },
        { key: 'price', label: T('السعر', 'Price'), num: true, money: true }, { key: 'views', label: T('مشاهدات', 'Views'), num: true }, { key: 'claims', label: T('حجوزات', 'Claims'), num: true },
        { key: 'redemptions', label: T('استخدام', 'Redeemed'), num: true }, { key: 'conv', label: T('التحويل', 'Conv.'), num: true, sortValue: o => o.redemptions / (o.claims || 1), render: o => pct(o.redemptions, o.claims) + '%' },
        { key: 'revenue', label: T('المبيعات', 'Sales'), num: true, money: true },
      ]} /></div></Card>}
      {tab === 'customers' && <Card pad={false}><div style={{ padding: 16 }}><Table rows={data.customers} empty="—" columns={[
        { key: 'name', label: T('العميل', 'Customer'), render: c => c.name || '#' + c.id }, { key: 'claims', label: T('حجوزات', 'Claims'), num: true }, { key: 'redemptions', label: T('استخدام', 'Redeemed'), num: true },
        { key: 'last', label: T('آخر زيارة', 'Last visit'), render: c => <span className="muted">{ago(c.last, lang)}</span> },
      ]} /></div></Card>}
      {tab === 'statement' && <>
        <div className="kpis">
          <Kpi icon="wallet" label={T('إجمالي المبيعات', 'Gross sales')} value={compact(f.gross)} sub={nf(f.redemptions) + ' ' + T('عملية', 'transactions')} />
          <Kpi tone="gold" icon="crown" label={T('عمولة MONARCH', 'MONARCH commission')} value={compact(f.commission)} sub={f.commission_rate + '%'} />
          <Kpi tone="green" icon="check" label={T('صافي المتجر', 'Store net')} value={compact(f.net)} />
          <Kpi icon="send" label={T('المسدَّد للمنصة', 'Paid to platform')} value={compact(f.paid)} />
          <Kpi tone={f.due > 0 ? 'amber' : 'green'} icon="clock" label={T('المستحق عليك', 'Amount due')} value={money(Math.max(0, f.due))} />
        </div>
        <Card pad={false} title={T('سجل العمليات', 'Ledger')} actions={exp && <ExportButtons path="/merchant/export/ledger" name="monarch-statement" />}><div style={{ padding: '0 16px 16px' }}>
          {!led.data ? <Loading /> : <><Table dense rows={led.data.rows.map(r => ({ ...r, k: r.kind + r.ref }))} rowKey="k" empty="—" columns={[
            { key: 'created_at', label: T('التاريخ', 'Date'), render: r => <span className="muted">{fmtDate(r.created_at, lang)}</span> },
            { key: 'kind', label: T('النوع', 'Type'), render: r => r.kind === 'payout' ? <Badge tone="green">{T('تسوية', 'Settlement')}</Badge> : <Badge tone="purple">{T('استخدام كوبون', 'Redemption')}</Badge> },
            { key: 'note', label: T('المرجع', 'Reference'), render: r => <span className="num muted">{r.note}</span> },
            { key: 'gross', label: T('المبلغ', 'Gross'), num: true, render: r => r.gross != null ? money(r.gross) : '—' },
            { key: 'commission', label: T('العمولة', 'Commission'), num: true, render: r => r.commission != null ? money(r.commission) : '—' },
            { key: 'net', label: T('الصافي', 'Net'), num: true, render: r => r.net != null ? money(r.net) : '—' },
            { key: 'amount', label: T('تسوية', 'Settlement'), num: true, render: r => r.amount != null ? <b className="num" style={{ color: 'var(--green)' }}>{money(r.amount)}</b> : '—' },
          ]} /><Pager offset={offset} limit={50} total={led.data.rows.length < 50 ? offset + led.data.rows.length : undefined} onChange={setOffset} /></>}
        </div></Card>
      </>}
    </>
  )
}
