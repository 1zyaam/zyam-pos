// ZYAM POS v4 — Expenses (A17). Add-expense writes to the store expenses
// collection (and mirrors it as a voucher, matching the seed's pattern) and
// recomputes rollups so Today/Reports stay consistent.
import { useMemo, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore, phxRecomputeRollups } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table } from '../../components/Table.jsx'
import { CountUp, pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxKpiRow, PhxEmpty, PhxCard } from '../../components/phx.jsx'
import { PHX_TODAY, periodRange, inRange, sum, methodName } from './adminMoneyShared.jsx'

const CATEGORIES = ['Gas and fuel', 'Electricity', 'Milk and groceries', 'Staff meals', 'Repairs', 'Cleaning', 'Rent', 'Salaries and advances', 'Transport', 'Other']
const CAT_KEY = { 'Gas and fuel': 'catGas', Electricity: 'catElectricity', 'Milk and groceries': 'catGroceries', 'Staff meals': 'catStaffMeals', Repairs: 'catRepairs', Cleaning: 'catCleaning', Rent: 'catRent', 'Salaries and advances': 'catSalaries', Transport: 'catTransport', Other: 'catOther' }
const PERIODS = ['today', '7d', 'month', '30d']

export default function Expenses() {
  const { store, add } = usePhxStore()
  const [period, setPeriod] = useState('month')
  const [cat, setCat] = useState('all')
  const [from, setFrom] = useState(periodRange('month')[0])
  const [to, setTo] = useState(periodRange('month')[1])
  const [applied, setApplied] = useState({ cat: 'all', from: periodRange('month')[0], to: periodRange('month')[1] })

  const [formCat, setFormCat] = useState('Gas and fuel')
  const [formAmount, setFormAmount] = useState('')
  const [formPaid, setFormPaid] = useState('bank')
  const [formDay, setFormDay] = useState(PHX_TODAY)
  const [formNote, setFormNote] = useState('')

  const applyPeriod = (p) => {
    setPeriod(p)
    const [f, tt] = periodRange(p)
    setFrom(f); setTo(tt)
    setApplied({ cat, from: f, to: tt })
  }
  const applyFilters = () => setApplied({ cat, from, to })

  const filtered = useMemo(() => store.expenses.filter((e) =>
    inRange(e.date, applied.from, applied.to) && (applied.cat === 'all' || e.category === applied.cat)
  ).sort((a, b) => b.date.localeCompare(a.date)), [store.expenses, applied])

  const totals = useMemo(() => {
    const spent = sum(filtered, (e) => e.amount)
    const fromDrawer = sum(filtered.filter((e) => e.paidFrom === 'cash'), (e) => e.amount)
    const staffPaid = sum(filtered.filter((e) => e.category === 'Salaries and advances'), (e) => e.amount)
    const byCat = new Map()
    filtered.forEach((e) => byCat.set(e.category, (byCat.get(e.category) || 0) + e.amount))
    const biggest = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0]
    return { spent, fromDrawer, staffPaid, biggest: biggest ? biggest[0] : null, biggestAmt: biggest ? biggest[1] : 0 }
  }, [filtered])

  const addExpense = () => {
    const amt = Number(formAmount)
    if (!amt || amt <= 0) { pushToast(t('phx.expenses.amountRequired')); return }
    const exp = add('expenses', { category: formCat, amount: Math.round(amt), paidFrom: formPaid, date: formDay, note: formNote.trim() })
    add('vouchers', { kind: 'expense', for: formCat, amount: Math.round(amt), paidBy: formPaid, date: formDay, note: formNote.trim() })
    phxRecomputeRollups()
    setFormAmount(''); setFormNote('')
    pushToast(t('phx.expenses.expenseAdded'), { success: true })
    return exp
  }

  return (
    <div>
      <PhxPageHead title={t('phx.expenses.title')} subtitle={t('phx.expenses.subtitle')} icon={Icon.wallet} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="flex flex-wrap gap-1 rounded-full bg-elevated p-1">
          {PERIODS.map((p) => (
            <button key={p} type="button" onClick={() => applyPeriod(p)}
              className={`pressable h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${period === p ? 'bg-lime text-limeink' : 'text-ink2 hover:text-ink'}`}>
              {t(`phx.money.${p === '7d' ? 'last7' : p === '30d' ? 'last30' : p === 'month' ? 'thisMonth' : p}`)}
            </button>
          ))}
        </div>
        <Field label={t('phx.expenses.category')}><Select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="all">{t('phx.expenses.allExpenses')}</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{t(`phx.expenses.${CAT_KEY[c]}`)}</option>)}
        </Select></Field>
        <Field label={t('phx.money.from')}><TextInput type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label={t('phx.money.to')}><TextInput type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Button variant="secondary" icon={<Icon.filter size={16} />} onClick={applyFilters}>{t('phx.expenses.applyFilters')}</Button>
      </div>
      <PhxKpiRow stats={[
        { label: t('phx.expenses.spent'), value: totals.spent, money: true, icon: <Icon.wallet size={18} /> },
        { label: t('phx.expenses.fromDrawer'), value: totals.fromDrawer, money: true, icon: <Icon.box size={18} /> },
        { label: t('phx.expenses.staffPaid'), value: totals.staffPaid, money: true, icon: <Icon.users size={18} /> },
        { label: t('phx.expenses.biggestCategory'), value: totals.biggestAmt, money: true, sub: totals.biggest ? t(`phx.expenses.${CAT_KEY[totals.biggest]}`) : t('phx.expenses.none'), icon: <Icon.tag size={18} /> },
      ]} />
      <div className="stagger grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <PhxCard title={t('phx.expenses.addTitle')}>
            <div className="space-y-3">
              <Field label={t('phx.expenses.category')}><Select value={formCat} onChange={(e) => setFormCat(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{t(`phx.expenses.${CAT_KEY[c]}`)}</option>)}
              </Select></Field>
              <Field label={t('phx.expenses.amount')}><TextInput type="number" min="0" value={formAmount} onChange={(e) => setFormAmount(e.target.value)} placeholder="0" /></Field>
              <Field label={t('phx.expenses.paidFrom')}><Select value={formPaid} onChange={(e) => setFormPaid(e.target.value)}>
                <option value="cash">{t('phx.expenses.cashDrawerOpt')}</option>
                <option value="bank">{t('phx.expenses.bankOpt')}</option>
                <option value="owner">{t('phx.expenses.ownerOpt')}</option>
              </Select></Field>
              <Field label={t('phx.expenses.day')}><TextInput type="date" value={formDay} onChange={(e) => setFormDay(e.target.value)} /></Field>
              <Field label={t('phx.expenses.expenseNote')} hint={t('phx.expenses.noteHint')}><TextInput value={formNote} onChange={(e) => setFormNote(e.target.value)} /></Field>
            </div>
            <Button className="mt-4" icon={<Icon.plus size={16} />} onClick={addExpense}>{t('phx.expenses.addExpense')}</Button>
          </PhxCard>
        </div>
        <div className="lg:col-span-3">
          <PhxCard title={t('phx.expenses.expensesList')}>
            {filtered.length === 0 ? <PhxEmpty kind="money" title={t('phx.expenses.expensesList')} body={t('phx.expenses.noExpenses')} /> : (
              <Table columns={[
                { key: 'date', label: t('phx.money.date'), render: (r) => formatDate(r.date) },
                { key: 'category', label: t('phx.expenses.category'), render: (r) => t(`phx.expenses.${CAT_KEY[r.category] || 'catOther'}`) },
                { key: 'note', label: t('phx.expenses.expenseNote') },
                { key: 'paidFrom', label: t('phx.expenses.paidFrom'), render: (r) => (r.paidFrom === 'cash' ? t('phx.expenses.cashDrawerOpt') : r.paidFrom === 'owner' ? t('phx.expenses.ownerOpt') : r.paidFrom === 'bank' ? t('phx.expenses.bankOpt') : methodName(r.paidFrom)) },
                { key: 'amount', label: t('phx.expenses.amount'), numeric: true, render: (r) => <span className="font-bold text-ink"><CountUp value={r.amount} money /></span> },
              ]} rows={filtered} />
            )}
          </PhxCard>
        </div>
      </div>
    </div>
  )
}
