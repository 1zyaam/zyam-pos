// ZYAM POS v4 — Alerts (A4). Flagged entries come from the store activity
// log; WhatsApp numbers + thresholds persist to the store whatsapp object.
import { useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore, getExpiryAlerts } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Field, TextInput } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxEmpty, PhxCard } from '../../components/phx.jsx'
import { PHX_TODAY, sum } from './adminMoneyShared.jsx'

export default function Alerts() {
  const { store, update } = usePhxStore()
  const wa = store.whatsapp || {}
  const [numbers, setNumbers] = useState((wa.alertNumbers || ['+92 310 8184225']).join('\n'))
  const [instant, setInstant] = useState(wa.instantAlerts !== false)
  const [daily, setDaily] = useState(wa.dailySummary !== false)
  const [th, setTh] = useState({
    billDeletedOver: wa.thresholds?.billDeletedOver ?? 0,
    refundOver: wa.thresholds?.refundOver ?? 500,
    discountAtLeast: wa.thresholds?.discountAtLeast ?? 20,
    cashShortBy: wa.thresholds?.cashShortBy ?? 100,
    drawerWithoutSale: wa.thresholds?.drawerWithoutSale ?? 6,
  })

  const flagged = useMemo(() => [...store.activityLog.filter((a) => a.flagged)]
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)).slice(0, 150), [store.activityLog])
  const storeAlerts = useMemo(() => [...store.alerts].sort((a, b) => b.date.localeCompare(a.date)), [store.alerts])
  const todayFlagged = store.activityLog.filter((a) => a.date === PHX_TODAY && a.flagged).length
  const todaySales = sum(store.orders.filter((o) => o.date === PHX_TODAY), (o) => o.total)
  // Expiry alerts (worker C's collection): products past expiry or expiring
  // in the next 30 days, earliest first. Reads the same helper the
  // Inventory page uses, so the two screens can never disagree.
  const expiryAlerts = useMemo(() => getExpiryAlerts(store.products), [store.products])

  const summaryNow = () => pushToast(t('phx.alerts.summaryToast', { sales: formatMoney(todaySales), flagged: todayFlagged }), { success: true })
  const save = () => {
    const list = numbers.split('\n').map((s) => s.trim()).filter(Boolean)
    if (list.length > 5) { pushToast(t('phx.alerts.tooManyNumbers')); return }
    update('whatsapp', null, {
      alertNumbers: list,
      instantAlerts: instant,
      dailySummary: daily,
      thresholds: {
        billDeletedOver: Number(th.billDeletedOver) || 0,
        refundOver: Number(th.refundOver) || 0,
        discountAtLeast: Number(th.discountAtLeast) || 0,
        cashShortBy: Number(th.cashShortBy) || 0,
        drawerWithoutSale: Number(th.drawerWithoutSale) || 0,
      },
    })
    pushToast(t('phx.alerts.settingsSaved'), { success: true })
  }

  return (
    <div>
      <PhxPageHead title={t('phx.alerts.title')} subtitle={t('phx.alerts.subtitle')} icon={Icon.bell}
        actions={<Button icon={<Icon.bell size={16} />} onClick={summaryNow}>{t('phx.alerts.summaryNow')}</Button>} />
      <div className="stagger grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3 space-y-4">
          <PhxCard title={flagged.length === 0 ? t('phx.alerts.caughtUp') : t('phx.alerts.latest150')}>
            {flagged.length === 0 ? <PhxEmpty kind="default" title={t('phx.alerts.caughtUp')} body={t('phx.alerts.noAlerts')} /> : (
              <Table columns={[
                { key: 'date', label: t('phx.money.date'), render: (r) => `${formatDate(r.date)} ${r.time}` },
                { key: 'staff', label: t('phx.money.staff') },
                { key: 'note', label: t('phx.money.note') },
                { key: 'amount', label: t('phx.money.amount'), numeric: true, render: (r) => formatMoney(r.amount) },
                { key: 'flagged', label: t('phx.alerts.flaggedEntry'), render: () => <StatusPill tone="red">{t('phx.alerts.flaggedEntry')}</StatusPill> },
              ]} rows={flagged} />
            )}
          </PhxCard>
          {storeAlerts.length > 0 && (
            <PhxCard title={t('phx.alerts.latest150')}>
              <div className="space-y-3">
                {storeAlerts.map((a) => (
                  <div key={a.id} className="flex items-start gap-3 rounded-lg border border-line bg-elevated p-3">
                    <span className="icon-anim flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-lime/15 text-lime"><Icon.alert size={16} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink">{a.title}</p>
                      <p className="text-[13px] text-ink2">{a.detail} · {formatDate(a.date)}</p>
                    </div>
                    <StatusPill tone={a.read ? 'grey' : 'amber'}>{a.severity}</StatusPill>
                  </div>
                ))}
              </div>
            </PhxCard>
          )}
          <PhxCard title={t('inventory.expiryTitle')} subtitle={t('inventory.expirySub')}>
            {expiryAlerts.length === 0 ? (
              <PhxEmpty kind="default" title={t('inventory.expiryTitle')} body={t('inventory.expiryNoAlerts')} />
            ) : (
              <div className="space-y-3">
                {expiryAlerts.map((p) => (
                  <div key={p.id} className="flex items-start gap-3 rounded-lg border border-line bg-elevated p-3">
                    <span className={`icon-anim flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${p.status === 'expired' ? 'bg-red-500/15 text-red-500' : 'bg-amber-500/15 text-amber-500'}`}><Icon.alert size={16} /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-ink">{p.name}</p>
                      <p className="text-[13px] text-ink2">{formatDate(p.expiryDate)} · {p.daysLeft < 0 ? t('inventory.expiryDaysOverdue', { n: -p.daysLeft }) : t('inventory.daysLeft', { n: p.daysLeft })}</p>
                    </div>
                    <StatusPill tone={p.status === 'expired' ? 'red' : 'amber'}>{p.status === 'expired' ? t('inventory.expiryExpired') : t('inventory.expiryExpiring')}</StatusPill>
                  </div>
                ))}
              </div>
            )}
          </PhxCard>
        </div>
        <div className="lg:col-span-2 space-y-4">
          <PhxCard title={t('phx.alerts.phoneTitle')} subtitle={t('phx.alerts.phoneSub')}>
            <Field label={t('phx.alerts.numbersLabel')} hint={t('phx.alerts.numbersHint')}>
              <textarea rows={3} value={numbers} onChange={(e) => setNumbers(e.target.value)}
                className="w-full rounded-lg border border-line bg-elevated px-3 py-2 text-[15px] text-ink" />
            </Field>
            <p className="mt-2 flex items-center gap-2 text-[13px] text-ink2"><Icon.whatsapp size={16} />{t('phx.alerts.notConnected')}</p>
          </PhxCard>
          <PhxCard title={t('phx.alerts.settingsTitle')}>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3"><span className="text-[14px] font-medium text-ink">{t('phx.alerts.instant')}</span><Toggle checked={instant} onChange={setInstant} label={t('phx.alerts.instant')} /></div>
              <div className="flex items-center justify-between gap-3"><span className="text-[14px] font-medium text-ink">{t('phx.alerts.dailySummary')}</span><Toggle checked={daily} onChange={setDaily} label={t('phx.alerts.dailySummary')} /></div>
            </div>
            <h3 className="mt-5 mb-3 text-[15px] font-semibold text-ink">{t('phx.alerts.whenTitle')}</h3>
            <div className="space-y-3">
              <Field label={t('phx.alerts.billDeletedOver')} hint={t('phx.alerts.everyOne')}><TextInput type="number" value={th.billDeletedOver} onChange={(e) => setTh({ ...th, billDeletedOver: e.target.value })} /></Field>
              <Field label={t('phx.alerts.refundOver')}><TextInput type="number" value={th.refundOver} onChange={(e) => setTh({ ...th, refundOver: e.target.value })} /></Field>
              <Field label={`${t('phx.alerts.discountAtLeast')} (%)`}><TextInput type="number" value={th.discountAtLeast} onChange={(e) => setTh({ ...th, discountAtLeast: e.target.value })} /></Field>
              <Field label={t('phx.alerts.cashShortBy')}><TextInput type="number" value={th.cashShortBy} onChange={(e) => setTh({ ...th, cashShortBy: e.target.value })} /></Field>
              <Field label={`${t('phx.alerts.drawerMoreThan')} (${t('phx.alerts.timesShift')})`}><TextInput type="number" value={th.drawerWithoutSale} onChange={(e) => setTh({ ...th, drawerWithoutSale: e.target.value })} /></Field>
            </div>
            <Button className="mt-5" icon={<Icon.check size={16} />} onClick={save}>{t('phx.alerts.saveSettings')}</Button>
          </PhxCard>
        </div>
      </div>
    </div>
  )
}
