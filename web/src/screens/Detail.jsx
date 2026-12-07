import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useScroll, useTransform, animate } from 'framer-motion'
import { useApp, EASE, MORPH, haptic } from '../ctx'
import { offerById, vendorById, offersOf, descOf, termsOf } from '../data'
import { track, online } from '../api'
import { Icon, Img, Stars, HeartButton, VendorLogo, CountdownBlocks, CountUp, IconBtn, Sheet, QR, useFmt, Badge, rateText, openState } from '../ui'
import { lidOf, RowCard, OfferCard, Media } from '../cards'

// Stylised branch map (inline SVG — no network)
export function MiniMap({ label }) {
  return (
    <div className="mini-map">
      <svg viewBox="0 0 340 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <rect width="340" height="150" className="mm-bg" />
        <path d="M-10 110 C60 90 110 130 180 100 S300 60 350 80" className="mm-river" />
        <g className="mm-road">
          <path d="M0 40 H340M0 78 H340M60 0 V150M150 0 V150M250 0 V150M0 140 L120 0M200 150 L340 20" />
        </g>
        <g className="mm-block">
          <rect x="70" y="10" width="70" height="22" rx="5" /><rect x="160" y="48" width="80" height="22" rx="5" /><rect x="262" y="86" width="70" height="40" rx="6" />
          <rect x="8" y="86" width="44" height="40" rx="6" /><rect x="160" y="10" width="40" height="22" rx="5" />
        </g>
        <circle cx="200" cy="76" r="34" className="mm-pulse" />
      </svg>
      <motion.div className="mm-pin" initial={{ y: -20, opacity: 0 }} whileInView={{ y: 0, opacity: 1 }} viewport={{ once: true }} transition={{ type: 'spring', stiffness: 380, damping: 14 }}>
        <Icon n="pin" size={22} sw={2} fill="currentColor" />
      </motion.div>
      {label && <span className="mm-label">{label}</span>}
    </div>
  )
}

export const toneOf = type => ({ restaurant: 't-rest', cafe: 't-cafe', tourism: 't-tour' })[type] || 't-prod'
const telOf = vd => (vd.phone || '').replace(/\s/g, '')
const mapsOf = vd => vd.lat != null ? `https://www.google.com/maps/search/?api=1&query=${vd.lat},${vd.lng}` : null

function SavingsRing({ pct }) {
  const r = 30, c = 2 * Math.PI * r
  return (
    <div className="ring">
      <svg width="76" height="76" viewBox="0 0 76 76">
        <circle cx="38" cy="38" r={r} className="ring-bg" />
        <motion.circle cx="38" cy="38" r={r} className="ring-fg" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} whileInView={{ strokeDashoffset: c * (1 - pct / 100) }} viewport={{ once: true }}
          transition={{ duration: 1.3, ease: EASE, delay: 0.35 }} />
      </svg>
      <b><CountUp to={pct} />%</b>
    </div>
  )
}

