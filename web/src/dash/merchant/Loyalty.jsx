import { useState } from 'react'
import { useT, useDash, useApi, useAction, api, Card, Table, Tabs, Modal, Field, StatusBadge, Loading, DIcon, money, fmtDate } from '../kit'

export default function Loyalty({ employee }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const [tab, setTab] = useState('prog')
  const { data: prog } = useApi('/merchant/loyalty/program')
  const rewards = useApi('/merchant/loyalty/rewards')
  const tx = useApi('/merchant/loyalty/transactions')
  const sales = useApi('/merchant/invoice-reports')
  const [rw, setRw] = useState(null)
  const canManage = !employee || (employee.permissions || []).includes('loyalty.manage')
  if (!prog) return <Loading />
  return (
    <>
      <div className="alert info" style={{ marginBottom: 14 }}><DIcon n="shield" size={16} />{T('نسبة الولاء وسعر النقطة يضبطهما المدير. النقاط من سعر العرض عند الاستخدام، وليس من فاتورة العميل.', 'Loyalty rate and point conversion are set by admin. Points come from offer price at redeem, never from the customer invoice.')}</div>
      <Tabs value={tab} onChange={setTab} items={[['prog', T('البرنامج', 'Program')], ['rw', T('المكافآت', 'Rewards')], ['tx', T('الحركات', 'Ledger')], ['rep', T('مبيعات معلَنة', 'Reported sales')]]} />
      {tab === 'prog' && <Card title={T('حالة الولاء', 'Loyalty status')}>
        <dl className="kv">
          <dt>{T('الحالة', 'Status')}</dt><dd><StatusBadge s={prog.status || 'inactive'} /></dd>
          <dt>{T('نسبة الولاء', 'Loyalty rate')}</dt><dd>{prog.loyalty_rate != null ? prog.loyalty_rate + '%' : '—'}</dd>
          <dt>{T('ليرة لكل نقطة', 'SYP per point')}</dt><dd>{prog.currency_per_point ?? '—'}</dd>
          <dt>{T('التقريب', 'Rounding')}</dt><dd>{prog.points_rounding_mode || 'floor'}</dd>
        </dl>
        <p className="muted" style={{ marginTop: 10 }}>{T('هذه القيم للعرض فقط. لتغييرها تواصل مع MONARCH.', 'These values are read-only. Contact MONARCH to change them.')}</p>
      </Card>}
      {tab === 'rw' && <>
        <div className="toolbar"><div className="grow" />{canManage && <button className="b primary" onClick={() => setRw({ name_ar: '', name_en: '', points_required: 50, description_ar: '' })}><DIcon n="plus" size={16} />{T('مكافأة', 'Reward')}</button>}</div>
        <Card pad={false}><div style={{ padding: 16 }}><Table rows={rewards.data || []} empty={T('لا مكافآت', 'No rewards')} columns={[
          { key: 'name_ar', label: T('المكافأة', 'Reward'), render: r => lang === 'ar' ? r.name_ar : (r.name_en || r.name_ar) },
          { key: 'points_required', label: T('النقاط', 'Points') },
          { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> },
        ]} /></div></Card>
      </>}
      {tab === 'tx' && <Card pad={false}><div style={{ padding: 16 }}><Table rows={tx.data || []} empty="—" columns={[
        { key: 'created_at', label: T('التاريخ', 'Date'), render: r => fmtDate(r.created_at, lang) },
        { key: 'type', label: T('النوع', 'Type') },
        { key: 'points', label: T('النقاط', 'Points') },
        { key: 'description', label: T('الوصف', 'Note') },
      ]} /></div></Card>}
      {tab === 'rep' && sales.data && <Card title={T('مبيعات معلَنة — ليست سجلات محاسبية موثّقة', 'Merchant-reported sales — not independently verified')}>
        <div className="kpis">
          <div className="kpi"><span className="kpi-l">{T('المجموع', 'Total')}</span><b className="kpi-v num">{money(sales.data.total)}</b></div>
          <div className="kpi"><span className="kpi-l">{T('فواتير', 'Invoices')}</span><b className="kpi-v num">{sales.data.count}</b></div>
          <div className="kpi"><span className="kpi-l">{T('تغطية', 'Coverage')}</span><b className="kpi-v num">{sales.data.coverage}%</b></div>
          <div className="kpi"><span className="kpi-l">{T('بدون إدخال', 'Missing')}</span><b className="kpi-v num">{sales.data.missing}</b></div>
        </div>
        <p className="muted">{T('هذا الرقم لا يدخل في العمولة ولا في نقاط الولاء.', 'This figure never enters commission or loyalty calculations.')}</p>
      </Card>}
      {rw && <Modal open onClose={() => setRw(null)} title={T('مكافأة جديدة', 'New reward')} width={480}>
        <Field label={T('الاسم عربي', 'Arabic name')}><input className="in" value={rw.name_ar} onChange={e => setRw({ ...rw, name_ar: e.target.value })} /></Field>
        <Field label={T('الاسم إنجليزي', 'English name')}><input className="in" value={rw.name_en} onChange={e => setRw({ ...rw, name_en: e.target.value })} /></Field>
        <Field label={T('النقاط المطلوبة', 'Points required')}><input className="in num" type="number" value={rw.points_required} onChange={e => setRw({ ...rw, points_required: e.target.value })} /></Field>
        <Field label={T('الوصف', 'Description')}><input className="in" value={rw.description_ar} onChange={e => setRw({ ...rw, description_ar: e.target.value })} /></Field>
        <div className="modal-actions"><button className="b primary" disabled={!rw.name_ar || !rw.points_required} onClick={async () => { if (await act(() => api('/merchant/loyalty/rewards', { method: 'POST', body: { ...rw, points_required: Number(rw.points_required) } }), T('تمت الإضافة', 'Added'))) { setRw(null); rewards.reload() } }}>{T('حفظ', 'Save')}</button></div>
      </Modal>}
    </>
  )
}
