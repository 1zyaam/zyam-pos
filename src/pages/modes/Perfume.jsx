// ZYAM POS v4 — Perfume POS (master list): bottle-size prices, barcode
// billing, stock / suppliers / purchases, customer bills, returns, reports.
import { useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, AddDrawer, CollectModal, useModeStore, formatMoney as fm, localToday } from './shared.jsx'

const SIZES = ['50ml', '100ml', '200ml']

export default function Perfume() {
  const [store, update, add] = useModeStore()
  const [tab, setTab] = useState('sell')
  const tabs = [
    { id: 'sell', label: t('mx.perfume.sell'), icon: Icon.cart },
    { id: 'stock', label: t('mx.perfume.stock'), icon: Icon.box },
    { id: 'suppliers', label: t('mx.perfume.suppliers'), icon: Icon.users },
    { id: 'bills', label: t('mx.perfume.bills'), icon: Icon.receipt, count: (store.perfumeBills || []).filter((b) => b.status !== 'paid').length },
    { id: 'returns', label: t('mx.perfume.returns'), icon: Icon.refresh },
    { id: 'reports', label: t('mx.perfume.reports'), icon: Icon.chart },
  ]
  return (
    <ModeShell title={t('mx.perfume.title')} sub={t('mx.perfume.sub')} icon={<Icon.bottle size={26} />} tabs={tabs} active={tab} onTab={setTab}>
      {tab === 'sell' && <SellTab store={store} update={update} add={add} />}
      {tab === 'stock' && <StockTab store={store} update={update} add={add} />}
      {tab === 'suppliers' && <SuppliersTab store={store} update={update} add={add} />}
      {tab === 'bills' && <BillsTab store={store} update={update} />}
      {tab === 'returns' && (
        <Crud collection="perfumeReturns" rows={store.perfumeReturns}
          columns={[
            { key: 'billNo', label: t('mx.perfume.billNo') },
            { key: 'customer', label: t('mx.perfume.customer') },
            { key: 'item', label: t('mx.perfume.item') },
            { key: 'qty', label: t('mx.perfume.qty'), numeric: true },
            { key: 'amount', label: t('common.amount'), numeric: true, render: (r) => fm(r.amount) },
            { key: 'reason', label: t('mx.perfume.reason') },
            { key: 'date', label: t('common.date') },
          ]}
          fields={[
            { key: 'billNo', label: t('mx.perfume.billNo'), required: true },
            { key: 'customer', label: t('mx.perfume.customer'), required: true },
            { key: 'item', label: t('mx.perfume.item'), required: true },
            { key: 'qty', label: t('mx.perfume.qty'), type: 'number', required: true },
            { key: 'amount', label: t('common.amount'), type: 'number', required: true },
            { key: 'reason', label: t('mx.perfume.reason') },
          ]}
          addLabel={t('mx.perfume.addReturn')} defaults={{ date: localToday() }} />
      )}
      {tab === 'reports' && <ReportsTab store={store} />}
    </ModeShell>
  )
}

