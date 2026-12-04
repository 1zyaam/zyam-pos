// ZYAM POS v4 — Branches (Builder A3). Route: #/pos/phx/branches
// Branch comparison over a date range, locations (plan allows 1 branch),
// main-branch details, branch prices, stock transfers and the website
// order destination. All figures are computed from store orders, expenses
// and the activity log. The store has no branchId on orders and no tills,
// price-override or transfer collections, so every order counts to the
// main branch and tills/transfers show as none yet. Reads/writes the
// phoenix store only.
import { useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { CountUp, pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxEmpty, PhxCard } from '../../components/phx.jsx'

export default function Branches() {
  const { store, list, update } = usePhxStore()
  const branches = list('branches')
  const orders = list('orders')
  const expenses = list('expenses')
  const activity = list('activityLog')
  const products = list('products')
  const website = list('website')
  const rollups = store.rollups

  const [draftFrom, setDraftFrom] = useState('2026-11-27')
  const [draftTo, setDraftTo] = useState('2026-12-03')
  const [from, setFrom] = useState('2026-11-27')
  const [to, setTo] = useState('2026-12-03')
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState({ name: '', address: '', phone: '' })
  const [destBranch, setDestBranch] = useState(website.ordersToBranch || branches[0]?.id || '')

  const inRange = (d) => d >= from && d <= to
  const rangeOrders = useMemo(() => orders.filter((o) => inRange(o.date)), [orders, from, to])
  const rangeExpenses = useMemo(() => expenses.filter((e) => inRange(e.date)), [expenses, from, to])
  const rangeRefunds = useMemo(() => activity.filter((a) => a.type === 'refund' && inRange(a.date)), [activity, from, to])

  const main = branches[0]
  const comparisonRows = useMemo(() => {
    const row = (name, isTotal) => ({
      id: isTotal ? 'all' : (main?.id || 'main'),
      name,
      orders: rangeOrders.length,
      netSales: rangeOrders.reduce((s, o) => s + o.total, 0),
      refunds: rangeRefunds.reduce((s, a) => s + (a.amount || 0), 0),
      cashReceipts: rangeOrders.reduce((s, o) => s + (o.advancePaid || 0), 0),
      expenses: rangeExpenses.reduce((s, e) => s + e.amount, 0),
      stockValue: rollups.stockValue,
      openTills: 0,
    })
    return [row(main?.name || t('phx.branches.mainBranch'), false), row(t('phx.branches.allBranches'), true)]
  }, [main, rangeOrders, rangeExpenses, rangeRefunds, rollups])

  const activeBranches = branches.filter((b) => b.active).length
  const overrides = main?.priceOverrides || []
  const transfers = main?.transfers || []

  const openEdit = () => {
    setEditForm({ name: main?.name || '', address: main?.address || '', phone: main?.phone || '' })
    setEditOpen(true)
  }
  const saveEdit = () => {
    if (!main) return
    update('branches', main.id, { name: editForm.name.trim(), address: editForm.address.trim(), phone: editForm.phone.trim() })
    pushToast(t('phx.branches.saved'), { success: true })
    setEditOpen(false)
  }
  const saveDestination = () => {
    update('website', null, { ordersToBranch: destBranch })
    pushToast(t('phx.branches.destinationSaved'), { success: true })
  }

  return (
    <div>
      <PhxPageHead title={t('phx.branches.title')} subtitle={t('phx.branches.subtitle')} icon={Icon.grid} />

      <div className="stagger grid gap-4">
        <PhxCard title={t('phx.branches.comparison')}>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <Field label={t('phx.branches.from')}>
              <TextInput type="date" value={draftFrom} onChange={(e) => setDraftFrom(e.target.value)} />
            </Field>
            <Field label={t('phx.branches.to')}>
              <TextInput type="date" value={draftTo} onChange={(e) => setDraftTo(e.target.value)} />
            </Field>
            <Button className="pressable" onClick={() => { setFrom(draftFrom); setTo(draftTo) }}>{t('phx.branches.applyDates')}</Button>
          </div>
          <Table columns={[
            { key: 'name', label: t('phx.branches.colBranch'), render: (r) => <span className="font-semibold text-ink">{r.name}</span> },
            { key: 'orders', label: t('phx.branches.colOrders'), render: (r) => <CountUp value={r.orders} /> },
            { key: 'netSales', label: t('phx.branches.colNetSales'), numeric: true, render: (r) => <span className="tabular"><CountUp value={r.netSales} money /></span> },
            { key: 'refunds', label: t('phx.branches.colRefunds'), numeric: true, render: (r) => <span className="tabular"><CountUp value={r.refunds} money /></span> },
            { key: 'cashReceipts', label: t('phx.branches.colCashReceipts'), numeric: true, render: (r) => <span className="tabular"><CountUp value={r.cashReceipts} money /></span> },
            { key: 'expenses', label: t('phx.branches.colExpenses'), numeric: true, render: (r) => <span className="tabular"><CountUp value={r.expenses} money /></span> },
            { key: 'stockValue', label: t('phx.branches.colStockValue'), numeric: true, render: (r) => <span className="tabular"><CountUp value={r.stockValue} money /></span> },
            { key: 'openTills', label: t('phx.branches.colOpenTills'), render: (r) => <CountUp value={r.openTills} /> },
          ]} rows={comparisonRows} />
        </PhxCard>

        <PhxCard title={`${t('phx.branches.locations')} · ${t('phx.branches.ofActive', { active: activeBranches, total: 1 })}`}
          actions={<Button className="pressable" disabled icon={<Icon.plus size={16} />}>{t('phx.branches.addBranch')}</Button>}>
          <p className="mb-4 text-[13px] text-ink2">{t('phx.branches.addBranchNote')}</p>
          {main && (
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line bg-elevated/50 p-4">
              <div className="flex items-start gap-3">
                <span className="icon-anim flex h-10 w-10 items-center justify-center rounded-xl bg-lime text-limeink"><Icon.home size={20} /></span>
                <div>
                  <p className="flex items-center gap-2 font-semibold text-ink">{main.name}
                    <StatusPill tone="lime">{t('phx.branches.mainActive')}</StatusPill>
                  </p>
                  <p className="mt-0.5 text-[13px] text-ink2">{t('phx.branches.businessAddress')} · {main.address} · {main.phone}</p>
                </div>
              </div>
              <Button variant="secondary" className="pressable" icon={<Icon.edit size={14} />} onClick={openEdit}>{t('phx.branches.editDetails')}</Button>
            </div>
          )}
        </PhxCard>

        <PhxCard title={t('phx.branches.branchPrices')} subtitle={t('phx.branches.branchPricesNote')}>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <Field label={t('phx.branches.branch')}>
              <Select disabled value={main?.id || ''} onChange={() => {}}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
            <Field label={t('phx.branches.item')}>
              <Select disabled value="" onChange={() => {}}>
                <option value="">{products[0]?.name || ''}</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </Select>
            </Field>
            <Field label={t('phx.branches.priceOverride')}>
              <TextInput type="number" min="0" disabled value="" onChange={() => {}} placeholder={formatMoney(0)} />
            </Field>
            <Button className="pressable" disabled>{t('phx.branches.savePrice')}</Button>
          </div>
          {overrides.length === 0 ? (
            <PhxEmpty kind="data" title={t('phx.branches.noOverrides')} body="" />
          ) : (
            <Table columns={[
              { key: 'branch', label: t('phx.branches.branch') },
              { key: 'item', label: t('phx.branches.item') },
              { key: 'override', label: t('phx.branches.priceOverride'), numeric: true, render: (r) => <span className="tabular"><CountUp value={r.override} money /></span> },
            ]} rows={overrides} />
          )}
        </PhxCard>

        <PhxCard title={t('phx.branches.transferStock')} subtitle={t('phx.branches.transferNote')}>
          <p className="mb-3 text-[13px] font-semibold text-ink">{t('phx.branches.recentTransfers')}</p>
          {transfers.length === 0 ? (
            <PhxEmpty kind="stock" title={t('phx.branches.noTransfers')} body="" />
          ) : (
            <Table columns={[
              { key: 'date', label: t('phx.attendance.date'), render: (r) => formatDate(r.date) },
              { key: 'item', label: t('phx.branches.item') },
              { key: 'qty', label: t('phx.branches.colOrders') },
            ]} rows={transfers} />
          )}
        </PhxCard>

        <PhxCard title={t('phx.branches.websiteDestination')}>
          <div className="flex flex-wrap items-end gap-3">
            <Field label={t('phx.branches.receiveAt')}>
              <Select value={destBranch} onChange={(e) => setDestBranch(e.target.value)}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </Field>
            <Button className="pressable" icon={<Icon.check size={16} />} onClick={saveDestination}>{t('phx.branches.saveDestination')}</Button>
          </div>
        </PhxCard>
      </div>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title={t('phx.branches.editBranchTitle')}
        footer={<>
          <Button variant="secondary" className="pressable" onClick={() => setEditOpen(false)}>{t('common.cancel')}</Button>
          <Button className="pressable" icon={<Icon.check size={16} />} onClick={saveEdit}>{t('phx.attendance.save')}</Button>
        </>}>
        <div className="space-y-4">
          <Field label={t('phx.branches.branchName')}>
            <TextInput value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label={t('phx.branches.address')}>
            <TextInput value={editForm.address} onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))} />
          </Field>
          <Field label={t('phx.branches.phone')}>
            <TextInput value={editForm.phone} inputMode="tel" onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
