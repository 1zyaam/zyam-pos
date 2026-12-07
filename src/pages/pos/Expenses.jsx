// ZYAM POS v4 — Manual Expenses (2026-12-07). COA-MANUAL.
// Every expense is ONE balanced journal entry (Dr expense / Cr asset) via
// postExpense. Edit/delete are accounting-correct REVERSALS — journal rows
// are never edited or deleted. Totals come from the journal-derived list,
// so they always match Accounts P&L.
// Design: icons over text, big icon buttons, existing motion (stagger /
// pressable / modal-pop) — no new animation system.
import { useEffect, useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { listAccounts } from '../../lib/data.js'
import { expenseAccounts, payFromAccounts, listExpenses, postExpense, reverseExpense, editExpense } from '../../lib/coa.js'
import { localToday, localDateDaysAgo } from '../../lib/dates.js'
import { PageHeader } from '../../components/chrome.jsx'
import { StatCard } from '../../components/Card.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { TableSkeleton, pushToast, EmptyState } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { PinBlocked, usePinBlocked } from './shared.jsx'

/** Big round icon button (Zyam: buttons BADE hon, icons wale hon). */
function IconBtn({ label, onClick, children }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className="pressable flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-elevated text-ink hover:bg-lime hover:text-limeink">
      {children}
    </button>
  )
}

/** Input with a leading icon — fields read as icons first, text second. */
function IconField({ label, icon, children }) {
  return (
    <Field label={label}>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink3">{icon}</span>
        {children}
      </div>
    </Field>
  )
}

const emptyForm = () => ({ date: localToday(), expenseAccountId: '', payFromAccountId: '', amount: '', note: '' })

