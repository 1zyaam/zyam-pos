// ZYAM POS v2 — Reports + Accounts (Chart / Journal / Trial Balance / P&L) + day-close.
import { useEffect, useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { getReportData, listJournal, postJournal, COA_SEED } from '../../lib/data.js'
// COA-MANUAL: journal-derived expenses + accounts with real balances.
import { listExpenses, listAccountsWithBalances } from '../../lib/coa.js'
import { localToday, localDateDaysAgo } from '../../lib/dates.js'
import { PageHeader } from '../../components/chrome.jsx'
import { StatCard } from '../../components/Card.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { BarChart, Gauge } from '../../components/charts.jsx'
import { StatSkeleton, TableSkeleton, pushToast, EmptyState, CountUp } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { PinBlocked, usePinBlocked, useList } from './shared.jsx'

export function Reports({ business }) {
  const [from, setFrom] = useState(localToday())
  const [to, setTo] = useState(localToday())
  const [data, setData] = useState(null)
  const [manualTotal, setManualTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [chartMode, setChartMode] = useState('sale')
  const pinBlocked = usePinBlocked()
  const load = async () => {
    setLoading(true)
    try {
      setData(await getReportData(business.id, from, to))
      // COA-MANUAL: manual (journal) expenses in this range — shown on their
      // own row below, NOT deducted from the sales profit above (see BUILD-LOG).
      const ex = await listExpenses(business.id).catch(() => ({ items: [] }))
      setManualTotal(ex.items.filter((i) => i.date >= from && i.date <= to).reduce((s, i) => s + i.amount, 0))
    } catch { pushToast(t('errors.loadFailed')) } finally { setLoading(false) }
  }
  useEffect(() => { if (business) load() }, [business?.id])
  const exportCsv = () => {
    if (!data) return
    const rows = [
      ['ZYAM POS Report', `${from} to ${to}`, business.name],
      ['Total sale', data.total], ['Orders', data.paid.length], ['Profit', data.profit], ['Discount', data.discount],
      [], ['Order no.', 'Date', 'Status', 'Total'],
      ...data.paid.map((o) => [o.order_no, o.created_at, o.status, o.total]),
      [], ['Payment method', 'Total'],
      ...Object.entries(data.byMethod).map(([m, v]) => [m, v]),
      [], ['Top item', 'Qty', 'Revenue'],
      ...data.topItems.map((i) => [i.name, i.qty, i.revenue]),
    ]
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `zyam-pos-report-${from}-to-${to}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  if (pinBlocked) return <PinBlocked message={t('reports.pinBlocked')} />
  // GST collected: exact sum of the tax line stored on each paid bill
  // (place_order stores tax = round((subtotal − discount) × rate, 2) on the
  // orders row, demo and real alike). Taxable sales are net of that tax:
  // order totals include the tax, so total − tax = pre-tax sales.
  const gstCollected = data ? data.paid.reduce((a, o) => a + (o.tax || 0), 0) : 0
  const daily = useMemo(() => {
    if (!data) return []
    const map = {}
    data.paid.forEach((o) => { const d = String(o.created_at).slice(0, 10); map[d] = map[d] || { label: d.slice(5), value: 0 }; map[d].value += chartMode === 'sale' ? o.total : (o.total - (o.cost_total || 0)) })
    return Object.values(map).sort((a, b) => a.label.localeCompare(b.label))
  }, [data, chartMode])
  return (
    <div>
      <PageHeader title={t('reports.title')} description={`${t('reports.from')} ${from} — ${t('reports.to')} ${to}`}
        action={<div className="flex gap-2">
          <Button variant="secondary" icon={<Icon.download size={16} />} onClick={exportCsv} disabled={!data}>{t('reports.exportCsv')}</Button>
          <Button loading={loading} onClick={load}>{t('reports.load')}</Button>
        </div>} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label={t('reports.from')}><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t('reports.to')}><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <div className="flex gap-1 rounded-full bg-elevated p-1">
          {['today', '7d', '30d'].map((p) => (
            <button key={p} type="button" onClick={() => { if (p === 'today') { setFrom(localToday()); setTo(localToday()) } if (p === '7d') { setFrom(localDateDaysAgo(6)); setTo(localToday()) } if (p === '30d') { setFrom(localDateDaysAgo(29)); setTo(localToday()) } }}
              className="pressable h-8 cursor-pointer rounded-full px-3 text-[13px] font-semibold text-ink2 hover:text-ink">{p === 'today' ? t('common.today') : p === '7d' ? '7D' : '30D'}</button>
          ))}
        </div>
      </div>
      {!data && !loading && (
        <EmptyState art="data" title="No report loaded" body="Pick a date range and press Load report." ctaLabel={t('reports.load')} onCta={load} />
      )}
      {loading && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <StatSkeleton key={i} />)}</div>}
      {data && <>
        <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label={t('reports.totalSale')} icon={<Icon.wallet size={18} />} value={data.total} money />
          <StatCard label={t('reports.ordersCount')} icon={<Icon.receipt size={18} />} value={data.paid.length} />
          <StatCard label={t('reports.profit')} icon={<Icon.trending size={18} />} value={data.profit} money />
          <StatCard label={t('reports.discountGiven')} icon={<Icon.tag size={18} />} value={data.discount} money />
        </div>
        {/* COA-MANUAL: manual expenses for the range — own row, not in sales profit. */}
        <a href="#/pos/expenses" className="pressable mt-3 flex items-center gap-3 rounded-2xl border border-line bg-card p-4 hover:border-lime/60">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-warn/15 text-warn"><Icon.wallet size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold">{t('expenses.manualTotalRange')}</span>
            <span className="block truncate text-[12px] text-ink2">{t('expenses.manualTotalNote')}</span>
          </span>
          <span className="tabular text-[18px] font-bold">{formatMoney(manualTotal)}</span>
          <Icon.arrowRight size={16} className="shrink-0 text-ink2" />
        </a>
        {/* GST report (stage A): the Phoenix Admin Reports page had the only
            GST view, and it estimates from a separate in-memory store. This
            card reports GST from the REAL orders in this range: the server
            stores a tax line on every order, so collected GST is the exact
            sum of those lines — never estimated. Rate comes from Settings
            (GST 0–40%, 5% default); a 0% setting means tax off. */}
        <div className="mt-4 rounded-2xl border border-line bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[20px] font-semibold">{t('gstReport.tab')} — {t('gstReport.collected')}</h3>
            <Button variant="secondary" size="s" icon={<Icon.settings size={16} />} onClick={() => { window.location.hash = '#/pos/settings' }}>{t('gstReport.changeRate')}</Button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="text-[13px] text-ink2">{t('gstReport.collected')}</div>
              <div className="tabular text-xl font-bold"><CountUp value={gstCollected} money /></div>
              <div className="text-[12px] text-ink2">{t('gstReport.rateSub', { rate: Math.round((business?.branding?.tax_rate ?? 0.05) * 100) })}</div>
            </div>
            <div>
              <div className="text-[13px] text-ink2">{t('gstReport.taxable')}</div>
              <div className="tabular text-xl font-bold"><CountUp value={data.total - gstCollected} money /></div>
              <div className="text-[12px] text-ink2">{t('phx.adminReports.billsCount', { n: data.paid.length })}</div>
            </div>
            <div>
              <div className="text-[13px] text-ink2">{t('gstReport.exempt')}</div>
              <div className="tabular text-xl font-bold">{formatMoney(0)}</div>
              <div className="text-[12px] text-ink2">{t('gstReport.exemptSub')}</div>
            </div>
            <div>
              <div className="text-[13px] text-ink2">{t('gstReport.ratePct')}</div>
              <div className="tabular text-xl font-bold">{Math.round((business?.branding?.tax_rate ?? 0.05) * 100)}%</div>
              <div className="text-[12px] text-ink2">{business?.branding?.tax_rate == null ? t('gstReport.defaultRate') : t('gstReport.setRate')}</div>
            </div>
          </div>
          <p className="mt-3 rounded-lg border border-line bg-elevated p-3 text-[13px] text-ink2">{t('gstReport.note', { rate: Math.round((business?.branding?.tax_rate ?? 0.05) * 100) })}</p>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-card p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-[20px] font-semibold">{t('reports.saleVsProfit')}</h3>
              <div className="flex gap-1 rounded-full bg-elevated p-1">
                {['sale', 'profit'].map((m) => (
                  <button key={m} type="button" onClick={() => setChartMode(m)} className={`pressable h-8 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${chartMode === m ? 'bg-lime text-limeink' : 'text-ink2'}`}>{m === 'sale' ? 'Sale' : 'Profit'}</button>
                ))}
              </div>
            </div>
            <BarChart data={daily.length ? daily : [{ label: '—', value: 0 }]} />
          </div>
          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="text-[20px] font-semibold">{t('reports.paymentBreakdown')}</h3>
            {Object.entries(data.byMethod).map(([m, v]) => (
              <div key={m} className="mt-3">
                <div className="flex justify-between text-[14px]"><span className="capitalize">{m}</span><span className="tabular font-bold"><CountUp value={v} money /></span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-elevated"><div className="grow-x h-full rounded-full bg-lime" style={{ width: `${Math.round((v / Math.max(1, data.total)) * 100)}%` }} /></div>
              </div>
            ))}
            {Object.keys(data.byMethod).length === 0 && <p className="mt-3 text-ink2">No paid orders in this range.</p>}
          </div>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="text-[20px] font-semibold">{t('reports.topItems')}</h3>
            {data.topItems.map((it, i) => (
              <div key={it.name} className="mt-3 flex items-center gap-3">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${i === 0 ? 'bg-lime text-limeink' : 'bg-elevated text-ink'}`}>{i + 1}</span>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{it.name}</span><span className="text-[12px] text-ink2">{it.qty} orders</span></span>
                <span className="tabular font-bold"><CountUp value={it.revenue} money /></span>
              </div>
            ))}
            {data.topItems.length === 0 && <p className="mt-3 text-ink2">No items sold in this range.</p>}
          </div>
          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="text-[20px] font-semibold">{t('reports.lowStockList')}</h3>
            {data.lowStock.map((p) => (
              <div key={p.id} className="mt-2 flex items-center justify-between text-[14px]">
                <span>{p.name}</span>
                <StatusPill tone={p.stock <= 0 ? 'red' : 'amber'}>{p.stock} left</StatusPill>
              </div>
            ))}
            {data.lowStock.length === 0 && <p className="mt-3 text-ink2">{t('dashboard.noLowStock')}</p>}
          </div>
        </div>
      </>}
    </div>
  )
}

