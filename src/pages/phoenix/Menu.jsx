// ZYAM POS v4 — Menu (Admin / Products & Stock). Items, CSV import,
// modifier groups, bulk price update. Store-only, offline-first.
import { useMemo, useRef, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore, phxRecomputeRollups } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button, Toggle } from '../../components/Button.jsx'
import { Field, TextInput, Select, Modal } from '../../components/Modal.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty, PhxTabs } from '../../components/phx.jsx'

const STARTER = [
  { name: 'Chicken Karahi (Full)', category: 'Main Course', price: 1450, cost: 880 },
  { name: 'Daal Fry', category: 'Main Course', price: 300, cost: 140 },
  { name: 'Paratha', category: 'Main Course', price: 90, cost: 30 },
  { name: 'Raita', category: 'Main Course', price: 80, cost: 25 },
  { name: 'Green Tea', category: 'Beverages', price: 100, cost: 30 },
  { name: 'Sweet Lassi', category: 'Beverages', price: 150, cost: 55 },
  { name: 'Chocolate Brownie', category: 'Dessert', price: 250, cost: 110 },
  { name: 'Fruit Custard', category: 'Dessert', price: 200, cost: 85 },
]

function parseCsv(text) {
  const rows = []
  let cur = [''], inQ = false, field = ''
  const pushField = () => { cur[cur.length - 1] = field; field = '' }
  const pushRow = () => { pushField(); rows.push(cur); cur = [''] }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQ) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++ } else inQ = false }
      else field += ch
    } else if (ch === '"') inQ = true
    else if (ch === ',') pushField(), cur.push('')
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; pushRow() }
    else field += ch
  }
  if (field !== '' || cur.length > 1) pushRow()
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''))
}

function downloadCsv(filename, content) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

const PRODUCT_TEMPLATE = 'category,name,price,cost,name_ur,barcode,sold_by,unit_label,available\nMain Course,Chicken Biryani,350,210,, ,unit,plate,yes\nBeverages,Doodh Patti,120,45,, ,unit,cup,yes\n'
const VARIETY_TEMPLATE = 'category,name,variety,variety_price,variety_label\nMain Course,Beef Karahi,Half,850,Half\nMain Course,Beef Karahi,Full,1450,Full\n'

function emptyItem(categories) {
  return {
    name: '', category: categories[0]?.name || '', price: '', cost: '', barcode: '',
    soldBy: 'unit', unitLabel: '', available: true, varieties: [], expiryDate: '',
  }
}

