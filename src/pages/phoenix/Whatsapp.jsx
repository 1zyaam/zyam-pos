// ZYAM POS v4 — WhatsApp orders (Admin / Sell). Stats, connection form
// (saved, NEVER claimed as connected), 7-step setup guide, recent orders.
// Reads/writes ONLY via the phoenix store.
import { useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Field, TextInput, Select } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty, PhxKpiRow } from '../../components/phx.jsx'

const TODAY = '2026-12-03'
const STEPS = ['step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'step7']

export default function Whatsapp() {
  const { list, update } = usePhxStore()
  const wa = list('whatsapp')
  const orders = list('orders')
  const branches = list('branches')
  const [form, setForm] = useState(() => ({
    ordersToBranch: wa.ordersToBranch || branches[0]?.id || '',
    metaPhoneNumberId: wa.metaPhoneNumberId || '',
    metaAccessToken: wa.metaAccessToken || '',
    metaAppSecret: wa.metaAppSecret || '',
  }))
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const waToday = orders.filter((o) => o.channel === 'whatsapp' && o.date === TODAY)
  const waDelivered = waToday.filter((o) => o.status === 'delivered')
  const waSales = waToday.reduce((s, o) => s + o.total, 0)
  const waOrders = orders.filter((o) => o.channel === 'whatsapp')
  const saved = Boolean(wa.metaPhoneNumberId && wa.metaAccessToken && wa.metaAppSecret)

  const connect = () => {
    if (!form.metaPhoneNumberId.trim() || !form.metaAccessToken.trim() || !form.metaAppSecret.trim()) {
      pushToast(t('phx.whatsapp.fillAll')); return
    }
    update('whatsapp', null, {
      ...form, savedAt: TODAY, status: 'saved-not-verified',
    })
    pushToast(t('phx.whatsapp.savedNotVerified'), { success: true })
  }

  return (
    <div>
      <PhxPageHead title={t('phx.whatsapp.title')} subtitle={t('phx.whatsapp.subtitle')} icon={Icon.whatsapp} live />
      <PhxKpiRow stats={[
        { label: t('phx.whatsapp.todayOrders'), value: waToday.length, sub: `${waToday.filter((o) => o.advancePaid > 0 || o.paymentStatus === 'paid').length} ${t('phx.whatsapp.paidLabel')}`, icon: <Icon.whatsapp size={18} /> },
        { label: t('phx.whatsapp.delivered'), value: waDelivered.length, sub: t('phx.whatsapp.deliveredSub'), icon: <Icon.check size={18} /> },
        { label: t('phx.whatsapp.onlineSales'), value: waSales, money: true, sub: t('phx.whatsapp.onlineSalesSub'), icon: <Icon.wallet size={18} /> },
      ]} />
      <div className="stagger grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <PhxCard title={t('phx.whatsapp.notConnectedTitle')} subtitle={t('phx.whatsapp.notConnectedBody')}
            actions={<span className={`rounded-full px-2.5 py-1 text-[12px] font-semibold ${saved ? 'bg-lime/15 text-limetext' : 'bg-elevated text-ink2'}`}>{saved ? t('phx.whatsapp.savedBadge') : t('phx.whatsapp.notConnectedBadge')}</span>}>
            <div className="space-y-3">
              <Field label={t('phx.whatsapp.ordersGoTo')}>
                <Select value={form.ordersToBranch} onChange={(e) => set('ordersToBranch', e.target.value)}>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </Select>
              </Field>
              <Field label={t('phx.whatsapp.phoneNumberId')}>
                <TextInput value={form.metaPhoneNumberId} placeholder={t('phx.whatsapp.phoneNumberIdPh')} onChange={(e) => set('metaPhoneNumberId', e.target.value)} />
              </Field>
              <Field label={t('phx.whatsapp.accessToken')}>
                <TextInput type="password" value={form.metaAccessToken} placeholder={t('phx.whatsapp.accessTokenPh')} onChange={(e) => set('metaAccessToken', e.target.value)} autoComplete="off" />
              </Field>
              <Field label={t('phx.whatsapp.appSecret')}>
                <TextInput type="password" value={form.metaAppSecret} placeholder={t('phx.whatsapp.appSecretPh')} onChange={(e) => set('metaAppSecret', e.target.value)} autoComplete="off" />
              </Field>
              <Button icon={<Icon.whatsapp size={16} />} onClick={connect}>{t('phx.whatsapp.connectBtn')}</Button>
              <p className="flex items-start gap-2 text-[13px] text-ink2">
                <Icon.shield size={15} className="mt-0.5 shrink-0" />{t('phx.whatsapp.savedNote')}
              </p>
            </div>
          </PhxCard>

          <PhxCard title={t('phx.whatsapp.guideTitle')} subtitle={t('phx.whatsapp.guideSub')}>
            <ol className="space-y-2.5">
              {STEPS.map((s, i) => (
                <li key={s} className="flex items-start gap-3 text-[14px]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-lime text-[13px] font-bold text-limeink">{i + 1}</span>
                  <span className="pt-1">{t(`phx.whatsapp.${s}`)}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-2">
              <a className="pressable inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-[14px] font-semibold text-ink hover:text-limetext" href="https://developers.facebook.com" target="_blank" rel="noopener noreferrer">
                <Icon.globe size={16} />{t('phx.whatsapp.metaDevs')}
              </a>
              <a className="pressable inline-flex h-10 items-center gap-2 rounded-lg border border-line px-4 text-[14px] font-semibold text-ink hover:text-limetext" href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noopener noreferrer">
                <Icon.search size={16} />{t('phx.whatsapp.graphExplorer')}
              </a>
            </div>
            <a href="#/pos/phx/website" className="mt-4 inline-flex items-center gap-1.5 text-[14px] font-semibold text-limetext hover:underline">
              <Icon.settings size={15} />{t('phx.whatsapp.editHours')}
            </a>
          </PhxCard>
        </div>

        <PhxCard title={t('phx.whatsapp.recentTitle')} subtitle={t('phx.whatsapp.recentSub')}>
          {waOrders.length === 0 ? (
            <PhxEmpty kind="orders" title={t('phx.whatsapp.noOrders')} body={t('phx.whatsapp.noOrdersBody')} />
          ) : (
            <div className="stagger space-y-3">
              {waOrders.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-elevated p-4">
                  <div>
                    <h3 className="text-[15px] font-semibold text-ink">#{o.orderNo} — {o.customerName}</h3>
                    <p className="mt-0.5 text-[13px] text-ink2">
                      {formatDate(o.date)} · {o.time} · {o.items.reduce((s, l) => s + l.qty, 0)} {t('phx.menu.tabItems').toLowerCase()} · {o.status}
                    </p>
                    <p className="mt-0.5 text-[13px] text-ink2">{o.items.map((l) => `${l.name} × ${l.qty}`).join(', ')}</p>
                  </div>
                  <div className="text-right">
                    <div className="text-[16px] font-bold text-ink">{formatMoney(o.total)}</div>
                    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[12px] font-semibold ${o.paymentStatus === 'paid' ? 'bg-ok/15 text-ok' : 'bg-elevated text-ink2'}`}>
                      {o.paymentStatus === 'paid' ? t('phx.whatsapp.paidLabel') : o.paymentStatus}
                    </span>
                  </div>
                </div>
              ))}
              <p className="text-[13px] text-ink2">{t('phx.whatsapp.ordersNote')}</p>
            </div>
          )}
        </PhxCard>
      </div>
    </div>
  )
}
