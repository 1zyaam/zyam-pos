// ZYAM POS v4 — Distributor POS (master list): cartons, wholesale rates,
// retailer credit, sales reps, routes, dispatch trips, invoice collections,
// returns, ageing reports.
import { useMemo, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, CollectModal, useModeStore, formatMoney as fm, localToday } from './shared.jsx'
import { daysBetween } from '../../lib/dates.js'

export default function Distributor() {
  const [store, update, add] = useModeStore()
  const [tab, setTab] = useState('invoices')
  const openBal = (store.distInvoices || []).reduce((a, i) => a + (i.balance || 0), 0)
  const tabs = [
    { id: 'invoices', label: t('mx.dist.invoices'), icon: Icon.receipt, count: (store.distInvoices || []).filter((i) => i.balance > 0).length },
    { id: 'retailers', label: t('mx.dist.retailers'), icon: Icon.users },
    { id: 'reps', label: t('mx.dist.reps'), icon: Icon.user },
    { id: 'routes', label: t('mx.dist.routes'), icon: Icon.truck },
    { id: 'trips', label: t('mx.dist.trips'), icon: Icon.bike },
    { id: 'returns', label: t('mx.dist.returns'), icon: Icon.refresh },
    { id: 'ageing', label: t('mx.dist.ageing'), icon: Icon.chart },
  ]
  return (
    <ModeShell title={t('mx.dist.title')} sub={t('mx.dist.sub')} icon={<Icon.truck size={26} />} tabs={tabs} active={tab} onTab={setTab}>
      <ModeStats stats={[
        { label: t('mx.dist.openCredit'), icon: <Icon.wallet size={18} />, value: openBal, money: true },
        { label: t('mx.dist.retailers'), icon: <Icon.users size={18} />, value: (store.distRetailers || []).length },
        { label: t('mx.dist.tripsToday'), icon: <Icon.truck size={18} />, value: (store.distTrips || []).filter((x) => x.date === localToday()).length },
        { label: t('mx.dist.returnsTotal'), icon: <Icon.refresh size={18} />, value: (store.distReturns || []).reduce((a, r) => a + (r.amount || 0), 0), money: true },
      ]} />
      {tab === 'invoices' && <InvoicesTab store={store} update={update} />}
      {tab === 'retailers' && (
        <Crud collection="distRetailers" rows={store.distRetailers}
          columns={[
            { key: 'name', label: t('mx.dist.retailer') },
            { key: 'area', label: t('mx.dist.area') },
            { key: 'phone', label: t('common.phone') },
            { key: 'creditLimit', label: t('mx.dist.creditLimit'), numeric: true, render: (r) => fm(r.creditLimit) },
            { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          ]}
          fields={[
            { key: 'name', label: t('mx.dist.retailer'), required: true },
            { key: 'area', label: t('mx.dist.area') },
            { key: 'phone', label: t('common.phone') },
            { key: 'creditLimit', label: t('mx.dist.creditLimit'), type: 'number' },
            { key: 'balance', label: t('common.balance'), type: 'number' },
          ]}
          addLabel={t('mx.dist.addRetailer')} defaults={{ creditLimit: 50000, balance: 0 }} />
      )}
      {tab === 'reps' && (
        <Crud collection="distReps" rows={store.distReps}
          columns={[
            { key: 'name', label: t('common.name') },
            { key: 'phone', label: t('common.phone') },
            { key: 'route', label: t('mx.dist.route') },
          ]}
          fields={[
            { key: 'name', label: t('common.name'), required: true },
            { key: 'phone', label: t('common.phone') },
            { key: 'route', label: t('mx.dist.route') },
          ]}
          addLabel={t('mx.dist.addRep')} />
      )}
      {tab === 'routes' && (
        <Crud collection="distRoutes" rows={store.distRoutes}
          columns={[
            { key: 'name', label: t('mx.dist.route') },
            { key: 'rep', label: t('mx.dist.rep') },
            { key: 'shops', label: t('mx.dist.shops'), numeric: true },
          ]}
          fields={[
            { key: 'name', label: t('mx.dist.route'), required: true },
            { key: 'rep', label: t('mx.dist.rep') },
            { key: 'shops', label: t('mx.dist.shops'), type: 'number' },
          ]}
          addLabel={t('mx.dist.addRoute')} defaults={{ shops: 0 }} />
      )}
      {tab === 'trips' && (
        <Crud collection="distTrips" rows={store.distTrips}
          columns={[
            { key: 'route', label: t('mx.dist.route') },
            { key: 'rep', label: t('mx.dist.rep') },
            { key: 'date', label: t('common.date') },
            { key: 'orders', label: t('common.orders'), numeric: true },
            { key: 'value', label: t('common.total'), numeric: true, render: (r) => fm(r.value) },
            { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'completed' ? 'green' : 'amber'}>{r.status}</StatusPill> },
          ]}
          fields={[
            { key: 'route', label: t('mx.dist.route'), required: true },
            { key: 'rep', label: t('mx.dist.rep') },
            { key: 'date', label: t('common.date'), type: 'date', required: true },
            { key: 'orders', label: t('common.orders'), type: 'number' },
            { key: 'value', label: t('common.total'), type: 'number' },
            { key: 'status', label: t('common.status'), type: 'select', options: ['dispatched', 'completed'] },
          ]}
          addLabel={t('mx.dist.addTrip')} defaults={{ date: localToday(), status: 'dispatched', orders: 0, value: 0 }}
          actions={[{ label: t('mx.dist.completeTrip'), when: (r) => r.status !== 'completed', onClick: (r, update2) => {
            update2((s) => { const x = (s.distTrips || []).find((v) => v.id === r.id); if (x) x.status = 'completed' })
            pushToast(t('common.saved'), { success: true })
          } }]} />
      )}
      {tab === 'returns' && (
        <Crud collection="distReturns" rows={store.distReturns}
          columns={[
            { key: 'retailer', label: t('mx.dist.retailer') },
            { key: 'item', label: t('mx.dist.item') },
            { key: 'amount', label: t('common.amount'), numeric: true, render: (r) => fm(r.amount) },
            { key: 'reason', label: t('mx.dist.reason') },
            { key: 'date', label: t('common.date') },
          ]}
          fields={[
            { key: 'retailer', label: t('mx.dist.retailer'), required: true },
            { key: 'item', label: t('mx.dist.item'), required: true },
            { key: 'amount', label: t('common.amount'), type: 'number', required: true },
            { key: 'reason', label: t('mx.dist.reason') },
          ]}
          addLabel={t('mx.dist.addReturn')} defaults={{ date: localToday() }} />
      )}
      {tab === 'ageing' && <AgeingTab store={store} />}
    </ModeShell>
  )
}

