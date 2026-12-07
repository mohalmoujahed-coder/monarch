import { useEffect, useState } from 'react'
import { useT, useDash, useApi, useAction, useToast, api, Card, Kpi, Table, Pager, Search, Seg, Tabs, Drawer, Modal, Field, Toggle, GeoPicker, MediaInput, GalleryInput, MapPin, AreaChart, StatusBadge, Badge, ExportButtons, Loading, Empty, DIcon, nf, money, compact, fmtDate, ago, shortKey, pct, typeIcon, typeName, imgUrl, PERIOD_ITEMS } from '../kit'
import { can } from './AdminApp'

const EVENT_LABEL = (T) => ({ app_open: T('فتح التطبيق', 'Opened app'), offer_view: T('شاهد عرضاً', 'Viewed offer'), vendor_view: T('زار متجراً', 'Visited store'), search: T('بحث', 'Searched'), banner_click: T('ضغط إعلاناً', 'Clicked banner'), banner_imp: T('ظهور إعلان', 'Banner impression'), share: T('مشاركة', 'Shared'), section_view: T('فتح قسماً', 'Opened section'), set_location: T('غيّر الموقع', 'Changed location'), call: T('اتصل بمتجر', 'Called store'), directions: T('طلب الاتجاهات', 'Got directions') })

