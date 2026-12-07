// ZYAM POS v4 — Quick Sale POS (master list): manual items, per-sale
// prices, partial payments, customer balances, optional tracked stock,
// quick receipts.
import { useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, CollectModal, useModeStore, formatMoney as fm, localToday } from './shared.jsx'

export default function QuickSale() {
  const [store, update, add] = useModeStore()
  const [tab, setTab] = useState('new')
  const openBal = (store.quickSales || []).reduce((a, s) => a + (s.balance || 0), 0)
  const tabs = [
    { id: 'new', label: t('mx.quick.newSale'), icon: Icon.zap },
    { id: 'sales', label: t('mx.quick.sales'), icon: Icon.receipt },
    { id: 'balances', label: t('mx.quick.balances'), icon: Icon.wallet, count: (store.quickSales || []).filter((s) => s.balance > 0).length },
    { id: 'stock', label: t('mx.quick.stock'), icon: Icon.box },
  ]
  return (
    <ModeShell title={t('mx.quick.title')} sub={t('mx.quick.sub')} icon={<Icon.zap size={26} />} tabs={tabs} active={tab} onTab={setTab}>
      {tab === 'new' && <NewSaleTab store={store} update={update} add={add} />}
      {tab === 'sales' && <SalesTab store={store} update={update} />}
      {tab === 'balances' && <BalancesTab store={store} update={update} />}
      {tab === 'stock' && <StockTab store={store} update={update} />}
    </ModeShell>
  )
}

function NewSaleTab({ store, update, add }) {
  const [lines, setLines] = useState([{ name: '', price: '', qty: 1 }])
  const [customer, setCustomer] = useState('')
  const [phone, setPhone] = useState('')
  const [paid, setPaid] = useState('')
  const [lastSale, setLastSale] = useState(null)
  const track = Boolean(store.quickTrackStock)
  const total = lines.reduce((a, l) => a + Number(l.price || 0) * Number(l.qty || 0), 0)
  const setLine = (i, k, v) => setLines((ls) => ls.map((l, j) => j === i ? { ...l, [k]: v } : l))
  const charge = () => {
    const items = lines.filter((l) => String(l.name || '').trim() && Number(l.price) > 0)
      .map((l) => ({ name: String(l.name).trim(), price: Number(l.price), qty: Number(l.qty || 1) }))
    if (!items.length) { pushToast(t('mx.quick.addItemFirst')); return }
    const paidAmt = Math.min(total, Math.max(0, Number(paid || 0)))
    const sale = add('quickSales', {
      date: localToday(), customer: customer.trim() || 'Walk-in', phone: phone.trim(),
      items, total, paid: paidAmt, balance: total - paidAmt,
      status: total - paidAmt <= 0 ? 'paid' : 'partial',
    })
    if (track) {
      update((s) => {
        items.forEach((it) => {
          const st = (s.quickStock || []).find((x) => x.name.toLowerCase() === it.name.toLowerCase())
          if (st) st.stock = Math.max(0, (st.stock || 0) - it.qty)
        })
      })
    }
    setLastSale(sale)
    setLines([{ name: '', price: '', qty: 1 }]); setCustomer(''); setPhone(''); setPaid('')
    pushToast(t('mx.quick.saleCreated'), { success: true })
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('mx.quick.newSale')}</h3>
        <p className="mt-1 text-[13px] text-ink2">{t('mx.quick.manualNote')}</p>
        <div className="mt-4 space-y-2">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-[1fr_110px_80px_40px] gap-2">
              {track ? (
                <Select value={l.name} onChange={(e) => setLine(i, 'name', e.target.value)}>
                  <option value="">{t('mx.quick.itemName')}</option>
                  {(store.quickStock || []).map((s) => <option key={s.id} value={s.name}>{s.name} — {formatMoney(s.price)}</option>)}
                </Select>
              ) : (
                <TextInput value={l.name} onChange={(e) => setLine(i, 'name', e.target.value)} placeholder={t('mx.quick.itemName')} />
              )}
              <TextInput type="number" min="0" value={l.price} onChange={(e) => setLine(i, 'price', e.target.value)} placeholder={t('mx.quick.price')} />
              <TextInput type="number" min="1" value={l.qty} onChange={(e) => setLine(i, 'qty', e.target.value)} placeholder={t('mx.quick.qty')} />
              <button type="button" aria-label="Remove item" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))} className="flex h-11 w-10 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink2 hover:text-bad"><Icon.trash size={16} /></button>
            </div>
          ))}
        </div>
        <Button variant="secondary" size="s" className="mt-3" icon={<Icon.plus size={15} />} onClick={() => setLines((ls) => [...ls, { name: '', price: '', qty: 1 }])}>{t('mx.quick.addItem')}</Button>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label={t('mx.quick.customer')}><TextInput value={customer} onChange={(e) => setCustomer(e.target.value)} /></Field>
          <Field label={t('common.phone')}><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
        </div>
      </div>
      <div className="rounded-2xl border border-line bg-card p-4">
        <div className="flex items-center justify-between"><span className="font-semibold">{t('common.total')}</span><span className="tabular text-xl font-bold">{formatMoney(total)}</span></div>
        <div className="mt-3">
          <Field label={t('mx.quick.paidNow')}><TextInput type="number" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder={String(total)} /></Field>
        </div>
        {Number(paid || 0) > 0 && Number(paid) < total && <p className="text-[13px] text-warn">{t('mx.quick.partialNote')} — {t('common.balance')}: {formatMoney(total - Number(paid))}</p>}
        <Button size="l" className="mt-3 w-full" disabled={total <= 0} onClick={charge}>{t('mx.quick.charge')} {formatMoney(total)}</Button>
        {lastSale && (
          <div className="mt-4 rounded-xl border border-lime/40 bg-lime/10 p-3 text-[13px]">
            <p className="font-semibold text-limetext">{t('mx.quick.receipt')} — {lastSale.customer} · {formatMoney(lastSale.total)}</p>
            <p className="text-ink2">{t('common.paid')}: {formatMoney(lastSale.paid)} · {t('common.balance')}: {formatMoney(lastSale.balance)}</p>
            <Button variant="secondary" size="s" className="mt-2" icon={<Icon.printer size={15} />} onClick={() => window.print()}>{t('mx.quick.printReceipt')}</Button>
          </div>
        )}
      </div>
    </div>
  )
}

