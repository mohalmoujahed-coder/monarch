import { useEffect, useState } from 'react'
import { useT, useDash, useApi, useAction, useToast, api, download, Card, Kpi, Table, Pager, Search, Seg, Tabs, Drawer, Modal, Field, Toggle, GeoPicker, AreaChart, StatusBadge, Badge, ExportButtons, Loading, Empty, DIcon, nf, money, compact, fmtDate, ago, shortKey, pct, PERIOD_ITEMS, typeName } from '../kit'
import { can } from './AdminApp'
import { ReviewsTable } from './People'

// ═════════ Finance ═════════
export function Finance({ me }) {
  const T = useT(); const { lang } = useDash()
  const [period, setPeriod] = useState('daily'); const [tab, setTab] = useState('merchants'); const [offset, setOffset] = useState(0); const [ledgerM, setLedgerM] = useState('')
  const [pay, setPay] = useState(null)
  const { data, reload } = useApi('/admin/finance', { period })
  const ledger = useApi(tab === 'ledger' ? '/admin/finance/ledger' : null, { offset, limit: 50, merchant: ledgerM })
  if (!data) return <Loading />
  const t = data.totals, s = data.series
  return (
    <>
      <div className="toolbar"><Seg value={period} onChange={setPeriod} items={PERIOD_ITEMS(T)} /><div className="grow" />
        <span className="muted" style={{ fontSize: 12 }}>{T('تصدير:', 'Export:')}</span>
        <ExportButtons path="/admin/export/transactions" name="monarch-ledger" />
        <ExportButtons path={`/admin/export/${period === 'monthly' || period === 'yearly' ? 'monthly' : 'daily'}`} name="monarch-finance-report" />
      </div>
      <div className="kpis">
        <Kpi tone="hero" icon="wallet" label={T('إجمالي الإيرادات', 'Total revenue')} value={compact(t.revenue)} sub={nf(t.transactions) + ' ' + T('عملية', 'transactions')} />
        <Kpi tone="gold" icon="crown" label={T('عمولات المنصة', 'Platform commissions')} value={compact(t.commission)} />
        <Kpi icon="store" label={T('صافي التجار', 'Merchants net')} value={compact(t.net)} />
        <Kpi tone="green" icon="check" label={T('المسدَّد للمنصة', 'Paid to platform')} value={compact(t.paid)} />
        <Kpi tone="amber" icon="clock" label={T('المستحقات', 'Outstanding dues')} value={compact(t.due)} />
        <Kpi icon="chart" label={T('إيراد اليوم', 'Today revenue')} value={compact(t.todayRevenue)} sub={T('عمولة', 'commission') + ' ' + compact(t.todayCommission)} />
        <Kpi icon="chart" label={T('إيراد هذا الشهر', 'This month')} value={compact(t.monthRevenue)} sub={T('عمولة', 'commission') + ' ' + compact(t.monthCommission)} />
      </div>
      <Card title={T('الإيرادات والعمولات', 'Revenue & commissions')} actions={<div className="legend"><span><i style={{ background: '#6C2BD9' }} />{T('الإيرادات', 'Revenue')}</span><span><i style={{ background: '#D6B46A' }} />{T('العمولة', 'Commission')}</span></div>}>
        <AreaChart labels={s.keys.map(k => shortKey(k, lang))} series={[{ name: T('الإيرادات', 'Revenue'), data: s.revenue, color: '#6C2BD9' }, { name: T('العمولة', 'Commission'), data: s.profit, color: '#D6B46A' }]} height={250} />
      </Card>
      <div style={{ height: 16 }} />
      <Tabs value={tab} onChange={setTab} items={[['merchants', T('حسابات التجار', 'Merchant accounts')], ['ledger', T('سجل العمليات', 'Ledger')], ['payouts', T('الدفعات والتسويات', 'Payments & settlements'), data.payouts.length]]} />
      {tab === 'merchants' && <Card pad={false}><div style={{ padding: 16 }}><Table rows={data.merchants} empty="—" columns={[
        { key: 'name_ar', label: T('التاجر', 'Merchant'), render: r => <div className="cell-main"><div><b>{lang === 'ar' ? r.name_ar : r.name_en}</b><small>{typeName(r.type, T)}</small></div></div> },
        { key: 'redemptions', label: T('العمليات', 'Txns'), num: true }, { key: 'gross', label: T('المبيعات', 'Sales'), num: true, money: true },
        { key: 'commission_rate', label: '%', num: true, render: r => r.commission_rate + '%' }, { key: 'commission', label: T('العمولة', 'Commission'), num: true, money: true },
        { key: 'paid', label: T('المسدَّد', 'Paid'), num: true, money: true },
        { key: 'due', label: T('المستحق', 'Due'), num: true, render: r => <b className="num" style={{ color: r.due > 0 ? 'var(--amber)' : 'var(--green)' }}>{money(r.due)}</b> },
        ...(can(me, 'finance.manage') ? [{ key: 'a', label: '', sort: false, render: r => <button className="b soft sm" onClick={() => setPay(r)}><DIcon n="wallet" size={13} />{T('تسجيل دفعة', 'Record payment')}</button> }] : []),
      ]} /></div></Card>}
      {tab === 'ledger' && <Card pad={false}><div style={{ padding: 16 }}>
        <div className="toolbar"><select className="in" style={{ width: 240 }} value={ledgerM} onChange={e => { setLedgerM(e.target.value); setOffset(0) }}><option value="">{T('كل التجار', 'All merchants')}</option>{data.merchants.map(m => <option key={m.id} value={m.id}>{lang === 'ar' ? m.name_ar : m.name_en}</option>)}</select></div>
        {!ledger.data ? <Loading /> : <><Table dense rows={ledger.data.map(r => ({ ...r, k: r.kind + r.ref }))} rowKey="k" empty="—" columns={[
          { key: 'created_at', label: T('التاريخ', 'Date'), render: r => <span className="muted">{fmtDate(r.created_at, lang)}</span> },
          { key: 'kind', label: T('النوع', 'Type'), render: r => r.kind === 'payout' ? <Badge tone="green">{T('دفعة', 'Payment')}</Badge> : <Badge tone="purple">{T('استخدام عرض', 'Redemption')}</Badge> },
          { key: 'name_ar', label: T('التاجر', 'Merchant'), render: r => lang === 'ar' ? r.name_ar : r.name_en },
          { key: 'note', label: T('المرجع', 'Reference'), render: r => <span className="num muted">{r.note}</span> },
          { key: 'gross', label: T('المبلغ', 'Gross'), num: true, render: r => r.gross != null ? money(r.gross) : '—' },
          { key: 'commission', label: T('العمولة', 'Commission'), num: true, render: r => r.commission != null ? money(r.commission) : '—' },
          { key: 'amount', label: T('تسوية', 'Settlement'), num: true, render: r => r.amount != null ? <b className="num" style={{ color: 'var(--green)' }}>{money(r.amount)}</b> : '—' },
        ]} /><Pager offset={offset} limit={50} onChange={setOffset} /></>}
      </div></Card>}
      {tab === 'payouts' && <Card pad={false}><div style={{ padding: 16 }}><Table rows={data.payouts} empty={T('لا يوجد دفعات', 'No payments')} columns={[
        { key: 'created_at', label: T('التاريخ', 'Date'), render: r => fmtDate(r.created_at, lang) }, { key: 'name_ar', label: T('التاجر', 'Merchant'), render: r => lang === 'ar' ? r.name_ar : r.name_en },
        { key: 'direction', label: T('الاتجاه', 'Direction'), render: r => r.direction === 'merchant_to_platform' ? T('من التاجر للمنصة', 'Merchant → platform') : T('من المنصة للتاجر', 'Platform → merchant') },
        { key: 'method', label: T('الطريقة', 'Method') }, { key: 'reference', label: T('المرجع', 'Reference') }, { key: 'amount', label: T('المبلغ', 'Amount'), num: true, money: true }, { key: 'by_name', label: T('بواسطة', 'By') },
      ]} /></div></Card>}
      <PayoutModal m={pay} onClose={() => setPay(null)} onDone={() => { setPay(null); reload() }} />
    </>
  )
}
function PayoutModal({ m, onClose, onDone }) {
  const T = useT(); const act = useAction(); const { lang } = useDash()
  const [f, setF] = useState({ amount: '', direction: 'merchant_to_platform', method: 'cash', reference: '', note: '' })
  useEffect(() => { if (m) setF(x => ({ ...x, amount: Math.max(0, m.due) || '' })) }, [m])
  const save = async () => { if (await act(() => api('/admin/finance/payouts', { method: 'POST', body: { ...f, merchant_id: m.id, amount: Number(f.amount) } }), T('تم تسجيل الدفعة في السجل المالي', 'Payment recorded in ledger'))) onDone() }
  return (
    <Modal open={!!m} onClose={onClose} title={T('تسجيل دفعة — ', 'Record payment — ') + (m ? (lang === 'ar' ? m.name_ar : m.name_en) : '')} width={540}>
      {m && <div className="alert info"><DIcon n="wallet" size={16} />{T('المستحق الحالي: ', 'Current due: ')}<b className="num">{money(m.due)}</b> {T('ل.س', 'SYP')}</div>}
      <div className="form-grid" style={{ marginTop: 14 }}>
        <Field label={T('المبلغ (ل.س)', 'Amount (SYP)')}><input className="in num" type="number" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label={T('الاتجاه', 'Direction')}><select className="in" value={f.direction} onChange={e => setF({ ...f, direction: e.target.value })}><option value="merchant_to_platform">{T('سداد عمولة من التاجر', 'Commission paid by merchant')}</option><option value="platform_to_merchant">{T('استرداد / تسوية للتاجر', 'Refund / settlement to merchant')}</option></select></Field>
        <Field label={T('الطريقة', 'Method')}><select className="in" value={f.method} onChange={e => setF({ ...f, method: e.target.value })}><option value="cash">{T('نقداً', 'Cash')}</option><option value="bank">{T('تحويل بنكي', 'Bank transfer')}</option><option value="wallet">{T('محفظة إلكترونية', 'E-wallet')}</option></select></Field>
        <Field label={T('رقم المرجع', 'Reference')}><input className="in" dir="ltr" value={f.reference} onChange={e => setF({ ...f, reference: e.target.value })} /></Field>
        <Field label={T('ملاحظة', 'Note')} span={2}><input className="in" value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
      </div>
      <div className="modal-actions"><button className="b primary" disabled={!(Number(f.amount) > 0)} onClick={save}>{T('تسجيل', 'Record')}</button></div>
    </Modal>
  )
}

