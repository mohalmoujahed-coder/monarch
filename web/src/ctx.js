import { createContext, useContext, useEffect, useState } from 'react'
export const AppCtx = createContext(null)
export const useApp = () => useContext(AppCtx)

export const EASE = [0.22, 1, 0.36, 1]
export const MORPH = { type: 'spring', stiffness: 260, damping: 32, mass: 0.9 }

// one shared ticking clock for all countdowns
let subs = new Set(); let timer = null
export function useNow(active = true) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    const fn = setNow
    subs.add(fn)
    if (!timer) timer = setInterval(() => { const n = Date.now(); subs.forEach(f => f(n)) }, 1000)
    return () => { subs.delete(fn); if (!subs.size) { clearInterval(timer); timer = null } }
  }, [active])
  return now
}

export function useLoading(ms = 650) {
  const [loading, setLoading] = useState(true)
  useEffect(() => { const t = setTimeout(() => setLoading(false), ms); return () => clearTimeout(t) }, [ms])
  return loading
}

export const haptic = (p = 8) => { try { navigator.vibrate && navigator.vibrate(p) } catch (e) { } }
