// ZYAM POS v2 — Inventory, Customers (khata + loyalty), Staff, Deals.
import { useEffect, useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { listProducts, listCategories, updateProduct, addProduct, listCustomers, addCustomer, listLedger, addLedgerEntry, listStaff, addStaff, listDeals, addDeal, listOrders } from '../../lib/data.js'
import { demoStore, isDemo } from '../../lib/demo.js'
import { PageHeader } from '../../components/chrome.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Drawer, Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { EmptyState, TableSkeleton, pushToast } from '../../components/feedback.jsx'
import { Icon } from '../../components/icons.jsx'
import { PinBlocked, usePinBlocked, useList } from './shared.jsx'

// --- Inventory ------------------------------------------------------------------
export function Inventory({ business }) {
  const [search, setSearch] = useState('')
  const [cat, setCat] = useState('All')
  const [drawer, setDrawer] = useState(false)
  const { rows, setRows } = useList(() => business ? listProducts(business.id) : Promise.resolve([]), [business?.id])
  const { rows: cats } = useList(() => business ? listCategories(business.id) : Promise.resolve([]), [business?.id])
  const { rows: orders } = useList(() => business ? listOrders(business.id, 100) : Promise.resolve([]), [business?.id])
  const pinBlocked = usePinBlocked()
  // AI stock forecast (prompt §8): sales velocity over the last 30 days of
  // real orders → days of cover per item. No fake numbers: an item with no
  // sales in 30 days shows "no sales" instead of an invented forecast.
  const forecast = useMemo(() => {
    if (!rows || !orders) return null
    const cutoff = Date.now() - 30 * 86400000
    const sold = {}
    for (const o of orders) {
      if (o.status === 'voided' || !o.created_at || new Date(o.created_at).getTime() < cutoff) continue
      for (const l of (o.items || o.order_items || [])) {
        if (l.product_id) sold[l.product_id] = (sold[l.product_id] || 0) + (l.qty || 0)
      }
    }
    return rows
      .filter((p) => p.track_stock !== false)
      .map((p) => {
        const daily = (sold[p.id] || 0) / 30
        const days = daily > 0 ? Math.floor((p.stock || 0) / daily) : ((p.stock || 0) <= 0 ? 0 : null)
        return { ...p, daily, days }
      })
      .filter((p) => (p.stock || 0) <= (p.low_stock_at ?? 5) || (p.days !== null && p.days < 14))
      .sort((a, b) => (a.days ?? 999) - (b.days ?? 999))
      .slice(0, 6)
  }, [rows, orders])
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (rows || []).filter((p) => (cat === 'All' || p.category === cat || (p.category_id && (cats || []).find((c) => c.id === p.category_id)?.name === cat)) && (!q || p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q)))
  }, [rows, cats, search, cat])
  if (pinBlocked) return <PinBlocked />
  const adjust = async (p, delta) => {
    const next = Math.max(0, (p.stock || 0) + delta)
    const prev = p.stock
    setRows((rs) => rs.map((x) => x.id === p.id ? { ...x, stock: next } : x))
    try {
      await updateProduct(business.id, p.id, { stock: next })
      // Log the manual adjustment as a stock movement (demo store only — live
      // mode persists movements via the Supabase stock_movements table).
      if (isDemo()) {
        const s = demoStore.get()
        if (!Array.isArray(s.stockMovements)) s.stockMovements = []
        s.stockMovements.push({ id: `sm-${Date.now()}-${p.id}`, date: new Date().toISOString().slice(0, 10), productId: p.id, productName: p.name, type: 'adjustment', qty: delta, reason: 'Manual stock adjustment', refId: '' })
        demoStore.save(s)
      }
    }
    catch { setRows((rs) => rs.map((x) => x.id === p.id ? { ...x, stock: prev } : x)); pushToast(t('errors.tryAgain')) }
  }
  return (
    <div>
      <PageHeader title={t('inventory.title')} description={`${filtered.length} products`}
        action={<Button icon={<Icon.plus size={16} />} onClick={() => setDrawer(true)}>{t('inventory.addProduct')}</Button>} />
      <div className="mb-3 flex flex-wrap gap-2">
        <div className="relative max-w-sm flex-1">
          <Icon.search size={18} className="absolute top-3.5 left-3 text-ink2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('inventory.searchPh')} className="h-11 w-full pl-10" />
        </div>
        <Select value={cat} onChange={(e) => setCat(e.target.value)} className="w-44">
          <option value="All">{t('inventory.allCategories')}</option>
          {(cats || []).map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
        </Select>
      </div>
      {!rows && <TableSkeleton />}
      {forecast && forecast.length > 0 && (
        <div className="mb-4 rounded-2xl border border-line bg-card p-5">
          <h3 className="font-semibold">{t('inventory.forecast')}</h3>
          <p className="mt-1 text-[13px] text-ink2">{t('inventory.forecastSub')}</p>
          <div className="mt-3 space-y-3">
            {forecast.map((p) => (
              <div key={p.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-[14px]">
                  <span className="font-medium">{p.name}</span>
                  <span className="tabular text-ink2">
                    {p.daily > 0 ? `${p.daily.toFixed(1)}/day · ` : ''}
                    {p.days === null ? t('inventory.noSalesData') : t('inventory.daysLeft', { n: p.days })}
                  </span>
                  <StatusPill tone={p.days !== null && p.days < 7 ? 'red' : 'amber'}>
                    {p.days !== null && p.days < 7 ? t('inventory.orderSoon') : t('inventory.stockOk')}
                  </StatusPill>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-elevated">
                  <div className="grow-x h-full rounded-full bg-lime" style={{ width: `${p.days === null ? 100 : Math.min(100, Math.max(4, (p.days / 30) * 100))}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {rows && rows.length === 0 && <EmptyState art="stock" title={t('inventory.noProducts')} body={t('inventory.noProductsSub')} ctaLabel={t('inventory.addProduct')} onCta={() => setDrawer(true)} />}
      {rows && rows.length > 0 && (
        <Table
          columns={[
            { key: 'name', label: t('common.name') },
            { key: 'category', label: t('inventory.category'), render: (r) => r.category || (cats || []).find((c) => c.id === r.category_id)?.name || '—' },
            { key: 'barcode', label: t('inventory.barcode'), render: (r) => r.barcode || '—' },
            { key: 'price', label: t('inventory.price'), numeric: true, render: (r) => formatMoney(r.price) },
            { key: 'stock', label: t('inventory.stock'), numeric: true, render: (r) => (
              <span className="inline-flex items-center gap-2">
                <button type="button" aria-label="Decrease stock" onClick={() => adjust(r, -1)} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-elevated"><Icon.minus size={14} /></button>
                <span className="tabular w-8 text-center font-bold">{r.stock}</span>
                <button type="button" aria-label="Increase stock" onClick={() => adjust(r, 1)} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg bg-elevated"><Icon.plus size={14} /></button>
              </span>
            ) },
            { key: 'status', label: t('common.status'), render: (r) => (
              r.stock <= 0 ? <StatusPill tone="red">{t('inventory.outOfStock')}</StatusPill>
                : r.stock <= (r.low_stock_at ?? 0) ? <StatusPill tone="amber">{t('inventory.lowStockBadge')}</StatusPill>
                : <StatusPill tone="green">{t('inventory.inStock')}</StatusPill>
            ) },
            { key: 'active', label: t('inventory.activeToggle'), render: (r) => (
              <Toggle checked={r.active !== false} label={`Toggle ${r.name}`} onChange={async (v) => {
                setRows((rs) => rs.map((x) => x.id === r.id ? { ...x, active: v } : x))
                await updateProduct(business.id, r.id, { active: v }).catch(() => {})
              }} />
            ) },
          ]}
          rows={filtered}
        />
      )}
      <AddProductDrawer open={drawer} onClose={() => setDrawer(false)} business={business} categories={cats || []}
        onAdded={(p) => { setRows((rs) => [...(rs || []), p]); setDrawer(false) }} />
    </div>
  )
}

function AddProductDrawer({ open, onClose, business, categories, onAdded }) {
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [price, setPrice] = useState('')
  const [cost, setCost] = useState('')
  const [stock, setStock] = useState('')
  const [lowAt, setLowAt] = useState('5')
  const [barcode, setBarcode] = useState('')
  const [expiry, setExpiry] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const submit = async () => {
    setError('')
    if (!name.trim()) { setError(t('common.required')); return }
    if (Number(price) < 0 || Number(cost) < 0) { setError(t('inventory.negativeRejected')); return }
    setLoading(true)
    try {
      const p = await addProduct(business.id, {
        name: name.trim(), category: category || null, category_id: (categories.find((c) => c.name === category)?.id) || null,
        price: Number(price) || 0, cost: Number(cost) || 0, stock: Number(stock) || 0,
        low_stock_at: Number(lowAt) || 0, barcode: barcode.trim() || null,
        expiry_date: expiry || null,
      })
      onAdded(p)
    } catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
  }
  return (
    <Drawer open={open} onClose={onClose} title={t('inventory.addProduct')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={loading} onClick={submit}>{t('common.save')}</Button></>}>
      <div className="space-y-3">
        <Field label={`${t('inventory.productName')} *`}><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('inventory.category')}>
          <Select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">—</option>
            {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('inventory.price')}><TextInput type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          <Field label={t('inventory.cost')}><TextInput type="number" min="0" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
          <Field label={t('inventory.stock')}><TextInput type="number" min="0" value={stock} onChange={(e) => setStock(e.target.value)} /></Field>
          <Field label={t('inventory.lowAt')}><TextInput type="number" min="0" value={lowAt} onChange={(e) => setLowAt(e.target.value)} /></Field>
        </div>
        <Field label={t('inventory.barcode')}><TextInput value={barcode} onChange={(e) => setBarcode(e.target.value)} /></Field>
        <Field label={t('inventory.expiryDateLabel')}><TextInput type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></Field>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Drawer>
  )
}

// --- Customers ------------------------------------------------------------------
export function Customers({ business }) {
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState(null)
  const [ledger, setLedger] = useState(null)
  const [drawer, setDrawer] = useState(false)
  const [entryOpen, setEntryOpen] = useState(false)
  const { rows, setRows } = useList(() => business ? listCustomers(business.id) : Promise.resolve([]), [business?.id])
  const pinBlocked = usePinBlocked()
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (rows || []).filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone || '').includes(q) || (c.area || '').toLowerCase().includes(q))
  }, [rows, search])
  useEffect(() => {
    if (!selected) { setLedger(null); return }
    listLedger(business.id, selected.id).then(setLedger).catch(() => setLedger([]))
  }, [selected, business])
  if (pinBlocked) return <PinBlocked message={t('customers.pinBlocked')} />
  const balance = (ledger || []).reduce((a, l) => a + (l.kind === 'debit' ? l.amount : -l.amount), 0)
  return (
    <div>
      <PageHeader title={t('customers.title')} description={`${filtered.length} customers`}
        action={<Button icon={<Icon.plus size={16} />} onClick={() => setDrawer(true)}>{t('customers.addCustomer')}</Button>} />
      <div className="relative mb-3 max-w-md">
        <Icon.search size={18} className="absolute top-3.5 left-3 text-ink2" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('customers.searchPh')} className="h-11 w-full pl-10" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div>
          {!rows && <TableSkeleton />}
          {rows && <Table
            columns={[
              { key: 'name', label: t('common.name') },
              { key: 'phone', label: t('common.phone') },
              { key: 'area', label: t('customers.area') },
              { key: 'balance', label: t('customers.balance'), numeric: true, render: (r) => formatMoney(r.balance ?? 0) },
            ]}
            rows={filtered}
            onRowClick={(r) => setSelected(r)}
          />}
        </div>
        <div>
          {selected ? (
            <div className="rounded-xl border border-line bg-card p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-lg font-semibold">{selected.name}</h3>
                  <p className="text-[13px] text-ink2">{selected.phone} · {selected.area || ''}</p>
                </div>
                <Button size="s" icon={<Icon.plus size={15} />} onClick={() => setEntryOpen(true)}>{t('customers.addEntry')}</Button>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-elevated p-3"><div className="text-[12px] text-ink2">{t('customers.balance')}</div><div className="tabular text-xl font-bold">{formatMoney(selected.balance ?? balance)}</div></div>
                <div className="rounded-lg bg-elevated p-3"><div className="text-[12px] text-ink2">{t('customers.loyalty')}</div><div className="tabular text-xl font-bold">{selected.points ?? 0}</div></div>
              </div>
              <h4 className="mt-4 font-semibold">{t('customers.udhaar')}</h4>
              {(ledger || []).length === 0 && <p className="mt-2 text-[14px] text-ink2">{t('customers.noLedger')}</p>}
              {(ledger || []).map((l) => (
                <div key={l.id} className="mt-2 flex items-center justify-between border-b border-line pb-2 text-[14px]">
                  <span>{l.note || (l.kind === 'debit' ? t('customers.debit') : t('customers.credit'))}</span>
                  <span className={`tabular font-semibold ${l.kind === 'debit' ? 'text-bad' : 'text-ok'}`}>{l.kind === 'debit' ? '+' : '−'}{formatMoney(l.amount)}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState art="customers" title={t('customers.selectCustomer')} body={t('customers.selectCustomerSub')} />
          )}
        </div>
      </div>
      <AddCustomerDrawer open={drawer} onClose={() => setDrawer(false)} business={business} onAdded={(c) => { setRows((rs) => [...(rs || []), c]); setDrawer(false) }} />
      <UdhaarModal open={entryOpen} onClose={() => setEntryOpen(false)} business={business} customer={selected}
        onAdded={(e) => { setLedger((l) => [e, ...(l || [])]); setEntryOpen(false) }} />
    </div>
  )
}

function AddCustomerDrawer({ open, onClose, business, onAdded }) {
  const [name, setName] = useState(''); const [phone, setPhone] = useState(''); const [area, setArea] = useState(''); const [notes, setNotes] = useState('')
  const [error, setError] = useState(''); const [loading, setLoading] = useState(false)
  return (
    <Drawer open={open} onClose={onClose} title={t('customers.addCustomer')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={loading} onClick={async () => {
        if (!name.trim()) { setError(t('common.required')); return }
        setLoading(true)
        try { const c = await addCustomer(business.id, { name: name.trim(), phone: phone.trim() || null, area: area.trim() || null, notes: notes.trim() || null }); onAdded(c) }
        catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
      }}>{t('common.save')}</Button></>}>
      <div className="space-y-3">
        <Field label={`${t('common.name')} *`}><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('common.phone')}><TextInput value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" /></Field>
        <Field label={t('customers.area')}><TextInput value={area} onChange={(e) => setArea(e.target.value)} /></Field>
        <Field label={t('common.notes')}><TextInput value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Drawer>
  )
}

function UdhaarModal({ open, onClose, business, customer, onAdded }) {
  const [kind, setKind] = useState('debit'); const [amount, setAmount] = useState(''); const [note, setNote] = useState('')
  const [error, setError] = useState(''); const [loading, setLoading] = useState(false)
  if (!customer) return null
  return (
    <Modal open={open} onClose={onClose} title={t('customers.addEntry')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={loading} onClick={async () => {
        if (Number(amount) <= 0) { setError(t('fees.overPayment')); return }
        setLoading(true)
        try { const e = await addLedgerEntry(business.id, { customer_id: customer.id, kind, amount: Number(amount), note: note.trim() || null }); onAdded(e) }
        catch (err) { setError(err.message || t('errors.tryAgain')) } finally { setLoading(false) }
      }}>{t('common.save')}</Button></>}>
      <div className="space-y-3">
        <Field label={t('common.method')}>
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="debit">{t('customers.debit')}</option>
            <option value="credit">{t('customers.credit')}</option>
          </Select>
        </Field>
        <Field label={t('common.amount')}><TextInput type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label={t('common.notes')}><TextInput value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Modal>
  )
}

// --- Staff ------------------------------------------------------------------
export function Staff({ business }) {
  const [drawer, setDrawer] = useState(false)
  const { rows, setRows } = useList(() => business ? listStaff(business.id) : Promise.resolve([]), [business?.id])
  const pinBlocked = usePinBlocked()
  if (pinBlocked) return <PinBlocked message={t('staff.pinBlocked')} />
  return (
    <div>
      <PageHeader title={t('staff.title')} description={t('staff.pinNote')}
        action={<Button icon={<Icon.plus size={16} />} onClick={() => setDrawer(true)}>{t('staff.addStaff')}</Button>} />
      {!rows && <TableSkeleton />}
      {rows && <Table
        columns={[
          { key: 'name', label: t('common.name') },
          { key: 'role', label: t('staff.role'), render: (r) => t(`staff.role${r.role[0].toUpperCase()}${r.role.slice(1)}`) },
          { key: 'active', label: t('common.status'), render: (r) => <StatusPill tone={r.active ? 'green' : 'grey'}>{r.active ? t('common.active') : t('common.inactive')}</StatusPill> },
        ]}
        rows={rows}
      />}
      <AddStaffDrawer open={drawer} onClose={() => setDrawer(false)} business={business} onAdded={(m) => { setRows((rs) => [...(rs || []), m]); setDrawer(false) }} />
    </div>
  )
}

function AddStaffDrawer({ open, onClose, business, onAdded }) {
  const [name, setName] = useState(''); const [role, setRole] = useState('cashier')
  const [error, setError] = useState(''); const [loading, setLoading] = useState(false)
  return (
    <Drawer open={open} onClose={onClose} title={t('staff.addStaff')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={loading} onClick={async () => {
        if (!name.trim()) { setError(t('common.required')); return }
        setLoading(true)
        try { const m = await addStaff(business.id, { name: name.trim(), role }); onAdded(m) }
        catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
      }}>{t('common.save')}</Button></>}>
      <div className="space-y-3">
        <Field label={`${t('common.name')} *`}><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('staff.role')}>
          <Select value={role} onChange={(e) => setRole(e.target.value)}>
            {['owner', 'manager', 'cashier', 'kitchen'].map((r) => <option key={r} value={r}>{t(`staff.role${r[0].toUpperCase()}${r.slice(1)}`)}</option>)}
          </Select>
        </Field>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Drawer>
  )
}

// --- Deals ------------------------------------------------------------------
const DEAL_KINDS = ['combo', 'percent', 'rupees', 'bogo']
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export function Deals({ business }) {
  const [drawer, setDrawer] = useState(false)
  const { rows, setRows } = useList(() => business ? listDeals(business.id) : Promise.resolve([]), [business?.id])
  const pinBlocked = usePinBlocked()
  if (pinBlocked) return <PinBlocked message={t('deals.pinBlocked')} />
  return (
    <div>
      <PageHeader title={t('deals.title')} description={t('deals.bestDealNote')}
        action={<Button icon={<Icon.plus size={16} />} onClick={() => setDrawer(true)}>{t('deals.addDeal')}</Button>} />
      {!rows && <TableSkeleton />}
      {rows && rows.length === 0 && <EmptyState art="data" title={t('deals.noDeals')} body={t('deals.noDealsSub')} ctaLabel={t('deals.addDeal')} onCta={() => setDrawer(true)} />}
      {rows && rows.length > 0 && <Table
        columns={[
          { key: 'name', label: t('common.name') },
          { key: 'kind', label: t('deals.kind'), render: (r) => t(`deals.${r.kind}`) },
          { key: 'value', label: t('deals.value'), numeric: true, render: (r) => r.kind === 'percent' ? `${r.value}%` : formatMoney(r.value) },
          { key: 'days', label: t('deals.days'), render: (r) => (r.day_mask === 127 || !r.day_mask) ? 'Every day' : DAY_NAMES.filter((_, i) => r.day_mask & (1 << i)).join(', ') },
          { key: 'time', label: 'Time', render: (r) => (r.start_time && r.end_time) ? `${r.start_time}–${r.end_time}` : 'All day' },
          { key: 'active', label: t('common.status'), render: (r) => <StatusPill tone={r.active ? 'green' : 'grey'}>{r.active ? t('common.active') : t('common.inactive')}</StatusPill> },
        ]}
        rows={rows}
      />}
      <AddDealDrawer open={drawer} onClose={() => setDrawer(false)} business={business} onAdded={(d) => { setRows((rs) => [...(rs || []), d]); setDrawer(false) }} />
    </div>
  )
}

function AddDealDrawer({ open, onClose, business, onAdded }) {
  const [name, setName] = useState(''); const [kind, setKind] = useState('percent'); const [value, setValue] = useState('')
  const [days, setDays] = useState([true, true, true, true, true, true, true])
  const [start, setStart] = useState(''); const [end, setEnd] = useState('')
  const [error, setError] = useState(''); const [loading, setLoading] = useState(false)
  const submit = async () => {
    setError('')
    if (!name.trim()) { setError(t('common.required')); return }
    if (kind === 'percent' && Number(value) > 100) { setError(t('deals.percentMax')); return }
    if (Number(value) < 0) { setError(t('deals.percentMax')); return }
    setLoading(true)
    try {
      const dayMask = days.reduce((m, on, i) => m + (on ? (1 << i) : 0), 0)
      const d = await addDeal(business.id, { name: name.trim(), kind, value: Number(value) || 0, day_mask: dayMask, start_time: start || null, end_time: end || null, active: true, channels: ['counter'], order_types: ['dinein', 'takeaway', 'delivery'] })
      onAdded(d)
    } catch (e) { setError(e.message || t('errors.tryAgain')) } finally { setLoading(false) }
  }
  return (
    <Drawer open={open} onClose={onClose} title={t('deals.addDeal')}
      footer={<><Button variant="secondary" onClick={onClose}>{t('common.cancel')}</Button><Button loading={loading} onClick={submit}>{t('common.save')}</Button></>}>
      <div className="space-y-3">
        <Field label={`${t('common.name')} *`}><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('deals.kind')}>
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            {DEAL_KINDS.map((k) => <option key={k} value={k}>{t(`deals.${k}`)}</option>)}
          </Select>
        </Field>
        <Field label={t('deals.value')}><TextInput type="number" min="0" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        <Field label={t('deals.days')}>
          <div className="flex flex-wrap gap-1.5">
            {DAY_NAMES.map((d, i) => (
              <button key={d} type="button" onClick={() => setDays((ds) => ds.map((x, j) => j === i ? !x : x))}
                className={`h-9 w-11 cursor-pointer rounded-lg text-[13px] font-semibold ${days[i] ? 'bg-lime text-limeink' : 'bg-elevated text-ink'}`}>{d}</button>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('deals.startTime')}><TextInput type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
          <Field label={t('deals.endTime')}><TextInput type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        </div>
        {error && <p className="text-[13px] font-medium text-bad">{error}</p>}
      </div>
    </Drawer>
  )
}
