// ───────── Tourism & Entertainment | السياحة والترفيه — its own identity ("Horizon": sand · jade · gold) ─────────
import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useScroll, useTransform } from 'framer-motion'
import { useApp, useLoading, EASE, haptic } from '../ctx'
import { VENDORS, OFFERS, TOUR_CATS, TOUR_SUBS, TOUR_IMG, offersOf, bestOffer, vendorById, descOf, termsOf, PLACE_EXTRA } from '../data'
import { Icon, Img, Stars, HeartButton, IconBtn, Chips, useFmt, Empty, SkList, Sheet, rateText } from '../ui'
import { Media } from '../cards'
import { MiniMap, CouponSheet, VendorOffer } from './Detail'
import { PageBar } from './Sections'
import { api, track, online } from '../api'

const GROUP_IC = { games: 'sparkle', trips: 'compass', activities: 'flame' }
const subName = (key, lang) => { for (const g in TOUR_SUBS) { const s = TOUR_SUBS[g].find(x => x[0] === key); if (s) return lang === 'ar' ? s[1] : s[2] } return '' }
const groupOf = key => TOUR_CATS.some(c => c[0] === key) ? key : Object.keys(TOUR_SUBS).find(g => TOUR_SUBS[g].some(s => s[0] === key)) || 'all'
export const distLabel = (d, t) => d < 1 ? Math.round(d * 1000) + ' ' + t('m') : (d >= 10 ? Math.round(d) : d) + ' ' + t('km')
const tourVendors = () => VENDORS.filter(v => v.type === 'tourism' && bestOffer(v.id)).sort((a, b) => a.dist - b.dist)

// Place card — photo · name · rating · location & distance · % · before/after · short description · view offer
export function PlaceCard({ vendor, ctx = 'tour', wide = false }) {
  const { t, L, lang, openVendor, openOffer } = useApp()
  const fmt = useFmt()
  const o = bestOffer(vendor.id)
  if (!o) return null
  return (
    <motion.article className={'pl-card' + (wide ? ' wide' : '')} whileTap={{ scale: 0.985 }} onClick={() => { haptic(6); openVendor(vendor.id) }}>
      <div className="pl-media">
        <Media ctx={ctx} offer={o} img={vendor.img} r={22} className="pl-img" hi={wide} />
        <span className="pl-pct"><bdi dir="ltr">-{o.pct}%</bdi></span>
        <span className="pl-heart" onClick={e => e.stopPropagation()}><HeartButton id={o.id} glass size={17} /></span>
        <span className="pl-sub"><Icon n={GROUP_IC[vendor.cat] || 'compass'} size={12} sw={2} />{subName(vendor.sub, lang) || ''}</span>
      </div>
      <div className="pl-body">
        <h3 className="clamp1">{L(vendor.name)}</h3>
        <div className="pl-meta">
          <span className="pl-rate"><Icon n="star" size={12} fill="currentColor" sw={0} /> {rateText(vendor.rating, t)}</span>
          <i>·</i><span className="clamp1"><Icon n="pin" size={12} sw={2} /> {L({ ar: vendor.area[0], en: vendor.area[1] })}</span>
          <i>·</i><span className="pl-dist"><bdi dir="ltr">{distLabel(vendor.dist, t)}</bdi></span>
        </div>
        <p className="pl-desc clamp1">{L(o.title)}</p>
        <div className="pl-cut"><i /><span /><i /></div>
        <div className="pl-foot">
          <span className="price price-sm"><b className="now">{fmt(o.price)}</b><s className="was">{fmt(o.old, false)}</s></span>
          <button className="pl-btn" onClick={e => { e.stopPropagation(); haptic(6); openOffer(o.id, ctx, vendor.img) }}>{t('viewOffer')}<Icon n="fwd" size={13} sw={2.4} /></button>
        </div>
      </div>
    </motion.article>
  )
}

