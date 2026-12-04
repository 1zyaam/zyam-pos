// ZYAM POS v4 — Studio: Customers & khata. Header count + to-collect,
// search, filter pills, two-column list + detail pane (info, credit limit,
// khata ledger, collect-payment action), add-customer dialog.
import { useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore, phxRecomputeRollups } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty } from '../../components/phx.jsx'
import { useForm, money, TODAY } from './studio-shared.jsx'

export default function CustomersKhata() {
  const api = usePhxStore()
  const { store } = api
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [selectedId, setSelectedId] = useState(store.customers[0]?.id || null)
  const [addOpen, setAddOpen] = useState(false)
  const [collectOpen, setCollectOpen] = useState(false)
  const [collectAmt, setCollectAmt] = useState(0)
  const form = useForm({ name: '', phone: '', address: '', creditLimit: 0 })
  const toCollect = store.customers.reduce((s, c) => s + (c.balance || 0), 0)
  const filtered = useMemo(() => store.customers.filter((c) => {
    if (filter === 'owes' && !(c.balance > 0)) return false
    if (filter === 'cafes' && c.type !== 'cafe') return false
    return (c.name + ' ' + (c.phone || '')).toLowerCase().includes(query.toLowerCase())
  }), [store.customers, query, filter])
  const selected = store.customers.find((c) => c.id === selectedId) || null
  const ledger = useMemo(() => store.khataLedger.filter((l) => l.customerId === selectedId), [store.khataLedger, selectedId])

  const saveCustomer = () => {
    if (!form.form.name.trim()) { pushToast(t('phx.studio.fillRequired')); return }
    const c = api.add('customers', {
      name: form.form.name.trim(), phone: form.form.phone.trim(), address: form.form.address.trim(),
      creditLimit: Number(form.form.creditLimit) || 0, lifetimeSpent: 0, type: 'regular', balance: 0, points: 0,
    })
    form.reset(); setAddOpen(false); setSelectedId(c.id)
    pushToast(t('phx.customers.added'), { success: true })
  }
  const collect = () => {
    if (!selected || !(collectAmt > 0)) { pushToast(t('phx.studio.fillRequired')); return }
    const amt = Math.min(collectAmt, selected.balance || 0)
    api.update('customers', selected.id, { balance: Math.max(0, (selected.balance || 0) - amt) })
    api.add('khataLedger', { customerId: selected.id, kind: 'credit', amount: amt, note: t('phx.customers.credit'), date: TODAY })
    // Mark matching unpaid orders as collected (advancePaid up to total).
    let left = amt
    store.orders.filter((o) => o.customerId === selected.id && o.paymentStatus !== 'paid').forEach((o) => {
      const remaining = o.total - o.advancePaid
      if (remaining <= 0 || left <= 0) return
      const pay = Math.min(remaining, left)
      left -= pay
      const adv = o.advancePaid + pay
      api.update('orders', o.id, { advancePaid: adv, balanceDue: Math.max(0, o.total - adv), paymentStatus: adv >= o.total ? 'paid' : 'partial' })
    })
    phxRecomputeRollups()
    setCollectAmt(0); setCollectOpen(false)
    pushToast(t('phx.customers.collected'), { success: true })
  }

  const pill = (active) => `pressable h-10 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${active ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`
  return (
    <div>
      <PhxPageHead title={t('phx.nav.udhaar')}
        subtitle={t('phx.customers.subtitle', { count: store.customers.length, amount: money(toCollect) })}
        icon={Icon.users}
        actions={<Button icon={<Icon.plus size={16} />} onClick={() => setAddOpen(true)}>{t('phx.customers.addCustomer')}</Button>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1 sm:max-w-sm">
          <span className="absolute top-1/2 left-3 -translate-y-1/2 text-ink2"><Icon.search size={16} /></span>
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('phx.customers.search')}
            className="h-11 w-full rounded-lg border border-line bg-card pr-3 pl-9 text-[15px] text-ink placeholder:text-ink3" />
        </div>
        <div className="flex flex-wrap gap-2">
          {[{ id: 'all', label: t('phx.customers.filterAll') }, { id: 'owes', label: t('phx.customers.filterOwes') }, { id: 'cafes', label: t('phx.customers.filterCafes') }].map((p) => (
            <button key={p.id} type="button" onClick={() => setFilter(p.id)} className={pill(filter === p.id)}>{p.label}</button>
          ))}
        </div>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="space-y-2 lg:col-span-2">
          {filtered.length ? filtered.map((c) => (
            <button key={c.id} type="button" onClick={() => setSelectedId(c.id)}
              className={`pressable w-full cursor-pointer rounded-2xl border p-4 text-left ${selectedId === c.id ? 'border-lime bg-lime/10' : 'border-line bg-card hover:border-lime/50'}`}>
              <span className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 truncate text-[15px] font-semibold text-ink">
                  <Icon.user size={16} className="shrink-0 text-lime" />{c.name}
                </span>
                {(c.balance || 0) > 0 ? <StatusPill tone="amber">{money(c.balance)}</StatusPill> : <StatusPill tone="green">{t('phx.studio.paid')}</StatusPill>}
              </span>
              <span className="mt-1 block text-[13px] text-ink2">{c.phone} · {c.address || '—'}</span>
            </button>
          )) : (
            <PhxEmpty kind="customers" title={t('phx.customers.noMatch')} body={t('phx.customers.noCustomersBody')}
              ctaLabel={t('phx.customers.addCustomer')} onCta={() => setAddOpen(true)} />
          )}
        </div>
        <div className="lg:col-span-3">
          {selected ? (
            <PhxCard title={selected.name} subtitle={`${selected.phone} · ${selected.address || '—'}`}
              actions={<Button icon={<Icon.wallet size={16} />} disabled={!(selected.balance > 0)} onClick={() => { setCollectAmt(selected.balance || 0); setCollectOpen(true) }}>{t('phx.customers.collectPayment')}</Button>}>
              <div className="stagger grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl bg-elevated p-3"><p className="text-[12px] text-ink2">{t('phx.customers.balance')}</p><p className="tabular mt-1 text-[18px] font-bold text-warn">{money(selected.balance || 0)}</p></div>
                <div className="rounded-xl bg-elevated p-3"><p className="text-[12px] text-ink2">{t('phx.customers.creditLimitLabel')}</p><p className="tabular mt-1 text-[18px] font-bold">{(selected.creditLimit || 0) > 0 ? formatMoney(selected.creditLimit) : t('phx.customers.noLimit')}</p></div>
                <div className="rounded-xl bg-elevated p-3"><p className="text-[12px] text-ink2">{t('phx.customers.lifetime')} · {t('phx.customers.points')}</p><p className="tabular mt-1 text-[18px] font-bold">{money(selected.lifetimeSpent || 0)} · {selected.points || 0}</p></div>
              </div>
              <h3 className="mt-5 mb-2 text-[15px] font-semibold text-ink">{t('phx.customers.ledger')}</h3>
              {ledger.length ? (
                <ul className="space-y-2">
                  {ledger.map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-elevated p-3 text-[14px]">
                      <span className="flex min-w-0 items-center gap-2">
                        <Icon.receipt size={15} className={l.kind === 'credit' ? 'text-ok' : 'text-warn'} />
                        <span className="truncate">{l.note} · <span className="text-ink2">{l.date}</span></span>
                      </span>
                      <span className={`tabular shrink-0 font-bold ${l.kind === 'credit' ? 'text-ok' : 'text-ink'}`}>{l.kind === 'credit' ? '−' : '+'}{money(l.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-[14px] text-ink2">{t('phx.customers.noLedger')}</p>}
            </PhxCard>
          ) : (
            <PhxEmpty kind="customers" title={t('phx.customers.noCustomers')} body={t('phx.customers.detailEmpty')} />
          )}
        </div>
      </div>
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={t('phx.customers.addCustomer')}
        footer={<>
          <Button variant="secondary" onClick={() => setAddOpen(false)}>{t('phx.studio.back')}</Button>
          <Button onClick={saveCustomer}>{t('phx.customers.saveCustomer')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.customers.name')}><TextInput placeholder={t('phx.customers.namePh')} value={form.form.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
          <Field label={t('phx.customers.phone')}><TextInput placeholder={t('phx.customers.phonePh')} value={form.form.phone} onChange={(e) => form.set('phone', e.target.value)} /></Field>
          <Field label={t('phx.customers.address')}><TextInput placeholder={t('phx.customers.addressPh')} value={form.form.address} onChange={(e) => form.set('address', e.target.value)} /></Field>
          <Field label={t('phx.customers.creditLimit')}><TextInput type="number" min={0} placeholder={t('phx.customers.creditLimitPh')} value={form.form.creditLimit} onChange={(e) => form.set('creditLimit', Number(e.target.value) || 0)} /></Field>
        </div>
      </Modal>
      <Modal open={collectOpen} onClose={() => setCollectOpen(false)} title={t('phx.customers.collectTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setCollectOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={collect}>{t('phx.customers.collectPayment')}</Button>
        </>}>
        <Field label={t('phx.customers.collectAmount')}>
          <TextInput type="number" min={0} max={selected?.balance || 0} value={collectAmt} onChange={(e) => setCollectAmt(Number(e.target.value) || 0)} />
        </Field>
        <p className="mt-2 text-[13px] text-ink2">{t('phx.customers.balance')}: {money(selected?.balance || 0)}</p>
      </Modal>
    </div>
  )
}
