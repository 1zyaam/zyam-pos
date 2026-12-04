// ZYAM POS v4 — Studio: Raw materials. Tabs Stock / Recipes / Purchases,
// 4 stat cards, materials table, add-material dialog, working record
// purchase (updates stock + supplier balance + purchase history).
import { useMemo, useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { usePhxStore, phxRecomputeRollups } from '../../lib/phoenix.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { PhxPageHead, PhxCard, PhxEmpty, PhxKpiRow, PhxTabs } from '../../components/phx.jsx'
import { useForm, money, TODAY } from './studio-shared.jsx'

export default function Materials() {
  const api = usePhxStore()
  const { store } = api
  const [tab, setTab] = useState('stock')
  const [addOpen, setAddOpen] = useState(false)
  const [buyOpen, setBuyOpen] = useState(false)
  const form = useForm({ name: '', unit: 'kg', qty: 0, cost: 0 })
  const buy = useForm({ materialId: '', qty: 1, cost: 0, supplierId: '' })
  const stockValue = useMemo(() => store.materials.reduce((s, m) => s + (m.qty * m.costPerUnit), 0), [store.materials])
  const low = store.materials.filter((m) => m.qty <= 5)
  const withRecipe = store.recipes.length
  // Purchases are stored as expenses with the "Raw material" category
  // (the store has no separate purchases collection — see handoff note).
  const purchases = useMemo(() => store.expenses.filter((e) => e.category === 'Raw material'), [store.expenses])

  const saveMaterial = () => {
    if (!form.form.name.trim()) { pushToast(t('phx.studio.fillRequired')); return }
    api.add('materials', { name: form.form.name.trim(), unit: form.form.unit, qty: Number(form.form.qty) || 0, costPerUnit: Number(form.form.cost) || 0, value: Math.round((Number(form.form.qty) || 0) * (Number(form.form.cost) || 0)) })
    form.reset(); setAddOpen(false)
    pushToast(t('phx.materials.added'), { success: true })
  }
  const recordPurchase = () => {
    const m = store.materials.find((x) => x.id === buy.form.materialId)
    if (!m || !(Number(buy.form.qty) > 0)) { pushToast(t('phx.studio.fillRequired')); return }
    const total = Number(buy.form.cost) || Math.round(m.costPerUnit * Number(buy.form.qty))
    api.update('materials', m.id, { qty: m.qty + Number(buy.form.qty), value: Math.round((m.qty + Number(buy.form.qty)) * m.costPerUnit) })
    api.update('stockItems', `si-${m.id}`, { qty: m.qty + Number(buy.form.qty), value: Math.round((m.qty + Number(buy.form.qty)) * m.costPerUnit) })
    if (buy.form.supplierId) {
      const s = store.suppliers.find((x) => x.id === buy.form.supplierId)
      if (s) api.update('suppliers', s.id, { balance: (s.balance || 0) + total })
    }
    api.add('expenses', { category: 'Raw material', amount: total, paidFrom: 'cash', date: TODAY, note: `${m.name} ×${buy.form.qty}${m.unit}` })
    phxRecomputeRollups()
    buy.reset(); setBuyOpen(false)
    pushToast(t('phx.materials.purchaseSaved'), { success: true })
  }

  return (
    <div>
      <PhxPageHead title={t('phx.nav.materials')} subtitle={t('phx.materials.subtitle')} icon={Icon.package}
        actions={<>
          <Button variant="secondary" icon={<Icon.plus size={16} />} onClick={() => setAddOpen(true)}>{t('phx.materials.addMaterial')}</Button>
          <Button icon={<Icon.cart size={16} />} disabled={!store.materials.length} onClick={() => { buy.set('materialId', store.materials[0]?.id || ''); setBuyOpen(true) }}>{t('phx.materials.recordPurchase')}</Button>
        </>} />
      <PhxKpiRow stats={[
        { label: t('phx.materials.statMaterials'), value: store.materials.length, icon: <Icon.package size={18} /> },
        { label: t('phx.materials.statStockValue'), value: stockValue, money: true, icon: <Icon.wallet size={18} /> },
        { label: t('phx.materials.statRunningLow'), value: low.length, icon: <Icon.alert size={18} />, sub: low.length ? low.map((m) => m.name).join(', ') : t('phx.materials.lowNone') },
        { label: t('phx.materials.statWithRecipe'), value: withRecipe, icon: <Icon.book size={18} />, sub: `${withRecipe} / ${store.products.length}` },
      ]} />
      <PhxTabs tabs={[
        { id: 'stock', label: t('phx.materials.tabStock') },
        { id: 'recipes', label: t('phx.materials.tabRecipes') },
        { id: 'purchases', label: t('phx.materials.tabPurchases') },
      ]} active={tab} onChange={setTab} />
      {tab === 'stock' && (store.materials.length ? (
        <Table
          columns={[
            { key: 'name', label: t('phx.materials.colMaterial'), render: (r) => <span className="font-medium">{r.name}</span> },
            { key: 'qty', label: t('phx.materials.colInStock'), numeric: true, render: (r) => `${r.qty} ${r.unit}` },
            { key: 'cost', label: t('phx.materials.colCost'), numeric: true, render: (r) => `${formatMoney(r.costPerUnit)} / ${r.unit}` },
            { key: 'value', label: t('phx.materials.colValue'), numeric: true, render: (r) => money(r.value || r.qty * r.costPerUnit) },
            { key: 'used', label: t('phx.materials.colUsedIn'), render: (r) => store.recipes.filter((rec) => rec.lines.some((l) => l.materialId === r.id)).map((rec) => rec.productName).join(', ') || '—' },
          ]}
          rows={store.materials}
        />
      ) : (
        <PhxEmpty kind="stock" title={t('phx.materials.noMaterials')} body={t('phx.materials.noMaterialsBody')}
          ctaLabel={t('phx.materials.addMaterial')} onCta={() => setAddOpen(true)} />
      ))}
      {tab === 'recipes' && (
        <div className="stagger grid gap-3 sm:grid-cols-2">
          {store.recipes.map((r) => (
            <PhxCard key={r.id} title={r.productName} subtitle={`${t('phx.materials.recipesTitle')} · ${money(r.costPerUnit || 0)}`}>
              <ul className="space-y-1 text-[14px] text-ink2">
                {r.lines.map((l) => {
                  const m = store.materials.find((x) => x.id === l.materialId)
                  return <li key={l.materialId} className="flex justify-between gap-2"><span>{m?.name || l.materialId}</span><span className="tabular font-semibold text-ink">{l.qty} {m?.unit || ''}</span></li>
                })}
              </ul>
            </PhxCard>
          ))}
          {store.products.filter((p) => !store.recipes.some((r) => r.productId === p.id)).map((p) => (
            <PhxCard key={p.id} title={p.name} subtitle={t('phx.materials.noRecipe')}>
              <Button variant="secondary" size="s" onClick={() => { window.location.hash = '#/pos/phx/products' }}>{t('phx.nav.products')}</Button>
            </PhxCard>
          ))}
          <p className="text-[13px] text-ink2 sm:col-span-2">{t('phx.materials.recipesBody')}</p>
        </div>
      )}
      {tab === 'purchases' && (
        purchases.length ? (
          <Table columns={[
            { key: 'date', label: t('common.date') },
            { key: 'note', label: t('common.notes') },
            { key: 'amount', label: t('common.amount'), numeric: true, render: (r) => money(r.amount) },
          ]} rows={purchases} />
        ) : (
          <PhxEmpty kind="data" title={t('phx.materials.purchasesTitle')} body={t('phx.materials.noPurchases')}
            ctaLabel={t('phx.materials.recordPurchase')} onCta={() => { buy.set('materialId', store.materials[0]?.id || ''); setBuyOpen(true) }} />
        )
      )}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={t('phx.materials.addMaterial')}
        footer={<>
          <Button variant="secondary" onClick={() => setAddOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={saveMaterial}>{t('phx.materials.saveMaterial')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.materials.matName')}><TextInput placeholder={t('phx.materials.matNamePh')} value={form.form.name} onChange={(e) => form.set('name', e.target.value)} /></Field>
          <Field label={t('phx.materials.unit')}>
            <Select value={form.form.unit} onChange={(e) => form.set('unit', e.target.value)}>
              {['kg', 'g', 'l', 'ml', 'pcs'].map((u) => <option key={u} value={u}>{u}</option>)}
            </Select>
          </Field>
          <Field label={t('phx.materials.quantity')} hint={t('phx.materials.quantityPh')}><TextInput type="number" min={0} value={form.form.qty} onChange={(e) => form.set('qty', Number(e.target.value) || 0)} /></Field>
          <Field label={t('phx.materials.costPerUnit')} hint={t('phx.materials.costPh')}><TextInput type="number" min={0} value={form.form.cost} onChange={(e) => form.set('cost', Number(e.target.value) || 0)} /></Field>
        </div>
      </Modal>
      <Modal open={buyOpen} onClose={() => setBuyOpen(false)} title={t('phx.materials.purchaseTitle')}
        footer={<>
          <Button variant="secondary" onClick={() => setBuyOpen(false)}>{t('phx.studio.cancel')}</Button>
          <Button onClick={recordPurchase}>{t('phx.materials.recordPurchase')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={t('phx.materials.purchaseMaterial')}>
            <Select value={buy.form.materialId} onChange={(e) => buy.set('materialId', e.target.value)}>
              {store.materials.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.qty} {m.unit})</option>)}
            </Select>
          </Field>
          <Field label={t('phx.materials.purchaseQty')}><TextInput type="number" min={1} value={buy.form.qty} onChange={(e) => buy.set('qty', Number(e.target.value) || 0)} /></Field>
          <Field label={t('phx.materials.purchaseCost')}><TextInput type="number" min={0} value={buy.form.cost} onChange={(e) => buy.set('cost', Number(e.target.value) || 0)} /></Field>
          <Field label={t('phx.materials.purchaseSupplier')}>
            <Select value={buy.form.supplierId} onChange={(e) => buy.set('supplierId', e.target.value)}>
              <option value="">{t('phx.studio.choose')}</option>
              {store.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        </div>
      </Modal>
    </div>
  )
}
