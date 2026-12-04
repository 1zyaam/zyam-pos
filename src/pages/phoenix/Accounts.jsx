// ZYAM POS v4 — Studio: Accounts. Tabs Profit & loss / Cash book /
// Vouchers, month picker, summary cards, P&L computed from store data
// (sales − recipe COGS − expenses − salaries), New expense + Money
// received dialogs that write to the store.
import { useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty, PhxKpiRow, PhxTabs } from '../../components/phx.jsx'
import { useForm, money, TODAY } from './studio-shared.jsx'
import { computeProfit } from './adminMoneyShared.jsx'

const EXPENSE_CATS = ['Rent', 'Electricity', 'Gas', 'Packaging', 'Transport & fuel', 'Marketing', 'Repairs', 'Internet & phone', 'Other']
const RECEIVED_FOR = ['Other income', "Owner's investment", 'Loan received']
const MONTHS = ['2026-12', '2026-11']
const MONTH_LABEL = { '2026-12': 'December 2026', '2026-11': 'November 2026' }

export default function Accounts() {
  const api = usePhxStore()
  const { store } = api
  const [tab, setTab] = useState('pl')
  const [monthIdx, setMonthIdx] = useState(0)
  const month = MONTHS[monthIdx]
  const [expenseOpen, setExpenseOpen] = useState(false)
  const [receivedOpen, setReceivedOpen] = useState(false)
  const exp = useForm({ category: 'Rent', amount: 0, paidBy: 'cash', note: '' })
  const rec = useForm({ for: 'Other income', amount: 0, paidBy: 'cash', note: '' })

  // Canonical profit — the SAME helper as the Profit page, so the two pages
  // can never disagree: sales − recipe food cost − expenses − salaries paid.
  const data = useMemo(() => {
    const orders = store.orders.filter((o) => o.date.startsWith(month))
    const monthExpenses = store.expenses.filter((e) => e.date.startsWith(month))
    const monthPayroll = store.payroll.filter((p) => p.month === month)
    const p = computeProfit({ store, orders, expenses: monthExpenses, payroll: monthPayroll })
    const vouchers = store.vouchers.filter((v) => v.date.startsWith(month))
    const income = vouchers.filter((v) => v.kind === 'received').reduce((s, v) => s + v.amount, 0)
    const collected = orders.reduce((s, o) => s + o.advancePaid, 0)
    return {
      orders, sales: p.sales, cogs: p.foodCost, foodCost: p.foodCost,
      gross: p.gross, net: p.profit, expenseTotal: p.expenseTotal,
      salariesPaid: p.salaries, salaries: p.salaries,
      withRecipeQty: p.withRecipeQty, totalQty: p.totalQty,
      vouchers, income, collected, monthExpenses,
    }
  }, [store, month])

  const moneyIn = data.sales + data.income
  const moneyOut = data.expenseTotal + data.salariesPaid
  const saveExpense = () => {
    if (!(exp.form.amount > 0)) { pushToast(t('phx.studio.fillRequired')); return }
    const row = { category: exp.form.category, amount: Number(exp.form.amount), paidFrom: exp.form.paidBy, date: TODAY, note: exp.form.note }
    api.add('expenses', row)
    api.add('vouchers', { kind: 'expense', for: exp.form.category, amount: Number(exp.form.amount), paidBy: exp.form.paidBy, date: TODAY, note: exp.form.note })
    exp.reset(); setExpenseOpen(false)
    pushToast(t('phx.accounts.expenseSaved'), { success: true })
  }
  const saveReceived = () => {
    if (!(rec.form.amount > 0)) { pushToast(t('phx.studio.fillRequired')); return }
    api.add('vouchers', { kind: 'received', for: rec.form.for, amount: Number(rec.form.amount), paidBy: rec.form.paidBy, date: TODAY, note: rec.form.note })
    rec.reset(); setReceivedOpen(false)
    pushToast(t('phx.accounts.receivedSaved'), { success: true })
  }
  const row = (label, value, tone) => (
    <div className="flex items-center justify-between border-b border-line py-2.5 text-[14px] last:border-0">
      <span className="text-ink2">{label}</span>
      <span className={`tabular font-bold ${tone === 'green' ? 'text-ok' : tone === 'red' ? 'text-bad' : 'text-ink'}`}>{money(value)}</span>
    </div>
  )

  return (
    <div>
      <PhxPageHead title={t('phx.nav.accounts')} subtitle={t('phx.accounts.subtitle')} icon={Icon.wallet}
        actions={<>
          <Button variant="secondary" icon={<Icon.plus size={16} />} onClick={() => setReceivedOpen(true)}>{t('phx.accounts.moneyReceived')}</Button>
          <Button icon={<Icon.plus size={16} />} onClick={() => setExpenseOpen(true)}>{t('phx.accounts.newExpense')}</Button>
        </>} />
      <div className="mb-4 flex items-center gap-2">
        <button type="button" aria-label="Previous month" onClick={() => setMonthIdx(Math.min(MONTHS.length - 1, monthIdx + 1))} className="pressable flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-elevated text-ink"><Icon.chevronRight size={16} className="rotate-180" /></button>
        <span className="min-w-40 text-center text-[15px] font-bold text-ink">{MONTH_LABEL[month]}</span>
        <button type="button" aria-label="Next month" onClick={() => setMonthIdx(Math.max(0, monthIdx - 1))} className="pressable flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-elevated text-ink"><Icon.chevronRight size={16} /></button>
      </div>
      <PhxKpiRow stats={[
        { label: t('phx.accounts.netProfit'), value: data.net, money: true, hero: true, icon: <Icon.trending size={18} /> },
        { label: t('phx.accounts.moneyIn'), value: moneyIn, money: true, icon: <Icon.wallet size={18} /> },
        { label: t('phx.accounts.moneyOut'), value: moneyOut, money: true, icon: <Icon.receipt size={18} /> },
      ]} />
      <PhxTabs tabs={[
        { id: 'pl', label: t('phx.accounts.tabPL') },
        { id: 'cash', label: t('phx.accounts.tabCash') },
        { id: 'vouchers', label: t('phx.accounts.tabVouchers') },
      ]} active={tab} onChange={setTab} />
      {tab === 'pl' && (
        <PhxCard title={t('phx.accounts.tabPL')} subtitle={t('phx.accounts.plNote')}>
          {row(t('phx.accounts.totalSales'), data.sales)}
          {row(t('phx.accounts.cogs'), data.cogs)}
          {row(t('phx.accounts.grossProfit'), data.gross, data.gross >= 0 ? 'green' : 'red')}
          {row(t('phx.profit.expenses'), -data.expenseTotal)}
          {row(t('phx.accounts.salariesPaid'), -data.salariesPaid)}
          {row(t('phx.accounts.netProfit'), data.net, data.net >= 0 ? 'green' : 'red')}
          <p className="mt-3 text-[13px] leading-relaxed text-ink2">
            {t('phx.accounts.basisNote', { withRecipe: data.withRecipeQty, total: data.totalQty })}
          </p>
          <p className="mt-2 text-[13px] text-ink2">
            {t('phx.accounts.expensesSalaries')}: {money(data.expenseTotal + data.salariesPaid)} · {t('phx.reports.orders')}: {data.orders.length}
          </p>
        </PhxCard>
      )}
      {tab === 'cash' && (
        <div className="stagger grid gap-4 lg:grid-cols-2">
          <PhxCard title={t('phx.accounts.cashInTitle')}>
            {row(t('phx.accounts.salesPaid'), data.collected)}
            {row(t('phx.accounts.khataCollected'), 0)}
            {row(t('phx.accounts.otherIncome'), data.income)}
            {row(t('phx.accounts.totalIn'), data.collected + data.income, 'green')}
          </PhxCard>
          <PhxCard title={t('phx.accounts.cashOutTitle')}>
            {row(t('phx.accounts.materialsBought'), data.monthExpenses.filter((e) => e.category === 'Raw material').reduce((s, e) => s + e.amount, 0))}
            {row(t('phx.accounts.paidSuppliers'), 0)}
            {row(t('phx.accounts.paidPartners'), 0)}
            {row(t('phx.accounts.expensesSalaries'), data.expenseTotal + data.salariesPaid)}
            {row(t('phx.accounts.totalOut'), moneyOut, 'red')}
            <p className="mt-3 text-[14px] font-bold text-ink">{t('phx.accounts.netCash')}: <span className={data.collected + data.income - moneyOut >= 0 ? 'text-ok' : 'text-bad'}>{money(data.collected + data.income - moneyOut)}</span></p>
          </PhxCard>
        </div>
      )}
      {tab === 'vouchers' && (data.vouchers.length ? (
        <Table columns={[
          { key: 'date', label: t('common.date') },
          { key: 'for', label: t('common.notes'), render: (r) => <span className="font-medium">{r.for}</span> },
          { key: 'kind', label: t('common.status'), render: (r) => <StatusPill tone={r.kind === 'received' ? 'green' : 'amber'}>{r.kind === 'received' ? t('phx.accounts.received') : t('phx.accounts.expense')}</StatusPill> },
          { key: 'paidBy', label: t('phx.accounts.paidBy'), render: (r) => t(`phx.studio.${r.paidBy}`) },
          { key: 'amount', label: t('common.amount'), numeric: true, render: (r) => money(r.amount) },
        ]} rows={data.vouchers} />
      ) : (
        <PhxEmpty kind="money" title={t('phx.accounts.noVouchers')} body={t('phx.accounts.noVouchersBody')}
          ctaLabel={t('phx.accounts.newExpense')} onCta={() => setExpenseOpen(true)} />
      ))}
      <Modal open={expenseOpen} onClose={() => setExpenseOpen(false)} title={t('phx.accounts.expenseTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setExpenseOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={saveExpense}>{t('phx.accounts.saveVoucher')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.accounts.paidFor')}>
            <div className="flex flex-wrap gap-2">
              {EXPENSE_CATS.map((c) => (
                <button key={c} type="button" onClick={() => exp.set('category', c)}
                  className={`pressable h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${exp.form.category === c ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>{c}</button>
              ))}
            </div>
          </Field>
          <Field label={t('phx.accounts.amount')}><TextInput type="number" min={0} value={exp.form.amount} onChange={(e) => exp.set('amount', Number(e.target.value) || 0)} /></Field>
          <Field label={t('phx.accounts.paidBy')}>
            <Select value={exp.form.paidBy} onChange={(e) => exp.set('paidBy', e.target.value)}>
              {['cash', 'bank', 'jazzcash', 'easypaisa'].map((m) => <option key={m} value={m}>{t(`phx.studio.${m}`)}</option>)}
            </Select>
          </Field>
          <Field label={t('phx.accounts.note')}><TextInput placeholder={t('phx.accounts.notePh')} value={exp.form.note} onChange={(e) => exp.set('note', e.target.value)} /></Field>
        </div>
      </Modal>
      <Modal open={receivedOpen} onClose={() => setReceivedOpen(false)} title={t('phx.accounts.receivedTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setReceivedOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={saveReceived}>{t('phx.accounts.saveVoucher')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.accounts.receivedFor')}>
            <div className="flex flex-wrap gap-2">
              {RECEIVED_FOR.map((c) => (
                <button key={c} type="button" onClick={() => rec.set('for', c)}
                  className={`pressable h-9 cursor-pointer rounded-full px-3 text-[13px] font-semibold ${rec.form.for === c ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>{c}</button>
              ))}
            </div>
          </Field>
          <Field label={t('phx.accounts.amount')}><TextInput type="number" min={0} value={rec.form.amount} onChange={(e) => rec.set('amount', Number(e.target.value) || 0)} /></Field>
          <Field label={t('phx.accounts.paidBy')}>
            <Select value={rec.form.paidBy} onChange={(e) => rec.set('paidBy', e.target.value)}>
              {['cash', 'bank', 'jazzcash', 'easypaisa'].map((m) => <option key={m} value={m}>{t(`phx.studio.${m}`)}</option>)}
            </Select>
          </Field>
          <Field label={t('phx.accounts.note')}><TextInput placeholder={t('phx.accounts.notePh')} value={rec.form.note} onChange={(e) => rec.set('note', e.target.value)} /></Field>
        </div>
      </Modal>
    </div>
  )
}