// ═════════ Users ═════════
export function Users({ me }) {
  const T = useT(); const { lang } = useDash()
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [geo, setGeo] = useState(null); const [offset, setOffset] = useState(0)
  const [open, setOpen] = useState(null); const [geoOpen, setGeoOpen] = useState(false)
  const { data, reload } = useApi('/admin/users', { q, status, geo, offset, limit: 50 })
  useEffect(() => setOffset(0), [q, status, geo])
  return (
    <>
      <div className="toolbar">
        <Search value={q} onChange={setQ} placeholder={T('ابحث بالاسم أو الهاتف أو البريد…', 'Search name, phone or email…')} />
        <Seg value={status} onChange={setStatus} items={[['', T('الكل', 'All')], ['active', T('نشط', 'Active')], ['banned', T('محظور', 'Banned')], ['disabled', T('معطّل', 'Disabled')]]} />
        <button className={'b ' + (geo ? 'soft' : 'ghost')} onClick={() => setGeoOpen(true)}><DIcon n="pin" size={15} />{geo ? T('موقع محدد', 'Location filter') : T('كل المواقع', 'All locations')}</button>
        {geo && <button className="b ghost sm" onClick={() => setGeo(null)}><DIcon n="x" size={13} /></button>}
        <div className="grow" />
        <ExportButtons path="/admin/export/users" name="monarch-users" />
      </div>
      <Card pad={false}>
        <div style={{ padding: 16 }}>
          {!data ? <Loading /> : <>
            <Table rows={data.rows} onRow={r => setOpen(r.id)} empty={T('لا يوجد مستخدمون مطابقون', 'No matching users')} columns={[
              { key: 'name', label: T('الاسم', 'Name'), render: r => <div className="cell-main"><span className="logo-sq" style={{ background: '#2A1458' }}>{(r.name || '#')[0]}</span><div><b>{r.name || T('زائر', 'Guest') + ' #' + r.id}</b>{r.email ? <small>{r.email}</small> : null}</div></div> },
              { key: 'phone', label: T('الهاتف', 'Phone'), render: r => <span className="num" dir="ltr">{r.phone || '—'}</span> },
              { key: 'age', label: T('العمر', 'Age'), render: r => r.age ?? '—' },
              { key: 'gender', label: T('الجنس', 'Gender'), render: r => r.gender === 'male' ? T('ذكر', 'Male') : r.gender === 'female' ? T('أنثى', 'Female') : '—' },
              { key: 'city', label: T('المدينة', 'City'), render: r => <small className="muted">{r.city ? r.city.split(' › ').slice(-2).join(' › ') : '—'}</small> },
              { key: 'otp', label: T('رمز OTP', 'OTP'), render: r => r.otp ? <div><b className="num" dir="ltr">{r.otp.code}</b><div className="muted">{fmtDate(r.otp.expires_at, lang)}</div></div> : <span className="muted">{T('لا يوجد', 'None')}</span> },
              { key: 'phone_verified_at', label: T('التحقق', 'Verified'), render: r => r.phone_verified_at ? <Badge tone="purple">{T('مؤكد', 'Verified')}</Badge> : <Badge>{T('غير مؤكد', 'Unverified')}</Badge> },
              { key: 'claims', label: T('حجوزات', 'Claims'), num: true }, { key: 'redemptions', label: T('استخدامات', 'Redeemed'), num: true },
              { key: 'last_seen_at', label: T('آخر نشاط', 'Last seen'), render: r => <span className="muted">{ago(r.last_seen_at, lang)}</span> },
              { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> },
            ]} />
            <Pager offset={offset} limit={50} total={data.total} onChange={setOffset} />
          </>}
        </div>
      </Card>
      <Modal open={geoOpen} onClose={() => setGeoOpen(false)} title={T('تصفية حسب الموقع', 'Filter by location')} width={520}>
        <GeoPicker value={geo} onChange={setGeo} anyLevel allowEmpty />
        <div className="modal-actions"><button className="b primary" onClick={() => setGeoOpen(false)}>{T('تطبيق', 'Apply')}</button></div>
      </Modal>
      <UserDrawer id={open} onClose={() => setOpen(null)} me={me} onChanged={reload} />
    </>
  )
}
function UserDrawer({ id, onClose, me, onChanged }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const { data, reload } = useApi(id ? '/admin/users/' + id : null)
  const [tab, setTab] = useState('activity'); const [notif, setNotif] = useState(false); const [freshOtp, setFreshOtp] = useState(null)
  useEffect(() => setFreshOtp(null), [id])
  const resendOtp = async () => {
    const r = await act(() => api('/admin/users/' + id + '/otp', { method: 'POST' }), T('تم إرسال رمز جديد', 'New code sent'))
    if (r) { setFreshOtp(r); reload(); onChanged() }
  }
  const EV = EVENT_LABEL(T)
  const setStatus = async st => {
    const ok = await confirm({ title: st === 'active' ? T('إعادة تفعيل المستخدم؟', 'Reactivate user?') : st === 'banned' ? T('حظر المستخدم؟', 'Ban this user?') : T('تعطيل الحساب؟', 'Disable account?'), input: st !== 'active' ? T('السبب (يُحفظ في سجل النشاط)', 'Reason (saved in audit log)') : null, ok: T('تأكيد', 'Confirm'), cancel: T('إلغاء', 'Cancel'), danger: st !== 'active' })
    if (!ok) return
    if (await act(() => api('/admin/users/' + id, { method: 'PATCH', body: { status: st, reason: ok.value } }), T('تم التحديث', 'Updated'))) { reload(); onChanged() }
  }
  const u = data?.user
  return (
    <Drawer open={!!id} onClose={onClose} title={u ? (u.name || T('زائر', 'Guest') + ' #' + u.id) : '…'} actions={u && can(me, 'users.manage') && <>
      {u.phone && <button className="b soft sm" onClick={resendOtp}><DIcon n="key" size={14} />{T('توليد وإرسال OTP', 'Regenerate OTP')}</button>}
      {can(me, 'notifications.send') && <button className="b soft sm" onClick={() => setNotif(true)}><DIcon n="send" size={14} />{T('إرسال إشعار', 'Notify')}</button>}
      {u.status === 'active' ? <><button className="b ghost sm" onClick={() => setStatus('disabled')}>{T('تعطيل', 'Disable')}</button><button className="b danger-soft sm" onClick={() => setStatus('banned')}>{T('حظر', 'Ban')}</button></>
        : <button className="b ok-soft sm" onClick={() => setStatus('active')}>{T('رفع الحظر / تفعيل', 'Unban / activate')}</button>}
    </>}>
      {!data ? <Loading /> : <>
        <div className="grid g4">
          <Kpi icon="eye" label={T('مشاهدات العروض', 'Offer views')} value={nf(data.stats.views)} />
          <Kpi icon="grid" label={T('مرات فتح التطبيق', 'App opens')} value={nf(data.stats.opens)} />
          <Kpi icon="ticket" label={T('الحجوزات', 'Claims')} value={nf(data.claims.length)} />
          <Kpi tone="gold" icon="wallet" label={T('إجمالي التوفير', 'Total saved')} value={compact(data.stats.saved)} />
        </div>
        <Card title={T('الملف الشخصي', 'Profile')}>
          <dl className="kv">
            <dt>{T('الحالة', 'Status')}</dt><dd><StatusBadge s={u.status} /></dd>
            <dt>{T('الهاتف', 'Phone')}</dt><dd dir="ltr" style={{ textAlign: 'start' }}>{u.phone || '—'}</dd>
            <dt>{T('العمر', 'Age')}</dt><dd>{u.age ?? '—'}</dd>
            <dt>{T('الجنس', 'Gender')}</dt><dd>{u.gender === 'male' ? T('ذكر', 'Male') : u.gender === 'female' ? T('أنثى', 'Female') : '—'}</dd>
            <dt>{T('رمز OTP', 'OTP')}</dt><dd dir="ltr" style={{ textAlign: 'start' }}>{(freshOtp || u.otp) ? <b className="num">{(freshOtp || u.otp).code}</b> : T('لا يوجد', 'None')}{(freshOtp || u.otp) ? <small className="muted"> · {fmtDate((freshOtp || u.otp).expires_at, lang)}</small> : null}</dd>
            <dt>{T('البريد', 'Email')}</dt><dd>{u.email || '—'}</dd>
            <dt>{T('الموقع', 'Location')}</dt><dd>{u.city || '—'}</dd>
            <dt>{T('اللغة', 'Language')}</dt><dd>{u.lang === 'en' ? 'English' : 'العربية'}</dd>
            <dt>{T('تاريخ التسجيل', 'Joined')}</dt><dd>{fmtDate(u.created_at, lang)}</dd>
            <dt>{T('آخر نشاط', 'Last seen')}</dt><dd>{fmtDate(u.last_seen_at, lang)}</dd>
          </dl>
        </Card>
        <div>
          <Tabs value={tab} onChange={setTab} items={[['activity', T('سجل النشاط', 'Activity'), data.activity.length], ['claims', T('سجل الاستخدام', 'Redemptions'), data.claims.length], ['favs', T('العروض المحفوظة', 'Saved offers'), data.favorites.length], ['tickets', T('الشكاوى والدعم', 'Tickets'), data.tickets.length]]} />
          {tab === 'activity' && <Table dense rows={data.activity} rowKey="created_at" empty={T('لا يوجد نشاط', 'No activity')} columns={[
            { key: 'type', label: T('النشاط', 'Event'), render: r => EV[r.type] || r.type },
            { key: 'title_ar', label: T('التفاصيل', 'Details'), render: r => <small className="muted">{(lang === 'ar' ? r.title_ar : r.title_en) || (lang === 'ar' ? r.name_ar : r.name_en) || (r.meta && JSON.parse(r.meta).q) || ''}</small> },
            { key: 'created_at', label: T('الوقت', 'When'), render: r => <span className="muted">{fmtDate(r.created_at, lang)}</span> },
          ]} />}
          {tab === 'claims' && <Table dense rows={data.claims} rowKey="code" empty={T('لا يوجد', 'None')} columns={[
            { key: 'code', label: T('الرمز', 'Code'), render: r => <span className="num">{r.code}</span> },
            { key: 'title_ar', label: T('العرض', 'Offer'), render: r => <div className="cell-main"><div><b>{lang === 'ar' ? r.title_ar : r.title_en || r.title_ar}</b><small>{lang === 'ar' ? r.name_ar : r.name_en}</small></div></div> },
            { key: 'price', label: T('السعر', 'Price'), money: true, num: true },
            { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> },
            { key: 'created_at', label: T('التاريخ', 'Date'), render: r => <span className="muted">{fmtDate(r.redeemed_at || r.created_at, lang)}</span> },
          ]} />}
          {tab === 'favs' && <Table dense rows={data.favorites} rowKey="slug" empty={T('لا يوجد', 'None')} columns={[{ key: 'title_ar', label: T('العرض', 'Offer'), render: r => lang === 'ar' ? r.title_ar : r.title_en || r.title_ar }, { key: 'price', label: T('السعر', 'Price'), money: true, num: true }, { key: 'created_at', label: T('حُفظ', 'Saved'), render: r => <span className="muted">{fmtDate(r.created_at, lang)}</span> }]} />}
          {tab === 'tickets' && <Table dense rows={data.tickets} empty={T('لا يوجد', 'None')} columns={[{ key: 'id', label: '#' }, { key: 'subject', label: T('الموضوع', 'Subject') }, { key: 'kind', label: T('النوع', 'Kind') }, { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> }]} />}
        </div>
      </>}
      <NotifyModal open={notif} onClose={() => setNotif(false)} target={{ type: 'user', value: id, label: u?.name }} />
    </Drawer>
  )
}
export function NotifyModal({ open, onClose, target }) {
  const T = useT(); const act = useAction()
  const [f, setF] = useState({ title_ar: '', body_ar: '', title_en: '', body_en: '' })
  const send = async () => { const r = await act(() => api('/admin/notifications', { method: 'POST', body: { ...f, kind: 'direct', target_type: target.type, target_value: target.value } }), T('تم الإرسال', 'Sent')); if (r) { setF({ title_ar: '', body_ar: '', title_en: '', body_en: '' }); onClose() } }
  return (
    <Modal open={open} onClose={onClose} title={T('إشعار إلى ', 'Notify ') + (target.label || '')} width={560}>
      <div className="form-grid">
        <Field label={T('العنوان (عربي)', 'Title (Arabic)')}><input className="in" value={f.title_ar} onChange={e => setF({ ...f, title_ar: e.target.value })} /></Field>
        <Field label={T('العنوان (إنجليزي)', 'Title (English)')}><input className="in" dir="ltr" value={f.title_en} onChange={e => setF({ ...f, title_en: e.target.value })} /></Field>
        <Field label={T('النص (عربي)', 'Message (Arabic)')} span={2}><textarea className="in" rows={3} value={f.body_ar} onChange={e => setF({ ...f, body_ar: e.target.value })} /></Field>
        <Field label={T('النص (إنجليزي)', 'Message (English)')} span={2}><textarea className="in" dir="ltr" rows={2} value={f.body_en} onChange={e => setF({ ...f, body_en: e.target.value })} /></Field>
      </div>
      <div className="modal-actions"><button className="b primary" disabled={!f.title_ar || !f.body_ar} onClick={send}><DIcon n="send" size={15} />{T('إرسال', 'Send')}</button></div>
    </Modal>
  )
}

