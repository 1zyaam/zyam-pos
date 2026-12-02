import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import { postJournalEntry, seedChartOfAccounts } from '../../lib/api'
import PosNav from '../../components/PosNav'

// Accounts — Pakistani chart of accounts, double-entry journal, trial
// balance and profit & loss. Balances are computed client-side from
// journal_lines (+ journal_entries.entry_date for the P&L range).
// Sales are NOT auto-posted to accounts — record them here as a journal entry.
const TYPES = [
  { key: 'asset', label: 'Assets', base: 1000 },
  { key: 'liability', label: 'Liabilities', base: 2000 },
  { key: 'equity', label: 'Equity', base: 3000 },
  { key: 'income', label: 'Income', base: 4000 },
  { key: 'expense', label: 'Expenses', base: 5000 },
]
const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.key, t.label]))

function todayStr() {
  return new Date().toISOString().slice(0, 10)
}
function firstOfMonthStr() {
  return todayStr().slice(0, 8) + '01'
}

function nextCode(accounts, type, parentId) {
  const used = new Set((accounts || []).map((a) => a.code))
  if (parentId) {
    const parent = accounts.find((a) => a.id === parentId)
    let n = Number(parent?.code || 0) + 1
    while (used.has(String(n))) n += 1
    return String(n)
  }
  const base = TYPES.find((t) => t.key === type)?.base || 1000
  const inType = (accounts || [])
    .filter((a) => a.type === type)
    .map((a) => Number(a.code))
    .filter((n) => Number.isFinite(n))
  const max = inType.length ? Math.max(...inType) : base
  let n = Math.ceil((max + 1) / 10) * 10
  while (used.has(String(n))) n += 10
  return String(n)
}

const EMPTY_LINE = () => ({ account_id: '', debit: '', credit: '' })

