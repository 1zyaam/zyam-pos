// ZYAM POS v4 — Deals (Admin / Sell). New-deal form + your deals list.
// Reads/writes ONLY via the phoenix store. ZYAM POS wording only.
import { useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Field, TextInput, Select, ConfirmModal } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty } from '../../components/phx.jsx'

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]
const KIND_LABELS = { combo: 'kindCombo', percent: 'kindPercent', rupees: 'kindRupees', bogo: 'kindBogo' }
const CHANNELS = ['counter', 'website', 'whatsapp']
const CHANNEL_LABELS = { counter: 'atCounter', website: 'onWebsite', whatsapp: 'onWhatsapp' }
const ORDER_TYPES = ['dine-in', 'takeaway', 'delivery']
const ORDER_LABELS = { 'dine-in': 'dineIn', takeaway: 'takeaway', delivery: 'delivery' }

function emptyForm() {
  return {
    name: '', kind: 'combo', value: '', minBill: 0, comboItems: [],
    days: [...ALL_DAYS], from: '', until: '', lastDay: '',
    channels: ['counter'], orderTypes: ['takeaway'], running: true,
  }
}

function dealToForm(d) {
  return {
    name: d.name, kind: d.kind, value: d.value ?? '', minBill: d.minBill ?? 0,
    comboItems: (d.comboItems || []).map((c) => ({ ...c })),
    days: d.days?.length ? [...d.days] : [...ALL_DAYS],
    from: d.from || '', until: d.until || '', lastDay: d.lastDay || '',
    channels: d.channels?.length ? [...d.channels] : ['counter'],
    orderTypes: d.orderTypes?.length ? [...d.orderTypes] : ['takeaway'],
    running: d.running !== false,
  }
}

function toggleIn(list, v) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v]
}

