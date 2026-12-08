import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useApp, EASE, haptic } from '../ctx'
import { OFFERS, offerById, vendorById, SETTINGS } from '../data'
import { Icon, Crown, Sheet, Empty, CountUp, VendorLogo, useFmt, stagger, rise } from '../ui'
import { ProductCard, RowCard } from '../cards'
import { api, online, refreshMe, startSession } from '../api'

const ago = (ts, lang) => { const m = Math.max(1, Math.round((Date.now() - ts) / 60000)); const rtf = new Intl.RelativeTimeFormat(lang === 'ar' ? 'ar-u-nu-latn' : 'en', { numeric: 'auto' }); return m < 60 ? rtf.format(-m, 'minute') : m < 1440 ? rtf.format(-Math.round(m / 60), 'hour') : rtf.format(-Math.round(m / 1440), 'day') }

export function Favorites() {
  const { t, favs, goTab } = useApp()
  const list = OFFERS.filter(o => favs.has(o.id) && (o.expires || o.endsAt || 0) > Date.now())
  return (
    <motion.div className="scroll favs" layoutScroll>
      <div className="page-head pad">
        <h1>{t('favTitle')} {list.length > 0 && <motion.span key={list.length} className="count-pill" initial={{ scale: 0.6 }} animate={{ scale: 1 }}>{list.length}</motion.span>}</h1>
        <p>{t('favSub')}</p>
      </div>
      {list.length ? (
        <motion.div layout className="pad pgrid list-pad">
          <AnimatePresence mode="popLayout">
            {list.map((o, i) => (
              <motion.div key={o.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.04 } }}
                exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.25 } }} transition={{ layout: { type: 'spring', stiffness: 320, damping: 32 } }}>
                <ProductCard offer={o} ctx="fav" />
              </motion.div>
            ))}
          </AnimatePresence>
        </motion.div>
      ) : (
        <Empty icon="heart" title={t('favEmpty')} sub={t('favEmptySub')} action={t('startExploring')} onAction={() => goTab('home')} />
      )}
    </motion.div>
  )
}

export function NotificationsSheet({ open, onClose }) {
  const { t, L, lang, openOffer } = useApp()
  const ic = ['crown', 'clock', 'check']
  const [list, setList] = useState(null)
  useEffect(() => {
    if (!open || !online.ok) return
    api.notifications().then(l => { setList(l); const unread = l.filter(n => !n.read).map(n => n.id); if (unread.length) api.readNotifications(unread).then(refreshMe) }).catch(() => setList([]))
  }, [open])
  const KIND_IC = { new_offer: 'crown', expiring: 'clock', marketing: 'sparkle', system: 'bell', direct: 'chat' }
  if (online.ok) return (
    <Sheet open={open} onClose={onClose} title={t('notifications')}>
      <div className="notif-list">
        {list && !list.length && <Empty icon="bell" title={t('noNotifs')} />}
        {(list || []).map((n, i) => (
          <motion.div key={n.id} className={'notif' + (n.read ? '' : ' unread') + (n.offer ? ' tap' : '')} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.06 + Math.min(i, 6) * 0.06 }}
            onClick={() => { if (n.offer && offerById[n.offer]) { onClose(); openOffer(n.offer, 'notif') } }}>
            <span className={'n-ic n' + (i % 3)}><Icon n={KIND_IC[n.kind] || 'bell'} size={18} sw={1.9} /></span>
            <div><b>{L(n.title)}</b><p>{L(n.body)}</p><small>{ago(n.at, lang)}</small></div>
          </motion.div>
        ))}
      </div>
    </Sheet>
  )
  return (
    <Sheet open={open} onClose={onClose} title={t('notifications')}>
      <div className="notif-list">
        {t('notifs').map(([h, b, time], i) => (
          <motion.div key={i} className={'notif' + (i < 2 ? ' unread' : '')} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.07 }}>
            <span className={'n-ic n' + i}><Icon n={ic[i]} size={18} sw={1.9} /></span>
            <div><b>{h}</b><p>{b}</p><small>{time}</small></div>
          </motion.div>
        ))}
      </div>
    </Sheet>
  )
}

