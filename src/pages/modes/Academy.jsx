// ZYAM POS v4 — Academy POS as a REAL separate mode (master list), not a
// School clone: batches by subject, evening class timings, per-subject /
// monthly fee, test series + marks, teacher payment per batch/lecture.
// School keeps: classes + sections, academic session, timetable,
// exams/marks + report cards, teacher monthly salaries, transport/van fee.
import { useMemo, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, CollectModal, useModeStore, formatMoney as fm, localToday } from './shared.jsx'

export default function Academy() {
  const [store, update, add] = useModeStore()
  const [tab, setTab] = useState('batches')
  const tabs = [
    { id: 'batches', label: t('mx.academy.batches'), icon: Icon.grad },
    { id: 'tests', label: t('mx.academy.tests'), icon: Icon.book },
    { id: 'teacherPay', label: t('mx.academy.teacherPay'), icon: Icon.wallet, count: (store.academyPay || []).filter((p) => p.status !== 'paid').length },
    { id: 'fees', label: t('mx.academy.fees'), icon: Icon.receipt },
  ]
  return (
    <ModeShell title={t('mx.academy.title')} sub={t('mx.academy.sub')} icon={<Icon.grad size={26} />} tabs={tabs} active={tab} onTab={setTab}>
      <ModeStats stats={[
        { label: t('mx.academy.batches'), icon: <Icon.grad size={18} />, value: (store.academyBatches || []).length },
        { label: t('mx.academy.students'), icon: <Icon.users size={18} />, value: (store.academyBatches || []).reduce((a, b) => a + (b.students || 0), 0) },
        { label: t('mx.academy.monthlyExpected'), icon: <Icon.wallet size={18} />, value: (store.academyBatches || []).reduce((a, b) => a + (b.fee || 0) * (b.students || 0), 0), money: true },
        { label: t('mx.academy.payDue'), icon: <Icon.clock size={18} />, value: (store.academyPay || []).filter((p) => p.status !== 'paid').reduce((a, p) => a + (p.lectures || 0) * (p.ratePerLecture || 0), 0), money: true },
      ]} />
      {tab === 'batches' && (
        <Crud collection="academyBatches" rows={store.academyBatches}
          columns={[
            { key: 'subject', label: t('mx.academy.subject') },
            { key: 'teacher', label: t('mx.academy.teacher') },
            { key: 'timing', label: t('mx.academy.timing') },
            { key: 'days', label: t('mx.academy.days') },
            { key: 'fee', label: t('mx.academy.fee'), numeric: true, render: (r) => fm(r.fee) },
            { key: 'students', label: t('mx.academy.students'), numeric: true },
          ]}
          fields={[
            { key: 'subject', label: t('mx.academy.subject'), required: true },
            { key: 'teacher', label: t('mx.academy.teacher'), required: true },
            { key: 'timing', label: t('mx.academy.timing'), placeholder: '17:00 – 18:30' },
            { key: 'days', label: t('mx.academy.days'), placeholder: 'Mon–Fri' },
            { key: 'fee', label: t('mx.academy.fee'), type: 'number', required: true },
            { key: 'students', label: t('mx.academy.students'), type: 'number' },
          ]}
          addLabel={t('mx.academy.addBatch')} defaults={{ students: 0 }} />
      )}
      {tab === 'tests' && <TestsTab store={store} update={update} />}
      {tab === 'teacherPay' && (
        <Crud collection="academyPay" rows={store.academyPay}
          columns={[
            { key: 'teacher', label: t('mx.academy.teacher') },
            { key: 'batch', label: t('mx.academy.batch') },
            { key: 'lectures', label: t('mx.academy.lectures'), numeric: true },
            { key: 'ratePerLecture', label: t('mx.academy.ratePerLecture'), numeric: true, render: (r) => fm(r.ratePerLecture) },
            { key: 'amount', label: t('common.amount'), numeric: true, render: (r) => fm((r.lectures || 0) * (r.ratePerLecture || 0)) },
            { key: 'month', label: t('mx.academy.month') },
            { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'paid' ? 'green' : 'amber'}>{r.status}</StatusPill> },
          ]}
          fields={[
            { key: 'teacher', label: t('mx.academy.teacher'), required: true },
            { key: 'batch', label: t('mx.academy.batch'), type: 'select', options: (store.academyBatches || []).map((b) => b.subject) },
            { key: 'lectures', label: t('mx.academy.lectures'), type: 'number', required: true },
            { key: 'ratePerLecture', label: t('mx.academy.ratePerLecture'), type: 'number', required: true },
            { key: 'month', label: t('mx.academy.month') },
            { key: 'status', label: t('common.status'), type: 'select', options: ['unpaid', 'paid'] },
          ]}
          addLabel={t('mx.academy.addPay')} defaults={{ month: 'December 2026', status: 'unpaid' }}
          actions={[{ label: t('mx.academy.markPaid'), when: (r) => r.status !== 'paid', onClick: (r, update2) => {
            update2((s) => { const x = (s.academyPay || []).find((p) => p.id === r.id); if (x) x.status = 'paid' })
            pushToast(t('common.saved'), { success: true })
          } }]} />
      )}
      {tab === 'fees' && <AcademyFeesTab store={store} update={update} add={add} />}
    </ModeShell>
  )
}