export function CouponSheet({ offer, open, onClose }) {
  const { t, L, lang, claims } = useApp()
  const vd = offer && vendorById[offer.v]
  const cl = offer && claims[offer.id]
  const code = !offer ? '' : cl?.code ? cl.code : online.ok ? '' : `MON-${Math.round(offer.id.charCodeAt(1) * 137 + offer.price / 100).toString(36).toUpperCase().slice(0, 4)}-${offer.id.toUpperCase()}`
  const err = cl?.error
  const until = offer ? new Date(cl?.expires || offer.expires).toLocaleDateString(lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
  return (
    <Sheet open={open} onClose={onClose}>
      {offer && (
        <div className="coupon">
          <motion.div className="coupon-burst" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300, damping: 16, delay: 0.1 }}>
            <Icon n="check" size={26} sw={2.6} />
          </motion.div>
          {[...Array(10)].map((_, i) => (
            <motion.i key={i} className="confetti" style={{ background: i % 3 ? '#D6B46A' : '#6C2BD9', insetInlineStart: `${8 + i * 9}%` }}
              initial={{ y: 0, opacity: 0, rotate: 0 }} animate={{ y: [0, -60 - (i % 4) * 14, 30], opacity: [0, 1, 0], rotate: 200 + i * 30 }} transition={{ duration: 1.4, delay: 0.15 + i * 0.03, ease: 'easeOut' }} />
          ))}
          <h3>{err ? t('claimFail') : t('couponTitle')}</h3>
          <p className="muted">{err ? t(err === 'sold_out' ? 'soldOut' : 'unavailable') : t('couponSub')}</p>
          <motion.div className="ticket" initial={{ y: 30, opacity: 0, rotateX: 25 }} animate={{ y: 0, opacity: 1, rotateX: 0 }} transition={{ delay: 0.2, duration: 0.7, ease: EASE }}>
            <div className="ticket-top">
              <VendorLogo vendor={vd} size={38} />
              <div><b>{L(vd.name)}</b><span className="clamp1">{L(offer.title)}</span></div>
              <span className="badge badge-gold" dir="ltr">-{offer.pct}%</span>
            </div>
            <div className="ticket-cut"><i /><span /><i /></div>
            <div className={'ticket-qr' + (code ? '' : ' wait')}><QR seed={code || 'monarch'} /></div>
            <div className="ticket-code"><small>{t('couponCode')}</small><b className="mono">{code || (err ? '—' : <span className="code-wait">MON-····-····</span>)}</b></div>
            <div className="ticket-until"><Icon n="clock" size={14} sw={2} /> {t('validUntil')} {until}</div>
          </motion.div>
          <button className="btn btn-primary block" onClick={onClose}>{t('done')}</button>
        </div>
      )}
    </Sheet>
  )
}

