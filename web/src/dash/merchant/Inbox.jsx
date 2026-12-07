import { useState } from 'react'
import { useT, useDash, useApi, useAction, api, Card, Seg, Table, Drawer, Modal, Field, StatusBadge, Badge, Loading, Empty, DIcon, nf, ago, fmtDate } from '../kit'

// ═════════ Reviews & replies ═════════
export function Reviews() {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const { data, reload } = useApi('/merchant/reviews')
  const [filter, setFilter] = useState('all'); const [draft, setDraft] = useState({})
  if (!data) return <Loading />
  const rows = data.filter(r => filter === 'all' || (filter === 'open' ? !r.reply : filter === 'low' ? r.rating <= 3 : true))
  const avg = data.length ? data.reduce((s, r) => s + r.rating, 0) / data.length : 0
  const dist = [5, 4, 3, 2, 1].map(n => [n, data.filter(r => r.rating === n).length])
  const reply = async r => { if (await act(() => api(`/merchant/reviews/${r.id}/reply`, { method: 'POST', body: { reply: draft[r.id] ?? r.reply ?? '' } }), T('تم نشر الرد', 'Reply published'))) { setDraft(d => ({ ...d, [r.id]: undefined })); reload() } }
  return (
    <div className="grid g-1-2" style={{ alignItems: 'start' }}>
      <Card title={T('ملخص التقييمات', 'Rating summary')}>
        <div style={{ textAlign: 'center', marginBottom: 14 }}><b className="num" style={{ fontSize: 42 }}>{avg ? avg.toFixed(1) : '—'}</b><div className="stars" style={{ color: 'var(--gold-3)', fontSize: 18 }}>{'★'.repeat(Math.round(avg))}{'☆'.repeat(5 - Math.round(avg))}</div><small className="muted">{nf(data.length)} {T('تقييم من عملاء MONARCH', 'reviews from MONARCH customers')}</small></div>
        {dist.map(([n, c]) => <div key={n} className="row gap10" style={{ marginBottom: 6, fontSize: 12.5 }}><span className="num" style={{ width: 14 }}>{n}</span><div className="grow" style={{ height: 8, borderRadius: 6, background: 'var(--in)', overflow: 'hidden' }}><div style={{ width: (c / (data.length || 1)) * 100 + '%', height: '100%', background: 'var(--gold)' }} /></div><span className="num muted" style={{ width: 28 }}>{c}</span></div>)}
      </Card>
      <Card title={T('آراء العملاء', 'Customer reviews')} actions={<Seg small value={filter} onChange={setFilter} items={[['all', T('الكل', 'All')], ['open', T('بدون رد', 'Unanswered')], ['low', T('3 نجوم أو أقل', '3★ or less')]]} />}>
        {!rows.length ? <Empty icon="star" text={T('لا يوجد تقييمات هنا', 'No reviews here')} /> : rows.map(r => (
          <div key={r.id} className="rev">
            <div className="row gap10"><b>{r.name || T('عميل', 'Customer')}</b><span className="stars">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>{r.hidden ? <Badge tone="red">{T('مخفي من الإدارة', 'Hidden by admin')}</Badge> : null}<span className="grow" /><small className="muted">{ago(r.created_at, lang)}</small></div>
            {r.text && <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.7 }}>{r.text}</p>}
            {r.reply && draft[r.id] === undefined ? <div className="reply"><small className="muted">{T('ردّك', 'Your reply')} · {ago(r.replied_at, lang)}</small><br />{r.reply} <button className="lnk" style={{ fontSize: 12 }} onClick={() => setDraft(d => ({ ...d, [r.id]: r.reply }))}>{T('تعديل', 'Edit')}</button></div>
              : <div className="msg-in" style={{ marginTop: 0 }}><textarea className="in" rows={2} value={draft[r.id] || ''} onChange={e => setDraft(d => ({ ...d, [r.id]: e.target.value }))} placeholder={T('اكتب رداً لطيفاً يظهر للعملاء…', 'Write a public reply…')} /><button className="b primary" disabled={!(draft[r.id] || '').trim()} onClick={() => reply(r)}><DIcon n="send" size={15} /></button></div>}
          </div>
        ))}
      </Card>
    </div>
  )
}

