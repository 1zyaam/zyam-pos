// Profit & Loss tab (entry_date range). Split out of Accounts.jsx (2026-12-02).
// Language (i18n, 2026-12-02): every label/message goes through t().
import { inputCls } from './shared'
import { fmtRs } from '../../../hooks/useBusiness'
import { useLang } from '../../../lib/i18n'

export default function PlTab({ pl, plFrom, setPlFrom, plTo, setPlTo }) {
  const { t } = useLang()
  return (
    <div className="mt-6 rounded-2xl bg-midnight-card p-4">
      <h2 className="font-bold">{t('acc.tab_pl')}</h2>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-xs text-white/60">{t('acc.from')}
          <input type="date" value={plFrom} onChange={(e) => setPlFrom(e.target.value)} className={`${inputCls} ml-2`} />
        </label>
        <label className="text-xs text-white/60">{t('acc.to')}
          <input type="date" value={plTo} onChange={(e) => setPlTo(e.target.value)} className={`${inputCls} ml-2`} />
        </label>
      </div>
      <div className="mt-4 grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="font-semibold text-lime">{t('acc.type_income')}</h3>
          {pl.incomeRows.length === 0 ? (
            <p className="mt-2 text-sm text-white/50">{t('acc.no_income')}</p>
          ) : pl.incomeRows.map((r, i) => (
            <div key={r.id} className="mt-3">
              <div className="flex justify-between gap-2 text-sm">
                <span>{r.code} — {r.name}</span>
                <span className="tnum">{fmtRs(r.amount)}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5">
                <div
                  className="anim-bar-grow-x h-full rounded-full bg-lime/70"
                  style={{ width: `${pl.incomeTotal ? Math.max(0, (r.amount / pl.incomeTotal) * 100) : 0}%`, animationDelay: `${i * 60}ms` }}
                />
              </div>
            </div>
          ))}
          <div className="mt-3 flex justify-between border-t border-white/10 pt-2 text-sm font-bold">
            <span>{t('acc.total_income')}</span><span className="tnum">{fmtRs(pl.incomeTotal)}</span>
          </div>
        </div>
        <div>
          <h3 className="font-semibold text-warn">{t('acc.type_expense')}</h3>
          {pl.expenseRows.length === 0 ? (
            <p className="mt-2 text-sm text-white/50">{t('acc.no_expenses')}</p>
          ) : pl.expenseRows.map((r, i) => (
            <div key={r.id} className="mt-3">
              <div className="flex justify-between gap-2 text-sm">
                <span>{r.code} — {r.name}</span>
                <span className="tnum">{fmtRs(r.amount)}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/5">
                <div
                  className="anim-bar-grow-x h-full rounded-full bg-warn/70"
                  style={{ width: `${pl.expenseTotal ? Math.max(0, (r.amount / pl.expenseTotal) * 100) : 0}%`, animationDelay: `${i * 60}ms` }}
                />
              </div>
            </div>
          ))}
          <div className="mt-3 flex justify-between border-t border-white/10 pt-2 text-sm font-bold">
            <span>{t('acc.total_expenses')}</span><span className="tnum">{fmtRs(pl.expenseTotal)}</span>
          </div>
        </div>
      </div>
      <div className="mt-4 flex justify-between rounded-2xl bg-white/5 px-4 py-3 text-lg font-bold">
        <span>{t('acc.net_profit')}</span>
        <span className={`tnum ${pl.netProfit >= 0 ? 'text-lime' : 'text-warn'}`}>{fmtRs(pl.netProfit)}</span>
      </div>
      <p className="mt-2 text-xs text-white/40">{t('acc.returns_note')}</p>
    </div>
  )
}
