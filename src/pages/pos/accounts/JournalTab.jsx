// Journal Entry tab — new-entry form (live balanced indicator) + recent
// entries. Split out of Accounts.jsx (2026-12-02).
import { TYPES, EMPTY_LINE, inputCls, selectCls } from './shared'
import { fmtRs } from '../../../hooks/useBusiness'

export default function JournalTab(p) {
  const {
    accounts, entries, linesByEntry, accountById,
    jDate, setJDate, jNarration, setJNarration, jOpening, setJOpening,
    jLines, setLine, setJLines, jTotals, jBalanced, jCanSave, saveJournal,
    jMsg, busy,
  } = p

  return (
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
  )
}
