// ZYAM POS v4 — Auto & Moto POS (master list): chassis & engine no.
// tracking, tyre finder (size & DOT), qist (installment) plans, job cards.
import { useMemo, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, CollectModal, useModeStore, formatMoney as fm, localToday } from './shared.jsx'

export default function AutoMoto() {
  const [store, update] = useModeStore()
  const [tab, setTab] = useState('vehicles')
  const tabs = [
    { id: 'vehicles', label: t('mx.auto.vehicles'), icon: Icon.car },
    { id: 'tyres', label: t('mx.auto.tyres'), icon: Icon.bike },
    { id: 'qist', label: t('mx.auto.qist'), icon: Icon.wallet, count: (store.autoQists || []).filter((q) => q.status === 'active').length },
    { id: 'jobcards', label: t('mx.auto.jobcards'), icon: Icon.receipt, count: (store.autoJobCards || []).filter((j) => j.status !== 'done').length },
  ]
  return (
    <ModeShell title={t('mx.auto.title')} sub={t('mx.auto.sub')} icon={<Icon.car size={26} />} tabs={tabs} active={tab} onTab={setTab}>
      <ModeStats stats={[
        { label: t('mx.auto.vehicles'), icon: <Icon.car size={18} />, value: (store.autoVehicles || []).length },
        { label: t('mx.auto.tyresInStock'), icon: <Icon.bike size={18} />, value: (store.autoTyres || []).reduce((a, x) => a + (x.stock || 0), 0) },
        { label: t('mx.auto.qistDue'), icon: <Icon.wallet size={18} />, value: (store.autoQists || []).filter((q) => q.status === 'active').reduce((a, q) => a + (q.balance || 0), 0), money: true },
        { label: t('mx.auto.openJobs'), icon: <Icon.receipt size={18} />, value: (store.autoJobCards || []).filter((j) => j.status !== 'done').length },
      ]} />
      {tab === 'vehicles' && (
        <Crud collection="autoVehicles" rows={store.autoVehicles}
          columns={[
            { key: 'owner', label: t('mx.auto.owner') },
            { key: 'phone', label: t('common.phone') },
            { key: 'vehicle', label: t('mx.auto.vehicle') },
            { key: 'model', label: t('mx.auto.model') },
            { key: 'chassis', label: t('mx.auto.chassis') },
            { key: 'engine', label: t('mx.auto.engine') },
          ]}
          fields={[
            { key: 'owner', label: t('mx.auto.owner'), required: true },
            { key: 'phone', label: t('common.phone') },
            { key: 'vehicle', label: t('mx.auto.vehicle'), required: true },
            { key: 'model', label: t('mx.auto.model') },
            { key: 'chassis', label: t('mx.auto.chassis'), required: true },
            { key: 'engine', label: t('mx.auto.engine'), required: true },
          ]}
          addLabel={t('mx.auto.addVehicle')} />
      )}
      {tab === 'tyres' && <TyreFinder store={store} />}
      {tab === 'qist' && <QistTab store={store} update={update} />}
      {tab === 'jobcards' && (
        <Crud collection="autoJobCards" rows={store.autoJobCards}
          columns={[
            { key: 'no', label: t('mx.auto.jobNo') },
            { key: 'vehicle', label: t('mx.auto.vehicle') },
            { key: 'owner', label: t('mx.auto.owner') },
            { key: 'job', label: t('mx.auto.job') },
            { key: 'estimate', label: t('mx.auto.estimate'), numeric: true, render: (r) => fm(r.estimate) },
            { key: 'date', label: t('common.date') },
            { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'done' ? 'green' : r.status === 'in-progress' ? 'amber' : 'grey'}>{r.status}</StatusPill> },
          ]}
          fields={[
            { key: 'vehicle', label: t('mx.auto.vehicle'), required: true },
            { key: 'owner', label: t('mx.auto.owner'), required: true },
            { key: 'job', label: t('mx.auto.job'), required: true },
            { key: 'estimate', label: t('mx.auto.estimate'), type: 'number' },
            { key: 'status', label: t('common.status'), type: 'select', options: ['open', 'in-progress', 'done'] },
          ]}
          addLabel={t('mx.auto.addJobCard')} defaults={{ date: localToday(), status: 'open', no: `JC-${103 + (store.autoJobCards || []).length}` }}
          actions={[
            { label: t('mx.auto.startJob'), when: (r) => r.status === 'open', onClick: (r, update2) => {
              update2((s) => { const x = (s.autoJobCards || []).find((v) => v.id === r.id); if (x) x.status = 'in-progress' })
            } },
            { label: t('mx.auto.finishJob'), when: (r) => r.status === 'in-progress', onClick: (r, update2) => {
              update2((s) => { const x = (s.autoJobCards || []).find((v) => v.id === r.id); if (x) x.status = 'done' })
              pushToast(t('common.saved'), { success: true })
            } },
          ]} />
      )}
    </ModeShell>
  )
}

