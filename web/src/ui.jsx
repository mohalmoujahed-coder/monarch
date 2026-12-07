import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence, animate, useInView } from 'framer-motion'
import LQ from './lqip.json'
import { useApp, useNow, EASE, haptic } from './ctx'
import { imgSrc } from './imgsrc'
import qrcode from 'qrcode-generator'

// ───────────── Icons (hand-drawn 24px line set) ─────────────
const P = {
  home: <><path d="M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-5.6H9.2v5.6H5A1.5 1.5 0 0 1 3.5 19z" /></>,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2.2 4.8-4.8 2.2 2.2-4.8z" /></>,
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="3.5" /></>,
  heart: <><path d="M12 20.3s-7.8-4.6-8.9-10A4.9 4.9 0 0 1 12 6.6a4.9 4.9 0 0 1 8.9 3.7c-1.1 5.4-8.9 10-8.9 10z" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.6-3.6" /></>,
  pin: <><path d="M12 21.5s7-6 7-11.7a7 7 0 1 0-14 0c0 5.7 7 11.7 7 11.7z" /><circle cx="12" cy="9.8" r="2.6" /></>,
  down: <><path d="m6 9 6 6 6-6" /></>,
  fwd: <><path d="m9 18 6-6-6-6" /></>,
  back: <><path d="M19 12H5M11 5l-7 7 7 7" /></>,
  star: <><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5V12l3 2" /></>,
  bell: <><path d="M6 9a6 6 0 0 1 12 0c0 6.5 2.5 8 2.5 8h-17S6 15.5 6 9" /><path d="M10.2 20.5a2 2 0 0 0 3.6 0" /></>,
  sliders: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  x: <><path d="M18 6 6 18M6 6l12 12" /></>,
  share: <><path d="M4.5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-6.5M16 7l-4-4-4 4M12 3v12" /></>,
  list: <><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></>,
  grid2: <><rect x="4" y="4" width="6.5" height="6.5" rx="1.6" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" /></>,
  check: <><path d="M20 6 9 17l-5-5" /></>,
  phone: <><path d="M21 16.5v3a1.8 1.8 0 0 1-2 1.8A17.7 17.7 0 0 1 2.7 5 1.8 1.8 0 0 1 4.5 3h3a1.8 1.8 0 0 1 1.8 1.5l.5 2.6a1.8 1.8 0 0 1-.5 1.6L8 10a14 14 0 0 0 6 6l1.3-1.3a1.8 1.8 0 0 1 1.6-.5l2.6.5a1.8 1.8 0 0 1 1.5 1.8z" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.3 9.2a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.6-2.7 2.6M12 16.8h.01" /></>,
  history: <><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" /><path d="M3.5 3.5v5h5M12 7.5V12l3 2" /></>,
  ticket: <><path d="M3.5 8A1.5 1.5 0 0 1 5 6.5h14A1.5 1.5 0 0 1 20.5 8v2a2 2 0 0 0 0 4v2a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 16v-2a2 2 0 0 0 0-4z" /><path d="M14 6.5v2M14 11v2M14 15.5v2" /></>,
  moon: <><path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5a6.6 6.6 0 0 0 9.7 9.7z" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  flame: <><path d="M12 21.5c3.9 0 6.5-2.7 6.5-6.3 0-3.8-2.8-5.6-3.9-8.7-.9 2.5-2.4 3.4-2.4 3.4S12.4 7 10 3.5C8.7 7.4 5.5 9.3 5.5 15.2c0 3.6 2.6 6.3 6.5 6.3z" /></>,
  sparkle: <><path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z" /><path d="M19 16v4M17 18h4" /></>,
  coffee: <><path d="M17 9h1a3.5 3.5 0 0 1 0 7h-1M4 9h13v7.5A3.5 3.5 0 0 1 13.5 20h-6A3.5 3.5 0 0 1 4 16.5z" /><path d="M7.5 3.5v2.5M10.5 3.5v2.5M13.5 3.5v2.5" /></>,
  utensils: <><path d="M4 3v6.5A2 2 0 0 0 6 11.5h1A2 2 0 0 0 9 9.5V3M6.5 3v18.5M19.5 15V3a4.5 4.5 0 0 0-4.5 4.5V13a2 2 0 0 0 2 2h2.5zm0 0v6.5" /></>,
  bag: <><path d="M5.5 7.5h13l1 13h-15z" /><path d="M9 10V6.5a3 3 0 0 1 6 0V10" /></>,
  nav: <><path d="M3.5 11 20.5 3.5 13 20.5l-1.8-7.7z" /></>,
  tag: <><path d="M20.3 13.3 13.3 20.3a1.8 1.8 0 0 1-2.6 0L3.5 13.1V3.5h9.6l7.2 7.2a1.8 1.8 0 0 1 0 2.6z" /><circle cx="8" cy="8" r="1.5" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 16.5v-5M12 7.8h.01" /></>,
  gift: <><rect x="3.5" y="8" width="17" height="4" rx="1" /><path d="M5 12v8.5h14V12M12 8v12.5M12 8S10.5 3.5 8 4.5 9 8 12 8zm0 0s1.5-4.5 4-3.5S15 8 12 8z" /></>,
  logout: <><path d="M15 4.5h3.5A1.5 1.5 0 0 1 20 6v12a1.5 1.5 0 0 1-1.5 1.5H15M10 16.5 14.5 12 10 7.5M14.5 12H4" /></>,
  crown: <><path d="M3.5 18 5 7.5l4.5 4.5L12 5l2.5 7 4.5-4.5L20.5 18z" /><path d="M5 21h14" /></>,
  card: <><rect x="2.5" y="5.5" width="19" height="13" rx="2.5" /><path d="M2.5 10h19" /></>,
  shield: <><path d="M12 21.5s7.5-3.2 7.5-9.5V5.5L12 3 4.5 5.5V12c0 6.3 7.5 9.5 7.5 9.5z" /></>,
  chat: <><path d="M20.5 12a8 8 0 0 1-11.8 7l-4.2 1.3 1.3-4A8 8 0 1 1 20.5 12z" /></>,
  mail: <><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="m3.5 7 8.5 6 8.5-6" /></>,
  truck: <><path d="M2.5 6.5h11v10h-11zM13.5 10h4l3 3.2v3.3h-7" /><circle cx="6.5" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
}
const FLIP = new Set(['fwd', 'back'])
export function Icon({ n, size = 22, sw = 1.7, fill = 'none', className = '', style }) {
  const { dir } = useApp()
  const flip = FLIP.has(n) && dir === 'rtl'
  return (
    <svg className={'ic ' + className} width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor"
      strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      style={{ transform: flip ? 'scaleX(-1)' : undefined, ...style }}>{P[n]}</svg>
  )
}

