import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence, useScroll, useTransform } from 'framer-motion'
import { useApp, useLoading, EASE, haptic } from '../ctx'
import { OFFERS, VENDORS, offerById, vendorById, bestOffer, BANNERS, SETTINGS, sectionOrder } from '../data'
import { pathOf, node, children, searchGeo, govBySlug, LEVEL_KEYS } from '../location'
import { track } from '../api'
import { TourismBand } from './Tourism'
import { Icon, Img, Crown, Wordmark, SectionHead, Sk, SkCardRow, Sheet, IconBtn, stagger, rise, Empty } from '../ui'
import { ExclusiveCard, OfferCard, CafeMini, ProductCard, RowCard, Media } from '../cards'

const HERO = [
  { id: 'o13', img: 'hero-dining' },
  { id: 'p1', img: 'hero-perfume' },
  { id: 'o22', img: 'hero-coffee' },
]
// Hero slides = offers flagged "featured on home" by the admin (approved slides keep their art direction & copy)
function heroSlides(t, L) {
  const base = HERO.map((h, k) => ({ ...h, copy: t('heroes')[k] })).filter(h => offerById[h.id] && (!offerById[h.id].tags.includes || offerById[h.id].tags.includes('featured') || !OFFERS.some(o => o.tags.includes('featured'))))
  const extra = OFFERS.filter(o => o.tags.includes('featured') && !HERO.some(h => h.id === o.id)).map(o => {
    const v = vendorById[o.v]
    return { id: o.id, img: o.img, copy: { k: L(v.name), t: L(o.title), s: `-${o.pct}% · ${L(v.tagline)}`, cta: t('getOffer') } }
  })
  const all = [...base, ...extra]
  return all.length ? all : OFFERS.slice(0, 1).map(o => ({ id: o.id, img: o.img, copy: { k: 'MONARCH', t: L(o.title), s: '', cta: t('getOffer') } }))
}

export function useCityLabel() {
  const { city, area, locId, lang } = useApp()
  const p = pathOf(locId)
  const gov = p[0] || govBySlug(city)
  const leaf = p.length > 1 ? p[p.length - 1] : null
  return { city: gov ? (lang === 'ar' ? gov[3] : gov[4]) : '', area: leaf ? (lang === 'ar' ? leaf[3] : leaf[4]) : (area ? area[lang === 'ar' ? 0 : 1] : '') }
}