function InvoicesTab({ store, update }) {
  const [collect, setCollect] = useState(null)
  return (
    <div>
      <Table
        columns={[
          { key: 'no', label: t('mx.dist.invoiceNo') },
          { key: 'retailer', label: t('mx.dist.retailer') },
          { key: 'date', label: t('common.date') },
          { key: 'cartons', label: t('mx.dist.cartons'), numeric: true },
          { key: 'total', label: t('common.total'), numeric: true, render: (r) => fm(r.total) },
          { key: 'paid', label: t('common.paid'), numeric: true, render: (r) => fm(r.paid) },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'paid' ? 'green' : r.status === 'partial' ? 'amber' : 'red'}>{r.status}</StatusPill> },
          { key: 'action', label: '', render: (r) => r.balance > 0 ? <Button size="s" onClick={() => setCollect(r)}>{t('mx.dist.collectPayment')}</Button> : null },
        ]}
        rows={store.distInvoices || []} />
      <CollectModal open={!!collect} onClose={() => setCollect(null)} title={`${t('mx.dist.collectPayment')} — ${collect?.no || ''} · ${collect?.retailer || ''}`}
        balance={collect?.balance || 0}
        onCollect={(amount) => {
          update((s) => {
            const inv = (s.distInvoices || []).find((x) => x.id === collect.id)
            if (inv) {
              inv.paid += amount; inv.balance -= amount
              if (inv.balance <= 0) { inv.balance = 0; inv.status = 'paid' } else inv.status = 'partial'
              const ret = (s.distRetailers || []).find((x) => x.name === inv.retailer)
              if (ret) ret.balance = Math.max(0, (ret.balance || 0) - amount)
            }
          })
          setCollect(null)
          pushToast(t('common.saved'), { success: true })
        }} />
    </div>
  )
}

function AgeingTab({ store }) {
  const buckets = useMemo(() => {
    const b = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 }
    ;(store.distInvoices || []).forEach((inv) => {
      if ((inv.balance || 0) <= 0) return
      const age = daysBetween(inv.date, localToday())
      if (age <= 30) b['0-30'] += inv.balance
      else if (age <= 60) b['31-60'] += inv.balance
      else if (age <= 90) b['61-90'] += inv.balance
      else b['90+'] += inv.balance
    })
    return b
  }, [store.distInvoices])
  const perRetailer = useMemo(() => {
    const m = {}
    ;(store.distInvoices || []).forEach((inv) => {
      if ((inv.balance || 0) <= 0) return
      m[inv.retailer] = (m[inv.retailer] || 0) + inv.balance
    })
    return Object.entries(m).map(([retailer, balance]) => ({ retailer, balance }))
  }, [store.distInvoices])
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('mx.dist.ageing')}</h3>
        {Object.entries(buckets).map(([k, v]) => (
          <div key={k} className="mt-2 flex items-center justify-between text-[14px]">
            <span>{k} {t('mx.dist.days')}</span><b className={k === '90+' && v > 0 ? 'text-bad' : ''}>{fm(v)}</b>
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('mx.dist.perRetailer')}</h3>
        {perRetailer.length === 0 && <p className="mt-2 text-[14px] text-ink2">{t('mx.dist.noDues')}</p>}
        {perRetailer.map((r) => (
          <div key={r.retailer} className="mt-2 flex items-center justify-between text-[14px]">
            <span>{r.retailer}</span><b>{fm(r.balance)}</b>
          </div>
        ))}
      </div>
    </div>
  )
}
