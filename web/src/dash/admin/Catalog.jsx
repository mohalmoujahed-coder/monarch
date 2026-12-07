import { useEffect, useMemo, useState } from 'react'
import { useT, useDash, useApi, useAction, useToast, api, Card, Table, Search, Seg, Tabs, Drawer, Modal, Field, Toggle, GeoPicker, MediaInput, GalleryInput, StatusBadge, Badge, ExportButtons, Loading, Empty, DIcon, nf, money, compact, fmtDate, ago, toInputDate, fromInputDate, pct, typeName, typeIcon, imgUrl, resetGeoCache } from '../kit'
import { can } from './AdminApp'
import { SECTION_OF } from './People'

const offerStatus = o => (o.expired && o.status === 'active' ? 'expired' : o.status === 'active' ? 'live' : o.status)

// ═════════ Offers ═════════
export function Offers({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const [status, setStatus] = useState('pending'); const [q, setQ] = useState(''); const [merchant, setMerchant] = useState('')
  const [edit, setEdit] = useState(null); const [ben, setBen] = useState(null)
  const { data, reload } = useApi('/admin/offers', { status: status === 'all' ? '' : status, q, merchant })
  const merchants = useApi('/admin/merchants').data || []
  const counts = useApi('/admin/overview').data?.kpis
  const patch = async (o, body, msg) => { if (await act(() => api('/admin/offers/' + o.id, { method: 'PATCH', body }), msg)) reload() }
  const reject = async o => { const r = await confirm({ title: T('رفض العرض؟', 'Reject offer?'), input: T('سبب الرفض (يظهر للتاجر)', 'Reason (shown to the merchant)'), ok: T('رفض', 'Reject'), cancel: T('إلغاء', 'Cancel'), danger: true }); if (r) patch(o, { status: 'rejected', reject_reason: r.value }, T('تم رفض العرض', 'Offer rejected')) }
  const del = async o => { if (await confirm({ title: T('حذف العرض نهائياً؟', 'Delete offer permanently?'), text: o.claims ? T('هذا العرض عليه حجوزات — سيتم حذف سجلاتها أيضاً', 'This offer has claims — their records will be removed too') : '', ok: T('حذف', 'Delete'), cancel: T('إلغاء', 'Cancel'), danger: true })) if (await act(() => api('/admin/offers/' + o.id, { method: 'DELETE' }), T('تم الحذف', 'Deleted'))) reload() }
  const M = can(me, 'offers.manage'), A = can(me, 'offers.approve')
  return (
    <>
      <Tabs value={status} onChange={setStatus} items={[['pending', T('بانتظار الموافقة', 'Pending approval'), counts?.pendingOffers], ['live', T('منشورة', 'Live'), counts?.publishedOffers], ['featured', T('مميزة في الرئيسية', 'Featured')], ['paused', T('موقوفة', 'Paused')], ['draft', T('مسودات', 'Drafts')], ['rejected', T('مرفوضة', 'Rejected')], ['expired', T('منتهية', 'Expired'), counts?.expiredOffers], ['all', T('الكل', 'All')]]} />
      <div className="toolbar">
        <Search value={q} onChange={setQ} placeholder={T('ابحث في العروض…', 'Search offers…')} />
        <select className="in" style={{ width: 220 }} value={merchant} onChange={e => setMerchant(e.target.value)}><option value="">{T('كل التجار', 'All merchants')}</option>{merchants.map(m => <option key={m.id} value={m.id}>{lang === 'ar' ? m.name_ar : m.name_en}</option>)}</select>
        <div className="grow" />
        <ExportButtons path="/admin/export/offers" name="monarch-offers" />
        {M && <button className="b primary" onClick={() => setEdit({})}><DIcon n="plus" size={16} />{T('عرض جديد', 'New offer')}</button>}
      </div>
      <Card pad={false}><div style={{ padding: 16 }}>
        {!data ? <Loading /> : <Table rows={data} empty={T('لا توجد عروض هنا', 'No offers here')} columns={[
          { key: 'title_ar', label: T('العرض', 'Offer'), render: o => <div className="cell-main"><img className="thumb" src={imgUrl(o.img)} alt="" /><div><b>{lang === 'ar' ? o.title_ar : o.title_en || o.title_ar}</b><small>{lang === 'ar' ? o.m_ar : o.m_en} · {typeName(o.type, T)}{o.reject_reason && o.status === 'rejected' ? ' · ' + o.reject_reason : ''}</small></div></div> },
          { key: 'price', label: T('السعر', 'Price'), num: true, render: o => <div><b className="num">{money(o.price)}</b><br /><s className="muted num" style={{ fontSize: 11.5 }}>{money(o.old_price)}</s></div> },
          { key: 'pct', label: '%', sortValue: o => 1 - o.price / o.old_price, render: o => <span className="pct-pill">-{Math.round((1 - o.price / o.old_price) * 100)}%</span> },
          { key: 'ends_at', label: T('المدة', 'Dates'), render: o => <small className="muted">{fmtDate(o.starts_at, lang, false)}<br />→ {fmtDate(o.ends_at, lang, false)}</small> },
          { key: 'claims', label: T('المستفيدون', 'Beneficiaries'), num: true, render: o => <button className="b ghost sm" onClick={e => { e.stopPropagation(); setBen(o) }}>{nf(o.claims)} / {nf(o.redemptions)}{o.max_claims ? <span className="muted"> · {T('حد', 'cap')} {o.max_claims}</span> : null}</button> },
          { key: 'status', label: T('الحالة', 'Status'), render: o => <div className="row gap6"><StatusBadge s={offerStatus(o)} />{o.featured ? <Badge tone="gold">★</Badge> : null}</div> },
          { key: 'actions', label: '', sort: false, render: o => <div className="row gap6" onClick={e => e.stopPropagation()}>
            {o.status === 'pending' && A && <><button className="b ok-soft sm" onClick={() => patch(o, { status: 'active' }, T('تمت الموافقة ونُشر العرض', 'Approved & published'))}><DIcon n="check" size={14} />{T('موافقة', 'Approve')}</button><button className="b danger-soft sm" onClick={() => reject(o)}>{T('رفض', 'Reject')}</button></>}
            {M && o.status === 'active' && <button className="b ghost sm" title={T('إيقاف مؤقت', 'Pause')} onClick={() => patch(o, { status: 'paused' }, T('تم الإيقاف', 'Paused'))}><DIcon n="pause" size={14} /></button>}
            {M && o.status === 'paused' && <button className="b ghost sm" title={T('استئناف', 'Resume')} onClick={() => patch(o, { status: 'active' }, T('تم الاستئناف', 'Resumed'))}><DIcon n="play" size={14} /></button>}
            {M && <button className={'b sm ' + (o.featured ? 'gold' : 'ghost')} title={T('تمييز في الرئيسية', 'Feature on home')} onClick={() => patch(o, { featured: !o.featured }, o.featured ? T('أُزيل من الرئيسية', 'Removed from home') : T('مميز في الرئيسية', 'Featured on home'))}><DIcon n="star" size={14} /></button>}
            {M && <button className="b ghost sm" onClick={() => setEdit(o)}><DIcon n="edit" size={14} /></button>}
            {M && <button className="b ghost sm" onClick={() => del(o)}><DIcon n="trash" size={14} /></button>}
          </div> },
        ]} />}
      </div></Card>
      <OfferForm offer={edit} merchants={merchants} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />
      <Beneficiaries offer={ben} onClose={() => setBen(null)} />
    </>
  )
}
function OfferForm({ offer, merchants, onClose, onSaved }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const [f, setF] = useState({})
  useEffect(() => { if (offer) setF({ merchant_id: offer.merchant_id || '', title_ar: offer.title_ar || '', title_en: offer.title_en || '', desc_ar: offer.desc_ar || '', desc_en: offer.desc_en || '', img: offer.img || '', gallery: offer.gallery || [], old_price: offer.old_price || '', price: offer.price || '', starts_at: offer.starts_at || Date.now(), ends_at: offer.ends_at || Date.now() + 14 * 864e5, max_claims: offer.max_claims || '', featured: !!offer.featured, exclusive: !!offer.exclusive, popular: !!offer.popular, terms_ar: (offer.terms_ar || []).join('\n'), terms_en: (offer.terms_en || []).join('\n') }) }, [offer])
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const p = f.old_price && f.price ? Math.round((1 - f.price / f.old_price) * 100) : null
  const save = async () => {
    const body = { ...f, old_price: Number(f.old_price), price: Number(f.price), max_claims: f.max_claims ? Number(f.max_claims) : null, terms_ar: f.terms_ar.split('\n').map(s => s.trim()).filter(Boolean), terms_en: f.terms_en.split('\n').map(s => s.trim()).filter(Boolean), merchant_id: Number(f.merchant_id) }
    const r = await act(() => offer.id ? api('/admin/offers/' + offer.id, { method: 'PATCH', body }) : api('/admin/offers', { method: 'POST', body }), T('تم حفظ العرض', 'Offer saved'))
    if (r) onSaved()
  }
  return (
    <Modal open={!!offer} onClose={onClose} title={offer?.id ? T('تعديل العرض', 'Edit offer') : T('عرض جديد', 'New offer')} width={820}>
      <div className="form-grid">
        <Field label={T('التاجر', 'Merchant')} span={2}><select className="in" value={f.merchant_id} disabled={!!offer?.id} onChange={set('merchant_id')}><option value="">{T('اختر التاجر', 'Choose merchant')}</option>{merchants.filter(m => m.status === 'active' || m.id === f.merchant_id).map(m => <option key={m.id} value={m.id}>{lang === 'ar' ? m.name_ar : m.name_en} — {typeName(m.type, T)}</option>)}</select></Field>
        <Field label={T('العنوان (عربي)', 'Title (Arabic)')}><input className="in" value={f.title_ar || ''} onChange={set('title_ar')} /></Field>
        <Field label={T('العنوان (إنجليزي)', 'Title (English)')}><input className="in" dir="ltr" value={f.title_en || ''} onChange={set('title_en')} /></Field>
        <Field label={T('السعر الأصلي (ل.س)', 'Original price (SYP)')}><input className="in num" type="number" min="0" value={f.old_price} onChange={set('old_price')} /></Field>
        <Field label={T('السعر بعد الخصم (ل.س)', 'Discounted price (SYP)')}><input className="in num" type="number" min="0" value={f.price} onChange={set('price')} /></Field>
        {p != null && <div className="span3 price-preview"><span className="pct-pill">-{p}%</span><b>{money(f.price)}</b><s className="num">{money(f.old_price)}</s><span className="muted">{T('توفير', 'Save')} {money(f.old_price - f.price)} {T('ل.س', 'SYP')}</span>{p <= 0 && <span style={{ color: 'var(--red)' }}>{T('السعر غير صالح', 'Invalid price')}</span>}</div>}
        <Field label={T('يبدأ', 'Starts')}><input className="in" type="datetime-local" value={toInputDate(f.starts_at)} onChange={e => setF({ ...f, starts_at: fromInputDate(e.target.value) })} /></Field>
        <Field label={T('ينتهي', 'Ends')}><input className="in" type="datetime-local" value={toInputDate(f.ends_at)} onChange={e => setF({ ...f, ends_at: fromInputDate(e.target.value) })} /></Field>
        <Field label={T('الحد الأقصى للمستفيدين (اختياري)', 'Max beneficiaries (optional)')}><input className="in num" type="number" min="0" value={f.max_claims} onChange={set('max_claims')} /></Field>
        <Field label={T('الظهور', 'Visibility')}><div className="row gap14 wrap"><Toggle value={f.featured} onChange={set('featured')} label={T('مميز في الرئيسية', 'Featured')} /><Toggle value={f.exclusive} onChange={set('exclusive')} label={T('حصري', 'Exclusive')} /><Toggle value={f.popular} onChange={set('popular')} label={T('رائج', 'Popular')} /></div></Field>
        <Field label={T('الصورة الرئيسية', 'Main image')} span={2}><MediaInput value={f.img} onChange={set('img')} /></Field>
        <Field label={T('صور إضافية', 'More photos')} span={2}><GalleryInput value={f.gallery || []} onChange={set('gallery')} /></Field>
        <Field label={T('الوصف (عربي)', 'Description (Arabic)')}><textarea className="in" rows={3} value={f.desc_ar} onChange={set('desc_ar')} /></Field>
        <Field label={T('الوصف (إنجليزي)', 'Description (English)')}><textarea className="in" dir="ltr" rows={3} value={f.desc_en} onChange={set('desc_en')} /></Field>
        <Field label={T('الشروط (سطر لكل شرط)', 'Terms (one per line)')}><textarea className="in" rows={3} value={f.terms_ar} onChange={set('terms_ar')} /></Field>
        <Field label={T('الشروط بالإنجليزية', 'Terms (English)')}><textarea className="in" dir="ltr" rows={3} value={f.terms_en} onChange={set('terms_en')} /></Field>
      </div>
      <div className="modal-actions"><button className="b ghost" onClick={onClose}>{T('إلغاء', 'Cancel')}</button><button className="b primary" disabled={!f.merchant_id || !f.title_ar} onClick={save}>{T('حفظ ونشر', 'Save & publish')}</button></div>
    </Modal>
  )
}
function Beneficiaries({ offer, onClose }) {
  const T = useT(); const { lang } = useDash()
  const { data } = useApi(offer ? `/admin/offers/${offer.id}/beneficiaries` : null)
  return (
    <Drawer open={!!offer} onClose={onClose} width={720} title={T('المستفيدون — ', 'Beneficiaries — ') + (offer ? (lang === 'ar' ? offer.title_ar : offer.title_en || offer.title_ar) : '')}>
      {!data ? <Loading /> : <Card pad={false}><div style={{ padding: 16 }}><Table rows={data} rowKey="code" empty={T('لا يوجد مستفيدون بعد', 'No beneficiaries yet')} columns={[
        { key: 'code', label: T('الرمز', 'Code'), render: r => <span className="num">{r.code}</span> }, { key: 'name', label: T('العميل', 'Customer'), render: r => r.name || '#' + r.uid },
        { key: 'phone', label: T('الهاتف', 'Phone'), render: r => <span dir="ltr">{r.phone || '—'}</span> }, { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> },
        { key: 'created_at', label: T('حصل عليه', 'Claimed'), render: r => <span className="muted">{fmtDate(r.created_at, lang)}</span> }, { key: 'redeemed_at', label: T('استخدمه', 'Redeemed'), render: r => <span className="muted">{r.redeemed_at ? fmtDate(r.redeemed_at, lang) : '—'}</span> },
      ]} /></div></Card>}
    </Drawer>
  )
}

// ═════════ Sections & categories ═════════
export function Categories({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const { data, reload } = useApi('/admin/categories')
  const [sec, setSec] = useState('restaurants'); const [edit, setEdit] = useState(null)
  const M = can(me, 'categories.manage')
  if (!data) return <Loading />
  const sections = data.sections
  const moveSection = async (i, d) => { const s = [...sections]; const j = i + d; if (j < 0 || j >= s.length) return; [s[i], s[j]] = [s[j], s[i]]; if (await act(() => api('/admin/sections', { method: 'PATCH', body: { sections: s.map((x, k) => ({ ...x, sort: k })) } }), T('تم تحديث الترتيب', 'Order updated'))) reload() }
  const toggleSection = async (x) => { if (await act(() => api('/admin/sections', { method: 'PATCH', body: { sections: sections.map((s, k) => ({ ...s, sort: k, visible: s.key === x.key ? !s.visible : s.visible })) } }), T('تم', 'Done'))) reload() }
  const cats = data.categories.filter(c => c.section === sec)
  const top = cats.filter(c => !c.parent_id)
  const kids = id => cats.filter(c => c.parent_id === id)
  const move = async (c, d) => { const sib = cats.filter(x => x.parent_id === c.parent_id); const i = sib.findIndex(x => x.id === c.id), j = i + d; if (j < 0 || j >= sib.length) return; await act(() => Promise.all([api('/admin/categories/' + c.id, { method: 'PATCH', body: { sort: sib[j].sort } }), api('/admin/categories/' + sib[j].id, { method: 'PATCH', body: { sort: c.sort } })])); reload() }
  const del = async c => { if (await confirm({ title: T('حذف التصنيف؟', 'Delete category?'), text: c.merchants ? T('مرتبط بتجار — انقلهم أولاً', 'Linked to merchants — move them first') : '', ok: T('حذف', 'Delete'), cancel: T('إلغاء', 'Cancel'), danger: true })) if (await act(() => api('/admin/categories/' + c.id, { method: 'DELETE' }), T('تم الحذف', 'Deleted'))) reload() }
  const Row = ({ c, sub }) => (
    <div className="list-row" style={sub ? { marginInlineStart: 34, background: 'var(--card-2)' } : undefined}>
      {M && <div className="col"><button className="icon-b" style={{ height: 18 }} onClick={() => move(c, -1)}><DIcon n="up" size={14} /></button><button className="icon-b" style={{ height: 18 }} onClick={() => move(c, 1)}><DIcon n="down" size={14} /></button></div>}
      <div className="grow"><b style={{ opacity: c.visible ? 1 : .5 }}>{lang === 'ar' ? c.ar : c.en}</b><small>{lang === 'ar' ? c.en : c.ar} · <span className="num">{c.key}</span> · {nf(c.merchants)} {T('تاجر', 'merchants')}</small></div>
      {!c.visible && <Badge>{T('مخفي', 'Hidden')}</Badge>}
      {M && <>
        <Toggle value={!!c.visible} onChange={v => act(() => api('/admin/categories/' + c.id, { method: 'PATCH', body: { visible: v } })).then(reload)} />
        {!sub && <button className="b ghost sm" onClick={() => setEdit({ section: sec, parent_id: c.id })}><DIcon n="plus" size={13} />{T('فرعي', 'Sub')}</button>}
        <button className="b ghost sm" onClick={() => setEdit(c)}><DIcon n="edit" size={13} /></button>
        <button className="b ghost sm" onClick={() => del(c)}><DIcon n="trash" size={13} /></button>
      </>}
    </div>
  )
  return (
    <>
      <Card title={T('الأقسام الرئيسية', 'Main sections')} sub={T('ترتيب الظهور في التطبيق وإظهار/إخفاء القسم بالكامل', 'App display order and visibility')}>
        <div className="grid g4">
          {sections.map((s, i) => (
            <div key={s.key} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', opacity: s.visible ? 1 : .55 }}>
              <div className="row gap10"><span className="kpi-ic"><DIcon n={typeIcon({ restaurants: 'restaurant', cafes: 'cafe', products: 'store', tourism: 'tourism' }[s.key])} /></span><div className="grow"><b>{lang === 'ar' ? s.ar : s.en}</b><small>#{i + 1}</small></div></div>
              {M && <div className="row gap6 between" style={{ marginTop: 10 }}><div className="row gap6"><button className="b ghost sm" onClick={() => moveSection(i, -1)}><DIcon n="back" size={13} /></button><button className="b ghost sm" onClick={() => moveSection(i, 1)}><DIcon n="chev" size={13} /></button></div><Toggle value={!!s.visible} onChange={() => toggleSection(s)} /></div>}
            </div>
          ))}
        </div>
      </Card>
      <div style={{ height: 16 }} />
      <Card title={T('التصنيفات', 'Categories')} actions={<>
        <Seg value={sec} onChange={setSec} items={sections.map(s => [s.key, lang === 'ar' ? s.ar : s.en])} />
        {M && <button className="b primary sm" onClick={() => setEdit({ section: sec })}><DIcon n="plus" size={14} />{T('تصنيف', 'Category')}</button>}
      </>}>
        {top.map(c => <div key={c.id} style={{ marginBottom: 8 }}><Row c={c} />{kids(c.id).map(k => <div key={k.id} style={{ marginTop: 6 }}><Row c={k} sub /></div>)}</div>)}
        {!top.length && <Empty text={T('لا يوجد تصنيفات', 'No categories')} />}
      </Card>
      <CategoryForm cat={edit} parents={top} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />
    </>
  )
}
function CategoryForm({ cat, onClose, onSaved, parents }) {
  const T = useT(); const act = useAction(); const { lang } = useDash()
  const [f, setF] = useState({})
  useEffect(() => { if (cat) setF({ ar: cat.ar || '', en: cat.en || '', key: cat.key || '', img: cat.img || '', parent_id: cat.parent_id || '' }) }, [cat])
  const save = async () => { const body = { ...f, section: cat.section, parent_id: f.parent_id || null }; const r = await act(() => cat.id ? api('/admin/categories/' + cat.id, { method: 'PATCH', body: { ar: f.ar, en: f.en, img: f.img, parent_id: body.parent_id } }) : api('/admin/categories', { method: 'POST', body }), T('تم الحفظ', 'Saved')); if (r) onSaved() }
  return (
    <Modal open={!!cat} onClose={onClose} title={cat?.id ? T('تعديل التصنيف', 'Edit category') : T('تصنيف جديد', 'New category')} width={560}>
      <div className="form-grid">
        <Field label={T('الاسم (عربي)', 'Name (Arabic)')}><input className="in" value={f.ar || ''} onChange={e => setF({ ...f, ar: e.target.value })} /></Field>
        <Field label={T('الاسم (إنجليزي)', 'Name (English)')}><input className="in" dir="ltr" value={f.en || ''} onChange={e => setF({ ...f, en: e.target.value })} /></Field>
        {!cat?.id && <Field label={T('المعرّف (اختياري)', 'Key (optional)')}><input className="in" dir="ltr" value={f.key || ''} onChange={e => setF({ ...f, key: e.target.value })} /></Field>}
        <Field label={T('التصنيف الأب', 'Parent category')}><select className="in" value={f.parent_id || ''} onChange={e => setF({ ...f, parent_id: e.target.value ? Number(e.target.value) : '' })}><option value="">{T('— تصنيف رئيسي —', '— Top level —')}</option>{parents.filter(p => p.id !== cat?.id).map(p => <option key={p.id} value={p.id}>{lang === 'ar' ? p.ar : p.en}</option>)}</select></Field>
        <Field label={T('صورة', 'Image')} span={2}><MediaInput value={f.img} onChange={v => setF({ ...f, img: v })} /></Field>
      </div>
      <div className="modal-actions"><button className="b primary" disabled={!f.ar || !f.en} onClick={save}>{T('حفظ', 'Save')}</button></div>
    </Modal>
  )
}

// ═════════ Geography ═════════
export function Geography({ me }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const [parent, setParent] = useState(null); const [q, setQ] = useState(''); const [editing, setEditing] = useState(null); const [adding, setAdding] = useState(false); const [linked, setLinked] = useState(null)
  const { data, reload } = useApi('/admin/geo', { parent })
  const search = useApi(q ? '/admin/geo/search' : null, { q })
  const M = can(me, 'geo.manage')
  const LV = { governorate: T('محافظة', 'Governorate'), district: T('منطقة', 'District'), subdistrict: T('ناحية', 'Subdistrict'), locality: T('مدينة / بلدة / قرية', 'City / town / village') }
  const childLevel = !data ? null : data.path.length === 0 ? 'governorate' : ['district', 'subdistrict', 'locality'][data.path.length - 1]
  const nm = g => (lang === 'ar' ? g.ar : g.en)
  const done = () => { resetGeoCache(); reload() }
  const del = async g => {
    const ok = await confirm({ title: T('حذف ', 'Delete ') + nm(g) + '?', text: g.children ? T(`سيتم حذف ${g.children} عنصر فرعي أيضاً`, `${g.children} child items will be deleted too`) : '', ok: T('حذف', 'Delete'), cancel: T('إلغاء', 'Cancel'), danger: true })
    if (!ok) return
    try { await api('/admin/geo/' + g.id, { method: 'DELETE' }); done() } catch (e) {
      if (e.message === 'in_use' && e.data.users && !e.data.merchants) { if (await confirm({ title: T('مرتبط بمستخدمين', 'Linked to users'), text: T(`${e.data.users} مستخدم سيفقد موقعه المحدد. متابعة؟`, `${e.data.users} users will lose their location. Continue?`), ok: T('حذف', 'Delete'), cancel: T('إلغاء', 'Cancel'), danger: true })) { await act(() => api('/admin/geo/' + g.id + '?force=1', { method: 'DELETE' }), T('تم الحذف', 'Deleted')); done() } }
      else act(() => Promise.reject(e))
    }
  }
  return (
    <>
      {data && <div className="kpis">{Object.entries(data.totals).map(([k, v]) => <div key={k} className="kpi"><span className="kpi-l">{LV[k]}</span><b className="kpi-v num">{nf(v)}</b></div>)}</div>}
      <div className="toolbar">
        <Search value={q} onChange={setQ} placeholder={T('ابحث في كل المستويات…', 'Search all levels…')} />
        <div className="grow" />
        {M && childLevel && <button className="b primary" onClick={() => setAdding(true)}><DIcon n="plus" size={16} />{T('إضافة ', 'Add ') + LV[childLevel]}</button>}
      </div>
      {q ? (
        <Card pad={false}><div style={{ padding: 16 }}>{!search.data ? <Loading /> : <Table rows={search.data} empty={T('لا نتائج', 'No results')} onRow={g => { setParent(g.level === 'locality' ? g.parent_id : g.id); setQ('') }} columns={[{ key: 'ar', label: T('الاسم', 'Name'), render: g => <b>{nm(g)}</b> }, { key: 'level', label: T('المستوى', 'Level'), render: g => <Badge>{LV[g.level]}</Badge> }, { key: 'path', label: T('المسار', 'Path'), render: g => <small className="muted">{lang === 'ar' ? g.path : g.pathEn}</small> }]} />}</div></Card>
      ) : !data ? <Loading /> : (
        <Card pad={false}><div style={{ padding: 16 }}>
          <div className="crumbs"><button onClick={() => setParent(null)}>{T('كل المحافظات', 'All governorates')}</button>{data.path.map(g => <span key={g.id} className="row gap6"><span>›</span><button onClick={() => setParent(g.id)}>{nm(g)}</button></span>)}</div>
          <Table rows={data.items} empty={T('لا يوجد عناصر — أضف أول عنصر', 'Empty — add the first item')} onRow={g => g.level !== 'locality' && setParent(g.id)} columns={[
            { key: 'ar', label: T('الاسم', 'Name'), render: g => editing === g.id ? <InlineRename g={g} onDone={() => { setEditing(null); done() }} /> : <div className="cell-main"><div><b style={{ opacity: g.active ? 1 : .45 }}>{nm(g)}</b><small>{lang === 'ar' ? g.en : g.ar}</small></div></div> },
            { key: 'level', label: T('المستوى', 'Level'), render: g => <Badge tone={g.level === 'locality' ? 'grey' : 'purple'}>{LV[g.level]}</Badge> },
            { key: 'children', label: T('عناصر فرعية', 'Children'), num: true },
            { key: 'users', label: T('المستخدمون', 'Users'), num: true },
            { key: 'merchants', label: T('التجار', 'Merchants'), num: true, render: g => g.merchants ? <button className="b ghost sm" onClick={e => { e.stopPropagation(); setLinked(g) }}>{nf(g.merchants)}</button> : '0' },
            { key: 'active', label: T('مفعّل', 'Enabled'), render: g => <span onClick={e => e.stopPropagation()}><Toggle value={!!g.active} disabled={!M} onChange={v => act(() => api('/admin/geo/' + g.id, { method: 'PATCH', body: { active: v } }), v ? T('تم التفعيل', 'Enabled') : T('تم التعطيل — لن يظهر في التطبيق', 'Disabled — hidden in the app')).then(done)} /></span> },
            { key: 'a', label: '', sort: false, render: g => <div className="row gap6" onClick={e => e.stopPropagation()}>{M && <button className="b ghost sm" onClick={() => setEditing(g.id)}><DIcon n="edit" size={13} /></button>}{M && <button className="b ghost sm" onClick={() => del(g)}><DIcon n="trash" size={13} /></button>}{g.level !== 'locality' && <button className="b ghost sm" onClick={() => setParent(g.id)}><DIcon n="chev" size={13} /></button>}</div> },
          ]} />
        </div></Card>
      )}
      <AddGeo open={adding} onClose={() => setAdding(false)} parent={parent} level={LV[childLevel]} onDone={() => { setAdding(false); done() }} />
      <LinkedMerchants node={linked} onClose={() => setLinked(null)} />
    </>
  )
}
function InlineRename({ g, onDone }) {
  const act = useAction(); const [ar, setAr] = useState(g.ar); const [en, setEn] = useState(g.en)
  return <div className="inline-edit" onClick={e => e.stopPropagation()}><input className="in" value={ar} onChange={e => setAr(e.target.value)} /><input className="in" dir="ltr" value={en} onChange={e => setEn(e.target.value)} /><button className="b primary sm" onClick={() => act(() => api('/admin/geo/' + g.id, { method: 'PATCH', body: { ar, en } })).then(onDone)}><DIcon n="check" size={14} /></button><button className="b ghost sm" onClick={onDone}><DIcon n="x" size={14} /></button></div>
}
function AddGeo({ open, onClose, parent, level, onDone }) {
  const T = useT(); const act = useAction()
  const [f, setF] = useState({ ar: '', en: '', lat: '', lng: '' })
  const save = async () => { const r = await act(() => api('/admin/geo', { method: 'POST', body: { parent_id: parent, ar: f.ar, en: f.en, lat: f.lat ? Number(f.lat) : undefined, lng: f.lng ? Number(f.lng) : undefined } }), T('تمت الإضافة', 'Added')); if (r) { setF({ ar: '', en: '', lat: '', lng: '' }); onDone() } }
  return (
    <Modal open={open} onClose={onClose} title={T('إضافة ', 'Add ') + (level || '')} width={520}>
      <div className="form-grid">
        <Field label={T('الاسم (عربي)', 'Name (Arabic)')}><input className="in" value={f.ar} onChange={e => setF({ ...f, ar: e.target.value })} /></Field>
        <Field label={T('الاسم (إنجليزي)', 'Name (English)')}><input className="in" dir="ltr" value={f.en} onChange={e => setF({ ...f, en: e.target.value })} /></Field>
        <Field label={T('خط العرض (اختياري)', 'Latitude (optional)')}><input className="in num" dir="ltr" value={f.lat} onChange={e => setF({ ...f, lat: e.target.value })} /></Field>
        <Field label={T('خط الطول (اختياري)', 'Longitude (optional)')}><input className="in num" dir="ltr" value={f.lng} onChange={e => setF({ ...f, lng: e.target.value })} /></Field>
      </div>
      <div className="modal-actions"><button className="b primary" disabled={!f.ar || !f.en} onClick={save}>{T('إضافة', 'Add')}</button></div>
    </Modal>
  )
}
function LinkedMerchants({ node, onClose }) {
  const T = useT(); const { lang } = useDash()
  const { data } = useApi(node ? `/admin/geo/${node.id}/merchants` : null)
  return <Modal open={!!node} onClose={onClose} title={T('التجار في ', 'Merchants in ') + (node ? (lang === 'ar' ? node.ar : node.en) : '')} width={560}>{!data ? <Loading /> : <Table dense rows={data} columns={[{ key: 'name_ar', label: T('التاجر', 'Merchant'), render: m => lang === 'ar' ? m.name_ar : m.name_en }, { key: 'type', label: T('القسم', 'Section'), render: m => typeName(m.type, T) }, { key: 'status', label: T('الحالة', 'Status'), render: m => <StatusBadge s={m.status} /> }]} />}</Modal>
}

// ═════════ Banners / ads ═════════
export function Banners() {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const { data, reload } = useApi('/admin/banners')
  const [edit, setEdit] = useState(null)
  const move = async (b, d) => { const i = data.findIndex(x => x.id === b.id), j = i + d; if (j < 0 || j >= data.length) return; await act(() => Promise.all([api('/admin/banners/' + b.id, { method: 'PATCH', body: { sort: j } }), api('/admin/banners/' + data[j].id, { method: 'PATCH', body: { sort: i } })])); reload() }
  return (
    <>
      <div className="toolbar"><p className="muted">{T('البانرات تظهر في الصفحة الرئيسية للتطبيق حسب الترتيب والمدة والمنطقة المستهدفة. الظهور والنقرات تُسجَّل من التطبيق مباشرة.', 'Banners appear on the app home by order, schedule and target area. Impressions & clicks are tracked live from the app.')}</p><div className="grow" /><button className="b primary" onClick={() => setEdit({})}><DIcon n="plus" size={16} />{T('إعلان جديد', 'New banner')}</button></div>
      <Card pad={false}><div style={{ padding: 16 }}>
        {!data ? <Loading /> : <Table rows={data} empty={T('لا يوجد إعلانات', 'No banners')} columns={[
          { key: 'sort', label: '#', render: b => <div className="row gap6"><button className="icon-b" style={{ width: 26, height: 26 }} onClick={() => move(b, -1)}><DIcon n="up" size={13} /></button><button className="icon-b" style={{ width: 26, height: 26 }} onClick={() => move(b, 1)}><DIcon n="down" size={13} /></button></div> },
          { key: 'title_ar', label: T('الإعلان', 'Banner'), render: b => <div className="cell-main">{b.media_type === 'video' ? <video className="thumb" src={b.media} muted style={{ width: 72 }} /> : <img className="thumb" style={{ width: 72 }} src={imgUrl(b.media)} alt="" />}<div><b>{lang === 'ar' ? b.title_ar : b.title_en || b.title_ar}</b><small>{b.link_type ? `${b.link_type} → ${b.link_value}` : T('بدون رابط', 'No link')}</small></div></div> },
          { key: 'geo', label: T('المنطقة', 'Target area'), render: b => <small className="muted">{b.geo || T('كل المناطق', 'All areas')}</small> },
          { key: 'ends_at', label: T('المدة', 'Schedule'), render: b => <small className="muted">{b.starts_at ? fmtDate(b.starts_at, lang, false) : '∞'} → {b.ends_at ? fmtDate(b.ends_at, lang, false) : '∞'}</small> },
          { key: 'impressions', label: T('الظهور', 'Impressions'), num: true }, { key: 'clicks', label: T('النقرات', 'Clicks'), num: true },
          { key: 'ctr', label: 'CTR', num: true, sortValue: b => b.clicks / (b.impressions || 1), render: b => pct(b.clicks, b.impressions) + '%' },
          { key: 'active', label: T('نشط', 'Active'), render: b => <Toggle value={!!b.active} onChange={v => act(() => api('/admin/banners/' + b.id, { method: 'PATCH', body: { active: v } })).then(reload)} /> },
          { key: 'a', label: '', sort: false, render: b => <div className="row gap6"><button className="b ghost sm" onClick={() => setEdit(b)}><DIcon n="edit" size={13} /></button><button className="b ghost sm" onClick={async () => { if (await confirm({ title: T('حذف الإعلان؟', 'Delete banner?'), ok: T('حذف', 'Delete'), cancel: T('إلغاء', 'Cancel'), danger: true })) act(() => api('/admin/banners/' + b.id, { method: 'DELETE' }), T('تم الحذف', 'Deleted')).then(reload) }}><DIcon n="trash" size={13} /></button></div> },
        ]} />}
      </div></Card>
      <BannerForm b={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} count={data?.length || 0} />
    </>
  )
}
function BannerForm({ b, onClose, onSaved, count }) {
  const T = useT(); const act = useAction(); const { lang } = useDash()
  const [f, setF] = useState({})
  const merchants = useApi(b ? '/admin/merchants' : null, { status: 'active' }).data || []
  const offers = useApi(b ? '/admin/offers' : null, { status: 'live' }).data || []
  useEffect(() => { if (b) setF({ title_ar: b.title_ar || '', title_en: b.title_en || '', sub_ar: b.sub_ar || '', sub_en: b.sub_en || '', media: b.media || '', media_type: b.media_type || 'image', placement: b.placement || 'home', link_type: b.link_type || '', link_value: b.link_value || '', geo_id: b.geo_id || null, starts_at: b.starts_at || Date.now(), ends_at: b.ends_at || Date.now() + 30 * 864e5, sort: b.sort ?? count, active: b.active ?? 1 }) }, [b])
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const save = async () => { const r = await act(() => b.id ? api('/admin/banners/' + b.id, { method: 'PATCH', body: f }) : api('/admin/banners', { method: 'POST', body: f }), T('تم حفظ الإعلان', 'Banner saved')); if (r) onSaved() }
  return (
    <Modal open={!!b} onClose={onClose} title={b?.id ? T('تعديل الإعلان', 'Edit banner') : T('إعلان جديد', 'New banner')} width={780}>
      <div className="form-grid">
        <Field label={T('العنوان (عربي)', 'Title (Arabic)')}><input className="in" value={f.title_ar || ''} onChange={set('title_ar')} /></Field>
        <Field label={T('العنوان (إنجليزي)', 'Title (English)')}><input className="in" dir="ltr" value={f.title_en || ''} onChange={set('title_en')} /></Field>
        <Field label={T('نص فرعي (عربي)', 'Subtitle (Arabic)')}><input className="in" value={f.sub_ar || ''} onChange={set('sub_ar')} /></Field>
        <Field label={T('نص فرعي (إنجليزي)', 'Subtitle (English)')}><input className="in" dir="ltr" value={f.sub_en || ''} onChange={set('sub_en')} /></Field>
        <Field label={T('صورة أو فيديو', 'Image or video')} span={2}><MediaInput value={f.media} accept="image/*,video/*" onChange={(v, type) => setF(x => ({ ...x, media: v, media_type: type || (/\.(mp4|webm|mov)$/i.test(v) ? 'video' : 'image') }))} /></Field>
        <Field label={T('يربط إلى', 'Links to')}><select className="in" value={f.link_type || ''} onChange={e => setF({ ...f, link_type: e.target.value, link_value: '' })}><option value="">{T('بدون', 'None')}</option><option value="section">{T('قسم', 'Section')}</option><option value="offer">{T('عرض', 'Offer')}</option><option value="merchant">{T('تاجر', 'Merchant')}</option><option value="url">{T('رابط خارجي', 'External URL')}</option></select></Field>
        <Field label={T('الوجهة', 'Destination')}>
          {f.link_type === 'section' ? <select className="in" value={f.link_value} onChange={set('link_value')}><option value="">—</option><option value="restaurants">{T('مطاعم', 'Restaurants')}</option><option value="cafes">{T('كافيهات', 'Cafés')}</option><option value="products">{T('منتجات', 'Products')}</option><option value="tourism">{T('السياحة والترفيه', 'Tourism & Leisure')}</option></select>
            : f.link_type === 'offer' ? <select className="in" value={f.link_value} onChange={set('link_value')}><option value="">—</option>{offers.map(o => <option key={o.id} value={o.slug}>{lang === 'ar' ? o.title_ar : o.title_en || o.title_ar} — {lang === 'ar' ? o.m_ar : o.m_en}</option>)}</select>
              : f.link_type === 'merchant' ? <select className="in" value={f.link_value} onChange={set('link_value')}><option value="">—</option>{merchants.map(m => <option key={m.id} value={m.slug}>{lang === 'ar' ? m.name_ar : m.name_en}</option>)}</select>
                : <input className="in" dir="ltr" disabled={!f.link_type} value={f.link_value || ''} onChange={set('link_value')} placeholder="https://" />}
        </Field>
        <Field label={T('يبدأ', 'Starts')}><input className="in" type="datetime-local" value={toInputDate(f.starts_at)} onChange={e => setF({ ...f, starts_at: fromInputDate(e.target.value) })} /></Field>
        <Field label={T('ينتهي', 'Ends')}><input className="in" type="datetime-local" value={toInputDate(f.ends_at)} onChange={e => setF({ ...f, ends_at: fromInputDate(e.target.value) })} /></Field>
        <div className="form-sec">{T('استهداف منطقة (اختياري)', 'Target area (optional)')}</div>
        <div className="span3"><GeoPicker value={f.geo_id} onChange={set('geo_id')} anyLevel allowEmpty />{f.geo_id && <button className="b ghost sm" style={{ marginTop: 8 }} onClick={() => setF({ ...f, geo_id: null })}>{T('كل المناطق', 'All areas')}</button>}</div>
      </div>
      <div className="modal-actions"><button className="b primary" disabled={!f.title_ar || !f.media} onClick={save}>{T('حفظ', 'Save')}</button></div>
    </Modal>
  )
}