// ───────────── Progressive WebP image (blur-up) ─────────────
export function Img({ name, alt = '', className = '', hi = false, eager = false, style, imgStyle }) {
  const meta = LQ[name] || {}
  const [a, setA] = useState(false)
  const [b, setB] = useState(false)
  const [inst, setInst] = useState(false)
  const r1 = useRef(null), r2 = useRef(null)
  useLayoutEffect(() => {
    if (r1.current?.complete && r1.current.naturalWidth) { setA(true); setInst(true) }
    if (r2.current?.complete && r2.current.naturalWidth) setB(true)
  }, [])
  return (
    <div className={'img ' + className} style={{ '--lq': `url(${meta.lq})`, ...style }}>
      <img src={imgSrc(name, 'sm')} alt={alt} loading={eager || hi ? 'eager' : 'lazy'} decoding="async"
        ref={r1} className={(a ? 'on' : '') + (inst ? ' inst' : '')} onLoad={() => setA(true)} style={imgStyle} draggable="false" />
      {hi && <img src={imgSrc(name)} alt="" aria-hidden="true" decoding="async"
        ref={r2} className={'hi ' + (b ? 'on' : '')} onLoad={() => setB(true)} style={imgStyle} draggable="false" />}
    </div>
  )
}

// ───────────── Brand ─────────────
export function Crown({ size = 30, draw = false, id = 'g' }) {
  return (
    <svg width={size} height={size * 0.82} viewBox="0 0 40 33" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={'cg' + id} x1="0" y1="0" x2="40" y2="33" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#F3E2B0" /><stop offset=".45" stopColor="#D6B46A" /><stop offset="1" stopColor="#A9823A" />
        </linearGradient>
      </defs>
      <motion.path d="M4 25 6.5 8.5l7.2 7.3L20 4l6.3 11.8 7.2-7.3L36 25z" stroke={`url(#cg${id})`} strokeWidth="2" strokeLinejoin="round"
        fill={`url(#cg${id})`}
        initial={draw ? { pathLength: 0, fillOpacity: 0 } : false}
        animate={draw ? { pathLength: 1, fillOpacity: 1 } : undefined}
        transition={draw ? { pathLength: { duration: 1.1, ease: EASE }, fillOpacity: { delay: 0.9, duration: 0.6 } } : undefined} />
      <motion.rect x="5" y="28" width="30" height="3" rx="1.5" fill={`url(#cg${id})`}
        initial={draw ? { scaleX: 0, opacity: 0 } : false} animate={draw ? { scaleX: 1, opacity: 1 } : undefined}
        style={{ originX: 0.5 }} transition={{ delay: 0.7, duration: 0.6, ease: EASE }} />
      <motion.circle cx="20" cy="4" r="2.2" fill="#F3E2B0" initial={draw ? { scale: 0 } : false} animate={draw ? { scale: 1 } : undefined} transition={{ delay: 1.1, type: 'spring', stiffness: 400, damping: 14 }} />
    </svg>
  )
}

