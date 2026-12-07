// ZYAM POS v4 — shared kit for the 19-mode business hubs
// (src/pages/modes/*). Every hub page is one lazy chunk with its own
// sub-tabs; all state lives in the demo store (local-first collections in
// src/lib/demo.js) so every button does real work in demo mode.
// NOTE (real mode): these collections have no Supabase tables yet — in
// real mode they persist locally per device (offline-first). A follow-up
// adds the server tables; the pages need no rewrite for that.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { demoStore } from '../../lib/demo.js'
import { localToday } from '../../lib/dates.js'
import { StatCard } from '../../components/Card.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Drawer, Field, TextInput, Select } from '../../components/Modal.jsx'
import { EmptyState, pushToast } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { PinBlocked, usePinBlocked } from '../pos/shared.jsx'

export { formatMoney, localToday, StatusPill, EmptyState }

/** Live view of the demo store + a persist-and-rerender updater. */
export function useModeStore() {
  const [store, setStore] = useState(() => demoStore.get())
  // Re-render whenever ANY hook mutates the store (a page and its Crud
  // children each hold a snapshot — without this a Crud add never reaches
  // the parent's rows prop).
  useEffect(() => demoStore.subscribe(() => setStore(demoStore.get())), [])
  const update = useCallback((fn) => { setStore(demoStore.update(fn)) }, [])
  const add = useCallback((collection, row) => {
    const item = demoStore.add(collection, row)
    setStore(demoStore.get())
    return item
  }, [])
  return [store, update, add]
}

/** Hub page shell: icon hero + title + sub-tab pill bar (icon-led, big
 *  icon buttons — design direction 2026-12-07: less text, more icons,
 *  motion via the existing 150–250ms system, no bounce/spin/flash). */
export function ModeShell({ title, sub, icon, tabs, active, onTab, action, children }) {
  const pinBlocked = usePinBlocked()
  if (pinBlocked) return <PinBlocked message={title} />
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          {icon && (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-lime/15 text-lime">{icon}</span>
          )}
          <div>
            <h1 className="text-[20px] font-semibold text-ink sm:text-2xl">{title}</h1>
            {sub && <p className="mt-0.5 text-[14px] text-ink2">{sub}</p>}
          </div>
        </div>
        {action}
      </div>
      {tabs && tabs.length > 1 && (
        <div className="mb-4 flex flex-wrap gap-2" role="tablist">
          {tabs.map((tb) => {
            const Ico = tb.icon || Icon.grid
            const on = active === tb.id
            return (
              <button key={tb.id} type="button" role="tab" aria-selected={on} onClick={() => onTab(tb.id)}
                className={`pressable flex h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-[14px] font-semibold ${on ? 'bg-lime text-limeink' : 'border border-line bg-card text-ink hover:border-lime/60'}`}>
                <Ico size={17} /> {tb.label}
                {tb.count != null && tb.count > 0 && <span className={`tabular rounded-full px-1.5 text-[11px] font-bold ${on ? 'bg-limeink/15 text-limeink' : 'bg-lime/15 text-limetext'}`}>{tb.count}</span>}
              </button>
            )
          })}
        </div>
      )}
      {children}
    </div>
  )
}

/** Icon for a Crud table, derived from its collection name — every hub
 *  table gets a leading icon chip (design direction: less text, more icons). */
export function collectionIcon(collection) {
  const c = String(collection || '')
  if (/perfume|pf/i.test(c)) return Icon.bottle
  if (/quick|qs|qk/i.test(c)) return Icon.zap
  if (/hotel|hr|hg|hh|hf/i.test(c)) return Icon.home
  if (/gym|gm|gc|gt|gcl|gf/i.test(c)) return Icon.zap
  if (/clinic|c[pd]|crx|cb/i.test(c)) return Icon.plus
  if (/lab|l[pt]|lre|lrf/i.test(c)) return Icon.flask
  if (/dist|d[rt]|drep/i.test(c)) return Icon.truck
  if (/auto|av|at|aq|aj/i.test(c)) return Icon.car
  if (/small|s[bvsp]/i.test(c)) return Icon.box
  if (/academy|a[bp]|atst/i.test(c)) return Icon.grad
  if (/petty|online/i.test(c)) return Icon.wallet
  return Icon.box
}
export function ModeStats({ stats }) {
  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map((s) => (
        <StatCard key={s.label} label={s.label} icon={s.icon} value={s.value} money={s.money} />
      ))}
    </div>
  )
}

/**
 * Generic working table for a hub collection.
 * fields: [{ key, label, type: 'text'|'number'|'select'|'date', options?, required?, placeholder? }]
 * columns: Table columns ([{ key, label, numeric?, render? }]).
 * actions: [{ label, when?(row), onClick(row, update, add) }] — per-row buttons.
 * addLabel: label for the Add button (also the modal title).
 * defaults: extra values merged into a new row (e.g. date/status).
 * validate: (values) => error string or ''.
 */