// ────────────────────────── Offer details (morph target) ──────────────────────────
export function OfferDetail({ id, ctx, img, closing }) {
  const { t, L, lang, pop, openVendor, redeem } = useApp()
  const fmt = useFmt()
  const offer = offerById[id]
  const vd = vendorById[offer.v]
  const ref = useRef(null)
  const { scrollY } = useScroll({ container: ref })
  const imgY = useTransform(scrollY, [0, 380], [0, 120])
  const imgS = useTransform(scrollY, [-120, 0], [1.25, 1])
  const barBg = useTransform(scrollY, [220, 300], [0, 1])
  const [slide, setSlide] = useState(0)
  const [coupon, setCoupon] = useState(false)
  const gallery = [img || offer.gallery[0], ...offer.gallery.filter(g => g !== (img || offer.gallery[0]))]
  const more = offersOf(offer.v).filter(o => o.id !== offer.id)
  const tone = toneOf(offer.type)
  const back = () => {
    if (ref.current && ref.current.scrollTop > 0) {
      animate(ref.current.scrollTop, 0, { duration: 0.25, ease: EASE, onUpdate: v => ref.current && (ref.current.scrollTop = v), onComplete: pop })
    } else pop()
  }
  const onGallery = e => {
    const el = e.currentTarget
    const i = Math.round(Math.abs(el.scrollLeft) / el.clientWidth)
    if (i !== slide) setSlide(i)
  }
  return (
    <div className={'detail ' + tone}>
      <motion.div className="detail-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.3, delay: 0.05 } }} transition={{ duration: 0.25 }} />
      <motion.div className="detail-top" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.3 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
        <motion.div className="detail-top-bg" style={{ opacity: barBg }} />
        <IconBtn n="back" glass onClick={back} label={t('back')} />
        <motion.h4 style={{ opacity: barBg }} className="clamp1">{L(offer.title)}</motion.h4>
        <div className="row gap8">
          <IconBtn n="share" glass label={t('share')} onClick={() => { haptic(6); track('share', { offer: offer.id }); try { navigator.share?.({ title: 'MONARCH', text: L(offer.title) })?.catch(() => { }) } catch { } }} />
          <HeartButton id={offer.id} glass size={19} />
        </div>
      </motion.div>

      <motion.div className="scroll detail-scroll" ref={ref} layoutScroll>
        <motion.div layoutId={lidOf(ctx, offer.id)} className="detail-hero" style={{ borderRadius: 0 }} transition={MORPH}>
          <motion.div className="dh-par" style={{ y: imgY, scale: imgS }}>
            <div className="gallery" onScroll={onGallery}>
              {gallery.map((g, i) => <Img key={g + i} name={g} hi className="g-item" eager={i === 0} />)}
            </div>
          </motion.div>
          <div className="dh-shade" />
          {gallery.length > 1 && (
            <div className="g-dots">{gallery.map((_, i) => <motion.i key={i} animate={{ width: i === slide ? 18 : 6, opacity: i === slide ? 1 : 0.55 }} />)}</div>
          )}
        </motion.div>

        <motion.div className="detail-body"
          initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.16, duration: 0.6, ease: EASE } }}
          exit={{ opacity: 0, y: 40, transition: { duration: 0.18 } }}>
          <button className="vendor-row" onClick={() => { haptic(6); openVendor(vd.id) }}>
            <VendorLogo vendor={vd} size={44} />
            <div className="vr-t"><b>{L(vd.name)}</b><span><Stars value={vd.rating} count={vd.reviews} small /></span></div>
            <Icon n="fwd" size={18} />
          </button>
          <h1 className="d-title">{L(offer.title)}</h1>
          <div className="d-sub">
            <span><Icon n="ticket" size={15} sw={1.9} /> {t('sold')} {offer.sold.toLocaleString('en-US')} {t('people')}</span>
            <span><Icon n="pin" size={15} sw={1.9} /> {vd.dist} {t('km')}</span>
            {offer.left != null && <span className="d-left"><Icon n="flame" size={15} sw={1.9} /> {t('leftN').replace('{n}', offer.left)}</span>}
          </div>

          <div className="price-card">
            <div className="pc-col">
              <span className="pc-l">{t('originalPrice')}</span>
              <s className="pc-was">{fmt(offer.old)}</s>
              <span className="pc-l" style={{ marginTop: 10 }}>{t('afterDiscount')}</span>
              <b className="pc-now"><CountUp to={offer.price} duration={1} /> <small>{t('currency')}</small></b>
            </div>
            <div className="pc-save">
              <SavingsRing pct={offer.pct} />
              <span className="pc-l">{t('youSave')}</span>
              <b className="pc-amt">{fmt(offer.old - offer.price)}</b>
            </div>
          </div>

          <div className="d-block">
            <h3><Icon n="clock" size={18} sw={1.9} /> {t('expiresIn')}</h3>
            <CountdownBlocks expires={offer.expires} />
          </div>

          <div className="d-block">
            <h3><Icon n="info" size={18} sw={1.9} /> {t('description')}</h3>
            <p className="d-text">{descOf(offer, lang)}</p>
          </div>

          <div className="d-block">
            <h3><Icon n="shield" size={18} sw={1.9} /> {t('terms')}</h3>
            <ul className="terms">
              {termsOf(offer, lang).map((x, i) => (
                <motion.li key={i} initial={{ opacity: 0, x: lang === 'ar' ? 14 : -14 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06 }}>
                  <span className="tick"><Icon n="check" size={12} sw={3} /></span>{x}
                </motion.li>
              ))}
            </ul>
          </div>

          <div className="d-block">
            <h3><Icon n="pin" size={18} sw={1.9} /> {t('branch')}</h3>
            <MiniMap label={L(vd.name)} />
            <div className="branch-row">
              <div><b>{L({ ar: vd.area[0], en: vd.area[1] })}{vd.city !== 'all' ? '' : ''}</b><span className="muted"><bdi className="ltr">{vd.hours}</bdi> · {vd.dist} {t('km')}</span></div>
              <div className="row gap8">
                {telOf(vd) && <a className="btn btn-soft sm" href={'tel:' + telOf(vd)} onClick={() => track('call', { vendor: vd.id })}><Icon n="phone" size={15} sw={2} />{t('call')}</a>}
                <a className="btn btn-soft sm" href={mapsOf(vd) || '#'} target="_blank" rel="noopener noreferrer" onClick={() => track('directions', { vendor: vd.id })}><Icon n="nav" size={15} sw={2} />{t('directions')}</a>
              </div>
            </div>
          </div>

          {more.length > 0 && (
            <div className="d-block">
              <h3><Icon n="tag" size={18} sw={1.9} /> {L({ ar: 'المزيد من ' + vd.name.ar, en: 'More from ' + vd.name.en })}</h3>
              <div className="col gap12">{more.map(o => <RowCard key={o.id} offer={o} ctx={'more-' + offer.id} showVendor={false} showDist={false} />)}</div>
            </div>
          )}
          <div style={{ height: 120 }} />
        </motion.div>
      </motion.div>

      <motion.div className="cta-bar" initial={{ y: 120 }} animate={{ y: 0, transition: { delay: 0.28, type: 'spring', stiffness: 300, damping: 30 } }} exit={{ y: 120, transition: { duration: 0.2 } }}>
        <div className="cta-price"><small>{t('afterDiscount')}</small><b>{fmt(offer.price)}</b></div>
        <motion.button className="btn btn-primary pulse cta-btn" whileTap={{ scale: 0.95 }} onClick={() => { haptic([10, 40, 18]); redeem(offer.id); setCoupon(true) }}>
          <Icon n="gift" size={18} sw={2} />{t('getOffer')}
        </motion.button>
      </motion.div>
      <CouponSheet offer={offer} open={coupon} onClose={() => setCoupon(false)} />
    </div>
  )
}

