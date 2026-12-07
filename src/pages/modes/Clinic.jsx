// ZYAM POS v4 — Clinic POS (master list): patients, doctors, appointments,
// private notes, printable prescriptions, consultation billing, partial
// payments. The Appointments tab is the first real UI for the
// `appointments` feature flag — it hides when the flag is off.
import { useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, CollectModal, useModeStore, formatMoney as fm, localToday } from './shared.jsx'

export default function Clinic({ business }) {
  const [store, update] = useModeStore()
  const [tab, setTab] = useState('patients')
  const apptsOn = business?.settings?.features?.appointments !== false
  const tabs = [
    { id: 'patients', label: t('mx.clinic.patients'), icon: Icon.users },
    { id: 'doctors', label: t('mx.clinic.doctors'), icon: Icon.user },
    ...(apptsOn ? [{ id: 'appointments', label: t('mx.clinic.appointments'), icon: Icon.calendar, count: (store.clinicAppointments || []).filter((a) => a.date === localToday() && a.status === 'booked').length }] : []),
    { id: 'prescriptions', label: t('mx.clinic.prescriptions'), icon: Icon.receipt },
    { id: 'billing', label: t('mx.clinic.billing'), icon: Icon.wallet },
  ]
  const activeTab = tabs.some((x) => x.id === tab) ? tab : 'patients'
  return (
    <ModeShell title={t('mx.clinic.title')} sub={t('mx.clinic.sub')} icon={<Icon.plus size={26} />} tabs={tabs} active={activeTab} onTab={setTab}>
      <ModeStats stats={[
        { label: t('mx.clinic.patientsToday'), icon: <Icon.users size={18} />, value: (store.clinicAppointments || []).filter((a) => a.date === localToday()).length },
        { label: t('mx.clinic.doctors'), icon: <Icon.user size={18} />, value: (store.clinicDoctors || []).length },
        { label: t('mx.clinic.openBalances'), icon: <Icon.wallet size={18} />, value: (store.clinicBills || []).reduce((a, b) => a + (b.balance || 0), 0), money: true },
        { label: t('mx.clinic.prescriptionsToday'), icon: <Icon.receipt size={18} />, value: (store.clinicPrescriptions || []).filter((p) => p.date === localToday()).length },
      ]} />
      {activeTab === 'patients' && (
        <Crud collection="clinicPatients" rows={store.clinicPatients}
          columns={[
            { key: 'name', label: t('common.name') },
            { key: 'phone', label: t('common.phone') },
            { key: 'age', label: t('mx.clinic.age'), numeric: true },
            { key: 'gender', label: t('mx.clinic.gender') },
            { key: 'history', label: t('mx.clinic.history') },
            { key: 'notes', label: t('mx.clinic.notes'), render: (r) => r.notes || '—' },
          ]}
          fields={[
            { key: 'name', label: t('common.name'), required: true },
            { key: 'phone', label: t('common.phone') },
            { key: 'age', label: t('mx.clinic.age'), type: 'number' },
            { key: 'gender', label: t('mx.clinic.gender'), type: 'select', options: ['Male', 'Female', 'Other'] },
            { key: 'history', label: t('mx.clinic.history') },
            { key: 'notes', label: t('mx.clinic.notes') },
          ]}
          addLabel={t('mx.clinic.addPatient')} />
      )}
      {activeTab === 'doctors' && (
        <Crud collection="clinicDoctors" rows={store.clinicDoctors}
          columns={[
            { key: 'name', label: t('common.name') },
            { key: 'specialty', label: t('mx.clinic.specialty') },
            { key: 'fee', label: t('mx.clinic.fee'), numeric: true, render: (r) => fm(r.fee) },
            { key: 'timings', label: t('mx.clinic.timings') },
          ]}
          fields={[
            { key: 'name', label: t('common.name'), required: true },
            { key: 'specialty', label: t('mx.clinic.specialty') },
            { key: 'fee', label: t('mx.clinic.fee'), type: 'number' },
            { key: 'timings', label: t('mx.clinic.timings'), placeholder: '10:00 – 14:00' },
          ]}
          addLabel={t('mx.clinic.addDoctor')} />
      )}
      {activeTab === 'appointments' && (
        <div>
          <p className="mb-3 rounded-xl border border-line bg-card p-3 text-[13px] text-ink2">{t('mx.clinic.reminderNote')}</p>
          <Crud collection="clinicAppointments" rows={store.clinicAppointments}
            columns={[
              { key: 'patient', label: t('mx.clinic.patient') },
              { key: 'doctor', label: t('mx.clinic.doctor') },
              { key: 'date', label: t('common.date') },
              { key: 'time', label: t('mx.clinic.time') },
              { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'booked' ? 'green' : r.status === 'done' ? 'grey' : 'red'}>{r.status}</StatusPill> },
            ]}
            fields={[
              { key: 'patient', label: t('mx.clinic.patient'), required: true },
              { key: 'doctor', label: t('mx.clinic.doctor'), type: 'select', options: (store.clinicDoctors || []).map((d) => d.name) },
              { key: 'date', label: t('common.date'), type: 'date', required: true },
              { key: 'time', label: t('mx.clinic.time'), placeholder: '11:30' },
              { key: 'status', label: t('common.status'), type: 'select', options: ['booked', 'done', 'cancelled'] },
            ]}
            addLabel={t('mx.clinic.addAppointment')} defaults={{ date: localToday(), status: 'booked', reminder: 'WhatsApp 24h + 1h before' }}
            actions={[
              { label: t('mx.clinic.markDone'), when: (r) => r.status === 'booked', onClick: (r, update2) => {
                update2((s) => { const x = (s.clinicAppointments || []).find((a) => a.id === r.id); if (x) x.status = 'done' })
                pushToast(t('common.saved'), { success: true })
              } },
            ]} />
        </div>
      )}
      {activeTab === 'prescriptions' && (
        <Crud collection="clinicPrescriptions" rows={store.clinicPrescriptions}
          columns={[
            { key: 'patient', label: t('mx.clinic.patient') },
            { key: 'doctor', label: t('mx.clinic.doctor') },
            { key: 'date', label: t('common.date') },
            { key: 'medicines', label: t('mx.clinic.medicines') },
            { key: 'advice', label: t('mx.clinic.advice') },
          ]}
          fields={[
            { key: 'patient', label: t('mx.clinic.patient'), required: true },
            { key: 'doctor', label: t('mx.clinic.doctor'), type: 'select', options: (store.clinicDoctors || []).map((d) => d.name) },
            { key: 'medicines', label: t('mx.clinic.medicines'), required: true },
            { key: 'advice', label: t('mx.clinic.advice') },
          ]}
          addLabel={t('mx.clinic.addPrescription')} defaults={{ date: localToday() }}
          actions={[{ label: t('common.print'), onClick: () => window.print() }]} />
      )}
      {activeTab === 'billing' && <ClinicBilling store={store} update={update} />}
    </ModeShell>
  )
}