// Home band
export function TourismBand() {
  const { t, lang, openSection } = useApp()
  const list = tourVendors()
  if (!list.length) return null
  return (
    <motion.section className="sec tour-band" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.15 }} transition={{ duration: 0.7, ease: EASE }}>
      <div className="sec-head">
        <div>
          <span className="tour-k"><Icon n="compass" size={12} sw={2.2} /> MONARCH · Escape</span>
          <h2>{t('tourism')}</h2>
          <p>{t('tourismSub')}</p>
        </div>
        <button className="see-all" onClick={() => { haptic(5); openSection('tourism') }}>{t('seeAll')}<Icon n="fwd" size={14} sw={2.2} /></button>
      </div>
      <div className="tour-groups pad">
        {TOUR_CATS.slice(1).map(([k, ar, en]) => (
          <motion.button key={k} className="tg" whileTap={{ scale: 0.96 }} onClick={() => { haptic(5); openSection('tourism', k) }}>
            <span className="tg-img"><Img name={TOUR_IMG[k]} className="fill" /></span>
            <span className="tg-t"><Icon n={GROUP_IC[k]} size={14} sw={2} />{lang === 'ar' ? ar : en}</span>
          </motion.button>
        ))}
      </div>
      <div className="hscroll pad gap14 snap">
        {list.map(v => <PlaceCard key={v.id} vendor={v} ctx="home-tour" />)}
      </div>
    </motion.section>
  )
}

// Section page
export function Tourism({ cat: initial = 'all' }) {
  const { t, lang, pop } = useApp()
  const ref = useRef(null)
  const { scrollY } = useScroll({ container: ref })
  const [group, setGroup] = useState(groupOf(initial))
  const [sub, setSub] = useState(TOUR_CATS.some(c => c[0] === initial) ? 'all' : initial)
  const loading = useLoading(650)
  useEffect(() => { track('section_view', { meta: { section: 'tourism' } }) }, [])
  const heroY = useTransform(scrollY, [0, 260], [0, 50])
  const subs = group !== 'all' ? [['all', 'الكل', 'All'], ...(TOUR_SUBS[group] || [])] : null
  const list = tourVendors().filter(v => (group === 'all' || v.cat === group) && (sub === 'all' || v.sub === sub))
  return (
    <motion.div className="scroll t-tour section-page" ref={ref} layoutScroll>
      <PageBar title={t('tourism')} scrollY={scrollY} onBack={pop} tone="tour" />
      <div className="pad">
        <div className="tour-hero">
          <motion.div className="th-par" style={{ y: heroY }}><Img name="t-resort" hi eager className="fill" /></motion.div>
          <span className="th-shade" />
          <div className="th-copy">
            <span className="sp-kicker light"><Icon n="compass" size={14} sw={2} /> MONARCH · Escape</span>
            <h1>{t('tourism')}</h1>
            <p>{t('tourismSub')}</p>
          </div>
        </div>
      </div>
      <div className="sticky-chips">
        <Chips items={TOUR_CATS} value={group} onChange={k => { setGroup(k); setSub('all') }} lid="tour-chip" variant="tour" />
        <AnimatePresence initial={false}>
          {subs && (
            <motion.div key={group} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }} style={{ overflow: 'hidden' }}>
              <div className="chips hscroll tour-subs">
                {subs.map(([k, ar, en]) => (
                  <button key={k} className={'chip outline sm' + (sub === k ? ' on solid' : '')} onClick={() => { haptic(4); setSub(k) }}>{lang === 'ar' ? ar : en}</button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      {loading ? <SkList n={2} h={300} /> : (
        <motion.div className="pad col gap16 list-pad" layout>
          <AnimatePresence mode="popLayout">
            {list.map((v, i) => (
              <motion.div key={v.id} layout initial={{ opacity: 0, y: 26 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 5) * 0.06, duration: 0.55, ease: EASE } }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.2 } }}>
                <PlaceCard vendor={v} ctx="tour" wide />
              </motion.div>
            ))}
          </AnimatePresence>
          {!list.length && <Empty icon="compass" title={t('noneYet')} sub={t('tourEmpty')} />}
        </motion.div>
      )}
    </motion.div>
  )
}

