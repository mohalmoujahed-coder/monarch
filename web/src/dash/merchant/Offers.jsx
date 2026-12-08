import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useT, useDash, useApi, useAction, useToast, api, errText, Card, Table, Tabs, Seg, Modal, Field, MediaInput, GalleryInput, StatusBadge, Loading, Empty, DIcon, nf, money, compact, fmtDate, ago, toInputDate, fromInputDate, imgUrl } from '../kit'
import { mcan } from './MerchantApp'
import { QRScanner } from './Scanner'

const stOf = o => (o.expired ? 'expired' : o.live ? 'live' : o.status)

// ═════════ Offers: create → submit for review → track status ═════════
function useNarrow(px) {
  const q = `(max-width: ${px - 1}px)`
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const f = () => setOn(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [q])
  return on
}

export function Offers({ perms, args }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm } = useToast()
  const { data, reload } = useApi('/merchant/offers')
  const sub = useApi('/merchant/subscription').data
  const branches = useApi('/merchant/branches').data || []
  const [tab, setTab] = useState('all'); const [edit, setEdit] = useState(null); const [more, setMore] = useState(false); const [sheet, setSheet] = useState(null)
  const editRef = useRef(null)
  useEffect(() => { editRef.current = edit }, [edit])
  const list = data || []
  const cnt = k => list.filter(o => k === 'all' || stOf(o) === k).length
  const rows = list.filter(o => tab === 'all' || stOf(o) === tab)
  const running = list.filter(o => ['active', 'pending', 'paused'].includes(o.status) && !o.expired).length
  const slot = sub?.enforced ? sub?.usage?.['offers.active.limit'] : null
  const monthly = sub?.enforced ? sub?.usage?.['offers.monthly.created.limit'] : null
  const max = slot?.limit != null ? slot.limit : (Number(perms.max_offers) || 50)
  const st = sub?.subscription?.status
  const writeBlocked = ['pending', 'grace', 'suspended'].includes(st)
  const canAdd = !writeBlocked && mcan(perms, 'create_offers') && (slot ? (slot.remaining == null || slot.remaining > 0) : running < max) && (monthly ? (monthly.remaining == null || monthly.remaining > 0) : true)
  useEffect(() => {
    if (args?.[0] !== 'new') return
    if (!data) return
    if (editRef.current && !editRef.current.id) return
    const used = data.filter(o => ['active', 'pending', 'paused'].includes(o.status) && !o.expired).length
    const lim = sub?.enforced ? sub?.usage?.['offers.active.limit'] : null
    const cap = lim?.limit != null ? lim.limit : (Number(perms.max_offers) || 50)
    if (!mcan(perms, 'create_offers') || (lim ? lim.remaining === 0 : used >= cap)) { location.hash = '/offers'; return }
    setEdit({})
  }, [args?.[0], data, perms, sub])
  const action = async (o, a, msg) => { if (await act(() => api('/merchant/offers/' + o.id, { method: 'PATCH', body: { action: a } }), msg)) reload() }
  const del = async o => { if (await confirm({ title: T('حذف العرض؟', 'Delete offer?'), ok: T('حذف', 'Delete'), cancel: T('إلغاء', 'Cancel'), danger: true })) if (await act(() => api('/merchant/offers/' + o.id, { method: 'DELETE' }), T('تم الحذف', 'Deleted'))) reload() }
  const t = o => (lang === 'ar' ? o.title_ar : o.title_en || o.title_ar)
  const menu = o => [
    { icon: 'edit', label: T('تعديل', 'Edit'), run: () => setEdit(o) },
    ['draft', 'rejected'].includes(o.status) && !writeBlocked && { icon: 'send', label: T('إرسال للمراجعة', 'Submit'), primary: true, run: () => action(o, 'submit', T('أُرسل العرض للمراجعة', 'Submitted for review')) },
    o.status === 'active' && !o.expired && { icon: 'pause', label: T('إيقاف', 'Pause'), run: () => action(o, 'pause', T('تم إيقاف العرض مؤقتاً', 'Offer paused')) },
    o.status === 'paused' && !writeBlocked && { icon: 'play', label: T('استئناف', 'Resume'), primary: true, run: () => action(o, 'resume', T('عاد العرض للنشر', 'Offer resumed')) },
    !o.claims && { icon: 'trash', label: T('حذف', 'Delete'), danger: true, run: () => del(o) },
  ].filter(Boolean)
  const chips = [['all', T('الكل', 'All')], ['live', T('منشورة', 'Live')], ['draft', T('مسودات', 'Drafts')], ['expired', T('منتهية', 'Expired')]]
  const extra = [['pending', T('قيد المراجعة', 'In review')], ['rejected', T('مرفوضة', 'Rejected')], ['paused', T('موقوفة', 'Paused')]]
  const closeForm = () => { setEdit(null); if (args?.[0] === 'new') location.hash = '/offers' }
  return (
    <>
      <div className="m-filters">
        {chips.map(([k, label]) => <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}<small>{cnt(k)}</small></button>)}
        <button type="button" className={more || extra.some(([k]) => k === tab) ? 'on' : ''} onClick={() => setMore(v => !v)}>{T('المزيد', 'More')}</button>
        {(more || extra.some(([k]) => k === tab)) && extra.map(([k, label]) => <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}<small>{cnt(k)}</small></button>)}
      </div>
      <div className="toolbar">
        <div className="desk-tabs"><Tabs value={tab} onChange={setTab} items={[['all', T('الكل', 'All'), cnt('all')], ['live', T('منشورة', 'Live'), cnt('live')], ['pending', T('قيد المراجعة', 'In review'), cnt('pending')], ['rejected', T('مرفوضة', 'Rejected'), cnt('rejected')], ['paused', T('موقوفة', 'Paused'), cnt('paused')], ['draft', T('مسودات', 'Drafts'), cnt('draft')], ['expired', T('منتهية', 'Expired'), cnt('expired')]]} /></div>
        <div className="grow" />
        <span className="muted" style={{ fontSize: 12 }}>{nf(running)} / {nf(max)} {T('عرض فعّال', 'running offers')}{monthly?.limit != null ? ` · ${nf(monthly.used)} / ${nf(monthly.limit)} ${T('هذا الشهر', 'this cycle')}` : ''}</span>
        {mcan(perms, 'create_offers') && <button className="b primary" disabled={!canAdd} onClick={() => setEdit({})}><DIcon n="plus" size={16} />{T('عرض جديد', 'New offer')}</button>}
      </div>
      {writeBlocked && <div className="alert warn" style={{ marginBottom: 14 }}>{T('إنشاء العروض وإرسالها واستئنافها متوقف في حالة الاشتراك الحالية.', 'Creating, submitting and resuming offers is blocked for the current subscription status.')}</div>}
      {!perms.auto_publish && <div className="alert info" style={{ marginBottom: 14 }}><DIcon n="shield" size={16} />{T('كل عرض جديد أو تعديل على السعر/المحتوى يُرسل لمراجعة فريق MONARCH قبل النشر.', 'Every new offer, or any price/content change, is reviewed by the MONARCH team before going live.')}</div>}
      {!data ? <Loading /> : !rows.length ? <Empty icon="tag" text={T('لا يوجد عروض هنا', 'No offers here')} /> : (
        <div className="off-grid">{rows.map(o => {
          const p = Math.round((1 - o.price / o.old_price) * 100), st = stOf(o)
          return (
            <div key={o.id} className="off-card">
              <div className="oc-img" style={{ backgroundImage: o.img ? `url(${imgUrl(o.img)})` : undefined }}><span className="pct-pill">-{p}%</span><span className="oc-st"><StatusBadge s={st} /></span></div>
              <div className="oc-b">
                <h4>{t(o)}</h4>
                <div className="row gap10"><b className="num">{money(o.price)}</b><s className="muted num" style={{ fontSize: 12 }}>{money(o.old_price)}</s><span className="grow" /><small className="muted">{T('حتى', 'until')} {fmtDate(o.ends_at, lang, false)}</small></div>
                {o.status === 'rejected' && o.reject_reason && <div className="reject-note"><b>{T('سبب الرفض: ', 'Rejection reason: ')}</b>{o.reject_reason}</div>}
                <div className="oc-stats"><div><b>{compact(o.views)}</b>{T('مشاهدة', 'views')}</div><div><b>{nf(o.claims)}</b>{T('حجز', 'claims')}</div><div><b>{nf(o.redemptions)}</b>{T('استخدام', 'used')}</div><div><b>{compact(o.revenue)}</b>{T('مبيعات', 'sales')}</div></div>
                {o.max_claims ? <small className="muted">{T('الحد الأقصى', 'Cap')}: {nf(o.claims)} / {nf(o.max_claims)}</small> : null}
                <div className="oc-a">
                  <button className="b ghost sm" onClick={() => setEdit(o)}><DIcon n="edit" size={13} />{T('تعديل', 'Edit')}</button>
                  {['draft', 'rejected'].includes(o.status) && <button className="b primary sm" onClick={() => action(o, 'submit', T('أُرسل العرض للمراجعة', 'Submitted for review'))}><DIcon n="send" size={13} />{T('إرسال للمراجعة', 'Submit')}</button>}
                  {o.status === 'active' && !o.expired && <button className="b ghost sm" onClick={() => action(o, 'pause', T('تم إيقاف العرض مؤقتاً', 'Offer paused'))}><DIcon n="pause" size={13} />{T('إيقاف', 'Pause')}</button>}
                  {o.status === 'paused' && <button className="b ok-soft sm" onClick={() => action(o, 'resume', T('عاد العرض للنشر', 'Offer resumed'))}><DIcon n="play" size={13} />{T('استئناف', 'Resume')}</button>}
                  {!o.claims && <button className="b ghost sm" onClick={() => del(o)}><DIcon n="trash" size={13} /></button>}
                </div>
                <div className="m-acts">
                  {(() => { const lead = menu(o).find(a => a.primary) || menu(o)[0]; return <button type="button" className="b primary" onClick={lead.run}><DIcon n={lead.icon} size={15} />{lead.label}</button> })()}
                  <button type="button" className="b ghost" onClick={() => setSheet(o)}>{T('المزيد', 'More')}</button>
                </div>
              </div>
            </div>
          )
        })}</div>
      )}
      {sheet && createPortal(
        <div className="sheet-wrap" onMouseDown={e => { if (e.target === e.currentTarget) setSheet(null) }}>
          <div className="sheet" role="dialog" aria-label={t(sheet)}>
            <i className="sheet-grip" />
            <b>{t(sheet)}</b>
            {menu(sheet).map(a => <button type="button" key={a.label} className={'b ' + (a.danger ? 'danger-soft' : a.primary ? 'primary' : 'ghost')} onClick={() => { setSheet(null); a.run() }}><DIcon n={a.icon} size={16} />{a.label}</button>)}
          </div>
        </div>, document.body)}
      <OfferForm offer={edit} branches={branches} autoPublish={!!perms.auto_publish} onClose={closeForm} onSaved={() => { setEdit(null); if (args?.[0] === 'new') location.hash = '/offers'; reload() }} />
    </>
  )
}
function OfferForm({ offer, branches, autoPublish, onClose, onSaved }) {
  const T = useT(); const { lang } = useDash(); const act = useAction(); const { confirm, push } = useToast()
  const narrow = useNarrow(1024)
  const [f, setF] = useState({})
  const [base, setBase] = useState('')
  const [step, setStep] = useState(0)
  const [note, setNote] = useState('')
  useEffect(() => {
    if (!offer) return
    const next = { title_ar: offer.title_ar || '', title_en: offer.title_en || '', desc_ar: offer.desc_ar || '', desc_en: offer.desc_en || '', img: offer.img || '', gallery: offer.gallery || [], old_price: offer.old_price || '', price: offer.price || '', starts_at: offer.starts_at || Date.now(), ends_at: offer.ends_at || Date.now() + 14 * 864e5, max_claims: offer.max_claims || '', branch_ids: offer.branch_ids || (offer.branch_id ? [offer.branch_id] : []), terms_ar: (offer.terms_ar || []).join('\n'), terms_en: (offer.terms_en || []).join('\n') }
    setF(next); setBase(JSON.stringify(next)); setStep(0); setNote('')
  }, [offer])
  const set = k => e => setF(x => ({ ...x, [k]: e?.target ? e.target.value : e }))
  const p = f.old_price && f.price ? Math.round((1 - f.price / f.old_price) * 100) : null
  const isNew = !offer?.id
  const ready = !!f.title_ar && p > 0
  const save = async draft => {
    const body = { ...f, old_price: Number(f.old_price), price: Number(f.price), max_claims: f.max_claims ? Number(f.max_claims) : null, branch_ids: (f.branch_ids || []).map(Number), branch_id: f.branch_ids?.length === 1 ? Number(f.branch_ids[0]) : null, terms_ar: (f.terms_ar || '').split('\n').map(s => s.trim()).filter(Boolean), terms_en: (f.terms_en || '').split('\n').map(s => s.trim()).filter(Boolean) }
    const r = await act(() => isNew ? api('/merchant/offers', { method: 'POST', body: { ...body, draft } }) : api('/merchant/offers/' + offer.id, { method: 'PATCH', body }))
    if (r) { onSaved(); toastFor(r.status) }
  }
  const toastFor = st => push(st === 'pending' ? T('تم الإرسال — العرض قيد مراجعة الإدارة', 'Sent — the offer is now under admin review') : st === 'draft' ? T('تم الحفظ كمسودة', 'Saved as draft') : T('تم الحفظ', 'Saved'))
  const requestClose = async () => {
    if (base && JSON.stringify(f) !== base) {
      const ok = await confirm({ title: T('تجاهل التغييرات؟', 'Discard changes?'), text: T('التعديلات التي لم تُحفظ ستضيع.', 'Unsaved changes will be lost.'), ok: T('تجاهل', 'Discard'), cancel: T('متابعة التحرير', 'Keep editing'), danger: true })
      if (!ok) return
    }
    onClose()
  }
  const warn = !isNew && offer && ['active', 'paused'].includes(offer.status) && !autoPublish
    ? <div className="alert info" style={{ marginBottom: 14 }}><DIcon n="alert" size={16} />{T('حفظ التعديلات سيعيد العرض إلى المراجعة ويخفيه مؤقتاً حتى الموافقة.', 'Saving changes sends the offer back to review and hides it until approved.')}</div>
    : null
  const titleAr = <Field label={T('عنوان العرض (عربي)', 'Offer title (Arabic)')}><input className="in" value={f.title_ar || ''} onChange={set('title_ar')} placeholder={T('مثال: عشاء لشخصين مع مشروبات', 'e.g. Dinner for two with drinks')} /></Field>
  const titleEn = <Field label={T('عنوان العرض (إنجليزي)', 'Offer title (English)')}><input className="in" dir="ltr" value={f.title_en || ''} onChange={set('title_en')} /></Field>
  const branchesField = <Field label={T('الفروع المشمولة', 'Valid at branches')} hint={T('بدون تحديد = كل الفروع', 'None selected = all branches')}><div className="chips-d">{branches.map(b => { const on = (f.branch_ids || []).map(Number).includes(b.id); return <button type="button" key={b.id} className={'chip-d' + (on ? ' on' : '')} onClick={() => setF(x => ({ ...x, branch_ids: on ? x.branch_ids.filter(i => Number(i) !== b.id) : [...(x.branch_ids || []), b.id] }))}>{on && <DIcon n="check" size={12} />}{lang === 'ar' ? b.name_ar : b.name_en || b.name_ar}</button> })}</div></Field>
  const oldPrice = <Field label={T('السعر الأصلي (ل.س)', 'Original price (SYP)')}><input className="in num" type="number" min="0" value={f.old_price} onChange={set('old_price')} placeholder="100000" /></Field>
  const newPrice = <Field label={T('السعر بعد الخصم (ل.س)', 'Price after discount (SYP)')}><input className="in num" type="number" min="0" value={f.price} onChange={set('price')} placeholder="60000" /></Field>
  const pctField = <Field label={T('أو نسبة الخصم %', 'or discount %')}><input className="in num" type="number" min="1" max="95" value={p ?? ''} onChange={e => f.old_price && setF({ ...f, price: Math.round(f.old_price * (1 - Number(e.target.value) / 100)) })} disabled={!f.old_price} /></Field>
  const preview = p != null ? <div className="span3 price-preview"><span className="pct-pill">-{p}%</span><b>{money(f.price)}</b><s className="num">{money(f.old_price)}</s><span className="muted">{T('يوفّر العميل', 'Customer saves')} {money(f.old_price - f.price)} {T('ل.س', 'SYP')}</span></div> : null
  const starts = <Field label={T('يبدأ', 'Starts')}><input className="in" type="datetime-local" value={toInputDate(f.starts_at)} onChange={e => setF({ ...f, starts_at: fromInputDate(e.target.value) })} /></Field>
  const ends = <Field label={T('ينتهي', 'Ends')}><input className="in" type="datetime-local" value={toInputDate(f.ends_at)} onChange={e => setF({ ...f, ends_at: fromInputDate(e.target.value) })} /></Field>
  const cap = <Field label={T('حد أقصى للمستفيدين (اختياري)', 'Max beneficiaries (optional)')}><input className="in num" type="number" min="0" value={f.max_claims} onChange={set('max_claims')} placeholder="∞" /></Field>
  const image = <Field label={T('الصورة الرئيسية', 'Main image')} span={2}><MediaInput value={f.img} onChange={set('img')} /></Field>
  const gallery = <Field label={T('صور إضافية', 'More photos')}><GalleryInput value={f.gallery || []} onChange={set('gallery')} /></Field>
  const descAr = <Field label={T('الوصف (عربي)', 'Description (Arabic)')}><textarea className="in" rows={3} value={f.desc_ar || ''} onChange={set('desc_ar')} /></Field>
  const descEn = <Field label={T('الوصف (إنجليزي)', 'Description (English)')} span={2}><textarea className="in" dir="ltr" rows={3} value={f.desc_en || ''} onChange={set('desc_en')} /></Field>
  const termsAr = <Field label={T('الشروط والأحكام (سطر لكل شرط)', 'Terms (one per line)')}><textarea className="in" rows={3} value={f.terms_ar || ''} onChange={set('terms_ar')} placeholder={T('صالح للاستخدام داخل الفرع فقط', 'Valid in-store only')} /></Field>
  const termsEn = <Field label={T('الشروط بالإنجليزية', 'Terms (English)')} span={2}><textarea className="in" dir="ltr" rows={3} value={f.terms_en || ''} onChange={set('terms_en')} /></Field>
  const publishLabel = isNew ? (autoPublish ? T('نشر العرض', 'Publish') : T('إرسال للمراجعة', 'Submit for review')) : T('حفظ التعديلات', 'Save changes')
  const steps = [T('الصورة والعنوان', 'Image & title'), T('الوصف والسعر', 'Description & price'), T('الشروط', 'Terms'), T('المدة', 'Schedule'), T('المستفيدون والفروع', 'Limit & branches'), T('المعاينة', 'Preview')]
  const goNext = () => {
    if (step === 0 && !String(f.title_ar || '').trim()) { setNote(T('أدخل عنوان العرض بالعربية', 'Enter the Arabic title')); return }
    if (step === 1 && !(p > 0)) { setNote(T('أدخل سعراً أصلياً وسعراً أقل منه بعد الخصم', 'Enter an original price and a lower discounted price')); return }
    setNote(''); setStep(s => Math.min(5, s + 1))
  }
  const chosen = branches.filter(b => (f.branch_ids || []).map(Number).includes(b.id))
  if (!offer) return null
  if (narrow) return createPortal(
    <div className="offer-wizard" role="dialog" aria-label={isNew ? T('عرض جديد', 'New offer') : T('تعديل العرض', 'Edit offer')}>
      <header>
        <button type="button" className="icon-b" onClick={requestClose} aria-label={T('إغلاق', 'Close')}><DIcon n="x" size={18} /></button>
        <h3>{steps[step]}</h3>
        <small>{step + 1}/6</small>
      </header>
      <div className="wiz-steps">{steps.map((_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
      <div className="wiz-body">
        {warn}
        <div className="form-grid">
          {step === 0 && <>{image}{gallery}{titleAr}{titleEn}</>}
          {step === 1 && <>{descAr}{descEn}{oldPrice}{newPrice}{pctField}{preview}</>}
          {step === 2 && <>{termsAr}{termsEn}</>}
          {step === 3 && <>{starts}{ends}</>}
          {step === 4 && <>{cap}{branchesField}</>}
          {step === 5 && <div className="span3 off-card">
            <div className="oc-img" style={{ backgroundImage: f.img ? `url(${imgUrl(f.img)})` : undefined }}>{p > 0 && <span className="pct-pill">-{p}%</span>}</div>
            <div className="oc-b">
              <h4>{f.title_ar}</h4>
              {f.title_en ? <small className="muted" dir="ltr">{f.title_en}</small> : null}
              <div className="row gap10"><b className="num">{money(f.price)}</b><s className="muted num">{money(f.old_price)}</s></div>
              {f.desc_ar ? <p style={{ margin: 0 }}>{f.desc_ar}</p> : null}
              <small className="muted">{fmtDate(f.starts_at, lang)} — {fmtDate(f.ends_at, lang)}</small>
              <small className="muted">{chosen.length ? chosen.map(b => (lang === 'ar' ? b.name_ar : b.name_en || b.name_ar)).join(' · ') : T('كل الفروع', 'All branches')}{f.max_claims ? ' · ' + T('الحد', 'Cap') + ' ' + f.max_claims : ''}</small>
            </div>
          </div>}
        </div>
        {note && <p className="wiz-note">{note}</p>}
      </div>
      <div className="wiz-foot">
        {step > 0 && <button type="button" className="b ghost" onClick={() => { setNote(''); setStep(s => s - 1) }}>{T('السابق', 'Back')}</button>}
        {step < 5 && <button type="button" className="b primary" onClick={goNext}>{T('التالي', 'Next')}</button>}
        {step === 5 && isNew && <button type="button" className="b soft" disabled={!ready} onClick={() => save(true)}>{T('حفظ كمسودة', 'Save draft')}</button>}
        {step === 5 && <button type="button" className="b primary" disabled={!ready} onClick={() => save(false)}><DIcon n="send" size={15} />{publishLabel}</button>}
      </div>
    </div>, document.body)
  return (
    <Modal open onClose={requestClose} title={isNew ? T('عرض جديد', 'New offer') : T('تعديل العرض', 'Edit offer')} width={820}>
      {warn}
      <div className="form-grid">
        {titleAr}{titleEn}{branchesField}{oldPrice}{newPrice}{pctField}{preview}{starts}{ends}{cap}{image}{gallery}{descAr}{descEn}{termsAr}{termsEn}
      </div>
      <div className="modal-actions">
        <button className="b ghost" onClick={requestClose}>{T('إلغاء', 'Cancel')}</button>
        {isNew && <button className="b soft" disabled={!ready} onClick={() => save(true)}>{T('حفظ كمسودة', 'Save draft')}</button>}
        <button className="b primary" disabled={!ready} onClick={() => save(false)}><DIcon n="send" size={15} />{publishLabel}</button>
      </div>
    </Modal>
  )
}

// ═════════ Redeem coupon codes (creates the financial transaction) ═════════
const PAGE = 100
export function Redeem() {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const [code, setCode] = useState(''); const [claim, setClaim] = useState(null); const [err, setErr] = useState(null); const [done, setDone] = useState(null); const [branch, setBranch] = useState(''); const [inv, setInv] = useState('')
  const [st, setSt] = useState('claimed'); const [scan, setScan] = useState(false)
  const branches = useApi('/merchant/branches').data || []
  const list = useApi('/merchant/claims', { status: st === 'all' ? '' : st, limit: PAGE })
  // B4: older pages are fetched with a cursor (?before=<last id>) and appended
  const [older, setOlder] = useState({ rows: [], end: false, busy: false })
  useEffect(() => { setOlder({ rows: [], end: false, busy: false }) }, [st, list.data])
  const rows = list.data ? [...list.data, ...older.rows] : null
  const hasMore = !!list.data && list.data.length === PAGE && !older.end
  const loadMore = async () => {
    if (older.busy || !rows.length) return
    setOlder(o => ({ ...o, busy: true }))
    try { const r = await api('/merchant/claims', { query: { status: st === 'all' ? '' : st, limit: PAGE, before: rows[rows.length - 1].id } }); setOlder(o => ({ rows: [...o.rows, ...r], end: r.length < PAGE, busy: false })) } catch { setOlder(o => ({ ...o, busy: false })) }
  }
  const lookup = async (e, override) => {
    e?.preventDefault?.(); setErr(null); setClaim(null); setDone(null)
    try { const c = await api('/merchant/claims/' + encodeURIComponent((override || code).trim())); setClaim(c); setBranch(c.branch_id || '') } catch (x) { setErr(x.status === 404 ? T('الرمز غير موجود أو لا يخص متجرك', 'Code not found or does not belong to your store') : errText(x, lang)) }
  }
  const redeem = async () => {
    const bid = branch || (branches.length === 1 ? String(branches[0].id) : '')
    if (!bid) { setErr(T('اختر الفرع قبل الصرف', 'Choose a branch before redeeming')); return }
    const r = await act(() => api('/merchant/redeem', { method: 'POST', body: { code: claim.code, branch_id: Number(bid) } }))
    if (r) { setDone(r); setInv(''); setClaim({ ...claim, status: 'redeemed', redeemed_at: Date.now() }); list.reload() }
  }
  const reset = () => { setCode(''); setClaim(null); setDone(null); setErr(null); setInv('') }
  const t = o => (lang === 'ar' ? o.title_ar : o.title_en || o.title_ar)
  return (
    <div className="grid g2" style={{ alignItems: 'start' }}>
      <Card title={T('استخدام كوبون عميل', 'Redeem a customer coupon')} sub={T('أدخل الرمز الظاهر في تطبيق العميل', 'Enter the code shown in the customer app')}>
        <div className="redeem-box">
          <form onSubmit={lookup} className="row gap10">
            <input className="in code-in" dir="ltr" value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="MON-XXXX-XXXX" autoFocus />
          </form>
          <button className="b primary block" style={{ marginTop: 10 }} disabled={code.trim().length < 6} onClick={() => lookup()}><DIcon n="search" size={16} />{T('تحقق من الرمز', 'Check code')}</button>
          {scan ? <QRScanner onCode={c => { setScan(false); setCode(c); lookup(null, c) }} onClose={() => setScan(false)} />
            : <button type="button" className="b ghost block" style={{ marginTop: 8 }} onClick={() => setScan(true)}><DIcon n="camera" size={16} />{T('مسح QR بالكاميرا', 'Scan QR with camera')}</button>}
          {err && <div className="alert bad" style={{ marginTop: 12 }}><DIcon n="alert" size={16} />{err}</div>}
          {claim && (
            <div className="coupon-card">
              <div className="row between"><span className="muted num">{claim.code}</span><StatusBadge s={claim.status} /></div>
              <h3>{t(claim)}</h3>
              <dl className="kv">
                <dt>{T('العميل', 'Customer')}</dt><dd>{claim.name || '—'} {claim.phone && <span dir="ltr" className="muted">· {claim.phone}</span>}</dd>
                <dt>{T('السعر للعميل', 'Customer pays')}</dt><dd><b className="num" style={{ color: 'var(--gold-2)' }}>{money(claim.price)}</b> <s className="muted num">{money(claim.old_price)}</s></dd>
                <dt>{T('تاريخ الحجز', 'Claimed')}</dt><dd>{fmtDate(claim.created_at, lang)}</dd>
                <dt>{T('صلاحية العرض', 'Offer valid until')}</dt><dd>{fmtDate(claim.ends_at, lang)}</dd>
                {claim.redeemed_at && <><dt>{T('تم الاستخدام', 'Redeemed')}</dt><dd>{fmtDate(claim.redeemed_at, lang)}</dd></>}
              </dl>
              {claim.status === 'claimed' && !done && <>
                <Field label={<span className="muted">{T('الفرع', 'Branch')}</span>}><select className="in" value={branch} onChange={e => setBranch(e.target.value)}><option value="">—</option>{branches.map(b => <option key={b.id} value={b.id}>{lang === 'ar' ? b.name_ar : b.name_en || b.name_ar}</option>)}</select></Field>
                <button className="b gold block" style={{ marginTop: 12 }} disabled={!branch && branches.length !== 1} onClick={redeem}><DIcon n="check" size={16} />{T('تأكيد الاستخدام', 'Confirm redemption')}</button>
              </>}
              {done && <div className="alert ok" style={{ marginTop: 12 }}><DIcon n="check" size={16} />{T('تم الاستخدام بنجاح — المبلغ ', 'Redeemed — amount ')}<b className="num">{money(done.gross)}</b>{T(' · عمولة المنصة ', ' · platform fee ')}<b className="num">{money(done.commission)}</b></div>}
              {done && claim?.id && <div style={{ marginTop: 12 }}>
                <Field label={T('فاتورة العميل (اختياري — إحصائية فقط ولا تدخل في العمولة أو الولاء)', 'Customer invoice (optional — statistical only; never enters commission or loyalty)')}><input className="in num" type="number" min="0" value={inv} onChange={e => setInv(e.target.value)} placeholder={T('المبلغ ل.س', 'Amount SYP')} /></Field>
                <button className="b ghost block" style={{ marginTop: 8 }} disabled={!inv} onClick={() => act(() => api('/merchant/invoice-reports', { method: 'POST', body: { claim_id: claim.id, invoice_amount: Number(inv) } }), T('حُفظت الفاتورة الإحصائية', 'Reported invoice saved'))}>{T('حفظ كإحصاء فقط', 'Save as statistics only')}</button>
              </div>}
              {(done || claim.status !== 'claimed') && <button className="b ghost block" style={{ marginTop: 10, color: '#fff' }} onClick={reset}>{T('رمز جديد', 'New code')}</button>}
            </div>
          )}
        </div>
      </Card>
      <Card title={T('سجل الكوبونات', 'Coupon log')} actions={<Seg small value={st} onChange={setSt} items={[['claimed', T('بانتظار الاستخدام', 'Awaiting')], ['redeemed', T('مستخدمة', 'Redeemed')], ['all', T('الكل', 'All')]]} />} pad={false}><div style={{ padding: '0 16px 16px' }}>
        {!list.data ? <Loading /> : <><Table dense rows={rows} rowKey="code" maxHeight={560} onRow={r => { setCode(r.code); setClaim(null); setDone(null); setErr(null) }} empty={T('لا يوجد', 'None')} columns={[
          { key: 'code', label: T('الرمز', 'Code'), render: r => <span className="num">{r.code}</span> },
          { key: 'title_ar', label: T('العرض', 'Offer'), render: r => <small>{t(r)}</small> }, { key: 'name', label: T('العميل', 'Customer'), render: r => r.name || '—' },
          { key: 'status', label: T('الحالة', 'Status'), render: r => <StatusBadge s={r.status} /> },
          { key: 'created_at', label: T('الوقت', 'Time'), render: r => <span className="muted">{ago(r.redeemed_at || r.created_at, lang)}</span> },
        ]} />
        <div className="row between" style={{ marginTop: 10 }}><small className="muted">{T('المعروض', 'Showing')} <b className="num">{nf(rows.length)}</b></small>{hasMore && <button className="b ghost sm" disabled={older.busy} onClick={loadMore}>{older.busy ? T('جارٍ التحميل…', 'Loading…') : T('عرض المزيد', 'Load more')}</button>}</div></>}
      </div></Card>
    </div>
  )
}
