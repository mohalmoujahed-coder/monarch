import { motion } from 'framer-motion'
import { useApp, MORPH, haptic } from './ctx'
import { vendorById, bestOffer, offersOf } from './data'
import { Img, Icon, Stars, Price, Badge, HeartButton, VendorLogo, CountdownChip, useFmt } from './ui'

export const lidOf = (ctx, id) => `m-${ctx}-${id}`

export function Media({ ctx, offer, img, r = 20, className = '', hi = false, children, eager }) {
  return (
    <motion.div layoutId={lidOf(ctx, offer.id)} className={'media ' + className} style={{ borderRadius: r }} transition={MORPH}>
      <Img name={img || offer.img} hi={hi} eager={eager} className="fill" />
      {children}
    </motion.div>
  )
}

const lift = { whileHover: { y: -4 }, whileTap: { scale: 0.975 }, transition: { type: 'spring', stiffness: 400, damping: 28 } }

function useOpen(ctx, offer) {
  const { openOffer } = useApp()
  return () => { haptic(6); openOffer(offer.id, ctx) }
}

// Exclusive — dark royal card with gold accents
export function ExclusiveCard({ offer, ctx }) {
  const { L, t } = useApp()
  const vd = vendorById[offer.v]
  const open = useOpen(ctx, offer)
  return (
    <motion.article className="x-card" onClick={open} {...lift}>
      <Media ctx={ctx} offer={offer} r={26} className="x-media">
        <div className="x-shade" />
      </Media>
      <div className="x-top">
        <span className="x-tag"><Icon n="crown" size={12} sw={2} />{t('exclusiveTag')}</span>
        <HeartButton id={offer.id} glass size={17} />
      </div>
      <div className="x-body">
        <div className="x-vendor"><VendorLogo vendor={vd} size={26} />{L(vd.name)}</div>
        <h3>{L(offer.title)}</h3>
        <div className="x-foot">
          <Price offer={offer} size="md" />
          <Badge pct={offer.pct} variant="gold" />
        </div>
      </div>
    </motion.article>
  )
}

// Generic horizontal card (popular / restaurants / ending soon)
export function OfferCard({ offer, ctx, width = 236, countdown = false, rank }) {
  const { L } = useApp()
  const vd = vendorById[offer.v]
  const open = useOpen(ctx, offer)
  return (
    <motion.article className="o-card" style={{ width }} onClick={open} {...lift}>
      <div className="o-media-wrap">
        <Media ctx={ctx} offer={offer} r={20} className="o-media" />
        <div className="o-over">
          <Badge pct={offer.pct} variant="purple" />
          <HeartButton id={offer.id} glass size={16} />
        </div>
        {countdown && <div className="o-cd"><CountdownChip expires={offer.expires} dark /></div>}
        {rank && <span className="o-rank">{rank}</span>}
      </div>
      <div className="o-body">
        <h3 className="clamp1">{L(offer.title)}</h3>
        <div className="o-meta"><span className="clamp1">{L(vd.name)}</span><Stars value={vd.rating} small /></div>
        <Price offer={offer} size="sm" />
      </div>
    </motion.article>
  )
}

// Café mini (home)
export function CafeMini({ offer, ctx }) {
  const { L, t } = useApp()
  const vd = vendorById[offer.v]
  const open = useOpen(ctx, offer)
  return (
    <motion.article className="cafe-mini" onClick={open} {...lift}>
      <Media ctx={ctx} offer={offer} r={22} className="cm-media">
        <div className="cm-shade" />
      </Media>
      <div className="cm-top"><span className="pill-cream">{offer.pct}%</span></div>
      <div className="cm-body">
        <h4 className="clamp1">{L(vd.name)}</h4>
        <p className="clamp1">{L(offer.title)}</p>
        <span className="cm-dist"><Icon n="pin" size={12} sw={2} />{vd.dist} {t('km')}</span>
      </div>
    </motion.article>
  )
}

// Product card – grid & list
export function ProductCard({ offer, ctx, list = false }) {
  const { L, t } = useApp()
  const fmt = useFmt()
  const vd = vendorById[offer.v]
  const open = useOpen(ctx, offer)
  return (
    <motion.article layout className={'p-card' + (list ? ' list' : '')} onClick={open}
      whileTap={{ scale: 0.975 }} transition={{ layout: { type: 'spring', stiffness: 300, damping: 32 } }}>
      <motion.div layout="position" className="p-media-wrap">
        <Media ctx={ctx} offer={offer} r={list ? 18 : 22} className="p-media" />
        <div className="p-badge"><Badge pct={offer.pct} variant="purple" /></div>
        {!list && <HeartButton id={offer.id} className="p-heart" size={16} />}
      </motion.div>
      <motion.div layout="position" className="p-body">
        <span className="p-brand">{L(vd.name)}</span>
        <h3 className={list ? 'clamp2' : 'clamp1'}>{L(offer.title)}</h3>
        <div className="p-prices">
          <b>{fmt(offer.price)}</b>
          <s>{fmt(offer.old, false)}</s>
        </div>
        <span className="p-save">{t('save')} {fmt(offer.old - offer.price)}</span>
        {list && <div className="p-list-heart"><HeartButton id={offer.id} size={16} /></div>}
      </motion.div>
    </motion.article>
  )
}

