import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useApp, EASE, haptic } from '../ctx'
import { OFFERS, vendorById, CITIES, POPULAR_SEARCHES, REST_CATS, CAFE_CATS, PROD_CATS, TOUR_CATS, TOUR_SUBS, SETTINGS } from '../data'
import { track } from '../api'
import { Icon, Sheet, Empty, IconBtn, SectionHead } from '../ui'
import { RowCard, OfferCard } from '../cards'

const norm = s => (s || '').toLowerCase()
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim()

const KEYWORDS = {
  arabic: 'شامي عربي مازه حمص فطور levant arabic mezze', italian: 'بيتزا باستا ايطالي pizza pasta', turkish: 'تركي كباب اسكندر turkish kebab',
  fast: 'برجر سريع بطاطا burger fries fast', grill: 'مشاوي مشويات شيش طاووق لحم grill bbq', seafood: 'بحري سمك قريدس seafood fish',
  family: 'عائلي عائله family', fine: 'فاخر شيف fine luxury', specialty: 'قهوه مختصه v60 coffee specialty', desserts: 'حلويات كنافه بقلاوه حلو dessert sweets kunafa',
  bakery: 'مخبز كرواسون bakery croissant', icecream: 'ايس كريم بوظه جيلاتو ice cream gelato', work: 'دراسه عمل study work laptop', luxury: 'فاخر كافيه لاتيه luxury latte',
  perfume: 'عطر عطور عود perfume oud fragrance', shoes: 'حذاء احذيه سنيكرز shoes sneakers', accessories: 'ساعه ساعات حقيبه اكسسوار watch watches bag',
  electronics: 'سماعات الكترونيات تقنيه headphones tech electronics', clothing: 'ملابس بليزر ازياء clothing blazer fashion', care: 'عنايه سيروم بشره skincare serum care',
  home: 'منزل ديكور مزهريه شمعه home decor candle', daily: 'يومي قهوه daily coffee',
  games: 'العاب ترفيه بولينغ بلياردو بلايستيشن vr هروب games bowling billiards playstation arcade escape',
  trips: 'سياحه رحلات منتجع فندق شاليه مصيف اثار طبيعه trips resort hotel chalet heritage nature',
  activities: 'انشطه ركوب خيل مسبح نادي رياضه مغامره activities horse riding pool club sports outdoor',
}
const ALL_CATS = { restaurant: REST_CATS, cafe: CAFE_CATS, store: PROD_CATS, tourism: TOUR_CATS }
const subLabel = key => { for (const g in TOUR_SUBS) { const x = TOUR_SUBS[g].find(s => s[0] === key); if (x) return x[1] + ' ' + x[2] } return '' }
const DEF = { maxPrice: 1200000, minPct: 0, type: 'all', city: 'any' }
const STEPS = [100000, 250000, 500000, 1200000]

