// Small, unobtrusive preview helper: demo accounts (click to fill the login form) + reset of local preview data.
import { resetPreview } from './runtime'
const ACCOUNTS = {
  customer: [],
  admin: [['المالك · Super Admin', 'owner@monarch.app', 'Monarch@2026'], ['مشرف · Admin', 'ops@monarch.app', 'Admin@2026']],
  merchant: [['بيت الياسمين · مطعم', 'yasmin@merchant.monarch.app', 'Merchant@2026'], ['أوريجن روسترز · كافيه', 'origin@merchant.monarch.app', 'Merchant@2026'], ['ميزون دور · منتجات', 'dor@merchant.monarch.app', 'Merchant@2026'], ['سترايك رويال · سياحة وترفيه', 'strike@merchant.monarch.app', 'Merchant@2026']],
}
function fill(id, pw) {
  const [a, b] = document.querySelectorAll('input[autocomplete="username"], input[autocomplete="current-password"]')
  if (!a || !b) return false
  const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
  set(a, id); set(b, pw); return true
}
export function mountBadge(portal, persist) {
  const css = document.createElement('style')
  css.textContent = `#mp-badge{position:fixed;z-index:9999;bottom:14px;font:500 12px/1.4 'IBM Plex Sans Arabic',Inter,system-ui,sans-serif;direction:rtl}
html[dir=rtl] #mp-badge{left:14px}html:not([dir=rtl]) #mp-badge{right:14px}html[dir=rtl] #mp-panel{left:0}html:not([dir=rtl]) #mp-panel{right:0}
#mp-badge>button{all:unset;cursor:pointer;display:flex;align-items:center;gap:7px;padding:7px 12px;border-radius:999px;background:#0D0D1A;color:#fff;box-shadow:0 6px 20px rgba(13,13,26,.25)}
#mp-badge>button i{width:7px;height:7px;border-radius:50%;background:#D6B46A;display:block}
#mp-panel{position:absolute;bottom:42px;width:270px;background:#fff;color:#0D0D1A;border-radius:14px;padding:14px;box-shadow:0 18px 50px rgba(13,13,26,.22);border:1px solid #ECEAF2}
#mp-panel h4{margin:0 0 4px;font-size:13px}#mp-panel p{margin:0 0 10px;color:#6B6880;font-size:11.5px}
#mp-panel .acc{all:unset;box-sizing:border-box;cursor:pointer;display:block;width:100%;padding:8px 10px;border-radius:10px;margin-bottom:4px;background:#F5F4F8}
#mp-panel .acc:hover{background:#EEE6FD}#mp-panel .acc b{display:block;font-size:12px}#mp-panel .acc span{direction:ltr;display:block;text-align:end;color:#6C2BD9;font:500 11px Inter,system-ui,sans-serif}
#mp-panel .rst{all:unset;cursor:pointer;margin-top:8px;color:#B42318;font-size:11.5px}`
  document.head.appendChild(css)
  const el = document.createElement('div'); el.id = 'mp-badge'
  el.innerHTML = `<button type="button"><i></i>معاينة تعمل دون اتصال</button>`
  const btn = el.firstChild; let panel = null
  btn.onclick = () => {
    if (panel) { panel.remove(); panel = null; return }
    panel = document.createElement('div'); panel.id = 'mp-panel'
    panel.innerHTML = `<h4>حسابات المعاينة</h4><p>قاعدة بيانات MONARCH كاملة داخل الملف — كل إجراء يحدّثها فعلياً${persist ? ' ويُحفظ في هذا المتصفح' : ''}.</p>` +
      (portal === 'customer' ? '<p>تطبيق العملاء يعمل على نفس قاعدة البيانات ونفس واجهات API الخاصة بلوحتي الإدارة والتاجر: القسائم تُنشأ من الخادم المضمّن ورمز QR حقيقي.</p>' : '') + ACCOUNTS[portal].map(([n, id, pw]) => `<button class="acc" data-id="${id}" data-pw="${pw}"><b>${n}</b><span>${id} · ${pw}</span></button>`).join('') +
      `<button class="rst" type="button">إعادة ضبط بيانات المعاينة</button>`
    panel.querySelectorAll('.acc').forEach(b => b.onclick = () => { if (fill(b.dataset.id, b.dataset.pw)) { panel.remove(); panel = null } else alert(b.dataset.id + '\n' + b.dataset.pw) })
    panel.querySelector('.rst').onclick = () => { if (confirm('إعادة البيانات إلى نسختها الأصلية؟')) resetPreview() }
    el.appendChild(panel)
  }
  document.body.appendChild(el)
}
