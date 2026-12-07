import { useRef, useState } from 'react'
import { motion, AnimatePresence, useScroll, useTransform } from 'framer-motion'
import { useApp, useLoading, EASE, haptic } from '../ctx'
import { VENDORS, OFFERS, REST_CATS, CAFE_CATS, PROD_CATS, TOUR_CATS, TOUR_IMG, offerById, sectionOrder } from '../data'
import { Icon, Img, Chips, IconBtn, SkList, SkGrid, Sk, Sheet, Empty, Crown, stagger, rise } from '../ui'
import { RestaurantCard, CafeCard, ProductCard, Media } from '../cards'

export function PageBar({ title, scrollY, onBack, right, tone = '' }) {
  const op = useTransform(scrollY, [60, 120], [0, 1])
  return (
    <div className={'page-bar ' + tone}>
      <motion.div className="page-bar-bg" style={{ opacity: op }} />
      <IconBtn n="back" onClick={onBack} glass label="back" />
      <motion.h4 style={{ opacity: op }}>{title}</motion.h4>
      <div className="pb-right">{right}</div>
    </div>
  )
}

// ────────────────────────── Categories hub ──────────────────────────
const CAT_IMG = {
  restaurant: { arabic: 'r-arabic', italian: 'r-italian', turkish: 'r-turkish', fast: 'r-burger', grill: 'r-grill', seafood: 'r-seafood', family: 'r-arabic', fine: 'r-fine' },
  cafe: { luxury: 'hero-coffee', specialty: 'c-specialty', desserts: 'c-kunafa', bakery: 'c-bakery', icecream: 'c-icecream', work: 'c-lounge', family: 'c-croissant' },
  tourism: TOUR_IMG,
  store: { clothing: 'p-blazer', shoes: 'p-sneakers', accessories: 'p-watch', perfume: 'p-perfume', electronics: 'p-headphones', home: 'p-home', care: 'p-skincare', daily: 'c-v60' },
}
const CAT_FALLBACK = { restaurant: 'r-fine', cafe: 'c-specialty', store: 'p-bag', tourism: 't-resort' }
export function Categories() {
  const { t, lang, openSection } = useApp()
  const ALLW = {
    restaurants: ['restaurants', 'r-grill', 'restaurant', REST_CATS, 'utensils'],
    cafes: ['cafes', 'c-lounge', 'cafe', CAFE_CATS, 'coffee'],
    products: ['products', 'hero-perfume', 'store', PROD_CATS, 'bag'],
    tourism: ['tourism', 't-resort', 'tourism', TOUR_CATS, 'compass'],
  }
  const WORLDS = sectionOrder().map(k => ALLW[k])
  return (
    <motion.div className="scroll cats" layoutScroll>
      <div className="page-head pad"><h1>{t('categoriesTitle')}</h1><p>{t('categoriesSub')}</p></div>
      <motion.div className="pad col gap14" variants={stagger} initial="hidden" animate="show">
        {WORLDS.map(([k, img, type, cats, ic]) => (
          <motion.button variants={rise} key={k} className={'world-tile wt-' + k} onClick={() => { haptic(6); openSection(k) }} whileTap={{ scale: 0.98 }} whileHover={{ y: -3 }}>
            <Img name={img} className="fill wt-img" hi />
            <span className="wt-shade" />
            <span className="wt-copy">
              <span className="wt-ic"><Icon n={ic} size={18} sw={1.8} /></span>
              <b>{t(k)}</b>
              <small>{t('worldsDesc')[k]}</small>
            </span>
            <span className="wt-count">{OFFERS.filter(o => o.type === type).length} {t('offersCount')}<Icon n="fwd" size={14} sw={2.2} /></span>
          </motion.button>
        ))}
      </motion.div>
      {WORLDS.map(([k, , type, cats]) => (
        <section className="sec" key={k}>
          <div className="sec-head"><div><h2>{t(k)}</h2></div></div>
          <div className="subcat-grid pad">
            {cats.slice(1).map(([c, ar, en], i) => (
              <motion.button key={c} className="subcat" onClick={() => { haptic(5); openSection(k, c) }}
                initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: (i % 4) * 0.05, duration: 0.5, ease: EASE }} whileTap={{ scale: 0.92 }}>
                <span className="subcat-img"><Img name={CAT_IMG[type][c] || CAT_FALLBACK[type]} className="fill" /></span>
                <span className="subcat-t">{lang === 'ar' ? ar : en}</span>
              </motion.button>
            ))}
          </div>
        </section>
      ))}
      <div style={{ height: 20 }} />
    </motion.div>
  )
}