export function Profile() {
  const { t, L, lang, setLang, theme, setTheme, favs, redeemed, goTab, setShowNotifs, notifCount, me } = useApp()
  const fmt = useFmt()
  const [sheet, setSheet] = useState(null)
  const redeemedOffers = redeemed.map(id => offerById[id]).filter(Boolean)
  const live = online.ok && me
  const total = live ? me.saved : 207750 + redeemedOffers.reduce((s, o) => s + (o.old - o.price), 0)
  const usedCount = live ? me.claims.filter(c => c.status === 'redeemed').length : redeemedOffers.length + 3
  const name = live ? (me.user.name || t('guest')) : t('profileName')
  const MENU = [
    ['heart', t('savedOffers'), favs.size, () => goTab('favorites')],
    ['ticket', t('redeemedOffers'), redeemedOffers.length || null, () => setSheet('redeemed')],
    ['history', t('history'), null, () => setSheet('history')],
    ['bell', t('notifications'), notifCount || null, () => setShowNotifs(true)],
    ['settings', t('settings'), null, () => setSheet('settings')],
    ['help', t('support'), null, () => setSheet('support')],
  ]
  return (
    <motion.div className="scroll profile" layoutScroll>
      <motion.div variants={stagger} initial="hidden" animate="show">
        <motion.div variants={rise} className="pad" style={{ paddingTop: 12 }}>
          <div className="pf-card">
            <div className="pf-glow" />
            <div className="pf-crown"><Crown size={120} id="pf" /></div>
            <div className="pf-top">
              <div className="avatar"><span>{live ? (me.user.name || 'M')[0].toUpperCase() : lang === 'ar' ? 'ل' : 'L'}</span></div>
              <div className="pf-id">
                <h2>{name}</h2>
                <span className="member"><Icon n="crown" size={12} sw={2.2} />{t('member')}</span>
              </div>
            </div>
            <div className="pf-stats">
              <div><b><CountUp to={favs.size} duration={0.8} /></b><span>{t('saved')}</span></div>
              <div><b><CountUp to={usedCount} duration={0.8} /></b><span>{t('redeemed')}</span></div>
              <div className="wide"><b><CountUp to={total} /> <small>{t('currency')}</small></b><span>{t('totalSaved')}</span></div>
            </div>
          </div>
        </motion.div>

        <motion.div variants={rise} className="pad">
          <div className="pref-card">
            <div className="pref-row">
              <span className="pref-l"><Icon n="globe" size={19} />{t('language')}</span>
              <div className="seg sm">
                {[['ar', 'العربية'], ['en', 'English']].map(([k, l]) => (
                  <button key={k} className={lang === k ? 'on' : ''} onClick={() => { setLang(k); haptic(8) }}>{lang === k && <motion.i layoutId="seg-lang" />}<span>{l}</span></button>
                ))}
              </div>
            </div>
            <div className="pref-row">
              <span className="pref-l"><Icon n={theme === 'dark' ? 'moon' : 'sun'} size={19} />{t('appearance')}</span>
              <div className="seg sm">
                {[['light', t('light')], ['dark', t('dark')]].map(([k, l]) => (
                  <button key={k} className={theme === k ? 'on' : ''} onClick={() => { setTheme(k); haptic(8) }}>{theme === k && <motion.i layoutId="seg-theme" />}<span>{l}</span></button>
                ))}
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div variants={rise} className="pad">
          <div className="menu">
            {MENU.map(([ic, label, badge, fn]) => (
              <motion.button key={label} className="menu-item" onClick={() => { haptic(5); fn() }} whileTap={{ scale: 0.98 }}>
                <span className="mi-ic"><Icon n={ic} size={19} sw={1.8} /></span>
                <span className="mi-t">{label}</span>
                {badge ? <span className="mi-badge">{badge}</span> : null}
                <Icon n="fwd" size={17} className="mi-arrow" />
              </motion.button>
            ))}
          </div>
        </motion.div>
        <motion.div variants={rise} className="pad">
          <button className="menu-item danger" onClick={() => { if (!online.ok) return; haptic(8); try { localStorage.removeItem('monarch-token'); localStorage.removeItem('monarch-device') } catch { } location.reload() }}><span className="mi-ic"><Icon n="logout" size={19} /></span><span className="mi-t">{t('logout')}</span></button>
          <p className="version">{t('version')}</p>
        </motion.div>
      </motion.div>

      <Sheet open={sheet === 'redeemed'} onClose={() => setSheet(null)} title={t('redeemedOffers')} tall>
        {live && me.claims.some(c => c.status === 'claimed') && (
          <div className="active-codes">
            <p className="sheet-label">{t('activeCodes')}</p>
            {me.claims.filter(c => c.status === 'claimed').map(c => (
              <div key={c.code} className="code-row"><div><b>{lang === 'ar' ? c.name_ar : c.name_en}</b><small>{lang === 'ar' ? c.title_ar : c.title_en || c.title_ar}</small></div><span className="mono">{c.code}</span></div>
            ))}
          </div>
        )}
        {redeemedOffers.length ? <div className="col gap12">{redeemedOffers.map(o => <RowCard key={o.id} offer={o} ctx="redeemed" />)}</div>
          : <Empty icon="ticket" title={t('noneYet')} />}
      </Sheet>
      <Sheet open={sheet === 'history'} onClose={() => setSheet(null)} title={t('history')}>
        <div className="hist">
          {live && !me.claims.length && <Empty icon="history" title={t('noneYet')} />}
          {live && me.claims.map(c => (
            <div key={c.code} className="hist-item"><span className={'hist-dot' + (c.status === 'redeemed' ? '' : ' pending')} /><div><b>{lang === 'ar' ? c.name_ar : c.name_en}</b><p>{lang === 'ar' ? c.title_ar : c.title_en || c.title_ar}</p><small className="mono hist-code">{c.code} · {t(c.status === 'redeemed' ? 'stRedeemed' : 'stClaimed')}</small></div><span className="hist-save">{c.status === 'redeemed' ? '+' + fmt(c.saved, false) : ''}</span></div>
          ))}
          {!live && t('historyItems').map(([v, o, s], i) => (
            <div key={i} className="hist-item"><span className="hist-dot" /><div><b>{v}</b><p>{o}</p></div><span className="hist-save">+{s}</span></div>
          ))}
        </div>
      </Sheet>
      <Sheet open={sheet === 'settings'} onClose={() => setSheet(null)} title={t('settings')}>
        {live ? <AccountForm me={me} onDone={() => setSheet(null)} /> : <div className="menu flat">
          {t('settingsItems').map((s, i) => <button key={s} className="menu-item"><span className="mi-ic"><Icon n={['user', 'card', 'shield'][i]} size={19} /></span><span className="mi-t">{s}</span><Icon n="fwd" size={17} className="mi-arrow" /></button>)}
        </div>}
      </Sheet>
      <Sheet open={sheet === 'support'} onClose={() => setSheet(null)} title={t('support')}>
        {live ? <SupportForm /> : <div className="menu flat">
          {t('supportItems').map((s, i) => <button key={s} className="menu-item"><span className="mi-ic"><Icon n={['help', 'chat', 'mail'][i]} size={19} /></span><span className="mi-t">{s}</span><Icon n="fwd" size={17} className="mi-arrow" /></button>)}
        </div>}
      </Sheet>
    </motion.div>
  )
}

