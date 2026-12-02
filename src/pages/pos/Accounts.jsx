import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useBusiness, fmtRs } from '../../hooks/useBusiness'
import { useLang } from '../../lib/i18n'
import { postJournalEntry, seedChartOfAccounts } from '../../lib/api'
import PosNav from '../../components/PosNav'
import PageHeader from '../../components/PageHeader'
import { TYPES, todayStr, firstOfMonthStr, nextCode, EMPTY_LINE } from './accounts/shared'

// Accounts — Pakistani chart of accounts, double-entry journal, trial
// balance and profit & loss. Balances are computed client-side from
// journal_lines (+ journal_entries.entry_date for the P&L range).
// Sales are NOT auto-posted to accounts — record them here as a journal entry.
// MULTI-PAGE (2026-12-02): each tab is its own lazy file under
// ./accounts/ — the page is no longer one 21 KB chunk; a tab's code
// downloads only when that tab opens.
// Language (i18n, 2026-12-02): every label/message goes through t();
// counts render with fmtNum so Urdu mode shows Urdu-Indic digits.
const ChartTab = lazy(() => import('./accounts/ChartTab.jsx'))
const JournalTab = lazy(() => import('./accounts/JournalTab.jsx'))
const TrialTab = lazy(() => import('./accounts/TrialTab.jsx'))
const PlTab = lazy(() => import('./accounts/PlTab.jsx'))