// ═════════ Notifications ═════════
export function Notifications() {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm, push } = useToast()
  const { data, reload } = useApi('/admin/notifications')
  const offers = useApi('/admin/offers', { status: 'live' }).data || []
  const empty = { title_ar: '', title_en: '', body_ar: '', body_en: '', kind: 'marketing', target_type: 'all', target_value: '', offer: '' }
  const [f, setF] = useState(empty)
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const KIND = { new_offer: T('عرض جديد', 'New offer'), expiring: T('عرض ينتهي قريباً', 'Expiring offer'), marketing: T('تسويقي', 'Marketing'), system: T('نظام', 'System'), direct: T('مباشر', 'Direct') }
  const TGT = { all: T('كل المستخدمين', 'All users'), geo: T('مدينة / منطقة', 'City / area'), section: T('مستخدمو قسم', 'Section users'), user: T('مستخدم', 'User') }
  const pickOffer = slug => { const o = offers.find(x => x.slug === slug); setF(x => ({ ...x, offer: slug, ...(o && !x.title_ar ? { title_ar: (x.kind === 'expiring' ? 'ينتهي قريباً: ' : 'جديد: ') + o.title_ar, body_ar: `${o.m_ar} — خصم ${Math.round((1 - o.price / o.old_price) * 100)}% لفترة محدودة`, title_en: (x.kind === 'expiring' ? 'Ending soon: ' : 'New: ') + (o.title_en || o.title_ar), body_en: `${o.m_en} — ${Math.round((1 - o.price / o.old_price) * 100)}% off for a limited time` } : {}) })) }
  const send = async () => {
    if (!await confirm({ title: T('إرسال الإشعار؟', 'Send notification?'), text: TGT[f.target_type], ok: T('إرسال', 'Send'), cancel: T('إلغاء', 'Cancel') })) return
    const r = await act(() => api('/admin/notifications', { method: 'POST', body: f }))
    if (r) { push(T(`تم الإرسال إلى ${nf(r.recipients)} مستخدم`, `Sent to ${nf(r.recipients)} users`)); setF(empty); reload() }
  }
  return (
    <div className="grid g-2-1" style={{ alignItems: 'start' }}>
      <Card title={T('سجل الإشعارات المرسلة', 'Sent notifications')}>
        {!data ? <Loading /> : <Table rows={data} empty={T('لم يتم إرسال إشعارات', 'Nothing sent yet')} columns={[
          { key: 'title_ar', label: T('الإشعار', 'Notification'), render: n => <div className="cell-main"><div><b>{lang === 'ar' ? n.title_ar : n.title_en || n.title_ar}</b><small>{lang === 'ar' ? n.body_ar : n.body_en || n.body_ar}</small></div></div> },
          { key: 'kind', label: T('النوع', 'Type'), render: n => <Badge tone={n.kind === 'marketing' ? 'gold' : 'purple'}>{KIND[n.kind] || n.kind}</Badge> },
          { key: 'target_type', label: T('الفئة', 'Audience'), render: n => <small>{TGT[n.target_type]}{n.target_label && n.target_type !== 'all' ? ' · ' + (n.target_type === 'geo' ? n.target_label.split(' › ').slice(-1)[0] : n.target_label) : ''}</small> },
          { key: 'recipients', label: T('المستلمون', 'Recipients'), num: true }, { key: 'reads', label: T('قُرئ', 'Read'), num: true, render: n => n.target_type === 'all' ? '—' : nf(n.reads) },
          { key: 'created_at', label: T('التاريخ', 'Date'), render: n => <span className="muted">{ago(n.created_at, lang)}</span> },
        ]} />}
      </Card>
      <Card title={T('إشعار جديد', 'New notification')}>
        <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
          <Field label={T('النوع', 'Type')}><Seg small value={f.kind} onChange={set('kind')} items={[['marketing', KIND.marketing], ['new_offer', KIND.new_offer], ['expiring', KIND.expiring]]} /></Field>
          {f.kind !== 'marketing' && <Field label={T('العرض', 'Offer')}><select className="in" value={f.offer} onChange={e => pickOffer(e.target.value)}><option value="">—</option>{offers.map(o => <option key={o.id} value={o.slug}>{lang === 'ar' ? o.title_ar : o.title_en || o.title_ar} — {lang === 'ar' ? o.m_ar : o.m_en}</option>)}</select></Field>}
          <Field label={T('الفئة المستهدفة', 'Audience')}><select className="in" value={f.target_type} onChange={e => setF({ ...f, target_type: e.target.value, target_value: '' })}><option value="all">{TGT.all}</option><option value="geo">{TGT.geo}</option><option value="section">{TGT.section}</option></select></Field>
          {f.target_type === 'geo' && <GeoPicker value={f.target_value ? Number(f.target_value) : null} onChange={v => setF({ ...f, target_value: v })} anyLevel />}
          {f.target_type === 'section' && <Field label={T('القسم', 'Section')}><select className="in" value={f.target_value} onChange={set('target_value')}><option value="">—</option><option value="restaurants">{T('مستخدمو المطاعم', 'Restaurant users')}</option><option value="cafes">{T('مستخدمو الكافيهات', 'Café users')}</option><option value="products">{T('مستخدمو المنتجات', 'Product users')}</option><option value="tourism">{T('مستخدمو الترفيه والسياحة', 'Entertainment users')}</option></select></Field>}
          <Field label={T('العنوان (عربي)', 'Title (Arabic)')}><input className="in" value={f.title_ar} onChange={set('title_ar')} /></Field>
          <Field label={T('النص (عربي)', 'Message (Arabic)')}><textarea className="in" rows={3} value={f.body_ar} onChange={set('body_ar')} /></Field>
          <Field label={T('العنوان (إنجليزي)', 'Title (English)')}><input className="in" dir="ltr" value={f.title_en} onChange={set('title_en')} /></Field>
          <Field label={T('النص (إنجليزي)', 'Message (English)')}><textarea className="in" dir="ltr" rows={2} value={f.body_en} onChange={set('body_en')} /></Field>
        </div>
        <button className="b primary block" disabled={!f.title_ar || !f.body_ar || (f.target_type !== 'all' && !f.target_value)} onClick={send}><DIcon n="send" size={15} />{T('إرسال الآن', 'Send now')}</button>
      </Card>
    </div>
  )
}

