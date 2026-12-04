// ZYAM POS v4 — Studio: Staff. Owner card (no edit) + staff rows with role
// chips, permission tags, Edit / Switch off, + Add staff dialog with role
// toggle, 4-digit PIN and permission toggles.
import { useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty } from '../../components/phx.jsx'
import { Seg, SwitchRow, useForm } from './studio-shared.jsx'

const PERMS = ['orders', 'take-payments', 'discounts', 'change-prices', 'refunds', 'reports']
const PERM_LABEL = {
  orders: 'phx.staff.permOrders',
  'take-payments': 'phx.staff.permPayments',
  discounts: 'phx.staff.permDiscounts',
  'change-prices': 'phx.staff.permPrices',
  refunds: 'phx.staff.permRefunds',
  reports: 'phx.staff.permReports',
}
const ROLE_LABEL = { owner: 'phx.staff.owner', manager: 'phx.staff.manager', cashier: 'phx.staff.helper', helper: 'phx.staff.helper' }

export default function StaffStudio() {
  const { store, add, update } = usePhxStore()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const form = useForm({ name: '', username: '', role: 'helper', pin: '', perms: ['orders', 'take-payments'] })
  const owner = store.staff.find((s) => s.role === 'owner')
  const others = store.staff.filter((s) => s.role !== 'owner')

  const openAdd = () => { setEditing(null); form.reset(); setOpen(true) }
  const openEdit = (s) => {
    setEditing(s)
    form.setForm({ name: s.name, username: s.username, role: s.role === 'manager' ? 'manager' : 'helper', pin: s.pin || '', perms: s.permissions || [] })
    setOpen(true)
  }
  const togglePerm = (p) => form.set('perms', form.form.perms.includes(p) ? form.form.perms.filter((x) => x !== p) : [...form.form.perms, p])
  const save = () => {
    if (!form.form.name.trim() || !form.form.username.trim() || !/^\d{4}$/.test(form.form.pin || '')) { pushToast(t('phx.studio.fillRequired')); return }
    const row = {
      name: form.form.name.trim(), username: form.form.username.trim().replace(/\s+/g, ''),
      role: form.form.role === 'manager' ? 'manager' : 'helper', pin: form.form.pin,
      permissions: form.form.perms, active: true, salaryMonthly: 30000, lastSignedIn: null,
    }
    if (editing) { update('staff', editing.id, row); pushToast(t('phx.staff.updated'), { success: true }) }
    else { add('staff', row); pushToast(t('phx.staff.added'), { success: true }) }
    setOpen(false); setEditing(null)
  }
  const toggleActive = (s) => {
    update('staff', s.id, { active: !s.active })
    pushToast(s.active ? t('phx.staff.switchedOff') : t('phx.staff.switchedOn'), { success: true })
  }

  return (
    <div>
      <PhxPageHead title={t('phx.nav.staff')} subtitle={t('phx.staff.subtitle')} icon={Icon.user}
        actions={<Button icon={<Icon.plus size={16} />} onClick={openAdd}>{t('phx.staff.addStaff')}</Button>} />
      <div className="stagger grid gap-3 sm:grid-cols-2">
        {owner && (
          <PhxCard title={owner.name} subtitle={owner.username}>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone="lime">{t('phx.staff.owner')}</StatusPill>
              <span className="text-[13px] text-ink2">{t('phx.staff.everything')}</span>
            </div>
          </PhxCard>
        )}
        {others.map((s) => (
          <PhxCard key={s.id} title={s.name} subtitle={`@${s.username}`}
            actions={<StatusPill tone={s.active ? 'green' : 'grey'}>{s.active ? t('phx.staff.active') : t('phx.staff.off')}</StatusPill>}>
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill tone={s.role === 'manager' ? 'blue' : 'grey'}>{t(ROLE_LABEL[s.role] || 'phx.staff.helper')}</StatusPill>
              {(s.permissions || []).map((p) => <span key={p} className="rounded-full bg-elevated px-2.5 py-1 text-[11px] font-semibold text-ink2">{t(PERM_LABEL[p] || 'phx.staff.permOrders')}</span>)}
            </div>
            <p className="mt-2 text-[12px] text-ink2">{t('phx.staff.lastSignedIn')}: {s.lastSignedIn ? s.lastSignedIn.replace('T', ' ') : t('phx.staff.never')}</p>
            <div className="mt-3 flex gap-2">
              <Button variant="secondary" size="s" icon={<Icon.edit size={13} />} onClick={() => openEdit(s)}>{t('phx.staff.edit')}</Button>
              <Button variant="secondary" size="s" onClick={() => toggleActive(s)}>{s.active ? t('phx.staff.switchOff') : t('phx.staff.switchOn')}</Button>
            </div>
          </PhxCard>
        ))}
      </div>
      {others.length === 0 && (
        <div className="mt-4"><PhxEmpty kind="customers" title={t('phx.staff.addStaff')} body="" ctaLabel={t('phx.staff.addStaff')} onCta={openAdd} /></div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={editing ? t('phx.staff.edit') : t('phx.staff.addStaff')}
        footer={<>
          <Button variant="secondary" onClick={() => setOpen(false)}>{t('phx.studio.back')}</Button>
          <Button onClick={save}>{t('phx.staff.saveStaff')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.staff.name')}><TextInput placeholder={t('phx.staff.namePh')} value={form.form.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
          <Field label={t('phx.staff.username')} hint={t('phx.staff.usernameNote')}><TextInput placeholder={t('phx.staff.usernamePh')} value={form.form.username} onChange={(e) => form.set('username', e.target.value)} /></Field>
          <Seg options={[{ id: 'helper', label: t('phx.staff.helper') }, { id: 'manager', label: t('phx.staff.manager') }]} value={form.form.role} onChange={(v) => form.set('role', v)} label="Role" />
          <Field label={t('phx.staff.pin')} hint={t('phx.staff.pinNote')}><TextInput inputMode="numeric" maxLength={4} placeholder={t('phx.staff.pinPh')} value={form.form.pin} onChange={(e) => form.set('pin', e.target.value.replace(/\D/g, '').slice(0, 4))} /></Field>
          <div>
            <p className="mb-2 text-[13px] font-medium text-ink2">{t('phx.staff.canDo')}</p>
            <div className="space-y-2">
              {PERMS.map((p) => (
                <SwitchRow key={p} label={t(PERM_LABEL[p])} checked={form.form.perms.includes(p)} onChange={() => togglePerm(p)} />
              ))}
            </div>
          </div>
        </div>
      </Modal>
    </div>
  )
}