function SellTab({ store, update, add }) {
  const [q, setQ] = useState('')
  const [cart, setCart] = useState([])
  const [customer, setCustomer] = useState('')
  const [phone, setPhone] = useState('')
  const [method, setMethod] = useState('cash')
  const [lastBill, setLastBill] = useState(null)
  const products = store.perfumeProducts || []
  const found = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return products
    return products.filter((p) => p.name.toLowerCase().includes(s) || (p.brand || '').toLowerCase().includes(s) || (p.barcode || '').includes(s))
  }, [products, q])
  const total = cart.reduce((a, l) => a + l.price * l.qty, 0)
  const addToCart = (p, size) => {
    if ((p.stock || 0) <= 0) { pushToast(t('mx.perfume.outOfStock', { name: p.name })); return }
    setCart((c) => {
      const i = c.findIndex((l) => l.productId === p.id && l.size === size)
      if (i >= 0) { const n = [...c]; n[i] = { ...n[i], qty: n[i].qty + 1 }; return n }
      return [...c, { productId: p.id, name: p.name, size, price: p.prices[size], qty: 1 }]
    })
  }
  const charge = () => {
    if (!cart.length) return
    const bills = store.perfumeBills || []
    const billNo = `PF-${503 + bills.length}`
    const bill = add('perfumeBills', {
      billNo, customer: customer.trim() || 'Walk-in', phone: phone.trim(),
      items: cart.map((l) => ({ name: l.name, size: l.size, qty: l.qty, price: l.price })),
      total, paid: total, balance: 0, status: 'paid', date: localToday(), method,
    })
    update((s) => {
      cart.forEach((l) => { const p = (s.perfumeProducts || []).find((x) => x.id === l.productId); if (p) p.stock = Math.max(0, (p.stock || 0) - l.qty) })
    })
    setLastBill(bill)
    setCart([]); setCustomer(''); setPhone('')
    pushToast(t('mx.perfume.billCreated', { no: billNo }), { success: true })
  }
  const scanBarcode = () => {
    const p = products.find((x) => (x.barcode || '') === q.trim())
    if (p) { addToCart(p, '100ml'); setQ('') }
    else pushToast(t('mx.perfume.barcodeNotFound'))
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div>
        <div className="mb-3 flex gap-2">
          <div className="relative max-w-md flex-1">
            <Icon.search size={18} className="absolute top-3.5 left-3 text-ink2" />
            <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') scanBarcode() }}
              placeholder={t('mx.perfume.barcodePh')} className="h-11 w-full pl-10" aria-label={t('mx.perfume.barcodePh')} />
          </div>
          <Button variant="secondary" onClick={scanBarcode}>{t('mx.perfume.scan')}</Button>
        </div>
        <p className="mb-3 text-[13px] text-ink2">{t('mx.perfume.selectSize')}</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {found.map((p) => (
            <div key={p.id} className="rounded-2xl border border-line bg-card p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-lime/15 text-lime"><Icon.bottle size={18} /></span>
                <div className="min-w-0">
                  <div className="truncate font-semibold">{p.name}</div>
                  <div className="text-[12px] text-ink2">{p.brand} · {t('mx.perfume.barcode')}: {p.barcode}</div>
                </div>
              </div>
              <div className="mt-2 text-[13px] text-ink2">{t('mx.perfume.stock')}: <b className={p.stock <= 5 ? 'text-bad' : 'text-ink'}>{p.stock}</b></div>
              <div className="mt-3 flex flex-wrap gap-2">
                {SIZES.map((s) => (
                  <button key={s} type="button" onClick={() => addToCart(p, s)}
                    className="h-10 cursor-pointer rounded-lg bg-elevated px-3 text-[13px] font-semibold text-ink hover:bg-lime hover:text-limeink">
                    {s} · {formatMoney(p.prices[s])}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {found.length === 0 && <p className="text-ink2">{t('common.noData')}</p>}
        </div>
      </div>
      <div className="rounded-2xl border border-line bg-card p-4">
        <h3 className="font-semibold">{t('mx.perfume.cart')}</h3>
        {cart.length === 0 && <p className="mt-2 text-[14px] text-ink2">{t('mx.perfume.noItems')}</p>}
        {cart.map((l, i) => (
          <div key={i} className="mt-2 flex items-center justify-between gap-2 text-[14px]">
            <span className="min-w-0 flex-1 truncate">{l.name} · {l.size}</span>
            <span className="flex items-center gap-1">
              <button type="button" aria-label="Decrease quantity" onClick={() => setCart((c) => c.map((x, j) => j === i ? { ...x, qty: Math.max(0, x.qty - 1) } : x).filter((x) => x.qty > 0))} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-elevated"><Icon.minus size={14} /></button>
              <span className="tabular w-6 text-center font-bold">{l.qty}</span>
              <button type="button" aria-label="Increase quantity" onClick={() => setCart((c) => c.map((x, j) => j === i ? { ...x, qty: x.qty + 1 } : x))} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-elevated"><Icon.plus size={14} /></button>
            </span>
            <b className="tabular">{formatMoney(l.price * l.qty)}</b>
          </div>
        ))}
        <div className="mt-4 space-y-3">
          <Field label={t('mx.perfume.customer')}><TextInput value={customer} onChange={(e) => setCustomer(e.target.value)} /></Field>
          <Field label={t('common.phone')}><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
          <Field label={t('common.method')}>
            <Select value={method} onChange={(e) => setMethod(e.target.value)}>
              {['cash', 'card', 'easypaisa', 'jazzcash', 'raast'].map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          </Field>
          <div className="flex items-center justify-between border-t border-line pt-3">
            <span className="font-semibold">{t('common.total')}</span>
            <span className="tabular text-xl font-bold">{formatMoney(total)}</span>
          </div>
          <Button size="l" className="w-full" disabled={!cart.length} onClick={charge}>{t('mx.perfume.charge')} {formatMoney(total)}</Button>
          {lastBill && (
            <div className="rounded-xl border border-lime/40 bg-lime/10 p-3 text-[13px]">
              <p className="font-semibold text-limetext">{t('mx.perfume.billCreated', { no: lastBill.billNo })} — {formatMoney(lastBill.total)}</p>
              <Button variant="secondary" size="s" className="mt-2" icon={<Icon.printer size={15} />} onClick={() => window.print()}>{t('mx.perfume.printBill')}</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function StockTab({ store, update, add }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({})
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const save = () => {
    if (!String(f.name || '').trim()) return
    add('perfumeProducts', {
      name: String(f.name).trim(), brand: String(f.brand || '').trim(), barcode: String(f.barcode || '').trim(),
      prices: { '50ml': Number(f.price50 || 0), '100ml': Number(f.price100 || 0), '200ml': Number(f.price200 || 0) },
      stock: Number(f.stock || 0),
    })
    pushToast(t('common.saved'), { success: true })
    setOpen(false); setF({})
  }
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button icon={<Icon.plus size={16} />} onClick={() => { setF({}); setOpen(true) }}>{t('mx.perfume.addProduct')}</Button>
      </div>
      <Table
        columns={[
          { key: 'name', label: t('mx.perfume.name') },
          { key: 'brand', label: t('mx.perfume.brand') },
          { key: 'barcode', label: t('mx.perfume.barcode') },
          { key: 'p50', label: '50ml', numeric: true, render: (r) => fm(r.prices?.['50ml']) },
          { key: 'p100', label: '100ml', numeric: true, render: (r) => fm(r.prices?.['100ml']) },
          { key: 'p200', label: '200ml', numeric: true, render: (r) => fm(r.prices?.['200ml']) },
          { key: 'stock', label: t('mx.perfume.stock'), numeric: true, render: (r) => <b className={r.stock <= 5 ? 'text-bad' : ''}>{r.stock}</b> },
          { key: '__del', label: '', render: (r) => (
            <button type="button" aria-label={`${t('common.delete')} ${r.name}`} onClick={() => update((s) => { s.perfumeProducts = (s.perfumeProducts || []).filter((x) => x.id !== r.id) })} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink2 hover:text-bad"><Icon.trash size={16} /></button>
          ) },
        ]}
        rows={store.perfumeProducts || []} />
      <AddDrawer open={open} onClose={() => setOpen(false)} title={t('mx.perfume.addProduct')}
        fields={[
          { key: 'name', label: t('mx.perfume.name'), required: true },
          { key: 'brand', label: t('mx.perfume.brand') },
          { key: 'barcode', label: t('mx.perfume.barcode') },
          { key: 'price50', label: t('mx.perfume.price50'), type: 'number' },
          { key: 'price100', label: t('mx.perfume.price100'), type: 'number' },
          { key: 'price200', label: t('mx.perfume.price200'), type: 'number' },
          { key: 'stock', label: t('mx.perfume.stock'), type: 'number' },
        ]}
        values={f} setValue={set} onSave={save} />
    </div>
  )
}

function SuppliersTab({ store, update, add }) {
  const [supplier, setSupplier] = useState('')
  const [product, setProduct] = useState('')
  const [qty, setQty] = useState('')
  const [cost, setCost] = useState('')
  const recordPurchase = () => {
    const sup = (store.perfumeSuppliers || []).find((s) => s.id === supplier)
    const prod = (store.perfumeProducts || []).find((p) => p.id === product)
    if (!sup || !prod || Number(qty) <= 0 || Number(cost) < 0) return
    update((s) => {
      const p = (s.perfumeProducts || []).find((x) => x.id === product)
      if (p) p.stock = (p.stock || 0) + Number(qty)
      const sp = (s.perfumeSuppliers || []).find((x) => x.id === supplier)
      if (sp) sp.balance = (sp.balance || 0) + Number(qty) * Number(cost)
    })
    pushToast(t('mx.perfume.purchaseDone'), { success: true })
    setQty(''); setCost('')
  }
  return (
    <div className="space-y-6">
      <Crud collection="perfumeSuppliers" rows={store.perfumeSuppliers}
        columns={[
          { key: 'name', label: t('mx.perfume.name') },
          { key: 'phone', label: t('common.phone') },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
        ]}
        fields={[
          { key: 'name', label: t('mx.perfume.name'), required: true },
          { key: 'phone', label: t('common.phone') },
          { key: 'balance', label: t('common.balance'), type: 'number' },
        ]}
        addLabel={t('mx.perfume.addSupplier')} defaults={{ balance: 0 }} />
      <div className="rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('mx.perfume.recordPurchase')}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t('mx.perfume.supplier')}>
            <Select value={supplier} onChange={(e) => setSupplier(e.target.value)}>
              <option value="">{t('common.selectBusiness')}</option>
              {(store.perfumeSuppliers || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
          <Field label={t('mx.perfume.product')}>
            <Select value={product} onChange={(e) => setProduct(e.target.value)}>
              <option value="">{t('common.selectBusiness')}</option>
              {(store.perfumeProducts || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label={t('mx.perfume.qty')}><TextInput type="number" min="0" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
          <Field label={t('mx.perfume.cost')}><TextInput type="number" min="0" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
        </div>
        <Button className="mt-3" disabled={!supplier || !product || Number(qty) <= 0} onClick={recordPurchase}>{t('mx.perfume.recordPurchase')}</Button>
      </div>
    </div>
  )
}

function BillsTab({ store, update }) {
  const [collect, setCollect] = useState(null)
  return (
    <div>
      <Table
        columns={[
          { key: 'billNo', label: t('mx.perfume.billNo') },
          { key: 'customer', label: t('mx.perfume.customer') },
          { key: 'items', label: t('mx.perfume.item'), render: (r) => (r.items || []).map((i) => `${i.name} ${i.size} ×${i.qty}`).join(', ') },
          { key: 'total', label: t('common.total'), numeric: true, render: (r) => fm(r.total) },
          { key: 'paid', label: t('common.paid'), numeric: true, render: (r) => fm(r.paid) },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'paid' ? 'green' : 'amber'}>{r.status}</StatusPill> },
          { key: 'action', label: '', render: (r) => (
            <span className="flex gap-1.5">
              {r.status !== 'paid' && <Button size="s" onClick={() => setCollect(r)}>{t('mx.collect')}</Button>}
              <Button size="s" variant="secondary" icon={<Icon.printer size={14} />} onClick={() => window.print()}>{t('common.print')}</Button>
            </span>
          ) },
        ]}
        rows={store.perfumeBills || []} />
      <CollectModal open={!!collect} onClose={() => setCollect(null)} title={`${t('mx.collect')} — ${collect?.billNo || ''}`}
        balance={collect?.balance || 0}
        onCollect={(amount) => {
          update((s) => {
            const b = (s.perfumeBills || []).find((x) => x.id === collect.id)
            if (b) { b.paid += amount; b.balance -= amount; if (b.balance <= 0) { b.balance = 0; b.status = 'paid' } else b.status = 'partial' }
          })
          setCollect(null)
          pushToast(t('common.saved'), { success: true })
        }} />
    </div>
  )
}

function ReportsTab({ store }) {
  const today = localToday()
  const bills = (store.perfumeBills || []).filter((b) => b.date === today)
  const sales = bills.reduce((a, b) => a + (b.total || 0), 0)
  const openBal = (store.perfumeBills || []).reduce((a, b) => a + (b.balance || 0), 0)
  const retTotal = (store.perfumeReturns || []).reduce((a, r) => a + (r.amount || 0), 0)
  const low = (store.perfumeProducts || []).filter((p) => (p.stock || 0) <= 5).length
  return (
    <div>
      <ModeStats stats={[
        { label: t('mx.perfume.todaySales'), icon: <Icon.chart size={18} />, value: sales, money: true },
        { label: t('mx.perfume.billsToday'), icon: <Icon.receipt size={18} />, value: bills.length },
        { label: t('mx.perfume.openBalance'), icon: <Icon.wallet size={18} />, value: openBal, money: true },
        { label: t('mx.perfume.returnsTotal'), icon: <Icon.refresh size={18} />, value: retTotal, money: true },
      ]} />
      <div className="rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('mx.perfume.lowStock')}</h3>
        {(store.perfumeProducts || []).filter((p) => (p.stock || 0) <= 5).map((p) => (
          <div key={p.id} className="mt-2 flex items-center justify-between text-[14px]">
            <span>{p.name} · {p.brand}</span><b className="text-bad">{p.stock}</b>
          </div>
        ))}
        {low === 0 && <p className="mt-2 text-[14px] text-ink2">{t('mx.perfume.noLowStock')}</p>}
      </div>
    </div>
  )
}