export function Wordmark({ size = 17, light = false }) {
  return <span className={'wordmark' + (light ? ' light' : '')} style={{ fontSize: size }}>MONARCH</span>
}

// ───────────── Small atoms ─────────────
export function Stars({ value, count, small }) {
  const { t } = useApp()
  return (
    <span className={'rating' + (small ? ' sm' : '')}>
      <Icon n="star" size={small ? 13 : 15} fill="currentColor" sw={0} className="gold" />
      <b>{value ? value.toFixed(1) : t('newRating')}</b>
      {count != null && count > 0 && <span className="muted">({count >= 1000 ? (count / 1000).toFixed(1) + 'k' : count})</span>}
    </span>
  )
}

// B2/no-fake data: rating text — real average, or "new" when the place has no reviews yet
export const rateText = (v, t) => (v ? Number(v).toFixed(1) : t('newRating'))
// Open/closed computed from the merchant's real hours ("09:00 – 00:00", "24/7"); null when unknown
export function openState(hours, d = new Date()) {
  if (!hours) return null
  if (/24\s*\/\s*7/.test(hours)) return 'open'
  const m = String(hours).match(/(\d{1,2}):(\d{2})\D+(\d{1,2}):(\d{2})/)
  if (!m) return null
  const a = +m[1] * 60 + +m[2], b = +m[3] * 60 + +m[4], n = d.getHours() * 60 + d.getMinutes()
  return (b > a ? n >= a && n < b : n >= a || n < b) ? 'open' : 'closed'
}

export function useFmt() {
  const { t } = useApp()
  return (n, cur = true) => n.toLocaleString('en-US') + (cur ? ' ' + t('currency') : '')
}

export function Price({ offer, size = 'md', stack = false }) {
  const fmt = useFmt()
  return (
    <span className={`price price-${size}${stack ? ' stack' : ''}`}>
      <b className="now">{fmt(offer.price)}</b>
      <s className="was">{fmt(offer.old, false)}</s>
    </span>
  )
}

