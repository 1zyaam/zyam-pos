// ZYAM POS v2 — School mode: Students, Fees (5-step flow, ageing 30/60/90,
// fee-recovery board), Teachers. Vouchers come from server/seed (no voucher-creation UI — [GAP]).
import { useEffect, useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { listStudents, addStudent, listVouchers, listFeeHeads, addFeeHead, collectFee, listTeachers, addTeacher } from '../../lib/data.js'
import { daysBetween, localToday } from '../../lib/dates.js'
import { PageHeader } from '../../components/chrome.jsx'
import { StatCard } from '../../components/Card.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { Button } from '../../components/Button.jsx'
import { Drawer, Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { TableSkeleton, EmptyState, pushToast } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { PinBlocked, usePinBlocked, useList } from '../pos/shared.jsx'

export function Students({ business }) {
  const [search, setSearch] = useState('')
  const [drawer, setDrawer] = useState(false)
  const { rows, setRows } = useList(() => business ? listStudents(business.id) : Promise.resolve([]), [business?.id])
  const pinBlocked = usePinBlocked()
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (rows || []).filter((s) => !q || s.name.toLowerCase().includes(q) || (s.reg_no || '').toLowerCase().includes(q))
  }, [rows, search])
  if (pinBlocked) return <PinBlocked message={t('students.title')} />
  return (
    <div>
      <PageHeader title={t('students.title')} description={`${filtered.length} students`}
        action={<Button icon={<Icon.plus size={16} />} onClick={() => setDrawer(true)}>{t('students.addStudent')}</Button>} />
      <div className="relative mb-3 max-w-md">
        <Icon.search size={18} className="absolute top-3.5 left-3 text-ink2" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('students.searchPh')} className="h-11 w-full pl-10" />
      </div>
      {!rows && <TableSkeleton />}
      {rows && <Table
        columns={[
          { key: 'reg_no', label: t('students.regNo'), render: (r) => <span className="mono">{r.reg_no}</span> },
          { key: 'name', label: t('common.name') },
          { key: 'father_name', label: t('students.fatherName') },
          { key: 'class', label: t('students.class'), render: (r) => `${r.class}${r.section ? ` — ${r.section}` : ''}` },
          { key: 'roll_no', label: t('students.rollNo') },
          { key: 'guardian_phone', label: t('students.guardianPhone') },
          { key: 'family_name', label: t('students.family'), render: (r) => r.family_name || '—' },
        ]}
        rows={filtered}
      />}
      <AddStudentDrawer open={drawer} onClose={() => setDrawer(false)} business={business} onAdded={(s) => { setRows((rs) => [...(rs || []), s]); setDrawer(false) }} />
    </div>
  )
}

function AddStudentDrawer({ open, onClose, business, onAdded }) {
  const [f, setF] = useState({ name: '', class: '', father_name: '', section: '', roll_no: '', reg_no: '', guardian_name: '', guardian_phone: '', emergency_contact: '', dob: '', admission_date: localToday(), session_year: '2026–27' })
  const [error, setError] = useState(''); const [loading, setLoading] = useState(false)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  return (
    <Drawer open={open} onClose={onClose} title={t('students.addStudent')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={loading} onClick={async () => {
        if (!f.name.trim() || !f.class.trim()) { setError(t('common.required')); return }
        setLoading(true)
        try { const s = await addStudent(business.id, f); onAdded(s) }
        catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
      }}>{t('common.save')}</Button></>}>
      <div className="space-y-3">
        <Field label={`${t('common.name')} *`}><TextInput value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`${t('students.class')} *`}><TextInput value={f.class} onChange={(e) => set('class', e.target.value)} placeholder="5th" /></Field>
          <Field label={t('students.section')}><TextInput value={f.section} onChange={(e) => set('section', e.target.value)} placeholder="A" /></Field>
          <Field label={t('students.fatherName')}><TextInput value={f.father_name} onChange={(e) => set('father_name', e.target.value)} /></Field>
          <Field label={t('students.rollNo')}><TextInput value={f.roll_no} onChange={(e) => set('roll_no', e.target.value)} /></Field>
          <Field label={t('students.regNo')} hint={t('students.regAuto')}><TextInput value={f.reg_no} onChange={(e) => set('reg_no', e.target.value)} placeholder="BFS-###" /></Field>
          <Field label={t('students.guardianPhone')}><TextInput value={f.guardian_phone} onChange={(e) => set('guardian_phone', e.target.value)} inputMode="tel" /></Field>
          <Field label={t('students.guardianName')}><TextInput value={f.guardian_name} onChange={(e) => set('guardian_name', e.target.value)} /></Field>
          <Field label={t('students.emergency')}><TextInput value={f.emergency_contact} onChange={(e) => set('emergency_contact', e.target.value)} inputMode="tel" /></Field>
          <Field label={t('students.dob')}><TextInput type="date" value={f.dob} onChange={(e) => set('dob', e.target.value)} /></Field>
          <Field label={t('students.sessionYear')}><TextInput value={f.session_year} onChange={(e) => set('session_year', e.target.value)} /></Field>
        </div>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Drawer>
  )
}

