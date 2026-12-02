// Trial Balance tab. Split out of Accounts.jsx (2026-12-02).
import { TYPE_LABEL } from './shared'
import { fmtRs } from '../../../hooks/useBusiness'

export default function TrialTab({ accounts, trial }) {
  return (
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
  )
}