// Compact row (nearby, search results, vendor offers)
export function RowCard({ offer, ctx, showDist = true, showVendor = true }) {
  const { L, t } = useApp()
  const vd = vendorById[offer.v]
  const open = useOpen(ctx, offer)
  return (
    <motion.article className="row-card" onClick={open} whileTap={{ scale: 0.98 }}>
      <Media ctx={ctx} offer={offer} r={16} className="row-media" />
      <div className="row-body">
        {showVendor && <span className="row-vendor">{L(vd.name)}</span>}
        <h3 className="clamp2">{L(offer.title)}</h3>
        <div className="row-meta">
          <Stars value={vd.rating} small />
          {showDist && <span className="muted"><Icon n="pin" size={12} sw={2} /> {vd.dist < 1 ? Math.round(vd.dist * 1000) + ' ' + t('m') : vd.dist + ' ' + t('km')}</span>}
        </div>
        <div className="row-foot"><Price offer={offer} size="sm" /><Badge pct={offer.pct} variant="soft" /></div>
      </div>
    </motion.article>
  )
}

// Restaurant (vendor) large card
export function RestaurantCard({ vendor, ctx }) {
  const { L, t, openVendor, openOffer, catName } = useApp()
  const best = bestOffer(vendor.id)
  const n = offersOf(vendor.id).length
  return (
    <motion.article className="r-card" onClick={() => { haptic(6); openVendor(vendor.id) }} {...lift}>
      <div className="r-media-wrap">
        <Media ctx={ctx} offer={best} img={vendor.img} r={26} className="r-media"><div className="r-shade" /></Media>
        <div className="r-over">
          <Badge pct={best.pct} variant="gold" />
          <HeartButton id={best.id} glass size={17} />
        </div>
        <div className="r-over-bottom">
          <span className="glass-pill"><Icon n="tag" size={13} sw={2} />{n} {t('offersCount')}</span>
          <span className="glass-pill"><Icon n="clock" size={13} sw={2} /><span className="ltr">{vendor.hours}</span></span>
        </div>
      </div>
      <div className="r-body">
        <div className="r-head">
          <VendorLogo vendor={vendor} size={46} />
          <div className="r-title">
            <h3>{L(vendor.name)}</h3>
            <p><span>{catName('restaurant', vendor.cat)}</span><i>·</i><Icon n="pin" size={12} sw={2} />{L({ ar: vendor.area[0], en: vendor.area[1] })}</p>
          </div>
          <Stars value={vendor.rating} count={vendor.reviews} small />
        </div>
        <div className="r-deal">
          <div>
            <span className="r-deal-t clamp1">{L(best.title)}</span>
            <Price offer={best} size="md" />
          </div>
          <motion.button className="btn btn-warm" whileTap={{ scale: 0.94 }} onClick={e => { e.stopPropagation(); haptic(8); openOffer(best.id, ctx) }}>
            {t('viewOffer')}
          </motion.button>
        </div>
      </div>
    </motion.article>
  )
}

// Café card (section page) – cream / brown personality
export function CafeCard({ vendor, ctx, tall }) {
  const { L, t, openVendor } = useApp()
  const best = bestOffer(vendor.id)
  return (
    <motion.article className={'c-card' + (tall ? ' tall' : '')} onClick={() => { haptic(6); openVendor(vendor.id) }} {...lift}>
      <div className="c-media-wrap">
        <Media ctx={ctx} offer={best} img={vendor.img} r={24} className="c-media" />
        <span className="c-pct"><bdi dir="ltr">-{best.pct}%</bdi></span>
        <HeartButton id={best.id} glass size={15} className="c-heart" />
        <span className="c-dist"><Icon n="nav" size={11} sw={2.2} />{vendor.dist} {t('km')}</span>
      </div>
      <div className="c-body">
        <div className="c-row"><h3 className="clamp1">{L(vendor.name)}</h3><Stars value={vendor.rating} small /></div>
        <p className="clamp2"><Icon n="coffee" size={13} sw={1.9} />{L(best.title)}</p>
      </div>
    </motion.article>
  )
}
