// Chart of Accounts tab — tree with balances, add-account form, inline
// rename, deactivate/reactivate. Split out of Accounts.jsx (2026-12-02).
import { TYPES, inputCls, selectCls } from './shared'
import { fmtRs } from '../../../hooks/useBusiness'

export default function ChartTab(p) {
  const {
    accounts, netByAccount, udhaarTotal, editingId, editingName,
    setEditingId, setEditingName, saveRename, toggleActive, busy,
    seedDefaults, newName, setNewName, newType, setNewType,
    newParent, setNewParent, newCode, setNewCode, addAccount,
  } = p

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

  if (accounts.length === 0) {
    return (
      <div className="mt-6 rounded-2xl bg-midnight-card p-6">
        <p className="text-sm text-white/70">Is business ka chart of accounts abhi khaali hai.</p>
        <button onClick={seedDefaults} disabled={busy} className="mt-4 rounded-full bg-lime px-5 py-3 font-bold text-ink disabled:opacity-50">
          {busy ? 'Loading…' : 'Load default Pakistani chart'}
        </button>
      </div>
    )
  }

  return (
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
  )
}
