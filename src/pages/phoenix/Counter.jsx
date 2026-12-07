// ZYAM POS v4 — Studio: Counter. Walk-in sell screen: product grid + new
// bill panel. Placing an order decrements stock, adds to kanban, shows a
// receipt, and toasts.
import { useEffect, useMemo, useRef, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { PAYMENT_METHOD_LABELS } from '../../theme/tokens.js'
import { Icon, foodIconFor, foodTintFor } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty } from '../../components/phx.jsx'
import { placeOrder, decrementStock, nextOrderNo, Seg, Stepper, MoneyRow, money, TODAY } from './studio-shared.jsx'

export default function Counter() {
  const api = usePhxStore()
  const { store } = api
  const [mode, setMode] = useState('ready')
  const [cat, setCat] = useState('All')
  const [query, setQuery] = useState('')
  const [lines, setLines] = useState([])
  // Split payment: 1+ lines of { method, amount } that must sum to the
  // bill total. Udhaar / Points lines need a customer (below).
  const [payLines, setPayLines] = useState([{ id: 1, method: 'cash', amount: 0 }])
  const payLineId = useRef(2)
  const [customerId, setCustomerId] = useState('')
  const [given, setGiven] = useState(0)
  // True once the cashier types an amount by hand: from then on the split
  // amounts are theirs, and the auto-fill below must not overwrite them.
  const splitTouched = useRef(false)
  const [discount, setDiscount] = useState(0)
  const [otherOpen, setOtherOpen] = useState(false)
  const [other, setOther] = useState({ name: '', price: 0, qty: 1 })
  const [receipt, setReceipt] = useState(null)
  // Real printing: the bill is rendered into the off-screen #print-area
  // (tokens.css .print-only) and window.print() prints ONLY that area —
  // the old toast-only "Print" never sent anything to a printer.
  const [printDoc, setPrintDoc] = useState(null)
  const doPrint = (doc) => {
    setPrintDoc(doc)
    setTimeout(() => window.print(), 100)
    pushToast(t('phx.counter.printed'), { success: true })
  }
  const draftDoc = () => ({
    shopName: store.settings.shopName, logo: store.settings.logo || '',
    billNo, date: new Date().toISOString().slice(0, 10),
    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    items: lines.map((l) => ({ name: l.name, qty: l.qty, lineTotal: l.price * l.qty })),
    subtotal, discount, total, given, change,
    payments: splitPayments, customerName: store.customers.find((c) => c.id === customerId)?.name || 'Walk-in',
  })
  const receiptDoc = () => receipt && ({
    shopName: store.settings.shopName, logo: store.settings.logo || '',
    billNo: `ZT-${String(receipt.orderNo).padStart(4, '0')}`, date: receipt.date, time: receipt.time,
    items: receipt.items.map((l) => ({ name: l.name, qty: l.qty, lineTotal: l.lineTotal })),
    subtotal: receipt.subtotal, discount: receipt.discount, total: receipt.total,
    given: receipt.given, change: receipt.change,
    payments: receipt.payments || [{ method: receipt.paymentMethod, amount: receipt.total }],
    customerName: receipt.customerName || 'Walk-in',
  })

  const categories = useMemo(() => [...new Set(store.products.filter((p) => p.active).map((p) => p.category).filter(Boolean))], [store.products])
  const products = useMemo(() => store.products.filter((p) => p.active && p.type === (mode === 'ready' ? 'ready' : 'custom')
    && (cat === 'All' || p.category === cat)
    && p.name.toLowerCase().includes(query.toLowerCase())), [store.products, mode, cat, query])
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0)
  const total = Math.max(0, subtotal - discount)
  // "Give" is cash handed over: change comes from the cash lines only.
  const splitTotal = payLines.reduce((a, l) => a + (Number(l.amount) || 0), 0)
  const splitRemaining = total - splitTotal
  const cashPortion = payLines.filter((l) => l.method === 'cash').reduce((a, l) => a + (Number(l.amount) || 0), 0)
  const change = cashPortion > 0 ? Math.max(0, given - cashPortion) : 0
  const splitPayments = payLines.map((l) => ({ method: l.method, amount: Math.round(Number(l.amount) || 0) }))
  const COUNTER_METHODS = ['cash', 'card', 'jazzcash', 'easypaisa', 'raast', 'udhaar', 'points', 'bank']
  const methodLabel = (m) => PAYMENT_METHOD_LABELS[m] || (m === 'bank' ? 'Bank' : m)
  const billNo = `ZT-${String(nextOrderNo(store.orders)).padStart(4, '0')}`

  const updatePayLine = (id, patch) => setPayLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)))
  const setPayAmount = (id, amount) => { splitTouched.current = true; updatePayLine(id, { amount }) }
  const addPayLine = () => setPayLines((ls) => [...ls, { id: payLineId.current++, method: 'card', amount: Math.max(0, total - ls.reduce((a, l) => a + (Number(l.amount) || 0), 0)) }])
  const removePayLine = (id) => setPayLines((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls))
  const fillRemainder = (id) => {
    splitTouched.current = true
    setPayLines((ls) => {
      const others = ls.filter((l) => l.id !== id).reduce((a, l) => a + (Number(l.amount) || 0), 0)
      return ls.map((l) => (l.id === id ? { ...l, amount: Math.max(0, total - others) } : l))
    })
  }
  const resetSplit = () => { splitTouched.current = false; setPayLines([{ id: payLineId.current++, method: 'cash', amount: 0 }]) }
  // Single-line bill = the old one-tap cash sale: keep the only line equal
  // to the total until the cashier types an amount by hand.
  useEffect(() => {
    if (payLines.length === 1 && !splitTouched.current) {
      setPayLines((ls) => (ls.length === 1 && ls[0].amount !== total ? [{ ...ls[0], amount: total }] : ls))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total])

  const addProduct = (p) => {
    if (p.stock <= 0) return
    setLines((ls) => {
      const ex = ls.find((l) => l.productId === p.id)
      if (ex) return ls.map((l) => (l.productId === p.id ? { ...l, qty: Math.min(p.stock, l.qty + 1) } : l))
      return [...ls, { productId: p.id, name: p.name, qty: 1, price: p.price, cost: p.cost }]
    })
  }
  const addOther = () => {
    if (!other.name.trim() || !(other.price > 0)) { pushToast(t('phx.studio.fillRequired')); return }
    setLines((ls) => [...ls, { productId: null, name: other.name, qty: other.qty, price: other.price, cost: 0 }])
    setOther({ name: '', price: 0, qty: 1 })
    setOtherOpen(false)
  }
  const clear = () => { setLines([]); setGiven(0); setDiscount(0); setCustomerId(''); resetSplit(); pushToast(t('phx.counter.cleared')) }
  const submit = () => {
    if (!lines.length) return
    if (splitPayments.some((p) => p.amount <= 0)) { pushToast(t('splitPay.linePositive')); return }
    if (splitPayments.reduce((a, p) => a + p.amount, 0) !== total) { pushToast(t('splitPay.mustEqualTotal')); return }
    if (splitPayments.some((p) => (p.method === 'udhaar' || p.method === 'points')) && !customerId) { pushToast(t('splitPay.needsCustomer')); return }
    if (cashPortion > 0 && given < cashPortion) { pushToast(t('splitPay.cashShort')); return }
    const customer = store.customers.find((c) => c.id === customerId)
    // Udhaar / Points is money NOT received now: it stays as balance due
    // (khata) instead of counting as paid. Everything else is advancePaid.
    const udhaarAmount = splitPayments.filter((p) => p.method === 'udhaar' || p.method === 'points').reduce((a, p) => a + p.amount, 0)
    const order = placeOrder(api, {
      customerId: customerId || null, customerName: customer?.name || 'Walk-in', customerPhone: customer?.phone || '',
      items: lines, discount, advancePaid: total - udhaarAmount,
      paymentMethod: splitPayments.length > 1 ? 'split' : splitPayments[0].method, channel: 'counter',
    })
    api.update('orders', order.id, { payments: splitPayments })
    decrementStock(api, lines)
    setReceipt({ ...order, payments: splitPayments, given, change, customerName: customer?.name || 'Walk-in' })
    setLines([]); setGiven(0); setDiscount(0); setCustomerId(''); resetSplit()
    pushToast(t('phx.counter.orderPlaced'), { success: true })
  }

  return (
    <div>
      <PhxPageHead
        title={t('phx.nav.counter')}
        subtitle={t('phx.counter.subtitle')}
        icon={Icon.cart} live
        actions={<Button variant="secondary" icon={<Icon.plus size={16} />} onClick={() => { window.location.hash = '#/pos/phx/orders/new' }}>{t('phx.counter.madeToOrderLink')}</Button>}
      />
      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Seg options={[{ id: 'ready', label: t('phx.counter.readyMade') }, { id: 'made', label: t('phx.counter.madeToOrder') }]} value={mode} onChange={setMode} label="Type" />
            <div className="relative min-w-48 flex-1">
              <span className="absolute top-1/2 left-3 -translate-y-1/2 text-ink2"><Icon.search size={16} /></span>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('phx.counter.searchItems')}
                className="h-11 w-full rounded-lg border border-line bg-card pr-3 pl-9 text-[15px] text-ink placeholder:text-ink3" />
            </div>
          </div>
          <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
            {['All', ...categories].map((c) => (
              <button key={c} type="button" onClick={() => setCat(c)}
                className={`h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-[13px] font-semibold ${cat === c ? 'bg-lime text-limeink' : 'border border-line bg-card text-ink'}`}>
                {c === 'All' ? t('common.all') : c}
              </button>
            ))}
          </div>
          {products.length ? (
            <div className="stagger grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {products.map((p) => (
                <button key={p.id} type="button" onClick={() => addProduct(p)} disabled={p.stock <= 0}
                  className="pressable group rounded-2xl border border-line bg-card p-4 text-left hover:border-lime/60 disabled:opacity-50">
                  <span className="flex items-start justify-between gap-2">
                    <span className={`group-icon flex h-11 w-11 items-center justify-center rounded-xl ${foodTintFor(p)}`}>{(() => { const F = foodIconFor(p); return <F size={21} /> })()}</span>
                    <span className="tabular text-[15px] font-bold text-ink">{formatMoney(p.price)}</span>
                  </span>
                  <span className="mt-2 block truncate text-[14px] font-semibold text-ink">{p.name}</span>
                  <span className="mt-0.5 block text-[12px] text-ink2">{p.category ? `${p.category} · ` : ''}{p.stock <= 0 ? t('phx.counter.outOfStock') : `${p.stock} ${t('phx.counter.stockLeft')}`}</span>
                </button>
              ))}
            </div>
          ) : (
            <PhxEmpty kind="stock" title={t('phx.counter.noReady')} body={t('phx.counter.noReadyBody')}
              ctaLabel={t('phx.counter.goProducts')} onCta={() => { window.location.hash = '#/pos/phx/products' }} />
          )}
          <Button variant="secondary" className="mt-3 w-full" icon={<Icon.plus size={16} />} onClick={() => setOtherOpen(true)}>{t('phx.counter.addNotInList')}</Button>
        </div>
        <PhxCard title={t('phx.counter.newBill')} subtitle={`${t('phx.counter.billNo')} ${billNo} · ${TODAY}`} className="lg:col-span-2">
          <p className="text-[13px] text-ink2">{lines.length} {t('phx.counter.itemsSummary')} · {money(subtotal)}</p>
          {lines.length ? (
            <ul className="mt-3 space-y-2">
              {lines.map((l, i) => (
                <li key={i} className="flex items-center justify-between gap-2 rounded-xl bg-elevated p-2.5">
                  <span className="min-w-0 truncate text-[14px] font-medium text-ink">{l.name}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <Stepper value={l.qty} min={1} onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: v } : x)))} label="Quantity" />
                    <span className="tabular w-16 text-right text-[14px] font-bold">{formatMoney(l.price * l.qty)}</span>
                    <button type="button" aria-label="Remove" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                      className="pressable flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-card text-bad"><Icon.x size={15} /></button>
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 rounded-xl border border-dashed border-line p-4 text-center text-[13px] text-ink2">{t('phx.counter.billEmpty')}</p>}
          <div className="mt-4">
            <p className="mb-2 text-[13px] font-medium text-ink2">{t('splitPay.customer')}</p>
            <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} aria-label={t('splitPay.customer')}
              className="h-11 w-full rounded-lg border border-line bg-card px-3 text-[14px] text-ink">
              <option value="">{t('splitPay.walkIn')}</option>
              {store.customers.map((c) => <option key={c.id} value={c.id}>{c.name} — {c.phone || ''}</option>)}
            </select>
          </div>
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[13px] font-medium text-ink2">{t('splitPay.splitPayment')}</p>
              <span className={`text-[13px] font-medium ${splitRemaining === 0 ? 'text-ok' : 'text-warn'}`}>{t('splitPay.remaining')}: {money(splitRemaining)}</span>
            </div>
            <div className="space-y-2">
              {payLines.map((l) => (
                <div key={l.id} className="flex items-center gap-2">
                  <select value={l.method} onChange={(e) => updatePayLine(l.id, { method: e.target.value })} aria-label={t('splitPay.splitPayment')}
                    className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-card px-2 text-[14px] text-ink">
                    {COUNTER_METHODS.map((m) => <option key={m} value={m}>{methodLabel(m)}</option>)}
                  </select>
                  <input type="number" min={0} value={l.amount} onChange={(e) => setPayAmount(l.id, Number(e.target.value) || 0)} aria-label={t('splitPay.remaining')}
                    className="tabular h-11 w-24 shrink-0 rounded-lg border border-line bg-card px-2 text-right text-[14px] font-bold text-ink" />
                  <button type="button" onClick={() => fillRemainder(l.id)} className="pressable h-11 shrink-0 cursor-pointer rounded-lg bg-elevated px-2 text-[12px] font-semibold whitespace-nowrap text-ink">{t('splitPay.fillRemainder')}</button>
                  {payLines.length > 1 && (
                    <button type="button" aria-label="Remove payment line" onClick={() => removePayLine(l.id)}
                      className="pressable flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-elevated text-bad"><Icon.x size={15} /></button>
                  )}
                </div>
              ))}
            </div>
            <Button variant="secondary" size="s" className="mt-2" onClick={addPayLine}>+ {t('splitPay.addLine')}</Button>
          </div>
          <div className="mt-4 space-y-2">
            <div className="flex items-center justify-between text-[14px] text-ink2">
              <span>{t('phx.counter.give')}</span>
              <Stepper value={given} step={100} onChange={setGiven} label="Given" />
            </div>
            <div className="flex items-center justify-between text-[14px] text-ink2">
              <span>{t('phx.counter.discountRs')}</span>
              <Stepper value={discount} step={50} max={subtotal} onChange={setDiscount} label="Discount" />
            </div>
          </div>
          <div className="mt-3 rounded-xl border border-line bg-elevated p-3">
            <MoneyRow label={t('phx.studio.total')} value={total} bold />
            <MoneyRow label={t('phx.counter.changeDue')} value={change} />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={clear} icon={<Icon.x size={15} />}>{t('phx.studio.clear')}</Button>
            <Button variant="secondary" disabled={!lines.length} onClick={() => doPrint(draftDoc())} icon={<Icon.printer size={15} />}>{t('phx.studio.print')}</Button>
            <Button className="flex-1" disabled={!lines.length} onClick={submit} icon={<Icon.check size={16} />}>{t('phx.studio.placeOrder')}</Button>
          </div>
        </PhxCard>
      </div>
      <Modal open={!!receipt} onClose={() => setReceipt(null)} title={t('phx.counter.receipt')}
        footer={<>
          <Button variant="secondary" onClick={() => doPrint(receiptDoc())} icon={<Icon.printer size={15} />}>{t('phx.studio.print')}</Button>
          <Button onClick={() => setReceipt(null)}>{t('phx.studio.close')}</Button>
        </>}>
        {receipt && (
          <div className="receipt-print rounded-xl p-5 text-[#111111]">
            <BillReceipt doc={receiptDoc()} />
          </div>
        )}
      </Modal>
      <Modal open={otherOpen} onClose={() => setOtherOpen(false)} title={t('phx.counter.otherItem')}
        footer={<>
          <Button variant="secondary" onClick={() => setOtherOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={addOther}>{t('phx.studio.add')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.counter.itemName')}><TextInput placeholder={t('phx.counter.itemNamePh')} value={other.name} onChange={(e) => setOther({ ...other, name: e.target.value })} /></Field>
          <Field label={t('phx.counter.itemPrice')}><TextInput type="number" min={0} value={other.price} onChange={(e) => setOther({ ...other, price: Number(e.target.value) || 0 })} /></Field>
          <Field label={t('phx.studio.qty')}><Stepper value={other.qty} min={1} onChange={(v) => setOther({ ...other, qty: v })} label="Quantity" /></Field>
        </div>
      </Modal>
      {printDoc && (
        <div id="print-area" className="print-only receipt-print" aria-hidden="true">
          <BillReceipt doc={printDoc} />
        </div>
      )}
    </div>
  )
}

// White receipt body (image-type style: white bg + dark ink even in the dark
// app). Used by the receipt modal AND the off-screen #print-area.
function BillReceipt({ doc }) {
  if (!doc) return null
  return (
    <div className="space-y-1 text-[14px]">
      <div className="flex flex-col items-center text-center">
        {doc.logo && <img src={doc.logo} alt="" className="mb-2 max-h-12 max-w-[160px] object-contain" />}
        <p className="text-[16px] font-bold">{doc.shopName}</p>
        <p className="text-[12px] text-[#555]">{t('phx.counter.billNo')} {doc.billNo} · {doc.date} {doc.time}</p>
      </div>
      <div className="my-2 border-t border-dashed border-[#999]" />
      {doc.items.map((l, i) => (
        <div key={i} className="flex justify-between gap-2"><span>{l.name} ×{l.qty}</span><span className="tabular font-semibold">{formatMoney(l.lineTotal)}</span></div>
      ))}
      <div className="my-2 border-t border-dashed border-[#999]" />
      <MoneyRow label={t('phx.studio.subtotal')} value={doc.subtotal} />
      <MoneyRow label={t('phx.studio.discount')} value={doc.discount} />
      <MoneyRow label={t('phx.studio.total')} value={doc.total} bold />
      <MoneyRow label={t('phx.counter.give')} value={doc.given} />
      <MoneyRow label={t('phx.counter.changeDue')} value={doc.change} />
      <div className="my-2 border-t border-dashed border-[#999]" />
      {(doc.payments || []).map((p, i) => (
        <div key={i} className="flex justify-between gap-2"><span>{PAYMENT_METHOD_LABELS[p.method] || p.method}</span><span className="tabular font-semibold">{formatMoney(p.amount)}</span></div>
      ))}
      <p className="pt-2 text-center text-[13px] text-[#555]">{t('phx.studio.paid')} · {doc.customerName || ''}</p>
    </div>
  )
}
