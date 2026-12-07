import { useEffect, useState } from 'react'
import { useT, useDash, useApi, useAction, useToast, api, useGeo, Card, Table, Modal, Field, Toggle, GeoPicker, MediaInput, GalleryInput, MapPin, Loading, DIcon, nf, money, typeName, imgUrl } from '../kit'
import { mcan } from './MerchantApp'

const SOCIALS = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['whatsapp', 'WhatsApp'], ['website', 'Website']]

// ═════════ Store profile ═════════
export function Store({ reloadStore, readOnly }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const geo = useGeo()
  const { data, reload } = useApi('/merchant/store')
  const [f, setF] = useState(null)
  useEffect(() => { if (data) setF({ ...data, services: (data.services || []).join('\n'), socials: data.socials || {} }) }, [data])
  if (!f) return <Loading />
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const setLoc = id => { const g = geo?.byId[id]; setF(x => ({ ...x, locality_id: id, ...(g?.lat && g.l === 'locality' ? { lat: g.lat, lng: g.lng } : {}) })) }
  const save = async () => {
    const keys = ['name_ar', 'name_en', 'tagline_ar', 'tagline_en', 'desc_ar', 'desc_en', 'logo_text', 'logo_text_en', 'logo_color', 'logo_img', 'cover', 'video', 'phone', 'address_ar', 'address_en', 'locality_id', 'lat', 'lng', 'hours', 'gallery', 'socials']
    const body = Object.fromEntries(keys.map(k => [k, f[k]])); body.services = f.services.split('\n').map(s => s.trim()).filter(Boolean)
    if (await act(() => api('/merchant/store', { method: 'PATCH', body }), T('تم حفظ ملف المتجر — التحديث ظاهر للعملاء مباشرة', 'Store profile saved — live for customers'))) { reload(); reloadStore() }
  }
  return (
    <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
      <div className="grid g-2-1" style={{ alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Card title={T('هوية المتجر', 'Store identity')} sub={typeName(f.type, T)}>
            <div className="form-grid">
              <Field label={T('اسم المتجر (عربي)', 'Store name (Arabic)')}><input className="in" value={f.name_ar || ''} onChange={set('name_ar')} /></Field>
              <Field label={T('اسم المتجر (إنجليزي)', 'Store name (English)')}><input className="in" dir="ltr" value={f.name_en || ''} onChange={set('name_en')} /></Field>
              <Field label={T('هاتف المتجر', 'Store phone')}><input className="in" dir="ltr" value={f.phone || ''} onChange={set('phone')} /></Field>
              <Field label={T('وصف قصير (عربي)', 'Tagline (Arabic)')}><input className="in" value={f.tagline_ar || ''} onChange={set('tagline_ar')} /></Field>
              <Field label={T('وصف قصير (إنجليزي)', 'Tagline (English)')}><input className="in" dir="ltr" value={f.tagline_en || ''} onChange={set('tagline_en')} /></Field>
              <Field label={T('ساعات العمل', 'Opening hours')}><input className="in" value={f.hours || ''} onChange={set('hours')} placeholder="10:00 – 23:00" /></Field>
              <Field label={T('نبذة عن المتجر (عربي)', 'About (Arabic)')} span={3}><textarea className="in" rows={3} value={f.desc_ar || ''} onChange={set('desc_ar')} /></Field>
              <Field label={T('نبذة عن المتجر (إنجليزي)', 'About (English)')} span={3}><textarea className="in" dir="ltr" rows={3} value={f.desc_en || ''} onChange={set('desc_en')} /></Field>
            </div>
          </Card>
          <Card title={T('الصور والفيديو', 'Photos & video')}>
            <div className="form-grid">
              <Field label={T('صورة الغلاف', 'Cover photo')} span={3}><MediaInput value={f.cover} onChange={set('cover')} /></Field>
              <Field label={T('معرض الصور', 'Gallery')} span={3}><GalleryInput value={f.gallery || []} onChange={set('gallery')} /></Field>
              <Field label={T('فيديو تعريفي (اختياري)', 'Intro video (optional)')} span={3} hint={T('ارفع ملف MP4 أو ضع رابطاً', 'Upload an MP4 or paste a link')}><MediaInput value={f.video} accept="video/*" onChange={set('video')} /></Field>
            </div>
          </Card>
          <Card title={T('الموقع والعنوان', 'Location & address')} sub={T('يحدد في أي مدينة/بلدة تظهر عروضك وللمستخدمين القريبين', 'Determines where your offers appear and for nearby users')}>
            <GeoPicker value={f.locality_id} onChange={setLoc} />
            <div className="form-grid" style={{ marginTop: 12 }}>
              <Field label={T('العنوان (عربي)', 'Address (Arabic)')}><input className="in" value={f.address_ar || ''} onChange={set('address_ar')} /></Field>
              <Field label={T('العنوان (إنجليزي)', 'Address (English)')} span={2}><input className="in" dir="ltr" value={f.address_en || ''} onChange={set('address_en')} /></Field>
            </div>
            <div style={{ marginTop: 12 }}><MapPin lat={f.lat} lng={f.lng} onChange={(lat, lng) => setF(x => ({ ...x, lat, lng }))} /></div>
          </Card>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, position: 'sticky', top: 84 }}>
          <Card title={T('الشعار', 'Logo')}>
            <div className="row gap14" style={{ marginBottom: 14 }}>
              <span className="logo-sq" style={{ width: 64, height: 64, fontSize: 26, borderRadius: 18, background: f.logo_img ? `center/cover url(${imgUrl(f.logo_img)})` : f.logo_color || '#2A1458', color: '#fff' }}>{!f.logo_img && (lang === 'ar' ? f.logo_text : f.logo_text_en || f.logo_text)}</span>
              <div className="grow"><b>{lang === 'ar' ? f.name_ar : f.name_en}</b><br /><small className="muted">{lang === 'ar' ? f.tagline_ar : f.tagline_en}</small></div>
            </div>
            <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <Field label={T('حرف الشعار', 'Logo letter')}><input className="in" maxLength={3} value={f.logo_text || ''} onChange={set('logo_text')} /></Field>
              <Field label={T('اللون', 'Color')}><input className="in" type="color" value={f.logo_color || '#2A1458'} onChange={set('logo_color')} style={{ padding: 4 }} /></Field>
              <Field label={T('أو صورة الشعار', 'Or logo image')} span={2}><MediaInput value={f.logo_img} onChange={set('logo_img')} /></Field>
            </div>
          </Card>
          <Card title={T('وسائل التواصل', 'Social links')}>
            <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
              {SOCIALS.map(([k, l]) => <Field key={k} label={l}><input className="in" dir="ltr" value={f.socials[k] || ''} onChange={e => setF({ ...f, socials: { ...f.socials, [k]: e.target.value } })} placeholder={k === 'whatsapp' ? '+963…' : 'https://'} /></Field>)}
            </div>
          </Card>
          <Card title={T('الخدمات والمرافق', 'Services & amenities')} sub={T('سطر لكل خدمة — تظهر في صفحة التفاصيل', 'One per line — shown on the detail page')}>
            <textarea className="in" rows={5} value={f.services} onChange={set('services')} placeholder={T('موقف سيارات\nواي فاي مجاني\nمناسب للعائلات', 'Parking\nFree Wi-Fi\nFamily friendly')} />
          </Card>
          {!readOnly && <button className="b primary block" onClick={save}><DIcon n="check" size={16} />{T('حفظ ملف المتجر', 'Save store profile')}</button>}
        </div>
      </div>
    </fieldset>
  )
}

