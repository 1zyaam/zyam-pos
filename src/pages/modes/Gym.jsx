// ZYAM POS v4 — Gym POS (master list): membership plans, fees, renewals,
// check-in, freezes, member cards, trainers, classes, bookings.
import { useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Field, TextInput } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, useModeStore, formatMoney as fm, localToday } from './shared.jsx'
import { addDays } from '../../lib/dates.js'

export default function Gym() {
  const [store, update, add] = useModeStore()
  const [tab, setTab] = useState('members')
  const active = (store.gymMembers || []).filter((m) => m.status === 'active').length
  const tabs = [
    { id: 'members', label: t('mx.gym.members'), icon: Icon.users, count: active },
    { id: 'plans', label: t('mx.gym.plans'), icon: Icon.tag },
    { id: 'checkin', label: t('mx.gym.checkin'), icon: Icon.check },
    { id: 'freezes', label: t('mx.gym.freezes'), icon: Icon.clock, count: (store.gymFreezes || []).filter((f) => f.status === 'active').length },
    { id: 'trainers', label: t('mx.gym.trainers'), icon: Icon.user },
    { id: 'classes', label: t('mx.gym.classes'), icon: Icon.calendar },
  ]
  return (
    <ModeShell title={t('mx.gym.title')} sub={t('mx.gym.sub')} icon={<Icon.zap size={26} />} tabs={tabs} active={tab} onTab={setTab}>
      <ModeStats stats={[
        { label: t('mx.gym.activeMembers'), icon: <Icon.users size={18} />, value: active },
        { label: t('mx.gym.expired'), icon: <Icon.alert size={18} />, value: (store.gymMembers || []).filter((m) => m.status === 'expired').length },
        { label: t('mx.gym.checkinsToday'), icon: <Icon.check size={18} />, value: (store.gymCheckins || []).filter((c) => String(c.time || '').slice(0, 10) === localToday()).length },
        { label: t('mx.gym.feeDue'), icon: <Icon.wallet size={18} />, value: (store.gymMembers || []).filter((m) => m.status === 'expired').reduce((a, m) => a + (m.fee || 0), 0), money: true },
      ]} />
      {tab === 'members' && <MembersTab store={store} update={update} />}
      {tab === 'plans' && (
        <Crud collection="gymPlans" rows={store.gymPlans}
          columns={[
            { key: 'name', label: t('mx.gym.planName') },
            { key: 'duration', label: t('mx.gym.duration') },
            { key: 'fee', label: t('mx.gym.fee'), numeric: true, render: (r) => fm(r.fee) },
          ]}
          fields={[
            { key: 'name', label: t('mx.gym.planName'), required: true },
            { key: 'duration', label: t('mx.gym.duration'), required: true, placeholder: '1 month' },
            { key: 'fee', label: t('mx.gym.fee'), type: 'number', required: true },
          ]}
          addLabel={t('mx.gym.addPlan')} />
      )}
      {tab === 'checkin' && <CheckinTab store={store} update={update} add={add} />}
      {tab === 'freezes' && (
        <Crud collection="gymFreezes" rows={store.gymFreezes}
          columns={[
            { key: 'member', label: t('mx.gym.member') },
            { key: 'from', label: t('mx.gym.from') },
            { key: 'to', label: t('mx.gym.to') },
            { key: 'reason', label: t('mx.gym.reason') },
            { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'active' ? 'amber' : 'green'}>{r.status}</StatusPill> },
          ]}
          fields={[
            { key: 'member', label: t('mx.gym.member'), required: true },
            { key: 'from', label: t('mx.gym.from'), type: 'date', required: true },
            { key: 'to', label: t('mx.gym.to'), type: 'date', required: true },
            { key: 'reason', label: t('mx.gym.reason') },
          ]}
          addLabel={t('mx.gym.addFreeze')} defaults={{ status: 'active' }}
          actions={[{ label: t('mx.gym.unfreeze'), when: (r) => r.status === 'active', onClick: (r, update2) => {
            update2((s) => {
              const x = (s.gymFreezes || []).find((f) => f.id === r.id); if (x) x.status = 'ended'
              const m = (s.gymMembers || []).find((mm) => mm.name === r.member); if (m) m.status = 'active'
            })
            pushToast(t('common.saved'), { success: true })
          } }]} />
      )}
      {tab === 'trainers' && (
        <Crud collection="gymTrainers" rows={store.gymTrainers}
          columns={[
            { key: 'name', label: t('common.name') },
            { key: 'specialty', label: t('mx.gym.specialty') },
            { key: 'phone', label: t('common.phone') },
            { key: 'salary', label: t('mx.gym.salary'), numeric: true, render: (r) => fm(r.salary) },
          ]}
          fields={[
            { key: 'name', label: t('common.name'), required: true },
            { key: 'specialty', label: t('mx.gym.specialty') },
            { key: 'phone', label: t('common.phone') },
            { key: 'salary', label: t('mx.gym.salary'), type: 'number' },
          ]}
          addLabel={t('mx.gym.addTrainer')} />
      )}
      {tab === 'classes' && (
        <Crud collection="gymClasses" rows={store.gymClasses}
          columns={[
            { key: 'name', label: t('mx.gym.className') },
            { key: 'trainer', label: t('mx.gym.trainer') },
            { key: 'time', label: t('mx.gym.time') },
            { key: 'days', label: t('mx.gym.days') },
            { key: 'booked', label: t('mx.gym.booked'), numeric: true, render: (r) => `${r.booked}/${r.capacity}` },
          ]}
          fields={[
            { key: 'name', label: t('mx.gym.className'), required: true },
            { key: 'trainer', label: t('mx.gym.trainer') },
            { key: 'time', label: t('mx.gym.time'), placeholder: '07:00 – 08:00' },
            { key: 'days', label: t('mx.gym.days'), placeholder: 'Mon–Sat' },
            { key: 'capacity', label: t('mx.gym.capacity'), type: 'number' },
          ]}
          addLabel={t('mx.gym.addClass')} defaults={{ booked: 0 }}
          actions={[{ label: t('mx.gym.book'), when: (r) => (r.booked || 0) < (r.capacity || 0), onClick: (r, update2) => {
            update2((s) => { const x = (s.gymClasses || []).find((c) => c.id === r.id); if (x) x.booked = (x.booked || 0) + 1 })
            pushToast(t('mx.gym.booked'), { success: true })
          } }]} />
      )}
    </ModeShell>
  )
}