export function Badge({ pct, variant = 'gold', animateIn = true }) {
  const { t, lang } = useApp()
  return (
    <motion.span className={'badge badge-' + variant}
      initial={animateIn ? { scale: 0.6, opacity: 0, rotate: -8 } : false}
      whileInView={animateIn ? { scale: 1, opacity: 1, rotate: 0 } : undefined}
      viewport={{ once: true }}
      transition={{ type: 'spring', stiffness: 420, damping: 18, delay: 0.15 }}>
      {lang === 'ar' && <span className="b-off">{t('off')}</span>}<span dir="ltr" className="b-num">{lang === 'ar' ? '' : '-'}<CountUp to={pct} />%</span>
    </motion.span>
  )
}

export function CountUp({ to, duration = 1.1, format = n => Math.round(n).toLocaleString('en-US') }) {
  const ref = useRef(null)
  const inView = useInView(ref, { once: true })
  useEffect(() => {
    if (!inView || !ref.current) return
    const c = animate(0, to, { duration, ease: EASE, onUpdate: v => { if (ref.current) ref.current.textContent = format(v) } })
    return () => c.stop()
  }, [inView, to])
  return <span ref={ref}>{format(0)}</span>
}

export function timeLeft(ms) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return { d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 }
}
const p2 = n => String(n).padStart(2, '0')

export function CountdownChip({ expires, dark }) {
  const now = useNow()
  const { lang } = useApp()
  const { d, h, m, s } = timeLeft(expires - now)
  const urgent = d === 0 && h < 12
  return (
    <span className={'cd-chip' + (urgent ? ' urgent' : '') + (dark ? ' dark' : '')}>
      <Icon n="clock" size={13} sw={2} />
      <span className="mono">{d > 0 ? (lang === 'ar' ? `${d} يوم · ${p2(h)}:${p2(m)}` : `${d}d · ${p2(h)}:${p2(m)}`) : `${p2(h)}:${p2(m)}:${p2(s)}`}</span>
    </span>
  )
}

export function CountdownBlocks({ expires }) {
  const now = useNow()
  const { t } = useApp()
  const tl = timeLeft(expires - now)
  return (
    <div className="cd-blocks">
      {[['d', tl.d], ['h', tl.h], ['mi', tl.m], ['s', tl.s]].map(([k, val]) => (
        <div className="cd-block" key={k}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.b key={val} initial={{ y: -14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 14, opacity: 0 }} transition={{ duration: 0.28, ease: EASE }}>{p2(val)}</motion.b>
          </AnimatePresence>
          <span>{t(k)}</span>
        </div>
      ))}
    </div>
  )
}

// ───────────── Favourite heart with burst ─────────────
export function HeartButton({ id, className = '', size = 18, glass = false }) {
  const { favs, toggleFav } = useApp()
  const on = favs.has(id)
  const [burst, setBurst] = useState(0)
  return (
    <motion.button className={'heart-btn ' + (glass ? 'glass ' : '') + (on ? 'on ' : '') + className}
      aria-label="favorite" aria-pressed={on}
      whileTap={{ scale: 0.82 }}
      onClick={e => { e.stopPropagation(); if (!on) setBurst(b => b + 1); toggleFav(id); haptic(on ? 6 : [8, 30, 12]) }}>
      <motion.span key={on ? 'on' + burst : 'off'} initial={on ? { scale: 0.3 } : { scale: 1 }} animate={{ scale: [null, 1.28, 1] }} transition={{ duration: 0.45, ease: EASE }} style={{ display: 'grid' }}>
        <Icon n="heart" size={size} fill={on ? 'currentColor' : 'none'} sw={1.9} />
      </motion.span>
      <AnimatePresence>
        {burst > 0 && on && (
          <motion.span key={burst} className="burst" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.7, delay: 0.25 }}>
            {[...Array(8)].map((_, i) => {
              const a = (i / 8) * Math.PI * 2
              return <motion.i key={i} initial={{ x: 0, y: 0, scale: 1 }} animate={{ x: Math.cos(a) * 22, y: Math.sin(a) * 22, scale: 0 }} transition={{ duration: 0.6, ease: EASE }} style={{ background: i % 2 ? '#D6B46A' : '#E0475B' }} />
            })}
            <motion.em initial={{ scale: 0.4, opacity: 0.6 }} animate={{ scale: 2.1, opacity: 0 }} transition={{ duration: 0.5 }} />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  )
}