// 4-step location picker: governorate → district (منطقة) → subdistrict (ناحية) → city / town / village — searchable
export function LocationSheet({ open, onClose }) {
  const { locId, setLoc, t, lang } = useApp()
  const [trail, setTrail] = useState([])   // chosen ids from governorate downwards
  const [q, setQ] = useState('')
  useEffect(() => { if (open) { setTrail(pathOf(locId).map(g => g[0])); setQ('') } }, [open])
  const nm = g => (lang === 'ar' ? g[3] : g[4])
  const last = trail[trail.length - 1]
  const lastNode = last ? node(last) : null
  const level = trail.length                       // which level we are choosing now
  const atLeaf = lastNode && (lastNode[2] === 3 || children(last).length === 0)
  const listParent = atLeaf ? (trail[trail.length - 2] || 0) : (last || 0)
  const options = children(listParent).filter(g => g[2] > 0)
  const govs = children(0)
  const results = q ? searchGeo(q) : null
  const choose = g => { haptic(5); setQ(''); setTrail(pathOf(g[0]).map(x => x[0])) }
  const confirm = () => {
    const leaf = node(last); if (!leaf) return
    const gov = pathOf(last)[0]
    setLoc(gov[7] || 'g' + gov[0], [leaf[3], leaf[4]], leaf[0]); haptic(10); onClose()
  }
  const stepLabel = t(['chooseGov', 'chooseDist', 'chooseSub', 'chooseLoc'][Math.min(atLeaf ? (lastNode ? lastNode[2] : 0) : level, 3)])
  return (
    <Sheet open={open} onClose={onClose} title={t('yourLocation')} tall>
      <div className="search-input loc-search">
        <Icon n="search" size={18} sw={1.9} />
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('locSearch')} aria-label={t('locSearch')} />
        {q && <button onClick={() => setQ('')} aria-label="clear"><Icon n="x" size={16} sw={2} /></button>}
      </div>
      {results ? (
        <div className="area-list loc-results">
          {results.length ? results.map(g => (
            <button key={g[0]} className="area-item" onClick={() => choose(g)}>
              <Icon n="pin" size={18} />
              <span className="loc-r"><b>{nm(g)}</b><small>{pathOf(g[1]).map(nm).join(' › ')}</small></span>
              <span className="loc-lv">{t(LEVEL_KEYS[g[2]])}</span>
            </button>
          )) : <p className="loc-empty">{t('noResults')}</p>}
        </div>
      ) : (
        <>
          <p className="sheet-label">{t('chooseGov')}</p>
          <div className="chips wrap">
            {govs.map(x => (
              <button key={x[0]} className={'chip outline' + (trail[0] === x[0] ? ' on solid' : '')} onClick={() => { haptic(5); setTrail([x[0]]) }}>{nm(x)}</button>
            ))}
          </div>
          {trail.length > 1 && (
            <div className="loc-trail">
              {trail.slice(1).map((id, i) => (
                <button key={id} className="loc-crumb" onClick={() => setTrail(trail.slice(0, i + 1))}>
                  <small>{t(LEVEL_KEYS[i + 1])}</small><b>{nm(node(id))}</b>
                </button>
              ))}
            </div>
          )}
          {options.length > 0 && <>
            <p className="sheet-label">{stepLabel}<span className="loc-count">{options.length}</span></p>
            <div className="area-list">
              {options.map(g => {
                const on = trail.includes(g[0])
                const n = children(g[0]).length
                return (
                  <button key={g[0]} className={'area-item' + (on ? ' on' : '')} onClick={() => { haptic(5); setTrail([...pathOf(g[0]).map(x => x[0])]) }}>
                    <Icon n="pin" size={18} /><span>{nm(g)}</span>
                    {n > 0 ? <span className="loc-n">{n}<Icon n="fwd" size={14} sw={2} /></span>
                      : <span className="radio">{on && <motion.i layoutId="area-dot" />}</span>}
                  </button>
                )
              })}
            </div>
          </>}
        </>
      )}
      <div className="loc-foot">
        <button className="btn btn-primary block" disabled={!atLeaf} onClick={confirm}>
          {atLeaf ? <>{t('confirm')} · {nm(lastNode)}</> : stepLabel}
        </button>
      </div>
    </Sheet>
  )
}

function SearchBar({ onClick }) {
  const { t } = useApp()
  const ph = t('searchPh')
  const [i, setI] = useState(0)
  useEffect(() => { const id = setInterval(() => setI(x => (x + 1) % ph.length), 2800); return () => clearInterval(id) }, [ph.length])
  return (
    <motion.button className="searchbar" onClick={onClick} whileTap={{ scale: 0.985 }}>
      <Icon n="search" size={20} sw={1.9} />
      <span className="ph-wrap">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span key={i + ph[0]} className="ph" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -14, opacity: 0 }} transition={{ duration: 0.35, ease: EASE }}>{ph[i]}</motion.span>
        </AnimatePresence>
      </span>
      <span className="sb-filter"><Icon n="sliders" size={18} sw={1.9} /></span>
    </motion.button>
  )
}