// ═════════ Support & complaints ═════════
export function Support({ me }) {
  const T = useT(); const { lang } = useDash()
  const [tab, setTab] = useState('tickets'); const [status, setStatus] = useState(''); const [kind, setKind] = useState(''); const [open, setOpen] = useState(null)
  const { data, reload } = useApi('/admin/tickets', { status, kind })
  const reviews = useApi(tab === 'reviews' ? '/admin/reviews' : null)
  const KIND = { support: T('دعم', 'Support'), complaint: T('شكوى', 'Complaint'), inquiry: T('استفسار', 'Inquiry'), report: T('بلاغ', 'Report') }
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[['tickets', T('التذاكر والشكاوى', 'Tickets & complaints')], ...(can(me, 'merchants.view') ? [['reviews', T('مراجعة التقييمات', 'Review moderation')]] : [])]} />
      {tab === 'tickets' ? <>
        <div className="toolbar">
          <Seg value={status} onChange={setStatus} items={[['', T('الكل', 'All')], ['open', T('مفتوحة', 'Open')], ['pending', T('تم الرد', 'Replied')], ['closed', T('مغلقة', 'Closed')]]} />
          <Seg value={kind} onChange={setKind} items={[['', T('كل الأنواع', 'All types')], ['complaint', KIND.complaint], ['support', KIND.support], ['report', KIND.report]]} />
        </div>
        <Card pad={false}><div style={{ padding: 16 }}>{!data ? <Loading /> : <Table rows={data} onRow={t => setOpen(t.id)} empty={T('لا يوجد تذاكر', 'No tickets')} columns={[
          { key: 'id', label: '#', num: true }, { key: 'subject', label: T('الموضوع', 'Subject'), render: t => <div className="cell-main"><div><b>{t.subject}</b><small>{t.from_name || '—'} · {t.from_role === 'merchant' ? T('تاجر', 'Merchant') : T('عميل', 'Customer')}{t.m_ar ? ' · ' + (lang === 'ar' ? t.m_ar : t.m_en) : ''}</small></div></div> },
          { key: 'kind', label: T('النوع', 'Type'), render: t => <Badge tone={t.kind === 'complaint' ? 'red' : 'grey'}>{KIND[t.kind]}</Badge> },
          { key: 'priority', label: T('الأولوية', 'Priority'), render: t => t.priority === 'high' ? <Badge tone="amber">{T('عالية', 'High')}</Badge> : <span className="muted">{T('عادية', 'Normal')}</span> },
          { key: 'msgs', label: T('رسائل', 'Msgs'), num: true }, { key: 'updated_at', label: T('آخر تحديث', 'Updated'), render: t => <span className="muted">{ago(t.updated_at, lang)}</span> },
          { key: 'status', label: T('الحالة', 'Status'), render: t => <StatusBadge s={t.status} /> },
        ]} />}</div></Card>
      </> : <Card pad={false}><div style={{ padding: 16 }}>{!reviews.data ? <Loading /> : <ReviewsTable rows={reviews.data} manage={can(me, 'merchants.manage')} onChanged={reviews.reload} />}</div></Card>}
      <TicketDrawer id={open} onClose={() => setOpen(null)} onChanged={reload} />
    </>
  )
}
function TicketDrawer({ id, onClose, onChanged }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const { data, reload } = useApi(id ? '/admin/tickets/' + id : null)
  const [body, setBody] = useState('')
  const reply = async () => { if (await act(() => api(`/admin/tickets/${id}/messages`, { method: 'POST', body: { body } }), T('تم إرسال الرد', 'Reply sent'))) { setBody(''); reload(); onChanged() } }
  const setStatus = async st => { if (await act(() => api('/admin/tickets/' + id, { method: 'PATCH', body: { status: st } }), T('تم', 'Done'))) { reload(); onChanged() } }
  const t = data?.ticket
  return (
    <Drawer open={!!id} onClose={onClose} width={640} title={t ? `#${t.id} · ${t.subject}` : '…'} actions={t && (t.status !== 'closed' ? <button className="b ghost sm" onClick={() => setStatus('closed')}><DIcon n="check" size={14} />{T('إغلاق', 'Close')}</button> : <button className="b ghost sm" onClick={() => setStatus('open')}>{T('إعادة فتح', 'Reopen')}</button>)}>
      {!data ? <Loading /> : <>
        <Card><dl className="kv"><dt>{T('من', 'From')}</dt><dd>{t.from_name || '—'} {t.from_phone && <span dir="ltr" className="muted">({t.from_phone})</span>}</dd><dt>{T('الحالة', 'Status')}</dt><dd><StatusBadge s={t.status} /></dd>{t.m_ar && <><dt>{T('التاجر', 'Merchant')}</dt><dd>{t.m_ar}</dd></>}<dt>{T('أُنشئت', 'Created')}</dt><dd>{fmtDate(t.created_at, lang)}</dd></dl></Card>
        <div className="thread">{data.messages.map(m => <div key={m.id} className={'msg' + (m.author_role === 'admin' ? ' mine' : '')}><small>{m.name || m.author_role} · {ago(m.created_at, lang)}</small>{m.body}</div>)}</div>
        <div className="msg-in"><textarea className="in" rows={2} value={body} onChange={e => setBody(e.target.value)} placeholder={T('اكتب الرد…', 'Write a reply…')} /><button className="b primary" disabled={!body.trim()} onClick={reply}><DIcon n="send" size={15} /></button></div>
      </>}
    </Drawer>
  )
}

