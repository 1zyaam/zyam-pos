// ZYAM POS v4 — Riders (Builder A3). Route: #/pos/phx/riders
// Cash with riders, deliveries today, delivery sales/charges, add-a-rider
// form, rider list, and cash hand-backs (recorded against the rider and
// the activity log). Reads/writes the phoenix store only.
import { useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { CountUp, pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxKpiRow, PhxEmpty, PhxCard } from '../../components/phx.jsx'
import { PHX_TODAY } from './adminMoneyShared.jsx'

export default function Riders() {
  const { list, add, update } = usePhxStore()
  const riders = list('riders')
  const orders = list('orders')
  const settings = list('settings')
  const [form, setForm] = useState({ name: '', phone: '', vehicle: '', commission: '0', riding: true })
  const [error, setError] = useState('')
  const [handbackRider, setHandbackRider] = useState(null)
  const [handbackAmount, setHandbackAmount] = useState('')

  const cashWith = riders.reduce((s, r) => s + (r.cashWith || 0), 0)
  const deliveredToday = riders.reduce((s, r) => s + (r.deliveredToday || 0), 0)
  const returnedToday = riders.reduce((s, r) => s + (r.returnedToday || 0), 0)
  const deliveryOrdersToday = orders.filter((o) => o.date === PHX_TODAY && o.channel === 'delivery')
  const deliverySalesToday = deliveryOrdersToday.reduce((s, o) => s + o.total, 0)
  const deliveryChargesToday = deliveredToday * (settings.deliveryCharge || 0)

  const handbacks = useMemo(
    () => riders.flatMap((r) => (r.handbacks || []).map((h) => ({ ...h, riderName: r.name, id: h.id }))),
    [riders],
  )

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const addRider = () => {
    if (!form.name.trim()) { setError(t('phx.riders.nameRequired')); return }
    add('riders', {
      name: form.name.trim(),
      phone: form.phone.trim(),
      vehicle: form.vehicle.trim(),
      commissionPerDelivery: Math.max(0, Number(form.commission) || 0),
      riding: form.riding,
      cashWith: 0,
      deliveredToday: 0,
      returnedToday: 0,
      handbacks: [],
    })
    setForm({ name: '', phone: '', vehicle: '', commission: '0', riding: true })
    setError('')
    pushToast(t('phx.riders.riderAdded'), { success: true })
  }

  const openHandback = (rider) => {
    setHandbackRider(rider)
    setHandbackAmount(String(rider.cashWith || 0))
  }
  const saveHandback = () => {
    if (!handbackRider) return
    const amount = Math.max(0, Number(handbackAmount) || 0)
    if (amount <= 0) return
    const entry = { id: `hb_${Date.now().toString(36)}`, amount, date: PHX_TODAY }
    update('riders', handbackRider.id, {
      cashWith: Math.max(0, (handbackRider.cashWith || 0) - amount),
      handbacks: [...(handbackRider.handbacks || []), entry],
    })
    add('activityLog', { type: 'rider-cash', staff: handbackRider.name, staffId: null, amount, note: `Rider cash handed back — ${handbackRider.name}`, date: PHX_TODAY, time: '12:00', flagged: false })
    pushToast(t('phx.riders.handbackRecorded'), { success: true })
    setHandbackRider(null)
  }

  return (
    <div>
      <PhxPageHead title={t('phx.riders.title')} subtitle={t('phx.riders.subtitle')} icon={Icon.zap} />

      <PhxKpiRow stats={[
        { label: t('phx.riders.cashWithRiders'), value: cashWith, money: true, sub: cashWith === 0 ? t('phx.riders.allHandedBack') : t('phx.riders.stillOut', { amount: formatMoney(cashWith) }), icon: <Icon.wallet size={16} /> },
        { label: t('phx.riders.deliveredToday'), value: deliveredToday, sub: t('phx.riders.cameBack', { n: returnedToday }), icon: <Icon.package size={16} /> },
        { label: t('phx.riders.deliverySalesToday'), value: deliverySalesToday, money: true, icon: <Icon.cart size={16} /> },
        { label: t('phx.riders.deliveryChargesToday'), value: deliveryChargesToday, money: true, sub: t('phx.riders.setInSettings'), icon: <Icon.receipt size={16} /> },
      ]} />

      <div className="stagger grid gap-4 lg:grid-cols-5">
        <PhxCard title={t('phx.riders.addRider')} className="min-w-0 lg:col-span-2">
          <div className="space-y-4">
            <Field label={`${t('phx.riders.riderName')} *`}>
              <TextInput value={form.name} onChange={(e) => set('name', e.target.value)} placeholder={t('phx.riders.riderName')} />
            </Field>
            <Field label={t('phx.riders.phone')}>
              <TextInput value={form.phone} inputMode="tel" onChange={(e) => set('phone', e.target.value)} placeholder="0300 1234567" />
            </Field>
            <Field label={t('phx.riders.vehicle')}>
              <TextInput value={form.vehicle} onChange={(e) => set('vehicle', e.target.value)} placeholder="LEA-1234" />
            </Field>
            <Field label={t('phx.riders.commission')} hint={t('phx.riders.commissionNote')}>
              <TextInput type="number" min="0" value={form.commission} onChange={(e) => set('commission', e.target.value)} />
            </Field>
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-medium">{t('phx.riders.riding')}</span>
              <Toggle checked={form.riding} label={t('phx.riders.riding')} onChange={(v) => set('riding', v)} />
            </div>
            {error && <p className="rounded-lg bg-bad/10 px-3 py-2 text-[13px] font-semibold text-bad">{error}</p>}
            <Button className="pressable w-full" icon={<Icon.plus size={16} />} onClick={addRider}>{t('phx.riders.addRiderBtn')}</Button>
          </div>
        </PhxCard>

        <div className="grid min-w-0 gap-4 lg:col-span-3">
          <PhxCard title={t('phx.riders.cashHandedBack')} subtitle={t('phx.riders.cashHandedBackNote')} className="min-w-0">
            {handbacks.length === 0 ? (
              <PhxEmpty kind="money" title={t('phx.riders.noHandbacks')} body={t('phx.riders.cashHandedBackNote')} />
            ) : (
              <Table columns={[
                { key: 'riderName', label: t('phx.riders.riderName'), render: (r) => <span className="font-semibold text-ink">{r.riderName}</span> },
                { key: 'date', label: t('phx.attendance.date'), render: (r) => formatDate(r.date) },
                { key: 'amount', label: t('phx.riders.amount'), numeric: true, render: (r) => <span className="tabular"><CountUp value={r.amount} money /></span> },
              ]} rows={handbacks} />
            )}
          </PhxCard>
        </div>
      </div>

      <div className="mt-4">
          <PhxCard title={t('phx.riders.yourRiders')} className="min-w-0">
            {riders.length === 0 ? (
              <PhxEmpty kind="customers" title={t('phx.riders.noRiders')} body={t('phx.riders.noRidersBody')} />
            ) : (
              <Table columns={[
                { key: 'name', label: t('phx.riders.riderName'), render: (r) => (
                  <div>
                    <div className="flex items-center gap-2 font-semibold text-ink">{r.name}
                      <StatusPill tone={r.riding ? 'green' : 'grey'}>{r.riding ? t('phx.riders.ridingOn') : t('phx.riders.ridingOff')}</StatusPill>
                    </div>
                    <div className="text-[12px] text-ink2">{r.phone}{r.vehicle ? ` · ${r.vehicle}` : ''}</div>
                  </div>
                ) },
                { key: 'commission', label: t('phx.riders.commission'), render: (r) => <span>{t('phx.riders.perDelivery', { amount: r.commissionPerDelivery || 0 })}</span> },
                { key: 'cashWith', label: t('phx.riders.cashWith'), numeric: true, render: (r) => <span className="tabular"><CountUp value={r.cashWith || 0} money /></span> },
                { key: 'delivered', label: t('phx.riders.delivered'), render: (r) => <CountUp value={r.deliveredToday || 0} /> },
                { key: 'actions', label: '', render: (r) => (
                  <span className="flex flex-col items-start gap-2">
                    <Button variant="secondary" size="s" className="pressable whitespace-nowrap" disabled={!r.cashWith} icon={<Icon.wallet size={14} />} onClick={() => openHandback(r)}>{t('phx.riders.recordHandback')}</Button>
                    <Toggle checked={!!r.riding} label={t('phx.riders.riding')} onChange={(v) => update('riders', r.id, { riding: v })} />
                  </span>
                ) },
              ]} rows={riders} />
            )}
          </PhxCard>
      </div>

      <p className="mt-4 text-center text-[13px] text-ink2">
        <a href="#/pos/phx/admin-settings" className="pressable font-semibold text-lime underline underline-offset-2">{t('phx.riders.setInSettings')}</a>
      </p>

      <Modal open={!!handbackRider} onClose={() => setHandbackRider(null)} title={t('phx.riders.handbackTitle')}
        footer={<>
          <Button variant="secondary" className="pressable" onClick={() => setHandbackRider(null)}>{t('common.cancel')}</Button>
          <Button className="pressable" icon={<Icon.check size={16} />} onClick={saveHandback}>{t('phx.attendance.save')}</Button>
        </>}>
        <div className="space-y-4">
          <p className="text-[14px] text-ink2">{handbackRider?.name} · {t('phx.riders.cashWith')}: <span className="font-semibold text-ink">{formatMoney(handbackRider?.cashWith || 0)}</span></p>
          <Field label={t('phx.riders.amount')}>
            <TextInput type="number" min="0" max={handbackRider?.cashWith || 0} value={handbackAmount} onChange={(e) => setHandbackAmount(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
