import { useState } from 'react'
import { useT, useDash, useApi, useAction, api, Card, Table, Tabs, Modal, Field, Badge, StatusBadge, Loading, DIcon, money, fmtDate, Kpi, Donut, BarList, nf, toInputDate, fromInputDate } from '../kit'

const can = (me, p) => !!me && (me.role === 'super_admin' || (me.permissions || []).includes(p))

const BILLING = T => ({ commission_only: T('عمولة فقط', 'Commission only'), fixed_subscription: T('اشتراك ثابت', 'Fixed subscription'), hybrid_subscription: T('هجين', 'Hybrid') })
const PAID = T => ({ paid: T('مدفوع', 'Paid'), unpaid: T('غير مدفوع', 'Unpaid'), pending: T('قيد المراجعة', 'In review'), na: T('لا ينطبق', 'N/A') })

export function Monetization({ me }) {
  const T = useT()
  const [tab, setTab] = useState('plans')
  const items = [
    can(me, 'subscriptions.view') && ['plans', T('الخطط', 'Plans')],
    can(me, 'subscriptions.view') && ['subs', T('الاشتراكات', 'Subscriptions')],
    can(me, 'subscriptions.manage') && ['roll', T('انتقال', 'Rollout')],
    can(me, 'subscriptions.view') && ['stats', T('الإحصائيات', 'Statistics')],
    can(me, 'subscriptions.payments.review') && ['pay', T('المدفوعات', 'Payments')],
    can(me, 'commissions.view') && ['com', T('العمولات', 'Commissions')],
    can(me, 'loyalty.view') && ['loy', T('الولاء', 'Loyalty')],
    can(me, 'invoice_reports.view') && ['rep', T('مبيعات معلَنة', 'Reported sales')],
    can(me, 'usage.view') && ['use', T('الاستخدام', 'Usage')],
    can(me, 'monetization.audit.view') && ['box', T('صندوق الأحداث', 'Outbox')],
  ].filter(Boolean)
  return (
    <>
      <div className="alert info" style={{ marginBottom: 14 }}><DIcon n="shield" size={16} />{T('العمولة من سعر العرض فقط. الولاء من سعر العرض × نسبة المدير. فاتورة العميل إحصائية ولا تدخل في أي احتساب.', 'Commission is from offer price only. Loyalty is offer price × admin rate. Customer invoices are statistical and never enter calculations.')}</div>
      <Tabs value={tab} onChange={setTab} items={items} />
      {tab === 'plans' && <Plans me={me} />}
      {tab === 'subs' && <Subs me={me} />}
      {tab === 'roll' && <Rollout me={me} />}
      {tab === 'stats' && <Stats />}
      {tab === 'pay' && <Pays me={me} />}
      {tab === 'com' && <Coms me={me} />}
      {tab === 'loy' && <Loy me={me} />}
      {tab === 'rep' && <Rep />}
      {tab === 'use' && <Use />}
      {tab === 'box' && <Box me={me} />}
    </>
  )
}