function ClinicBilling({ store, update }) {
  const [collect, setCollect] = useState(null)
  return (
    <div>
      <Table
        columns={[
          { key: 'patient', label: t('mx.clinic.patient') },
          { key: 'doctor', label: t('mx.clinic.doctor') },
          { key: 'date', label: t('common.date') },
          { key: 'fee', label: t('mx.clinic.fee'), numeric: true, render: (r) => fm(r.fee) },
          { key: 'paid', label: t('common.paid'), numeric: true, render: (r) => fm(r.paid) },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'paid' ? 'green' : 'amber'}>{r.status}</StatusPill> },
          { key: 'action', label: '', render: (r) => r.status !== 'paid' ? <Button size="s" onClick={() => setCollect(r)}>{t('mx.collect')}</Button> : null },
        ]}
        rows={store.clinicBills || []} />
      <CollectModal open={!!collect} onClose={() => setCollect(null)} title={`${t('mx.collect')} — ${collect?.patient || ''}`}
        balance={collect?.balance || 0}
        onCollect={(amount) => {
          update((s) => {
            const b = (s.clinicBills || []).find((x) => x.id === collect.id)
            if (b) { b.paid += amount; b.balance -= amount; if (b.balance <= 0) { b.balance = 0; b.status = 'paid' } }
          })
          setCollect(null)
          pushToast(t('common.saved'), { success: true })
        }} />
    </div>
  )
}