export default function Expenses({ business }) {
  const [accounts, setAccounts] = useState(null)
  const [data, setData] = useState(null)
  const [form, setForm] = useState(emptyForm())
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [reverseRow, setReverseRow] = useState(null)
  const [showReversed, setShowReversed] = useState(false)
  const [filterHead, setFilterHead] = useState('')
  const [filterFrom, setFilterFrom] = useState('')
  const [filterTo, setFilterTo] = useState('')
  const pinBlocked = usePinBlocked()

  const load = async () => {
    try {
      const [a, ex] = await Promise.all([listAccounts(business.id), listExpenses(business.id)])
      setAccounts(a)
      setData(ex)
    } catch { pushToast(t('errors.loadFailed')) }
  }
  useEffect(() => { if (business) load() }, [business?.id])

  if (pinBlocked) return <PinBlocked message={t('expenses.pinBlocked')} />

  const heads = expenseAccounts(accounts || [])
  const payFrom = payFromAccounts(accounts || [])
  const items = data?.items || []
  const today = localToday()
  const monthStart = today.slice(0, 7) + '-01'
  const todayTotal = items.filter((i) => i.date === today).reduce((s, i) => s + i.amount, 0)
  const monthTotal = items.filter((i) => i.date >= monthStart && i.date <= today).reduce((s, i) => s + i.amount, 0)

  const visible = useMemo(() => {
    let rows = showReversed ? [...items, ...(data?.reversedItems || [])] : items
    if (filterHead) rows = rows.filter((i) => i.headId === filterHead)
    if (filterFrom) rows = rows.filter((i) => i.date >= filterFrom)
    if (filterTo) rows = rows.filter((i) => i.date <= filterTo)
    return rows
  }, [items, data, showReversed, filterHead, filterFrom, filterTo])
  const visibleTotal = visible.filter((i) => !i.reversed).reduce((s, i) => s + i.amount, 0)

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const save = async () => {
    setFormError('')
    if (!form.expenseAccountId) { setFormError(t('expenses.pickHead')); return }
    if (!form.payFromAccountId) { setFormError(t('expenses.pickPayFrom')); return }
    if (!(Number(form.amount) > 0)) { setFormError(t('expenses.invalidAmount')); return }
    setSaving(true)
    try {
      const patch = {
        date: form.date || localToday(),
        expenseAccountId: form.expenseAccountId,
        payFromAccountId: form.payFromAccountId,
        amount: Number(form.amount),
        note: form.note.trim(),
      }
      if (editing) {
        await editExpense(business.id, editing, patch)
        pushToast(t('expenses.expenseUpdated'), { success: true })
        setEditing(null)
      } else {
        await postExpense(business.id, patch)
        pushToast(t('expenses.expenseAdded'), { success: true })
      }
      setForm(emptyForm())
      await load()
    } catch (e) {
      setFormError(e.message === 'invalid_amount' ? t('expenses.invalidAmount') : (e.message || t('errors.tryAgain')))
    } finally { setSaving(false) }
  }

  const doReverse = async () => {
    setSaving(true)
    try {
      await reverseExpense(business.id, reverseRow)
      pushToast(t('expenses.expenseReversed'), { success: true })
      setReverseRow(null)
      await load()
    } catch (e) { pushToast(e.message || t('errors.tryAgain')) } finally { setSaving(false) }
  }

  const startEdit = (row) => {
    setEditing(row)
    setForm({ date: row.date, expenseAccountId: row.headId, payFromAccountId: row.payFromId, amount: String(row.amount), note: row.note || '' })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const FormIcon = editing ? Icon.edit : Icon.plus
  const SaveIcon = editing ? Icon.check : Icon.plus

  return (
    <div>
      <PageHeader title={t('expenses.title')} description={t('expenses.subtitle')}
        action={<a href="#/pos/accounts" className="pressable inline-flex h-11 items-center gap-2 rounded-lg bg-elevated px-4 font-semibold text-ink hover:bg-lime hover:text-limeink">
          <Icon.chart size={18} /> {t('accounts.title')}
        </a>} />

      {/* Totals — icon cards, not a text row */}
      <div className="stagger mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label={t('expenses.todayTotal')} icon={<Icon.calendar size={18} />} value={todayTotal} money />
        <StatCard label={t('expenses.monthTotal')} icon={<Icon.chart size={18} />} value={monthTotal} money />
        <StatCard label={t('expenses.entries')} icon={<Icon.receipt size={18} />} value={items.length} />
      </div>

      {/* Form — icon fields + one big lime button */}
      <div className="mb-4 rounded-2xl border border-line bg-card p-5">
        <div className="mb-3 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-lime/15 text-lime">
            <FormIcon size={20} />
          </span>
          <h2 className="text-[18px] font-semibold">{editing ? t('expenses.editExpense') : t('expenses.addExpense')}</h2>
          {editing && (
            <button type="button" onClick={() => { setEditing(null); setForm(emptyForm()) }}
              className="pressable ml-auto flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-elevated px-3 text-[13px] font-semibold text-ink2">
              <Icon.x size={15} /> {t('common.cancel')}
            </button>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <IconField label={t('expenses.date')} icon={<Icon.calendar size={17} />}>
            <TextInput type="date" value={form.date} onChange={(e) => set('date', e.target.value)} className="pl-10" />
          </IconField>
          <IconField label={t('expenses.head')} icon={<Icon.receipt size={17} />}>
            <Select value={form.expenseAccountId} onChange={(e) => set('expenseAccountId', e.target.value)} className="pl-10">
              <option value="">{t('expenses.pickHead')}</option>
              {heads.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
            </Select>
          </IconField>
          <IconField label={t('expenses.payFrom')} icon={<Icon.wallet size={17} />}>
            <Select value={form.payFromAccountId} onChange={(e) => set('payFromAccountId', e.target.value)} className="pl-10">
              <option value="">{t('expenses.pickPayFrom')}</option>
              {payFrom.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}
            </Select>
          </IconField>
          <IconField label={t('expenses.amount')} icon={<Icon.tag size={17} />}>
            <TextInput type="number" min="0" inputMode="decimal" value={form.amount} onChange={(e) => set('amount', e.target.value)} className="pl-10" />
          </IconField>
          <IconField label={t('expenses.note')} icon={<Icon.edit size={17} />}>
            <TextInput value={form.note} onChange={(e) => set('note', e.target.value)} placeholder={t('expenses.notePlaceholder')} className="pl-10" />
          </IconField>
          <Button loading={saving} icon={<SaveIcon size={18} />} onClick={save} className="h-11">
            {editing ? t('expenses.updateExpense') : t('expenses.saveExpense')}
          </Button>
        </div>
        {formError && <p className="mt-2 text-[13px] font-medium text-bad">{formError}</p>}
      </div>

      {/* Filters — icon bar, no paragraph of text */}
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-elevated text-ink2"><Icon.filter size={18} /></span>
        <Field label={t('expenses.filterHead')}>
          <Select value={filterHead} onChange={(e) => setFilterHead(e.target.value)}>
            <option value="">{t('expenses.filterHead')}</option>
            {heads.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
        </Field>
        <Field label={t('expenses.filterFrom')}><TextInput type="date" value={filterFrom} onChange={(e) => setFilterFrom(e.target.value)} /></Field>
        <Field label={t('expenses.filterTo')}><TextInput type="date" value={filterTo} onChange={(e) => setFilterTo(e.target.value)} /></Field>
        <button type="button" onClick={() => { setFilterFrom(localDateDaysAgo(29)); setFilterTo(localToday()) }}
          className="pressable h-11 cursor-pointer rounded-full bg-elevated px-4 text-[13px] font-semibold text-ink">30D</button>
        {(data?.reversedCount || 0) > 0 && (
          <button type="button" onClick={() => setShowReversed((v) => !v)}
            className={`pressable ml-auto flex h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-[13px] font-semibold ${showReversed ? 'bg-lime text-limeink' : 'bg-elevated text-ink'}`}>
            <Icon.refresh size={15} /> {showReversed ? t('expenses.hideReversed') : t('expenses.showReversed')} ({data.reversedCount})
          </button>
        )}
      </div>
      <p className="mb-3 flex items-center gap-2 text-[13px] font-semibold text-ink2">
        <Icon.receipt size={15} /> {t('expenses.entries')}: {visible.filter((i) => !i.reversed).length} · {formatMoney(visibleTotal)}
        {!showReversed && (data?.reversedCount || 0) > 0 && <span className="font-normal">· {t('expenses.reversedHidden', { n: data.reversedCount })}</span>}
      </p>

      {/* List — icon rows, big icon actions */}
      {!data && <TableSkeleton />}
      {data && visible.length === 0 && <EmptyState art="data" title={t('expenses.title')} body={t('expenses.noExpenses')} />}
      {data && visible.length > 0 && (
        <ul className="stagger space-y-2">
          {visible.map((row) => (
            <li key={`${row.id}-${row.reversed ? 'rev' : 'live'}`}
              className={`pressable flex items-center gap-3 rounded-2xl border border-line bg-card p-4 ${row.reversed ? 'opacity-55' : ''}`}>
              <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${row.reversed ? 'bg-elevated text-ink2' : 'bg-warn/15 text-warn'}`}>
                <Icon.receipt size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{row.headName} <span className="mono text-[12px] font-normal text-ink2">{row.headCode}</span></span>
                <span className="block truncate text-[13px] text-ink2">
                  {row.note || '—'} · {row.payFromName}
                </span>
              </span>
              <span className="hidden shrink-0 items-center gap-1.5 text-[13px] text-ink2 sm:flex"><Icon.calendar size={14} /> {formatDate(row.date)}</span>
              <span className="tabular w-24 shrink-0 text-right text-[17px] font-bold">{formatMoney(row.amount)}</span>
              {row.reversed ? (
                <span className="flex h-11 shrink-0 items-center rounded-full bg-elevated px-3 text-[12px] font-bold text-ink2">{t('expenses.reversed')}</span>
              ) : (
                <span className="flex shrink-0 gap-1.5">
                  <IconBtn label={t('expenses.editExpense')} onClick={() => startEdit(row)}><Icon.edit size={18} /></IconBtn>
                  <IconBtn label={t('common.delete')} onClick={() => setReverseRow(row)}><Icon.trash size={18} /></IconBtn>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Reverse (delete) confirm — never a real delete */}
      <Modal open={Boolean(reverseRow)} onClose={() => setReverseRow(null)} title={reverseRow?.headName || ''}
        footer={<><Button variant="secondary" onClick={() => setReverseRow(null)}>{t('common.cancel')}</Button><Button loading={saving} onClick={doReverse}>{t('expenses.reverseExpense')}</Button></>}>
        <p className="flex items-start gap-2 text-[14px] text-ink2"><Icon.refresh size={18} className="mt-0.5 shrink-0 text-warn" /> {t('expenses.reverseConfirm')}</p>
        {reverseRow && <p className="tabular mt-2 text-[16px] font-bold">{formatMoney(reverseRow.amount)} · {formatDate(reverseRow.date)}</p>}
      </Modal>
    </div>
  )
}
