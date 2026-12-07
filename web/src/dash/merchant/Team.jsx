// Phase 4 merchant areas — employees (cashiers / managers with per-branch scope and permissions) and store documents.
// Owner-only (enforced server-side too). Uses the existing kit components only.
import { useRef, useState } from 'react'
import { useT, useDash, useApi, useAction, useToast, api, download, Card, Table, Modal, Field, Toggle, StatusBadge, Badge, Loading, Empty, DIcon, fmtDate, ago } from '../kit'

export const EMP_PERMS = T => ({ redeem: T('استخدام الكوبونات (المسح)', 'Redeem coupons (scan)'), 'claims.view': T('سجل الكوبونات', 'Coupon log'), 'offers.manage': T('إدارة العروض', 'Manage offers'), 'branches.manage': T('إدارة الفروع', 'Manage branches'), 'reports.view': T('التقارير والحسابات', 'Reports & statement'), 'reviews.reply': T('الرد على التقييمات', 'Reply to reviews'), support: T('الرسائل والدعم', 'Messages & support'), 'store.edit': T('تعديل ملف المتجر', 'Edit store profile'), 'loyalty.manage': T('مكافآت الولاء', 'Loyalty rewards'), 'subscription.view': T('عرض الاشتراك', 'View subscription'), 'invoice_reports.enter': T('إدخال فاتورة إحصائية', 'Enter reported invoice') })

export function Employees() {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const { data, reload } = useApi('/merchant/employees'); const branches = useApi('/merchant/branches').data || []
  const [edit, setEdit] = useState(null)
  const P = EMP_PERMS(T)
  const toggle = async e => { if (await act(() => api('/merchant/employees/' + e.id, { method: 'PATCH', body: { active: !e.active } }), e.active ? T('تم إيقاف الموظف وإنهاء جلساته', 'Employee disabled and signed out') : T('تم تفعيل الموظف', 'Employee enabled'))) reload() }
  const del = async e => { if (await confirm({ title: T('حذف الموظف؟', 'Remove employee?'), text: T('تبقى عمليات الاستخدام التي أجراها في السجل.', 'Redemptions they performed stay in the log.'), ok: T('حذف', 'Remove'), cancel: T('إلغاء', 'Cancel'), danger: true })) if (await act(() => api('/merchant/employees/' + e.id, { method: 'DELETE' }), T('تم الحذف', 'Removed'))) reload() }
  return (
    <>
      <div className="toolbar"><p className="muted" style={{ margin: 0 }}>{T('أضف موظفي الكاشير والمدراء: كل موظف يدخل بحسابه الخاص، ويمكن حصره بفرع وصلاحيات محددة. كل عملية تُسجَّل باسمه.', 'Add cashiers and managers: each signs in with their own account and can be limited to one branch and specific permissions. Every action is logged under their name.')}</p><div className="grow" />
        <button className="b primary" onClick={() => setEdit({})}><DIcon n="plus" size={16} />{T('موظف جديد', 'New employee')}</button></div>
      <Card pad={false}><div style={{ padding: 16 }}>{!data ? <Loading /> : <Table rows={data.rows} empty={T('لا يوجد موظفون بعد', 'No employees yet')} columns={[
        { key: 'name', label: T('الموظف', 'Employee'), render: r => <div className="cell-main"><div><b>{r.name}</b><small dir="ltr">{r.email}</small></div></div> },
        { key: 'branch', label: T('الفرع', 'Branch'), render: r => r.branch || <span className="muted">{T('كل الفروع', 'All branches')}</span> },
        { key: 'permissions', label: T('الصلاحيات', 'Permissions'), sort: false, render: r => <div className="chips-d">{r.permissions.map(p => <Badge key={p} tone="purple">{P[p] || p}</Badge>)}</div> },
        { key: 'last_seen_at', label: T('آخر نشاط', 'Last active'), render: r => r.last_seen_at ? <span className="muted">{ago(r.last_seen_at, lang)}</span> : '—' },
        { key: 'active', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.active ? 'active' : 'disabled'} /> },
        { key: 'a', label: '', sort: false, render: r => <div className="row gap6"><button className="b ghost sm" onClick={() => setEdit(r)}><DIcon n="edit" size={13} />{T('تعديل', 'Edit')}</button><button className="b ghost sm" onClick={() => toggle(r)}><DIcon n={r.active ? 'pause' : 'play'} size={13} />{r.active ? T('إيقاف', 'Disable') : T('تفعيل', 'Enable')}</button><button className="b danger-soft sm" onClick={() => del(r)}><DIcon n="trash" size={13} /></button></div> },
      ]} />}</div></Card>
      {edit && <EmployeeForm emp={edit} branches={branches} perms={data?.permissions || Object.keys(P)} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </>
  )
}
function EmployeeForm({ emp, branches, perms, onClose, onSaved }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const P = EMP_PERMS(T); const isNew = !emp.id
  const [f, setF] = useState({ name: emp.name || '', email: emp.email || '', phone: emp.phone || '', password: '', branch_id: emp.branch_id || '', permissions: emp.permissions || ['redeem', 'claims.view'] })
  const flip = p => setF(x => ({ ...x, permissions: x.permissions.includes(p) ? x.permissions.filter(i => i !== p) : [...x.permissions, p] }))
  const save = async () => {
    const body = { name: f.name, branch_id: f.branch_id ? Number(f.branch_id) : null, permissions: f.permissions, ...(f.password ? { password: f.password } : {}), ...(isNew ? { email: f.email, phone: f.phone || null } : {}) }
    if (await act(() => api('/merchant/employees' + (isNew ? '' : '/' + emp.id), { method: isNew ? 'POST' : 'PATCH', body }), T('تم الحفظ', 'Saved'))) onSaved()
  }
  const ok = f.name.trim() && (isNew ? /.+@.+\..+/.test(f.email) && f.password.length >= 8 : (!f.password || f.password.length >= 8)) && f.permissions.length
  return (
    <Modal open onClose={onClose} title={isNew ? T('موظف جديد', 'New employee') : T('تعديل موظف', 'Edit employee')} width={640}>
      <div className="form-grid">
        <Field label={T('الاسم', 'Name')}><input className="in" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={T('البريد (اسم الدخول)', 'Email (login)')}><input className="in" dir="ltr" type="email" value={f.email} disabled={!isNew} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
        <Field label={T('الهاتف', 'Phone')}><input className="in" dir="ltr" value={f.phone} disabled={!isNew} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label={isNew ? T('كلمة المرور', 'Password') : T('كلمة مرور جديدة (اختياري)', 'New password (optional)')} hint={T('8 أحرف على الأقل — تغييرها ينهي جلسات الموظف', 'At least 8 characters — changing it signs the employee out')}><input className="in" dir="ltr" type="password" autoComplete="new-password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
        <Field label={T('الفرع', 'Branch')} hint={T('موظف الفرع يرى ويستخدم كوبونات فرعه فقط', 'A branch employee only sees and redeems at their branch')}><select className="in" value={f.branch_id} onChange={e => setF({ ...f, branch_id: e.target.value })}><option value="">{T('كل الفروع', 'All branches')}</option>{branches.map(b => <option key={b.id} value={b.id}>{lang === 'ar' ? b.name_ar : b.name_en || b.name_ar}</option>)}</select></Field>
        <div className="form-sec">{T('الصلاحيات', 'Permissions')}</div>
        <div className="span3 chips-d">{perms.map(p => <button type="button" key={p} className={'chip-d' + (f.permissions.includes(p) ? ' on' : '')} onClick={() => flip(p)}>{f.permissions.includes(p) && <DIcon n="check" size={12} />}{P[p] || p}</button>)}</div>
      </div>
      <div className="modal-actions"><button className="b ghost" onClick={onClose}>{T('إلغاء', 'Cancel')}</button><button className="b primary" disabled={!ok} onClick={save}>{T('حفظ', 'Save')}</button></div>
    </Modal>
  )
}

