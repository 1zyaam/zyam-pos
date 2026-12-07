// ZYAM POS v4 — Laboratory mode (master list): patient registration, test
// catalog (blood, urine, X-ray, ultrasound), test booking + sample
// collection, printable/PDF test reports, doctor referral + commission,
// home sample collection, WhatsApp/SMS report delivery, test-wise pricing
// + packages, partial payments, reagent stock + expiry.
// Report status: Collected → Processing → Ready.
import { useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, CollectModal, useModeStore, formatMoney as fm, localToday } from './shared.jsx'

const REPORT_NEXT = { collected: 'processing', processing: 'ready' }
const REPORT_TONE = { collected: 'amber', processing: 'amber', ready: 'green' }

export default function Laboratory() {
  const [store, update, add] = useModeStore()
  const [tab, setTab] = useState('bookings')
  const tabs = [
    { id: 'bookings', label: t('mx.lab.bookings'), icon: Icon.flask, count: (store.labBookings || []).filter((b) => b.status !== 'ready').length },
    { id: 'reports', label: t('mx.lab.reports'), icon: Icon.receipt, count: (store.labReports || []).filter((r) => r.status !== 'ready').length },
    { id: 'catalog', label: t('mx.lab.catalog'), icon: Icon.book },
    { id: 'packages', label: t('mx.lab.packages'), icon: Icon.tag },
    { id: 'patients', label: t('mx.lab.patients'), icon: Icon.users },
    { id: 'referrals', label: t('mx.lab.referrals'), icon: Icon.user },
    { id: 'reagents', label: t('mx.lab.reagents'), icon: Icon.box },
  ]
  return (
    <ModeShell title={t('mx.lab.title')} sub={t('mx.lab.sub')} icon={<Icon.flask size={26} />} tabs={tabs} active={tab} onTab={setTab}>
      <ModeStats stats={[
        { label: t('mx.lab.bookingsToday'), icon: <Icon.flask size={18} />, value: (store.labBookings || []).filter((b) => b.date === localToday()).length },
        { label: t('mx.lab.reportsReady'), icon: <Icon.check size={18} />, value: (store.labReports || []).filter((r) => r.status === 'ready').length },
        { label: t('mx.lab.openBalances'), icon: <Icon.wallet size={18} />, value: (store.labBookings || []).reduce((a, b) => a + (b.balance || 0), 0), money: true },
        { label: t('mx.lab.reagentsLow'), icon: <Icon.alert size={18} />, value: (store.labReagents || []).filter((r) => (r.stock || 0) <= 5 || (r.expiry || '') < localToday()).length },
      ]} />
      {tab === 'bookings' && <BookingsTab store={store} update={update} add={add} />}
      {tab === 'reports' && <ReportsTab store={store} update={update} />}
      {tab === 'catalog' && (
        <Crud collection="labTests" rows={store.labTests}
          columns={[
            { key: 'name', label: t('mx.lab.testName') },
            { key: 'category', label: t('mx.lab.category') },
            { key: 'sample', label: t('mx.lab.sample') },
            { key: 'price', label: t('mx.lab.price'), numeric: true, render: (r) => fm(r.price) },
          ]}
          fields={[
            { key: 'name', label: t('mx.lab.testName'), required: true },
            { key: 'category', label: t('mx.lab.category'), type: 'select', options: ['Blood', 'Urine', 'X-Ray', 'Ultrasound'] },
            { key: 'sample', label: t('mx.lab.sample'), type: 'select', options: ['Blood', 'Urine', '—'] },
            { key: 'price', label: t('mx.lab.price'), type: 'number', required: true },
          ]}
          addLabel={t('mx.lab.addTest')} />
      )}
      {tab === 'packages' && (
        <Crud collection="labPackages" rows={store.labPackages}
          columns={[
            { key: 'name', label: t('mx.lab.packageName') },
            { key: 'tests', label: t('mx.lab.tests'), render: (r) => (r.tests || []).join(', ') },
            { key: 'price', label: t('mx.lab.price'), numeric: true, render: (r) => fm(r.price) },
          ]}
          fields={[
            { key: 'name', label: t('mx.lab.packageName'), required: true },
            { key: 'tests', label: t('mx.lab.tests'), placeholder: 'CBC, Blood Sugar' },
            { key: 'price', label: t('mx.lab.price'), type: 'number', required: true },
          ]}
          addLabel={t('mx.lab.addPackage')} />
      )}
      {tab === 'patients' && (
        <Crud collection="labPatients" rows={store.labPatients}
          columns={[
            { key: 'name', label: t('common.name') },
            { key: 'phone', label: t('common.phone') },
            { key: 'age', label: t('mx.lab.age'), numeric: true },
            { key: 'gender', label: t('mx.lab.gender') },
          ]}
          fields={[
            { key: 'name', label: t('common.name'), required: true },
            { key: 'phone', label: t('common.phone') },
            { key: 'age', label: t('mx.lab.age'), type: 'number' },
            { key: 'gender', label: t('mx.lab.gender'), type: 'select', options: ['Male', 'Female', 'Other'] },
          ]}
          addLabel={t('mx.lab.addPatient')} />
      )}
      {tab === 'referrals' && (
        <Crud collection="labReferrals" rows={store.labReferrals}
          columns={[
            { key: 'doctor', label: t('mx.lab.doctor') },
            { key: 'month', label: t('mx.lab.month') },
            { key: 'referrals', label: t('mx.lab.referralsCount'), numeric: true },
            { key: 'commissionRate', label: t('mx.lab.commissionRate'), numeric: true, render: (r) => `${r.commissionRate}%` },
            { key: 'commission', label: t('mx.lab.commission'), numeric: true, render: (r) => fm(r.commission) },
            { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'paid' ? 'green' : 'amber'}>{r.status}</StatusPill> },
          ]}
          fields={[
            { key: 'doctor', label: t('mx.lab.doctor'), required: true },
            { key: 'month', label: t('mx.lab.month') },
            { key: 'referrals', label: t('mx.lab.referralsCount'), type: 'number' },
            { key: 'commissionRate', label: t('mx.lab.commissionRate'), type: 'number' },
            { key: 'commission', label: t('mx.lab.commission'), type: 'number' },
          ]}
          addLabel={t('mx.lab.addReferral')} defaults={{ status: 'unpaid', month: 'December 2026' }}
          actions={[{ label: t('mx.lab.markPaid'), when: (r) => r.status !== 'paid', onClick: (r, update2) => {
            update2((s) => { const x = (s.labReferrals || []).find((v) => v.id === r.id); if (x) x.status = 'paid' })
            pushToast(t('common.saved'), { success: true })
          } }]} />
      )}
      {tab === 'reagents' && (
        <Crud collection="labReagents" rows={store.labReagents}
          columns={[
            { key: 'name', label: t('mx.lab.reagent') },
            { key: 'stock', label: t('mx.lab.stock'), numeric: true, render: (r) => <b className={(r.stock || 0) <= 5 ? 'text-bad' : ''}>{r.stock}</b> },
            { key: 'expiry', label: t('mx.lab.expiry'), render: (r) => <span className={(r.expiry || '') < localToday() ? 'font-bold text-bad' : ''}>{r.expiry}</span> },
          ]}
          fields={[
            { key: 'name', label: t('mx.lab.reagent'), required: true },
            { key: 'stock', label: t('mx.lab.stock'), type: 'number' },
            { key: 'expiry', label: t('mx.lab.expiry'), type: 'date' },
          ]}
          addLabel={t('mx.lab.addReagent')} />
      )}
    </ModeShell>
  )
}