export default function Menu() {
  const { list, add, update } = usePhxStore()
  const products = list('products')
  const categories = list('menuCategories')
  const modifierGroups = list('modifierGroups')
  const [tab, setTab] = useState('items')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [itemOpen, setItemOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [itemForm, setItemForm] = useState(() => emptyItem(categories))
  const [catOpen, setCatOpen] = useState(false)
  const [catName, setCatName] = useState('')
  const [starterMode, setStarterMode] = useState('starter')
  const [fileName, setFileName] = useState('')
  const [fileText, setFileText] = useState('')
  const [updateExisting, setUpdateExisting] = useState(false)
  const [groupOpen, setGroupOpen] = useState(false)
  const [groupForm, setGroupForm] = useState({ name: '', options: [{ label: '', price: 0 }] })
  const [bulk, setBulk] = useState({ mode: 'percent', amount: 10, round: 10 })
  const fileRef = useRef(null)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return products.filter((p) => {
      if (filter === 'available' && !p.active) return false
      if (filter === 'unavailable' && p.active) return false
      if (q && !(p.name.toLowerCase().includes(q) || (p.category || '').toLowerCase().includes(q))) return false
      return true
    })
  }, [products, query, filter])

  const setI = (k, v) => setItemForm((f) => ({ ...f, [k]: v }))

  const openAddItem = () => { setItemForm(emptyItem(categories)); setEditingId(null); setItemOpen(true) }
  const openEditItem = (p) => {
    setItemForm({
      name: p.name, category: p.category, price: p.price, cost: p.cost ?? '', barcode: p.barcode || '',
      soldBy: p.soldBy || 'unit', unitLabel: p.unitLabel || '', available: p.active !== false,
      expiryDate: p.expiryDate || p.expiry_date || '',
      varieties: (p.variants || []).map((v) => ({ label: v.label, price: v.price })),
    })
    setEditingId(p.id); setItemOpen(true)
  }
  const saveItem = () => {
    if (!itemForm.name.trim()) return
    const payload = {
      name: itemForm.name.trim(), category: itemForm.category,
      price: Number(itemForm.price) || 0, cost: Number(itemForm.cost) || 0,
      barcode: itemForm.barcode, soldBy: itemForm.soldBy, unitLabel: itemForm.unitLabel,
      expiryDate: itemForm.expiryDate || null,
      active: itemForm.available,
      variants: itemForm.varieties.filter((v) => v.label.trim()).map((v) => ({ label: v.label.trim(), price: Number(v.price) || 0 })),
    }
    if (editingId) { update('products', editingId, payload); pushToast(t('phx.menu.itemSaved'), { success: true }) }
    else { add('products', { ...payload, type: 'ready', stock: 0, lowStockAt: 0, description: '' }); pushToast(t('phx.menu.itemAdded'), { success: true }) }
    setItemOpen(false)
  }

  const saveCategory = () => {
    if (!catName.trim()) return
    add('menuCategories', { name: catName.trim(), sortOrder: categories.length + 1 })
    pushToast(t('phx.menu.categoryAdded'), { success: true })
    setCatName(''); setCatOpen(false)
  }

  const loadStarter = () => {
    let added = 0
    for (const item of STARTER) {
      if (!products.some((p) => p.name.toLowerCase() === item.name.toLowerCase())) {
        if (!categories.some((c) => c.name === item.category)) {
          add('menuCategories', { name: item.category, sortOrder: categories.length + 1 })
        }
        add('products', { ...item, type: 'ready', stock: 10, lowStockAt: 3, description: '', active: true, variants: null })
        added++
      }
    }
    pushToast(added > 0 ? t('phx.menu.starterLoaded') : t('phx.menu.starterLoaded'), { success: true })
  }

  const onFile = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)
    const reader = new FileReader()
    reader.onload = () => setFileText(String(reader.result || ''))
    reader.readAsText(file)
  }

  const importCsv = () => {
    const rows = parseCsv(fileText)
    if (rows.length < 2) { pushToast(t('phx.menu.importEmpty')); return }
    const header = rows[0].map((h) => String(h).trim().toLowerCase())
    const idx = (name) => header.indexOf(name)
    if (idx('category') < 0 || idx('name') < 0 || idx('price') < 0) { pushToast(t('phx.menu.importFailed')); return }
    let added = 0, skipped = 0
    const byKey = new Map()
    for (const row of rows.slice(1)) {
      const get = (n) => (idx(n) >= 0 ? String(row[idx(n)] ?? '').trim() : '')
      const name = get('name'), category = get('category'), price = Number(get('price'))
      if (!name || !category || !price) { skipped++; continue }
      const key = `${category.toLowerCase()}|${name.toLowerCase()}`
      const variety = get('variety')
      if (byKey.has(key)) {
        if (variety) {
          const existing = byKey.get(key)
          existing.variants = [...(existing.variants || []), { label: get('variety_label') || variety, price: Number(get('variety_price')) || price }]
          update('products', existing.id, { variants: existing.variants })
        } else skipped++
        continue
      }
      const existing = products.find((p) => p.name.toLowerCase() === name.toLowerCase())
      if (existing && updateExisting) {
        const variants = variety ? [{ label: get('variety_label') || variety, price: Number(get('variety_price')) || price }] : existing.variants
        update('products', existing.id, { category, price, cost: Number(get('cost')) || existing.cost, barcode: get('barcode') || existing.barcode, variants })
        byKey.set(key, { ...existing, variants })
        added++
        continue
      }
      if (existing) { skipped++; continue }
      if (!categories.some((c) => c.name === category)) add('menuCategories', { name: category, sortOrder: categories.length + 1 })
      const created = add('products', {
        name, category, type: 'ready', price, cost: Number(get('cost')) || 0,
        barcode: get('barcode') || '', soldBy: get('sold_by') === 'weight' ? 'weight' : 'unit',
        unitLabel: get('unit_label') || '', stock: 0, lowStockAt: 0, description: '',
        active: get('available').toLowerCase() !== 'no' && get('available').toLowerCase() !== 'false',
        variants: variety ? [{ label: get('variety_label') || variety, price: Number(get('variety_price')) || price }] : null,
      })
      byKey.set(key, created)
      added++
    }
    phxRecomputeRollups()
    pushToast(t('phx.menu.importDone', { added, skipped }), { success: true })
    setFileText(''); setFileName('')
  }

  const saveGroup = () => {
    if (!groupForm.name.trim()) return
    add('modifierGroups', {
      name: groupForm.name.trim(),
      options: groupForm.options.filter((o) => o.label.trim()).map((o) => ({ label: o.label.trim(), price: Number(o.price) || 0 })),
    })
    pushToast(t('phx.menu.groupAdded'), { success: true })
    setGroupForm({ name: '', options: [{ label: '', price: 0 }] }); setGroupOpen(false)
  }

  const applyBulk = () => {
    const amount = Number(bulk.amount) || 0
    if (!amount) { pushToast(t('phx.menu.pricesNoChange')); return }
    const roundTo = Number(bulk.round) || 1
    let count = 0
    for (const p of products) {
      let next = bulk.mode === 'percent' ? p.price * (1 + amount / 100) : p.price + amount
      next = Math.max(0, Math.round(next / roundTo) * roundTo)
      if (next !== p.price) { update('products', p.id, { price: next }); count++ }
    }
    pushToast(t('phx.menu.pricesUpdated', { count }), { success: true })
  }

  return (
    <div>
      <PhxPageHead title={t('phx.menu.title')} subtitle={t('phx.menu.subtitle', { count: products.length, cats: categories.length })} icon={Icon.menu}
        actions={<Button icon={<Icon.plus size={16} />} onClick={openAddItem}>{t('phx.menu.addItem')}</Button>} />
      <PhxTabs tabs={[
        { id: 'items', label: t('phx.menu.tabItems'), icon: Icon.menu },
        { id: 'import', label: t('phx.menu.tabImport'), icon: Icon.download },
        { id: 'modifiers', label: t('phx.menu.tabModifiers'), icon: Icon.grid },
        { id: 'bulk', label: t('phx.menu.tabBulk'), icon: Icon.tag },
      ]} active={tab} onChange={setTab} />

      {tab === 'items' && (
        <div className="stagger grid items-start gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <div className="flex flex-wrap gap-2">
              <div className="flex min-w-52 flex-1 items-center gap-2 rounded-lg border border-line bg-card px-3">
                <Icon.search size={16} className="text-ink2" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('phx.menu.searchPh')}
                  className="h-11 w-full bg-transparent text-[15px] text-ink outline-none" />
              </div>
              {['all', 'available', 'unavailable'].map((f) => (
                <button key={f} type="button" onClick={() => setFilter(f)}
                  className={`pressable h-11 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${filter === f ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
                  {t(`phx.menu.filter${f === 'all' ? 'All' : f === 'available' ? 'Available' : 'Unavailable'}`)}
                </button>
              ))}
              <Button variant="secondary" icon={<Icon.plus size={16} />} onClick={() => setCatOpen(true)}>{t('phx.menu.addCategory')}</Button>
            </div>
            {filtered.length === 0 ? (
              <PhxEmpty kind="search" title={t('phx.menu.noItems')} body={t('phx.menu.noItemsBody')} ctaLabel={t('phx.menu.addItem')} onCta={openAddItem} />
            ) : (
              <div className="stagger space-y-2">
                {filtered.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card p-4">
                    <button type="button" onClick={() => openEditItem(p)} className="pressable min-w-0 flex-1 cursor-pointer text-left">
                      <span className="block truncate text-[15px] font-semibold text-ink">{p.name}</span>
                      <span className="mt-0.5 block text-[13px] text-ink2">{p.category}{p.variants?.length ? ` · ${p.variants.map((v) => v.label).join(' / ')}` : ''}</span>
                    </button>
                    <span className="text-[16px] font-bold text-ink">{formatMoney(p.price)}</span>
                    <span className="flex items-center gap-2 text-[13px] text-ink2">
                      {p.active ? t('phx.menu.available') : t('phx.menu.unavailable')}
                      <Toggle checked={p.active !== false} label={p.name} onChange={(v) => update('products', p.id, { active: v })} />
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <PhxCard title={t('phx.menu.starterTitle')} subtitle={t('phx.menu.starterSub')}>
            <div className="space-y-2">
              {[
                { id: 'starter', label: t('phx.menu.starterCatalogue') },
                { id: 'own', label: t('phx.menu.ownProducts') },
              ].map((o) => (
                <button key={o.id} type="button" onClick={() => setStarterMode(o.id)}
                  className={`pressable flex w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-[14px] font-medium ${starterMode === o.id ? 'border-lime bg-lime/10 text-limetext' : 'border-line bg-elevated text-ink'}`}>
                  <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${starterMode === o.id ? 'border-lime bg-lime text-limeink' : 'border-line'}`}>
                    {starterMode === o.id && <Icon.check size={13} />}
                  </span>
                  {o.label}
                </button>
              ))}
              <Button className="mt-2 w-full" icon={<Icon.download size={16} />} disabled={starterMode !== 'starter'} onClick={loadStarter}>
                {t('phx.menu.loadStarter')}
              </Button>
            </div>
          </PhxCard>
        </div>
      )}

      {tab === 'import' && (
        <div className="stagger grid items-start gap-4 lg:grid-cols-2">
          <PhxCard title={t('phx.menu.importTitle')} subtitle={t('phx.menu.importSub')}>
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" icon={<Icon.download size={16} />} onClick={() => downloadCsv('product-template.csv', PRODUCT_TEMPLATE)}>{t('phx.menu.templateProduct')}</Button>
                <Button variant="secondary" icon={<Icon.download size={16} />} onClick={() => downloadCsv('variety-template.csv', VARIETY_TEMPLATE)}>{t('phx.menu.templateVariety')}</Button>
              </div>
              <div className="rounded-xl bg-elevated p-4 text-[14px]">
                <p><strong>{t('phx.menu.requiredCols')}:</strong> category, name, price</p>
                <p className="mt-1"><strong>{t('phx.menu.optionalCols')}:</strong> cost, name_ur, barcode, sold_by, unit_label, available, variety, variety_price, variety_label</p>
                <p className="mt-3"><strong>{t('phx.menu.varietiesHow')}:</strong> {t('phx.menu.varietiesBody')}</p>
                <p className="mt-2 text-[13px] text-ink2">{t('phx.menu.csvNote')}</p>
              </div>
              <p className="text-[13px] text-ink2">{t('phx.menu.columnsNote')}</p>
              <div className="flex flex-wrap items-center gap-2">
                <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={onFile} />
                <Button variant="secondary" icon={<Icon.download size={16} />} onClick={() => fileRef.current?.click()}>{t('phx.menu.chooseFile')}</Button>
                <span className="text-[14px] text-ink2">{fileName || t('phx.menu.noFile')}</span>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[14px]">
                <input type="checkbox" checked={updateExisting} onChange={(e) => setUpdateExisting(e.target.checked)} className="h-4 w-4 accent-lime" />
                {t('phx.menu.updateExisting')}
              </label>
              <Button icon={<Icon.check size={16} />} disabled={!fileText} onClick={importCsv}>{t('phx.menu.importBtn')}</Button>
            </div>
          </PhxCard>
          <PhxCard title={t('phx.menu.starterTitle')} subtitle={t('phx.menu.starterSub')}>
            <p className="text-[14px] text-ink2">{t('phx.menu.noItemsBody')}</p>
            <Button className="mt-3" icon={<Icon.download size={16} />} onClick={loadStarter}>{t('phx.menu.loadStarter')}</Button>
          </PhxCard>
        </div>
      )}

      {tab === 'modifiers' && (
        <PhxCard title={t('phx.menu.groupsTitle')} subtitle={t('phx.menu.groupsSub')}
          actions={<Button icon={<Icon.plus size={16} />} onClick={() => setGroupOpen(true)}>{t('phx.menu.addGroup')}</Button>}>
          <p className="mb-4 text-[13px] text-ink2">{t('phx.menu.attachNote')}</p>
          {modifierGroups.length === 0 ? (
            <PhxEmpty kind="default" title={t('phx.menu.noGroups')} body={t('phx.menu.noGroupsBody')} ctaLabel={t('phx.menu.addGroup')} onCta={() => setGroupOpen(true)} />
          ) : (
            <div className="stagger grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {modifierGroups.map((g) => (
                <div key={g.id} className="rounded-xl border border-line bg-elevated p-4">
                  <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Icon.grid size={16} />{g.name}</h3>
                  <ul className="mt-2 space-y-1">
                    {g.options.map((o, i) => (
                      <li key={i} className="flex justify-between text-[14px] text-ink2"><span>{o.label}</span><span>{o.price ? `+ ${formatMoney(o.price)}` : '—'}</span></li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </PhxCard>
      )}

      {tab === 'bulk' && (
        <div className="stagger grid items-start gap-4 lg:grid-cols-2">
          <PhxCard title={t('phx.menu.bulkTitle')} subtitle={t('phx.menu.bulkSub')}>
            <div className="space-y-4">
              <Field label={t('phx.menu.applyTo')}>
                <div className="flex h-11 items-center rounded-lg bg-elevated px-3 text-[15px] font-medium">{t('phx.menu.everyItem')} ({products.length})</div>
              </Field>
              <Field label={t('phx.menu.changeBy')}>
                <div className="flex gap-2">
                  {['percent', 'rupees'].map((m) => (
                    <button key={m} type="button" onClick={() => setBulk((b) => ({ ...b, mode: m }))}
                      className={`pressable h-10 flex-1 cursor-pointer rounded-full text-[14px] font-semibold ${bulk.mode === m ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
                      {t(m === 'percent' ? 'phx.menu.byPercent' : 'phx.menu.byRupees')}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={`${t('phx.menu.amount')} (${bulk.mode === 'percent' ? '%' : 'Rs'})`}>
                <TextInput type="number" value={bulk.amount} onChange={(e) => setBulk((b) => ({ ...b, amount: e.target.value }))} inputMode="numeric" />
              </Field>
              <Field label={t('phx.menu.roundTo')}>
                <div className="flex flex-wrap gap-2">
                  {[1, 5, 10, 50].map((r) => (
                    <button key={r} type="button" onClick={() => setBulk((b) => ({ ...b, round: r }))}
                      className={`pressable h-10 cursor-pointer rounded-full px-4 text-[14px] font-semibold ${bulk.round === r ? 'bg-lime text-limeink' : 'bg-elevated text-ink2 hover:text-ink'}`}>
                      Rs {r}
                    </button>
                  ))}
                </div>
              </Field>
              <Button icon={<Icon.check size={16} />} onClick={applyBulk}>{t('phx.menu.updatePrices')}</Button>
            </div>
          </PhxCard>
          <PhxCard title={t('phx.menu.importTitle')} subtitle={t('phx.menu.importSub')}>
            <p className="text-[14px] text-ink2">{t('phx.menu.columnsNote')}</p>
            <Button className="mt-4" variant="secondary" icon={<Icon.download size={16} />} onClick={() => setTab('import')}>{t('phx.menu.tabImport')}</Button>
          </PhxCard>
        </div>
      )}

      <Modal open={itemOpen} onClose={() => setItemOpen(false)} title={editingId ? t('phx.menu.itemSaved') : t('phx.menu.addItem')}
        footer={<>
          <Button variant="secondary" onClick={() => setItemOpen(false)}>{t('phx.sell.cancel')}</Button>
          <Button icon={<Icon.check size={16} />} onClick={saveItem}>{t('phx.menu.saveItem')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={`${t('phx.menu.name')} *`}><TextInput value={itemForm.name} placeholder={t('phx.menu.namePh')} onChange={(e) => setI('name', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('phx.menu.category')}>
              <Select value={itemForm.category} onChange={(e) => setI('category', e.target.value)}>
                {categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label={t('phx.menu.barcode')}><TextInput value={itemForm.barcode} placeholder={t('phx.menu.barcodePh')} onChange={(e) => setI('barcode', e.target.value)} /></Field>
            <Field label={t('phx.menu.price')}><TextInput type="number" min="0" value={itemForm.price} placeholder={t('phx.menu.pricePh')} onChange={(e) => setI('price', e.target.value)} inputMode="numeric" /></Field>
            <Field label={t('phx.menu.cost')}><TextInput type="number" min="0" value={itemForm.cost} placeholder={t('phx.menu.costPh')} onChange={(e) => setI('cost', e.target.value)} inputMode="numeric" /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('phx.menu.soldBy')}>
              <Select value={itemForm.soldBy} onChange={(e) => setI('soldBy', e.target.value)}>
                <option value="unit">{t('phx.menu.soldByUnit')}</option>
                <option value="weight">{t('phx.menu.soldByWeight')}</option>
              </Select>
            </Field>
            <Field label={t('phx.menu.unitLabel')}><TextInput value={itemForm.unitLabel} placeholder={t('phx.menu.unitLabelPh')} onChange={(e) => setI('unitLabel', e.target.value)} /></Field>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-elevated px-3 py-2.5">
            <span className="text-[14px] font-medium">{t('phx.menu.available')}</span>
            <Toggle checked={itemForm.available} label={t('phx.menu.available')} onChange={(v) => setI('available', v)} />
          </div>
          <Field label={t('phx.menu.expiryDate')}><TextInput type="date" value={itemForm.expiryDate} onChange={(e) => setI('expiryDate', e.target.value)} /></Field>
          <Field label={t('phx.menu.varieties')}>
            <div className="space-y-2">
              {itemForm.varieties.map((v, i) => (
                <div key={i} className="flex gap-2">
                  <TextInput value={v.label} placeholder={t('phx.menu.varietyLabel')} onChange={(e) => setI('varieties', itemForm.varieties.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                  <TextInput type="number" min="0" value={v.price} placeholder={t('phx.menu.varietyPrice')} className="w-28" onChange={(e) => setI('varieties', itemForm.varieties.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} />
                  <button type="button" aria-label={t('phx.sell.delete')} onClick={() => setI('varieties', itemForm.varieties.filter((_, j) => j !== i))}
                    className="pressable cursor-pointer rounded-lg bg-elevated p-2 text-ink2 hover:text-bad"><Icon.x size={16} /></button>
                </div>
              ))}
              <Button variant="secondary" size="s" icon={<Icon.plus size={15} />} onClick={() => setI('varieties', [...itemForm.varieties, { label: '', price: '' }])}>{t('phx.menu.addVariety')}</Button>
            </div>
          </Field>
        </div>
      </Modal>

      <Modal open={catOpen} onClose={() => setCatOpen(false)} title={t('phx.menu.addCategory')}
        footer={<>
          <Button variant="secondary" onClick={() => setCatOpen(false)}>{t('phx.sell.cancel')}</Button>
          <Button icon={<Icon.check size={16} />} onClick={saveCategory}>{t('phx.sell.add')}</Button>
        </>}>
        <Field label={t('phx.menu.categoryName')}><TextInput value={catName} placeholder={t('phx.menu.categoryNamePh')} onChange={(e) => setCatName(e.target.value)} /></Field>
      </Modal>

      <Modal open={groupOpen} onClose={() => setGroupOpen(false)} title={t('phx.menu.addGroup')}
        footer={<>
          <Button variant="secondary" onClick={() => setGroupOpen(false)}>{t('phx.sell.cancel')}</Button>
          <Button icon={<Icon.check size={16} />} onClick={saveGroup}>{t('phx.menu.saveGroup')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.menu.groupName')}><TextInput value={groupForm.name} placeholder={t('phx.menu.groupNamePh')} onChange={(e) => setGroupForm((g) => ({ ...g, name: e.target.value }))} /></Field>
          {groupForm.options.map((o, i) => (
            <div key={i} className="flex gap-2">
              <TextInput value={o.label} placeholder={t('phx.menu.optionLabel')} onChange={(e) => setGroupForm((g) => ({ ...g, options: g.options.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) }))} />
              <TextInput type="number" min="0" value={o.price} placeholder={t('phx.menu.optionPrice')} className="w-28" onChange={(e) => setGroupForm((g) => ({ ...g, options: g.options.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)) }))} />
            </div>
          ))}
          <Button variant="secondary" size="s" icon={<Icon.plus size={15} />} onClick={() => setGroupForm((g) => ({ ...g, options: [...g.options, { label: '', price: 0 }] }))}>{t('phx.menu.addOption')}</Button>
        </div>
      </Modal>
    </div>
  )
}