const DOC_KINDS = T => [['commercial_register', T('السجل التجاري', 'Commercial register')], ['license', T('الرخصة / إذن المزاولة', 'Licence / permit')], ['id', T('هوية المالك', "Owner's ID")], ['other', T('وثيقة أخرى', 'Other document')]]
export function Documents() {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const { data, reload } = useApi('/merchant/documents'); const [kind, setKind] = useState('commercial_register'); const [busy, setBusy] = useState(false); const inp = useRef()
  const K = Object.fromEntries(DOC_KINDS(T))
  const upload = async file => {
    if (!file) return
    const fd = new FormData(); fd.append('kind', kind); fd.append('file', file)
    setBusy(true); const r = await act(() => api('/merchant/documents', { method: 'POST', body: fd }), T('تم رفع الوثيقة — بانتظار المراجعة', 'Document uploaded — awaiting review')); setBusy(false)
    if (inp.current) inp.current.value = ''
    if (r) reload()
  }
  const del = async d => { if (await confirm({ title: T('حذف الوثيقة؟', 'Delete document?'), ok: T('حذف', 'Delete'), cancel: T('إلغاء', 'Cancel'), danger: true })) if (await act(() => api('/merchant/documents/' + d.id, { method: 'DELETE' }), T('تم الحذف', 'Deleted'))) reload() }
  return (
    <>
      <Card title={T('رفع وثيقة', 'Upload a document')} sub={T('PDF أو صورة (JPG / PNG / WEBP) حتى 10MB. الوثائق خاصة ولا يراها إلا فريق MONARCH.', 'PDF or image (JPG / PNG / WEBP) up to 10 MB. Documents are private and only visible to the MONARCH team.')}>
        <div className="row gap10" style={{ flexWrap: 'wrap' }}>
          <select className="in" style={{ width: 240 }} value={kind} onChange={e => setKind(e.target.value)}>{DOC_KINDS(T).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <input ref={inp} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={e => upload(e.target.files[0])} />
          <button className="b primary" disabled={busy} onClick={() => inp.current?.click()}><DIcon n="up" size={15} />{busy ? T('جارٍ الرفع…', 'Uploading…') : T('اختيار ملف', 'Choose file')}</button>
        </div>
      </Card>
      <div style={{ height: 16 }} />
      <Card pad={false}><div style={{ padding: 16 }}>{!data ? <Loading /> : <Table rows={data} empty={T('لم تُرفع وثائق بعد', 'No documents uploaded yet')} columns={[
        { key: 'kind', label: T('النوع', 'Type'), render: r => K[r.kind] || r.kind },
        { key: 'original_name', label: T('الملف', 'File'), render: r => <button className="lnk" onClick={() => act(() => download('/merchant/documents/' + r.id + '/file', r.original_name || 'document'))}><DIcon n="download" size={13} /> {r.original_name}</button> },
        { key: 'created_at', label: T('تاريخ الرفع', 'Uploaded'), render: r => <span className="muted">{fmtDate(r.created_at, lang)}</span> },
        { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> },
        { key: 'review_note', label: T('ملاحظة المراجعة', 'Review note'), render: r => r.review_note || '—' },
        { key: 'a', label: '', sort: false, render: r => r.status !== 'approved' ? <button className="b danger-soft sm" onClick={() => del(r)}><DIcon n="trash" size={13} /></button> : null },
      ]} />}</div></Card>
    </>
  )
}