export function Crud({ collection, rows, columns, fields, addLabel, defaults = {}, validate, actions = [], emptyTitle, emptyBody, onAdded }) {
  const [, update, add] = useModeStore()
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({})
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const openAdd = () => {
    const init = {}
    fields.forEach((f) => { init[f.key] = f.type === 'select' ? (f.options?.[0] ?? '') : '' })
    setForm(init); setError(''); setOpen(true)
  }
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return rows || []
    return (rows || []).filter((r) => JSON.stringify(r).toLowerCase().includes(q))
  }, [rows, search])
  const save = () => {
    const values = { ...defaults }
    fields.forEach((f) => {
      values[f.key] = f.type === 'number' ? Number(form[f.key] || 0) : String(form[f.key] ?? '').trim()
    })
    if (validate) {
      const err = validate(values)
      if (err) { setError(err); return }
    } else if (fields.some((f) => f.required) && fields.filter((f) => f.required).every((f) => !String(form[f.key] ?? '').trim())) {
      setError(t('common.required')); return
    }
    const item = add(collection, values)
    pushToast(t('common.saved'), { success: true })
    setOpen(false)
    if (onAdded) onAdded(item)
  }
  const remove = (row) => {
    update((s) => { s[collection] = (s[collection] || []).filter((x) => x.id !== row.id) })
    pushToast(t('common.saved'))
  }
  const RowIcon = collectionIcon(collection)
  const allColumns = [
    { key: '__icon', label: '', render: () => (
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-lime/15 text-lime"><RowIcon size={15} /></span>
    ) },
    ...columns,
    ...(actions.length ? [{ key: '__actions', label: '', render: (r) => (
      <span className="flex flex-wrap gap-1.5">
        {actions.filter((a) => !a.when || a.when(r)).map((a) => (
          <Button key={a.label} size="s" variant={a.variant || 'secondary'} className="whitespace-nowrap"
            onClick={() => a.onClick(r, update, add)}>{a.label}</Button>
        ))}
      </span>
    ) }] : []),
    { key: '__del', label: '', render: (r) => (
      <button type="button" aria-label={`${t('common.delete')} ${r.name || r.title || ''}`} onClick={() => remove(r)}
        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink2 hover:text-bad">
        <Icon.trash size={16} />
      </button>
    ) },
  ]
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative max-w-md flex-1">
          <Icon.search size={18} className="absolute top-3.5 left-3 text-ink2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('common.search')} className="h-11 w-full pl-10" aria-label={t('common.search')} />
        </div>
        <Button icon={<Icon.plus size={16} />} onClick={openAdd}>{addLabel}</Button>
      </div>
      {filtered.length === 0
        ? <EmptyState art="data" title={emptyTitle || t('common.noData')} body={emptyBody || ''} ctaLabel={addLabel} onCta={openAdd} />
        : <Table columns={allColumns} rows={filtered} />}
      <Modal open={open} onClose={() => setOpen(false)} title={addLabel}
        footer={<>
          <Button variant="secondary" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
          <Button onClick={save}>{t('common.save')}</Button>
        </>}>
        <div className="space-y-3">
          {fields.map((f) => (
            <Field key={f.key} label={f.required ? `${f.label} *` : f.label}>
              {f.type === 'select' ? (
                <Select value={form[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)}>
                  {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                </Select>
              ) : (
                <TextInput type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                  min={f.type === 'number' ? 0 : undefined}
                  value={form[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)}
                  placeholder={f.placeholder || ''} />
              )}
            </Field>
          ))}
          {error && <p className="text-[13px] font-medium text-bad" role="alert">{error}</p>}
        </div>
      </Modal>
    </div>
  )
}

/** Partial-payment collect modal: amount + method, validates against balance. */
export function CollectModal({ open, onClose, title, balance, onCollect }) {
  const [amount, setAmount] = useState(balance || 0)
  const [method, setMethod] = useState('cash')
  const [error, setError] = useState('')
  // The modal stays mounted when closed, so reset the form whenever a
  // new balance is opened (same stale-state pattern as CollectModal in
  // src/pages/school/School.jsx).
  useEffect(() => {
    if (open) { setAmount(balance || 0); setMethod('cash'); setError('') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, balance])
  if (!open) return null
  return (
    <Modal open onClose={onClose} title={title}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
        <Button onClick={() => {
          if (Number(amount) <= 0 || Number(amount) > balance) { setError(t('mx.collectOver')); return }
          onCollect(Number(amount), method)
        }}>{t('mx.collect')}</Button>
      </>}>
      <div className="space-y-3">
        <p className="text-[14px] text-ink2">{t('common.balance')}: <b className="tabular text-ink">{formatMoney(balance)}</b></p>
        <Field label={t('common.amount')}><TextInput type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label={t('common.method')}>
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            {['cash', 'card', 'easypaisa', 'jazzcash', 'raast'].map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
        </Field>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Modal>
  )
}

/** Simple add drawer (used where a table + drawer fits better than Crud). */
export function AddDrawer({ open, onClose, title, fields, values, setValue, onSave, error }) {
  return (
    <Drawer open={open} onClose={onClose} title={title}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
        <Button onClick={onSave}>{t('common.save')}</Button>
      </>}>
      <div className="space-y-3">
        {fields.map((f) => (
          <Field key={f.key} label={f.required ? `${f.label} *` : f.label}>
            {f.type === 'select' ? (
              <Select value={values[f.key] ?? ''} onChange={(e) => setValue(f.key, e.target.value)}>
                {(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
              </Select>
            ) : (
              <TextInput type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'}
                min={f.type === 'number' ? 0 : undefined}
                value={values[f.key] ?? ''} onChange={(e) => setValue(f.key, e.target.value)}
                placeholder={f.placeholder || ''} />
            )}
          </Field>
        ))}
        {error && <p className="text-[13px] font-medium text-bad" role="alert">{error}</p>}
      </div>
    </Drawer>
  )
}