// ═════════ Branches ═════════
export function Branches({ perms }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const { data, reload } = useApi('/merchant/branches')
  const [edit, setEdit] = useState(null)
  const manage = mcan(perms, 'manage_branches')
  const del = async b => { if (await confirm({ title: T('حذف الفرع؟', 'Delete branch?'), ok: T('حذف', 'Delete'), cancel: T('إلغاء', 'Cancel'), danger: true })) if (await act(() => api('/merchant/branches/' + b.id, { method: 'DELETE' }), T('تم الحذف', 'Deleted'))) reload() }
  return (
    <>
      <div className="toolbar"><p className="muted" style={{ margin: 0 }}>{T('كل فرع له موقعه وساعات عمله، ويمكن ربط العروض بفرع محدد وتتبع أداء كل فرع.', 'Each branch has its own location and hours; offers can be tied to a branch and tracked per branch.')}</p><div className="grow" />{manage && <button className="b primary" onClick={() => setEdit({})}><DIcon n="plus" size={16} />{T('فرع جديد', 'New branch')}</button>}</div>
      <Card pad={false}><div style={{ padding: 16 }}>
        {!data ? <Loading /> : <Table rows={data} columns={[
          { key: 'name_ar', label: T('الفرع', 'Branch'), render: b => <div className="cell-main"><div><b>{lang === 'ar' ? b.name_ar : b.name_en || b.name_ar}</b><small>{b.city ? b.city.split(' › ').slice(-2).join(' › ') : '—'}{b.address ? ' · ' + b.address : ''}</small></div></div> },
          { key: 'hours', label: T('الساعات', 'Hours'), render: b => <span className="num">{b.hours || '—'}</span> }, { key: 'phone', label: T('الهاتف', 'Phone'), render: b => <span dir="ltr">{b.phone || '—'}</span> },
          { key: 'offers', label: T('العروض', 'Offers'), num: true }, { key: 'claims', label: T('حجوزات', 'Claims'), num: true }, { key: 'redemptions', label: T('استخدام', 'Redeemed'), num: true }, { key: 'revenue', label: T('المبيعات', 'Sales'), num: true, money: true },
          { key: 'active', label: T('مفعّل', 'Active'), render: b => <Toggle value={!!b.active} disabled={!manage} onChange={v => act(() => api('/merchant/branches/' + b.id, { method: 'PATCH', body: { active: v } })).then(reload)} /> },
          { key: 'a', label: '', sort: false, render: b => manage && <div className="row gap6"><button className="b ghost sm" onClick={() => setEdit(b)}><DIcon n="edit" size={13} /></button>{data.length > 1 && <button className="b ghost sm" onClick={() => del(b)}><DIcon n="trash" size={13} /></button>}</div> },
        ]} />}
      </div></Card>
      <BranchForm b={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />
    </>
  )
}
function BranchForm({ b, onClose, onSaved }) {
  const T = useT(); const act = useAction(); const geo = useGeo()
  const [f, setF] = useState({})
  useEffect(() => { if (b) setF({ name_ar: b.name_ar || '', name_en: b.name_en || '', locality_id: b.locality_id || null, address: b.address || '', lat: b.lat || null, lng: b.lng || null, hours: b.hours || '', phone: b.phone || '' }) }, [b])
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const setLoc = id => { const g = geo?.byId[id]; setF(x => ({ ...x, locality_id: id, ...(g?.lat && g.l === 'locality' ? { lat: g.lat, lng: g.lng } : {}) })) }
  const save = async () => { if (await act(() => b.id ? api('/merchant/branches/' + b.id, { method: 'PATCH', body: f }) : api('/merchant/branches', { method: 'POST', body: f }), T('تم حفظ الفرع', 'Branch saved'))) onSaved() }
  return (
    <Modal open={!!b} onClose={onClose} title={b?.id ? T('تعديل الفرع', 'Edit branch') : T('فرع جديد', 'New branch')} width={760}>
      <div className="form-grid">
        <Field label={T('اسم الفرع (عربي)', 'Branch name (Arabic)')}><input className="in" value={f.name_ar || ''} onChange={set('name_ar')} /></Field>
        <Field label={T('اسم الفرع (إنجليزي)', 'Branch name (English)')}><input className="in" dir="ltr" value={f.name_en || ''} onChange={set('name_en')} /></Field>
        <Field label={T('الهاتف', 'Phone')}><input className="in" dir="ltr" value={f.phone || ''} onChange={set('phone')} /></Field>
        <Field label={T('ساعات العمل', 'Hours')}><input className="in" value={f.hours || ''} onChange={set('hours')} placeholder="10:00 – 23:00" /></Field>
        <Field label={T('العنوان', 'Address')} span={2}><input className="in" value={f.address || ''} onChange={set('address')} /></Field>
        <div className="form-sec">{T('الموقع', 'Location')}</div>
        <div className="span3"><GeoPicker value={f.locality_id} onChange={setLoc} /></div>
        <div className="span3">{b && <MapPin key={b.id || 'new'} lat={f.lat} lng={f.lng} height={220} onChange={(lat, lng) => setF(x => ({ ...x, lat, lng }))} />}</div>
      </div>
      <div className="modal-actions"><button className="b primary" disabled={!f.name_ar || !f.locality_id} onClick={save}>{T('حفظ', 'Save')}</button></div>
    </Modal>
  )
}