export default function Accounts() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const [tab, setTab] = useState('chart')
  const [accounts, setAccounts] = useState([])
  const [entries, setEntries] = useState([])
  const [lines, setLines] = useState([])
  const [udhaarTotal, setUdhaarTotal] = useState(0)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  // Add-account form
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState('asset')
  const [newParent, setNewParent] = useState('')
  const [newCode, setNewCode] = useState('')
  // Inline rename
  const [editingId, setEditingId] = useState(null)
  const [editingName, setEditingName] = useState('')

  // Journal form
  const [jDate, setJDate] = useState(todayStr())
  const [jNarration, setJNarration] = useState('')
  const [jOpening, setJOpening] = useState(false)
  const [jLines, setJLines] = useState([EMPTY_LINE(), EMPTY_LINE()])
  const [jMsg, setJMsg] = useState('')

  // P&L range (default: current month)
  const [plFrom, setPlFrom] = useState(firstOfMonthStr())
  const [plTo, setPlTo] = useState(todayStr())

  async function load() {
    if (!business?.id || pinSession) return
    setBusy(true)
    setErr('')
    try {
      const { data: accs, error: aerr } = await supabase.from('chart_accounts')
        .select('id, business_id, code, name, type, parent_id, is_system, is_active, created_at')
        .eq('business_id', business.id).order('code')
      if (aerr) throw aerr
      setAccounts(accs || [])

      const { data: ents, error: eerr } = await supabase.from('journal_entries')
        .select('id, entry_no, entry_date, narration, is_opening, created_at')
        .eq('business_id', business.id)
        .order('entry_date', { ascending: false }).order('entry_no', { ascending: false })
      if (eerr) throw eerr
      setEntries(ents || [])

      const ids = (ents || []).map((e) => e.id)
      let allLines = []
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200)
        const { data: ls, error: lerr } = await supabase.from('journal_lines')
          .select('id, entry_id, account_id, debit, credit').in('entry_id', chunk)
        if (lerr) throw lerr
        allLines = allLines.concat(ls || [])
      }
      setLines(allLines)

      // Live customer-udhaar total (read-only): debit adds, credit repays.
      const { data: led, error: lderr } = await supabase.from('customer_ledger')
        .select('kind, amount').eq('business_id', business.id)
      if (lderr) throw lderr
      setUdhaarTotal((led || []).reduce(
        (s, r) => s + (r.kind === 'debit' ? Number(r.amount || 0) : -Number(r.amount || 0)), 0))
    } catch (e) {
      setErr(e.message || 'Accounts load nahi ho sake.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [business?.id, pinSession])

  const accountById = useMemo(
    () => Object.fromEntries(accounts.map((a) => [a.id, a])), [accounts])

  // Per-account net balance: debit total minus credit total.
  const netByAccount = useMemo(() => {
    const m = {}
    for (const l of lines) m[l.account_id] = (m[l.account_id] || 0) + Number(l.debit || 0) - Number(l.credit || 0)
    return m
  }, [lines])

  const linesByEntry = useMemo(() => {
    const m = {}
    for (const l of lines) (m[l.entry_id] = m[l.entry_id] || []).push(l)
    return m
  }, [lines])

  // Suggested code follows the add form's type / parent.
  const suggestedCode = useMemo(
    () => (business ? nextCode(accounts, newType, newParent || null) : ''),
    [accounts, newType, newParent, business])

  useEffect(() => {
    setNewCode(suggestedCode)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestedCode])

  async function seedDefaults() {
    if (!business?.id) return
    setBusy(true)
    setMsg('')
    try {
      const count = await seedChartOfAccounts(business.id)
      setMsg(`Default Pakistani chart load ho gaya (${count} heads).`)
      await load()
    } catch (e) {
      setMsg(`Seed nahi ho saka: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  async function addAccount(e) {
    e.preventDefault()
    if (!business?.id) return
    const name = newName.trim()
    const code = newCode.trim()
    if (!name) return setMsg('Account ka naam lazmi hai.')
    if (!code) return setMsg('Code lazmi hai.')
    if (accounts.some((a) => a.code === code)) return setMsg(`Code ${code} pehle se maujood hai — koi aur code chunein.`)
    setBusy(true)
    setMsg('')
    try {
      const { error } = await supabase.from('chart_accounts').insert({
        business_id: business.id, code, name, type: newType,
        parent_id: newParent || null, is_system: false, is_active: true,
      })
      if (error) throw error
      setNewName('')
      setNewParent('')
      setMsg(`Account ${code} — ${name} add ho gaya.`)
      await load()
    } catch (e2) {
      setMsg(`Add nahi ho saka: ${e2.message}`)
    } finally {
      setBusy(false)
    }
  }

  async function saveRename(a) {
    const name = editingName.trim()
    if (!name || name === a.name) { setEditingId(null); return }
    setBusy(true)
    try {
      const { error } = await supabase.from('chart_accounts').update({ name }).eq('id', a.id)
      if (error) throw error
      setEditingId(null)
      await load()
    } catch (e) {
      setMsg(`Rename nahi ho saka: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  async function toggleActive(a) {
    setBusy(true)
    try {
      const { error } = await supabase.from('chart_accounts')
        .update({ is_active: !a.is_active }).eq('id', a.id)
      if (error) throw error
      await load()
    } catch (e) {
      setMsg(`Status change nahi ho saka: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  // --- Journal form -------------------------------------------------------
  function setLine(i, patch) {
    setJLines((ls) => ls.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  }
  const jTotals = useMemo(() => {
    let d = 0, c = 0, filled = 0
    for (const l of jLines) {
      const dv = Number(l.debit || 0), cv = Number(l.credit || 0)
      d += dv; c += cv
      if (l.account_id && (dv > 0 || cv > 0)) filled += 1
    }
    return { debit: d, credit: c, filled }
  }, [jLines])
  const jBalanced = jTotals.debit > 0 && jTotals.debit === jTotals.credit
  const jCanSave = jBalanced && jTotals.filled >= 2 && jLines.every((l) => {
    const hasAmt = Number(l.debit || 0) > 0 || Number(l.credit || 0) > 0
    if (!l.account_id && !hasAmt) return true // empty row
    if (!l.account_id && hasAmt) return false // amount with no account
    return (Number(l.debit || 0) > 0) !== (Number(l.credit || 0) > 0)
  })

  async function saveJournal(e) {
    e.preventDefault()
    if (!jCanSave || !business?.id) return
    setBusy(true)
    setJMsg('')
    try {
      const pLines = jLines
        .filter((l) => l.account_id && (Number(l.debit || 0) > 0 || Number(l.credit || 0) > 0))
        .map((l) => ({ account_id: l.account_id, debit: Number(l.debit || 0), credit: Number(l.credit || 0) }))
      const res = await postJournalEntry({
        p_business_id: business.id,
        p_entry_date: jDate,
        p_narration: jNarration.trim() || null,
        p_lines: pLines,
        p_is_opening: jOpening,
      })
      setJMsg(`Journal entry #${res?.entry_no ?? '?'} save ho gayi (total ${fmtRs(res?.total ?? jTotals.debit)}).`)
      setJNarration('')
      setJOpening(false)
      setJLines([EMPTY_LINE(), EMPTY_LINE()])
      await load()
    } catch (e2) {
      setJMsg(`Save nahi ho saki: ${e2.message}`)
    } finally {
      setBusy(false)
    }
  }

  // --- Trial balance (ALL entries, no date filter) ------------------------
  const trial = useMemo(() => {
    const rows = accounts.map((a) => {
      const net = netByAccount[a.id] || 0
      return { ...a, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 }
    })
    const totalDebit = rows.reduce((s, r) => s + r.debit, 0)
    const totalCredit = rows.reduce((s, r) => s + r.credit, 0)
    return { rows, totalDebit, totalCredit }
  }, [accounts, netByAccount])

  // --- Profit & loss (entry_date range) -----------------------------------
  const pl = useMemo(() => {
    const inRange = new Set(
      entries.filter((e) => e.entry_date >= plFrom && e.entry_date <= plTo).map((e) => e.id))
    const net = {}
    for (const l of lines) {
      if (!inRange.has(l.entry_id)) continue
      net[l.account_id] = (net[l.account_id] || 0) + Number(l.debit || 0) - Number(l.credit || 0)
    }
    const incomeRows = accounts
      .filter((a) => a.type === 'income')
      .map((a) => ({ ...a, amount: -(net[a.id] || 0) })) // credit − debit
      .filter((r) => r.amount !== 0)
    const expenseRows = accounts
      .filter((a) => a.type === 'expense')
      .map((a) => ({ ...a, amount: net[a.id] || 0 })) // debit − credit
      .filter((r) => r.amount !== 0)
    const incomeTotal = incomeRows.reduce((s, r) => s + r.amount, 0)
    const expenseTotal = expenseRows.reduce((s, r) => s + r.amount, 0)
    return { incomeRows, expenseRows, incomeTotal, expenseTotal, netProfit: incomeTotal - expenseTotal }
  }, [accounts, entries, lines, plFrom, plTo])

  const inputCls = 'rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-lime/60'
  const selectCls = 'rounded-xl border border-white/10 bg-midnight-soft px-3 py-2 text-sm text-white outline-none focus:border-lime/60'
  const tabs = [
    { key: 'chart', label: 'Chart of Accounts' },
    { key: 'journal', label: 'Journal Entry' },
    { key: 'trial', label: 'Trial Balance' },
    { key: 'pl', label: 'Profit & Loss' },
  ]

  function renderAccountRow(a, depth) {
    const net = netByAccount[a.id] || 0
    const children = accounts.filter((c) => c.parent_id === a.id)
    return (
      <div key={a.id}>
        <div className={`flex flex-wrap items-center gap-2 border-b border-white/5 py-2 text-sm ${depth > 0 ? 'pl-6' : ''} ${a.is_active ? '' : 'opacity-50'}`}>
          <span className="tnum w-14 shrink-0 font-semibold text-white/60">{a.code}</span>
          <span className="min-w-0 flex-1">
            {editingId === a.id ? (
              <span className="flex gap-2">
                <input value={editingName} onChange={(e) => setEditingName(e.target.value)} className={inputCls} autoFocus />
                <button onClick={() => saveRename(a)} className="rounded-full bg-lime px-3 py-1 text-xs font-bold text-ink">Save</button>
                <button onClick={() => setEditingId(null)} className="rounded-full border border-white/20 px-3 py-1 text-xs">Cancel</button>
              </span>
            ) : (
              <>
                <span className="font-semibold">{a.name}</span>
                {a.is_system && <span className="ml-2 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/50">system</span>}
                {!a.is_active && <span className="ml-2 rounded-full bg-warn/20 px-2 py-0.5 text-[11px] text-warn">inactive</span>}
              </>
            )}
          </span>
          <span className="tnum shrink-0 text-white/70">{fmtRs(net)}</span>
          <span className="flex shrink-0 gap-1">
            <button onClick={() => { setEditingId(a.id); setEditingName(a.name) }} disabled={busy} className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold disabled:opacity-50">Rename</button>
            <button onClick={() => toggleActive(a)} disabled={busy} className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold disabled:opacity-50">
              {a.is_active ? 'Deactivate' : 'Reactivate'}
            </button>
          </span>
        </div>
        {a.code === '1030' && (
          <div className="border-b border-white/5 py-2 pl-6 text-sm text-white/60">
            Customer udhaar (live, Customers ledger se): <span className="tnum font-bold text-warn">{fmtRs(udhaarTotal)}</span>
            {' — '}<a href="#/pos/customers" className="font-semibold text-lime">View in Customers</a>
            <span className="text-white/40"> (read-only — yahan se udhaar change nahi hota)</span>
          </div>
        )}
        {children.map((c) => renderAccountRow(c, depth + 1))}
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="font-display text-3xl font-extrabold">Accounts</h1>
        <p className="mt-1 text-white/60">Chart of accounts, journal entries, trial balance aur profit &amp; loss.</p>
        {loading ? (
          <p className="mt-6 text-white/60">Loading…</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">Accounts dekhne ke liye pehle <a href="#/login" className="font-semibold text-lime">login karein</a>.</p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">Accounts PIN session mein available nahi — dekhne ke liye email login chahiye.</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">Email se login karein</a>
          </div>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap gap-2">
              {tabs.map((t) => (
                <button key={t.key} onClick={() => setTab(t.key)}
                  className={tab === t.key ? 'rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink' : 'rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 hover:border-lime/50'}>
                  {t.label}
                </button>
              ))}
            </div>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            {msg && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{msg}</p>}

            {tab === 'chart' && (
              <>
                {accounts.length === 0 ? (
                  <div className="mt-6 rounded-2xl bg-midnight-card p-6">
                    <p className="text-sm text-white/70">Is business ka chart of accounts abhi khaali hai.</p>
                    <button onClick={seedDefaults} disabled={busy} className="mt-4 rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">
                      {busy ? 'Loading…' : 'Load default Pakistani chart'}
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="mt-6 space-y-6">
                      {TYPES.map((t) => {
                        const roots = accounts.filter((a) => a.type === t.key && !a.parent_id)
                        if (!roots.length) return null
                        return (
                          <div key={t.key} className="rounded-2xl bg-midnight-card p-4">
                            <h2 className="font-bold">{t.label}</h2>
                            <div className="mt-2">
                              {roots.map((a) => renderAccountRow(a, 0))}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                    <div className="mt-6 rounded-2xl bg-midnight-card p-4">
                      <h2 className="font-bold">Add account</h2>
                      <p className="mt-1 text-xs text-white/50">Code auto-suggest hota hai — type ki series mein next free code (parent chunein to us ke neeche next free sub-code). Account kabhi delete nahi hota, sirf deactivate hota hai.</p>
                      <form onSubmit={addAccount} className="mt-3 flex flex-wrap items-end gap-2">
                        <label className="text-xs text-white/60">Name *
                          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Cash — JazzCash" className={`${inputCls} ml-2 w-56`} />
                        </label>
                        <label className="text-xs text-white/60">Type
                          <select value={newType} onChange={(e) => { setNewType(e.target.value); setNewParent('') }} className={`${selectCls} ml-2`}>
                            {TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                          </select>
                        </label>
                        <label className="text-xs text-white/60">Parent (optional)
                          <select value={newParent} onChange={(e) => setNewParent(e.target.value)} className={`${selectCls} ml-2`}>
                            <option value="">— Top-level head —</option>
                            {accounts.filter((a) => a.type === newType).map((a) => (
                              <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                            ))}
                          </select>
                        </label>
                        <label className="text-xs text-white/60">Code
                          <input value={newCode} onChange={(e) => setNewCode(e.target.value)} className={`${inputCls} ml-2 w-24`} />
                        </label>
                        <button disabled={busy} className="rounded-full bg-lime px-5 py-2 font-bold text-ink disabled:opacity-50">{busy ? 'Adding…' : 'Add account'}</button>
                      </form>
                    </div>
                  </>
                )}
              </>
            )}

            {tab === 'journal' && (
              <>
                <div className="mt-6 rounded-2xl bg-midnight-card p-4">
                  <h2 className="font-bold">New journal entry</h2>
                  <p className="mt-1 text-sm text-white/60">Sales are not auto-posted to accounts yet — record them here as a journal entry.</p>
                  <form onSubmit={saveJournal} className="mt-4 space-y-3">
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="text-xs text-white/60">Date
                        <input type="date" value={jDate} onChange={(e) => setJDate(e.target.value)} className={`${inputCls} ml-2`} />
                      </label>
                      <label className="flex-1 text-xs text-white/60">Narration
                        <input value={jNarration} onChange={(e) => setJNarration(e.target.value)} placeholder="e.g. Opening cash, supplier payment…" className={`${inputCls} ml-2 w-full max-w-md`} />
                      </label>
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked={jOpening} onChange={(e) => setJOpening(e.target.checked)} className="h-4 w-4 accent-lime" />
                        Opening balance
                      </label>
                    </div>
                    {jLines.map((l, i) => (
                      <div key={i} className="flex flex-wrap items-center gap-2">
                        <select value={l.account_id} onChange={(e) => setLine(i, { account_id: e.target.value })} className={`${selectCls} min-w-64 flex-1`}>
                          <option value="">— Account chunein —</option>
                          {TYPES.map((t) => (
                            <optgroup key={t.key} label={t.label}>
                              {accounts.filter((a) => a.type === t.key && a.is_active).map((a) => (
                                <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                        <label className="text-xs text-white/60">Debit
                          <input type="number" min="0" step="0.01" value={l.debit} onChange={(e) => setLine(i, { debit: e.target.value, credit: e.target.value ? '' : l.credit })} placeholder="0.00" className={`${inputCls} ml-2 w-32`} />
                        </label>
                        <label className="text-xs text-white/60">Credit
                          <input type="number" min="0" step="0.01" value={l.credit} onChange={(e) => setLine(i, { credit: e.target.value, debit: e.target.value ? '' : l.debit })} placeholder="0.00" className={`${inputCls} ml-2 w-32`} />
                        </label>
                        <button type="button" onClick={() => setJLines((ls) => ls.filter((_, j) => j !== i))} disabled={jLines.length <= 2} className="rounded-full border border-white/20 px-3 py-2 text-xs font-semibold disabled:opacity-50">Remove</button>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center gap-3">
                      <button type="button" onClick={() => setJLines((ls) => [...ls, EMPTY_LINE()])} className="rounded-full border border-white/20 px-4 py-2 text-sm font-semibold">+ Add line</button>
                      <span className="text-sm text-white/70">Total debits: <span className="tnum font-bold">{fmtRs(jTotals.debit)}</span></span>
                      <span className="text-sm text-white/70">Total credits: <span className="tnum font-bold">{fmtRs(jTotals.credit)}</span></span>
                      {jBalanced ? (
                        <span className="rounded-full bg-lime/20 px-3 py-1 text-sm font-bold text-lime">Balanced</span>
                      ) : (
                        <span className="rounded-full bg-warn/20 px-3 py-1 text-sm font-bold text-warn">Not balanced — debits must equal credits</span>
                      )}
                      <button disabled={!jCanSave || busy} className="ml-auto rounded-full bg-lime px-5 py-2 font-bold text-ink disabled:opacity-50">{busy ? 'Saving…' : 'Save journal entry'}</button>
                    </div>
                    {!jCanSave && <p className="text-xs text-white/50">Save ke liye: kam az kam 2 lines jin mein amount ho, har line mein sirf debit ya sirf credit, aur total debits = total credits.</p>}
                    {jMsg && <p className="text-sm text-white/70">{jMsg}</p>}
                  </form>
                </div>

                <div className="mt-6 rounded-2xl bg-midnight-card p-4">
                  <h2 className="font-bold">Recent journal entries</h2>
                  {entries.length === 0 ? (
                    <p className="mt-2 text-sm text-white/50">Abhi koi journal entry nahi.</p>
                  ) : entries.slice(0, 50).map((e) => (
                    <div key={e.id} className="mt-3 border-t border-white/5 pt-3 text-sm">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span className="font-semibold">#{e.entry_no} · {e.entry_date}{e.is_opening ? ' · Opening balance' : ''}</span>
                        <span className="tnum text-white/60">{fmtRs((linesByEntry[e.id] || []).reduce((s, l) => s + Number(l.debit || 0), 0))}</span>
                      </div>
                      {e.narration && <div className="text-white/60">{e.narration}</div>}
                      {(linesByEntry[e.id] || []).map((l) => (
                        <div key={l.id} className="mt-1 flex justify-between gap-2 text-white/70">
                          <span>{accountById[l.account_id]?.code} — {accountById[l.account_id]?.name || 'Account'}</span>
                          <span className="tnum">{Number(l.debit || 0) > 0 ? `Dr ${fmtRs(l.debit)}` : `Cr ${fmtRs(l.credit)}`}</span>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </>
            )}

            {tab === 'trial' && (
              <div className="mt-6 rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">Trial Balance</h2>
                <p className="mt-1 text-xs text-white/50">All entries (koi date filter nahi). Net debit balance debit column mein, net credit balance credit column mein.</p>
                {accounts.length === 0 ? (
                  <p className="mt-3 text-sm text-white/50">Pehle chart of accounts load karein (Chart of Accounts tab).</p>
                ) : (
                  <table className="mt-3 w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/10 text-left text-white/60">
                        <th className="py-2">Code</th>
                        <th className="py-2">Account</th>
                        <th className="py-2 text-right">Debit</th>
                        <th className="py-2 text-right">Credit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trial.rows.map((r) => (
                        <tr key={r.id} className="border-b border-white/5">
                          <td className="tnum py-2 text-white/60">{r.code}</td>
                          <td className="py-2">{r.name} <span className="text-xs text-white/40">({TYPE_LABEL[r.type]})</span></td>
                          <td className="tnum py-2 text-right">{r.debit ? fmtRs(r.debit) : '—'}</td>
                          <td className="tnum py-2 text-right">{r.credit ? fmtRs(r.credit) : '—'}</td>
                        </tr>
                      ))}
                      <tr className="font-bold">
                        <td className="py-2" colSpan={2}>Totals</td>
                        <td className="tnum py-2 text-right text-lime">{fmtRs(trial.totalDebit)}</td>
                        <td className="tnum py-2 text-right text-lime">{fmtRs(trial.totalCredit)}</td>
                      </tr>
                    </tbody>
                  </table>
                )}
                {trial.totalDebit === trial.totalCredit ? (
                  <p className="mt-3 rounded-full bg-lime/20 px-3 py-1 text-sm font-bold text-lime inline-block">Totals equal — trial balance tallies</p>
                ) : (
                  <p className="mt-3 rounded-full bg-warn/20 px-3 py-1 text-sm font-bold text-warn inline-block">Totals do NOT match — debits {fmtRs(trial.totalDebit)} vs credits {fmtRs(trial.totalCredit)}</p>
                )}
              </div>
            )}

            {tab === 'pl' && (
              <div className="mt-6 rounded-2xl bg-midnight-card p-4">
                <h2 className="font-bold">Profit &amp; Loss</h2>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="text-xs text-white/60">From
                    <input type="date" value={plFrom} onChange={(e) => setPlFrom(e.target.value)} className={`${inputCls} ml-2`} />
                  </label>
                  <label className="text-xs text-white/60">To
                    <input type="date" value={plTo} onChange={(e) => setPlTo(e.target.value)} className={`${inputCls} ml-2`} />
                  </label>
                </div>
                <div className="mt-4 grid gap-6 md:grid-cols-2">
                  <div>
                    <h3 className="font-semibold text-lime">Income</h3>
                    {pl.incomeRows.length === 0 ? (
                      <p className="mt-2 text-sm text-white/50">Is period mein koi income nahi.</p>
                    ) : pl.incomeRows.map((r) => (
                      <div key={r.id} className="mt-2 flex justify-between gap-2 text-sm">
                        <span>{r.code} — {r.name}</span>
                        <span className="tnum">{fmtRs(r.amount)}</span>
                      </div>
                    ))}
                    <div className="mt-3 flex justify-between border-t border-white/10 pt-2 text-sm font-bold">
                      <span>Total income</span><span className="tnum">{fmtRs(pl.incomeTotal)}</span>
                    </div>
                  </div>
                  <div>
                    <h3 className="font-semibold text-warn">Expenses</h3>
                    {pl.expenseRows.length === 0 ? (
                      <p className="mt-2 text-sm text-white/50">Is period mein koi expense nahi.</p>
                    ) : pl.expenseRows.map((r) => (
                      <div key={r.id} className="mt-2 flex justify-between gap-2 text-sm">
                        <span>{r.code} — {r.name}</span>
                        <span className="tnum">{fmtRs(r.amount)}</span>
                      </div>
                    ))}
                    <div className="mt-3 flex justify-between border-t border-white/10 pt-2 text-sm font-bold">
                      <span>Total expenses</span><span className="tnum">{fmtRs(pl.expenseTotal)}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex justify-between rounded-2xl bg-white/5 px-4 py-3 text-lg font-bold">
                  <span>Net profit</span>
                  <span className={`tnum ${pl.netProfit >= 0 ? 'text-lime' : 'text-warn'}`}>{fmtRs(pl.netProfit)}</span>
                </div>
                <p className="mt-2 text-xs text-white/40">Sales Returns (4020) aur Purchase Returns (5020) formulas se hi handle hote hain — koi special case nahi.</p>
              </div>
            )}
          </>
        )}
        <p className="mt-6"><a href="#/pos" className="text-lime">← Back to dashboard</a></p>
      </div>
    </div>
  )
}
