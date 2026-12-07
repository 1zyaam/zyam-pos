// ZYAM POS v4 — Manual Chart of Accounts (2026-12-07). COA-MANUAL.
// All 57 seeded heads grouped by type + custom heads. Seeded heads are
// view-only (hide/restore only); custom heads can be edited or hidden.
// There is NO delete — hiding sets is_active=false (no DELETE grant).
// Design: icons over text, big icon buttons, existing motion (stagger /
// pressable / modal-pop) — no new animation system.
import { useEffect, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { ACCOUNT_TYPES, nextCode, urduNameFor, addCustomHead, updateCustomHead, setHeadActive, listAccountsWithBalances } from '../../lib/coa.js'
import { localToday } from '../../lib/dates.js'
import { PageHeader } from '../../components/chrome.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { TableSkeleton, pushToast, EmptyState } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { PinBlocked, usePinBlocked } from './shared.jsx'

// (No module-level Icon reads here: Icon lives in the pages chunk and the
// pos chunk imports it across a chunk cycle — a top-level read throws
// "Cannot access 'z' before initialization" and blanks the whole app.
// These maps are built inside the component, i.e. at render time, when
// every chunk is initialised.)
const TYPE_LABEL = { asset: 'coa.assets', liability: 'coa.liabilities', equity: 'coa.equity', income: 'coa.income', expense: 'coa.expenses' }

/** Big round icon button (Zyam: buttons BADE hon, icons wale hon). */
function IconBtn({ label, onClick, tone = '', children }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className={`pressable flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-elevated text-ink hover:bg-lime hover:text-limeink ${tone}`}>
      {children}
    </button>
  )
}

