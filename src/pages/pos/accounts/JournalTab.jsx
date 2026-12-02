// Journal Entry tab — new-entry form (live balanced indicator) + recent
// entries. Split out of Accounts.jsx (2026-12-02).
// Language (i18n, 2026-12-02): every label/message goes through t();
// entry numbers/dates render with fmtNum/fmtDate so Urdu mode shows
// Urdu-Indic digits.
import { TYPES, TYPE_LABEL, EMPTY_LINE, inputCls, selectCls } from './shared'
import { fmtRs } from '../../../hooks/useBusiness'
import { useLang } from '../../../lib/i18n'
import EmptyState from '../../../components/EmptyState'

export default function JournalTab(p) {
  const {
    accounts, entries, linesByEntry, accountById,
    jDate, setJDate, jNarration, setJNarration, jOpening, setJOpening,
    jLines, setLine, setJLines, jTotals, jBalanced, jCanSave, saveJournal,
    jMsg, busy,
  } = p
  const { t, fmtNum, fmtDate } = useLang()

  // Account-type code → translated label; falls back to the shared
  // English label if the key is missing (never show a raw key).
  function typeLabel(key) {
    const k = `acc.type_${key}`
    const v = t(k)
    return v !== k ? v : (TYPE_LABEL[key] || key)
  }

  return (
    <>
      <div className="mt-6 rounded-2xl bg-midnight-card p-4">
        <h2 className="font-bold">{t('acc.new_entry')}</h2>
        <p className="mt-1 text-sm text-white/60">{t('acc.entry_note')}</p>
        <form onSubmit={saveJournal} className="mt-4 space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-white/60">{t('common.date')}
              <input type="date" value={jDate} onChange={(e) => setJDate(e.target.value)} className={`${inputCls} ml-2`} />
            </label>
            <label className="flex-1 text-xs text-white/60">{t('acc.narration')}
              <input value={jNarration} onChange={(e) => setJNarration(e.target.value)} placeholder={t('acc.narration_ph')} className={`${inputCls} ml-2 w-full max-w-md`} />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={jOpening} onChange={(e) => setJOpening(e.target.checked)} className="h-4 w-4 accent-lime" />
              {t('acc.opening_balance')}
            </label>
          </div>
          {jLines.map((l, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2">
              <select value={l.account_id} onChange={(e) => setLine(i, { account_id: e.target.value })} className={`${selectCls} min-w-64 flex-1`}>
                <option value="">{t('acc.choose_account')}</option>
                {TYPES.map((ty) => (
                  <optgroup key={ty.key} label={typeLabel(ty.key)}>
                    {accounts.filter((a) => a.type === ty.key && a.is_active).map((a) => (
                      <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <label className="text-xs text-white/60">{t('acc.debit')}
                <input type="number" min="0" step="0.01" value={l.debit} onChange={(e) => setLine(i, { debit: e.target.value, credit: e.target.value ? '' : l.credit })} placeholder="0.00" className={`${inputCls} ml-2 w-32`} />
              </label>
              <label className="text-xs text-white/60">{t('acc.credit')}
                <input type="number" min="0" step="0.01" value={l.credit} onChange={(e) => setLine(i, { credit: e.target.value, debit: e.target.value ? '' : l.debit })} placeholder="0.00" className={`${inputCls} ml-2 w-32`} />
              </label>
              <button type="button" onClick={() => setJLines((ls) => ls.filter((_, j) => j !== i))} disabled={jLines.length <= 2} className="rounded-full border border-white/20 px-3 py-2 text-xs font-semibold disabled:opacity-50">{t('common.remove')}</button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => setJLines((ls) => [...ls, EMPTY_LINE()])} className="rounded-full border border-white/20 px-4 py-2 text-sm font-semibold">{t('acc.add_line')}</button>
            <span className="text-sm text-white/70">{t('acc.total_debits')} <span className="tnum font-bold">{fmtRs(jTotals.debit)}</span></span>
            <span className="text-sm text-white/70">{t('acc.total_credits')} <span className="tnum font-bold">{fmtRs(jTotals.credit)}</span></span>
            {jBalanced ? (
              <span className="rounded-full bg-lime/20 px-3 py-1 text-sm font-bold text-lime">{t('acc.balanced')}</span>
            ) : (
              <span className="rounded-full bg-warn/20 px-3 py-1 text-sm font-bold text-warn">{t('acc.not_balanced')}</span>
            )}
            <button disabled={!jCanSave || busy} className="ml-auto rounded-full bg-lime px-5 py-2 font-bold text-ink disabled:opacity-50">{busy ? t('common.saving') : t('acc.save_entry')}</button>
          </div>
          {!jCanSave && <p className="text-xs text-white/50">{t('acc.save_hint', { min: 2 })}</p>}
          {jMsg && <p className="text-sm text-white/70">{jMsg}</p>}
        </form>
      </div>

      <div className="mt-6 rounded-2xl bg-midnight-card p-4">
        <h2 className="font-bold">{t('acc.recent_entries')}</h2>
        {entries.length === 0 ? (
          <EmptyState icon="file" title={t('acc.no_entries')} />
        ) : entries.slice(0, 50).map((e) => (
          <div key={e.id} className="mt-3 border-t border-white/5 pt-3 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="font-semibold">#{fmtNum(e.entry_no)} · {fmtDate(e.entry_date)}{e.is_opening ? ` · ${t('acc.opening_balance')}` : ''}</span>
              <span className="tnum text-white/60">{fmtRs((linesByEntry[e.id] || []).reduce((s, l) => s + Number(l.debit || 0), 0))}</span>
            </div>
            {e.narration && <div className="text-white/60">{e.narration}</div>}
            {(linesByEntry[e.id] || []).map((l) => (
              <div key={l.id} className="mt-1 flex justify-between gap-2 text-white/70">
                <span>{accountById[l.account_id]?.code} — {accountById[l.account_id]?.name || t('acc.account')}</span>
                <span className="tnum">{Number(l.debit || 0) > 0 ? t('acc.dr_amount', { amount: fmtRs(l.debit) }) : t('acc.cr_amount', { amount: fmtRs(l.credit) })}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}