function BookingsTab({ store, update, add }) {
  const [patient, setPatient] = useState('')
  const [test, setTest] = useState('')
  const [home, setHome] = useState(false)
  const [doctor, setDoctor] = useState('')
  const [paid, setPaid] = useState('')
  const [collect, setCollect] = useState(null)
  const [readyFor, setReadyFor] = useState(null)
  const [result, setResult] = useState('')
  const price = (store.labTests || []).find((x) => x.name === test)?.price || 0
  const book = () => {
    if (!patient || !test) return
    const paidAmt = Math.min(price, Math.max(0, Number(paid || 0)))
    add('labBookings', {
      patient, test, date: localToday(), status: 'collected', homeCollection: home,
      price, paid: paidAmt, balance: price - paidAmt, doctor: doctor || '—',
    })
    pushToast(t('mx.lab.booked'), { success: true })
    setPatient(''); setTest(''); setHome(false); setDoctor(''); setPaid('')
  }
  const advance = (b) => {
    const next = REPORT_NEXT[b.status]
    if (!next) return
    if (next === 'ready') { setReadyFor(b); setResult(''); return }
    update((s) => {
      const x = (s.labBookings || []).find((v) => v.id === b.id); if (x) x.status = next
      const r = (s.labReports || []).find((v) => v.bookingId === b.id); if (r) r.status = next
    })
  }
  const markReady = () => {
    if (!readyFor) return
    update((s) => {
      const x = (s.labBookings || []).find((v) => v.id === readyFor.id); if (x) x.status = 'ready'
      let r = (s.labReports || []).find((v) => v.bookingId === readyFor.id)
      if (!r) {
        r = { id: `lr-${Date.now()}`, bookingId: readyFor.id, patient: readyFor.patient, test: readyFor.test, status: 'ready', result: result.trim() || '—', date: localToday(), delivery: 'WhatsApp' }
        s.labReports = s.labReports || []
        s.labReports.unshift(r)
      } else { r.status = 'ready'; r.result = result.trim() || r.result }
    })
    pushToast(t('mx.lab.reportReady'), { success: true })
    setReadyFor(null)
  }
  return (
    <div>
      <div className="mb-4 rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('mx.lab.newBooking')}</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label={t('mx.lab.patient')}>
            <Select value={patient} onChange={(e) => setPatient(e.target.value)}>
              <option value="">{t('mx.lab.selectPatient')}</option>
              {(store.labPatients || []).map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
            </Select>
          </Field>
          <Field label={t('mx.lab.testName')}>
            <Select value={test} onChange={(e) => setTest(e.target.value)}>
              <option value="">{t('mx.lab.selectTest')}</option>
              {(store.labTests || []).map((x) => <option key={x.id} value={x.name}>{x.name} — {fm(x.price)}</option>)}
            </Select>
          </Field>
          <Field label={t('mx.lab.doctor')}>
            <Select value={doctor} onChange={(e) => setDoctor(e.target.value)}>
              <option value="">{t('mx.lab.noReferral')}</option>
              {(store.labReferrals || []).map((r) => <option key={r.id} value={r.doctor}>{r.doctor}</option>)}
            </Select>
          </Field>
          <Field label={t('mx.lab.paidNow')}><TextInput type="number" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder={String(price)} /></Field>
          <Field label={t('mx.lab.homeCollection')}>
            <Select value={home ? 'yes' : 'no'} onChange={(e) => setHome(e.target.value === 'yes')}>
              <option value="no">{t('common.no')}</option>
              <option value="yes">{t('common.yes')}</option>
            </Select>
          </Field>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Button disabled={!patient || !test} onClick={book}>{t('mx.lab.bookTest')} {price ? `— ${fm(price)}` : ''}</Button>
          <span className="text-[13px] text-ink2">{t('mx.lab.sampleNote')}</span>
        </div>
      </div>
      <Table
        columns={[
          { key: 'patient', label: t('mx.lab.patient') },
          { key: 'test', label: t('mx.lab.testName') },
          { key: 'date', label: t('common.date') },
          { key: 'homeCollection', label: t('mx.lab.homeCollection'), render: (r) => r.homeCollection ? t('common.yes') : t('common.no') },
          { key: 'price', label: t('mx.lab.price'), numeric: true, render: (r) => fm(r.price) },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          { key: 'status', label: t('mx.lab.reportStatus'), render: (r) => <StatusPill tone={REPORT_TONE[r.status] || 'grey'}>{t(`mx.lab.st${r.status}`)}</StatusPill> },
          { key: 'action', label: '', render: (r) => (
            <span className="flex gap-1.5">
              {REPORT_NEXT[r.status] && <Button size="s" onClick={() => advance(r)}>{REPORT_NEXT[r.status] === 'processing' ? t('mx.lab.startProcessing') : t('mx.lab.markReady')}</Button>}
              {r.balance > 0 && <Button size="s" variant="secondary" onClick={() => setCollect(r)}>{t('mx.collect')}</Button>}
            </span>
          ) },
        ]}
        rows={store.labBookings || []} />
      <CollectModal open={!!collect} onClose={() => setCollect(null)} title={`${t('mx.collect')} — ${collect?.patient || ''} · ${collect?.test || ''}`}
        balance={collect?.balance || 0}
        onCollect={(amount) => {
          update((s) => {
            const b = (s.labBookings || []).find((x) => x.id === collect.id)
            if (b) { b.paid += amount; b.balance -= amount; if (b.balance <= 0) b.balance = 0 }
          })
          setCollect(null)
          pushToast(t('common.saved'), { success: true })
        }} />
      <Modal open={!!readyFor} onClose={() => setReadyFor(null)} title={t('mx.lab.markReady')}
        footer={<>
          <Button variant="secondary" onClick={() => setReadyFor(null)}>{t('common.cancel')}</Button>
          <Button onClick={markReady}>{t('mx.lab.markReady')}</Button>
        </>}>
        <Field label={t('mx.lab.result')}><TextInput value={result} onChange={(e) => setResult(e.target.value)} placeholder="Hb 14.2 g/dL — Normal" /></Field>
      </Modal>
    </div>
  )
}

function ReportsTab({ store, update }) {
  return (
    <div>
      <p className="mb-3 rounded-xl border border-line bg-card p-3 text-[13px] text-ink2">{t('mx.lab.deliveryNote')}</p>
      <Table
        columns={[
          { key: 'patient', label: t('mx.lab.patient') },
          { key: 'test', label: t('mx.lab.testName') },
          { key: 'date', label: t('common.date') },
          { key: 'status', label: t('mx.lab.reportStatus'), render: (r) => <StatusPill tone={REPORT_TONE[r.status] || 'grey'}>{t(`mx.lab.st${r.status}`)}</StatusPill> },
          { key: 'result', label: t('mx.lab.result') },
          { key: 'delivery', label: t('mx.lab.delivery'), render: (r) => (
            <Select value={r.delivery || 'WhatsApp'} onChange={(e) => update((s) => { const x = (s.labReports || []).find((v) => v.id === r.id); if (x) x.delivery = e.target.value })}>
              {['WhatsApp', 'SMS'].map((d) => <option key={d} value={d}>{d}</option>)}
            </Select>
          ) },
          { key: 'action', label: '', render: (r) => (
            <span className="flex gap-1.5">
              <a href={`https://wa.me/?text=${encodeURIComponent(`Lab Report — ${r.patient}: ${r.test} — ${r.result || ''}`)}`} target="_blank" rel="noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-elevated px-3 text-[13px] font-semibold text-ink hover:text-limetext">
                <Icon.whatsapp size={15} /> {t('mx.lab.sendReport')}
              </a>
              <Button size="s" variant="secondary" icon={<Icon.printer size={14} />} onClick={() => window.print()}>{t('common.print')}</Button>
            </span>
          ) },
        ]}
        rows={store.labReports || []} />
    </div>
  )
}