function MembersTab({ store, update }) {
  return (
    <Crud collection="gymMembers" rows={store.gymMembers}
      columns={[
        { key: 'name', label: t('common.name') },
        { key: 'phone', label: t('common.phone') },
        { key: 'plan', label: t('mx.gym.plan') },
        { key: 'cardNo', label: t('mx.gym.cardNo') },
        { key: 'validTill', label: t('mx.gym.validTill') },
        { key: 'fee', label: t('mx.gym.fee'), numeric: true, render: (r) => fm(r.fee) },
        { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'active' ? 'green' : r.status === 'frozen' ? 'amber' : 'red'}>{r.status}</StatusPill> },
      ]}
      fields={[
        { key: 'name', label: t('common.name'), required: true },
        { key: 'phone', label: t('common.phone') },
        { key: 'plan', label: t('mx.gym.plan'), type: 'select', options: ['Monthly', 'Quarterly', 'Annual'] },
        { key: 'fee', label: t('mx.gym.fee'), type: 'number' },
        { key: 'validTill', label: t('mx.gym.validTill'), type: 'date' },
        { key: 'status', label: t('common.status'), type: 'select', options: ['active', 'expired', 'frozen'] },
      ]}
      addLabel={t('mx.gym.addMember')}
      defaults={{ joined: localToday(), cardNo: `GYM-${1000 + (store.gymMembers || []).length + 1}` }}
      actions={[
        { label: t('mx.gym.renew'), when: (r) => r.status !== 'active', onClick: (r, update2) => {
          update2((s) => {
            const m = (s.gymMembers || []).find((x) => x.id === r.id)
            if (m) { m.status = 'active'; m.validTill = addDays(m.validTill && m.validTill > localToday() ? m.validTill : localToday(), 30) }
          })
          pushToast(t('mx.gym.renewed'), { success: true })
        } },
        { label: t('mx.gym.printCard'), onClick: () => window.print() },
      ]} />
  )
}

function CheckinTab({ store, update, add }) {
  const [cardNo, setCardNo] = useState('')
  const [msg, setMsg] = useState('')
  const checkIn = () => {
    const m = (store.gymMembers || []).find((x) => (x.cardNo || '').toLowerCase() === cardNo.trim().toLowerCase() || (x.phone || '').replace(/\s/g, '') === cardNo.trim().replace(/\s/g, ''))
    if (!m) { setMsg(t('mx.gym.notFound')); return }
    if (m.status === 'frozen') { setMsg(t('mx.gym.frozenMsg', { name: m.name })); return }
    if (m.status === 'expired' || (m.validTill && m.validTill < localToday())) { setMsg(t('mx.gym.expiredMsg', { name: m.name })); return }
    add('gymCheckins', { member: m.name, cardNo: m.cardNo, time: new Date().toISOString() })
    setMsg(t('mx.gym.welcome', { name: m.name }))
    setCardNo('')
  }
  const today = (store.gymCheckins || []).filter((c) => String(c.time || '').slice(0, 10) === localToday())
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('mx.gym.checkin')}</h3>
        <p className="mt-1 text-[13px] text-ink2">{t('mx.gym.checkinNote')}</p>
        <div className="mt-4 flex gap-2">
          <TextInput value={cardNo} onChange={(e) => setCardNo(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') checkIn() }} placeholder={t('mx.gym.cardPh')} className="flex-1" />
          <Button onClick={checkIn}>{t('mx.gym.checkin')}</Button>
        </div>
        {msg && <p className="mt-3 rounded-xl bg-lime/10 border border-lime/30 p-3 text-[14px] font-medium text-limetext">{msg}</p>}
      </div>
      <div className="rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('mx.gym.checkinsToday')}</h3>
        {today.length === 0 && <p className="mt-2 text-[14px] text-ink2">{t('common.noData')}</p>}
        {today.map((c) => (
          <div key={c.id} className="mt-2 flex items-center justify-between text-[14px]">
            <span>{c.member} · <span className="mono">{c.cardNo}</span></span>
            <span className="tabular text-ink2">{String(c.time || '').slice(11, 16)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