// ═════════ Merchants ═════════
export const SECTION_OF = { restaurant: 'restaurants', cafe: 'cafes', store: 'products', tourism: 'tourism' }
export function useCategories() { const { data } = useApi('/catalog/categories'); return data || [] }
export function CategorySelect({ type, value, onChange, sub, subValue, onSub }) {
  const T = useT(); const { lang } = useDash(); const cats = useCategories()
  const top = cats.filter(c => c.section === SECTION_OF[type] && !c.parent_id)
  const parent = top.find(c => c.key === value)
  const subs = parent ? cats.filter(c => c.parent_id === parent.id) : []
  return <>
    <Field label={T('التصنيف', 'Category')}><select className="in" value={value || ''} onChange={e => onChange(e.target.value)}><option value="">—</option>{top.map(c => <option key={c.id} value={c.key}>{lang === 'ar' ? c.ar : c.en}</option>)}</select></Field>
    {sub && subs.length > 0 && <Field label={T('التصنيف الفرعي', 'Subcategory')}><select className="in" value={subValue || ''} onChange={e => onSub(e.target.value)}><option value="">—</option>{subs.map(c => <option key={c.id} value={c.key}>{lang === 'ar' ? c.ar : c.en}</option>)}</select></Field>}
  </>
}
export function Merchants({ me }) {
  const T = useT(); const { lang } = useDash()
  const [status, setStatus] = useState(''); const [type, setType] = useState(''); const [q, setQ] = useState('')
  const [open, setOpen] = useState(null); const [adding, setAdding] = useState(false)
  const { data, reload } = useApi('/admin/merchants', { status, type, q })
  const all = useApi('/admin/merchants').data || []
  const cnt = s => all.filter(m => !s || m.status === s).length
  return (
    <>
      <Tabs value={status} onChange={setStatus} items={[['', T('الكل', 'All'), cnt('')], ['pending', T('بانتظار الموافقة', 'Pending approval'), cnt('pending')], ['active', T('نشط', 'Active'), cnt('active')], ['suspended', T('معلّق', 'Suspended'), cnt('suspended')], ['rejected', T('مرفوض', 'Rejected'), cnt('rejected')]]} />
      <div className="toolbar">
        <Search value={q} onChange={setQ} placeholder={T('ابحث عن تاجر…', 'Search merchants…')} />
        <Seg value={type} onChange={setType} items={[['', T('كل الأقسام', 'All sections')], ['restaurant', T('مطاعم', 'Restaurants')], ['cafe', T('كافيهات', 'Cafés')], ['store', T('منتجات', 'Products')], ['tourism', T('سياحة وترفيه', 'Tourism')]]} />
        <div className="grow" />
        <ExportButtons path="/admin/export/merchants" name="monarch-merchants" />
        {can(me, 'merchants.manage') && <button className="b primary" onClick={() => setAdding(true)}><DIcon n="plus" size={16} />{T('إضافة تاجر', 'Add merchant')}</button>}
      </div>
      <Card pad={false}><div style={{ padding: 16 }}>
        {!data ? <Loading /> : <Table rows={data} onRow={r => setOpen(r.id)} empty={T('لا يوجد تجار', 'No merchants')} columns={[
          { key: 'name_ar', label: T('التاجر', 'Merchant'), render: r => <div className="cell-main"><span className="logo-sq" style={{ background: r.logo_color || '#2A1458' }}>{r.cover ? <img src={imgUrl(r.cover)} alt="" /> : (lang === 'ar' ? r.logo_text : r.logo_text_en)}</span><div><b>{lang === 'ar' ? r.name_ar : r.name_en}</b><small>{r.city ? r.city.split(' › ').slice(-1)[0] : '—'} · {r.email}</small></div></div> },
          { key: 'type', label: T('القسم', 'Section'), render: r => <span className="row gap6"><DIcon n={typeIcon(r.type)} size={14} />{typeName(r.type, T)}</span> },
          { key: 'offers', label: T('العروض', 'Offers'), num: true }, { key: 'redemptions', label: T('استخدامات', 'Redeemed'), num: true },
          { key: 'revenue', label: T('المبيعات', 'Sales'), num: true, render: r => compact(r.revenue) },
          { key: 'rating', label: T('التقييم', 'Rating'), num: true, render: r => r.rating ? '★ ' + r.rating : '—' },
          { key: 'commission_rate', label: T('العمولة', 'Rate'), num: true, render: r => r.commission_rate + '%' },
          { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> },
        ]} />}
      </div></Card>
      <MerchantDrawer id={open} onClose={() => setOpen(null)} me={me} onChanged={reload} />
      <AddMerchant open={adding} onClose={() => setAdding(false)} onDone={id => { setAdding(false); reload(); setOpen(id) }} />
    </>
  )
}
function AddMerchant({ open, onClose, onDone }) {
  const T = useT(); const act = useAction()
  const empty = { type: 'restaurant', category: '', name_ar: '', name_en: '', phone: '', account_email: '', account_password: '', locality_id: null, commission_rate: 10, address_ar: '' }
  const [f, setF] = useState(empty)
  const set = k => e => setF({ ...f, [k]: e?.target ? e.target.value : e })
  const save = async () => { const r = await act(() => api('/admin/merchants', { method: 'POST', body: f }), T('تم إنشاء التاجر وحسابه', 'Merchant & account created')); if (r) { setF(empty); onDone(r.id) } }
  return (
    <Modal open={open} onClose={onClose} title={T('إضافة تاجر جديد', 'Add new merchant')} width={760}>
      <div className="form-grid">
        <Field label={T('القسم', 'Section')}><select className="in" value={f.type} onChange={e => setF({ ...f, type: e.target.value, category: '' })}><option value="restaurant">{T('مطاعم', 'Restaurants')}</option><option value="cafe">{T('كافيهات', 'Cafés')}</option><option value="store">{T('منتجات', 'Products')}</option><option value="tourism">{T('السياحة والترفيه', 'Tourism & Leisure')}</option></select></Field>
        <CategorySelect type={f.type} value={f.category} onChange={set('category')} />
        <Field label={T('الاسم (عربي)', 'Name (Arabic)')}><input className="in" value={f.name_ar} onChange={set('name_ar')} /></Field>
        <Field label={T('الاسم (إنجليزي)', 'Name (English)')}><input className="in" dir="ltr" value={f.name_en} onChange={set('name_en')} /></Field>
        <Field label={T('الهاتف', 'Phone')}><input className="in" dir="ltr" value={f.phone} onChange={set('phone')} /></Field>
        <Field label={T('نسبة العمولة %', 'Commission %')}><input className="in num" type="number" min="0" max="50" value={f.commission_rate} onChange={set('commission_rate')} /></Field>
        <div className="form-sec">{T('الموقع', 'Location')}</div>
        <div className="span3"><GeoPicker value={f.locality_id} onChange={set('locality_id')} /></div>
        <Field label={T('العنوان', 'Address')} span={2}><input className="in" value={f.address_ar} onChange={set('address_ar')} /></Field>
        <div className="form-sec">{T('حساب الدخول للوحة التاجر', 'Merchant dashboard login')}</div>
        <Field label={T('البريد الإلكتروني', 'Email')}><input className="in" dir="ltr" value={f.account_email} onChange={set('account_email')} /></Field>
        <Field label={T('كلمة المرور (8 أحرف على الأقل)', 'Password (min. 8)')}><input className="in" dir="ltr" type="text" value={f.account_password} onChange={set('account_password')} /></Field>
      </div>
      <div className="modal-actions"><button className="b ghost" onClick={onClose}>{T('إلغاء', 'Cancel')}</button><button className="b primary" onClick={save}>{T('إنشاء', 'Create')}</button></div>
    </Modal>
  )
}
function MerchantDrawer({ id, onClose, me, onChanged }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const [period, setPeriod] = useState('daily'); const [tab, setTab] = useState('overview')
  const { data, reload } = useApi(id ? '/admin/merchants/' + id : null, { period })
  useEffect(() => { if (id) setTab('overview') }, [id])
  const m = data?.merchant
  const setStatus = async st => {
    const ok = await confirm({ title: { active: T('تفعيل/قبول التاجر؟', 'Approve / activate merchant?'), rejected: T('رفض طلب التاجر؟', 'Reject merchant?'), suspended: T('تعليق التاجر؟ ستُخفى عروضه فوراً', 'Suspend merchant? Offers are hidden immediately') }[st], input: st !== 'active' ? T('السبب', 'Reason') : null, ok: T('تأكيد', 'Confirm'), cancel: T('إلغاء', 'Cancel'), danger: st !== 'active' })
    if (!ok) return
    if (await act(() => api('/admin/merchants/' + id, { method: 'PATCH', body: { status: st, reason: ok.value } }), T('تم تحديث حالة التاجر', 'Merchant status updated'))) { reload(); onChanged() }
  }
  const manage = can(me, 'merchants.manage')
  return (
    <Drawer open={!!id} onClose={onClose} width={980} title={m ? (lang === 'ar' ? m.name_ar : m.name_en) : '…'} actions={m && manage && <>
      {m.status === 'pending' && <><button className="b ok-soft sm" onClick={() => setStatus('active')}><DIcon n="check" size={14} />{T('قبول', 'Approve')}</button><button className="b danger-soft sm" onClick={() => setStatus('rejected')}>{T('رفض', 'Reject')}</button></>}
      {m.status === 'active' && <button className="b danger-soft sm" onClick={() => setStatus('suspended')}><DIcon n="pause" size={14} />{T('تعليق', 'Suspend')}</button>}
      {(m.status === 'suspended' || m.status === 'rejected') && <button className="b ok-soft sm" onClick={() => setStatus('active')}><DIcon n="play" size={14} />{T('إعادة تفعيل', 'Reactivate')}</button>}
    </>}>
      {!data ? <Loading /> : <>
        <div className="row gap10 wrap"><StatusBadge s={m.status} /><Badge tone="gold">{typeName(m.type, T)}</Badge><span className="muted">{m.path.map(g => lang === 'ar' ? g.ar : g.en).join(' › ')}</span><div className="grow" />{data.account && <span className="muted" style={{ fontSize: 12 }}><DIcon n="key" size={13} /> {data.account.email} · {T('آخر دخول', 'last login')} {ago(data.account.last_seen_at, lang)}</span>}</div>
        <Tabs value={tab} onChange={setTab} items={[['overview', T('الأداء', 'Performance')], ['offers', T('العروض', 'Offers'), data.offers.length], ['branches', T('الفروع', 'Branches'), data.branches.length], ['reviews', T('التقييمات', 'Reviews'), data.reviews.length], ...(manage ? [['edit', T('تعديل البيانات', 'Edit profile')], ['perms', T('الصلاحيات والعمولة', 'Permissions & commission')]] : [])]} />
        {tab === 'overview' && <>
          <div className="kpis" style={{ marginBottom: 0 }}>
            <Kpi icon="eye" label={T('زيارات المتجر', 'Store views')} value={nf(data.kpis.storeViews)} />
            <Kpi icon="tag" label={T('مشاهدات العروض', 'Offer views')} value={nf(data.kpis.offerViews)} />
            <Kpi icon="ticket" label={T('الحجوزات', 'Claims')} value={nf(data.kpis.claims)} sub={T('تحويل', 'conv.') + ' ' + pct(data.kpis.claims, data.kpis.offerViews) + '%'} />
            <Kpi tone="green" icon="check" label={T('الاستخدامات', 'Redemptions')} value={nf(data.kpis.redemptions)} />
            <Kpi tone="hero" icon="wallet" label={T('المبيعات', 'Sales')} value={compact(data.kpis.revenue)} />
            <Kpi tone="gold" icon="crown" label={T('عمولة المنصة', 'Platform commission')} value={compact(data.kpis.commission)} sub={T('المستحق', 'Due') + ' ' + compact(data.finance?.due)} />
            <Kpi icon="star" label={T('التقييم', 'Rating')} value={data.kpis.rating ? '★ ' + data.kpis.rating : '—'} sub={nf(data.kpis.reviews) + ' ' + T('تقييم', 'reviews')} />
            <Kpi icon="users" label={T('العملاء', 'Customers')} value={nf(data.kpis.customers)} />
          </div>
          <Card title={T('المبيعات والاستخدامات', 'Sales & redemptions')} actions={<Seg small value={period} onChange={setPeriod} items={PERIOD_ITEMS(T)} />}>
            <AreaChart labels={data.series.keys.map(k => shortKey(k, lang))} series={[{ name: T('المبيعات', 'Sales'), data: data.series.revenue, color: '#6C2BD9' }, { name: T('الخصومات الممنوحة', 'Discounts given'), data: data.series.discounts, color: '#D6B46A', dashed: true }]} height={230} />
          </Card>
        </>}
        {tab === 'offers' && <Table rows={data.offers} empty={T('لا يوجد عروض', 'No offers')} columns={[
          { key: 'title_ar', label: T('العرض', 'Offer'), render: r => <div className="offer-cell"><span className="pct-pill">-{Math.round((1 - r.price / r.old_price) * 100)}%</span><b>{lang === 'ar' ? r.title_ar : r.title_en || r.title_ar}</b></div> },
          { key: 'price', label: T('السعر', 'Price'), num: true, money: true }, { key: 'views', label: T('مشاهدات', 'Views'), num: true }, { key: 'claims', label: T('حجوزات', 'Claims'), num: true }, { key: 'redemptions', label: T('استخدامات', 'Redeemed'), num: true },
          { key: 'revenue', label: T('المبيعات', 'Sales'), num: true, render: r => compact(r.revenue) }, { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.ends_at < Date.now() ? 'expired' : r.status} /> },
        ]} />}
        {tab === 'branches' && <Table rows={data.branches} empty="—" columns={[{ key: 'name_ar', label: T('الفرع', 'Branch'), render: r => lang === 'ar' ? r.name_ar : r.name_en || r.name_ar }, { key: 'city', label: T('الموقع', 'Location'), render: r => <small className="muted">{r.city}</small> }, { key: 'hours', label: T('الساعات', 'Hours'), render: r => <span dir="ltr">{r.hours || '—'}</span> }, { key: 'phone', label: T('الهاتف', 'Phone'), render: r => <span dir="ltr">{r.phone || '—'}</span> }, { key: 'active', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.active ? 'active' : 'disabled'} /> }]} />}
        {tab === 'reviews' && <ReviewsTable rows={data.reviews} manage={manage} onChanged={reload} />}
        {tab === 'edit' && <MerchantEdit m={m} onSaved={() => { reload(); onChanged() }} />}
        {tab === 'perms' && <MerchantPerms m={m} onSaved={() => { reload(); onChanged() }} />}
      </>}
    </Drawer>
  )
}
export function ReviewsTable({ rows, manage, onChanged }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  return <Table rows={rows} empty={T('لا يوجد تقييمات', 'No reviews')} columns={[
    { key: 'rating', label: T('التقييم', 'Rating'), render: r => <span style={{ color: '#D6B46A' }}>{'★'.repeat(r.rating)}<span style={{ opacity: .25 }}>{'★'.repeat(5 - r.rating)}</span></span> },
    { key: 'text', label: T('التعليق', 'Comment'), render: r => <div><div>{r.text || '—'}</div>{r.reply && <small className="muted">↳ {r.reply}</small>}</div> },
    { key: 'uname', label: T('العميل', 'Customer'), render: r => r.uname || '—' }, ...(rows[0]?.m_ar !== undefined ? [{ key: 'm_ar', label: T('التاجر', 'Merchant'), render: r => lang === 'ar' ? r.m_ar : r.m_en }] : []),
    { key: 'created_at', label: T('التاريخ', 'Date'), render: r => <span className="muted">{fmtDate(r.created_at, lang, false)}</span> },
    ...(manage ? [{ key: 'hidden', label: '', render: r => <button className="b ghost sm" onClick={async () => { if (await act(() => api('/admin/reviews/' + r.id, { method: 'PATCH', body: { hidden: !r.hidden } }), T('تم', 'Done'))) onChanged() }}><DIcon n={r.hidden ? 'eye' : 'eyeOff'} size={14} />{r.hidden ? T('إظهار', 'Show') : T('إخفاء', 'Hide')}</button> }] : []),
  ]} />
}
function MerchantEdit({ m, onSaved }) {
  const T = useT(); const act = useAction()
  const [f, setF] = useState(() => ({ ...m, services_txt: (m.services || []).map(s => s.ar || s).join('\n') }))
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }))
  const save = () => {
    const body = {}; ['type', 'category', 'sub', 'name_ar', 'name_en', 'tagline_ar', 'tagline_en', 'desc_ar', 'desc_en', 'logo_text', 'logo_text_en', 'logo_color', 'logo_img', 'cover', 'video', 'phone', 'email', 'address_ar', 'address_en', 'locality_id', 'lat', 'lng', 'hours', 'gallery', 'socials'].forEach(k => body[k] = f[k])
    body.nationwide = f.nationwide ? 1 : 0
    body.services = f.services_txt.split('\n').map(s => s.trim()).filter(Boolean).map(s => ({ ar: s, en: s }))
    return act(() => api('/admin/merchants/' + m.id, { method: 'PATCH', body }), T('تم حفظ بيانات التاجر', 'Merchant saved')).then(r => r && onSaved())
  }
  return (
    <Card>
      <div className="form-grid">
        <Field label={T('القسم', 'Section')}><select className="in" value={f.type} onChange={e => setF({ ...f, type: e.target.value, category: '', sub: '' })}><option value="restaurant">{T('مطاعم', 'Restaurants')}</option><option value="cafe">{T('كافيهات', 'Cafés')}</option><option value="store">{T('منتجات', 'Products')}</option><option value="tourism">{T('السياحة والترفيه', 'Tourism & Leisure')}</option></select></Field>
        <CategorySelect type={f.type} value={f.category} onChange={set('category')} sub subValue={f.sub} onSub={set('sub')} />
        <Field label={T('الاسم (عربي)', 'Name (Arabic)')}><input className="in" value={f.name_ar || ''} onChange={set('name_ar')} /></Field>
        <Field label={T('الاسم (إنجليزي)', 'Name (English)')}><input className="in" dir="ltr" value={f.name_en || ''} onChange={set('name_en')} /></Field>
        <Field label={T('الشعار النصي (عربي/إنجليزي)', 'Logo text (AR / EN)')}><div className="row gap6"><input className="in" value={f.logo_text || ''} onChange={set('logo_text')} /><input className="in" dir="ltr" value={f.logo_text_en || ''} onChange={set('logo_text_en')} /><input type="color" value={f.logo_color || '#2A1458'} onChange={set('logo_color')} style={{ width: 48, height: 42, border: 0, background: 'none' }} /></div></Field>
        <Field label={T('الهاتف', 'Phone')}><input className="in" dir="ltr" value={f.phone || ''} onChange={set('phone')} /></Field>
        <Field label={T('العبارة التعريفية (عربي)', 'Tagline (Arabic)')}><input className="in" value={f.tagline_ar || ''} onChange={set('tagline_ar')} /></Field>
        <Field label={T('العبارة التعريفية (إنجليزي)', 'Tagline (English)')}><input className="in" dir="ltr" value={f.tagline_en || ''} onChange={set('tagline_en')} /></Field>
        <Field label={T('الوصف (عربي)', 'Description (Arabic)')} span={2}><textarea className="in" rows={3} value={f.desc_ar || ''} onChange={set('desc_ar')} /></Field>
        <Field label={T('ساعات العمل', 'Opening hours')}><input className="in" dir="ltr" value={f.hours || ''} onChange={set('hours')} placeholder="10:00 – 23:00" /></Field>
        <Field label={T('تغطية وطنية (متجر إلكتروني)', 'Nationwide (online store)')}><Toggle value={!!f.nationwide} onChange={set('nationwide')} label={T('يظهر في كل المدن', 'Visible in all cities')} /></Field>
        <div className="form-sec">{T('الصور والفيديو', 'Media')}</div>
        <Field label={T('صورة الغلاف', 'Cover image')}><MediaInput value={f.cover} onChange={set('cover')} /></Field>
        <Field label={T('صورة الشعار', 'Logo image')}><MediaInput value={f.logo_img} onChange={set('logo_img')} /></Field>
        <Field label={T('معرض الصور', 'Gallery')} span={2}><GalleryInput value={f.gallery || []} onChange={set('gallery')} /></Field>
        <Field label={T('فيديو تعريفي (اختياري)', 'Intro video (optional)')} span={2}><MediaInput value={f.video} onChange={set('video')} accept="video/*" /></Field>
        <Field label={T('الخدمات والأنشطة (سطر لكل خدمة)', 'Services & activities (one per line)')} span={2}><textarea className="in" rows={3} value={f.services_txt} onChange={set('services_txt')} /></Field>
        <div className="form-sec">{T('الموقع والخريطة', 'Location & map')}</div>
        <div className="span3"><GeoPicker value={f.locality_id} onChange={v => setF(x => ({ ...x, locality_id: v }))} /></div>
        <Field label={T('العنوان', 'Address')} span={2}><input className="in" value={f.address_ar || ''} onChange={set('address_ar')} /></Field>
        <div className="span3"><MapPin lat={f.lat} lng={f.lng} onChange={(lat, lng) => setF(x => ({ ...x, lat, lng }))} /></div>
      </div>
      <div className="modal-actions"><button className="b primary" onClick={save}>{T('حفظ التغييرات', 'Save changes')}</button></div>
    </Card>
  )
}
function MerchantPerms({ m, onSaved }) {
  const T = useT(); const act = useAction(); const { lang } = useDash()
  const [p, setP] = useState(m.permissions || {}); const [rate, setRate] = useState(m.commission_rate); const [areas, setAreas] = useState(m.operating_areas || []); const [add, setAdd] = useState(null)
  const save = () => act(() => api('/admin/merchants/' + m.id, { method: 'PATCH', body: { permissions: p, commission_rate: Number(rate), operating_areas: areas } }), T('تم الحفظ', 'Saved')).then(r => r && onSaved())
  return (
    <Card>
      <div className="form-grid">
        <Field label={T('نسبة عمولة المنصة %', 'Platform commission %')} hint={T('تُطبق على كل عملية استخدام جديدة', 'Applied to every new redemption')}><input className="in num" type="number" min="0" max="60" step="0.5" value={rate} onChange={e => setRate(e.target.value)} /></Field>
        <Field label={T('الحد الأقصى للعروض النشطة', 'Max active offers')}><input className="in num" type="number" min="1" value={p.max_offers ?? 50} onChange={e => setP({ ...p, max_offers: Number(e.target.value) })} /></Field>
        <div className="form-sec">{T('صلاحيات التاجر', 'Merchant permissions')}</div>
        <div className="span3 col">
          <div className="perm-grid">
            {[['create_offers', T('إنشاء عروض', 'Create offers')], ['auto_publish', T('نشر تلقائي بدون مراجعة', 'Auto-publish without review')], ['manage_branches', T('إدارة الفروع', 'Manage branches')], ['export_reports', T('تصدير التقارير', 'Export reports')]].map(([k, l]) => (
              <label key={k} className="perm"><input type="checkbox" checked={p[k] !== false && (k !== 'auto_publish' || !!p[k])} onChange={e => setP({ ...p, [k]: e.target.checked })} />{l}</label>
            ))}
          </div>
        </div>
        <div className="form-sec">{T('مناطق التشغيل الإضافية', 'Additional operating areas')}</div>
        <div className="span3">
          <div className="chip-row" style={{ marginBottom: 10 }}>{areas.length ? areas.map(a => <span key={a} className="chip-d on">#{a} <button onClick={() => setAreas(areas.filter(x => x !== a))}><DIcon n="x" size={12} /></button></span>) : <span className="muted">{T('لا يوجد — يخدم موقعه الأساسي فقط', 'None — serves its main location only')}</span>}</div>
          <GeoPicker value={add} onChange={setAdd} anyLevel />
          <button className="b soft sm" style={{ marginTop: 8 }} disabled={!add || areas.includes(add)} onClick={() => { setAreas([...areas, add]); setAdd(null) }}><DIcon n="plus" size={14} />{T('إضافة المنطقة', 'Add area')}</button>
        </div>
      </div>
      <div className="modal-actions"><button className="b primary" onClick={save}>{T('حفظ', 'Save')}</button></div>
    </Card>
  )
}