export default function DealsPhx() {
  const { list, add, update, remove } = usePhxStore()
  const deals = list('deals')
  const products = list('products')
  const [form, setForm] = useState(emptyForm)
  const [editingId, setEditingId] = useState(null)
  const [pickProduct, setPickProduct] = useState('')
  const [pickQty, setPickQty] = useState(1)
  const [deleteId, setDeleteId] = useState(null)

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const productName = (id) => products.find((p) => p.id === id)?.name || id

  const addComboItem = () => {
    if (!pickProduct) return
    setForm((f) => {
      const existing = f.comboItems.find((c) => c.productId === pickProduct)
      const comboItems = existing
        ? f.comboItems.map((c) => (c.productId === pickProduct ? { ...c, qty: c.qty + pickQty } : c))
        : [...f.comboItems, { productId: pickProduct, qty: pickQty }]
      return { ...f, comboItems }
    })
    setPickQty(1)
  }

  const saveDeal = () => {
    if (!form.name.trim()) { pushToast(t('phx.deals.nameRequired')); return }
    const payload = {
      name: form.name.trim(),
      kind: form.kind,
      value: form.kind === 'bogo' ? 0 : Number(form.value) || 0,
      minBill: (form.kind === 'percent' || form.kind === 'rupees') ? Number(form.minBill) || 0 : 0,
      comboItems: (form.kind === 'combo' || form.kind === 'bogo') ? form.comboItems : [],
      days: [...form.days].sort((a, b) => a - b),
      from: form.from, until: form.until, lastDay: form.lastDay,
      channels: form.channels, orderTypes: form.orderTypes, running: form.running,
    }
    if (editingId) { update('deals', editingId, payload); pushToast(t('phx.deals.dealSaved'), { success: true }) }
    else { add('deals', payload); pushToast(t('phx.deals.dealStarted'), { success: true }) }
    setForm(emptyForm()); setEditingId(null)
  }

  const startEdit = (d) => { setForm(dealToForm(d)); setEditingId(d.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const toggleRunning = (d) => {
    update('deals', d.id, { running: !d.running })
    pushToast(!d.running ? t('phx.deals.dealResumed') : t('phx.deals.dealPaused'), { success: true })
  }

  const valueLine = (d) => {
    if (d.kind === 'combo') return formatMoney(d.value)
    if (d.kind === 'percent') return `${d.value}%`
    if (d.kind === 'rupees') return formatMoney(d.value)
    return t('phx.deals.kindBogo')
  }

  return (
    <div>
      <PhxPageHead title={t('phx.deals.title')} subtitle={t('phx.deals.subtitle')} icon={Icon.tag} />
      <div className="stagger grid items-start gap-4 lg:grid-cols-2">
        <PhxCard title={editingId ? t('phx.deals.editDeal') : t('phx.deals.newDeal')}>
          <div className="space-y-4">
            <Field label={`${t('phx.deals.name')} *`}>
              <TextInput value={form.name} placeholder={t('phx.deals.namePh')} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <Field label={t('phx.deals.kind')}>
              <div className="flex flex-wrap gap-2">
                {Object.keys(KIND_LABELS).map((k) => (
                  <button key={k} type="button" onClick={() => set('kind', k)}
                    className={`pressable h-10 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${form.kind === k ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
                    {t(`phx.deals.${KIND_LABELS[k]}`)}
                  </button>
                ))}
              </div>
            </Field>
            {form.kind === 'combo' && (
              <Field label={t('phx.deals.setPrice')}>
                <TextInput type="number" min="0" value={form.value} onChange={(e) => set('value', e.target.value)} inputMode="numeric" />
              </Field>
            )}
            {form.kind === 'percent' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('phx.deals.percentOff')}>
                  <TextInput type="number" min="0" max="100" value={form.value} onChange={(e) => set('value', e.target.value)} inputMode="numeric" />
                </Field>
                <Field label={t('phx.deals.minBill')} hint={t('phx.deals.minBillHint')}>
                  <TextInput type="number" min="0" value={form.minBill} onChange={(e) => set('minBill', e.target.value)} inputMode="numeric" />
                </Field>
              </div>
            )}
            {form.kind === 'rupees' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label={t('phx.deals.rupeesOff')}>
                  <TextInput type="number" min="0" value={form.value} onChange={(e) => set('value', e.target.value)} inputMode="numeric" />
                </Field>
                <Field label={t('phx.deals.minBill')} hint={t('phx.deals.minBillHint')}>
                  <TextInput type="number" min="0" value={form.minBill} onChange={(e) => set('minBill', e.target.value)} inputMode="numeric" />
                </Field>
              </div>
            )}
            {(form.kind === 'combo' || form.kind === 'bogo') && (
              <Field label={t('phx.deals.comboItems')} hint={t('phx.deals.comboItemsHint')}>
                <div className="space-y-2">
                  {form.comboItems.map((c) => (
                    <div key={c.productId} className="flex items-center justify-between rounded-lg bg-elevated px-3 py-2 text-[14px]">
                      <span>{productName(c.productId)} <span className="text-ink2">× {c.qty}</span></span>
                      <button type="button" aria-label={t('phx.sell.delete')} onClick={() => set('comboItems', form.comboItems.filter((x) => x.productId !== c.productId))}
                        className="pressable cursor-pointer rounded-lg p-1 text-ink2 hover:text-bad"><Icon.x size={16} /></button>
                    </div>
                  ))}
                  <div className="flex gap-2">
                    <Select value={pickProduct} onChange={(e) => setPickProduct(e.target.value)}>
                      <option value="">{t('phx.deals.chooseItem')}</option>
                      {products.map((p) => <option key={p.id} value={p.id}>{p.name} — {formatMoney(p.price)}</option>)}
                    </Select>
                    <TextInput type="number" min="1" value={pickQty} onChange={(e) => setPickQty(Math.max(1, Number(e.target.value) || 1))} className="w-20" aria-label={t('phx.deals.qty')} />
                    <Button variant="secondary" size="s" icon={<Icon.plus size={16} />} onClick={addComboItem}>{t('phx.sell.add')}</Button>
                  </div>
                  {form.kind === 'bogo' && <p className="text-[13px] text-ink2">{t('phx.deals.bogoNote')}</p>}
                </div>
              </Field>
            )}
            <Field label={t('phx.deals.days')}>
              <div className="flex flex-wrap gap-2">
                {ALL_DAYS.map((d) => (
                  <button key={d} type="button" onClick={() => set('days', toggleIn(form.days, d))}
                    className={`pressable h-9 w-11 cursor-pointer rounded-lg text-[13px] font-semibold ${form.days.includes(d) ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
                    {t(`phx.deals.${DAY_KEYS[d]}`)}
                  </button>
                ))}
              </div>
            </Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label={t('phx.deals.from')}><TextInput type="time" value={form.from} onChange={(e) => set('from', e.target.value)} /></Field>
              <Field label={t('phx.deals.until')}><TextInput type="time" value={form.until} onChange={(e) => set('until', e.target.value)} /></Field>
              <Field label={t('phx.deals.lastDay')}><TextInput type="date" value={form.lastDay} onChange={(e) => set('lastDay', e.target.value)} /></Field>
            </div>
            <Field label={t('phx.deals.whereRuns')}>
              <div className="flex flex-wrap gap-2">
                {CHANNELS.map((c) => (
                  <button key={c} type="button" onClick={() => set('channels', toggleIn(form.channels, c))}
                    className={`pressable h-10 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${form.channels.includes(c) ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
                    {t(`phx.deals.${CHANNEL_LABELS[c]}`)}
                  </button>
                ))}
              </div>
            </Field>
            <Field label={t('phx.deals.whichOrders')}>
              <div className="flex flex-wrap gap-2">
                {ORDER_TYPES.map((o) => (
                  <button key={o} type="button" onClick={() => set('orderTypes', toggleIn(form.orderTypes, o))}
                    className={`pressable h-10 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${form.orderTypes.includes(o) ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
                    {t(`phx.deals.${ORDER_LABELS[o]}`)}
                  </button>
                ))}
              </div>
            </Field>
            <div className="flex items-center justify-between rounded-xl bg-elevated px-3 py-2.5">
              <span className="text-[14px] font-medium">{t('phx.deals.running')}</span>
              <Toggle checked={form.running} label={t('phx.deals.running')} onChange={(v) => set('running', v)} />
            </div>
            <div className="flex gap-2">
              <Button icon={<Icon.check size={16} />} onClick={saveDeal}>{editingId ? t('phx.deals.saveDeal') : t('phx.deals.startDeal')}</Button>
              {editingId && <Button variant="secondary" onClick={() => { setForm(emptyForm()); setEditingId(null) }}>{t('phx.sell.cancel')}</Button>}
            </div>
          </div>
        </PhxCard>

        <PhxCard title={t('phx.deals.yourDeals')}>
          {deals.length === 0 ? (
            <PhxEmpty kind="default" title={t('phx.deals.noDeals')} body={t('phx.deals.noDealsBody')} />
          ) : (
            <div className="stagger space-y-3">
              {deals.map((d) => (
                <div key={d.id} className="rounded-xl border border-line bg-elevated p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-[15px] font-semibold text-ink">{d.name}</h3>
                      <p className="mt-0.5 text-[13px] text-ink2">
                        {t(`phx.deals.${KIND_LABELS[d.kind]}`)} · {t('phx.deals.priceLabel')}: {valueLine(d)}
                        {(d.kind === 'percent' || d.kind === 'rupees') && d.minBill > 0 ? ` · ${t('phx.deals.minBill')}: ${formatMoney(d.minBill)}` : ''}
                      </p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${d.running ? 'bg-ok/15 text-ok' : 'bg-elevated text-ink2'}`}>
                      {d.running && <span className="live-dot mr-1.5" />}{d.running ? t('phx.deals.runningLabel') : t('phx.deals.pausedLabel')}
                    </span>
                  </div>
                  {d.comboItems?.length > 0 && (
                    <p className="mt-2 text-[13px] text-ink2">{t('phx.deals.comboSetLabel')}: {d.comboItems.map((c) => `${productName(c.productId)} × ${c.qty}`).join(', ')}</p>
                  )}
                  <p className="mt-1 text-[13px] text-ink2">
                    {d.days?.length === 7 ? t('phx.deals.allDays') : (d.days || []).map((x) => t(`phx.deals.${DAY_KEYS[x]}`)).join(', ')}
                    {d.from || d.until ? ` · ${d.from || '—'}–${d.until || '—'}` : ''}
                    {d.lastDay ? ` · ${d.lastDay}` : ''}
                  </p>
                  <p className="mt-1 text-[13px] text-ink2">
                    {t('phx.deals.channelsLabel')}: {(d.channels || []).map((c) => t(`phx.deals.${CHANNEL_LABELS[c]}`)).join(', ')} · {t('phx.deals.ordersLabel')}: {(d.orderTypes || []).map((o) => t(`phx.deals.${ORDER_LABELS[o]}`)).join(', ')}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="secondary" size="s" icon={<Icon.edit size={15} />} onClick={() => startEdit(d)}>{t('phx.sell.edit')}</Button>
                    <Button variant="secondary" size="s" icon={d.running ? <Icon.minus size={15} /> : <Icon.check size={15} />} onClick={() => toggleRunning(d)}>
                      {d.running ? t('phx.deals.pause') : t('phx.deals.resume')}
                    </Button>
                    <Button variant="danger" size="s" icon={<Icon.trash size={15} />} onClick={() => setDeleteId(d.id)}>{t('phx.sell.delete')}</Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </PhxCard>
      </div>
      <ConfirmModal open={deleteId !== null} onClose={() => setDeleteId(null)}
        title={t('phx.sell.confirmDeleteTitle')} body={t('phx.sell.confirmDeleteBody')}
        confirmLabel={t('phx.sell.delete')} danger
        onConfirm={() => { remove('deals', deleteId); pushToast(t('phx.deals.dealDeleted')); setDeleteId(null) }} />
    </div>
  )
}