// Account — profile in DB; optional upgrade from device account to a verified phone + password (or sign in on a new device).
// Phase 4: phone ownership is proven with an SMS code (server-side OTP) for sign-up, passwordless sign-in, password reset and account deletion.
const OTP_PURPOSE = { register: 'verify', otp: 'login', reset: 'reset', delete: 'delete' }
function AccountForm({ me, onDone }) {
  const { t } = useApp()
  const registered = me.user.registered
  const [mode, setMode] = useState(registered ? 'edit' : 'register')
  const [f, setF] = useState({ name: me.user.name || '', phone: me.user.phone || '', email: me.user.email || '', password: '', code: '' })
  const [sent, setSent] = useState(null) // { purpose, dev } once a code was sent
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = k => e => setF({ ...f, [k]: e.target.value })
  const switchMode = k => { setMode(k); setSent(null); setMsg(null); setF(x => ({ ...x, code: '', password: '' })) }
  const ERR = { exists: 'errExists', invalid: 'errInvalid', invalid_credentials: 'errCreds', too_many: 'errTooMany', too_soon: 'errTooSoon', otp_invalid: 'errOtp', otp_expired: 'errOtpExpired', otp_locked: 'errOtpLocked', otp_required: 'errOtp', confirm_required: 'errCreds', sms_failed: 'errSms' }
  const fail = e => setMsg({ ok: false, t: t(ERR[e.message] || 'errGeneric') })
  const otpOn = SETTINGS.otpEnabled !== false
  const needsCode = otpOn && mode in OTP_PURPOSE && !(mode === 'delete' && f.password)
  const sendCode = async () => {
    setMsg(null); setBusy(true)
    try { const r = await api.otpRequest(mode === 'delete' ? me.user.phone : f.phone, OTP_PURPOSE[mode]); setSent({ purpose: OTP_PURPOSE[mode], dev: r.dev_code }); setMsg({ ok: true, t: t('otpSent') }) }
    catch (e) { fail(e) } finally { setBusy(false) }
  }
  const submit = async () => {
    setMsg(null); setBusy(true)
    try {
      let proof = null
      if (needsCode) proof = (await api.otpVerify(mode === 'delete' ? me.user.phone : f.phone, OTP_PURPOSE[mode], f.code.trim())).otp_token
      if (mode === 'edit') { await api.setName(f.name); await refreshMe() }
      else if (mode === 'register') await api.register({ name: f.name, phone: f.phone, email: f.email, password: f.password, otp_token: proof })
      else if (mode === 'login') await api.login(f.phone, f.password)
      else if (mode === 'otp') await api.loginOtp(f.phone, proof)
      else if (mode === 'reset') { await api.resetPassword(f.phone, f.password, proof); await api.login(f.phone, f.password) }
      else if (mode === 'delete') { await api.deleteAccount(proof ? { otp_token: proof } : { password: f.password }); localStorage.removeItem('monarch-token'); location.reload(); return }
      haptic([8, 30, 8]); setMsg({ ok: true, t: t('savedOk') }); setTimeout(onDone, 700)
    } catch (e) { fail(e) } finally { setBusy(false) }
  }
  const phoneField = mode !== 'edit' && mode !== 'delete'
  const pwField = ['register', 'login', 'reset'].includes(mode) || (mode === 'delete' && !sent)
  const canSubmit = !busy && (!needsCode || (sent && f.code.trim().length === 6))
  return (
    <div className="acct">
      {!registered && <div className="seg sm acct-seg">{[['register', t('createAccount')], ['login', t('signIn')]].map(([k, l]) => <button key={k} className={(mode === k || (k === 'login' && (mode === 'otp' || mode === 'reset'))) ? 'on' : ''} onClick={() => switchMode(k)}>{(mode === k || (k === 'login' && (mode === 'otp' || mode === 'reset'))) && <motion.i layoutId="acct-seg" />}<span>{l}</span></button>)}</div>}
      {(mode === 'register' || mode === 'edit') && <label className="m-lbl">{t('fullName')}<input className="m-field" value={f.name} onChange={set('name')} autoComplete="name" /></label>}
      {phoneField && <label className="m-lbl">{t('phone')}<input className="m-field" dir="ltr" value={f.phone} onChange={e => { set('phone')(e); setSent(null) }} inputMode="tel" autoComplete="tel" placeholder="+963 9xx xxx xxx" /></label>}
      {mode === 'register' && <label className="m-lbl">{t('email')}<input className="m-field" dir="ltr" value={f.email} onChange={set('email')} type="email" autoComplete="email" /></label>}
      {pwField && <label className="m-lbl">{mode === 'reset' ? t('newPassword') : t('password')}<input className="m-field" dir="ltr" value={f.password} onChange={set('password')} type="password" autoComplete={mode === 'login' || mode === 'delete' ? 'current-password' : 'new-password'} /></label>}
      {mode === 'delete' && <p className="muted acct-ph">{t('deleteWarn')}</p>}
      {needsCode && <div className="m-lbl">{t('smsCode')}
        <div className="otp-row"><input className="m-field" dir="ltr" value={f.code} onChange={e => setF({ ...f, code: e.target.value.replace(/[^0-9٠-٩]/g, '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).slice(0, 6) })} inputMode="numeric" autoComplete="one-time-code" placeholder="••••••" disabled={!sent} />
          <button className="btn btn-ghost" disabled={busy || (mode !== 'delete' && f.phone.trim().length < 9)} onClick={sendCode}>{sent ? t('resend') : t('sendCode')}</button></div>
        {sent?.dev && <small className="muted" dir="ltr">DEV: {sent.dev}</small>}
      </div>}
      {mode === 'edit' && <p className="muted acct-ph" dir="ltr">{me.user.phone}{me.user.email ? ' · ' + me.user.email : ''}</p>}
      {msg && <p className={'m-msg ' + (msg.ok ? 'ok' : 'bad')}>{msg.t}</p>}
      <button className={'btn block ' + (mode === 'delete' ? 'btn-danger' : 'btn-primary')} disabled={!canSubmit} onClick={submit}>{mode === 'login' || mode === 'otp' ? t('signIn') : mode === 'delete' ? t('deleteAccount') : t('save2')}</button>
      {(mode === 'login' || mode === 'otp' || mode === 'reset') && <div className="acct-links">
        {mode !== 'otp' && <button className="lnk" onClick={() => switchMode('otp')}>{t('loginWithCode')}</button>}
        {mode !== 'login' && <button className="lnk" onClick={() => switchMode('login')}>{t('loginWithPassword')}</button>}
        {mode !== 'reset' && <button className="lnk" onClick={() => switchMode('reset')}>{t('forgotPassword')}</button>}
      </div>}
      {registered && <div className="acct-links">{mode === 'edit' ? <button className="lnk danger" onClick={() => switchMode('delete')}>{t('deleteAccount')}</button> : <button className="lnk" onClick={() => switchMode('edit')}>{t('back')}</button>}</div>}
    </div>
  )
}

// Support / complaints → tickets table, answered from the Super Admin dashboard
function SupportForm() {
  const { t, lang } = useApp()
  const [kind, setKind] = useState('support')
  const [body, setBody] = useState('')
  const [list, setList] = useState([])
  const [sent, setSent] = useState(false)
  const load = () => api.tickets().then(setList).catch(() => { })
  useEffect(() => { load() }, [])
  const send = () => body.trim() && api.ticket({ kind, body }).then(() => { setBody(''); setSent(true); haptic([8, 30, 8]); load(); setTimeout(() => setSent(false), 2200) }).catch(() => { })
  return (
    <div className="acct">
      <div className="chips wrap">{[['support', t('kSupport')], ['complaint', t('kComplaint')], ['inquiry', t('kInquiry')]].map(([k, l]) => <button key={k} className={'chip outline' + (kind === k ? ' on solid' : '')} onClick={() => setKind(k)}>{l}</button>)}</div>
      <textarea className="m-field" rows={4} value={body} onChange={e => setBody(e.target.value)} placeholder={t('ticketPh')} />
      {sent && <p className="m-msg ok">{t('ticketSent')}</p>}
      <button className="btn btn-primary block" onClick={send}>{t('send')}</button>
      {list.length > 0 && <p className="sheet-label">{t('myTickets')}</p>}
      {list.map(tk => (
        <div key={tk.id} className="tk">
          <div className="tk-h"><b>#{tk.id} · {tk.subject}</b><span className={'tk-st ' + tk.status}>{t('tst_' + tk.status)}</span></div>
          {tk.messages.slice(-2).map((m, i) => <p key={i} className={'tk-m ' + (m.role === 'customer' ? 'me' : '')}>{m.body}</p>)}
          <small className="muted">{ago(tk.updated_at, lang)}</small>
        </div>
      ))}
    </div>
  )
}