function SalesTab({ store, update }) {
  const [collect, setCollect] = useState(null)
  return (
    <div>
      <Table
        columns={[
          { key: 'date', label: t('common.date') },
          { key: 'customer', label: t('mx.quick.customer') },
          { key: 'items', label: t('mx.quick.itemName'), render: (r) => (r.items || []).map((i) => `${i.name} ×${i.qty}`).join(', ') },
          { key: 'total', label: t('common.total'), numeric: true, render: (r) => fm(r.total) },
          { key: 'paid', label: t('common.paid'), numeric: true, render: (r) => fm(r.paid) },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'paid' ? 'green' : 'amber'}>{r.status}</StatusPill> },
          { key: 'action', label: '', render: (r) => r.status !== 'paid' ? <Button size="s" onClick={() => setCollect(r)}>{t('mx.collect')}</Button> : null },
        ]}
        rows={store.quickSales || []} />
      <CollectModal open={!!collect} onClose={() => setCollect(null)} title={`${t('mx.collect')} — ${collect?.customer || ''}`}
        balance={collect?.balance || 0}
        onCollect={(amount) => {
          update((s) => {
            const x = (s.quickSales || []).find((v) => v.id === collect.id)
            if (x) { x.paid += amount; x.balance -= amount; if (x.balance <= 0) { x.balance = 0; x.status = 'paid' } }
          })
          setCollect(null)
          pushToast(t('common.saved'), { success: true })
        }} />
    </div>
  )
}

function BalancesTab({ store, update }) {
  const byCustomer = useMemo(() => {
    const m = {}
    ;(store.quickSales || []).forEach((s) => {
      if ((s.balance || 0) <= 0) return
      const k = `${s.customer} ${s.phone || ''}`.trim()
      m[k] = m[k] || { customer: s.customer, phone: s.phone || '', balance: 0, sales: 0 }
      m[k].balance += s.balance; m[k].sales += 1
    })
    return Object.values(m)
  }, [store.quickSales])
  const [collect, setCollect] = useState(null)
  return (
    <div>
      <ModeStats stats={[
        { label: t('mx.quick.openBalances'), icon: <Icon.wallet size={18} />, value: byCustomer.reduce((a, c) => a + c.balance, 0), money: true },
        { label: t('mx.quick.customersOwing'), icon: <Icon.users size={18} />, value: byCustomer.length },
      ]} />
      <Table
        columns={[
          { key: 'customer', label: t('mx.quick.customer') },
          { key: 'phone', label: t('common.phone') },
          { key: 'sales', label: t('mx.quick.sales'), numeric: true },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          { key: 'action', label: '', render: (r) => <Button size="s" onClick={() => setCollect(r)}>{t('mx.collect')}</Button> },
        ]}
        rows={byCustomer} />
      <CollectModal open={!!collect} onClose={() => setCollect(null)} title={`${t('mx.collect')} — ${collect?.customer || ''}`}
        balance={collect?.balance || 0}
        onCollect={(amount) => {
          let left = amount
          update((s) => {
            for (const x of (s.quickSales || [])) {
              if (left <= 0) break
              if (x.customer !== collect.customer || (x.balance || 0) <= 0) continue
              const take = Math.min(left, x.balance)
              x.paid += take; x.balance -= take; if (x.balance <= 0) x.status = 'paid'
              left -= take
            }
          })
          setCollect(null)
          pushToast(t('common.saved'), { success: true })
        }} />
    </div>
  )
}

function StockTab({ store, update }) {
  const track = Boolean(store.quickTrackStock)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4">
        <div>
          <p className="font-semibold">{t('mx.quick.trackStock')}</p>
          <p className="text-[13px] text-ink2">{t('mx.quick.trackStockNote')}</p>
        </div>
        <Toggle checked={track} label={t('mx.quick.trackStock')} onChange={(v) => update((s) => { s.quickTrackStock = v })} />
      </div>
      {track && (
        <Crud collection="quickStock" rows={store.quickStock}
          columns={[
            { key: 'name', label: t('mx.quick.itemName') },
            { key: 'stock', label: t('mx.quick.stock'), numeric: true },
            { key: 'price', label: t('mx.quick.price'), numeric: true, render: (r) => fm(r.price) },
          ]}
          fields={[
            { key: 'name', label: t('mx.quick.itemName'), required: true },
            { key: 'stock', label: t('mx.quick.stock'), type: 'number' },
            { key: 'price', label: t('mx.quick.price'), type: 'number' },
          ]}
          addLabel={t('mx.quick.addStockItem')} defaults={{ stock: 0, price: 0 }} />
      )}
    </div>
  )
}