function TyreFinder({ store }) {
  const [size, setSize] = useState('')
  const [dot, setDot] = useState('')
  const found = useMemo(() => {
    const s = size.trim().toLowerCase()
    const d = dot.trim().toLowerCase()
    return (store.autoTyres || []).filter((x) => (!s || x.size.toLowerCase().includes(s)) && (!d || (x.dot || '').toLowerCase().includes(d)))
  }, [store.autoTyres, size, dot])
  return (
    <div>
      <div className="mb-4 rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('mx.auto.tyreFinder')}</h3>
        <p className="mt-1 text-[13px] text-ink2">{t('mx.auto.tyreNote')}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <input value={size} onChange={(e) => setSize(e.target.value)} placeholder={t('mx.auto.sizePh')} className="h-11 w-full" aria-label={t('mx.auto.sizePh')} />
          <input value={dot} onChange={(e) => setDot(e.target.value)} placeholder={t('mx.auto.dotPh')} className="h-11 w-full" aria-label={t('mx.auto.dotPh')} />
        </div>
      </div>
      <Crud collection="autoTyres" rows={found}
        columns={[
          { key: 'size', label: t('mx.auto.size') },
          { key: 'brand', label: t('mx.auto.brand') },
          { key: 'dot', label: t('mx.auto.dot') },
          { key: 'stock', label: t('mx.auto.stock'), numeric: true },
          { key: 'price', label: t('mx.auto.price'), numeric: true, render: (r) => fm(r.price) },
        ]}
        fields={[
          { key: 'size', label: t('mx.auto.size'), required: true, placeholder: '175/65 R14' },
          { key: 'brand', label: t('mx.auto.brand') },
          { key: 'dot', label: t('mx.auto.dot'), placeholder: 'DOT 1225' },
          { key: 'stock', label: t('mx.auto.stock'), type: 'number' },
          { key: 'price', label: t('mx.auto.price'), type: 'number' },
        ]}
        addLabel={t('mx.auto.addTyre')} defaults={{ stock: 0, price: 0 }} />
    </div>
  )
}

function QistTab({ store, update }) {
  const [collect, setCollect] = useState(null)
  return (
    <div>
      <Table
        columns={[
          { key: 'customer', label: t('mx.auto.customer') },
          { key: 'item', label: t('mx.auto.item') },
          { key: 'total', label: t('common.total'), numeric: true, render: (r) => fm(r.total) },
          { key: 'paid', label: t('common.paid'), numeric: true, render: (r) => fm(r.paid) },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          { key: 'monthly', label: t('mx.auto.monthly'), numeric: true, render: (r) => fm(r.monthly) },
          { key: 'nextDue', label: t('mx.auto.nextDue') },
          { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'active' ? 'amber' : 'green'}>{r.status}</StatusPill> },
          { key: 'action', label: '', render: (r) => r.status === 'active' ? <Button size="s" onClick={() => setCollect(r)}>{t('mx.auto.collectQist')}</Button> : null },
        ]}
        rows={store.autoQists || []} />
      <CollectModal open={!!collect} onClose={() => setCollect(null)} title={`${t('mx.auto.collectQist')} — ${collect?.customer || ''} · ${collect?.item || ''}`}
        balance={Math.min(collect?.balance || 0, collect?.monthly || 0)}
        onCollect={(amount) => {
          update((s) => {
            const q = (s.autoQists || []).find((x) => x.id === collect.id)
            if (q) {
              q.paid += amount; q.balance -= amount
              if (q.balance <= 0) { q.balance = 0; q.status = 'completed' }
              else { const d = new Date(q.nextDue || localToday()); d.setMonth(d.getMonth() + 1); q.nextDue = d.toISOString().slice(0, 10) }
            }
          })
          setCollect(null)
          pushToast(t('common.saved'), { success: true })
        }} />
    </div>
  )
}
