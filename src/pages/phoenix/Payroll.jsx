// ZYAM POS v4 — Studio: Payroll. Month picker, summary cards, table with
// Pay / Advance / Payslip, Set-salary dialog. To-pay is computed
// (salary + bonus − advance − deduction − paid) from the store.
import { useMemo, useState } from 'react'
import { t } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { Table } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxKpiRow } from '../../components/phx.jsx'
import { useForm, money } from './studio-shared.jsx'

const MONTHS = ['2026-12', '2026-11']
const MONTH_LABEL = { '2026-12': 'December 2026', '2026-11': 'November 2026' }

export default function Payroll() {
  const api = usePhxStore()
  const { store } = api
  const [monthIdx, setMonthIdx] = useState(0)
  const month = MONTHS[monthIdx]
  const [salaryOpen, setSalaryOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)
  const [advOpen, setAdvOpen] = useState(false)
  const [slipOpen, setSlipOpen] = useState(false)
  const [target, setTarget] = useState(null)
  const salaryForm = useForm({ salary: 0 })
  const amtForm = useForm({ amount: 0 })

  const rows = useMemo(() => store.payroll.filter((p) => p.month === month), [store.payroll, month])
  const totals = useMemo(() => ({
    salary: rows.reduce((s, r) => s + (r.salary || 0), 0),
    advance: rows.reduce((s, r) => s + (r.advance || 0), 0),
    paid: rows.reduce((s, r) => s + (r.paid || 0), 0),
    due: rows.reduce((s, r) => s + (r.toPay || 0), 0),
  }), [rows])
  const toPay = (r) => Math.max(0, (r.salary || 0) + (r.bonus || 0) - (r.advance || 0) - (r.deduction || 0) - (r.paid || 0))

  const openFor = (r, kind) => {
    setTarget(r)
    if (kind === 'salary') { salaryForm.set('salary', r.salary || 0); setSalaryOpen(true) }
    if (kind === 'pay') { amtForm.set('amount', toPay(r)); setPayOpen(true) }
    if (kind === 'advance') { amtForm.set('amount', 0); setAdvOpen(true) }
    if (kind === 'slip') setSlipOpen(true)
  }
  const saveSalary = () => {
    if (!target) return
    api.update('payroll', target.id, { salary: Number(salaryForm.form.salary) || 0, toPay: toPay({ ...target, salary: Number(salaryForm.form.salary) || 0 }) })
    api.update('attendance', `at${target.id.slice(3)}`, { salary: Number(salaryForm.form.salary) || 0, toPay: toPay({ ...target, salary: Number(salaryForm.form.salary) || 0 }) })
    setSalaryOpen(false)
    pushToast(t('phx.payroll.salarySaved'), { success: true })
  }
  const recordPay = () => {
    if (!target || !(amtForm.form.amount > 0)) { pushToast(t('phx.studio.fillRequired')); return }
    const paid = (target.paid || 0) + Number(amtForm.form.amount)
    api.update('payroll', target.id, { paid, toPay: toPay({ ...target, paid }) })
    setPayOpen(false)
    pushToast(t('phx.payroll.paidToast'), { success: true })
  }
  const recordAdvance = () => {
    if (!target || !(amtForm.form.amount > 0)) { pushToast(t('phx.studio.fillRequired')); return }
    const advance = (target.advance || 0) + Number(amtForm.form.amount)
    api.update('payroll', target.id, { advance, toPay: toPay({ ...target, advance }) })
    setAdvOpen(false)
    pushToast(t('phx.payroll.advanceToast'), { success: true })
  }

  return (
    <div>
      <PhxPageHead title={t('phx.nav.payroll')} subtitle={t('phx.payroll.subtitle')} icon={Icon.clock} />
      <div className="mb-4 flex items-center gap-2">
        <button type="button" aria-label="Previous month" onClick={() => setMonthIdx(Math.min(MONTHS.length - 1, monthIdx + 1))} className="pressable flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-elevated text-ink"><Icon.chevronRight size={16} className="rotate-180" /></button>
        <span className="min-w-40 text-center text-[15px] font-bold text-ink">{MONTH_LABEL[month]}</span>
        <button type="button" aria-label="Next month" onClick={() => setMonthIdx(Math.max(0, monthIdx - 1))} className="pressable flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-elevated text-ink"><Icon.chevronRight size={16} /></button>
      </div>
      <PhxKpiRow stats={[
        { label: t('phx.payroll.salaryToPay'), value: totals.salary, money: true, hero: true, icon: <Icon.wallet size={18} /> },
        { label: t('phx.payroll.advance'), value: totals.advance, money: true, icon: <Icon.receipt size={18} /> },
        { label: t('phx.payroll.paid'), value: totals.paid, money: true, icon: <Icon.check size={18} /> },
        { label: t('phx.payroll.due'), value: totals.due, money: true, icon: <Icon.alert size={18} /> },
      ]} />
      <Table
        columns={[
          { key: 'staff', label: t('phx.payroll.colStaff'), render: (r) => <span className="font-medium">{r.staffName} <span className="block text-[12px] font-normal text-ink2">{r.role}</span></span> },
          { key: 'days', label: t('phx.payroll.colDays'), numeric: true, render: (r) => r.days },
          { key: 'salary', label: t('phx.payroll.colSalary'), numeric: true, render: (r) => (r.salary > 0 ? money(r.salary) : <Button variant="secondary" size="s" onClick={() => openFor(r, 'salary')}>{t('phx.payroll.notSet')}</Button>) },
          { key: 'advance', label: t('phx.payroll.colAdvance'), numeric: true, render: (r) => money(r.advance || 0) },
          { key: 'bonus', label: t('phx.payroll.colBonus'), numeric: true, render: (r) => money(r.bonus || 0) },
          { key: 'deduction', label: t('phx.payroll.colDeduction'), numeric: true, render: (r) => money(r.deduction || 0) },
          { key: 'paid', label: t('phx.payroll.colPaid'), numeric: true, render: (r) => money(r.paid || 0) },
          { key: 'toPay', label: t('phx.payroll.colToPay'), numeric: true, render: (r) => <b>{money(toPay(r))}</b> },
          { key: 'actions', label: t('common.actions'), render: (r) => (
            <span className="flex flex-wrap gap-1">
              <Button size="s" onClick={() => openFor(r, 'pay')}>{t('phx.payroll.pay')}</Button>
              <Button variant="secondary" size="s" onClick={() => openFor(r, 'advance')}>{t('phx.payroll.advanceBtn')}</Button>
              <Button variant="ghost" size="s" onClick={() => openFor(r, 'slip')}>{t('phx.payroll.payslip')}</Button>
            </span>
          ) },
        ]}
        rows={rows}
      />
      <Modal open={salaryOpen} onClose={() => setSalaryOpen(false)} title={t('phx.payroll.setSalary')}
        footer={<>
          <Button variant="secondary" onClick={() => setSalaryOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={saveSalary}>{t('phx.payroll.saveSalary')}</Button>
        </>}>
        <Field label={t('phx.payroll.salaryPerMonth')}><TextInput type="number" min={0} value={salaryForm.form.salary} onChange={(e) => salaryForm.set('salary', Number(e.target.value) || 0)} /></Field>
      </Modal>
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title={t('phx.payroll.payTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setPayOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={recordPay}>{t('phx.payroll.pay')}</Button>
        </>}>
        <Field label={t('phx.payroll.amount')}><TextInput type="number" min={0} value={amtForm.form.amount} onChange={(e) => amtForm.set('amount', Number(e.target.value) || 0)} /></Field>
        {target && <p className="mt-2 text-[13px] text-ink2">{target.staffName} · {t('phx.payroll.due')}: {money(toPay(target))}</p>}
      </Modal>
      <Modal open={advOpen} onClose={() => setAdvOpen(false)} title={t('phx.payroll.advanceTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setAdvOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={recordAdvance}>{t('phx.payroll.advanceBtn')}</Button>
        </>}>
        <Field label={t('phx.payroll.amount')}><TextInput type="number" min={0} value={amtForm.form.amount} onChange={(e) => amtForm.set('amount', Number(e.target.value) || 0)} /></Field>
      </Modal>
      <Modal open={slipOpen} onClose={() => setSlipOpen(false)} title={t('phx.payroll.payslipTitle')}
        footer={<Button onClick={() => setSlipOpen(false)}>{t('phx.studio.close')}</Button>}>
        {target && (
          <div className="space-y-1 text-[14px]">
            <p className="text-[16px] font-bold">{target.staffName} · {MONTH_LABEL[month]}</p>
            <p className="text-ink2">{t('phx.payroll.payslipBody', {
              salary: money(target.salary || 0), bonus: money(target.bonus || 0), advance: money(target.advance || 0),
              deduction: money(target.deduction || 0), paid: money(target.paid || 0), toPay: money(toPay(target)),
            })}</p>
            <p className="pt-2 text-[13px] text-ink2">{t('phx.payroll.colDays')}: {target.days}</p>
          </div>
        )}
      </Modal>
    </div>
  )
}
