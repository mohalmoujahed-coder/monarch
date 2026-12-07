// QR scanning with the device camera (merchant counter). Reads the coupon code from the customer's QR,
// then hands it to the normal server-side lookup → redeem flow. Nothing is validated on the client.
import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { useT, DIcon } from '../kit'

export function QRScanner({ onCode, onClose }) {
  const T = useT(); const video = useRef(null); const [err, setErr] = useState(null)
  useEffect(() => {
    let stream, raf, stop = false
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true })
    const tick = () => {
      if (stop) return
      const v = video.current
      if (v && v.readyState >= 2) {
        canvas.width = v.videoWidth; canvas.height = v.videoHeight; ctx.drawImage(v, 0, 0)
        const r = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })
        const m = r && String(r.data).toUpperCase().match(/MON-[A-Z0-9]{4}-[A-Z0-9]{4}/)
        if (m) { stop = true; onCode(m[0]); return }
      }
      raf = requestAnimationFrame(tick)
    }
    if (!navigator.mediaDevices?.getUserMedia) setErr(T('المتصفح لا يدعم الكاميرا — أدخل الرمز يدوياً', 'Camera not supported — enter the code manually'))
    else navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then(s => { stream = s; if (video.current) { video.current.srcObject = s; video.current.play().catch(() => { }) } raf = requestAnimationFrame(tick) })
      .catch(() => setErr(T('تعذّر الوصول إلى الكاميرا — اسمح بالإذن أو أدخل الرمز يدوياً', 'Camera unavailable — allow access or enter the code manually')))
    return () => { stop = true; cancelAnimationFrame(raf); stream?.getTracks().forEach(t => t.stop()) }
  }, [])
  return (
    <div className="qr-scan">
      {err ? <div className="alert bad"><DIcon n="alert" size={16} />{err}</div> : <div className="qr-scan-view"><video ref={video} playsInline muted /><i /></div>}
      <button type="button" className="b ghost block" style={{ marginTop: 10 }} onClick={onClose}>{T('إغلاق الكاميرا', 'Close camera')}</button>
    </div>
  )
}
