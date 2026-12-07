import ExcelJS from 'exceljs'

// columns: [{key, ar, en, type?: 'money'|'date'|'int'|'pct'}]
export async function sendXlsx(res, { title, columns, rows, lang = 'ar', filename = 'monarch-report' }) {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'MONARCH'; wb.created = new Date()
  const ws = wb.addWorksheet(title.slice(0, 30), { views: [{ rightToLeft: lang === 'ar', state: 'frozen', ySplit: 3 }] })
  ws.mergeCells(1, 1, 1, columns.length)
  ws.getCell(1, 1).value = `MONARCH — ${title}`
  ws.getCell(1, 1).font = { bold: true, size: 15, color: { argb: 'FF6C2BD9' } }
  ws.mergeCells(2, 1, 2, columns.length)
  ws.getCell(2, 1).value = (lang === 'ar' ? 'تاريخ التصدير: ' : 'Exported: ') + new Date().toLocaleString('en-GB', { timeZone: 'Asia/Damascus' })
  ws.getCell(2, 1).font = { size: 10, color: { argb: 'FF777777' } }
  const head = ws.getRow(3)
  columns.forEach((c, i) => {
    const cell = head.getCell(i + 1); cell.value = lang === 'ar' ? c.ar : c.en
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D0D1A' } }
    cell.alignment = { vertical: 'middle', horizontal: 'center' }
    ws.getColumn(i + 1).width = Math.max(12, Math.min(40, (c.w || 16)))
  })
  head.height = 22
  rows.forEach(r => {
    const row = ws.addRow(columns.map(c => {
      const v = typeof c.get === 'function' ? c.get(r) : r[c.key]
      if (c.type === 'date') return v ? new Date(v) : null
      return v
    }))
    columns.forEach((c, i) => {
      const cell = row.getCell(i + 1)
      if (c.type === 'money') cell.numFmt = '#,##0'
      if (c.type === 'date') cell.numFmt = 'yyyy-mm-dd hh:mm'
      if (c.type === 'pct') cell.numFmt = '0.0"%"'
    })
  })
  // totals for money columns
  if (rows.length && columns.some(c => c.type === 'money' && c.total !== false)) {
    const tr = ws.addRow(columns.map((c, i) => i === 0 ? (lang === 'ar' ? 'الإجمالي' : 'Total') : null))
    columns.forEach((c, i) => {
      if (c.type === 'money' && c.total !== false) {
        const L = colLetter(i + 1)
        tr.getCell(i + 1).value = { formula: `SUM(${L}4:${L}${3 + rows.length})` }
        tr.getCell(i + 1).numFmt = '#,##0'
      }
    })
    tr.font = { bold: true }; tr.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F4F8' } } })
  }
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.xlsx"`)
  if (res.sendBuffer) return res.sendBuffer(await wb.xlsx.writeBuffer()) // in-browser preview runtime
  await wb.xlsx.write(res)
  res.end()
}
const colLetter = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26) } return s }

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const fmtV = (c, v) => {
  if (v == null || v === '') return '—'
  if (c.type === 'money') return Number(v).toLocaleString('en-US')
  if (c.type === 'date') return new Date(v).toLocaleString('en-GB', { timeZone: 'Asia/Damascus', dateStyle: 'short', timeStyle: 'short' })
  if (c.type === 'pct') return Number(v).toFixed(1) + '%'
  return esc(v)
}
// Print-ready report → browser "Save as PDF" (full Arabic shaping & RTL, no server PDF engine required)
export function sendPrintable(res, { title, subtitle = '', columns, rows, kpis = [], lang = 'ar' }) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const totals = columns.map(c => c.type === 'money' && c.total !== false ? rows.reduce((s, r) => s + (Number(typeof c.get === 'function' ? c.get(r) : r[c.key]) || 0), 0) : null)
  res.type('html').send(`<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><title>MONARCH — ${esc(title)}</title>
<style>
@page{size:A4;margin:14mm}
body{font-family:"IBM Plex Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif;color:#0D0D1A;margin:0;padding:24px;background:#fff}
header{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #0D0D1A;padding-bottom:12px;margin-bottom:18px}
.brand{font:700 22px/1 Georgia,serif;letter-spacing:.18em}.brand i{color:#D6B46A;font-style:normal}
h1{font-size:18px;margin:6px 0 2px}small{color:#777}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:0 0 18px}.kpi{border:1px solid #e6e3ee;border-radius:10px;padding:10px 12px}.kpi b{display:block;font-size:17px;color:#6C2BD9}.kpi span{font-size:11px;color:#666}
table{width:100%;border-collapse:collapse;font-size:11px}th{background:#0D0D1A;color:#fff;font-weight:600;padding:7px 6px;text-align:start}td{padding:6px;border-bottom:1px solid #eee}
tr:nth-child(even) td{background:#F5F4F8}tfoot td{font-weight:700;background:#f1ecfb!important;border-top:2px solid #6C2BD9}
.num{font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate}
.bar{position:fixed;inset-inline-end:16px;top:16px}.bar button{background:#6C2BD9;color:#fff;border:0;border-radius:10px;padding:10px 16px;font:600 13px inherit;cursor:pointer}
@media print{.bar{display:none}body{padding:0}}
</style></head><body>
<div class="bar"><button onclick="print()">${lang === 'ar' ? 'حفظ PDF / طباعة' : 'Save PDF / Print'}</button></div>
<header><div><div class="brand">MON<i>A</i>RCH</div><h1>${esc(title)}</h1><small>${esc(subtitle)}</small></div>
<small>${lang === 'ar' ? 'تاريخ الإصدار' : 'Issued'}: ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Damascus' })}</small></header>
${kpis.length ? `<div class="kpis">${kpis.map(k => `<div class="kpi"><b class="num">${esc(k.value)}</b><span>${esc(k.label)}</span></div>`).join('')}</div>` : ''}
<table><thead><tr>${columns.map(c => `<th>${esc(lang === 'ar' ? c.ar : c.en)}</th>`).join('')}</tr></thead>
<tbody>${rows.map(r => `<tr>${columns.map(c => { const v = typeof c.get === 'function' ? c.get(r) : r[c.key]; return `<td class="${['money', 'int', 'pct'].includes(c.type) ? 'num' : ''}">${fmtV(c, v)}</td>` }).join('')}</tr>`).join('')}</tbody>
${totals.some(x => x != null) ? `<tfoot><tr>${totals.map((t, i) => `<td class="num">${i === 0 ? (lang === 'ar' ? 'الإجمالي' : 'Total') : t != null ? t.toLocaleString('en-US') : ''}</td>`).join('')}</tr></tfoot>` : ''}
</table><script>setTimeout(()=>print(),600)</script></body></html>`)
}
