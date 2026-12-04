// ZYAM POS v4 — Admin Staff (Builder A3). Route: #/pos/phx/admin-staff
// Team accounts: username + 4-digit PIN sign-in, role-based permissions.
// A switched-off permission does NOT hide the button — the POS shows it and
// asks a manager for their PIN, and the attempt lands in the audit trail.
// WATCH = a way money can leave the till. Reads/writes the phoenix store only.
import { useMemo, useState } from 'react'
import { t, formatDate, formatTime } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard } from '../../components/phx.jsx'

const ALL_PERMS = [
  'take-orders', 'accept-online',
  'record-expenses', 'take-payment', 'open-drawer', 'settle-rider-cash',
  'give-discount', 'change-prices', 'remove-item', 'delete-bill', 'refund', 'reprint-receipt',
  'small-business-desk', 'see-reports', 'manage-staff',
]
const WATCH_PERMS = new Set(['open-drawer', 'settle-rider-cash', 'give-discount', 'change-prices', 'remove-item', 'delete-bill', 'refund', 'reprint-receipt', 'manage-staff'])
const PERM_LABEL = {
  'take-orders': 'phx.staffAdmin.permTakeOrders',
  'accept-online': 'phx.staffAdmin.permAcceptOnline',
  'record-expenses': 'phx.staffAdmin.permRecordExpenses',
  'take-payment': 'phx.staffAdmin.permTakePayment',
  'open-drawer': 'phx.staffAdmin.permOpenDrawer',
  'settle-rider-cash': 'phx.staffAdmin.permSettleRiderCash',
  'give-discount': 'phx.staffAdmin.permGiveDiscount',
  'change-prices': 'phx.staffAdmin.permChangePrices',
  'remove-item': 'phx.staffAdmin.permRemoveItem',
  'delete-bill': 'phx.staffAdmin.permDeleteBill',
  refund: 'phx.staffAdmin.permRefund',
  'reprint-receipt': 'phx.staffAdmin.permReprintReceipt',
  'small-business-desk': 'phx.staffAdmin.permSmallBusinessDesk',
  'see-reports': 'phx.staffAdmin.permSeeReports',
  'manage-staff': 'phx.staffAdmin.permManageStaff',
}
const PERM_GROUPS = [
  { id: 'orders', label: 'phx.staffAdmin.groupOrders', perms: ['take-orders', 'accept-online'] },
  { id: 'money', label: 'phx.staffAdmin.groupMoney', perms: ['record-expenses', 'take-payment', 'open-drawer', 'settle-rider-cash'] },
  { id: 'corrections', label: 'phx.staffAdmin.groupCorrections', perms: ['give-discount', 'change-prices', 'remove-item', 'delete-bill', 'refund', 'reprint-receipt'] },
  { id: 'backoffice', label: 'phx.staffAdmin.groupBackOffice', perms: ['small-business-desk', 'see-reports', 'manage-staff'] },
]
// Seed rows store short legacy permission codes; expand them to the full list.
const LEGACY_MAP = {
  orders: ['take-orders', 'accept-online'],
  'take-payments': ['take-payment', 'settle-rider-cash', 'open-drawer', 'record-expenses', 'reprint-receipt', 'small-business-desk'],
  discounts: ['give-discount'],
  reports: ['see-reports'],
  'manage-staff': ['manage-staff'],
}
function expandPerms(member) {
  if (!member.permissions) return []
  if (member.permissions.includes('all')) return [...ALL_PERMS]
  const out = new Set()
  member.permissions.forEach((p) => {
    if (ALL_PERMS.includes(p)) out.add(p)
    else (LEGACY_MAP[p] || []).forEach((x) => out.add(x))
  })
  return [...out]
}
const ROLE_DEFAULTS = {
  cashier: ['take-orders', 'accept-online', 'record-expenses', 'take-payment', 'open-drawer', 'settle-rider-cash', 'reprint-receipt', 'small-business-desk'],
  manager: [...ALL_PERMS],
  helper: ['take-orders'],
}
function roleLabel(role) {
  if (role === 'owner') return t('phx.staffAdmin.roleOwner')
  if (role === 'manager') return t('phx.staffAdmin.roleManager')
  if (role === 'helper') return t('phx.staffAdmin.roleHelper')
  return t('phx.staffAdmin.roleCashier')
}