// empty catalogue (e.g. a fresh production DB): no hero instead of a crash
function Hero(props) {
  const { t, L } = useApp()
  return heroSlides(t, L).length ? <HeroInner {...props} /> : null
}
function HeroInner({ scrollY }) {
  const { t, L, lang } = useApp()
  const SL = heroSlides(t, L)
  const [i0, setI] = useState(0)
  const i = i0 % SL.length
  const [paused, setPaused] = useState(false)
  const y = useTransform(scrollY, [0, 300], [0, 70])
  const op = useTransform(scrollY, [0, 260], [1, 0.4])
  useEffect(() => {
    if (paused) return
    const id = setTimeout(() => setI(x => (x + 1) % SL.length), 5200)
    return () => clearTimeout(id)
  }, [i, paused])
  const slide = SL[i]
  const offer = offerById[slide.id]
  const copy = slide.copy
  const { openOffer } = useApp()
  return (
    <div className="hero">
      <motion.div className="hero-frame" style={{ y, opacity: op }}
        drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={0.18}
        onDragStart={() => setPaused(true)}
        onDragEnd={(e, info) => {
          setPaused(false)
          const dx = info.offset.x * (lang === 'ar' ? -1 : 1)
          if (dx < -50) setI(x => (x + 1) % SL.length)
          else if (dx > 50) setI(x => (x - 1 + SL.length) % SL.length)
        }}>
        <AnimatePresence initial={false}>
          <motion.div key={i} className="hero-slide" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.9, ease: EASE }}
            onClick={() => { haptic(6); openOffer(offer.id, 'hero', slide.img) }}>
            <Media ctx="hero" offer={offer} img={slide.img} r={28} className="hero-media kb" hi eager />
            <div className="hero-shade" />
            <div className="hero-copy">
              <motion.span className="hero-k" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.6, ease: EASE }}>
                <Icon n="crown" size={12} sw={2} /> {copy.k}
              </motion.span>
              <motion.h2 initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45, duration: 0.7, ease: EASE }}>{copy.t}</motion.h2>
              <motion.p initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55, duration: 0.7, ease: EASE }}>{copy.s}</motion.p>
              <motion.span className="hero-cta" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.65, duration: 0.7, ease: EASE }}>
                {copy.cta}<Icon n="fwd" size={14} sw={2.2} />
              </motion.span>
            </div>
          </motion.div>
        </AnimatePresence>
        <div className="hero-bars">
          {SL.map((_, k) => (
            <button key={k} className="hero-bar" onClick={() => setI(k)} aria-label={'slide ' + (k + 1)}>
              <motion.i key={k === i ? 'a' + i : 'b'} initial={{ scaleX: k < i ? 1 : 0 }} animate={{ scaleX: k === i ? 1 : k < i ? 1 : 0 }}
                transition={{ duration: k === i && !paused ? 5.2 : 0.3, ease: 'linear' }} />
            </button>
          ))}
        </div>
      </motion.div>
    </div>
  )
}

// Admin-managed banners (impressions & clicks are tracked)
function PromoBanners() {
  const { L, openSection, openOffer, openVendor, locId } = useApp()
  const govId = pathOf(locId)[0]?.[0]
  const list = BANNERS.filter(b => b.placement === 'home' && (!b.geo || pathOf(locId).some(g => g[0] === b.geo)) && (b.link?.type !== 'offer' || offerById[b.link.value]) && (b.link?.type !== 'merchant' || vendorById[b.link.value]))
  useEffect(() => { list.forEach(b => track('banner_imp', { banner: b.id })) }, [list.map(b => b.id).join(), govId])
  if (!list.length) return null
  const go = b => {
    haptic(6); track('banner_click', { banner: b.id })
    const { type, value } = b.link || {}
    if (type === 'section') openSection(value)
    else if (type === 'offer') openOffer(value, 'banner')
    else if (type === 'merchant') openVendor(value)
    else if (type === 'url' && value) window.open(value, '_blank', 'noopener')
  }
  return (
    <motion.section className="sec promo-sec" initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }} transition={{ duration: 0.6, ease: EASE }}>
      <div className="hscroll pad gap12 snap">
        {list.map(b => (
          <motion.button key={b.id} className={'promo' + (list.length === 1 ? ' solo' : '')} whileTap={{ scale: 0.98 }} onClick={() => go(b)}>
            {b.mediaType === 'video'
              ? <video className="promo-media" src={b.media} autoPlay muted loop playsInline />
              : <Img name={b.media} className="promo-media fill" />}
            <span className="promo-shade" />
            <span className="promo-copy"><small><Icon n="sparkle" size={12} sw={2} /> MONARCH</small><b>{L(b.title)}</b>{L(b.sub) && <span>{L(b.sub)}</span>}</span>
            <span className="promo-go"><Icon n="fwd" size={16} sw={2.2} /></span>
          </motion.button>
        ))}
      </div>
    </motion.section>
  )
}

