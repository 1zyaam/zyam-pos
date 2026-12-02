// Chart of Accounts tab — tree with balances, add-account form, inline
// rename, deactivate/reactivate. Split out of Accounts.jsx (2026-12-02).
// Language (i18n, 2026-12-02): every label/message goes through t().
import { TYPES, TYPE_LABEL, inputCls, selectCls } from './shared'
import { fmtRs } from '../../../hooks/useBusiness'
import { useLang } from '../../../lib/i18n'
import EmptyState from '../../../components/EmptyState'

export default function ChartTab(p) {
  const {
    accounts, netByAccount, udhaarTotal, editingId, editingName,
    setEditingId, setEditingName, saveRename, toggleActive, busy,
    seedDefaults, newName, setNewName, newType, setNewType,
    newParent, setNewParent, newCode, setNewCode, addAccount,
  } = p
  const { t } = useLang()

  // Account-type code → translated label; falls back to the shared
  // English label if the key is missing (never show a raw key).
  function typeLabel(key) {
    const k = `acc.type_${key}`
    const v = t(k)
    return v !== k ? v : (TYPE_LABEL[key] || key)
  }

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
                <button onClick={() => saveRename(a)} className="rounded-full bg-lime px-3 py-1 text-xs font-bold text-ink">{t('common.save')}</button>
                <button onClick={() => setEditingId(null)} className="rounded-full border border-white/20 px-3 py-1 text-xs">{t('common.cancel')}</button>
              </span>
            ) : (
              <>
                <span className="font-semibold">{a.name}</span>
                {a.is_system && <span className="ml-2 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-white/50">{t('acc.system_badge')}</span>}
                {!a.is_active && <span className="ml-2 rounded-full bg-warn/20 px-2 py-0.5 text-[11px] text-warn">{t('common.inactive')}</span>}
              </>
            )}
          </span>
          <span className="tnum shrink-0 text-white/70">{fmtRs(net)}</span>
          <span className="flex shrink-0 gap-1">
            <button onClick={() => { setEditingId(a.id); setEditingName(a.name) }} disabled={busy} className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold disabled:opacity-50">{t('common.rename')}</button>
            <button onClick={() => toggleActive(a)} disabled={busy} className="rounded-full border border-white/20 px-3 py-1 text-xs font-semibold disabled:opacity-50">
              {a.is_active ? t('common.deactivate') : t('common.reactivate')}
            </button>
          </span>
        </div>
        {a.code === '1030' && (
          <div className="border-b border-white/5 py-2 pl-6 text-sm text-white/60">
            {t('acc.udhaar_live')} <span className="tnum font-bold text-warn">{fmtRs(udhaarTotal)}</span>
            {' — '}<a href="#/pos/customers" className="font-semibold text-lime">{t('acc.view_in_customers')}</a>
            <span className="text-white/40"> {t('acc.udhaar_readonly')}</span>
          </div>
        )}
        {children.map((c) => renderAccountRow(c, depth + 1))}
      </div>
    )
  }

  if (accounts.length === 0) {
    return (
      <div className="mt-6 rounded-2xl bg-midnight-card p-6">
        <EmptyState
          icon="layers"
          title={t('acc.chart_empty')}
          actionLabel={t('acc.load_default_chart')}
          onAction={busy ? undefined : seedDefaults}
        />
      </div>
    )
  }

  return (
    <>
      <div className="anim-stagger mt-6 space-y-6">
        {TYPES.map((ty) => {
          const roots = accounts.filter((a) => a.type === ty.key && !a.parent_id)
          if (!roots.length) return null
          return (
            <div key={ty.key} className="rounded-2xl bg-midnight-card p-4">
              <h2 className="font-bold">{typeLabel(ty.key)}</h2>
              <div className="mt-2">
                {roots.map((a) => renderAccountRow(a, 0))}
              </div>
            </div>
          )
        })}
      </div>
      <div className="mt-6 rounded-2xl bg-midnight-card p-4">
        <h2 className="font-bold">{t('acc.add_account')}</h2>
        <p className="mt-1 text-xs text-white/50">{t('acc.add_note')}</p>
        <form onSubmit={addAccount} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="min-w-0 max-w-full flex-1 text-xs text-white/60">{t('acc.name_label')}
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t('acc.name_ph')} className={`${inputCls} ml-2 w-full max-w-56 min-w-0`} />
          </label>
          <label className="min-w-0 max-w-full text-xs text-white/60">{t('acc.type_label')}
            <select value={newType} onChange={(e) => { setNewType(e.target.value); setNewParent('') }} className={`${selectCls} ml-2 max-w-full`}>
              {TYPES.map((ty) => <option key={ty.key} value={ty.key}>{typeLabel(ty.key)}</option>)}
            </select>
          </label>
          <label className="min-w-0 max-w-full flex-1 text-xs text-white/60">{t('acc.parent_label')}
            <select value={newParent} onChange={(e) => setNewParent(e.target.value)} className={`${selectCls} ml-2 w-full max-w-60 min-w-0`}>
              <option value="">{t('acc.top_level')}</option>
              {accounts.filter((a) => a.type === newType).map((a) => (
                <option key={a.id} value={a.id}>{a.code} — {a.name}</option>
              ))}
            </select>
          </label>
          <label className="min-w-0 max-w-full text-xs text-white/60">{t('acc.code_label')}
            <input value={newCode} onChange={(e) => setNewCode(e.target.value)} className={`${inputCls} ml-2 w-24 max-w-full`} />
          </label>
          <button disabled={busy} className="rounded-full bg-lime px-5 py-2 font-bold text-ink disabled:opacity-50">{busy ? t('acc.adding') : t('acc.add_account_button')}</button>
        </form>
      </div>
    </>
  )
}