export default function Discover({ focus, initialSort }) {
  const { t, L, lang, catName } = useApp()
  const inputRef = useRef(null)
  const [q, setQ] = useState('')
  const [f, setF] = useState(DEF)
  const [draft, setDraft] = useState(DEF)
  const [sort, setSort] = useState(initialSort === 'popular' ? 'rating' : 'savings')
  const [fOpen, setFOpen] = useState(false)
  const [recent, setRecent] = useState(() => { try { return JSON.parse(localStorage.getItem('monarch-recent')) || [] } catch { return [] } })
  useEffect(() => { if (focus) setTimeout(() => inputRef.current?.focus(), 380) }, [focus])

  const index = useMemo(() => OFFERS.map(o => {
    const v = vendorById[o.v]
    const cat = (ALL_CATS[v.type] || []).find(c => c[0] === v.cat) || []
    return { o, text: norm([o.title.ar, o.title.en, v.name.ar, v.name.en, cat[1], cat[2], KEYWORDS[v.cat], v.sub ? subLabel(v.sub) : '', v.area[0], v.area[1]].join(' ')) }
  }), [])

  const nq = norm(q)
  const filterCount = (f.maxPrice !== DEF.maxPrice) + (f.minPct !== DEF.minPct) + (f.type !== DEF.type) + (f.city !== DEF.city)
  const [forced, setForced] = useState(initialSort === 'popular')
  const active = nq.length > 0 || filterCount > 0 || forced

  const results = useMemo(() => {
    let r = index.filter(x => !nq || nq.split(/\s+/).every(w => x.text.includes(w))).map(x => x.o)
    r = r.filter(o => o.price <= f.maxPrice && o.pct >= f.minPct && (f.type === 'all' || o.type === f.type))
    if (f.city === 'near') r = r.filter(o => vendorById[o.v].dist <= (SETTINGS.nearbyRadiusKm || 25))
    else if (f.city !== 'any') r = r.filter(o => { const c = vendorById[o.v].city; return c === f.city || c === 'all' })
    const s = {
      savings: (a, b) => b.pct - a.pct || (b.old - b.price) - (a.old - a.price),
      rating: (a, b) => vendorById[b.v].rating - vendorById[a.v].rating || b.sold - a.sold,
      price: (a, b) => a.price - b.price,
      ending: (a, b) => a.expires - b.expires,
    }[sort]
    return [...r].sort(s)
  }, [index, nq, f, sort])

  const suggestions = useMemo(() => {
    if (!nq) return []
    const out = []; const seen = new Set()
    const add = (label, kind) => { if (!seen.has(label) && out.length < 5) { seen.add(label); out.push([label, kind]) } }
    Object.values(vendorById).forEach(v => { if (norm(v.name.ar + ' ' + v.name.en).includes(nq)) add(L(v.name), v.type === 'restaurant' ? 'utensils' : v.type === 'cafe' ? 'coffee' : v.type === 'tourism' ? 'compass' : 'bag') })
    Object.entries(ALL_CATS).forEach(([type, cats]) => cats.slice(1).forEach(c => { if (norm(c[1] + ' ' + c[2] + ' ' + (KEYWORDS[c[0]] || '')).includes(nq)) add(lang === 'ar' ? c[1] : c[2], 'grid') }))
    OFFERS.forEach(o => { if (norm(o.title.ar + ' ' + o.title.en).includes(nq)) add(L(o.title), 'tag') })
    return out
  }, [nq, lang])

  const commit = term => {
    setQ(term); haptic(5); track('search', { meta: { q: term.slice(0, 60) } })
    const nr = [term, ...recent.filter(x => x !== term)].slice(0, 5)
    setRecent(nr); try { localStorage.setItem('monarch-recent', JSON.stringify(nr)) } catch { }
  }
  const hl = label => {
    const i = norm(label).indexOf(nq)
    if (i < 0 || !nq) return label
    return <>{label.slice(0, i)}<mark>{label.slice(i, i + q.trim().length)}</mark>{label.slice(i + q.trim().length)}</>
  }
  const trending = [...OFFERS].sort((a, b) => b.sold - a.sold).slice(0, 6)
  const SORTS = [['savings', t('sortSavings')], ['rating', t('sortRating')], ['price', t('sortPriceLow')], ['ending', t('sortEnding')]]

  return (
    <motion.div className="scroll discover" layoutScroll>
      <div className="page-head pad">
        <h1>{t('discoverTitle')}</h1>
        <p>{t('discoverSub')}</p>
      </div>
      <div className="pad search-row sticky-search">
        <label className="search-input">
          <Icon n="search" size={20} sw={1.9} />
          <input ref={inputRef} value={q} onChange={e => setQ(e.target.value)} placeholder={t('searchPh')[0]}
            onKeyDown={e => { if (e.key === 'Enter' && q.trim()) { commit(q.trim()); e.target.blur() } }} enterKeyHint="search" />
          <AnimatePresence>{q && (
            <motion.button initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} className="clear-x" onClick={() => { setQ(''); setForced(false) }} aria-label={t('clear')}><Icon n="x" size={14} sw={2.4} /></motion.button>
          )}</AnimatePresence>
        </label>
        <motion.button whileTap={{ scale: 0.9 }} className={'filter-btn' + (filterCount ? ' on' : '')} onClick={() => { setDraft(f); setFOpen(true) }} aria-label={t('filters')}>
          <Icon n="sliders" size={20} sw={1.9} />
          {filterCount > 0 && <i className="dot-badge">{filterCount}</i>}
        </motion.button>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {!active ? (
          <motion.div key="idle" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.35, ease: EASE }}>
            {recent.length > 0 && (
              <div className="pad block-gap">
                <div className="mini-head"><span>{t('recent')}</span><button onClick={() => { setRecent([]); try { localStorage.removeItem('monarch-recent') } catch { } }}>{t('clear')}</button></div>
                <div className="chips wrap">{recent.map(r => <button key={r} className="chip outline" onClick={() => setQ(r)}><Icon n="history" size={14} sw={1.9} />{r}</button>)}</div>
              </div>
            )}
            <div className="pad block-gap">
              <div className="mini-head"><span><Icon n="flame" size={15} sw={1.9} className="gold" /> {t('popularSearches')}</span></div>
              <div className="chips wrap">
                {POPULAR_SEARCHES[lang].map((s, i) => (
                  <motion.button key={s} className="chip outline" onClick={() => commit(s)} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.04 }}>
                    <span className="chip-num">{i + 1}</span>{s}
                  </motion.button>
                ))}
              </div>
            </div>
            <section className="sec">
              <SectionHead title={t('trending')} icon="sparkle" />
              <div className="hscroll pad gap14 snap">{trending.map(o => <OfferCard key={o.id} offer={o} ctx="disc-tr" />)}</div>
            </section>
            <div className="pad block-gap">
              <div className="mini-head"><span>{t('sortBy')}</span></div>
              <div className="quick-sorts">
                <button onClick={() => { setSort('savings'); setForced(true) }}><Icon n="tag" size={18} /><span>{t('sortSavings')}</span></button>
                <button onClick={() => { setSort('rating'); setForced(true) }}><Icon n="star" size={18} /><span>{t('sortRating')}</span></button>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div key="res" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
            {suggestions.length > 0 && (
              <div className="pad suggest">
                <div className="mini-head"><span><Icon n="sparkle" size={14} sw={1.9} className="gold" /> {t('suggestions')}</span></div>
                {suggestions.map(([s, ic]) => (
                  <button key={s} className="suggest-item" onClick={() => commit(s)}>
                    <span className="sg-ic"><Icon n={ic} size={16} sw={1.8} /></span><span className="sg-t">{hl(s)}</span><Icon n="fwd" size={15} />
                  </button>
                ))}
              </div>
            )}
            <div className="pad res-bar">
              <b><motion.span key={results.length} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>{results.length}</motion.span> {t('results')}</b>
            </div>
            <div className="chips hscroll pad sort-chips">
              {SORTS.map(([k, label]) => (
                <button key={k} className={'chip' + (sort === k ? ' on' : '')} onClick={() => { setSort(k); haptic(5) }}>
                  {sort === k && <motion.span layoutId="sort-pill" className="chip-pill" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                  <span className="chip-t">{label}</span>
                </button>
              ))}
            </div>
            {results.length ? (
              <motion.div layout className="pad col gap12 res-list">
                <AnimatePresence initial={false}>
                  {results.map((o, i) => (
                    <motion.div key={o.id} layout initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.03 } }} exit={{ opacity: 0, scale: 0.96 }} transition={{ layout: { type: 'spring', stiffness: 380, damping: 36 } }}>
                      <RowCard offer={o} ctx="disc" />
                    </motion.div>
                  ))}
                </AnimatePresence>
              </motion.div>
            ) : <Empty icon="search" title={t('noResults')} sub={t('noResultsSub')} action={t('reset')} onAction={() => { setQ(''); setF(DEF); setForced(false) }} />}
          </motion.div>
        )}
      </AnimatePresence>

      <Sheet open={fOpen} onClose={() => setFOpen(false)} title={t('filters')} tall>
        <p className="sheet-label">{t('category')}</p>
        <div className="seg">
          {[['all', t('all')], ['restaurant', t('restaurants')], ['cafe', t('cafes')], ['store', t('products')], ['tourism', t('tourismShort')]].map(([k, l]) => (
            <button key={k} className={draft.type === k ? 'on' : ''} onClick={() => setDraft({ ...draft, type: k })}>
              {draft.type === k && <motion.i layoutId="seg-type" />}<span>{l}</span>
            </button>
          ))}
        </div>
        <p className="sheet-label">{t('maxPrice')} <b className="accent">{draft.maxPrice.toLocaleString('en-US')} {t('currency')}</b></p>
        <input type="range" className="range" min={0} max={3} step={1} value={STEPS.indexOf(draft.maxPrice)}
          onChange={e => { setDraft({ ...draft, maxPrice: STEPS[+e.target.value] }); haptic(4) }}
          style={{ '--p': (STEPS.indexOf(draft.maxPrice) / 3) * 100 + '%' }} />
        <div className="range-labels">{STEPS.map(s => <span key={s}>{s >= 1e6 ? (s / 1e6) + 'M' : s / 1000 + 'K'}</span>)}</div>
        <p className="sheet-label">{t('minDiscount')}</p>
        <div className="chips wrap">
          {[0, 25, 30, 35, 40].map(p => (
            <button key={p} className={'chip outline' + (draft.minPct === p ? ' on solid' : '')} onClick={() => setDraft({ ...draft, minPct: p })}>{p === 0 ? t('all') : p + '%+'}</button>
          ))}
        </div>
        <p className="sheet-label">{t('city')}</p>
        <div className="chips wrap">
          <button className={'chip outline' + (draft.city === 'any' ? ' on solid' : '')} onClick={() => setDraft({ ...draft, city: 'any' })}>{t('anyCity')}</button>
          <button className={'chip outline' + (draft.city === 'near' ? ' on solid' : '')} onClick={() => setDraft({ ...draft, city: 'near' })}><Icon n="nav" size={13} sw={2} /> {t('nearMe')}</button>
          {CITIES.map(c => <button key={c.id} className={'chip outline' + (draft.city === c.id ? ' on solid' : '')} onClick={() => setDraft({ ...draft, city: c.id })}>{lang === 'ar' ? c.ar : c.en}</button>)}
        </div>
        <div className="sheet-actions">
          <button className="btn btn-ghost" onClick={() => setDraft(DEF)}>{t('reset')}</button>
          <button className="btn btn-primary grow" onClick={() => { setF(draft); setFOpen(false); haptic(10) }}>{t('apply')}</button>
        </div>
      </Sheet>
    </motion.div>
  )
}
