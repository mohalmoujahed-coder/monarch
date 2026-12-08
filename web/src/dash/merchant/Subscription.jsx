import { useState } from 'react'
import { useT, useDash, useApi, useAction, api, Card, Table, Tabs, Modal, Field, StatusBadge, Badge, Loading, DIcon, money, fmtDate, Kpi, nf } from '../kit'

const BILLING = T => ({ commission_only: T('عمولة فقط', 'Commission only'), fixed_subscription: T('اشتراك ثابت', 'Fixed subscription'), hybrid_subscription: T('هجين', 'Hybrid') })
const USAGE = T => ({ 'offers.active.limit': T('عروض نشطة', 'Active offers'), 'offers.monthly.created.limit': T('إنشاء عروض / دورة', 'Creates / cycle'), 'store.branches.limit': T('فروع', 'Branches'), 'staff.accounts.limit': T('موظفون', 'Staff'), 'loyalty.rewards.limit': T('مكافآت ولاء', 'Loyalty rewards') })

export default function Subscription({ employee }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const [tab, setTab] = useState('plan')
  const { data, reload } = useApi('/merchant/subscription')
  const plans = useApi('/merchant/subscription/plans').data
  const invoices = useApi('/merchant/invoices').data
  const commissions = useApi('/merchant/commissions').data
  const statsApi = useApi('/merchant/subscription/stats')
  const [pay, setPay] = useState(null)
  const [amt, setAmt] = useState('')
  const [ref, setRef] = useState('')
  if (!data) return <Loading />
  const s = data.subscription, plan = data.plan, usage = data.usage || {}, owner = !employee
  const rule = data.commission_rule || commissions?.rule
  const loy = data.loyalty
  const blocked = s && ['pending', 'grace', 'suspended'].includes(s.status)
  const pendingPlan = data.pending_plan
  return (
    <>
      <div className="alert info" style={{ marginBottom: 14 }}><DIcon n="shield" size={16} />{T('نسب العمولة والولاء يضبطها MONARCH. لا يمكن للتاجر تعديلها.', 'Commission and loyalty rates are set by MONARCH. Merchants cannot change them.')}</div>
      {s?.status === 'pending' && <div className="alert warn" style={{ marginBottom: 14 }}>{T('اشتراكك بانتظار الدفع. المتجر مخفي عن الكتالوج حتى تأكيد الفاتورة.', 'Your subscription is awaiting payment. The store is hidden from the catalog until the invoice is confirmed.')}</div>}
      {s?.status === 'grace' && <div className="alert warn" style={{ marginBottom: 14 }}>{T('فترة سماح: المتجر مخفي. يمكنك الدفع وتعديل العروض الحالية دون إنشاء عروض جديدة.', 'Grace period: the store is hidden. You can pay and edit existing offers, but not create new ones.')}{data.grace_period_ends_at ? ' · ' + fmtDate(data.grace_period_ends_at, lang) : ''}</div>}
      {s?.status === 'suspended' && <div className="alert danger" style={{ marginBottom: 14 }}>{T('الاشتراك معلّق. تواصل مع MONARCH لإعادة التفعيل.', 'Subscription is suspended. Contact MONARCH to restore it.')}</div>}
      {pendingPlan && <div className="alert info" style={{ marginBottom: 14 }}>{T('تخفيض مجدول للدورة القادمة: ', 'Scheduled plan change next cycle: ')}{lang === 'ar' ? pendingPlan.name_ar : pendingPlan.name_en}</div>}
      <Tabs value={tab} onChange={setTab} items={[['plan', T('الخطة', 'Plan')], ['stats', T('الإحصائيات', 'Statistics')], ['inv', T('الفواتير', 'Invoices')], ['com', T('العمولة', 'Commission')]]} />
      {tab === 'plan' && <>
        <Card title={plan ? (lang === 'ar' ? plan.name_ar : plan.name_en) : T('لا اشتراك معيَّن', 'No plan assigned')}>
          {s ? <dl className="kv">
            <dt>{T('الحالة', 'Status')}</dt><dd><StatusBadge s={s.status} kind="subscription" /></dd>
            <dt>{T('النموذج', 'Model')}</dt><dd>{BILLING(T)[s.billing_model] || s.billing_model}</dd>
            <dt>{T('نسبة العمولة', 'Commission rate')}</dt><dd>{rule?.commission_rate != null ? rule.commission_rate + '%' : T('غير معيَّنة', 'Not set')}{rule?.fixed_amount ? ' · ' + money(rule.fixed_amount) : ''}<small className="muted"> · {T('قراءة فقط', 'read only')}</small></dd>
            {loy && <><dt>{T('نسبة الولاء', 'Loyalty rate')}</dt><dd>{loy.loyalty_rate != null ? loy.loyalty_rate + '%' : '—'} · <StatusBadge s={loy.status} /></dd></>}
            <dt>{T('وقت الاشتراك', 'Started')}</dt><dd>{fmtDate(s.starts_at, lang)}</dd>
            <dt>{T('مدة الدورة', 'Period length')}</dt><dd>{(s.period_days ?? data.period_days) != null ? T(`${s.period_days ?? data.period_days} يوماً`, `${s.period_days ?? data.period_days} days`) : '—'}</dd>
            <dt>{T('المتبقي', 'Days left')}</dt><dd>{(s.days_left ?? data.days_left) != null ? T(`${s.days_left ?? data.days_left} يوم`, `${s.days_left ?? data.days_left} days`) : '—'}</dd>
            <dt>{T('بداية الدورة', 'Period start')}</dt><dd>{fmtDate(s.current_period_starts_at, lang)}</dd>
            <dt>{T('نهاية الدورة', 'Period end')}</dt><dd>{fmtDate(s.current_period_ends_at, lang)}</dd>
            <dt>{T('الدفع', 'Payment')}</dt><dd><StatusBadge s={s.paid_label || data.paid_label} /></dd>
            <dt>{T('تجديد تلقائي', 'Auto-renew')}</dt><dd>{s.auto_renew ? T('نعم', 'Yes') : T('لا', 'No')}</dd>
            <dt>{T('فرض الحدود', 'Enforced')}</dt><dd>{data.enforced ? T('نعم', 'Yes') : T('وضع التوافق — الحدود الحالية سارية', 'Compatibility mode — existing limits apply')}</dd>
          </dl> : <p className="muted">{T('سيظهر اشتراكك هنا بعد أن يعيّنه فريق MONARCH أو تختار خطة. حتى ذلك الحين يعمل المتجر بوضع التوافق.', 'Your subscription appears here after MONARCH assigns a plan or you choose one. Until then the store runs in compatibility mode.')}</p>}
          {owner && s && !['cancelled', 'expired'].includes(s.status) && <button className="b ghost" style={{ marginTop: 12 }} onClick={() => act(() => api('/merchant/subscription/cancel', { method: 'POST' }), blocked ? T('أُلغي الاشتراك', 'Subscription cancelled') : T('لن يُجدَّد الاشتراك', 'Will not auto-renew')).then(reload)}>{blocked ? T('إلغاء الاشتراك', 'Cancel subscription') : T('إيقاف التجديد', 'Stop auto-renew')}</button>}
        </Card>
        {usage && Object.keys(usage).length > 0 && <Card title={T('الحصص الحالية', 'Current quotas')}><Table rows={Object.entries(usage).map(([k, v]) => ({ k, ...v }))} empty="—" columns={[
          { key: 'k', label: T('البند', 'Item'), render: r => USAGE(T)[r.k] || r.k },
          { key: 'used', label: T('المستخدم', 'Used') },
          { key: 'limit', label: T('السقف', 'Cap'), render: r => r.mode === 'unlimited' ? T('غير محدود', 'Unlimited') : (r.limit ?? '—') },
          { key: 'remaining', label: T('المتبقي', 'Left'), render: r => r.remaining == null ? '—' : r.remaining },
        ]} /></Card>}
        {owner && plans?.length > 0 && <Card title={T('الخطط المتاحة', 'Available plans')}><div className="grid g2">{plans.map(p => (
          <div key={p.id} className="card" style={{ padding: 16 }}>
            <b>{lang === 'ar' ? p.name_ar : p.name_en}</b>
            <p className="muted">{BILLING(T)[p.billing_model]} · {p.billing_model === 'commission_only' ? T('بدون رسوم ثابتة', 'No fixed fee') : money(p.price)}</p>
            {s?.plan_id === p.id ? <Badge tone="green">{T('الحالية', 'Current')}</Badge>
              : blocked ? <span className="muted">{T('الترقية غير متاحة في هذه الحالة', 'Upgrade is unavailable in this status')}</span>
              : <button className="b primary sm" onClick={() => act(() => s ? api('/merchant/subscription/upgrade', { method: 'POST', body: { plan_id: p.id } }) : api('/merchant/subscription/subscribe', { method: 'POST', body: { plan_id: p.id } }), T('تم إرسال الطلب', 'Request sent')).then(reload)}>{s ? T('طلب الترقية / التخفيض', 'Request change') : T('طلب الاشتراك', 'Request plan')}</button>}
          </div>
        ))}</div></Card>}
      </>}
      {tab === 'stats' && (statsApi.loading ? <Loading /> : statsApi.error ? <p className="muted">{T('لا إحصائيات متاحة لهذه الصلاحية.', 'Statistics are not available for this role.')}</p> : <MerchantStats stats={statsApi.data} />)}
      {tab === 'inv' && <Card pad={false}><div style={{ padding: 16 }}><p className="muted" style={{ marginBottom: 10 }}>{T('فواتير الاشتراك يصدرها فريق MONARCH. بعد صدورها يمكنك إرسال إثبات دفع إن طُلب.', 'MONARCH issues subscription invoices. After one is issued you can submit payment proof if asked.')}</p><Table rows={invoices || []} empty={T('لا فواتير بعد', 'No invoices yet')} columns={[
        { key: 'invoice_number', label: T('الرقم', 'Number') },
        { key: 'kind', label: T('النوع', 'Kind') },
        { key: 'total', label: T('المبلغ', 'Amount'), num: true, money: true },
        { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> },
        { key: 'due_at', label: T('الاستحقاق', 'Due'), render: r => fmtDate(r.due_at, lang) },
        { key: 'a', label: '', sort: false, render: r => owner && ['issued', 'pending_payment', 'overdue'].includes(r.status) ? <button className="b gold sm" onClick={() => { setPay(r); setAmt(r.total ?? r.amount); setRef('') }}>{T('إثبات دفع', 'Submit payment')}</button> : null },
      ]} /></div></Card>}
      {tab === 'com' && <>
        <p className="muted">{T('العمولة تُحسب من سعر العرض عند الاستخدام فقط.', 'Commission is calculated from offer price at redemption only.')}</p>
        {rule && <Card><dl className="kv"><dt>{T('القاعدة', 'Rule')}</dt><dd>{rule.calculation_type} {rule.commission_rate != null ? '· ' + rule.commission_rate + '%' : ''} {rule.fixed_amount ? '· ' + money(rule.fixed_amount) : ''}</dd></dl></Card>}
        <Card pad={false}><div style={{ padding: 16 }}><Table rows={commissions?.recent || []} empty="—" columns={[
          { key: 'created_at', label: T('التاريخ', 'Date'), render: r => fmtDate(r.created_at, lang) },
          { key: 'gross', label: T('سعر العرض', 'Offer price'), num: true, money: true },
          { key: 'commission_model', label: T('النموذج', 'Model') },
          { key: 'commission', label: T('العمولة', 'Commission'), num: true, money: true },
          { key: 'merchant_net', label: T('صافي المتجر', 'Store net'), num: true, money: true },
        ]} /></div></Card>
      </>}
      {pay && <Modal open onClose={() => setPay(null)} title={T('إثبات دفع يدوي', 'Manual payment proof')} width={480}>
        <p className="muted">{T('بعد الإرسال يراجع فريق MONARCH الدفعة. لا تُفعَّل الترقية قبل التأكيد.', 'MONARCH reviews the payment. Upgrades do not activate before confirmation.')}</p>
        <Field label={T('المبلغ ل.س', 'Amount SYP')}><input className="in num" type="number" value={amt} onChange={e => setAmt(e.target.value)} /></Field>
        <Field label={T('المرجع / التحويل', 'Reference')}><input className="in" value={ref} onChange={e => setRef(e.target.value)} /></Field>
        <div className="modal-actions"><button className="b primary" disabled={!amt} onClick={async () => { if (await act(() => api('/merchant/invoices/' + pay.id + '/payment', { method: 'POST', body: { amount: Number(amt), payment_method: 'bank_transfer', payment_reference: ref } }), T('تم إرسال الإثبات', 'Proof submitted'))) { setPay(null); reload() } }}>{T('إرسال', 'Submit')}</button></div>
      </Modal>}
    </>
  )
}

