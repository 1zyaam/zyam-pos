// Profit & Loss tab (entry_date range). Split out of Accounts.jsx (2026-12-02).
import { inputCls } from './shared'
import { fmtRs } from '../../../hooks/useBusiness'

export default function PlTab({ pl, plFrom, setPlFrom, plTo, setPlTo }) {
  return (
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
  )
}