export function VendorLogo({ vendor, size = 40, ring = true }) {
  const { lang } = useApp()
  const [ar, en, bg] = vendor.logo
  const txt = lang === 'ar' ? ar : en
  return (
    <span className={'vlogo' + (ring ? ' ring' : '')} style={{ width: size, height: size, background: bg, fontSize: size * (txt.length > 1 ? 0.32 : 0.42) }}>
      {vendor.logoImg ? <img src={vendor.logoImg} alt="" className="vlogo-img" draggable="false" /> : txt}
    </span>
  )
}

export function SectionHead({ title, sub, onAll, light, icon }) {
  const { t } = useApp()
  return (
    <div className={'sec-head' + (light ? ' light' : '')}>
      <div>
        <h2>{icon && <Icon n={icon} size={18} sw={1.8} className="gold" />}{title}</h2>
        {sub && <p>{sub}</p>}
      </div>
      {onAll && (
        <button className="see-all" onClick={onAll}>{t('seeAll')}<Icon n="fwd" size={15} sw={2} /></button>
      )}
    </div>
  )
}

export function Chips({ items, value, onChange, lid, variant = '' }) {
  const { lang } = useApp()
  return (
    <div className={'chips hscroll ' + variant} role="tablist">
      {items.map(([k, ar, en]) => (
        <button key={k} role="tab" aria-selected={value === k} className={'chip' + (value === k ? ' on' : '')} onClick={() => { haptic(5); onChange(k) }}>
          {value === k && <motion.span layoutId={lid} className="chip-pill" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="chip-t">{lang === 'ar' ? ar : en}</span>
        </button>
      ))}
    </div>
  )
}

export function IconBtn({ n, onClick, glass, label, badge, className = '' }) {
  return (
    <motion.button whileTap={{ scale: 0.88 }} className={'icon-btn ' + (glass ? 'glass ' : '') + className} onClick={onClick} aria-label={label || n}>
      <Icon n={n} size={20} sw={1.8} />
      {badge ? <i className="dot-badge">{badge}</i> : null}
    </motion.button>
  )
}

// ───────────── Skeletons ─────────────
export const Sk = ({ w = '100%', h = 14, r = 10, style }) => <span className="sk" style={{ width: w, height: h, borderRadius: r, ...style }} />
export function SkCardRow({ n = 3, w = 220, h = 150 }) {
  return (
    <div className="hscroll pad gap12">
      {[...Array(n)].map((_, i) => (
        <div key={i} style={{ width: w, flex: 'none' }}>
          <Sk h={h} r={20} /><Sk w="70%" h={14} style={{ marginTop: 12 }} /><Sk w="45%" h={12} style={{ marginTop: 8 }} />
        </div>
      ))}
    </div>
  )
}
export function SkList({ n = 3, h = 220 }) {
  return (
    <div className="pad col gap16">
      {[...Array(n)].map((_, i) => (<div key={i}><Sk h={h} r={24} /><Sk w="60%" h={16} style={{ marginTop: 12 }} /><Sk w="35%" h={12} style={{ marginTop: 8 }} /></div>))}
    </div>
  )
}
export function SkGrid({ n = 4 }) {
  return (
    <div className="pad pgrid">
      {[...Array(n)].map((_, i) => (<div key={i}><Sk h={170} r={20} /><Sk w="80%" h={13} style={{ marginTop: 10 }} /><Sk w="50%" h={13} style={{ marginTop: 8 }} /></div>))}
    </div>
  )
}

// ───────────── Bottom sheet ─────────────
// Sheets are portalled to the app root (.screen): rendered inside a scrolling page they would be trapped in its
// stacking context and the page's fixed bars (e.g. the "Get offer" CTA, z 40) would paint over them.
export function Sheet({ open, onClose, title, children, tall }) {
  const host = typeof document !== 'undefined' ? document.querySelector('.screen') : null
  const ui = (
    <AnimatePresence>
      {open && (
        <motion.div className="sheet-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} onClick={e => { e.stopPropagation(); onClose() }}>
          <motion.div className={'sheet' + (tall ? ' tall' : '')} onClick={e => e.stopPropagation()}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 38 }}
            drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(e, i) => { if (i.offset.y > 110 || i.velocity.y > 600) onClose() }}>
            <div className="sheet-grab" />
            {title && <div className="sheet-head"><h3>{title}</h3><IconBtn n="x" onClick={onClose} /></div>}
            <div className="sheet-body">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
  return host ? createPortal(ui, host) : ui
}

// ───────────── Real QR (ISO/IEC 18004, error-correction H) ─────────────
// Encodes the coupon code itself so any phone camera / the merchant scanner can read it.
// Same MONARCH look as before: rounded modules, styled finder eyes, gold crown in the centre (covered by level-H redundancy).
export function QR({ seed = 'MONARCH', size = 168 }) {
  const { n, cells } = useMemo(() => {
    const text = String(seed).toUpperCase()
    const q = qrcode(0, 'H')
    q.addData(text, /^[0-9A-Z $%*+\-./:]*$/.test(text) ? 'Alphanumeric' : 'Byte'); q.make()
    const n = q.getModuleCount(), c = (n - 5) / 2, out = []
    const finder = (x, y) => [[0, 0], [n - 7, 0], [0, n - 7]].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7)
    const logo = (x, y) => x >= c && x < c + 5 && y >= c && y < c + 5
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x) && !finder(x, y) && !logo(x, y)) out.push([x, y])
    return { n, cells: out }
  }, [seed])
  const F = ({ x, y }) => <g transform={`translate(${x} ${y})`}><rect width="7" height="7" rx="1.6" fill="#0D0D1A" /><rect x="1" y="1" width="5" height="5" rx="1.1" fill="#fff" /><rect x="2" y="2" width="3" height="3" rx=".7" fill="#6C2BD9" /></g>
  const c = (n - 5) / 2
  return (
    <svg width={size} height={size} viewBox={`-2 -2 ${n + 4} ${n + 4}`} className="qr" role="img" aria-label={'QR ' + seed}>
      <rect x="-2" y="-2" width={n + 4} height={n + 4} rx="3" fill="#fff" />
      {cells.map(([x, y]) => <rect key={x + '-' + y} x={x + 0.04} y={y + 0.04} width=".92" height=".92" rx=".22" fill="#0D0D1A" />)}
      <F x={0} y={0} /><F x={n - 7} y={0} /><F x={0} y={n - 7} />
      <g transform={`translate(${c - 10} ${c - 10})`}>
        <rect x="10" y="10" width="5" height="5" rx="1.2" fill="#fff" />
        <path d="M10.9 13.9l.5-3 1.1 1.1 .5-1.7.5 1.7 1.1-1.1.5 3z" fill="#D6B46A" />
      </g>
    </svg>
  )
}

export function Empty({ icon = 'heart', title, sub, action, onAction }) {
  return (
    <motion.div className="empty" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: EASE }}>
      <div className="empty-ic"><Icon n={icon} size={30} sw={1.5} /></div>
      <h3>{title}</h3>
      {sub && <p>{sub}</p>}
      {action && <button className="btn btn-primary" onClick={onAction}>{action}</button>}
    </motion.div>
  )
}

export const stagger = { hidden: {}, show: { transition: { staggerChildren: 0.075, delayChildren: 0.05 } } }
export const rise = { hidden: { opacity: 0, y: 26 }, show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: EASE } } }