function Worlds() {
  const { t, openSection } = useApp()
  const ALLW = { restaurants: ['restaurants', 'utensils', 'r-italian'], cafes: ['cafes', 'coffee', 'c-specialty'], products: ['products', 'bag', 'p-watch'], tourism: ['tourism', 'compass', 't-resort'] }
  const W = [...sectionOrder().map(k => ALLW[k]), ['exclusive', 'crown', 'r-fine']]
  return (
    <div className="worlds hscroll pad">
      {W.map(([k, ic, img]) => (
        <motion.button key={k} className={'world-pill w-' + k} whileTap={{ scale: 0.94 }}
          onClick={() => { haptic(6); k === 'exclusive' ? document.getElementById('sec-exclusive')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : openSection(k) }}>
          <span className="wp-img"><Img name={img} className="fill" /><span className="wp-ic"><Icon n={ic} size={16} sw={1.9} /></span></span>
          <span className="wp-t">{t(k === 'exclusive' ? 'exclusiveTag' : k)}</span>
        </motion.button>
      ))}
    </div>
  )
}

export default function Home() {
  const { t, goTab, openSection, city, notifCount, setShowNotifs } = useApp()
  const ref = useRef(null)
  const { scrollY } = useScroll({ container: ref })
  const headerShadow = useTransform(scrollY, [0, 40], [0, 1])
  const loading = useLoading(750)
  const [locOpen, setLocOpen] = useState(false)
  const loc = useCityLabel()

  const exclusive = OFFERS.filter(o => o.tags.includes('exclusive'))
  const popular = OFFERS.filter(o => o.tags.includes('popular')).sort((a, b) => b.sold - a.sold).slice(0, 6)
  const restaurants = VENDORS.filter(v => v.type === 'restaurant').map(v => bestOffer(v.id))
  const cafes = VENDORS.filter(v => v.type === 'cafe').map(v => bestOffer(v.id))
  const products = [...['p1', 'p3', 'p6', 'p9'].map(id => offerById[id]).filter(Boolean), ...OFFERS.filter(o => o.type === 'store' && !['p1', 'p3', 'p6', 'p9'].includes(o.id))].slice(0, 4)
  const R = SETTINGS.nearbyRadiusKm || 25
  const nearby = OFFERS.filter(o => vendorById[o.v].dist <= R)
    .sort((a, b) => vendorById[a.v].dist - vendorById[b.v].dist).filter((o, i, arr) => arr.findIndex(x => x.v === o.v) === i).slice(0, 4)
  const ending = OFFERS.filter(o => o.endsIn <= 24).sort((a, b) => a.expires - b.expires)

  return (
    <motion.div className="scroll home" ref={ref} layoutScroll>
      <motion.header className="home-top" style={{ '--hs': headerShadow }}>
        <div className="brand-row">
          <div className="brand">
            <motion.span layoutId="brand-crown" className="brand-crown"><Crown size={30} id="h" /></motion.span>
            <motion.span layoutId="brand-word" className="brand-word"><Wordmark size={19} /></motion.span>
          </div>
          <div className="top-actions">
            <IconBtn n="bell" badge={notifCount} onClick={() => setShowNotifs(true)} label="notifications" />
          </div>
        </div>
        <motion.button className="loc-btn" onClick={() => setLocOpen(true)} whileTap={{ scale: 0.97 }}
          initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25, duration: 0.5, ease: EASE }}>
          <span className="loc-ic"><Icon n="pin" size={16} sw={2} /></span>
          <span className="loc-t"><small>{t('yourLocation')}</small><b>{loc.city} · {loc.area}</b></span>
          <Icon n="down" size={16} sw={2.2} />
        </motion.button>
      </motion.header>

      <motion.div variants={stagger} initial="hidden" animate="show">
        <motion.div variants={rise} className="pad sticky-search">
          <SearchBar onClick={() => goTab('discover', { focus: true })} />
        </motion.div>

        <motion.div variants={rise}><Hero scrollY={scrollY} /></motion.div>

        <motion.div variants={rise}><Worlds /></motion.div>

        {loading ? (
          <div className="col gap24" style={{ paddingTop: 8 }}>
            <div className="pad"><Sk w="45%" h={20} /></div>
            <SkCardRow n={2} w={270} h={300} />
            <div className="pad"><Sk w="40%" h={20} /></div>
            <SkCardRow n={3} w={220} h={150} />
          </div>
        ) : (
          <>
            {/* Exclusive */}
            <motion.section variants={rise} id="sec-exclusive" className="x-sec">
              <div className="x-glow" />
              <SectionHead title={t('exclusive')} sub={t('exclusiveSub')} light icon="crown" />
              <div className="hscroll pad gap14 snap">
                {exclusive.map(o => <ExclusiveCard key={o.id} offer={o} ctx="home-x" />)}
              </div>
            </motion.section>

            {/* Popular */}
            <motion.section variants={rise} className="sec">
              <SectionHead title={t('popular')} sub={t('popularSub')} icon="flame" onAll={() => goTab('discover', { sort: 'popular' })} />
              <div className="hscroll pad gap14 snap">
                {popular.map((o, i) => <OfferCard key={o.id} offer={o} ctx="home-pop" rank={i + 1} />)}
              </div>
            </motion.section>

            <PromoBanners />

            {/* Section bands — order & visibility managed from the Super Admin dashboard */}
            {sectionOrder().map(k => ({
              restaurants: (
            <motion.section key="restaurants" className="sec warm-band" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.7, ease: EASE }}>
              <SectionHead title={t('restaurants')} sub={t('restaurantsSub')} onAll={() => openSection('restaurants')} />
              <div className="hscroll pad gap14 snap">
                {restaurants.map(o => <OfferCard key={o.id} offer={o} ctx="home-rest" width={250} />)}
              </div>
            </motion.section>

              ),
              cafes: (
            <motion.section key="cafes" className="sec cafe-band" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.7, ease: EASE }}>
              <SectionHead title={t('cafes')} sub={t('cafesSub')} onAll={() => openSection('cafes')} />
              <div className="hscroll pad gap12 snap">
                {cafes.map(o => <CafeMini key={o.id} offer={o} ctx="home-cafe" />)}
              </div>
            </motion.section>

              ),
              products: (
            <motion.section key="products" className="sec" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.15 }} transition={{ duration: 0.7, ease: EASE }}>
              <SectionHead title={t('products')} sub={t('productsSub')} onAll={() => openSection('products')} />
              <div className="pad pgrid">
                {products.map(o => <ProductCard key={o.id} offer={o} ctx="home-prod" />)}
              </div>
            </motion.section>

              ),
              tourism: <TourismBand key="tourism" />,
            })[k])}

            {/* Nearby */}
            <motion.section className="sec" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.15 }} transition={{ duration: 0.7, ease: EASE }}>
              <SectionHead title={t('nearby')} sub={`${t('nearbySub')} · ${loc.area}`} icon="nav" />
              {nearby.length ? (
                <div className="pad col gap12">{nearby.map(o => <RowCard key={o.id} offer={o} ctx="home-near" />)}</div>
              ) : (
                <div className="pad"><div className="soon-card"><Crown size={34} id="soon" /><h3>{t('comingSoon')} {loc.city}</h3><p>{t('comingSoonSub')}</p></div></div>
              )}
            </motion.section>

            {/* Ending soon */}
            <motion.section className="sec" initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.7, ease: EASE }}>
              <SectionHead title={t('endingSoon')} sub={t('endingSoonSub')} icon="clock" />
              <div className="hscroll pad gap14 snap">
                {ending.map(o => <OfferCard key={o.id} offer={o} ctx="home-end" countdown />)}
              </div>
            </motion.section>

            <div className="signature">
              <Crown size={26} id="sig" />
              <Wordmark size={15} />
              <span>{t('theUltimate')}</span>
            </div>
          </>
        )}
      </motion.div>
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} />
    </motion.div>
  )
}
