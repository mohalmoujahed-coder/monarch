// Seeds the unified MONARCH database. Run: node server/seed.js [--reset] [--clean]
//  --reset  delete the DB file and rebuild
//  --clean  seed catalogue/geography/accounts only (no historical activity)
import fs from 'node:fs'
import { buildGeo } from './seed/geo.js'
import { hashPassword, MERCHANT_PERMS, PERMISSIONS } from './auth.js'

const direct = !!(process.argv[1] && process.argv[1].endsWith('seed.js'))
const args = direct ? process.argv.slice(2) : []
let dbm
if (args.includes('--reset')) {
  const { DB_FILE } = await import('./db.js').then(m => { m.db.close(); return m })
  for (const f of [DB_FILE, DB_FILE + '-wal', DB_FILE + '-shm']) if (fs.existsSync(f)) fs.unlinkSync(f)
  dbm = await import('./db.js?reset=' + Date.now())
} else dbm = await import('./db.js')
const { db, now, setSetting } = dbm
const D = await import('../src/data.js')

export function seed({ clean = false, production = null } = {}) {
  if (db.prepare('SELECT COUNT(*) c FROM geo').get().c > 0) { console.log('DB already seeded'); return }
  // deterministic PRNG
  let s = 20261124
  const rnd = () => { s |= 0; s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1))
  const pick = a => a[Math.floor(rnd() * a.length)]
  const T = now(), DAY = 864e5, LAUNCH = T - 420 * DAY

  const tx = db.transaction(() => {
    // ── Geography ──
    const geo = buildGeo()
    const gi = db.prepare('INSERT INTO geo(id,parent_id,level,ar,en,slug,lat,lng,sort,alt) VALUES(@id,@parent_id,@level,@ar,@en,@slug,@lat,@lng,@sort,@alt)')
    geo.forEach(r => gi.run(r))
    const byId = Object.fromEntries(geo.map(r => [r.id, r]))
    const govOf = id => { let r = byId[id]; while (r && r.parent_id) r = byId[r.parent_id]; return r }
    const locs = geo.filter(r => r.level === 'locality')
    const findLoc = (govSlug, arName) => locs.find(l => l.ar === arName && govOf(l.id).slug === govSlug)

    // ── Sections & categories ──
    const SECS = [['restaurants', 'المطاعم', 'Restaurants'], ['cafes', 'الكافيهات', 'Cafés'], ['products', 'المنتجات', 'Products'], ['tourism', 'السياحة والترفيه', 'Tourism & Entertainment']]
    SECS.forEach(([k, ar, en], i) => db.prepare('INSERT INTO sections(key,ar,en,sort,visible) VALUES(?,?,?,?,1)').run(k, ar, en, i))
    const ci = db.prepare('INSERT INTO categories(section,parent_id,key,ar,en,sort,visible) VALUES(?,?,?,?,?,?,1)')
    ;[['restaurants', D.REST_CATS], ['cafes', D.CAFE_CATS], ['products', D.PROD_CATS]].forEach(([sec, cats]) =>
      cats.slice(1).forEach(([k, ar, en], i) => ci.run(sec, null, k, ar, en, i)))
    D.TOUR_CATS.slice(1).forEach(([k, ar, en], i) => {
      const pid = ci.run('tourism', null, k, ar, en, i).lastInsertRowid
      D.TOUR_SUBS[k].forEach(([sk, sar, sen], j) => ci.run('tourism', pid, sk, sar, sen, j))
    })

    // ── Accounts: owner + admin ──
    const ui = db.prepare(`INSERT INTO users(role,name,email,phone,password_hash,status,is_owner,permissions,merchant_id,locality_id,device_id,created_at,last_seen_at)
      VALUES(@role,@name,@email,@phone,@password_hash,@status,@is_owner,@permissions,@merchant_id,@locality_id,@device_id,@created_at,@last_seen_at)`)
    const U = o => ui.run({ status: 'active', is_owner: 0, permissions: '[]', merchant_id: null, locality_id: null, device_id: null, email: null, phone: null, password_hash: null, last_seen_at: null, ...o }).lastInsertRowid
    // ── Production: geography + sections/categories + the owner only. No merchants, offers, customers, reviews or activity. ──
    if (production) {
      const o = production.owner
      U({ role: 'super_admin', name: o.name || 'مالك المنصة', email: o.email, phone: o.phone || null, password_hash: hashPassword(o.password), is_owner: 1, created_at: T })
      setSetting('general', { appName: 'MONARCH', supportPhone: '', supportEmail: '', currency: 'SYP', defaultCommission: 10, nearbyRadiusKm: 25, maintenance: false })
      setSetting('environment', 'production'); setSetting('seeded_at', T)
      return
    }

    const ownerId = U({ role: 'super_admin', name: 'مالك المنصة', email: 'owner@monarch.app', phone: '+963900000001', password_hash: hashPassword('Monarch@2026'), is_owner: 1, created_at: LAUNCH })
    U({ role: 'admin', name: 'سارة — العمليات', email: 'ops@monarch.app', phone: '+963900000002', password_hash: hashPassword('Admin@2026'), created_at: LAUNCH + 20 * DAY,
      permissions: JSON.stringify(['dashboard.view', 'users.view', 'merchants.view', 'offers.view', 'offers.manage', 'offers.approve', 'support.manage', 'notifications.send']) })

    // ── Merchants (from the approved catalogue) ──
    const mi = db.prepare(`INSERT INTO merchants(slug,type,category,sub,name_ar,name_en,tagline_ar,tagline_en,desc_ar,desc_en,logo_text,logo_text_en,logo_color,cover,gallery,phone,email,address_ar,address_en,
      locality_id,lat,lng,hours,socials,services,nationwide,operating_areas,status,commission_rate,permissions,rating_seed,reviews_seed,created_at,approved_at)
      VALUES(@slug,@type,@category,@sub,@name_ar,@name_en,@tagline_ar,@tagline_en,@desc_ar,@desc_en,@logo_text,@logo_text_en,@logo_color,@cover,@gallery,@phone,@email,@address_ar,@address_en,
      @locality_id,@lat,@lng,@hours,@socials,@services,@nationwide,@operating_areas,@status,@commission_rate,@permissions,@rating_seed,@reviews_seed,@created_at,@approved_at)`)
    const bi = db.prepare('INSERT INTO branches(merchant_id,name_ar,name_en,locality_id,address,lat,lng,hours,phone,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,?)')
    const TYPE = { restaurant: 'restaurant', cafe: 'cafe', store: 'store', tourism: 'tourism' }
    const SERV = {
      bowling: [['مسارات بولينغ احترافية', 'Pro bowling lanes'], ['ركن مشروبات ووجبات خفيفة', 'Drinks & snacks bar'], ['حفلات أعياد الميلاد', 'Birthday parties'], ['بطولات أسبوعية', 'Weekly tournaments']],
      billiards: [['طاولات بلياردو احترافية', 'Pro billiard tables'], ['صالة VIP خاصة', 'Private VIP room'], ['ضيافة ومشروبات', 'Hospitality & drinks']],
      playstation: [['أجهزة PS5 وشاشات 85 إنش', 'PS5 & 85-inch screens'], ['غرف خاصة للمجموعات', 'Private group rooms'], ['بطولات FIFA أسبوعية', 'Weekly FIFA tournaments']],
      vr: [['أكثر من 30 لعبة VR', '30+ VR games'], ['تجارب للعائلة', 'Family experiences'], ['محاكي سباقات', 'Racing simulator']],
      escape: [['4 غرف بقصص مختلفة', '4 themed rooms'], ['مستويات للمبتدئين والمحترفين', 'Beginner to expert levels'], ['تصوير لحظة الفوز', 'Victory photo moment']],
      amusement: [['ألعاب للأطفال والكبار', 'Rides for kids & adults'], ['دولاب الهواء', 'Ferris wheel'], ['مطاعم وأكشاك', 'Food court'], ['مواقف سيارات مجانية', 'Free parking']],
      resorts: [['مسبح لا متناهٍ', 'Infinity pool'], ['سبا وساونا', 'Spa & sauna'], ['مطعم بإطلالة جبلية', 'Mountain-view restaurant'], ['نشاطات للأطفال', 'Kids activities']],
      chalets: [['مسبح خاص لكل شاليه', 'Private pool per chalet'], ['منطقة شواء', 'BBQ area'], ['حديقة وبستان', 'Garden & orchard'], ['واي فاي مجاني', 'Free Wi-Fi']],
      heritage: [['مرشد سياحي مختص', 'Professional guide'], ['نقل مكيّف ذهاباً وإياباً', 'Air-conditioned transport'], ['زيارة الأديرة التاريخية', 'Historic monasteries visit'], ['غداء تقليدي', 'Traditional lunch']],
      horse: [['مدربون معتمدون', 'Certified coaches'], ['خيول عربية أصيلة', 'Purebred Arabian horses'], ['دروس للأطفال', 'Kids lessons'], ['جولات في الطبيعة', 'Nature trail rides']],
      pools: [['مسبح أولمبي ومسبح أطفال', 'Olympic & kids pools'], ['منقذون محترفون', 'Professional lifeguards'], ['كافيتيريا', 'Cafeteria'], ['خزائن آمنة', 'Safe lockers']],
    }
    const merchants = {}
    D.VENDORS.forEach((v, idx) => {
      const nationwide = v.city === 'all'
      const gslug = nationwide ? 'damascus' : v.city
      const loc = findLoc(gslug, v.area[0]) || locs.find(l => govOf(l.id).slug === gslug)
      const jit = () => (rnd() - 0.5) * 0.004
      const created = LAUNCH + ri(0, 60) * DAY
      const id = mi.run({
        slug: v.id, type: TYPE[v.type], category: v.cat, sub: v.sub || null, name_ar: v.name.ar, name_en: v.name.en,
        tagline_ar: v.tagline.ar, tagline_en: v.tagline.en, desc_ar: null, desc_en: null,
        logo_text: v.logo[0], logo_text_en: v.logo[1], logo_color: v.logo[2], cover: v.img, gallery: JSON.stringify(v.gallery || []),
        phone: `+963 11 ${ri(200, 799)} ${ri(1000, 9999)}`, email: `${v.id}@merchant.monarch.app`,
        address_ar: `${v.area[0]}، الشارع الرئيسي`, address_en: `Main street, ${v.area[1]}`,
        locality_id: loc.id, lat: loc.lat + jit(), lng: loc.lng + jit(), hours: v.hours,
        socials: JSON.stringify({ instagram: '@' + v.id + '.sy', facebook: v.id + '.sy' }),
        services: JSON.stringify((SERV[v.sub] || []).map(([ar, en]) => ({ ar, en }))),
        nationwide: nationwide ? 1 : 0, operating_areas: '[]', status: 'active', commission_rate: [8, 10, 12, 15][idx % 4],
        permissions: JSON.stringify(MERCHANT_PERMS), rating_seed: v.rating, reviews_seed: Math.round(v.reviews * 0.9), created_at: created, approved_at: created + DAY,
      }).lastInsertRowid
      merchants[v.id] = { id, v, loc, created }
      bi.run(id, 'الفرع الرئيسي', 'Main branch', loc.id, `${v.area[0]}`, loc.lat, loc.lng, v.hours, null, created)
      if (['jamr', 'smash', 'origin', 'luna'].includes(v.id)) {
        const l2 = v.id === 'luna' ? findLoc('rif-dimashq', 'جرمانا') : findLoc('rif-dimashq', pick(['جرمانا', 'قدسيا', 'صحنايا', 'التل']))
        bi.run(id, 'فرع ' + l2.ar, l2.en + ' branch', l2.id, l2.ar, l2.lat, l2.lng, v.hours, null, created + 90 * DAY)
      }
      U({ role: 'merchant', name: v.name.ar, email: `${v.id}@merchant.monarch.app`, phone: `+96393${String(1000000 + idx * 7919).slice(-7)}`, password_hash: hashPassword('Merchant@2026'), merchant_id: id, created_at: created })
    })
    // pending & rejected registrations (to exercise the approval workflow)
    const pend = (slug, type, cat, sub, ar, en, locName, status) => {
      const loc = findLoc('rif-dimashq', locName)
      const id = mi.run({ slug, type, category: cat, sub, name_ar: ar, name_en: en, tagline_ar: null, tagline_en: null, desc_ar: null, desc_en: null, logo_text: ar[0], logo_text_en: en[0], logo_color: '#2A1458',
        cover: null, gallery: '[]', phone: '+963 11 555 0101', email: slug + '@example.com', address_ar: locName, address_en: loc.en, locality_id: loc.id, lat: loc.lat, lng: loc.lng, hours: '10:00 – 22:00',
        socials: '{}', services: '[]', nationwide: 0, operating_areas: '[]', status, commission_rate: 10, permissions: JSON.stringify(MERCHANT_PERMS), rating_seed: 0, reviews_seed: 0, created_at: T - ri(1, 4) * DAY, approved_at: null }).lastInsertRowid
      U({ role: 'merchant', name: ar, email: slug + '@example.com', password_hash: hashPassword('Merchant@2026'), merchant_id: id, created_at: T - 2 * DAY })
    }
    pend('snowpark', 'tourism', 'games', 'familyfun', 'سنو بارك', 'Snow Park', 'التل', 'pending')
    pend('saidnaya-view', 'restaurant', 'arabic', null, 'مطعم إطلالة صيدنايا', 'Saidnaya View', 'صيدنايا', 'pending')
    pend('quickmart', 'store', 'daily', null, 'كويك مارت', 'Quick Mart', 'عربين', 'rejected')

    // ── Offers ──
    const oi = db.prepare(`INSERT INTO offers(slug,merchant_id,branch_id,title_ar,title_en,desc_ar,desc_en,img,gallery,old_price,price,terms_ar,terms_en,starts_at,ends_at,max_claims,featured,exclusive,popular,status,created_by,created_at,updated_at)
      VALUES(@slug,@merchant_id,NULL,@title_ar,@title_en,NULL,NULL,@img,@gallery,@old_price,@price,'[]','[]',@starts_at,@ends_at,@max_claims,@featured,@exclusive,@popular,@status,@created_by,@created_at,@updated_at)`)
    const offers = []
    const HERO = ['o13', 'p1', 'o22', 't7']
    D.OFFERS.forEach(o => {
      const m = merchants[o.v]
      const st = Math.max(m.created + 2 * DAY, LAUNCH + ri(5, 40) * DAY)
      const id = oi.run({ slug: o.id, merchant_id: m.id, title_ar: o.title.ar, title_en: o.title.en, img: o.img, gallery: JSON.stringify(o.gallery && o.gallery.length > 1 && D.OFFERS.find(x => x.id === o.id).gallery || []),
        old_price: o.old, price: o.price, starts_at: st, ends_at: T + o.endsIn * 3600e3 - 17 * 60e3, max_claims: null,
        featured: HERO.includes(o.id) ? 1 : 0, exclusive: o.tags.includes('exclusive') ? 1 : 0, popular: o.tags.includes('popular') ? 1 : 0,
        status: 'active', created_by: ownerId, created_at: st, updated_at: st }).lastInsertRowid
      offers.push({ id, m, o, weight: o.sold, starts: st, ends: T + o.endsIn * 3600e3 })
    })
    // expired (historical) offers
    ;[['yasmin', 'إفطار رمضاني لشخصين', 'Ramadan Iftar for Two', 140000, 91000, 'r-arabic'], ['origin', 'صيف القهوة الباردة', 'Cold Brew Summer', 35000, 22750, 'c-v60'], ['dor', 'عطر الصيف 50 مل', 'Summer Scent 50ml', 400000, 280000, 'p-perfume'],
      ['luna', 'افتتاح الموسم الصيفي', 'Summer Season Opening', 120000, 72000, 't-amusement'], ['smash', 'برجر الجمعة السوداء', 'Black Friday Burger', 60000, 30000, 'r-burger'], ['bloudan', 'عطلة الربيع', 'Spring Break Stay', 1000000, 650000, 't-resort']]
      .forEach(([v, ar, en, old, price, img], i) => {
        const m = merchants[v], st = LAUNCH + (40 + i * 50) * DAY, en_ = st + ri(20, 40) * DAY
        const id = oi.run({ slug: 'x' + (i + 1), merchant_id: m.id, title_ar: ar, title_en: en, img, gallery: '[]', old_price: old, price, starts_at: st, ends_at: en_, max_claims: 500, featured: 0, exclusive: 0, popular: 0, status: 'active', created_by: ownerId, created_at: st, updated_at: st }).lastInsertRowid
        offers.push({ id, m, o: { old, price }, weight: 300, starts: st, ends: en_ })
      })
    // pending merchant submissions
    ;[['jamr', 'سندويش شاورما عائلي ×4', 'Family Shawarma ×4', 80000, 56000, 'r-grill'], ['pixel', 'ليلة البطولة — 8 ساعات', 'Tournament Night — 8h', 90000, 54000, 't-gaming']].forEach(([v, ar, en, old, price, img], i) => {
      const m = merchants[v]
      oi.run({ slug: 'm' + (900 + i), merchant_id: m.id, title_ar: ar, title_en: en, img, gallery: '[]', old_price: old, price, starts_at: T, ends_at: T + 30 * DAY, max_claims: 200, featured: 0, exclusive: 0, popular: 0, status: 'pending', created_by: null, created_at: T - 3600e3 * (i + 2), updated_at: T })
    })

    // ── Settings ──
    setSetting('general', { appName: 'MONARCH', supportPhone: '+963 11 000 2026', supportEmail: 'care@monarch.app', currency: 'SYP', defaultCommission: 10, nearbyRadiusKm: 25, maintenance: false, allowRegistration: true })
    setSetting('seeded_at', T)

    // ── Banners ──
    const bn = db.prepare('INSERT INTO banners(title_ar,title_en,sub_ar,sub_en,media,media_type,placement,link_type,link_value,geo_id,section,starts_at,ends_at,sort,active,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?)')
    bn.run('عالم السياحة والترفيه', 'Tourism & Entertainment', 'خصومات حتى 40% على المنتجعات والألعاب', 'Up to 40% off resorts & games', 't-amusement', 'image', 'home', 'section', 'tourism', null, null, T - 10 * DAY, T + 40 * DAY, 0, T - 10 * DAY)
    bn.run('ويكند بلودان', 'Bloudan Weekend', 'ليلة فاخرة بإطلالة جبلية', 'A luxe night with mountain views', 't-resort', 'image', 'home', 'offer', 't7', null, null, T - 5 * DAY, T + 25 * DAY, 1, T - 5 * DAY)

    if (clean) return
    // ── Customers & activity history ──
    const FN = ['محمد', 'أحمد', 'لين', 'نور', 'سارة', 'رهف', 'عمر', 'يزن', 'تيم', 'ريم', 'هبة', 'جود', 'كريم', 'مايا', 'علي', 'حلا', 'ليث', 'دانة', 'سامر', 'رنا', 'زين', 'غنى', 'باسل', 'شام', 'مجد', 'ياسمين', 'وسيم', 'لمى', 'فادي', 'جنى']
    const LN = ['الحلبي', 'الشامي', 'العلي', 'الخطيب', 'الحسن', 'المصري', 'النجار', 'الأحمد', 'السيد', 'الصباغ', 'القاسم', 'الدمشقي', 'العمر', 'الزعبي', 'حداد', 'عيسى', 'الحمصي', 'الخوري']
    const hotLocs = [...locs.filter(l => govOf(l.id).slug === 'damascus'), ...locs.filter(l => govOf(l.id).slug === 'rif-dimashq').slice(0, 120)]
    const NCUST = 1400
    const custs = []
    for (let i = 0; i < NCUST; i++) {
      // growth curve: more sign-ups recently
      const age = Math.pow(rnd(), 1.6) * 418
      const created = T - age * DAY - ri(0, 86400) * 1000
      const loc = rnd() < 0.55 ? pick(hotLocs.slice(0, 18)) : pick(hotLocs)
      const name = pick(FN) + ' ' + pick(LN)
      const status = rnd() < 0.012 ? 'banned' : rnd() < 0.01 ? 'disabled' : 'active'
      const id = U({ role: 'customer', name, email: rnd() < 0.6 ? `user${i + 1}@mail.sy` : null, phone: '+9639' + String(30000000 + i * 4561).slice(-8), password_hash: null, status, locality_id: loc.id, device_id: 'seed-' + i, created_at: Math.round(created) })
      custs.push({ id, created, loc, engaged: rnd() })
    }
    const ev = db.prepare('INSERT INTO events(type,user_id,offer_id,merchant_id,banner_id,locality_id,meta,created_at) VALUES(?,?,?,?,?,?,?,?)')
    const cl = db.prepare('INSERT INTO claims(code,offer_id,user_id,merchant_id,branch_id,status,created_at,redeemed_at,redeemed_by) VALUES(?,?,?,?,?,?,?,?,?)')
    const trx = db.prepare('INSERT INTO transactions(claim_id,merchant_id,offer_id,user_id,branch_id,gross,discount,commission_rate,commission,merchant_net,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    const fav = db.prepare('INSERT OR IGNORE INTO favorites(user_id,offer_id,created_at) VALUES(?,?,?)')
    const branchOf = db.prepare('SELECT id FROM branches WHERE merchant_id=? ORDER BY id LIMIT 1')
    const rate = Object.fromEntries(Object.values(merchants).map(m => [m.id, db.prepare('SELECT commission_rate r FROM merchants WHERE id=?').get(m.id).r]))
    const totalW = offers.reduce((a, b) => a + b.weight, 0)
    const pickOffer = t => { for (let k = 0; k < 6; k++) { let r = rnd() * totalW; for (const of of offers) { r -= of.weight; if (r <= 0) { if (t >= of.starts && t <= Math.min(of.ends, T)) return of; break } } } return null }
    const code = () => 'MON-' + Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[ri(0, 31)]).join('') + '-' + Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[ri(0, 31)]).join('')
    let nClaims = 0
    for (let d = 418; d >= 0; d--) {
      const dayStart = T - d * DAY
      const existing = custs.filter(c => c.created <= dayStart)
      if (!existing.length) continue
      const active = existing.filter(c => rnd() < 0.05 + c.engaged * 0.16)
      for (const c of active) {
        const t0 = Math.min(T - 60e3, dayStart - ri(0, 20 * 3600) * 1000)
        if (t0 < c.created) continue
        ev.run('app_open', c.id, null, null, null, c.loc.id, null, t0)
        const views = ri(1, 4)
        for (let k = 0; k < views; k++) {
          const of = pickOffer(t0); if (!of) continue
          const tv = t0 + k * 45e3
          if (rnd() < 0.35) ev.run('vendor_view', c.id, null, of.m.id, null, c.loc.id, null, tv)
          ev.run('offer_view', c.id, of.id, of.m.id, null, c.loc.id, null, tv + 5e3)
          if (rnd() < 0.12) fav.run(c.id, of.id, tv + 8e3)
          if (rnd() < 0.2) {
            const tc = tv + 20e3
            const trCand = tc + ri(1, 72) * 3600e3
            const redeemed = trCand < T - 60e3 && rnd() < 0.68   // redemptions never pile up at seed time
            const tr = redeemed ? trCand : null
            const br = branchOf.get(of.m.id).id
            const cid = cl.run(code(), of.id, c.id, of.m.id, br, redeemed ? 'redeemed' : 'claimed', tc, tr, null).lastInsertRowid
            nClaims++
            if (redeemed) {
              const r = rate[of.m.id], gross = of.o.price, com = Math.round(gross * r / 100)
              trx.run(cid, of.m.id, of.id, c.id, br, gross, of.o.old - of.o.price, r, com, gross - com, tr)
            }
          }
        }
      }
    }
    // banners impressions/clicks
    const banners = db.prepare('SELECT id, starts_at FROM banners').all()
    for (const b of banners) for (let i = 0; i < 900; i++) { const c = pick(custs); const t = b.starts_at + rnd() * (T - b.starts_at); ev.run('banner_imp', c.id, null, null, b.id, c.loc.id, null, t); if (rnd() < 0.07) ev.run('banner_click', c.id, null, null, b.id, c.loc.id, null, t + 3e3) }
    // searches
    ;['مشاوي', 'بولينغ', 'كنافة', 'عطور', 'منتجع', 'قهوة', 'برجر', 'بلودان'].forEach(q => { for (let i = 0; i < ri(20, 90); i++) { const c = pick(custs); ev.run('search', c.id, null, null, null, c.loc.id, JSON.stringify({ q }), T - rnd() * 60 * DAY) } })

    // reviews
    const RV = [[5, 'تجربة رائعة والخدمة ممتازة، أنصح بها بشدة'], [5, 'العرض حقيقي والأسعار مناسبة جداً'], [4, 'جيد جداً، لكن الانتظار كان طويلاً قليلاً'], [5, 'من أفضل الأماكن في المنطقة'], [3, 'التجربة مقبولة، أتمنى تحسين التنظيم'], [4, 'أجواء جميلة وفريق محترف'], [2, 'لم يتم قبول الرمز من أول مرة، احتجت للاتصال']]
    const rvi = db.prepare('INSERT INTO reviews(merchant_id,user_id,rating,text,reply,replied_at,created_at) VALUES(?,?,?,?,?,?,?)')
    Object.values(merchants).forEach(m => { for (let i = 0; i < ri(3, 6); i++) { const [r, tx_] = pick(RV); const t = T - ri(1, 90) * DAY; const replied = rnd() < 0.4; rvi.run(m.id, pick(custs).id, r, tx_, replied ? 'شكراً لك! يسعدنا رأيك ونتطلع لزيارتك مجدداً.' : null, replied ? t + DAY : null, t) } })

    // payouts (settlements of platform commission)
    const pay = db.prepare('INSERT INTO payouts(merchant_id,amount,direction,method,reference,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)')
    Object.values(merchants).forEach(m => {
      const due = db.prepare('SELECT COALESCE(SUM(commission),0) c FROM transactions WHERE merchant_id=? AND created_at < ?').get(m.id, T - 30 * DAY).c
      if (due > 0) pay.run(m.id, Math.round(due * 0.85 / 1000) * 1000, 'merchant_to_platform', pick(['bank', 'cash', 'syriatel_cash']), 'SET-' + ri(10000, 99999), 'تسوية عمولات', ownerId, T - ri(5, 25) * DAY)
    })

    // notifications history
    const ni = db.prepare('INSERT INTO notifications(title_ar,title_en,body_ar,body_en,kind,target_type,target_value,offer_id,sent_by,recipients,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    const nCust = custs.length
    ni.run('عرض حصري جديد', 'New exclusive offer', 'قائمة التذوق في ميزون نوار بخصم 40% — لفترة محدودة', 'Maison Noir tasting menu at 40% off — limited time', 'new_offer', 'all', null, offers.find(x => x.o.id === 'o12')?.id, ownerId, nCust, T - 26 * 3600e3)
    ni.run('ينتهي قريباً', 'Ending soon', 'عرض سماش برجر المزدوج ينتهي خلال ساعات', 'Double Smash Burger ends in a few hours', 'expiring', 'all', null, offers.find(x => x.o.id === 'o7')?.id, ownerId, nCust, T - 3 * 3600e3)
    ni.run('عالم جديد: السياحة والترفيه', 'New world: Tourism & Entertainment', 'اكتشف منتجعات وألعاب وتجارب بخصومات حتى 40%', 'Discover resorts, games and experiences up to 40% off', 'marketing', 'all', null, null, ownerId, nCust, T - 2 * 3600e3)

    // tickets
    const ti = db.prepare('INSERT INTO tickets(kind,channel,from_user_id,merchant_id,offer_id,subject,status,priority,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    const tm = db.prepare('INSERT INTO ticket_messages(ticket_id,user_id,author_role,body,created_at) VALUES(?,?,?,?,?)')
    const tk = (kind, channel, uid, mid, subject, body, status, role = 'customer') => { const t = T - ri(2, 72) * 3600e3; const id = ti.run(kind, channel, uid, mid, null, subject, status, kind === 'complaint' ? 'high' : 'normal', t, t).lastInsertRowid; tm.run(id, uid, role, body, t); return id }
    tk('complaint', 'admin', custs[5].id, merchants.smash.id, 'لم يُقبل رمز العرض', 'ذهبت إلى الفرع ورفضوا الرمز بحجة انتهاء العرض رغم أنه ما زال فعالاً.', 'open')
    tk('support', 'admin', custs[9].id, null, 'تغيير رقم الهاتف', 'أرغب بتغيير رقم الهاتف المرتبط بحسابي.', 'open')
    tk('inquiry', 'merchant', custs[12].id, merchants.bloudan.id, 'هل يشمل العرض الأطفال؟', 'مرحباً، هل عرض الليلة لشخصين يسمح بإضافة طفل؟', 'open')
    tk('inquiry', 'merchant', custs[17].id, merchants.yasmin.id, 'حجز طاولة', 'هل يمكن حجز طاولة مسبقاً مع العرض؟', 'closed')
    const mu = db.prepare('SELECT id FROM users WHERE merchant_id=?').get(merchants.lumiere.id).id
    tk('support', 'admin', mu, merchants.lumiere.id, 'طلب تعديل نسبة العمولة', 'نرغب بمراجعة نسبة العمولة للربع القادم.', 'open', 'merchant')
    console.log('claims seeded', nClaims)
  })
  tx()
  const c = q => db.prepare(q).get().c
  console.log({ geo: c('SELECT COUNT(*) c FROM geo'), localities: c("SELECT COUNT(*) c FROM geo WHERE level='locality'"), merchants: c('SELECT COUNT(*) c FROM merchants'), offers: c('SELECT COUNT(*) c FROM offers'), users: c('SELECT COUNT(*) c FROM users'), events: c('SELECT COUNT(*) c FROM events'), tx: c('SELECT COUNT(*) c FROM transactions') })
}

if (direct) seed({ clean: args.includes('--clean') })
