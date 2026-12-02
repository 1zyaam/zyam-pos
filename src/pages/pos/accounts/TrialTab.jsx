// Trial Balance tab. Split out of Accounts.jsx (2026-12-02).
// Language (i18n, 2026-12-02): every label/message goes through t().
import { TYPE_LABEL } from './shared'
import { fmtRs } from '../../../hooks/useBusiness'
import { useLang } from '../../../lib/i18n'
import EmptyState from '../../../components/EmptyState'

export default function TrialTab({ accounts, trial }) {
  const { t } = useLang()

  // Bars scale against the largest real debit / credit in the table —
  // visual proportion only; every number stays exact.
  const maxDebit = trial.rows.reduce((m, r) => Math.max(m, r.debit), 0) || 1
  const maxCredit = trial.rows.reduce((m, r) => Math.max(m, r.credit), 0) || 1

  // Account-type code → translated label; falls back to the shared
  // English label if the key is missing (never show a raw key).
  function typeLabel(key) {
    const k = `acc.type_${key}`
    const v = t(k)
    return v !== k ? v : (TYPE_LABEL[key] || key)
  }

  return (
    <div className="mt-6 rounded-2xl bg-midnight-card p-4">
      <h2 className="font-bold">{t('acc.tab_trial')}</h2>
      <p className="mt-1 text-xs text-white/50">{t('acc.trial_note')}</p>
      {accounts.length === 0 ? (
        <EmptyState icon="chart" title={t('acc.trial_empty')} />
      ) : (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b border-white/10 text-left text-white/60">
              <th className="py-2">{t('acc.code')}</th>
              <th className="py-2">{t('acc.account')}</th>
              <th className="py-2 text-right">{t('acc.debit')}</th>
              <th className="py-2 text-right">{t('acc.credit')}</th>
            </tr>
          </thead>
          <tbody>
            {trial.rows.map((r, i) => (
              <tr key={r.id} className="border-b border-white/5">
                <td className="tnum py-2 text-white/60">{r.code}</td>
                <td className="py-2">{r.name} <span className="text-xs text-white/40">({typeLabel(r.type)})</span></td>
                <td className="tnum py-2 text-right">
                  {r.debit ? fmtRs(r.debit) : '—'}
                  {r.debit > 0 && (
                    <div className="ml-auto mt-1 h-1 w-24 overflow-hidden rounded-full bg-white/5">
                      <div
                        className="anim-bar-grow-x h-full rounded-full bg-lime/70"
                        style={{ width: `${(r.debit / maxDebit) * 100}%`, animationDelay: `${Math.min(i, 12) * 30}ms` }}
                      />
                    </div>
                  )}
                </td>
                <td className="tnum py-2 text-right">
                  {r.credit ? fmtRs(r.credit) : '—'}
                  {r.credit > 0 && (
                    <div className="ml-auto mt-1 h-1 w-24 overflow-hidden rounded-full bg-white/5">
                      <div
                        className="anim-bar-grow-x h-full rounded-full bg-white/40"
                        style={{ width: `${(r.credit / maxCredit) * 100}%`, animationDelay: `${Math.min(i, 12) * 30}ms` }}
                      />
                    </div>
                  )}
                </td>
              </tr>
            ))}
            <tr className="font-bold">
              <td className="py-2" colSpan={2}>{t('acc.totals')}</td>
              <td className="tnum py-2 text-right text-lime">{fmtRs(trial.totalDebit)}</td>
              <td className="tnum py-2 text-right text-lime">{fmtRs(trial.totalCredit)}</td>
            </tr>
          </tbody>
        </table>
      )}
      {trial.totalDebit === trial.totalCredit ? (
        <p className="mt-3 rounded-full bg-lime/20 px-3 py-1 text-sm font-bold text-lime inline-block">{t('acc.trial_balanced')}</p>
      ) : (
        <p className="mt-3 rounded-full bg-warn/20 px-3 py-1 text-sm font-bold text-warn inline-block">{t('acc.trial_mismatch', { debit: fmtRs(trial.totalDebit), credit: fmtRs(trial.totalCredit) })}</p>
      )}
    </div>
  )
}