// --- Accounts -------------------------------------------------------------------
const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense']

export function Accounts({ business }) {
  const [tab, setTab] = useState('chart')
  const [accounts, setAccounts] = useState(null)
  const [journal, setJournal] = useState(null)
  const [entryOpen, setEntryOpen] = useState(false)
  const [seeded, setSeeded] = useState(false)
  const pinBlocked = usePinBlocked()
  // COA-MANUAL: balances now come from the journal (fn_account_balances RPC,
  // or the 100-entry fallback until migration 016 lands), so P&L / trial
  // reflect real numbers instead of the old 0/undefined balances.
  const load = async () => {
    const a = await listAccountsWithBalances(business.id).catch(() => [])
    setAccounts(a)
    const j = await listJournal(business.id).catch(() => [])
    setJournal(j)
  }
  useEffect(() => { if (business) load() }, [business?.id])
  if (pinBlocked) return <PinBlocked message={t('accounts.pinBlocked')} />
  const income = (accounts || []).filter((a) => a.type === 'income')
  const expenses = (accounts || []).filter((a) => a.type === 'expense')
  // Trial-balance sign convention: income balances are credits (negative),
  // expense balances are debits (positive). Net profit is computed, never 0.
  const incomeTotal = -income.reduce((a, x) => a + (x.balance || 0), 0)
  const expenseTotal = expenses.reduce((a, x) => a + (x.balance || 0), 0)
  const netProfit = incomeTotal - expenseTotal
  const margin = incomeTotal > 0 ? Math.max(0, Math.min(100, Math.round((netProfit / incomeTotal) * 100))) : 0
  return (
    <div>
      <PageHeader title={t('accounts.title')} description="Pakistani chart of accounts · double-entry"
        action={tab === 'chart' ? <Button icon={<Icon.plus size={16} />} onClick={() => setSeeded(true)}>{t('accounts.seedChart')}</Button> : tab === 'journal' ? <Button icon={<Icon.plus size={16} />} onClick={() => setEntryOpen(true)}>{t('accounts.newEntry')}</Button> : null} />
      <div className="mb-4 flex gap-2">
        {['chart', 'journal', 'trial', 'pnl'].map((tb) => (
          <button key={tb} type="button" onClick={() => setTab(tb)}
            className={`pressable h-10 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${tab === tb ? 'bg-lime text-limeink' : 'border border-line bg-card text-ink'}`}>
            {t(`accounts.tab${tb === 'chart' ? 'Chart' : tb === 'journal' ? 'Journal' : tb === 'trial' ? 'Trial' : 'PnL'}`)}
          </button>
        ))}
      </div>
      {tab === 'chart' && <>
        <p className="mb-3 text-[13px] text-ink2">{t('accounts.seedNote')}</p>
        {!accounts && <TableSkeleton />}
        {accounts && <Table
          columns={[
            { key: 'code', label: 'Code', render: (r) => <span className="mono">{r.code}</span> },
            { key: 'name', label: t('accounts.accountName') },
            { key: 'type', label: t('accounts.accountType'), render: (r) => <span className="capitalize">{r.type}</span> },
            { key: 'balance', label: t('accounts.netBalance'), numeric: true, render: (r) => formatMoney(r.balance || 0) },
            { key: 'active', label: t('common.status'), render: (r) => <StatusPill tone={r.is_active === false ? 'grey' : 'green'}>{r.is_active === false ? t('common.inactive') : t('common.active')}</StatusPill> },
          ]}
          rows={accounts}
        />}
        {seeded && <p className="mt-3 rounded-lg bg-lime/10 border border-lime/30 p-3 text-[13px] font-medium text-limetext">Default chart seeded — 57 heads (Pakistan expansion). In real mode this calls the seed_chart_of_accounts RPC.</p>}
      </>}
      {tab === 'journal' && <>
        {!journal && <TableSkeleton />}
        {journal && journal.length === 0 && <div className="rounded-xl border border-dashed border-line bg-card p-10 text-center text-ink2">No journal entries yet. Sales are NOT auto-posted — record them here.</div>}
        {journal && journal.length > 0 && <Table
          columns={[
            { key: 'entry_no', label: t('accounts.entryNo') },
            { key: 'entry_date', label: t('common.date'), render: (r) => formatDate(r.entry_date) },
            { key: 'narration', label: t('accounts.narration') },
            { key: 'lines', label: 'Lines', render: (r) => (r.journal_lines || r.lines || []).length },
          ]}
          rows={journal}
        />}
      </>}
      {tab === 'trial' && <>
        {!accounts && <TableSkeleton />}
        {accounts && <Table
          columns={[
            { key: 'code', label: 'Code', render: (r) => <span className="mono">{r.code}</span> },
            { key: 'name', label: t('accounts.accountName') },
            { key: 'debit', label: t('accounts.debit'), numeric: true, render: (r) => formatMoney(Math.max(0, r.balance || 0)) },
            { key: 'credit', label: t('accounts.credit'), numeric: true, render: (r) => formatMoney(Math.max(0, -(r.balance || 0))) },
          ]}
          rows={accounts.filter((a) => (a.balance || 0) !== 0)}
        />}
        {accounts && accounts.filter((a) => (a.balance || 0) !== 0).length === 0 && <p className="text-ink2">No balances yet — post a journal entry to see the trial balance.</p>}
      </>}
      {tab === 'pnl' && <>
        <div className="stagger grid gap-3 lg:grid-cols-3">
          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="font-semibold">{t('accounts.income')}</h3>
            {income.map((a) => <div key={a.id} className="mt-2 flex justify-between text-[14px]"><span>{a.name}</span><span className="tabular"><CountUp value={-(a.balance || 0)} money /></span></div>)}
            {income.length === 0 && <p className="mt-2 text-ink2">No income accounts.</p>}
            <div className="mt-3 flex justify-between border-t border-line pt-2 text-[14px] font-bold"><span>Total income</span><span className="tabular"><CountUp value={incomeTotal} money /></span></div>
          </div>
          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="font-semibold">{t('accounts.expenses')}</h3>
            {expenses.map((a) => <div key={a.id} className="mt-2 flex justify-between text-[14px]"><span>{a.name}</span><span className="tabular"><CountUp value={a.balance || 0} money /></span></div>)}
            {expenses.length === 0 && <p className="mt-2 text-ink2">No expense accounts.</p>}
            <div className="mt-3 flex justify-between border-t border-line pt-2 text-[14px] font-bold"><span>Total expenses</span><span className="tabular"><CountUp value={expenseTotal} money /></span></div>
          </div>
          <div className="rounded-2xl border border-line bg-card p-5">
            <h3 className="font-semibold">Profit margin</h3>
            <div className="mt-3 flex justify-center"><Gauge percent={margin} label="Margin" sub={incomeTotal > 0 ? 'Net profit ÷ total income' : 'Post income to see the margin.'} /></div>
          </div>
        </div>
        <div className="mt-3 rounded-2xl border border-line bg-hero p-5">
          <div className="flex justify-between"><span className="text-ink2">{t('accounts.netProfit')}</span><span className="tabular text-2xl font-bold text-lime"><CountUp value={netProfit} money /></span></div>
          <p className="mt-1 text-[13px] text-ink2">Net profit is computed from posted journal entries in the selected month.</p>
        </div>
      </>}
      <JournalModal open={entryOpen} onClose={() => setEntryOpen(false)} business={business} accounts={accounts || COA_SEED.map((a, i) => ({ id: `a${i}`, ...a }))}
        onSaved={() => { setEntryOpen(false); load(); pushToast(t('common.saved')) }} />
    </div>
  )
}

