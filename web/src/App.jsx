import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence, MotionConfig } from 'framer-motion'
import { AppCtx, EASE, haptic } from './ctx'
import { STR } from './i18n'
import { VENDORS, REST_CATS, CAFE_CATS, PROD_CATS, TOUR_CATS, TOUR_SUBS, offerById } from './data'
import { resolveLoc, node, haversine } from './location'
import { startSession, api, track, online, onUser } from './api'
import { Icon, Crown, Wordmark } from './ui'
import Home from './screens/Home'
import Discover from './screens/Discover'
import { Categories, Restaurants, Cafes, Products } from './screens/Sections'
import { OfferDetail, VendorPage } from './screens/Detail'
import { Tourism, PlacePage } from './screens/Tourism'
import { Favorites, Profile, NotificationsSheet } from './screens/Account'

const load = (k, d) => { try { const v = localStorage.getItem('monarch-' + k); return v ? JSON.parse(v) : d } catch { return d } }
const save = (k, v) => { try { localStorage.setItem('monarch-' + k, JSON.stringify(v)) } catch { } }
let uid = 0
const VENDOR_TYPE = id => VENDORS.find(v => v.id === id)?.type

function Splash({ onDone }) {
  const letters = 'MONARCH'.split('')
  useEffect(() => { const id = setTimeout(onDone, 2900); return () => clearTimeout(id) }, [])
  return (
    <motion.div className="splash" onClick={onDone} initial={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.7, ease: EASE, delay: 0.1 } }}>
      <motion.div className="splash-glow" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 2, ease: EASE }} />
      <div className="splash-dust">{[...Array(18)].map((_, i) => (
        <motion.i key={i} style={{ left: `${(i * 53) % 100}%`, top: `${(i * 37) % 100}%` }}
          initial={{ opacity: 0, y: 10 }} animate={{ opacity: [0, 0.9, 0], y: -30 }} transition={{ duration: 2.6, delay: 0.2 + (i % 6) * 0.18, ease: 'easeOut' }} />
      ))}</div>
      <div className="splash-center">
        <motion.span layoutId="brand-crown" className="brand-crown" transition={{ duration: 0.9, ease: EASE }}><Crown size={86} draw id="sp" /></motion.span>
        <motion.span layoutId="brand-word" className="brand-word splash-word" transition={{ duration: 0.9, ease: EASE }}>
          <span className="wordmark light" style={{ fontSize: 34 }}>
            {letters.map((l, i) => (
              <motion.span key={i} style={{ display: 'inline-block' }} initial={{ opacity: 0, y: 18, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                transition={{ delay: 0.75 + i * 0.07, duration: 0.7, ease: EASE }}>{l}</motion.span>
            ))}
          </span>
        </motion.span>
        <motion.span className="splash-line" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 1.35, duration: 0.9, ease: EASE }} />
        <motion.p className="splash-tag" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ delay: 1.6, duration: 0.7 }}>The Ultimate Offers Experience</motion.p>
      </div>
    </motion.div>
  )
}