function Plans({ me }) {
  const T = useT(); const { data, reload } = useApi('/admin/subscription-plans')
  const B = BILLING(T)
  const [edit, setEdit] = useState(null)
  if (!data) return <Loading />
  return (
    <>
      <div className="toolbar"><div className="grow" />{can(me, 'subscriptions.plans.manage') && <button className="b primary" onClick={() => setEdit({ billing_model: 'commission_only', billing_period: 'monthly', price: 0, trial_days: 0, grace_days: 7, commission_model: 'percentage', commission_rate: 10, features: { 'store.visibility.enabled': { mode: 'limited', value: true }, 'offers.active.limit': { mode: 'limited', value: 10 }, 'offers.monthly.created.limit': { mode: 'limited', value: 10 }, 'store.branches.limit': { mode: 'limited', value: 1 }, 'loyalty.enabled': { mode: 'disabled', value: false } } })}><DIcon n="plus" size={16} />{T('خطة جديدة', 'New plan')}</button>}</div>
      <Card pad={false}><div style={{ padding: 16 }}><Table rows={data} empty={T('لا توجد خطط', 'No plans')} columns={[
        { key: 'name_ar', label: T('الخطة', 'Plan'), render: r => <div className="cell-main"><div><b>{r.name_ar}</b><small>{r.slug} · {B[r.billing_model]}</small></div></div> },
        { key: 'price', label: T('السعر', 'Price'), num: true, render: r => r.billing_model === 'commission_only' ? T('بدون رسوم ثابتة', 'No fixed fee') : money(r.price) },
        { key: 'trial_days', label: T('تجربة', 'Trial') },
        { key: 'is_active', label: T('الحالة', 'Status'), render: r => <Badge tone={r.is_active ? 'green' : 'grey'}>{r.is_active ? T('نشطة', 'Active') : T('مؤرشفة', 'Archived')}</Badge> },
        { key: 'a', label: '', sort: false, render: r => can(me, 'subscriptions.plans.manage') ? <button className="b ghost sm" onClick={() => api('/admin/subscription-plans/' + r.id).then(d => setEdit({ ...d.plan, features: d.features, publish: true }))}><DIcon n="edit" size={13} />{T('تعديل', 'Edit')}</button> : null },
      ]} /></div></Card>
      {edit && <PlanForm plan={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </>
  )
}
function PlanForm({ plan, onClose, onSaved }) {
  const T = useT(); const act = useAction()
  const [f, setF] = useState(plan)
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }))
  const save = async () => {
    const body = { ...f, price: Number(f.price || 0), trial_days: Number(f.trial_days || 0), grace_days: Number(f.grace_days || 7), commission_rate: f.commission_rate === '' ? null : Number(f.commission_rate), publish: true }
    const ok = f.id
      ? await act(() => api('/admin/subscription-plans/' + f.id, { method: 'PUT', body }), T('تم حفظ نسخة الخطة', 'Plan version saved'))
      : await act(() => api('/admin/subscription-plans', { method: 'POST', body }), T('تم إنشاء الخطة', 'Plan created'))
    if (ok) onSaved()
  }
  const feat = (k, mode, value) => setF(x => ({ ...x, features: { ...(x.features || {}), [k]: { mode, value } } }))
  const fv = k => f.features?.[k] || { mode: 'disabled', value: null }
  return (
    <Modal open onClose={onClose} title={f.id ? T('تعديل الخطة (نسخة جديدة)', 'Edit plan (new version)') : T('خطة جديدة', 'New plan')} width={720}>
      <div className="form-grid">
        <Field label={T('الاسم عربي', 'Arabic name')}><input className="in" value={f.name_ar || ''} onChange={set('name_ar')} /></Field>
        <Field label={T('الاسم إنجليزي', 'English name')}><input className="in" value={f.name_en || ''} onChange={set('name_en')} /></Field>
        <Field label={T('المعرّف', 'Slug')}><input className="in" dir="ltr" value={f.slug || ''} onChange={set('slug')} disabled={!!f.id} /></Field>
        <Field label={T('نموذج الاشتراك', 'Billing model')}><select className="in" value={f.billing_model} onChange={set('billing_model')}>{Object.entries(BILLING(T)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={T('الدورة', 'Period')}><select className="in" value={f.billing_period || 'monthly'} onChange={set('billing_period')}><option value="monthly">{T('شهري', 'Monthly')}</option><option value="quarterly">{T('ربع سنوي', 'Quarterly')}</option><option value="yearly">{T('سنوي', 'Yearly')}</option></select></Field>
        <Field label={T('السعر ل.س', 'Price SYP')}><input className="in num" type="number" value={f.price ?? 0} onChange={set('price')} /></Field>
        <Field label={T('أيام التجربة', 'Trial days')}><input className="in num" type="number" value={f.trial_days ?? 0} onChange={set('trial_days')} /></Field>
        <Field label={T('أيام السماح', 'Grace days')}><input className="in num" type="number" value={f.grace_days ?? 7} onChange={set('grace_days')} /></Field>
        <Field label={T('نموذج العمولة', 'Commission model')}><select className="in" value={f.commission_model || 'percentage'} onChange={set('commission_model')}><option value="percentage">%</option><option value="fixed_per_redemption">{T('ثابت لكل استخدام', 'Fixed / redeem')}</option><option value="hybrid">{T('هجين', 'Hybrid')}</option></select></Field>
        <Field label={T('نسبة العمولة', 'Commission %')}><input className="in num" type="number" value={f.commission_rate ?? ''} onChange={set('commission_rate')} /></Field>
        <Field label={T('مبلغ ثابت', 'Fixed amount')}><input className="in num" type="number" value={f.commission_fixed_amount ?? ''} onChange={e => setF(x => ({ ...x, commission_fixed_amount: e.target.value }))} /></Field>
        <Field label={T('ولاء مؤهل', 'Loyalty eligible')}><label className="perm"><input type="checkbox" checked={!!f.loyalty_eligible} onChange={set('loyalty_eligible')} />{T('يمكن تفعيل الولاء', 'Loyalty may be enabled')}</label></Field>
      </div>
      <div className="form-sec">{T('الحدود', 'Limits')}</div>
      {[['offers.active.limit', T('عروض نشطة', 'Active offers')], ['offers.monthly.created.limit', T('إنشاء عروض / دورة', 'Creates / cycle')], ['store.branches.limit', T('فروع', 'Branches')]].map(([k, l]) => (
        <div key={k} className="row gap6" style={{ marginBottom: 8 }}><b style={{ width: 180 }}>{l}</b>
          <select className="in" style={{ width: 140 }} value={fv(k).mode} onChange={e => feat(k, e.target.value, fv(k).value)}>
            <option value="disabled">{T('معطّل', 'Disabled')}</option><option value="limited">{T('محدود', 'Limited')}</option><option value="unlimited">{T('غير محدود', 'Unlimited')}</option>
          </select>
          {fv(k).mode === 'limited' && <input className="in num" style={{ width: 100 }} value={fv(k).value ?? ''} onChange={e => feat(k, 'limited', Number(e.target.value))} />}
        </div>
      ))}
      <div className="row gap6"><label className="perm"><input type="checkbox" checked={fv('store.visibility.enabled').mode !== 'disabled'} onChange={e => feat('store.visibility.enabled', e.target.checked ? 'limited' : 'disabled', true)} />{T('ظهور المتجر', 'Store visibility')}</label>
        <label className="perm"><input type="checkbox" checked={fv('loyalty.enabled').mode !== 'disabled'} onChange={e => feat('loyalty.enabled', e.target.checked ? 'limited' : 'disabled', true)} />{T('ولاء', 'Loyalty')}</label></div>
      <div className="modal-actions"><button className="b ghost" onClick={onClose}>{T('إلغاء', 'Cancel')}</button><button className="b primary" disabled={!f.name_ar || !f.slug} onClick={save}>{T('حفظ', 'Save')}</button></div>
    </Modal>
  )
}

function Subs({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const P = PAID(T)
  const { data, reload } = useApi('/admin/subscriptions')
  const merchants = useApi('/admin/merchants').data
  const plans = useApi('/admin/subscription-plans').data
  const [assign, setAssign] = useState(false)
  const [f, setF] = useState({ merchant_id: '', plan_id: '', enforce: false })
  const [detail, setDetail] = useState(null)
  const [invAmt, setInvAmt] = useState('')
  const [reason, setReason] = useState('')
  const [days, setDays] = useState('30')
  const openDetail = id => api('/admin/subscriptions/' + id).then(d => { setDetail(d); setInvAmt(d.plan?.price || ''); setReason('') })
  const life = async (path, extra, msg) => {
    if (await act(() => api('/admin/subscriptions/' + detail.subscription.id + '/' + path, { method: 'POST', body: { reason, ...extra } }), msg)) { openDetail(detail.subscription.id); reload() }
  }
  if (!data) return <Loading />
  return (
    <>
      <div className="toolbar"><p className="muted grow">{T('إصدار الفاتورة وتعليم الدفع من هنا. التاجر لا ينشئ فاتورة الاشتراك.', 'Issue invoices and mark payment here. Merchants cannot create subscription invoices.')}</p>{can(me, 'subscriptions.manage') && <button className="b primary" onClick={() => setAssign(true)}><DIcon n="plus" size={16} />{T('تعيين خطة', 'Assign plan')}</button>}</div>
      <Card pad={false}><div style={{ padding: 16 }}><Table rows={data} empty="—" onRow={r => openDetail(r.id)} columns={[
        { key: 'name_ar', label: T('التاجر', 'Merchant'), render: r => <div className="cell-main"><div><b>{lang === 'ar' ? r.name_ar : r.name_en}</b><small>{r.slug}</small></div></div> },
        { key: 'plan_ar', label: T('الخطة', 'Plan') },
        { key: 'billing_model', label: T('النموذج', 'Model'), render: r => BILLING(T)[r.billing_model] || r.billing_model },
        { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} kind="subscription" /> },
        { key: 'starts_at', label: T('وقت الاشتراك', 'Started'), render: r => fmtDate(r.starts_at, lang) },
        { key: 'period_days', label: T('المدة', 'Duration'), render: r => r.period_days == null ? '—' : T(`${r.period_days} يوماً · بقي ${r.days_left}`, `${r.period_days} days · ${r.days_left} left`) },
        { key: 'current_period_ends_at', label: T('نهاية الدورة', 'Period end'), render: r => fmtDate(r.current_period_ends_at, lang) },
        { key: 'paid_label', label: T('الدفع', 'Paid'), render: r => <StatusBadge s={r.paid_label} /> },
        { key: 'a', label: '', sort: false, render: () => <span className="muted">{T('الفرض من تبويب الانتقال', 'Enforce from Rollout')}</span> },
      ]} /></div></Card>
      <Modal open={assign} onClose={() => setAssign(false)} title={T('تعيين اشتراك', 'Assign subscription')} width={520}>
        <Field label={T('التاجر', 'Merchant')}><select className="in" value={f.merchant_id} onChange={e => setF({ ...f, merchant_id: e.target.value })}><option value="">—</option>{(Array.isArray(merchants) ? merchants : merchants?.rows || []).map(m => <option key={m.id} value={m.id}>{m.name_ar}</option>)}</select></Field>
        <Field label={T('الخطة', 'Plan')}><select className="in" value={f.plan_id} onChange={e => setF({ ...f, plan_id: e.target.value })}><option value="">—</option>{(plans || []).map(p => <option key={p.id} value={p.id}>{p.name_ar}</option>)}</select></Field>
        <p className="muted">{T('التعيين لا يفرض الحدود. استخدم تبويب الانتقال بعد التحقق من الخطة.', 'Assign does not enforce limits. Use the Rollout tab after the plan fits.')}</p>
        <div className="modal-actions"><button className="b primary" disabled={!f.merchant_id || !f.plan_id} onClick={async () => { if (await act(() => api('/admin/subscriptions', { method: 'POST', body: { merchant_id: Number(f.merchant_id), plan_id: Number(f.plan_id) } }), T('تم التعيين', 'Assigned'))) { setAssign(false); reload() } }}>{T('حفظ', 'Save')}</button></div>
      </Modal>
      {detail && <Modal open onClose={() => setDetail(null)} title={T('فواتير الاشتراك', 'Subscription invoices') + (detail.subscription ? ' · ' + (detail.subscription.name_ar || '') : '')} width={720}>
        {detail.subscription && <p className="muted" style={{ marginBottom: 10 }}><StatusBadge s={detail.subscription.status} kind="subscription" />{detail.subscription.pending_plan_id ? ' · ' + T('خطة مجدولة', 'Scheduled plan') + ' #' + detail.subscription.pending_plan_id : ''}{detail.subscription.grace_period_ends_at ? ' · ' + T('نهاية السماح', 'Grace ends') + ' ' + fmtDate(detail.subscription.grace_period_ends_at, lang) : ''}</p>}
        {can(me, 'subscriptions.manage') && <div className="row gap6" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
          <Field label={T('السبب', 'Reason')}><input className="in" value={reason} onChange={e => setReason(e.target.value)} /></Field>
          {can(me, 'subscriptions.extend') && <Field label={T('أيام التمديد', 'Extend days')}><input className="in num" type="number" value={days} onChange={e => setDays(e.target.value)} /></Field>}
          <button className="b ghost sm" style={{ alignSelf: 'end' }} disabled={!reason} onClick={() => life('activate', {}, T('تم التفعيل', 'Activated'))}>{T('تفعيل', 'Activate')}</button>
          <button className="b ghost sm" style={{ alignSelf: 'end' }} disabled={!reason} onClick={() => life('suspend', {}, T('عُلّق', 'Suspended'))}>{T('تعليق', 'Suspend')}</button>
          <button className="b ghost sm" style={{ alignSelf: 'end' }} onClick={() => life('restore', {}, T('أُعيد', 'Restored'))}>{T('استعادة', 'Restore')}</button>
          <button className="b ghost sm" style={{ alignSelf: 'end' }} disabled={!reason} onClick={() => life('cancel', {}, T('أُلغي', 'Cancelled'))}>{T('إلغاء فوري', 'Cancel now')}</button>
          {can(me, 'subscriptions.extend') && <button className="b gold sm" style={{ alignSelf: 'end' }} disabled={!reason} onClick={() => life('extend', { days: Number(days) || 30 }, T('مُدِّد', 'Extended'))}>{T('تمديد', 'Extend')}</button>}
        </div>}
        {can(me, 'subscriptions.manage') && <div className="row gap6" style={{ marginBottom: 12 }}>
          <Field label={T('مبلغ الفاتورة ل.س', 'Invoice amount SYP')}><input className="in num" type="number" value={invAmt} onChange={e => setInvAmt(e.target.value)} /></Field>
          <button className="b primary" style={{ alignSelf: 'end' }} disabled={!invAmt || Number(invAmt) <= 0} onClick={async () => { if (await act(() => api('/admin/subscriptions/' + detail.subscription.id + '/invoices', { method: 'POST', body: { amount: Number(invAmt) } }), T('تم إصدار الفاتورة', 'Invoice issued'))) { openDetail(detail.subscription.id); reload() } }}><DIcon n="plus" size={14} />{T('إصدار فاتورة', 'Issue invoice')}</button>
        </div>}
        <Table dense rows={detail.invoices || []} empty={T('لا فواتير — أصدر فاتورة أعلاه', 'No invoices — issue one above')} columns={[
          { key: 'invoice_number', label: T('الرقم', 'Number') },
          { key: 'kind', label: T('النوع', 'Kind') },
          { key: 'total', label: T('المبلغ', 'Amount'), num: true, money: true },
          { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> },
          { key: 'paid_at', label: T('الدفع', 'Paid'), render: r => r.paid_at ? fmtDate(r.paid_at, lang) : P[r.status === 'pending_payment' ? 'pending' : r.status === 'paid' ? 'paid' : 'unpaid'] },
          { key: 'a', label: '', sort: false, render: r => can(me, 'subscriptions.payments.review') && ['issued', 'pending_payment', 'overdue', 'draft'].includes(r.status) ? <button className="b gold sm" onClick={e => { e.stopPropagation(); act(() => api('/admin/monetization/invoices/' + r.id + '/mark-paid', { method: 'POST' }), T('عُلّم مدفوعاً', 'Marked paid')).then(() => { openDetail(detail.subscription.id); reload() }) }}>{T('تعليم كمدفوع', 'Mark paid')}</button> : null },
        ]} />
      </Modal>}
    </>
  )
}

function Stats() {
  const T = useT(); const { lang } = useDash()
  const B = BILLING(T); const P = PAID(T)
  const { data } = useApi('/admin/monetization/overview')
  if (!data) return <Loading />
  const k = data.kpis || {}
  const labelOf = (map, row) => map[row.k] || row.k
  return (
    <>
      <div className="kpis">
        <Kpi icon="store" label={T('تجار مشتركون', 'Subscribed merchants')} value={nf(k.subscribed_merchants)} sub={nf(k.active) + ' ' + T('نشط', 'active') + ' · ' + nf(k.trial) + ' ' + T('تجربة', 'trial')} />
        <Kpi tone="amber" icon="wallet" label={T('متأخر / سماح', 'Past due / grace')} value={nf(k.past_due)} />
        <Kpi tone="green" icon="check" label={T('اشتراكات مدفوعة', 'Paid subscriptions')} value={money(k.invoices_paid)} sub={T('غير مدفوع', 'Outstanding') + ' ' + money(k.invoices_outstanding)} />
        <Kpi tone="gold" icon="crown" label={T('عمولة Redeem', 'Redeem commission')} value={money(k.commission_total)} sub={T('متوسط النسبة', 'Effective rate') + ' ' + (k.effective_commission_rate || 0) + '%'} />
        <Kpi icon="star" label={T('متوسط نسبة الولاء', 'Avg loyalty rate')} value={(k.avg_loyalty_rate || 0) + '%'} sub={nf(data.loyalty_programs) + ' ' + T('برامج نشطة', 'active programs')} />
      </div>
      <div className="grid g3" style={{ marginTop: 16 }}>
        <Card title={T('نماذج الاشتراك', 'Billing models')}><Donut items={(data.by_billing_model || []).map(x => ({ label: labelOf(B, x), value: x.n }))} /></Card>
        <Card title={T('حالة الاشتراك', 'Subscription status')}><Donut items={(data.by_status || []).map(x => ({ label: x.k, value: x.n }))} /></Card>
        <Card title={T('الدفع', 'Payment')}><BarList items={(data.by_paid || []).map(x => ({ label: P[x.k] || x.k, value: x.n }))} /></Card>
      </div>
      <p className="muted" style={{ margin: '14px 0 8px' }}>{T('العمولة من سعر العرض عند Redeem فقط. رسوم الاشتراك من فواتير الاشتراك. الولاء بالنقاط. فواتير العملاء المعلَنة لا تدخل أي احتساب.', 'Commission is from offer price at Redeem only. Subscription fees are from subscription invoices. Loyalty is in points. Merchant-reported customer invoices never enter calculations.')}</p>
      <Card pad={false} title={T('نسب التجار', 'Merchant rates')}><div style={{ padding: 16 }}><Table rows={data.merchants || []} empty="—" columns={[
        { key: 'name_ar', label: T('التاجر', 'Merchant'), render: r => <div className="cell-main"><div><b>{lang === 'ar' ? r.name_ar : r.name_en}</b><small>{r.plan_ar}</small></div></div> },
        { key: 'commission_rate', label: T('عمولة %', 'Comm. %'), num: true, render: r => r.commission_rate == null ? '—' : r.commission_rate + '%' },
        { key: 'effective_rate', label: T('فعلية %', 'Effective %'), num: true, render: r => (r.effective_rate || 0) + '%' },
        { key: 'share_of_commission', label: T('حصة المنصة', 'Share'), num: true, render: r => (r.share_of_commission || 0) + '%' },
        { key: 'commission', label: T('عمولة', 'Commission'), num: true, money: true },
        { key: 'gross', label: T('سعر العروض', 'Offer sales'), num: true, money: true },
        { key: 'redemptions', label: T('استخدامات', 'Redeems'), num: true },
        { key: 'loyalty_rate', label: T('ولاء %', 'Loyalty %'), num: true, render: r => r.loyalty_rate == null ? '—' : r.loyalty_rate + '%' },
        { key: 'loyalty_points', label: T('نقاط', 'Points'), num: true },
        { key: 'paid_label', label: T('الدفع', 'Paid'), render: r => <StatusBadge s={r.paid_label} /> },
        { key: 'days_left', label: T('متبقي', 'Left'), render: r => r.days_left == null ? '—' : T(`${r.days_left} يوم`, `${r.days_left} days`) },
      ]} /></div></Card>
    </>
  )
}

function Pays({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const pay = useApi('/admin/monetization/payments', { status: 'submitted' })
  const inv = useApi('/admin/monetization/invoices')
  if (!pay.data || !inv.data) return <Loading />
  const unpaid = (inv.data || []).filter(r => ['issued', 'pending_payment', 'overdue'].includes(r.status))
  const refresh = () => { pay.reload(); inv.reload() }
  return (
    <>
      <Card title={T('فواتير غير مدفوعة', 'Unpaid invoices')} pad={false}><div style={{ padding: 16 }}><Table rows={unpaid} empty={T('لا فواتير معلّقة', 'No open invoices')} columns={[
        { key: 'invoice_number', label: T('الفاتورة', 'Invoice') },
        { key: 'name_ar', label: T('التاجر', 'Merchant') },
        { key: 'total', label: T('المبلغ', 'Amount'), num: true, money: true },
        { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> },
        { key: 'a', label: '', sort: false, render: r => can(me, 'subscriptions.payments.review') ? <button className="b gold sm" onClick={() => act(() => api('/admin/monetization/invoices/' + r.id + '/mark-paid', { method: 'POST' }), T('عُلّم مدفوعاً', 'Marked paid')).then(refresh)}>{T('تعليم كمدفوع', 'Mark paid')}</button> : null },
      ]} /></div></Card>
      <Card title={T('إثباتات التاجر', 'Merchant proofs')} pad={false}><div style={{ padding: 16 }}><Table rows={pay.data} empty={T('لا مدفوعات معلّقة', 'No pending payments')} columns={[
        { key: 'invoice_number', label: T('الفاتورة', 'Invoice') },
        { key: 'name_ar', label: T('التاجر', 'Merchant') },
        { key: 'amount', label: T('المبلغ', 'Amount'), num: true, money: true },
        { key: 'created_at', label: T('التاريخ', 'Date'), render: r => fmtDate(r.created_at, lang) },
        { key: 'a', label: '', sort: false, render: r => can(me, 'subscriptions.payments.review') ? <div className="row gap6"><button className="b gold sm" onClick={() => act(() => api('/admin/monetization/payments/' + r.id + '/confirm', { method: 'POST' }), T('تم التأكيد', 'Confirmed')).then(refresh)}>{T('تأكيد', 'Confirm')}</button><button className="b ghost sm" onClick={() => act(() => api('/admin/monetization/payments/' + r.id + '/reject', { method: 'POST', body: { reason: 'rejected' } }), T('رُفض', 'Rejected')).then(refresh)}>{T('رفض', 'Reject')}</button></div> : null },
      ]} /></div></Card>
    </>
  )
}

function Coms({ me }) {
  const T = useT(); const act = useAction(); const { data, reload } = useApi('/admin/monetization/commissions')
  const merchants = useApi('/admin/merchants').data
  const [e, setE] = useState(null)
  if (!data) return <Loading />
  const list = Array.isArray(merchants) ? merchants : merchants?.rows || []
  return (
    <>
      <div className="toolbar"><p className="muted grow">{T('العمولة = سعر العرض وقت Redeem. لا تُقرأ فواتير العملاء.', 'Commission = offer price at Redeem. Customer invoices are never read.')}</p>{can(me, 'commissions.manage') && <button className="b primary" onClick={() => setE({ merchant_id: '', calculation_type: 'percentage', commission_rate: 2, fixed_amount: 0, enabled: true })}><DIcon n="plus" size={16} />{T('قاعدة جديدة', 'New rule')}</button>}</div>
      <Card pad={false}><div style={{ padding: 16 }}><Table rows={data} empty="—" columns={[
        { key: 'name_ar', label: T('التاجر', 'Merchant'), render: r => r.name_ar || r.merchant_id },
        { key: 'calculation_type', label: T('النموذج', 'Model') },
        { key: 'commission_rate', label: '%' },
        { key: 'fixed_amount', label: T('ثابت', 'Fixed') },
        { key: 'enabled', label: T('مفعّل', 'On'), render: r => r.enabled ? T('نعم', 'Yes') : T('لا', 'No') },
      ]} /></div></Card>
      {e && <Modal open onClose={() => setE(null)} title={T('قاعدة عمولة', 'Commission rule')} width={480}>
        <Field label={T('التاجر', 'Merchant')}><select className="in" value={e.merchant_id} onChange={ev => setE({ ...e, merchant_id: ev.target.value })}><option value="">—</option>{list.map(m => <option key={m.id} value={m.id}>{m.name_ar}</option>)}</select></Field>
        <Field label={T('النموذج', 'Model')}><select className="in" value={e.calculation_type} onChange={ev => setE({ ...e, calculation_type: ev.target.value })}><option value="percentage">%</option><option value="fixed_per_redemption">{T('ثابت لكل استخدام', 'Fixed / redeem')}</option><option value="hybrid">{T('هجين', 'Hybrid')}</option></select></Field>
        <Field label={T('النسبة', 'Rate %')}><input className="in num" type="number" value={e.commission_rate ?? ''} onChange={ev => setE({ ...e, commission_rate: ev.target.value })} /></Field>
        <Field label={T('مبلغ ثابت', 'Fixed')}><input className="in num" type="number" value={e.fixed_amount ?? ''} onChange={ev => setE({ ...e, fixed_amount: ev.target.value })} /></Field>
        <div className="modal-actions"><button className="b primary" disabled={!e.merchant_id} onClick={async () => { if (await act(() => api('/admin/monetization/commissions', { method: 'POST', body: { ...e, merchant_id: Number(e.merchant_id), commission_rate: e.commission_rate === '' ? null : Number(e.commission_rate), fixed_amount: e.fixed_amount === '' ? null : Number(e.fixed_amount) } }), T('تم الحفظ', 'Saved'))) { setE(null); reload() } }}>{T('حفظ', 'Save')}</button></div>
      </Modal>}
    </>
  )
}

function Loy({ me }) {
  const T = useT(); const act = useAction(); const { data, reload } = useApi('/admin/monetization/loyalty/programs')
  const [e, setE] = useState(null)
  if (!data) return <Loading />
  return (
    <>
      <Card pad={false}><div style={{ padding: 16 }}><Table rows={data} empty="—" columns={[
        { key: 'name_ar', label: T('التاجر', 'Merchant') },
        { key: 'status', label: T('الحالة', 'Status') },
        { key: 'loyalty_rate', label: T('نسبة الولاء', 'Loyalty %') },
        { key: 'currency_per_point', label: T('ل.س / نقطة', 'SYP / point') },
        { key: 'a', label: '', sort: false, render: r => can(me, 'loyalty.manage') ? <button className="b ghost sm" onClick={() => setE(r)}>{T('ضبط', 'Configure')}</button> : null },
      ]} /></div></Card>
      {e && <Modal open onClose={() => setE(null)} title={T('برنامج الولاء', 'Loyalty program')} width={520}>
        <Field label={T('الحالة', 'Status')}><select className="in" value={e.status} onChange={ev => setE({ ...e, status: ev.target.value })}><option value="inactive">inactive</option><option value="active">active</option><option value="paused">paused</option></select></Field>
        <Field label={T('النسبة %', 'Rate %')}><input className="in num" value={e.loyalty_rate ?? ''} onChange={ev => setE({ ...e, loyalty_rate: ev.target.value })} /></Field>
        <Field label={T('ليرة لكل نقطة', 'SYP per point')}><input className="in num" value={e.currency_per_point ?? ''} onChange={ev => setE({ ...e, currency_per_point: ev.target.value })} /></Field>
        <p className="muted">{T('التاجر لا يستطيع تغيير هذه القيم. التحويل يُحفظ كلقطة عند كل Redeem.', 'Merchants cannot change these values. Conversion is snapshotted on each Redeem.')}</p>
        <div className="modal-actions"><button className="b primary" onClick={async () => { if (await act(() => api('/admin/monetization/loyalty/programs', { method: 'PUT', body: { merchant_id: e.merchant_id, status: e.status, loyalty_rate: Number(e.loyalty_rate), currency_per_point: Number(e.currency_per_point) } }), T('تم الحفظ', 'Saved'))) { setE(null); reload() } }}>{T('حفظ', 'Save')}</button></div>
      </Modal>}
    </>
  )
}

function Rep() {
  const T = useT(); const merchants = useApi('/admin/merchants').data
  const [mid, setMid] = useState('')
  const { data } = useApi(mid ? '/admin/monetization/invoice-reports' : null, { merchant: mid })
  const rows = merchants?.rows || merchants || []
  return (
    <>
      <select className="in" style={{ width: 280, marginBottom: 12 }} value={mid} onChange={e => setMid(e.target.value)}><option value="">{T('اختر تاجراً', 'Choose a merchant')}</option>{(Array.isArray(rows) ? rows : []).map(m => <option key={m.id} value={m.id}>{m.name_ar}</option>)}</select>
      {data && <Card title={T('مبيعات معلَنة — ليست سجلات محاسبية موثّقة', 'Merchant-reported sales — not independently verified')}><div className="kpis"><div><b>{money(data.summary.total)}</b><small>{T('المجموع', 'Total')}</small></div><div><b>{data.summary.count}</b><small>{T('فواتير', 'Invoices')}</small></div><div><b>{data.summary.coverage}%</b><small>{T('تغطية', 'Coverage')}</small></div><div><b>{data.summary.missing}</b><small>{T('بدون إدخال', 'Missing')}</small></div></div></Card>}
    </>
  )
}

function Use() {
  const T = useT(); const merchants = useApi('/admin/merchants').data
  const [mid, setMid] = useState('')
  const { data } = useApi(mid ? '/admin/monetization/usage' : null, { merchant: mid })
  const rows = Array.isArray(merchants) ? merchants : merchants?.rows || []
  const LABELS = { 'offers.active.limit': T('عروض نشطة', 'Active offers'), 'offers.monthly.created.limit': T('إنشاء عروض / دورة', 'Creates / cycle'), 'store.branches.limit': T('فروع', 'Branches'), 'staff.accounts.limit': T('موظفون', 'Staff'), 'loyalty.rewards.limit': T('مكافآت ولاء', 'Loyalty rewards') }
  return (
    <>
      <select className="in" style={{ width: 280, marginBottom: 12 }} value={mid} onChange={e => setMid(e.target.value)}><option value="">{T('اختر تاجراً', 'Choose a merchant')}</option>{rows.map(m => <option key={m.id} value={m.id}>{m.name_ar}</option>)}</select>
      {data && typeof data === 'object' && !Array.isArray(data) && <Card pad={false}><div style={{ padding: 16 }}><Table rows={Object.entries(data).map(([k, v]) => ({ k, ...v }))} empty="—" columns={[
        { key: 'k', label: T('الحد', 'Limit'), render: r => LABELS[r.k] || r.k },
        { key: 'mode', label: T('الوضع', 'Mode') },
        { key: 'used', label: T('المستخدم', 'Used') },
        { key: 'limit', label: T('السقف', 'Cap'), render: r => r.limit == null ? T('غير محدود', 'Unlimited') : r.limit },
        { key: 'remaining', label: T('المتبقي', 'Left'), render: r => r.remaining == null ? '—' : r.remaining },
      ]} /></div></Card>}
    </>
  )
}

function Rollout({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const { data, reload } = useApi('/admin/subscriptions/rollout')
  const watch = useApi('/admin/subscriptions/rollout/watch')
  const plans = useApi('/admin/subscription-plans').data
  const [detail, setDetail] = useState(null)
  const [sched, setSched] = useState(null)
  const [reason, setReason] = useState('تفعيل تدريجي')
  const [at, setAt] = useState('')
  const [planId, setPlanId] = useState('')
  const open = id => api('/admin/subscriptions/rollout/' + id).then(setDetail)
  const FIT = { 'offers.active.limit': T('عروض', 'Offers'), 'store.branches.limit': T('فروع', 'Branches'), 'staff.accounts.limit': T('موظفون', 'Staff'), 'loyalty.rewards.limit': T('مكافآت', 'Rewards') }
  if (!data) return <Loading />
  return (
    <>
      <div className="alert info" style={{ marginBottom: 14 }}><DIcon n="shield" size={16} />{T('لا فرض جماعي. عيّن خطة، تحقق من الحصص، حدّد تاريخاً، ثم فعّل تاجراً واحداً بعد الجاهزية.', 'No bulk enforce. Assign a plan, check quotas, set a date, then enable one ready merchant at a time.')}</div>
      <Card pad={false} title={T('تجار التوافق', 'Compatibility merchants')}><div style={{ padding: 16 }}><Table rows={data} empty={T('لا تجار في وضع التوافق', 'No compatibility merchants')} onRow={r => open(r.merchant_id)} columns={[
        { key: 'name_ar', label: T('التاجر', 'Merchant'), render: r => <div className="cell-main"><div><b>{lang === 'ar' ? r.name_ar : r.name_en}</b><small>{r.slug}{r.pilot ? ' · ' + T('تجريبي', 'Pilot') : ''}</small></div></div> },
        { key: 'usage', label: T('الاستخدام', 'Usage'), render: r => (r.usage?.['offers.active.limit'] ?? 0) + ' / ' + (r.usage?.['store.branches.limit'] ?? 0) + ' / ' + (r.usage?.['staff.accounts.limit'] ?? 0) },
        { key: 'recommended', label: T('موصى', 'Recommended'), render: r => r.recommended ? r.recommended.name_ar : (r.needs_override ? T('يحتاج منحة', 'Needs override') : '—') },
        { key: 'plan', label: T('الخطة', 'Plan'), render: r => r.plan ? r.plan.name_ar : '—' },
        { key: 'rollout', label: T('التاريخ', 'Date'), render: r => r.rollout?.scheduled_at ? fmtDate(r.rollout.scheduled_at, lang) : '—' },
        { key: 'ready', label: T('الجاهزية', 'Ready'), render: r => <Badge tone={r.ready ? 'green' : 'amber'}>{r.ready ? T('جاهز', 'Ready') : (r.blockers?.[0] || T('محظور', 'Blocked'))}</Badge> },
        { key: 'a', label: '', sort: false, render: r => can(me, 'subscriptions.manage') ? <div className="row gap6" onClick={e => e.stopPropagation()}>
          <button className="b ghost sm" onClick={() => act(() => api('/admin/subscriptions/rollout/pilot', { method: 'POST', body: { merchant_id: r.merchant_id, on: !r.pilot } }), r.pilot ? T('أُلغي التجريب', 'Pilot off') : T('عُلّم تجريبياً', 'Marked pilot')).then(reload)}>{r.pilot ? T('إلغاء تجريبي', 'Unmark pilot') : T('تجريبي', 'Pilot')}</button>
          <button className="b ghost sm" onClick={() => { setSched(r); setPlanId(r.plan?.id || r.recommended?.plan_id || ''); setAt(toInputDate(Date.now() + 86400000)) }}>{T('جدولة', 'Schedule')}</button>
          <button className="b gold sm" disabled={!r.ready} onClick={() => act(() => api('/admin/subscriptions/enforce', { method: 'POST', body: { merchant_id: r.merchant_id, on: true, reason } }), T('فُرض', 'Enforced')).then(() => { reload(); watch.reload?.() })}>{T('فرض الآن', 'Enforce now')}</button>
        </div> : null },
      ]} /></div></Card>
      {can(me, 'subscriptions.manage') && <Field label={T('سبب الفرض الفوري', 'Immediate enforce reason')}><input className="in" value={reason} onChange={e => setReason(e.target.value)} /></Field>}
      <div style={{ marginTop: 16 }}><Card pad={false} title={T('مراقبة 7 أيام', '7-day watch')}><div style={{ padding: 16 }}><Table rows={watch.data || []} empty={T('لا تفعيل حديث', 'No recent enforcements')} columns={[
        { key: 'name_ar', label: T('التاجر', 'Merchant'), render: r => <b>{lang === 'ar' ? r.name_ar : r.name_en}</b> },
        { key: 'badge', label: T('الحالة', 'Status'), render: r => <Badge tone={r.badge === 'visible' ? 'green' : r.badge === 'hidden' ? 'red' : 'amber'}>{r.badge === 'visible' ? T('ظاهر', 'Visible') : r.badge === 'hidden' ? T('مخفي', 'Hidden') : r.badge === 'overflow' ? T('فيض', 'Overflow') : T('فاتورة معلّقة', 'Open invoice')}</Badge> },
        { key: 'invoices_open', label: T('فواتير مفتوحة', 'Open invoices') },
        { key: 'invoices_paid', label: T('مدفوعة', 'Paid') },
        { key: 'outbox_stuck', label: T('ولاء معلّق', 'Stuck loyalty') },
        { key: 'enforced_at', label: T('فُرض', 'Enforced'), render: r => fmtDate(r.enforced_at, lang) },
        { key: 'x', label: '', sort: false, render: r => <button className="b ghost sm" onClick={() => act(() => api('/admin/subscriptions/enforce', { method: 'POST', body: { merchant_id: r.merchant_id, on: false, reason: 'rollback' } }), T('أُعيد للتوافق', 'Rolled back')).then(() => { reload(); watch.reload?.() })}>{T('تراجع', 'Rollback')}</button> },
      ]} /></div></Card></div>
      {detail && <Modal open onClose={() => setDetail(null)} title={T('مطابقة الخطة', 'Plan fit') + ' · ' + detail.name_ar} width={640}>
        <p className="muted" style={{ marginBottom: 10 }}>{detail.subscription ? T('اشتراك', 'Subscription') + ' ' + detail.subscription.status : T('بلا اشتراك', 'No subscription')}{detail.recommended ? ' · ' + T('موصى:', 'Recommended:') + ' ' + detail.recommended.name_ar : ''}{detail.needs_override ? ' · ' + T('لا خطة تغطي الاستخدام — أضف منحة وحدات.', 'No plan covers usage — add extra units.') : ''}</p>
        <Table dense rows={Object.entries(FIT).map(([k, l]) => ({ k, l, ...(detail.fit?.[k] || {}) }))} columns={[
          { key: 'l', label: T('الحصة', 'Quota') },
          { key: 'used', label: T('المستخدم', 'Used') },
          { key: 'limit', label: T('سقف الخطة', 'Plan cap'), render: r => r.mode === 'unlimited' ? T('غير محدود', 'Unlimited') : (r.limit ?? '—') },
          { key: 'ok', label: '', render: r => <Badge tone={r.ok ? 'green' : 'red'}>{r.ok ? T('يغطي', 'Fits') : T('فيض', 'Over')}</Badge> },
        ]} />
      </Modal>}
      {sched && <Modal open onClose={() => setSched(null)} title={T('جدولة التفعيل', 'Schedule enforcement')} width={480}>
        <Field label={T('الخطة', 'Plan')}><select className="in" value={planId} onChange={e => setPlanId(e.target.value)}><option value="">—</option>{(plans || []).map(p => <option key={p.id} value={p.id}>{p.name_ar}</option>)}</select></Field>
        <Field label={T('تاريخ التفعيل', 'Enforce at')}><input className="in" type="datetime-local" value={at} onChange={e => setAt(e.target.value)} /></Field>
        <div className="modal-actions"><button className="b primary" disabled={!at} onClick={async () => {
          if (await act(() => api('/admin/subscriptions/rollout/schedule', { method: 'POST', body: { merchant_id: sched.merchant_id, plan_id: planId ? Number(planId) : undefined, scheduled_at: fromInputDate(at) } }), T('جُدوِل', 'Scheduled'))) { setSched(null); reload() }
        }}>{T('حفظ', 'Save')}</button></div>
      </Modal>}
    </>
  )
}

function Box({ me }) {
  const T = useT(); const act = useAction(); const { data, reload } = useApi('/admin/monetization/outbox')
  if (!data) return <Loading />
  return <Card pad={false}><div style={{ padding: 16 }}><Table rows={data} empty={T('لا أحداث معلّقة', 'No pending events')} columns={[
    { key: 'event_type', label: T('النوع', 'Type') },
    { key: 'status', label: T('الحالة', 'Status') },
    { key: 'attempts', label: T('محاولات', 'Tries') },
    { key: 'last_error', label: T('خطأ', 'Error') },
    { key: 'a', label: '', sort: false, render: r => can(me, 'monetization.audit.view') ? <button className="b ghost sm" onClick={() => act(() => api('/admin/monetization/outbox/' + r.id + '/replay', { method: 'POST' }), T('أُعيد', 'Replayed')).then(reload)}>{T('إعادة', 'Replay')}</button> : null },
  ]} /></div></Card>
}