// ────────────────────────── Restaurants ──────────────────────────
export function Restaurants({ cat: initialCat = 'all' }) {
  const { t, pop } = useApp()
  const ref = useRef(null)
  const { scrollY } = useScroll({ container: ref })
  const [cat, setCat] = useState(initialCat)
  const loading = useLoading(700)
  const list = VENDORS.filter(v => v.type === 'restaurant' && (cat === 'all' || v.cat === cat)).sort((a, b) => a.dist - b.dist)
  const heroY = useTransform(scrollY, [0, 200], [0, 60])
  const heroO = useTransform(scrollY, [0, 160], [1, 0])
  return (
    <motion.div className="scroll t-rest section-page" ref={ref} layoutScroll>
      <PageBar title={t('restaurants')} scrollY={scrollY} onBack={pop} tone="warm" />
      <motion.div className="sp-hero rest-hero" style={{ y: heroY, opacity: heroO }}>
        <span className="sp-kicker"><Icon n="utensils" size={14} sw={2} /> MONARCH · Dining</span>
        <h1>{t('restaurants')}</h1>
        <p>{t('restaurantsSub')}</p>
      </motion.div>
      <div className="sticky-chips"><Chips items={REST_CATS} value={cat} onChange={setCat} lid="rest-chip" variant="warm" /></div>
      {loading ? <SkList n={2} h={210} /> : (
        <motion.div className="pad col gap20 list-pad" layout>
          <AnimatePresence mode="popLayout" initial={true}>
            {list.map((v, i) => (
              <motion.div key={v.id} layout initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.07, duration: 0.6, ease: EASE } }} exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.2 } }}>
                <RestaurantCard vendor={v} ctx="rest" />
              </motion.div>
            ))}
          </AnimatePresence>
          {!list.length && <Empty icon="utensils" title={t('noneYet')} />}
        </motion.div>
      )}
    </motion.div>
  )
}

// ────────────────────────── Cafés ──────────────────────────
export function Cafes({ cat: initialCat = 'all' }) {
  const { t, L, pop, openOffer } = useApp()
  const ref = useRef(null)
  const { scrollY } = useScroll({ container: ref })
  const [cat, setCat] = useState(initialCat)
  const loading = useLoading(700)
  const list = VENDORS.filter(v => v.type === 'cafe' && (cat === 'all' || v.cat === cat)).sort((a, b) => a.dist - b.dist)
  const feat = offerById['o15'] || OFFERS.filter(o => o.type === 'cafe').sort((a, b) => b.pct - a.pct)[0]
  const featY = useTransform(scrollY, [0, 300], [0, -40])
  const cols = [list.filter((_, i) => i % 2 === 0), list.filter((_, i) => i % 2 === 1)]
  return (
    <motion.div className="scroll t-cafe section-page" ref={ref} layoutScroll>
      <PageBar title={t('cafes')} scrollY={scrollY} onBack={pop} tone="cream" />
      <div className="sp-hero cafe-hero">
        <span className="sp-kicker"><Icon n="coffee" size={14} sw={2} /> MONARCH · Café</span>
        <h1>{t('cafes')}</h1>
        <p>{t('cafesSub')}</p>
      </div>
      {feat && <div className="pad">
        <motion.div className="cafe-feature" whileTap={{ scale: 0.985 }} onClick={() => { haptic(6); openOffer(feat.id, 'cafe-feat') }}>
          <motion.div style={{ y: featY }} className="cf-par">
            <Media ctx="cafe-feat" offer={feat} r={28} className="cf-media" hi />
          </motion.div>
          <div className="cf-shade" />
          <div className="cf-copy">
            <span className="cf-k">{L({ ar: 'قهوة اليوم', en: 'Coffee of the day' })}</span>
            <h3>{L(feat.title)}</h3>
            <span className="cf-price"><b>{feat.price.toLocaleString('en-US')}</b> <s>{feat.old.toLocaleString('en-US')}</s> {t('currency')}</span>
          </div>
          <span className="steam" aria-hidden="true"><i /><i /><i /></span>
        </motion.div>
      </div>}
      <div className="sticky-chips cream"><Chips items={CAFE_CATS} value={cat} onChange={setCat} lid="cafe-chip" variant="cream" /></div>
      {loading ? <SkGrid n={4} /> : (
        list.length ? (
          <div className="pad masonry list-pad">
            {cols.map((col, ci) => (
              <div className="mcol" key={ci + cat}>
                {col.map((v, i) => (
                  <motion.div key={v.id} initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: (i * 2 + ci) * 0.07, duration: 0.6, ease: EASE }}>
                    <CafeCard vendor={v} ctx="cafe" tall={(i + ci) % 2 === 0} />
                  </motion.div>
                ))}
              </div>
            ))}
          </div>
        ) : <Empty icon="coffee" title={t('noneYet')} />
      )}
    </motion.div>
  )
}

