// ZYAM POS v4 — Attendance & salary (Builder A3). Route: #/pos/phx/attendance
// Month picker, in-now / late / salary cards, staff table, salary-and-shift
// dialog, clock-in log with missed shifts, and pay-this-month records.
// Clock-in entries and payment records live on the attendance row itself
// (log / payments arrays) — the store has no separate log collection.
// Payroll rows are kept in sync with the attendance rows.
import { useMemo, useState } from 'react'
import { t, formatNumber } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { CountUp, pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxKpiRow, PhxEmpty, PhxCard } from '../../components/phx.jsx'

const MONTH_KEYS = ['monthJan', 'monthFeb', 'monthMar', 'monthApr', 'monthMay', 'monthJun', 'monthJul', 'monthAug', 'monthSep', 'monthOct', 'monthNov', 'monthDec']
function monthLabel(key) {
  const [y, m] = key.split('-').map(Number)
  return `${t(`phx.attendance.${MONTH_KEYS[m - 1]}`)} ${String(y)}`
}
function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
function hoursLabel(hours) {
  const h = Math.floor(hours)
  const m = Math.round((hours - h) * 60)
  return `${formatNumber(h)}h ${formatNumber(m).toString().padStart(2, '0')}m`
}
function toPayOf(a) {
  return Math.round((a.salary || 0) + (a.bonus || 0) - (a.advance || 0) - (a.deduction || 0) - (a.paid || 0))
}
function minutesBetween(a, b) {
  const [ah, am] = a.split(':').map(Number)
  const [bh, bm] = b.split(':').map(Number)
  return Math.max(0, (bh * 60 + bm) - (ah * 60 + am))
}

