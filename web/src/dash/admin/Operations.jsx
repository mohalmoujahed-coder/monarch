// Phase 4 admin areas — coupons control, expenses & net profit, merchant documents review, content pages.
// Built only from existing kit components so the approved dashboard design is unchanged.
import { useState } from 'react'
import { useT, useDash, useApi, useAction, useToast, api, download, Card, Kpi, Table, Pager, Search, Seg, Tabs, Modal, Field, StatusBadge, Badge, ExportButtons, Loading, DIcon, nf, money, compact, fmtDate, typeName } from '../kit'
import { can } from './AdminApp'

const CLAIM_ST = T => ({ claimed: T('محجوز', 'Claimed'), redeemed: T('مستخدم', 'Redeemed'), cancelled: T('ملغى', 'Cancelled'), expired: T('منتهي', 'Expired') })

// ═════════ Coupons (all claims, search by code / phone, cancel open coupons) ═════════
export function Coupons({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const [q, setQ] = useState(''); const [st, setSt] = useState(''); const [offset, setOffset] = useState(0); const [cx, setCx] = useState(null); const [reason, setReason] = useState('')
  const { data, reload } = useApi('/admin/claims', { q, status: st, offset, limit: 50 })
  const L = CLAIM_ST(T)
  const cancel = async () => { if (await act(() => api('/admin/claims/' + cx.id, { method: 'PATCH', body: { reason } }), T('تم إلغاء الكوبون', 'Coupon cancelled'))) { setCx(null); setReason(''); reload() } }
  return (
    <>
      <div className="toolbar"><Search value={q} onChange={v => { setQ(v); setOffset(0) }} placeholder={T('ابحث بالرمز أو الهاتف أو الاسم', 'Search code, phone or name')} />
        <Seg small value={st} onChange={v => { setSt(v); setOffset(0) }} items={[['', T('الكل', 'All')], ['claimed', L.claimed], ['redeemed', L.redeemed], ['cancelled', L.cancelled]]} /></div>
      <Card pad={false}><div style={{ padding: 16 }}>
        {!data ? <Loading /> : <><Table dense rows={data.rows} empty={T('لا توجد كوبونات', 'No coupons')} columns={[
          { key: 'code', label: T('الرمز', 'Code'), render: r => <b className="num" dir="ltr">{r.code}</b> },
          { key: 'status', label: T('الحالة', 'Status'), render: r => <span title={r.cancel_reason || ''}><Badge tone={{ claimed: 'purple', redeemed: 'green', cancelled: 'red' }[r.status] || 'grey'}>{L[r.status] || r.status}</Badge></span> },
          { key: 'title_ar', label: T('العرض', 'Offer'), render: r => <div className="cell-main"><div><b>{lang === 'ar' ? r.title_ar : r.title_en || r.title_ar}</b><small>{lang === 'ar' ? r.m_ar : r.m_en}{r.branch ? ' · ' + r.branch : ''}</small></div></div> },
          { key: 'name', label: T('العميل', 'Customer'), render: r => <div className="cell-main"><div><b>{r.name || T('زائر', 'Guest')}</b><small dir="ltr">{r.phone || '#' + r.uid}</small></div></div> },
          { key: 'created_at', label: T('الحجز', 'Claimed'), render: r => <span className="muted">{fmtDate(r.created_at, lang)}</span> },
          { key: 'redeemed_at', label: T('الاستخدام', 'Redeemed'), render: r => r.redeemed_at ? <span className="muted">{fmtDate(r.redeemed_at, lang)}</span> : '—' },
          { key: 'price', label: T('السعر', 'Price'), num: true, money: true },
          { key: 'commission', label: T('العمولة', 'Commission'), num: true, render: r => r.commission != null ? money(r.commission) : '—' },
          ...(can(me, 'offers.manage') ? [{ key: 'a', label: '', sort: false, render: r => r.status === 'claimed' ? <button className="b ghost sm" onClick={() => setCx(r)}><DIcon n="x" size={13} />{T('إلغاء', 'Cancel')}</button> : null }] : []),
        ]} /><Pager offset={offset} limit={50} total={data.total} onChange={setOffset} /></>}
      </div></Card>
      <Modal open={!!cx} onClose={() => setCx(null)} title={T('إلغاء الكوبون', 'Cancel coupon') + ' ' + (cx?.code || '')} width={480}>
        <p className="muted" style={{ marginTop: 0 }}>{T('الكوبونات المستخدمة سجلات مالية ولا يمكن إلغاؤها. يُسجَّل الإلغاء في سجل النشاط.', 'Redeemed coupons are financial records and cannot be cancelled. The cancellation is written to the activity log.')}</p>
        <Field label={T('السبب', 'Reason')}><input className="in" value={reason} onChange={e => setReason(e.target.value)} maxLength={200} /></Field>
        <div className="modal-actions"><button className="b ghost" onClick={() => setCx(null)}>{T('رجوع', 'Back')}</button><button className="b danger" disabled={!reason.trim()} onClick={cancel}>{T('تأكيد الإلغاء', 'Confirm cancel')}</button></div>
      </Modal>
    </>
  )
}

// ═════════ Expenses & net profit (P&L computed from transactions and expense records) ═════════
const EXP_CATS = T => [['salaries', T('رواتب', 'Salaries')], ['marketing', T('تسويق', 'Marketing')], ['hosting', T('استضافة وخوادم', 'Hosting & servers')], ['sms', T('رسائل SMS', 'SMS')], ['rent', T('إيجار', 'Rent')], ['legal', T('قانونية وتراخيص', 'Legal & licences')], ['other', T('أخرى', 'Other')]]
export function Expenses({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const [tab, setTab] = useState('profit'); const [open, setOpen] = useState(false)
  const today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10)
  const [f, setF] = useState({ category: 'marketing', amount: '', spent_on: today, description: '', reference: '' })
  const ex = useApi('/admin/finance/expenses'); const pl = useApi('/admin/finance/profit')
  const cats = Object.fromEntries(EXP_CATS(T))
  const save = async () => { if (await act(() => api('/admin/finance/expenses', { method: 'POST', body: { ...f, amount: Number(f.amount) } }), T('تم تسجيل المصروف', 'Expense recorded'))) { setOpen(false); setF({ ...f, amount: '', description: '', reference: '' }); ex.reload(); pl.reload() } }
  const del = async r => { if (await confirm({ title: T('حذف هذا المصروف؟', 'Delete this expense?'), ok: T('حذف', 'Delete'), cancel: T('إلغاء', 'Cancel'), danger: true }) && await act(() => api('/admin/finance/expenses/' + r.id, { method: 'DELETE' }), T('تم الحذف', 'Deleted'))) { ex.reload(); pl.reload() } }
  if (!ex.data || !pl.data) return <Loading />
  const cur = pl.data[0] || {}; /* API returns months newest-first */ const ytd = pl.data.reduce((a, r) => ({ commission: a.commission + r.commission, expenses: a.expenses + r.expenses, net: a.net + r.net }), { commission: 0, expenses: 0, net: 0 })
  return (
    <>
      <div className="toolbar"><Tabs value={tab} onChange={setTab} items={[['profit', T('صافي الربح الشهري', 'Monthly net profit')], ['expenses', T('المصاريف', 'Expenses'), ex.data.rows.length]]} /><div className="grow" />
        <span className="muted" style={{ fontSize: 12 }}>{T('الربح:', 'Profit:')}</span><ExportButtons path="/admin/export/profit" name="monarch-profit" /><span className="muted" style={{ fontSize: 12 }}>{T('المصاريف:', 'Expenses:')}</span><ExportButtons path="/admin/export/expenses" name="monarch-expenses" />
        {can(me, 'finance.manage') && <button className="b primary" onClick={() => setOpen(true)}><DIcon n="plus" size={15} />{T('مصروف جديد', 'New expense')}</button>}</div>
      <div className="kpis">
        <Kpi tone="gold" icon="crown" label={T('عمولات هذا الشهر', 'Commission this month')} value={compact(cur.commission)} />
        <Kpi tone="amber" icon="wallet" label={T('مصاريف هذا الشهر', 'Expenses this month')} value={compact(cur.expenses)} />
        <Kpi tone={cur.net >= 0 ? 'green' : 'red'} icon="chart" label={T('صافي ربح الشهر', 'Net profit this month')} value={compact(cur.net)} />
        <Kpi tone="hero" icon="chart" label={T('صافي الربح (12 شهراً)', 'Net profit (12 months)')} value={compact(ytd.net)} sub={T('عمولات', 'commission') + ' ' + compact(ytd.commission) + ' · ' + T('مصاريف', 'expenses') + ' ' + compact(ytd.expenses)} />
      </div>
      {tab === 'profit' && <Card pad={false}><div style={{ padding: 16 }}><Table rows={pl.data} rowKey="k" empty="—" columns={[
        { key: 'k', label: T('الشهر', 'Month'), render: r => <b className="num">{r.k}</b> }, { key: 'redemptions', label: T('العمليات', 'Txns'), num: true },
        { key: 'revenue', label: T('المبيعات عبر المنصة', 'Sales via platform'), num: true, money: true }, { key: 'commission', label: T('العمولات (الإيراد)', 'Commission (revenue)'), num: true, money: true },
        { key: 'expenses', label: T('المصاريف', 'Expenses'), num: true, money: true },
        { key: 'net', label: T('صافي الربح', 'Net profit'), num: true, render: r => <b className="num" style={{ color: r.net >= 0 ? 'var(--green)' : 'var(--red)' }}>{money(r.net)}</b> },
      ]} /></div></Card>}
      {tab === 'expenses' && <><Card pad={false}><div style={{ padding: 16 }}><Table rows={ex.data.rows} empty={T('لا توجد مصاريف مسجّلة', 'No expenses recorded')} columns={[
        { key: 'spent_on', label: T('التاريخ', 'Date'), render: r => <span className="num">{r.spent_on}</span> }, { key: 'category', label: T('البند', 'Category'), render: r => <Badge tone="grey">{cats[r.category] || r.category}</Badge> },
        { key: 'description', label: T('الوصف', 'Description') }, { key: 'reference', label: T('المرجع', 'Reference') }, { key: 'amount', label: T('المبلغ', 'Amount'), num: true, money: true }, { key: 'by_name', label: T('بواسطة', 'By') },
        ...(can(me, 'finance.manage') ? [{ key: 'a', label: '', sort: false, render: r => <button className="b ghost sm icon" title={T('حذف', 'Delete')} onClick={() => del(r)}><DIcon n="trash" size={14} /></button> }] : []),
      ]} /></div></Card>
        {ex.data.byCategory.length > 0 && <Card title={T('حسب البند', 'By category')}><Table dense rows={ex.data.byCategory} rowKey="category" columns={[{ key: 'category', label: T('البند', 'Category'), render: r => cats[r.category] || r.category }, { key: 'n', label: T('العدد', 'Count'), num: true }, { key: 'total', label: T('الإجمالي', 'Total'), num: true, money: true }]} /></Card>}</>}
      <Modal open={open} onClose={() => setOpen(false)} title={T('تسجيل مصروف', 'Record expense')} width={560}>
        <div className="form-grid">
          <Field label={T('البند', 'Category')}><select className="in" value={f.category} onChange={e => setF({ ...f, category: e.target.value })}>{EXP_CATS(T).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label={T('المبلغ (ل.س)', 'Amount (SYP)')}><input className="in num" dir="ltr" inputMode="numeric" value={f.amount} onChange={e => setF({ ...f, amount: e.target.value.replace(/[^0-9]/g, '') })} /></Field>
          <Field label={T('التاريخ', 'Date')}><input className="in" type="date" value={f.spent_on} onChange={e => setF({ ...f, spent_on: e.target.value })} /></Field>
          <Field label={T('الوصف', 'Description')} span={2}><input className="in" value={f.description} onChange={e => setF({ ...f, description: e.target.value })} maxLength={250} /></Field>
          <Field label={T('رقم الفاتورة / المرجع', 'Invoice / reference')}><input className="in" value={f.reference} onChange={e => setF({ ...f, reference: e.target.value })} /></Field>
        </div>
        <div className="modal-actions"><button className="b ghost" onClick={() => setOpen(false)}>{T('إلغاء', 'Cancel')}</button><button className="b primary" disabled={!(Number(f.amount) > 0) || !f.spent_on} onClick={save}>{T('حفظ', 'Save')}</button></div>
      </Modal>
    </>
  )
}

// ═════════ Merchant documents review ═════════
const DOC_KIND = T => ({ commercial_register: T('سجل تجاري', 'Commercial register'), license: T('رخصة', 'Licence'), id: T('هوية', 'ID'), other: T('أخرى', 'Other') })
export function Documents({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const [st, setSt] = useState('pending'); const [rej, setRej] = useState(null); const [note, setNote] = useState('')
  const { data, reload } = useApi('/admin/documents', { status: st })
  const K = DOC_KIND(T)
  const review = async (d, status, review_note = '') => { if (await act(() => api('/admin/documents/' + d.id, { method: 'PATCH', body: { status, review_note } }), status === 'approved' ? T('تم اعتماد الوثيقة', 'Document approved') : T('تم رفض الوثيقة', 'Document rejected'))) { setRej(null); setNote(''); reload() } }
  const open = d => act(() => download('/admin/documents/' + d.id + '/file', d.original_name || 'document', /\.(pdf|png|jpe?g|webp)$/i.test(d.original_name || '')))
  return (
    <>
      <div className="toolbar"><Seg value={st} onChange={setSt} items={[['pending', T('بانتظار المراجعة', 'Pending')], ['approved', T('معتمدة', 'Approved')], ['rejected', T('مرفوضة', 'Rejected')], ['', T('الكل', 'All')]]} /></div>
      <Card pad={false}><div style={{ padding: 16 }}>{!data ? <Loading /> : <Table rows={data} empty={T('لا توجد وثائق', 'No documents')} columns={[
        { key: 'name_ar', label: T('التاجر', 'Merchant'), render: r => <div className="cell-main"><div><b>{lang === 'ar' ? r.name_ar : r.name_en}</b><small><StatusBadge s={r.merchant_status} /></small></div></div> },
        { key: 'kind', label: T('النوع', 'Type'), render: r => K[r.kind] || r.kind }, { key: 'original_name', label: T('الملف', 'File'), render: r => <button className="lnk" onClick={() => open(r)}><DIcon n="eye" size={13} /> {r.original_name}</button> },
        { key: 'created_at', label: T('الرفع', 'Uploaded'), render: r => <span className="muted">{fmtDate(r.created_at, lang)}</span> },
        { key: 'status', label: T('الحالة', 'Status'), render: r => <span title={r.review_note || ''}><StatusBadge s={r.status} /></span> }, { key: 'reviewer', label: T('المراجع', 'Reviewer') },
        ...(can(me, 'merchants.manage') ? [{ key: 'a', label: '', sort: false, render: r => <div className="row gap6">{r.status !== 'approved' && <button className="b soft sm" onClick={() => review(r, 'approved')}><DIcon n="check" size={13} />{T('اعتماد', 'Approve')}</button>}{r.status !== 'rejected' && <button className="b ghost sm" onClick={() => setRej(r)}><DIcon n="x" size={13} />{T('رفض', 'Reject')}</button>}</div> }] : []),
      ]} />}</div></Card>
      <Modal open={!!rej} onClose={() => setRej(null)} title={T('رفض الوثيقة', 'Reject document')} width={480}>
        <Field label={T('السبب (يظهر للتاجر)', 'Reason (shown to the merchant)')}><input className="in" value={note} onChange={e => setNote(e.target.value)} maxLength={250} /></Field>
        <div className="modal-actions"><button className="b ghost" onClick={() => setRej(null)}>{T('رجوع', 'Back')}</button><button className="b danger" disabled={!note.trim()} onClick={() => review(rej, 'rejected', note)}>{T('رفض', 'Reject')}</button></div>
      </Modal>
    </>
  )
}

// ═════════ Content pages (terms, privacy, about, FAQ, merchant terms) shown in the apps ═════════
const PAGES = T => [['terms', T('الشروط والأحكام', 'Terms & conditions')], ['privacy', T('سياسة الخصوصية', 'Privacy policy')], ['about', T('من نحن', 'About')], ['faq', T('الأسئلة الشائعة', 'FAQ')], ['merchant_terms', T('شروط التجار', 'Merchant terms')]]
export function Pages() {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const [k, setK] = useState('terms'); const { data, reload } = useApi('/admin/pages'); const [edit, setEdit] = useState({})
  if (!data) return <Loading />
  const cur = { ar: '', en: '', ...(data[k] || {}), ...(edit[k] || {}) }
  const set = (f, v) => setEdit(e => ({ ...e, [k]: { ...cur, ...(e[k] || {}), [f]: v } }))
  const save = async () => { if (await act(() => api('/admin/pages/' + k, { method: 'PUT', body: { ar: cur.ar, en: cur.en } }), T('تم النشر', 'Published'))) { setEdit(e => ({ ...e, [k]: undefined })); reload() } }
  return (
    <>
      <div className="toolbar"><Tabs value={k} onChange={setK} items={PAGES(T).map(([key, l]) => [key, l])} /></div>
      <Card title={PAGES(T).find(p => p[0] === k)[1]} sub={data[k]?.updated_at ? T('آخر تحديث', 'Last updated') + ' ' + fmtDate(data[k].updated_at, lang) : T('غير منشورة بعد — تظهر في التطبيق بعد النشر', 'Not published yet — appears in the apps once published')}
        actions={<button className="b primary" disabled={!edit[k]} onClick={save}><DIcon n="check" size={15} />{T('نشر', 'Publish')}</button>}>
        <div className="form-grid">
          <Field label={T('النص العربي', 'Arabic text')} span={3}><textarea className="in" rows={12} value={cur.ar} onChange={e => set('ar', e.target.value)} /></Field>
          <Field label={T('النص الإنجليزي', 'English text')} span={3}><textarea className="in" dir="ltr" rows={10} value={cur.en} onChange={e => set('en', e.target.value)} /></Field>
        </div>
      </Card>
    </>
  )
}