export default function StaffAdmin() {
  const { list, add, update } = usePhxStore()
  const staff = list('staff')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [form, setForm] = useState({ name: '', username: '', role: 'cashier', pin: '', perms: ROLE_DEFAULTS.cashier })
  const [error, setError] = useState('')

  const activeStaff = useMemo(() => staff.filter((s) => s.active && s.role !== 'owner'), [staff])
  const accountsUsed = useMemo(() => staff.filter((s) => s.active).length, [staff])

  const openAdd = () => {
    setEditing(null)
    setForm({ name: '', username: '', role: 'cashier', pin: '', perms: ROLE_DEFAULTS.cashier })
    setError('')
    setDialogOpen(true)
  }
  const openEdit = (member) => {
    setEditing(member)
    setForm({ name: member.name, username: member.username, role: member.role === 'owner' ? 'manager' : member.role, pin: member.pin || '', perms: expandPerms(member) })
    setError('')
    setDialogOpen(true)
  }
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const togglePerm = (key) => setForm((f) => ({ ...f, perms: f.perms.includes(key) ? f.perms.filter((p) => p !== key) : [...f.perms, key] }))

  const save = () => {
    const name = form.name.trim()
    const username = form.username.trim()
    if (!name) { setError(t('phx.staffAdmin.nameRequired')); return }
    if (!username) { setError(t('phx.staffAdmin.usernameRequired')); return }
    if (/\s/.test(username)) { setError(t('phx.staffAdmin.usernameInvalid')); return }
    if (!/^\d{4}$/.test(form.pin)) { setError(t('phx.staffAdmin.pinInvalid')); return }
    if (editing) {
      update('staff', editing.id, { name, username, role: form.role, pin: form.pin, permissions: form.perms })
      pushToast(t('phx.staffAdmin.staffUpdated'), { success: true })
    } else {
      add('staff', { name, username, role: form.role, pin: form.pin, active: true, permissions: form.perms, lastSignedIn: null, salaryMonthly: 0 })
      pushToast(t('phx.staffAdmin.staffAdded'), { success: true })
    }
    setDialogOpen(false)
  }

  const toggleActive = (member) => {
    update('staff', member.id, { active: !member.active })
    pushToast(member.active ? t('phx.staffAdmin.staffOff') : t('phx.staffAdmin.staffOn'), { success: true })
  }

  const columns = [
    { key: 'name', label: t('phx.staffAdmin.name'), render: (r) => (
      <div><div className="font-semibold text-ink">{r.name}</div><div className="text-[12px] text-ink2">@{r.username}</div></div>
    ) },
    { key: 'role', label: t('phx.staffAdmin.role'), render: (r) => (
      <span className="inline-flex items-center gap-1.5"><Icon.user size={14} />{roleLabel(r.role)}{r.role === 'owner' && <StatusPill tone="lime">{t('phx.staffAdmin.owner')}</StatusPill>}</span>
    ) },
    { key: 'canDo', label: t('phx.staffAdmin.canDo'), render: (r) => {
      const perms = expandPerms(r)
      const text = perms.map((p) => t(PERM_LABEL[p])).join(', ')
      return <span className="block max-w-[320px] truncate text-ink2" title={text}>{text}</span>
    } },
    { key: 'lastSignedIn', label: t('phx.staffAdmin.lastSignedIn'), render: (r) => (
      r.lastSignedIn ? <span className="whitespace-nowrap">{formatDate(r.lastSignedIn)} · {formatTime(r.lastSignedIn)}</span> : <span className="text-ink2">{t('phx.staffAdmin.never')}</span>
    ) },
    { key: 'status', label: t('phx.staffAdmin.status'), render: (r) => (
      <StatusPill tone={r.active ? 'green' : 'grey'}>{r.active ? t('phx.staffAdmin.active') : t('phx.staffAdmin.off')}</StatusPill>
    ) },
    { key: 'actions', label: '', render: (r) => (
      r.role === 'owner' ? <span className="text-[12px] text-ink2">{t('phx.staffAdmin.everything')}</span> : (
        <span className="flex gap-2">
          <Button variant="secondary" size="s" className="pressable" onClick={() => toggleActive(r)}>{r.active ? t('phx.staffAdmin.turnOff') : t('phx.staffAdmin.turnOn')}</Button>
          <Button variant="secondary" size="s" className="pressable" icon={<Icon.edit size={14} />} onClick={() => openEdit(r)}>{t('phx.staffAdmin.edit')}</Button>
        </span>
      )
    ) },
  ]

  return (
    <div>
      <PhxPageHead
        title={t('phx.staffAdmin.title')}
        subtitle={t('phx.staffAdmin.headerLine', { active: activeStaff.length, used: accountsUsed })}
        icon={Icon.users}
        actions={<Button className="pressable" icon={<Icon.plus size={16} />} onClick={openAdd}>{t('phx.staffAdmin.addStaff')}</Button>}
      />
      <p className="mb-5 text-[14px] text-ink2">{t('phx.staffAdmin.signInNote')}</p>

      <div className="stagger mb-5 grid gap-4">
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4">
          <span className="icon-anim flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-amber-600"><Icon.alert size={18} /></span>
          <div>
            <p className="font-semibold text-ink">{t('phx.staffAdmin.watchNoteTitle')}</p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-ink2">{t('phx.staffAdmin.watchNote')}</p>
          </div>
        </div>
      </div>

      <PhxCard>
        {staff.length === 0 ? (
          <div className="py-6 text-center">
            <p className="font-semibold text-ink">{t('phx.staffAdmin.noStaff')}</p>
            <p className="mt-1 text-[13px] text-ink2">{t('phx.staffAdmin.noStaffBody')}</p>
            <Button className="pressable mt-4" icon={<Icon.plus size={16} />} onClick={openAdd}>{t('phx.staffAdmin.addStaff')}</Button>
          </div>
        ) : (
          <Table columns={columns} rows={staff} emptyText={t('phx.staffAdmin.noStaff')} />
        )}
      </PhxCard>

      <Modal open={dialogOpen} onClose={() => setDialogOpen(false)} title={editing ? t('phx.staffAdmin.editStaff') : t('phx.staffAdmin.addStaff')}
        footer={<>
          <Button variant="secondary" className="pressable" onClick={() => setDialogOpen(false)}>{t('common.cancel')}</Button>
          <Button className="pressable" icon={<Icon.check size={16} />} onClick={save}>{t('phx.staffAdmin.saveStaff')}</Button>
        </>}>
        <div className="space-y-4">
          <Field label={`${t('phx.staffAdmin.name')} *`}>
            <TextInput value={form.name} onChange={(e) => set('name', e.target.value)} placeholder={t('phx.staffAdmin.name')} />
          </Field>
          <Field label={`${t('phx.staffAdmin.username')} *`} hint={t('phx.staffAdmin.usernameHint')}>
            <TextInput value={form.username} onChange={(e) => set('username', e.target.value.replace(/\s/g, ''))} placeholder="wajid" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('phx.staffAdmin.role')}>
              <Select value={form.role} onChange={(e) => { const role = e.target.value; setForm((f) => ({ ...f, role, perms: editing ? f.perms : (ROLE_DEFAULTS[role] || []) })) }}>
                <option value="cashier">{t('phx.staffAdmin.roleCashier')}</option>
                <option value="manager">{t('phx.staffAdmin.roleManager')}</option>
                <option value="helper">{t('phx.staffAdmin.roleHelper')}</option>
              </Select>
            </Field>
            <Field label={t('phx.staffAdmin.pin')} hint={t('phx.staffAdmin.pinHint')}>
              <TextInput value={form.pin} inputMode="numeric" maxLength={4} onChange={(e) => set('pin', e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="1234" />
            </Field>
          </div>
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink2">{t('phx.staffAdmin.permissions')}</p>
            <div className="space-y-3">
              {PERM_GROUPS.map((group) => {
                const checked = group.perms.filter((p) => form.perms.includes(p)).length
                return (
                  <div key={group.id} className="rounded-xl border border-line bg-elevated/50 p-3">
                    <p className="mb-2 text-[12px] font-bold tracking-wide text-ink2 uppercase">{t(group.label)} · {t('phx.staffAdmin.countOf', { checked, total: group.perms.length })}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {group.perms.map((key) => (
                        <label key={key} className="pressable flex cursor-pointer items-center gap-2 rounded-lg bg-card px-2.5 py-2 text-[13px] font-medium">
                          <input type="checkbox" checked={form.perms.includes(key)} onChange={() => togglePerm(key)} className="h-4 w-4 accent-lime" />
                          <span className="flex-1">{t(PERM_LABEL[key])}</span>
                          {WATCH_PERMS.has(key) && <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-600">{t('phx.staffAdmin.watch')}</span>}
                        </label>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
          {error && <p className="rounded-lg bg-bad/10 px-3 py-2 text-[13px] font-semibold text-bad">{error}</p>}
        </div>
      </Modal>
    </div>
  )
}