export default function Attendance() {
  const { list, update } = usePhxStore()
  const attendance = list('attendance')
  const payroll = list('payroll')
  const [draftMonth, setDraftMonth] = useState('2026-12')
  const [month, setMonth] = useState('2026-12')
  const [salaryRow, setSalaryRow] = useState(null)
  const [salaryForm, setSalaryForm] = useState({ salary: '', shiftStart: '' })
  const [shiftOpen, setShiftOpen] = useState(false)
  const [shiftForm, setShiftForm] = useState({ staffId: '', date: '2026-12-03', clockIn: '09:00', clockOut: '18:00' })
  const [payRow, setPayRow] = useState(null)
  const [payForm, setPayForm] = useState({ amount: '', kind: 'payment' })

  const rows = useMemo(() => attendance.filter((a) => a.month === month), [attendance, month])
  const inNow = rows.filter((a) => a.inNow).length
  const lateTotal = rows.reduce((s, a) => s + (a.late || 0), 0)
  const salaryTotal = rows.reduce((s, a) => s + (a.salary || 0), 0)
  const stillTotal = rows.reduce((s, a) => s + toPayOf(a), 0)

  const clockLog = useMemo(() => rows.flatMap((a) => (a.log || []).map((l) => ({ ...l, staffName: a.staffName }))), [rows])
  const payments = useMemo(() => rows.flatMap((a) => (a.payments || []).map((p) => ({ ...p, staffName: a.staffName }))), [rows])

  const syncPayroll = (row, patch) => {
    const pr = payroll.find((p) => p.staffId === row.staffId && p.month === row.month)
    if (pr) update('payroll', pr.id, patch)
  }

  const openSalary = (row) => {
    setSalaryRow(row)
    setSalaryForm({ salary: String(row.salary || ''), shiftStart: row.shiftStart || '' })
  }
  const saveSalary = () => {
    if (!salaryRow) return
    const salary = Math.max(0, Number(salaryForm.salary) || 0)
    const patch = { salary, shiftStart: salaryForm.shiftStart }
    const next = { ...salaryRow, ...patch }
    update('attendance', salaryRow.id, { ...patch, toPay: toPayOf(next) })
    syncPayroll(salaryRow, { salary, toPay: toPayOf(next) })
    pushToast(t('phx.attendance.salarySaved'), { success: true })
    setSalaryRow(null)
  }

  const openShift = () => {
    setShiftForm({ staffId: rows[0]?.staffId || '', date: `${month}-03`, clockIn: '09:00', clockOut: '18:00' })
    setShiftOpen(true)
  }
  const saveShift = () => {
    const row = rows.find((a) => a.staffId === shiftForm.staffId)
    if (!row || !shiftForm.date || !shiftForm.clockIn || !shiftForm.clockOut) return
    const mins = minutesBetween(shiftForm.clockIn, shiftForm.clockOut)
    const entry = { date: shiftForm.date, in: shiftForm.clockIn, out: shiftForm.clockOut }
    update('attendance', row.id, {
      log: [...(row.log || []), entry],
      days: (row.days || 0) + 1,
      hours: Math.round(((row.hours || 0) + mins / 60) * 100) / 100,
    })
    pushToast(t('phx.attendance.shiftAdded'), { success: true })
    setShiftOpen(false)
  }

  const openPay = (row) => {
    setPayRow(row)
    setPayForm({ amount: String(Math.max(0, toPayOf(row))), kind: 'payment' })
  }
  const savePay = () => {
    if (!payRow) return
    const amount = Math.max(0, Number(payForm.amount) || 0)
    if (amount <= 0) return
    const entry = { date: '2026-12-03', kind: payForm.kind, amount }
    const patch = payForm.kind === 'advance'
      ? { advance: (payRow.advance || 0) + amount }
      : { paid: (payRow.paid || 0) + amount }
    const next = { ...payRow, ...patch }
    update('attendance', payRow.id, { ...patch, payments: [...(payRow.payments || []), entry], toPay: toPayOf(next) })
    syncPayroll(payRow, { ...patch, toPay: toPayOf(next) })
    pushToast(t('phx.attendance.paymentRecorded'), { success: true })
    setPayRow(null)
  }

  const columns = [
    { key: 'name', label: t('phx.attendance.colName'), render: (r) => (
      <div><div className="font-semibold text-ink">{r.staffName}</div><div className="text-[12px] text-ink2">{r.role}</div></div>
    ) },
    { key: 'now', label: t('phx.attendance.colNow'), render: (r) => (
      <StatusPill tone={r.inNow ? 'green' : 'grey'}>{r.inNow ? t('phx.attendance.in') : t('phx.attendance.notIn')}</StatusPill>
    ) },
    { key: 'days', label: t('phx.attendance.colDays'), render: (r) => <CountUp value={r.days || 0} /> },
    { key: 'hours', label: t('phx.attendance.colHours'), render: (r) => <span className="whitespace-nowrap">{hoursLabel(r.hours || 0)}</span> },
    { key: 'late', label: t('phx.attendance.colLate'), render: (r) => <CountUp value={r.late || 0} /> },
    { key: 'salary', label: t('phx.attendance.colSalary'), render: (r) => (
      (r.salary || 0) > 0
        ? <span className="tabular"><CountUp value={r.salary} money /></span>
        : <button type="button" className="pressable cursor-pointer font-semibold text-lime" onClick={() => openSalary(r)}>{t('phx.attendance.notSet')}</button>
    ) },
    { key: 'paidAdv', label: t('phx.attendance.colPaidAdv'), render: (r) => <span className="tabular"><CountUp value={(r.paid || 0) + (r.advance || 0)} money /></span> },
    { key: 'still', label: t('phx.attendance.colStillToPay'), render: (r) => (
      toPayOf(r) > 0 ? <span className="tabular font-semibold"><CountUp value={toPayOf(r)} money /></span> : <span className="text-ink2">—</span>
    ) },
    { key: 'actions', label: '', render: (r) => (
      <span className="flex gap-2">
        <Button variant="secondary" size="s" className="pressable" icon={<Icon.wallet size={14} />} onClick={() => openPay(r)}>{t('phx.attendance.pay')}</Button>
        <Button variant="secondary" size="s" className="pressable" icon={<Icon.settings size={14} />} onClick={() => openSalary(r)}>{t('phx.attendance.salaryShift')}</Button>
      </span>
    ) },
  ]

  return (
    <div>
      <PhxPageHead title={t('phx.attendance.title')} subtitle={t('phx.attendance.subtitle')} icon={Icon.clock} />

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <button type="button" aria-label={t('phx.attendance.prevMonth')} onClick={() => setDraftMonth((m) => shiftMonth(m, -1))}
          className="pressable flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink">‹</button>
        <span className="min-w-[170px] text-center text-[16px] font-bold text-ink">{monthLabel(draftMonth)}</span>
        <button type="button" aria-label={t('phx.attendance.nextMonth')} onClick={() => setDraftMonth((m) => shiftMonth(m, 1))}
          className="pressable flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-elevated text-ink">›</button>
        <Button className="pressable" onClick={() => setMonth(draftMonth)}>{t('phx.attendance.show')}</Button>
      </div>

      <PhxKpiRow stats={[
        { label: t('phx.attendance.inNow'), value: inNow, sub: t('phx.attendance.ofStaff', { total: rows.length }), icon: <Icon.users size={16} /> },
        { label: t('phx.attendance.lateArrivals'), value: lateTotal, icon: <Icon.clock size={16} /> },
        { label: t('phx.attendance.salaries'), value: salaryTotal, money: true, icon: <Icon.wallet size={16} /> },
        { label: t('phx.attendance.stillToPay'), value: stillTotal, money: true, icon: <Icon.receipt size={16} /> },
      ]} />

      <div className="stagger grid gap-4">
        <PhxCard title={t('phx.attendance.tableTitle', { month: monthLabel(month) })}>
          {rows.length === 0
            ? <PhxEmpty kind="customers" title={t('phx.attendance.noRows')} body="" />
            : <Table columns={columns} rows={rows} emptyText={t('phx.attendance.noRows')} />}
        </PhxCard>

        <PhxCard title={t('phx.attendance.clockLogTitle')}
          actions={<Button variant="secondary" className="pressable" icon={<Icon.plus size={16} />} onClick={openShift}>{t('phx.attendance.addMissedShift')}</Button>}>
          {clockLog.length === 0 ? (
            <PhxEmpty kind="default" title={t('phx.attendance.clockLogEmpty', { month: monthLabel(month) })} body="" ctaLabel={t('phx.attendance.addMissedShift')} onCta={openShift} />
          ) : (
            <Table columns={[
              { key: 'staffName', label: t('phx.attendance.staff'), render: (r) => <span className="font-semibold text-ink">{r.staffName}</span> },
              { key: 'date', label: t('phx.attendance.date') },
              { key: 'in', label: t('phx.attendance.clockIn') },
              { key: 'out', label: t('phx.attendance.clockOut') },
            ]} rows={clockLog.map((l, i) => ({ ...l, id: `log-${i}` }))} />
          )}
        </PhxCard>

        <PhxCard title={t('phx.attendance.payMonthTitle')}
          actions={<Button variant="secondary" className="pressable" icon={<Icon.plus size={16} />} onClick={() => rows[0] && openPay(rows[0])}>{t('phx.attendance.recordPayment')}</Button>}>
          {payments.length === 0 ? (
            <PhxEmpty kind="money" title={t('phx.attendance.payMonthEmpty')} body="" />
          ) : (
            <Table columns={[
              { key: 'staffName', label: t('phx.attendance.staff'), render: (r) => <span className="font-semibold text-ink">{r.staffName}</span> },
              { key: 'date', label: t('phx.attendance.date') },
              { key: 'kind', label: t('phx.attendance.kind'), render: (r) => r.kind === 'advance' ? t('phx.attendance.kindAdvance') : t('phx.attendance.kindPayment') },
              { key: 'amount', label: t('phx.attendance.amount'), numeric: true, render: (r) => <span className="tabular"><CountUp value={r.amount} money /></span> },
            ]} rows={payments.map((p, i) => ({ ...p, id: `pay-${i}` }))} />
          )}
        </PhxCard>
      </div>

      <Modal open={!!salaryRow} onClose={() => setSalaryRow(null)} title={t('phx.attendance.salaryShift')}
        footer={<>
          <Button variant="secondary" className="pressable" onClick={() => setSalaryRow(null)}>{t('common.cancel')}</Button>
          <Button className="pressable" icon={<Icon.check size={16} />} onClick={saveSalary}>{t('phx.attendance.save')}</Button>
        </>}>
        <div className="space-y-4">
          <Field label={t('phx.attendance.monthlySalary')}>
            <TextInput type="number" min="0" value={salaryForm.salary} onChange={(e) => setSalaryForm((f) => ({ ...f, salary: e.target.value }))} />
          </Field>
          <Field label={t('phx.attendance.shiftStart')} hint={t('phx.attendance.lateNote')}>
            <TextInput type="time" value={salaryForm.shiftStart} onChange={(e) => setSalaryForm((f) => ({ ...f, shiftStart: e.target.value }))} />
          </Field>
        </div>
      </Modal>

      <Modal open={shiftOpen} onClose={() => setShiftOpen(false)} title={t('phx.attendance.missedShiftTitle')}
        footer={<>
          <Button variant="secondary" className="pressable" onClick={() => setShiftOpen(false)}>{t('common.cancel')}</Button>
          <Button className="pressable" icon={<Icon.check size={16} />} onClick={saveShift}>{t('phx.attendance.save')}</Button>
        </>}>
        <div className="space-y-4">
          <Field label={t('phx.attendance.staff')}>
            <Select value={shiftForm.staffId} onChange={(e) => setShiftForm((f) => ({ ...f, staffId: e.target.value }))}>
              {rows.map((a) => <option key={a.staffId} value={a.staffId}>{a.staffName} — {a.role}</option>)}
            </Select>
          </Field>
          <Field label={t('phx.attendance.date')}>
            <TextInput type="date" value={shiftForm.date} onChange={(e) => setShiftForm((f) => ({ ...f, date: e.target.value }))} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('phx.attendance.clockIn')}>
              <TextInput type="time" value={shiftForm.clockIn} onChange={(e) => setShiftForm((f) => ({ ...f, clockIn: e.target.value }))} />
            </Field>
            <Field label={t('phx.attendance.clockOut')}>
              <TextInput type="time" value={shiftForm.clockOut} onChange={(e) => setShiftForm((f) => ({ ...f, clockOut: e.target.value }))} />
            </Field>
          </div>
        </div>
      </Modal>

      <Modal open={!!payRow} onClose={() => setPayRow(null)} title={t('phx.attendance.paymentTitle')}
        footer={<>
          <Button variant="secondary" className="pressable" onClick={() => setPayRow(null)}>{t('common.cancel')}</Button>
          <Button className="pressable" icon={<Icon.check size={16} />} onClick={savePay}>{t('phx.attendance.save')}</Button>
        </>}>
        <div className="space-y-4">
          <Field label={t('phx.attendance.staff')}>
            <Select value={payRow?.staffId || ''} onChange={(e) => { const row = rows.find((a) => a.staffId === e.target.value); if (row) { setPayRow(row); setPayForm((f) => ({ ...f, amount: String(Math.max(0, toPayOf(row))) })) } }}>
              {rows.map((a) => <option key={a.staffId} value={a.staffId}>{a.staffName} — {a.role}</option>)}
            </Select>
          </Field>
          <Field label={t('phx.attendance.kind')}>
            <Select value={payForm.kind} onChange={(e) => setPayForm((f) => ({ ...f, kind: e.target.value }))}>
              <option value="payment">{t('phx.attendance.kindPayment')}</option>
              <option value="advance">{t('phx.attendance.kindAdvance')}</option>
            </Select>
          </Field>
          <Field label={t('phx.attendance.amount')}>
            <TextInput type="number" min="0" value={payForm.amount} onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))} />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
