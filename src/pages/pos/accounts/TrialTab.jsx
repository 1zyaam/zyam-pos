// Trial Balance tab. Split out of Accounts.jsx (2026-12-02).
// Language (i18n, 2026-12-02): every label/message goes through t().
import { TYPE_LABEL } from './shared'
import { fmtRs } from '../../../hooks/useBusiness'
import { useLang } from '../../../lib/i18n'

export default function TrialTab({ accounts, trial }) {
  const { t } = useLang()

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
        <p className="mt-3 text-sm text-white/50">{t('acc.trial_empty')}</p>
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
            {trial.rows.map((r) => (
              <tr key={r.id} className="border-b border-white/5">
                <td className="tnum py-2 text-white/60">{r.code}</td>
                <td className="py-2">{r.name} <span className="text-xs text-white/40">({typeLabel(r.type)})</span></td>
                <td className="tnum py-2 text-right">{r.debit ? fmtRs(r.debit) : '—'}</td>
                <td className="tnum py-2 text-right">{r.credit ? fmtRs(r.credit) : '—'}</td>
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