// Reviews (read from DB + write)
export function ReviewsBlock({ vendor }) {
  const { t, L } = useApp()
  const [list, setList] = useState(null)
  const [open, setOpen] = useState(false)
  const [rating, setRating] = useState(5)
  const [text, setText] = useState('')
  const [sent, setSent] = useState(false)
  const [revErr, setRevErr] = useState(null)
  useEffect(() => { if (online.ok) api.reviews(vendor.id).then(setList).catch(() => setList([])) }, [vendor.id, sent])
  return (
    <div className="d-block">
      <h3><Icon n="star" size={18} sw={1.9} /> {t('reviewsTitle')} <span className="muted rv-count"><Stars value={vendor.rating} count={vendor.reviews} small /></span></h3>
      {list && list.slice(0, 3).map(r => (
        <div key={r.id} className="rv">
          <div className="rv-h"><b>{r.name || t('guest')}</b><span className="rv-stars">{'★'.repeat(r.rating)}<i>{'★'.repeat(5 - r.rating)}</i></span></div>
          {r.text && <p>{r.text}</p>}
          {r.reply && <div className="rv-reply"><small>{L(vendor.name)}</small>{r.reply}</div>}
        </div>
      ))}
      {online.ok && <button className="btn btn-soft sm" onClick={() => setOpen(true)}><Icon n="chat" size={15} sw={2} />{t('writeReview')}</button>}
      <Sheet open={open} onClose={() => setOpen(false)} title={t('writeReview')}>
        {sent ? <Empty icon="check" title={t('thanksReview')} /> : <>
          <div className="rate-pick">{[1, 2, 3, 4, 5].map(n => <button key={n} className={n <= rating ? 'on' : ''} onClick={() => { setRating(n); haptic(4) }} aria-label={n + ' stars'}>★</button>)}</div>
          <textarea className="m-field" rows={4} value={text} onChange={e => setText(e.target.value)} placeholder={t('reviewPh')} />
          {revErr && <p className="m-msg bad">{t(revErr === 'not_eligible' ? 'errReviewEligible' : revErr === 'too_many' ? 'errTooMany' : 'errGeneric')}</p>}
          <button className="btn btn-primary block" onClick={() => { setRevErr(null); api.review(vendor.id, rating, text).then(() => { setSent(true); haptic([8, 30, 8]) }).catch(e => setRevErr(e.message)) }}>{t('send')}</button>
        </>}
      </Sheet>
    </div>
  )
}