export default function Accounts() {
  const { business, businesses, switchBusiness, pinSession, loading } = useBusiness()
  const { t } = useLang()
  const [tab, setTab] = useState('chart')
  const [accounts, setAccounts] = useState([])
  const [entries, setEntries] = useState([])
  const [lines, setLines] = useState([])
  const [udhaarTotal, setUdhaarTotal] = useState(0)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  // True only while the effect-driven load is in flight — the tab
  // content shows skeletons instead of flashing the tabs' empty states.
  // (busy also covers mutations, so it cannot serve this role.)
  const [listLoading, setListLoading] = useState(true)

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

  // Stale-data guard (Pass 2): the effect-driven load is cancelled when
  // the business switches mid-fetch, so a late response for the old
  // business can never overwrite the new business's accounts, entries,
  // lines or udhaar total. Every awaited step is checked — accounts,
  // entries, each 200-row lines chunk, and the ledger. Manual reloads
  // (seed / add / rename / journal save) pass no predicate — they always
  // fetch for the business that is current when they run.
  async function load(isCancelled = () => false) {
    if (!business?.id || pinSession) return
    setBusy(true)
    setErr('')
    try {
      const { data: accs, error: aerr } = await supabase.from('chart_accounts')
        .select('id, business_id, code, name, type, parent_id, is_system, is_active, created_at')
        .eq('business_id', business.id).order('code')
      if (aerr) throw aerr
      if (isCancelled()) return
      setAccounts(accs || [])

      const { data: ents, error: eerr } = await supabase.from('journal_entries')
        .select('id, entry_no, entry_date, narration, is_opening, created_at')
        .eq('business_id', business.id)
        .order('entry_date', { ascending: false }).order('entry_no', { ascending: false })
      if (eerr) throw eerr
      if (isCancelled()) return
      setEntries(ents || [])

      const ids = (ents || []).map((e) => e.id)
      let allLines = []
      for (let i = 0; i < ids.length; i += 200) {
        const chunk = ids.slice(i, i + 200)
        const { data: ls, error: lerr } = await supabase.from('journal_lines')
          .select('id, entry_id, account_id, debit, credit').in('entry_id', chunk)
        if (lerr) throw lerr
        if (isCancelled()) return
        allLines = allLines.concat(ls || [])
      }
      setLines(allLines)

      // Live customer-udhaar total (read-only): debit adds, credit repays.
      const { data: led, error: lderr } = await supabase.from('customer_ledger')
        .select('kind, amount').eq('business_id', business.id)
      if (lderr) throw lderr
      if (isCancelled()) return
      setUdhaarTotal((led || []).reduce(
        (s, r) => s + (r.kind === 'debit' ? Number(r.amount || 0) : -Number(r.amount || 0)), 0))
    } catch (e) {
      if (!isCancelled()) setErr(e.message || t('acc.load_failed'))
    } finally {
      if (!isCancelled()) setBusy(false)
    }
  }

  useEffect(() => {
    if (!business?.id || pinSession) { setListLoading(false); return }
    let cancelled = false
    setListLoading(true)
    load(() => cancelled).finally(() => { if (!cancelled) setListLoading(false) })
    return () => { cancelled = true }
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
      setMsg(t('acc.seed_done', { count }))
      await load()
    } catch (e) {
      setMsg(t('acc.seed_failed', { msg: e.message }))
    } finally {
      setBusy(false)
    }
  }

  async function addAccount(e) {
    e.preventDefault()
    if (!business?.id) return
    const name = newName.trim()
    const code = newCode.trim()
    if (!name) return setMsg(t('acc.name_required'))
    if (!code) return setMsg(t('acc.code_required'))
    if (accounts.some((a) => a.code === code)) return setMsg(t('acc.code_exists', { code }))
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
      setMsg(t('acc.account_added', { code, name }))
      await load()
    } catch (e2) {
      setMsg(t('acc.add_failed', { msg: e2.message }))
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
      setMsg(t('acc.rename_failed', { msg: e.message }))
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
      setMsg(t('acc.status_failed', { msg: e.message }))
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
      setJMsg(t('acc.journal_saved', { no: res?.entry_no ?? '?', total: fmtRs(res?.total ?? jTotals.debit) }))
      setJNarration('')
      setJOpening(false)
      setJLines([EMPTY_LINE(), EMPTY_LINE()])
      await load()
    } catch (e2) {
      setJMsg(t('acc.journal_failed', { msg: e2.message }))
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

  const tabs = [
    { key: 'chart', label: t('acc.tab_chart') },
    { key: 'journal', label: t('acc.tab_journal') },
    { key: 'trial', label: t('acc.tab_trial') },
    { key: 'pl', label: t('acc.tab_pl') },
  ]

  return (
    <div className="min-h-screen">
      <PosNav business={business} businesses={businesses} onSwitchBusiness={switchBusiness} pinSession={pinSession} />
      <div className="mx-auto max-w-6xl px-4 py-8">
        <PageHeader icon="wallet" title={t('nav.accounts')} subtitle={t('acc.subtitle')} />
        {loading ? (
          <p className="mt-6 text-white/60">{t('common.loading')}</p>
        ) : !business ? (
          <p className="mt-6 text-sm text-white/70">{t('acc.login_prompt')} <a href="#/login" className="font-semibold text-lime">{t('acc.login_link')}</a></p>
        ) : pinSession ? (
          <div className="mt-6 rounded-2xl bg-midnight-card p-6">
            <p className="text-sm text-white/70">{t('acc.pin_blocked')}</p>
            <a href="#/login" className="mt-4 inline-block rounded-full bg-lime px-5 py-3 font-bold text-ink">{t('common.login_email')}</a>
          </div>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap gap-2">
              {tabs.map((tb) => (
                <button key={tb.key} onClick={() => setTab(tb.key)}
                  className={tab === tb.key ? 'tab-pill rounded-full bg-lime px-4 py-2 text-sm font-bold text-ink' : 'tab-pill rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-semibold text-white/80 hover:border-lime/50'}>
                  {tb.label}
                </button>
              ))}
            </div>
            {err && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{err}</p>}
            {msg && <p className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/80">{msg}</p>}

            {listLoading ? (
              <div className="mt-6 space-y-3 rounded-2xl bg-midnight-card p-4" aria-hidden>
                <div className="skeleton h-5 w-1/3" />
                <div className="skeleton h-4 w-2/3" />
                <div className="skeleton h-4 w-1/2" />
                <div className="skeleton h-4 w-3/5" />
              </div>
            ) : (
              <Suspense fallback={<p className="mt-6 text-white/60">{t('common.loading')}</p>}>
              {tab === 'chart' && (
                <ChartTab
                  accounts={accounts} netByAccount={netByAccount} udhaarTotal={udhaarTotal}
                  editingId={editingId} editingName={editingName}
                  setEditingId={setEditingId} setEditingName={setEditingName}
                  saveRename={saveRename} toggleActive={toggleActive} busy={busy}
                  seedDefaults={seedDefaults}
                  newName={newName} setNewName={setNewName}
                  newType={newType} setNewType={setNewType}
                  newParent={newParent} setNewParent={setNewParent}
                  newCode={newCode} setNewCode={setNewCode} addAccount={addAccount}
                />
              )}
              {tab === 'journal' && (
                <JournalTab
                  accounts={accounts} entries={entries} linesByEntry={linesByEntry} accountById={accountById}
                  jDate={jDate} setJDate={setJDate} jNarration={jNarration} setJNarration={setJNarration}
                  jOpening={jOpening} setJOpening={setJOpening}
                  jLines={jLines} setLine={setLine} setJLines={setJLines}
                  jTotals={jTotals} jBalanced={jBalanced} jCanSave={jCanSave}
                  saveJournal={saveJournal} jMsg={jMsg} busy={busy}
                />
              )}
              {tab === 'trial' && <TrialTab accounts={accounts} trial={trial} />}
              {tab === 'pl' && (
                <PlTab pl={pl} plFrom={plFrom} setPlFrom={setPlFrom} plTo={plTo} setPlTo={setPlTo} />
              )}
              </Suspense>
            )}
          </>
        )}
        <p className="mt-6"><a href="#/pos" className="text-lime">← {t('common.back_to_dashboard')}</a></p>
      </div>
    </div>
  )
}