// ═════════ Staff & permissions ═════════
const PERM_GROUPS = T => [
  [T('لوحة التحكم', 'Dashboard'), [['dashboard.view', T('عرض الإحصائيات', 'View analytics')]]],
  [T('المستخدمون', 'Users'), [['users.view', T('عرض المستخدمين', 'View users')], ['users.manage', T('حظر / تعطيل', 'Ban / disable')]]],
  [T('التجار', 'Merchants'), [['merchants.view', T('عرض التجار', 'View merchants')], ['merchants.manage', T('إضافة / تعديل / قبول', 'Add / edit / approve')]]],
  [T('العروض', 'Offers'), [['offers.view', T('عرض العروض', 'View offers')], ['offers.manage', T('إدارة العروض', 'Manage offers')], ['offers.approve', T('الموافقة على العروض', 'Approve offers')], ['offers.override_quota', T('تجاوز حصة عرض لمرة واحدة', 'One-shot offer quota override')]]],
  [T('المحتوى', 'Content'), [['categories.manage', T('الأقسام والتصنيفات', 'Sections & categories')], ['geo.manage', T('المناطق الجغرافية', 'Geography')], ['ads.manage', T('الإعلانات', 'Ads')], ['notifications.send', T('إرسال الإشعارات', 'Send notifications')]]],
  [T('المالية', 'Finance'), [['finance.view', T('عرض المالية', 'View finance')], ['finance.manage', T('تسجيل الدفعات', 'Record payments')]]],
  [T('الاشتراكات والولاء', 'Subscriptions & loyalty'), [
    ['subscriptions.view', T('عرض الاشتراكات', 'View subscriptions')], ['subscriptions.manage', T('إدارة الاشتراكات', 'Manage subscriptions')],
    ['subscriptions.plans.manage', T('إدارة الخطط', 'Manage plans')], ['subscriptions.payments.review', T('مراجعة المدفوعات', 'Review payments')],
    ['subscriptions.overrides.manage', T('تجاوز الحدود', 'Override limits')], ['commissions.view', T('عرض العمولات', 'View commissions')],
    ['commissions.manage', T('ضبط العمولات', 'Set commissions')], ['loyalty.view', T('عرض الولاء', 'View loyalty')],
    ['loyalty.manage', T('ضبط الولاء', 'Configure loyalty')], ['loyalty.adjust_points', T('تعديل النقاط', 'Adjust points')],
    ['usage.view', T('عرض الاستخدام', 'View usage')], ['invoice_reports.view', T('مبيعات معلَنة', 'Reported sales')],
    ['monetization.audit.view', T('تدقيق التسعير', 'Monetization audit')],
  ]],
  [T('النظام', 'System'), [['support.manage', T('الدعم والشكاوى', 'Support')], ['staff.manage', T('إدارة الموظفين', 'Manage staff')], ['audit.view', T('سجل النشاط', 'Audit log')], ['settings.manage', T('الإعدادات', 'Settings')], ['backup.manage', T('النسخ الاحتياطي', 'Backups')]]],
]
// Labels for the role presets served by GET /admin/staff (single source of truth: the server's Access role presets).
// A preset is only a starting point: it fills the boxes, the owner can still adjust them, and only permissions the
// current admin holds are applied (the server caps them the same way).
const PRESET_LABEL = T => ({ general_manager: T('مدير عام للتشغيل', 'General manager'), finance: T('محاسب / مالية', 'Finance'), support: T('خدمة العملاء', 'Customer support'), merchants: T('مسؤول التجار', 'Merchant manager'), content: T('محتوى وإعلانات', 'Content & ads'), limited: T('عرض الإحصائيات فقط', 'Dashboard only') })
export function Staff({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const { data, reload } = useApi('/admin/staff')
  const [edit, setEdit] = useState(null)
  if (!data) return <Loading />
  const del = async u => { if (await confirm({ title: T('حذف حساب ', 'Delete ') + u.name + '?', ok: T('حذف', 'Delete'), cancel: T('إلغاء', 'Cancel'), danger: true })) act(() => api('/admin/staff/' + u.id, { method: 'DELETE' }), T('تم الحذف', 'Deleted')).then(reload) }
  return (
    <>
      <div className="toolbar"><div className="alert info" style={{ margin: 0 }}><DIcon n="shield" size={16} />{T('المالك يملك كل الصلاحيات ولا يمكن لأي مشرف تعديل صلاحياته أو حذفه. لا يمكن لأي مشرف منح صلاحيات لا يملكها.', 'The owner has every permission and cannot be edited or deleted. Admins can never grant permissions they do not hold.')}</div><div className="grow" /><button className="b primary" onClick={() => setEdit({})}><DIcon n="plus" size={16} />{T('إضافة مشرف', 'Add admin')}</button></div>
      <Card pad={false}><div style={{ padding: 16 }}><Table rows={data.staff} columns={[
        { key: 'name', label: T('الموظف', 'Staff'), render: u => <div className="cell-main"><span className="logo-sq" style={{ background: u.is_owner ? 'linear-gradient(135deg,#F3E2B0,#A9823A)' : '#2A1458', color: u.is_owner ? '#2A1E06' : '#fff' }}>{u.name[0]}</span><div><b>{u.name}</b><small>{u.email}</small></div></div> },
        { key: 'role', label: T('الدور', 'Role'), render: u => u.is_owner ? <Badge tone="gold">{T('المالك', 'Owner')}</Badge> : u.role === 'super_admin' ? <Badge tone="purple">{T('مدير عام', 'Super admin')}</Badge> : <Badge>{T('مشرف', 'Admin')}</Badge> },
        { key: 'permissions', label: T('الصلاحيات', 'Permissions'), render: u => <span className="muted">{u.role === 'super_admin' ? T('كل الصلاحيات', 'All permissions') : `${u.permissions.length} / ${data.permissions.length}`}</span> },
        { key: 'last_seen_at', label: T('آخر نشاط', 'Last active'), render: u => <span className="muted">{ago(u.last_seen_at, lang)}</span> },
        { key: 'status', label: T('الحالة', 'Status'), render: u => <StatusBadge s={u.status} /> },
        { key: 'a', label: '', sort: false, render: u => u.is_owner ? <span className="muted"><DIcon n="shield" size={14} /> {T('محمي', 'Protected')}</span> : <div className="row gap6"><button className="b ghost sm" onClick={() => setEdit(u)}><DIcon n="edit" size={13} />{T('الصلاحيات', 'Permissions')}</button>{u.id !== me.id && <button className="b ghost sm" onClick={() => del(u)}><DIcon n="trash" size={13} /></button>}</div> },
      ]} /></div></Card>
      <StaffForm u={edit} me={me} all={data.permissions} presets={data.presets || {}} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />
    </>
  )
}
function StaffForm({ u, me, all, presets, onClose, onSaved }) {
  const T = useT(); const act = useAction()
  const [f, setF] = useState({})
  useEffect(() => { if (u) setF({ name: u.name || '', email: u.email || '', phone: u.phone || '', password: '', role: u.role || 'admin', status: u.status || 'active', permissions: u.permissions || ['dashboard.view'] }) }, [u])
  const mine = me.role === 'super_admin' ? all : me.permissions
  const toggle = p => setF(x => ({ ...x, permissions: x.permissions.includes(p) ? x.permissions.filter(y => y !== p) : [...x.permissions, p] }))
  const save = async () => {
    const body = { ...f }; if (!body.password) delete body.password
    if (await act(() => u.id ? api('/admin/staff/' + u.id, { method: 'PATCH', body }) : api('/admin/staff', { method: 'POST', body }), T('تم الحفظ', 'Saved'))) onSaved()
  }
  return (
    <Modal open={!!u} onClose={onClose} title={u?.id ? T('تعديل المشرف', 'Edit admin') : T('مشرف جديد', 'New admin')} width={820}>
      <div className="form-grid">
        <Field label={T('الاسم', 'Name')}><input className="in" value={f.name || ''} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={T('البريد الإلكتروني', 'Email')}><input className="in" dir="ltr" value={f.email || ''} disabled={!!u?.id} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
        <Field label={u?.id ? T('كلمة مرور جديدة (اختياري)', 'New password (optional)') : T('كلمة المرور', 'Password')}><input className="in" dir="ltr" type="text" value={f.password || ''} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
        {me.is_owner ? <Field label={T('الدور', 'Role')}><select className="in" value={f.role} onChange={e => setF({ ...f, role: e.target.value })}><option value="admin">{T('مشرف بصلاحيات محددة', 'Admin (scoped)')}</option><option value="super_admin">{T('مدير عام (كل الصلاحيات)', 'Super admin (all)')}</option></select></Field>
          : <Field label={T('الحالة', 'Status')}><Toggle value={f.status === 'active'} onChange={v => setF({ ...f, status: v ? 'active' : 'disabled' })} label={f.status === 'active' ? T('نشط', 'Active') : T('معطّل', 'Disabled')} /></Field>}
        {me.is_owner && u?.id && <Field label={T('الحالة', 'Status')}><Toggle value={f.status === 'active'} onChange={v => setF({ ...f, status: v ? 'active' : 'disabled' })} label={f.status === 'active' ? T('نشط', 'Active') : T('معطّل', 'Disabled')} /></Field>}
        {f.role !== 'super_admin' && <>
          <div className="form-sec">{T('الصلاحيات', 'Permissions')}</div>
          <div className="span3 row gap6" style={{ flexWrap: 'wrap' }}><span className="muted" style={{ fontSize: 12 }}>{T('قوالب جاهزة:', 'Presets:')}</span>{Object.entries(presets).map(([k, ps]) => <button key={k} type="button" className="b ghost sm" data-preset={k} onClick={() => setF(x => ({ ...x, permissions: ps.filter(p => mine.includes(p)) }))}>{PRESET_LABEL(T)[k] || k}</button>)}</div>
          <div className="span3" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {PERM_GROUPS(T).map(([g, ps]) => <div key={g}><div className="fld-l" style={{ marginBottom: 6 }}>{g}</div><div className="perm-grid">{ps.map(([p, l]) => { const allowed = mine.includes(p); return <label key={p} className={'perm' + (allowed ? '' : ' dis')} title={allowed ? '' : T('لا تملك هذه الصلاحية لمنحها', 'You cannot grant a permission you do not hold')}><input type="checkbox" disabled={!allowed} checked={f.permissions?.includes(p) || false} onChange={() => toggle(p)} />{l}</label> })}</div></div>)}
          </div>
        </>}
      </div>
      <div className="modal-actions"><button className="b primary" disabled={!f.name || !f.email || (!u?.id && (f.password || '').length < 8)} onClick={save}>{T('حفظ', 'Save')}</button></div>
    </Modal>
  )
}

// ═════════ Audit & login logs ═════════
export function Audit() {
  const T = useT(); const { lang } = useDash()
  const [tab, setTab] = useState('audit'); const [q, setQ] = useState(''); const [offset, setOffset] = useState(0)
  useEffect(() => setOffset(0), [tab, q])
  const { data } = useApi(tab === 'audit' ? '/admin/audit' : '/admin/logins', { q, offset, limit: 50 })
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[['audit', T('سجل العمليات', 'Activity log')], ['logins', T('سجل الدخول', 'Login log')]]} />
      {tab === 'audit' && <div className="toolbar"><Search value={q} onChange={setQ} placeholder={T('ابحث بالإجراء أو الكيان…', 'Search action or entity…')} /></div>}
      <Card pad={false}><div style={{ padding: 16 }}>
        {!data ? <Loading /> : tab === 'audit' ? <Table dense rows={data} empty="—" columns={[
          { key: 'created_at', label: T('الوقت', 'Time'), render: r => <span className="muted num">{fmtDate(r.created_at, lang)}</span> },
          { key: 'name', label: T('المستخدم', 'User'), render: r => <div><b>{r.name || '—'}</b> <small className="muted">{r.role}</small></div> },
          { key: 'action', label: T('الإجراء', 'Action'), render: r => <Badge tone={/delete|ban|reject|suspend/.test(r.action) ? 'red' : /create|approve|active/.test(r.action) ? 'green' : 'purple'}>{r.action}</Badge> },
          { key: 'entity', label: T('الكيان', 'Entity'), render: r => <span className="num">{r.entity}{r.entity_id ? ' #' + r.entity_id : ''}</span> },
          { key: 'details', label: T('التفاصيل', 'Details'), render: r => <small className="muted" style={{ display: 'block', maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.details}>{r.details}</small> },
          { key: 'ip', label: 'IP', render: r => <span className="num muted">{r.ip}</span> },
        ]} /> : <Table dense rows={data} empty="—" columns={[
          { key: 'created_at', label: T('الوقت', 'Time'), render: r => <span className="muted num">{fmtDate(r.created_at, lang)}</span> },
          { key: 'identifier', label: T('المعرّف', 'Identifier'), render: r => <span dir="ltr">{r.identifier}</span> }, { key: 'name', label: T('المستخدم', 'User'), render: r => r.name ? `${r.name} (${r.role})` : '—' },
          { key: 'success', label: T('النتيجة', 'Result'), render: r => r.success ? <Badge tone="green">{T('ناجح', 'Success')}</Badge> : <Badge tone="red">{T('فشل', 'Failed')}</Badge> },
          { key: 'ip', label: 'IP', render: r => <span className="num muted">{r.ip}</span> }, { key: 'ua', label: T('الجهاز', 'Device'), render: r => <small className="muted" style={{ display: 'block', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.ua}</small> },
        ]} />}
        <Pager offset={offset} limit={50} total={data && data.length < 50 ? offset + data.length : undefined} onChange={setOffset} />
      </div></Card>
    </>
  )
}

// ═════════ Settings & backup ═════════
export function Settings({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const settings = useApi(can(me, 'settings.manage') ? '/admin/settings' : null)
  const backups = useApi(can(me, 'backup.manage') ? '/admin/backups' : null)
  const [f, setF] = useState(null)
  useEffect(() => { if (settings.data) setF(settings.data) }, [settings.data])
  const save = () => act(() => api('/admin/settings', { method: 'PUT', body: f }), T('تم حفظ الإعدادات', 'Settings saved')).then(r => r && settings.reload())
  return (
    <div className="grid g2" style={{ alignItems: 'start' }}>
      {can(me, 'settings.manage') && <Card title={T('إعدادات التطبيق', 'App settings')}>
        {!f ? <Loading /> : <>
          <div className="form-grid">
            <Field label={T('اسم التطبيق', 'App name')}><input className="in" value={f.appName || ''} onChange={e => setF({ ...f, appName: e.target.value })} /></Field>
            <Field label={T('العملة', 'Currency')}><input className="in" dir="ltr" value={f.currency || ''} onChange={e => setF({ ...f, currency: e.target.value })} /></Field>
            <Field label={T('هاتف الدعم', 'Support phone')}><input className="in" dir="ltr" value={f.supportPhone || ''} onChange={e => setF({ ...f, supportPhone: e.target.value })} /></Field>
            <Field label={T('بريد الدعم', 'Support email')}><input className="in" dir="ltr" value={f.supportEmail || ''} onChange={e => setF({ ...f, supportEmail: e.target.value })} /></Field>
            <Field label={T('العمولة الافتراضية %', 'Default commission %')}><input className="in num" type="number" value={f.defaultCommission ?? 10} onChange={e => setF({ ...f, defaultCommission: e.target.value })} /></Field>
            <Field label={T('نطاق "بالقرب منك" (كم)', '"Near you" radius (km)')} hint={T('يحدد العروض القريبة التي تظهر للمستخدم', 'Controls which nearby offers users see')}><input className="in num" type="number" value={f.nearbyRadiusKm ?? 25} onChange={e => setF({ ...f, nearbyRadiusKm: e.target.value })} /></Field>
            <Field label={T('تسجيل التجار', 'Merchant sign-ups')}><Toggle value={f.allowRegistration !== false} onChange={v => setF({ ...f, allowRegistration: v })} label={T('السماح بطلبات تسجيل جديدة', 'Allow new applications')} /></Field>
            <Field label={T('شاشة OTP للتطبيق', 'App OTP screen')} hint={T('عند الإيقاف يتجاوز التطبيق رمز SMS في الدخول والتسجيل. أعد التشغيل بعد ضبط بوابة الرسائل.', 'When off, the app skips the SMS code for sign-in and sign-up. Turn it back on after the SMS gateway is configured.')}><Toggle value={f.otpEnabled !== false} onChange={v => setF({ ...f, otpEnabled: v })} label={f.otpEnabled !== false ? T('مفعّلة', 'On') : T('متوقفة', 'Off')} /></Field>
            <Field label={T('وضع الصيانة', 'Maintenance mode')}><Toggle value={!!f.maintenance} onChange={v => setF({ ...f, maintenance: v })} label={f.maintenance ? T('مفعّل', 'On') : T('متوقف', 'Off')} /></Field>
          </div>
          <div className="modal-actions"><button className="b primary" onClick={save}>{T('حفظ', 'Save')}</button></div>
        </>}
      </Card>}
      {can(me, 'backup.manage') && <Card title={T('النسخ الاحتياطي لقاعدة البيانات', 'Database backups')} sub={T('نسخة كاملة متسقة من قاعدة البيانات الموحدة', 'Full consistent snapshot of the unified database')} actions={<button className="b primary sm" onClick={() => act(() => api('/admin/backups', { method: 'POST' }), T('تم إنشاء نسخة احتياطية', 'Backup created')).then(() => backups.reload())}><DIcon n="db" size={14} />{T('نسخة الآن', 'Back up now')}</button>}>
        {!backups.data ? <Loading /> : <Table dense rows={backups.data} rowKey="file" empty={T('لا يوجد نسخ', 'No backups')} columns={[
          { key: 'file', label: T('الملف', 'File'), render: b => <span className="num">{b.file}</span> }, { key: 'size', label: T('الحجم', 'Size'), num: true, render: b => (b.size / 1048576).toFixed(1) + ' MB' },
          { key: 'at', label: T('التاريخ', 'Date'), render: b => <span className="muted">{fmtDate(b.at, lang)}</span> },
          { key: 'a', label: '', sort: false, render: b => <button className="b ghost sm" onClick={() => act(() => download('/admin/backups/' + b.file, b.file))}><DIcon n="download" size={13} /></button> },
        ]} />}
      </Card>}
    </div>
  )
}