// --- Fees -------------------------------------------------------------------
const FEE_STEPS = ['step1', 'step2', 'step3', 'step4', 'step5']

export function Fees({ business }) {
  const [status, setStatus] = useState('all')
  const [collect, setCollect] = useState(null)
  const [headName, setHeadName] = useState('')
  const [headAmount, setHeadAmount] = useState('')
  const { rows, setRows } = useList(() => business ? listVouchers(business.id) : Promise.resolve([]), [business?.id])
  const { rows: heads, setRows: setHeads } = useList(() => business ? listFeeHeads(business.id) : Promise.resolve([]), [business?.id])
  const pinBlocked = usePinBlocked()
  const filtered = useMemo(() => (rows || []).filter((v) => status === 'all' || v.status === status), [rows, status])
  const outstanding = (rows || []).reduce((a, v) => a + (v.balance || 0), 0)
  const pending = (rows || []).filter((v) => v.status === 'pending').length
  const partial = (rows || []).filter((v) => v.status === 'partial').length
  const paid = (rows || []).filter((v) => v.status === 'paid').length
  const ageing = useMemo(() => {
    const groups = { d30: [], d60: [], d90: [] }
    ;(rows || []).filter((v) => v.status !== 'paid').forEach((v) => {
      const age = daysBetween(v.due_date, localToday())
      if (age >= 90) groups.d90.push(v)
      else if (age >= 60) groups.d60.push(v)
      else groups.d30.push(v)
    })
    return groups
  }, [rows])
  if (pinBlocked) return <PinBlocked message={t('fees.title')} />
  return (
    <div>
      <PageHeader title={t('fees.title')} description="5-step fee flow" />
      {/* 5-step stepper */}
      <div className="mb-4 flex flex-wrap gap-2">
        {FEE_STEPS.map((s, i) => (
          <span key={s} className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[13px] font-semibold ${i <= 2 ? 'bg-lime/15 text-limetext' : 'bg-elevated text-ink2'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${i <= 2 ? 'bg-lime text-limeink' : 'bg-card text-ink2'}`}>{i + 1}</span>
            {t(`fees.${s}`)}
          </span>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={t('fees.outstanding')} icon={<Icon.wallet size={18} />} value={outstanding} money />
        <StatCard label={t('fees.pendingVouchers')} icon={<Icon.clock size={18} />} value={pending} />
        <StatCard label={t('fees.partialCount')} icon={<Icon.chart size={18} />} value={partial} />
        <StatCard label={t('fees.paidCount')} icon={<Icon.check size={18} />} value={paid} />
      </div>
      <div className="mt-4 flex gap-2">
        {['all', 'pending', 'partial', 'paid'].map((s) => (
          <button key={s} type="button" onClick={() => setStatus(s)}
            className={`h-9 cursor-pointer rounded-full px-3.5 text-[13px] font-semibold capitalize ${status === s ? 'bg-lime text-limeink' : 'border border-line bg-card text-ink'}`}>{s}</button>
        ))}
      </div>
      <div className="mt-3">
        {!rows && <TableSkeleton />}
        {rows && <Table
          columns={[
            { key: 'student', label: t('common.name'), render: (r) => r.student_name || r.students?.name || '—' },
            { key: 'month', label: t('fees.month') },
            { key: 'particulars', label: t('fees.particulars'), render: (r) => (r.particulars || []).map((p) => `${p.head}: ${formatMoney(p.amount)}`).join(', ') },
            { key: 'total', label: t('common.total'), numeric: true, render: (r) => formatMoney(r.total) },
            { key: 'paid', label: t('common.paid'), numeric: true, render: (r) => formatMoney(r.paid) },
            { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => formatMoney(r.balance) },
            { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'paid' ? 'green' : r.status === 'partial' ? 'amber' : 'red'}>{r.status}</StatusPill> },
            { key: 'due', label: t('fees.dueDate'), render: (r) => formatDate(r.due_date) },
            { key: 'action', label: '', render: (r) => r.status !== 'paid' ? <Button size="s" className="whitespace-nowrap" onClick={() => setCollect(r)}>{t('fees.collectFee')}</Button> : null },
          ]}
          rows={filtered}
        />}
      </div>
      {/* Fee heads */}
      <div className="mt-6 rounded-2xl border border-line bg-card p-5">
        <h3 className="font-semibold">{t('fees.feeHeads')}</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {(heads || []).map((h) => (
            <span key={h.id} className="rounded-full border border-line bg-elevated px-3 py-1.5 text-[13px]">{h.name} — <b className="tabular">{formatMoney(h.amount)}</b></span>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <TextInput placeholder={t('fees.headName')} value={headName} onChange={(e) => setHeadName(e.target.value)} className="w-48" />
          <TextInput type="number" min="0" placeholder={t('common.amount')} value={headAmount} onChange={(e) => setHeadAmount(e.target.value)} className="w-32" />
          <Button size="s" onClick={async () => {
            if (!headName.trim() || Number(headAmount) <= 0) return
            const h = await addFeeHead(business.id, { name: headName.trim(), amount: Number(headAmount) })
            setHeads((hs) => [...(hs || []), h]); setHeadName(''); setHeadAmount('')
          }}>{t('fees.addHead')}</Button>
        </div>
      </div>
      {/* Ageing + recovery board */}
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {[
          ['d30', t('fees.days30'), ageing.d30], ['d60', t('fees.days60'), ageing.d60], ['d90', t('fees.days90'), ageing.d90],
        ].map(([key, label, list]) => (
          <div key={key} className="rounded-2xl border border-line bg-card p-5">
            <h3 className="font-semibold">{t('fees.ageing')} — {label}</h3>
            <p className="tabular mt-1 text-2xl font-bold">{formatMoney(list.reduce((a, v) => a + v.balance, 0))}</p>
            {list.slice(0, 5).map((v) => (
              <div key={v.id} className="mt-2 flex items-center justify-between text-[14px]">
                <span>{v.student_name}</span>
                <span className="tabular font-semibold">{formatMoney(v.balance)}</span>
              </div>
            ))}
            {list.length > 0 && <Button variant="secondary" size="s" className="mt-3" onClick={() => pushToast(t('fees.reminderReady'))}>{t('fees.sendReminder')}</Button>}
            {list.length === 0 && <p className="mt-2 text-[13px] text-ink2">{t('fees.noArrears')}</p>}
          </div>
        ))}
      </div>
      <CollectModal voucher={collect} business={business} heads={heads || []} onClose={() => setCollect(null)}
        onDone={(updated) => { setRows((rs) => rs.map((x) => x.id === updated.id ? updated : x)); setCollect(null); pushToast(t('fees.collected')) }} />
    </div>
  )
}

function CollectModal({ voucher, business, heads, onClose, onDone }) {
  const [amount, setAmount] = useState(voucher ? voucher.balance : 0)
  const [method, setMethod] = useState('cash')
  const [head, setHead] = useState(heads.find((h) => h.name === 'Monthly Fee')?.name || heads[0]?.name || 'Monthly Fee')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  // The modal stays mounted (returns null when no voucher), so useState does
  // NOT re-initialise on open — reset the form whenever a new voucher is picked.
  useEffect(() => {
    if (voucher) {
      setAmount(voucher.balance)
      setMethod('cash')
      setHead(heads.find((h) => h.name === 'Monthly Fee')?.name || heads[0]?.name || 'Monthly Fee')
      setError('')
      setLoading(false)
    }
  }, [voucher?.id])
  if (!voucher) return null
  return (
    <Modal open onClose={onClose} title={`${t('fees.collectFee')} — ${voucher.student_name}`}
      footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={loading} onClick={async () => {
        if (Number(amount) <= 0 || Number(amount) > voucher.balance) { setError(t('fees.overPayment')); return }
        setLoading(true)
        try { const updated = await collectFee(business.id, voucher.id, Number(amount), method, head); onDone(updated) }
        catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
      }}>{t('fees.collectFee')}</Button></>}>
      <div className="space-y-3">
        <p className="text-[14px] text-ink2">{t('common.balance')}: <b className="tabular text-ink">{formatMoney(voucher.balance)}</b></p>
        <Field label={t('common.amount')}><TextInput type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label={t('common.method')}>
          <Select value={method} onChange={(e) => setMethod(e.target.value)}>
            {['cash', 'card', 'easypaisa', 'jazzcash', 'raast'].map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
        </Field>
        <Field label={t('fees.feeHeads')}>
          <Select value={head} onChange={(e) => setHead(e.target.value)}>
            {heads.map((h) => <option key={h.id} value={h.name}>{h.name}</option>)}
          </Select>
        </Field>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Modal>
  )
}

// --- Teachers -----------------------------------------------------------------
export function Teachers({ business }) {
  const [drawer, setDrawer] = useState(false)
  const { rows, setRows } = useList(() => business ? listTeachers(business.id) : Promise.resolve([]), [business?.id])
  const pinBlocked = usePinBlocked()
  if (pinBlocked) return <PinBlocked message={t('teachers.title')} />
  return (
    <div>
      <PageHeader title={t('teachers.title')}
        action={<Button icon={<Icon.plus size={16} />} onClick={() => setDrawer(true)}>{t('teachers.addTeacher')}</Button>} />
      {!rows && <TableSkeleton />}
      {rows && rows.length === 0 && <EmptyState art="school" title={t('teachers.noTeachers')} body={t('teachers.noTeachersSub')} ctaLabel={t('teachers.addTeacher')} onCta={() => setDrawer(true)} />}
      {rows && rows.length > 0 && <Table
        columns={[
          { key: 'name', label: t('common.name') },
          { key: 'qualification', label: t('teachers.qualification') },
          { key: 'subjects', label: t('teachers.subjects'), render: (r) => (r.subjects || []).join(', ') },
          { key: 'salary_monthly', label: t('teachers.salary'), numeric: true, render: (r) => formatMoney(r.salary_monthly) },
          { key: 'joining_date', label: t('teachers.joiningDate'), render: (r) => formatDate(r.joining_date) },
          { key: 'cnic', label: t('teachers.cnic'), render: (r) => r.cnic || '—' },
        ]}
        rows={rows}
      />}
      <AddTeacherDrawer open={drawer} onClose={() => setDrawer(false)} business={business} onAdded={(x) => { setRows((rs) => [...(rs || []), x]); setDrawer(false) }} />
    </div>
  )
}

function AddTeacherDrawer({ open, onClose, business, onAdded }) {
  const [f, setF] = useState({ name: '', qualification: '', subjects: '', salary_monthly: '', joining_date: localToday(), cnic: '' })
  const [error, setError] = useState(''); const [loading, setLoading] = useState(false)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  return (
    <Drawer open={open} onClose={onClose} title={t('teachers.addTeacher')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={loading} onClick={async () => {
        if (!f.name.trim()) { setError(t('common.required')); return }
        setLoading(true)
        try {
          const x = await addTeacher(business.id, { name: f.name.trim(), qualification: f.qualification.trim() || null, subjects: f.subjects.split(',').map((s) => s.trim()).filter(Boolean), salary_monthly: Number(f.salary_monthly) || 0, joining_date: f.joining_date || null, cnic: f.cnic.trim() || null })
          onAdded(x)
        } catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
      }}>{t('common.save')}</Button></>}>
      <div className="space-y-3">
        <Field label={`${t('common.name')} *`}><TextInput value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label={t('teachers.qualification')}><TextInput value={f.qualification} onChange={(e) => set('qualification', e.target.value)} /></Field>
        <Field label={t('teachers.subjects')} hint={t('teachers.subjectsHint')}><TextInput value={f.subjects} onChange={(e) => set('subjects', e.target.value)} placeholder="Maths, English" /></Field>
        <Field label={t('teachers.salary')}><TextInput type="number" min="0" value={f.salary_monthly} onChange={(e) => set('salary_monthly', e.target.value)} /></Field>
        <Field label={t('teachers.joiningDate')}><TextInput type="date" value={f.joining_date} onChange={(e) => set('joining_date', e.target.value)} /></Field>
        <Field label={t('teachers.cnic')}><TextInput value={f.cnic} onChange={(e) => set('cnic', e.target.value)} /></Field>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Drawer>
  )
}