function MerchantStats({ stats }) {
  const T = useT()
  if (!stats) return <Loading />
  const all = stats.all || {}, period = stats.period || {}, reported = stats.reported_sales || {}
  return (
    <>
      <div className="kpis">
        <Kpi icon="check" label={T('استخدامات الدورة', 'Period redemptions')} value={nf(period.redemptions)} sub={T('كل الوقت', 'all time') + ' ' + nf(all.redemptions)} />
        <Kpi icon="wallet" label={T('سعر العروض', 'Offer sales')} value={money(period.gross)} sub={T('كل الوقت', 'all time') + ' ' + money(all.gross)} />
        <Kpi tone="gold" icon="crown" label={T('عمولة المنصة', 'Platform commission')} value={money(period.commission)} sub={T('النسبة الفعلية', 'Effective rate') + ' ' + (stats.effective_rate || 0) + '%'} />
        <Kpi tone="green" icon="store" label={T('صافي المتجر', 'Store net')} value={money(period.merchant_net)} sub={T('كل الوقت', 'all time') + ' ' + money(all.merchant_net)} />
        <Kpi icon="star" label={T('نقاط الولاء الممنوحة', 'Loyalty points granted')} value={nf(stats.loyalty_points_earned)} />
      </div>
      <Card title={T('مبيعات معلَنة (إحصائية فقط)', 'Reported sales (statistical only)')} sub={T('لا تدخل في العمولة ولا الولاء ولا الاشتراك.', 'Never used for commission, loyalty, or subscription.')}>
        <div className="kpis">
          <div><b>{money(reported.total)}</b><small>{T('المجموع المعلَن', 'Reported total')}</small></div>
          <div><b>{nf(reported.count)}</b><small>{T('فواتير', 'Invoices')}</small></div>
          <div><b>{reported.coverage || 0}%</b><small>{T('تغطية', 'Coverage')}</small></div>
          <div><b>{nf(reported.missing)}</b><small>{T('بدون إدخال', 'Missing')}</small></div>
        </div>
      </Card>
    </>
  )
}
