// ZYAM POS v4 — Accounting sync (A16). Connect is honest: it opens a dialog
// explaining that provider credentials are needed, and records the request in
// the store (settings.accountingRequested) — it never pretends to be connected.
import { useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxEmpty, PhxCard } from '../../components/phx.jsx'
import { PHX_TODAY } from './adminMoneyShared.jsx'

const PROVIDERS = ['QuickBooks Online', 'Xero']

export default function Accounting() {
  const { store, update } = usePhxStore()
  const [dialog, setDialog] = useState(null)
  const requested = store.settings?.accountingRequested || {}

  const journals = useMemo(() => {
    const rows = store.vouchers.map((v) => ({
      id: v.id,
      date: v.date,
      desc: `${v.for}${v.note ? ` — ${v.note}` : ''}`,
      type: v.kind === 'received' ? 'received' : 'expense',
      debit: v.kind === 'received' ? v.amount : 0,
      credit: v.kind === 'expense' ? v.amount : 0,
    }))
    return rows.sort((a, b) => b.date.localeCompare(a.date))
  }, [store.vouchers])

  const requestConnect = (provider) => {
    update('settings', null, {
      accountingRequested: { ...requested, [provider]: { at: PHX_TODAY, status: 'requested' } },
    })
    setDialog(null)
    pushToast(t('phx.accounting.connectionRequested'), { success: true })
  }
  const syncNow = () => pushToast(t('phx.accounting.syncToast'), { success: true })

  return (
    <div>
      <PhxPageHead title={t('phx.accounting.title')} subtitle={t('phx.accounting.subtitle')} icon={Icon.refresh}
        actions={<StatusPill tone="lime">{t('phx.accounting.readyBadge')}</StatusPill>} />
      <div className="stagger mb-4 grid gap-4 md:grid-cols-3">
        {[
          { n: 1, title: t('phx.accounting.step1'), body: t('phx.accounting.step1Body'), icon: Icon.globe },
          { n: 2, title: t('phx.accounting.step2'), body: t('phx.accounting.step2Body'), icon: Icon.book },
          { n: 3, title: t('phx.accounting.step3'), body: t('phx.accounting.step3Body'), icon: Icon.refresh },
        ].map((s) => (
          <PhxCard key={s.n} title={`${s.n}. ${s.title}`}>
            <p className="flex items-start gap-2 text-[14px] text-ink2"><s.icon size={18} className="mt-0.5 shrink-0 text-lime" />{s.body}</p>
          </PhxCard>
        ))}
      </div>
      <div className="stagger grid gap-4 lg:grid-cols-2">
        {PROVIDERS.map((p) => {
          const req = requested[p]
          return (
            <PhxCard key={p} title={p}
              actions={<StatusPill tone={req ? 'amber' : 'grey'}>{req ? t('phx.accounting.connectionRequested') : t('phx.accounting.notConnected')}</StatusPill>}>
              <p className="text-[14px] text-ink2">{t('phx.accounting.beforeConnect')}: {t('phx.accounting.beforeBody')}</p>
              <Button className="mt-4" icon={<Icon.globe size={16} />} onClick={() => setDialog(p)} disabled={!!req}>{t('phx.accounting.connect')}</Button>
            </PhxCard>
          )
        })}
      </div>
      <div className="mt-4">
        <PhxCard title={t('phx.accounting.keepBooks')} subtitle={t('phx.accounting.keepBooksSub')}
          actions={<Button icon={<Icon.refresh size={16} />} onClick={syncNow}>{t('phx.accounting.syncNow')}</Button>}>
          <h3 className="mb-3 text-[15px] font-semibold text-ink">{t('phx.accounting.recentJournals')}</h3>
          <p className="mb-3 text-[13px] text-ink2">{t('phx.accounting.recentSub')}</p>
          {journals.length === 0 ? <PhxEmpty kind="money" title={t('phx.accounting.recentJournals')} body={t('phx.accounting.noJournals')} /> : (
            <Table columns={[
              { key: 'date', label: t('phx.accounting.journalDate'), render: (r) => formatDate(r.date) },
              { key: 'desc', label: t('phx.accounting.journalDesc') },
              { key: 'type', label: t('phx.accounting.journalType'), render: (r) => <StatusPill tone={r.type === 'received' ? 'green' : 'amber'}>{r.type}</StatusPill> },
              { key: 'debit', label: t('phx.accounting.journalDebit'), numeric: true, render: (r) => (r.debit ? formatMoney(r.debit) : '—') },
              { key: 'credit', label: t('phx.accounting.journalCredit'), numeric: true, render: (r) => (r.credit ? formatMoney(r.credit) : '—') },
            ]} rows={journals} />
          )}
        </PhxCard>
      </div>
      <Modal open={!!dialog} onClose={() => setDialog(null)} title={dialog ? t('phx.accounting.connectTitle', { provider: dialog }) : ''}
        footer={<>
          <Button variant="secondary" onClick={() => setDialog(null)}>{t('phx.money.cancel')}</Button>
          <Button icon={<Icon.globe size={16} />} onClick={() => requestConnect(dialog)}>{t('phx.accounting.connect')}</Button>
        </>}>
        <p className="text-[15px] text-ink2">{dialog ? t('phx.accounting.connectBody', { provider: dialog }) : ''}</p>
      </Modal>
    </div>
  )
}
