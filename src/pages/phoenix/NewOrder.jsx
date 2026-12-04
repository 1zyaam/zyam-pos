// ZYAM POS v4 — Studio: New order. Customer card + item section (ready-made /
// customised dialog) + order total panel. Place order writes to the store
// (kanban New column) and keeps the customer khata in sync.
import { useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard } from '../../components/phx.jsx'
import { placeOrder, Seg, PayMethods, Stepper, MoneyRow, useForm } from './studio-shared.jsx'

export default function NewOrder() {
  const api = usePhxStore()
  const { store } = api
  const [customerId, setCustomerId] = useState('')
  const [mode, setMode] = useState('ready') // ready | custom
  const [kind, setKind] = useState('order') // order | custom
  const [productId, setProductId] = useState('')
  const [lines, setLines] = useState([])
  const [discount, setDiscount] = useState(0)
  const [take, setTake] = useState('cod')
  const [advanceAmt, setAdvanceAmt] = useState(0)
  const [method, setMethod] = useState('cash')
  const [customOpen, setCustomOpen] = useState(false)
  const cust = useForm({ name: '', whatsapp: '', address: '', city: '', notes: '' })
  const custom = useForm({ name: '', qty: 1, weight: '1.5 lb', shape: 'Round', frosting: 'Cream cheese', flavour: 'Chocolate', price: 500, message: '', notes: '' })

  const pickedCustomer = store.customers.find((c) => c.id === customerId)
  const products = store.products.filter((p) => p.active)
  const readyProducts = products.filter((p) => (mode === 'ready' ? p.type === 'ready' : p.type === 'custom'))
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0)
  const total = Math.max(0, subtotal - discount)
  const name = pickedCustomer?.name || cust.form.name
  const phone = pickedCustomer?.phone || cust.form.whatsapp

  const pickCustomer = (id) => {
    setCustomerId(id)
    if (id) {
      const c = store.customers.find((x) => x.id === id)
      if (c) cust.setForm({ name: c.name, whatsapp: c.phone, address: c.address || '', city: '', notes: '' })
    }
  }
  const addReady = () => {
    const p = products.find((x) => x.id === productId)
    if (!p) return
    setLines((ls) => {
      const ex = ls.find((l) => l.productId === p.id)
      if (ex) return ls.map((l) => (l.productId === p.id ? { ...l, qty: l.qty + 1 } : l))
      return [...ls, { productId: p.id, name: p.name, qty: 1, price: p.price, cost: p.cost }]
    })
  }
  const addCustom = () => {
    if (!custom.form.name.trim()) { pushToast(t('phx.studio.fillRequired')); return }
    const detail = [custom.form.weight, custom.form.shape, custom.form.frosting, custom.form.flavour].filter(Boolean).join(' · ')
    setLines((ls) => [...ls, {
      productId: null, name: `${custom.form.name} (${detail})`, qty: Number(custom.form.qty) || 1,
      price: Number(custom.form.price) || 0, cost: 0,
      message: custom.form.message, notes: custom.form.notes,
    }])
    setCustomOpen(false)
    pushToast(t('phx.newOrder.customAdded'), { success: true })
  }
  const submit = () => {
    if (!name.trim() || !phone.trim()) { pushToast(t('phx.newOrder.fillName')); return }
    if (!lines.length) { pushToast(t('phx.newOrder.selectItem')); return }
    const advancePaid = take === 'advance' ? Math.min(Number(advanceAmt) || 0, total) : 0
    placeOrder(api, {
      customerId: customerId || null, customerName: name, customerPhone: phone,
      items: lines, discount, advancePaid, paymentMethod: method, channel: 'counter',
      notes: cust.form.notes || lines.map((l) => l.message).filter(Boolean).join('; '),
    })
    pushToast(t('phx.newOrder.placed'), { success: true })
    window.location.hash = '#/pos/phx/orders'
  }

  return (
    <div>
      <PhxPageHead
        title={t('phx.nav.ordersNew')}
        subtitle={t('phx.newOrder.subtitle')}
        icon={Icon.plus}
        actions={<Button variant="secondary" icon={<Icon.arrowRight size={16} />} onClick={() => { window.location.hash = '#/pos/phx/orders' }}>{t('phx.newOrder.back')}</Button>}
      />
      <div className="stagger grid items-start gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <PhxCard title={t('phx.newOrder.customerCard')}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('phx.newOrder.chooseCustomer')}>
                <Select value={customerId} onChange={(e) => pickCustomer(e.target.value)}>
                  <option value="">{t('phx.newOrder.newCustomer')}</option>
                  {store.customers.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.phone}</option>)}
                </Select>
              </Field>
              <Field label={`${t('phx.newOrder.name')} *`}>
                <TextInput placeholder={t('phx.newOrder.namePh')} value={cust.form.name} onChange={(e) => cust.set('name', e.target.value)} />
              </Field>
              <Field label={`${t('phx.newOrder.whatsapp')} *`}>
                <TextInput placeholder={t('phx.newOrder.whatsappPh')} value={cust.form.whatsapp} onChange={(e) => cust.set('whatsapp', e.target.value)} />
              </Field>
              <Field label={t('phx.newOrder.city')}>
                <TextInput placeholder={t('phx.newOrder.cityPh')} value={cust.form.city} onChange={(e) => cust.set('city', e.target.value)} />
              </Field>
              <Field label={t('phx.newOrder.address')}>
                <TextInput placeholder={t('phx.newOrder.addressPh')} value={cust.form.address} onChange={(e) => cust.set('address', e.target.value)} />
              </Field>
              <Field label={t('phx.newOrder.notes')}>
                <TextInput placeholder={t('phx.newOrder.notesPh')} value={cust.form.notes} onChange={(e) => cust.set('notes', e.target.value)} />
              </Field>
            </div>
          </PhxCard>
          <PhxCard title={t('phx.newOrder.itemCard')}>
            <div className="mb-3 flex flex-wrap gap-2">
              <Seg options={[{ id: 'order', label: t('phx.newOrder.orderItem') }, { id: 'custom', label: t('phx.newOrder.customItem') }]} value={kind} onChange={setKind} label="Item kind" />
              <Seg options={[{ id: 'ready', label: t('phx.newOrder.readyMade') }, { id: 'made', label: t('phx.newOrder.madeToOrder') }]} value={mode} onChange={setMode} label="Made" />
            </div>
            {kind === 'order' ? (
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-52 flex-1">
                  <Field label={t('phx.newOrder.chooseItem')}>
                    <Select value={productId} onChange={(e) => setProductId(e.target.value)}>
                      <option value="">{t('phx.studio.choose')}</option>
                      {readyProducts.map((p) => <option key={p.id} value={p.id}>{p.name} — {formatMoney(p.price)}</option>)}
                    </Select>
                  </Field>
                </div>
                <Button icon={<Icon.plus size={16} />} onClick={addReady} disabled={!productId}>{t('phx.studio.add')}</Button>
              </div>
            ) : (
              <Button icon={<Icon.plus size={16} />} onClick={() => setCustomOpen(true)}>{t('phx.newOrder.customiseTitle')}</Button>
            )}
            {lines.length > 0 && (
              <ul className="mt-4 space-y-2">
                {lines.map((l, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 rounded-xl border border-line bg-elevated p-3">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-ink">{l.name}</p>
                      {l.message && <p className="truncate text-[12px] text-ink2">“{l.message}”</p>}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Stepper value={l.qty} min={1} onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: v } : x)))} label="Quantity" />
                      <span className="tabular w-20 text-right text-[14px] font-bold text-ink">{formatMoney(l.price * l.qty)}</span>
                      <button type="button" aria-label="Remove" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}
                        className="pressable flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-elevated text-bad"><Icon.trash size={15} /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </PhxCard>
        </div>
        <PhxCard title={t('phx.newOrder.orderTotal')}>
          <MoneyRow label={t('phx.studio.subtotal')} value={subtotal} />
          <div className="flex items-center justify-between py-1 text-[14px] text-ink2">
            <span>{t('phx.studio.discount')}</span>
            <span className="flex items-center gap-1">
              <button type="button" aria-label="Less discount" onClick={() => setDiscount(Math.max(0, discount - 50))} className="pressable flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-elevated"><Icon.minus size={13} /></button>
              <span className="tabular w-16 text-center font-semibold text-ink">{formatMoney(discount)}</span>
              <button type="button" aria-label="More discount" onClick={() => setDiscount(Math.min(subtotal, discount + 50))} className="pressable flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-elevated"><Icon.plus size={13} /></button>
            </span>
          </div>
          <div className="mt-2 border-t border-line pt-2"><MoneyRow label={t('phx.studio.total')} value={total} bold /></div>
          <div className="mt-4">
            <p className="mb-2 text-[13px] font-medium text-ink2">{t('phx.newOrder.whatYouTake')}</p>
            <Seg options={[{ id: 'cod', label: t('phx.studio.cod') }, { id: 'advance', label: t('phx.studio.advance') }]} value={take} onChange={setTake} label="Take" />
            {take === 'advance' && (
              <div className="mt-3">
                <Field label={t('phx.studio.advanceAmount')}>
                  <TextInput type="number" min={0} max={total} value={advanceAmt} onChange={(e) => setAdvanceAmt(Number(e.target.value) || 0)} />
                </Field>
              </div>
            )}
          </div>
          <div className="mt-4">
            <p className="mb-2 text-[13px] font-medium text-ink2">{t('phx.studio.paymentMethod')}</p>
            <PayMethods value={method} onChange={setMethod} />
          </div>
          <Button className="mt-5 w-full" icon={<Icon.check size={16} />} onClick={submit}>{t('phx.studio.placeOrder')}</Button>
        </PhxCard>
      </div>
      <Modal open={customOpen} onClose={() => setCustomOpen(false)} title={t('phx.newOrder.customiseTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setCustomOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={addCustom}>{t('phx.newOrder.addItem')}</Button>
        </>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label={t('phx.newOrder.customName')}><TextInput placeholder={t('phx.newOrder.customNamePh')} value={custom.form.name} onChange={(e) => custom.set('name', e.target.value)} /></Field></div>
          <Field label={t('phx.newOrder.quantity')}><Stepper value={custom.form.qty} min={1} onChange={(v) => custom.set('qty', v)} label="Quantity" /></Field>
          <Field label={t('phx.newOrder.weight')}><TextInput value={custom.form.weight} onChange={(e) => custom.set('weight', e.target.value)} /></Field>
          <Field label={t('phx.newOrder.shape')}><TextInput placeholder={t('phx.newOrder.shapePh')} value={custom.form.shape} onChange={(e) => custom.set('shape', e.target.value)} /></Field>
          <Field label={t('phx.newOrder.frosting')}><TextInput placeholder={t('phx.newOrder.frostingPh')} value={custom.form.frosting} onChange={(e) => custom.set('frosting', e.target.value)} /></Field>
          <Field label={t('phx.newOrder.flavour')}><TextInput placeholder={t('phx.newOrder.flavourPh')} value={custom.form.flavour} onChange={(e) => custom.set('flavour', e.target.value)} /></Field>
          <Field label={t('phx.newOrder.price')}><TextInput type="number" min={0} value={custom.form.price} onChange={(e) => custom.set('price', Number(e.target.value) || 0)} /></Field>
          <Field label={t('phx.newOrder.message')}><TextInput placeholder={t('phx.newOrder.messagePh')} value={custom.form.message} onChange={(e) => custom.set('message', e.target.value)} /></Field>
          <div className="sm:col-span-2"><Field label={t('phx.newOrder.itemNotes')}><TextInput placeholder={t('phx.newOrder.itemNotesPh')} value={custom.form.notes} onChange={(e) => custom.set('notes', e.target.value)} /></Field></div>
        </div>
      </Modal>
    </div>
  )
}