// ────────────────────────── Products ──────────────────────────
const P_ICONS = { all: 'grid2', clothing: 'user', shoes: 'nav', accessories: 'clock', perfume: 'sparkle', electronics: 'phone', home: 'home', care: 'heart', daily: 'coffee' }
export function Products({ cat: initialCat = 'all' }) {
  const { t, lang, pop } = useApp()
  const ref = useRef(null)
  const { scrollY } = useScroll({ container: ref })
  const [cat, setCat] = useState(initialCat)
  const [view, setView] = useState('grid')
  const [sort, setSort] = useState('savings')
  const [sortOpen, setSortOpen] = useState(false)
  const loading = useLoading(700)
  let list = OFFERS.filter(o => o.type === 'store' && (cat === 'all' || o.cat === cat))
  list = [...list].sort({
    savings: (a, b) => (b.old - b.price) - (a.old - a.price),
    pct: (a, b) => b.pct - a.pct,
    price: (a, b) => a.price - b.price,
    ending: (a, b) => a.expires - b.expires,
  }[sort])
  const SORTS = [['savings', t('sortSavings')], ['pct', lang === 'ar' ? 'أعلى نسبة خصم' : 'Highest discount'], ['price', t('sortPriceLow')], ['ending', t('sortEnding')]]
  return (
    <motion.div className="scroll t-prod section-page" ref={ref} layoutScroll>
      <PageBar title={t('products')} scrollY={scrollY} onBack={pop} />
      <div className="sp-hero prod-hero">
        <span className="sp-kicker"><Icon n="bag" size={14} sw={2} /> MONARCH · Store</span>
        <h1>{t('products')}</h1>
        <p>{t('productsSub')}</p>
      </div>
      <div className="pcat-row hscroll pad">
        {PROD_CATS.map(([k, ar, en]) => (
          <motion.button key={k} className={'pcat' + (cat === k ? ' on' : '')} whileTap={{ scale: 0.92 }} onClick={() => { setCat(k); haptic(5) }}>
            <span className="pcat-ic">
              {cat === k && <motion.span layoutId="pcat-ring" className="pcat-ring" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
              <Icon n={P_ICONS[k]} size={20} sw={1.7} />
            </span>
            <span className="pcat-t">{lang === 'ar' ? ar : en}</span>
          </motion.button>
        ))}
      </div>
      <div className="toolbar pad">
        <span className="tb-count"><b>{list.length}</b> {t('items')}</span>
        <button className="tb-sort" onClick={() => setSortOpen(true)}><Icon n="sliders" size={16} sw={2} />{SORTS.find(s => s[0] === sort)[1]}</button>
        <div className="view-toggle" role="radiogroup">
          {[['grid', 'grid2'], ['list', 'list']].map(([k, ic]) => (
            <button key={k} className={view === k ? 'on' : ''} onClick={() => { setView(k); haptic(5) }} aria-label={t(k + 'View')}>
              {view === k && <motion.i layoutId="view-ind" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
              <Icon n={ic} size={17} sw={1.9} />
            </button>
          ))}
        </div>
      </div>
      {loading ? <SkGrid n={4} /> : (
        list.length ? (
          <motion.div layout className={'pad list-pad ' + (view === 'grid' ? 'pgrid' : 'plist')}>
            <AnimatePresence mode="popLayout">
              {list.map((o, i) => (
                <motion.div key={o.id} layout initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 6) * 0.05, duration: 0.5, ease: EASE } }} exit={{ opacity: 0, scale: 0.92, transition: { duration: 0.2 } }}
                  transition={{ layout: { type: 'spring', stiffness: 300, damping: 32 } }}>
                  <ProductCard offer={o} ctx="prod" list={view === 'list'} />
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        ) : <Empty icon="bag" title={t('noneYet')} />
      )}
      <Sheet open={sortOpen} onClose={() => setSortOpen(false)} title={t('sortBy')}>
        <div className="area-list">
          {SORTS.map(([k, l]) => (
            <button key={k} className={'area-item' + (sort === k ? ' on' : '')} onClick={() => { setSort(k); setSortOpen(false); haptic(6) }}>
              <Icon n={k === 'price' ? 'tag' : k === 'ending' ? 'clock' : 'sparkle'} size={18} /><span>{l}</span>
              <span className="radio">{sort === k && <motion.i layoutId="sort-dot" />}</span>
            </button>
          ))}
        </div>
      </Sheet>
    </motion.div>
  )
}