// ────────────────────────── Vendor page ──────────────────────────
export function VendorPage({ id }) {
  const { t, L, pop, catName } = useApp()
  const vd = vendorById[id]
  const ref = useRef(null)
  const { scrollY } = useScroll({ container: ref })
  const y = useTransform(scrollY, [0, 300], [0, 110])
  const s = useTransform(scrollY, [-150, 0], [1.3, 1])
  const barBg = useTransform(scrollY, [180, 240], [0, 1])
  const [tab, setTab] = useState('offers')
  const offers = offersOf(id)
  const tone = toneOf(vd.type)
  useEffect(() => { track('vendor_view', { vendor: id }) }, [id])
  const cover = vd.gallery[0] || vd.img
  return (
    <div className={'detail vendor ' + tone}>
      <div className="detail-bg" />
      <div className="detail-top">
        <motion.div className="detail-top-bg" style={{ opacity: barBg }} />
        <IconBtn n="back" glass onClick={pop} label={t('back')} />
        <motion.h4 style={{ opacity: barBg }}>{L(vd.name)}</motion.h4>
        <div className="row gap8"><IconBtn n="share" glass label={t('share')} onClick={() => { haptic(6); track('share', { vendor: vd.id }); try { navigator.share?.({ title: 'MONARCH', text: L(vd.name) })?.catch(() => { }) } catch { } }} />{offers[0] && <HeartButton id={offers[0].id} glass size={19} />}</div>
      </div>
      <motion.div className="scroll detail-scroll" ref={ref} layoutScroll>
        <div className="v-hero">
          <motion.div className="dh-par" style={{ y, scale: s }}><Img name={cover} hi className="fill" eager /></motion.div>
          <div className="dh-shade" />
        </div>
        <div className="v-body">
          <motion.div className="v-logo" initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.25, type: 'spring', stiffness: 300, damping: 18 }}>
            <VendorLogo vendor={vd} size={72} />
          </motion.div>
          <h1 className="v-name">{L(vd.name)}</h1>
          <p className="v-tag">{L(vd.tagline)}</p>
          <div className="v-stats">
            <div><b><Icon n="star" size={15} fill="currentColor" sw={0} className="gold" /> {rateText(vd.rating, t)}</b><span>{vd.reviews.toLocaleString('en-US')} {t('reviews')}</span></div>
            <div><b>{offers.length}</b><span>{t('offersCount')}</span></div>
            <div><b>{vd.dist} {t('km')}</b><span>{L({ ar: vd.area[0], en: vd.area[1] })}</span></div>
          </div>
          <div className={'v-open' + (openState(vd.hours) === 'closed' ? ' closed' : '')}>{openState(vd.hours) && <><i />{t(openState(vd.hours) === 'open' ? 'openNow' : 'closedNow')} · </>}<bdi className="ltr">{vd.hours}</bdi> <span>·</span> {catName(vd.type, vd.cat)}</div>

          <div className="tabs">
            {[['offers', t('allOffers')], ['about', t('about')]].map(([k, l]) => (
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
                {l}{tab === k && <motion.i layoutId={'vtab-' + id} transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
              </button>
            ))}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            {tab === 'offers' ? (
              <motion.div key="o" className="col gap14" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>
                {offers.map((o, i) => (
                  <motion.div key={o.id} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 + i * 0.08, duration: 0.5, ease: EASE }}>
                    <VendorOffer offer={o} />
                  </motion.div>
                ))}
              </motion.div>
            ) : (
              <motion.div key="a" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}>
                <MiniMap label={L(vd.name)} />
                <div className="info-list">
                  <div><Icon n="pin" size={18} /><span>{vd.address && L(vd.address) ? L(vd.address) : L({ ar: vd.area[0], en: vd.area[1] })}</span></div>
                  <div><Icon n="clock" size={18} /><span>{t('hours')}: <bdi className="ltr">{vd.hours}</bdi></span></div>
                  {telOf(vd) && <a href={'tel:' + telOf(vd)}><Icon n="phone" size={18} /><span dir="ltr">{vd.phone}</span></a>}
                  {vd.desc && <div><Icon n="info" size={18} /><span>{L(vd.desc)}</span></div>}
                  {(vd.branches || []).length > 1 && vd.branches.map(b => <div key={b.id}><Icon n="pin" size={18} /><span>{L(b.name)}{b.area ? ' · ' + L({ ar: b.area[0], en: b.area[1] }) : ''}{b.hours ? <> · <bdi className="ltr">{b.hours}</bdi></> : null}</span></div>)}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div style={{ height: 40 }} />
        </div>
      </motion.div>
    </div>
  )
}

export function VendorOffer({ offer }) {
  const { L, t, openOffer } = useApp()
  const fmt = useFmt()
  const ctx = 'vend'
  return (
    <motion.article className="vo-card" whileTap={{ scale: 0.98 }} onClick={() => { haptic(6); openOffer(offer.id, ctx) }}>
      <Media ctx={ctx} offer={offer} r={20} className="vo-media" />
      <div className="vo-body">
        <div className="row between"><Badge pct={offer.pct} variant="purple" /><span className="vo-left"><Icon n="clock" size={12} sw={2} /> {offer.endsIn > 48 ? Math.round(offer.endsIn / 24) + ' ' + t('d') : offer.endsIn + ' ' + t('h')}</span></div>
        <h3 className="clamp2">{L(offer.title)}</h3>
        <div className="row between end">
          <span className="price price-sm"><b className="now">{fmt(offer.price)}</b><s className="was">{fmt(offer.old, false)}</s></span>
          <span className="vo-go"><Icon n="fwd" size={16} sw={2.2} /></span>
        </div>
      </div>
    </motion.article>
  )
}