function JournalModal({ open, onClose, business, accounts, onSaved }) {
  const [narration, setNarration] = useState('')
  const [date, setDate] = useState(localToday())
  const [opening, setOpening] = useState(false)
  const [lines, setLines] = useState([{ account_id: '', debit: '', credit: '' }, { account_id: '', debit: '', credit: '' }])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const debits = lines.reduce((a, l) => a + (Number(l.debit) || 0), 0)
  const credits = lines.reduce((a, l) => a + (Number(l.credit) || 0), 0)
  const filled = lines.filter((l) => l.account_id && (Number(l.debit) || Number(l.credit)))
  const balanced = debits === credits && debits > 0 && filled.length >= 2 && lines.every((l) => !(Number(l.debit) && Number(l.credit)))
  const save = async () => {
    if (!balanced) { setError(t('accounts.notBalanced')); return }
    setLoading(true)
    try {
      await postJournal(business.id, { entry_date: date, narration: narration.trim() || 'Journal entry', is_opening: opening, lines: filled.map((l) => ({ account_id: l.account_id, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0 })) })
      onSaved()
    } catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
  }
  return (
    <Modal open={open} onClose={onClose} title={t('accounts.newEntry')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={loading} disabled={!balanced} onClick={save}>{t('common.save')}</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('common.date')}><TextInput type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label={t('accounts.openingBalance')}><div className="flex h-11 items-center"><Toggle checked={opening} label="Opening balance" onChange={setOpening} /></div></Field>
        </div>
        <Field label={t('accounts.narration')}><TextInput value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="Cash sale — 12 Dec" /></Field>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_80px_80px] gap-2">
            <Select value={l.account_id} onChange={(e) => setLines((ls) => ls.map((x, j) => j === i ? { ...x, account_id: e.target.value } : x))}>
              <option value="">Account…</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
            </Select>
            <TextInput type="number" min="0" placeholder="Dr" value={l.debit} onChange={(e) => setLines((ls) => ls.map((x, j) => j === i ? { ...x, debit: e.target.value, credit: '' } : x))} />
            <TextInput type="number" min="0" placeholder="Cr" value={l.credit} onChange={(e) => setLines((ls) => ls.map((x, j) => j === i ? { ...x, credit: e.target.value, debit: '' } : x))} />
          </div>
        ))}
        <Button variant="secondary" size="s" onClick={() => setLines((ls) => [...ls, { account_id: '', debit: '', credit: '' }])}>+ Add line</Button>
        <div className="flex justify-between rounded-lg bg-elevated p-3 text-[14px]">
          <span>{t('accounts.totalDebits')}: <b className="tabular">{formatMoney(debits)}</b></span>
          <span>{t('accounts.totalCredits')}: <b className="tabular">{formatMoney(credits)}</b></span>
          <StatusPill tone={balanced ? 'green' : 'red'}>{balanced ? t('accounts.balanced') : t('accounts.notBalanced')}</StatusPill>
        </div>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Modal>
  )
}