export default function ChartOfAccounts({ business }) {
  const [accounts, setAccounts] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ type: 'expense', name: '', nameUr: '', code: '' })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [editRow, setEditRow] = useState(null)
  const [editForm, setEditForm] = useState({ name: '', nameUr: '', code: '' })
  const [hideRow, setHideRow] = useState(null)
  const pinBlocked = usePinBlocked()

  const load = async () => {
    setError('')
    try { setAccounts(await listAccountsWithBalances(business.id)) } catch { setError(t('errors.loadFailed')); setAccounts([]) }
  }
  useEffect(() => { if (business) load() }, [business?.id])

  // Icon maps — built at render time (see note above: never module-level).
  const TYPE_ICON = { asset: Icon.wallet, liability: Icon.users, equity: Icon.star, income: Icon.trending, expense: Icon.receipt }
  const TYPE_TINT = {
    asset: 'bg-lime/15 text-lime',
    liability: 'bg-catbev/15 text-catbev',
    equity: 'bg-catdes/15 text-catdes',
    income: 'bg-ok/15 text-ok',
    expense: 'bg-warn/15 text-warn',
  }

  // Auto-suggest the next code whenever the type changes or a head is added
  // (length change). A manual code edit is never overwritten by a reload —
  // only a type change or a new head re-suggests.
  useEffect(() => {
    if (!accounts) return
    try { setForm((f) => ({ ...f, code: nextCode(accounts, f.type) })) } catch { /* range full — leave code blank */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.type, (accounts || []).length])

  if (pinBlocked) return <PinBlocked message={t('coa.pinBlocked')} />

  const saveHead = async () => {
    setFormError('')
    setSaving(true)
    try {
      await addCustomHead(business.id, { type: form.type, code: form.code, name: form.name, nameUr: form.nameUr })
      pushToast(t('coa.headAdded'), { success: true })
      setForm((f) => ({ type: f.type, name: '', nameUr: '', code: '' }))
      await load()
    } catch (e) {
      setFormError(e.message === 'code_taken' ? t('coa.codeTaken')
        : e.message === 'code_out_of_range' ? t('coa.codeOutOfRange')
        : e.message === 'name_required' ? t('coa.nameRequired')
        : e.message === 'code_range_full' ? t('coa.codeOutOfRange')
        : (e.message || t('errors.tryAgain')))
    } finally { setSaving(false) }
  }

  const saveEdit = async () => {
    setSaving(true)
    try {
      await updateCustomHead(business.id, editRow.id, editForm)
      pushToast(t('coa.headUpdated'), { success: true })
      setEditRow(null)
      await load()
    } catch (e) {
      pushToast(e.message === 'code_taken' ? t('coa.codeTaken') : e.message === 'code_out_of_range' ? t('coa.codeOutOfRange') : (e.message || t('errors.tryAgain')))
    } finally { setSaving(false) }
  }

  const toggleActive = async (row, active) => {
    try {
      await setHeadActive(business.id, row.id, active)
      pushToast(active ? t('coa.headRestored') : t('coa.headHidden'), { success: true })
      setHideRow(null)
      await load()
    } catch (e) { pushToast(e.message || t('errors.tryAgain')) }
  }

  const groups = ACCOUNT_TYPES.map((type) => ({
    type,
    rows: (accounts || []).filter((a) => a.type === type).sort((a, b) => String(a.code).localeCompare(String(b.code))),
  }))

  return (
    <div>
      <PageHeader title={t('coa.title')} description={t('coa.subtitle')}
        action={<a href="#/pos/accounts" className="pressable inline-flex h-11 items-center gap-2 rounded-lg bg-elevated px-4 font-semibold text-ink hover:bg-lime hover:text-limeink">
          <Icon.chart size={18} /> {t('accounts.title')}
        </a>} />

      {/* Add head — one card, icon fields, one big lime button */}
      <div className="mb-4 rounded-2xl border border-line bg-card p-5">
        <div className="mb-3 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-lime/15 text-lime"><Icon.plus size={20} /></span>
          <h2 className="text-[18px] font-semibold">{t('coa.addHead')}</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[160px_1fr_1fr_140px_auto] lg:items-end">
          <Field label={t('coa.type')}>
            <Select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}>
              {ACCOUNT_TYPES.map((ty) => <option key={ty} value={ty}>{t(TYPE_LABEL[ty])}</option>)}
            </Select>
          </Field>
          <Field label={t('coa.englishName')}><TextInput value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Generator Fuel" /></Field>
          <Field label={t('coa.urduName')}><TextInput value={form.nameUr} onChange={(e) => setForm((f) => ({ ...f, nameUr: e.target.value }))} placeholder="جنریٹر فیول" /></Field>
          <Field label={t('coa.code')} hint={t('coa.codeHint')}><TextInput value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))} inputMode="numeric" /></Field>
          <Button loading={saving || loading} icon={<Icon.plus size={18} />} onClick={saveHead} className="h-11">{t('coa.saveHead')}</Button>
        </div>
        {formError && <p className="mt-2 text-[13px] font-medium text-bad">{formError}</p>}
      </div>

      {error && <p className="mb-3 text-[14px] font-medium text-bad">{error}</p>}
      {!accounts && <TableSkeleton />}
      {accounts && accounts.length === 0 && <EmptyState art="data" title={t('coa.title')} body={t('common.noData')} />}
      {accounts && (
        <div className="stagger grid gap-3 lg:grid-cols-2">
          {groups.map(({ type, rows }) => {
            const Ico = TYPE_ICON[type]
            return (
              <section key={type} className="rounded-2xl border border-line bg-card p-5">
                <div className="mb-3 flex items-center gap-3">
                  <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${TYPE_TINT[type]}`}><Ico size={22} /></span>
                  <h3 className="min-w-0 flex-1 text-[18px] font-semibold">{t(TYPE_LABEL[type])}</h3>
                  <span className="rounded-full bg-elevated px-2.5 py-1 text-[12px] font-bold text-ink2">{t('coa.headsCount', { n: rows.length })}</span>
                </div>
                <ul className="divide-y divide-line">
                  {rows.map((a) => {
                    const ur = urduNameFor(a)
                    const custom = !a.is_system
                    const inactive = a.is_active === false
                    return (
                      <li key={a.id} className={`flex items-center gap-3 py-2.5 ${inactive ? 'opacity-50' : ''}`}>
                        <span className="mono w-12 shrink-0 rounded-md bg-elevated px-1.5 py-1 text-center text-[13px] font-bold">{a.code}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{a.name}</span>
                          {ur && <span className="block truncate text-[12px] text-ink2">{ur}</span>}
                        </span>
                        {custom && <span className="shrink-0 rounded-full bg-lime/15 px-2 py-0.5 text-[11px] font-bold text-lime">{t('coa.custom')}</span>}
                        <span className="tabular w-20 shrink-0 text-right text-[13px] font-semibold">{formatMoney(a.balance || 0)}</span>
                        {custom ? (
                          <span className="flex shrink-0 gap-1.5">
                            <IconBtn label={t('coa.editHead')} onClick={() => { setEditRow(a); setEditForm({ name: a.name, nameUr: urduNameFor(a), code: a.code }) }}>
                              <Icon.edit size={18} />
                            </IconBtn>
                            {inactive ? (
                              <IconBtn label={t('coa.restore')} onClick={() => toggleActive(a, true)}><Icon.refresh size={18} /></IconBtn>
                            ) : (
                              <IconBtn label={t('coa.deactivate')} onClick={() => setHideRow(a)}><Icon.trash size={18} /></IconBtn>
                            )}
                          </span>
                        ) : (
                          <Toggle checked={!inactive} label={inactive ? t('coa.restore') : t('coa.deactivate')} onChange={(v) => toggleActive(a, v)} />
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </div>
      )}
      <p className="mt-3 flex items-center gap-2 text-[13px] text-ink2"><Icon.shield size={15} /> {t('coa.systemNote')}</p>

      {/* Edit custom head */}
      <Modal open={Boolean(editRow)} onClose={() => setEditRow(null)} title={t('coa.editHead')}
        footer={<><Button variant="secondary" onClick={() => setEditRow(null)}>{t('common.cancel')}</Button><Button loading={saving} onClick={saveEdit}>{t('common.save')}</Button></>}>
        <div className="space-y-3">
          <Field label={t('coa.englishName')}><TextInput value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} /></Field>
          <Field label={t('coa.urduName')}><TextInput value={editForm.nameUr} onChange={(e) => setEditForm((f) => ({ ...f, nameUr: e.target.value }))} /></Field>
          <Field label={t('coa.code')}><TextInput value={editForm.code} onChange={(e) => setEditForm((f) => ({ ...f, code: e.target.value }))} inputMode="numeric" /></Field>
        </div>
      </Modal>

      {/* Hide (deactivate) confirm — never a real delete */}
      <Modal open={Boolean(hideRow)} onClose={() => setHideRow(null)} title={hideRow?.name || ''}
        footer={<><Button variant="secondary" onClick={() => setHideRow(null)}>{t('common.cancel')}</Button><Button loading={saving} onClick={() => toggleActive(hideRow, false)}>{t('coa.deactivate')}</Button></>}>
        <p className="flex items-start gap-2 text-[14px] text-ink2"><Icon.alert size={18} className="mt-0.5 shrink-0 text-warn" /> {t('coa.deactivateConfirm')}</p>
      </Modal>
    </div>
  )
}