const TABS = [['home', 'home'], ['discover', 'compass'], ['categories', 'grid'], ['favorites', 'heart'], ['account', 'user']]
function BottomNav({ tab, onTab, hidden, favCount }) {
  const { t } = useApp2()
  return (
    <motion.nav className="bnav" animate={{ y: hidden ? 130 : 0, opacity: hidden ? 0 : 1 }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}
      initial={{ y: 130 }} aria-label="main">
      {TABS.map(([k, ic]) => {
        const on = tab === k
        return (
          <button key={k} className={'bn-item' + (on ? ' on' : '')} onClick={() => onTab(k)} aria-current={on ? 'page' : undefined}>
            {on && <motion.span layoutId="bnav-ind" className="bn-ind" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <motion.span className="bn-ic" animate={{ y: on ? -1 : 0, scale: on ? 1.06 : 1 }} transition={{ type: 'spring', stiffness: 500, damping: 26 }}>
              <Icon n={ic} size={22} sw={on ? 2 : 1.7} fill={on && k === 'favorites' ? 'currentColor' : 'none'} />
              {k === 'favorites' && favCount > 0 && <motion.i key={favCount} className="bn-count" initial={{ scale: 0.4 }} animate={{ scale: 1 }}>{favCount}</motion.i>}
            </motion.span>
            <span className="bn-t">{t(k === 'account' ? 'account' : k)}</span>
          </button>
        )
      })}
    </motion.nav>
  )
}
// small helper for components defined in this file
let _ctx = null
const useApp2 = () => _ctx

function StatusBar() {
  const [time, setTime] = useState(() => new Date())
  useEffect(() => { const id = setInterval(() => setTime(new Date()), 20000); return () => clearInterval(id) }, [])
  return (
    <div className="statusbar" aria-hidden="true">
      <span dir="ltr">{time.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
      <span className="sb-island" />
      <span className="sb-icons" dir="ltr">
        <svg width="18" height="11" viewBox="0 0 18 11"><rect x="0" y="7" width="3" height="4" rx="1" /><rect x="5" y="5" width="3" height="6" rx="1" /><rect x="10" y="2.5" width="3" height="8.5" rx="1" /><rect x="15" y="0" width="3" height="11" rx="1" /></svg>
        <svg width="16" height="11" viewBox="0 0 16 11"><path d="M8 2.2c2.3 0 4.3.9 5.9 2.3l1.1-1.2A10 10 0 0 0 8 .6 10 10 0 0 0 1 3.3l1.1 1.2A8.4 8.4 0 0 1 8 2.2zm0 3.2c1.4 0 2.6.5 3.6 1.3l1.1-1.2A7 7 0 0 0 8 3.8a7 7 0 0 0-4.7 1.7l1.1 1.2c1-.8 2.2-1.3 3.6-1.3zM8 8.6l1.9 2-1.9 1.9-1.9-1.9z" /></svg>
        <svg width="26" height="12" viewBox="0 0 26 12"><rect x=".5" y=".5" width="22" height="11" rx="3.5" fill="none" stroke="currentColor" opacity=".4" /><rect x="2" y="2" width="17" height="8" rx="2" /><rect x="23.5" y="4" width="2" height="4" rx="1" opacity=".5" /></svg>
      </span>
    </div>
  )
}

export default function App() {
  const [lang, setLangS] = useState(() => load('lang', 'ar'))
  const [theme, setThemeS] = useState(() => load('theme', 'light'))
  const [favs, setFavs] = useState(() => new Set(load('favs', ['o1', 'p4', 'o22'])))
  const [redeemed, setRedeemed] = useState(() => load('redeemed', []))
  const [loc, setLocS] = useState(() => load('loc', { city: 'damascus', area: ['المالكي', 'Al-Malki'] }))
  const locId = useMemo(() => resolveLoc(loc), [loc])
  const [me, setMe] = useState(null)          // live DB profile (claims, saved, notifications)
  const [claims, setClaims] = useState({})    // offer id → { code, expires, error, pending }
  const [splash, setSplash] = useState(true)
  const [tab, setTab] = useState('home')
  const [tabOpts, setTabOpts] = useState({})
  const [stack, setStack] = useState([])
  const [showNotifs, setShowNotifs] = useState(false)
  const [notifSeen, setNotifSeen] = useState(false)
  const dir = lang === 'ar' ? 'rtl' : 'ltr'

  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = dir; save('lang', lang) }, [lang])
  useEffect(() => { document.documentElement.dataset.theme = theme; save('theme', theme) }, [theme])
  useEffect(() => save('favs', [...favs]), [favs])
  useEffect(() => save('redeemed', redeemed), [redeemed])
  useEffect(() => save('loc', loc), [loc])
  const geoVer = useMemo(() => {
    const here = node(locId)
    if (here) VENDORS.forEach(v => { v.dist = v.city === 'all' || v.lat == null ? v.dist0 : Math.round(haversine(here[5], here[6], v.lat, v.lng) * 10) / 10 })
    return locId
  }, [locId])
  // Customer session in the unified DB (anonymous device account, upgradable with phone)
  useEffect(() => {
    const off = onUser(m => {
      setMe(m)
      if (m.favs) setFavs(new Set(m.favs.filter(id => offerById[id])))
      if (m.claims) setRedeemed(m.claims.map(c => c.offer).filter((x, i, a) => offerById[x] && a.indexOf(x) === i))
    })
    startSession(lang, locId)
    return off
  }, [])
  useEffect(() => { if (online.ok && me) api.setLocality(locId) }, [locId, !!me])
  useEffect(() => { if (showNotifs) setNotifSeen(true) }, [showNotifs])

  const t = useCallback(k => STR[lang][k] ?? k, [lang])
  const L = useCallback(o => (o ? o[lang] ?? o.ar : ''), [lang])
  const push = p => setStack(s => [...s, { ...p, key: ++uid }])
  const pop = useCallback(() => { haptic(5); setStack(s => s.slice(0, -1)) }, [])

  const ctx = useMemo(() => ({
    lang, dir, theme, t, L,
    setLang: l => setLangS(l), setTheme: th => setThemeS(th),
    favs, toggleFav: id => setFavs(s => { const n = new Set(s); const on = !n.has(id); on ? n.add(id) : n.delete(id); api.setFav(id, on); return n }),
    redeemed, claims, me,
    redeem: id => {
      setRedeemed(r => r.includes(id) ? r : [id, ...r])
      if (!online.ok) return
      setClaims(c => c[id]?.code ? c : { ...c, [id]: { pending: true } })
      api.claim(id).then(r => setClaims(c => ({ ...c, [id]: { code: r.code, expires: r.expires } })))
        .catch(e => setClaims(c => ({ ...c, [id]: { error: e.message || 'error' } })))
    },
    city: loc.city, area: loc.area, locId, geoVer,
    setLoc: (city, area, id) => { setLocS({ city, area, id }); track('set_location', { meta: { locality: id } }) },
    openOffer: (id, c = 'x', img) => { track('offer_view', { offer: id }); push({ kind: 'offer', id, ctx: c, img }) },
    openVendor: id => { push({ kind: 'vendor', id }) },
    openSection: (section, cat) => { track('section_view', { meta: { section, cat } }); push({ kind: 'section', section, cat }) },
    pop,
    goTab: (k, opts = {}) => { setStack([]); setTabOpts(opts); setTab(k); haptic(6) },
    catName: (type, cat) => { const C = { restaurant: REST_CATS, cafe: CAFE_CATS, store: PROD_CATS, tourism: TOUR_CATS }[type] || []; const c = C.find(x => x[0] === cat); return c ? (lang === 'ar' ? c[1] : c[2]) : '' },
    notifCount: me ? me.unread || 0 : (notifSeen ? 0 : 2), setShowNotifs, setMe,
  }), [lang, dir, theme, t, L, favs, redeemed, claims, me, loc, locId, geoVer, notifSeen, pop])
  _ctx = ctx

  const top = stack[stack.length - 1]
  const navHidden = splash || (top && (top.kind === 'offer' || top.kind === 'vendor'))
  const from = dir === 'rtl' ? '-100%' : '100%'

  const screen = {
    home: <Home />,
    discover: <Discover focus={tabOpts.focus} initialSort={tabOpts.sort} />,
    categories: <Categories />,
    favorites: <Favorites />,
    account: <Profile />,
  }[tab]

  const replay = () => { setStack([]); setTab('home'); setSplash(true) }

  return (
    <AppCtx.Provider value={ctx}>
      <MotionConfig reducedMotion="user">
        <div className="stage" dir={dir}>
          <aside className="side side-a">
            <div className="side-brand"><Crown size={34} id="side" /><Wordmark size={20} light /></div>
            <h1>{lang === 'ar' ? 'منصة العروض الأكثر فخامة' : 'The most luxurious offers platform'}</h1>
            <p>{lang === 'ar' ? 'نموذج تفاعلي كامل: مطاعم، كافيهات ومنتجات — بهوية ملكية وحركة سينمائية.' : 'A fully interactive prototype: restaurants, cafés and products — royal identity, cinematic motion.'}</p>
            <div className="side-ctrl">
              <div className="seg dark">
                {[['ar', 'العربية'], ['en', 'English']].map(([k, l]) => <button key={k} className={lang === k ? 'on' : ''} onClick={() => setLangS(k)}>{lang === k && <motion.i layoutId="side-lang" />}<span>{l}</span></button>)}
              </div>
              <div className="seg dark">
                {[['light', lang === 'ar' ? 'فاتح' : 'Light'], ['dark', lang === 'ar' ? 'داكن' : 'Dark']].map(([k, l]) => <button key={k} className={theme === k ? 'on' : ''} onClick={() => setThemeS(k)}>{theme === k && <motion.i layoutId="side-theme" />}<span>{l}</span></button>)}
              </div>
              <button className="side-replay" onClick={replay}><Icon n="sparkle" size={16} />{lang === 'ar' ? 'إعادة تشغيل الافتتاحية' : 'Replay splash'}</button>
            </div>
          </aside>

          <div className="device">
            <div className="screen">
              <StatusBar />
              {!splash && (
                <>
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={tab} className="tab-layer" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28, ease: EASE }}>
                      {screen}
                    </motion.div>
                  </AnimatePresence>

                  <AnimatePresence>
                    {stack.map((p, i) => {
                      if (p.kind === 'offer') return (
                        <motion.div key={p.key} className="layer" style={{ zIndex: 70 + i }} exit={{ opacity: 1, transition: { duration: 0.5 } }}>
                          <OfferDetail id={p.id} ctx={p.ctx} img={p.img} />
                        </motion.div>
                      )
                      const z = (p.kind === 'section' ? 20 : 70) + i
                      return (
                        <motion.div key={p.key} className="layer slide" style={{ zIndex: z }}
                          initial={{ x: from }} animate={{ x: 0 }} exit={{ x: from }} transition={{ duration: 0.55, ease: EASE }}>
                          {p.kind === 'vendor' && (VENDOR_TYPE(p.id) === 'tourism' ? <PlacePage id={p.id} /> : <VendorPage id={p.id} />)}
                          {p.kind === 'section' && p.section === 'tourism' && <Tourism cat={p.cat} />}
                          {p.kind === 'section' && p.section === 'restaurants' && <Restaurants cat={p.cat} />}
                          {p.kind === 'section' && p.section === 'cafes' && <Cafes cat={p.cat} />}
                          {p.kind === 'section' && p.section === 'products' && <Products cat={p.cat} />}
                        </motion.div>
                      )
                    })}
                  </AnimatePresence>

                  <BottomNav tab={tab} hidden={navHidden} favCount={favs.size} onTab={k => { haptic(6); setStack([]); setTabOpts({}); setTab(k) }} />
                  <NotificationsSheet open={showNotifs} onClose={() => setShowNotifs(false)} />
                </>
              )}
              <AnimatePresence>{splash && <Splash onDone={() => setSplash(false)} />}</AnimatePresence>
            </div>
          </div>

          <aside className="side side-b">
            <h3>{lang === 'ar' ? 'جرّب الحركات' : 'Try the motion'}</h3>
            <ul>
              {(lang === 'ar'
                ? ['اضغط أي بطاقة عرض لتشاهد تحوّلها إلى صفحة كاملة (Morph)', 'اسحب الصفحة لأعلى لتأثير Parallax على الصور', 'اضغط القلب لحركة المفضلة', 'بدّل بين الشبكة والقائمة في صفحة المنتجات', 'زر «احصل على العرض» يفتح القسيمة مع رمز QR']
                : ['Tap any offer card to see it morph into a full page', 'Scroll to feel the parallax imagery', 'Tap a heart for the favorite animation', 'Switch grid/list on the Products page', '“Get this offer” opens a QR coupon']
              ).map((x, i) => <li key={i}><span>{i + 1}</span>{x}</li>)}
            </ul>
          </aside>
        </div>
      </MotionConfig>
    </AppCtx.Provider>
  )
}