function TestsTab({ store, update }) {
  const [marksFor, setMarksFor] = useState(null)
  const [marks, setMarks] = useState({})
  const openMarks = (test) => {
    setMarksFor(test)
    setMarks(test.marks || {})
  }
  const saveMarks = () => {
    update((s) => {
      const x = (s.academyTests || []).find((v) => v.id === marksFor.id)
      if (x) {
        x.marks = marks
        const vals = Object.values(marks).map(Number).filter((n) => n > 0)
        if (vals.length) x.topScore = Math.max(...vals)
      }
    })
    pushToast(t('common.saved'), { success: true })
    setMarksFor(null)
  }
  const students = store.students || []
  return (
    <div>
      <Crud collection="academyTests" rows={store.academyTests}
        columns={[
          { key: 'batch', label: t('mx.academy.batch') },
          { key: 'title', label: t('mx.academy.testTitle') },
          { key: 'date', label: t('common.date') },
          { key: 'totalMarks', label: t('mx.academy.totalMarks'), numeric: true },
          { key: 'topScore', label: t('mx.academy.topScore'), numeric: true },
          { key: 'students', label: t('mx.academy.students'), numeric: true },
        ]}
        fields={[
          { key: 'batch', label: t('mx.academy.batch'), type: 'select', options: (store.academyBatches || []).map((b) => b.subject), required: true },
          { key: 'title', label: t('mx.academy.testTitle'), required: true },
          { key: 'date', label: t('common.date'), type: 'date', required: true },
          { key: 'totalMarks', label: t('mx.academy.totalMarks'), type: 'number', required: true },
          { key: 'students', label: t('mx.academy.students'), type: 'number' },
        ]}
        addLabel={t('mx.academy.addTest')} defaults={{ date: localToday(), topScore: 0 }}
        actions={[{ label: t('mx.academy.marks'), onClick: (r) => openMarks(r) }]} />
      <Modal open={!!marksFor} onClose={() => setMarksFor(null)} title={`${t('mx.academy.marks')} — ${marksFor?.title || ''} (${t('mx.academy.totalMarks')}: ${marksFor?.totalMarks || 0})`}
        footer={<>
          <Button variant="secondary" onClick={() => setMarksFor(null)}>{t('common.cancel')}</Button>
          <Button onClick={saveMarks}>{t('common.save')}</Button>
        </>}>
        <div className="space-y-2">
          {students.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3">
              <span className="text-[14px]">{s.name} · {s.class}{s.section ? ` — ${s.section}` : ''}</span>
              <TextInput type="number" min="0" max={marksFor?.totalMarks || 100} value={marks[s.id] ?? ''} onChange={(e) => setMarks((m) => ({ ...m, [s.id]: e.target.value }))} className="w-24" />
            </div>
          ))}
          {students.length === 0 && <p className="text-[14px] text-ink2">{t('common.noData')}</p>}
        </div>
      </Modal>
    </div>
  )
}

function AcademyFeesTab({ store, update, add }) {
  const [collect, setCollect] = useState(null)
  const fees = store.academyFees || []
  const collectedByBatch = useMemo(() => {
    const m = {}
    fees.forEach((f) => { m[f.batch] = (m[f.batch] || 0) + (f.amount || 0) })
    return m
  }, [fees])
  return (
    <div>
      <p className="mb-3 rounded-xl border border-line bg-card p-3 text-[13px] text-ink2">{t('mx.academy.feeNote')}</p>
      <Table
        columns={[
          { key: 'subject', label: t('mx.academy.subject') },
          { key: 'fee', label: t('mx.academy.fee'), numeric: true, render: (r) => fm(r.fee) },
          { key: 'students', label: t('mx.academy.students'), numeric: true },
          { key: 'expected', label: t('mx.academy.expected'), numeric: true, render: (r) => fm((r.fee || 0) * (r.students || 0)) },
          { key: 'collected', label: t('mx.academy.collected'), numeric: true, render: (r) => fm(collectedByBatch[r.subject] || 0) },
          { key: 'due', label: t('mx.academy.due'), numeric: true, render: (r) => fm(Math.max(0, (r.fee || 0) * (r.students || 0) - (collectedByBatch[r.subject] || 0))) },
          { key: 'action', label: '', render: (r) => <Button size="s" onClick={() => setCollect(r)}>{t('mx.academy.collectFee')}</Button> },
        ]}
        rows={store.academyBatches || []} />
      <CollectModal open={!!collect} onClose={() => setCollect(null)} title={`${t('mx.academy.collectFee')} — ${collect?.subject || ''}`}
        balance={Math.max(0, (collect?.fee || 0) * (collect?.students || 0) - (collectedByBatch[collect?.subject] || 0))}
        onCollect={(amount) => {
          add('academyFees', { batch: collect.subject, amount, date: localToday(), method: 'cash' })
          setCollect(null)
          pushToast(t('common.saved'), { success: true })
        }} />
    </div>
  )
}