// Place details — gallery · intro video · description · services · prices/offers · hours · address & map · phone · terms · get offer
export function PlacePage({ id }) {
  const { t, L, lang, pop, redeem } = useApp()
  const fmt = useFmt()
  const vd = vendorById[id]
  const ref = useRef(null)
  const { scrollY } = useScroll({ container: ref })
  const y = useTransform(scrollY, [0, 300], [0, 110])
  const s = useTransform(scrollY, [-150, 0], [1.3, 1])
  const barBg = useTransform(scrollY, [180, 240], [0, 1])
  const [slide, setSlide] = useState(0)
  const [coupon, setCoupon] = useState(false)
  useEffect(() => { track('vendor_view', { vendor: id }) }, [id])
  const offers = offersOf(id).sort((a, b) => b.pct - a.pct)
  const best = offers[0]
  const gallery = vd.gallery && vd.gallery.length ? vd.gallery : [vd.img]
  const extra = PLACE_EXTRA[vd.id] || {}
  const services = vd.services && vd.services.length ? vd.services.map(x => L(x)) : (extra.services || []).map(x => x[lang === 'ar' ? 0 : 1])
  const phone = vd.phone || extra.phone || ''
  const desc = vd.desc ? L(vd.desc) : best ? descOf(best, lang) : L(vd.tagline)
  const maps = vd.lat ? `https://www.google.com/maps/search/?api=1&query=${vd.lat},${vd.lng}` : null
  const onGallery = e => { const i = Math.round(Math.abs(e.currentTarget.scrollLeft) / e.currentTarget.clientWidth); if (i !== slide) setSlide(i) }
  return (
    <div className="detail vendor t-tour place">
      <div className="detail-bg" />
      <div className="detail-top">
        <motion.div className="detail-top-bg" style={{ opacity: barBg }} />
        <IconBtn n="back" glass onClick={pop} label={t('back')} />
        <motion.h4 style={{ opacity: barBg }}>{L(vd.name)}</motion.h4>
        <div className="row gap8">
          <IconBtn n="share" glass label={t('share')} onClick={() => { haptic(6); track('share', { vendor: id }); try { navigator.share?.({ title: 'MONARCH', text: L(vd.name) })?.catch(() => { }) } catch { } }} />
          {best && <HeartButton id={best.id} glass size={19} />}
        </div>
      </div>
      <motion.div className="scroll detail-scroll" ref={ref} layoutScroll>
        <div className="v-hero pl-hero">
          <motion.div className="dh-par" style={{ y, scale: s }}>
            <div className="gallery" onScroll={onGallery}>
              {gallery.map((g, i) => <Img key={g + i} name={g} hi className="g-item" eager={i === 0} />)}
            </div>
          </motion.div>
          <div className="dh-shade" />
          {gallery.length > 1 && <div className="g-dots">{gallery.map((_, i) => <motion.i key={i} animate={{ width: i === slide ? 18 : 6, opacity: i === slide ? 1 : 0.55 }} />)}</div>}
        </div>
        <div className="v-body pl-body2">
          <span className="sp-kicker"><Icon n={GROUP_IC[vd.cat] || 'compass'} size={13} sw={2} /> {TOUR_CATS.find(c => c[0] === vd.cat)?.[lang === 'ar' ? 1 : 2]} · {subName(vd.sub, lang)}</span>
          <h1 className="pl-name">{L(vd.name)}</h1>
          <p className="v-tag">{L(vd.tagline)}</p>
          <div className="pl-chips">
            <span><Icon n="star" size={14} fill="currentColor" sw={0} className="gold" /> {rateText(vd.rating, t)} {vd.reviews > 0 && <small>({vd.reviews.toLocaleString('en-US')})</small>}</span>
            <span><Icon n="pin" size={14} sw={2} /> {L({ ar: vd.area[0], en: vd.area[1] })}</span>
            <span><Icon n="nav" size={14} sw={2} /> <bdi dir="ltr">{distLabel(vd.dist, t)}</bdi></span>
          </div>

          {vd.video && (
            <div className="d-block">
              <h3><Icon n="sparkle" size={18} sw={1.9} /> {t('introVideo')}</h3>
              <video className="pl-video" src={vd.video} controls playsInline preload="metadata" poster={undefined} />
            </div>
          )}

          <div className="d-block">
            <h3><Icon n="info" size={18} sw={1.9} /> {t('description')}</h3>
            <p className="d-text">{desc}</p>
          </div>

          {services.length > 0 && (
            <div className="d-block">
              <h3><Icon n="check" size={18} sw={1.9} /> {t('services')}</h3>
              <div className="pl-services">{services.map((x, i) => <motion.span key={i} initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.05 }}><Icon n="check" size={13} sw={2.6} />{x}</motion.span>)}</div>
            </div>
          )}

          <div className="d-block">
            <h3><Icon n="tag" size={18} sw={1.9} /> {t('pricesOffers')}</h3>
            <div className="col gap12">{offers.map(o => <VendorOffer key={o.id} offer={o} />)}</div>
          </div>

          <div className="d-block">
            <h3><Icon n="pin" size={18} sw={1.9} /> {t('addressMap')}</h3>
            <MiniMap label={L(vd.name)} />
            <div className="info-list">
              <div><Icon n="pin" size={18} /><span>{vd.address ? L(vd.address) : L({ ar: vd.area[0], en: vd.area[1] })}</span></div>
              <div><Icon n="clock" size={18} /><span>{t('hours')}: <bdi className="ltr">{vd.hours}</bdi></span></div>
              {phone && <a href={'tel:' + phone.replace(/\s/g, '')}><Icon n="phone" size={18} /><span dir="ltr">{phone}</span></a>}
            </div>
            <div className="row gap8 pl-actions">
              {phone && <a className="btn btn-soft sm" href={'tel:' + phone.replace(/\s/g, '')}><Icon n="phone" size={15} sw={2} />{t('call')}</a>}
              {maps && <a className="btn btn-soft sm" href={maps} target="_blank" rel="noopener noreferrer"><Icon n="nav" size={15} sw={2} />{t('openMaps')}</a>}
            </div>
          </div>

          {best && (
            <div className="d-block">
              <h3><Icon n="shield" size={18} sw={1.9} /> {t('terms')}</h3>
              <ul className="terms">{termsOf(best, lang).map((x, i) => <li key={i}><span className="tick"><Icon n="check" size={12} sw={3} /></span>{x}</li>)}</ul>
            </div>
          )}

          <ReviewsBlock vendor={vd} />
          <div style={{ height: 120 }} />
        </div>
      </motion.div>
      {best && (
        <motion.div className="cta-bar" initial={{ y: 120 }} animate={{ y: 0, transition: { delay: 0.3, type: 'spring', stiffness: 300, damping: 30 } }}>
          <div className="cta-price"><small>{t('from')} <bdi dir="ltr">-{best.pct}%</bdi></small><b>{fmt(best.price)}</b></div>
          <motion.button className="btn btn-primary pulse cta-btn" whileTap={{ scale: 0.95 }} onClick={() => { haptic([10, 40, 18]); redeem(best.id); setCoupon(true) }}>
            <Icon n="gift" size={18} sw={2} />{t('getOffer')}
          </motion.button>
        </motion.div>
      )}
      <CouponSheet offer={best} open={coupon} onClose={() => setCoupon(false)} />
    </div>
  )
}