// ═════════ Inquiries, complaints & contact admin ═════════
export function Inbox() {
  const T = useT(); const { lang } = useDash()
  const [ch, setCh] = useState('all'); const [open, setOpen] = useState(null); const [newT, setNewT] = useState(false)
  const { data, reload } = useApi('/merchant/tickets')
  const KIND = { support: T('دعم', 'Support'), complaint: T('شكوى', 'Complaint'), inquiry: T('استفسار', 'Inquiry'), report: T('بلاغ', 'Report') }
  const rows = (data || []).filter(t => ch === 'all' || t.channel === ch)
  return (
    <>
      <div className="toolbar">
        <Seg value={ch} onChange={setCh} items={[['all', T('الكل', 'All')], ['merchant', T('استفسارات العملاء', 'Customer inquiries')], ['admin', T('مع إدارة MONARCH', 'With MONARCH admin')]]} />
        <div className="grow" /><button className="b primary" onClick={() => setNewT(true)}><DIcon n="chat" size={16} />{T('تواصل مع الإدارة', 'Contact admin')}</button>
      </div>
      <Card pad={false}><div style={{ padding: 16 }}>{!data ? <Loading /> : <Table rows={rows} onRow={t => setOpen(t.id)} empty={T('لا يوجد رسائل', 'No messages')} columns={[
        { key: 'subject', label: T('الموضوع', 'Subject'), render: t => <div className="cell-main"><div><b>{t.subject}</b><small>{t.channel === 'merchant' ? (t.from_name || T('عميل', 'Customer')) : T('إدارة MONARCH', 'MONARCH admin')}</small></div></div> },
        { key: 'channel', label: T('القناة', 'Channel'), render: t => t.channel === 'merchant' ? <Badge tone="purple">{T('عميل', 'Customer')}</Badge> : <Badge tone="gold">{T('الإدارة', 'Admin')}</Badge> },
        { key: 'kind', label: T('النوع', 'Type'), render: t => <Badge tone={t.kind === 'complaint' ? 'red' : 'grey'}>{KIND[t.kind]}</Badge> },
        { key: 'msgs', label: T('رسائل', 'Msgs'), num: true }, { key: 'updated_at', label: T('آخر تحديث', 'Updated'), render: t => <span className="muted">{ago(t.updated_at, lang)}</span> },
        { key: 'status', label: T('الحالة', 'Status'), render: t => <StatusBadge s={t.status} /> },
      ]} />}</div></Card>
      <Thread id={open} onClose={() => setOpen(null)} onChanged={reload} />
      <NewTicket open={newT} onClose={() => setNewT(false)} onDone={() => { setNewT(false); reload() }} />
    </>
  )
}
function Thread({ id, onClose, onChanged }) {
  const T = useT(); const { lang } = useDash(); const act = useAction()
  const { data, reload } = useApi(id ? '/merchant/tickets/' + id : null)
  const [body, setBody] = useState('')
  const t = data?.ticket
  const send = async () => { if (await act(() => api(`/merchant/tickets/${id}/messages`, { method: 'POST', body: { body } }), T('تم الإرسال', 'Sent'))) { setBody(''); reload(); onChanged() } }
  const close = async () => { if (await act(() => api('/merchant/tickets/' + id, { method: 'PATCH', body: { status: 'closed' } }), T('تم الإغلاق', 'Closed'))) { reload(); onChanged() } }
  const who = m => m.author_role === 'merchant' ? T('أنت', 'You') : m.author_role === 'admin' ? T('إدارة MONARCH', 'MONARCH admin') : (m.name || T('العميل', 'Customer'))
  return (
    <Drawer open={!!id} onClose={onClose} width={600} title={t ? t.subject : '…'} actions={t && t.channel === 'merchant' && t.status !== 'closed' && <button className="b ghost sm" onClick={close}><DIcon n="check" size={14} />{T('إغلاق', 'Close')}</button>}>
      {!data ? <Loading /> : <>
        <div className="row gap10" style={{ marginBottom: 10 }}><StatusBadge s={t.status} /><small className="muted">{fmtDate(t.created_at, lang)}</small></div>
        <div className="thread">{data.messages.map(m => <div key={m.id} className={'msg' + (m.author_role === 'merchant' ? ' mine' : '')}><small>{who(m)} · {ago(m.created_at, lang)}</small>{m.body}</div>)}</div>
        {t.status !== 'closed' && <div className="msg-in"><textarea className="in" rows={2} value={body} onChange={e => setBody(e.target.value)} placeholder={T('اكتب ردك…', 'Write your reply…')} /><button className="b primary" disabled={!body.trim()} onClick={send}><DIcon n="send" size={15} /></button></div>}
      </>}
    </Drawer>
  )
}
function NewTicket({ open, onClose, onDone }) {
  const T = useT(); const act = useAction()
  const [f, setF] = useState({ kind: 'support', subject: '', body: '' })
  const send = async () => { if (await act(() => api('/merchant/tickets', { method: 'POST', body: f }), T('تم إرسال رسالتك للإدارة', 'Your message was sent to the admin'))) { setF({ kind: 'support', subject: '', body: '' }); onDone() } }
  return (
    <Modal open={open} onClose={onClose} title={T('تواصل مع إدارة MONARCH', 'Contact MONARCH admin')} width={560}>
      <div className="form-grid" style={{ gridTemplateColumns: '1fr' }}>
        <Field label={T('النوع', 'Type')}><Seg small value={f.kind} onChange={k => setF({ ...f, kind: k })} items={[['support', T('استفسار / دعم', 'Question / support')], ['complaint', T('شكوى', 'Complaint')], ['report', T('بلاغ', 'Report')]]} /></Field>
        <Field label={T('الموضوع', 'Subject')}><input className="in" value={f.subject} onChange={e => setF({ ...f, subject: e.target.value })} /></Field>
        <Field label={T('الرسالة', 'Message')}><textarea className="in" rows={5} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></Field>
      </div>
      <div className="modal-actions"><button className="b primary" disabled={!f.body.trim()} onClick={send}><DIcon n="send" size={15} />{T('إرسال', 'Send')}</button></div>
    </Modal>
  )
}
