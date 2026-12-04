// ZYAM POS v4 — Loyalty & gift cards (A5). Loyalty settings persist to the
// store loyalty object; gift cards are written to the giftCards collection.
import { useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { CountUp, pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxEmpty, PhxCard } from '../../components/phx.jsx'
import { PHX_TODAY, sum } from './adminMoneyShared.jsx'

export default function Rewards() {
  const { store, update, add } = usePhxStore()
  const loyalty = store.loyalty || { enabled: false, rupeesPerPoint: 100, minPointsToUse: 0 }
  const [enabled, setEnabled] = useState(loyalty.enabled)
  const [rupeesPerPoint, setRupeesPerPoint] = useState(loyalty.rupeesPerPoint || 100)
  const [minPoints, setMinPoints] = useState(loyalty.minPointsToUse || 0)
  const [code, setCode] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')

  const previewPoints = Math.floor(1000 / Math.max(1, Number(rupeesPerPoint) || 100))
  const pointsList = useMemo(() => store.customers
    .map((c) => ({ ...c, points: Math.floor((c.lifetimeSpent || 0) / Math.max(1, Number(rupeesPerPoint) || 100)) }))
    .sort((a, b) => b.points - a.points), [store.customers, rupeesPerPoint])
  const giftCards = useMemo(() => [...store.giftCards].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [store.giftCards])
  const totalPoints = sum(pointsList, (c) => c.points)

  const saveLoyalty = () => {
    update('loyalty', null, {
      enabled,
      rupeesPerPoint: Math.max(1, Number(rupeesPerPoint) || 100),
      minPointsToUse: Math.max(0, Number(minPoints) || 0),
    })
    pushToast(t('phx.rewards.loyaltySaved'), { success: true })
  }
  const fundCard = () => {
    const amt = Number(amount)
    if (!amt || amt <= 0) { pushToast(t('phx.rewards.amountNeeded')); return }
    const cleanCode = code.trim()
    const existing = cleanCode ? giftCards.find((g) => g.code.toLowerCase() === cleanCode.toLowerCase()) : null
    if (existing) {
      update('giftCards', existing.id, { balance: (existing.balance || 0) + amt })
    } else {
      add('giftCards', {
        code: cleanCode || `ZYAM-${1000 + giftCards.length + 1}`,
        balance: amt,
        customerId: null,
        customerName: '—',
        createdAt: PHX_TODAY,
        paymentMethod: method,
      })
    }
    setCode(''); setAmount('')
    pushToast(t('phx.rewards.cardFunded'), { success: true })
  }

  return (
    <div>
      <PhxPageHead title={t('phx.rewards.title')} subtitle={t('phx.rewards.subtitle')} icon={Icon.star}
        actions={<StatusPill tone={enabled ? 'green' : 'grey'}>{enabled ? t('phx.rewards.enable') : t('phx.rewards.paused')}</StatusPill>} />
      <div className="mb-4 flex items-start gap-3 rounded-xl border border-lime/40 bg-lime/10 p-4">
        <span className="icon-anim flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lime text-limeink"><Icon.star size={18} /></span>
        <div>
          <p className="font-semibold text-ink">{t('phx.rewards.banner')}</p>
          <p className="text-[13px] text-ink2">{t('phx.rewards.bannerSub')}</p>
        </div>
      </div>
      <div className="stagger grid gap-4 lg:grid-cols-2">
        <PhxCard title={t('phx.rewards.loyaltyTitle')}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[14px] font-medium text-ink">{t('phx.rewards.enable')}</span>
            <Toggle checked={enabled} onChange={setEnabled} label={t('phx.rewards.enable')} />
          </div>
          <div className="mt-4 space-y-3">
            <Field label={t('phx.rewards.rupeesPerPoint')}><TextInput type="number" min="1" value={rupeesPerPoint} onChange={(e) => setRupeesPerPoint(e.target.value)} /></Field>
            <Field label={t('phx.rewards.minPoints')}><TextInput type="number" min="0" value={minPoints} onChange={(e) => setMinPoints(e.target.value)} /></Field>
          </div>
          <p className="mt-4 rounded-lg border border-line bg-elevated p-3 text-[14px] text-ink">{t('phx.rewards.preview', { n: previewPoints })}</p>
          <p className="mt-3 text-[13px] text-ink2">{t('phx.rewards.earnNote')}</p>
          <Button className="mt-4" icon={<Icon.check size={16} />} onClick={saveLoyalty}>{t('phx.rewards.saveLoyalty')}</Button>
        </PhxCard>
        <PhxCard title={t('phx.rewards.giftTitle')}>
          <div className="space-y-3">
            <Field label={t('phx.rewards.cardCode')} hint={t('phx.rewards.cardCodeHint')}><TextInput value={code} onChange={(e) => setCode(e.target.value)} placeholder="ZYAM-1001" /></Field>
            <Field label={t('phx.rewards.amountReceived')}><TextInput type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" /></Field>
            <Field label={t('phx.rewards.paymentMethod')}><Select value={method} onChange={(e) => setMethod(e.target.value)}>
              {['cash', 'card', 'easypaisa', 'jazzcash', 'raast'].map((m) => <option key={m} value={m}>{t(`phx.money.${m}`)}</option>)}
            </Select></Field>
          </div>
          <Button className="mt-4" icon={<Icon.plus size={16} />} onClick={fundCard}>{t('phx.rewards.fundCard')}</Button>
        </PhxCard>
      </div>
      <div className="stagger mt-4 grid gap-4 lg:grid-cols-2">
        <PhxCard title={t('phx.rewards.customerPoints')} subtitle={t('phx.rewards.customerPointsSub')}>
          {pointsList.filter((c) => c.points > 0).length === 0 ? <PhxEmpty kind="customers" title={t('phx.rewards.customerPoints')} body={t('phx.rewards.noPoints')} /> : (
            <div className="space-y-3">
              {pointsList.filter((c) => c.points > 0).slice(0, 10).map((c) => (
                <div key={c.id} className="flex items-center gap-3">
                  <span className="icon-anim flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lime/15 text-lime"><Icon.user size={16} /></span>
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium text-ink">{c.name}</span><span className="text-[12px] text-ink2">{t('phx.rewards.lifetimeSpent')}: {formatMoney(c.lifetimeSpent || 0)}</span></span>
                  <span className="tabular font-bold text-ink"><CountUp value={c.points} /> {t('phx.rewards.points')}</span>
                </div>
              ))}
              <p className="text-[12px] text-ink2">{t('phx.rewards.points')}: {totalPoints}</p>
            </div>
          )}
        </PhxCard>
        <PhxCard title={t('phx.rewards.recentCards')} subtitle={t('phx.rewards.recentCardsSub')}>
          {giftCards.length === 0 ? <PhxEmpty kind="money" title={t('phx.rewards.recentCards')} body={t('phx.rewards.noCards')} /> : (
            <Table columns={[
              { key: 'code', label: t('phx.rewards.cardCode') },
              { key: 'customerName', label: t('phx.adminReports.customer') },
              { key: 'balance', label: t('phx.rewards.giftBalance'), numeric: true, render: (r) => formatMoney(r.balance) },
              { key: 'createdAt', label: t('phx.money.date') },
            ]} rows={giftCards} />
          )}
        </PhxCard>
      </div>
    </div>
  )
}
