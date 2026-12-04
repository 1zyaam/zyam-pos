// ZYAM POS v4 — Customers & khata (Builder A3). Route: #/pos/phx/udhaar
// Owed-to-you cards, search, CSV import, add-customer dialog, customer list
// with ledger detail and collect-payment. Balances stay consistent: a
// collected payment writes a khataLedger credit and lowers the customer
// balance, then rollups are recomputed. Reads/writes the phoenix store only.
import { useMemo, useRef, useState } from 'react'
import { t, formatMoney, formatDate } from '../../lib/i18n/index.js'
import { usePhxStore, phxRecomputeRollups } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { CountUp, pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxKpiRow, PhxEmpty, PhxCard } from '../../components/phx.jsx'

export default function Udhaar() {
  const { list, add, update } = usePhxStore()
  const customers = list('customers')
  const ledger = list('khataLedger')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [addOpen, setAddOpen] = useState(false)
  const [addForm, setAddForm] = useState({ name: '', phone: '', address: '', creditLimit: '' })
  const [collectOpen, setCollectOpen] = useState(false)
  const [collectAmount, setCollectAmount] = useState('')
  const fileRef = useRef(null)

  const owed = customers.reduce((s, c) => s + (c.balance || 0), 0)
  const overLimit = customers.filter((c) => (c.creditLimit || 0) > 0 && (c.balance || 0) > c.creditLimit)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return customers
    return customers.filter((c) => c.name.toLowerCase().includes(q) || (c.phone || '').replace(/\s/g, '').includes(q.replace(/\s/g, '')))
  }, [customers, query])

  const selected = customers.find((c) => c.id === selectedId) || null
  const selectedLedger = useMemo(
    () => (selected ? ledger.filter((l) => l.customerId === selected.id) : []),
    [ledger, selected],
  )

  const saveCustomer = () => {
    if (!addForm.name.trim()) return
    add('customers', {
      name: addForm.name.trim(),
      phone: addForm.phone.trim(),
      address: addForm.address.trim(),
      creditLimit: Math.max(0, Number(addForm.creditLimit) || 0),
      lifetimeSpent: 0,
      type: 'regular',
      balance: 0,
      points: 0,
    })
    setAddForm({ name: '', phone: '', address: '', creditLimit: '' })
    setAddOpen(false)
    pushToast(t('phx.udhaar.customerAdded'), { success: true })
  }

  const importCsv = (file) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '')
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
      const rows = lines.filter((l) => !/^name,/i.test(l))
      let added = 0
      rows.forEach((line) => {
        const [name = '', phone = '', address = '', creditLimit = ''] = line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''))
        if (!name) return
        add('customers', { name, phone, address, creditLimit: Math.max(0, Number(creditLimit) || 0), lifetimeSpent: 0, type: 'regular', balance: 0, points: 0 })
        added += 1
      })
      if (added > 0) pushToast(t('phx.udhaar.csvImported', { n: added }), { success: true })
      else pushToast(t('phx.udhaar.csvInvalid'))
    }
    reader.readAsText(file)
  }

  const openCollect = (customer) => {
    setSelectedId(customer.id)
    setCollectAmount(String(customer.balance || 0))
    setCollectOpen(true)
  }
  const saveCollect = () => {
    if (!selected) return
    const amount = Math.max(0, Number(collectAmount) || 0)
    if (amount <= 0) return
    const paid = Math.min(amount, selected.balance || 0)
    add('khataLedger', { customerId: selected.id, kind: 'credit', amount: paid, note: 'Payment collected', date: '2026-12-03' })
    update('customers', selected.id, { balance: Math.max(0, (selected.balance || 0) - paid) })
    phxRecomputeRollups()
    pushToast(t('phx.udhaar.paymentCollected'), { success: true })
    setCollectOpen(false)
  }

  return (
    <div>
      <PhxPageHead
        title={t('phx.udhaar.title')}
        subtitle={t('phx.udhaar.subtitle')}
        icon={Icon.book}
        actions={<>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { importCsv(e.target.files?.[0]); e.target.value = '' }} />
          <Button variant="secondary" className="pressable" icon={<Icon.download size={16} />} onClick={() => fileRef.current?.click()}>{t('phx.udhaar.importCsv')}</Button>
          <Button className="pressable" icon={<Icon.plus size={16} />} onClick={() => setAddOpen(true)}>{t('phx.udhaar.addCustomer')}</Button>
        </>}
      />

      <PhxKpiRow stats={[
        { label: t('phx.udhaar.owedToYou'), value: owed, money: true, icon: <Icon.wallet size={16} /> },
        { label: t('phx.udhaar.accounts'), value: customers.length, icon: <Icon.users size={16} /> },
        { label: t('phx.udhaar.overLimit'), value: overLimit.length, icon: <Icon.alert size={16} /> },
      ]} />

      <div className="stagger grid gap-4 lg:grid-cols-5">
        <PhxCard className="lg:col-span-3">
          <div className="mb-4 flex items-center gap-2 rounded-xl bg-elevated px-3 py-2">
            <Icon.search size={16} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('phx.udhaar.searchPh')}
              className="w-full bg-transparent text-[14px] outline-none placeholder:text-ink3" />
          </div>
          {filtered.length === 0 ? (
            <PhxEmpty kind="customers" title={customers.length === 0 ? t('phx.udhaar.noCustomers') : t('phx.udhaar.noMatch')} body={customers.length === 0 ? t('phx.udhaar.noCustomersBody') : ''} ctaLabel={t('phx.udhaar.addCustomer')} onCta={() => setAddOpen(true)} />
          ) : (
            <Table columns={[
              { key: 'name', label: t('phx.udhaar.colName'), render: (r) => <span className="font-semibold text-ink">{r.name}</span> },
              { key: 'phone', label: t('phx.udhaar.colPhone') },
              { key: 'balance', label: t('phx.udhaar.colBalance'), numeric: true, render: (r) => <span className="tabular font-semibold"><CountUp value={r.balance || 0} money /></span> },
              { key: 'limit', label: t('phx.udhaar.colLimit'), numeric: true, render: (r) => (r.creditLimit || 0) > 0 ? <span className="tabular"><CountUp value={r.creditLimit} money /></span> : <span className="text-ink2">{t('phx.udhaar.noLimit')}</span> },
              { key: 'status', label: t('phx.udhaar.colStatus'), render: (r) => {
                const over = (r.creditLimit || 0) > 0 && (r.balance || 0) > r.creditLimit
                return <StatusPill tone={over ? 'red' : 'green'}>{over ? t('phx.udhaar.overLimitFlag') : t('phx.udhaar.withinLimit')}</StatusPill>
              } },
              { key: 'actions', label: '', render: (r) => (
                <Button variant="secondary" size="s" className="pressable" disabled={(r.balance || 0) <= 0} icon={<Icon.wallet size={14} />} onClick={(e) => { e.stopPropagation(); openCollect(r) }}>{t('phx.udhaar.collectPayment')}</Button>
              ) },
            ]} rows={filtered} onRowClick={(r) => setSelectedId(r.id)} />
          )}
        </PhxCard>

        <PhxCard title={selected ? selected.name : t('phx.udhaar.detailTitle')} subtitle={selected ? `${selected.phone || ''}${selected.address ? ` · ${selected.address}` : ''}` : ''} className="lg:col-span-2"
          actions={selected && (selected.balance || 0) > 0 ? <Button size="s" className="pressable" icon={<Icon.wallet size={14} />} onClick={() => openCollect(selected)}>{t('phx.udhaar.collectPayment')}</Button> : undefined}>
          {!selected ? (
            <PhxEmpty kind="customers" title={t('phx.udhaar.selectCustomer')} body="" />
          ) : (
            <div>
              <div className="mb-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-elevated p-3">
                  <p className="text-[12px] text-ink2">{t('phx.udhaar.balance')}</p>
                  <p className="tabular mt-1 text-[20px] font-bold text-ink"><CountUp value={selected.balance || 0} money /></p>
                </div>
                <div className="rounded-xl bg-elevated p-3">
                  <p className="text-[12px] text-ink2">{t('phx.udhaar.limit')}</p>
                  <p className="tabular mt-1 text-[20px] font-bold text-ink">{(selected.creditLimit || 0) > 0 ? formatMoney(selected.creditLimit) : t('phx.udhaar.noLimit')}</p>
                </div>
              </div>
              {selectedLedger.length === 0 ? (
                <PhxEmpty kind="data" title={t('phx.udhaar.noLedger')} body="" />
              ) : (
                <Table columns={[
                  { key: 'date', label: t('phx.attendance.date'), render: (r) => formatDate(r.date) },
                  { key: 'kind', label: '', render: (r) => <StatusPill tone={r.kind === 'credit' ? 'green' : 'amber'}>{r.kind === 'credit' ? t('phx.udhaar.credit') : t('phx.udhaar.debit')}</StatusPill> },
                  { key: 'note', label: '', render: (r) => <span className="text-ink2">{r.note}</span> },
                  { key: 'amount', label: t('phx.udhaar.amount'), numeric: true, render: (r) => <span className="tabular"><CountUp value={r.amount} money /></span> },
                ]} rows={selectedLedger} />
              )}
            </div>
          )}
        </PhxCard>
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={t('phx.udhaar.addCustomer')}
        footer={<>
          <Button variant="secondary" className="pressable" onClick={() => setAddOpen(false)}>{t('common.cancel')}</Button>
          <Button className="pressable" icon={<Icon.check size={16} />} onClick={saveCustomer}>{t('phx.udhaar.addCustomer')}</Button>
        </>}>
        <div className="space-y-4">
          <Field label={`${t('phx.udhaar.name')} *`}>
            <TextInput value={addForm.name} onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))} />
          </Field>
          <Field label={t('phx.udhaar.phone')}>
            <TextInput value={addForm.phone} inputMode="tel" onChange={(e) => setAddForm((f) => ({ ...f, phone: e.target.value }))} />
          </Field>
          <Field label={t('phx.udhaar.address')}>
            <TextInput value={addForm.address} onChange={(e) => setAddForm((f) => ({ ...f, address: e.target.value }))} />
          </Field>
          <Field label={t('phx.udhaar.creditLimit')} hint={t('phx.udhaar.creditNote')}>
            <TextInput type="number" min="0" value={addForm.creditLimit} placeholder={t('phx.udhaar.noLimit')} onChange={(e) => setAddForm((f) => ({ ...f, creditLimit: e.target.value }))} />
          </Field>
        </div>
      </Modal>

      <Modal open={collectOpen} onClose={() => setCollectOpen(false)} title={t('phx.udhaar.collectTitle')}
        footer={<>
          <Button variant="secondary" className="pressable" onClick={() => setCollectOpen(false)}>{t('common.cancel')}</Button>
          <Button className="pressable" icon={<Icon.check size={16} />} onClick={saveCollect}>{t('phx.udhaar.collectPayment')}</Button>
        </>}>
        <div className="space-y-4">
          <p className="text-[14px] text-ink2">{selected?.name} · {t('phx.udhaar.balance')}: <span className="font-semibold text-ink">{formatMoney(selected?.balance || 0)}</span></p>
          <Field label={t('phx.udhaar.amount')}>
            <TextInput type="number" min="0" max={selected?.balance || 0} value={collectAmount} onChange={(e) => setCollectAmount(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </div>
  )
}
